#!/usr/bin/env python3
"""Çıkmış sorulardan denetlenmiş parametrik varyantlar üretir."""
import argparse
from evren_client import EvrenClient
from variants_pipeline.runner import run


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--subject', required=True)
    parser.add_argument('--limit', type=int, default=1, help='Kabul edilen ebeveyn sayısı')
    parser.add_argument('--pilot', action='store_true')
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--workers', type=int, default=1)
    args = parser.parse_args()
    if args.workers != 1 or args.limit < 1:
        parser.error('workers 1 ve limit pozitif olmalı')
    run(EvrenClient(timeout=25), args.subject, args.limit, args.pilot, args.dry_run)


if __name__ == '__main__':
    main()
