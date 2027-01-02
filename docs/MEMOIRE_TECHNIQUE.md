# TickTakt — Unified Technical Memoir & Lean Methodology Guide

> **Authoritative Single Source of Truth** — This document unifies TickTakt's software architecture, mathematical & Lean Industrial Engineering formulas, methodological trade-offs, inline literature references, and the complete 16-module user & engineer reference guide.  
> **100% Client-Side Guarantee**: Zero outbound network calls; all video/audio processing, privacy blurring, calculations, IndexedDB persistence, and Excel/JSON exports execute locally in the browser.

---

## 1. Architecture, Invariants & Data Model

### 1.1 Three-Pillar Workflow & Pure Engine Isolation

TickTakt is organized around **3 pillars** and **16 operational modules** (`ViewId`):
- **Pillar 1 — Measure** (`layout`, `ops_setup`, `phase1`): Floorplan geometry, operation catalog, and synchronized Video or 0-video Live Stopwatch capture.
- **Pillar 2 — Analyze** (`settings`, `overview`, `variations`, `gantt`, `pert`, `yamazumi`, `smed`, `spaghetti`, `vsm`, `capacity`): Pure deterministic engineering engines computing statistical LRT, precedence networks, line balancing, changeover optimization, A* walking paths, WIP lead time, and shift capacity.
- **Pillar 3 — PDCA & Standardize** (`pdca`, `sop`, `compare`): Consolidated Kaizen financial ROI hub, TWI Standard Work (SOP/SWS) with REBA/RULA ergonomics, and T0-vs-T1 Study Diff governance.

**Core Architectural Invariants:**
1. **Pure Mathematical Engines (`src/engine/*.ts`)**: Zero React, DOM, or browser API imports. Every engine function is deterministic, side-effect-free, and guarded against `NaN`/`Infinity` via Monte Carlo fuzzing (`src/engine/__tests__/robustness.test.ts`).
2. **Baseline vs. Simulation Isolation**: Toggling Simulation Mode (`project.kaizen`) mutates only the virtual Kaizen overlay (`simSteps`, `simEdits`, `simVsm`, `simLayout`, `simPrecedence`, `pdca`). Measured observations (`project.observations`) and baseline geometry remain immutable.
3. **Backward-Compatible Schema (`SCHEMA_VERSION = 1`)**: All extensions to `src/types/domain.ts` are optional and repaired idempotently by `sanitizeProject()` (`src/engine/sanitizer.ts`), ensuring both `.ticktakt.json` and legacy `.timestudy.json` files load cleanly.
4. **Irreversible Client-Side Privacy**: Video frames captured for SOPs are mosaic-blurred directly on an offscreen `<canvas>` (`src/utils/privacyBlur.ts`) before `toDataURL()` serialization—raw unblurred frames never touch storage or exports.

### 1.2 StudyStore, Undo/Redo & Local Persistence

- **State Management (`src/state/StudyStore.ts`)**: `store.commit(fn, coalesceKey)` records immutable snapshots for `Ctrl+Z` / `Ctrl+Y` Undo/Redo, coalescing rapid keystrokes or slider drags by key, while `store.setUiFlag(...)` updates volatile UI state without polluting Undo history.
- **Storage**: Active studies auto-save to browser `IndexedDB` (`ticktakt-db`, with automatic non-destructive migration from legacy `timestudy-db` in `src/storage/persistence.ts`) and optionally to a user-selected local folder via the File System Access API (`FolderAutosaver`), with atomic `.ticktakt.json` exports and 12-sheet `.xlsx` workbooks (`src/export/excelExport.ts`).

---

## 2. Reflections & Methodological Trade-offs

Industrial engineering software often hides assumptions behind "black-box" averages. TickTakt deliberately exposes its methodological choices and trade-offs:

1. **Lowest Repeatable Time (LRT) vs. Arithmetic Mean**: Arithmetic means reward hidden Muda and micro-stoppages by baking them into the standard time. Using LRT (inspired by Maynard's *Industrial Engineering Handbook* and Ohno's *Toyota Production System*, 1988) establishes the demonstrably achievable repeatable floor, while explicitly separating the *Variation* (gap between Mean/Max and LRT) as actionable Kaizen potential.
2. **Dual-Metric Line Balancing (`LRT` vs. `LRT + Variation` vs. `Mean`)**: Balancing strictly on LRT risks staffing a line that collapses under real-world dispersion; balancing on `Mean` hides waste. TickTakt lets engineers switch live between `LRT`, `LRT + Variation`, `Mean`, and `Max` in Yamazumi to size staffing with full transparency.
3. **Piece-Count Amortization (`BatchMode`) vs. Raw Cycle Totals**: Mixing `one_piece` (1×), `batch_total` ($\div B$), and `periodic` ($\div F$) elements in the same cycle without explicit amortization causes artificial spikes or 7×/N× distortion. TickTakt computes amortized per-piece contribution per operation so Yamazumi, Mini-VSM, Gantt SWCT, and Capacity stay mathematically consistent.
4. **Machine Masking & External Work Separation**: Automatic machine time (`MACHINE`) runs in parallel with operator manual work (`VA`/`NNVA`/`MUDA`). TickTakt models steady-state and occasional machine masking so operator utilization reflects true human workload rather than machine run time, while PERT precedence prevents impossible parallelization.
5. **Conservative Statistical & Ergonomic Screening**: Sample adequacy uses the ILO / Student *t*-distribution formula (Niebel & Freivalds, *Methods, Standards, and Work Design*) with Tukey IQR and Grubbs outlier detection, and REBA/RULA scores (Hignett & McAtamney, 2000; McAtamney & Corlett, 1993) serve as rapid screening indicators rather than replacing certified ergonomist force/biomechanical assessments.

---

## 3. Complete 16-Module Engineering & User Reference

> The section below is **automatically synchronized** from [`src/data/moduleHelp.ts`](../src/data/moduleHelp.ts) via `npm run docs:sync` (`scripts/sync-module-docs.mjs`). Every `(?)` help modal in the application displays this exact content (in English or French depending on `ui.prefs.lang`).

<!-- MODULE_HELP_START -->

<a id="mod-layout"></a>

### 1. Shopfloor Layout (`layout` — Pillar 1)

**Why this module?** In industrial engineering, operator walking and material handling frequently account for 15–30% of non-value-added time (Transport & Motion Muda). Capturing physical floor geometry during Pillar 1 Measurement prevents underestimating walking waste in line balancing and Standard Work (Ohno, 1988; Niebel & Freivalds, Methods, Standards, and Work Design).

**Why this methodological choice?** TickTakt discretizes the shop floor onto a metric (0.25 m/cell) or imperial (1 ft/cell) grid with oriented access sides (top/bottom/left/right/center) and physical obstacles (conveyors, guarding). This enables deterministic obstacle-avoiding shortest paths instead of unrealistic straight-line Euclidean distances (Hart, Nilsson & Raphael, 1968).

**Cross-module data flow:** Feeds: Spaghetti Diagram (A* distances & walking seconds), Standard Work Sheet / SWS (station route map), and PDCA (relayout actions).

**How to use this module properly:**
1. Set the room dimensions, grid unit (metric 0.25 m/cell or imperial 1 ft/cell), and target Takt (s) in the floorplan header bar first.
2. Create your Stations, Operators (Line or Sup (WS)), and material Locations (racks, bins, buffers), then click "⚡ Place missing" to auto-place unpositioned items onto the grid.
3. Drag and resize each block to its actual floor footprint and set its Access side (Top / Bottom / Left / Right / Center) to the exact side where the operator picks or places parts.
4. Draw Obstacles (conveyors, pillars, cabinets, fences) so the A* pathfinder computes realistic detours instead of straight-line shortcuts.
5. Toggle Sim mode (top-right) whenever you want to test a virtual relayout without altering your measured baseline floorplan.

**Key formulas:**
```text
Grid distance = |x2 − x1| + (√2 − 1)·min(|Δx|, |Δy|)  [octile A* heuristic]
Distance (m) = cell count × cell size  (0.25 m metric · 0.3048 m imperial)
Walking time (s) = Distance (m) / Walking speed  (1.2 m/s default, configurable in Methodology)
```

**Worked example — Conveyor detour between Station 1 and Kitting Rack:**
1. Grid 0.25 m/cell: Station 1 right access at (4, 8), Kitting Rack left access at (16, 8) -> straight-line = 12 cells = 3.0 m.
2. A conveyor blocks row y = 8 from x = 8 to x = 12: A* routes around y = 5, measuring 22.4 cells = 5.60 m.
3. At 1.2 m/s, one round-trip per piece costs (2 × 5.60) / 1.2 = 9.33 s/piece.

**Glossary:**
- **Takt (s)**: Target customer pace: 1 finished part must leave the line every X seconds at most (e.g. 25 s = 144 pcs/hour).
- **Line vs Sup (WS)**: Line = cyclic assembly operator; Sup (WS = Water Spider) = off-cycle material handler / support.
- **Home station**: Operator’s starting station at the beginning of a cycle (used for Spaghetti travel calculation).
- **Baton Zone**: Shared boundary station where neighboring operators can assist each other dynamically.
- **Access side**: Exact edge of a station or rack where the operator stands to pick or place parts.
- **Obstacle**: Impassable zone (machine, guarding, conveyor) forcing A* to route around.
- **Grid cell (0.25 m)**: Elementary spatial unit providing ±12.5 cm routing resolution.

