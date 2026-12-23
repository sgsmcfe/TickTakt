<p align="center">
  <img src="public/hero-ticktakt.svg" alt="TickTakt — Lean Time Study, Yamazumi, SMED, PERT, Spaghetti A* & PDCA ROI" width="100%" />
</p>

<p align="center">
  <a href="https://sgsmcfe.github.io/TickTakt/"><img src="https://img.shields.io/badge/Launch-GitHub%20Pages-1746A2?style=flat-square" alt="Launch TickTakt" /></a>
  <a href="https://github.com/sgsmcfe/TickTakt/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/sgsmcfe/TickTakt/ci.yml?branch=main&label=CI&style=flat-square" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/100%25%20Local-Zero%20Cloud-0C6B41?style=flat-square" alt="100% Local — Zero Cloud" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm%20Shield%201.0.0-555047?style=flat-square" alt="PolyForm Shield 1.0.0" /></a>
</p>

# TickTakt — Lean Time Study, Yamazumi, SMED, PERT, Spaghetti A\* & PDCA ROI

**TickTakt** (`v2.0.0`, formerly *TimeStudy*) is a **100% client-side** industrial engineering workbench built by a shop-floor engineer for Lean practitioners. Turn shop-floor videos—or zero-video live Gemba stopwatch sessions—into statistically validated time studies (`LRT`, Student *t* `N_req`, Tukey/Grubbs, Basic MOST), Muda Pareto charts, SWCT Gantt, PERT/CPM precedence networks, Mixed-Model Yamazumi line-balancing boards, SMED Pit-Crew workshops, A\* Spaghetti diagrams, Mini-VSM analyses, multi-shift capacity plans, a unified Master PDCA & Financial ROI Hub, and TWI SOP/SWS sheets.

> **100% Local & Private — Work PC Ready**  
> Videos, SOP snapshots, and study files **never leave your computer**. Zero backend, zero login, zero cloud upload, zero telemetry, zero external font/icon CDN calls, and **irreversible client-side 14×14 px mosaic privacy blurring** before any frame is serialized.

> **Source-Available (`PolyForm Shield 1.0.0`) — Free for Shop-Floor Use**  
> Free for personal use, internal factories of any size (local PC, GitHub Pages, or internal intranet), and Lean consultants using it on client engagements. Only reselling, rebranding, or hosting a competing product/SaaS is prohibited without a commercial license.

---

## Visual Tour (Demo A · E-Drive 800V Assembly Cell)

TickTakt ships with **3 built-in industrial studies** (`File ▾`), opening directly on **Demo A · E-Drive 800V Assembly Cell** — a complete 16-module reference study (6 stations, 6 operators incl. Water Spider, 5 location kinds, 3 A\* obstacles + Simulation relayout, 2 videos + Live Gemba session, 6 product variants, converging PERT→VSM, 3 Shojinka scenarios, 24-step SMED Pit-Crew, illustrated privacy-blurred TWI SOPs across all 4 REBA bands, and 17 Master PDCA cards spanning all 9 Lean sources) — alongside **Demo B · Assembly Line (15 cycles)** and **Demo C · EV-Pack Module 400V**.

### Video Timing & 0-Video Live Stopwatch (`1. Measure`)

Capture time studies and SMED changeovers directly from local shop-floor videos (zero upload — files play locally via browser object URLs) or switch in 1 click to **0-video Live Stopwatch** mode on the Gemba:
- **Flexible multi-monitor workspace**: Top/Bottom split, Left/Right split, Cinema focus with slide-over inspector, **Float / Detach 2nd window** (`video`, `timeline`, `feed`), and synchronized side-by-side **Video Compare** (`Before` vs `After`).
- **One-hand rapid capture (`A`–`Z` / `Enter`)**: 26 visible operations mapped to `A`–`Z`, **`Operator: Auto`** routing (`Alt+0`) vs override (`Alt+1–9`) with unified `Filter operator`, frame-by-frame stepping (`←`/`→` `1/30 s`), and independent `Auto-Chain` / `Auto-Pause`.
- **Multi-track Gantt timeline & Lap Feed**: drag bar edges, lasso/Ctrl multi-select batch editing, merged interrupted segments, immutable `<VideoPrefix>-T####` take anchors, 1-click `(Muda + Note)` chips, and **2×2 PiP multi-clip replay** (`★ Cluster LRT` / `All` / `Mudas`).

