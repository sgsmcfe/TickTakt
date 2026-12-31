import type { PdcaAction, PdcaSource, Project } from '../types/domain';
import { defaultCosting } from '../data/defaults';
import { analyze, primaryStation, standardizeManualSec, type Analysis } from './statistics';
import { computeYamazumi, findMudaGroupForPdca, isMudaNotePdca, type YamMetric } from './yamazumi';
import { resolveEffectiveTopology } from './topology';
import { computeSmed } from './smed';
import { computeVsm } from './vsm';
import { demandPerWeek } from './capacity';
import { clamp, EPS, safe } from './timeFormat';

export interface PdcaActionImpact {
  actionId: string;
  source: PdcaSource;
  enabled: boolean;
  cycleDeltaSecPerPc: number;
  bottleneckDeltaSec: number;
  smedDeltaSecPerChangeover: number;
  vsmLeadDeltaSec: number;
  vsmWipDeltaPcs: number;
  annualLaborHoursSaved: number;
  annualSmedHoursSaved: number;
  annualLaborSavings: number;
  annualSmedSavings: number;
  /** Separate bottleneck machine capacity hours unlocked (when reducing a MACHINE bottleneck without direct labor delta). */
  annualMachineCapacityHoursSaved?: number;
  /** Separate machine bottleneck capacity value (hours * machineDowntimeRatePerHour), kept distinct from direct labor+SMED savings. */
  annualMachineCapacitySavings?: number;
  totalAnnualSavings: number;
  capexCost: number;
  paybackMonths: number;
  effectSummary: string;
}

export interface PdcaSourceSummary {
  source: PdcaSource;
  count: number;
  enabledCount: number;
  cycleDeltaSecPerPc: number;
  smedDeltaSecPerChangeover: number;
  vsmLeadDeltaSec: number;
  vsmWipDeltaPcs: number;
  annualHoursSaved: number;
  annualSavings: number;
  capexCost: number;
}

export interface PdcaPortfolioResult {
  currency: string;
  annualDemandPcs: number;
  changeoversPerYear: number;
  byAction: Record<string, PdcaActionImpact>;
  bySource: PdcaSourceSummary[];
  manualSecBefore: number;
  manualSecAfter: number;
  totalCycleSavedSecPerPc: number;
  bottleneckBeforeSec: number;
  bottleneckAfterSec: number;
  bottleneckSavedSec: number;
  bottleneckWithMachineBeforeSec: number;
  bottleneckWithMachineAfterSec: number;
  smedBeforeSec: number;
  smedAfterSec: number;
  smedSavedSecPerChangeover: number;
  smedSavedPct: number;
  vsmLeadBeforeSec: number;
  vsmLeadAfterSec: number;
  vsmLeadSavedSec: number;
  vsmWipBeforePcs: number;
  vsmWipAfterPcs: number;
  vsmWipSavedPcs: number;
  laborHoursSavedPerYear: number;
  laborSavingsPerYear: number;
  smedHoursSavedPerYear: number;
  smedSavingsPerYear: number;
  /** Separate machine bottleneck capacity unlocked (kept distinct from direct labor+SMED totalAnnualSavings). */
  machineCapacityHoursSavedPerYear?: number;
  machineCapacitySavingsPerYear?: number;
  totalAnnualHoursSaved: number;
  totalAnnualSavings: number;
  totalCapex: number;
  netFirstYearBenefit: number;
  paybackMonths: number;
}

function normalizedCosting(project: Project) {
  const dc = defaultCosting();
  return {
    currency: project.costing?.currency || dc.currency,
    laborRatePerHour: Math.max(0, safe(project.costing?.laborRatePerHour, dc.laborRatePerHour)),
    machineDowntimeRatePerHour: Math.max(0, safe(project.costing?.machineDowntimeRatePerHour, dc.machineDowntimeRatePerHour)),
    changeoversPerWeek: Math.max(0, safe(project.costing?.changeoversPerWeek, dc.changeoversPerWeek)),
  };
}

