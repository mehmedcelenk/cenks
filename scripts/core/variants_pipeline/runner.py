"""Resume-safe production orchestration; rejected templates never reach output."""
import json
import os
import re
from pathlib import Path
from .engine import expand, validate
from .model import generate, review

ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / 'data/games/variants'


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + '.tmp')
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    os.replace(tmp, path)


def load_state(path):
    if not path.exists():
        return {}
    try:
        state = json.loads(path.read_text(encoding='utf-8'))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return {}
    if not isinstance(state, dict):
        return {}
    return {str(key): value for key, value in state.items()
            if isinstance(value, dict) and value.get('durum') in ('kabul', 'ret')}


def pilot_candidates(questions, subject):
    if subject not in ('MAT', 'FIZ'):
        raise ValueError('Pilot yalnız MAT veya FIZ için kullanılabilir')
    words = ('küme',) if subject == 'MAT' else ('hız', 'yol', 'zaman', 'enerji', 'kuvvet')
    number = r'[+-]?\d+(?:[.,]\d+)?'
    fraction = rf'(?:{number}|{number}\s*/\s*{number}|\\(?:d?frac)\{{{number}\}}\{{{number}\}})'
    answer_pattern = re.compile(rf'(?:{fraction}|\{{\s*(?:{number}(?:\s*,\s*{number})*)?\s*\}})')
    candidates = []
    for question in questions:
        options = question.get('secenekler')
        if question.get('sekilli') or not isinstance(options, dict):
            continue
        answer = options.get(question.get('dogru_cevap'))
        if not isinstance(answer, str):
            continue
        answer = answer.strip().strip('$').replace('\\{', '{').replace('\\}', '}').strip()
        if not answer_pattern.fullmatch(answer):
            continue
        text = ' '.join(str(question.get(key) or '') for key in ('ana_konu', 'alt_konu', 'soru')).lower()
        body = str(question.get('soru') or '')
        integer = bool(re.fullmatch(r'[+-]?\d+', answer))
        clean = not re.search(r'\\(?:begin|includegraphics|tikz)|<[^>]+>|\n\s*\n', body)
        lines = len([line for line in body.splitlines() if line.strip()])
        rank = (not any(re.search(r'\b' + re.escape(word), body.lower()) for word in words),
                not integer, not clean, lines > 2, len(body),
                not any(word in text for word in words))
        candidates.append((rank, question))
    return [question for _, question in sorted(candidates, key=lambda item: item[0])]


def run(client, subject, limit, pilot=False, dry_run=False, output=OUTPUT):
    if not subject.isascii() or not subject.replace('_', '').isalnum() or subject.upper() != subject:
        raise ValueError('Geçersiz ders kodu')
    questions = json.loads((ROOT / 'data/subjects' / (subject + '.json')).read_text(encoding='utf-8'))
    state_path = output / (subject + '.state.json')
    result_path = output / (subject + '.json')
    state = load_state(state_path)
    rows = json.loads(result_path.read_text(encoding='utf-8')) if result_path.exists() else []
    completed = {str(row['parent_question_id']) for row in rows}
    if pilot:
        questions = pilot_candidates(questions, subject)
    target_parents = 2 if pilot and subject == 'MAT' else 1 if pilot else limit
    target_count = 100 if subject == 'MAT' and pilot else 30 if pilot else 100
    accepted = len(completed)
    if dry_run:
        print(f'{subject}: {len(questions)} aday; hedef {target_parents} ebeveyn, {target_count} varyant/ebeveyn')
        return
    for question in questions:
        if accepted >= target_parents:
            break
        qid = str(question['id'])
        if qid in state or qid in completed:
            continue
        try:
            if question.get('sekilli'):
                raise ValueError('Şekilli soru desteklenmiyor')
            source = {key: question.get(key) for key in ('id', 'soru', 'secenekler', 'dogru_cevap')}
            try:
                template, used_model = generate(client, source)
                if 'atla' not in template:
                    validate(template, question)
                    approved, reason = review(client, source, template, used_model)
            except Exception as error:
                print(f'{subject}/{qid}: İşlem hatası, sonra tekrar denenecek: {error}')
                continue
            if 'atla' in template:
                raise ValueError(str(template['atla']))
            if not approved:
                raise ValueError('Bağımsız denetim reddi: ' + reason)
            variants = expand(template, question, subject, target_count)
            if len(variants) < target_count:
                raise ValueError(f'Yeterli benzersiz varyant yok: {len(variants)}/{target_count}')
            rows.extend(variants)
            save(result_path, rows)
            state[qid] = {'durum': 'kabul', 'adet': len(variants)}
            accepted += 1
            print(f'{subject}/{qid}: kabul ({len(variants)} varyant)')
        except (ValueError, KeyError, TypeError, ZeroDivisionError, SyntaxError, OverflowError, TimeoutError) as error:
            state[qid] = {'durum': 'ret', 'neden': str(error)}
            print(f'{subject}/{qid}: {error}')
        save(state_path, state)
    print(f'{subject}: {accepted}/{target_parents} ebeveyn, {len(rows)} varyant')
