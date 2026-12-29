---
name: simulation-kaizen-pdca
description: >-
  Implement or modify Kaizen Simulation Mode across Yamazumi, Mini-VSM,
  Spaghetti A*, Variations & Mudas Pareto, Gantt SWCT, SMED, or Capacity, and
  wire PDCA action cards into the Master 3. PDCA Financial ROI Hub
  (evaluatePdcaPortfolio). Activate whenever working on Simulation mode,
  baseline isolation, PDCA cards, ROI calculations, or Demo B (EV-Pack 400V).
---

# Simulation Mode, Baseline Isolation & Master PDCA ROI Hub

## 1. Non-Negotiable Architecture Rules
1. **Strict Baseline Isolation**: Simulation toggles (`ui.simMode` / `opts.future = true`) and `project.kaizen` mutations **must never alter** `project.observations`, `project.buffers`, `project.layout.blocks`, or `project.operations` baseline measurements.
2. **Single Source of Truth ROI (`3. PDCA`)**: 100% of financial & time gains flow through `evaluatePdcaAction` and `evaluatePdcaPortfolio` in `src/engine/pdca.ts` with **zero double counting** between marginal per-card previews and consolidated portfolio totals.
3. **Monte Carlo Coverage**: Every new simulation override or PDCA effect must be exercised in `runAllEngines` (`src/engine/__tests__/robustness.test.ts`).

## 2. Exact File & Symbol Map (Use `rg -n` + Bounded `view_file`)
- **Domain Types**: `src/types/domain.ts` (`KaizenState`, `PdcaAction`, `PdcaSource`, `SmedEffect`, `VsmEffect`, `PdcaSimLink`, `SimStep`, `WipBufferOverride`).
- **Sanitizer**: `src/engine/sanitizer.ts` (`sanitizeProject` — clean orphan IDs, clamp finite bounds, preserve legacy files).
- **Pure Simulation Actions**: `src/state/actions.ts`:
  - Layout/Spaghetti sim: `upsertSimBlock`, `deleteSimBlock`, `resetSimLayout` (`kaizen.simLayout`).
  - VSM sim isolation: `setSimVsmWip`, `updateSimMeasuredBuffer`, `removeSimMeasuredBuffer`, `restoreSimMeasuredBuffer`, `addSimStep`, `addSimBuffer`, `setSimTakt`, `resetSimVsm` (`src/engine/buffers.ts` -> `resolveEffectiveBuffers(project, future)`).
- **Simulation Engines (`future: true` / `applyKaizen: true`)**:
  - `src/engine/yamazumi.ts`: `computeOpKaizen`, `resolveOpMasking`, `computeYamazumi`, `computeSimulatedPareto`, `isMudaNotePdca`, `findMudaGroupForPdca`.
  - `src/engine/pdca.ts`: `evaluatePdcaAction`, `evaluatePdcaPortfolio`.
  - `src/engine/smed.ts`: `computeSmed` (`smedEffect`: `'externalize' | 'parallelize' | 'streamline'`), `computeKaizenRoi`.
  - `src/engine/vsm.ts`: `computeVsm(..., { future })` · `src/engine/spaghetti.ts`: `computeSpaghetti(..., { future })` · `src/engine/gantt.ts`: `standardGantt(..., { future })` · `src/engine/pert.ts`: `isDecoupledByBuffer(..., future)`.
- **Views**: `src/components/phase2/{PdcaView,YamazumiView,MiniVsmView,SpaghettiView,VariationsMudasView,GanttView,SmedView,CapacityTaktView}.tsx`.

## 3. Critical Pitfalls
- **Grouped `(Muda + Note)` PDCA (`muda_note`)**: Upserts **one unified PDCA card** across all matching occurrences (`mudaNotes` per-tag map vs legacy `note`), updating Pareto (`computeSimulatedPareto`), Yamazumi, and PDCA ROI dynamically.
- **VSM Buffer Edits in Sim**: Never mutate `project.buffers` when `simMode` is ON — route edits through `vsmBufferOverrides` / `simBuffers` so toggling back to Measured restores 100% of Current state.
- **Demo B Invariants**: If touching `pdca.ts`, `smed.ts`, `yamazumi.ts`, or `demoEvPack.ts`, read [`references/demo-and-pdca-invariants.md`](./references/demo-and-pdca-invariants.md) first.
- **Sister-Line Template & Yokoten PDCA (`SCHEMA_VERSION = 1`)**:
  - `PdcaAction` optional Yokoten fields (`sharedGroupId`, `originStudyName`, `sharedCapex`) are sanitized in `sanitizer.ts`. Pure helpers live in `src/engine/studyDiff.ts` (`compareStudies` with `presence: 'both' | 'base_only' | 'target_only'`, `remapPdcaActionForTarget` with `enabled: false`, `comparePdcaPortfolios` deduplicating `sharedCapex !== false` via `max(base, target)`).
  - `StudyStore.duplicateAsTemplate` must always reset `copy.kaizen = defaultKaizen()` (never a partial literal missing `virtualBars: []`), and `Project` has no `liveSessions` property. In tests, refresh `ui.projects` with `await store.flushSave()` (not private `store.setUi`).

## 4. Fast Targeted Iteration Commands
```bash
npx vitest run src/engine/__tests__/pdca_engine.test.ts src/engine/__tests__/smed_roi.test.ts --reporter=agent --silent=passed-only
npx vitest run src/components/__tests__/phase3-pdca-sim.test.tsx --reporter=agent --silent=passed-only
```
