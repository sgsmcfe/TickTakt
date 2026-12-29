# TickTakt — User Guide

This guide walks you through conducting a complete Lean time study (`v2.0.0`, formerly *TimeStudy*)—from shop-floor layout mapping and video or live Gemba stopwatch timing (**including SMED changeover capture**) to statistical validation, Mixed-Model Yamazumi balancing, SMED Pit-Crew & EPEI analysis, REBA/RULA ergonomics, A\* Spaghetti diagrams, Mini-VSM, multi-shift capacity planning, consolidated PDCA ROI tracking, and TWI SOP/SWS generation.

---

## 1. Getting Started & Local Privacy

### Built-In Demo Studies (`Demo A`, `Demo B`, `Demo C`)
On first launch, TickTakt opens in English (`EN`, 1-click `FR` toggle in Settings) directly on **Demo A · E-Drive 800V Assembly Cell** with a non-blocking Quick-Start strip (`New study` · `Live stopwatch (0-video)` · `Open Demo A overview`) and pre-seeds all 3 studies in **`File ▾`**:
- **Demo A · E-Drive 800V Assembly Cell (`#btn-load-demo-a`, default)**: complete 16-module reference study — 6 stations (`Fixed` press monument, `ST3` Shared Baton Zone, `×2` parallel Dyno, Batch `×4` packaging), 6 operators (5 line + `OP6` Water Spider), 5 location kinds (`rack`, `supermarket`, `qc`, `scrap`, `buffer`), 3 A\* obstacles + Simulation relayout, 2 synthetic videos + 1 Live Gemba session (cyclic + SMED), 6 product variants, converging PERT→VSM + `simPredecessors` + `simBuffers` + `simSteps`, ~215 observations across 14 cycles (interrupted segments, trapped outliers + 1 excluded, 2 unexplained spikes, Basic MOST `N=0`, Rating/PFD overrides, 1/3 periodic & `maskedOnce` masking, 3 recurring Muda groups + custom Muda tag), 3 Shojinka staffing scenarios wired to shift capacity modulation, 24-step SMED Pit-Crew, illustrated privacy-blurred TWI SOPs with numbered callouts across all 4 REBA bands, and 17 consolidated Master PDCA cards spanning all 9 Lean sources.
- **Demo B · Assembly Line (`#btn-load-demo-b`)**: compact 15-cycle assembly line (3 operators, 4 stations, 11 cyclic operations, 3 off-cycle tasks, 3 WIP buffers, conveyor obstacle).
- **Demo C · EV-Pack Module 400V (`#btn-load-demo-c`)**: automotive battery module line (3 stations, 19 operations, Video & Live SMED, 60/82 kWh Mixed-Model, 11 PDCA cards).

### Local Autosave (Chrome / Edge / Brave) & Zero-Loss Migration
1. **Browser autosave (IndexedDB)** is always active (~250 ms after every edit) in `ticktakt-db` (automatically migrating legacy studies from `timestudy-db` on first load without deleting legacy data) and requests persistent storage (`navigator.storage.persist()`).
2. **Direct folder autosave**: Click **Choose local folder** in the bottom-left sidebar (or in **Compare & Exports**) and select a local folder (e.g., `Documents/TickTakt`). Every change is debounced (~800 ms) and written to `<study-name>.ticktakt.json`. Both `.ticktakt.json` and legacy `.timestudy.json` files open seamlessly (`SCHEMA_VERSION = 1`). When reopening TickTakt later, click **Reconnect** if the browser prompts for folder write permission.
3. **On Brave**: Brave disables the File System Access API by default. Either enable `brave://flags/#file-system-access-api` (**Enabled** → **Relaunch**, copyable in 1 click via **Settings → Storage**) to unlock native folder autosave, or enable **Periodic `.json` auto-backup** (`5 / 10 / 15 min`, triggered only when modified) without changing any browser flag.

