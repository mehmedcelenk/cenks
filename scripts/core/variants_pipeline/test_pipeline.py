import json
import tempfile
import unittest
import requests
from pathlib import Path
from unittest.mock import patch
from .engine import expand, fix_tr_number_suffix, validate
from .runner import load_state, pilot_candidates, run
from .model import GENERATOR, REVIEWER, extract_json, request_json
from .safe_math import calculate

QUESTION = {'id': 7, 'soru': '2 + 3 kaçtır?', 'secenekler': {'A': '5', 'B': '4', 'C': '6', 'D': '7'}, 'dogru_cevap': 'A'}
TEMPLATE = {'sablon_metin': '{a} ile {b} toplamı?', 'temali_metin': 'Takım {a} ve {b} puan aldı. Toplam kaç puan?',
            'tema': 'futbol', 'parametre_araliklari': {'a': [1, 30], 'b': [1, 30]},
            'orijinal_parametreler': {'a': 2, 'b': 3}, 'cozum_python': 'a+b', 'cevap_bicimi': 'tam_sayi',
            'siklar_kurali': ['a+b+1', 'a+b+2', 'a+b+3'], 'kisitlar': []}


class MockClient:
    def __init__(self, approved=True):
        self.approved = approved
        self.models = []

    def chat_completion(self, messages, model, **kwargs):
        self.models.append(model)
        return json.dumps(TEMPLATE if len(self.models) % 2 else {'onay': self.approved, 'neden': 'test'}), {}


