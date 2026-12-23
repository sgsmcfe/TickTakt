#!/usr/bin/env bash
set -euo pipefail

REPO="$(gh repo view --json nameWithOwner -q .nameWithOwner 2>/dev/null || echo 'sgsmcfe/TickTakt')"
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

TITLE="${1:-}"
BODY="${2:-}"

BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [[ "$BRANCH" == "main" || "$BRANCH" == "HEAD" ]]; then
  echo "ERROR: Refusing to ship from '$BRANCH'. Checkout a dedicated feature branch first." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "ERROR: Working tree has uncommitted changes. Commit or clean before running ship.sh." >&2
  exit 1
fi

# Detect whether build-affecting files changed (triggers GitHub Pages workflow)
git fetch origin main --quiet
CHANGED="$(git diff --name-only origin/main...HEAD)"
NEEDS_PAGES=0
while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  case "$f" in
    docs/*|*.md|.agents/*|.github/*) ;;
    *) NEEDS_PAGES=1; break ;;
  esac
done <<< "$CHANGED"

git push -u origin "$BRANCH" --quiet

PR_NUM="$(gh pr list -R "$REPO" --head "$BRANCH" --state open --json number --jq '.[0].number // empty')"
if [[ -z "$PR_NUM" ]]; then
  if [[ -z "$TITLE" ]]; then
    TITLE="$(git log -1 --pretty=%s)"
  fi
  if [[ -z "$BODY" ]]; then
    BODY="Automated team PR from branch \`$BRANCH\`."
  fi
  PR_URL="$(gh pr create -R "$REPO" --base main --head "$BRANCH" --title "$TITLE" --body "$BODY")"
  PR_NUM="${PR_URL##*/}"
else
  PR_URL="https://github.com/$REPO/pull/$PR_NUM"
fi

gh pr merge "$PR_NUM" -R "$REPO" --auto --squash --delete-branch >/dev/null 2>&1 || true

# Silent wait loop with automatic rebase if parallel Antigravity account advances main
REBASE_COUNT=0
for _ in $(seq 1 48); do
  INFO="$(gh pr view "$PR_NUM" -R "$REPO" --json state,mergeStateStatus,mergeCommit,statusCheckRollup)"
  STATE="$(jq -r '.state' <<<"$INFO")"
  if [[ "$STATE" == "MERGED" ]]; then
    MERGE_SHA="$(jq -r '.mergeCommit.oid[0:7] // "merged"' <<<"$INFO")"
    break
  fi
  if [[ "$STATE" == "CLOSED" ]]; then
    echo "ERROR: PR #$PR_NUM was closed without merging ($PR_URL)." >&2
    exit 1
  fi

  FAILED_CHECK="$(jq -r '[.statusCheckRollup[]? | select(.conclusion == "FAILURE" or .conclusion == "TIMED_OUT" or .conclusion == "CANCELLED")] | .[0].detailsUrl // empty' <<<"$INFO")"
  if [[ -n "$FAILED_CHECK" ]]; then
    RUN_ID="$(sed -n 's|.*/actions/runs/\([0-9]*\).*|\1|p' <<<"$FAILED_CHECK")"
    echo "ERROR: CI failed on PR #$PR_NUM ($PR_URL):" >&2
    if [[ -n "$RUN_ID" ]]; then
      gh run view "$RUN_ID" -R "$REPO" --log-failed | tail -n 80 >&2 || true
    fi
    exit 1
  fi

  MERGE_STATUS="$(jq -r '.mergeStateStatus // ""' <<<"$INFO")"
  if [[ "$MERGE_STATUS" == "BEHIND" && "$REBASE_COUNT" -lt 3 ]]; then
    REBASE_COUNT=$((REBASE_COUNT + 1))
    git fetch origin main --quiet
    git rebase origin/main --quiet
    git push --force-with-lease origin "$BRANCH" --quiet
    gh pr merge "$PR_NUM" -R "$REPO" --auto --squash --delete-branch >/dev/null 2>&1 || true
  elif [[ "$MERGE_STATUS" == "DIRTY" ]]; then
    echo "ERROR: Merge conflict detected on PR #$PR_NUM against origin/main ($PR_URL). Rebase and resolve manually." >&2
    exit 1
  elif [[ "$MERGE_STATUS" == "CLEAN" ]]; then
    gh pr merge "$PR_NUM" -R "$REPO" --squash --delete-branch >/dev/null 2>&1 || true
  fi

  sleep 5
done

FINAL_STATE="$(gh pr view "$PR_NUM" -R "$REPO" --json state --jq '.state')"
if [[ "$FINAL_STATE" != "MERGED" ]]; then
  echo "ERROR: Timed out waiting for PR #$PR_NUM to merge ($PR_URL)." >&2
  exit 1
fi

git checkout main --quiet
git pull origin main --quiet
git branch -D "$BRANCH" >/dev/null 2>&1 || true
HEAD_SHA="$(git rev-parse --short HEAD)"

PAGES_STATUS="skipped(docs/gov)"
if [[ "$NEEDS_PAGES" -eq 1 ]]; then
  sleep 4
  for _ in $(seq 1 36); do
    PAGES_JSON="$(gh run list -R "$REPO" --branch main --workflow pages.yml --limit 1 --json status,conclusion)"
    P_STAT="$(jq -r '.[0].status // ""' <<<"$PAGES_JSON")"
    P_CONC="$(jq -r '.[0].conclusion // ""' <<<"$PAGES_JSON")"
    if [[ "$P_STAT" == "completed" ]]; then
      if [[ "$P_CONC" != "success" ]]; then
        echo "ERROR: Deploy to GitHub Pages failed on main ($P_CONC)." >&2
        exit 1
      fi
      PAGES_STATUS="success"
      break
    fi
    sleep 4
  done
fi

echo "OK: PR #$PR_NUM merged -> main ($HEAD_SHA) | url=$PR_URL | pages=$PAGES_STATUS"