**Model limits:**
- Assumes constant walking speed (1.2 m/s default, configurable in Methodology & Rules) without acceleration/deceleration or aisle congestion.
- Multi-floor vertical travel (stairs/mezzanines) is not modeled in 2D.

**Best practices:**
- Always orient access sides toward the actual pick/place aisle before inspecting the Spaghetti Diagram.
- Use "⚡ Place missing" to auto-place newly added stations or racks.

<a id="mod-ops_setup"></a>

### 2. Operations & Stations (Line Setup) (`ops_setup` — Pillar 1)

**Why this module?** Reliable time study requires breaking work down into measurable work elements linked to a station, nominal operator, Lean category (VA / NNVA / Muda / Machine), and occurrence frequency (Kanawaty / BTE-ILO, Introduction to Work Study, 1992).

**Why this methodological choice?** Separating cyclic work, off-cycle work (every X pieces, time interval, or SMED changeover), batch mode, and Basic MOST predetermined time gives every downstream engine (Variations, Yamazumi, PERT, VSM) a single source of truth.

**Cross-module data flow:** Feeds: Time Study (A–Z hotkeys & Auto routing), Variations & Mudas, Yamazumi, PERT, SWCT Gantt, SMED, and Mini-VSM.

**How to use this module properly:**
1. Recommended setup order ("My first line"): create Stations and Operators first, then define Operations (or bulk-load via Import Matrix .csv/.xlsx), and finally import CSV takes before opening Yamazumi. If takes were imported before assigning stations/operators, click "↺ Reassign takes" in the Matrix Import card.
2. Pick the operation kind before adding: Cyclic / Off-cycle for product work or ⚡＋ SMED Step for changeover tasks.
3. Assign each row its Lean Category (VA, NNVA, MUDA, MACH), default Station, and default Operator.
4. Set Batch Mode accurately: 1-piece (per-unit time), Batch ÷ B (divided by batch size B), or Periodic 1/F (executed once every F pieces).
5. Open advanced settings to enter a Basic MOST code (used as fallback when n = 0 observations), lock Fixed Station, link PERT Predecessors, link a Twin Process (to share SOP & Welch homogeneity check without pooling samples), or override Rating/PFD.
6. Use "⑂ Parallel Flow / Clone" to clone a branch in 1 click, configure OR routing (÷ throughput) or AND kitting (assembly synchronization), or cap closed-loop CONWIP pallets (Spearman et al., 1990).
7. Switch to Sim mode to add virtual Kaizen operations (Sim Steps) without modifying your measured baseline catalog, or click "Promote to real" for a 1-click handover to Phase 1 (using a temporary fallback duration while n = 0).

**Key formulas:**
```text
MOST time (s) = total TMU × 0.036   (1 TMU = 0.00001 h = 0.036 s — Maynard / Zandin, 2002)
Amortized off-cycle time = Base time / Every X pieces   (or × pace / interval seconds)
Unit batch time = Raw measured time / Batch size (B)
Effective time = Base time × (Flow share / (1 − Rework rate / 100))   [Becker & Scholl, 2006]
```

**Worked example — Basic MOST fallback & amortized off-cycle task:**
1. Operation "Prep bin" has N = 0 timed takes and Basic MOST sequence "A1 B0 G1 A1 B0 P3 A0" -> index sum = 6 -> 6 × 10 = 60 TMU.
2. Time conversion: 60 × 0.036 = 2.16 s automatically supplies the baseline LRT.
3. If flagged off-cycle every 10 pieces, its amortized load in Yamazumi & SWCT is 2.16 / 10 = 0.216 s/piece.

**Glossary:**
- **VA (Value-Added)**: Work that physically transforms the product or directly delivers what the customer pays for.
- **NNVA (Necessary NVA)**: Required by the current process without transforming the part (reaching for a tool, scanning, inspecting).
- **MUDA (Waste)**: Purely non-productive time to eliminate first (waiting, excess motion, rework).
- **MACH (Machine Time)**: Automated equipment cycle during which the operator is free to do masked manual work.
- **Masked (MASKED)**: Manual task performed during a machine’s automatic run: it does not extend the total cycle time.
- **IED / OED (SMED)**: IED = Internal step done while machine is stopped; OED = External step done while machine runs.
- **Cyclic vs Off-cycle**: Cyclic (CYC) = repeated per part/batch; Off-cycle (OFF) = water spider, periodic QC, or SMED changeover.
- **Basic MOST**: Maynard Operation Sequence Technique converting General Move indices (A B G A B P A) into seconds (1 TMU = 0.036 s).
- **Monument (Fixed)**: Heavy immovable equipment that RPW auto-balancing keeps anchored to its station.

**Model limits:**
- In batch mode, total measured duration is divided uniformly across `batchSize` pieces.
- 1 TMU = 0.036 s represents 100% normal pace before any PFD allowance.

**Best practices:**
- Use Bulk paste or CSV/XLSX matrix import to scaffold 20+ operations in seconds.
- Configure PERT predecessors and machine masking under "+ Avancé" to drive PERT, SWCT, and Yamazumi.

<a id="mod-phase1"></a>

### 3. Video & Live Timing (`phase1` — Pillar 1)

**Why this module?** Timing directly from shop-floor video (multi-angle or before/after) or live on the Gemba reveals true cycle-by-cycle variation and ties every lost second to verifiable visual evidence (Ohno, 1988; Niebel & Freivalds, Methods, Standards, and Work Design).

**Why this methodological choice?** Every recorded take receives an immutable reference ID (e.g., `Vid1-T0014`) preserved across trims, splits, and linked interrupted segments. Multi-occurrence `mudaEntries` allow logging **multiple causes of the same Muda type** on a single take (e.g., two distinct Waiting causes) via the unified note-first picker (`Alt+M`), with smart splitting of remaining `Δ vs LRT` across `auto`-duration entries.

**Cross-module data flow:** Reads: Operations & Steps, Operators, Stations, and Locations. Feeds: Variations & Mudas, Gantt & SWCT, Yamazumi, SMED Analysis, Standard Work & SOP (per-take frame snapshots), and Multi-Clip PiP viewer.

**How to use this module properly:**
1. **Load your video (or start with zero video)** — On an empty stage, click **＋ Add a video file** to open a local recording (MP4, WebM, MOV — it stays 100% on your computer and is never uploaded). You can also click **⚡ Demo video + 3 starter steps** to practice right away, or **Open Live Stopwatch (No Video)** to time live on the shop floor. Anytime below the player, **＋ Video** and **Live** add extra angles or live sessions, **⧉ Compare** plays two local videos side by side in sync (with a `Δt` offset), and when reopening a saved study, click **Relink Video** or **Video Folder** to reconnect your local files.
2. **Prepare your operations (the timeline lanes)** — Each row in the timeline is an operation (or SMED step marked with a compact **I** = Internal or **E** = External pill, and **O** = Off-cycle) mapped to a hotkey (`A`–`Z` for the first 26 visible rows). A station-colored left border and compact station pill (short code, full station name on hover) identify each operation’s station at a glance—essential on T-lines or dual stations; toggle **By station** in the timeline toolbar to group lanes under collapsible station headers (with dynamic `A`–`Z` hotkey remapping, quick station isolate filter, and automatic unfold on capture start), while an `@ST` tag appears on a bar only when a take was recorded on a different station than the operation’s default. To add steps or enter a known manual duration, use **Operations & Steps** (or press `/` to search/create and start a step on the fly). Click the **✎** icon on the right of any lane label to edit its Lean category (VA / NNVA / NVA / Machine), default operator, batch size, or SMED type.
3. **Set the top context bar (Assignment, Filters, and Loop)** — Three separate menus control your session: (1) **Next takes assigned to: Auto ▾** assigns each upcoming take to the operation’s default operator and station, or lets you force a specific operator (`Alt+1`–`Alt+9`, back to Auto with `Alt+0`); (2) **Filters ▾** controls only which lanes are shown in the timeline (by operator, station, *Time study* / *SMED* scope, category, or measurement status); (3) **🔁 Loop ▾** independently defines the sequence cycled by `Enter` (*Cyclic* by default, *SMED only*, *Cyclic+SMED*, or *All ops*, combinable by station/operator or synced via **Follow active display filters**).
4. **Play the video and pick your capture mode** — Press `Space` (or click **▶ Play**), adjust playback speed (`0.25×`–`4×`) on the right of the player, and nudge to the exact motion boundary with `←` / `→` (frame by frame) or `Shift+←` / `Shift+→` (± 5 s). To inspect fine hand/tool details, use **Video Zoom (1×–12×)**: mouse-wheel centered on the cursor, drag to pan, double-click (`2.5×` / `1×`), **Zone** (`Alt+Z` or `Shift+Drag`) to frame a rectangle, interactive bottom-right minimap, and **1×** reset (remembered per video in session memory, with optional **Sync** in Compare & PiP 2×2 Grid). In the timeline bar, pick your modes: **Single** (default: starting a step closes the running one) or **Parallel** (time overlapping manual/machine tasks simultaneously), **Chain** (automatically starts the next loop step when one stops), **Auto-Pause** (pauses playback whenever a take stops — ON by default; turn it OFF for continuous timing), and **⌖ Follow** in the Zoom island so the timeline scrolls with the playhead.
5. **Time operations in real time (keyboard or clicks)** — Three equivalent ways: (1) click the blue **▶ [Next step]** button or press `Enter` at each motion boundary to walk through your **Loop** cycle after cycle; (2) click any lane label on the left (or press its `A`–`Z` hotkey) to start/stop any visible operation on demand; (3) press `/` to search and start (or create) an out-of-sequence step. Click **■ Stop** (`Shift+Enter` or `Alt+S`) to stop without chaining, press `Alt+Shift+S` to stop all open parallel timers at once, or enter a known manual duration from the **Operations & Steps** side drawer. A confirmation prompt protects open captures if you switch videos or return from Parallel to Single.
6. **Trim bars and handle interrupted cycles (Split / Link)** — On the timeline, drag a bar’s left or right edge to fine-tune start/end, or drag the bar onto another lane to reassign its operation. Select multiple bars (`Ctrl+Click`, `Shift+Click`, or drag a lasso) to move or batch-edit them together. If an operator is interrupted mid-step, place the playhead at the break, select the bar, and press `Alt+X`: choose **1 / Enter** (**Interrupted cycle — link segments**) so the fragments count as **1 logical cycle**, or **2** (**2 separate takes**) for independent takes. You can also link or unlink existing takes anytime under **▾ Details → Link**. Press `Delete` to remove selected bars (an inline **Undo** toast appears, or press `Ctrl+Z`; `Backspace` is intentionally disabled).
7. **Qualify each take in Lap Feed & Inspector** — Every recorded take appears immediately in **Lap Feed & Inspector** (newest on top): click **▶ XX.XX s** to jump to its start in the video, click the operation, operator, station, or location pill to change it in 1 click, switch to **Batch** or **Periodic** when a take covers multiple pieces, tick **Masked** when executed during automatic machine time, or set part quality (**OK** / **↺ Rework** / **✕ Scrap**) either via the active capture toggle or per take with the 1-click **Cycle #N** button (Ohno, 1988). Click any **Muda** chip (or **♻ Declared Mudas & notes** to reuse an existing cause in 1 click) and enter the note and optional duration. Expand **▾ Details** for exact `Start`, `Dur.`, `Cycle #`, `End`, the mini adjustment bar, or **Link**, and click **⊘** to exclude an anomalous take from statistics without deleting it.
8. **Adapt the layout to your screen** — Click **⊞ Layout ▾** (top right of the context bar) to switch between 6 presets (Video top, left, right, 3 columns, or **Cinema** mode) or hide/show the Feed panel. Drag any pane’s **⋮⋮** handle onto another pane to swap positions, or click **▣ Float** / **🗗 Detach** to pop the video, timeline, or inspector out onto a **second monitor**.