| Video Timing — Multi-Track Timeline, A–Z Capture & Lap Feed | 0-Video Live Stopwatch — Real-Time Gemba Mode |
|---|---|
| ![Video Timing Workspace](docs/assets/video-timing-light.png) | ![Live Stopwatch Mode](docs/assets/live-stopwatch-light.png) |

### Line Balancing, SMED & Master PDCA ROI (`2. Analyse` & `3. PDCA`)

| Yamazumi Line Balance (Paper Stone Light) | Yamazumi Line Balance (Deep Sumi Dark) |
|---|---|
| ![Yamazumi Light](docs/assets/yamazumi-light.png) | ![Yamazumi Dark](docs/assets/yamazumi-dark.png) |

| Master PDCA & Financial ROI Hub | SMED 24-Step Pit-Crew Workshop |
|---|---|
| ![PDCA ROI Hub](docs/assets/pdca-roi-light.png) | ![SMED Pit-Crew](docs/assets/smed-pitcrew-light.png) |

<details>
<summary>Executive Overview (Demo A · E-Drive 800V Assembly Cell)</summary>

![Executive Overview](docs/assets/overview-light.png)

</details>

---

## Quick Start (Work PC Ready)

### Option 1 — Zero Install (GitHub Pages, Recommended)
Open directly in **Google Chrome** or **Microsoft Edge**:
- **https://sgsmcfe.github.io/TickTakt/**
- Works offline after first load; local videos play directly from disk via browser object URLs, and **Autosave to a local folder** works natively over `https://` via the File System Access API.

### Option 2 — One-Click Windows Launcher (`start-ticktakt.bat`)
If you cloned or downloaded this repository on a Windows PC with Node.js (v18+):
1. Double-click [`start-ticktakt.bat`](start-ticktakt.bat) *(legacy [`start-timestudy.bat`](start-timestudy.bat) forwards automatically)*.
2. It installs dependencies (first run only), builds `dist/`, starts a local preview server on `http://localhost:4173`, and opens your browser.

### Option 3 — Node.js CLI
```bash
npm install
npm run dev          # development server (http://localhost:5173)
# or production build + preview:
npm run build
npm run preview      # http://localhost:4173
```

### Option 4 — Static Hosting (Python / IIS / SharePoint)
Build `dist/` once (`npm run build`), then serve `dist/` with any static web server:
```bash
python3 -m http.server 8080 --directory dist
```

### Seamless Migration from TimeStudy v1.2
- **IndexedDB auto-migration**: on first launch, TickTakt automatically migrates your existing local studies from `timestudy-db` into `ticktakt-db` without deleting legacy data.
- **File compatibility (`SCHEMA_VERSION = 1`)**: new exports save as `.ticktakt.json`, while existing `.timestudy.json` files open and diff seamlessly.

---

## Core Capabilities (3 Lean Pillars · 16 Views)

TickTakt is organized around a 3-pillar sidebar (`1. Measure` · `2. Analyse` · `3. PDCA`) and a persistent topbar (**Measured ↔ Simulation** isolation toggle, `Ctrl+K` command palette, Presentation mode, 6-tab Settings drawer):

### 1. Measure · Gemba Capture, Layout & Setup (3 Views)
1. **Shopfloor Layout (`layout`)**: `25 cm` / `1 ft` grid floorplan editor with oriented access sides (`top/bottom/left/right/center`), physical obstacles, background blueprint upload, and `Place all missing`.
2. **Operations & Stations (`ops_setup`)**: Operation catalog (`Cyclic` / `Off-cycle` / `SMED`), Lean categories (`VA` / `NNVA` / `MUDA` / `MACHINE` / `OFFCYCLE`), `1-piece` / `Batch ÷ B` / `Periodic 1/F`, steady-state & 1/K periodic machine masking, Basic MOST (`10 TMU = 0.36 s` fallback at `N = 0`), `Fixed` monument anchors, REBA/RULA inputs, bulk paste, and CSV/Excel matrix import.
3. **Video & Live Timing (`phase1`)**:
   - **Video Mode** (Top/Bottom split, Left/Right split, Cinema focus, Float / Detach 2nd window, side-by-side Video Compare) + **0-video Live Stopwatch Mode** (`#btn-switch-live`) with tactile `>= 44 px` operation cards and synchronized bottom Multi-Track Gantt.
   - **One-hand rapid capture (`A`–`Z` / `Enter` / `Shift+Enter`)** with `Operator: Auto` routing (`Alt+0`) vs override (`Alt+1–9`) and unified `Filter ops`, merged interrupted segments, immutable `<VideoPrefix>-T0001` take anchors, multi-select lasso/batch timeline editing, clickable `♻` `(Muda + Note)` reuse chips, and 200-step Undo/Redo.

