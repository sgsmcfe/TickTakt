---
name: lean-engine-formula
description: >-
  Add, audit, or modify pure mathematical Lean / Industrial Engineering
  algorithms in src/engine/*.ts (LRT, Student N_req, Tukey/Grubbs outliers,
  Basic MOST/TMU, piece-count amortization, Yamazumi Mixed-Model/RPW/Shojinka/machine
  masking, PERT/CPM, SMED/EPEI, REBA/RULA, Spaghetti A*, Mini-VSM/Little's Law,
  Capacity). Activate whenever changing formulas, thresholds, or engine metrics.
---

# Lean Engine Formulas, Fuzzing & Bilingual Math Sync

## 1. Engine Purity & Numeric Safety Rules
1. **Zero React/DOM/Storage Imports** inside `src/engine/*.ts`.
2. **`Number.isFinite` Guardrail**: Guard every division (`EPS = 1e-9`, `safe()`, `clamp()` from `src/engine/timeFormat.ts`) against `n = 0`, `taktSec = 0`, empty operations, cyclic PERT graphs, or `batchSize <= 0`.
3. **Metamorphic & Monte Carlo Invariants**:
   - Check relational invariants `MR1–MR5` in `src/engine/__tests__/metamorphic.test.ts` (time-scale linearity, SMED sequential conservation, bottleneck non-increase, PDCA/PERT monotonicity, hourly-rate homogeneity).
   - Register or assert new outputs in `runAllEngines` (`src/engine/__tests__/robustness.test.ts` — 1,000 random factories, `LBE ∈ [0, 100]`, `PCE ∈ [0, 100]`, `Slack >= 0`, Pareto conservation).

## 2. Exact Engine Entry-Point Map
- `src/engine/statistics.ts`: `analyze`, `computeLrt` (`inLrtCluster`), `computeSampleAdequacy` (`studentT`), `detectOutlierIndices`, `standardizeManualSec`, `referenceBaseSec` (MOST/manual `n=0` fallback), `offCycleUnitSec` (`amortizeByStudyPieces`), `resolveObsMudaNote`, `getDeclaredMudaPresets`.
- `src/engine/yamazumi.ts`: `computeYamazumi`, `computeOpKaizen`, `resolveOpMasking` (steady-state 2nd-piece parallel machine masking, `maskedOnce`, `1-in-K`), `autoBalanceRpw` (preserves `fixedStation` & Water Spider `ws-*`), `autoBalanceSharedZones` (Baton Zones), `generateStaffingScenarios` (Shojinka DP).
- `src/engine/pert.ts` & `buffers.ts`: `wouldCreateCycle`, `topologicalSortOps`, `computePert`, `isDecoupledByBuffer`, `resolveEffectiveBuffers`.
- `src/engine/smed.ts`: `computeSmed` (4-stage IED/OED, Pit-Crew `1..K`, EPEI lot), `computeKaizenRoi`.
- `src/engine/vsm.ts`: `computeVsm` (Little's Law, PCE, dynamic box split) · `src/engine/spaghetti.ts`: `astar`, `computeSpaghetti`.
- `src/engine/ergonomics.ts`: `computeReba` (1..15), `computeRula` (1..7), `computeYamazumiErgo`.
- `src/engine/capacity.ts`: `computeTakt`, `computeCapacity`, `computeShiftModulatedCapacity` (`1x8`..`5x8`).
- `src/engine/timeFormat.ts`: `parseBasicMost`, `secToCmin`, `secToTmu`, `assignMissingTakeAnchors`.

## 3. UI & Bilingual Formula Documentation Sync (Surgical Only)
- If a user-configurable methodology parameter or displayed formula changes, check `src/components/phase2/MethodologySettingsView.tsx`.
- When an equation, fallback rule, or threshold changes, locate the exact section with `rg -n` (do **not** read the whole 53 KB file!) and update **only** that section in:
  - `docs/MEMOIRE_TECHNIQUE.md` (FR)
  - `docs/FORMULAS_AND_LEAN_METHODOLOGY.md` (EN)
  - Escape literal currency symbols (`EUR`, `USD`, or `\$`) near KaTeX `$...$` blocks.

## 4. Fast Targeted Iteration Command
```bash
npx vitest run src/engine/__tests__/<target>.test.ts src/engine/__tests__/metamorphic.test.ts src/engine/__tests__/robustness.test.ts --reporter=agent --silent=passed-only
```
