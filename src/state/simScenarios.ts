import type { FlowGroup, KaizenState, Project, SimScenario } from '../types/domain';
import { analyze, type Analysis } from '../engine/statistics';
import { computeYamazumi } from '../engine/yamazumi';
import { computeVsm } from '../engine/vsm';
import { simulateLineDes } from '../engine/desSimulator';
import { evaluatePdcaPortfolio } from '../engine/pdca';
import { computeMathConsistency, type MathConsistencyReport } from '../engine/consistency';
import { uid } from '../data/defaults';

export interface SimScenarioSummary {
  scenarioId: string;
  name: string;
  bottleneckSec: number;
  lbePct: number;
  leadTimeSec: number;
  pcePct: number;
  desThroughputPerHour: number;
  totalCapex: number;
  annualSavings: number;
  machineCapacitySavings: number;
  paybackMonths: number;
  consistency: MathConsistencyReport;
}

/** Capture current flat `kaizen.*` levers + enabled PDCA card IDs into a `SimScenario`. */
export function snapshotKaizenToScenario(k: KaizenState, meta: { id: string; name: string; description?: string; createdAt?: number }): SimScenario {
  return {
    id: meta.id,
    name: meta.name,
    ...(meta.description ? { description: meta.description } : {}),
    createdAt: meta.createdAt ?? Date.now(),
    moves: { ...k.moves },
    virtualBars: k.virtualBars.map(v => ({ ...v })),
    eliminateMuda: k.eliminateMuda,
    eliminateVariation: k.eliminateVariation,
    targetTimes: { ...k.targetTimes },
    ...(k.reductionPct ? { reductionPct: { ...k.reductionPct } } : {}),
    ...(k.mudaReductionPct ? { mudaReductionPct: { ...k.mudaReductionPct } } : {}),
    ...(k.splits ? { splits: { ...k.splits } } : {}),
    ...(k.stationParallel ? { stationParallel: { ...k.stationParallel } } : {}),
    ...(k.maskedOverrides ? { maskedOverrides: { ...k.maskedOverrides } } : {}),
    ...(k.vsmWipOverrides ? { vsmWipOverrides: { ...k.vsmWipOverrides } } : {}),
    ...(k.vsmBufferOverrides ? { vsmBufferOverrides: { ...k.vsmBufferOverrides } } : {}),
    ...(k.simPredecessors ? { simPredecessors: { ...k.simPredecessors } } : {}),
    ...(k.layoutBlocks ? { layoutBlocks: k.layoutBlocks.map(b => ({ ...b })) } : {}),
    ...(k.simTaktSec !== undefined ? { simTaktSec: k.simTaktSec } : {}),
    ...(k.simSteps ? { simSteps: k.simSteps.map(s => ({ ...s })) } : {}),
    ...(k.simBuffers ? { simBuffers: k.simBuffers.map(b => ({ ...b })) } : {}),
    ...(k.simStations ? { simStations: k.simStations.map(s => ({ ...s })) } : {}),
    ...(k.simLocations ? { simLocations: k.simLocations.map(l => ({ ...l })) } : {}),
    ...(k.simOperators ? { simOperators: k.simOperators.map(o => ({ ...o })) } : {}),
    ...(k.simWorkMode ? { simWorkMode: { ...k.simWorkMode } } : {}),
    ...(k.simReworkRatePct ? { simReworkRatePct: { ...k.simReworkRatePct } } : {}),
    ...(k.simRoutingShare ? { simRoutingShare: { ...k.simRoutingShare } } : {}),
    ...(k.simFlowGroups !== undefined
      ? { simFlowGroups: k.simFlowGroups === null ? null : k.simFlowGroups.map(g => ({ ...g, branches: g.branches.map(b => ({ ...b, stationIds: [...b.stationIds] })) })) }
      : {}),
    ...(k.simConwipPallets !== undefined ? { simConwipPallets: k.simConwipPallets } : {}),
    enabledPdcaIds: (k.pdca ?? []).filter(a => a.enabled).map(a => a.id),
  };
}

