import type { Category, KaizenState, Operation, PdcaAction, Project, StaffingScenario } from '../types/domain';
import { analyze, primaryOperator, primaryStation, referenceBaseSec, standardizeManualSec, type Analysis, type MudaNoteGroup } from './statistics';
import { computeCapacity, computeTakt } from './capacity';
import { isDecoupledByBuffer, topologicalSortOps } from './pert';
import { clamp, EPS } from './timeFormat';
import { computeIntraStationMakespan, getOpMaskMachineIds, resolveEffectiveTopology, resolveOpMasking, wouldCreateMachineMaskCycle, type BottleneckKind } from './topology';
export { getOpMaskMachineIds, resolveOpMasking, wouldCreateMachineMaskCycle };

export type YamView = 'operator' | 'station';
export type YamMetric = 'lrt' | 'lrt_var' | 'mean' | 'max';
export const OFF_STATION = '__off_station';
export const UNASSIGNED = '__unassigned';
export const scenarioBarKey = (index1Based: number) => `sc-op-${index1Based}`;

export interface YamOptions {
  view: YamView; metric: YamMetric; includeOffCycle: boolean; showMachine?: boolean;
  /** apply project.kaizen (Future State) */ future?: boolean;
  /** optional flexible staffing scenario overriding bar count, moves, splits, and takt */
  scenario?: StaffingScenario;
  /** Mixed-Model mode: 'weighted' (mix %), 'peak' (worst-case variant per op), or a specific ProductVariant.id */
  variantMode?: 'weighted' | 'peak' | string;
  /** 'steady' (2nd cycle+, machine masking active — default) or 'first' (1st cycle cold-start, no masking) */
  cycleRegime?: 'steady' | 'first';
  /** 'piece' (default: weighted by flowShare per finished piece) or 'local' (unweighted branch times vs local Stepped Takt). */
  branchBasis?: 'piece' | 'local';
}
export interface YamMaskedChild {
  operationId: string;
  category: Category | 'OFFCYCLE';
  sec: number;
  label?: string;
  shared?: boolean;
}
export interface YamSegment {
  operationId: string;
  category: Category | 'OFFCYCLE';
  sec: number;
  label?: string;
  masked?: boolean;
  /** When masked === true, the MACHINE operationId whose window absorbs this segment. */
  maskedByMachineOpId?: string;
  /** When category === 'MACHINE', masked manual sub-segments running in parallel (steady-state, 2nd piece onwards). */
  maskedChildren?: YamMaskedChild[];
  /** When category === 'MACHINE', other MACHINE operations running in parallel inside this host machine window. */
  parallelMachines?: { operationId: string; sec: number; label: string }[];
  /** Operator idle wait time inside this MACHINE window when machine > sum(maskedChildren). */
  machineWaitSec?: number;
  /** Grouped variation of masked manual ops absorbed inside this MACHINE window (LRT+Var mode). */
  maskedVariationSec?: number;
  /** True for a variation-only overflow segment rendered with variation hatching right above its MACHINE block. */
  isVariation?: boolean;
  shared?: boolean;
}
export interface YamBar {
  key: string; label: string; kind: 'normal' | 'support' | 'virtual'; parallel?: number; sharedOperators?: string[];
  segments: YamSegment[]; va: number; nnva: number; muda: number; machine: number;
  /** Operator wait time inside machine windows when machine > masked manual ops */
  machineWait: number;
  /** Manual work performed in masked/parallel mode inside machine windows */
  maskedManual: number;
  /** Variation of masked manual ops absorbed inside machine windows (does not extend cycle/bottleneck). */
  maskedVariation?: number;
  /** Variation of masked manual ops overflowing beyond machine windows (rendered right above the machine block & counted in total). */
  maskedVariationOverflow?: number;
  offCycle: number; variation: number; total: number; manual: number;
  /** Present when ProductVariants are defined: min/max load across individual variants */
  variantMinTotal?: number; variantMaxTotal?: number; peakVariantCode?: string;
  /** Optional local Stepped Takt (e.g. Takt / flowShare) when branchBasis === 'local'. */
  localTaktSec?: number;
  /** Effective OU branch flow share (< 1) when branchBasis === 'piece'. */
  flowShare?: number;
  /** Parent station ID when rendered as side-by-side multi_manned (Bi-Face) operator sub-bars. */
  multiMannedStationId?: string;
}
export interface YamKpis {
  bottleneckSec: number; bottleneckKey?: string; sumLoad: number; lbePct: number; headcountRaw: number; headcount: number;
  vaPct: number; offCyclePct: number; savingsSec: number; taktSec: number; barsOverTakt: number;
  effectiveBottleneckSec?: number; bottleneckLabel?: string; bottleneckKind?: BottleneckKind;
}
export interface YamResult { bars: YamBar[]; kpis: YamKpis; }

export interface OpKaizenPreview {
  beforeBase: number; beforeVariation: number; beforeSec: number;
  /** Non-value-added / Muda portion of this operation (for VA ops = variation/excess vs LRT; for NNVA/MUDA/Off-cycle = full time). */
  nvaSec: number;
  pdcaGainSec: number;
  afterBase: number; afterVariation: number; afterSec: number;
  gainSec: number;
}

const emptyBar = (key: string, label: string, kind: YamBar['kind']): YamBar =>
  ({ key, label, kind, segments: [], va: 0, nnva: 0, muda: 0, machine: 0, machineWait: 0, maskedManual: 0, offCycle: 0, variation: 0, total: 0, manual: 0 });

/** True when a PDCA action dynamically targets a linked (Muda Tag + Cause Note) group. */
export function isMudaNotePdca(act: PdcaAction): boolean {
  return !!act.mudaTagId && (act.simLink?.kind === 'muda_note' || act.mudaNote !== undefined);
}

/** Resolve the live MudaNoteGroup targeted by a muda_note PDCA card. */
export function findMudaGroupForPdca(act: PdcaAction, analysis: Analysis): MudaNoteGroup | undefined {
  if (!isMudaNotePdca(act) || !act.mudaTagId) return undefined;
  const target = (act.mudaNote ?? '').trim().toLowerCase();
  return analysis.mudaGroups.find(g => g.mudaTagId === act.mudaTagId && g.note.trim().toLowerCase() === target);
}

