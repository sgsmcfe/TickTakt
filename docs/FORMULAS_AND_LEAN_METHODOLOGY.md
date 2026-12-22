# Formulas & Lean Methodology

This document specifies every mathematical formula and deterministic rule implemented in `src/engine/` so Lean engineers can audit and verify every KPI produced by TimeStudy (`v1.2.0`).

---

## 1. Units, Observation Normalization & Basic MOST (`timeFormat.ts`, `statistics.ts`)

- **Internal representation**: All computations run in exact IEEE-754 floating-point **seconds**.
- **Display conversions**:
  - Centiminutes (BTE): `1 cmin = 0.6 s` ($\text{cmin} = t / 0.6$, $100\ \text{cmin} = 1\ \text{min}$).
  - Time Measurement Units (MTM/MOST): `1 TMU = 0.036 s` ($\text{TMU} = t / 0.036$, $100\,000\ \text{TMU} = 1\ \text{h}$).
- **Basic MOST parser (`parseBasicMost`)**: Parses sequences of letter+integer tokens (`A, B, G, M, X, I, P, T, W, K, F, S, U` + index, case- and whitespace-insensitive, supporting repeat multipliers `(…)*k` and `X2*k`; token count $\ge 1$) and converts:
  $$\text{TMU} = 10 \times \sum_{k} (\text{index}_k \cdot \text{mult}_k), \qquad t_{\text{sec}} = \text{TMU} \times 0.036$$
- **Valid observation & unit time**: For a valid, non-excluded observation with $0 \le t_{\text{start}} \le t_{\text{end}}$ and batch size $B = \max(1, \text{round}(\text{batchSize}))$:
  $$\text{rawSec} = \max(0, t_{\text{end}} - t_{\text{start}}), \qquad u = \frac{\text{rawSec}}{B}$$
- **Non-contiguous / interrupted segments (`collapseSegments`)**: Observations sharing the same `(operationId, segmentGroupId)` are merged into a single logical occurrence before statistical aggregation:
  $$D_{\text{logical}} = \sum_{k \in \text{group}} \text{rawSec}_k, \qquad u_{\text{logical}} = \frac{D_{\text{logical}}}{\max(1, B)}$$
  Explicit Muda durations (`mudaDurations[tagId]`) are summed per tag and capped by each segment's `rawSec`.
- **Piece-based measurement count & automatic study-piece amortization (`amortizeByStudyPieces`)**:
  - Every logical cyclic observation $i$ covers $B_i$ produced pieces; the operation's measured sample count in pieces is $N_{\text{pcs}} = \sum_i B_i$ (`op.n = op.pieceCount`, stored alongside raw segment count `obsCount`).
  - Automatic produced pieces per video/session $v$ equals the maximum pieces recorded by any cyclic operation on $v$:
    $$P_v = \max_{\text{cyclic } op} \sum_{i \in (op, v)} B_i, \qquad P_{\text{study}} = \sum_v P_v, \qquad P_{\text{ref}}(op) = \sum_{v \in \text{videos}(op)} P_v$$
  - By default (`methodology.amortizeByStudyPieces === false`, recommended for One-Piece Flow), cyclic operations keep $r_{\text{occ}}(op) = 1$ (each observation is already divided by its own `batchSize`). When the user explicitly enables `methodology.amortizeByStudyPieces === true` and no `manualLrtOverrideSec` or Basic MOST ($n = 0$) fallback applies, each operation is scaled by its occurrence ratio across the filmed/captured pieces:
    $$r_{\text{occ}}(op) = \frac{N_{\text{pcs}}(op)}{P_{\text{ref}}(op)}$$
    Multiplying `unitSec`, `lrt`, `mean`, `median`, `min`, `max`, `std`, and `meanExcess` by $r_{\text{occ}}$ yields exact study-piece amortization $\text{mean}(op) = \frac{\sum_i \text{rawSec}_i}{P_{\text{ref}}(op)}$ (for example, $2 \times 20\text{ s}$ observed during a $10$-piece video gives $4.0\text{ s/pc}$ in both Time Study and Yamazumi). ILO/Student `requiredN`, Tukey/Grubbs outlier tests, and Muda Pareto losses (`delta` in raw units) continue to evaluate on raw per-execution unit times (`rawUnitSec`).
