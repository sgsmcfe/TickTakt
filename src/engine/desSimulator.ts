import type { Analysis } from './statistics';
import { analyze, primaryOperator, primaryStation, referenceBaseSec } from './statistics';
import { resolveEffectiveTopology, computeIntraStationMakespan, resolveStationParallelMachines } from './topology';
import { computeStationWalkMatrix } from './spaghetti';
import { clamp } from './timeFormat';
import type { Operation, Project, Station, WipBuffer } from '../types/domain';

export interface DesTimelineSegment {
  laneId: string;
  laneLabel: string;
  laneKind: 'operator' | 'station';
  startSec: number;
  endSec: number;
  kind: 'work' | 'machine' | 'walk' | 'interference' | 'blocked' | 'starved' | 'kitting';
  label: string;
  pieceIndex?: number;
  stationId?: string;
  operationId?: string;
}

export interface DesStationStats {
  stationId: string;
  label: string;
  workingPct: number;
  machinePct: number;
  starvedPct: number;
  blockedPct: number;
  kittingWaitPct: number;
  operatorInterferencePct: number;
  completedPieces: number;
  effectiveCycleSec: number;
}

export interface DesBufferStats {
  bufferId: string;
  name: string;
  capacity: number;
  avgWip: number;
  fullBlockingPct: number;
  emptyStarvationPct: number;
}

export interface DesResult {
  mode: 'deterministic' | 'bootstrap';
  bootstrapEligible: boolean;
  bootstrapIneligibleReason?: string;
  minSampleSize: number;
  horizonPieces: number;
  warmupPieces: number;
  simDurationSec: number;
  throughputPerHour: number;
  throughputCi95?: [number, number];
  effectiveCycleSec: number;
  analyticalBottleneckSec: number;
  avgLeadTimeSec: number;
  avgWip: number;
  littleRelErrorPct: number;
  machineInterferencePct: number;
  gridlockDetected: boolean;
  eventsProcessed: number;
  stations: DesStationStats[];
  buffers: DesBufferStats[];
  timeline: DesTimelineSegment[];
  timelineWindow: { fromSec: number; toSec: number };
}

export interface ConwipCurvePoint {
  w: number;
  throughputPerHour: number;
  effectiveCycleSec: number;
  leadTimeSec: number;
  gridlock: boolean;
}

export interface ConwipSweepResult {
  points: ConwipCurvePoint[];
  criticalWip: number;
  asymptoticThroughputPerHour: number;
  activeConwip?: number;
}

export interface DesOptions {
  future?: boolean;
  horizonPieces?: number;
  warmupPieces?: number;
  mode?: 'deterministic' | 'bootstrap';
  replications?: number;
  seed?: number;
  conwipOverride?: number | null;
  infiniteBuffers?: boolean;
  excludeWaitingMuda?: boolean;
}

const MAX_EVENTS = 20_000;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolveBuffersForDes(project: Project, future: boolean): WipBuffer[] {
  const k = project.kaizen;
  const out: WipBuffer[] = [];
  for (const b of project.buffers) {
    const ov = future ? k.vsmBufferOverrides?.[b.id] : undefined;
    if (ov === null) continue;
    const wipOv = future ? k.vsmWipOverrides?.[b.id] : undefined;
    out.push({
      ...b,
      ...(ov ?? {}),
      ...(typeof wipOv === 'number' ? { wipAvg: wipOv } : {}),
    });
  }
  if (future) {
    for (const sb of k.simBuffers ?? []) {
      if (!out.some(b => b.id === sb.id)) out.push({ ...sb });
    }
  }
  return out;
}

function waitingMudaPerPieceSec(project: Project, op: Operation, analysis: Analysis): number {
  const st = analysis.ops[op.id];
  if (!st || !st.obs.length) return 0;
  const waitTagIds = new Set(
    project.mudaTags
      .filter(m => m.id === 'waiting' || /wait|attente/i.test(m.name))
      .map(m => m.id),
  );
  if (!waitTagIds.size) return 0;
  let totalWait = 0;
  for (const os of st.obs) {
    if (os.outlier) continue;
    if (os.mudaTagIds.some(id => waitTagIds.has(id))) {
      totalWait += Math.max(0, os.delta);
    }
  }
  return totalWait / Math.max(1, st.n);
}

interface StationModel {
  id: string;
  label: string;
  parallelCount: number;
  manualSec: number;
  machineSec: number;
  operatorId: string;
  reworkFactor: number;
  branchGroupId?: string;
  branchId?: string;
  branchKind?: 'or_parallel' | 'and_assembly' | 'parallel_lines';
  flowShare: number;
}

interface EdgeBuffer {
  id: string;
  name: string;
  fromStationId: string;
  toStationId: string;
  capacity: number;
}