### File Menu (`File ▾`) & Settings Drawer (`⚙ Settings`)
- **Topbar `File ▾` (`#btn-topbar-file`)**: Centralizes **New study**, **Open local study** (`#sel-project`), **Open file (`.json`)**, **Duplicate…**, **Save as… (`.ticktakt.json`)**, **Import matrix (`.csv` / `.xlsx`)**, **Export Excel (`.xlsx`)**, **Print / PDF A3**, **Sample studies (Demo A / Demo B / Demo C)**, and **Delete study**.
- **Topbar `Present` (`#btn-presentation-mode`) & `⚙ Settings` (`#btn-topbar-settings` or bottom-left `#btn-autosave`)**: **Present** toggles full-screen presentation directly from the topbar; **Settings** opens a 6-tab slide-over drawer covering **Appearance & Gemba** (EN/FR language, Paper Stone Light / Deep Sumi Dark theme, Compact/Standard density, text scale `90%–115%`, Okabe-Ito colorblind palette, reduced motion, auto-collapse sidebar in Capture), **Units & Formats** (`s / cmin / TMU / mm:ss`, decimals, metric/imperial distance, currency), **Capture & Field** (seek step, video speed, Live audio beep, delete confirmation, SOP blur size), **Exports & Reports** (default plant/author, A3/A4, PNG scale, CSV delimiter), **Backup & Storage**, and **Keyboard Shortcuts**.
- **Per-Module `(?)` Help Modal (`#btn-help-<viewId>`)**: Every one of the 16 modules displays a discrete `(?)` button next to its title (visible even in Presentation mode, hidden on PDF print). Clicking it opens a 3-tab modal (**1. Method & Why**, **2. Formulas & Worked Example**, **3. Glossary & Limits**) in English or French (`ui.prefs.lang`) with inline literature citations and a direct link to the corresponding anchor in [`docs/MEMOIRE_TECHNIQUE.md`](./MEMOIRE_TECHNIQUE.md).

### Relinking Local Videos Across Sessions
To keep `.ticktakt.json` files small and instant, video binaries are **never embedded** and stay 100% on your computer. When reopening a saved study, all metrics and charts load immediately; click **Relink Video** on an unlinked player, **Relink (N)** in the transport bar to match multiple files by filename at once, or **Video Folder** to remember your local video directory for automatic relinking on future opens.

---

## 2. Pillar 1 · Measure — Layout, Operations & Video / Live Timing (3 Views)

TickTakt strictly separates shop-floor measurement from analytics and improvement execution via the 3-pillar sidebar (`1. Measure` · `2. Analyse` · `3. PDCA`):
1. **Shopfloor & Line Setup (`1. Measure → Shopfloor & Line Setup`)**: Model your physical plant geometry before routing trips in Analyse — set grid dimensions (`25 cm` / `1 ft`), configure **Operators** (`line` / `support`), **Stations** in process order (including **Shared Baton Zones**), **Locations** (`rack`, `tool_board`, `buffer`, `qc`, `scrap`, `supermarket`, `printer`, `other`), access sides (`top / bottom / left / right / center`), walking obstacles, and optional floorplan image, or auto-place unmapped blocks (**Place all missing**).
2. **Operations & Steps (`1. Measure → Operations & Steps`)**: Manage your full operation catalog — define `Cyclic` vs `Off-Cycle` (`every X pieces`, `per time interval`, or `per changeover` **SMED** steps), `One-piece` / `Batch` (`raw / batchSize`), per-operation **Performance Rating %** & **PFD %** overrides, **Basic MOST** formulas (auto-supplying baseline times when `N = 0`), **Fixed Station / Monument** flags, **PERT Predecessors**, **REBA / RULA** ergonomics, and **Import off-cycle CSV**.
3. **Video & Live Timing (`1. Measure → Video & Live Timing`)**: Unified workspace for **Video Timing** (single camera, multi-angle, side-by-side **Compare**) and **0-Video Live Stopwatch** (direct Gemba capture), covering both standard time studies and **SMED** changeovers.

### Video & Live Timing — Click-by-Click Guide

1. **Load your video (or start with zero video)**:
   - On an empty stage, click **＋ Add a video file** (MP4, WebM, MOV — processed 100% locally), click **⚡ Demo video + 3 starter steps** to practice immediately, or click **Open Live Stopwatch (No Video)** to time live on the shop floor.
   - Anytime in the transport bar below the player, use the source selector (`🎥` videos / `⏱` live sessions), click **＋ Video** or **Live** (`＋ Live`) to add more angles or live sessions, or click **⧉ Compare** to synchronize a second `Before` / `After` video side by side with an adjustable time offset (`Δt`).
