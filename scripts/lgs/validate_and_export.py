"""Validate the LGS pool and export schema-compatible files to data/subjects/."""
from __future__ import annotations
import argparse
import json
import os
from pathlib import Path
import tempfile
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
POOL = ROOT / "data/lgs/pool"
SUBJECT_DIR = ROOT / "data/subjects"
SUBJECTS = {
    "turkce": "LGS_TURKCE", "matematik": "LGS_MAT", "fen": "LGS_FEN",
    "inkilap": "LGS_INKILAP", "din": "LGS_DIN", "ingilizce": "LGS_INGILIZCE",
}
REQUIRED = {
    "id", "subject", "ders", "ders_kodu", "soru_no", "soru", "secenekler",
    "dogru_cevap", "ana_konu", "alt_konu", "yil", "donem", "ipucu",
    "dogru_nedeni", "soru_xray", "secenekler_xray", "source_type",
    "reference_source_id", "license_status", "provider_used", "generator_model",
    "verifier_model", "verified",
}


def read_pool(subject: str) -> list[dict[str, Any]]:
    path = POOL / f"{subject}.jsonl"
    if not path.exists():
        return []
    rows = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path.name}:{line_number}: JSON bozuk") from exc
        if not isinstance(row, dict):
            raise ValueError(f"{path.name}:{line_number}: nesne bekleniyordu")
        rows.append(row)
    return rows


def validate(row: dict[str, Any], expected_subject: str) -> None:
    missing = REQUIRED - row.keys()
    if missing:
        raise ValueError(f"{row.get('id')}: alan eksik: {', '.join(sorted(missing))}")
    if not isinstance(row["id"], int) or not 0 < row["id"] <= 2_147_483_647:
        raise ValueError("id PostgreSQL INTEGER aralığında olmalı")
    if row["subject"] != expected_subject or not isinstance(row["ders"], str) or not row["ders"].strip():
        raise ValueError(f"{row['id']}: ders/subject eşleşmiyor")
    if not isinstance(row["soru"], str) or not row["soru"].strip():
        raise ValueError(f"{row['id']}: soru boş")
    choices = row["secenekler"]
    if not isinstance(choices, dict) or set(choices) != set("ABCD") or any(not isinstance(choices[k], str) or not choices[k].strip() for k in "ABCD"):
        raise ValueError(f"{row['id']}: secenekler A-D olmalı")
    if row["dogru_cevap"] not in "ABCD":
        raise ValueError(f"{row['id']}: doğru cevap A-D olmalı")
    if not isinstance(row["ipucu"], str) or not row["ipucu"].startswith("💡 İpucu:"):
        raise ValueError(f"{row['id']}: kısa ipucu eksik")
    if row["source_type"] != "ai_generated" or row["verified"] is not True:
        raise ValueError(f"{row['id']}: doğrulanmış özgün üretim olmalı")
    for key in ("reference_source_id", "license_status", "provider_used", "generator_model", "verifier_model"):
        if not isinstance(row[key], str) or not row[key].strip():
            raise ValueError(f"{row['id']}: {key} boş")
    if any(row[field] is not None for field in ("dogru_nedeni", "soru_xray", "secenekler_xray")):
        raise ValueError(f"{row['id']}: dondurulmuş alanlar null olmalı")


def atomic_write(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(rows, stream, ensure_ascii=False, indent=2)
            stream.write("\n")
        os.replace(temp_name, path)
    except Exception:
        Path(temp_name).unlink(missing_ok=True)
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--subject", choices=(*SUBJECTS, "all"), default="all")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    keys = list(SUBJECTS) if args.subject == "all" else [args.subject]
    exports: dict[Path, list[dict[str, Any]]] = {}
    all_ids: set[int] = set()
    for key in keys:
        code = SUBJECTS[key]
        rows = read_pool(key)
        target = SUBJECT_DIR / f"{code}.json"
        existing = json.loads(target.read_text(encoding="utf-8")) if target.exists() else []
        if not isinstance(existing, list):
            raise ValueError(f"{target}: JSON list olmalı")
        by_id = {row.get("id"): row for row in existing if isinstance(row, dict)}
        for row in rows:
            validate(row, code)
            if row["id"] in all_ids:
                raise ValueError(f"Tekrarlanan LGS id: {row['id']}")
            all_ids.add(row["id"])
            prior = by_id.get(row["id"])
            if prior and prior.get("soru") != row["soru"]:
                raise ValueError(f"{row['id']}: dışa aktarım hedefinde farklı soru var")
            by_id[row["id"]] = row
        merged = sorted(by_id.values(), key=lambda row: int(row["id"]))
        exports[target] = merged
        print(f"{code}: havuz={len(rows)}, dışa aktarım sonrası={len(merged)}")
    if args.dry_run:
        print("DRY-RUN: şema ve kimlikler geçerli; dosya yazılmadı.")
        return 0
    for path, rows in exports.items():
        atomic_write(path, rows)
    print(f"{len(exports)} yerel dosya güncellendi; Supabase'e gönderilmedi.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
