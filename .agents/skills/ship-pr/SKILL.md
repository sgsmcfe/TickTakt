---
name: ship-pr
description: >-
  Coordinate multi-account Antigravity Git/GitHub delivery on sgsmcfe/TickTakt:
  pre-sync against origin/main, run silent impact-graduated verification
  (verify-impact.sh), open a Pull Request, and auto-merge with silent rebase
  recovery (ship.sh). Activate whenever committing, verifying before push, or
  opening/merging a Pull Request.
---

# Ship PR — Multi-Account Team Workflow (Low-Token)

`sgsmcfe/TickTakt` runs with **2 concurrent Antigravity sessions** on a protected `main` branch (`enforce_admins: true`, required status check `verify`, `strict: true`, `delete_branch_on_merge: true`).

## 1. Pre-Flight Coordination (Before Coding)
Run once at task start:
```bash
git fetch origin && gh pr list -R sgsmcfe/TickTakt --state open --json number,title,headRefName
git checkout -b <type>/<short-topic> origin/main
```
- Never commit or push directly to `main`.
- Check open PRs so you do not collide on the same files as the parallel Antigravity session.

## 2. Silent Impact-Graduated Verification
Run the deterministic verifier instead of verbose multi-suite commands:
```bash
npm run verify:impact
```
([`scripts/verify-impact.sh`](./scripts/verify-impact.sh) inspects `git diff` against `origin/main`, runs the exact required tier — **L0** docs/governance, **L1** `verify:quiet`, **L2** `verify:quiet` + `test:e2e`, or **L3** full E2E scenarios + WCAG crash-test when styles/demos/E2E scripts change — and prints **1 line on pass** or the exact failure log on error. Pass `--full` to force L3.)

## 3. Commit Hygiene
1. Verify `git status --short` (no `dist/`, `e2e-shots/`, temp files, or secrets).
2. Check impact-only doc rules in [`AGENTS.md`](../../../AGENTS.md): **do not touch docs** unless formulas, user-visible UI workflows, CLI commands, XLSX sheets, or architecture actually changed. Never add hardcoded test counts.
3. Stage explicit paths and commit with Conventional Commits (`feat(...)`, `fix(...)`, `docs(...)`, `chore(...)`).

## 4. Silent One-Command PR, Rebase & Auto-Merge
Never run `gh pr checks --watch` or `gh run watch` (they flood context with repeated polling frames). Use [`scripts/ship.sh`](./scripts/ship.sh):
```bash
bash .agents/skills/ship-pr/scripts/ship.sh \
  "<type>(<scope>): <concise title>" \
  "$(cat <<'EOF'
## Résumé des modifications
- <bullet 1>

## Validation (selon impact — `npm run verify:impact`)
- [x] Niveau exécuté : `npm run verify:impact` -> PASS
- [x] Invariants : `SCHEMA_VERSION = 1`, isolation Mesuré vs Simulation, 100 % local

## Documentation
- [x] <fichiers mis à jour ou N/A (aucun impact doc)>
EOF
)"
```
`ship.sh` pushes the branch, creates (or updates) the PR, enables `--auto --squash --delete-branch`, silently rebases onto `origin/main` if the parallel account merged in the meantime, waits silently for `MERGED` (and GitHub Pages only when build-affecting paths changed), resets local `main`, and prints **1 single summary line**.

## 5. Edge Cases & Post-Deploy
- **Single-branch `stale info` after rebase**: if `git push --force-with-lease` rejects after a rebase onto `origin/main`, run `git fetch origin`, push cleanly with explicit lease, and let `gh pr merge --auto --squash --delete-branch` complete.
- **User reminder**: whenever `pages=success` is reported after merging UI changes, remind the user to hard-refresh (`Ctrl+Shift+R`) to bypass browser cache.
