import { analyze, primaryOperator, primaryStation, type Analysis } from './statistics';
import { computeOpKaizen, effectiveVariantMult } from './effectiveDuration';
import { clamp, EPS } from './timeFormat';
import type { FlowGroup, Operation, Project, Station } from '../types/domain';

export type BottleneckKind =
  | 'serial'
  | 'or_parallel'
  | 'parallel_lines'
  | 'and_assembly'
  | 'and_split'
  | 'multi_manned'
  | 'shared_operator'
  | 'conwip';

export interface IntraStationOperatorSummary {
  operatorId: string;
  workSec: number;
  syncWaitSec: number;
  totalSec: number;
}

export interface IntraStationMakespan {
  makespanSec: number;
  byOperator: Record<string, IntraStationOperatorSummary>;
}

export interface ResolvedMasking {
  machineOpId: string;
  machineOpIds: string[];
  ratio: number;
  everyK?: number;
}

export function getOpMaskMachineIds(op: Pick<Operation, 'id' | 'maskedByMachineOpId' | 'maskedByMachineOpIds'>): string[] {
  const raw = [...(op.maskedByMachineOpIds ?? []), ...(op.maskedByMachineOpId ? [op.maskedByMachineOpId] : [])];
  const out: string[] = [];
  for (const id of raw) {
    if (id && id !== op.id && !out.includes(id)) out.push(id);
  }
  return out;
}

export function wouldCreateMachineMaskCycle(ops: Operation[], opId: string, candidateHostId: string): boolean {
  if (!opId || !candidateHostId) return false;
  if (opId === candidateHostId) return true;
  const opMap = new Map(ops.map(o => [o.id, o]));
  const target = opMap.get(opId);
  if (!target || target.category !== 'MACHINE') return false;
  const seen = new Set<string>();
  const q = [candidateHostId];
  while (q.length) {
    const cur = q.shift()!;
    if (cur === opId) return true;
    if (seen.has(cur)) continue;
    seen.add(cur);
    const curOp = opMap.get(cur);
    if (!curOp || curOp.category !== 'MACHINE') continue;
    for (const nxt of getOpMaskMachineIds(curOp)) q.push(nxt);
  }
  return false;
}

export function resolveOpMasking(project: Project, op: Operation, future: boolean): ResolvedMasking | undefined {
  if (op.scope !== 'cyclic') return undefined;
  const validMach = new Set(project.operations.filter(o => o.scope === 'cyclic' && o.category === 'MACHINE' && o.id !== op.id).map(o => o.id));
  if (future && project.kaizen.maskedOverrides && op.id in project.kaizen.maskedOverrides) {
    const ov = project.kaizen.maskedOverrides[op.id];
    if (!ov) return undefined;
    const raw = ov.machineOpIds?.length ? ov.machineOpIds : (ov.machineOpId ? [ov.machineOpId] : []);
    const machineOpIds = raw.filter((id, i) => validMach.has(id) && raw.indexOf(id) === i);
    const ratio = clamp(ov.ratio, 0, 1);
    if (machineOpIds.length === 0 || ratio <= EPS) return undefined;
    return { machineOpId: machineOpIds[0]!, machineOpIds, ratio, ...(ov.everyK ? { everyK: ov.everyK } : {}) };
  }
  const machineOpIds = getOpMaskMachineIds(op).filter(id => validMach.has(id));
  if (machineOpIds.length === 0) return undefined;
  const ratio = op.maskedFrequencyRatio !== undefined ? clamp(op.maskedFrequencyRatio, 0, 1)
    : (op.maskedEveryK && op.maskedEveryK >= 1 ? clamp(1 / op.maskedEveryK, 0, 1) : 1);
  if (ratio <= EPS) return undefined;
  return { machineOpId: machineOpIds[0]!, machineOpIds, ratio, ...(op.maskedEveryK ? { everyK: op.maskedEveryK } : {}) };
}