- **Immutable Multi-Video Take Anchors (`assignMissingTakeAnchors`, `allocateTakeAnchor`)**:
  - Every observation receives a strictly monotonic integer sequence `takeSeq >= 1` (`nextTakeSeq` is never decremented or reused when observations are deleted) and a video-prefixed code `takeCode = formatTakeCode(videoAnchorPrefix(video, idx), takeSeq)` (e.g. `AssemblyLi_12-T0014`, preserving trailing digits so >10 video studies remain collision-free).
  - Timestamp updates, shifts, splits (parent retains original anchor; child allocates next `takeSeq`), and `sanitizeProject()` preserve all existing anchors, `kaizenNote`, `mudaTagIds`, `mudaDurations`, and per-tag `mudaNotes`.

---

## 2. Lowest Repeatable Time (LRT), Reference Basis, Rating & PFD (`statistics.ts`)

### 2.1 Lowest Repeatable Time (`computeLrt`)
Given sorted valid unit times $u_{(1)} \le u_{(2)} \le \dots \le u_{(n)}$, tolerance parameters $(\tau_{\%}, \tau_s)$, and minimum repeats $k = \max(1, \lfloor \text{minRepeats} \rfloor)$:

1. For each candidate anchor $a = u_{(i)}$ ($i = 1, \dots, n$), define the adaptive tolerance window:
   $$\Delta(a) = \max\!\left(\tau_s,\; a \cdot \frac{\tau_{\%}}{100}\right)$$
2. Count samples inside $[a,\; a + \Delta(a) + \varepsilon]$. The smallest $a$ whose cluster size reaches $\ge k$ is the **LRT** (`lowRepeatability = false`).
   An observation $i$ is flagged **`inLrtCluster = true`** when no manual override or Basic MOST fallback holds and $a - \varepsilon \le u_i \le a + \Delta(a) + \varepsilon$ (driving the `★ Cluster LRT` filter and 4-up `Grid 2×2` multi-clip replay in `#pip-modal`).
3. **Fallbacks** when no cluster reaches $k$ (`lowRepeatability = true`):
   - $n \ge 2 \implies u_{(2)}$ (second smallest sample, guarding against a single mis-click fast outlier)
   - $n = 1 \implies u_{(1)}$
   - $n = 0 \implies 0$
4. **Manual & Basic MOST fallback / override**:
   - When `operation.manualLrtOverrideSec >= 0`, it overrides the computed LRT (`manualOverride = true`, `lowRepeatability = false`).
   - Otherwise, when $n = 0$ observations exist and `operation.mostCode` parses to a valid positive sequence ($t_{\text{MOST}} > 0$), $\text{LRT} = t_{\text{MOST}}$ (`manualOverride = true`, `lowRepeatability = false`).
   - Whenever $n = 0$ and $\text{LRT} > 0$, `mean = median = min = max = LRT` so all 4 reference bases (`lrt`, `mean`, `median`, `min`) seamlessly evaluate planned or MOST-modeled operations.

### 2.2 Reference Time Basis, Performance Rating & PFD Allowances (`standardizeManualSec`, `referenceBaseSec`)
For each cyclic operation, the raw base time $T_{\text{ref}}$ follows `methodology.referenceBasis` (`lrt` default, `mean`, `median`, or `min`):
- **Effective Rating & PFD** (per-operation override takes precedence over project global setting):
  - For **manual operations** (`VA`, `NNVA`, `MUDA`, and `off_cycle`):
    $$T_{\text{std}} = T_{\text{ref}} \times \max\!\left(0.1, \frac{\text{Rating}\%}{100}\right) \times \left(1 + \max\!\left(0, \frac{\text{PFD}\%}{100}\right)\right)$$
  - For **`MACHINE` operations**: $T_{\text{std}} = T_{\text{ref}}$ (Rating and PFD allowances are **never** applied to automated machine cycles).

---

## 3. Variation, Sample Adequacy, Outliers & Muda Conservation (`statistics.ts`)