function buildDesTopology(
  project: Project,
  future: boolean,
  analysis: Analysis,
  excludeWaitingMuda: boolean,
  infiniteBuffers: boolean,
  rng?: () => number,
): {
  stations: StationModel[];
  edges: EdgeBuffer[];
  entryStationIds: string[];
  exitStationIds: string[];
  stationOrder: string[];
} {
  const topo = resolveEffectiveTopology(project, future, analysis);
  const k = project.kaizen;
  const allStations: Station[] = [
    ...project.stations,
    ...(future ? (k.simStations ?? []).filter(ss => !project.stations.some(s => s.id === ss.id)) : []),
  ].sort((a, b) => a.order - b.order);

  const cyclicOps = project.operations
    .filter(o => o.scope === 'cyclic')
    .sort((a, b) => a.sequenceOrder - b.sequenceOrder);

  const simSteps = future ? (k.simSteps ?? []) : [];
  const opDur = (op: Operation): number => {
    const st = analysis.ops[op.id];
    let base = referenceBaseSec(st, op, project.methodology);
    if (rng && st && st.obs.length > 0) {
      const nonOut = st.obs.filter(x => !x.outlier);
      const pool = nonOut.length ? nonOut : st.obs;
      const pick = pool[Math.floor(rng() * pool.length)]!;
      base = Math.max(0.05, pick.unitSec);
    }
    if (future) {
      if (k.targetTimes[op.id] !== undefined) base = Math.max(0, k.targetTimes[op.id]!);
      if (k.eliminateMuda && op.category === 'MUDA') base = 0;
      const redPct = k.reductionPct?.[op.id] ?? 0;
      if (redPct > 0 && (op.category === 'MUDA' || op.category === 'NNVA')) {
        base = base * Math.max(0, 1 - redPct / 100);
      }
    }
    if (excludeWaitingMuda && !(future && k.eliminateMuda)) {
      const waitSec = waitingMudaPerPieceSec(project, op, analysis);
      if (waitSec > 0) base = Math.max(op.category === 'VA' ? 0.1 : 0, base - waitSec);
    }
    return Math.max(0, base);
  };

  const stationById = new Map(allStations.map(s => [s.id, s]));
  const opsByStation = new Map<string, Operation[]>();
  const durByOpId: Record<string, number> = {};

  for (const op of cyclicOps) {
    const move = future ? k.moves[op.id] : undefined;
    const stId = (move && stationById.has(move) ? move : primaryStation(project, op)) || allStations[0]?.id || 'st-default';
    const d = opDur(op);
    durByOpId[op.id] = d;
    const list = opsByStation.get(stId) ?? [];
    list.push(op);
    opsByStation.set(stId, list);
  }

  const simStepsByStation = new Map<string, number>();
  const simOpByStation = new Map<string, string>();
  for (const step of simSteps) {
    const stId = step.stationId && stationById.has(step.stationId) ? step.stationId : (allStations[0]?.id || 'st-default');
    simStepsByStation.set(stId, (simStepsByStation.get(stId) ?? 0) + Math.max(0, step.durationSec));
    if (step.operatorId && !simOpByStation.has(stId)) simOpByStation.set(stId, step.operatorId);
  }

  const activeStationIds = allStations
    .map(s => s.id)
    .filter(id => (opsByStation.get(id)?.length ?? 0) > 0 || (simStepsByStation.get(id) ?? 0) > 0);

  if (!activeStationIds.length) {
    return { stations: [], edges: [], entryStationIds: [], exitStationIds: [], stationOrder: [] };
  }

  const stations: StationModel[] = [];
  for (const stId of activeStationIds) {
    const st = stationById.get(stId);
    const ops = opsByStation.get(stId) ?? [];
    const par = Math.max(1, topo.stationParallel[stId] ?? st?.parallelCount ?? 1);
    const rw = topo.stationReworkFactor[stId] ?? 1;
    const wm = topo.stationWorkMode[stId] ?? st?.workMode ?? 'single';
    const br = topo.stationBranchMap[stId];

    let manualSec = 0;
    let machineSec = 0;
    if (wm === 'multi_manned' && ops.length > 0) {
      const cpm = computeIntraStationMakespan(ops, durByOpId, future, project);
      manualSec = cpm.makespanSec;
    } else {
      const res = resolveStationParallelMachines(ops, durByOpId, project, future);
      machineSec = res.machineSec;
      manualSec = res.unmaskedManualSec;
    }
    manualSec += simStepsByStation.get(stId) ?? 0;

    // Scale by rework factor (divided by parallel count only when modeling capacity via multiple identical servers)
    manualSec = manualSec * rw;
    machineSec = machineSec * rw;

    const firstOp = ops[0];
    const moveOp = firstOp && future ? k.moves[firstOp.id] : undefined;
    const oprId = (moveOp && !stationById.has(moveOp) ? moveOp : undefined)
      || (firstOp ? primaryOperator(project, firstOp) : undefined)
      || simOpByStation.get(stId)
      || project.operators[0]?.id
      || `opr-${stId}`;

    stations.push({
      id: stId,
      label: st ? `${st.code || st.name}` : stId,
      parallelCount: par,
      manualSec: Math.max(0.05, manualSec),
      machineSec: Math.max(0, machineSec),
      operatorId: oprId,
      reworkFactor: rw,
      branchGroupId: br?.groupId,
      branchId: br?.branchId,
      branchKind: br?.kind,
      flowShare: br?.share ?? 1,
    });
  }

  // Build directed station graph from flowGroups + sequential order
  const rawBuffers = resolveBuffersForDes(project, future);
  const findEdgeCapacity = (fromId: string, toId: string): number => {
    if (infiniteBuffers) return 9999;
    const match = rawBuffers.find(
      b =>
        (b.fromStationId === fromId && b.toStationId === toId) ||
        (b.afterOperationId && (opsByStation.get(fromId) ?? []).some(o => o.id === b.afterOperationId)),
    );
    if (!match) return 1;
    return Math.max(1, Math.round(match.maxCapacity || match.wipMax || match.wipAvg || 1));
  };

  const edges: EdgeBuffer[] = [];
  const edgeSet = new Set<string>();
  const addEdge = (fromId: string, toId: string) => {
    if (fromId === toId || !activeStationIds.includes(fromId) || !activeStationIds.includes(toId)) return;
    const key = `${fromId}->${toId}`;
    if (edgeSet.has(key)) return;
    edgeSet.add(key);
    const match = rawBuffers.find(b => b.fromStationId === fromId && b.toStationId === toId);
    edges.push({
      id: match?.id ?? `edge-${fromId}-${toId}`,
      name: match?.name ?? `${stationById.get(fromId)?.name ?? fromId} → ${stationById.get(toId)?.name ?? toId}`,
      fromStationId: fromId,
      toStationId: toId,
      capacity: findEdgeCapacity(fromId, toId),
    });
  };

  const inGroupStations = new Set<string>();
  for (const fg of topo.flowGroups) {
    for (const br of fg.branches) {
      const brSts = br.stationIds.filter(id => activeStationIds.includes(id));
      for (const id of brSts) inGroupStations.add(id);
      for (let i = 0; i < brSts.length - 1; i++) {
        addEdge(brSts[i]!, brSts[i + 1]!);
      }
    }
  }

  // Connect pre-group -> branch heads, branch tails -> post-group, and remaining linear stations
  const nonGroup = activeStationIds.filter(id => !inGroupStations.has(id));
  if (topo.flowGroups.length > 0 && nonGroup.length > 0) {
    // Use station order to link nonGroup before/after flowGroups
    const firstGroupIdx = Math.min(...[...inGroupStations].map(id => activeStationIds.indexOf(id)));
    const preGroup = nonGroup.filter(id => activeStationIds.indexOf(id) < firstGroupIdx);
    const postGroup = nonGroup.filter(id => activeStationIds.indexOf(id) > firstGroupIdx);
    for (let i = 0; i < preGroup.length - 1; i++) addEdge(preGroup[i]!, preGroup[i + 1]!);
    for (let i = 0; i < postGroup.length - 1; i++) addEdge(postGroup[i]!, postGroup[i + 1]!);
    const lastPre = preGroup[preGroup.length - 1];
    const firstPost = postGroup[0];
    for (const fg of topo.flowGroups) {
      for (const br of fg.branches) {
        const brSts = br.stationIds.filter(id => activeStationIds.includes(id));
        if (!brSts.length) continue;
        if (lastPre) addEdge(lastPre, brSts[0]!);
        if (firstPost) addEdge(brSts[brSts.length - 1]!, firstPost);
      }
    }
  } else if (topo.flowGroups.length === 0) {
    for (let i = 0; i < activeStationIds.length - 1; i++) {
      addEdge(activeStationIds[i]!, activeStationIds[i + 1]!);
    }
  }

  const hasIn = new Set(edges.map(e => e.toStationId));
  const hasOut = new Set(edges.map(e => e.fromStationId));
  const entryStationIds = activeStationIds.filter(id => !hasIn.has(id));
  const exitStationIds = activeStationIds.filter(id => !hasOut.has(id));

  return { stations, edges, entryStationIds, exitStationIds, stationOrder: activeStationIds };
}

