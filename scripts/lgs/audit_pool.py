"""Audit LGS pool size, answer fields, question length mix and near-duplicates."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from generate_pool import SUBJECTS, actual_profile, near_duplicate, question_key

ROOT = Path(__file__).resolve().parents[2]
POOL = ROOT / "data/lgs/generated"


def read_rows(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    rows: list[dict[str, Any]] = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path.name}:{line_number}: bozuk JSON: {exc}") from exc
        if not isinstance(row, dict):
            raise ValueError(f"{path.name}:{line_number}: kök nesne olmalı")
        rows.append(row)
    return rows


def main() -> int:
    total = 0
    total_duplicates = 0
    total_invalid = 0
    for subject in SUBJECTS:
        rows = read_rows(POOL / f"{subject}.jsonl")
        keys: list[str] = []
        duplicates = 0
        invalid = 0
        for row in rows:
            question = row.get("soru", "")
            options = row.get("secenekler", {})
            valid = (
                isinstance(question, str) and bool(question.strip())
                and isinstance(options, dict) and set(options) == set("ABCD")
                and isinstance(row.get("dogru_cevap"), str) and row["dogru_cevap"] in "ABCD"
                and row.get("review_status") == "needs_human_review"
            )
            if not valid:
                invalid += 1
            if isinstance(question, str) and near_duplicate(question, keys):
                duplicates += 1
            if isinstance(question, str):
                keys.append(question_key(question))
        lengths = {name: sum(actual_profile(len(row.get("soru", ""))) == name for row in rows)
                   for name in ("short", "medium", "long")}
        print(f"{subject}: {len(rows)}/1000 | kısa/orta/uzun={lengths['short']}/{lengths['medium']}/{lengths['long']} | yakın tekrar={duplicates} | hatalı={invalid}")
        total += len(rows)
        total_duplicates += duplicates
        total_invalid += invalid
    print(f"TOPLAM: {total}/6000 | yakın tekrar={total_duplicates} | hatalı={total_invalid}")
    return int(total_duplicates > 0 or total_invalid > 0)


if __name__ == "__main__":
    raise SystemExit(main())