2. **Prepare or add operations (timeline lanes)**:
   - Each timeline row represents an operation with its keyboard shortcut (`A`–`Z` for the first 26 visible lanes), piece counter (`X pcs`), and compact type badge (**I** = SMED Internal, **E** = SMED External, **O** = Off-cycle).
   - Click **＋ Op** (or **＋ SMED Step** in SMED scope) in the timeline bar to add an operation on the fly — type its name and press `Enter` (**Add**) or `Shift+Enter` (**▶ Add & Start**). Click the wrench icon **🔧** on any lane label to edit its category, default operator, batch size, machine link, or SMED type.
3. **Configure the top context bar (Assignment, Filters & Loop)**:
   - **Next takes assigned to: Auto ▾**: Routes upcoming takes to each operation's default operator/station/location, or lets you override manually (`Alt+1`–`Alt+9` for operators, `Alt+0` to return to Auto, `Alt+O` to cycle).
   - **Filters ▾**: Controls *only* which lanes are displayed on screen (multi-select Operators, Stations, Scope *All ops / Time study / SMED*, Lean category `VA / NNVA / NVA / Off-cycle`, or Measurement status *Unmeasured / With Mudas / Low N*).
   - **🔁 Loop ▾**: Independently controls the sequence stepped through by `Enter` / **▶ [Next step]** — defaults to **Cyclic** (independent of display filters so `Enter` never accidentally lands on off-cycle tasks), with 4 combinable scopes (*Cyclic*, *SMED only*, *Cyclic+SMED*, *All ops*), optional Station/Operator multi-select, or **Follow active display filters**.
4. **Play the video and choose capture modes**:
   - Press `Space` (or click **▶ Play**) to start playback, set speed (`0.25×`–`4×`) on the right of the player, and step precisely with `←` / `→` (1 frame) or `Shift+←` / `Shift+→` (± 5 s).
   - Use **Video Zoom (`1×`–`8×`)** across the main player, side-by-side **Compare**, and **PiP** viewer (`Solo` & `2×2 Grid`): scroll the mouse wheel centered on the cursor, drag to pan, double-click (`2.5×` / `1×`), click **Zone** (`Alt+Z` or `Shift+Drag`) to frame a rectangle, use the interactive bottom-right minimap, toggle **Sync** in Compare / PiP 2×2, or click **1×** to reset.
   - In the timeline bar, pick **Single** (exclusive: starting a step closes the running one) or **Parallel** (time overlapping manual/machine tasks simultaneously), toggle **Chain** (auto-starts the next loop step when a step stops) and **Auto-Pause** (pauses video when a capture stops — ON by default; turn OFF for continuous flow), and use the Zoom island (`−`, scale selector, `+`, `Fit`, `Auto`, **⌖ Follow**) to keep the playhead in view. A confirmation dialog protects open captures before switching videos or returning from Parallel to Single.
5. **Time steps in real time (keyboard or mouse)**:
   - Click **▶ [Next step]** or press `Enter` at each transition to cycle smoothly through your **Loop**.
   - Click any lane label on the left (or press `A`–`Z`) to start/stop any visible operation on demand, or press `/` to open Quick-Jump search to start or create an out-of-sequence step.
   - Click **■ Stop** (`Shift+Enter` or `Alt+S`) to stop without chaining, press `Alt+Shift+S` to stop all open parallel captures at once, or click **＋ Take** to enter a manual duration directly.
6. **Refine bars, split interrupted cycles & batch-edit**:
   - Drag a bar's left or right edge on the timeline to trim start/end, or drag a bar onto another lane to reassign it. Use `Ctrl+Click`, `Shift+Click`, or drag a lasso box to multi-select bars and move/edit/delete them together.
   - For an interrupted cycle, place the playhead at the break, select the bar, and press `Alt+X`: choose **1 / Enter** (**Interrupted cycle — link segments**) so the fragments sum into **1 logical cycle**, or **2** (**2 separate takes**). You can also link or unlink existing takes anytime under **▾ Details → Link**.
   - Press `Delete` to remove selected bars (`Backspace` is intentionally disabled); click **Undo** on the confirmation toast or press `Ctrl+Z` (`Ctrl+Y` Redo) to restore immediately.
