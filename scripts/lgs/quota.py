"""Read the current EVREN quota without printing credentials."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from scripts.core.evren_client import EvrenClient  # noqa: E402


def main() -> int:
    client = EvrenClient()
    if not client.is_configured:
        print("EVREN_API_KEY bulunamadı (.env veya ortam değişkeni).", file=sys.stderr)
        return 2
    try:
        print(json.dumps(client.get_quota(), ensure_ascii=False, indent=2))
    except Exception as exc:  # network/API errors are reported without request headers
        print(f"EVREN kota sorgusu başarısız: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