**Essential keyboard shortcuts:**

| Shortcut | Action |
| --- | --- |
| `Space` | Play / Pause the video or Live stopwatch |
| `Enter` | Start or chain the next step in the **Loop** |
| `A – Z` | Start / stop visible operation `#1`–`#26` |
| `Shift+Enter / Alt+S` | Stop the current step without chaining |
| `Alt+Shift+S` | Stop all open parallel timers at once |
| `← / →` | Step backward / forward 1 frame (`Shift` = ± 5 s) |
| `Alt+Z` | Arm video zoom **Zone** marquee (or reset to `1×`) |
| `Alt+0 / Alt+1–9` | **Auto** operator routing or manual override (`Alt+O` cycles) |
| `/` | Quick-Jump search to start or create any operation |
| `Alt+X` | Split selected bar at playhead (linked segments or 2 takes) |
| `Alt+M` | Tag selected bar(s) as Muda |
| `Delete / Ctrl+Z` | Delete selected bar(s) (with Undo) / Undo (`Ctrl+Y` Redo) |
| `Esc` | Close popover / exit Zone / cancel open capture |

**Key formulas:**
```text
raw_duration = max(0, endSec - startSec)
unit_time = raw_duration / max(1, batchSize)
Linked segments: sums raw durations of linked fragments before dividing by batchSize
```

**Worked example — Interrupted cycle (Split & Link) and isolated multi-Muda notes:**
1. An 18.0 s assembly step is interrupted between 6.0 s and 9.0 s by a cart wait: move the playhead to 6.0 s, press `Alt+X`, and choose **1 / Enter (Interrupted cycle — link segments)**.
2. Drag the second fragment’s left edge to 9.0 s on the timeline: the engine sums both active fragments (6.0 + 9.0 = 15.0 s) as **1 logical cycle**.
3. In **Lap Feed & Inspector**, tag **Transport** ("Cart wait") then **Motion** ("Tool far"): each tag keeps its own note and aggregates separately in the Muda Pareto.

**Glossary:**
- **Loop vs Filters**: **Filters ▾** controls which lanes are visible on screen (and mapped to `A`–`Z`). **🔁 Loop ▾** independently controls which operations `Enter` cycles through — defaulting to *Cyclic* so `Enter` never lands on off-cycle steps.
- **Single vs Parallel**: In **Single** mode, starting an operation closes the running one automatically (ideal for a single operator). In **Parallel** mode, multiple timers run concurrently (e.g., machine cycle + operator task, or 2 operators).
- **Chain (Auto-Chain)**: When enabled, stopping an operation immediately starts the next operation in the **Loop** with zero dead time.
- **Auto-Pause**: Automatically pauses the video whenever a capture stops so you can qualify the take. Turn it OFF for uninterrupted multi-cycle timing.
- **Linked segments (Interrupted cycle)**: Links multiple fragments of the same operation (via `Alt+X` option `1` or **▾ Details → Link**) so statistics sum them as 1 single cycle.
- **Masked time (Masked)**: Flags a specific observation as performed during automatic machine time (counted as masked internal work in Yamazumi).
- **Take anchor (takeCode)**: Immutable unique take ID (e.g., `Vid1-T0003`) assigned once and preserved across Excel exports, SOP snapshots, and Multi-Clip PiP, even if other takes are deleted.

**Model limits:**
- Video binaries stay 100% local and are never embedded in `.ticktakt.json`; use **Relink Video** or **Video Folder** when reopening a study in a new session or on another machine.
- Video timestamp resolution depends on browser frame step (~16–33 ms depending on recording frame rate).
- `A`–`Z` hotkeys map to the first 26 visible lanes; beyond 26 visible ops, narrow with **Filters ▾** or use Quick-Jump `/`.

**Best practices:**
- Fastest way to start: leave **Next takes assigned to: Auto**, keep **🔁 Loop** on *Cyclic*, press `Space` to play, and simply tap `Enter` at each step transition.
- Turn **Auto-Pause** OFF once your operations are set up to time several full cycles smoothly, then review the longer bars in **Lap Feed & Inspector** to tag Mudas.
- Click **♻ Declared Mudas & notes** on a lap card to reuse an existing cause in 1 click: all occurrences automatically group together in **Variations & Mudas** for a single unified PDCA action.

<a id="mod-settings"></a>

### 4. Methodology & Parameters (`settings` — Pillar 2)

**Why this module?** Depending on the industrial context (Toyota pull flow, classic BTE/ILO work study with allowances, or strict high-volume lines), reference-time rules, rating, PFD allowances, and statistical precision directly govern every KPI (Kanawaty / BTE-ILO, 1992; Liker, The Toyota Way, 2004).

**Why this methodological choice?** Centralizing reference basis (`LRT / Mean / Median / Min`), performance rating, PFD allowance, Student sample targets (`N_req`), and labor costing in one engine ensures 100% mathematical consistency across all 16 views and the Excel workbook.

**Cross-module data flow:** Governs: all Analysis engines (Variations, Yamazumi, SWCT Gantt, PERT, Mini-VSM, Spaghetti, Capacity) and the PDCA ROI Hub.

**How to use this module properly:**
1. Pick a Methodology Preset matching your plant standard (e.g., Lean LRT Standard, ISO/ILO Mean, Conservative 95%) or customize individual parameters.
2. Choose the Reference Basis (LRT, Mean, Min, Max, or LRT + Variation) that drives Yamazumi, SWCT Gantt, PERT, and Mini-VSM.
3. Tune the LRT bounds (tolerance %, tolerance s, minRepeats), Outlier filter (Tukey IQR or Grubbs), and Sample Adequacy (confidence %, error margin ±%).
4. Configure Performance Rating (%) and PFD Allowance (%) defaults, then review the live KPI impact summary at the bottom before moving to Pillar 2.
5. Tune **Welch** twin-station drift thresholds (`α`, min drift `%`) and **DES Lite** `Waiting` Muda exclusion in Card 8 (prevents Effective Process Time double-counting — Hopp & Spearman, 2008).

**Key formulas:**
```text
manual_factor = (performanceRatingPct / 100) × (1 + pfdAllowancePct / 100)
manual_standard_time = base_time × manual_factor   (always 1.0 on MACHINE)
LRT = min { t_i : #{ t_j ∈ [t_i, t_i + max(tolSec, t_i·tolPct/100)] } ≥ minRepeats }
```

**Worked example — Toyota LRT vs Classic BTE/ILO (+12% PFD) impact:**
1. A manual task has raw LRT = 20.0 s and Mean = 22.5 s; a machine task runs 18.0 s.
2. Under Toyota LRT (100% rating, 0% PFD): Manual = 20.0 s, Machine = 18.0 s.
3. Under BTE/ILO (Mean + 12% PFD): Manual = 22.5 × 1.12 = 25.2 s; Machine remains 18.0 s (PFD never scales automated machine time).

**Glossary:**
- **LRT (Lowest Repeatable Time)**: Lowest unit time demonstrably repeatable (`≥ minRepeats` observations within tolerance).
- **PFD Allowance**: Personal, Fatigue, and Delay allowance applied strictly to manual categories.
- **Amortize by study pieces**: Weights partial-occurrence cyclic ops by N_pcs(op) / P_ref(video) (OFF by default in One-Piece Flow).