7. **Qualify takes in Lap Feed & Inspector**:
   - Every take appears in **Lap Feed & Inspector** (newest on top). Click **▶ XX.XX s** to jump to its start, click the operation, operator, station, or location pill to update it in 1 click, switch between **One piece / Batch / Periodic**, or tick **Masked** (with optional machine link) for tasks performed inside parallel machine time.
   - Click **Muda** chips (or **♻ Declared Mudas & notes** to reuse an existing `(Muda + Note)` cause in 1 click without retyping) and enter per-tag root-cause notes and optional durations — each tag's note is isolated so adding a second Muda never overwrites the first.
   - Expand **▾ Details** to edit exact `Start`, `Dur.`, `Cycle #`, `End`, use the interactive mini-bar, add custom Mudas, or **Link/Unlink** takes. Click **⊘** to exclude an anomalous take from statistics while keeping it for audit.
8. **Adapt the layout & dual-monitor windows**:
   - Click **⊞ Layout ▾** (top right of the context bar) to switch between 6 presets (Video top, left, right, 3 columns, or **Cinema** mode) or toggle the Feed panel.
   - Drag any pane's **⋮⋮** handle onto another pane to swap positions, or click **▣ Float** / **🗗 Detach** to open the Video, Timeline, or Feed in a floating popup or separate **second monitor** window (**↙ Dock** brings it back).
   - Every recorded take keeps an immutable reference anchor (`takeCode`, shown in the detached observation inspector, Multi-Clip PiP, SOP snapshots, and Excel exports) preserved across edits, splits, and shifts.

### Essential Phase 1 Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Play / Pause video or Live stopwatch |
| `Enter` | Start or chain the next step in the **Loop** |
| `A`–`Z` | Start / stop visible operation `#1`–`#26` |
| `Shift+Enter` / `Alt+S` | Stop current step without chaining |
| `Alt+Shift+S` | Stop all open parallel captures at once |
| `←` / `→` | Previous / next frame (`Shift` = ± 5 s) |
| `Alt+Z` | Arm video zoom **Zone** marquee (or reset to `1×`) |
| `Alt+0` / `Alt+1`–`9` / `Alt+O` | Auto operator routing / manual override / cycle operator |
| `/` | Quick-Jump search to start or create any operation |
| `Alt+X` | Split selected bar at playhead (linked segments or 2 separate takes) |
| `Alt+M` | Tag selected bar(s) as Muda |
| `Delete` / `Ctrl+Z` / `Ctrl+Y` | Delete selected bar(s) (with Undo) / Undo / Redo |
| `Esc` | Close menu/popup, exit Zone, or cancel open capture |

### Masking, Parallel Topologies & Reusable Mudas (Downstream Integration)
- **Masking (steady-state 2nd piece+)**: Tick **Masked** on a single observation in Lap Feed, or link an operation to a machine (`100%` or `1 every K cycles`) in the operation editor (`🔧` or **Operations & Steps**). In Yamazumi (Station & Operator views, Current & Future), masked ops appear superimposed inside the hatched machine height, remaining machine wait displays as **Machine Wait** (gray, counted in cycle time & KPIs), and any excess stacks above the machine.
- **3-Lever Generalized Parallel Topologies**:
  - **Lever 1 (Station Options `⚙` in Shopfloor Layout & Setup)**: Set identical parallel count (`×N`), simultaneous multi-operator **Bi-Face (`multi_manned`)**, or **Rework %** (`0..50%`, scaling effective flow by $1/(1-p)$).
  - **Lever 2 (`⑂ Structurer le flux` in Operations & Setup)**: Clone a branch in 1 click, configure **OR** split/merge (`÷` throughput share `α_b`) vs **AND** kitting assembly (full demand + critical-path join), or cap closed-loop **CONWIP** pallets (`W`).
  - **Lever 3 (Twin Process `sameProcessAsOpId`)**: Link twin operations to share SOPs (`⇄ SOP liée` with `[Détacher]`) and trigger **Welch unpooled $t$-test homogeneity checks** without ever pooling samples.