export function resolveStationParallelMachines(
  stOps: Operation[],
  opDurById: Record<string, number>,
  project: Project,
  future: boolean,
): { machineSec: number; unmaskedManualSec: number; totalSec: number } {
  const stMachineIds = new Set(stOps.filter(o => o.category === 'MACHINE').map(o => o.id));
  const machOps = stOps.filter(o => o.category === 'MACHINE');
  const rawMachDur = new Map<string, number>();
  for (const o of machOps) rawMachDur.set(o.id, Math.max(0, opDurById[o.id] ?? 0));

  // Union-Find over cyclic MACHINE ops on this station linked by resolveOpMasking
  const ufParent = new Map<string, string>(machOps.map(o => [o.id, o.id]));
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
  for (const o of machOps) {
    const mCfg = resolveOpMasking(project, o, future);
    if (!mCfg || mCfg.ratio <= EPS) continue;
    const targets = mCfg.machineOpIds.filter(id => stMachineIds.has(id));
    if (targets.length === 0) continue;
    outRatioByMach.set(o.id, mCfg.ratio);
    for (const tid of targets) ufUnion(o.id, tid);
  }
  const comps = new Map<string, Operation[]>();
  for (const o of machOps) {
    const r = ufFind(o.id);
    const list = comps.get(r) ?? [];
    list.push(o);
    comps.set(r, list);
  }

  // Physical real-time windows: one unified envelope per connected component
  const winCap = new Map<string, number>();
  const winUsed = new Map<string, number>();
  const winListForMach = new Map<string, string[]>();
  let machineSec = 0;

  for (const comp of comps.values()) {
    const host = comp.find(o => !outRatioByMach.has(o.id)) ?? comp[0]!;
    let envelopeSec = 0;
    for (const m of comp) {
      const d = rawMachDur.get(m.id) ?? 0;
      const ratio = m.id === host.id ? 1 : (outRatioByMach.get(m.id) ?? 1);
      const parSpan = d * ratio;
      if (parSpan > envelopeSec) envelopeSec = parSpan;
    }
    winCap.set(host.id, envelopeSec);
    machineSec += envelopeSec;
    for (const m of comp) {
      const d = rawMachDur.get(m.id) ?? 0;
      const ratio = m.id === host.id ? 1 : (outRatioByMach.get(m.id) ?? 1);
      const seqPart = m.id === host.id ? 0 : d * (1 - ratio);
      const list = [host.id];
      if (seqPart > EPS) {
        const seqKey = `${m.id}__seq`;
        winCap.set(seqKey, seqPart);
        list.push(seqKey);
        machineSec += seqPart;
      }
      winListForMach.set(m.id, list);
    }
  }

  let unmaskedManualSec = 0;
  for (const o of stOps) {
    if (o.category === 'MACHINE') continue;
    const d = Math.max(0, opDurById[o.id] ?? 0);
    const mCfg = resolveOpMasking(project, o, future);
    if (!mCfg) {
      unmaskedManualSec += d;
      continue;
    }
    const targetWindows: string[] = [];
    for (const mid of mCfg.machineOpIds) {
      if (!stMachineIds.has(mid)) continue;
      for (const wk of winListForMach.get(mid) ?? []) {
        if (!targetWindows.includes(wk)) targetWindows.push(wk);
      }
    }
    if (targetWindows.length === 0) {
      unmaskedManualSec += d;
      continue;
    }
    let rem = d * mCfg.ratio;
    const seqPart = d * (1 - mCfg.ratio);
    for (const wk of targetWindows) {
      if (rem <= EPS) break;
      const cap = winCap.get(wk) ?? 0;
      const used = winUsed.get(wk) ?? 0;
      const take = Math.min(rem, Math.max(0, cap - used));
      if (take > EPS) {
        winUsed.set(wk, used + take);
        rem -= take;
      }
    }
    unmaskedManualSec += seqPart + Math.max(0, rem);
  }

  return { machineSec, unmaskedManualSec, totalSec: machineSec + unmaskedManualSec };
}

export interface EffectiveTopology {
  stationParallel: Record<string, number>;
  stationWorkMode: Record<string, 'single' | 'multi_manned'>;
  stationReworkFactor: Record<string, number>;
  opFlowShare: Record<string, number>;
  opLocalTaktMult: Record<string, number>;
  stationBranchMap: Record<string, { groupId: string; branchId: string; kind: FlowGroup['kind']; share: number }>;
  flowGroups: FlowGroup[];
  conwipPallets?: number;
  hasNonTrivialTopology: boolean;
  effectiveBottleneckSec: number;
  bottleneckLabel: string;
  bottleneckKind: BottleneckKind;
}

export interface WelchGroupOpStat {
  operationId: string;
  code: string;
  name: string;
  stationName: string;
  n: number;
  mean: number;
  std: number;
  lrt: number;
}

export interface WelchGroupResult {
  groupId: string;
  rootOpId: string;
  rootName: string;
  ops: WelchGroupOpStat[];
  statistic: number;
  df: number;
  pValue: number;
  relDeltaPct: number;
  driftDetected: boolean;
  slowestOpId: string;
  fastestOpId: string;
}

export interface TopologySuggestion {
  id: string;
  kind: 'multi_manned' | 'auto_masking' | 'branch_flow' | 'welch_drift';
  title: string;
  detail: string;
  titleEn?: string;
  detailEn?: string;
  previewFr?: string;
  previewEn?: string;
  targetId?: string;
  secondaryId?: string;
}

/** Incomplete beta / Student-t CDF approximation (two-sided p-value, 0..1, pure & finite). */
function logGamma(z: number): number {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  z -= 1;
  let x = c[0]!;
  for (let i = 1; i < g + 2; i++) x += c[i]! / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const maxIt = 100;
  const eps = 3e-7;
  const fpmin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIt; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function regBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function twoSidedTPValue(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || !Number.isFinite(df) || df <= 0) return 1;
  if (tAbs <= 0) return 1;
  const x = df / (df + tAbs * tAbs);
  return clamp(regBeta(df / 2, 0.5, x), 0, 1);
}