function cloneWithActionState(project: Project, targetId: string, enableTarget: boolean): Project {
  const act = (project.kaizen.pdca ?? []).find(a => a.id === targetId);
  const nextPdca = (project.kaizen.pdca ?? []).map(a => (a.id === targetId ? { ...a, enabled: enableTarget } : a));
  let nextStationParallel = project.kaizen.stationParallel;
  let nextSplits = project.kaizen.splits;

  if (!enableTarget && act?.simLink?.refId) {
    if (act.simLink.kind === 'station_parallel' && project.kaizen.stationParallel?.[act.simLink.refId] !== undefined) {
      nextStationParallel = { ...project.kaizen.stationParallel };
      delete nextStationParallel[act.simLink.refId];
    } else if (act.simLink.kind === 'op_split' && project.kaizen.splits?.[act.simLink.refId] !== undefined) {
      nextSplits = { ...project.kaizen.splits };
      delete nextSplits[act.simLink.refId];
    }
  }

  return {
    ...project,
    kaizen: {
      ...project.kaizen,
      active: true,
      pdca: nextPdca,
      stationParallel: nextStationParallel,
      splits: nextSplits,
    },
  };
}

function summarizeEffect(act: PdcaAction, project: Project, impact: {
  cycleDeltaSecPerPc: number;
  bottleneckDeltaSec: number;
  smedDeltaSecPerChangeover: number;
  vsmLeadDeltaSec: number;
  vsmWipDeltaPcs: number;
}): string {
  const parts: string[] = [];
  if (act.smedEffect?.kind === 'externalize') parts.push('SMED IED→OED');
  else if (act.smedEffect?.kind === 'parallelize') parts.push(`SMED Pit-Crew ${act.smedEffect.targetCrewIndex ?? 2}`);
  else if (act.smedEffect?.kind === 'streamline') parts.push(`SMED Streamline -${act.reductionValue}${act.reductionMode === 'pct' ? '%' : 's'}`);
  else if (act.vsmEffect) {
    const buf = [...project.buffers, ...(project.kaizen.simBuffers ?? [])].find(b => b.id === act.vsmEffect!.bufferId);
    parts.push(`WIP ${buf ? Math.round(buf.wipAvg) : '?'}→${act.vsmEffect.targetWipAvg}`);
  } else if (act.simLink?.meta) {
    parts.push(act.simLink.meta);
  } else if (act.reductionValue > 0) {
    parts.push(act.reductionMode === 'pct' ? `-${act.reductionValue}%` : `-${act.reductionValue}s`);
  }

  if (impact.smedDeltaSecPerChangeover > 0.05) parts.push(`-${impact.smedDeltaSecPerChangeover.toFixed(0)}s/chg`);
  if (impact.cycleDeltaSecPerPc > 0.01) parts.push(`-${impact.cycleDeltaSecPerPc.toFixed(1)}s/pc`);
  else if (impact.bottleneckDeltaSec > 0.05) parts.push(`BN -${impact.bottleneckDeltaSec.toFixed(1)}s`);
  if (impact.vsmLeadDeltaSec > 0.5) parts.push(`Lead -${impact.vsmLeadDeltaSec.toFixed(0)}s`);
  return parts.length ? parts.join(' · ') : 'Qualitative / pending quantification';
}

function computeEliminatedSpikeSecPerPc(project: Project, analysis: Analysis, metric: YamMetric): number {
  if (metric !== 'lrt' || !project.kaizen.active) return 0;
  const activeMudaNotes = (project.kaizen.pdca ?? []).filter(a => a.enabled && isMudaNotePdca(a));
  if (!activeMudaNotes.length) return 0;

  let total = 0;
  for (const op of project.operations) {
    if (op.scope !== 'cyclic' || op.category === 'MACHINE') continue;
    if (project.kaizen.eliminateMuda && op.category === 'MUDA') continue;
    if (project.kaizen.targetTimes[op.id] !== undefined) continue;
    const opStat = analysis.ops[op.id];
    if (!opStat) continue;

    let rawSpikeCut = 0;
    for (const act of activeMudaNotes) {
      const grp = findMudaGroupForPdca(act, analysis);
      const opLoss = grp?.byOp[op.id];
      if (!grp || !opLoss || opLoss.spikeExcessPerPieceSec <= EPS) continue;
      const spkStd = standardizeManualSec(opLoss.spikeExcessPerPieceSec, op.category, project.methodology, op);
      const f = act.reductionMode === 'pct'
        ? clamp(act.reductionValue, 0, 100) / 100
        : clamp(act.reductionValue / Math.max(EPS, grp.impactPerPieceSec), 0, 1);
      rawSpikeCut += f * spkStd;
    }
    if (rawSpikeCut <= EPS) continue;
    const maxMeanExcess = standardizeManualSec(opStat.meanExcess, op.category, project.methodology, op);
    const cappedCut = Math.min(rawSpikeCut, maxMeanExcess);
    const stId = primaryStation(project, op);
    const par = stId ? Math.max(1, Math.floor(project.kaizen.stationParallel?.[stId] ?? 1)) : 1;
    total += cappedCut / par;
  }
  return total;
}

