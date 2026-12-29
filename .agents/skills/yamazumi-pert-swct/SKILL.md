---
name: yamazumi-pert-swct
description: >-
  Modify Yamazumi line balancing, steady-state/occasional machine masking,
  Mixed-Model variants, Ranked Positional Weight (RPW), Water Spider, Shared
  Baton Zones, Shojinka (1..N staffing), PERT/CPM precedence, or SWCT Gantt
  blocking wait. Activate on any Yamazumi, PERT, or SWCT Gantt task.
---

# Yamazumi Line Balancing, Machine Masking, PERT/CPM & SWCT Gantt

## 1. Surgical Line Map (Avoid Reading Whole 63 KB / 47 KB Files)
- **`src/components/phase2/YamazumiView.tsx` (`856` lines — read by slice!)**:
  - `L30–L169`: State, `cur`/`fut` `computeYamazumi` memos, Shojinka & combined PDCA helpers.
  - `L170–L228`: Toolbar (`#chk-yam-offcycle`, `#chk-yam-ergo`, `#chk-yam-piece-basis`, `#sel-variant-mode`, `#badge-yam-machine-wait`), `#chart-yamazumi` (`src/components/phase2/charts.tsx`), KPI deltas.
  - `L230–L282`: Shojinka (`1 -> N`) panel (`#scenarios-panel`, `#btn-gen-scenarios`, `#table-scenarios`).
  - `L284–L408`: Kaizen controls (`#btn-autobalance-rpw`, `#btn-water-spider`, `#parallel-stations-bar`, `#shared-stations-bar` + `#btn-autobalance-shared`, `#yam-pert-violations`, `#btn-yam-combined-pdca`).
  - `L409–L618`: Before/NVA/After table (`#table-kaizen-moves`, `%` NVA-only reduction, 2-task `KaizenSplit`, `setKaizenMaskedOverride`, inline REBA).
  - `L619–L850`: `#pdca-panel`, Mixed-Model `#variants-panel` (`#table-variants`), and `#table-opstats` (4-take `Grid 2x2` LRT PiP launcher).
- **`src/engine/yamazumi.ts` (`970` lines)**:
  - `computeOpKaizen` (`L84`) · `resolveOpMasking` (`L234`) · `computeYamazumi` (`L278`) · `computeSimulatedPareto` (`L575`) · `balanceSequence` (`L607`) · `generateStaffingScenarios` (`L644`) · `autoBalanceSharedZones` (`L696`) · `autoBalanceRpw` (`L764`) · `addWaterSpider` (`L957`).
- **PERT & SWCT Gantt**: `src/engine/pert.ts` (`wouldCreateCycle`, `isDecoupledByBuffer`, `computePert`, `checkPrecedenceViolations`), `src/components/phase2/PertView.tsx`, `src/engine/gantt.ts` (`observedGantt`, `standardGantt`), `src/components/phase2/GanttView.tsx`.

## 2. Critical Cross-Module Invariants
1. **Steady-State (2nd-Piece+) Machine Masking**:
   - Supports full parallel (`maskedByMachineOpId`), one-shot (`maskedOnce`), frequency (`1-in-K`), and sim override (`KaizenMaskedOverride`).
   - **Station View**: masked manual work superimposes over the hatched `#hatch-machine` backdrop; if machine cycle exceeds masked manual work, `machineWait` (`⏳ Attente machine`) fills the gap; overflow stacks above.
   - **Operator View**: manual work remains fully counted in operator workload (the operator is physically working while the machine runs).
2. **Constrained Auto-Balancing (`autoBalanceRpw` & `autoBalanceSharedZones`)**:
   - Must respect PERT topological order (`checkPrecedenceViolations`), keep monument operations (`op.fixedStation`) pinned, and **preserve Water Spider (`ws-*`) off-cycle delegations**.
   - Baton Zones (`Station.sharedOperatorIds`) only redistribute eligible tasks across operators sharing that station without violating PERT edges.
3. **PERT Blocking Wait <-> WIP Buffer Decoupling**:
   - In `standardGantt` (SWCT) and `computePert`, cross-operator/station precedence wait is automatically lifted when `isDecoupledByBuffer(project, predOp, succOp, future)` finds an active WIP buffer (`avg > 0` via `resolveEffectiveBuffers`).
4. **Kaizen `%` Reduction Rule**: Percentage reduction in `computeOpKaizen` applies **strictly to the Muda/NVA portion** (unless explicitly eliminating/splitting the task), never silently shaving pure VA below LRT.
5. **Masked Operation Variation (`LRT+Var`) & Shared-Y Compare**:
   - Partial masking ratio field on `Operation` is `maskedFrequencyRatio` (not `maskedRatio`).
   - In `computeYamazumi`, masked op variation splits proportionally (`effVar * ratio` -> `MachineWindow.maskedVarAsk`, `effVar * (1 - ratio)` + Machine's own variation -> top-of-bar `bar.variation`).
   - Pass 2 allocates `maskedVarAsk` inside the `MACHINE` window after all masked LRT children (`maskedVariationSec`, reducing `machineWaitSec` without inflating bottleneck); any surplus overflows as `{ isVariation: true }` right above that `MACHINE` block (`maskedVariationOverflow`), preserving `b.total === sum(non-masked segments.sec) + b.variation` (`robustness.test.ts`).
   - `YamazumiChart` accepts `maxSec` for shared-Y side-by-side rendering in `CompareVisuals`.

## 3. Fast Targeted Iteration Commands
```bash
npx vitest run src/engine/__tests__/yamazumi_gantt.test.ts src/engine/__tests__/pert.test.ts --reporter=agent --silent=passed-only
UC_FILTER=UC06,UC07 npm run test:e2e:scenarios
```
