"""Download PDFs linked from the curated official MEB LGS source pages."""
from __future__ import annotations

import hashlib
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
CATALOG = ROOT / "data/lgs/sources.json"
DEST = ROOT / "data/lgs/source_pdfs"


class Links(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.hrefs: list[str] = []
        self.current: str | None = None
        self.labels: dict[str, str] = {}

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "a":
            href = dict(attrs).get("href")
            if href:
                self.hrefs.append(href)
                self.current = href

    def handle_data(self, data: str) -> None:
        if self.current:
            self.labels[self.current] = (self.labels.get(self.current, "") + " " + data).strip()

    def handle_endtag(self, tag: str) -> None:
        if tag == "a":
            self.current = None


def fetch_links(url: str) -> tuple[str, Links]:
    with open_url(url, timeout=45) as response:
        page_url = response.geturl()
        html = response.read().decode("utf-8", errors="replace")
    parser = Links()
    parser.feed(html)
    return page_url, parser


def open_url(url: str, timeout: int) -> Any:
    parsed_url = urllib.parse.urlparse(url)
    if parsed_url.scheme == "http" and parsed_url.hostname and (
        parsed_url.hostname == "meb.ai" or parsed_url.hostname.endswith("meb.gov.tr")
    ):
        url = urllib.parse.urlunparse(parsed_url._replace(scheme="https"))
    request = urllib.request.Request(url, headers={"User-Agent": "AOL-LGS-Research/1.0"})
    for attempt in range(4):
        try:
            return urllib.request.urlopen(request, timeout=timeout)
        except urllib.error.HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 3:
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 3:
                raise
        time.sleep(min(3 * (attempt + 1), 12))
    raise RuntimeError(f"Kaynak erişilemedi: {url}")


def page_key(url: str) -> str:
    match = re.search(r"/icerik/(\d+)", urllib.parse.urlparse(url).path)
    return match.group(1) if match else "root"


def discover_pages(source: dict[str, object]) -> list[tuple[str, str, Links]]:
    root_url = str(source["landing_url"])
    page_url, parser = fetch_links(root_url)
    pages = [(page_url, "", parser)]
    if not source.get("follow_example_links"):
        return pages
    root_host = urllib.parse.urlparse(page_url).hostname
    seen = {page_url}
    for href in parser.hrefs:
        label = parser.labels.get(href, "")
        normalized = label.casefold().translate(str.maketrans("ıİ", "ii"))
        if "örnek soru" not in normalized and "ornek soru" not in normalized:
            continue
        child_url = urllib.parse.urljoin(page_url, href)
        if urllib.parse.urlparse(child_url).hostname != root_host or child_url in seen:
            continue
        seen.add(child_url)
        child_final_url, child_parser = fetch_links(child_url)
        pages.append((child_final_url, label, child_parser))
    return pages


def main() -> int:
    DEST.mkdir(parents=True, exist_ok=True)
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    index: list[dict[str, str]] = []
    seen_pdf_urls: set[str] = set()
    errors: list[dict[str, str]] = []
    for source in catalog["sources"]:
        pdf_count = 0
        try:
            pages = discover_pages(source)
        except Exception as exc:
            errors.append({"source_id": source["id"], "url": str(source["landing_url"]), "error": f"{type(exc).__name__}: {exc}"})
            print(f"{source['id']}: kaynak sayfası alınamadı ({type(exc).__name__})", flush=True)
            continue
        for page_url, page_label, parser in pages:
            pdf_links = {(urllib.parse.urljoin(page_url, href), parser.labels.get(href, ""), False)
                         for href in parser.hrefs if re.search(r"\.pdf(?:$|[?#])", href, re.I)}
            pdf_links.update((urllib.parse.urljoin(page_url, href), parser.labels.get(href, ""), True)
                             for href in parser.hrefs
                             if urllib.parse.urlparse(urllib.parse.urljoin(page_url, href)).hostname == "meb.ai")
            for ordinal, (url, label, is_short_link) in enumerate(sorted(pdf_links), 1):
                if url in seen_pdf_urls:
                    continue
                page_suffix = f"-{page_key(page_url)}" if page_label else ""
                filename = f"{source['id']}{page_suffix}-{ordinal:02}.pdf"
                path = DEST / filename
                final_url = url
                if not path.exists():
                    try:
                        with open_url(url, timeout=90) as response:
                            final_url = response.geturl()
                            data = response.read()
                        if not data.startswith(b"%PDF-"):
                            raise ValueError("PDF imzası geçersiz")
                        path.write_bytes(data)
                    except Exception as exc:
                        errors.append({"source_id": source["id"], "url": url, "error": f"{type(exc).__name__}: {exc}"})
                        print(f"  PDF alınamadı: {url} ({type(exc).__name__})", flush=True)
                        continue
                seen_pdf_urls.add(url)
                seen_pdf_urls.add(final_url)
                index.append({"source_id": source["id"], "title": source["title"], "page_label": page_label,
                              "source_page_url": page_url, "label": label, "url": final_url, "short_link": str(is_short_link), "file": filename,
                              "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                              "permission": source["permission"]})
                pdf_count += 1
        print(f"{source['id']}: {len(pages)} sayfa, {pdf_count} PDF")
    (DEST / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    error_path = ROOT / "data/lgs/logs/source_collection_errors.json"
    error_path.parent.mkdir(parents=True, exist_ok=True)
    error_path.write_text(json.dumps(errors, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Kaydedildi: {len(index)} PDF; alınamayan kaynak: {len(errors)}. Yeniden yayımlama izni ayrıca doğrulanmalıdır.")
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
