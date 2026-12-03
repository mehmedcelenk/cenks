"""Generate original LGS questions from parsed, private MEB references."""
from __future__ import annotations
import argparse
from difflib import SequenceMatcher
import json
import random
import re
from pathlib import Path
import sys
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from llm_client import LLMClient, TokenBudgetExceeded  # noqa: E402

PARSED = ROOT / "data/lgs/parsed"
POOL = ROOT / "data/lgs/pool"
REJECTED = ROOT / "data/lgs/rejected"
SUBJECTS: dict[str, tuple[str, str]] = {
    "turkce": ("LGS_TURKCE", "Türkçe"),
    "matematik": ("LGS_MAT", "Matematik"),
    "fen": ("LGS_FEN", "Fen Bilimleri"),
    "inkilap": ("LGS_INKILAP", "T.C. İnkılap Tarihi ve Atatürkçülük"),
    "din": ("LGS_DIN", "Din Kültürü ve Ahlak Bilgisi"),
    "ingilizce": ("LGS_INGILIZCE", "İngilizce"),
}
SUBJECT_ORDER = tuple(SUBJECTS)
ID_BASE = 900_000_000
ID_STRIDE = 100_000


def decode_json(content: str) -> Any:
    text = content.strip()
    if text.startswith("{"):
        return json.loads(text)
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        raise ValueError("Sağlayıcı JSON döndürmedi")
    return json.loads(text[start:end + 1])


def parse_questions(content: str) -> list[dict[str, Any]]:
    payload = decode_json(content)
    if isinstance(payload, dict):
        payload = payload.get("questions", payload.get("sorular"))
    if not isinstance(payload, list):
        raise ValueError("Yanıtta questions dizisi yok")
    return payload


def load_references(subject: str) -> list[dict[str, Any]]:
    result: list[dict[str, Any]] = []
    if not PARSED.exists():
        return result
    for path in sorted(PARSED.glob("*.json")):
        if path.name == "index.json":
            continue
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            continue
        for item in record.get("questions", []):
            text = item.get("text")
            if item.get("subject") == subject and not item.get("needs_visual") and isinstance(text, str) and len(text.strip()) >= 80:
                result.append(item)
    return result


def question_key(value: str) -> str:
    return re.sub(r"\W+", " ", value.casefold()).strip()


def near_duplicate(question: str, previous: list[str]) -> bool:
    key = question_key(question)
    terms = key.split()
    grams = {" ".join(terms[i:i + 3]) for i in range(max(0, len(terms) - 2))}
    for old in previous:
        if key == old:
            return True
        old_terms = old.split()
        old_grams = {" ".join(old_terms[i:i + 3]) for i in range(max(0, len(old_terms) - 2))}
        if grams and old_grams and len(grams & old_grams) / len(grams | old_grams) >= 0.68:
            return True
        if len(key) >= 80 and abs(len(key) - len(old)) / max(len(key), len(old), 1) <= 0.18:
            if SequenceMatcher(None, key, old, autojunk=False).ratio() >= 0.84:
                return True
    return False


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    rows = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path.name}:{number}: bozuk JSON") from exc
        if isinstance(row, dict):
            rows.append(row)
    return rows


def append_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    if rows:
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("a", encoding="utf-8") as stream:
            for row in rows:
                stream.write(json.dumps(row, ensure_ascii=False) + "\n")