function hasParallelStations(project: Project): boolean {
  return Object.values(project.kaizen.stationParallel ?? {}).some(v => typeof v === 'number' && v > 1);
}

function evalSnapshots(project: Project, analysis: Analysis, metric: YamMetric) {
  const pace = project.methodology?.vsmDefaultPace ?? 'takt';
  const yam = computeYamazumi(project, { view: 'operator', metric, includeOffCycle: true, future: true }, analysis);
  const laborProj = hasParallelStations(project)
    ? { ...project, kaizen: { ...project.kaizen, stationParallel: {} } }
    : project;
  const yamLabor = laborProj === project ? yam : computeYamazumi(laborProj, { view: 'operator', metric, includeOffCycle: true, future: true }, analysis);
  const rawManualSec = yamLabor.bars.reduce((s, b) => s + b.manual + b.variation, 0);
  const eliminatedSpikeSec = computeEliminatedSpikeSecPerPc(laborProj, analysis, metric);
  const manualSec = Math.max(0, rawManualSec - eliminatedSpikeSec);
  const smed = computeSmed(project, analysis, { future: true });
  const vsm = computeVsm(project, pace, analysis, { future: true });
  return { yam, manualSec, eliminatedSpikeSec, smed, vsm };
}

/**
 * Evaluate marginal time & financial savings for a single PDCA action ("with vs without this card").
 * Pure function (no React/DOM).
 */
export function evaluatePdcaAction(
  project: Project,
  action: PdcaAction,
  analysis: Analysis = analyze(project),
  metric: YamMetric = 'lrt',
): PdcaActionImpact {
  const cost = normalizedCosting(project);
  const weeks = Math.max(1, safe(project.takt.workingWeeksPerYear, 47));
  const annualDemandPcs = Math.max(0, demandPerWeek(project.takt) * weeks);
  const changeoversPerYear = cost.changeoversPerWeek * weeks;

  const withState = action.enabled
    ? evalSnapshots({ ...project, kaizen: { ...project.kaizen, active: true } }, analysis, metric)
    : evalSnapshots(cloneWithActionState(project, action.id, true), analysis, metric);
  const withoutState = action.enabled
    ? evalSnapshots(cloneWithActionState(project, action.id, false), analysis, metric)
    : evalSnapshots({ ...project, kaizen: { ...project.kaizen, active: true } }, analysis, metric);

  const cycleDeltaSecPerPc = Math.max(0, withoutState.manualSec - withState.manualSec);
  const bottleneckDeltaSec = Math.max(0, withoutState.yam.kpis.bottleneckSec - withState.yam.kpis.bottleneckSec);
  const smedDeltaSecPerChangeover = Math.max(0, withoutState.smed.internalDowntimeAfterSec - withState.smed.internalDowntimeAfterSec);
  const vsmLeadDeltaSec = Math.max(0, withoutState.vsm.leadSec - withState.vsm.leadSec);
  const vsmWipDeltaPcs = Math.max(0, withoutState.vsm.totalWip - withState.vsm.totalWip);

  const annualLaborHoursSaved = (cycleDeltaSecPerPc * annualDemandPcs) / 3600;
  const annualSmedHoursSaved = (smedDeltaSecPerChangeover * changeoversPerYear) / 3600;
  const annualLaborSavings = annualLaborHoursSaved * cost.laborRatePerHour;
  const annualSmedSavings = annualSmedHoursSaved * cost.machineDowntimeRatePerHour;
  const targetsMachineOp = action.operationIds.some(id => project.operations.find(o => o.id === id)?.category === 'MACHINE');
  const machBnDelta = targetsMachineOp
    ? Math.max(
        bottleneckDeltaSec,
        resolveEffectiveTopology(cloneWithActionState(project, action.id, false), true, analysis).effectiveBottleneckSec
          - resolveEffectiveTopology(cloneWithActionState(project, action.id, true), true, analysis).effectiveBottleneckSec,
      )
    : 0;
  const annualMachineCapacityHoursSaved = targetsMachineOp && machBnDelta > EPS && cycleDeltaSecPerPc <= EPS
    ? (machBnDelta * annualDemandPcs) / 3600
    : 0;
  const annualMachineCapacitySavings = annualMachineCapacityHoursSaved * cost.machineDowntimeRatePerHour;
  const totalAnnualSavings = annualLaborSavings + annualSmedSavings;
  const capexCost = Math.max(0, safe(action.capexCost, 0));
  const paybackMonths = capexCost > 0 && totalAnnualSavings > EPS ? (capexCost / totalAnnualSavings) * 12 : 0;

  return {
    actionId: action.id,
    source: action.source ?? 'general',
    enabled: action.enabled,
    cycleDeltaSecPerPc,
    bottleneckDeltaSec,
    smedDeltaSecPerChangeover,
    vsmLeadDeltaSec,
    vsmWipDeltaPcs,
    annualLaborHoursSaved,
    annualSmedHoursSaved,
    annualLaborSavings,
    annualSmedSavings,
    ...(annualMachineCapacityHoursSaved > EPS ? { annualMachineCapacityHoursSaved, annualMachineCapacitySavings } : {}),
    totalAnnualSavings,
    capexCost,
    paybackMonths,
    effectSummary: summarizeEffect(action, project, {
      cycleDeltaSecPerPc,
      bottleneckDeltaSec,
      smedDeltaSecPerChangeover,
      vsmLeadDeltaSec,
      vsmWipDeltaPcs,
    }),
  };
}