- **Reusable Mudas → Unified PDCA**: Every unique `(Muda Tag + Note)` pair appears once as a clickable `♻` chip in Lap Feed. In **Variations & Mudas**, all occurrences group automatically into **Grouped Linked Muda Causes**, letting you create **1 unified PDCA card** that eliminates all linked occurrences dynamically.



## 3. Pillar 2 · Analyse — Lean Engineering Diagnostics & Sim → PDCA Triggers (9 Views)

Every diagnostic view lets you inspect measured reality and spawn linked simulation scenarios directly into **`3. PDCA`**:
- **Executive Overview**: 2×2 management summary (**Measured vs Simulation**) displaying Takt, Universal Effective Bottleneck (with cause label), Line Balance Efficiency (LBE), Theoretical Headcount, Lost Time vs LRT, **Consolidated Annual PDCA ROI**, Yamazumi, Muda Pareto, Shift Capacity, and Top Kaizen actions.
- **Variations & Mudas**:
  - Inspect **LRT**, Mean, Median, Min, Max, Std Dev, **CV%**, piece-based sample counts **`N (pcs) / Req`** (`Σ batchSize`, with partial-occurrence `{pieceCount}/{refPieces} pcs` badges), and **ILO / Student Sample Adequacy** (`N_req` and achieved precision `±%`), plus `MOST` / `REBA` badges, inline `Rating %` / `PFD %` quick-edits, and **`▶ (count)` multi-clip replay** (`[data-op-clips]`) in `#table-opstats`. Toggle **Divide by study pieces** (`#chk-var-piece-basis`, ON by default) to amortize partially occurring cyclic operations across total pieces produced in the video.
  - Exclude anomalous takes per operation or via **Exclude all outliers** (**Tukey 1.5×IQR + Grubbs α=0.05**).
  - Inspect the **Twin-Station Homogeneity (Welch)** panel (`#welch-homogeneity-panel`) when twin operations are linked via `sameProcessAsOpId` to detect inter-station drift ($p < 0.05$, $\Delta > 5\%$) and spawn `+ PDCA` on the slowest station.
  - Inspect the **Muda Pareto**, **Grouped Linked Muda Causes (`#muda-groups-panel` / `#table-muda-groups`)** showing each unique `(Muda Tag + Note)` cause with **Frequency (`occurrences / refPieces pcs` & `%`)**, **Mean per occurrence**, **Total lost time**, **Mean impact per piece (`s/pc`)**, **`▶ Prises`** multi-clip launch, and **`+ PDCA (×k)`** creating 1 unified `muda_note` card eliminating all occurrences at once, plus **Unexplained Spikes**. Clicking any clip button opens the **Multi-Clip PiP Viewer (`#pip-modal`)** featuring `★ Cluster LRT`, `Toutes`, and `Mudas` filter tabs, **`Solo` ↔ `⊞ Grille 2×2`** synchronized 4-up clip loop playback (exact `[startSec, endSec]` clip bounds, optional `+1s` context checkbox OFF by default), immutable `#pip-take-code` badge, `♻` `(Muda + Note)` quick toggle, and reliable **`Open in timeline`** / **`Open in Live`** navigation.
- **Gantt & SWCT**:
  - **A · Observed Gantt**: Real timeline grouped by Operator, Station, or Operator@Station (click any bar to open `#pip-modal` replay at its exact take).
  - **B · Standard Cycle (SWCT)**: Sequential cycle built in PERT topological order with dashed **masked machine time**, ochre `Wait` blocking bars, `[WIP: Buffer]` decoupling badges, optional **A\* Walk injection (`#chk-swct-walk`)**, amortized off-cycle load, and the vermilion **Takt** line (clicking a task bar opens its multi-clip LRT cluster).