/** Compute Before / NVA / PDCA gain / After times for a single operation under the given Yamazumi metric & Kaizen state. */
export function computeOpKaizen(project: Project, op: Operation, metric: YamMetric, analysis: Analysis, applyKaizen: boolean): OpKaizenPreview {
  const isOff = op.scope === 'off_cycle';
  let beforeBase = 0; let beforeVariation = 0;
  if (isOff) beforeBase = standardizeManualSec(analysis.offCycle[op.id]?.unitSec ?? 0, op.category, project.methodology, op);
  else {
    const s = analysis.ops[op.id];
    if (s) {
      switch (metric) {
        case 'lrt': beforeBase = referenceBaseSec(s, op, project.methodology); break;
        case 'lrt_var':
          beforeBase = referenceBaseSec(s, op, project.methodology);
          beforeVariation = standardizeManualSec(s.meanExcess, op.category, project.methodology, op);
          break;
        case 'mean': beforeBase = standardizeManualSec(s.mean, op.category, project.methodology, op); break;
        case 'max': beforeBase = standardizeManualSec(s.max, op.category, project.methodology, op); break;
      }
    }
  }
  beforeBase = Math.max(0, beforeBase);
  beforeVariation = Math.max(0, beforeVariation);
  const beforeSec = beforeBase + beforeVariation;
  const opStat = isOff ? undefined : analysis.ops[op.id];
  const meanExcess = opStat?.meanExcess ?? 0;
  const isVa = !isOff && op.category === 'VA';
  const isMachine = !isOff && op.category === 'MACHINE';
  const nvaSec = isOff ? beforeSec : isVa ? Math.max(beforeVariation, meanExcess) : isMachine ? 0 : beforeSec;

  if (!applyKaizen) {
    return { beforeBase, beforeVariation, beforeSec, nvaSec, pdcaGainSec: 0, afterBase: beforeBase, afterVariation: beforeVariation, afterSec: beforeSec, gainSec: 0 };
  }

  const k = project.kaizen;
  if (k.eliminateMuda && op.category === 'MUDA' && !isOff) {
    return { beforeBase, beforeVariation, beforeSec, nvaSec, pdcaGainSec: 0, afterBase: 0, afterVariation: 0, afterSec: 0, gainSec: beforeSec };
  }

  // 1. Enabled PDCA actions linked to this operation (standard op/category cards vs dynamic muda_note cards)
  let stdPdcaGainSec = 0;
  let mudaNoteBaseCut = 0;
  let mudaNoteVarCut = 0;
  let mudaNoteMeanSpikeCut = 0;
  const opMudaSet = new Set<string>(op.defaultMudaTagIds);
  opStat?.obs.forEach(o => o.mudaTagIds.forEach(m => opMudaSet.add(m)));

  const rawOffSec = isOff ? (analysis.offCycle[op.id]?.rawSec ?? 0) : 0;
  const occScale = isOff && rawOffSec > EPS ? beforeBase / rawOffSec : 1;

  for (const act of k.pdca ?? []) {
    if (!act.enabled) continue;
    if (isMudaNotePdca(act)) {
      const grp = findMudaGroupForPdca(act, analysis);
      const opLoss = grp?.byOp[op.id];
      if (!grp || !opLoss || opLoss.totalPerPieceSec <= EPS) continue;
      const embStd = standardizeManualSec(opLoss.embeddedBasePerPieceSec, op.category, project.methodology, op);
      const spkStd = standardizeManualSec(opLoss.spikeExcessPerPieceSec, op.category, project.methodology, op);
      const f = act.reductionMode === 'pct'
        ? clamp(act.reductionValue, 0, 100) / 100
        : clamp(act.reductionValue / Math.max(EPS, grp.impactPerPieceSec), 0, 1);
      if (isOff || metric === 'lrt') {
        mudaNoteBaseCut += f * embStd;
      } else if (metric === 'lrt_var') {
        mudaNoteBaseCut += f * embStd;
        mudaNoteVarCut += f * spkStd;
      } else {
        mudaNoteBaseCut += f * embStd;
        mudaNoteMeanSpikeCut += f * spkStd;
      }
      continue;
    }
    const direct = act.operationIds.includes(op.id);
    const byTag = !act.operationIds.length && !!act.mudaTagId && opMudaSet.has(act.mudaTagId);
    if (!direct && !byTag) continue;
    const v = Number.isFinite(act.reductionValue) && act.reductionValue > 0 ? act.reductionValue : 0;
    const refSec = isVa ? nvaSec : beforeBase;
    if (act.reductionMode === 'sec') {
      const vEff = isOff ? v * occScale : v;
      stdPdcaGainSec += direct ? vEff : Math.min(refSec, vEff);
    } else {
      stdPdcaGainSec += refSec * (clamp(v, 0, 100) / 100);
    }
  }

  // 2. Global Muda-tag % reductions from Variations & Mudas simulation
  let mudaTagGainSec = 0;
  if (k.mudaReductionPct && Object.keys(k.mudaReductionPct).length > 0 && opMudaSet.size > 0) {
    const maxPct = Math.max(0, ...[...opMudaSet].map(mid => clamp(k.mudaReductionPct?.[mid] ?? 0, 0, 100)));
    if (maxPct > 0) {
      const targetPart = isVa ? beforeVariation : beforeBase;
      mudaTagGainSec = targetPart * (maxPct / 100);
    }
  }

  let afterBase = beforeBase;
  let afterVariation = beforeVariation;

  // Apply dynamic muda_note cuts first
  if (mudaNoteVarCut > 0) afterVariation = Math.max(0, afterVariation - mudaNoteVarCut);
  if (mudaNoteBaseCut > 0) afterBase = Math.max(0, afterBase - Math.min(afterBase, mudaNoteBaseCut));
  if (mudaNoteMeanSpikeCut > 0) {
    const lrtFloor = isVa && opStat ? Math.max(0, referenceBaseSec(opStat, op, project.methodology) - mudaNoteBaseCut) : 0;
    const maxCut = Math.max(0, afterBase - lrtFloor);
    afterBase = Math.max(lrtFloor, afterBase - Math.min(maxCut, mudaNoteMeanSpikeCut));
  }

  // Apply standard PDCA + Muda tag gains
  const totalAutoGain = stdPdcaGainSec + mudaTagGainSec;
  if (isVa) {
    const varCut = Math.min(afterVariation, totalAutoGain);
    afterVariation -= varCut;
    const rem = totalAutoGain - varCut;
    const directPdcaSec = (k.pdca ?? [])
      .filter(a => a.enabled && !isMudaNotePdca(a) && a.operationIds.includes(op.id))
      .reduce((s, a) => s + (a.reductionMode === 'sec' ? Math.max(0, a.reductionValue) : beforeBase * (clamp(a.reductionValue, 0, 100) / 100)), 0);
    if (directPdcaSec > 0 && rem > 0) afterBase = Math.max(0, afterBase - Math.min(rem, directPdcaSec));
  } else {
    afterBase = Math.max(0, afterBase - Math.min(afterBase, totalAutoGain));
  }
  const pdcaGainSec = Math.min(beforeSec, stdPdcaGainSec + mudaNoteBaseCut + mudaNoteVarCut + mudaNoteMeanSpikeCut);

  // 3. Per-operation % reduction: applies STRICTLY to the Muda/NVA portion!
  const pct = k.reductionPct?.[op.id];
  if (typeof pct === 'number' && Number.isFinite(pct) && pct > 0) {
    const f = clamp(pct, 0, 100) / 100;
    if (isVa) {
      afterVariation = Math.max(0, afterVariation * (1 - f));
    } else if (!isMachine) {
      afterBase = Math.max(0, afterBase * (1 - f));
      afterVariation = Math.max(0, afterVariation * (1 - f));
    }
  }

  // 4. Explicit target time override or variation elimination
  const target = k.targetTimes[op.id];
  if (target !== undefined && Number.isFinite(target) && target >= 0) {
    afterBase = target;
    afterVariation = 0;
  } else if (k.eliminateVariation && !isOff) {
    const lrtBase = opStat?.lrt ?? beforeBase;
    if (metric === 'mean' || metric === 'max') {
      let b = Math.max(0, lrtBase - Math.min(lrtBase, stdPdcaGainSec + mudaNoteBaseCut));
      if (!isVa && !isMachine && typeof pct === 'number' && Number.isFinite(pct) && pct > 0) b = Math.max(0, b * (1 - clamp(pct, 0, 100) / 100));
      afterBase = b;
    }
    afterVariation = 0;
  }

  const afterSec = afterBase + afterVariation;
  return { beforeBase, beforeVariation, beforeSec, nvaSec, pdcaGainSec, afterBase, afterVariation, afterSec, gainSec: Math.max(0, beforeSec - afterSec) };
}

function addToBar(
  bar: YamBar,
  opId: string,
  cat: YamSegment['category'],
  base: number,
  variation: number,
  label?: string,
  masked?: boolean,
  shared?: boolean,
  maskedByMachineOpId?: string,
): YamSegment {
  const seg: YamSegment = {
    operationId: opId,
    category: cat,
    sec: base,
    ...(label ? { label } : {}),
    ...(masked ? { masked: true } : {}),
    ...(maskedByMachineOpId ? { maskedByMachineOpId } : {}),
    ...(shared ? { shared: true } : {}),
  };
  bar.segments.push(seg);
  if (masked) return seg; // Masked during machine time on same bar: counted inside machine window
  if (cat === 'VA') bar.va += base;
  else if (cat === 'NNVA') bar.nnva += base;
  else if (cat === 'MUDA') bar.muda += base;
  else if (cat === 'MACHINE') bar.machine += base;
  else bar.offCycle += base;
  bar.variation += variation;
  return seg;
}

