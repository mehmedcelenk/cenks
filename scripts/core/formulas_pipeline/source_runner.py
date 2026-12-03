"""Kaynak tohumlarını paketler halinde üret ve bağımsız denetle."""
import hashlib
import json
import logging

from requests.exceptions import RequestException

from .evren import MODELS
from .harvester import harvest
from .runner import near_duplicate, request_model, save
from .storage import ROOT, read
from .validation import validate

logger = logging.getLogger(__name__)
BATCH_SIZE = 6


def run_sources(client, subject, limit, dry):
    seeds = harvest(subject, dry=dry)
    catalog_path = ROOT / f'{subject}_web_formulas.json'
    state_path = ROOT / '_state' / f'{subject}_sources.json'
    catalog = read(catalog_path, [])
    state = read(state_path, {'done': [], 'next_index': 0})
    added = 0
    for start in range(0, len(seeds), BATCH_SIZE):
        batch = seeds[start:start + BATCH_SIZE]
        key = hashlib.sha256(json.dumps(batch, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
        if key in state['done']:
            continue
        if limit is not None and added >= limit:
            break
        index = state['next_index']
        prompt = (f'{subject} için aşağıdaki kaynak tohumlarına dayanarak 5–8 özgün, kısa, açık Türkçe '
                  'formül, kural veya ezber tekniği üret. Kaynak metnini kopyalama; yalnız doğrulanabilir '
                  'bilgileri kullan. JSON nesnesi olarak {"kayitlar":[...]} döndür. Her kayıtta '
                  'seviye (ilkokul/ortaokul/lise/yks), konu, ad, tip (formul/kural/ezber_teknigi), '
                  'ifade, degiskenler (metin dizisi), ne_zaman_kullanilir, nasil_bulunur, ipucu, '
                  'ornek alanları bulunmalı. Formül ifadesi KaTeX LaTeX olsun ve sayisal_kontroller '
                  'alanında [{"sol":"2*3","sag":"6"}] gibi ilişkili aritmetik örnekler ver. '
                  'Marka veya oyun adı kullanma. Tohumlar: ' + json.dumps(batch, ensure_ascii=False))
        try:
            response, producer = request_model(client, MODELS[index % 2], prompt)
            records = response.get('kayitlar') if isinstance(response, dict) else None
            if not isinstance(records, list) or not 5 <= len(records) <= 8:
                raise ValueError('Üretici 5–8 kayıt döndürmedi')
            candidates = []
            for raw in records:
                if (not isinstance(raw, dict) or not isinstance(raw.get('seviye'), str)
                        or not isinstance(raw.get('konu'), str)):
                    continue
                item = validate(raw, subject, raw.get('seviye'), raw.get('konu'))
                if item and not near_duplicate(item, catalog + [entry[1] for entry in candidates]):
                    candidates.append((raw, item))
            if candidates:
                verdict, _ = request_model(client, MODELS[1 - index % 2],
                    'Bu kayıtları bağımsız olarak bilimsel doğruluk, örnek, seviye, LaTeX ve '
                    'sayısal örneklerin formülle ilişkisi açısından denetle. Her kayıt için sırayla '
                    '{"dogru":true veya false,"gerekce":"..."} içeren '
                    '{"sonuclar":[...]} JSON döndür. Kayıtlar: '
                    + json.dumps([raw for raw, _ in candidates], ensure_ascii=False), exclude=producer)
                results = verdict.get('sonuclar') if isinstance(verdict, dict) else None
                if not isinstance(results, list) or len(results) != len(candidates):
                    raise ValueError('Doğrulayıcı sonuç sayısı uyuşmuyor')
                for (_, item), result in zip(candidates, results):
                    if (isinstance(result, dict) and result.get('dogru') is True
                            and isinstance(result.get('gerekce'), str) and result['gerekce'].strip()):
                        if limit is not None and added >= limit:
                            break
                        catalog.append(item)
                        added += 1
                        save(catalog_path, catalog, dry)
            # Limit paketi yarıda keserse tekrar çalıştırmada kalanlar denenebilir.
            if limit is None or added < limit:
                state['done'].append(key)
            state['next_index'] += 1
            save(state_path, state, dry)
        except (ValueError, RuntimeError, TimeoutError, RequestException) as exc:
            logger.warning('Kaynak paketi tamamlanamadı: %s', exc)
            break
    return {'subject': subject, 'tohum_sayisi': len(seeds), 'eklenen': added,
            'kayit_sayisi': len(catalog), 'tamamlanan_paketler': len(state['done'])}