- **PERT & Precedence Network**: Interactive DAG showing critical path (`Slack <= 0.0001 s`), Shared Baton Zones (`⇄`), cycle prevention, **Logical (1-piece)** vs **Buffered (lift WIP block)** toggle, **Contention opérateur (RCPSP)** (`#chk-pert-rcpsp`) toggle to serialize shared-operator parallel branches, multi-clip inspection per task, and `+ PDCA` critical-path trigger. In **Simulation Mode**, precedence edits are isolated in `kaizen.simPredecessors` (with `Measured → Sim` deltas, `Eliminated` badges, and **`↺ Reset Sim PERT`**) without altering the measured baseline.
- **Yamazumi & Line Balance**:
  - Toggle **By Operator** / **By Station**, switch **`Base pièce` vs `Cycle branche`** (`branchBasis`, showing stepped `Takt / flowShare` lines on OR-parallel branches), inspect side-by-side **`st::op`** bars with CPM sync wait on **Bi-Face (`multi_manned`)** stations, click any operation bar segment directly in the Yamazumi chart to inspect its multi-clip **`★ Cluster LRT`** or **`⊞ Grille 2×2`** video takes in `#pip-modal`, switch 4 metrics (`LRT`, `LRT + Variation`, `Mean`, `Max`), optionally enable **Amortize partial cyclic (`#chk-yam-piece-basis`)** (off by default for One-Piece Flow; divides partial cyclic ops by produced pieces derived from `batchSize`, with `N (pcs)` listed per op in Future State), toggle off-cycle and Off-Station support column.
  - **Mixed-Model Product Variants (`#variants-panel`)**: Add product variants with mix % and per-operation multipliers (`0` = absent, `1.4` = +40%) plus **Weighted Mix / Peak / Individual Variant** view and min–max whiskers.
  - **REBA Ergonomic Overlay & Quick Posture Scoring (`#table-ergo-ops`)**: Enable **REBA Ergonomics** to color Yamazumi bars by REBA score, apply 1-click posture presets (*Neutral*, *Light reach*, *Heavy bend*, *Critical lift*), fine-tune all **9 REBA joint factors**, or create `+ PDCA Ergo` actions.
  - Switch to **Kaizen Future State**: drag segments, toggle `Fixed` / `Pin` monument anchors per operation, click **Auto-balance (RPW + PERT)** (respecting monuments, PERT order, and preserving existing **Water Spider `ws-*`** delegations), click **Add Water Spider**, split tasks (`+ PDCA`), parallelize stations (`×2..×4` + `+ PDCA`), or generate **1 → N Shojinka Staffing Scenarios**.
