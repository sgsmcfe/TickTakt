import type { PdcaAction, PdcaSource, Project } from '../types/domain';
import { analyze, referenceBaseSec } from './statistics';
import { computeOpKaizen, computeSimulatedPareto, computeYamazumi } from './yamazumi';
import { computeSpaghetti } from './spaghetti';
import { computeVsm } from './vsm';
import { computeSmed } from './smed';
import { evaluatePdcaPortfolio } from './pdca';
import { safe } from './timeFormat';

export interface KpiDelta {
  label: string;
  unit: string;
  baseVal: number;
  targetVal: number;
  delta: number;
  deltaPct: number;
  lowerIsBetter: boolean;
  improved: boolean;
}

export interface OpDiffRow {
  operationId: string;
  name: string;
  category: string;
  presence: 'both' | 'base_only' | 'target_only';
  baseSec: number;
  simulatedSec: number;
  actualSec: number;
  deltaSec: number;
  deltaPct: number;
  /** Realization vs simulated Kaizen plan (100% = actual matched simulated gain; 0 if no gain simulated) */
  realizationPct: number;
}

export interface StudyDiffResult {
  baseName: string;
  targetName: string;
  kpis: KpiDelta[];
  ops: OpDiffRow[];
  totalBaseSec: number;
  totalTargetSec: number;
  totalDeltaSec: number;
  totalDeltaPct: number;
}

export type PdcaDiffStatus = 'common' | 'base_only' | 'target_only';

export interface PdcaDiffRow {
  key: string;
  status: PdcaDiffStatus;
  sharedGroupId?: string;
  title: string;
  source: PdcaSource;
  baseAction?: PdcaAction;
  targetAction?: PdcaAction;
  baseSavings: number;
  targetSavings: number;
  combinedSavings: number;
  baseCapex: number;
  targetCapex: number;
  sharedCapex: boolean;
  effectiveCapex: number;
  capexSaved: number;
}

export interface PdcaDiffResult {
  currency: string;
  rows: PdcaDiffRow[];
  commonCount: number;
  baseOnlyCount: number;
  targetOnlyCount: number;
  baseAnnualSavings: number;
  targetAnnualSavings: number;
  combinedAnnualSavings: number;
  rawCombinedCapex: number;
  dedupedCapex: number;
  capexSavedBySharing: number;
  combinedPaybackMonths: number;
}

/**
 * Compare a baseline study (T0) against a follow-up study (T1) — or baseline Measured vs Kaizen Simulation.
 * Matches operations by ID first, then by normalized name, and appends target-only operations.
 */