def prepare_candidate(raw: dict[str, Any]) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("soru nesnesi dict olmalı")
    question, choices = raw.get("soru"), raw.get("secenekler")
    if not isinstance(question, str) or not question.strip() or not isinstance(choices, dict):
        raise ValueError("soru veya secenekler eksik")
    if set(choices) != set("ABCD") or any(not isinstance(choices[k], str) or not choices[k].strip() for k in "ABCD"):
        raise ValueError("A-D seçenekleri dolu metin olmalı")
    answer = raw.get("dogru_cevap")
    if not isinstance(answer, str) or answer not in ("A", "B", "C", "D"):
        raise ValueError("dogru_cevap A/B/C/D olmalı")
    fields = [raw.get("ana_konu"), raw.get("alt_konu"), raw.get("ipucu")]
    if any(not isinstance(item, str) or not item.strip() for item in fields):
        raise ValueError("ana_konu, alt_konu ve kısa ipucu zorunlu")
    hint = fields[2].strip()
    if not hint.startswith("💡 İpucu:"):
        hint = "💡 İpucu: " + re.sub(r"^(?:ipucu\s*:\s*)", "", hint, flags=re.I)
    if len(hint.split()) > 22:
        raise ValueError("ipucu 22 kelimeyi aşmamalı")
    return {"soru": question.strip(), "secenekler": {k: choices[k].strip() for k in "ABCD"},
            "dogru_cevap": answer, "ana_konu": fields[0].strip(),
            "alt_konu": fields[1].strip(), "ipucu": hint}


def select_references(references: list[dict[str, Any]], limit: int = 3) -> list[dict[str, Any]]:
    return random.sample(references, min(limit, len(references)))


def generation_prompt(subject: str, count: int, refs: list[dict[str, Any]]) -> str:
    name = SUBJECTS[subject][1]
    language = "Soru kökü ve şıklar doğal İngilizce; ipucu kısa Türkçe olsun." if subject == "ingilizce" else "Türkçeyi doğal ve ölçülü kullan."
    refs_text = "\n\n".join(f"[{r['reference_source_id']}] {r['text'][:750]}" for r in refs)
    return f"""8. sınıf LGS {name} için {count} özgün, tek doğru cevaplı çoktan seçmeli soru üret.
Kaynak metinleri yalnız kazanım, konu ve ölçülen beceriyi anlamak için kullan. Kaynaktaki soru/şık cümlelerini, sayıları, kişi/yerleri, ayırt edici senaryoyu veya çözüm akışını kopyalama ya da yakın paraphrase etme. Her soruda yeni bağlam, yeni veri ve yeni akıl yürütme kur; kaynakla aynı soruyu farklı kelimelerle sorma. Sorular birbirinden de belirgin biçimde farklı olsun. Sıfır önkoşulla anlaşılır, çözülebilir, gereksiz uzatılmamış olsun. Oyun/marka adı kullanma. {language}
Her soru: soru, secenekler (A-D metin nesnesi), dogru_cevap (A/B/C/D), ana_konu, alt_konu, en çok 22 kelimelik ipucu (💡 İpucu: ile başlasın). Gerekçe, xray veya açıklama üretme.
Yalnız JSON: {{"questions":[{{"soru":"...","secenekler":{{"A":"...","B":"...","C":"...","D":"..."}}, "dogru_cevap":"A","ana_konu":"...","alt_konu":"...","ipucu":"💡 İpucu: ..."}}]}}
Kaynaklar (yalnız kazanım çıkarımı için; metinleri yeniden kullanma):
{refs_text}"""


def verification_prompt(subject: str, refs: list[dict[str, Any]], candidates: list[dict[str, Any]]) -> str:
    name = SUBJECTS[subject][1]
    refs_text = "\n\n".join(f"[{r['reference_source_id']}] {r['text'][:750]}" for r in refs)
    return f"""Bağımsız editör olarak {name} soru adaylarını denetle. Her biri için doğru cevap tek mi, soru çözülebilir mi, seviye 8. sınıfa uygun mu, ipucu cevabı doğrudan veriyor mu, MEB kaynağına özgü ifade/veri/senaryo/akıl yürütme kopyalanmış mı ve adaylar birbirinden belirgin farklı mı kontrol et. Şüpheli olanı reddet.
Yalnız JSON: {{"results":[{{"approved":true,"reason":"kısa"}}]}}; sonuç adedi ve sırası adaylarla aynı olsun.
Kaynaklar:
{refs_text}
Adaylar:
{json.dumps(candidates, ensure_ascii=False)}"""