**Model limits:**
- Mixed human-machine tasks should be split into separate manual and `MACHINE` operations so PFD is not applied to automated run time.

**Best practices:**
- Use the 3 one-click presets to preview live sensitivity on your study.
- Keep "Amortize partial cyclic" OFF in pure One-Piece Flow unless you intentionally measure partial-frequency cyclic ops.

<a id="mod-overview"></a>

### 5. Executive Overview (`overview` — Pillar 2)

**Why this module?** Decision-makers and Kaizen steering teams need a consolidated A3 cockpit comparing Measured vs. Simulation (Takt, Bottleneck, Line Balance Efficiency, Theoretical Headcount, Lost Time vs. LRT, and Annual PDCA ROI) before approving investments (Rother & Shook, 1999; Liker, 2004).

**Why this methodological choice?** The 2×2 **Measured vs Simulation** matrix calls the exact same pure engines as every detailed module, guaranteeing zero discrepancy between executive KPIs and specialist views.

**Cross-module data flow:** Aggregates: Statistics (LRT & Mudas), Yamazumi (Bottleneck & LBE), Capacity (Takt & Headcount), Mini-VSM (Lead Time), and PDCA (Annual ROI).

**How to use this module properly:**
1. Check the PERT alert banner at the top first: if any precedence violations are flagged, resolve them before presenting metrics.
2. Review the 4 executive KPIs: Takt Time, Bottleneck vs. Takt, Line Balance Efficiency (LBE %), and VSM Lead Time / PCE (%).
3. Toggle Sim (top-right) to contrast the Measured Baseline (T0) against the Kaizen Future State (T1) live.
4. Use Print / PDF A3 or Presentation mode in the top bar to present the executive summary directly in Gemba or steering reviews.

**Key formulas:**
```text
Theoretical headcount = Total work content / Takt
LBE (%) = (Sum of bar loads / (Bar count × Bottleneck)) × 100
Lost time vs LRT = Σ max(0, Measured unit time − Operation LRT)
```

**Worked example — Quick A3 health check of a 3-operator line:**
1. Takt = 30.0 s, Total content = 75.0 s -> Theoretical headcount = 75 / 30 = 2.5 -> 3 operators required.
2. Measured bottleneck = 34.0 s (> Takt: capacity deficit!), LBE = 75 / (3 × 34) = 73.5%.
3. In Kaizen Simulation, eliminating Mudas cuts bottleneck to 27.0 s (< Takt) and lifts LBE to 86.4% with live PDCA ROI.

**Glossary:**
- **Bottleneck**: Slowest operator or station on the line: sets the actual maximum output pace.
- **LBE (Line Balance Efficiency)**: Ratio of total work content to (number of stations/operators × bottleneck time).
- **LRT (Lowest Repeatable Time)**: Best repeatable nominal time observed on the shop floor for each operation.
- **PCE (Process Cycle Efficiency)**: Value-Added (VA) time divided by total end-to-end Lead Time.
- **Lost Time vs LRT**: Cumulative variability excess above each operation’s Lowest Repeatable Time.

**Model limits:**
- Theoretical headcount ignores PERT precedence constraints and fixed monument equipment.

**Best practices:**
- Click "Presentation mode" in the topbar to project this A3 summary full-screen during shop-floor reviews.

<a id="mod-variations"></a>

### 6. Variations & Mudas (`variations` — Pillar 2)

**Why this module?** In Lean, averages hide instability (Mura) and sporadic spikes (Muda). Identifying the Lowest Repeatable Time (LRT), checking statistical sample adequacy (`N_req`), isolating outliers, and grouping recurring `(Muda + Note)` causes pinpoints true productivity losses (Ohno, 1988; Kanawaty / BTE-ILO, 1992).

**Why this methodological choice?** TickTakt pairs **LRT** with **Student-t `N_req`** (Gosset/Student, 1908) counted in pieces (`Σ batchSize`), and dual outlier detection via **Tukey IQR** (Tukey, 1977) + **two-sided Grubbs α=0.05** (Grubbs, 1969). `(Muda + Note)` groups deduplicate causes across takes and trigger a single unified `+ PDCA (×k)`.

**Cross-module data flow:** Reads: Raw observations & Mudas. Feeds: 2×2 Multi-Clip PiP Viewer, Simulated Pareto, PDCA (`muda_note`), and baseline LRT for Yamazumi / SWCT / PERT / VSM.

**How to use this module properly:**
1. Use the unified Variation Analysis & Operation Statistics table: `#`, wrench (`REBA/RULA` & settings), `Code`, and `Operation` stay frozen during horizontal scrolling.
2. Filter live by search, Scope (Cyclic / SMED), Category, Operator, Station, Spikes only, or Outliers only, and customize visible columns via `Columns ▾`.
3. Switch the inline Dispersion X scale (`Global`, `Capped excl. SMED` — pinned to actual max + 2% margin — or `Per row % vs LRT`) and zoom the track (100%–400%) to inspect short cyclic ops clearly.
4. Toggle `Kaizen notes from video` between `Grouped` (default, deduplicates identical notes across takes with `×N` badge and total/avg lost time) and `Per take` (Excel export remains unchanged).
5. Toggle Simulation mode in the top bar to preview the Simulated Muda Pareto and remaining lost time after PDCA (`muda_note`) reductions.
6. When twin operations are linked via a Twin Process, inspect the **Twin-Station Homogeneity (Welch)** panel to detect inter-station drift without pooling samples (Welch, 1947) and launch `+ PDCA` on the slowest station.
7. When takes are tagged **Rework** or **Scrap**, LRT remains computed strictly on **OK** parts (Ohno, 1988); quality losses surface in **FTY %**, the Pareto chart, and **Quality Losses — Rework & Scrap** with a 1-click push to Topology / Capacity (Becker & Scholl, 2006).

**Key formulas:**
```text
N_req = ceil( (t_(α/2, n-1) · s / (ε · x̄))² )   [two-sided Student-t, ε = targetPrecisionPct / 100]
Tukey Outlier: x < Q1 - 1.5·IQR  or  x > Q3 + 1.5·IQR
Grubbs Outlier: |x_i - x̄| / s > G_crit(n, α=0.05)
CV% = (s / x̄) × 100
t_Welch = (x̄_1 - x̄_2) / √(s_1²/n_1 + s_2²/n_2)   [Welch, 1947 — unpooled variances]
FTY % = (OK pieces / total pieces) × 100   [LRT computed strictly on OK takes]
```

**Worked example — Outlier detection & Student sample adequacy calculation:**
1. Unit times for "Torque cover" (n = 6): [10.1, 10.2, 10.0, 10.3, 10.2, 19.8 s] -> x̄ = 11.77 s, s = 3.94 s, IQR = 0.20 s.
2. Tukey: Q3 + 1.5×0.20 = 10.58 s < 19.8 s (confirmed by Grubbs) -> 19.8 s is flagged Outlier, while LRT stays anchored at 10.0 s.
3. After excluding the outlier (n = 5, x̄ = 10.16 s, s = 0.114 s), at 95% ±5% (t = 2.776): N_req = ceil((2.776 × 0.114 / (0.05 × 10.16))²) = 1 -> sample sufficient!

**Glossary:**
- **LRT Cluster**: Takes inside [anchor, anchor + tolerance] proving repeatability of the LRT.
- **N (pcs) / N_req**: Observed piece count (`Σ batchSize`) vs Student/ILO required sample size.
- **Unexplained Spike**: Take exceeding the variation threshold with zero Muda tags attached — inspect via PiP.

**Model limits:**
- Student’s formula assumes approximately normal, independent durations; on skewed cycles, LRT remains more robust than the arithmetic mean.

**Best practices:**
- Click `▶ (count)` on any operation or `(Muda + Note)` row to loop up to 4 clips in the 2×2 PiP grid.
- Exclude accidental outliers before locking standards, then trigger `+ PDCA (×k)` on the top root cause.

<a id="mod-gantt"></a>

### 7. Observed Gantt & Standard Work Combination Table (SWCT) (`gantt` — Pillar 2)

**Why this module?** The Toyota Standard Work Combination Table (SWCT) overlays manual work, automated machine time, and blocking waits against the Takt Time line to expose synchronization losses invisible in simple totals (Liker, 2004; Ohno, 1988).

**Why this methodological choice?** The view strictly separates **A · Observed Gantt** (real shop-floor timestamps) from **B · Standard Cycle SWCT** (rebuilt in PERT topological order). Masked manual tasks cascade across selected machine windows (`maskedByMachineOpIds`), parallel machines (`MACHINE // MACHINE`) start alongside their host machine (Ohno, 1988), and cross-operator PERT precedences insert ochre `Wait` bars unless decoupled by an active WIP buffer (`wipAvg > 0`).

**Cross-module data flow:** Reads: Observations (A), LRT / Kaizen + PERT + Buffers + Off-cycle (B). Click any bar to inspect its video clips in `#pip-modal`.

**How to use this module properly:**
1. View A — Observed Gantt opens on "All videos & sessions" by default so every take is visible; narrow by video or grouping (Operator / Station / Operations / Op@St) as needed.
2. In View B — SWCT, toggle between "1st cycle (start)" (cold-start empty line: inter-lane PERT waits active, no machine masking) and "2nd+ cycle (steady)" (parallel pipeline with active machine masking packed on separate sub-rows).
3. Spot ochre Wait segments caused by blocking predecessors and compare the Longest Standard Cycle against Takt.
4. Enable Simulation mode in the top bar to preview moves, splits, and decoupling WIP buffers against the measured baseline.
5. In **C · Man-Machine & DES** (`#card-des-man-machine`), inspect steady-state operator/machine interference (`P_MI`), A* walk segments, blocking/starvation, and Little’s Law self-check; **Bootstrap 30× (95% CI)** activates only when `N ≥ 8` takes per operation (Law, 2015).