class PipelineTest(unittest.TestCase):
    def test_number_suffix_harmony(self):
        cases = {1: 'dir', 8: 'dir', 4: 'tür', 6: 'dır', 0: 'dır', 10: 'dur',
                 20: 'dir', 30: 'dur', 40: 'tır', 50: 'dir', 60: 'tır',
                 70: 'tir', 80: 'dir', 90: 'dır', 100: 'dür'}
        for number, expected in cases.items():
            with self.subTest(number=number):
                self.assertEqual(fix_tr_number_suffix(f"{number}'dır"), f"{number}'{expected}")
        self.assertEqual(fix_tr_number_suffix("4'de 10'dan 8'ta 1000'dır"),
                         "4'te 10'dan 8'de 1000'dir")
        self.assertEqual(fix_tr_number_suffix("6'dir ve 10'dir"), "6'dır ve 10'dur")

    def test_positive_quantity_distractors_and_signed_algebra(self):
        template = {**TEMPLATE, 'sablon_metin': '{a} ve {b} için kaç adet?',
                    'temali_metin': '{a} ve {b} için kaç kişi?',
                    'siklar_kurali': ['0', '-1', 'a+b+1', 'a+b+2', 'a+b+3']}
        rows = expand(template, QUESTION, 'MAT', 2)
        self.assertEqual(len(rows), 2)
        self.assertTrue(all(int(value) > 0 for row in rows for value in row['secenekler'].values()))
        self.assertEqual(expand({**template, 'siklar_kurali': ['0', '-1', 'a+b+1']}, QUESTION, 'MAT', 1), [])
        algebra = {**template, 'sablon_metin': '{a} ve {b} toplamı nedir?'}
        options = expand(algebra, QUESTION, 'MAT', 1)[0]['secenekler'].values()
        self.assertIn('0', options)
        self.assertIn('-1', options)

    def test_expand_harmonizes_rendered_text(self):
        template = {**TEMPLATE, 'sablon_metin': "{a}'dır ve {b}'dır"}
        row = expand(template, QUESTION, 'MAT', 1)[0]
        self.assertEqual(row['soru'], fix_tr_number_suffix(row['soru']))

    def test_json_wrappers_and_retry(self):
        self.assertEqual(extract_json('Açıklama: ```json\n{"x": "}"}\n```'), {'x': '}'})
        class Client:
            def __init__(self):
                self.models = []

            def chat_completion(self, messages, model, **kwargs):
                self.models.append(model)
                return ('{"x": "truncated' if len(self.models) == 1 else 'yanıt: {"x": 2}'), {}

        client = Client()
        self.assertEqual(request_json(client, GENERATOR, 'test'), {'x': 2})
        self.assertEqual(client.models, [GENERATOR, REVIEWER])
        for invalid in ('', '```json\n{\"x\":', '[]'):
            with self.assertRaises(ValueError):
                extract_json(invalid)

    def test_pilot_filters_and_prioritizes(self):
        def question(qid, text, answer, figure=False):
            return {'id': qid, 'soru': text, 'sekilli': figure,
                    'secenekler': {'A': answer}, 'dogru_cevap': 'A'}
        questions = [question(1, 'Diğer', '5'), question(2, 'küme', 'Doğal sayılar'),
                     question(3, 'küme', '3', True), question(4, 'küme', '$\\{-3, 10\\}$'),
                     question(5, 'küme', '$\\frac{6}{7}$')]
        self.assertEqual([q['id'] for q in pilot_candidates(questions, 'MAT')], [4, 5, 1])
        physics = [question(1, 'Diğer', '5'), question(2, 'Enerji kaçtır?', '12')]
        self.assertEqual([q['id'] for q in pilot_candidates(physics, 'FIZ')], [2, 1])

    def test_request_errors_retry_with_fallback_and_reraise(self):
        for error in (TimeoutError('timeout'), requests.exceptions.ReadTimeout('read'), RuntimeError('failure')):
            with self.subTest(error=type(error).__name__), patch('variants_pipeline.model.time.sleep') as sleep:
                client = MockClient()
                with patch.object(client, 'chat_completion', side_effect=[error, ('{"ok": true}', {})]) as chat:
                    self.assertEqual(request_json(client, GENERATOR, 'test'), {'ok': True})
                self.assertEqual([call.kwargs['model'] for call in chat.call_args_list], [GENERATOR, REVIEWER])
                sleep.assert_called_once()
                with patch.object(client, 'chat_completion', side_effect=error) as chat:
                    with self.assertRaises(type(error)):
                        request_json(client, GENERATOR, 'test')
                self.assertEqual(chat.call_count, 3)

    def test_fallback_generation_and_review_use_different_models(self):
        from .model import MODELS, generate, review
        for failed_count in (0, 1, 2):
            with self.subTest(failed_count=failed_count), patch('variants_pipeline.model.time.sleep'):
                client = MockClient()
                responses = [requests.exceptions.ReadTimeout('read')] * failed_count
                responses += [(json.dumps(TEMPLATE), {}), RuntimeError('503'),
                              ('{"onay": true}', {})]
                with patch.object(client, 'chat_completion', side_effect=responses) as chat:
                    template, used_model = generate(client, QUESTION)
                    self.assertTrue(review(client, QUESTION, template, used_model)[0])
                models = [call.kwargs['model'] for call in chat.call_args_list]
                self.assertEqual(used_model, MODELS[failed_count])
                self.assertNotIn(used_model, models[failed_count + 1:])

    def test_processing_errors_skip_parent_and_allow_resume(self):
        for failing_step in ('generate', 'validate', 'review'):
            with self.subTest(step=failing_step), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                (root / 'data/subjects').mkdir(parents=True)
                questions = [QUESTION, {**QUESTION, 'id': 8}]
                (root / 'data/subjects/MAT.json').write_text(json.dumps(questions))
                output = root / 'out'
                with patch('variants_pipeline.runner.ROOT', root):
                    with patch('variants_pipeline.runner.' + failing_step, side_effect=RuntimeError('failure')):
                        run(MockClient(), 'MAT', 1, output=output)
                    self.assertFalse((output / 'MAT.state.json').exists())
                    self.assertFalse((output / 'MAT.json').exists())
                    run(MockClient(), 'MAT', 1, output=output)
                    self.assertEqual(json.loads((output / 'MAT.state.json').read_text())['7']['durum'], 'kabul')

    def test_processing_error_continues_to_next_parent(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'data/subjects').mkdir(parents=True)
            (root / 'data/subjects/MAT.json').write_text(json.dumps([QUESTION, {**QUESTION, 'id': 8}]))
            with patch('variants_pipeline.runner.ROOT', root), \
                 patch('variants_pipeline.runner.generate', side_effect=[RuntimeError('failure'), (TEMPLATE, GENERATOR)]), \
                 patch('variants_pipeline.runner.review', return_value=(True, '')):
                run(MockClient(), 'MAT', 1, output=root / 'out')
            state = json.loads((root / 'out/MAT.state.json').read_text())
            self.assertNotIn('7', state)
            self.assertEqual(state['8']['durum'], 'kabul')

    def test_invalid_state_is_cleaned(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'MAT.state.json'
            for value in ('', '{', '[]', '{"1": {}, "2": {"durum": "ret"}}'):
                path.write_text(value)
                expected = {'2': {'durum': 'ret'}} if 'durum' in value else {}
                self.assertEqual(load_state(path), expected)

    def test_safe_math_rejects_execution(self):
        for expression in ('__import__("os")', '(1).__class__', '2**100000', '[1][0]'):
            with self.assertRaises((ValueError, SyntaxError)):
                calculate(expression, {})
        self.assertEqual(calculate('(a+b)*2', {'a': 2, 'b': 3}), 10)

    def test_schema_normalization_preserves_original_check(self):
        template = {**TEMPLATE, 'parametre_araliklari': {
            'a': {'min': 1, 'max': 30}, 'b': {'baslangic': 1, 'bitis': 30}},
            'orijinal_parametreler': {'a': '2', 'b': '3'}, 'cozum_python': 'return a+b'}
        validate(template, QUESTION)
        self.assertEqual(len(expand(template, QUESTION, 'MAT', 2)), 2)
        with self.assertRaises(ValueError):
            validate({**template, 'orijinal_parametreler': {'a': '3', 'b': '3'}}, QUESTION)
        for expression in ('return __import__("os")', 'return a+b\nx=1', 'x=1\nx+a'):
            with self.subTest(expression=expression), self.assertRaises((ValueError, SyntaxError)):
                validate({**template, 'cozum_python': expression}, QUESTION)

    def test_pilot_prefers_clean_short_integer_questions(self):
        def q(qid, text, answer):
            return {'id': qid, 'soru': text, 'secenekler': {'A': answer}, 'dogru_cevap': 'A'}
        questions = [q(1, 'küme uzun\nmetin\nüçüncü satır', '5'),
                     q(2, 'küme kaç?', '1/2'), q(3, 'küme kaç?', '5'),
                     q(4, 'diğer kısa', '5')]
        self.assertEqual([item['id'] for item in pilot_candidates(questions, 'MAT')], [3, 1, 2, 4])

    def test_original_and_determinism(self):
        validate(TEMPLATE, QUESTION)
        self.assertEqual(expand(TEMPLATE, QUESTION, 'MAT', 100), expand(TEMPLATE, QUESTION, 'MAT', 100))
        self.assertEqual(len(expand(TEMPLATE, QUESTION, 'MAT', 100)), 100)
        with self.assertRaises(ValueError):
            validate({**TEMPLATE, 'cozum_python': 'a*b'}, QUESTION)

    def test_label_normalization_and_rejection(self):
        for raw, expected in [('tam_sayi', 'tam_sayi'), ('tam sayı', 'tam_sayi'), ('INT', 'tam_sayi'),
                              ('kesir', 'kesir'), ('fraction', 'kesir'), ('küme', 'kume'),
                              ('kume', 'kume'), ('set', 'kume'), ('bool', 'bool'), ('boolean', 'bool')]:
            with self.subTest(answer=raw):
                template = {**TEMPLATE, 'tema': '  Düz ', 'cevap_bicimi': raw}
                validate(template, QUESTION)
                self.assertEqual((template['tema'], template['cevap_bicimi']), ('duz', expected))
        for theme in ('taktik atış', 'strateji', 'rol yapma', 'futbol', 'basketbol',
                      'voleybol', 'yarış', 'uzay macerası'):
            with self.subTest(theme=theme):
                template = {**TEMPLATE, 'tema': theme}
                validate(template, QUESTION)
                self.assertEqual(expand(template, QUESTION, 'MAT', 2)[1]['tema'], theme)
        for theme, answer in [('Minecraft', 'int'), ('futbol', 'bilinmeyen'), ('<oyun>', 'int'), (None, 'int')]:
            with self.subTest(theme=theme, answer=answer):
                with self.assertRaises(ValueError) as error:
                    validate({**TEMPLATE, 'tema': theme, 'cevap_bicimi': answer}, QUESTION)
                self.assertIn(f'tema={theme!r}', str(error.exception))
                self.assertIn(f'cevap_bicimi={answer!r}', str(error.exception))

    def test_review_rejection_and_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'data/subjects').mkdir(parents=True)
            (root / 'data/subjects/MAT.json').write_text(json.dumps([QUESTION]))
            output = root / 'out'
            with patch('variants_pipeline.runner.ROOT', root):
                client = MockClient(False)
                run(client, 'MAT', 1, output=output)
                self.assertFalse((output / 'MAT.json').exists())
                self.assertEqual(len(client.models), 2)
                run(client, 'MAT', 1, output=output)
                self.assertEqual(len(client.models), 2)

    def test_approved_written_and_resume(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'data/subjects').mkdir(parents=True)
            (root / 'data/subjects/MAT.json').write_text(json.dumps([QUESTION]))
            with patch('variants_pipeline.runner.ROOT', root):
                client = MockClient()
                run(client, 'MAT', 1, output=root / 'out')
                rows = json.loads((root / 'out/MAT.json').read_text())
                self.assertEqual(len(rows), 100)
                self.assertNotEqual(*client.models)
                run(client, 'MAT', 1, output=root / 'out')
                self.assertEqual(len(client.models), 2)


if __name__ == '__main__':
    unittest.main()
