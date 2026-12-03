"""Ders haritası, aday üretimi ve bağımsız kayıt doğrulaması."""
import json
import logging
from difflib import SequenceMatcher

from requests.exceptions import RequestException

from .evren import MODELS, rate_limited, request
from .storage import ROOT, read, write
from .validation import normalized, validate

logger = logging.getLogger(__name__)

PILOT = {
    'MAT': 'lise geometri, trigonometri ve olasılık',
    'FIZ': 'lise fizik',
    'TDE': 'sert ünsüzler, ünlü ve ünsüz uyumları',
    'TAR': 'tarih sıralamaları ve ezber teknikleri',
}


def request_model(client, model, prompt, exclude=None):
    try:
        return request(client, model, prompt), model
    except (RuntimeError, TimeoutError, RequestException) as exc:
        fallback = MODELS[2]
        if not rate_limited(exc) or fallback in (model, exclude):
            raise
        return request(client, fallback, prompt), fallback


def near_duplicate(item, existing):
    for old in existing:
        if old['seviye'] != item['seviye']:
            continue
        name = SequenceMatcher(None, normalized(old['ad']), normalized(item['ad'])).ratio()
        expression = SequenceMatcher(None, normalized(old['ifade']), normalized(item['ifade'])).ratio()
        if name >= 0.9 and expression >= 0.9:
            return True
    return False


def save(path, value, dry):
    if not dry:
        write(path, value)


def normalize_curriculum(response):
    if isinstance(response, dict):
        for key in ('topics', 'konular', 'mufredat', 'müfredat'):
            if key in response:
                result = normalize_curriculum(response[key])
                if result:
                    return result
        return None
    if not isinstance(response, list) or not response:
        return None
    result = []
    for topic in response:
        if not isinstance(topic, dict):
            return None
        level, grade, name = (topic.get(key) for key in ('seviye', 'sinif', 'konu'))
        if (not isinstance(level, str) or level.strip() not in ('ilkokul', 'ortaokul', 'lise', 'yks')
                or not isinstance(grade, (str, int)) or isinstance(grade, bool)
                or not str(grade).strip() or not isinstance(name, str) or not name.strip()):
            return None
        result.append({**topic, 'seviye': level.strip(), 'sinif': str(grade).strip(), 'konu': name.strip()})
    return result


def generate_curriculum(client, subject, scope):
    prompt = (f'{subject} için {scope} kapsamındaki müfredatı sınıf ve konu düzeyinde listele. '
              'Yalnız JSON dizisi döndür: [{"seviye":"lise","sinif":"9", "konu":"..."}]. '
              'seviye sadece ilkokul, ortaokul, lise veya yks olsun; aynı konu bir kez geçsin.')
    for model in MODELS[:3]:
        try:
            curriculum = normalize_curriculum(request(client, model, prompt))
        except json.JSONDecodeError:
            curriculum = None
        except (RuntimeError, TimeoutError, RequestException) as exc:
            if not rate_limited(exc):
                raise
            curriculum = None
        if curriculum:
            return curriculum
        logger.warning('Müfredat haritası %s modeliyle üretilemedi; sonraki deneme değerlendiriliyor.', model)
    raise ValueError('Müfredat haritası üç denemede boş veya geçersiz geldi.')


