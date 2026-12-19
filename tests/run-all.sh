#!/usr/bin/env bash
# Ejecuta TODAS las pruebas. Uso: bash tests/run-all.sh
cd "$(dirname "$0")/.." || exit 1
fail=0
for t in tests/test_*.js; do node "$t" >/dev/null 2>&1 && echo "OK   $t" || { echo "FALLA $t"; fail=1; }; done
for t in tests/test_*.py tests/audit_*.py; do python3 "$t" >/dev/null 2>&1 && echo "OK   $t" || { echo "FALLA $t"; fail=1; }; done
for f in js/*.js; do node --check "$f" >/dev/null 2>&1 || { echo "SINTAXIS $f"; fail=1; }; done
exit $fail
