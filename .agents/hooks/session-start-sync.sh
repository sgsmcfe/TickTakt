#!/usr/bin/env bash
set -uo pipefail

# Drain stdin JSON cleanly
cat >/dev/null 2>&1 || true

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." 2>/dev/null && pwd || pwd)"
cd "$REPO_ROOT" 2>/dev/null || { printf '{}\n'; exit 0; }

# Refresh remote refs quietly (bounded)
timeout 4 git fetch origin --quiet >/dev/null 2>&1 || true

if ! command -v gh >/dev/null 2>&1 || ! command -v jq >/dev/null 2>&1; then
  printf '{}\n'
  exit 0
fi

PRS="$(timeout 4 gh pr list -R sgsmcfe/TimeStudy --state open --limit 5 --json number,title,headRefName 2>/dev/null || true)"
if [[ -z "$PRS" ]] || [[ "$(jq 'length' <<<"$PRS" 2>/dev/null || echo 0)" -eq 0 ]]; then
  printf '{}\n'
  exit 0
fi

SUMMARY="$(jq -r 'map("#\(.number) [\(.headRefName)] \(.title)") | join(" | ")' <<<"$PRS" 2>/dev/null || true)"
if [[ -z "$SUMMARY" ]]; then
  printf '{}\n'
  exit 0
fi

jq -n --arg msg "Active team PR(s) open on sgsmcfe/TimeStudy: $SUMMARY. Inspect touched files via 'gh pr diff <N> --name-only' (skill: team-sharding-refactor) to avoid overlapping edits." '{
  injectSteps: [
    {
      systemMessage: {
        systemMessage: $msg
      }
    }
  ]
}'
