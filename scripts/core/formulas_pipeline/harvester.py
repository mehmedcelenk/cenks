"""Halka açık MediaWiki ve yerel salt-okunur kaynaklardan konu tohumları."""
import logging
import re
import time
from pathlib import Path

import requests

from .storage import ROOT, read, write

logger = logging.getLogger(__name__)
DATA = ROOT.parent
QUERIES = {
    'MAT': ['geometri formülleri', 'trigonometri özdeşlikleri', 'olasılık'],
    'FIZ': ['hareket denklemleri', 'elektrik yasaları', 'enerji korunumu'],
    'KIM': ['kimyasal tepkime denklemleri', 'mol kavramı', 'gaz yasaları'],
    'BIO': ['kalıtım kuralları', 'fotosentez', 'hücre bölünmesi'],
    'TDE': ['ses olayları', 'ünsüz benzeşmesi', 'fıstıkçı şahap', 'ünlü uyumu', 'söz sanatları'],
    'TAR': ['Osmanlı antlaşmaları', 'Türk inkılabı kronolojisi'],
    'COG': ['harita ölçeği', 'iklim', 'nüfus yoğunluğu'],
    'FEL': ['mantık ilkeleri', 'felsefe akımları', 'bilgi felsefesi'],
    'DIN': ['İslam inanç esasları', 'ibadet', 'ahlak ilkeleri'],
}
ENDPOINTS = ('https://tr.wikipedia.org/w/api.php', 'https://tr.wikibooks.org/w/api.php')
SIGNAL = re.compile(r'formül|formul|kural|ezber|özdeşlik|yasası|denklemi|bağıntı', re.I)


def local_seeds(subject, data=DATA):
    seeds = []
    concepts = data / 'concepts' / f'{subject}_concepts.json'
    try:
        rows = read(concepts, [])
        for row in rows if isinstance(rows, list) else []:
            if not isinstance(row, dict):
                continue
            title, description = row.get('term', ''), row.get('tanim', '')
            if isinstance(title, str) and isinstance(description, str) and SIGNAL.search(title + ' ' + description):
                seeds.append({'title': title, 'text': description[:600], 'source': str(concepts.relative_to(data.parent))})
    except (OSError, ValueError) as exc:
        logger.warning('Yerel kavram kaynağı okunamadı: %s', exc)
    books = data / 'books'
    if books.exists():
        for path in sorted(books.rglob('*.md')):
            if subject.casefold() not in str(path.relative_to(books)).casefold():
                continue
            try:
                for line in path.read_text(encoding='utf-8').splitlines():
                    if line.startswith('#') and SIGNAL.search(line):
                        seeds.append({'title': line.lstrip('# ').strip(), 'text': '',
                                      'source': str(path.relative_to(data.parent))})
            except (OSError, UnicodeError) as exc:
                logger.warning('Yerel kitap okunamadı: %s', exc)
    return seeds


def harvest(subject, *, data=DATA, cache_root=ROOT, session=None, delay=1.0, dry=False):
    if subject not in QUERIES:
        raise ValueError(f'Desteklenmeyen ders: {subject}')
    cache = cache_root / '_harvest' / f'{subject}.json'
    if cache.exists():
        return read(cache, [])
    seeds = local_seeds(subject, data)
    http = session or requests.Session()
    headers = {'User-Agent': 'AOL-Dijital-Kitapcik-FormulaHarvester/1.0 (educational research)'}
    failed = False
    for endpoint in ENDPOINTS:
        for query in QUERIES[subject]:
            try:
                response = http.get(endpoint, params={'action': 'query', 'generator': 'search',
                    'gsrsearch': query, 'gsrlimit': 3, 'prop': 'extracts', 'explaintext': 1,
                    'exintro': 1, 'format': 'json', 'formatversion': 2}, headers=headers, timeout=10)
                response.raise_for_status()
                payload = response.json()
                if 'error' in payload:
                    raise ValueError('MediaWiki API hatası')
                for page in payload.get('query', {}).get('pages', []):
                    if page.get('title') and page.get('extract'):
                        seeds.append({'title': page['title'], 'text': page['extract'][:1200],
                                      'source': endpoint, 'pageid': page.get('pageid')})
            except (requests.RequestException, ValueError, TypeError, KeyError) as exc:
                logger.warning('Kaynak erişimi başarısız (%s): %s', endpoint, exc)
                failed = True
                break
            finally:
                if delay:
                    time.sleep(delay)
    unique = []
    seen = set()
    for seed in seeds:
        key = (seed['source'], seed['title'].casefold())
        if key not in seen:
            seen.add(key)
            unique.append(seed)
    # Geçici ağ hatası boş/eksik sonuçları kalıcı önbelleğe dönüştürmesin.
    if not dry and not failed:
        write(cache, unique)
    return unique
