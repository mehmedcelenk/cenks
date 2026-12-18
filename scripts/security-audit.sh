#!/usr/bin/env bash
set -euo pipefail
# Yalnızca dosya yollarını göster. Olası anahtarları CI günlüğüne yazma.
if git grep -IlE 'BEGIN (RSA |OPENSSH |EC )?PRIVATE KEY|sb_secret_[A-Za-z0-9_-]{20,}|AIza[A-Za-z0-9_-]{35}|SUPABASE_SERVICE_ROLE_KEY' -- src index.html; then
  echo 'İstemci kaynaklarında olası gizli anahtar bulundu.' >&2
  exit 1
else
  status=$?
  if [[ $status != 1 ]]; then exit "$status"; fi
fi
npm audit --audit-level=high