**Key formulas:**
```text
start(op) = max( resource_ready(op),  max_{p ∈ coupled_preds} end(p) )
blocking_wait = max(0, start(op) - resource_ready(op))
masked_start = machine_start + masked_offset   (superimposed inside machine window)
```

**Worked example — PERT blocking wait removed by a decoupling WIP buffer:**
1. Op1 (Operator 1, 0→12 s) precedes Op2 (Operator 2, 8 s). Without a buffer, Op2 waits until t = 12 s -> ochre 12 s `Wait` bar.
2. Adding a 3-piece WIP buffer between Op1 and Op2 decouples steady-state execution: Op2 starts at t = 0 s with 0 s wait.
3. In Simulation Mode, editing buffers or Yamazumi moves immediately updates the SWCT.

**Glossary:**
- **SWCT**: Standard Work Combination Table showing human-machine-Takt synchronization.
- **Wait (ochre)**: Forced idle time waiting for an upstream PERT predecessor to finish.
- **Masked (dashed)**: Manual work performed while an automated machine cycle is running.

**Model limits:**
- Buffer decoupling models steady-state flow; during line start-up/drainage, 1-piece PERT precedence still governs.

**Best practices:**
- Switch Observed Gantt grouping between Operator, Station, and Operator @ Station to spot resource overlaps.
- Click any SWCT bar to inspect its real LRT video cluster.

<a id="mod-pert"></a>

### 8. PERT & Precedence Network (CPM) (`pert` — Pillar 2)

**Why this module?** Work elements cannot be freely rebalanced across operators without honoring physical assembly order (e.g., seat gasket before torquing cover). PERT/CPM computes legal sequencing and the process critical path (Kelley & Walker, 1959, Critical-Path Planning and Scheduling).

**Why this methodological choice?** TickTakt computes Early Start/Finish (`ES/EF`), Late Start/Finish (`LS/LF`), and `Slack = LS - ES` with cycle prevention and **Shared Baton Zones (⇄)**. Toggling **Logical (1-piece)** vs **Buffered** reveals which critical edges are decoupled by WIP buffers, while Simulation isolates edits in `kaizen.simPredecessors`.

**Cross-module data flow:** Reads: Operations & Buffers (Measured or Sim). Constrains: Yamazumi RPW auto-balance, SWCT Gantt order, and Mini-VSM converging branches.

**How to use this module properly:**
1. Read the network left-to-right: red-highlighted nodes form the Critical Path (Slack = 0), setting the minimum theoretical cycle time.
2. To add a precedence constraint (A must finish before B), drag from A connector (●) onto B; cyclic loops are automatically prevented.
3. Click any arrow to remove a link, or edit predecessors directly in the numbered table below the diagram.
4. Check "Contention opérateur (RCPSP)" to serialize operations sharing the same operator across parallel branches (e.g., central island B/B bis).
5. Toggle Sim to test parallelizing tasks without altering measured precedence, then check the ripple effect in Yamazumi and SWCT Gantt.

**Key formulas:**
```text
ES(v) = max_{u ∈ active_preds(v)} EF(u),   EF(u) = ES(u) + dur(u)
LF(u) = min_{v ∈ active_succs(u)} LS(v),   LS(u) = LF(u) - dur(u)
Slack(u) = LS(u) - ES(u)   (Critical when Slack ≤ 0.0001 s)
```

**Worked example — Two-branch merge & WIP buffer decoupling:**
1. Branch A (Op1 = 15 s) and Branch B (Op2 = 8 s) merge into Op3 (10 s): ES(Op3) = max(15, 8) = 15 s, total = 25 s.
2. Op2 Slack = 15 - 8 = 7.0 s (non-critical); Op1 and Op3 have Slack = 0 s (critical path).
3. Decoupling Op1→Op3 with a WIP buffer in Buffered mode drops ES(Op3) to 8 s, relieving downstream blocking.

**Glossary:**
- **Slack**: Maximum delay an operation can absorb without delaying the critical path.
- **Shared Baton Zone ⇄**: Handoff zone where ≥2 operators are eligible to execute an operation.
- **simPredecessors**: Simulation-only precedence overrides leaving measured routing intact.

**Model limits:**
- PERT evaluates logical precedence only, not operator resource contention across parallel branches (inspect SWCT for operator conflicts).

**Best practices:**
- Switch to Simulation Mode before rewiring precedences to inspect `Measured → Sim` deltas and spawn `+ PDCA`.
- Verify there are zero precedence violations here before running RPW auto-balance in Yamazumi.

<a id="mod-yamazumi"></a>

### 9. Yamazumi & Line Balance (`yamazumi` — Pillar 2)

**Why this module?** A Yamazumi chart stacks work content (VA, NNVA, Muda, Machine, Off-cycle) by operator or station against Takt Time to expose bottlenecks, overburden (Muri), and unevenness (Mura) at a glance (Liker, 2004; Rother & Shook, 1999).

**Why this methodological choice?** In steady state (2nd piece onwards), masked manual tasks cascade in order across selected machine windows (M1 then M2 before overflowing), and a machine operation can run in parallel inside another machine (`max(M1, M2)` physical clock, without doubling manual masking capacity) (Ohno, 1988; Monden, 2011): remaining machine time displays as machine wait, and only manual excess stacks above. In **LRT + Variation** mode, variation from masked operations (proportional to masking ratio) is removed from the top-of-bar stack, grouped inside the machine window (absorbing idle machine wait first), and any surplus overflows as a hatched variation block right above that machine block. Auto-balancing uses **Ranked Positional Weight (RPW)** (Helgeson & Birnie, 1961) honoring PERT precedences, fixed monuments, and existing **Water Spider** delegations.

**Cross-module data flow:** Reads: Statistics, PERT, REBA, Variants & Kaizen moves/splits/parallel. Feeds: PDCA (balancing & ergo cards), Capacity (1→N Shojinka scenarios), and Mini-VSM.

**How to use this module properly:**
1. Select grouping (By Operator / By Station), cycle regime ("1st cycle" cold-start without masking vs "2nd+ steady" with active masking), and metric (LRT, LRT + Variation, Mean, Max). A red bar or red border flags a Takt Time overrun (often caused by unassigned default stations/operators).
2. On OR-parallel lines, switch between piece-weighted load vs line Takt and local branch cycle vs stepped Takt. Multi-manned Bi-Face stations render side-by-side operator bars with CPM sync wait: distribute their operations across 2 operators (via "⇄ Split 2 ops" in Flow Studio or drag-and-drop).
3. Enable Simulation mode in the header (strictly isolated from measured baseline) to drag-and-drop operations, edit NVA/Muda reductions in the Kaizen table, duplicate a parallel station (`×N`, synchronized with Flow Studio), or run RPW Auto-Balance / Shared Baton Zones.
4. Check "REBA Ergonomics" to color bars by posture risk (Hignett & McAtamney, 2000), apply 1-click presets or 9-factor fine-tuning in the Ergonomic Exposure table, and launch `+ PDCA Ergo` whenever peak REBA ≥ 8 or time-weighted REBA ≥ 6.
5. Route periodic/logistics tasks to a Water Spider, then generate Shojinka (1→N) staffing scenarios after setting the "Min ops" floor and confirming.

**Key formulas:**
```text
RPW(op) = dur(op) + Σ_{s ∈ PERT_descendants(op)} dur(s)
Parallel_station_time = dur / parallel_stations   (1..12)
Machine_wait = max(0, Machine_time - Σ masked_manual_times)
LBE (%) = (Σ bar_loads / (N_bars · Bottleneck)) × 100
```

**Worked example — Steady-state machine masking + ×2 parallel station:**
1. Station S1 has a 20 s Machine press and two masked manual tasks OpA (8 s) and OpB (7 s).
2. In steady state, 8 + 7 = 15 s run inside the 20 s press -> Machine Wait = 20 - 15 = 5 s -> total S1 height = 20 s (instead of 35 s!).
3. Doubling a 36 s manual bottleneck (`×2` against 25 s Takt) halves its effective cycle time to 36 / 2 = 18 s (< Takt).

**Glossary:**
- **LRT (Lowest Repeatable Time)**: Best repeatable observed operating time (free of disruptions/Mudas), used as the target stability reference.
- **Baton Zone**: Shared handoff zone between adjacent operators to absorb cycle variation without stalling the line.
- **RPW (Ranked Positional Weight)**: Line-balancing heuristic prioritizing tasks with highest cumulative downstream PERT duration.
- **Shojinka (1→N)**: Flexible staffing scenarios generated from 1 to N operators to flex capacity with demand.
- **Water Spider**: Support operator absorbing off-cycle kitting/handling tasks to keep line operators on value-added flow.

**Model limits:**
- Parallel `×N` stations assume N identical symmetric workstations.
- Steady-state masking models 2nd piece+ flow without mid-cycle sub-synchronization stops.

**Best practices:**
- Click any stacked operation segment in the chart to open its real LRT video takes in `#pip-modal`.
- Toggle "REBA Ergonomics" to recolor Yamazumi bars by ergonomic risk and spawn `+ PDCA Ergo`.

<a id="mod-smed"></a>

