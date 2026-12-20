#!/usr/bin/env bash
# Regresión completa (sin red ni datos reales); conserva errores para diagnóstico.
set -u
cd "$(dirname "$0")/.." || exit 1
shopt -s nullglob
fail=0; total=0; passed=0
for t in tests/test_*.js tests/test_*.mjs tests/test_*.py tests/audit_*.py; do
  total=$((total+1))
  if [[ $t == *.py ]]; then cmd=(python3 "$t"); else cmd=(node "$t"); fi
  if out=$("${cmd[@]}" 2>&1); then echo "OK $t"; passed=$((passed+1)); else printf 'FALLA %s\n%s\n' "$t" "$out"; fail=1; fi
done
for f in js/*.js tienda/*.js service-worker.js supabase/functions/*/*.mjs; do node --check "$f" || fail=1; done
printf 'Scripts superados: %s/%s\n' "$passed" "$total"
exit "$fail"
