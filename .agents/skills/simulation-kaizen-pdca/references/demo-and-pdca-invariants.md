# Demo B (EV-Pack 400V) & Master PDCA Portfolio Invariants

Read this reference when modifying `src/engine/pdca.ts`, `src/engine/smed.ts`, `src/engine/yamazumi.ts`, or `src/data/demoEvPack.ts`.

## 1. Built-In Industrial Crash-Test Fixture (`Demo B`)
- **File**: `src/data/demoEvPack.ts` (**EV-Pack Module 400V — Usine Lyon-Vénissieux**).
- **Asserted by**: `src/engine/__tests__/pdca_engine.test.ts`, `src/components/__tests__/phase3-pdca-sim.test.tsx`, and `scripts/e2e-hmi-crash-test.mjs` (`npm run test:crash`).
- **Exact Regression Invariants**:
  - **19 operations** & **11 active PDCA cards** spanning all **8 PDCA sources**: `spaghetti`, `muda`, `ergo`, `yamazumi`, `smed`, `vsm`, `pert`, `capacity`.
  - **Consolidated Annual ROI**: **`78,033 EUR/yr`** (`portfolio.totalAnnualSavingsEur` rounded).
  - **Bottleneck Cycle Time**: reduced below Takt (`< 192.9 s`; Crash-Test target `161.7 s` / `180.3 s` depending on regime).
  - **SMED Downtime Reduction**: `920.0 s` (1 crew) -> `393.2 s` (`sm4` externalized OED `210 s` + Pit-Crew `2` crews + `-30 %` streamline on `sm3`) = **`-526.8 s` (`-57 %`)**, EPEI lot `140 -> 60 pcs`.

## 2. Zero Double-Counting Portfolio Contract (`src/engine/pdca.ts`)
- **Marginal Card Evaluation (`evaluatePdcaAction`)**: Computes the isolated delta of a single card against baseline (or active state) for card badge display.
- **Portfolio Evaluation (`evaluatePdcaPortfolio`)**: Applies **all active (`status !== 'cancelled'` / enabled) PDCA cards simultaneously** onto a single cloned simulation state, deriving:
  1. Cycle/Labor savings from the net Yamazumi bottleneck & operator hours delta.
  2. Changeover savings from the net `computeSmed` IED downtime delta across annual changeovers.
  3. WIP / Lead-Time & floor/carrying effects from `computeVsm(..., { future: true })` (`vsmEffect`).
  4. Total CapEx (`sum(capexEur)`) and consolidated `paybackMonths`.
- Never sum individual marginal card savings to obtain `totalAnnualSavingsEur` when multiple cards target overlapping operations, Mudas, or SMED tasks.
