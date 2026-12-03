import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from requests.exceptions import ReadTimeout, RequestException

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from formulas_pipeline.runner import run_subject, request_model, normalize_curriculum, generate_curriculum
from formulas_pipeline.evren import MODELS
from formulas_pipeline.validation import validate
from formulas_pipeline.evren import request


class FakeClient:
    def __init__(self):
        self.models = []

    def chat_completion(self, messages, model, **kwargs):
        self.models.append(model)
        prompt = messages[0]['content']
        if 'müfredatı' in prompt:
            return '[{"seviye":"lise","sinif":"9","konu":"Ses"}]', {}
        if 'bağımsız' in prompt:
            return '{"dogru":true,"gerekce":"Uygun"}', {}
        return ('{"kayit":{"konu":"Ses","ad":"Kural","tip":"kural",'
                '"ifade":"Bir kural.","degiskenler":[],"ne_zaman_kullanilir":"Gerektiğinde.",'
                '"nasil_bulunur":"Mantıkla.","ipucu":"","ornek":"Örnek."}}'), {}


class PipelineTests(unittest.TestCase):
    def test_curriculum_normalizes_supported_wrappers_and_rejects_invalid_rows(self):
        topic = {'seviye': ' lise ', 'sinif': 9, 'konu': ' Ses '}
        expected = [{'seviye': 'lise', 'sinif': '9', 'konu': 'Ses'}]
        for response in ([topic], {'topics': [topic]}, {'konular': [topic]},
                         {'mufredat': {'konular': [topic]}}, {'müfredat': [topic]}):
            with self.subTest(response=response):
                self.assertEqual(normalize_curriculum(response), expected)
        for response in ([], {}, {'topics': []}, [topic, {}], [{'seviye': 'lise', 'sinif': True, 'konu': 'Ses'}]):
            with self.subTest(response=response):
                self.assertIsNone(normalize_curriculum(response))

    def test_curriculum_retries_with_fallback_models_and_stops_after_three(self):
        topic = {'seviye': 'lise', 'sinif': '9', 'konu': 'Ses'}
        with patch('formulas_pipeline.runner.request', side_effect=[[], {'topics': []}, {'konular': [topic]}]) as call, \
             self.assertLogs('formulas_pipeline.runner', level='WARNING'):
            self.assertEqual(generate_curriculum(None, 'FIZ', 'FIZ'), [topic])
        self.assertEqual([c.args[1] for c in call.call_args_list], list(MODELS))
        with patch('formulas_pipeline.runner.request', return_value={}) as call, \
             self.assertLogs('formulas_pipeline.runner', level='WARNING'):
            with self.assertRaisesRegex(ValueError, 'üç denemede'):
                generate_curriculum(None, 'FIZ', 'FIZ')
        self.assertEqual(call.call_count, 3)

    def test_evren_recovers_latex_escapes(self):
        client = FakeClient()
        response = r'{"formula":"\frac{1}{\sqrt{x}}", "newline":"a\nb"}'
        with patch.object(client, 'chat_completion', return_value=(response, {})) as chat:
            result = request(client, 'model', 'prompt')
        self.assertEqual(result, {'formula': r'\frac{1}{\sqrt{x}}', 'newline': 'a\nb'})
        self.assertEqual(chat.call_count, 1)

    def test_evren_retries_unrecoverable_json(self):
        client = FakeClient()
        with patch('formulas_pipeline.evren.time.sleep') as sleep, \
             patch.object(client, 'chat_completion', return_value=('{"broken":', {})) as chat:
            with self.assertRaises(json.JSONDecodeError):
                request(client, 'model', 'prompt')
        self.assertEqual(chat.call_count, 5)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [4, 8, 16, 32])

    def test_evren_recovers_prefixed_json_and_retries_then_succeeds(self):
        client = FakeClient()
        with patch('formulas_pipeline.evren.time.sleep'), \
             patch.object(client, 'chat_completion', side_effect=[('{"broken":', {}),
                 (r'Yanıt: {"formula":"\sqrt{x}"} son', {})]) as chat:
            self.assertEqual(request(client, 'model', 'prompt'), {'formula': r'\sqrt{x}'})
        self.assertEqual(chat.call_count, 2)

    def test_invalid_json_skips_topic_for_producer_and_validator(self):
        topics = [{'seviye': 'lise', 'sinif': '9', 'konu': name} for name in ('İlk', 'Sonraki')]
        for role in ('producer', 'validator'):
            with self.subTest(role=role):
                client = FakeClient()
                original = client.chat_completion
                calls = []
                def chat(messages, model, **kwargs):
                    prompt = messages[0]['content']
                    calls.append(prompt)
                    if 'Sonraki için' in prompt:
                        return '{"kayit": null}', {}
                    if (role == 'producer' and 'İlk için' in prompt) or (role == 'validator' and 'bağımsız' in prompt):
                        return '{"broken":', {}
                    content, metadata = original(messages, model, **kwargs)
                    return content.replace('Ses', 'İlk'), metadata
                def read_fixture(path, default):
                    return topics if path.parent.name == '_curriculum_map' else default
                with patch.object(client, 'chat_completion', side_effect=chat), \
                     patch('formulas_pipeline.evren.time.sleep'), \
                     patch('formulas_pipeline.runner.read', side_effect=read_fixture), \
                     self.assertLogs('formulas_pipeline.runner', level='WARNING'):
                    report = run_subject(client, 'TDE', None, True, True)
                self.assertIn('lise|İlk', report['incomplete_topics'])
                self.assertEqual(report['tamamlanan_konular'], 1)
                self.assertEqual(sum('bağımsız' in p if role == 'validator' else 'İlk için' in p for p in calls), 5)
                self.assertTrue(any('Sonraki için' in p for p in calls))

    def test_evren_retries_transient_errors_without_real_calls(self):
        errors = [RuntimeError('429'), RuntimeError('503'),
                  RuntimeError('EVREN Chat hız sınırı nedeniyle tamamlanamadı.'),
                  ReadTimeout('timeout'), TimeoutError('timeout'), RequestException('network')]
        for error in errors:
            with self.subTest(error=error), patch('formulas_pipeline.evren.time.sleep') as sleep:
                client = FakeClient()
                with patch.object(client, 'chat_completion', side_effect=[error, ('{"ok": true}', {})]) as chat:
                    self.assertEqual(request(client, 'model', 'prompt'), {'ok': True})
                self.assertEqual(chat.call_count, 2)
                sleep.assert_called_once_with(4)

    def test_evren_exhaustion_and_permanent_error(self):
        client = FakeClient()
        with patch('formulas_pipeline.evren.time.sleep') as sleep, \
             patch.object(client, 'chat_completion', side_effect=ReadTimeout('timeout')) as chat:
            with self.assertRaises(ReadTimeout):
                request(client, 'model', 'prompt')
        self.assertEqual(chat.call_count, 5)
        self.assertEqual([call.args[0] for call in sleep.call_args_list], [4, 8, 16, 32])
        with patch('formulas_pipeline.evren.time.sleep') as sleep, \
             patch.object(client, 'chat_completion', side_effect=RuntimeError('invalid')) as chat:
            with self.assertRaisesRegex(RuntimeError, 'invalid'):
                request(client, 'model', 'prompt')
        self.assertEqual(chat.call_count, 1)
        sleep.assert_not_called()

    def test_dry_run_uses_distinct_models(self):
        client = FakeClient()
        with patch('formulas_pipeline.runner.read', side_effect=lambda path, default: default), \
             patch('formulas_pipeline.runner.write') as write:
            report = run_subject(client, 'TDE', 1, True, True)
        self.assertEqual(report['kayit_sayisi'], 1)
        self.assertNotEqual(client.models[-1], client.models[-2])
        self.assertEqual(client.models, ['qwen3.8-flash-next', 'qwen3.8-flash-next', 'gemma-4-31b'])
        write.assert_not_called()

    def test_rate_limit_fallback_keeps_models_distinct(self):
        for failed_role in ('producer', 'validator'):
            with self.subTest(failed_role=failed_role):
                client = FakeClient()
                original = client.chat_completion
                def chat(messages, model, **kwargs):
                    prompt = messages[0]['content']
                    role = 'validator' if 'bağımsız' in prompt else 'producer'
                    if 'müfredatı' not in prompt and role == failed_role and model != 'deepseek-v4.1-flash':
                        raise RuntimeError('429')
                    return original(messages, model, **kwargs)
                with patch.object(client, 'chat_completion', side_effect=chat), \
                     patch('formulas_pipeline.evren.time.sleep'), \
                     patch('formulas_pipeline.runner.read', side_effect=lambda path, default: default):
                    report = run_subject(client, 'TDE', 1, True, True)
                self.assertEqual(report['kayit_sayisi'], 1)
                self.assertIn('deepseek-v4.1-flash', client.models[-2:])
                self.assertNotEqual(client.models[-1], client.models[-2])

    def test_rate_limit_never_falls_back_to_producer(self):
        with patch('formulas_pipeline.runner.request', side_effect=RuntimeError('429')) as call:
            with self.assertRaisesRegex(RuntimeError, '429'):
                request_model(None, 'gemma-4-31b', 'prompt', exclude='deepseek-v4.1-flash')
        self.assertEqual(call.call_count, 1)

    def test_other_errors_do_not_use_fallback(self):
        with patch('formulas_pipeline.runner.request', side_effect=RuntimeError('503')) as call:
            with self.assertRaisesRegex(RuntimeError, '503'):
                request_model(None, 'qwen3.8-flash-next', 'prompt')
        self.assertEqual(call.call_count, 1)

    def test_rejections_continue_and_prompt_contains_known_names(self):
        topics = [{'seviye': 'lise', 'sinif': '9', 'konu': name} for name in ('İlk', 'Sonraki')]
        existing = {'konu': 'İlk', 'seviye': 'lise', 'ad': 'Bilinen ad', 'ifade': 'Bir kural.'}
        prompts = []
        def read_fixture(path, default):
            if path.name == 'TDE_formulas.json':
                return [existing.copy()]
            if path.parent.name == '_curriculum_map':
                return topics
            return default

        def fake_request(client, model, prompt):
            prompts.append(prompt)
            if 'bağımsız' in prompt:
                return {'dogru': True, 'gerekce': 'Uygun'}
            if 'Sonraki için' in prompt:
                return {'kayit': None}
            return {'kayit': {}}

        with patch('formulas_pipeline.runner.read', side_effect=read_fixture), \
             patch('formulas_pipeline.runner.request', side_effect=fake_request), \
             patch('formulas_pipeline.runner.write') as write, \
             self.assertLogs('formulas_pipeline.runner', level='WARNING') as logs:
            report = run_subject(None, 'TDE', None, True, False)
        self.assertEqual(len(logs.output), 5)
        self.assertIn('lise|İlk', report['incomplete_topics'])
        self.assertEqual(report['tamamlanan_konular'], 1)
        self.assertTrue(any('Sonraki için' in prompt for prompt in prompts))
        self.assertIn(json.dumps(['Bilinen ad'], ensure_ascii=False), prompts[0])
        state = [args.args[1] for args in write.call_args_list if args.args[0].parent.name == '_state'][-1]
        self.assertNotIn('lise|İlk', state['done'])
        self.assertIn('lise|Sonraki', state['done'])

    def test_invalid_formula_is_rejected(self):
        raw = {'konu': 'Ses', 'ad': 'Hatalı', 'tip': 'formul', 'ifade': r'\badcommand',
               'degiskenler': [], 'ne_zaman_kullanilir': 'Bir durumda.', 'nasil_bulunur': 'Mantıkla.',
               'ipucu': '', 'ornek': 'Örnek.', 'sayisal_kontroller': [{'sol': '2+2', 'sag': '5'}]}
        self.assertIsNone(validate(raw, 'TDE', 'lise', 'Ses'))


if __name__ == '__main__':
    unittest.main()
