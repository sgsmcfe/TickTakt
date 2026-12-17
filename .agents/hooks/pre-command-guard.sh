#!/usr/bin/env bash
set -uo pipefail

# Reads PreToolUse JSON from stdin and outputs strict protojson {"decision": ...} on stdout.
if ! command -v jq >/dev/null 2>&1; then
  printf '{"decision":"allow"}\n'
  exit 0
fi

PAYLOAD="$(cat 2>/dev/null || true)"
CMD="$(jq -r '.toolCall.args.CommandLine // ""' <<<"$PAYLOAD" 2>/dev/null || true)"

if [[ -z "$CMD" ]]; then
  printf '{"decision":"allow"}\n'
  exit 0
fi

# Evaluate top-level shell segments (stripping single/double-quoted literals first so commit/PR messages never false-positive)
jq -n --arg cmd "$CMD" '
  ($cmd | gsub("\"([^\"\\\\]|\\\\.)*\""; "\"\"") | gsub("\u0027[^\u0027]*\u0027"; "\"\"")) as $stripped
  | ($stripped | split("\n") | map(split("&&")) | flatten | map(split("||")) | flatten | map(split(";")) | flatten | map(gsub("^\\s+|\\s+$"; ""))) as $segs
  | if any($segs[]; test("^git\\s+push\\b") and (test("\\b(origin\\s+)?(HEAD:)?main(\\s|$)") or test("^git\\s+push\\s+(--force|-f)\\b"))) then
      {
        decision: "deny",
        reason: "Direct push or force-push to main is blocked in 2-account team mode. Checkout a dedicated feature branch and ship via bash .agents/skills/ship-pr/scripts/ship.sh."
      }
    elif any($segs[]; test("^gh\\s+pr\\s+checks\\b.*--watch\\b") or test("^gh\\s+run\\s+watch\\b")) then
      {
        decision: "deny",
        reason: "Interactive gh --watch polling burns thousands of context tokens. Use bash .agents/skills/ship-pr/scripts/ship.sh for silent 1-line PR verification and auto-merge."
      }
    elif any($segs[]; test("^(npx\\s+)?vitest(\\s|$)") and (test("\\b(run|--help|-h|--version|-v)\\b") | not)) then
      {
        decision: "deny",
        reason: "Vitest without `run` starts an infinite interactive watcher. Use `npm run verify:impact`, `npm run verify:quiet`, or `npx vitest run <file> --reporter=agent --silent=passed-only`."
      }
    else
      { decision: "allow" }
    end
'
