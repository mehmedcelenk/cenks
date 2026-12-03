"""Extract local MEB PDF text into private, source-traceable reference JSON."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path
import unicodedata
from typing import Any

import pymupdf

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data/lgs/raw"
OUT = ROOT / "data/lgs/parsed"
OCR = ROOT / "data/lgs/ocr_pages"
QUESTION_START = re.compile(r"(?m)^\s*(\d{1,2})[.)]\s+(?=\S)")
VISUAL_CUES = re.compile(
    r"\b(?:şekil(?:de|deki|e)?|grafik(?:te|ten|i)?|tablo(?:da|daki|dan)?|"
    r"harita(?:da|daki)?|şema(?:da|daki)?|görsel(?:de|deki)?|diagram|graph|chart|map|figure)\b",
    re.IGNORECASE,
)
SUBJECT_MARKERS = (
    ("turkce", ("turkce", "turk dili")),
    ("matematik", ("matematik",)),
    ("fen", ("fen bilimleri", "fen ve teknoloji")),
    ("inkilap", ("inkilap tarihi", "ataturkculuk")),
    ("din", ("din kulturu", "ahlak bilgisi")),
    ("ingilizce", ("ingilizce", "english")),
)


def fold(value: str) -> str:
    decomposed = unicodedata.normalize("NFKD", value.casefold().replace("ı", "i"))
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def source_index(directory: Path) -> list[dict[str, Any]]:
    index_path = directory / "index.json"
    if index_path.exists():
        records = json.loads(index_path.read_text(encoding="utf-8"))
        return records if isinstance(records, list) else []
    return [{"source_id": path.stem.split("-")[0], "title": path.stem,
             "file": path.name, "url": "", "permission": "verify_before_republication",
             "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
            for path in sorted(directory.glob("*.pdf"))]


def infer_subject(text: str, label: str, filename: str, previous: str | None) -> str | None:
    haystack = fold(" ".join((label, text[:1800], filename)))
    for subject, markers in SUBJECT_MARKERS:
        if any(marker in haystack for marker in markers):
            return subject
    return previous


def split_questions(text: str) -> list[tuple[int | None, str]]:
    matches = list(QUESTION_START.finditer(text))
    if len(matches) < 2:
        number = int(matches[0].group(1)) if matches else None
        return [(number, text.strip())] if text.strip() else []
    chunks: list[tuple[int | None, str]] = []
    if text[:matches[0].start()].strip():
        chunks.append((None, text[:matches[0].start()].strip()))
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        chunk = text[match.start():end].strip()
        if chunk:
            chunks.append((int(match.group(1)), chunk))
    return chunks


def cached_ocr(sha: str, page_number: int) -> str | None:
    cache = OCR / f"{sha}-{page_number:03}.json"
    if not cache.exists():
        return None
    try:
        record = json.loads(cache.read_text(encoding="utf-8"))
        text = record.get("text")
        return text.strip() if isinstance(text, str) and text.strip() else None
    except (OSError, json.JSONDecodeError):
        return None


def parse_record(record: dict[str, Any], directory: Path) -> dict[str, Any]:
    path = directory / str(record["file"])
    sha = str(record.get("sha256") or hashlib.sha256(path.read_bytes()).hexdigest())
    pages: list[dict[str, Any]] = []
    active_subject: str | None = None
    with pymupdf.open(path) as pdf:
        for page_index in range(pdf.page_count):
            page = pdf.load_page(page_index)
            text = page.get_text("text").strip()
            method = "pdf_text"
            if len(text) < 80 or sum(char.isalpha() for char in text) < 50:
                cached = cached_ocr(sha, page_index + 1)
                if cached:
                    text, method = cached, "cached_ocr"
            active_subject = infer_subject(text, str(record.get("label", "")), path.name, active_subject)
            units = split_questions(text)
            image_count = len(page.get_images(full=True))
            for ordinal, (question_number, question_text) in enumerate(units, start=1):
                has_visual_cue = bool(VISUAL_CUES.search(question_text))
                needs_visual = has_visual_cue or (image_count > 0 and len(question_text) < 100)
                pages.append({
                    "reference_source_id": f"{record['source_id']}:{path.name}:p{page_index + 1}:q{ordinal}",
                    "source_id": record["source_id"],
                    "source_file": path.name,
                    "source_url": record.get("url", ""),
                    "license_status": record.get("permission", "verify_before_republication"),
                    "page": page_index + 1,
                    "source_question_no": question_number,
                    "subject": active_subject,
                    "text": question_text,
                    "extract_method": method,
                    "needs_visual": needs_visual,
                    "image_count_on_page": image_count,
                })
    return {"source_id": record["source_id"], "file": path.name, "sha256": sha, "questions": pages}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", type=Path, default=RAW)
    parser.add_argument("--output-dir", type=Path, default=OUT)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    records = source_index(args.source_dir)
    pdfs = [row for row in records if (args.source_dir / str(row.get("file", ""))).is_file()]
    fallback = ROOT / "data/lgs/source_pdfs"
    if not pdfs and args.source_dir == RAW and fallback.is_dir():
        args.source_dir = fallback
        records = source_index(args.source_dir)
        pdfs = [row for row in records if (args.source_dir / str(row.get("file", ""))).is_file()]
    if args.dry_run:
        print(f"DRY-RUN: {len(pdfs)} PDF; kaynak klasörü={args.source_dir}; çıktı={args.output_dir}")
        return 0
    args.output_dir.mkdir(parents=True, exist_ok=True)
    manifest: list[dict[str, Any]] = []
    for record in pdfs:
        parsed = parse_record(record, args.source_dir)
        out = args.output_dir / f"{Path(record['file']).stem}.json"
        out.write_text(json.dumps(parsed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        manifest.append({"source_id": record["source_id"], "file": out.name,
                         "questions": len(parsed["questions"])})
        print(f"{record['file']}: {len(parsed['questions'])} referans birimi", flush=True)
    (args.output_dir / "index.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(f"Toplam: {sum(item['questions'] for item in manifest)} birim / {len(manifest)} PDF")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