### 3.1 Sample Adequacy (`computeSampleAdequacy`)
For $n$ valid unit times with mean $\bar{u}$, sample standard deviation $s$ (denominator $n - 1$), confidence level $C \in \{90\%, 95\%, 99\%\}$, two-tailed Student quantile $t_{\alpha/2,\ \nu}$ ($\nu = n - 1$), and target relative precision $e = \text{clamp}(\text{targetPrecisionPct}, 0.5, 50) / 100$:
- If $n < 2$: `requiredN = 5`, `achievedErrorPct = 0`, `sampleSufficient = false`.
- If $n \ge 2$ and ($\bar{u} \le \varepsilon$ or $s \le \varepsilon$): `requiredN = 2`, `achievedErrorPct = 0`, `sampleSufficient = true`.
- Otherwise:
  $$N_{\text{req}} = \text{clamp}\!\left(\left\lceil \left(\frac{t_{\alpha/2,\ n-1} \cdot s}{e \cdot \bar{u}}\right)^2 - 10^{-9} \right\rceil,\; 2,\; 10\,000\right), \qquad \varepsilon_{\text{achieved}}\% = \frac{t_{\alpha/2,\ n-1} \cdot s}{\bar{u}\sqrt{n}} \times 100$$
  `sampleSufficient` is `true` iff $n \ge N_{\text{req}}$.

### 3.2 Statistical Outlier Detection (`detectOutlierIndices`)
Evaluated when $n \ge 4$. An observation index $i$ is flagged as a statistical outlier (`ObsStat.outlier = true`) if either criterion holds:
- **Tukey IQR Fence** ($\text{IQR} = Q_3 - Q_1 > \varepsilon$):
  $$u_i < Q_1 - 1.5\cdot\text{IQR} - \varepsilon \quad \text{or} \quad u_i > Q_3 + 1.5\cdot\text{IQR} + \varepsilon$$
- **Two-Sided Grubbs Test** ($\alpha = 0.05$, $s > \varepsilon$):
  $$\frac{|u_i - \bar{u}|}{s} > G_{\text{crit}}(n)$$

### 3.3 Unexplained Spikes & Exact Muda Pareto Conservation
For each logical cyclic observation $i$ with excess $\delta_i = \max(0, u_i - \text{LRT})$:
- **Unexplained spike**: Flagged when $i$ has **no Muda tag**, $u_i > \text{LRT}\cdot(1 + \theta_{\%}/100) + \varepsilon$, and $\delta_i > \varepsilon$.
- **Attribution**: Explicit `mudaDurations[tagId] / B` values are allocated first; any remaining excess $\delta_{\text{rem},i} = \max(0, \delta_i - \sum_k d_{i,k}/B)$ is split evenly across untimed Muda tags on $i$, or else credited to **Unexplained Variation**.
- **Conservation invariant**:
  $$\sum_{r \in \text{Pareto}} \text{lostSec}_r = \text{totalLostSec} = \sum_{i} \delta_i$$

### 3.4 Grouped `(Muda Tag + Cause Note)` Analytics & Dynamic `muda_note` PDCA (`MudaNoteGroup`, `yamazumi.ts`, `pdca.ts`)
- **Per-tag cause isolation & grouping key**: Each observation resolves its cause note per tag via `resolveObsMudaNote(obs, tagId)` (`obs.mudaNotes[tagId]?.trim()` if set, else `obs.kaizenNote.trim()`). Declared presets (`getDeclaredMudaPresets`) and statistical groups (`analysis.mudaGroups`) deduplicate strictly by `(mudaTagId, note.trim().toLowerCase())` — **never** splitting identical root causes by individual duration — so any previously declared Muda + Note can be linked/unlinked in 1 click.
- **Group frequency & severity metrics**: Across $k$ linked occurrences on reference study pieces $P_{\text{ref}}$ with raw contribution $d_j$ per occurrence ($j = 1 \dots k$):
  $$\text{TotalLost} = \sum_{j=1}^{k} d_j, \qquad \bar{d}_{\text{occ}} = \frac{\text{TotalLost}}{k}, \qquad \text{Freq}\% = \frac{k}{\max(1, P_{\text{ref}})} \times 100, \qquad \text{Impact}_{\text{pc}} = \sum_{op} (\text{embedded}_{op} + \text{spike}_{op})$$
