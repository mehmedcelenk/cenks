"""OCR scanned official PDFs through EVREN, caching page results for safe resume."""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts.core.evren_client import EvrenClient  # noqa: E402

PDF_DIR = ROOT / "data/lgs/source_pdfs"
CACHE = ROOT / "data/lgs/ocr_pages"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--max-pages", type=int, help="Test run cap; omit to process every unique page")
    args = parser.parse_args()
    index_path = PDF_DIR / "index.json"
    if not index_path.exists():
        raise SystemExit("PDF index yok; önce collect_sources.py çalıştırın.")
    client = EvrenClient()
    if not client.is_configured:
        raise SystemExit("EVREN_API_KEY yok")
    CACHE.mkdir(parents=True, exist_ok=True)
    records = json.loads(index_path.read_text(encoding="utf-8"))
    seen: set[str] = set()
    processed = 0
    for record in records:
        if record["sha256"] in seen:
            continue
        seen.add(record["sha256"])
        pdf_path = PDF_DIR / record["file"]
        document = fitz.open(pdf_path)
        for page_index in range(len(document)):
            key = f"{record['sha256']}-{page_index + 1:03}"
            output = CACHE / f"{key}.json"
            if output.exists():
                continue
            if args.max_pages is not None and processed >= args.max_pages:
                print(f"Durdu: {processed} yeni sayfa OCR edildi (--max-pages)")
                return 0
            page = document.load_page(page_index)
            text = page.get_text("text").strip()
            method = "pdf_text"
            if len(text) < 80 or sum(char.isalpha() for char in text) < 50:
                pixmap = page.get_pixmap(matrix=fitz.Matrix(1.6, 1.6), alpha=False)
                with tempfile.NamedTemporaryFile(suffix=".png") as image:
                    pixmap.save(image.name)
                    text = client.ocr_image(Path(image.name), model="dots-ocr")
                method = "evren_ocr"
            payload = {"source_id": record["source_id"], "file": record["file"], "page": page_index + 1,
                       "source_url": record["url"], "sha256": record["sha256"], "method": method, "text": text}
            output.write_text(json.dumps(payload, ensure_ascii=False) + "\n", encoding="utf-8")
            processed += 1
            print(f"OCR {processed}: {record['file']} sayfa {page_index + 1} ({len(text)} karakter)", flush=True)
        document.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