export function computeYamazumi(project: Project, opts: YamOptions, analysis: Analysis = analyze(project)): YamResult {
  const sc = opts.scenario;
  const k: KaizenState | undefined = (opts.future || sc) ? project.kaizen : undefined;
  const topo = resolveEffectiveTopology(project, !!(opts.future || sc), analysis);
  const bars = new Map<string, YamBar>();
  const order: string[] = [];
  const sharedStationMap = new Map(project.stations.filter(s => (s.sharedOperatorIds?.length ?? 0) >= 2).map(s => [s.id, s.sharedOperatorIds!]));
  const ensure = (key: string, label: string, kind: YamBar['kind'] = 'normal') => {
    if (!bars.has(key)) { bars.set(key, emptyBar(key, label, kind)); order.push(key); } return bars.get(key)!;
  };
  const multiMannedSplitStations = new Set<string>();
  if (!sc && opts.view === 'station') {
    for (const s of project.stations) {
      if (topo.stationWorkMode[s.id] === 'multi_manned') {
        const opsOnSt = project.operations.filter(o => o.scope === 'cyclic' && (primaryStation(project, o) || o.defaultStationId) === s.id);
        const oprs = new Set(opsOnSt.map(o => (k?.moves[o.id] && project.operators.some(op => op.id === k.moves[o.id]) ? k.moves[o.id]! : (primaryOperator(project, o) || o.defaultOperatorId || '__unassigned'))));
        if (oprs.size >= 2) multiMannedSplitStations.add(s.id);
      }
    }
  }
  if (sc) {
    const cnt = Math.max(1, Math.floor(sc.operatorCount));
    for (let i = 1; i <= cnt; i++) ensure(scenarioBarKey(i), `Operator ${i}`, 'normal');
  } else if (opts.view === 'operator') {
    project.operators.forEach(o => ensure(o.id, o.name));
  } else {
    [...project.stations].sort((a, b) => a.order - b.order).forEach(s => {
      if (multiMannedSplitStations.has(s.id)) {
        const opsOnSt = project.operations.filter(o => o.scope === 'cyclic' && (primaryStation(project, o) || o.defaultStationId) === s.id);
        const oprIds = [...new Set(opsOnSt.map(o => (k?.moves[o.id] && project.operators.some(op => op.id === k.moves[o.id]) ? k.moves[o.id]! : (primaryOperator(project, o) || o.defaultOperatorId || '__unassigned'))))];
        for (const oprId of oprIds) {
          const opr = project.operators.find(o => o.id === oprId);
          const subKey = `${s.id}::${oprId}`;
          const b = ensure(subKey, `${s.name} · ${opr?.code || opr?.name || oprId}`);
          b.multiMannedStationId = s.id;
        }
      } else {
        const b = ensure(s.id, s.sharedOperatorIds && s.sharedOperatorIds.length >= 2 ? `${s.name} ⇄` : s.name);
        if (s.sharedOperatorIds && s.sharedOperatorIds.length >= 2) b.sharedOperators = s.sharedOperatorIds;
      }
    });
  }
  if (!sc) k?.virtualBars.forEach(v => ensure(v.id, v.name, 'virtual'));

  const labelFor = (key: string) => {
    if (sc && key.startsWith('sc-op-')) return `Operator ${key.slice(6)}`;
    if (key.includes('::')) {
      const [sid, oid] = key.split('::');
      const st = project.stations.find(s => s.id === sid);
      const opr = project.operators.find(o => o.id === oid);
      return `${st?.name ?? sid} · ${opr?.code || opr?.name || oid}`;
    }
    return key === OFF_STATION ? 'Off-Station / Line Support' : key === UNASSIGNED ? 'Unassigned'
      : opts.view === 'operator' ? project.operators.find(o => o.id === key)?.name ?? key : project.stations.find(s => s.id === key)?.name ?? key;
  };
  const kindFor = (key: string): YamBar['kind'] =>
    key === OFF_STATION ? 'support' : (!sc && k?.virtualBars.some(v => v.id === key) ? 'virtual' : 'normal');

  const operatorIdSet = new Set(project.operators.map(o => o.id));
  const stationIdSet = new Set(project.stations.map(s => s.id));
  const movesMap = sc ? sc.moves : k?.moves;
  const splitsMap = sc ? sc.splits : k?.splits;
  const sorted = [...project.operations].sort((a, b) => a.sequenceOrder - b.sequenceOrder);

  const barKeyForOp = (op: Operation): string => {
    const isOff = op.scope === 'off_cycle';
    if (sc) return movesMap?.[op.id] || scenarioBarKey(1);
    let key = opts.view === 'operator' ? primaryOperator(project, op) : primaryStation(project, op);
    if (isOff && opts.view === 'station') key = OFF_STATION;
    key = key && key.length ? key : UNASSIGNED;
    const moved = movesMap?.[op.id];
    if (moved) {
      const validMove = opts.view === 'operator' ? !stationIdSet.has(moved) : !operatorIdSet.has(moved);
      if (validMove) key = moved;
    }
    if (opts.view === 'station' && !isOff && multiMannedSplitStations.has(key)) {
      const oprId = (k?.moves[op.id] && operatorIdSet.has(k.moves[op.id]!))
        ? k.moves[op.id]!
        : (primaryOperator(project, op) || op.defaultOperatorId || '__unassigned');
      return `${key}::${oprId}`;
    }
    return key;
  };

  const parallelNForOp = (op: Operation, key: string): number => {
    const rawKey = key.includes('::') ? key.split('::')[0]! : key;
    const stId = primaryStation(project, op);
    const parKey = opts.view === 'station' && !sc ? rawKey : stId;
    return parKey ? Math.max(1, Math.floor(topo.stationParallel[parKey] ?? 1)) : 1;
  };

  const variants = project.variants ?? [];
  const hasVariants = variants.length > 0 && opts.variantMode !== 'off';
  const totalMix = variants.reduce((s, v) => s + Math.max(0, v.mixPct), 0);
  const variantMult = (opId: string): number => {
    if (!hasVariants) return 1;
    const mode = opts.variantMode ?? 'weighted';
    if (mode === 'peak') return Math.max(0, ...variants.map(v => v.opMultipliers?.[opId] ?? 1));
    if (mode !== 'weighted') {
      const target = variants.find(v => v.id === mode);
      if (target) return Math.max(0, target.opMultipliers?.[opId] ?? 1);
    }
    if (totalMix > EPS) return variants.reduce((s, v) => s + (Math.max(0, v.mixPct) / totalMix) * Math.max(0, v.opMultipliers?.[opId] ?? 1), 0);
    return variants.reduce((s, v) => s + Math.max(0, v.opMultipliers?.[opId] ?? 1), 0) / variants.length;
  };
  const barVarLoads = new Map<string, number[]>();
  const addVariantLoad = (bKey: string, opId: string, baseAndVar: number) => {
    if (!hasVariants) return;
    let arr = barVarLoads.get(bKey);
    if (!arr) { arr = new Array(variants.length).fill(0); barVarLoads.set(bKey, arr); }
    variants.forEach((v, vi) => {
      arr![vi] = arr![vi]! + baseAndVar * Math.max(0, v.opMultipliers?.[opId] ?? 1);
    });
  };

  const flowMultForOp = (op: Operation): number => {
    if (sc) return 1;
    const stId = primaryStation(project, op);
    const stRework = stId ? (topo.stationReworkFactor[stId] ?? 1) : 1;
    const opRoute = clamp(k?.simRoutingShare?.[op.id] ?? op.routingShare ?? 1, 0.01, 1);
    return opts.branchBasis === 'local' ? stRework * opRoute : (topo.opFlowShare[op.id] ?? 1);
  };

  // Pass 1: Index all cyclic MACHINE ops by barKey (works in station, operator, and scenario views)
  // Steady-state 2nd-piece model: ops before machine (next piece) and after machine (current piece) share the same machine window.
  interface MachineWindow {
    opId: string;
    barKey: string;
    sec: number;
    rawSec: number;
    used: number;
    maskedVarUsed: number;
    maskedChildren: YamMaskedChild[];
    parallelMachines: { operationId: string; sec: number; label: string }[];
    overflowSegs: YamSegment[];
    segRef?: YamSegment;
  }
  const machineTimeByOp = new Map<string, MachineWindow>();
  const machOpsSorted = sorted.filter(o => o.scope === 'cyclic' && o.category === 'MACHINE');
  for (const op of machOpsSorted) {
    const bKey = barKeyForOp(op);
    const prev = computeOpKaizen(project, op, opts.metric, analysis, !!k);
    const par = parallelNForOp(op, bKey);
    const fm = flowMultForOp(op);
    const sec = (prev.afterBase * fm * variantMult(op.id)) / Math.max(1, par);
    machineTimeByOp.set(op.id, { opId: op.id, barKey: bKey, sec, rawSec: sec, used: 0, maskedVarUsed: 0, maskedChildren: [], parallelMachines: [], overflowSegs: [] });
  }
  // Pre-resolve parallel MACHINE // MACHINE connected components on the same bar (Union-Find)
  const parallelClusterHost = new Map<string, { hostId: string; parPart: number; seqSec: number }>();
  const hostClusterMap = new Map<string, string[]>();
  const seqWindowByOp = new Map<string, MachineWindow>();
  if (opts.cycleRegime !== 'first' && machOpsSorted.length >= 2) {
    const ufParent = new Map<string, string>(machOpsSorted.map(o => [o.id, o.id]));
    const ufFind = (x: string): string => {
      let r = x;
      while (ufParent.get(r) !== r) r = ufParent.get(r)!;
      let c = x;
      while (c !== r) { const nxt = ufParent.get(c)!; ufParent.set(c, r); c = nxt; }
      return r;
    };
    const ufUnion = (a: string, b: string) => {
      const ra = ufFind(a); const rb = ufFind(b);
      if (ra !== rb) ufParent.set(rb, ra);
    };
    const outRatioByMach = new Map<string, number>();
    for (const op of machOpsSorted) {
      const myMw = machineTimeByOp.get(op.id);
      if (!myMw) continue;
      const mCfg = resolveOpMasking(project, op, !!k);
      if (!mCfg || mCfg.ratio <= EPS) continue;
      const targets = mCfg.machineOpIds.filter(mid => machineTimeByOp.get(mid)?.barKey === myMw.barKey);
      if (targets.length === 0) continue;
      outRatioByMach.set(op.id, mCfg.ratio);
      for (const tid of targets) ufUnion(op.id, tid);
    }
    const comps = new Map<string, Operation[]>();
    for (const op of machOpsSorted) {
      const r = ufFind(op.id);
      const list = comps.get(r) ?? [];
      list.push(op);
      comps.set(r, list);
    }
    for (const comp of comps.values()) {
      if (comp.length < 2) continue;
      const host = comp.find(o => !outRatioByMach.has(o.id)) ?? comp[0]!;
      const hostMw = machineTimeByOp.get(host.id)!;
      const compIdSet = new Set(comp.map(m => m.id));
      const compStations = new Set(comp.map(m => primaryStation(project, m)).filter(Boolean));
      const isMultiStationOpView = opts.view === 'operator' && compStations.size >= 2;
      let envelopeSec = 0;
      const members: { operationId: string; sec: number; label: string }[] = [];
      for (const m of comp) {
        const mw = machineTimeByOp.get(m.id)!;
        const ratio = m.id === host.id ? 1 : (outRatioByMach.get(m.id) ?? 1);
        let extraSeqSec = 0;
        if (isMultiStationOpView) {
          const stM = primaryStation(project, m);
          if (stM) {
            for (const mop of sorted) {
              if (mop.scope !== 'cyclic' || mop.category === 'MACHINE') continue;
              if (k?.eliminateMuda && mop.category === 'MUDA') continue;
              if (barKeyForOp(mop) !== mw.barKey) continue;
              if (primaryStation(project, mop) !== stM) continue;
              const mCfgMop = resolveOpMasking(project, mop, !!k);
              if (!mCfgMop || mCfgMop.ratio <= EPS) continue;
              if (mCfgMop.machineOpIds.includes(m.id)) continue;
              if (!mCfgMop.machineOpIds.some(mid => compIdSet.has(mid))) continue;
              const prevM = computeOpKaizen(project, mop, opts.metric, analysis, !!k);
              const parM = parallelNForOp(mop, mw.barKey);
              extraSeqSec += (prevM.afterBase * flowMultForOp(mop) * variantMult(mop.id)) / Math.max(1, parM);
            }
          }
        }
        const parSpan = mw.rawSec * ratio + extraSeqSec;
        if (parSpan > envelopeSec) envelopeSec = parSpan;
        members.push({ operationId: m.id, sec: parSpan, label: m.name });
      }
      hostMw.sec = envelopeSec;
      hostMw.parallelMachines = members;
      hostClusterMap.set(host.id, comp.map(m => m.id));
      for (const m of comp) {
        if (m.id === host.id) continue;
        const mw = machineTimeByOp.get(m.id)!;
        const ratio = outRatioByMach.get(m.id) ?? 1;
        const parPart = mw.rawSec * ratio;
        const seqSec = mw.rawSec * (1 - ratio);
        parallelClusterHost.set(m.id, { hostId: host.id, parPart, seqSec });
        if (seqSec > EPS) {
          seqWindowByOp.set(m.id, { opId: m.id, barKey: mw.barKey, sec: seqSec, rawSec: seqSec, used: 0, maskedVarUsed: 0, maskedChildren: [], parallelMachines: [], overflowSegs: [] });
        }
      }
    }
  }
  const barFlowShares = new Map<string, Set<number>>();
  // Identify which machines have at least one masked manual op (or parallel machine) on the same bar
  const machinesWithMasked = new Set<string>();
  for (const op of sorted) {
    if (op.scope !== 'cyclic') continue;
    if (k?.eliminateMuda && op.category === 'MUDA') continue;
    const mCfg = resolveOpMasking(project, op, !!k);
    if (!mCfg || mCfg.ratio <= EPS) continue;
    const bKey = barKeyForOp(op);
    for (const mid of mCfg.machineOpIds) {
      const mInfo = machineTimeByOp.get(mid);
      if (mInfo && mInfo.barKey === bKey) {
        const par = parallelClusterHost.get(mid);
        const hostId = par ? par.hostId : mid;
        machinesWithMasked.add(hostId);
        for (const cid of hostClusterMap.get(hostId) ?? []) machinesWithMasked.add(cid);
      }
    }
  }
  const isMachineShown = (machineOpId: string): boolean => {
    if (opts.showMachine === true) return true;
    if (opts.showMachine === false) return false;
    // Default: station view shows all machines; operator view automatically shows machines that have masked ops
    return opts.view === 'station' || machinesWithMasked.has(machineOpId);
  };
  const pendingMaskedVars: { opId: string; barKey: string; windows: MachineWindow[]; ask: number }[] = [];

  for (const op of sorted) {
    const isOff = op.scope === 'off_cycle';
    if (isOff && !opts.includeOffCycle) continue;
    if (!isOff && op.category === 'MACHINE' && !isMachineShown(op.id)) continue;
    if (k?.eliminateMuda && op.category === 'MUDA' && !isOff) continue;

    const key = barKeyForOp(op);
    const bar = ensure(key, labelFor(key), kindFor(key));

    // Parallel station duplication (linked operations -> divides effective per-piece cycle by N)
    const stId = primaryStation(project, op);
    const isShared = !!stId && sharedStationMap.has(stId);
    const parallelN = parallelNForOp(op, key);
    if (opts.view === 'station' && !sc && parallelN > 1) {
      bar.parallel = parallelN;
      bar.label = `${labelFor(key)}${isShared ? ' ⇄' : ''} (×${parallelN})`;
    }

    const prev = computeOpKaizen(project, op, opts.metric, analysis, !!k);
    const vm = variantMult(op.id);
    const flowMult = flowMultForOp(op);
    if (!sc && opts.branchBasis !== 'local' && !isOff && flowMult < 0.999) {
      const set = barFlowShares.get(key) ?? new Set<number>();
      set.add(+flowMult.toFixed(4));
      barFlowShares.set(key, set);
    }
    if (!sc && opts.branchBasis === 'local' && !isOff) {
      const localMult = topo.opLocalTaktMult[op.id] ?? 1;
      if (Math.abs(localMult - 1) > EPS) {
        const simTaktTmp = opts.future && project.kaizen.simTaktSec && project.kaizen.simTaktSec > 0 ? project.kaizen.simTaktSec : computeTakt(project.takt).taktSec;
        bar.localTaktSec = simTaktTmp * localMult;
      }
    }
    const rawBase = (prev.afterBase * flowMult) / parallelN;
    const rawVar = (prev.afterVariation * flowMult) / parallelN;
    const effBase = rawBase * vm;
    const effVar = rawVar * vm;
    const cat: YamSegment['category'] = isOff ? 'OFFCYCLE' : op.category;

    // Steady-state 2nd-piece masking: disabled in 1st cycle ('first') cold-start mode
    const mCfg = opts.cycleRegime === 'first' ? undefined : resolveOpMasking(project, op, !!k);
    const parMach = cat === 'MACHINE' ? parallelClusterHost.get(op.id) : undefined;

    if (cat === 'MACHINE' && parMach) {
      const hostMw = machineTimeByOp.get(parMach.hostId);
      if (hostMw && hostMw.barKey === key && isMachineShown(parMach.hostId)) {
        if (parMach.parPart > EPS) {
          addToBar(bar, op.id, 'MACHINE', parMach.parPart, 0, `${op.name} (//)`, true, isShared, parMach.hostId);
        }
        if (parMach.seqSec > EPS) {
          const seqSeg = addToBar(bar, op.id, 'MACHINE', parMach.seqSec, 0, op.name, false, isShared);
          const sw = seqWindowByOp.get(op.id);
          if (sw) sw.segRef = seqSeg;
        }
        if (effVar > EPS) bar.variation += effVar;
        addVariantLoad(key, op.id, (parMach.seqSec + effVar) / Math.max(EPS, vm || 1));
        continue;
      }
    }

    const targetWindows: MachineWindow[] = [];
    if (cat !== 'MACHINE' && mCfg && mCfg.ratio > EPS) {
      const pushWin = (w: MachineWindow | undefined) => {
        if (w && w.barKey === key && !targetWindows.includes(w)) targetWindows.push(w);
      };
      for (const mid of mCfg.machineOpIds) {
        const mw = machineTimeByOp.get(mid);
        if (!mw || mw.barKey !== key) continue;
        const pHost = parallelClusterHost.get(mid);
        if (pHost) {
          if (!isMachineShown(pHost.hostId)) continue;
          pushWin(machineTimeByOp.get(pHost.hostId));
          pushWin(seqWindowByOp.get(mid));
        } else {
          if (!isMachineShown(mid)) continue;
          pushWin(mw);
        }
      }
    }

    const split = splitsMap?.[op.id];
    const validSplitTarget = split && split.targetBar && split.targetBar !== key && split.secondPct > 0 && split.secondPct < 100
      && (sc || (opts.view === 'operator' ? !stationIdSet.has(split.targetBar) : !operatorIdSet.has(split.targetBar)));
    if (validSplitTarget && split) {
      const f2 = clamp(split.secondPct, 1, 99) / 100;
      const f1 = 1 - f2;
      addToBar(bar, op.id, cat, effBase * f1, effVar * f1, split.part1Name || `${op.name} (1/2)`, false, isShared);
      addVariantLoad(key, op.id, (rawBase + rawVar) * f1);
      const bar2 = ensure(split.targetBar, labelFor(split.targetBar), kindFor(split.targetBar));
      addToBar(bar2, op.id, cat, effBase * f2, effVar * f2, split.part2Name || `${op.name} (2/2)`, false, isShared);
      addVariantLoad(split.targetBar, op.id, (rawBase + rawVar) * f2);
    } else if (targetWindows.length > 0 && mCfg) {
      const ratio = clamp(mCfg.ratio, 0, 1);
      const parallelAsk = effBase * ratio;
      const seqBase = effBase * (1 - ratio);
      const maskedVarAsk = effVar * ratio;
      const seqVar = effVar * (1 - ratio);
      const freqTag = mCfg.everyK && mCfg.everyK > 1 ? `masked 1/${mCfg.everyK}` : ratio < 1 - EPS ? `masked ${Math.round(ratio * 100)}%` : 'masked';

      let rem = parallelAsk;
      let totalMasked = 0;
      for (const w of targetWindows) {
        if (rem <= EPS) break;
        const free = Math.max(0, w.sec - w.used);
        const take = Math.min(rem, free);
        if (take > EPS) {
          w.used += take;
          rem -= take;
          totalMasked += take;
          const maskedLabel = `${op.name} (${freqTag})`;
          w.maskedChildren.push({ operationId: op.id, category: cat, sec: take, label: maskedLabel, ...(isShared ? { shared: true } : {}) });
          addToBar(bar, op.id, cat, take, 0, maskedLabel, true, isShared, w.opId);
          bar.maskedManual += take;
        }
      }
      if (maskedVarAsk > EPS) {
        pendingMaskedVars.push({ opId: op.id, barKey: key, windows: targetWindows, ask: maskedVarAsk });
      }
      if (seqBase > EPS) {
        addToBar(bar, op.id, cat, seqBase, seqVar, op.name, false, isShared);
        addVariantLoad(key, op.id, (seqBase + seqVar) / Math.max(EPS, vm || 1));
      } else if (seqVar > EPS) {
        bar.variation += seqVar;
        addVariantLoad(key, op.id, seqVar / Math.max(EPS, vm || 1));
      }
      if (rem > EPS) {
        const lastW = targetWindows[targetWindows.length - 1]!;
        const ovLabel = totalMasked > EPS ? `${op.name} (dépassement)` : op.name;
        const ovSeg: YamSegment = { operationId: op.id, category: cat, sec: rem, label: ovLabel, ...(isShared ? { shared: true } : {}) };
        lastW.overflowSegs.push(ovSeg);
        if (cat === 'VA') bar.va += rem;
        else if (cat === 'NNVA') bar.nnva += rem;
        else if (cat === 'MUDA') bar.muda += rem;
        else if (cat === 'MACHINE') bar.machine += rem;
        else bar.offCycle += rem;
        addVariantLoad(key, op.id, rem / Math.max(EPS, vm || 1));
      }
    } else if (cat === 'MACHINE') {
      const mw = machineTimeByOp.get(op.id);
      const isClusterHost = !!mw && mw.parallelMachines.length >= 2;
      const hostBase = isClusterHost ? mw.sec : effBase;
      const hostLabel = isClusterHost ? mw.parallelMachines.map(pm => pm.label).join(' // ') : undefined;
      const seg = addToBar(bar, op.id, cat, hostBase, effVar, hostLabel, false, isShared);
      if (mw) mw.segRef = seg;
      addVariantLoad(key, op.id, (isClusterHost ? hostBase / Math.max(EPS, vm || 1) : rawBase) + rawVar);
    } else {
      addToBar(bar, op.id, cat, effBase, effVar, undefined, false, isShared);
      addVariantLoad(key, op.id, rawBase + rawVar);
    }
  }

  // Pass 2: Cascade masked variation across target machine windows, attach maskedChildren/parallelMachines/machineWaitSec,
  // and order bar segments: non-masked manual -> machine window (with overflow right above it) -> off-cycle.
  for (const pmv of pendingMaskedVars) {
    let rem = pmv.ask;
    for (const w of pmv.windows) {
      if (rem <= EPS) break;
      const freeAfterLrt = Math.max(0, w.sec - Math.min(w.sec, w.used) - w.maskedVarUsed);
      const take = Math.min(rem, freeAfterLrt);
      if (take > EPS) {
        w.maskedVarUsed += take;
        rem -= take;
      }
    }
    if (rem > EPS) {
      const lastW = pmv.windows[pmv.windows.length - 1]!;
      lastW.overflowSegs.push({
        operationId: pmv.opId,
        category: 'MUDA',
        sec: rem,
        label: 'Variation masquée (dépassement)',
        isVariation: true,
      });
      const bar = bars.get(pmv.barKey);
      if (bar) bar.maskedVariationOverflow = (bar.maskedVariationOverflow ?? 0) + rem;
      addVariantLoad(pmv.barKey, pmv.opId, rem / Math.max(EPS, variantMult(pmv.opId) || 1));
    }
  }

  const allWindows: MachineWindow[] = [
    ...machineTimeByOp.values(),
    ...seqWindowByOp.values(),
  ];
  const machinesByBar = new Map<string, MachineWindow[]>();
  for (const mw of allWindows) {
    if (!mw.segRef) continue;
    const freeAfterLrt = Math.max(0, mw.sec - Math.min(mw.sec, mw.used));
    const maskedVarInWindow = Math.min(mw.maskedVarUsed, freeAfterLrt);
    const bar = bars.get(mw.barKey);
    if (mw.parallelMachines.length >= 2) {
      mw.segRef.parallelMachines = mw.parallelMachines;
    }
    if (mw.maskedChildren.length > 0 || maskedVarInWindow > EPS) {
      if (mw.maskedChildren.length > 0) mw.segRef.maskedChildren = mw.maskedChildren;
      if (maskedVarInWindow > EPS) mw.segRef.maskedVariationSec = maskedVarInWindow;
      const waitSec = Math.max(0, freeAfterLrt - maskedVarInWindow);
      mw.segRef.machineWaitSec = waitSec;
      if (bar) {
        bar.machineWait += waitSec;
        if (maskedVarInWindow > EPS) bar.maskedVariation = (bar.maskedVariation ?? 0) + maskedVarInWindow;
      }
    }
    const list = machinesByBar.get(mw.barKey) ?? [];
    list.push(mw);
    machinesByBar.set(mw.barKey, list);
  }

  for (const b of bars.values()) {
    const barMachines = machinesByBar.get(b.key);
    if (barMachines && barMachines.some(m => m.maskedChildren.length > 0 || m.overflowSegs.length > 0 || m.parallelMachines.length > 0)) {
      const overflowBySeg = new Map<YamSegment, YamSegment[]>();
      for (const m of barMachines) {
        if (m.segRef && m.overflowSegs.length > 0) overflowBySeg.set(m.segRef, m.overflowSegs);
      }
      const maskedCompat = b.segments.filter(s => s.masked);
      const offSegs = b.segments.filter(s => !s.masked && s.category === 'OFFCYCLE');
      const ordered: YamSegment[] = [];
      const pushWithOverflow = (seg: YamSegment) => {
        ordered.push(seg);
        const ovs = overflowBySeg.get(seg);
        if (ovs && ovs.length) {
          for (const ov of ovs) pushWithOverflow(ov);
        }
      };
      for (const s of b.segments) {
        if (s.masked || s.category === 'OFFCYCLE') continue;
        pushWithOverflow(s);
      }
      ordered.push(...offSegs, ...maskedCompat);
      b.segments = ordered;
    }
    b.manual = b.va + b.nnva + b.muda + b.offCycle + b.maskedManual;
    b.total = b.va + b.nnva + b.muda + b.machine + b.offCycle + b.variation + (b.maskedVariationOverflow ?? 0);
    const fsSet = barFlowShares.get(b.key);
    if (!sc && opts.branchBasis !== 'local' && fsSet && fsSet.size === 1) {
      const fs = [...fsSet][0]!;
      if (fs > 0 && fs < 0.999) b.flowShare = fs;
    }
    if (hasVariants) {
      const vLoads = barVarLoads.get(b.key);
      if (vLoads && vLoads.length) {
        let minV = Infinity; let maxV = -Infinity; let maxIdx = 0;
        vLoads.forEach((v, idx) => {
          if (v < minV) minV = v;
          if (v > maxV) { maxV = v; maxIdx = idx; }
        });
        b.variantMinTotal = Number.isFinite(minV) ? minV : 0;
        b.variantMaxTotal = Number.isFinite(maxV) ? maxV : 0;
        b.peakVariantCode = variants[maxIdx]?.code;
      } else {
        b.variantMinTotal = b.total;
        b.variantMaxTotal = b.total;
      }
    }
  }
  if (opts.future && (project.kaizen.simSteps?.length ?? 0) > 0) {
    for (const step of project.kaizen.simSteps!) {
      const dur = Number.isFinite(step.durationSec) ? Math.max(0, step.durationSec) : 0;
      if (dur <= EPS) continue;
      const barKey = opts.view === 'operator'
        ? (step.operatorId || project.operators[0]?.id || UNASSIGNED)
        : (step.stationId || (step.stationName ? `simst-${step.id}` : UNASSIGNED));
      const barLabel = opts.view === 'operator'
        ? (project.operators.find(o => o.id === barKey)?.name ?? project.kaizen.virtualBars.find(v => v.id === barKey)?.name ?? 'Sim Operator')
        : (project.stations.find(s => s.id === barKey)?.name ?? step.stationName ?? step.name);
      const b = ensure(barKey, barLabel, 'virtual');
      b.segments.push({
        operationId: step.id,
        category: step.category,
        sec: dur,
        label: `${step.name} (Sim)`,
      });
      if (step.category === 'VA') b.va += dur;
      else if (step.category === 'NNVA') b.nnva += dur;
      else if (step.category === 'MUDA') b.muda += dur;
      else if (step.category === 'MACHINE') b.machine += dur;
      if (step.category !== 'MACHINE') b.manual += dur;
      b.total += dur;
      if (hasVariants) {
        if (b.variantMinTotal !== undefined) b.variantMinTotal += dur;
        if (b.variantMaxTotal !== undefined) b.variantMaxTotal += dur;
      }
    }
  }
  // Inject intra-station CPM sync wait for multi_manned (Bi-Face) stations in station view
  if (multiMannedSplitStations.size > 0) {
    const simTaktTmp = opts.future && project.kaizen.simTaktSec && project.kaizen.simTaktSec > 0 ? project.kaizen.simTaktSec : 0;
    const durByOpId: Record<string, number> = {};
    for (const op of sorted) {
      if (op.scope !== 'cyclic') continue;
      const prev = computeOpKaizen(project, op, opts.metric, analysis, !!k);
      const stId = primaryStation(project, op) || op.defaultStationId || '';
      const par = Math.max(1, topo.stationParallel[stId] ?? 1);
      durByOpId[op.id] = (prev.afterSec * (topo.opFlowShare[op.id] ?? 1)) / par;
    }
    for (const stId of multiMannedSplitStations) {
      const stOps = sorted.filter(o => o.scope === 'cyclic' && (primaryStation(project, o) || o.defaultStationId) === stId);
      const m = computeIntraStationMakespan(stOps, durByOpId, !!opts.future, project);
      for (const [oprId, sum] of Object.entries(m.byOperator)) {
        if (sum.syncWaitSec > EPS) {
          const b = bars.get(`${stId}::${oprId}`);
          if (b) {
            addToBar(b, '__sync', 'MUDA', sum.syncWaitSec, 0, 'Sync wait');
            b.manual += sum.syncWaitSec;
            b.total += sum.syncWaitSec;
          }
        }
      }
    }
    void simTaktTmp;
  }

  const list = order.map(x => bars.get(x)!).filter(b => b.key !== UNASSIGNED || b.total > 0);
  if (bars.has(OFF_STATION)) { const i = list.findIndex(b => b.key === OFF_STATION); if (i >= 0) list.push(list.splice(i, 1)[0]!); }

  const simTakt = opts.future && project.kaizen.simTaktSec && project.kaizen.simTaktSec > 0 ? project.kaizen.simTaktSec : 0;
  const taktSec = simTakt > 0 ? simTakt : sc && sc.taktSeconds > 0 ? sc.taktSeconds : computeTakt(project.takt).taktSec;
  const core = list.filter(b => b.kind !== 'support' && b.total > EPS);
  const bottleneck = core.reduce<YamBar | undefined>((m, b) => (!m || b.total > m.total ? b : m), undefined);
  const sumLoad = core.reduce((s, b) => s + b.total, 0);
  const lbe = bottleneck && bottleneck.total > 0 ? (sumLoad / (core.length * bottleneck.total)) * 100 : 0;
  const manualAll = list.reduce((s, b) => s + b.manual, 0);
  const baseAll = list.reduce((s, b) => s + b.va + b.nnva + b.muda + b.machine + b.offCycle, 0);
  const headRaw = taktSec > 0 ? manualAll / taktSec : 0;
  const useTopoBottleneck = !sc && opts.metric === 'lrt' && topo.hasNonTrivialTopology && opts.branchBasis !== 'local' && (topo.flowGroups.length > 0 || topo.conwipPallets !== undefined || multiMannedSplitStations.size > 0);
  const reportedBottleneck = useTopoBottleneck && topo.effectiveBottleneckSec > EPS ? Math.max(topo.effectiveBottleneckSec, bottleneck?.total ?? 0) : (bottleneck?.total ?? 0);
  const barsOver = taktSec > 0 ? core.filter(b => {
    const refTakt = opts.branchBasis === 'local' && b.localTaktSec ? b.localTaktSec : taktSec;
    return b.total > refTakt + EPS;
  }).length : 0;
  return {
    bars: list,
    kpis: {
      bottleneckSec: reportedBottleneck, bottleneckKey: bottleneck?.key, sumLoad, lbePct: Math.min(100, lbe),
      headcountRaw: headRaw, headcount: Math.max(0, Math.ceil(headRaw - 1e-9)),
      vaPct: baseAll > 0 ? (list.reduce((s, b) => s + b.va, 0) / baseAll) * 100 : 0,
      offCyclePct: baseAll > 0 ? (list.reduce((s, b) => s + b.offCycle, 0) / baseAll) * 100 : 0,
      savingsSec: list.reduce((s, b) => s + b.muda + b.variation + (b.maskedVariationOverflow ?? 0), 0), taktSec,
      barsOverTakt: barsOver,
      ...(topo.hasNonTrivialTopology ? {
        effectiveBottleneckSec: topo.effectiveBottleneckSec,
        bottleneckLabel: topo.bottleneckLabel,
        bottleneckKind: topo.bottleneckKind,
      } : {}),
    },
  };
}