- **Unified multi-occurrence PDCA elimination (`simLink.kind === 'muda_note'`)**: With effectiveness factor $f = \text{clamp}(\text{pct}/100, 0, 1)$ (or $\text{clamp}(v / \text{Impact}_{\text{pc}}, 0, 1)$ in seconds mode), 1 linked PDCA card dynamically removes $f \cdot \text{paretoLostSec}$ in `computeSimulatedPareto`, deducts embedded base (`lrt`/`mean`/`max`/`lrt_var`) and spike excess (`lrt_var`/`mean`/`max`, preserving clean VA `lrt`) per affected operation in `computeOpKaizen` / `computeYamazumi`, and feeds `computeEliminatedSpikeSecPerPc` in `evaluatePdcaPortfolio` so adding or removing linked takes updates portfolio labor savings live.

---

## 4. Off-Cycle Amortization (`offCycleUnitSec`)

Raw off-cycle duration $D$ uses `frequencyConfig.manualDurationSec` when $> 0$, otherwise the LRT of timed observations (with `minRepeats` capped at 2), `manualLrtOverrideSec` if defined, or valid Basic MOST duration (`parseBasicMost(op.mostCode).sec`) when $D \le 0$.

| Frequency Mode | Occurrences / Piece ($f$) | Amortized Time / Piece ($D \cdot f$) |
|---|---|---|
| `every_x_pieces` | $1 / \max(1, X)$ | $D / \max(1, X)$ |
| `per_changeover` | $1 / \max(1, X_{\text{lot}})$ | $D / \max(1, X_{\text{lot}})$ |
| `per_time_interval` | $\text{Takt} / \max(1, T_{\text{interval}})$ | $D \cdot \text{Takt} / \max(1, T_{\text{interval}})$ |

---

## 5. Yamazumi, Kaizen Simulation, Mixed-Model & Constraint-Aware RPW (`yamazumi.ts`)

### 5.1 Core Line-Balance KPIs
- **Primary bar**: Mode of non-excluded observations' `operatorId` or `stationId` (fallback: operation default).
- **Off-Station column**: In Station view, off-cycle tasks appear in `Off-Station / Line Support` (`kind = 'support'`), excluded from Bottleneck and LBE.
- For the set $\mathcal{C}$ of non-support bars with $\text{total}_b > 0$:
  $$\text{Bottleneck} = \max_{b \in \mathcal{C}} \text{total}_b, \qquad \text{LBE}\% = \min\!\left(100,\; \frac{\sum_{b \in \mathcal{C}} \text{total}_b}{|\mathcal{C}| \cdot \text{Bottleneck}} \times 100\right)$$
  $$\text{Headcount}_{\text{raw}} = \frac{\sum_{\text{all } b} \text{manual}_b}{\text{Takt}}, \qquad \text{Headcount} = \max\!\left(0,\; \lceil \text{Headcount}_{\text{raw}} - 10^{-9} \rceil\right)$$

### 5.2 Kaizen Future-State Simulation Rules
- **Lean Muda-Only `%` Reduction (`computeOpKaizen`)**: For `VA` operations, `reductionPct[op]` and `mudaReductionPct[tag]` reduce **only variation/Muda** (`afterVariation`); base VA time changes only via explicit `targetTime` or a direct PDCA action. For `NNVA`, `MUDA`, and `off_cycle`, `%` reductions scale the full non-VA duration. `MACHINE` ignores `%` Muda reductions.
- **2-Task Splits (`KaizenSplit`)**: Splits an operation into two named parts with $(1 - f_2)$ on the primary bar and $f_2 \in [1\%, 99\%]$ moved to `targetBar`.
- **Masked Time (`maskedByMachineOpId`)**: In Station view, masked manual work runs inside the parent `MACHINE` duration $T_M$; station load equals $\max(T_M, \sum T_{\text{masked}})$. Operator view retains full manual workload.
- **Parallel Stations (`stationParallel[stationId] = N`)**: Effective per-piece time divides by $N \in \{1..4\}$ consistently across Yamazumi, Shojinka, SWCT Gantt, PERT, VSM, and Capacity.
- **Shared Baton Zones & Shojinka DP (`balanceSequence`)**: Exact $O(k \cdot n^2)$ Painter's Partition DP over PERT-sorted operations builds optimal `1 → N` operator staffing scenarios; `autoBalanceSharedZones` routes shared-station tasks in PERT topological order without violating non-buffered dependencies.