function runSingleDes(
  project: Project,
  future: boolean,
  analysis: Analysis,
  opts: {
    horizonPieces: number;
    warmupPieces: number;
    conwipW: number;
    infiniteBuffers: boolean;
    excludeWaitingMuda: boolean;
    rng?: () => number;
    collectTimeline: boolean;
  },
): Omit<DesResult, 'mode' | 'bootstrapEligible' | 'bootstrapIneligibleReason' | 'minSampleSize' | 'throughputCi95'> {
  const topo = resolveEffectiveTopology(project, future, analysis);
  const walkMatrix = computeStationWalkMatrix(project, future);
  const built = buildDesTopology(project, future, analysis, opts.excludeWaitingMuda, opts.infiniteBuffers, opts.rng);

  if (!built.stations.length) {
    return {
      horizonPieces: opts.horizonPieces,
      warmupPieces: opts.warmupPieces,
      simDurationSec: 0,
      throughputPerHour: 0,
      effectiveCycleSec: 0,
      analyticalBottleneckSec: topo.effectiveBottleneckSec,
      avgLeadTimeSec: 0,
      avgWip: 0,
      littleRelErrorPct: 0,
      machineInterferencePct: 0,
      gridlockDetected: false,
      eventsProcessed: 0,
      stations: [],
      buffers: [],
      timeline: [],
      timelineWindow: { fromSec: 0, toSec: 10 },
    };
  }

  const stMap = new Map(built.stations.map(s => [s.id, s]));
  const inEdges = new Map<string, EdgeBuffer[]>();
  const outEdges = new Map<string, EdgeBuffer[]>();
  for (const e of built.edges) {
    inEdges.set(e.toStationId, [...(inEdges.get(e.toStationId) ?? []), e]);
    outEdges.set(e.fromStationId, [...(outEdges.get(e.fromStationId) ?? []), e]);
  }

  interface PieceToken {
    id: number;
    enteredAt: number;
    completedAt?: number;
  }

  // Per-station state
  interface ServerState {
    busyUntil: number;
    phase: 'idle' | 'wait_op_start' | 'working_manual' | 'running_machine' | 'blocked';
    piece?: PieceToken;
    phaseStart: number;
  }
  interface StationRuntime {
    model: StationModel;
    servers: ServerState[];
    inputQueue: PieceToken[];
    // Join buffers per incoming edge (for AND kitting)
    joinQueues: Map<string, PieceToken[]>;
    workingTime: number;
    machineTime: number;
    starvedTime: number;
    blockedTime: number;
    kittingWaitTime: number;
    interferenceTime: number;
    completedPieces: number;
  }

  const rtMap = new Map<string, StationRuntime>();
  for (const s of built.stations) {
    const servers: ServerState[] = Array.from({ length: s.parallelCount }, () => ({
      busyUntil: 0,
      phase: 'idle',
      phaseStart: 0,
    }));
    const joinQueues = new Map<string, PieceToken[]>();
    for (const ie of inEdges.get(s.id) ?? []) joinQueues.set(ie.id, []);
    rtMap.set(s.id, {
      model: s,
      servers,
      inputQueue: [],
      joinQueues,
      workingTime: 0,
      machineTime: 0,
      starvedTime: 0,
      blockedTime: 0,
      kittingWaitTime: 0,
      interferenceTime: 0,
      completedPieces: 0,
    });
  }

  const bufWipArea = new Map<string, number>();
  const bufFullTime = new Map<string, number>();
  const bufEmptyTime = new Map<string, number>();
  for (const e of built.edges) {
    bufWipArea.set(e.id, 0);
    bufFullTime.set(e.id, 0);
    bufEmptyTime.set(e.id, 0);
  }

  // Operator state
  interface OpRuntime {
    id: string;
    label: string;
    busyUntil: number;
    atStationId?: string;
    queue: { stationId: string; serverIdx: number; piece: PieceToken; requestedAt: number }[];
  }
  const opMap = new Map<string, OpRuntime>();
  for (const s of built.stations) {
    if (!opMap.has(s.operatorId)) {
      const opObj = project.operators.find(o => o.id === s.operatorId);
      opMap.set(s.operatorId, {
        id: s.operatorId,
        label: opObj ? (opObj.code || opObj.name) : s.operatorId,
        busyUntil: 0,
        queue: [],
      });
    }
  }

  const allTimeline: DesTimelineSegment[] = [];
  const pushSeg = (seg: DesTimelineSegment) => {
    if (opts.collectTimeline && seg.endSec > seg.startSec + 1e-6) allTimeline.push(seg);
  };

  let now = 0;
  let nextPieceId = 0;
  let inSystem = 0;
  let completedTotal = 0;
  let warmupEndTime = 0;
  let warmupRecorded = opts.warmupPieces <= 0;
  let systemWipArea = 0;
  let events = 0;
  const completedTokens: PieceToken[] = [];
  const targetPieces = opts.horizonPieces;

  // Deterministic OR-routing deficit tracker per split station / entry
  const orDeficit = new Map<string, number>();
  const pickOrTarget = (key: string, candidates: { id: string; share: number }[]): string => {
    if (candidates.length <= 1) return candidates[0]!.id;
    const totalShare = candidates.reduce((s, c) => s + (Number.isFinite(c.share) && c.share > 0 ? c.share : 0), 0);
    let best = candidates[0]!;
    let bestScore = -Infinity;
    for (const c of candidates) {
      const w = totalShare > 1e-9
        ? (Number.isFinite(c.share) && c.share > 0 ? c.share : 0) / totalShare
        : 1 / candidates.length;
      const cur = (orDeficit.get(`${key}:${c.id}`) ?? 0) + w;
      orDeficit.set(`${key}:${c.id}`, cur);
      if (cur > bestScore) { bestScore = cur; best = c; }
    }
    orDeficit.set(`${key}:${best.id}`, (orDeficit.get(`${key}:${best.id}`) ?? 0) - 1);
    return best.id;
  };

  const isOrKind = (kind?: StationModel['branchKind']): boolean =>
    kind === 'or_parallel' || kind === 'parallel_lines';

  /**
   * True only when a multi-input station is a genuine AND-assembly synchronization point
   * (either marked and_assembly itself or fed by at least one and_assembly upstream branch).
   * Stations where multiple or_parallel / parallel_lines branches merely merge return false.
   */
  const isAndJoin = (stId: string): boolean => {
    const inB = inEdges.get(stId) ?? [];
    if (inB.length <= 1) return false;
    const st = stMap.get(stId);
    if (isOrKind(st?.branchKind)) return false;
    if (st?.branchKind === 'and_assembly') return true;
    return inB.some(e => stMap.get(e.fromStationId)?.branchKind === 'and_assembly');
  };

  const bufferCountForEdge = (e: EdgeBuffer): number => {
    const destRt = rtMap.get(e.toStationId);
    if (!destRt) return 0;
    if (isAndJoin(e.toStationId)) return destRt.joinQueues.get(e.id)?.length ?? 0;
    return destRt.inputQueue.length;
  };

  const integrateTime = (dt: number) => {
    if (dt <= 0 || !warmupRecorded) return;
    systemWipArea += inSystem * dt;
    for (const e of built.edges) {
      const cnt = bufferCountForEdge(e);
      bufWipArea.set(e.id, (bufWipArea.get(e.id) ?? 0) + cnt * dt);
      if (cnt >= e.capacity) bufFullTime.set(e.id, (bufFullTime.get(e.id) ?? 0) + dt);
      if (cnt === 0) bufEmptyTime.set(e.id, (bufEmptyTime.get(e.id) ?? 0) + dt);
    }
    for (const rt of rtMap.values()) {
      const inB = inEdges.get(rt.model.id) ?? [];
      const isAnd = isAndJoin(rt.model.id);
      for (const sv of rt.servers) {
        if (sv.phase === 'idle') {
          if (isAnd && inB.some(e => (rt.joinQueues.get(e.id)?.length ?? 0) > 0) && inB.some(e => (rt.joinQueues.get(e.id)?.length ?? 0) === 0)) {
            rt.kittingWaitTime += dt / rt.servers.length;
          } else {
            rt.starvedTime += dt / rt.servers.length;
          }
        } else if (sv.phase === 'blocked') {
          rt.blockedTime += dt / rt.servers.length;
        } else if (sv.phase === 'wait_op_start') {
          rt.interferenceTime += dt / rt.servers.length;
        }
      }
    }
  };

  // Event min-heap (simple sorted array since active servers+ops is small)
  type EvKind = 'op_free' | 'machine_done' | 'manual_done';
  interface SimEvent {
    at: number;
    kind: EvKind;
    id: string; // operatorId or stationId
    serverIdx?: number;
  }
  const evQueue: SimEvent[] = [];
  const pushEv = (ev: SimEvent) => {
    evQueue.push(ev);
    evQueue.sort((a, b) => a.at - b.at);
  };

  const spawnPieceIfAllowed = () => {
    const entry = built.entryStationIds;
    while (nextPieceId < targetPieces && (opts.conwipW <= 0 || inSystem < opts.conwipW)) {
      if (opts.conwipW <= 0) {
        const entryReady = entry.some(eid => {
          const r = rtMap.get(eid)!;
          return r.inputQueue.length === 0 && r.servers.some(sv => sv.phase === 'idle');
        });
        if (!entryReady) break;
      }
      const pid = nextPieceId++;
      inSystem += 1;
      const tok: PieceToken = { id: pid, enteredAt: now };
      const firstEntry = stMap.get(entry[0]!);
      if (entry.length > 1 && !isOrKind(firstEntry?.branchKind)) {
        for (const eid of entry) rtMap.get(eid)!.inputQueue.push({ ...tok });
      } else if (entry.length > 1) {
        const chosen = pickOrTarget('entry', entry.map(eid => ({ id: eid, share: stMap.get(eid)?.flowShare ?? 1 / entry.length })));
        rtMap.get(chosen)!.inputQueue.push(tok);
      } else {
        rtMap.get(entry[0]!)!.inputQueue.push(tok);
      }
    }
  };

  const tryStartStationServers = (stId: string) => {
    const rt = rtMap.get(stId)!;
    const inB = inEdges.get(stId) ?? [];
    const isAnd = isAndJoin(stId);
    for (let si = 0; si < rt.servers.length; si++) {
      const sv = rt.servers[si]!;
      if (sv.phase !== 'idle') continue;
      let tok: PieceToken | undefined;
      if (isAnd) {
        const allReady = inB.every(e => (rt.joinQueues.get(e.id)?.length ?? 0) > 0);
        if (!allReady) break;
        const popped = inB.map(e => rt.joinQueues.get(e.id)!.shift()!);
        tok = popped.reduce((earliest, cur) => (cur.enteredAt < earliest.enteredAt ? cur : earliest), popped[0]!);
      } else {
        if (!rt.inputQueue.length) break;
        tok = rt.inputQueue.shift()!;
      }
      sv.phase = 'wait_op_start';
      sv.piece = tok;
      sv.phaseStart = now;
      const op = opMap.get(rt.model.operatorId)!;
      op.queue.push({ stationId: stId, serverIdx: si, piece: tok, requestedAt: now });
    }
  };

  const dispatchOperators = () => {
    for (const op of opMap.values()) {
      if (op.busyUntil > now + 1e-9 || op.queue.length === 0) continue;
      const req = op.queue.shift()!;
      const rt = rtMap.get(req.stationId)!;
      const sv = rt.servers[req.serverIdx]!;
      const walkSec = op.atStationId && op.atStationId !== req.stationId
        ? (walkMatrix[op.atStationId]?.[req.stationId] ?? 0)
        : 0;
      if (warmupRecorded && now > req.requestedAt) {
        pushSeg({
          laneId: `opr:${op.id}`,
          laneLabel: `Op ${op.label}`,
          laneKind: 'operator',
          startSec: req.requestedAt,
          endSec: now,
          kind: 'interference',
          label: `Attente opérateur (${rt.model.label})`,
          pieceIndex: req.piece.id,
          stationId: req.stationId,
        });
      }
      if (walkSec > 0.01) {
        pushSeg({
          laneId: `opr:${op.id}`,
          laneLabel: `Op ${op.label}`,
          laneKind: 'operator',
          startSec: now,
          endSec: now + walkSec,
          kind: 'walk',
          label: `Marche → ${rt.model.label}`,
          pieceIndex: req.piece.id,
          stationId: req.stationId,
        });
      }
      const workStart = now + walkSec;
      const workEnd = workStart + rt.model.manualSec;
      sv.phase = 'working_manual';
      sv.busyUntil = workEnd;
      sv.phaseStart = workStart;
      op.busyUntil = workEnd;
      op.atStationId = req.stationId;
      if (warmupRecorded) rt.workingTime += rt.model.manualSec / rt.servers.length;
      pushSeg({
        laneId: `opr:${op.id}`,
        laneLabel: `Op ${op.label}`,
        laneKind: 'operator',
        startSec: workStart,
        endSec: workEnd,
        kind: 'work',
        label: rt.model.label,
        pieceIndex: req.piece.id,
        stationId: req.stationId,
      });
      pushSeg({
        laneId: `st:${rt.model.id}`,
        laneLabel: rt.model.label,
        laneKind: 'station',
        startSec: workStart,
        endSec: workEnd,
        kind: 'work',
        label: `Op ${op.label}`,
        pieceIndex: req.piece.id,
        stationId: req.stationId,
      });
      pushEv({ at: workEnd, kind: 'op_free', id: op.id });
      pushEv({ at: workEnd, kind: 'manual_done', id: rt.model.id, serverIdx: req.serverIdx });
    }
  };

  const tryForwardServer = (stId: string, serverIdx: number) => {
    const rt = rtMap.get(stId)!;
    const sv = rt.servers[serverIdx]!;
    const tok = sv.piece;
    if (!tok) return;
    const outs = outEdges.get(stId) ?? [];
    if (!outs.length) {
      // Exit station
      tok.completedAt = now;
      inSystem = Math.max(0, inSystem - 1);
      completedTotal += 1;
      rt.completedPieces += 1;
      if (!warmupRecorded && completedTotal >= opts.warmupPieces) {
        warmupRecorded = true;
        warmupEndTime = now;
      } else if (warmupRecorded) {
        completedTokens.push(tok);
      }
      sv.phase = 'idle';
      sv.piece = undefined;
      sv.phaseStart = now;
      return;
    }

    // Route downstream
    if (outs.length > 1 && outs.every(e => isOrKind(stMap.get(e.toStationId)?.branchKind))) {
      const chosenEdgeId = pickOrTarget(
        stId,
        outs.map(e => ({ id: e.id, share: stMap.get(e.toStationId)?.flowShare ?? 1 / outs.length })),
      );
      const chosenEdge = outs.find(e => e.id === chosenEdgeId) ?? outs[0]!;
      if (bufferCountForEdge(chosenEdge) >= chosenEdge.capacity) {
        sv.phase = 'blocked';
        sv.phaseStart = now;
        return;
      }
      rtMap.get(chosenEdge.toStationId)!.inputQueue.push(tok);
      rt.completedPieces += 1;
      sv.phase = 'idle';
      sv.piece = undefined;
      sv.phaseStart = now;
      tryStartStationServers(chosenEdge.toStationId);
      return;
    }

    // Check all outgoing edges have space
    const blockedEdge = outs.find(e => bufferCountForEdge(e) >= e.capacity);
    if (blockedEdge) {
      sv.phase = 'blocked';
      sv.phaseStart = now;
      return;
    }
    for (const e of outs) {
      const dRt = rtMap.get(e.toStationId)!;
      if (isAndJoin(e.toStationId)) dRt.joinQueues.get(e.id)!.push({ ...tok });
      else dRt.inputQueue.push({ ...tok });
      tryStartStationServers(e.toStationId);
    }
    rt.completedPieces += 1;
    sv.phase = 'idle';
    sv.piece = undefined;
    sv.phaseStart = now;
  };

  const unblockUpstream = () => {
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const rt of rtMap.values()) {
        for (let si = 0; si < rt.servers.length; si++) {
          const sv = rt.servers[si]!;
          if (sv.phase === 'blocked') {
            const prevStart = sv.phaseStart;
            tryForwardServer(rt.model.id, si);
            if ((sv.phase as string) !== 'blocked') {
              progressed = true;
              if (warmupRecorded) {
                pushSeg({
                  laneId: `st:${rt.model.id}`,
                  laneLabel: rt.model.label,
                  laneKind: 'station',
                  startSec: prevStart,
                  endSec: now,
                  kind: 'blocked',
                  label: 'Bloqué aval',
                  stationId: rt.model.id,
                });
              }
              tryStartStationServers(rt.model.id);
            }
          }
        }
      }
    }
  };

  // Bootstrap initial tokens
  spawnPieceIfAllowed();
  for (const stId of built.entryStationIds) tryStartStationServers(stId);
  dispatchOperators();

  while (evQueue.length > 0 && completedTotal < targetPieces && events < MAX_EVENTS) {
    const ev = evQueue.shift()!;
    events += 1;
    const dt = Math.max(0, ev.at - now);
    integrateTime(dt);
    now = ev.at;

    if (ev.kind === 'manual_done') {
      const rt = rtMap.get(ev.id)!;
      const sv = rt.servers[ev.serverIdx!]!;
      if (rt.model.machineSec > 0) {
        sv.phase = 'running_machine';
        sv.phaseStart = now;
        sv.busyUntil = now + rt.model.machineSec;
        if (warmupRecorded) rt.machineTime += rt.model.machineSec / rt.servers.length;
        pushSeg({
          laneId: `st:${rt.model.id}`,
          laneLabel: rt.model.label,
          laneKind: 'station',
          startSec: now,
          endSec: now + rt.model.machineSec,
          kind: 'machine',
          label: 'Machine auto',
          pieceIndex: sv.piece?.id,
          stationId: rt.model.id,
        });
        pushEv({ at: now + rt.model.machineSec, kind: 'machine_done', id: rt.model.id, serverIdx: ev.serverIdx });
      } else {
        tryForwardServer(rt.model.id, ev.serverIdx!);
        tryStartStationServers(rt.model.id);
      }
    } else if (ev.kind === 'machine_done') {
      const rt = rtMap.get(ev.id)!;
      tryForwardServer(rt.model.id, ev.serverIdx!);
      tryStartStationServers(rt.model.id);
    }

    unblockUpstream();
    spawnPieceIfAllowed();
    for (const stId of built.entryStationIds) tryStartStationServers(stId);
    dispatchOperators();
  }

  const gridlockDetected = completedTotal < targetPieces && (evQueue.length === 0 || events >= MAX_EVENTS);
  const steadyDuration = Math.max(1e-6, now - warmupEndTime);
  const steadyPieces = completedTokens.length > 0 ? completedTokens.length : Math.max(0, completedTotal);
  const throughputPerSec = steadyPieces / steadyDuration;
  const throughputPerHour = throughputPerSec * 3600;
  const effectiveCycleSec = steadyPieces > 0 ? steadyDuration / steadyPieces : 0;

  const avgLeadTimeSec = completedTokens.length > 0
    ? completedTokens.reduce((s, t) => s + ((t.completedAt ?? now) - t.enteredAt), 0) / completedTokens.length
    : 0;
  const bufWipAvgSum = [...bufWipArea.values()].reduce((s, a) => s + a / steadyDuration, 0);
  const workingWipAvg = [...rtMap.values()].reduce(
    (s, rt) => s + ((rt.workingTime + rt.machineTime + rt.blockedTime + rt.interferenceTime) * rt.servers.length) / steadyDuration,
    0,
  );
  const avgWip = systemWipArea > 0 ? systemWipArea / steadyDuration : (bufWipAvgSum + workingWipAvg);
  const littleExpected = throughputPerSec * avgLeadTimeSec;
  const littleRelErrorPct = avgWip > 1e-6 ? (Math.abs(avgWip - littleExpected) / avgWip) * 100 : 0;

  const stationStats: DesStationStats[] = built.stations.map(s => {
    const rt = rtMap.get(s.id)!;
    const denom = steadyDuration;
    return {
      stationId: s.id,
      label: s.label,
      workingPct: clamp((rt.workingTime / denom) * 100, 0, 100),
      machinePct: clamp((rt.machineTime / denom) * 100, 0, 100),
      starvedPct: clamp((rt.starvedTime / denom) * 100, 0, 100),
      blockedPct: clamp((rt.blockedTime / denom) * 100, 0, 100),
      kittingWaitPct: clamp((rt.kittingWaitTime / denom) * 100, 0, 100),
      operatorInterferencePct: clamp((rt.interferenceTime / denom) * 100, 0, 100),
      completedPieces: rt.completedPieces,
      effectiveCycleSec: rt.completedPieces > 0 ? steadyDuration / rt.completedPieces : 0,
    };
  });

  const bufferStats: DesBufferStats[] = built.edges.map(e => ({
    bufferId: e.id,
    name: e.name,
    capacity: e.capacity,
    avgWip: (bufWipArea.get(e.id) ?? 0) / steadyDuration,
    fullBlockingPct: clamp(((bufFullTime.get(e.id) ?? 0) / steadyDuration) * 100, 0, 100),
    emptyStarvationPct: clamp(((bufEmptyTime.get(e.id) ?? 0) / steadyDuration) * 100, 0, 100),
  }));

  const machineInterferencePct = stationStats.length
    ? stationStats.reduce((s, x) => s + x.operatorInterferencePct, 0) / stationStats.length
    : 0;

  const winSpan = Math.max(10, Math.min(steadyDuration, 3 * Math.max(effectiveCycleSec, topo.effectiveBottleneckSec || 10)));
  const timelineWindow = { fromSec: warmupEndTime, toSec: warmupEndTime + winSpan };
  const timeline = allTimeline
    .filter(seg => seg.endSec > timelineWindow.fromSec && seg.startSec < timelineWindow.toSec)
    .map(seg => ({
      ...seg,
      startSec: Math.max(timelineWindow.fromSec, seg.startSec),
      endSec: Math.min(timelineWindow.toSec, seg.endSec),
    }));

  return {
    horizonPieces: opts.horizonPieces,
    warmupPieces: opts.warmupPieces,
    simDurationSec: now,
    throughputPerHour,
    effectiveCycleSec,
    analyticalBottleneckSec: topo.effectiveBottleneckSec,
    avgLeadTimeSec,
    avgWip,
    littleRelErrorPct,
    machineInterferencePct,
    gridlockDetected,
    eventsProcessed: events,
    stations: stationStats,
    buffers: bufferStats,
    timeline,
    timelineWindow,
  };
}

