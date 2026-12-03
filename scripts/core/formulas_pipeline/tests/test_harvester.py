import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import requests

from formulas_pipeline.harvester import harvest
from formulas_pipeline.source_runner import run_sources


def record(index):
    return {'seviye': 'lise', 'konu': 'Ses', 'ad': f'Kural {index}', 'tip': 'kural',
            'ifade': f'İfade {index}', 'degiskenler': [], 'ne_zaman_kullanilir': 'Gerektiğinde',
            'nasil_bulunur': 'İnceleyerek', 'ipucu': '', 'ornek': 'Örnek'}


class HarvestTests(unittest.TestCase):
    def test_http_local_cache_and_user_agent(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = root / 'data'
            (data / 'concepts').mkdir(parents=True)
            (data / 'concepts' / 'TDE_concepts.json').write_text(json.dumps([
                {'term': 'Yerel kural', 'tanim': 'Kural açıklaması'}]), encoding='utf-8')
            book = data / 'books' / 'TDE'
            book.mkdir(parents=True)
            (book / 'kitap.md').write_text('# Yazım kuralı\nMetin', encoding='utf-8')
            response = Mock()
            response.json.return_value = {'query': {'pages': [{'title': 'Ses', 'extract': 'Özet', 'pageid': 1}]}}
            session = Mock()
            session.get.return_value = response
            seeds = harvest('TDE', data=data, cache_root=root, session=session, delay=0)
            self.assertEqual(len(seeds), 4)
            self.assertIn('User-Agent', session.get.call_args.kwargs['headers'])
            self.assertEqual(session.get.call_count, 10)
            session.reset_mock()
            self.assertEqual(harvest('TDE', data=data, cache_root=root, session=session, delay=0), seeds)
            session.get.assert_not_called()

    def test_network_failure_does_not_cache_incomplete_result(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            session = Mock()
            session.get.side_effect = requests.ConnectionError('offline')
            with self.assertLogs('formulas_pipeline.harvester', level='WARNING'):
                self.assertEqual(harvest('MAT', data=root, cache_root=root, session=session, delay=0), [])
            self.assertFalse((root / '_harvest' / 'MAT.json').exists())

    def test_batch_verification_checkpoint_and_deduplication(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            normal_catalog = root / 'TDE_formulas.json'
            normal_catalog.write_text('[{"existing": true}]', encoding='utf-8')
            seeds = [{'title': str(i), 'text': '', 'source': 'test'} for i in range(6)]
            calls = []
            def request(client, model, prompt, exclude=None):
                calls.append((model, prompt, exclude))
                if exclude:
                    return {'sonuclar': [{'dogru': i != 1, 'gerekce': 'Kontrol edildi'} for i in range(6)]}, model
                return {'kayitlar': [record(i) for i in range(6)]}, model
            with patch('formulas_pipeline.source_runner.ROOT', root), \
                 patch('formulas_pipeline.source_runner.harvest', return_value=seeds), \
                 patch('formulas_pipeline.source_runner.request_model', side_effect=request):
                result = run_sources(None, 'TDE', None, False)
                self.assertEqual(result['eklenen'], 5)
                self.assertNotEqual(calls[0][0], calls[1][0])
                self.assertEqual(calls[1][2], calls[0][0])
                self.assertEqual(run_sources(None, 'TDE', None, False)['eklenen'], 0)
                self.assertEqual(len(calls), 2)
                self.assertEqual(len(json.loads((root / 'TDE_web_formulas.json').read_text())), 5)
                self.assertEqual(json.loads(normal_catalog.read_text()), [{'existing': True}])

    def test_invalid_batch_is_not_checkpointed(self):
        with tempfile.TemporaryDirectory() as tmp, \
             patch('formulas_pipeline.source_runner.ROOT', Path(tmp)), \
             patch('formulas_pipeline.source_runner.harvest', return_value=[{'title': 'x'}]), \
             patch('formulas_pipeline.source_runner.request_model', return_value=({'kayitlar': []}, 'model')), \
             self.assertLogs('formulas_pipeline.source_runner', level='WARNING'):
            result = run_sources(None, 'MAT', None, False)
            self.assertEqual(result['tamamlanan_paketler'], 0)


if __name__ == '__main__':
    unittest.main()
