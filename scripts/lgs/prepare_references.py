"""Prepare subject-specific MEB reference text for the resumable EVREN generator."""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PDF_DIR = ROOT / "data/lgs/source_pdfs"
OCR_DIR = ROOT / "data/lgs/ocr_pages"
OUT_DIR = ROOT / "data/lgs/references"
SUBJECTS = {
    "TURKCE": ("turkce",), "MAT": ("matematik",), "FEN": ("fen bilimleri",),
    "INKILAP": ("inkilap",), "DIN": ("din kulturu",), "INGILIZCE": ("ingilizce",),
}
TR_FOLD = str.maketrans("çğıöşüİ", "cgiosui")
ENGLISH_MARKERS = ("the", "and", "is", "are", "which", "according", "read", "opinion", "because")


def main() -> int:
    if not OCR_DIR.exists():
        raise SystemExit("OCR arşivi yok; önce ocr_sources.py çalıştırın.")
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    outputs = {code: [] for code in SUBJECTS}
    pages = [json.loads(path.read_text(encoding="utf-8")) for path in OCR_DIR.glob("*.json")]
    by_file: dict[str, list[dict]] = {}
    for page in pages:
        by_file.setdefault(page["file"], []).append(page)
    for filename, file_pages in by_file.items():
        active_subject = None
        for page in sorted(file_pages, key=lambda row: row["page"]):
            normalized = page["text"].casefold().replace("i\u0307", "i").translate(TR_FOLD)
            detected = next((code for code, names in SUBJECTS.items() if any(re.search(r"\b" + re.escape(name) + r"\b", normalized) for name in names)), None)
            if not detected and "sayisal bolum" in normalized:
                detected = "MAT"
            if not detected and "sozel bolum" in normalized:
                detected = "TURKCE"
            if not detected and "yabanci dil" in normalized:
                detected = "INGILIZCE"
            if not detected and sum(bool(re.search(r"\b" + marker + r"\b", normalized)) for marker in ENGLISH_MARKERS) >= 3:
                detected = "INGILIZCE"
            if detected:
                active_subject = detected
            if active_subject:
                excerpt = re.sub(r"\n{3,}", "\n\n", page["text"]).strip()
                outputs[active_subject].append(f"[MEB kaynak: {filename}, sayfa {page['page']} | {page['source_url']} | sha256:{page['sha256']}]\n{excerpt}")
    for code, chunks in outputs.items():
        if chunks:
            (OUT_DIR / f"{code}.txt").write_text("\n\n".join(chunks), encoding="utf-8")
            print(f"{code}: {len(chunks)} kaynak, {sum(map(len, chunks))} karakter")
        else:
            print(f"{code}: eşleşen kaynak PDF yok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
