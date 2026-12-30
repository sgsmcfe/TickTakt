# Architecture & Testing Guide

## 1. High-Level Design

TickTakt (`v2.0.0`, formerly *TimeStudy*) is a **100% client-side** React 19 + TypeScript application bundled with Vite. All calculation engines are **stateless, deterministic pure functions** under `src/engine/`, strictly decoupled from React and DOM APIs so they execute under Node.js, fuzz-test cleanly with `fast-check`, and remain backward compatible with `SCHEMA_VERSION = 1`.

```
src/
├── types/domain.ts                  # Canonical Project schema (SCHEMA_VERSION = 1; SmedEffect, VsmEffect, PdcaSimLink)
├── data/
│   ├── defaults.ts                  # 8 TIMWOODS Mudas, 5 shift regimes, costing/governance defaults, emptyProject()
│   ├── demoEDrive.ts                # Default Demo A ("E-Drive 800V Assembly Cell", all 16 modules, 6 variants, 24 SMED, 17 PDCA across 9 sources)
│   ├── demoProject.ts               # Deterministic seeded Demo B ("Assembly Line", mulberry32) & re-exports
│   └── demoEvPack.ts                # Built-in Demo C ("EV-Pack Module 400V", 19 ops / 11 PDCA)
├── engine/                          # Pure calculation modules (0 React/DOM dependencies)
│   ├── timeFormat.ts                # Safe math, s / cmin / TMU / mm:ss formatting, Basic MOST parser, immutable multi-video take anchors (`videoAnchorPrefix`, `formatTakeCode`, `assignMissingTakeAnchors`)
│   ├── statistics.ts                # LRT (with MOST/manual n=0 fallback & `inLrtCluster`), piece-based N = Σ batchSize & cyclic amortization (`amortizeByStudyPieces`), ILO/Student N_req, Tukey IQR/Grubbs outliers, Rating/PFD overrides, Pareto, grouped `(Muda Tag + Note)` presets & `MudaNoteGroup` analytics, isolated per-tag `mudaNotes`, `maskedOnce` propagation
│   ├── yamazumi.ts                  # Mixed-Model Yamazumi, Kaizen Muda-only %, dynamic `muda_note` PDCA cuts (`isMudaNotePdca`, `findMudaGroupForPdca`, `computeSimulatedPareto`), Baton Zones, Shojinka DP, RPW + PERT (preserving Water Spider)
│   ├── gantt.ts                     # Observed Gantt + SWCT (PERT wait, WIP buffer lift, masked machine time, fractional 1/K masking, "__all" video stitching, operation grouping, untimed lanes)
│   ├── pert.ts                      # DAG cycle prevention, CPM passes (ES/EF/LS/LF/Slack), Simulation-aware WIP buffer decoupling (`resolveEffectiveBuffers`)
│   ├── smed.ts                      # 4-stage SMED IED/OED (baseline + PDCA smedEffect), Pit-Crew Gantt, EPEI lot sizing, Financial ROI
│   ├── pdca.ts                      # Master PDCA ROI engine: evaluatePdcaAction (marginal delta) & evaluatePdcaPortfolio (zero-double-count consolidated totals, incl. `computeEliminatedSpikeSecPerPc` for `muda_note` cards)
│   ├── ergonomics.ts                # Deterministic REBA (1..15) & RULA (1..7) + time-weighted Yamazumi exposure
│   ├── studyDiff.ts                 # T0 vs T1 study comparator (8 KPIs incl. SMED downtime) & Kaizen realization %
│   ├── spaghetti.ts                 # Grid builder, 8-directional octile A* pathfinder, flow aggregation & Simulation mode (layoutBlocks / moves / PDCA walking deductions)
│   ├── buffers.ts                   # Pure Simulation buffer overlay resolver (normBufferWip, resolveEffectiveBuffers: vsmBufferOverrides / null removals / simBuffers)
│   ├── topology.ts                  # Generalized parallel topology contract (OR/AND/Bi-Face/CONWIP/rework/masking), intra-station CPM, Welch unpooled t-test, silent auto-inferences
│   ├── desSimulator.ts              # Universal DES Lite discrete-event engine (OR/AND/Bi-Face/shared-operator A* walk/P_MI/CONWIP sweep, EPT Waiting guard, guarded Bootstrap N>=8)
│   ├── vsm.ts                       # Dynamic process boxes (moves/splits/masking/simSteps/scenario & fixed sim takt/active buffer cuts), Little's Law, PCE, What-Ifs
│   ├── capacity.ts                  # Takt + 1×8..5×8 extrapolation + shift-modulated capacity
│   └── sanitizer.ts                 # Defensive JSON repair (idempotent round-trips, deterministic `takeSeq`/`takeCode`, `mudaNotes`, `'muda_note'` PDCA cleanup)
├── storage/persistence.ts           # IndexedDB KV (`ticktakt-db`, non-destructive migration from `timestudy-db`) + File System Access debounced autosaver + Brave persistent storage / periodic JSON auto-backup
├── export/
│   ├── excelExport.ts               # 12-sheet SheetJS (.xlsx) workbook generator (`Take Code`, `Linked Muda Causes` table, reconciled via evaluatePdcaPortfolio)
│   ├── matrixImport.ts              # Time study matrix (.xlsx / .csv) importer & template generator (assigns monotonic `takeSeq`/`takeCode`)
│   └── imageExport.ts               # SVG → 2× theme-aware PNG (fragment URL normalized, `.svg-no-export` stripped) + A3 landscape print helper
├── state/
│   ├── actions.ts                   # Pure project reducers, monotonic `allocateTakeAnchor` (non-destructive across edit/shift/split), A–Z hotkey helpers (`opHotkeyLetter`, `opIndexFromKey`, `opBadgeLabel`), unified Time Study / SMED capture filters & CSV parser
│   ├── phaseLifecycle.ts            # Pure Measured <-> Simulation promotion (`T0 -> T1 -> T2`), 1-click SimStep handover (`simFallbackSec`), epoch hygiene, embedded archive restore
│   ├── StudyStore.ts                # External store (useSyncExternalStore), 16 ViewIds / 3 PillarIds, client-side startup deep-links (`?view=&sim=&live=`), Operator Auto (routing) vs override + unified `filterByOperator`, standalone Live sessions, multi-clip `openOpClips`/`openObsClips`/`openObservationInTimeline`, `relinkVideoFiles`, `toggleDeclaredMudaNote`/`setMudaNote`/`upsertMudaNotePdca`, read-only archive preview, 200-step undo/redo
│   └── StudyContext.tsx             # React context + media hooks
├── utils/
│   ├── mediaController.ts           # Unified <video> (with deferred `pendingSeekSec` after load), virtual clock & Live Stopwatch playback controller
│   ├── videoSnapshot.ts             # Operation-aware capture (offscreen video seek, stage, shop-floor diagram) & photo upload scaling
│   └── privacyBlur.ts               # Client-side irreversible 14×14 px mosaic privacy pixelation
├── styles/                          # Paper Stone Light & Deep Sumi Dark vanilla CSS (tokens.css WCAG 2.2 AA/AAA, app.css Inter sans-serif, print.css A3)
└── components/
    ├── Icons.tsx                    # Zero-dependency 1.5px engineering SVG icon set, monochrome TickTakt BrandMark & BrandWordmark
    ├── Sidebar.tsx, common.tsx
    ├── shared/                      # LayoutCanvas (shared by 1. Measure Layout Editor and 2. Analyse Spaghetti Diagram)
    ├── phase1/                      # Phase1Workspace (Video + Live Stopwatch, Time Study & SMED focus), LayoutEditorView, OperationsSetupView, VideoPlayerPanel (+ dual compare & batch relink), SyntheticStage, QuickCaptureBar, MultiTrackTimeline (+ ContextBar), SmartInspectorPanel
    └── phase2/                      # ExecutiveOverview, VariationsMudasView (`#muda-groups-panel`), GanttView, PertView, YamazumiView, SmedView, SpaghettiView, MiniVsmView, CapacityTaktView, PdcaView (Master PDCA & ROI Hub), StandardWorkSopView (per-take capture selector), MethodologySettingsView, CompareView, CompareVisuals, charts, shared (`PipVideoModal` Solo ↔ Grille 2×2 + LRT cluster tabs)