def question_id(subject: str, sequence: int) -> int:
    return ID_BASE + (SUBJECT_ORDER.index(subject) + 1) * ID_STRIDE + sequence


def write_checkpoint(subject: str, accepted: int, attempted: int, client: LLMClient) -> None:
    POOL.mkdir(parents=True, exist_ok=True)
    path = POOL / f"{subject}.checkpoint.json"
    path.write_text(json.dumps({"subject": subject, "accepted": accepted, "attempted": attempted,
                                "run_id": client.run_id, "tokens_used": client.tokens_used},
                               ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def run_subject(subject: str, count: int, client: LLMClient, provider: str,
                verify_provider: str, resume: bool, candidate_limit: int) -> int:
    code, course = SUBJECTS[subject]
    refs = load_references(subject)
    pool_path = POOL / f"{subject}.jsonl"
    accepted = read_jsonl(pool_path)
    if accepted and not resume:
        raise ValueError(f"{pool_path} mevcut; sürdürmek için --resume kullanın")
    if len(accepted) >= count:
        print(f"{subject}: {len(accepted)}/{count} zaten tamam")
        return len(accepted)
    if not refs:
        raise ValueError(f"{subject}: needs_visual dışı referans yok; önce parse_pdfs.py")
    rejected_path = REJECTED / f"{subject}.jsonl"
    used_keys = [question_key(row.get("soru", "")) for row in accepted]
    attempted = 0
    while len(accepted) < count and attempted < candidate_limit:
        size = min(5, count - len(accepted), candidate_limit - attempted)
        selected_refs = select_references(refs)
        prompt = generation_prompt(subject, size, selected_refs)
        verify_input = LLMClient.estimate_tokens(json.dumps(selected_refs, ensure_ascii=False) + "x" * size * 1200)
        client.reserve((prompt, 2048), ("x" * verify_input * 3, 2048))
        try:
            generated = client.complete(prompt, provider=provider, max_output_tokens=2048)
            raw_items = parse_questions(generated.content)[:size]
        except (ValueError, json.JSONDecodeError, RuntimeError) as exc:
            print(f"{subject}: üretim partisi atlandı ({type(exc).__name__}: {exc})", flush=True)
            attempted += size
            continue
        attempted += size
        if not raw_items:
            continue
        candidates, candidate_refs, rejects = [], [], []
        for index, raw in enumerate(raw_items):
            try:
                candidate = prepare_candidate(raw)
                if near_duplicate(candidate["soru"], used_keys + [q["soru"] for q in candidates]):
                    raise ValueError("yerel yakın tekrar denetimi")
                candidates.append(candidate)
                candidate_refs.append(selected_refs[index % len(selected_refs)])
            except ValueError as exc:
                rejects.append({"subject": code, "candidate": raw, "reason": str(exc), "verified": False})
        if candidates:
            try:
                verify = client.complete(
                    verification_prompt(subject, selected_refs, candidates),
                    provider=verify_provider,
                    exclude_provider=generated.provider if verify_provider == "auto" else None,
                    max_output_tokens=2048, temperature=0.1,
                )
                result = decode_json(verify.content)
                results = result.get("results") if isinstance(result, dict) else None
                if not isinstance(results, list) or len(results) != len(candidates):
                    raise ValueError("Çift model doğrulaması geçersiz sonuç döndürdü")
            except (ValueError, json.JSONDecodeError, RuntimeError) as exc:
                print(f"{subject}: doğrulama partisi atlandı ({type(exc).__name__}: {exc})", flush=True)
                continue
            for candidate, source, verdict in zip(candidates, candidate_refs, results):
                if not isinstance(verdict, dict) or type(verdict.get("approved")) is not bool:
                    raise ValueError("Doğrulama onayı true/false olmalı")
                approved = verdict["approved"] and not near_duplicate(candidate["soru"], used_keys)
                if not approved:
                    rejects.append({"subject": code, "candidate": candidate,
                                    "reason": str(verdict.get("reason", "yakın tekrar/denetim reddi")),
                                    "verified": False})
                    continue
                record = {
                    "id": question_id(subject, len(accepted) + 1), "subject": code, "ders": course,
                    "ders_kodu": None, "soru_no": None, "soru": candidate["soru"],
                    "secenekler": candidate["secenekler"], "dogru_cevap": candidate["dogru_cevap"],
                    "ana_konu": candidate["ana_konu"], "alt_konu": candidate["alt_konu"],
                    "yil": None, "donem": None, "ipucu": candidate["ipucu"],
                    "dogru_nedeni": None, "soru_xray": None, "secenekler_xray": None,
                    "source_type": "ai_generated", "reference_source_id": source["reference_source_id"],
                    "license_status": "reference_only_not_republished",
                    "provider_used": generated.provider, "generator_model": generated.model,
                    "verifier_model": verify.model, "verified": True,
                }
                append_jsonl(pool_path, [record])
                accepted.append(record)
                used_keys.append(question_key(record["soru"]))
        append_jsonl(rejected_path, rejects)
        write_checkpoint(subject, len(accepted), attempted, client)
        print(f"{subject}: {len(accepted)}/{count}; ret={len(rejects)}; "
              f"token={client.tokens_used}/{client.max_tokens}; gen={generated.provider}/{generated.model}", flush=True)
    write_checkpoint(subject, len(accepted), attempted, client)
    return len(accepted)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--subject", choices=(*SUBJECTS, "all"), required=True)
    parser.add_argument("--count", type=int, default=10, help="Ders havuzundaki hedef toplam onaylı soru sayısı")
    parser.add_argument("--provider", choices=("auto", "evren", "nvidia"), default="auto")
    parser.add_argument("--verify-provider", choices=("auto", "evren", "nvidia"), default="auto")
    parser.add_argument("--nvidia-model", help="NVIDIA_MODEL env değerini geçersiz kılar")
    parser.add_argument("--max-tokens", type=int, default=8000, help="Çalıştırma başına toplam token üst sınırı")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--resume", action="store_true", help="Mevcut havuz/checkpoint'ten devam et")
    parser.add_argument("--candidate-limit", type=int, help="Bu çalıştırmada üretilecek aday üst sınırı")
    args = parser.parse_args()
    if args.count < 1 or args.max_tokens < 1 or (args.candidate_limit is not None and args.candidate_limit < 1):
        parser.error("count, max-tokens ve candidate-limit pozitif olmalı")
    subjects = list(SUBJECTS) if args.subject == "all" else [args.subject]
    if args.dry_run:
        for subject in subjects:
            current = len(read_jsonl(POOL / f"{subject}.jsonl"))
            refs = len(load_references(subject))
            print(f"DRY-RUN {subject}: {current}/{args.count} onaylı; {refs} metin referansı; "
                  "görsel sorular hariç; API çağrısı yok")
        return 0
    client = LLMClient(max_tokens=args.max_tokens, nvidia_model=args.nvidia_model)
    if not client.evren_key and not client.nvidia_key:
        raise SystemExit("EVREN_API_KEY veya NVIDIA_API_KEY env/.env içinde tanımlanmalı")
    candidate_limit = args.candidate_limit or max(5, args.count * 3)
    status = 0
    for subject in subjects:
        try:
            accepted = run_subject(subject, args.count, client, args.provider,
                                   args.verify_provider, args.resume, candidate_limit)
            if accepted < args.count:
                status = 2
        except TokenBudgetExceeded as exc:
            print(f"{subject}: güvenli duruş — {exc}", file=sys.stderr)
            return 2
    print(f"Çalışma tokenı: {client.tokens_used}/{client.max_tokens}; "
          "günlük kayıt: data/lgs/logs/llm_usage.jsonl")
    return status


if __name__ == "__main__":
    raise SystemExit(main())