export function simulateLineDes(
  project: Project,
  opts: DesOptions = {},
  analysis: Analysis = analyze(project),
): DesResult {
  const future = opts.future ?? project.kaizen.active;
  const excludeWaitingMuda = opts.excludeWaitingMuda ?? project.methodology?.desExcludeWaitingMuda ?? true;
  const infiniteBuffers = opts.infiniteBuffers ?? false;
  const topo = resolveEffectiveTopology(project, future, analysis);
  const conwipW = opts.conwipOverride === null
    ? 0
    : Math.max(0, opts.conwipOverride ?? topo.conwipPallets ?? 0);

  const cyclicStats = project.operations
    .filter(o => o.scope === 'cyclic')
    .map(o => analysis.ops[o.id]?.n ?? 0)
    .filter(n => n > 0);
  const minSampleSize = cyclicStats.length ? Math.min(...cyclicStats) : 0;
  const bootstrapEligible = minSampleSize >= 8;
  const requestedMode = opts.mode ?? 'deterministic';

  const warmupPieces = opts.warmupPieces ?? (requestedMode === 'bootstrap' && bootstrapEligible ? 20 : 6);
  const horizonPieces = opts.horizonPieces ?? (warmupPieces + 24);

  const det = runSingleDes(project, future, analysis, {
    horizonPieces,
    warmupPieces,
    conwipW,
    infiniteBuffers,
    excludeWaitingMuda,
    collectTimeline: true,
  });

  if (requestedMode === 'bootstrap' && !bootstrapEligible) {
    return {
      mode: 'deterministic',
      bootstrapEligible: false,
      bootstrapIneligibleReason: `Échantillon min N=${minSampleSize} < 8 requis pour Bootstrap IC 95%`,
      minSampleSize,
      ...det,
    };
  }

  if (requestedMode === 'bootstrap' && bootstrapEligible) {
    const reps = Math.max(5, Math.min(50, opts.replications ?? 30));
    const seed = opts.seed ?? 42;
    const thSamples: number[] = [];
    for (let r = 0; r < reps; r++) {
      const rng = mulberry32(seed + r * 9973);
      const repRes = runSingleDes(project, future, analysis, {
        horizonPieces,
        warmupPieces,
        conwipW,
        infiniteBuffers,
        excludeWaitingMuda,
        rng,
        collectTimeline: false,
      });
      thSamples.push(repRes.throughputPerHour);
    }
    const mean = thSamples.reduce((s, x) => s + x, 0) / thSamples.length;
    const variance = thSamples.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, thSamples.length - 1);
    const se = Math.sqrt(variance / thSamples.length);
    return {
      mode: 'bootstrap',
      bootstrapEligible: true,
      minSampleSize,
      ...det,
      throughputPerHour: mean,
      throughputCi95: [Math.max(0, mean - 1.96 * se), mean + 1.96 * se],
    };
  }

  return {
    mode: 'deterministic',
    bootstrapEligible,
    minSampleSize,
    ...det,
  };
}