export function fUpperPValue(fVal: number, df1: number, df2: number): number {
  if (!Number.isFinite(fVal) || fVal <= 0 || df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * fVal);
  return clamp(regBeta(df2 / 2, df1 / 2, x), 0, 1);
}

/**
 * Local CPM makespan within a multi_manned (Bi-Face) station.
 * Respects intra-station predecessorIds across operators on the same station.
 */
export function computeIntraStationMakespan(
  opsOnStation: Operation[],
  durByOpId: Record<string, number>,
  future: boolean,
  project: Project,
): IntraStationMakespan {
  const byOp: Record<string, IntraStationOperatorSummary> = {};
  if (!opsOnStation.length) return { makespanSec: 0, byOperator: byOp };

  const opIds = new Set(opsOnStation.map(o => o.id));
  const predsFor = (op: Operation) => {
    const raw = future && project.kaizen.simPredecessors && op.id in project.kaizen.simPredecessors
      ? project.kaizen.simPredecessors[op.id] ?? []
      : op.predecessorIds ?? [];
    return raw.filter(pid => pid !== op.id && opIds.has(pid));
  };

  const opOperator = (op: Operation): string => {
    const mv = future ? project.kaizen.moves[op.id] : undefined;
    if (mv && project.operators.some(o => o.id === mv)) return mv;
    return primaryOperator(project, op) || op.defaultOperatorId || '__unassigned';
  };

  // Topological sort (Kahn) within station
  const indeg = new Map<string, number>();
  const children = new Map<string, string[]>();
  for (const op of opsOnStation) {
    const ps = predsFor(op);
    indeg.set(op.id, ps.length);
    for (const pid of ps) {
      const list = children.get(pid) ?? [];
      list.push(op.id);
      children.set(pid, list);
    }
  }
  const q: Operation[] = opsOnStation.filter(o => (indeg.get(o.id) ?? 0) === 0);
  const topoOrder: Operation[] = [];
  const visited = new Set<string>();
  while (q.length) {
    const cur = q.shift()!;
    topoOrder.push(cur);
    visited.add(cur.id);
    for (const cid of children.get(cur.id) ?? []) {
      const nd = (indeg.get(cid) ?? 1) - 1;
      indeg.set(cid, nd);
      if (nd === 0) {
        const nextOp = opsOnStation.find(x => x.id === cid);
        if (nextOp) q.push(nextOp);
      }
    }
  }
  for (const op of opsOnStation) if (!visited.has(op.id)) topoOrder.push(op);

  const operatorClock = new Map<string, number>();
  const operatorWork = new Map<string, number>();
  const efByOp = new Map<string, number>();

  for (const op of topoOrder) {
    const opr = opOperator(op);
    const dur = Math.max(0, durByOpId[op.id] ?? 0);
    const predReady = Math.max(0, ...predsFor(op).map(pid => efByOp.get(pid) ?? 0));
    const oprReady = operatorClock.get(opr) ?? 0;
    const start = Math.max(predReady, oprReady);
    const finish = start + dur;
    efByOp.set(op.id, finish);
    operatorClock.set(opr, finish);
    operatorWork.set(opr, (operatorWork.get(opr) ?? 0) + dur);
  }

  let makespanSec = 0;
  for (const [opr, total] of operatorClock.entries()) {
    const work = operatorWork.get(opr) ?? 0;
    const syncWait = Math.max(0, total - work);
    byOp[opr] = { operatorId: opr, workSec: work, syncWaitSec: syncWait, totalSec: total };
    if (total > makespanSec) makespanSec = total;
  }

  return { makespanSec, byOperator: byOp };
}