- **SMED Analysis (`#view-smed`)**: Analyze measured Video/Live changeover tasks alongside estimates (**`Measured (n=…)` vs `Estimate`**, with multi-clip `▶` inspection on measured tasks), load the **4-Step Template**, apply **Internal (IED) → External (OED)**, assign parallel **Crew 1..4** Pit-Crew lanes, simulate streamlining `−%`, or click **Apply EPEI**. Every action automatically links into **`3. PDCA`**, where 100% of time & financial gains are consolidated (**View All Gains & ROI in 3. PDCA →**).
- **Spaghetti Diagram (`#view-spaghetti`)**: Flow map driven directly by `1. Mesure → Shopfloor Layout` (with **Edit Layout in 1. Mesure →**). Compare **octile A\*** vs **Straight line**, **Aggregated** vs **Classic spaghetti**, frequency-weighted off-cycle trips (weighted by branch `flowShare` and rework), realistic walking seconds (`distance / walkingSpeedMps`), and push corridor reductions via `+ PDCA`. In **Simulation Mode**, drag/resize blocks or remove obstacles (`kaizen.layoutBlocks`, showing faint dashed measured baseline ghosts), apply Yamazumi moves / Water Spider / Muda elimination, and simulate corridor walking PDCAs without altering measured geometry.
- **Mini-VSM & WIP (`#view-vsm`)**: Switch cleanly between **Current** and **Simulation** right in the Value Stream header (`Current | Simulation` alongside `Layout: Multi-lignes | 1 ligne` for linear flows, or automatic **Converging PERT × Stations swimlanes** with **`⑂ OU (÷)`**, **`⑂ ET (+ Kitting)`**, and **`🔄 CONWIP`** badges, and `Pace`). Process boxes follow Yamazumi Simulation moves/splits, active scenario or Fixed Sim Takt, `kaizen.simSteps`, steady-state masked machine absorption, and dynamic splitting at active buffers, with **Critical-Path Lead Time (branch-weighted Little's Law) & PCE** when branches converge. In **Simulation Mode**, editing any measured buffer's name, placement (`After operation`), `Min / Avg / Max`, `Capacity`, or `Transfer batch`—or removing it virtually (`Removed in Sim`) or inserting new **Sim Buffers** via **`＋ Sim Buffer`** or the inter-box **`＋`** button on the SVG diagram (automatically stripped from PNG exports)—leaves Current `project.buffers` 100% untouched (showing `Meas:` hints and 1-click **`↺ Restore`**) while propagating immediately to VSM box-cutting, **PERT decoupling**, **SWCT waiting gaps**, **What-If (`WIP ÷ 2` / `One-Piece Flow`)** across all active buffers, and `+ PDCA` cards on modified, added, or removed buffers (`vsmEffect`).
- **Takt & Capacity**: Direct or demand-calculated Takt, net shift time & OEE, universal effective bottleneck with cause label, per-shift Yamazumi scenario modulation across **1×8 to 5×8**, and 1-click capacity-gap `+ PDCA` triggers.

---

## 4. Pillar 3 · PDCA — Master ROI Portfolio Hub, Standard Work & Exports (3 Views)

- **PDCA & Kaizen ROI Hub (`#view-pdca`)**: **Single consolidated master ledger** connecting all improvement cards across `Mudas`, `Yamazumi`, `PERT`, `SMED`, `Spaghetti`, `Mini-VSM`, `Ergonomics`, `Capacity`, and `General` (displaying linked `(Muda + Note)` frequency & impact summaries with direct `▶` clip inspection).
  - Toggle **Sim** on any action to evaluate live what-if combinations, click **↗ Open module** to jump back to its source view, edit `Plan / Do / Check / Act`, owner, due date, target savings (`s` or `%`), and CapEx cost, inspect per-card marginal ROI, source-module rollups, and holistic total Annual Savings + CapEx Payback (months) with zero double counting, or click **Compare T0 vs T1 / Realization →**.
- **Standard Work & SOP (TWI / SWS)**:
  - Choose a specific recorded take (`takeCode` selector) to capture an operation snapshot straight from `#view-sop` (offscreen video frame seek, live mounted stage, or automated shop-floor station diagram), open `#pip-modal` clips directly from any SOP card, or **Upload photo**.
  - Protect operator privacy with 1-click **Blur zone** or interactive **Drag Blur** rectangle (`14×14 px` irreversible mosaic), place numbered **+ Callout** pins on key inspection spots, log **Document Governance** (`Author`, `Reviewer`, `Version`, `Draft / Reviewed / Approved`, `Effective Date` in `#sop-governance`), filter by Station or Operator, link `+ PDCA`, or switch to the printable **Standardized Work Sheet (SWS)**.
- **Measured ↔ Simulation Migration & Embedded Archives (`T0 → T1 → T2`)**: In Simulation mode, `#sim-banner` provides **`Transformer la ligne ▾`** (CONWIP pallets, `×N` / `Bi-Face` / `Retouche %`, `+ Étape virtuelle`) and **`✓ Valider en T1`**, which archives `T0` in `project.archives`, materializes simulated changes, marks unchanged operations `Hérité T0` (auto-purged with Undo on the 1st fresh T1 take), and transitions linked PDCA cards to `Check`. You can also hand over individual `Sim Steps` in 1 click via **`Passer en réel`** (`simFallbackSec` while `n = 0`) and consult any archive via **Read-only Archive Preview** (`#btn-topbar-archives`).
- **Compare & Exports (T0 vs T1)**: Select an **Embedded Archive (`#sel-compare-archive`)**, another local study, or upload a `.ticktakt.json` / `.timestudy.json` (or click **Measured T0 vs Active Sim**) to inspect **8 KPI deltas** (including **SMED downtime / setup**) and per-operation realization %, export a **12-Sheet Excel Workbook (`.xlsx`)** (including `Take Code` on observations/actions and the `Linked Muda Causes` table in `Muda Pareto`), backup `.ticktakt.json`, export 2× PNG charts, switch between Paper Stone Light and Deep Sumi Dark themes in Settings, or print A3 landscape PDF (**Print / PDF A3**).

---

> Documentation licensed under [`CC BY-NC-SA 4.0`](LICENSE) · Software source code under [`PolyForm Shield License 1.0.0`](../LICENSE) — © 2026 Simon Guimas.
