---
name: team-sharding-refactor
description: >-
  Split multi-part features or God-file refactorings (YamazumiView.tsx,
  StudyStore.ts, SmartInspectorPanel.tsx) across 2 concurrent Antigravity
  accounts without Git merge conflicts, or check active file footprints on open
  PRs/branches before editing shared files. Activate when planning parallel team
  work or modularizing large files.
---

# Two-Account Parallel Sharding & Zero-Conflict Refactoring

## 1. Live Footprint Check Against the 2nd Antigravity Account
Before starting a large task or touching shared hubs (`StudyStore.ts`, `actions.ts`, `domain.ts`, `YamazumiView.tsx`), inspect what the parallel session is touching:
```bash
git fetch origin --quiet
gh pr list -R sgsmcfe/TimeStudy --state open --json number,title,headRefName
# For each open PR #<N>, list its touched files (zero diff body spam):
gh pr diff <N> -R sgsmcfe/TimeStudy --name-only
# Also check un-PR'd active remote branches updated recently:
git for-each-ref --sort=-committerdate --format='%(refname:short) %(committerdate:relative)' refs/remotes/origin/ | head -n 8
```

## 2. Conflict-Free Sharding Rules (Disjoint File Sets)
When dividing a backlog or epic across **Account A** and **Account B**, partition strictly along orthogonal module boundaries so `Files(Account A) ∩ Files(Account B) = ∅`:

| Boundary | Account A Slice Example | Account B Slice Example | Shared Hub Rule |
|---|---|---|---|
| **By Pillar Views** | `src/components/phase1/*` + `phase1-capture.test.tsx` | `src/components/phase2/{MiniVsm,Spaghetti,Smed}View.tsx` + `phase3-pdca-sim.test.tsx` | Land any `domain.ts` / `sanitizer.ts` types first in a tiny 2-min prerequisite PR! |
| **By Pure Engine** | `src/engine/{statistics,yamazumi}.ts` + `{statistics,yamazumi_gantt}.test.ts` | `src/engine/{vsm,spaghetti,pdca}.ts` + `{spaghetti_vsm,pdca_engine}.test.ts` | Only add assertions at distinct named helpers if both touch `robustness.test.ts`. |
| **Code vs Export/Docs** | `src/engine/*` + `src/components/*` | `src/export/*` + `docs/*` | Zero overlap. |

> **Rule of the Prerequisite Schema PR**: If two parallel tasks both require new fields in `src/types/domain.ts` or `src/state/StudyStore.ts`, merge a minimal **Schema/Stub PR** (`~30 lines`) to `main` *first*, then branch Account A and Account B from that commit.

## 3. Safe God-File Modularization Protocol (`> 45 KB` Files)
When extracting sub-modules from `YamazumiView.tsx` (`63 KB`), `StudyStore.ts` (`58 KB`), or `SmartInspectorPanel.tsx` (`54 KB`):
1. **Isolate in a Dedicated Refactor-Only PR**: Never mix structural file-splitting with behavior/formula changes or while the 2nd account has an open PR touching that file.
2. **Preserve Public Re-Exports**: Keep existing exported symbol names and signatures on the entry file (`export { ... } from './subModule'`) so external imports do not churn across 20 files.
3. **Preserve Contractual DOM Selectors**: Cross-check `e2e-playwright-debug` (`references/dom-selectors-by-view.md`) so 100% of `#id` and `data-*` hooks remain intact, then run `npm run verify:impact` (`Level 2` or `--full`).