export function resolveEffectiveTopology(
  project: Project,
  future: boolean,
  analysis: Analysis = analyze(project),
  walkSecPerPiece = 0,
): EffectiveTopology {
  const k = future ? project.kaizen : undefined;
  const allStations: Station[] = future && k?.simStations?.length
    ? [...project.stations, ...k.simStations]
    : project.stations;

  const stationParallel: Record<string, number> = {};
  const stationWorkMode: Record<string, 'single' | 'multi_manned'> = {};
  const stationReworkFactor: Record<string, number> = {};

  for (const st of allStations) {
    const basePar = Math.max(1, Math.floor(st.parallelCount ?? 1));
    const simPar = k?.stationParallel?.[st.id];
    stationParallel[st.id] = simPar !== undefined && Number.isFinite(simPar) && simPar >= 1 ? Math.floor(simPar) : basePar;

    const wm = k?.simWorkMode?.[st.id] ?? st.workMode ?? 'single';
    stationWorkMode[st.id] = wm === 'multi_manned' ? 'multi_manned' : 'single';

    const rwPct = clamp(k?.simReworkRatePct?.[st.id] ?? st.reworkRatePct ?? 0, 0, 50);
    stationReworkFactor[st.id] = 1 / Math.max(0.5, 1 - rwPct / 100);
  }

  const flowGroups: FlowGroup[] = future && k?.simFlowGroups !== undefined
    ? (k.simFlowGroups ?? [])
    : (project.flowGroups ?? []);

  const conwipPallets = future && k?.simConwipPallets !== undefined
    ? (k.simConwipPallets ?? undefined)
    : project.conwipPallets;

  const isOrLike = (kind?: FlowGroup['kind']): boolean => kind === 'or_parallel' || kind === 'parallel_lines';
  const isAndLike = (kind?: FlowGroup['kind']): boolean => kind === 'and_assembly' || kind === 'and_split';

  const stationBranchMap: EffectiveTopology['stationBranchMap'] = {};
  for (const g of flowGroups) {
    const nBranches = Math.max(1, g.branches.length);
    const totalShare = g.branches.reduce((s, b) => s + (b.flowShare && b.flowShare > 0 ? b.flowShare : 1 / nBranches), 0);
    for (const b of g.branches) {
      let share = 1;
      if (isOrLike(g.kind)) {
        const raw = b.flowShare && b.flowShare > 0 ? b.flowShare : 1 / nBranches;
        share = totalShare > EPS ? raw / totalShare : 1 / nBranches;
      } else if (isAndLike(g.kind)) {
        share = b.qtyPerUnit && b.qtyPerUnit > 0 ? b.qtyPerUnit : 1;
      }
      for (const sid of b.stationIds) {
        stationBranchMap[sid] = { groupId: g.id, branchId: b.id, kind: g.kind, share };
      }
    }
  }

  const opFlowShare: Record<string, number> = {};
  const opLocalTaktMult: Record<string, number> = {};
  const opDurById: Record<string, number> = {};

  for (const op of project.operations) {
    if (op.scope !== 'cyclic') {
      opFlowShare[op.id] = 1;
      opLocalTaktMult[op.id] = 1;
      continue;
    }
    const moveTarget = future ? k?.moves[op.id] : undefined;
    const stId = (moveTarget && allStations.some(s => s.id === moveTarget) ? moveTarget : primaryStation(project, op)) || op.defaultStationId || '';
    const bInfo = stId ? stationBranchMap[stId] : undefined;
    const branchShare = bInfo ? bInfo.share : 1;
    const routeShare = clamp(k?.simRoutingShare?.[op.id] ?? op.routingShare ?? 1, 0.01, 1);
    const rwFactor = stId ? (stationReworkFactor[stId] ?? 1) : 1;
    const effShare = branchShare * routeShare * rwFactor;
    opFlowShare[op.id] = effShare;
    opLocalTaktMult[op.id] = effShare > EPS ? 1 / effShare : 1;

    // SSOT duration resolution: includes targetTimes, eliminateMuda, PDCA cards, reductionPct, mudaReductionPct & Mixed-Model variants
    const rawDur = computeOpKaizen(project, op, 'lrt', analysis, future).afterSec * effectiveVariantMult(project, op.id, 'weighted');
    opDurById[op.id] = (rawDur * routeShare * rwFactor) / Math.max(1, stId ? (stationParallel[stId] ?? 1) : 1);
  }

  // Compute effective bottleneck across stations, multi_manned stations, shared operators, flowGroups & CONWIP
  const cyclicOps = project.operations.filter(o => o.scope === 'cyclic');
  const stationLoad = new Map<string, number>();
  const opsByStation = new Map<string, Operation[]>();
  const opLoadByOperator = new Map<string, number>();

  for (const op of cyclicOps) {
    const moveTarget = future ? k?.moves[op.id] : undefined;
    const stId = (moveTarget && allStations.some(s => s.id === moveTarget) ? moveTarget : primaryStation(project, op)) || op.defaultStationId || '__unassigned';
    const list = opsByStation.get(stId) ?? [];
    list.push(op);
    opsByStation.set(stId, list);
  }

  for (const [stId, stOps] of opsByStation.entries()) {
    const mode = stationWorkMode[stId] ?? 'single';
    if (mode === 'multi_manned') {
      const m = computeIntraStationMakespan(stOps, opDurById, future, project);
      stationLoad.set(stId, m.makespanSec);
    } else {
      // Respect steady-state multi-machine & parallel machine-during-machine masking on the same station
      stationLoad.set(stId, resolveStationParallelMachines(stOps, opDurById, project, future).totalSec);
    }
  }

  // Include simulation-only virtual steps in station and operator loads
  if (future && k?.simSteps?.length) {
    for (const step of k.simSteps) {
      const dur = Math.max(0, step.durationSec);
      if (dur <= EPS) continue;
      const stId = step.stationId && allStations.some(s => s.id === step.stationId) ? step.stationId : undefined;
      if (stId) {
        const rw = stationReworkFactor[stId] ?? 1;
        const par = Math.max(1, stationParallel[stId] ?? 1);
        stationLoad.set(stId, (stationLoad.get(stId) ?? 0) + (dur * rw) / par);
      }
      if (step.operatorId && step.category !== 'MACHINE') {
        const bInfo = stId ? stationBranchMap[stId] : undefined;
        const mult = bInfo ? bInfo.share : 1;
        opLoadByOperator.set(step.operatorId, (opLoadByOperator.get(step.operatorId) ?? 0) + dur * mult);
      }
    }
  }

  // Track which stations each operator serves to distinguish branch-dedicated ops from shared inter-branch/island ops
  const stationsByOp = new Map<string, Set<string>>();
  for (const op of cyclicOps) {
    if (op.category === 'MACHINE') continue;
    const moveTarget = future ? k?.moves[op.id] : undefined;
    const opr = (moveTarget && !allStations.some(s => s.id === moveTarget) ? moveTarget : undefined)
      || primaryOperator(project, op) || op.defaultOperatorId || '';
    if (!opr) continue;
    const stId = (moveTarget && allStations.some(s => s.id === moveTarget) ? moveTarget : primaryStation(project, op)) || op.defaultStationId || '';
    if (stId) {
      const set = stationsByOp.get(opr) ?? new Set<string>();
      set.add(stId);
      stationsByOp.set(opr, set);
    }
    const bInfo = stId ? stationBranchMap[stId] : undefined;
    const branchMult = bInfo && (isOrLike(bInfo.kind) || isAndLike(bInfo.kind)) ? bInfo.share : 1;
    opLoadByOperator.set(opr, (opLoadByOperator.get(opr) ?? 0) + (opDurById[op.id] ?? 0) * branchMult);
  }

  // Map operators dedicated exclusively to a single branch of an async or_parallel / parallel_lines group
  const branchDedicatedSkipGlobal = new Set<string>();
  const dedicatedOpBranchLoad = (stIdsSet: Set<string>): number => {
    const byOpr = new Map<string, number>();
    for (const op of cyclicOps) {
      if (op.category === 'MACHINE') continue;
      const moveTarget = future ? k?.moves[op.id] : undefined;
      const stId = (moveTarget && allStations.some(s => s.id === moveTarget) ? moveTarget : primaryStation(project, op)) || op.defaultStationId || '';
      if (!stIdsSet.has(stId)) continue;
      const opr = (moveTarget && !allStations.some(s => s.id === moveTarget) ? moveTarget : undefined)
        || primaryOperator(project, op) || op.defaultOperatorId || '';
      if (!opr) continue;
      const oprStations = stationsByOp.get(opr);
      if (oprStations && [...oprStations].every(s => stIdsSet.has(s))) {
        byOpr.set(opr, (byOpr.get(opr) ?? 0) + (opDurById[op.id] ?? 0));
      }
    }
    return Math.max(0, ...byOpr.values());
  };

  let effectiveBottleneckSec = 0;
  let bottleneckLabel = 'Line';
  let bottleneckKind: BottleneckKind = 'serial';

  const groupedStationIds = new Set<string>();
  for (const g of flowGroups) {
    for (const b of g.branches) for (const sid of b.stationIds) groupedStationIds.add(sid);
    if (isOrLike(g.kind)) {
      const branchCts = g.branches.map(b => {
        const bStSet = new Set(b.stationIds);
        const stMax = Math.max(0, ...b.stationIds.map(sid => stationLoad.get(sid) ?? 0));
        const oprMax = dedicatedOpBranchLoad(bStSet);
        if (g.coupling !== 'sync') {
          for (const [opr, sts] of stationsByOp.entries()) {
            if (sts.size > 0 && [...sts].every(s => bStSet.has(s))) branchDedicatedSkipGlobal.add(opr);
          }
        }
        return Math.max(stMax, oprMax);
      }).filter(c => c > EPS);
      if (branchCts.length > 0) {
        const groupCt = g.coupling === 'sync'
          ? Math.max(...branchCts) / branchCts.length
          : 1 / branchCts.reduce((s, c) => s + 1 / c, 0);
        if (groupCt > effectiveBottleneckSec) {
          effectiveBottleneckSec = groupCt;
          bottleneckLabel = g.kind === 'parallel_lines' ? `${g.name} (Jumelles //)` : `${g.name} (OU)`;
          bottleneckKind = g.kind === 'parallel_lines' ? 'parallel_lines' : 'or_parallel';
        }
      }
    } else if (isAndLike(g.kind)) {
      for (const b of g.branches) {
        const bStSet = new Set(b.stationIds);
        const stMax = Math.max(0, ...b.stationIds.map(sid => stationLoad.get(sid) ?? 0));
        const oprMax = dedicatedOpBranchLoad(bStSet);
        const branchCt = Math.max(stMax, oprMax) * (b.qtyPerUnit ?? 1);
        if (branchCt > effectiveBottleneckSec) {
          effectiveBottleneckSec = branchCt;
          bottleneckLabel = g.kind === 'and_split' ? `${b.name} (ET · Désassemblage)` : `${b.name} (ET · Kitting)`;
          bottleneckKind = g.kind === 'and_split' ? 'and_split' : 'and_assembly';
        }
      }
    }
  }

  for (const [stId, load] of stationLoad.entries()) {
    if (groupedStationIds.has(stId)) continue;
    if (load > effectiveBottleneckSec) {
      effectiveBottleneckSec = load;
      const st = allStations.find(s => s.id === stId);
      const isMm = stationWorkMode[stId] === 'multi_manned';
      bottleneckLabel = st ? (isMm ? `${st.name} (Bi-Face)` : st.name) : stId;
      bottleneckKind = isMm ? 'multi_manned' : 'serial';
    }
  }

  for (const [oprId, load] of opLoadByOperator.entries()) {
    if (branchDedicatedSkipGlobal.has(oprId)) continue;
    const withWalk = load + (walkSecPerPiece > 0 ? walkSecPerPiece / Math.max(1, opLoadByOperator.size) : 0);
    if (withWalk > effectiveBottleneckSec) {
      effectiveBottleneckSec = withWalk;
      const opr = project.operators.find(o => o.id === oprId);
      bottleneckLabel = opr ? `${opr.name} (Opérateur)` : oprId;
      bottleneckKind = 'shared_operator';
    }
  }

  if (conwipPallets && conwipPallets >= 1) {
    let totalRouteT0 = 0;
    for (const [stId, load] of stationLoad.entries()) {
      if (!groupedStationIds.has(stId)) totalRouteT0 += load;
    }
    for (const g of flowGroups) {
      if (isOrLike(g.kind)) {
        const nB = Math.max(1, g.branches.length);
        const sumS = g.branches.reduce((s, b) => s + (b.flowShare && b.flowShare > 0 ? b.flowShare : 1 / nB), 0);
        for (const b of g.branches) {
          const share = sumS > EPS ? (b.flowShare && b.flowShare > 0 ? b.flowShare : 1 / nB) / sumS : 1 / nB;
          totalRouteT0 += share * b.stationIds.reduce((s, sid) => s + (stationLoad.get(sid) ?? 0), 0);
        }
      } else if (isAndLike(g.kind)) {
        totalRouteT0 += Math.max(0, ...g.branches.map(b => b.stationIds.reduce((s, sid) => s + (stationLoad.get(sid) ?? 0), 0)));
      }
    }
    const conwipCeiling = totalRouteT0 / conwipPallets;
    if (conwipCeiling > effectiveBottleneckSec) {
      effectiveBottleneckSec = conwipCeiling;
      bottleneckLabel = `CONWIP (${conwipPallets} pal.)`;
      bottleneckKind = 'conwip';
    }
  }

  const hasNonTrivialTopology =
    flowGroups.length > 0
    || (conwipPallets !== undefined && conwipPallets >= 1)
    || Object.values(stationWorkMode).some(m => m === 'multi_manned')
    || Object.values(stationReworkFactor).some(f => f > 1 + EPS)
    || Object.values(stationParallel).some(n => n > 1);

  return {
    stationParallel,
    stationWorkMode,
    stationReworkFactor,
    opFlowShare,
    opLocalTaktMult,
    stationBranchMap,
    flowGroups,
    conwipPallets,
    hasNonTrivialTopology,
    effectiveBottleneckSec,
    bottleneckLabel,
    bottleneckKind,
  };
}