export function compareStudies(
  base: Project,
  target: Project,
  opts?: { baseFuture?: boolean; targetFuture?: boolean; includeOffCycle?: boolean; showMachine?: boolean },
): StudyDiffResult {
  const a0 = analyze(base);
  const a1 = analyze(target);
  const baseFut = opts?.baseFuture ?? false;
  const tgtFut = opts?.targetFuture ?? target.kaizen.active;
  const includeOffCycle = opts?.includeOffCycle ?? true;
  const showMachine = opts?.showMachine ?? true;
  const y0 = computeYamazumi(base, { view: 'operator', metric: 'lrt', includeOffCycle, showMachine, future: baseFut }, a0);
  const y1 = computeYamazumi(target, { view: 'operator', metric: 'lrt', includeOffCycle, showMachine, future: tgtFut }, a1);
  const sp0 = computeSpaghetti(base, { route: 'astar', includeOffCycle, future: baseFut }, a0);
  const sp1 = computeSpaghetti(target, { route: 'astar', includeOffCycle, future: tgtFut }, a1);
  const v0 = computeVsm(base, base.methodology?.vsmDefaultPace ?? 'takt', a0, { future: baseFut });
  const v1 = computeVsm(target, target.methodology?.vsmDefaultPace ?? 'takt', a1, { future: tgtFut });
  const sm0 = computeSmed(base, a0, { future: baseFut });
  const sm1 = computeSmed(target, a1, { future: tgtFut });
  const lost0 = baseFut
    ? computeSimulatedPareto(base, a0).reduce((s, r) => s + r.afterSec, 0)
    : a0.totalLostSec;
  const lost1 = tgtFut
    ? computeSimulatedPareto(target, a1).reduce((s, r) => s + r.afterSec, 0)
    : a1.totalLostSec;

  const mkKpi = (label: string, unit: string, baseVal: number, targetVal: number, lowerIsBetter: boolean): KpiDelta => {
    const delta = targetVal - baseVal;
    const deltaPct = Math.abs(baseVal) > 1e-9 ? (delta / baseVal) * 100 : 0;
    const improved = lowerIsBetter ? delta < -1e-6 : delta > 1e-6;
    return { label, unit, baseVal, targetVal, delta, deltaPct, lowerIsBetter, improved };
  };

  const kpis: KpiDelta[] = [
    mkKpi('Bottleneck cycle', 's', y0.kpis.bottleneckSec, y1.kpis.bottleneckSec, true),
    mkKpi('Line balance efficiency', '%', y0.kpis.lbePct, y1.kpis.lbePct, false),
    mkKpi('Theoretical headcount', 'ops', y0.kpis.headcountRaw, y1.kpis.headcountRaw, true),
    mkKpi('Muda lost vs LRT', 's', lost0, lost1, true),
    mkKpi('Walking per piece', 'm', sp0.totalPerPiece, sp1.totalPerPiece, true),
    mkKpi('Lead time', 's', v0.leadSec, v1.leadSec, true),
    mkKpi('Process Cycle Efficiency', '%', v0.pcePct, v1.pcePct, false),
    mkKpi('SMED downtime / setup', 's', baseFut ? sm0.internalDowntimeAfterSec : sm0.internalDowntimeBeforeSec, tgtFut ? sm1.internalDowntimeAfterSec : sm1.internalDowntimeBeforeSec, true),
  ];

  const targetById = new Map(target.operations.map(o => [o.id, o]));
  const targetByName = new Map(target.operations.map(o => [o.name.trim().toLowerCase(), o]));
  const matchedTargetOpIds = new Set<string>();

  const ops: OpDiffRow[] = [...base.operations]
    .sort((x, y) => x.sequenceOrder - y.sequenceOrder)
    .map(op0 => {
      const baseSec = op0.scope === 'off_cycle'
        ? computeOpKaizen(base, op0, 'lrt', a0, baseFut).afterSec
        : (baseFut ? computeOpKaizen(base, op0, 'lrt', a0, true).afterSec : referenceBaseSec(a0.ops[op0.id], op0, base.methodology));
      const simPrev = computeOpKaizen(base, op0, 'lrt', a0, true);
      const simulatedSec = simPrev.afterSec;
      const op1 = targetById.get(op0.id) ?? targetByName.get(op0.name.trim().toLowerCase());
      if (op1) matchedTargetOpIds.add(op1.id);
      const actualSec = op1
        ? (op1.scope === 'off_cycle'
          ? computeOpKaizen(target, op1, 'lrt', a1, tgtFut).afterSec
          : (tgtFut ? computeOpKaizen(target, op1, 'lrt', a1, true).afterSec : referenceBaseSec(a1.ops[op1.id], op1, target.methodology)))
        : 0;
      const deltaSec = actualSec - baseSec;
      const deltaPct = baseSec > 1e-9 ? (deltaSec / baseSec) * 100 : 0;
      const plannedGain = Math.max(0, baseSec - simulatedSec);
      const actualGain = Math.max(0, baseSec - actualSec);
      const realizationPct = plannedGain > 1e-6 ? Math.min(200, (actualGain / plannedGain) * 100) : 0;
      return {
        operationId: op0.id,
        name: op0.name,
        category: op0.scope === 'off_cycle' ? 'OFF' : op0.category,
        presence: op1 ? 'both' : 'base_only',
        baseSec,
        simulatedSec,
        actualSec,
        deltaSec,
        deltaPct,
        realizationPct,
      };
    });

  for (const op1 of [...target.operations].sort((x, y) => x.sequenceOrder - y.sequenceOrder)) {
    if (matchedTargetOpIds.has(op1.id)) continue;
    const actualSec = op1.scope === 'off_cycle'
      ? computeOpKaizen(target, op1, 'lrt', a1, tgtFut).afterSec
      : (tgtFut ? computeOpKaizen(target, op1, 'lrt', a1, true).afterSec : referenceBaseSec(a1.ops[op1.id], op1, target.methodology));
    ops.push({
      operationId: op1.id,
      name: op1.name,
      category: op1.scope === 'off_cycle' ? 'OFF' : op1.category,
      presence: 'target_only',
      baseSec: 0,
      simulatedSec: 0,
      actualSec,
      deltaSec: actualSec,
      deltaPct: 0,
      realizationPct: 0,
    });
  }

  const totalBaseSec = ops.reduce((s, r) => s + r.baseSec, 0);
  const totalTargetSec = ops.reduce((s, r) => s + r.actualSec, 0);
  const totalDeltaSec = totalTargetSec - totalBaseSec;
  const totalDeltaPct = totalBaseSec > 1e-9 ? (totalDeltaSec / totalBaseSec) * 100 : 0;

  return { baseName: base.name, targetName: target.name, kpis, ops, totalBaseSec, totalTargetSec, totalDeltaSec, totalDeltaPct };
}