export interface SimulatedMudaRow { key: string; name: string; beforeSec: number; afterSec: number; gainSec: number; reductionPct: number; unexplained: boolean; }

/** Compute Before vs Simulated After lost time per Muda category (using muda_note PDCA links, kaizen.mudaReductionPct & enabled PDCA actions). */
export function computeSimulatedPareto(project: Project, analysis: Analysis = analyze(project)): SimulatedMudaRow[] {
  const k = project.kaizen;
  return analysis.pareto.map(r => {
    if (r.unexplained) return { key: r.key, name: r.name, beforeSec: r.lostSec, afterSec: r.lostSec, gainSec: 0, reductionPct: 0, unexplained: true };
    let remaining = r.lostSec;
    for (const act of k.pdca ?? []) {
      if (!act.enabled || !isMudaNotePdca(act) || act.mudaTagId !== r.key) continue;
      const grp = findMudaGroupForPdca(act, analysis);
      if (!grp || grp.paretoLostSec <= EPS) continue;
      const targetSec = Math.min(remaining, grp.paretoLostSec);
      const cut = act.reductionMode === 'pct'
        ? targetSec * (clamp(act.reductionValue, 0, 100) / 100)
        : Math.min(targetSec, Math.max(0, act.reductionValue));
      remaining = Math.max(0, remaining - cut);
    }
    const sliderPct = clamp(k.mudaReductionPct?.[r.key] ?? 0, 0, 100);
    let after = remaining * (1 - sliderPct / 100);
    for (const act of k.pdca ?? []) {
      if (!act.enabled || isMudaNotePdca(act) || act.mudaTagId !== r.key) continue;
      if (act.reductionMode === 'pct') after = Math.max(0, after * (1 - clamp(act.reductionValue, 0, 100) / 100));
      else after = Math.max(0, after - Math.max(0, act.reductionValue));
    }
    const gain = Math.max(0, r.lostSec - after);
    return { key: r.key, name: r.name, beforeSec: r.lostSec, afterSec: after, gainSec: gain, reductionPct: r.lostSec > 0 ? (gain / r.lostSec) * 100 : 0, unexplained: false };
  });
}