### 10. SMED Changeover Analysis (`smed` — Pillar 2)

**Why this module?** Cutting machine changeover time shrinks minimum batch sizes (slashing WIP and Lead Time) while unlocking productive machine capacity (Shingo, A Revolution in Manufacturing: The SMED System, 1985).

**Why this methodological choice?** TickTakt unifies Video/Live measured SMED steps (`Measured (n=…)`) with estimates. Steps are classified **IED** (Internal: machine stopped) vs **OED** (External: while running) and assigned to parallel **Pit-Crew 1..4** lanes; actual downtime reduction feeds `3. PDCA` and **EPEI** batching.

**Cross-module data flow:** Reads: SMED operations & Video/Live observations. Feeds: PDCA (`smedEffect` & financial ROI) and Capacity.

**How to use this module properly:**
1. Ensure changeover steps are timed (via Focus = SMED in Video or Live) and classified as IED (Internal, machine stopped) vs. OED (External, machine running).
2. Apply 4-Stage SMED levers in simulation: convert preparable IED tasks into OED (Stage 2) and streamline remaining internal steps (Stage 3: quick-release fixtures).
3. Test Pit-Crew parallelism (1..K operators) to run simultaneous internal tasks and see the resulting machine downtime reduction.
4. Tune the EPEI target (changeovers/week or lot size) and click "Create PDCA" to feed recovered machine hours directly into the ROI Hub.

**Key formulas:**
```text
SMED_after = max_{crew ∈ 1..4} Σ_{op ∈ IED_crew} dur_after(op)
Downtime_saved = SMED_before - SMED_after
EPEI (days) = (N_SKUs × SMED_after_h) / available_hours_per_day
```

**Worked example — IED→OED externalization + 2-person Pit-Crew:**
1. Initial (sequential IED): Fetch tools (4 min) + Unload (6 min) + Load (8 min) + Adjust (6 min) = 24 min downtime.
2. Step 1 (IED→OED): "Fetch tools" (4 min) moves to External -> 20 min downtime left.
3. Step 2 (Pit-Crew ×2): Crew 1 runs Unload+Adjust (12 min), Crew 2 runs Load in parallel (8 min) -> downtime = max(12, 8) = 12 min (-50%).

**Glossary:**
- **IED (Internal Exchange)**: Changeover task that can only be performed while the machine is stopped.
- **OED (External Exchange)**: Task prepared or completed while the machine is running (0 downtime).
- **EPEI (Every Part Every Interval)**: Minimum interval to run every SKU given available changeover capacity.

**Model limits:**
- Downtime savings convert linearly into production hours or smaller EPEI lots without modeling warehouse holding costs.

**Best practices:**
- Time real changeovers under `1. Measure` with Focus = `SMED` so every step has clickable video evidence.
- Benchmark: externalizing prep steps (IED→OED) plus Pit-Crew parallelism typically cuts changeovers from 540.0 s to 283.5 s (-48%), feeding directly into PDCA ROI.
- Trigger `+ PDCA` to roll up SMED annual savings into the `3. PDCA` ROI hub.

<a id="mod-spaghetti"></a>

### 11. Spaghetti Diagram & Flow (`spaghetti` — Pillar 2)

**Why this module?** Visualizing cumulative physical travel immediately exposes backtracking, crossings, and repetitive walking (Transport & Motion Muda) that remain hidden in tabular time studies (Ohno, 1988; Rother & Shook, 1999).

**Why this methodological choice?** Trips are derived automatically from operation sequences and off-cycle frequencies on the **Shopfloor Layout** using **octile A*** shortest-path routing around obstacles (Hart, Nilsson & Raphael, 1968). In Simulation Mode, you can drag/resize blocks (`kaizen.layoutBlocks`) against faint measured ghosts and push corridor savings to `+ PDCA`.

**Cross-module data flow:** Reads: Shopfloor Layout (blocks & obstacles), Operations (sequence & frequency), and Sim Layout / PDCA. Feeds: PDCA (`walking`) and SWS.

**How to use this module properly:**
1. Verify that every station and location referenced by operations is placed on the Shopfloor Layout with accurate access sides and obstacles.
2. Review total walking distance (m or ft), walking seconds per cycle, and the Top Congested Corridors table.
3. Toggle Sim mode to drag or resize blocks directly on the map and watch A* walking paths recalculate live.
4. Sync operator moves from Yamazumi or Water Spider, then click "Create PDCA" on a heavy corridor to quantify walking seconds saved.

**Key formulas:**
```text
f(n) = g(n) + h(n)   where  h(n) = |Δx| + (√2 - 1)·min(|Δx|, |Δy|)  [admissible octile A*]
d_total/piece = Σ_{corridors} freq_per_piece × d_A*(corridor)
t_walk/piece (s) = Total distance/piece / Walking speed (1.2 m/s default)
```

**Worked example — Simulating moving a kitting rack closer:**
1. An operator walks corridor S1 ↔ Rack A (8.4 m) once every 2 pieces -> 8.4 × 0.5 = 4.2 m/piece (3.5 s at 1.2 m/s).
2. In Simulation, dragging Rack A to 2.4 m cuts the corridor to 2.4 × 0.5 = 1.2 m/piece (1.0 s).
3. At 100,000 parts/year, that single relayout saves 300 km of walking and 69.4 h/year.

**Glossary:**
- **Octile A***: Shortest-path search on an 8-direction grid (cost 1 orthogonal, √2 diagonal) with corner-cutting prevented around obstacles.
- **Aggregated vs Classic**: Aggregated merges repeated trips into weighted corridors; Classic draws individual paths.

**Model limits:**
- If a block is completely walled off by obstacles, routing falls back to straight-line distance with a warning indicator.

**Best practices:**
- Compare "A*" vs "Straight line" to quantify the walking penalty imposed by physical obstacles.
- Switch to Simulation Mode to drag blocks and spawn a `+ PDCA` card on any reduced corridor.

<a id="mod-vsm"></a>

### 12. Mini-VSM & WIP (Little’s Law) (`vsm` — Pillar 2)

**Why this module?** Value Stream Mapping (Rother & Shook, Learning to See, 1999) exposes that 80–95% of customer Lead Time comes not from processing work, but from inventory queues (WIP) waiting between stations.

**Why this methodological choice?** Consecutive `(Station, Operator)` operations form continuous-flow boxes cut only at active buffers. When PERT defines feeder branches merging into an assembly station, TickTakt contracts PERT onto VSM boxes (complex multi-flow VSM approach, Braglia et al., 2006): branches render in swimlanes and Lead Time / PCE follow the **critical path** (`max` across branches) via **Little’s Law** (Little, 1961), keeping `PCE ≤ 100%`.

**Cross-module data flow:** Reads: Statistics/Kaizen (boxes), PERT (converging branches), Buffers (`resolveEffectiveBuffers`), and Takt/Bottleneck. Feeds: PDCA (`vsmEffect`), PERT (decoupling), and SWCT.

**How to use this module properly:**
1. Inspect the auto-generated value stream from your timed operations and PERT graph (converging parallel branches render automatically with `⑂ OU (÷)`, `⑂ ET (+ Kitting)`, and `🔄 CONWIP` badges).
2. Click between process boxes to add or edit a WIP Buffer (piece count): Lead Time (branch-weighted Little’s Law via `α_b`) and PCE (%) update immediately.
3. Spot overflowing buffers (red border) and check which buffers decouple stations in PERT.
4. Toggle Sim to trim WIP or merge steps, then click "Create PDCA" (vsmEffect) to capture Lead Time and working-capital gains.
5. Check `DES & CONWIP` (`#chk-vsm-des`) to inspect dynamic buffer gauges (`% Blocking`, `% Starvation`, `% Kitting`) and the **CONWIP $\text{TH}(W)$** curve against critical WIP `W₀` (Spearman et al., 1990).

**Key formulas:**
```text
waitSec_j = max( WIP_eff_j × (P / α_b), (B_transfer − 1) × (P / α_b) )   (Branch-weighted Little’s Law + batch formation floor: Hopp & Spearman, 2008)
LeadTime = max_{path π} ( Σ_{b ∈ π} b.total + Σ_{j ∈ π} waitSec_j )   (incorporating multi-machine masking, Bi-Face CPM, T0 ×N, and 1/(1−r) rework)
PCE (%) = min(100, (VA_critical_path / LeadTime) × 100)
DES Lite 15/15: sequential topological blocks (OR / Twin // / AND Kitting / DLBP and_split with strict pack conservation), real batching B tokens, and deterministic deficit rework loop r (Little Δ < 3%)
```

**Worked example — Two converging streams (Main S1 + Sub-Assy S3 → Merge S2):**
1. Branch 1 (S1 = 15 s, 0 WIP) and Branch 2 (S3 = 10 s + 4-pc WIP at 10 s Takt => 40 s wait, branch = 50 s) merge at S2 (20 s).
2. Critical path = Branch 2 -> S2: Lead Time = max(15, 50) + 20 = 70 s (not 15 + 50 + 20 = 85 s!).
3. Total cumulative work = 45 s, Critical VA = 30 s -> PCE = 30 / 70 = 42.9%. Cutting S3→S2 WIP to 1 pc drops Lead Time to 40 s.

**Glossary:**
- **Little’s Law**: Average queue wait time equals average WIP divided by throughput rate (WIP × Pace).
- **PCE (Process Cycle Efficiency)**: Percentage of critical-path Lead Time spent on genuine Value-Added work.
- **Sim Buffer**: Simulation-only buffer added, edited, or removed without altering measured `project.buffers`.