### 2. Analyse · Deterministic Lean Engineering Diagnostics (10 Views)
4. **Methodology & Rules (`settings`)**: 3 industrial presets (*Toyota LRT*, *Classic BTE/ILO*, *High-Volume/Strict*), reference basis (`LRT / Mean / Median / Min`), study-piece cyclic amortization, Rating % & PFD %, ILO/Student confidence (`90/95/99%`), CV alert, walking speed, time unit (`s`, `cmin`, `TMU`, `mm:ss`), and financial costing rates.
5. **Executive Overview (`overview`)**: Management summary (**Measured vs Simulation**) with 4×2 KPI ledger (Takt, Bottleneck, LBE, Headcount, Lost Time vs LRT, Walk/pc, Lead Time/PCE, SMED, Shift Capacity, Consolidated PDCA ROI) plus live Yamazumi, Muda Pareto, Capacity, and Top Kaizen panels.
6. **Variations & Mudas (`variations`)**: Automatic **LRT**, piece-based `N (pcs) / N_req` (Student *t*), **Tukey 1.5×IQR + Grubbs** outlier exclusion, Muda Pareto, grouped `(Muda + Note)` cause rollup with single unified `+ PDCA (×k)`, unexplained spike flags, and **2×2 PiP multi-clip video viewer** (`★ Cluster LRT` / `All` / `Mudas`).
7. **Gantt & SWCT (`gantt`)**: Multi-video stitched observed Gantt + Standard Work Combination Table with masked machine windows, PERT blocking wait (`Wait`), WIP decoupling, and Takt line.
8. **PERT & Precedence (`pert`)**: Cycle-safe DAG builder, CPM forward/backward passes (`ES`, `EF`, `LS`, `LF`, `Slack`), Critical Path, Shared Baton Zones (`⇄`), Logical vs WIP-Buffered toggle, and `+ PDCA` triggers.
9. **Yamazumi & Balance (`yamazumi`)**: Operator or Station view (`LRT`, `LRT + Variation`, `Mean`, `Max`), steady-state & occasional machine masking (`Machine wait`), Mixed-Model variants, **RPW + PERT Auto-Balance** honoring `Fixed` monuments & **Water Spider**, Parallel Stations (`×N`), **Shojinka (`1 → N`)**, REBA overlay + 9-joint editor, and `+ PDCA`.
10. **SMED Analysis (`smed`)**: 4-stage SMED Pit-Crew workshop unifying measured Video/Live changeover takes and estimates, IED→OED externalization, multi-crew parallelism (`1..4`), streamlining `−%`, and proportional **EPEI** lot sizing routed straight to `3. PDCA`.
11. **Spaghetti Diagram (`spaghetti`)**: 8-directional octile **A\* obstacle-avoiding** floor routing vs straight-line, aggregated vs classic mode, dashed off-cycle round-trips, interactive Simulation relayout (`kaizen.layoutBlocks` with baseline ghost outlines), and corridor `+ PDCA`.
12. **Mini-VSM & WIP (`vsm`)**: Linear (`Multi-line` / `Single line`) and converging PERT×Stations swimlane VSM via Little's Law (`Lead Time`, `PCE`), non-destructive Simulation buffer edits/removals/insertions, and `+ PDCA`.
13. **Takt & Capacity (`capacity`)**: Direct or demand-calculated Takt, OEE, shift modulation, extrapolation across **1×8, 2×8, 3×8 (5d), 4×8 (6d), and 5×8 (7d)** regimes, and capacity-gap `+ PDCA`.