### 5.3 Mixed-Model Product Variants & Constraint-Aware RPW (`autoBalanceRpw`)
- **Mixed-Model multipliers**: Given variants $v \in V$ with shares `mixPct` and operation multipliers $\mu_{v,op} \ge 0$:
  - `weighted`: $\mu_{op} = \frac{\sum_v \text{mix}_v \cdot \mu_{v,op}}{\sum_v \text{mix}_v}$
  - `peak`: $\mu_{op} = \max_v \mu_{v,op}$
  - Individual variant $v^*$: $\mu_{op} = \mu_{v^*,op}$
  - Each bar reports `variantMinTotal` and `variantMaxTotal` across $V$ (rendered as min–max whiskers).
- **RPW + PERT Balancer (`autoBalanceRpw`)**: Ranks ready tasks in Kahn topological order by Ranked Positional Weight $W_{\text{RPW}}(u) = d(u) + \sum_{w \in \text{Succ}(u)} d(w)$, anchors `fixedStation` monuments to their native bar, enforces predecessor lower bounds $\max_{p \in \text{Pred}(u)} \text{bar}(p)$ and downstream fixed-monument upper bounds, places each task on the earliest feasible bar under Takt (or minimum-loaded feasible bar), and preserves existing **Water Spider (`ws-*`)** / virtual-bar delegations on off-cycle tasks.

---

### 5.x Steady-state (2nd piece+) parallel machine masking (`resolveOpMasking`, `computeYamazumi`)
Applied in both Station and Operator views (Measured & Future; in Operator view, machines with masked ops are shown automatically while other operators are unchanged). All cyclic manual operations masked behind machine $m$ on the same bar — whether sequenced before $m$ (piece $n+1$) or after $m$ (piece $n$) — share the same machine window $M$:
- For each masked op $i$ with ratio $r_i = 1/K_i$ (or `maskedFrequencyRatio`, or Kaizen `maskedOverrides` in simulation): $\text{parallelAsk}_i = \text{base}_i \cdot r_i$, $\text{seq}_i = \text{base}_i \cdot (1 - r_i)$.
- Window absorption: $\text{maskedPart}_i = \min(\text{parallelAsk}_i, \max(0, M - \text{used}))$, $\text{overflow}_i = \text{parallelAsk}_i - \text{maskedPart}_i$ (stacked immediately above the machine segment).
- Operator machine wait: $\text{machineWait} = \max(0, M - \sum \text{parallelAsk}_i)$, rendered as a gray segment inside the machine height and counted in cycle time.
- Bar cycle time: $\text{Total} = \text{nonMaskedManual} + \sum \text{seq}_i + \max(M, \sum \text{parallelAsk}_i) + \text{offCycle} + \text{variation}$.
- Bar manual work content: $\text{Manual} = \text{va} + \text{nnva} + \text{muda} + \text{offCycle} + \text{maskedManual}$. Observations flagged `maskedOnce` are excluded from operator busy time in the observed Gantt.


## 6. PERT / CPM Network & Dual Gantt / SWCT (`pert.ts`, `gantt.ts`)

- **PERT/CPM**: Kahn topological sort over `predecessorIds` (cycle prevention via `wouldCreateCycle`):
  $$\text{ES}(v) = \max_{u \in \text{Pred}_{\text{active}}(v)} \text{EF}(u), \qquad \text{EF}(v) = \text{ES}(v) + d(v)$$
  $$\text{LF}(u) = \min_{v \in \text{Succ}_{\text{active}}(u)} \text{LS}(v), \qquad \text{LS}(u) = \text{LF}(u) - d(u), \qquad \text{Slack}(v) = \text{LS}(v) - \text{ES}(v)$$
  A node is **critical** when $\text{Slack}(v) \le 10^{-4}\ \text{s}$. `isDecoupledByBuffer` resolves effective buffers via `resolveEffectiveBuffers(project, future)` (`src/engine/buffers.ts`): in **Simulation Mode (`future: true`)**, new `simBuffers` or positive simulated WIP decouple edges while Simulation removals (`null`) or `0`-WIP overrides re-enable blocking without altering Measured baseline. Precedence edits in Simulation are isolated in `kaizen.simPredecessors` (`effectivePredecessors`, propagating to `computePert`, `checkPrecedenceViolations`, and `standardGantt` without mutating `project.operations`), and `computePert(..., { future: true })` applies the weighted Mixed-Model variant multiplier.
