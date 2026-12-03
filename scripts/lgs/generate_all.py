"""Run or resume the original LGS pool generator for every subject."""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SUBJECTS = ("TURKCE", "MAT", "FEN", "INKILAP", "DIN", "INGILIZCE")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", type=int, default=1000, help="Ders başına hedef soru sayısı")
    parser.add_argument("--batch", type=int, default=4, help="İstek başına soru sayısı; kaldığı yerden devam eder")
    parser.add_argument("--provider", choices=("evren", "nvidia"), default="evren")
    parser.add_argument("--subjects", nargs="+", choices=SUBJECTS, default=SUBJECTS)
    args = parser.parse_args()
    if args.target < 1 or args.batch < 1:
        parser.error("target ve batch pozitif olmalı")

    def run_subject(subject: str) -> tuple[str, int]:
        command = [sys.executable, str(ROOT / "scripts/lgs/generate_pool.py"),
                   "--subject", subject, "--target", str(args.target),
                   "--batch", str(args.batch), "--provider", args.provider]
        print(f"\n=== {subject}: hedef {args.target} ===", flush=True)
        process = subprocess.Popen(command, cwd=ROOT, stdout=subprocess.PIPE,
                                   stderr=subprocess.STDOUT, text=True, bufsize=1)
        assert process.stdout is not None
        for line in process.stdout:
            print(f"[{subject}] {line.rstrip()}", flush=True)
        return subject, process.wait()

    failures: list[tuple[str, int]] = []
    with ThreadPoolExecutor(max_workers=min(len(args.subjects), 6)) as executor:
        futures = [executor.submit(run_subject, subject) for subject in args.subjects]
        for future in as_completed(futures):
            subject, code = future.result()
            if code:
                failures.append((subject, code))
    for subject, code in failures:
        print(f"{subject} başarısız oldu (exit={code}); diğer dersler de çalıştırıldı."
              " Tamamlanan sorular korunur; tekrar çalıştırınca kaldığı yerden devam eder.", file=sys.stderr)
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
