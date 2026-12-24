#!/usr/bin/env python3
"""Saves the reader pages of a ketabonline.com book, as they are, for
personal study: one HTML file per page, one request per second.

    python3 scripts/fetch-ketabonline.py                 # الإيضاح لمتن الدرة (102713)
    python3 scripts/fetch-ketabonline.py 102713 sources/ketabonline-102713

Pages go to <out>/page-0001.html …; it stops at the first page without
paragraphs of its own (past the last page, the site still answers, with the
page frame and no text). Then: node scripts/extract-ketabonline.mjs <out> <text file>.
Run it again to resume: pages already saved are skipped.
Standard library only.
"""
import pathlib
import sys
import time
import urllib.error
import urllib.request

BOOK = sys.argv[1] if len(sys.argv) > 1 else "102713"
OUT = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else f"sources/ketabonline-{BOOK}")
URL = "https://ketabonline.com/ar/books/{book}/read?page={page}&part=1"
HEADERS = {"User-Agent": "Mozilla/5.0 (personal study; one page per second)", "Accept-Language": "ar"}
MAX_PAGES = 2000


def fetch(url, tries=5):
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=30) as res:
                return res.status, res.geturl(), res.read()
        except urllib.error.HTTPError as err:
            if err.code == 404:
                return 404, url, b""
            if err.code < 500 and err.code != 429:
                raise
        except urllib.error.URLError:
            pass
        if attempt == tries:
            raise RuntimeError(f"{url}: gave up after {tries} tries")
        time.sleep(2 * 2 ** attempt)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for page in range(1, MAX_PAGES + 1):
        file = OUT / f"page-{page:04d}.html"
        if file.exists():
            continue
        status, final_url, body = fetch(URL.format(book=BOOK, page=page))
        # The page's paragraphs carry ids «p-<book>-<page>-<n>».
        if status == 404 or f"p-{BOOK}-{page}-".encode() not in body:
            print(f"\nstopped at page {page}: no text ({status} {final_url})")
            break
        file.write_bytes(body)
        print(f"\rpage {page}", end="", flush=True)
        time.sleep(1)
    saved = sorted(OUT.glob("page-*.html"))
    print(f"\n{len(saved)} pages in {OUT}/")


if __name__ == "__main__":
    main()
