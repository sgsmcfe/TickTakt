import type { Operation, Project, WipBuffer } from '../types/domain';
import { analyze, primaryStation, referenceBaseSec, type Analysis } from './statistics';
import { computeOpKaizen } from './yamazumi';
import { EPS } from './timeFormat';
import { resolveEffectiveBuffers } from './buffers';

export interface PertNode {
  op: Operation;
  durationSec: number;
  es: number;
  ef: number;
  ls: number;
  lf: number;
  slack: number;
  critical: boolean;
  level: number;
  predecessorIds: string[];
  successorIds: string[];
  sharedStation: boolean;
}

export interface PertEdge {
  from: string;
  to: string;
  critical: boolean;
  decoupledByBuffer?: WipBuffer;
}

export interface PertResult {
  nodes: PertNode[];
  nodeMap: Record<string, PertNode>;
  edges: PertEdge[];
  criticalPathIds: string[];
  projectDurationSec: number;
  maxLevel: number;
  decoupledEdgeCount: number;
  hasCycle: boolean;
}

export interface PrecedenceViolation {
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  fromBar: string;
  toBar: string;
}

/**
 * Returns true if adding predecessor `predId -> succId` would introduce a cycle.
 */
export function wouldCreateCycle(ops: Operation[], predId: string, succId: string): boolean {
  if (predId === succId) return true;
  const byId = new Map(ops.map(o => [o.id, o]));
  // Walk backwards from predId through existing predecessors; if we reach succId, adding predId -> succId forms a cycle.
  const visited = new Set<string>();
  const stack = [predId];
  while (stack.length) {
    const cur = stack.pop()!;
    if (cur === succId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const op = byId.get(cur);
    for (const p of op?.predecessorIds ?? []) stack.push(p);
  }
  return false;
}

/**
 * Checks if a WIP buffer (with effective wipAvg > 0) sits between `predOp` and `succOp`,
 * decoupling their steady-state cycle blocking (Op B works on piece N-1 from the buffer).
 */
export function isDecoupledByBuffer(project: Project, predOp: Operation, succOp: Operation, future = false): WipBuffer | undefined {
  const stPred = primaryStation(project, predOp);
  const stSucc = primaryStation(project, succOp);
  for (const entry of resolveEffectiveBuffers(project, future)) {
    if (entry.isSimRemoved || entry.effectiveWipAvg <= 0) continue;
    const b = entry.buffer;
    if (b.afterOperationId && b.afterOperationId === predOp.id) return b;
    if (!b.afterOperationId && stPred && stSucc && stPred !== stSucc && b.fromStationId === stPred && b.toStationId === stSucc) return b;
  }
  return undefined;
}

/**
 * Topological sort of cyclic operations respecting `predecessorIds` (tie-broken by `sequenceOrder`).
 */
export function topologicalSortOps(ops: Operation[]): { order: Operation[]; hasCycle: boolean } {
  const sorted = [...ops].sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const idSet = new Set(sorted.map(o => o.id));
  const indeg = new Map<string, number>();
  const succs = new Map<string, string[]>();
  const byId = new Map<string, Operation>();

  for (const op of sorted) {
    byId.set(op.id, op);
    indeg.set(op.id, 0);
    succs.set(op.id, []);
  }
  for (const op of sorted) {
    for (const pid of op.predecessorIds ?? []) {
      if (!idSet.has(pid) || pid === op.id) continue;
      indeg.set(op.id, (indeg.get(op.id) ?? 0) + 1);
      succs.get(pid)!.push(op.id);
    }
  }

  const ready: Operation[] = sorted.filter(o => (indeg.get(o.id) ?? 0) === 0);
  const order: Operation[] = [];
  while (ready.length) {
    ready.sort((a, b) => a.sequenceOrder - b.sequenceOrder);
    const cur = ready.shift()!;
    order.push(cur);
    for (const sid of succs.get(cur.id) ?? []) {
      const nextDeg = (indeg.get(sid) ?? 1) - 1;
      indeg.set(sid, nextDeg);
      if (nextDeg === 0) ready.push(byId.get(sid)!);
    }
  }

  const hasCycle = order.length < sorted.length;
  if (hasCycle) {
    const placed = new Set(order.map(o => o.id));
    for (const op of sorted) if (!placed.has(op.id)) order.push(op);
  }
  return { order, hasCycle };
}

/**
 * Resolve effective predecessors for an operation (applying simulation-only `simPredecessors` when `future` is true).
 */
export function effectivePredecessors(project: Project, op: Operation, future = false): string[] {
  if (future && project.kaizen.simPredecessors && op.id in project.kaizen.simPredecessors) {
    return project.kaizen.simPredecessors[op.id]!;
  }
  return op.predecessorIds ?? [];
}

/**
 * Return operations with `predecessorIds` resolved for the requested mode (`Measured` vs `Simulation`).
 */
export function opsWithEffectivePredecessors(project: Project, future = false): Operation[] {
  if (!future || !project.kaizen.simPredecessors) return project.operations;
  const ov = project.kaizen.simPredecessors;
  return project.operations.map(op => (op.id in ov ? { ...op, predecessorIds: ov[op.id]! } : op));
}

/**
 * Compute full PERT / CPM network (ES, EF, LS, LF, Slack, Critical Path, DAG levels).
 * When `respectBuffers` is true, edges decoupled by a WIP buffer (wipAvg > 0) do not block ES/EF.
 */
export function computePert(
  project: Project,
  analysis: Analysis = analyze(project),
  opts?: { future?: boolean; respectBuffers?: boolean; respectOperatorContention?: boolean },
): PertResult {
  const future = !!opts?.future;
  const respectBuffers = !!opts?.respectBuffers;
  const respectOperatorContention = !!opts?.respectOperatorContention;
  const cyclic = opsWithEffectivePredecessors(project, future).filter(o => o.scope === 'cyclic');
  const { order, hasCycle } = topologicalSortOps(cyclic);
  const byId = new Map(order.map(o => [o.id, o]));
  const sharedStationIds = new Set(project.stations.filter(s => (s.sharedOperatorIds?.length ?? 0) >= 2).map(s => s.id));

  const variants = project.variants ?? [];
  const hasVariants = future && variants.length > 0;
  const totalMix = variants.reduce((s, v) => s + Math.max(0, v.mixPct), 0);
  const variantMult = (opId: string): number => {
    if (!hasVariants) return 1;
    if (totalMix > EPS) return variants.reduce((s, v) => s + (Math.max(0, v.mixPct) / totalMix) * Math.max(0, v.opMultipliers?.[opId] ?? 1), 0);
    return variants.reduce((s, v) => s + Math.max(0, v.opMultipliers?.[opId] ?? 1), 0) / variants.length;
  };

  const durOf = (op: Operation): number => {
    const st = primaryStation(project, op);
    const stObj = st ? project.stations.find(s => s.id === st) : undefined;
    const basePar = Math.max(1, Math.floor(stObj?.parallelCount ?? 1));
    const par = future && st ? Math.max(1, Math.floor(project.kaizen.stationParallel?.[st] ?? basePar)) : basePar;
    const base = future
      ? computeOpKaizen(project, op, 'lrt', analysis, true).afterSec
      : referenceBaseSec(analysis.ops[op.id], op, project.methodology);
    return Math.max(0, (base * variantMult(op.id)) / par);
  };

  const nodeMap: Record<string, PertNode> = {};
  const activePreds = new Map<string, string[]>();
  const activeSuccs = new Map<string, string[]>();
  const allEdges: PertEdge[] = [];
  let decoupledEdgeCount = 0;

  for (const op of order) {
    const st = primaryStation(project, op);
    const preds = (op.predecessorIds ?? []).filter(id => byId.has(id) && id !== op.id);
    activePreds.set(op.id, []);
    activeSuccs.set(op.id, []);
    nodeMap[op.id] = {
      op,
      durationSec: durOf(op),
      es: 0, ef: 0, ls: 0, lf: 0, slack: 0,
      critical: false,
      level: 0,
      predecessorIds: preds,
      successorIds: [],
      sharedStation: !!st && sharedStationIds.has(st),
    };
  }

  for (const op of order) {
    for (const pid of nodeMap[op.id]!.predecessorIds) {
      const predOp = byId.get(pid)!;
      nodeMap[pid]!.successorIds.push(op.id);
      const buf = isDecoupledByBuffer(project, predOp, op, future);
      if (buf) decoupledEdgeCount++;
      allEdges.push({ from: pid, to: op.id, critical: false, ...(buf ? { decoupledByBuffer: buf } : {}) });
      if (!respectBuffers || !buf) {
        activePreds.get(op.id)!.push(pid);
        activeSuccs.get(pid)!.push(op.id);
      }
    }
  }

  // Forward pass (ES, EF, DAG level) — with optional RCPSP operator contention serialization
  const opClock = new Map<string, number>();
  for (const op of order) {
    const n = nodeMap[op.id]!;
    const ap = activePreds.get(op.id) ?? [];
    const predReady = ap.length ? Math.max(...ap.map(pid => nodeMap[pid]!.ef)) : 0;
    const oprId = respectOperatorContention && op.category !== 'MACHINE'
      ? ((future ? project.kaizen.moves[op.id] : undefined) || op.defaultOperatorId || '')
      : '';
    const oprReady = oprId ? (opClock.get(oprId) ?? 0) : 0;
    n.es = Math.max(predReady, oprReady);
    n.ef = n.es + n.durationSec;
    if (oprId) opClock.set(oprId, n.ef);
    // Visual DAG level uses all logical predecessors so graph remains cleanly layered
    const lp = n.predecessorIds;
    n.level = lp.length ? Math.max(...lp.map(pid => nodeMap[pid]!.level)) + 1 : 0;
  }

  const projectDurationSec = order.length ? Math.max(0, ...order.map(op => nodeMap[op.id]!.ef)) : 0;

  // Backward pass (LS, LF, Slack)
  for (let i = order.length - 1; i >= 0; i--) {
    const op = order[i]!;
    const n = nodeMap[op.id]!;
    const as = activeSuccs.get(op.id) ?? [];
    n.lf = as.length ? Math.min(...as.map(sid => nodeMap[sid]!.ls)) : projectDurationSec;
    n.ls = Math.max(0, n.lf - n.durationSec);
    n.slack = Math.max(0, n.ls - n.es);
    n.critical = projectDurationSec > EPS && n.slack <= 1e-4;
  }

  for (const e of allEdges) {
    if (respectBuffers && e.decoupledByBuffer) { e.critical = false; continue; }
    const u = nodeMap[e.from]!;
    const v = nodeMap[e.to]!;
    e.critical = u.critical && v.critical && Math.abs(u.ef - v.es) <= 1e-4;
  }

  const nodes = order.map(op => nodeMap[op.id]!);
  const criticalPathIds = nodes.filter(n => n.critical).map(n => n.op.id);
  const maxLevel = nodes.length ? Math.max(...nodes.map(n => n.level)) : 0;

  return { nodes, nodeMap, edges: allEdges, criticalPathIds, projectDurationSec, maxLevel, decoupledEdgeCount, hasCycle };
}

/**
 * Checks whether an operator/bar assignment violates any non-buffer-decoupled PERT constraint (A -> B).
 * `barRank` maps barKey -> 0-based line flow index (e.g. Operator 1 = 0, Operator 2 = 1...).
 */
export function checkPrecedenceViolations(
  project: Project,
  opToBar: Record<string, string>,
  barRank: Record<string, number>,
  barLabel: (key: string) => string,
  future = false,
): PrecedenceViolation[] {
  const byId = new Map(project.operations.map(o => [o.id, o]));
  const stationById = new Map(project.stations.map(s => [s.id, s]));
  const isSharedCoopPair = (aOp: typeof project.operations[number], bOp: typeof project.operations[number]): boolean => {
    const aSt = aOp.defaultStationId ? stationById.get(aOp.defaultStationId) : undefined;
    const bSt = bOp.defaultStationId ? stationById.get(bOp.defaultStationId) : undefined;
    // Same multi_manned station (handled by intra-station CPM, not line rank)
    return Boolean(
      aSt && bSt && aSt.id === bSt.id
      && ((future ? project.kaizen.simWorkMode?.[aSt.id] : undefined) ?? aSt.workMode) === 'multi_manned',
    );
  };
  const out: PrecedenceViolation[] = [];
  for (const op of project.operations) {
    const preds = effectivePredecessors(project, op, future);
    if (op.scope !== 'cyclic' || !preds.length) continue;
    const bBar = opToBar[op.id];
    const bRank = bBar !== undefined ? barRank[bBar] : undefined;
    if (bBar === undefined || bRank === undefined) continue;
    for (const pid of preds) {
      const pred = byId.get(pid);
      if (!pred || pred.scope !== 'cyclic') continue;
      if (isDecoupledByBuffer(project, pred, op, future)) continue; // WIP buffer lifts steady-state blocking
      const aBar = opToBar[pid];
      const aRank = aBar !== undefined ? barRank[aBar] : undefined;
      if (aBar === undefined || aRank === undefined) continue;
      if (bRank < aRank) {
        if (isSharedCoopPair(pred, op)) continue;
        out.push({
          fromId: pred.id, toId: op.id,
          fromName: pred.name, toName: op.name,
          fromBar: barLabel(aBar), toBar: barLabel(bBar),
        });
      }
    }
  }
  return out;
}