/**
 * Exact optimal contiguous partition (Painter's Partition DP):
 * assigns each weight[i] to a bucket in [0..min(k, n)-1] preserving sequence order
 * while strictly minimizing the maximum bucket sum (bottleneck).
 */
export function balanceSequence(weights: number[], k: number): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const m = Math.max(1, Math.min(Math.floor(k), n));
  if (m === 1) return new Array(n).fill(0);
  if (m === n) return weights.map((_, i) => i);

  const pref = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) pref[i + 1] = pref[i]! + Math.max(0, weights[i]!);

  const dp: Float64Array[] = Array.from({ length: m + 1 }, () => new Float64Array(n + 1).fill(Infinity));
  const cut: Int32Array[] = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = 1; i <= n; i++) dp[1]![i] = pref[i]!;

  for (let g = 2; g <= m; g++) {
    for (let i = g; i <= n; i++) {
      let best = Infinity; let bestJ = g - 1;
      for (let j = g - 1; j < i; j++) {
        const val = Math.max(dp[g - 1]![j]!, pref[i]! - pref[j]!);
        if (val < best - 1e-12) { best = val; bestJ = j; }
      }
      dp[g]![i] = best;
      cut[g]![i] = bestJ;
    }
  }

  const out = new Array<number>(n).fill(0);
  let i = n;
  for (let g = m; g >= 1; g--) {
    const start = g === 1 ? 0 : cut[g]![i]!;
    for (let idx = start; idx < i; idx++) out[idx] = g - 1;
    i = start;
  }
  return out;
}