def run_subject(client, subject, limit, pilot, dry):
    catalog_path = ROOT / f'{subject}_formulas.json'
    map_path = ROOT / '_curriculum_map' / f'{subject}.json'
    state_path = ROOT / '_state' / f'{subject}.json'
    report_path = ROOT / '_coverage' / f'{subject}.json'
    scope = PILOT.get(subject, subject) if pilot else subject
    scope_id = f'pilot:{scope}' if pilot else 'full'
    state = read(state_path, {'scope': scope_id, 'done': [], 'next_index': 0})
    if state.get('scope') != scope_id:
        raise ValueError('Mevcut checkpoint farklı kapsamda; dosyayı koruyarak ayrı çalışma yapın.')
    catalog = read(catalog_path, [])
    curriculum = read(map_path, None)
    if curriculum is None:
        curriculum = generate_curriculum(client, subject, scope)
        save(map_path, curriculum, dry)
    incomplete = state.setdefault('incomplete_topics', {})
    added = 0
    for topic in curriculum:
        key = f"{topic['seviye']}|{topic['konu']}"
        if key in state['done']:
            continue
        if limit is not None and added >= limit:
            break
        rejected = 0
        while limit is None or added < limit:
            index = state['next_index']
            producer = MODELS[index % 2]
            names = [c['ad'] for c in catalog if c['konu'] == topic['konu'] and c['seviye'] == topic['seviye']]
            prompt = (f"{subject}, {topic['seviye']}, {topic['konu']} için henüz listelenmemiş "
                      'tek bir doğru formül, kural veya ezber tekniği üret. '
                      'JSON nesnesi döndür: {"kayit": {...}}; konu tükendiyse {"kayit": null}. '
                      'Alanlar: konu, ad, tip (formul/kural/ezber_teknigi), ifade, '
                      'degiskenler (metin dizisi), ne_zaman_kullanilir, nasil_bulunur, ipucu, ornek. '
                      f"konu tam olarak {topic['konu']} olmalı. Formülde ifade KaTeX LaTeX olsun; "
                      'sayisal_kontroller alanında [{"sol":"2*3", "sag":"6"}] gibi '
                      'formüle bağlı gerçek aritmetik örnekler ver. Marka veya oyun adı kullanma. '
                      'Bu konuda zaten üretilmiş adlar (bunları tekrarlama): ' + json.dumps(names, ensure_ascii=False))
            try:
                response, producer = request_model(client, producer, prompt)
            except json.JSONDecodeError:
                incomplete[key] = 'Aday yanıtı beş denemede de ayrıştırılamadı.'
                logger.warning('%s: aday reddedildi: %s', key, incomplete[key])
                save(state_path, state, dry)
                break
            if not isinstance(response, dict) or 'kayit' not in response:
                raise ValueError('Aday yanıtında kayit alanı gerekli.')
            raw = response['kayit']
            if raw is None:
                state['done'].append(key)
                incomplete.pop(key, None)
                save(state_path, state, dry)
                break
            accepted = False
            item = validate(raw, subject, topic['seviye'], topic['konu'])
            reason = 'yerel şema, LaTeX veya sayısal doğrulama başarısız'
            if item and near_duplicate(item, catalog):
                reason = 'mevcut kayıtla ad ve ifade bakımından tekrar'
            elif item:
                try:
                    verdict, _ = request_model(client, MODELS[1 - index % 2],
                        'Bu kaydı bağımsız ve titizlikle denetle: bilimsel doğruluk, örnek, '
                        'seviye, LaTeX ve ezber tekniğinin güvenilirliği. Sayısal örneklerin '
                        'formülle gerçekten ilişkili olduğunu da kontrol et. Yalnız JSON döndür: '
                        '{"dogru":true veya false,"gerekce":"..."}. Kayıt: '
                        + json.dumps(raw, ensure_ascii=False), exclude=producer)
                except json.JSONDecodeError:
                    incomplete[key] = 'Doğrulayıcı yanıtı beş denemede de ayrıştırılamadı.'
                    logger.warning('%s: aday reddedildi: %s', key, incomplete[key])
                    save(state_path, state, dry)
                    break
                reason = ('bağımsız doğrulayıcı: ' + str(verdict.get('gerekce', 'gerekçe yok'))
                          if isinstance(verdict, dict) else 'bağımsız doğrulayıcı yanıtı geçersiz')
                if isinstance(verdict, dict) and verdict.get('dogru') is True and isinstance(verdict.get('gerekce'), str) and verdict['gerekce'].strip():
                    accepted = True
                    catalog.append(item)
                    added += 1
                    save(catalog_path, catalog, dry)
            state['next_index'] += 1
            save(state_path, state, dry)
            rejected = 0 if accepted else rejected + 1
            if not accepted:
                logger.warning('%s: aday reddedildi (%s/5): %s', key, rejected, reason)
            if rejected >= 5:
                incomplete[key] = 'Art arda beş aday reddedildi; konu tamamlanmadı.'
                save(state_path, state, dry)
                break
        if limit is not None and added >= limit:
            break
    report = {'subject': subject, 'konu_sayisi': len(curriculum), 'kayit_sayisi': len(catalog),
              'bos_konular': [t for t in curriculum if not any(
                  c['seviye'] == t['seviye'] and c['konu'] == t['konu'] for c in catalog)],
              'tamamlanan_konular': len(state['done']),
              'incomplete_topics': dict(incomplete)}
    save(report_path, report, dry)
    return report