**Model limits:**
- Branching relies on contracted PERT precedences; when no PERT predecessors are defined, flow follows linear `sequenceOrder`.

**Best practices:**
- In Simulation Mode, click the inter-box `+` button to insert a Sim Buffer without touching measured data.
- Test "WIP ÷ 2" and "One-Piece Flow" to quantify inventory reduction before creating `+ PDCA` cards.

<a id="mod-capacity"></a>

### 13. Takt & Multi-Shift Capacity (`capacity` — Pillar 2)

**Why this module?** Even a balanced 95% LBE line will miss customer demand if net available shift time, OEE, or shift schedule (`1×8` to `5×8`) cannot absorb weekly volume (Liker, 2004; Rother & Shook, 1999).

**Why this methodological choice?** This module links net shift time (`gross - breaks`), OEE, and the Yamazumi bottleneck (or per-shift Shojinka scenarios via `computeShiftModulatedCapacity`) to test `1×8` through `5×8` regimes and utilization thresholds.

**Cross-module data flow:** Reads: Takt/OEE settings, Yamazumi Bottleneck & Shojinka scenarios. Feeds: PDCA (capacity actions), Mini-VSM (`Pace = takt`), and Executive Overview.

**How to use this module properly:**
1. Enter Customer Demand (units/day or week), Net Available Time per shift, and target OEE (%) to compute true Takt Time.
2. Compare the universal effective Bottleneck (incorporating `×N` parallel stations, Bi-Face, OR/AND branches, rework, and CONWIP ceiling — Spearman et al., 1990) against both Takt and Target Cycle Time (e.g., 90–95% of Takt as a safety buffer).
3. Inspect the 1×8 to 5×8 Shift Matrix and assign a Shojinka Staffing Scenario per shift to evaluate weekly capacity and utilization.
4. In Sim mode, test a custom Sim Takt or enable capacity PDCA cards to validate volume ramp-up readiness.

**Key formulas:**
```text
netShiftSec = 60 × max(0, shiftGrossMin - plannedBreaksMin)
Takt (s) = netShiftSec / (demandPerWeek / shiftsPerWeek)
weeklyNet = Σ_{k=1..S} (netShiftSec / Bottleneck_k) × (OEE / 100)
Utilization (%) = (demandPerWeek / weeklyNet) × 100
```

**Worked example — 2×8 shift line at 85% OEE with Shojinka modulation:**
1. Net shift = 450 min = 27,000 s. Demand = 8,000 pcs/week over 10 shifts (2×8 × 5 d) -> Takt = 27,000 / 800 = 33.75 s.
2. At 30 s bottleneck & 85% OEE: output/shift = (27,000 / 30) × 0.85 = 765 pcs -> 7,650 pcs/week (< 8,000: deficit!).
3. Cutting bottleneck to 27 s in Simulation raises weekly output to 8,500 pcs/week (Utilization = 94.1%).

**Glossary:**
- **Takt Time**: Customer demand pace: net available production time divided by customer demand.
- **OEE**: Overall Equipment Effectiveness (Availability × Performance × Quality) scaling theoretical output.
- **Shift-Modulated**: Assigns distinct Shojinka staffing scenarios across daily shifts (e.g., Day 4 ops, Night 2 ops).

**Model limits:**
- Changeover losses not already accounted for inside `OEE%` should be validated separately in the SMED view.

**Best practices:**
- Use per-shift scenario modulation to right-size reduced night shifts without compromising day-shift flow.

<a id="mod-studio"></a>

### 14. Flow & Scenario Studio (Multi-Lever) (`studio` — Pillar 3)

**Why this module?** Comparing competing redesign options (low-CapEx Quick-Win vs full U-Cell / CONWIP / Bi-Face topology shift) without overwriting prior experiments is essential for disciplined Kaizen trade-offs (Hopp & Spearman, 2008; Monden, 2011).

**Why this methodological choice?** The Studio bundles every simulation lever (flow topology, CONWIP loop, machine masking, reassignments, eliminations, target times, virtual stations/operators, and simulated Takt) into named scenarios evaluated side by side through a single mathematical source of truth (Yamazumi, Topology, DES Lite, and PDCA) with live cross-engine consistency checks.

**Cross-module data flow:** Reads: T0 measured study and Simulation scenarios. Writes: strictly to the Simulation layer (never mutates T0 measured observations).

**How to use this module properly:**
1. Create or duplicate named scenarios (e.g. Scenario A "Quick-Win" vs Scenario B "Target 15/15") and switch in 1 click to update Yamazumi, Mini-VSM, DES, SWCT, and PDCA simultaneously.
2. Guided "Y / OR / Bi-Face / CONWIP" workflow: (1) apply 1-click Flow Presets (AND Kitting, OR Routing, Twin PALBP Lines, 1→N Disassembly Split) or set `Parallel ×N` (synchronized with "Duplicate station" in Yamazumi); (2) enable "Bi-Face" on a multi-manned station and click "⇄ Split 2 ops" to balance work across 2 operators; (3) enable a CONWIP loop (W pallets) to cap WIP.
3. Inspect the live SVG flow preview and the "Math Consistency" badge (Little’s Law error, Yamazumi/VSM/DES alignment, zero gridlock). Under CONWIP W = 14 with AND Kitting and OR branching, a Δ ~10% gap between DES throughput and analytical bottleneck is expected due to finite-buffer blocking, starvation, and synchronization.
4. Open the side drawer via "Studio ⑂" in the Simulation banner from any view (Yamazumi, VSM, PERT) to tweak scenarios without leaving your chart.
5. Toggle individual PDCA cards on/off to test their contribution to the active scenario ROI.

**Key formulas:**
```text
TH_DES ≈ min(1 / CT_bottleneck_eff, W / T_0)   and   |WIP_DES − TH_DES × LT_DES| / WIP_DES ≤ 5% (Little’s Law, Little, 1961)
LBE = (∑ CT_eff / (N_op × CT_bottleneck)) × 100%
Payback = Scenario_CapEx / (Annual_Labor_SMED_Savings / 12) months   (Hopp & Spearman, 2008)
```

**Worked example — Comparing Scenario A (Quick-Win) vs Scenario B (Topology Redesign + CONWIP):**
1. Scenario A (Quick-Win): eliminates 2 Mudas and masks 1 manual task on the bottleneck (CapEx 4 k€, bottleneck 42 s → 35 s, 1.2 mo payback).
2. Scenario B (Target): introduces ×2 OR routing + Bi-Face (balanced via "⇄ Split 2 ops") + CONWIP W = 14 loop (24 s analytical bottleneck, ~10% DES gap from finite buffers & synchronization).
3. The side-by-side comparator displays Bottleneck, LBE, DES Throughput, Lead Time, WIP, CapEx, and Annual Savings for management sign-off.

**Glossary:**
- **Simulation Scenario**: Named, reversible snapshot of all Kaizen simulation levers (topology, CONWIP, reassignments, masking, targets, Takt).
- **Math Consistency**: Automated cross-engine audit checking Yamazumi, Mini-VSM, and DES Lite agreement (Little’s Law, throughput delta, zero gridlock).

**Model limits:**
- Switching scenarios never alters T0 measured observations; use "Promote to T1" to lock a validated redesign as the new baseline.

**Best practices:**
- Give scenarios explicit names ("A · Quick-Win 0 CapEx", "B · Target U-Cell + CONWIP") before presenting in steering reviews.

<a id="mod-pdca"></a>

### 15. PDCA & Consolidated Kaizen ROI Hub (`pdca` — Pillar 3)

**Why this module?** Running isolated Kaizen sheets often leads to double-counting savings (adding a Muda saving + balancing gain + SMED gain on the same bottleneck) and distorts CapEx payback decisions (Liker, 2004; Rother & Shook, 1999).

**Why this methodological choice?** TickTakt runs a single consolidated master ledger (`evaluatePdcaPortfolio`) that re-evaluates the full plant engines with all active `Sim ☑` cards simultaneously—guaranteeing **zero double counting**—while computing each card’s marginal contribution by leave-one-out delta.

**Cross-module data flow:** Receives cards from: Mudas (`muda_note`), Yamazumi, PERT, SMED (`smedEffect`), Spaghetti (`walking`), Mini-VSM (`vsmEffect`), Ergonomics, Capacity, and **Yokoten Import** (sister lines). Feeds: Executive Overview, Compare T0/T1 & Multi-Line, and Excel.

**How to use this module properly:**
1. Review every Kaizen card originating from Mudas, Yamazumi, SMED, Spaghetti, VSM, PERT, Ergonomics, and Capacity, add a custom card (+ New PDCA), or copy actions from a sister line via "Import PDCA (Yokoten)…" (Toyota horizontal deployment / Yokoten, Liker, 2004).
2. Fill in CAPEX, P / D / C / A status, owner, and due date for each action (for Yokoten cards, keep "Shared CapEx (1×)" checked when an investment serves both lines).
3. Check "Include in Sim" on candidate actions and toggle Sim (top-right) to inspect consolidated impact on Bottleneck, annual hours saved, ROI (%), and Payback (months).
4. Promote verified actions to A (Act / Standardized) once deployed on the shopfloor and export the portfolio to Excel (.xlsx).

**Key formulas:**
```text
Portfolio_gain = KPI(baseline) - KPI(Simulation with all active Sim☑ cards)
Marginal_effect(card c) = KPI(Sim without c) - KPI(Sim with c)
Payback (months) = (Total_CapEx / Annual_savings) × 12
```

