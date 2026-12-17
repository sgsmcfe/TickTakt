#!/usr/bin/env bash
set -euo pipefail
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

echo "# Contractual #id selectors in scripts/e2e-*.mjs:"
rg -o '#[a-zA-Z][a-zA-Z0-9_-]*' scripts/e2e-*.mjs | cut -d: -f2 | sort -u | paste -sd ' ' -
echo ""
echo "# Contractual [data-*] attributes in scripts/e2e-*.mjs:"
rg -o 'data-[a-zA-Z0-9_-]+' scripts/e2e-*.mjs | cut -d: -f2 | sort -u | paste -sd ' ' -