### 3. PDCA · Master ROI Hub, Standard Work & Exports (3 Views)
14. **PDCA & Kaizen ROI (`pdca`)**: Single consolidated master ledger (`evaluatePdcaPortfolio`) connecting every action across all modules with **zero double counting**, leave-one-out marginal ROI, annual EUR/USD savings, CapEx, Payback months, bidirectional `Sim` toggles, and `↗ Open module` links.
15. **Standard Work & SOP (`sop`)**: TWI Job Instruction SOP cards + printable **Standardized Work Sheet (SWS)** with A\* floor route, per-take offscreen video frame capture, **irreversible client-side 14×14 px mosaic privacy blur** (1-click or drag rectangle), numbered callouts, REBA/RULA scoring, and document revision governance.
16. **Compare (T0 vs T1) (`compare`)**: Compare Measured T0 vs Active Simulation—or any `.ticktakt.json` / legacy `.timestudy.json` baseline against a follow-up study—across **8 KPIs**, per-operation deltas, and side-by-side Yamazumi, Mini-VSM, and Spaghetti visuals.

### Exports, Local Persistence & Visual System
- **12-Sheet Excel Workbook (`.xlsx`)**: `Summary & KPIs`, `Raw Observations`, `Operation Stats`, `Muda Pareto`, `Yamazumi Data`, `Spaghetti & Travel`, `WIP & Mini-VSM`, `Capacity & Shifts`, `Kaizen Action Plan`, `PERT & Methodology`, `Standard Work SOP`, `SMED & Ergonomics`.
- **High-DPI 2× PNG & Print A3 Landscape**: 1-click 2× theme-aware PNG export on every chart + structured A3 PDF print header/footer.
- **Local Folder Autosave & JSON**: Chrome/Edge File System Access API writes `<study-name>.ticktakt.json` automatically (~800 ms debounce), mirrored in IndexedDB (`ticktakt-db`) with 1-click batch local video relinking.
- **Paper Stone Light & Deep Sumi Dark**: High-contrast WCAG 2.2 AA/AAA engineering palette (`#EFECE4` / `#FFFFFF` / `#1746A2` Light; `#0E0D0B` / `#1C1A17` / `#7EB6FF` Dark), `Inter` sans-serif (`>= 12px` floor), optional Okabe-Ito colorblind mode, and `1.5px` custom SVG icons (`src/components/Icons.tsx`).

---

## Keyboard Shortcuts (Measure — Video & Live Stopwatch)

| Shortcut | Action |
|---|---|
| `A` – `Z` | Start / Stop visible operation `#1–#26` |
| `Enter` | Next step (stop current & start next, looping) |
| `Shift + Enter` / `Alt + S` | Stop current step without chaining |
| `/` | Open Quick-Jump search palette |
| `Ctrl + K` | Open global Command Palette |
| `Alt + 0` / `Alt + 1–9` / `Alt + O` | `Operator: Auto` / override `#1–9` / cycle operator |
| `Space` | Play / Pause video or Live Stopwatch |
| `←` / `→` (`Shift +`) | Step ±1 frame (`1/30 s`) / skip ±`5 s` in Video Mode |
| `Alt + M` | Toggle Motion Muda tag on selected observation(s) |
| `Esc` / `Delete` | Cancel capture or close pop-up / delete selected observation(s) |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo (200 steps) |

---

## Testing & Verification (6 Layers)

TickTakt is verified across **6 automated layers** (strict TypeScript, Vitest unit/metamorphic/Monte Carlo/React UI, 16-view Chromium smoke E2E, 10-Use-Case scenario E2E, and an industrial HMI Crash-Test with 32 WCAG 2.2 AA sweeps, GOMS-KLM/Fitts, XSS/Fuzz, and 1,500-observation stress):

```bash
npm run typecheck           # Strict TypeScript (noUncheckedIndexedAccess)
npm run test                # Full Vitest suite (unit, MR1-MR5, Monte Carlo, React UI)
npm run test:coverage       # V8 coverage report on engines, storage, and export
npm run build               # Production bundle build (dist/)
npm run verify:quiet        # Low-noise check: typecheck + silent Vitest + production build
npm run verify:impact       # Auto-graduated verification based on git diff vs origin/main
npm run verify:all          # Verbose typecheck + test + build
npm run test:e2e            # Smoke E2E across all 16 views, 3 pillars & 12-sheet .xlsx
npm run test:e2e:scenarios  # 10 complete Use Cases (filter with UC_FILTER=UC06)
npm run test:crash          # Demo A E-Drive 800V + Demo C EV-Pack 400V + 32 WCAG sweeps + Stress/Chaos
```