- **Observed Gantt**: Greedy sub-lane packing (`packRows`), merged non-machine busy union (`mergedBusy`).
- **Standard Cycle (SWCT)**: Pre-indexes `MACHINE` windows and steady-state masked tasks (pre- or post-machine) in Pass 1, then schedules cyclic operations in PERT topological order in Pass 2 (`splits`, view-scoped `moves`, `simSteps`, `variants`, `stationParallel`). Masked manual tasks run sequentially inside their `MACHINE` window with zero overlap against unmasked manual tasks, and explicit waiting gaps (`Wait`, summed in `totalWaitSec`) are inserted whenever a non-buffered predecessor ends after the current lane clock.

---

## 7. Spaghetti Diagram & A\* Routing (`spaghetti.ts`)

- Grid cell size: $0.25\text{ m}$ (`metric_25cm`) or $0.3048\text{ m}$ (`imperial_1ft`).
- Each block defines an external/center `accessCell` along its `accessSide`.
- **8-directional A\* (`astar`)**: Uses octile heuristic $h(p, g) = \max(\Delta x, \Delta y) + (\sqrt{2} - 1)\min(\Delta x, \Delta y)$ (orthogonal step $= 1$, diagonal step $= \sqrt{2}$, strict **no corner-cutting** across occupied corners). Falls back to flagged Euclidean straight line (`blocked = true`) when sealed.
- **Walking time**: $t_{\text{walk/pc}} = \text{totalPerPiece} / v_{\text{walk}}$ (`walkingSpeedMps`, default $1.2\ \text{m/s}$).
- **Simulation Mode (`future: true`)**: Evaluates `kaizen.layoutBlocks` (if defined) instead of measured `layout.blocks`, applies Yamazumi `moves` (including Water Spider / Staffing Scenarios) and eliminated operations (`eliminateMuda` / `afterSec <= 0`), and deducts enabled walking PDCA corridor reductions (`simLink.refId` corridor-scoped or unlinked, skipping `refId = 'layout-sim'` when `layoutBlocks` is active to prevent double counting), clamped $\ge 0$ and never mutating baseline geometry.

---

## 8. Mini-VSM & Little's Law (`vsm.ts`, `buffers.ts`)

- Groups consecutive cyclic operations sharing `(station, operator)`, dynamically cut at every active buffer's `afterOperationId` (and placing convergent `fromStationId -> toStationId` buffers even across non-adjacent parallel branches); in **Simulation Mode (`future: true`)**, incorporates `kaizen.simSteps`, `kaizen.moves`, `splits`, `stationParallel`, `kaizen.simTaktSec` / active scenario `taktSeconds`, and **steady-state masked machine absorption** ($\sum \text{maskedPart}_i \le \text{machine}_m$ within each process box so `box.total` never double-counts parallel work while preserving `vaSec <= processSec`).
- **100 % Isolated Simulation Buffers (`resolveEffectiveBuffers`)**: In Simulation, measured buffers (`project.buffers`) are never mutated — `kaizen.vsmBufferOverrides[id]` stores non-destructive partial patches (name, placement `afterOperationId`, `wipMin`, `wipAvg`, `wipMax`, `maxCapacity`, `transferBatchSize`) or `null` for virtual removal (restorable in 1 click), alongside `kaizen.vsmWipOverrides[id]`, `kaizen.simBuffers` (new simulation buffers), and active PDCA `vsmEffect.targetWipAvg` ($\min(\text{wipAvg}, \text{targetWipAvg})$, targeting either measured or Sim buffers). What-If actions (`applySimVsmHalfWip`, `applySimVsmOnePiece`) apply uniformly across all non-removed measured buffers and `simBuffers`.
- **PERT × Stations Contraction & Converging Branches**: When cyclic operations define PERT predecessors (`effectivePredecessors`), precedences are contracted onto distinct VSM boxes (`box(pred) → box(op)` with cycle guard and transitive reduction), keeping internal parallel ops inside the same station box while rendering converging feeder branches (`hasBranches = true`) in swimlanes. Placed buffers attach to their exact downstream branch (`afterBoxIndex → toBoxIndex`).
- With pace $P \in \{\text{Takt}, \text{Bottleneck}\}$ and effective buffer WIP $\text{WIP}^{\text{eff}}_j$:
  $$\text{waitSec}_j = \text{WIP}^{\text{eff}}_j \times P, \qquad \text{LeadTime} = \max_{\text{chemin } \pi} \left(\sum_{b \in \pi} b.\text{total} + \sum_{j \in \pi} \text{waitSec}_j\right)$$
  $$\text{PCE\%} = \min\!\left(100,\; \frac{\text{VA}_{\pi^*}}{\text{LeadTime}} \times 100\right)$$
  (For linear flows with 1 branch, the critical path $\pi^*$ equals the entire line; `totalProcessSec` always reports the sum of all boxes.)