export function sweepConwipCurve(
  project: Project,
  opts: { future?: boolean; maxW?: number; excludeWaitingMuda?: boolean } = {},
  analysis: Analysis = analyze(project),
): ConwipSweepResult {
  const future = opts.future ?? project.kaizen.active;
  const topo = resolveEffectiveTopology(project, future, analysis);
  const stCount = Math.max(1, project.stations.length);
  const maxW = clamp(opts.maxW ?? Math.max(8, stCount * 3), 4, 20);
  const points: ConwipCurvePoint[] = [];

  for (let w = 1; w <= maxW; w++) {
    const res = simulateLineDes(
      project,
      {
        future,
        conwipOverride: w,
        horizonPieces: 18,
        warmupPieces: 4,
        excludeWaitingMuda: opts.excludeWaitingMuda,
      },
      analysis,
    );
    points.push({
      w,
      throughputPerHour: res.throughputPerHour,
      effectiveCycleSec: res.effectiveCycleSec,
      leadTimeSec: res.avgLeadTimeSec,
      gridlock: res.gridlockDetected,
    });
  }

  const asymRes = simulateLineDes(
    project,
    {
      future,
      conwipOverride: null,
      infiniteBuffers: true,
      horizonPieces: 18,
      warmupPieces: 4,
      excludeWaitingMuda: opts.excludeWaitingMuda,
    },
    analysis,
  );
  const asymptoticThroughputPerHour = asymRes.throughputPerHour > 0
    ? asymRes.throughputPerHour
    : (topo.effectiveBottleneckSec > 0 ? 3600 / topo.effectiveBottleneckSec : 0);

  const rawT0 = points[0]?.leadTimeSec ?? 0;
  const bn = Math.max(0.1, topo.effectiveBottleneckSec || (asymptoticThroughputPerHour > 0 ? 3600 / asymptoticThroughputPerHour : 1));
  const criticalWip = Math.max(1, Math.round(rawT0 / bn));

  return {
    points,
    criticalWip,
    asymptoticThroughputPerHour,
    activeConwip: topo.conwipPallets,
  };
}