/**
 * Evaluate the consolidated PDCA portfolio:
 * - Individual marginal impacts (`byAction`)
 * - Source module rollups (`bySource`)
 * - Holistic consolidated totals (zero double counting across overlapping reductions)
 */
export function evaluatePdcaPortfolio(
  project: Project,
  analysis: Analysis = analyze(project),
  metric: YamMetric = 'lrt',
): PdcaPortfolioResult {
  const cost = normalizedCosting(project);
  const weeks = Math.max(1, safe(project.takt.workingWeeksPerYear, 47));
  const annualDemandPcs = Math.max(0, demandPerWeek(project.takt) * weeks);
  const changeoversPerYear = cost.changeoversPerWeek * weeks;
  const pace = project.methodology?.vsmDefaultPace ?? 'takt';

  const yamCur = computeYamazumi(project, { view: 'operator', metric, includeOffCycle: true, future: false }, analysis);
  const yamFut = computeYamazumi(project, { view: 'operator', metric, includeOffCycle: true, future: true }, analysis);
  const yamCurMach = computeYamazumi(project, { view: 'operator', metric, includeOffCycle: true, showMachine: true, future: false }, analysis);
  const yamFutMach = computeYamazumi(project, { view: 'operator', metric, includeOffCycle: true, showMachine: true, future: true }, analysis);
  const hasPar = hasParallelStations(project);
  const laborProj = hasPar ? { ...project, kaizen: { ...project.kaizen, stationParallel: {} } } : project;
  const yamLaborFut = hasPar ? computeYamazumi(laborProj, { view: 'operator', metric, includeOffCycle: true, future: true }, analysis) : yamFut;
  const manualSecBefore = yamCur.bars.reduce((s, b) => s + b.manual + b.variation, 0);
  const manualSecAfter = yamLaborFut.bars.reduce((s, b) => s + b.manual + b.variation, 0);
  const eliminatedSpikeSec = computeEliminatedSpikeSecPerPc(laborProj, analysis, metric);
  const totalCycleSavedSecPerPc = Math.max(0, (manualSecBefore - manualSecAfter) + eliminatedSpikeSec);
  const bottleneckBeforeSec = yamCur.kpis.bottleneckSec;
  const bottleneckAfterSec = yamFut.kpis.bottleneckSec;
  const bottleneckSavedSec = Math.max(0, bottleneckBeforeSec - bottleneckAfterSec);
  const bottleneckWithMachineBeforeSec = yamCurMach.kpis.bottleneckSec;
  const bottleneckWithMachineAfterSec = yamFutMach.kpis.bottleneckSec;

  const smedCur = computeSmed(project, analysis, { future: false });
  const smedFut = computeSmed(project, analysis, { future: true });
  const smedBeforeSec = smedCur.sequentialTotalSec;
  const smedAfterSec = smedFut.internalDowntimeAfterSec;
  const smedSavedSecPerChangeover = smedFut.downtimeSavedSec;
  const smedSavedPct = smedFut.downtimeSavedPct;

  const vsmCur = computeVsm(project, pace, analysis, { future: false });
  const vsmFut = computeVsm(project, pace, analysis, { future: true });
  const vsmLeadBeforeSec = vsmCur.leadSec;
  const vsmLeadAfterSec = vsmFut.leadSec;
  const vsmLeadSavedSec = Math.max(0, vsmLeadBeforeSec - vsmLeadAfterSec);
  const vsmWipBeforePcs = vsmCur.totalWip;
  const vsmWipAfterPcs = vsmFut.totalWip;
  const vsmWipSavedPcs = Math.max(0, vsmWipBeforePcs - vsmWipAfterPcs);

  const laborHoursSavedPerYear = (totalCycleSavedSecPerPc * annualDemandPcs) / 3600;
  const laborSavingsPerYear = laborHoursSavedPerYear * cost.laborRatePerHour;
  const smedHoursSavedPerYear = (smedSavedSecPerChangeover * changeoversPerYear) / 3600;
  const smedSavingsPerYear = smedHoursSavedPerYear * cost.machineDowntimeRatePerHour;
  const totalAnnualHoursSaved = laborHoursSavedPerYear + smedHoursSavedPerYear;
  const totalAnnualSavings = laborSavingsPerYear + smedSavingsPerYear;

  const activeSimProject: Project = { ...project, kaizen: { ...project.kaizen, active: true } };
  const simWithSnapshot = {
    yam: yamFut,
    manualSec: Math.max(0, manualSecAfter - eliminatedSpikeSec),
    eliminatedSpikeSec,
    smed: smedFut,
    vsm: vsmFut,
  };

  const byAction: Record<string, PdcaActionImpact> = {};
  const sourceMap = new Map<PdcaSource, PdcaSourceSummary>();

  for (const act of project.kaizen.pdca ?? []) {
    // Re-use shared active snapshot to cut compute work in half
    const withState = act.enabled
      ? simWithSnapshot
      : evalSnapshots(cloneWithActionState(activeSimProject, act.id, true), analysis, metric);
    const withoutState = act.enabled
      ? evalSnapshots(cloneWithActionState(activeSimProject, act.id, false), analysis, metric)
      : simWithSnapshot;

    const cycleDeltaSecPerPc = Math.max(0, withoutState.manualSec - withState.manualSec);
    const bottleneckDeltaSec = Math.max(0, withoutState.yam.kpis.bottleneckSec - withState.yam.kpis.bottleneckSec);
    const smedDeltaSecPerChangeover = Math.max(0, withoutState.smed.internalDowntimeAfterSec - withState.smed.internalDowntimeAfterSec);
    const vsmLeadDeltaSec = Math.max(0, withoutState.vsm.leadSec - withState.vsm.leadSec);
    const vsmWipDeltaPcs = Math.max(0, withoutState.vsm.totalWip - withState.vsm.totalWip);

    const annualLaborHoursSaved = (cycleDeltaSecPerPc * annualDemandPcs) / 3600;
    const annualSmedHoursSaved = (smedDeltaSecPerChangeover * changeoversPerYear) / 3600;
    const annualLaborSavings = annualLaborHoursSaved * cost.laborRatePerHour;
    const annualSmedSavings = annualSmedHoursSaved * cost.machineDowntimeRatePerHour;
    const targetsMachineOp = act.operationIds.some(id => project.operations.find(o => o.id === id)?.category === 'MACHINE');
    const machBnDelta = targetsMachineOp
      ? Math.max(
          bottleneckDeltaSec,
          resolveEffectiveTopology(cloneWithActionState(activeSimProject, act.id, false), true, analysis).effectiveBottleneckSec
            - resolveEffectiveTopology(cloneWithActionState(activeSimProject, act.id, true), true, analysis).effectiveBottleneckSec,
        )
      : 0;
    const annualMachineCapacityHoursSaved = targetsMachineOp && machBnDelta > EPS && cycleDeltaSecPerPc <= EPS
      ? (machBnDelta * annualDemandPcs) / 3600
      : 0;
    const annualMachineCapacitySavings = annualMachineCapacityHoursSaved * cost.machineDowntimeRatePerHour;
    const actionAnnualSavings = annualLaborSavings + annualSmedSavings;
    const capexCost = Math.max(0, safe(act.capexCost, 0));
    const actionPayback = capexCost > 0 && actionAnnualSavings > EPS ? (capexCost / actionAnnualSavings) * 12 : 0;

    const src = act.source ?? 'general';
    const imp: PdcaActionImpact = {
      actionId: act.id,
      source: src,
      enabled: act.enabled,
      cycleDeltaSecPerPc,
      bottleneckDeltaSec,
      smedDeltaSecPerChangeover,
      vsmLeadDeltaSec,
      vsmWipDeltaPcs,
      annualLaborHoursSaved,
      annualSmedHoursSaved,
      annualLaborSavings,
      annualSmedSavings,
      ...(annualMachineCapacityHoursSaved > EPS ? { annualMachineCapacityHoursSaved, annualMachineCapacitySavings } : {}),
      totalAnnualSavings: actionAnnualSavings,
      capexCost,
      paybackMonths: actionPayback,
      effectSummary: summarizeEffect(act, project, {
        cycleDeltaSecPerPc,
        bottleneckDeltaSec,
        smedDeltaSecPerChangeover,
        vsmLeadDeltaSec,
        vsmWipDeltaPcs,
      }),
    };
    byAction[act.id] = imp;

    const agg = sourceMap.get(src) ?? {
      source: src, count: 0, enabledCount: 0, cycleDeltaSecPerPc: 0, smedDeltaSecPerChangeover: 0,
      vsmLeadDeltaSec: 0, vsmWipDeltaPcs: 0, annualHoursSaved: 0, annualSavings: 0, capexCost: 0,
    };
    agg.count += 1;
    if (act.enabled) {
      agg.enabledCount += 1;
      agg.cycleDeltaSecPerPc += cycleDeltaSecPerPc;
      agg.smedDeltaSecPerChangeover += smedDeltaSecPerChangeover;
      agg.vsmLeadDeltaSec += vsmLeadDeltaSec;
      agg.vsmWipDeltaPcs += vsmWipDeltaPcs;
      agg.annualHoursSaved += annualLaborHoursSaved + annualSmedHoursSaved;
      agg.annualSavings += actionAnnualSavings;
      agg.capexCost += capexCost;
    }
    sourceMap.set(src, agg);
  }

  const bySource = [...sourceMap.values()].sort((a, b) => b.annualSavings - a.annualSavings || b.count - a.count);
  const totalCapex = (project.kaizen.pdca ?? [])
    .filter(a => a.enabled)
    .reduce((s, a) => s + Math.max(0, safe(a.capexCost, 0)), 0);
  const machineCapacityHoursSavedPerYear = Object.values(byAction)
    .filter(a => a.enabled)
    .reduce((s, a) => s + (a.annualMachineCapacityHoursSaved ?? 0), 0);
  const machineCapacitySavingsPerYear = machineCapacityHoursSavedPerYear * cost.machineDowntimeRatePerHour;
  const netFirstYearBenefit = totalAnnualSavings - totalCapex;
  const paybackMonths = totalCapex > 0 && totalAnnualSavings > EPS ? (totalCapex / totalAnnualSavings) * 12 : 0;

  return {
    currency: cost.currency,
    annualDemandPcs,
    changeoversPerYear,
    byAction,
    bySource,
    manualSecBefore,
    manualSecAfter,
    totalCycleSavedSecPerPc,
    bottleneckBeforeSec,
    bottleneckAfterSec,
    bottleneckSavedSec,
    bottleneckWithMachineBeforeSec,
    bottleneckWithMachineAfterSec,
    smedBeforeSec,
    smedAfterSec,
    smedSavedSecPerChangeover,
    smedSavedPct,
    vsmLeadBeforeSec,
    vsmLeadAfterSec,
    vsmLeadSavedSec,
    vsmWipBeforePcs,
    vsmWipAfterPcs,
    vsmWipSavedPcs,
    laborHoursSavedPerYear,
    laborSavingsPerYear,
    smedHoursSavedPerYear,
    smedSavingsPerYear,
    ...(machineCapacityHoursSavedPerYear > EPS ? { machineCapacityHoursSavedPerYear, machineCapacitySavingsPerYear } : {}),
    totalAnnualHoursSaved,
    totalAnnualSavings,
    totalCapex,
    netFirstYearBenefit,
    paybackMonths,
  };
}