---

## 9. Takt & Multi-Shift Capacity (`capacity.ts`)

- $\text{netShiftSec} = 60 \cdot \max(0, \text{shiftGrossMin} - \text{plannedBreaksMin})$, $\text{OEE} = \text{clamp}(\text{oeePct}, 0, 100) / 100$.
- **Calculated Takt**: $\text{Takt} = \text{netShiftSec} / (\text{demandPerWeek} / S_{\text{active}})$. In **Direct Takt** mode, editing Takt (or shift/regime settings) synchronizes the displayed implied customer demand via `impliedDemandForPeriod`: $\text{demandPerShift} = \text{netShiftSec} / \text{Takt}$.
- **Shift-regime output** at bottleneck cycle $C > 0$ ($S$ shifts/week, $W$ weeks/year):
  $$\text{perShiftNet} = \frac{\text{netShiftSec}}{C} \times \text{OEE}, \qquad \text{weeklyNet} = \text{perShiftNet} \times S, \qquad \text{Util\%} = \frac{\text{demandPerWeek}}{\text{weeklyNet}} \times 100$$
- **Shift-modulated capacity (`computeShiftModulatedCapacity`)**: Sums per-shift scenario outputs $\sum_{k=1}^{D_{\text{shifts}}} \frac{\text{netShiftSec}}{C_k} \cdot \text{OEE}$ across distinct daily shifts (`1..S_day`) before scaling to weekly/annual output.

---

## 10. SMED 4-Stage Pit-Crew & Master PDCA ROI Engine (`smed.ts`, `pdca.ts`)

### 10.1 SMED 4-Stage Engine (`computeSmed`)
For changeover operations (`scope === 'off_cycle'` with `mode === 'per_changeover'` or `smedType` defined):
1. Sequential baseline total: $T_{\text{seq}} = \sum_i d_i^{\text{before}}$.
2. In Future State, baseline `op.smedType` and `op.smedCrewIndex` remain untouched while enabled PDCA cards (`act.smedEffect` = `'externalize' | 'parallelize' | 'streamline'`) switch tasks to External (`OED`, $T_{\text{ext}} = \sum_{i \in \text{OED}} d_i^{\text{after}}$) or pack Internal (`IED`) tasks sequentially across crew lanes $k \in \{1 \dots K\}$:
   $$T_{\text{IED}}^{\text{before}} = \max_{k} \sum_{i \in \text{IED}_k^{\text{base}}} d_i^{\text{before}}, \qquad T_{\text{IED}}^{\text{after}} = \max_{k} \sum_{i \in \text{IED}_k^{\text{future}}} d_i^{\text{after}}$$