/**
 * Pure Yokoten mapper: copies a PDCA action from a source study into a target sister-line study,
 * remapping operations, Muda tags, and VSM buffers by ID then normalized name.
 * Leaves `enabled: false` so target measured baseline / active simulation is never silently mutated.
 */
export function remapPdcaActionForTarget(
  action: PdcaAction,
  source: Project,
  target: Project,
  newId: string,
): PdcaAction {
  const srcOpById = new Map(source.operations.map(o => [o.id, o]));
  const tgtOpById = new Map(target.operations.map(o => [o.id, o]));
  const tgtOpByName = new Map(target.operations.map(o => [o.name.trim().toLowerCase(), o]));
  const mappedOpIds: string[] = [];
  const seenOpIds = new Set<string>();
  for (const srcOpId of action.operationIds) {
    const srcOp = srcOpById.get(srcOpId);
    const match = tgtOpById.get(srcOpId) ?? (srcOp ? tgtOpByName.get(srcOp.name.trim().toLowerCase()) : undefined);
    if (match && !seenOpIds.has(match.id)) {
      seenOpIds.add(match.id);
      mappedOpIds.push(match.id);
    }
  }

  let mappedMudaTagId: string | undefined;
  if (action.mudaTagId) {
    const srcTag = source.mudaTags.find(m => m.id === action.mudaTagId);
    const tgtTag = target.mudaTags.find(m => m.id === action.mudaTagId)
      ?? (srcTag ? target.mudaTags.find(m => m.name.trim().toLowerCase() === srcTag.name.trim().toLowerCase()) : undefined);
    mappedMudaTagId = tgtTag?.id;
  }

  let mappedVsmEffect: PdcaAction['vsmEffect'];
  if (action.vsmEffect) {
    const srcBuf = source.buffers.find(b => b.id === action.vsmEffect!.bufferId);
    const tgtBuf = target.buffers.find(b => b.id === action.vsmEffect!.bufferId)
      ?? (srcBuf ? target.buffers.find(b => b.name.trim().toLowerCase() === srcBuf.name.trim().toLowerCase()) : undefined);
    if (tgtBuf) {
      mappedVsmEffect = { bufferId: tgtBuf.id, targetWipAvg: action.vsmEffect.targetWipAvg };
    }
  }

  const sharedGroupId = action.sharedGroupId || action.id;
  const originStudyName = action.originStudyName || source.name;
  return {
    id: newId,
    title: action.title,
    phase: action.phase,
    ...(action.source ? { source: action.source } : {}),
    owner: action.owner,
    dueDate: action.dueDate,
    operationIds: mappedOpIds,
    ...(mappedMudaTagId ? { mudaTagId: mappedMudaTagId } : {}),
    ...(action.mudaNote !== undefined ? { mudaNote: action.mudaNote } : {}),
    reductionMode: action.reductionMode,
    reductionValue: action.reductionValue,
    enabled: false,
    note: action.note,
    ...(typeof action.capexCost === 'number' && Number.isFinite(action.capexCost) ? { capexCost: action.capexCost } : {}),
    ...(action.smedEffect ? { smedEffect: { ...action.smedEffect } } : {}),
    ...(mappedVsmEffect ? { vsmEffect: mappedVsmEffect } : {}),
    sharedGroupId,
    originStudyName,
    sharedCapex: action.sharedCapex ?? true,
  };
}

/**
 * Consolidates PDCA portfolios across two studies (Line 1 vs Line 2),
 * pairing common Yokoten actions by `sharedGroupId`/ID then normalized title,
 * and deduplicating CapEx when `sharedCapex !== false`.
 */