/** Generate optimally balanced Shojinka staffing scenarios from 1 up to maxOperators using Kaizen Future times (respects PERT precedence order). */
export function generateStaffingScenarios(
  project: Project,
  maxOperators: number,
  opts: Pick<YamOptions, 'metric' | 'includeOffCycle' | 'showMachine'>,
  analysis: Analysis = analyze(project),
): StaffingScenario[] {
  const showMachine = opts.showMachine ?? false;
  const cyclicOrdered = topologicalSortOps(project.operations.filter(o => o.scope === 'cyclic')).order;
  const offCycleOrdered = project.operations.filter(o => o.scope === 'off_cycle').sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const ops = [...cyclicOrdered, ...offCycleOrdered]
    .filter(op => {
      const isOff = op.scope === 'off_cycle';
      if (isOff && !opts.includeOffCycle) return false;
      if (!isOff && op.category === 'MACHINE' && !showMachine) return false;
      if (project.kaizen.eliminateMuda && op.category === 'MUDA' && !isOff) return false;
      return true;
    });
  if (!ops.length) return [];
  const weights = ops.map(op => {
    const stId = primaryStation(project, op);
    const par = stId ? Math.max(1, Math.floor(project.kaizen.stationParallel?.[stId] ?? 1)) : 1;
    return computeOpKaizen(project, op, opts.metric, analysis, true).afterSec / par;
  });
  const cap = clamp(Math.floor(maxOperators), 1, Math.min(12, ops.length));
  const out: StaffingScenario[] = [];
  for (let n = 1; n <= cap; n++) {
    const buckets = balanceSequence(weights, n);
    const moves: Record<string, string> = {};
    const sums = new Float64Array(n);
    ops.forEach((op, idx) => {
      const b = buckets[idx]!;
      moves[op.id] = scenarioBarKey(b + 1);
      sums[b] = sums[b]! + weights[idx]!;
    });
    const bottleneck = Math.max(0, ...sums);
    const taktSeconds = Math.ceil(bottleneck * 10) / 10;
    out.push({
      id: `sc-${n}op`,
      name: `${n} Operator${n > 1 ? 's' : ''}`,
      operatorCount: n,
      taktSeconds,
      moves,
    });
  }
  return out;
}