```

---

## 2. Persistence & Resilience

1. **Browser IndexedDB (`IdbKV` — `ticktakt-db`)**: Stores projects, active project ID, UI preferences (language, theme, layout, sidebar state), and the serialized `FileSystemDirectoryHandle`. On first load, `migrateLegacyKV()` non-destructively copies existing studies from legacy `timestudy-db` if `ticktakt-db` is empty. Falls back to `MemoryKV` in headless or restricted environments.
2. **Local Folder Autosave (`FolderAutosaver`)**: Uses the File System Access API (`showDirectoryPicker({ id: 'ticktakt' })`) on Chrome/Edge over `https://` or `localhost`. Writes are serialized sequentially and debounced (~800 ms) into `<sanitized-name>.ticktakt.json` while transparently opening legacy `.timestudy.json` files. Permission revocation or browser restart gracefully transitions status to `needs_permission` with a 1-click **Reconnect** action.
3. **Defensive JSON Sanitizer (`sanitizeProject`)**: Every imported or loaded JSON payload passes through `sanitizeProject()`:
   - Never throws on arbitrary or truncated JSON.
   - Deduplicates IDs, clamps negative/`NaN`/`Infinity` values, swaps inverted `startSec > endSec`, drops orphaned observations, cleans dangling foreign keys, assigns deterministic missing `takeSeq`/`takeCode` anchors without mutating existing ones, normalizes layout blocks inside grid bounds, preserves omitted optional fields (`SCHEMA_VERSION = 1`), and returns structured `warnings[]`.

