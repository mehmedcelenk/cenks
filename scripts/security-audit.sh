#!/usr/bin/env bash
# Bağımlılık açığı (npm audit) ve basit secret taraması. Kritik bulguda sıfırdan farklı çıkar.
set -u
cd "$(dirname "$0")/.."
fail=0

echo "== npm audit (production, high+) =="
npm audit --omit=dev --audit-level=high || fail=1
echo "== npm audit (tümü, özet) =="
npm audit --audit-level=critical || fail=1

echo "== secret taraması (git takipli dosyalar) =="
PATTERN='(AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9]{32,}|sk_live_[0-9A-Za-z]{20,}|ghp_[0-9A-Za-z]{36}|xox[baprs]-[0-9A-Za-z-]{10,}|-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,})'
hits=$(git ls-files -z | xargs -0 grep -InE "$PATTERN" -- 2>/dev/null | grep -v -e 'package-lock.json' -e '^.agents/skills/' -e '\.env\.example' | cut -c1-160)
if [ -n "$hits" ]; then echo "$hits"; echo "UYARI: olası secret bulundu"; fail=1; else echo "Secret bulunamadı."; fi

echo "== takip edilen .env dosyaları =="
tracked=$(git ls-files | grep -E '(^|/)\.env($|\.)' | grep -v '\.example$')
if [ -n "$tracked" ]; then echo "$tracked"; fail=1; else echo "Yok."; fi
exit $fail