/**
 * Auto-balance operations belonging to Shared / Baton Zone stations (`sharedOperatorIds.length >= 2`):
 * assigns each shared-station operation (in PERT topological order) to the eligible operator
 * with the lowest current load while respecting non-buffered PERT precedence order.
 */
export function autoBalanceSharedZones(
  project: Project,
  opts: Pick<YamOptions, 'metric' | 'includeOffCycle'>,
  analysis: Analysis = analyze(project),
): Record<string, string> {
  const moves: Record<string, string> = { ...project.kaizen.moves };
  const sharedStations = new Map(project.stations.filter(s => (s.sharedOperatorIds?.length ?? 0) >= 2).map(s => [s.id, s.sharedOperatorIds!]));
  if (!sharedStations.size) return moves;

  const opRank = new Map<string, number>();
  project.operators.forEach((o, i) => opRank.set(o.id, i));
  const opById = new Map(project.operations.map(o => [o.id, o]));
  const loads = new Map<string, number>();
  project.operators.forEach(o => loads.set(o.id, 0));

  const cyclicOrdered = topologicalSortOps(project.operations.filter(o => o.scope === 'cyclic')).order;
  const offCycleOrdered = project.operations.filter(o => o.scope === 'off_cycle').sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const allOps = [...cyclicOrdered, ...offCycleOrdered];

  const assignedOp = new Map<string, string>();
  const sharedOps: { op: Operation; eligible: string[]; dur: number }[] = [];
  for (const op of allOps) {
    const isOff = op.scope === 'off_cycle';
    if (isOff && !opts.includeOffCycle) continue;
    if (!isOff && op.category === 'MACHINE') continue;
    if (project.kaizen.eliminateMuda && op.category === 'MUDA' && !isOff) continue;
    const stId = primaryStation(project, op);
    const par = stId ? Math.max(1, Math.floor(project.kaizen.stationParallel?.[stId] ?? 1)) : 1;
    const dur = computeOpKaizen(project, op, opts.metric, analysis, true).afterSec / par;
    const eligible = stId ? sharedStations.get(stId) : undefined;
    if (eligible && eligible.length >= 2) {
      sharedOps.push({ op, eligible, dur });
    } else {
      const opKey = moves[op.id] || primaryOperator(project, op) || UNASSIGNED;
      assignedOp.set(op.id, opKey);
      loads.set(opKey, (loads.get(opKey) ?? 0) + dur);
    }
  }

  for (const { op, eligible, dur } of sharedOps) {
    // Respect unbuffered PERT predecessors: cannot assign to an operator with rank < pred's operator rank
    let minRank = 0;
    for (const pid of op.predecessorIds ?? []) {
      const predOp = opById.get(pid);
      if (!predOp || isDecoupledByBuffer(project, predOp, op, true)) continue;
      const pOpKey = assignedOp.get(pid) ?? moves[pid] ?? primaryOperator(project, predOp);
      if (pOpKey && opRank.has(pOpKey)) minRank = Math.max(minRank, opRank.get(pOpKey)!);
    }
    const validEligible = eligible.filter(eid => (opRank.get(eid) ?? 0) >= minRank);
    const pool = validEligible.length ? validEligible : eligible;
    let best = pool[0]!;
    let bestLoad = loads.get(best) ?? 0;
    for (const eid of pool) {
      const l = loads.get(eid) ?? 0;
      if (l < bestLoad - EPS) { best = eid; bestLoad = l; }
    }
    moves[op.id] = best;
    assignedOp.set(op.id, best);
    loads.set(best, bestLoad + dur);
  }
  return moves;
}

/**
 * Constraint-aware line balancing via Ranked Positional Weight (RPW):
 * respects PERT precedence DAG (unless decoupled by a WIP buffer), honors `fixedStation`
 * monument operations, and balances workloads across existing operators or stations vs target Takt.
 */