3. Downtime saved & proportional **EPEI lot size** (`lotSizeBefore` = max `piecesInterval`, default `100`):
   $$\Delta T_{\text{SMED}} = \max\!\left(0,\; T_{\text{seq}} - T_{\text{IED}}^{\text{after}}\right), \qquad Q_{\text{after}} = \max\!\left(1,\; \text{round}\!\left(Q_{\text{before}} \cdot \frac{T_{\text{IED}}^{\text{after}}}{T_{\text{seq}}}\right)\right)$$

### 10.2 Marginal PDCA Action Impact & Consolidated Portfolio ROI (`pdca.ts`)
To keep `3. PDCA` as the single master source of ROI across all modules (`muda`, `yamazumi`, `pert`, `smed`, `spaghetti`, `vsm`, `ergo`, `capacity`, `general`) with **zero double counting**:
- **Marginal card impact (`evaluatePdcaAction`)**: Evaluates the exact counterfactual difference between portfolio states *with* action $a$ enabled vs *without* action $a$ ($\Delta C_a = \max(0, M^{-a} - M^{+a})$, $\Delta \text{SMED}_a$, $\Delta \text{BN}_a$, $\Delta \text{Lead}_a$, $\Delta \text{WIP}_a$).
- **Holistic consolidated portfolio (`evaluatePdcaPortfolio`)**: With annual demand $D_{\text{annual}} = \text{demandPerWeek} \times W$, hourly labor rate $R_{\text{labor}}$, machine downtime rate $R_{\text{downtime}}$, and $F_{\text{co}}$ changeovers/week:
  $$\text{LaborSavings/yr} = \frac{\max(0, M_{\text{before}} - M_{\text{after}}) \cdot D_{\text{annual}}}{3600} \cdot R_{\text{labor}}, \qquad \text{SmedSavings/yr} = \frac{\Delta T_{\text{SMED}} \cdot F_{\text{co}} \cdot W}{3600} \cdot R_{\text{downtime}}$$
  $$\text{TotalAnnualSavings} = \text{LaborSavings/yr} + \text{SmedSavings/yr}, \qquad \text{TotalCapEx} = \sum_{a \in \text{PDCA}_{\text{enabled}}} \max(0, \text{capexCost}_a)$$
  $$\text{NetFirstYearBenefit} = \text{TotalAnnualSavings} - \text{TotalCapEx}, \qquad \text{Payback (mo)} = \frac{\text{TotalCapEx}}{\text{TotalAnnualSavings}} \times 12$$

---

## 11. Ergonomics REBA / RULA & Yamazumi Exposure (`ergonomics.ts`)

- **REBA (1..15, `computeReba`)**: Exact Hignett & McAtamney (2000) 3D Table A (`trunk 1..5 × neck 1..3 × legs 1..4` + `force 0..3`), Table B (`upperArm 1..6 × lowerArm 1..2 × wrist 1..3` + `coupling 0..3`), Table C + `activity 0..3`. Levels: `1` negligible, `2–3` low, `4–7` medium, `8–10` high, `11–15` very high.
- **RULA (1..7, `computeRula`)**: Posture + muscle + force Group A (`1..8`) and Group B (`1..7`) scores mapped through RULA Table C.
- **Yamazumi exposure (`computeYamazumiErgo`)**: Computes time-weighted mean REBA $\frac{\sum d_i \cdot \text{REBA}_i}{\sum d_i}$, peak REBA, and high-risk cumulative duration ($\text{REBA} \ge 8$) per bar, flagging `warning = (peakReba >= 8 || timeWeightedReba >= 6)`.

---

## 12. Study Baseline Diff T0 vs T1 (`studyDiff.ts`)

`compareStudies(base, target, opts?)` (with optional `{ baseFuture, targetFuture }` supporting Measured-vs-Simulation and Simulation-vs-Previous-Simulation comparison) matches operations by `id` (fallback: trimmed case-insensitive `name`), compares **8 core KPIs** (Bottleneck cycle, Line balance efficiency, Theoretical headcount, Muda lost vs LRT, Walking per piece, Lead time, Process Cycle Efficiency, SMED downtime / setup) and computes per-operation delta and Kaizen realization:
$$\text{Realization\%} = \min\!\left(200,\; \frac{\max(0, T_0 - T_1)}{\max(0, T_0 - T_{\text{sim}})} \times 100\right)$$
