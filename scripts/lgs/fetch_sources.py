"""Fetch public MEB LGS PDFs into data/lgs/raw using the existing collector."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import collect_sources  # noqa: E402

RAW = ROOT / "data/lgs/raw"
CATALOG = ROOT / "data/lgs/sources.json"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="Kaynak sayısını göster; ağ/dosya yazımı yapma")
    args = parser.parse_args()
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    if args.dry_run:
        print(f"DRY-RUN: {len(catalog['sources'])} katalog kaynağı; hedef={RAW}")
        for source in catalog["sources"]:
            print(f"- {source['id']}: {source['title']}")
        return 0
    # Reuse the vetted MEB-link handling, retry behavior and SHA-256 index.
    collect_sources.DEST = RAW
    return collect_sources.main()


if __name__ == "__main__":
    raise SystemExit(main())