/**
 * Welch homogeneity test across twin operations linked via sameProcessAsOpId.
 * Never pools observations into a single LRT/N_req (guards against Simpson's Paradox).
 */
export function computeWelchHomogeneity(
  project: Project,
  analysis: Analysis = analyze(project),
  opts: { alpha?: number; minRelDeltaPct?: number } = {},
): WelchGroupResult[] {
  const alpha = opts.alpha ?? project.methodology?.welchAlpha ?? 0.05;
  const minRelDeltaPct = opts.minRelDeltaPct ?? project.methodology?.welchMinDeltaPct ?? 5;
  const opById = new Map(project.operations.map(o => [o.id, o]));

  const findRoot = (id: string): string => {
    const seen = new Set<string>();
    let cur = id;
    while (opById.get(cur)?.sameProcessAsOpId && !seen.has(cur)) {
      seen.add(cur);
      cur = opById.get(cur)!.sameProcessAsOpId!;
    }
    return cur;
  };

  const groups = new Map<string, Operation[]>();
  for (const op of project.operations) {
    const root = findRoot(op.id);
    if (op.sameProcessAsOpId || project.operations.some(other => other.sameProcessAsOpId === op.id)) {
      const list = groups.get(root) ?? [];
      list.push(op);
      groups.set(root, list);
    }
  }

  const results: WelchGroupResult[] = [];
  for (const [rootId, ops] of groups.entries()) {
    if (ops.length < 2) continue;
    const opStats: WelchGroupOpStat[] = ops.map(op => {
      const st = analysis.ops[op.id];
      const stObj = project.stations.find(s => s.id === op.defaultStationId);
      return {
        operationId: op.id,
        code: op.code,
        name: op.name,
        stationName: stObj?.name ?? '—',
        n: st?.n ?? 0,
        mean: st?.mean ?? 0,
        std: st?.std ?? 0,
        lrt: st?.lrt ?? 0,
      };
    });

    const valid = opStats.filter(s => s.n >= 2);
    if (valid.length < 2) {
      results.push({
        groupId: `welch-${rootId}`,
        rootOpId: rootId,
        rootName: opById.get(rootId)?.name ?? ops[0]!.name,
        ops: opStats,
        statistic: 0,
        df: 0,
        pValue: 1,
        relDeltaPct: 0,
        driftDetected: false,
        slowestOpId: opStats[0]!.operationId,
        fastestOpId: opStats[0]!.operationId,
      });
      continue;
    }

    const sortedByMean = [...valid].sort((a, b) => a.mean - b.mean);
    const fastest = sortedByMean[0]!;
    const slowest = sortedByMean[sortedByMean.length - 1]!;
    const avgMean = valid.reduce((s, x) => s + x.mean, 0) / valid.length;
    const relDeltaPct = avgMean > EPS ? ((slowest.mean - fastest.mean) / avgMean) * 100 : 0;

    let statistic = 0;
    let df = 1;
    let pValue = 1;

    if (valid.length === 2) {
      const a = valid[0]!;
      const b = valid[1]!;
      const va = (a.std * a.std) / Math.max(1, a.n);
      const vb = (b.std * b.std) / Math.max(1, b.n);
      const denom = Math.sqrt(va + vb);
      statistic = denom > EPS ? Math.abs(a.mean - b.mean) / denom : 0;
      const dfDen = (va * va) / Math.max(1, a.n - 1) + (vb * vb) / Math.max(1, b.n - 1);
      df = dfDen > EPS ? ((va + vb) * (va + vb)) / dfDen : Math.max(1, a.n + b.n - 2);
      pValue = twoSidedTPValue(statistic, df);
    } else {
      // Welch one-way ANOVA
      const k = valid.length;
      const weights = valid.map(x => x.n / Math.max(1e-6, x.std * x.std));
      const wSum = weights.reduce((s, w) => s + w, 0);
      const xBarW = wSum > EPS ? valid.reduce((s, x, i) => s + weights[i]! * x.mean, 0) / wSum : avgMean;
      const num = valid.reduce((s, x, i) => s + weights[i]! * (x.mean - xBarW) ** 2, 0) / Math.max(1, k - 1);
      const lambdaTerm = valid.reduce((s, x, i) => s + ((1 - weights[i]! / Math.max(EPS, wSum)) ** 2) / Math.max(1, x.n - 1), 0);
      const denom = 1 + (2 * (k - 2) / Math.max(1, k * k - 1)) * lambdaTerm;
      statistic = denom > EPS ? num / denom : 0;
      df = Math.max(1, (k * k - 1) / Math.max(EPS, 3 * lambdaTerm));
      pValue = fUpperPValue(statistic, k - 1, df);
    }

    results.push({
      groupId: `welch-${rootId}`,
      rootOpId: rootId,
      rootName: opById.get(rootId)?.name ?? ops[0]!.name,
      ops: opStats,
      statistic,
      df,
      pValue,
      relDeltaPct,
      driftDetected: pValue < alpha && relDeltaPct > minRelDeltaPct,
      slowestOpId: slowest.operationId,
      fastestOpId: fastest.operationId,
    });
  }
  return results;
}

