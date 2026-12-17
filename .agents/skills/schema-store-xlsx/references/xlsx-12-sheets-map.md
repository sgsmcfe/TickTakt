# 12-Sheet Excel Workbook Contract (`src/export/excelExport.ts`)

Read this reference when editing `src/export/excelExport.ts`, `src/export/__tests__/export_storage.test.ts`, or `scripts/e2e-{verify,scenarios}.mjs`.

## Exact `SHEET_NAMES` Order (12 Sheets — Asserted by Unit & E2E Suites)
1. `Summary & KPIs` — Study metadata, provenance notice, Takt, Bottleneck, LBE, VA%, PCE, active regime, consolidated PDCA ROI.
2. `Raw Observations` — Every observation with immutable `Take Code` (`assignMissingTakeAnchors`), video, operator, station, `startSec`, `endSec`, `batchSize`, unit duration, `excluded`, Muda tags & `Linked Muda Causes` (`mudaNotes`).
3. `Operation Stats` — Per-operation `N` (pieces/obs), LRT, Mean, Median, SD, CV%, Min/Max, `N_req` Student adequacy, IQR/Grubbs outlier count, Rating/PFD standard time, Basic MOST fallback.
4. `Muda Pareto` — Waste categories & grouped `(Muda + Note)` frequency, mean, total loss, and cumulative `%`.
5. `Yamazumi Data` — Current vs Future operator/station bars, VA / NVA Necessary / Muda / Off-Cycle / Machine Wait / Masked breakdown.
6. `Spaghetti & Travel` — Corridor matrix, A\* vs direct distances (m), trip counts, and walk time per cycle/shift.
7. `WIP & Mini-VSM` — Process boxes, effective buffers (`min/avg/max`), Little's Law Lead Time, VA Time, and PCE%.
8. `Capacity & Shifts` — 5 shift regimes (`1x8`..`5x8`), OEE-adjusted net time, max weekly output, utilization%, and bottleneck margin.
9. `Kaizen Action Plan` — Master `3. PDCA` portfolio rows (source, owner, status, marginal vs portfolio time/EUR savings, CapEx, Payback months).
10. `PERT & Methodology` — Critical path nodes, ES/EF/LS/LF/Slack, precedence edges, WIP decoupling, and active methodology settings.
11. `Standard Work SOP` — TWI Job Instruction steps, Key Points, Reasons, safety/quality flags, and document governance (`docCode`, `revision`, `approver`).
12. `SMED & Ergonomics` — 4-stage IED/OED tasks, Pit-Crew lane assignments, EPEI recommended lot, and REBA (`1..15`) / RULA (`1..7`) posture scores.
