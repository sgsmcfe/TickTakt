import {
  referenceBaseSec,
  standardizeManualSec,
  type Analysis,
  type MudaNoteGroup,
} from './statistics';
import { clamp, EPS } from './timeFormat';
import type { Operation, PdcaAction, Project } from '../types/domain';

export type YamMetric = 'lrt' | 'lrt_var' | 'mean' | 'max';

export interface OpKaizenPreview {
  beforeBase: number;
  beforeVariation: number;
  beforeSec: number;
  /** Non-value-added / Muda portion of this operation (for VA ops = variation/excess vs LRT; for NNVA/MUDA/Off-cycle = full time). */
  nvaSec: number;
  pdcaGainSec: number;
  afterBase: number;
  afterVariation: number;
  afterSec: number;
  gainSec: number;
}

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

/**
 * Single Source of Truth for station parallel count (×N):
 * - In T0 Measured (`future === false`), respects baseline `station.parallelCount` (>= 1).
 * - In Simulation (`future === true`), applies `kaizen.stationParallel[stationId]` if set, else baseline `station.parallelCount`.
 */
export function effectiveStationParallel(project: Project, stationId: string | undefined, future: boolean): number {
  if (!stationId) return 1;
  const k = future ? project.kaizen : undefined;
  const simPar = k?.stationParallel?.[stationId];
  if (simPar !== undefined && Number.isFinite(simPar) && simPar >= 1) return Math.floor(simPar);
  const st = project.stations.find(s => s.id === stationId)
    ?? (future ? (project.kaizen.simStations ?? []).find(s => s.id === stationId) : undefined);
  return Math.max(1, Math.floor(st?.parallelCount ?? 1));
}

/**
 * Single Source of Truth for Mixed-Model product variant multiplier:
 * Applied symmetrically in T0 Measured and Simulation whenever `project.variants` is non-empty
 * and `mode !== 'off'`.
 */
export function effectiveVariantMult(
  project: Project,
  opId: string,
  mode: 'off' | 'weighted' | 'peak' | string = 'weighted',
): number {
  const variants = project.variants ?? [];
  if (!variants.length || mode === 'off') return 1;
  if (mode === 'peak') return Math.max(0, ...variants.map(v => v.opMultipliers?.[opId] ?? 1));
  if (mode !== 'weighted') {
    const target = variants.find(v => v.id === mode);
    if (target) return Math.max(0, target.opMultipliers?.[opId] ?? 1);
  }
  const totalMix = variants.reduce((s, v) => s + Math.max(0, v.mixPct), 0);
  if (totalMix > EPS) {
    return variants.reduce((s, v) => s + (Math.max(0, v.mixPct) / totalMix) * Math.max(0, v.opMultipliers?.[opId] ?? 1), 0);
  }
  return variants.reduce((s, v) => s + Math.max(0, v.opMultipliers?.[opId] ?? 1), 0) / variants.length;
}

/**
 * Single Source of Truth: compute Before / NVA / PDCA gain / After times for a single operation
 * under the given Yamazumi metric & Kaizen state.
 */
export function computeOpKaizen(
  project: Project,
  op: Operation,
  metric: YamMetric,
  analysis: Analysis,
  applyKaizen: boolean,
): OpKaizenPreview {
  const isOff = op.scope === 'off_cycle';
  let beforeBase = 0;
  let beforeVariation = 0;
  if (isOff) {
    beforeBase = standardizeManualSec(analysis.offCycle[op.id]?.unitSec ?? 0, op.category, project.methodology, op);
  } else {
    const s = analysis.ops[op.id];
    if (s) {
      switch (metric) {
        case 'lrt':
          beforeBase = referenceBaseSec(s, op, project.methodology);
          break;
        case 'lrt_var':
          beforeBase = referenceBaseSec(s, op, project.methodology);
          beforeVariation = standardizeManualSec(s.meanExcess, op.category, project.methodology, op);
          break;
        case 'mean':
          beforeBase = standardizeManualSec(s.mean, op.category, project.methodology, op);
          break;
        case 'max':
          beforeBase = standardizeManualSec(s.max, op.category, project.methodology, op);
          break;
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
    return {
      beforeBase,
      beforeVariation,
      beforeSec,
      nvaSec,
      pdcaGainSec: 0,
      afterBase: beforeBase,
      afterVariation: beforeVariation,
      afterSec: beforeSec,
      gainSec: 0,
    };
  }

  const k = project.kaizen;
  if (k.eliminateMuda && op.category === 'MUDA' && !isOff) {
    return {
      beforeBase,
      beforeVariation,
      beforeSec,
      nvaSec,
      pdcaGainSec: 0,
      afterBase: 0,
      afterVariation: 0,
      afterSec: 0,
      gainSec: beforeSec,
    };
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
      if (!isVa && !isMachine && typeof pct === 'number' && Number.isFinite(pct) && pct > 0) {
        b = Math.max(0, b * (1 - clamp(pct, 0, 100) / 100));
      }
      afterBase = b;
    }
    afterVariation = 0;
  }

  const afterSec = afterBase + afterVariation;
  return {
    beforeBase,
    beforeVariation,
    beforeSec,
    nvaSec,
    pdcaGainSec,
    afterBase,
    afterVariation,
    afterSec,
    gainSec: Math.max(0, beforeSec - afterSec),
  };
}