/**
 * Silent auto-inference detector: returns [] on ordinary linear lines (0 UI noise).
 */
export function detectTopologySuggestions(
  project: Project,
  analysis: Analysis = analyze(project),
): TopologySuggestion[] {
  const dismissed = new Set(project.dismissedSuggestions ?? []);
  const out: TopologySuggestion[] = [];

  // 1. Multi-manned (Bi-Face) detection: >= 2 distinct operators on same cyclic 'single' station
  const opsBySt = new Map<string, Set<string>>();
  for (const op of project.operations) {
    if (op.scope !== 'cyclic' || op.category === 'MACHINE' || !op.defaultStationId) continue;
    const opr = primaryOperator(project, op) || op.defaultOperatorId;
    if (!opr) continue;
    const set = opsBySt.get(op.defaultStationId) ?? new Set<string>();
    set.add(opr);
    opsBySt.set(op.defaultStationId, set);
  }
  for (const st of project.stations) {
    if ((st.workMode ?? 'single') !== 'single') continue;
    const oprs = opsBySt.get(st.id);
    if (oprs && oprs.size >= 2) {
      const id = `sug:biface:${st.id}`;
      if (!dismissed.has(id)) {
        out.push({
          id,
          kind: 'multi_manned',
          title: `Bi-Face détecté sur ${st.name}`,
          detail: `${oprs.size} opérateurs affectés au même poste — compter max(ops) au lieu de la somme ?`,
          titleEn: `Bi-Face detected on ${st.name}`,
          detailEn: `${oprs.size} operators assigned to the same station — count max(ops) instead of sum?`,
          previewFr: `Avant : somme des ${oprs.size} opérateurs · Après : max(opérateurs) côte à côte`,
          previewEn: `Before: sum of ${oprs.size} operators · After: max(operators) side-by-side`,
          targetId: st.id,
        });
      }
    }
  }

  // 2. Auto-masking detection from overlapping Parallel observations (manual VA/NNVA overlapping MACHINE for same operator)
  const opById = new Map(project.operations.map(o => [o.id, o]));
  const machineObs = project.observations.filter(o => !o.excluded && opById.get(o.operationId)?.category === 'MACHINE');
  const manualObs = project.observations.filter(o => {
    const op = opById.get(o.operationId);
    return !o.excluded && op && op.scope === 'cyclic' && op.category !== 'MACHINE' && !op.maskedByMachineOpId;
  });
  for (const mo of manualObs) {
    const overlap = machineObs.find(mc => mc.operatorId === mo.operatorId && mc.videoId === mo.videoId && Math.min(mc.endSec, mo.endSec) > Math.max(mc.startSec, mo.startSec) + 0.15);
    if (overlap) {
      const id = `sug:mask:${mo.operationId}:${overlap.operationId}`;
      if (!dismissed.has(id) && !out.some(s => s.id === id)) {
        const mOp = opById.get(mo.operationId)!;
        const mcOp = opById.get(overlap.operationId)!;
        out.push({
          id,
          kind: 'auto_masking',
          title: `Chevauchement Parallel détecté (${mOp.code})`,
          detail: `Activer le masquage auto de "${mOp.name}" pendant "${mcOp.name}" ?`,
          titleEn: `Parallel overlap detected (${mOp.code})`,
          detailEn: `Enable auto-masking of "${mOp.name}" during "${mcOp.name}"?`,
          previewFr: `Avant : "${mOp.code}" s'empile en plus de "${mcOp.code}" · Après : masqué pendant "${mcOp.code}"`,
          previewEn: `Before: "${mOp.code}" stacks on top of "${mcOp.code}" · After: masked inside "${mcOp.code}"`,
          targetId: mo.operationId,
          secondaryId: overlap.operationId,
        });
      }
    }
  }

  // 3. Disconnected parallel PERT chains without FlowGroup
  if ((project.flowGroups?.length ?? 0) === 0 && !dismissed.has('sug:branch_flow')) {
    const cyclic = project.operations.filter(o => o.scope === 'cyclic');
    const byId = new Map(cyclic.map(o => [o.id, o]));
    const hasEdges = cyclic.some(o => (o.predecessorIds?.length ?? 0) > 0);
    if (hasEdges && cyclic.length >= 4) {
      const adj = new Map<string, Set<string>>();
      for (const o of cyclic) adj.set(o.id, new Set());
      for (const o of cyclic) {
        for (const pid of o.predecessorIds ?? []) {
          if (byId.has(pid)) {
            adj.get(o.id)!.add(pid);
            adj.get(pid)!.add(o.id);
          }
        }
      }
      const seen = new Set<string>();
      const comps: Operation[][] = [];
      for (const o of cyclic) {
        if (seen.has(o.id)) continue;
        const comp: Operation[] = [];
        const stack = [o.id];
        seen.add(o.id);
        while (stack.length) {
          const cur = stack.pop()!;
          const co = byId.get(cur);
          if (co) comp.push(co);
          for (const nxt of adj.get(cur) ?? []) {
            if (!seen.has(nxt)) { seen.add(nxt); stack.push(nxt); }
          }
        }
        if (comp.length >= 2) comps.push(comp);
      }
      if (comps.length >= 2) {
        out.push({
          id: 'sug:branch_flow',
          kind: 'branch_flow',
          title: `${comps.length} branches parallèles détectées`,
          detail: 'Structurer le flux en partage de charge (OU · ×2) ou sous-assemblage (ET · Kitting) ?',
        });
      }
    }
  }

  // 4. Welch drift alert on twin processes
  const welch = computeWelchHomogeneity(project, analysis);
  for (const w of welch) {
    if (!w.driftDetected) continue;
    const id = `sug:welch:${w.groupId}`;
    if (!dismissed.has(id)) {
      out.push({
        id,
        kind: 'welch_drift',
        title: `Dérive Welch (+${w.relDeltaPct.toFixed(0)} %) sur ${w.rootName}`,
        detail: `Écart significatif (p = ${w.pValue.toFixed(3)}) entre postes jumeaux — créer une carte + PDCA ?`,
        targetId: w.slowestOpId,
        secondaryId: w.fastestOpId,
      });
    }
  }

  return out;
}