/** Hydrate flat `kaizen.*` from a `SimScenario` (does NOT mutate input). */
export function hydrateKaizenFromScenario(k: KaizenState, sc: SimScenario): KaizenState {
  const enabledSet = sc.enabledPdcaIds ? new Set(sc.enabledPdcaIds) : undefined;
  const nextPdca = enabledSet && k.pdca
    ? k.pdca.map(a => ({ ...a, enabled: enabledSet.has(a.id) }))
    : k.pdca;
  return {
    ...k,
    active: true,
    activeSimScenarioId: sc.id,
    moves: { ...(sc.moves ?? {}) },
    virtualBars: (sc.virtualBars ?? []).map(v => ({ ...v })),
    eliminateMuda: sc.eliminateMuda ?? false,
    eliminateVariation: sc.eliminateVariation ?? false,
    targetTimes: { ...(sc.targetTimes ?? {}) },
    reductionPct: sc.reductionPct ? { ...sc.reductionPct } : undefined,
    mudaReductionPct: sc.mudaReductionPct ? { ...sc.mudaReductionPct } : undefined,
    splits: sc.splits ? { ...sc.splits } : undefined,
    stationParallel: sc.stationParallel ? { ...sc.stationParallel } : undefined,
    maskedOverrides: sc.maskedOverrides ? { ...sc.maskedOverrides } : undefined,
    vsmWipOverrides: sc.vsmWipOverrides ? { ...sc.vsmWipOverrides } : undefined,
    vsmBufferOverrides: sc.vsmBufferOverrides ? { ...sc.vsmBufferOverrides } : undefined,
    simPredecessors: sc.simPredecessors ? { ...sc.simPredecessors } : undefined,
    layoutBlocks: sc.layoutBlocks ? sc.layoutBlocks.map(b => ({ ...b })) : undefined,
    simTaktSec: sc.simTaktSec,
    simSteps: sc.simSteps ? sc.simSteps.map(s => ({ ...s })) : undefined,
    simBuffers: sc.simBuffers ? sc.simBuffers.map(b => ({ ...b })) : undefined,
    simStations: sc.simStations ? sc.simStations.map(s => ({ ...s })) : undefined,
    simLocations: sc.simLocations ? sc.simLocations.map(l => ({ ...l })) : undefined,
    simOperators: sc.simOperators ? sc.simOperators.map(o => ({ ...o })) : undefined,
    simWorkMode: sc.simWorkMode ? { ...sc.simWorkMode } : undefined,
    simReworkRatePct: sc.simReworkRatePct ? { ...sc.simReworkRatePct } : undefined,
    simRoutingShare: sc.simRoutingShare ? { ...sc.simRoutingShare } : undefined,
    simFlowGroups: sc.simFlowGroups !== undefined
      ? (sc.simFlowGroups === null ? null : sc.simFlowGroups.map(g => ({ ...g, branches: g.branches.map(b => ({ ...b, stationIds: [...b.stationIds] })) })))
      : undefined,
    simConwipPallets: sc.simConwipPallets,
    ...(nextPdca ? { pdca: nextPdca } : {}),
  };
}

/** Persist active flat `kaizen.*` back into `k.simScenarios[]` before switching/forking. */
export function syncActiveSimScenario(k: KaizenState): KaizenState {
  const list = k.simScenarios ?? [];
  if (!k.activeSimScenarioId || !list.length) return k;
  const idx = list.findIndex(s => s.id === k.activeSimScenarioId);
  if (idx < 0) return k;
  const prev = list[idx]!;
  const updated = snapshotKaizenToScenario(k, {
    id: prev.id,
    name: prev.name,
    description: prev.description,
    createdAt: prev.createdAt,
  });
  const nextList = [...list];
  nextList[idx] = updated;
  return { ...k, simScenarios: nextList };
}

/** Switch to another named `SimScenario` (saving current active edits first). */
export function switchSimScenario(k: KaizenState, targetId: string): KaizenState {
  const synced = syncActiveSimScenario(k);
  const target = (synced.simScenarios ?? []).find(s => s.id === targetId);
  if (!target) return synced;
  return hydrateKaizenFromScenario(synced, target);
}

/** Create a new blank or forked `SimScenario` and switch to it. */
export function createSimScenario(k: KaizenState, name: string, cloneCurrent = true): KaizenState {
  let base = syncActiveSimScenario(k);
  const list = [...(base.simScenarios ?? [])];
  if (list.length === 0) {
    // Auto-preserve existing flat simulation as Scenario A before adding Scenario B
    const scA = snapshotKaizenToScenario(base, { id: uid('simsc'), name: 'Scénario A (Base)' });
    list.push(scA);
    base = { ...base, simScenarios: list, activeSimScenarioId: scA.id };
  }
  const newId = uid('simsc');
  const scNew: SimScenario = cloneCurrent
    ? snapshotKaizenToScenario(base, { id: newId, name })
    : { id: newId, name, createdAt: Date.now(), enabledPdcaIds: [] };
  const nextList = [...list, scNew];
  return hydrateKaizenFromScenario({ ...base, simScenarios: nextList }, scNew);
}