---

## 3. Six-Layer Verification Strategy

| Layer | File(s) | Scope |
|---|---|---|
| **1. Unit & Formula Tests** | `src/engine/__tests__/{statistics,capacity,pert,yamazumi_gantt,smed_roi,pdca_engine,ergonomics_diff,spaghetti_vsm}.test.ts` | Exact formula verification for LRT, `inLrtCluster`, MOST `n=0` fallback, `N_req`, IQR/Grubbs outliers, per-op Rating/PFD, unique `takeSeq`/`takeCode` anchors across >10 videos & timestamp immutability, grouped `(Muda + Note)` stats & `muda_note` PDCA elimination, PERT/CPM, Mixed-Model & RPW Yamazumi (Water Spider & Monument preservation), 4-stage SMED & EPEI, Master PDCA Hub `evaluatePdcaPortfolio` / zero double counting, VSM `vsmEffect`, REBA/RULA exposure, 8-KPI Study Diff, A\* routing, Little's Law, and 5 shift regimes. |
| **2. Metamorphic & Monte Carlo Fuzzing** | `src/engine/__tests__/{metamorphic,robustness,audit_simulations}.test.ts` | Relational metamorphic invariants (`MR1`–`MR5`), `fast-check` property corruption tests against `sanitizeProject`, high-load stress tests, plus **1,000 random factories** Monte Carlo verification across **all pure engines** (incl. `computeSimulatedPareto` & `muda_note` PDCA cards: finite outputs, Pareto conservation, `LBE ∈ [0, 100]`, `PCE ∈ [0, 100]`, `Slack ≥ 0`, non-negative distances). |
| **3. Export, Storage & React UI** | `src/export/__tests__/{export_storage,matrixImport}.test.ts`, `src/components/__tests__/{phase1-capture,phase2-analyse,phase3-pdca-sim}.test.tsx` | SheetJS `.xlsx` **12-sheet** round-trip, Excel/CSV matrix import, debounced `FolderAutosaver` + Brave autosave/periodic JSON backup, standalone zero-video Live Stopwatch + restored Live Multi-Track Gantt, `1. Mesure / 2. Analyse / 3. PDCA` pillar switcher, Phase 1 layouts / `A–Z` 26-op hotkeys / `Operator: Auto` vs Override / unified filter / immutable `#obs-take-code` / 1-click `#obs-reuse-mudas`, `#table-muda-groups` single-card PDCA upsert, multi-clip 4-take LRT `Grid 2×2` PiP from Yamazumi, unified Video/Live SMED capture, Layout Editor, SMED → PDCA decoupling, Master PDCA Hub, Demo A & Demo B switching, `ChartFrame` / `svgToString` PNG export, VSM/Spaghetti/Variations/Gantt Simulation Mode, and all 16 views. |
| **4. Smoke Browser E2E** | `scripts/e2e-verify.mjs` (`npm run test:e2e`) | Headless Chrome via `playwright-core` against `vite preview` verifying all **16 views** across 3 pillars, Layout→Spaghetti integration, `#muda-groups-panel` + multi-clip PiP `Grille 2×2` from `#table-opstats`, VSM & Spaghetti Simulation Mode transitions, Live Multi-Track Gantt, Master PDCA Hub, 2× chart PNG dimension checks (Light + Dark + Demo B), 12-sheet `.xlsx` download, dark mode, `1280×720` responsive layout, and **0 console/page errors**. |
| **5. 10-Use-Case E2E Simulation** | `scripts/e2e-scenarios.mjs` (`npm run test:e2e:scenarios`) | **10 complete workflows (`UC01`–`UC10`)** with end-to-end PNG screenshots, validating WebM upload, zero-video Live Stopwatch, Layout→Spaghetti A\*, Video+Live SMED→PDCA, Mixed-Model/RPW/Water Spider/Baton/Shojinka, PERT/VSM, REBA/SOP Privacy Blur, Capacity/PDCA ROI, 12-sheet Excel binary verification, IndexedDB reload persistence, and 0 external requests. |
| **6. Industrial HMI Crash-Test & Ergonomics Audit** | `scripts/e2e-hmi-crash-test.mjs` (`npm run test:crash`) | Realistic industrial scenario (**EV-Pack Module 400V — Usine Lyon-Vénissieux**, 19 ops / 11 PDCA actions across 8 sources / `78,033 EUR/yr` ROI), **32 WCAG 2.2 AA sweeps** (Light + Dark × 16 views: `0` contrast, ARIA, target-size, or overflow violations), empirical **GOMS-KLM & Fitts's Law** benchmark, XSS/corrupted-JSON adversarial test, **100-op / 1,500-obs** latency stress test (max `818 ms`), and 80-action deterministic Chaos Monkey. See [`METHODOLOGIE_QUALITE_IHM_ET_TESTS.md`](METHODOLOGIE_QUALITE_IHM_ET_TESTS.md). |

---

## 4. Schema Extension Principles & Governance

- **`SCHEMA_VERSION = 1` compatibility**: Domain capabilities (`ProductVariant`, `OperationSopStep`, `ErgoAssessment`, `CostingConfig`, `StudyGovernance`, `SmedEffect`, `VsmEffect`, `PdcaSimLink`, `vsmBufferOverrides`, `simSteps`, `simBuffers`, `amortizeByStudyPieces`, SMED tags, `fixedStation`) are stored as optional properties on `Project` / `Operation` / `PdcaAction` / `KaizenState` so legacy files sanitize identically with zero migration friction.
- **Governance, Domain Skills & Team Collaboration**: As documented in [`AGENTS.md`](../AGENTS.md), [`.agents/skills/`](../.agents/skills/), and [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md), the repository operates in multi-account Antigravity team mode with a protected `main` branch, progressive on-demand domain skills, impact-targeted documentation updates, and graduated silent verification (`npm run verify:impact`) prior to CI-gated Pull Requests.
