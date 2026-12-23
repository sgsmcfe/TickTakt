---
name: e2e-playwright-debug
description: >-
  Run, debug, or extend Playwright headless Chromium E2E tests
  (scripts/e2e-verify.mjs, scripts/e2e-scenarios.mjs,
  scripts/e2e-hmi-crash-test.mjs), run a single Use Case (UC_FILTER=UC01..UC10)
  or single Crash-Test phase (CRASH_PHASE=wcag/evpack/fitts/xss/stress), or
  check contractual DOM #id / data-* selectors before editing React views.
  Activate whenever debugging E2E failures, refactoring UI views, or adding E2E
  assertions.
---

# Playwright E2E Harness, Targeted Slices & Contractual DOM Selectors

## 1. Three-Script Architecture (`playwright-core` against `vite preview`)
All 3 scripts require a fresh production bundle (`npm run build` / `npx vite build --logLevel warn`) before running, enforce **0 external network requests**, assert **0 `console.error` / `pageerror` / `NaN` / `Infinity` / `undefined`**, and expose the live store at `window.__ticktakt` (legacy alias `window.__timestudy`):

| Suite | Port | Script | Purpose |
|---|---:|---|---|
| **Smoke 16 Views** | `4173` | `scripts/e2e-verify.mjs` | Fast smoke across all 16 views, 2x PNG dimensions, 12-sheet `.xlsx` download, Dark + `1280x720`. |
| **10 Use Cases** | `4174` | `scripts/e2e-scenarios.mjs` | `UC01`..`UC10` end-to-end industrial workflows + IndexedDB reload persistence. |
| **HMI Crash-Test** | `4175` | `scripts/e2e-hmi-crash-test.mjs` | `1`: EV-Pack 400V (`78,033 EUR/yr`), `2`: 32 WCAG 2.2 AA sweeps, `3`: GOMS-KLM/Fitts, `4`: XSS/Fuzz, `5`: 1500-obs Stress + Chaos Monkey. |

## 2. Fast Targeted Execution (`6–8 s` Instead of `110 s`)
Never run all 10 UCs or all 5 Crash-Test phases during iterative debugging — filter to the exact slice:
```bash
npx vite build --logLevel warn
# Run 1 (or comma-separated) Use Case(s):
UC_FILTER=UC06 npm run test:e2e:scenarios
UC_FILTER=UC04,UC09 npm run test:e2e:scenarios

# Run 1 (or comma-separated) Crash-Test phase(s) (1|evpack, 2|wcag, 3|fitts, 4|xss, 5|stress):
CRASH_PHASE=wcag npm run test:crash
CRASH_PHASE=evpack,xss npm run test:crash
```

## 3. View -> Use Case Mapping
- **Video Timing (`phase1`)**: `UC01` (`L182`) · **Live 0-Video + Gantt (`live`)**: `UC02` (`L331`)
- **Shopfloor Layout -> Spaghetti (`layout`, `spaghetti`)**: `UC03` (`L464`)
- **Unified SMED -> `3. PDCA` (`smed`, `pdca`)**: `UC04` (`L612`)
- **Variations, MOST, `N_req`, Outliers, Pareto (`variations`, `settings`)**: `UC05` (`L735`)
- **Yamazumi, Mixed-Model, Water Spider, Baton, Shojinka (`yamazumi`)**: `UC06` (`L844`)
- **PERT/CPM, SWCT Blocking Wait, Mini-VSM (`pert`, `gantt`, `vsm`)**: `UC07` (`L956`)
- **REBA/RULA, TWI SOP Snapshot & Privacy Blur (`sop`)**: `UC08` (`L1052`)
- **Multi-Shift Capacity & Master PDCA ROI (`capacity`, `pdca`)**: `UC09` (`L1152`)
- **Matrix Import, 12-Sheet XLSX, Study Diff, Responsive (`exports`)**: `UC10` (`L1267`)

## 4. Contractual DOM Selectors Guardrail
Before renaming or removing any `id="..."` or `data-*` attribute in `src/components/`, check [`references/dom-selectors-by-view.md`](./references/dom-selectors-by-view.md) (or refresh live via `bash .agents/skills/e2e-playwright-debug/scripts/extract-selectors.sh`).