export function autoBalanceRpw(
  project: Project,
  opts: { view: YamView; metric: YamMetric; targetTaktSec?: number; includeOffCycle?: boolean; showMachine?: boolean },
  analysis: Analysis = analyze(project),
): Record<string, string> {
  const moves: Record<string, string> = { ...project.kaizen.moves };
  const barKeys = opts.view === 'operator'
    ? project.operators.map(o => o.id)
    : [...project.stations].sort((a, b) => a.order - b.order).map(s => s.id);
  if (barKeys.length < 2) return moves;

  const barRank = new Map<string, number>();
  barKeys.forEach((k, i) => barRank.set(k, i));
  const showMachine = opts.showMachine ?? opts.view === 'station';
  const takt = opts.targetTaktSec && opts.targetTaktSec > 0 ? opts.targetTaktSec : computeTakt(project.takt).taktSec;

  const cyclicAll = topologicalSortOps(project.operations.filter(o => o.scope === 'cyclic')).order;
  const cyclic = cyclicAll.filter(op => {
    if (op.category === 'MACHINE' && !showMachine) return false;
    if (project.kaizen.eliminateMuda && op.category === 'MUDA') return false;
    return true;
  });
  const opById = new Map(cyclic.map(o => [o.id, o]));
  const durMap = new Map<string, number>();
  for (const op of cyclic) {
    const stId = primaryStation(project, op);
    const par = stId ? Math.max(1, Math.floor(project.kaizen.stationParallel?.[stId] ?? 1)) : 1;
    durMap.set(op.id, computeOpKaizen(project, op, opts.metric, analysis, true).afterSec / par);
  }

  // Build adjacency and compute Ranked Positional Weight (own duration + all transitive successors)
  const succs = new Map<string, string[]>();
  const preds = new Map<string, string[]>();
  const indeg = new Map<string, number>();
  for (const op of cyclic) { succs.set(op.id, []); preds.set(op.id, []); indeg.set(op.id, 0); }
  for (const op of cyclic) {
    for (const pid of op.predecessorIds ?? []) {
      if (!opById.has(pid) || pid === op.id) continue;
      succs.get(pid)!.push(op.id);
      preds.get(op.id)!.push(pid);
      indeg.set(op.id, (indeg.get(op.id) ?? 0) + 1);
    }
  }
  const rpw = new Map<string, number>();
  for (const op of cyclic) {
    const seen = new Set<string>([op.id]);
    const stack = [...(succs.get(op.id) ?? [])];
    let w = durMap.get(op.id) ?? 0;
    while (stack.length) {
      const sid = stack.pop()!;
      if (seen.has(sid)) continue;
      seen.add(sid);
      w += durMap.get(sid) ?? 0;
      for (const nxt of succs.get(sid) ?? []) stack.push(nxt);
    }
    rpw.set(op.id, w);
  }

  // Pre-reserve fixed operations on their monument bar
  const fixedBarIdx = new Map<string, number>();
  const loads = new Array<number>(barKeys.length).fill(0);
  for (const op of cyclic) {
    if (!op.fixedStation) continue;
    const orig = opts.view === 'operator' ? (primaryOperator(project, op) ?? barKeys[0]!) : (primaryStation(project, op) ?? barKeys[0]!);
    const idx = barRank.get(orig) ?? 0;
    fixedBarIdx.set(op.id, idx);
    loads[idx] = loads[idx]! + (durMap.get(op.id) ?? 0);
  }

  const assignedBarIdx = new Map<string, number>();
  const ready = cyclic.filter(o => (indeg.get(o.id) ?? 0) === 0);
  const placed = new Set<string>();

  while (ready.length) {
    ready.sort((a, b) => ((rpw.get(b.id) ?? 0) - (rpw.get(a.id) ?? 0)) || (a.sequenceOrder - b.sequenceOrder));
    const cur = ready.shift()!;
    if (placed.has(cur.id)) continue;
    placed.add(cur.id);

    let chosenIdx = 0;
    if (fixedBarIdx.has(cur.id)) {
      chosenIdx = fixedBarIdx.get(cur.id)!;
    } else {
      let minIdx = 0;
      for (const pid of preds.get(cur.id) ?? []) {
        const pOp = opById.get(pid);
        if (!pOp || isDecoupledByBuffer(project, pOp, cur, true)) continue;
        const pIdx = assignedBarIdx.get(pid);
        if (pIdx !== undefined) minIdx = Math.max(minIdx, pIdx);
      }
      // Also cap by any unbuffered fixed downstream descendant so fixed monument precedence holds
      let maxIdx = barKeys.length - 1;
      const seenSucc = new Set<string>();
      const q = [...(succs.get(cur.id) ?? [])];
      while (q.length) {
        const sid = q.shift()!;
        if (seenSucc.has(sid)) continue;
        seenSucc.add(sid);
        const sOp = opById.get(sid);
        if (sOp && fixedBarIdx.has(sid) && !isDecoupledByBuffer(project, cur, sOp, true)) {
          maxIdx = Math.min(maxIdx, fixedBarIdx.get(sid)!);
        }
        for (const nxt of succs.get(sid) ?? []) q.push(nxt);
      }
      if (maxIdx < minIdx) maxIdx = barKeys.length - 1;

      const d = durMap.get(cur.id) ?? 0;
      let fitIdx = -1;
      if (takt > EPS) {
        for (let idx = minIdx; idx <= maxIdx; idx++) {
          if (loads[idx]! + d <= takt + EPS) { fitIdx = idx; break; }
        }
      }
      if (fitIdx >= 0) {
        chosenIdx = fitIdx;
      } else {
        chosenIdx = minIdx;
        for (let idx = minIdx + 1; idx <= maxIdx; idx++) {
          if (loads[idx]! < loads[chosenIdx]! - EPS) chosenIdx = idx;
        }
      }
      loads[chosenIdx] = loads[chosenIdx]! + d;
    }
    assignedBarIdx.set(cur.id, chosenIdx);
    moves[cur.id] = barKeys[chosenIdx]!;

    for (const sid of succs.get(cur.id) ?? []) {
      const nextDeg = (indeg.get(sid) ?? 1) - 1;
      indeg.set(sid, nextDeg);
      if (nextDeg === 0 && !placed.has(sid)) ready.push(opById.get(sid)!);
    }
  }

  // Fallback for any cycle-blocked ops
  for (const op of cyclic) {
    if (placed.has(op.id)) continue;
    const idx = fixedBarIdx.get(op.id) ?? loads.indexOf(Math.min(...loads));
    moves[op.id] = barKeys[Math.max(0, idx)]!;
    if (!fixedBarIdx.has(op.id)) loads[Math.max(0, idx)]! += durMap.get(op.id) ?? 0;
  }

  // Optionally balance off-cycle ops in operator view (preserve Water Spider / virtual bar delegations)
  if (opts.includeOffCycle && opts.view === 'operator') {
    const virtualIds = new Set(project.kaizen.virtualBars.map(v => v.id));
    const offOps = project.operations.filter(o => o.scope === 'off_cycle').sort((a, b) => a.sequenceOrder - b.sequenceOrder);
    for (const op of offOps) {
      if (op.fixedStation) continue;
      const existingMove = project.kaizen.moves[op.id];
      if (existingMove && (virtualIds.has(existingMove) || existingMove.startsWith('ws-'))) {
        moves[op.id] = existingMove;
        continue;
      }
      const d = computeOpKaizen(project, op, opts.metric, analysis, true).afterSec;
      let bestIdx = 0;
      for (let i = 1; i < barKeys.length; i++) if (loads[i]! < loads[bestIdx]! - EPS) bestIdx = i;
      moves[op.id] = barKeys[bestIdx]!;
      loads[bestIdx] = loads[bestIdx]! + d;
    }
  }

  return moves;
}

export interface ScenarioEval {
  scenario: StaffingScenario;
  yam: YamResult;
  perHourNet: number;
  perShiftNet: number;
  weeklyNet: number;
  overTakt: boolean;
}

/** Evaluate a staffing scenario's Yamazumi KPIs and net capacity under the project's active shift regime. */
export function evaluateScenario(
  project: Project,
  scenario: StaffingScenario,
  opts: Pick<YamOptions, 'metric' | 'includeOffCycle' | 'showMachine'>,
  analysis: Analysis = analyze(project),
): ScenarioEval {
  const yam = computeYamazumi(project, { view: 'operator', metric: opts.metric, includeOffCycle: opts.includeOffCycle, showMachine: opts.showMachine, future: true, scenario }, analysis);
  const cap = computeCapacity(project.takt, yam.kpis.bottleneckSec, { meetsPct: project.methodology?.capacityMeetsPct, nearPct: project.methodology?.capacityNearPct });
  const active = cap.rows.find(r => r.regime.id === project.takt.activeRegime) ?? cap.rows[0];
  return {
    scenario,
    yam,
    perHourNet: active?.perHourNet ?? 0,
    perShiftNet: active?.perShiftNet ?? 0,
    weeklyNet: active?.weeklyNet ?? 0,
    overTakt: scenario.taktSeconds > 0 && yam.kpis.bottleneckSec > scenario.taktSeconds + EPS,
  };
}

/** Future-state helper: create a Water Spider (or reuse an existing support operator) and move non-SMED off-cycle tasks onto it. */
export function addWaterSpider(project: Project, view: YamView): KaizenState {
  const k = project.kaizen;
  const supportOp = view === 'operator' ? project.operators.find(o => o.role === 'support') : undefined;
  const targetId = supportOp?.id ?? (k.virtualBars.find(v => v.id.startsWith('ws-'))?.id ?? `ws-${k.virtualBars.length + 1}`);
  const virtualBars = supportOp || k.virtualBars.some(v => v.id === targetId)
    ? k.virtualBars
    : [...k.virtualBars, { id: targetId, name: view === 'operator' ? 'Water Spider' : 'Support Station' }];
  const moves = { ...k.moves };
  for (const op of project.operations) {
    if (op.scope === 'off_cycle' && op.frequencyConfig?.mode !== 'per_changeover') {
      moves[op.id] = targetId;
    }
  }
  return { ...k, active: true, virtualBars, moves };
}
export function moveOperation(k: KaizenState, operationId: string, barKey: string): KaizenState {
  return { ...k, active: true, moves: { ...k.moves, [operationId]: barKey } };
}
export function resetKaizen(): KaizenState {
  return { active: false, moves: {}, virtualBars: [], eliminateMuda: false, eliminateVariation: false, targetTimes: {}, reductionPct: {}, mudaReductionPct: {}, splits: {}, stationParallel: {}, maskedOverrides: {}, pdca: [], scenarios: [], activeScenarioId: undefined, shiftScenarios: {}, vsmWipOverrides: {}, layoutBlocks: undefined, simTaktSec: undefined, simSteps: undefined, simBuffers: undefined };
}