**Worked example — Why two 10 s savings do not blindly sum to 20 s of line capacity:**
1. Card 1 trims Station 1 (bottleneck 35 s → 25 s) and Card 2 trims Station 2 (28 s → 18 s).
2. Evaluated jointly, line cadence is governed by the new bottleneck (25 s), not the naive sum of reductions.
3. The PDCA Hub re-runs Yamazumi, SMED, and VSM holistically so Annual Savings and CapEx Payback never double-count.

**Glossary:**
- **Sim ☑**: Virtually enables or disables an action card inside the live simulation portfolio.
- **Marginal effect**: True incremental impact of one card measured by toggling it inside the active portfolio.
- **Payback (months)**: Months required for cumulative annual savings to recover total CapEx.

**Model limits:**
- Monetary savings assume freed labor or machine hours can be redeployed or converted into sellable output.

**Best practices:**
- Toggle `Sim ☑` to compare alternative action portfolios and prioritize zero-CapEx quick wins.
- Merge duplicate cards and use `↗ Open module` to jump straight back to any action’s source view.

<a id="mod-sop"></a>

### 16. Standard Work & SOP (TWI / SWS / REBA) (`sop` — Pillar 3)

**Why this module?** Without visual standardization at the workstation (Standard Work & TWI Job Instruction), Kaizen gains gradually erode. Capturing Key Points, Reasons (Why), Safety, ergonomic posture, and the SWS floor route locks in the new standard (Liker, 2004; Hignett & McAtamney, 2000).

**Why this methodological choice?** Snapshots captured from any specific `takeCode` video frame or uploaded locally support **client-side irreversible 14×14 px mosaic privacy blur** before JSON serialization, numbered callout pins, and deterministic **REBA (1..15)** (Hignett & McAtamney, 2000) / **RULA (1..7)** (McAtamney & Corlett, 1993) posture scoring.

**Cross-module data flow:** Reads: Operations, Video Takes (`takeCode`), Shopfloor Layout (A* route for SWS), and REBA/RULA. Feeds: PDCA (`ergo`), A3 PDF Print, and Excel.

**How to use this module properly:**
1. Pick your document template: SOP (Work Element Sheet) for step-by-step key points and photos, or SWS (Standardized Work Sheet) combining sequence, A* shopfloor route, and cycle metrics.
2. Grab a frame from any video take (Capture frame): irreversible client-side mosaic privacy blur is applied on an offscreen canvas before any image is stored.
3. Click the step's "REBA/RULA" button (or the REBA score badge) to open the 9-factor posture editor (REBA 1–15 / RULA 1–7); high-risk scores (REBA >= 8 or RULA >= 5) link to Ergonomics PDCA cards from Yamazumi.
4. Fill in the Document Governance bar in `#sop-governance` (Author `#in-sop-author`, Reviewer `#in-sop-reviewer`, Version `#in-sop-version`, Status `Draft / Reviewed / Approved` `#sel-sop-status`, Effective Date `#in-sop-date`) and click Print / PDF A3 to generate shopfloor-ready standard work sheets.

**Key formulas:**
```text
REBA (1..15) = Table_C( Table_A(Trunk, Neck, Legs) + Load,  Table_B(UpperArm, LowerArm, Wrist) + Coupling ) + Activity
REBA risk bands: 1 negligible · 2–3 low · 4–7 medium · 8–10 high · 11–15 very high (immediate action)
```

**Worked example — Per-take frame capture, irreversible blur & REBA scoring:**
1. Select `Vid1-T0004` on "Tighten bracket" -> click "Capture frame": the video frame is extracted offscreen.
2. Drag a "Drag Blur" rectangle over the operator’s face: pixels are irreversibly replaced by a 14×14 px mosaic before saving.
3. If the task requires >20° trunk flexion (+3) with an 8 kg load (+1) and bent wrist, REBA reaches 8 (High risk) -> spawn `+ PDCA Ergo`.

**Glossary:**
- **TWI Job Instruction**: Standardized breakdown into Major Step / Key Points (How) / Reasons (Why).
- **SWS (Standardized Work Sheet)**: Printable sheet combining step sequence, cycle time, standard WIP, and A* station route.
- **14×14 px Mosaic**: Destructive client-side pixelation preventing reconstruction of original facial pixels.

**Model limits:**
- REBA/RULA scores reflect the engineer’s posture rating on representative or peak strain postures rather than 3D motion capture.

**Best practices:**
- Always blur faces before sharing `.ticktakt.json` files or printing A3 PDFs.
- Switch to the "Standardized Work Sheet (SWS)" tab to print a complete operator workstation sheet.

<a id="mod-compare"></a>

### 17. Compare (T0 vs T1 / Realization) (`compare` — Pillar 3)

**Why this module?** Closing the PDCA loop ("Check / Act") requires objectively comparing a post-Kaizen measured study (T1) against the initial baseline (T0) or the target simulation to verify real-world realization % (Liker, 2004; Rother & Shook, 1999).

**Why this methodological choice?** The comparator aligns both studies across 8 normalized KPIs, per-operation deltas (`id` or `name`, including target-only operations), side-by-side **Yamazumi** (sharing a common Y-axis scale with independent Takt lines), **Mini-VSM**, and **Spaghetti** charts, plus a consolidated **PDCA / Yokoten** ledger with combined ROI and deduplicated CapEx.

**Cross-module data flow:** Reads: Active study (Measured or Sim) + Local sister study (direct selector) or Imported `.ticktakt.json` snapshot.

**How to use this module properly:**
1. In Simulation mode, click "✓ Valider en T1" in `#sim-banner` to archive `T0` immutably in `project.archives`, materialize the simulated topology, mark unchanged operations `Hérité T0` (auto-purged with Undo on the 1st new T1 take), and move linked PDCA cards to `Check`.
2. Pick an **Embedded Archive** (`#sel-compare-archive`) to compare `T0 vs T1` in 1 click without JSON export, inspect it in **Read-only Archive Preview**, or restore `T0`.
3. To start a sister line, use "File → Duplicate as template (0 obs)…" then capture Line 2 observations, or compare via Local Study Selector / `.ticktakt.json` import.
4. Toggle Display blocks (KPIs, Operations, Yamazumi, Mini-VSM, Spaghetti, PDCA / Yokoten) and Options (Δ ≠ 0 only, Off-cycle, Machine) — your filter state is persisted.
5. In "Consolidated PDCA & Shared Actions (Yokoten)", deploy actions bidirectionally (→/←), manually link existing actions, and toggle "Shared 1×" to avoid double-counting shared CapEx.

**Key formulas:**
```text
Δ KPI = KPI(T1) - KPI(T0)   (negative = time/distance reduction; positive on LBE = improvement)
Δ% = ((KPI(T1) - KPI(T0)) / KPI(T0)) × 100
Realization (%) = (Actual_gain_T0_T1 / Target_Simulation_gain) × 100
```

**Worked example — Checking T0 vs T1 realization after a Kaizen event:**
1. At T0 (before Kaizen): Bottleneck = 36.0 s, SMED = 24.0 min, Walk = 18.0 m/piece.
2. At T1 (measured on shop floor): Bottleneck = 28.0 s (-22.2%), SMED = 13.0 min (-45.8%), Walk = 7.2 m/piece (-60.0%).
3. If Simulation targeted a 27.0 s bottleneck (9.0 s expected gain), actual realization is (36 - 28) / 9 = 88.9%.

**Glossary:**
- **T0 vs T1**: Before/After comparison between two genuine shop-floor studies.
- **8 Normalized KPIs**: Total Cycle, VA, Muda, Bottleneck, LBE%, VSM Lead Time, Walk Distance, and SMED Setup.

**Model limits:**
- Per-operation matching across separate files relies on consistent `op.code` or operation names.

**Best practices:**
- Always archive a T0 `.ticktakt.json` snapshot before physically changing the line.
- Click "Compare Measured vs Active Simulation" anytime to audit your Kaizen scenario deltas.

<!-- MODULE_HELP_END -->

---

## 4. Verification Protocol & Global Model Boundaries

### 4.1 Verification Gates

Before any release or PR merge, TickTakt enforces graduated validation (`npm run verify:impact`):
- **Static & Unit Gate (`npm run verify:quiet`)**: `tsc --noEmit` (`noUncheckedIndexedAccess: true`), Vitest unit + Monte Carlo robustness + doc-parity suite, and `vite build`.
- **End-to-End & HMI Gate (`npm run test:e2e`, `npm run test:e2e:scenarios`, `npm run test:crash`)**: Headless Chromium Playwright verification across all 16 views, multi-station parallel/convergence scenarios, Excel export validation, WCAG 2.2 AA contrast/target-size audits, XSS injection checks, and Light/Dark mode overflow checks.

### 4.2 Global Modeling Boundaries

1. **Deterministic Static Models**: TickTakt does not perform stochastic discrete-event simulation (DES) with random arrival queues (e.g., M/M/1 or G/G/k blocking); Little's Law in Mini-VSM assumes steady-state flow (`WIP = TH × CT`).
2. **2D Floorplan Approximation**: Shopfloor A* walking paths assume constant `walkingSpeedMps` (default `1.2 m/s`) on a 2D grid without vertical stairs/mezzanines or dynamic operator-to-operator corridor congestion.
3. **Financial ROI Independence**: `evaluatePdcaPortfolio()` aggregates saved hours and CAPEX/OPEX across selected PDCA cards; overlapping actions on the same operation should be reviewed by the Kaizen lead to avoid double-counting savings.