/** Delete a `SimScenario` by ID. */
export function deleteSimScenario(k: KaizenState, id: string): KaizenState {
  const synced = syncActiveSimScenario(k);
  const nextList = (synced.simScenarios ?? []).filter(s => s.id !== id);
  if (synced.activeSimScenarioId !== id) {
    return { ...synced, simScenarios: nextList };
  }
  if (nextList.length > 0) {
    return hydrateKaizenFromScenario({ ...synced, simScenarios: nextList }, nextList[0]!);
  }
  return { ...synced, simScenarios: [], activeSimScenarioId: undefined };
}

/** Evaluate full side-by-side KPIs + Mathematical Consistency Report for any `SimScenario` without mutating `project`. */
export function evaluateSimScenarioSummary(
  project: Project,
  scenario: SimScenario,
  analysis: Analysis = analyze(project),
): SimScenarioSummary {
  const isActive = project.kaizen.activeSimScenarioId === scenario.id && project.kaizen.active;
  const effectiveProject: Project = isActive
    ? project
    : { ...project, kaizen: hydrateKaizenFromScenario(project.kaizen, scenario) };
  const yam = computeYamazumi(effectiveProject, { view: 'operator', metric: 'lrt', includeOffCycle: true, showMachine: true, future: true }, analysis);
  const vsm = computeVsm(effectiveProject, project.methodology?.vsmDefaultPace ?? 'takt', analysis, { future: true });
  const des = simulateLineDes(effectiveProject, { future: true }, analysis);
  const pdca = evaluatePdcaPortfolio(effectiveProject, analysis);
  const consistency = computeMathConsistency(effectiveProject, true, analysis);
  return {
    scenarioId: scenario.id,
    name: scenario.name,
    bottleneckSec: yam.kpis.bottleneckSec,
    lbePct: yam.kpis.lbePct,
    leadTimeSec: vsm.leadSec,
    pcePct: vsm.pcePct,
    desThroughputPerHour: des.throughputPerHour,
    totalCapex: pdca.totalCapex,
    annualSavings: pdca.totalAnnualSavings,
    machineCapacitySavings: pdca.machineCapacitySavingsPerYear ?? 0,
    paybackMonths: pdca.paybackMonths,
    consistency,
  };
}

/** 1-click preset builder for common 15-family topologies over existing project stations. */
export type TopologyPresetKind =
  | 't_line_or'
  | 'twin_lines_palbp'
  | 'y_line_and_join'
  | 'dlbp_and_split'
  | 'conwip_loop'
  | 'biface_bottleneck'
  | 'parallel_x2_bottleneck';

export function buildFlowGroupPresetFromStations(
  stationIds: string[],
  kind: 'or_parallel' | 'parallel_lines' | 'and_assembly' | 'and_split',
  name: string,
): FlowGroup | null {
  if (stationIds.length < 2) return null;
  const mid = Math.ceil(stationIds.length / 2);
  const isOrLike = kind === 'or_parallel' || kind === 'parallel_lines';
  if (kind === 'and_assembly' || kind === 'and_split') {
    if (stationIds.length >= 3) {
      const third = Math.max(1, Math.floor(stationIds.length / 3));
      const b1 = stationIds.slice(0, third);
      const b2 = stationIds.slice(third, third * 2);
      const b3 = stationIds.slice(third * 2);
      return {
        id: uid('fg'),
        name,
        kind,
        branches: [
          { id: uid('fb'), name: 'Branche 1', stationIds: b1, qtyPerUnit: 1 },
          { id: uid('fb'), name: 'Branche 2', stationIds: b2, qtyPerUnit: 1 },
          { id: uid('fb'), name: 'Branche 3', stationIds: b3, qtyPerUnit: 1 },
        ],
      };
    }
  }
  return {
    id: uid('fg'),
    name,
    kind,
    branches: [
      { id: uid('fb'), name: 'Branche A', stationIds: stationIds.slice(0, mid), ...(isOrLike ? { flowShare: 0.5 } : { qtyPerUnit: 1 }) },
      { id: uid('fb'), name: 'Branche B', stationIds: stationIds.slice(mid), ...(isOrLike ? { flowShare: 0.5 } : { qtyPerUnit: 1 }) },
    ],
  };
}