---

## Documentation & Governance

- [**Technical Memoir & Lean Methodology Guide (EN)**](docs/MEMOIRE_TECHNIQUE.md) — Authoritative unified reference covering architecture, invariants, methodological trade-offs, inline literature citations, and all 16 module guides, auto-synced with in-app `(?)` modals via `npm run docs:sync`.
- [**User Guide (EN)**](docs/USER_GUIDE.md) — Complete operational handbook across `1. Measure`, `2. Analyse`, and `3. PDCA`.
- [**Architecture & Testing (EN)**](docs/ARCHITECTURE.md) — Codebase map, `SCHEMA_VERSION = 1` sanitizer guarantees, 6-layer test strategy, and extension points.
- [**Méthodologie Qualité IHM & Crash-Test Industriel (FR)**](docs/METHODOLOGIE_QUALITE_IHM_ET_TESTS.md) — Normes ergonomiques, WCAG 2.2 AA (32 balayages), GOMS-KLM/Fitts, matrice 10 Use Cases E2E et protocole Crash-Test.
- [**Benchmark & Roadmap Kaizen (FR)**](docs/BENCHMARK_ET_ROADMAP.md) — Benchmark marché (*AVIX*, *Timer Pro*, *TiCon*, *UMT Plus*) et feuille de route.
- [**Rebrand & Strategy Dossier (`docs/rebrand/`)**](docs/rebrand/00-exploration.md) — Positioning, Design System, Launch Playbook, and Migration Plan (`TimeStudy v1.2 → TickTakt v2.0`).
- [**Repository Governance (`AGENTS.md`)**](AGENTS.md) — Engineering invariants, domain skills (`.agents/skills/`), and PR delivery workflow.

---

## License

Copyright © 2026 **Simon Guimas**

- **Software source code** (`src/`, `scripts/`, and build configuration): **Source-Available** under the **[PolyForm Shield License 1.0.0](LICENSE)** (`https://polyformproject.org/licenses/shield/1.0.0`) — see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
  - **Allowed free of charge**: personal use, internal factory/enterprise use (local PC, GitHub Pages, or internal IIS/SharePoint intranet), use by Lean engineers or consultants as a working tool, and modifications for non-competing purposes.
  - **Prohibited without a commercial license**: selling, rebranding, packaging, hosting as a SaaS, or offering any competing product or service (paid or free) that substitutes for TickTakt.
- **Documentation** (`docs/`): licensed under **Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International (`CC BY-NC-SA 4.0`)** — see [`docs/LICENSE`](docs/LICENSE).
- **Third-party dependencies**: runtime attributions (`React` MIT, `xlsx` / SheetJS Apache-2.0) are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

```text
Required Notice: Copyright (C) 2026 Simon Guimas (https://github.com/sgsmcfe/TickTakt)
Licensor Line of Business: TickTakt — Lean Video Time Study, Yamazumi, Spaghetti, SMED, SOP/SWS, Ergonomics & Industrial Engineering Software (https://sgsmcfe.github.io/TickTakt/)
```

### AI & Text/Data Mining (TDM) Opt-Out
Pursuant to Article 4 of EU Directive 2019/790 (DSM), all rights are expressly reserved against automated text and data mining (TDM), AI/ML model training, and AI-assisted competing code reproduction from this repository and its documentation (`docs/`). Machine-readable reservations are published in [`NOTICE`](NOTICE), [`index.html`](index.html) (`tdm-reservation`), and [`public/robots.txt`](public/robots.txt).

### Commercial Licensing
If you wish to resell, rebrand, embed TickTakt into a commercial/competing product or SaaS, or use the documentation in commercial training or consulting materials, a commercial license is available upon request:
- **GitHub**: [github.com/sgsmcfe](https://github.com/sgsmcfe)
- **LinkedIn**: [fr.linkedin.com/in/simon-guimas](https://fr.linkedin.com/in/simon-guimas)
