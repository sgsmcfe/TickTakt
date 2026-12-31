import type { Category, Project, WipBuffer } from '../types/domain';
import { analyze, primaryOperator, primaryStation, type Analysis } from './statistics';
import { computeTakt } from './capacity';
import { computeOpKaizen, effectiveStationParallel, effectiveVariantMult } from './effectiveDuration';
import { clamp, EPS, safe } from './timeFormat';
import { normBufferWip, resolveEffectiveBuffers, type EffectiveBufferEntry } from './buffers';
import { effectivePredecessors } from './pert';
import { computeIntraStationMakespan, resolveEffectiveTopology, resolveStationParallelMachines } from './topology';

export { normBufferWip, resolveEffectiveBuffers, type EffectiveBufferEntry };
export type VsmPace = 'takt' | 'bottleneck';
export interface VsmBox {
  id: string;
  stationId?: string;
  stationName?: string;
  operatorId?: string;
  opIds: string[];
  va: number;
  nnva: number;
  muda: number;
  machine: number;
  /** Manual time absorbed inside parallel masked machine windows in this box */
  maskedSec?: number;
  total: number;
  parallel?: number;
  isSim?: boolean;
  col?: number;
  lane?: number;
  critical?: boolean;
}
export interface VsmBuffer {
  buffer: WipBuffer;
  afterBoxIndex: number;
  toBoxIndex?: number;
  baselineWip: number;
  wip: number;
  waitSec: number;
  /** Process-to-Discrete batch formation delay floor (B-1)*pace when transferBatchSize > 1 */
  batchWaitSec?: number;
  branchShare?: number;
  overflow: boolean;
  isSim?: boolean;
  isModified?: boolean;
}
export interface VsmEdge {
  from: number;
  to: number;
  critical: boolean;
}
export interface VsmResult {
  boxes: VsmBox[]; buffers: VsmBuffer[]; unplaced: WipBuffer[]; paceSec: number;
  edges: VsmEdge[]; hasBranches: boolean;
  totalWip: number; processSec: number; vaSec: number; waitSec: number; leadSec: number; pcePct: number;
  totalProcessSec: number; totalVaSec: number;
  whatIf: { halfWip: { leadSec: number; pcePct: number }; onePiece: { leadSec: number; pcePct: number } };
  flowGroups?: import('../types/domain').FlowGroup[];
  conwipPallets?: number;
}

function addCatTime(box: VsmBox, cat: Category, sec: number) {
  if (cat === 'VA') box.va += sec;
  else if (cat === 'NNVA') box.nnva += sec;
  else if (cat === 'MUDA') box.muda += sec;
  else box.machine += sec;
  box.total += sec;
}

