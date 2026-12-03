#!/usr/bin/env python3
"""EVREN ile formül ve kural kataloğu üret."""
import argparse
import re

from evren_client import EvrenClient
from formulas_pipeline.runner import PILOT, run_subject


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--subject')
    parser.add_argument('--limit', type=int)
    parser.add_argument('--pilot', action='store_true')
    parser.add_argument('--from-sources', action='store_true')
    parser.add_argument('--workers', type=int, default=1)
    args = parser.parse_args()
    if args.workers != 1:
        parser.error('--workers yalnızca 1 olabilir')
    if args.limit is not None and args.limit < 1:
        parser.error('--limit pozitif olmalı')
    if args.subject and not re.fullmatch(r'[A-Z][A-Z0-9_]*', args.subject):
        parser.error('Ders kodu büyük ASCII harf, rakam ve alt çizgi içermeli')
    if not args.subject and not args.pilot:
        parser.error('--subject veya --pilot gerekli')
    client = EvrenClient()
    if not client.is_configured:
        parser.error('EVREN_API_KEY tanımlı değil')
    for subject in [args.subject] if args.subject else PILOT:
        if args.from_sources:
            from formulas_pipeline.source_runner import run_sources
            print(run_sources(client, subject, args.limit, args.dry_run))
        else:
            print(run_subject(client, subject, args.limit, args.pilot, args.dry_run))


if __name__ == '__main__':
    main()
