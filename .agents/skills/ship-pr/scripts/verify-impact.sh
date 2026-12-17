#!/usr/bin/env bash
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

FORCE_FULL=0
if [[ "${1:-}" == "--full" ]]; then
  FORCE_FULL=1
fi

BASE_REF="origin/main"
if ! git rev-parse --verify "$BASE_REF" >/dev/null 2>&1; then
  BASE_REF="HEAD~1"
fi

CHANGED="$(
  {
    git diff --name-only "$BASE_REF"...HEAD 2>/dev/null || true
    git diff --name-only 2>/dev/null || true
    git diff --cached --name-only 2>/dev/null || true
    git ls-files --others --exclude-standard 2>/dev/null || true
  } | sed '/^$/d' | sort -u
)"

if [[ -z "$CHANGED" && "$FORCE_FULL" -eq 0 ]]; then
  echo "PASS [Level 0: no changed files]"
  exit 0
fi

LEVEL=0
if [[ "$FORCE_FULL" -eq 1 ]]; then
  LEVEL=3
else
  while IFS= read -r f; do
    case "$f" in
      docs/*|*.md|.agents/*|.github/*|LICENSE|NOTICE|public/robots.txt)
        ;;
      src/styles/*|src/data/demo*|scripts/e2e-*|index.html)
        LEVEL=3
        break
        ;;
      src/engine/*)
        [[ "$LEVEL" -lt 1 ]] && LEVEL=1
        ;;
      *)
        [[ "$LEVEL" -lt 2 ]] && LEVEL=2
        ;;
    esac
  done <<< "$CHANGED"
fi

run_silent() {
  local label="$1"
  shift
  local tmp
  tmp="$(mktemp)"
  if "$@" >"$tmp" 2>&1; then
    rm -f "$tmp"
  else
    local code=$?
    echo "FAIL [$label] (exit $code):" >&2
    tail -n 120 "$tmp" >&2
    rm -f "$tmp"
    exit "$code"
  fi
}

ensure_chromium() {
  if ! command -v google-chrome >/dev/null 2>&1 \
    && ! command -v chromium >/dev/null 2>&1 \
    && ! command -v chromium-browser >/dev/null 2>&1 \
    && ! compgen -G "/opt/ms-playwright/chromium-*/chrome-linux*/chrome" >/dev/null 2>&1 \
    && ! compgen -G "$HOME/.cache/ms-playwright/chromium-*/chrome-linux*/chrome" >/dev/null 2>&1; then
    run_silent "playwright-install" npx playwright install chromium
  fi
}

case "$LEVEL" in
  0)
    echo "PASS [Level 0: docs/governance only — 0 code/browser suites required]"
    ;;
  1)
    run_silent "verify:quiet" npm run verify:quiet
    echo "PASS [Level 1: tsc + vitest + vite build]"
    ;;
  2)
    run_silent "verify:quiet" npm run verify:quiet
    ensure_chromium
    run_silent "test:e2e" npm run test:e2e
    echo "PASS [Level 2: tsc + vitest + vite build + smoke E2E 16 views]"
    ;;
  3)
    run_silent "verify:quiet" npm run verify:quiet
    ensure_chromium
    run_silent "test:e2e" npm run test:e2e
    run_silent "test:e2e:scenarios" npm run test:e2e:scenarios
    run_silent "test:crash" npm run test:crash
    echo "PASS [Level 3: tsc + vitest + build + smoke E2E + 10 UC scenarios + WCAG/Crash-Test]"
    ;;
esac