export function comparePdcaPortfolios(base: Project, target: Project): PdcaDiffResult {
  const a0 = analyze(base);
  const a1 = analyze(target);
  const p0 = evaluatePdcaPortfolio(base, a0);
  const p1 = evaluatePdcaPortfolio(target, a1);
  const baseList = base.kaizen.pdca ?? [];
  const targetList = target.kaizen.pdca ?? [];

  const pairedTargetIds = new Set<string>();
  const pairedBaseIds = new Set<string>();
  const pairs: { baseAction: PdcaAction; targetAction: PdcaAction }[] = [];

  const sharesKey = (b: PdcaAction, t: PdcaAction) => {
    const bk = b.sharedGroupId || b.id;
    const tk = t.sharedGroupId || t.id;
    return bk === tk
      || (b.sharedGroupId !== undefined && b.sharedGroupId === t.sharedGroupId)
      || t.sharedGroupId === b.id
      || b.sharedGroupId === t.id;
  };

  for (const b of baseList) {
    const match = targetList.find(t => !pairedTargetIds.has(t.id) && sharesKey(b, t));
    if (match) {
      pairedBaseIds.add(b.id);
      pairedTargetIds.add(match.id);
      pairs.push({ baseAction: b, targetAction: match });
    }
  }

  for (const b of baseList) {
    if (pairedBaseIds.has(b.id)) continue;
    const normB = b.title.trim().toLowerCase();
    if (!normB) continue;
    const match = targetList.find(t => !pairedTargetIds.has(t.id) && t.title.trim().toLowerCase() === normB);
    if (match) {
      pairedBaseIds.add(b.id);
      pairedTargetIds.add(match.id);
      pairs.push({ baseAction: b, targetAction: match });
    }
  }

  const rows: PdcaDiffRow[] = [];

  for (const { baseAction, targetAction } of pairs) {
    const baseSavings = safe(p0.byAction[baseAction.id]?.totalAnnualSavings, 0);
    const targetSavings = safe(p1.byAction[targetAction.id]?.totalAnnualSavings, 0);
    const baseCapex = Math.max(0, safe(baseAction.capexCost, 0));
    const targetCapex = Math.max(0, safe(targetAction.capexCost, 0));
    const sharedCapex = targetAction.sharedCapex ?? baseAction.sharedCapex ?? true;
    const effectiveCapex = sharedCapex ? Math.max(baseCapex, targetCapex) : baseCapex + targetCapex;
    const capexSaved = Math.max(0, baseCapex + targetCapex - effectiveCapex);
    rows.push({
      key: targetAction.sharedGroupId || baseAction.sharedGroupId || targetAction.id,
      status: 'common',
      sharedGroupId: targetAction.sharedGroupId || baseAction.sharedGroupId || baseAction.id,
      title: targetAction.title || baseAction.title,
      source: targetAction.source ?? baseAction.source ?? 'general',
      baseAction,
      targetAction,
      baseSavings,
      targetSavings,
      combinedSavings: baseSavings + targetSavings,
      baseCapex,
      targetCapex,
      sharedCapex,
      effectiveCapex,
      capexSaved,
    });
  }

  for (const b of baseList) {
    if (pairedBaseIds.has(b.id)) continue;
    const baseSavings = safe(p0.byAction[b.id]?.totalAnnualSavings, 0);
    const baseCapex = Math.max(0, safe(b.capexCost, 0));
    rows.push({
      key: `base-${b.id}`,
      status: 'base_only',
      ...(b.sharedGroupId ? { sharedGroupId: b.sharedGroupId } : {}),
      title: b.title,
      source: b.source ?? 'general',
      baseAction: b,
      baseSavings,
      targetSavings: 0,
      combinedSavings: baseSavings,
      baseCapex,
      targetCapex: 0,
      sharedCapex: false,
      effectiveCapex: baseCapex,
      capexSaved: 0,
    });
  }

  for (const t of targetList) {
    if (pairedTargetIds.has(t.id)) continue;
    const targetSavings = safe(p1.byAction[t.id]?.totalAnnualSavings, 0);
    const targetCapex = Math.max(0, safe(t.capexCost, 0));
    rows.push({
      key: `target-${t.id}`,
      status: 'target_only',
      ...(t.sharedGroupId ? { sharedGroupId: t.sharedGroupId } : {}),
      title: t.title,
      source: t.source ?? 'general',
      targetAction: t,
      baseSavings: 0,
      targetSavings,
      combinedSavings: targetSavings,
      baseCapex: 0,
      targetCapex,
      sharedCapex: false,
      effectiveCapex: targetCapex,
      capexSaved: 0,
    });
  }

  const baseAnnualSavings = rows.reduce((s, r) => s + r.baseSavings, 0);
  const targetAnnualSavings = rows.reduce((s, r) => s + r.targetSavings, 0);
  const combinedAnnualSavings = rows.reduce((s, r) => s + r.combinedSavings, 0);
  const rawCombinedCapex = rows.reduce((s, r) => s + r.baseCapex + r.targetCapex, 0);
  const dedupedCapex = rows.reduce((s, r) => s + r.effectiveCapex, 0);
  const capexSavedBySharing = Math.max(0, rawCombinedCapex - dedupedCapex);
  const combinedPaybackMonths = combinedAnnualSavings > 1e-6 && dedupedCapex > 0
    ? safe((dedupedCapex / combinedAnnualSavings) * 12, 0)
    : 0;

  return {
    currency: p1.currency || p0.currency,
    rows,
    commonCount: pairs.length,
    baseOnlyCount: rows.filter(r => r.status === 'base_only').length,
    targetOnlyCount: rows.filter(r => r.status === 'target_only').length,
    baseAnnualSavings,
    targetAnnualSavings,
    combinedAnnualSavings,
    rawCombinedCapex,
    dedupedCapex,
    capexSavedBySharing,
    combinedPaybackMonths,
  };
}