export function computeVsm(project: Project, pace: VsmPace = 'takt', analysis: Analysis = analyze(project), opts?: { future?: boolean }): VsmResult {
  const future = !!opts?.future;
  const effTopo = resolveEffectiveTopology(project, future, analysis);
  const ops = [...project.operations].filter(o => o.scope === 'cyclic').sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  const resolvedBuffers = resolveEffectiveBuffers(project, future);
  const activeBuffers = resolvedBuffers.filter(e => !e.isSimRemoved);
  const cut = new Set(activeBuffers.map(e => e.buffer.afterOperationId).filter((x): x is string => !!x));
  const activeSc = future && project.kaizen.activeScenarioId
    ? (project.kaizen.scenarios ?? []).find(s => s.id === project.kaizen.activeScenarioId)
    : undefined;
  const movesMap = future ? (activeSc ? activeSc.moves : project.kaizen.moves) : undefined;
  const splitsMap = future ? (activeSc ? activeSc.splits : project.kaizen.splits) : undefined;
  const stationIds = new Set(project.stations.map(s => s.id));
  const stationById = new Map(project.stations.map(s => [s.id, s]));
  const operatorIds = new Set([...project.operators.map(o => o.id), ...(future ? project.kaizen.virtualBars.map(v => v.id) : [])]);

  const boxes: VsmBox[] = [];
  const boxOps: { op: (typeof ops)[number]; t: number; canMask: boolean }[][] = [];
  const pendingSplits: { targetBar: string; cat: Category; sec: number; opId: string }[] = [];
  const opBox = new Map<string, number>();
  let cur: VsmBox | undefined; let curIdx = -1; let lastKey = '';

  for (const op of ops) {
    const baseSt = primaryStation(project, op);
    const baseOper = primaryOperator(project, op);
    let st = baseSt;
    let oper = baseOper;
    const moved = movesMap?.[op.id];
    if (moved) {
      if (activeSc) oper = moved;
      else if (stationIds.has(moved)) st = moved;
      else if (operatorIds.has(moved) || moved.startsWith('sc-op-')) oper = moved;
      else oper = moved;
    }
    const stObj = st ? stationById.get(st) : undefined;
    const isMultiOpStation = Boolean(
      st && (
        effTopo.stationWorkMode[st] === 'multi_manned' ||
        (stObj?.sharedOperatorIds?.length ?? 0) >= 2
      ),
    );
    const key = isMultiOpStation ? `${st}|__multi` : `${st ?? ''}|${oper ?? ''}`;
    const par = effectiveStationParallel(project, st, future);
    if (!cur || key !== lastKey) {
      cur = { id: `box-${boxes.length}`, stationId: st, operatorId: oper, opIds: [], va: 0, nnva: 0, muda: 0, machine: 0, total: 0, ...(par > 1 ? { parallel: par } : {}) };
      curIdx = boxes.length;
      boxes.push(cur);
      boxOps.push([]);
      lastKey = key;
    }
    const rwFactor = st ? (effTopo.stationReworkFactor[st] ?? 1) : 1;
    const rawSec = computeOpKaizen(project, op, 'lrt', analysis, future).afterSec * effectiveVariantMult(project, op.id, 'weighted');
    const t = (rawSec * rwFactor) / par;
    cur.opIds.push(op.id);
    opBox.set(op.id, curIdx);

    const split = splitsMap?.[op.id];
    if (split && split.targetBar && split.targetBar !== st && split.targetBar !== oper && split.secondPct > 0 && split.secondPct < 100) {
      const f2 = clamp(split.secondPct, 1, 99) / 100;
      const f1 = 1 - f2;
      addCatTime(cur, op.category, t * f1);
      boxOps[curIdx]!.push({ op, t: t * f1, canMask: false });
      pendingSplits.push({ targetBar: split.targetBar, cat: op.category, sec: t * f2, opId: op.id });
    } else {
      addCatTime(cur, op.category, t);
      boxOps[curIdx]!.push({ op, t, canMask: true });
    }
    if (cut.has(op.id)) { cur = undefined; curIdx = -1; }
  }

  for (const sp of pendingSplits) {
    let targetBox = boxes.find(b => b.operatorId === sp.targetBar || b.stationId === sp.targetBar);
    if (!targetBox) {
      const isSt = stationIds.has(sp.targetBar);
      targetBox = {
        id: `box-${boxes.length}`,
        stationId: isSt ? sp.targetBar : undefined,
        operatorId: isSt ? undefined : sp.targetBar,
        opIds: [], va: 0, nnva: 0, muda: 0, machine: 0, total: 0,
      };
      boxes.push(targetBox);
      boxOps.push([]);
    }
    if (!targetBox.opIds.includes(sp.opId)) targetBox.opIds.push(sp.opId);
    addCatTime(targetBox, sp.cat, sp.sec);
  }

  // Steady-state parallel machine masking (multi-machine + MACHINE//MACHINE) & Bi-Face CPM within each box
  for (let bi = 0; bi < boxes.length; bi++) {
    const box = boxes[bi]!;
    const items = boxOps[bi] ?? [];
    if (!items.length) continue;
    const durByOpId: Record<string, number> = {};
    for (const item of items) durByOpId[item.op.id] = (durByOpId[item.op.id] ?? 0) + item.t;
    const boxOpList = items.map(x => x.op);
    const isMm = Boolean(box.stationId && effTopo.stationWorkMode[box.stationId] === 'multi_manned');
    if (isMm) {
      const cpm = computeIntraStationMakespan(boxOpList, durByOpId, future, project);
      const rawSum = items.reduce((s, it) => s + it.t, 0);
      const absorbed = Math.max(0, rawSum - cpm.makespanSec);
      if (absorbed > EPS) {
        box.maskedSec = absorbed;
        box.total = Math.max(0, box.total - absorbed);
      }
      continue;
    }
    if (box.machine <= EPS) continue;
    const res = resolveStationParallelMachines(boxOpList, durByOpId, project, future);
    const rawSum = items.reduce((s, it) => s + it.t, 0);
    const absorbed = Math.max(0, rawSum - res.totalSec);
    if (absorbed > EPS) {
      box.maskedSec = absorbed;
      box.total = Math.max(0, box.total - absorbed);
    }
  }

  // Simulation-only new steps / stations (never alters measured project.operations)
  if (future && (project.kaizen.simSteps?.length ?? 0) > 0) {
    const cutBoxIndices = new Set<number>();
    for (let bi = 0; bi < boxes.length; bi++) {
      const bOps = boxes[bi]!.opIds;
      const last = bOps[bOps.length - 1];
      if (last && cut.has(last)) cutBoxIndices.add(bi);
    }
    for (const step of project.kaizen.simSteps!) {
      const dur = Math.max(0, safe(step.durationSec, 0));
      const existingIdx = step.stationId && !step.stationName
        ? boxes.findIndex((b, idx) => !cutBoxIndices.has(idx) && b.stationId === step.stationId && (!step.operatorId || b.operatorId === step.operatorId))
        : -1;
      if (existingIdx >= 0) {
        const target = boxes[existingIdx]!;
        target.opIds.push(step.id);
        addCatTime(target, step.category, dur);
        opBox.set(step.id, existingIdx);
        if (cut.has(step.id)) cutBoxIndices.add(existingIdx);
      } else {
        const afterIdx = step.insertAfterOpId !== undefined ? opBox.get(step.insertAfterOpId) : undefined;
        const insertIdx = afterIdx !== undefined ? afterIdx + 1 : boxes.length;
        const nb: VsmBox = {
          id: `simbox-${step.id}`,
          stationId: step.stationId,
          stationName: step.stationName || step.name,
          operatorId: step.operatorId,
          opIds: [step.id],
          va: 0, nnva: 0, muda: 0, machine: 0, total: 0,
          isSim: true,
        };
        addCatTime(nb, step.category, dur);
        boxes.splice(insertIdx, 0, nb);
        const shiftedCuts = new Set<number>();
        for (const cIdx of cutBoxIndices) shiftedCuts.add(cIdx >= insertIdx ? cIdx + 1 : cIdx);
        cutBoxIndices.clear();
        for (const cIdx of shiftedCuts) cutBoxIndices.add(cIdx);
        if (cut.has(step.id)) cutBoxIndices.add(insertIdx);
        for (const [oid, bIdx] of opBox.entries()) {
          if (bIdx >= insertIdx) opBox.set(oid, bIdx + 1);
        }
        opBox.set(step.id, insertIdx);
      }
    }
  }

  const bottleneck = Math.max(0, ...boxes.map(b => b.total));
  const simTakt = future && project.kaizen.simTaktSec && project.kaizen.simTaktSec > 0 ? project.kaizen.simTaktSec : 0;
  const paceSec = pace === 'takt'
    ? (simTakt > 0 ? simTakt : future && activeSc && activeSc.taktSeconds > 0 ? activeSc.taktSeconds : computeTakt(project.takt).taktSec)
    : bottleneck;
  const placed: VsmBuffer[] = []; const unplaced: WipBuffer[] = [];
  for (const entry of activeBuffers) {
    const b = entry.buffer;
    let idx = b.afterOperationId ? opBox.get(b.afterOperationId) : undefined;
    if (idx === undefined && !b.afterOperationId && b.fromStationId && b.toStationId) {
      for (let i = 0; i < boxes.length - 1; i++) if (boxes[i]!.stationId === b.fromStationId && boxes[i + 1]!.stationId === b.toStationId) { idx = i; break; }
      if (idx === undefined) {
        let lastFrom = -1;
        let hasLaterTo = false;
        for (let i = 0; i < boxes.length; i++) {
          if (boxes[i]!.stationId === b.fromStationId) lastFrom = i;
          else if (lastFrom >= 0 && boxes[i]!.stationId === b.toStationId) hasLaterTo = true;
        }
        if (lastFrom >= 0 && hasLaterTo) idx = lastFrom;
      }
    }
    if (idx === undefined || idx >= boxes.length) { unplaced.push(b); continue; }
    const baselineWip = entry.baseline ? normBufferWip(entry.baseline).avg : entry.effectiveWipAvg;
    const effWip = entry.effectiveWipAvg;
    const simActiveOnBuf = entry.isSimAdded || entry.isSimModified;
    const overflowCheckVal = simActiveOnBuf ? effWip : normBufferWip(b).max;
    const afterOp = b.afterOperationId ? ops.find(o => o.id === b.afterOperationId) : undefined;
    const afterStId = afterOp ? (primaryStation(project, afterOp) || afterOp.defaultStationId) : b.fromStationId;
    const branchInfo = afterStId ? effTopo.stationBranchMap[afterStId] : undefined;
    const branchShare = branchInfo ? Math.max(0.05, branchInfo.share) : 1;
    const tb = Math.max(1, Math.round(b.transferBatchSize || 1));
    const batchWaitSec = tb > 1 ? (tb - 1) * (paceSec / branchShare) : 0;
    const waitSec = Math.max(effWip * (paceSec / branchShare), batchWaitSec);
    placed.push({
      buffer: b,
      afterBoxIndex: idx,
      baselineWip,
      wip: effWip,
      waitSec,
      ...(batchWaitSec > EPS ? { batchWaitSec } : {}),
      branchShare,
      overflow: b.maxCapacity > 0 && overflowCheckVal > b.maxCapacity,
      ...(entry.isSimAdded ? { isSim: true } : {}),
      ...(entry.isSimModified ? { isModified: true } : {}),
    });
  }
  placed.sort((a, b) => a.afterBoxIndex - b.afterBoxIndex);

  // Step A: Contract PERT precedence graph onto VSM boxes
  const nBoxes = boxes.length;
  const hasExplicitPert = ops.some(op => effectivePredecessors(project, op, future).length > 0);
  const adj: Set<number>[] = Array.from({ length: nBoxes }, () => new Set<number>());
  const canReach = (start: number, target: number): boolean => {
    if (start === target) return true;
    const seen = new Set<number>([start]);
    const stack = [start];
    while (stack.length) {
      const curNode = stack.pop()!;
      for (const nxt of adj[curNode] ?? []) {
        if (nxt === target) return true;
        if (!seen.has(nxt)) { seen.add(nxt); stack.push(nxt); }
      }
    }
    return false;
  };
  const tryAddEdge = (u: number | undefined, v: number | undefined) => {
    if (u === undefined || v === undefined || u === v || u < 0 || v < 0 || u >= nBoxes || v >= nBoxes) return;
    if (!adj[u]!.has(v) && !canReach(v, u)) adj[u]!.add(v);
  };

  if (hasExplicitPert && nBoxes > 1) {
    for (const op of ops) {
      const v = opBox.get(op.id);
      for (const predId of effectivePredecessors(project, op, future)) {
        tryAddEdge(opBox.get(predId), v);
      }
    }
    if (future && (project.kaizen.simSteps?.length ?? 0) > 0) {
      for (const step of project.kaizen.simSteps!) {
        if (step.insertAfterOpId) tryAddEdge(opBox.get(step.insertAfterOpId), opBox.get(step.id));
      }
    }
    for (const pb of placed) {
      if (pb.buffer.toStationId) {
        const targetIdx = boxes.findIndex((b, idx) => idx > pb.afterBoxIndex && b.stationId === pb.buffer.toStationId);
        if (targetIdx !== -1) tryAddEdge(pb.afterBoxIndex, targetIdx);
      }
    }
    const hasIn = new Array<boolean>(nBoxes).fill(false);
    for (let u = 0; u < nBoxes; u++) {
      for (const v of adj[u]!) hasIn[v] = true;
    }
    for (let u = 0; u < nBoxes; u++) {
      if (adj[u]!.size === 0 && !hasIn[u]) {
        if (u > 0) tryAddEdge(u - 1, u);
        if (u < nBoxes - 1) tryAddEdge(u, u + 1);
      }
    }
  }

  let edgeCount = adj.reduce((s, set) => s + set.size, 0);
  if (edgeCount === 0 && nBoxes > 1) {
    for (let i = 0; i < nBoxes - 1; i++) adj[i]!.add(i + 1);
    edgeCount = nBoxes - 1;
  } else if (edgeCount > 0) {
    // Transitive reduction: remove direct u -> w if a path u -> ... -> w of length >= 2 exists
    for (let u = 0; u < nBoxes; u++) {
      const direct = [...adj[u]!];
      for (const w of direct) {
        adj[u]!.delete(w);
        if (!canReach(u, w)) adj[u]!.add(w);
      }
    }
  }

  const outList: number[][] = adj.map(s => [...s].sort((a, b) => a - b));
  const inList: number[][] = Array.from({ length: nBoxes }, () => []);
  for (let u = 0; u < nBoxes; u++) {
    for (const v of outList[u]!) inList[v]!.push(u);
  }
  const sourceCount = inList.filter(arr => arr.length === 0).length;
  const hasBranches = nBoxes > 1 && (
    inList.some(arr => arr.length > 1) ||
    outList.some(arr => arr.length > 1) ||
    sourceCount >= 2
  );

  // Step B: Attach placed buffers to their exact downstream branch when known
  for (const pb of placed) {
    const succs = outList[pb.afterBoxIndex] ?? [];
    if (pb.buffer.toStationId) {
      const matchSucc = succs.find(v => boxes[v]?.stationId === pb.buffer.toStationId);
      if (matchSucc !== undefined) pb.toBoxIndex = matchSucc;
    }
    if (pb.toBoxIndex === undefined && succs.length === 1) {
      pb.toBoxIndex = succs[0];
    }
  }

  // Topological order (guaranteed acyclic)
  const topo: number[] = [];
  const inDegRem = inList.map(arr => arr.length);
  const q: number[] = [];
  for (let i = 0; i < nBoxes; i++) if (inDegRem[i] === 0) q.push(i);
  while (q.length) {
    const u = q.shift()!;
    topo.push(u);
    for (const v of outList[u]!) {
      inDegRem[v]!--;
      if (inDegRem[v] === 0) q.push(v);
    }
  }

  // Step C: Critical Path DP (Lead Time, VA, Process, PCE, What-If)
  const evalDagPath = (wipValue: (pb: VsmBuffer) => number) => {
    const edgeWait = (u: number, v: number) => placed
      .filter(pb => pb.afterBoxIndex === u && (pb.toBoxIndex === undefined || pb.toBoxIndex === v))
      .reduce((s, pb) => s + wipValue(pb) * (paceSec / (pb.branchShare ?? 1)), 0);
    const sinkWait = (u: number) => (outList[u]!.length === 0
      ? placed.filter(pb => pb.afterBoxIndex === u).reduce((s, pb) => s + wipValue(pb) * (paceSec / (pb.branchShare ?? 1)), 0)
      : 0);

    const bestEnd = new Array<number>(nBoxes).fill(0);
    const bestPred = new Array<number>(nBoxes).fill(-1);
    for (const u of topo) {
      const preds = inList[u]!;
      let maxIn = 0;
      let predChoice = -1;
      for (const p of preds) {
        const cand = bestEnd[p]! + edgeWait(p, u);
        if (predChoice === -1 || cand > maxIn) { maxIn = cand; predChoice = p; }
      }
      bestEnd[u] = maxIn + boxes[u]!.total;
      bestPred[u] = predChoice;
    }

    let endNode = -1;
    let leadSec = 0;
    for (let u = 0; u < nBoxes; u++) {
      if (outList[u]!.length > 0) continue;
      const cand = bestEnd[u]! + sinkWait(u);
      if (endNode === -1 || cand > leadSec) { endNode = u; leadSec = cand; }
    }

    const critBoxes = new Set<number>();
    const critEdges = new Set<string>();
    let curNode = endNode;
    while (curNode !== -1) {
      critBoxes.add(curNode);
      const p = bestPred[curNode]!;
      if (p !== -1) critEdges.add(`${p}->${curNode}`);
      curNode = p;
    }

    const processSec = [...critBoxes].reduce((s, u) => s + boxes[u]!.total, 0);
    const vaSec = [...critBoxes].reduce((s, u) => s + boxes[u]!.va, 0);
    const waitSec = Math.max(0, leadSec - processSec);
    const pcePct = leadSec > 0 ? Math.min(100, (vaSec / leadSec) * 100) : 0;
    return { leadSec, processSec, vaSec, waitSec, pcePct, critBoxes, critEdges };
  };

  const mainEval = nBoxes > 0
    ? evalDagPath(pb => pb.wip)
    : { leadSec: 0, processSec: 0, vaSec: 0, waitSec: 0, pcePct: 0, critBoxes: new Set<number>(), critEdges: new Set<string>() };
  const halfEval = nBoxes > 0 ? evalDagPath(pb => pb.wip / 2) : mainEval;
  const oneEval = nBoxes > 0 ? evalDagPath(pb => Math.min(pb.wip, 1)) : mainEval;

  // Step D: Column & Swimlane coordinates
  const col = new Array<number>(nBoxes).fill(0);
  const lane = new Array<number>(nBoxes).fill(0);
  if (hasBranches) {
    for (const u of topo) {
      const preds = inList[u]!;
      col[u] = preds.length ? Math.max(...preds.map(p => col[p]! + 1)) : 0;
    }
    const occupied = new Set<string>();
    for (const u of topo) {
      if (mainEval.critBoxes.has(u)) {
        lane[u] = 0;
        occupied.add(`${col[u]}:0`);
      }
    }
    for (const u of topo) {
      if (mainEval.critBoxes.has(u)) continue;
      const predLane = inList[u]!.length ? lane[inList[u]![0]!]! : 1;
      let chosen = Math.max(1, predLane);
      if (occupied.has(`${col[u]}:${chosen}`)) {
        chosen = 1;
        while (occupied.has(`${col[u]}:${chosen}`)) chosen++;
      }
      lane[u] = chosen;
      occupied.add(`${col[u]}:${chosen}`);
    }
  } else {
    for (let i = 0; i < nBoxes; i++) { col[i] = i; lane[i] = 0; }
  }

  for (let i = 0; i < nBoxes; i++) {
    boxes[i]!.col = col[i];
    boxes[i]!.lane = lane[i];
    boxes[i]!.critical = mainEval.critBoxes.has(i);
  }

  const edges: VsmEdge[] = [];
  for (let u = 0; u < nBoxes; u++) {
    for (const v of outList[u]!) {
      edges.push({ from: u, to: v, critical: mainEval.critEdges.has(`${u}->${v}`) });
    }
  }

  const totalProcessSec = boxes.reduce((s, b) => s + b.total, 0);
  const totalVaSec = boxes.reduce((s, b) => s + b.va, 0);
  return {
    boxes,
    buffers: placed,
    unplaced,
    paceSec,
    edges,
    hasBranches,
    totalWip: placed.reduce((s, b) => s + b.wip, 0),
    processSec: mainEval.processSec,
    vaSec: mainEval.vaSec,
    waitSec: mainEval.waitSec,
    leadSec: mainEval.leadSec,
    pcePct: mainEval.pcePct,
    totalProcessSec,
    totalVaSec,
    whatIf: {
      halfWip: { leadSec: halfEval.leadSec, pcePct: halfEval.pcePct },
      onePiece: { leadSec: oneEval.leadSec, pcePct: oneEval.pcePct },
    },
    ...(effTopo.flowGroups.length ? { flowGroups: effTopo.flowGroups } : {}),
    ...(effTopo.conwipPallets !== undefined ? { conwipPallets: effTopo.conwipPallets } : {}),
  };
}
