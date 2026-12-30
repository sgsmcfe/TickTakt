import type { Observation, Project } from '../types/domain';
import { analyze, primaryOperator, primaryStation, referenceBaseSec, standardizeManualSec, validObservation, type Analysis } from './statistics';
import { computeOpKaizen, resolveOpMasking, OFF_STATION, UNASSIGNED } from './yamazumi';
import { effectivePredecessors, isDecoupledByBuffer, opsWithEffectivePredecessors, topologicalSortOps } from './pert';
import { computeStationWalkMatrix } from './spaghetti';
import { clamp, EPS } from './timeFormat';

export type GanttGroup = 'operator' | 'station' | 'operation' | 'combined';
export interface GanttItem { id: string; operationId: string; operatorId: string; stationId?: string; start: number; end: number; row: number; category: string; scope: string; machine: boolean; masked?: boolean; }
export interface GanttLane { key: string; label: string; items: GanttItem[]; rows: number; busySec: number; idleSec: number; spanStart: number; spanEnd: number; untimed?: boolean; }

/** Greedy interval partitioning: returns number of rows and assigns `row` to every item. */
export function packRows(items: { start: number; end: number; row: number }[]): number {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const rowEnds: number[] = [];
  for (const it of sorted) {
    let r = rowEnds.findIndex(e => it.start >= e - EPS);
    if (r < 0) { r = rowEnds.length; rowEnds.push(it.end); } else rowEnds[r] = Math.max(rowEnds[r]!, it.end);
    it.row = r;
  }
  return rowEnds.length;
}
export function mergedBusy(intervals: [number, number][]): number {
  if (!intervals.length) return 0;
  const s = [...intervals].sort((a, b) => a[0] - b[0]); let busy = 0; let [cs, ce] = s[0]!;
  for (let i = 1; i < s.length; i++) { const [a, b] = s[i]!; if (a <= ce + EPS) ce = Math.max(ce, b); else { busy += ce - cs; cs = a; ce = b; } }
  return busy + (ce - cs);
}

export function observedGantt(project: Project, o: { videoId?: string; group: GanttGroup; from?: number; to?: number; includeEmpty?: boolean }): GanttLane[] {
  const allVideos = !o.videoId || o.videoId === '__all';
  const opById = new Map(project.operations.map(x => [x.id, x]));
  const videoOffsets = new Map<string, number>();
  if (allVideos && project.videos.length > 1) {
    let acc = 0;
    for (const v of project.videos) {
      videoOffsets.set(v.id, acc);
      const maxEnd = Math.max(v.durationSec || 0, ...project.observations.filter(x => x.videoId === v.id).map(x => x.endSec));
      acc += maxEnd + 5;
    }
  }
  const obs = project.observations.filter(x => validObservation(x) && (allVideos || x.videoId === o.videoId));
  const opName = (id: string) => project.operations.find(x => x.id === id)?.name ?? id;
  const oprName = (id: string) => project.operators.find(x => x.id === id)?.name ?? id;
  const stName = (id?: string) => (id ? project.stations.find(x => x.id === id)?.name ?? id : 'Off-Station');
  const keyOf = (x: Observation) => o.group === 'operator' ? x.operatorId : o.group === 'station' ? x.stationId ?? OFF_STATION : o.group === 'operation' ? x.operationId : `${x.operatorId}|${x.stationId ?? OFF_STATION}`;
  const labelOf = (x: Observation) => o.group === 'operator' ? oprName(x.operatorId) : o.group === 'station' ? stName(x.stationId) : o.group === 'operation' ? opName(x.operationId) : `${oprName(x.operatorId)} @ ${stName(x.stationId)}`;
  const lanes = new Map<string, { label: string; items: GanttItem[] }>();
  if (o.includeEmpty) {
    if (o.group === 'operator') project.operators.forEach(op => lanes.set(op.id, { label: op.name, items: [] }));
    else if (o.group === 'station') [...project.stations].sort((a, b) => a.order - b.order).forEach(st => lanes.set(st.id, { label: st.name, items: [] }));
    else if (o.group === 'operation') [...project.operations].sort((a, b) => a.sequenceOrder - b.sequenceOrder).forEach(op => lanes.set(op.id, { label: op.name, items: [] }));
  }
  for (const x of obs) {
    const off = allVideos ? (videoOffsets.get(x.videoId) ?? 0) : 0;
    const s = x.startSec + off;
    const e = x.endSec + off;
    if ((o.from !== undefined && e < o.from) || (o.to !== undefined && s > o.to)) continue;
    const k = keyOf(x); if (!lanes.has(k)) lanes.set(k, { label: labelOf(x), items: [] });
    const op = opById.get(x.operationId);
    const isMaskedOnce = !!x.maskedOnce || !!x.maskedByMachineOpId || !!op?.maskedByMachineOpId;
    lanes.get(k)!.items.push({ id: x.id, operationId: x.operationId, operatorId: x.operatorId, stationId: x.stationId, start: s, end: e, row: 0, category: op?.category ?? 'VA', scope: op?.scope ?? 'cyclic', machine: op?.category === 'MACHINE', ...(isMaskedOnce ? { masked: true } : {}) });
  }
  const out = [...lanes.entries()].map(([key, l]) => {
    if (!l.items.length) {
      return { key, label: l.label, items: [], rows: 1, busySec: 0, idleSec: 0, spanStart: 0, spanEnd: 0, untimed: true };
    }
    const rows = packRows(l.items);
    const spanStart = Math.min(...l.items.map(i => i.start)); const spanEnd = Math.max(...l.items.map(i => i.end));
    const busy = mergedBusy(l.items.filter(i => !i.machine && !i.masked).map(i => [i.start, i.end] as [number, number]));
    return { key, label: l.label, items: l.items, rows, busySec: busy, idleSec: Math.max(0, spanEnd - spanStart - busy), spanStart, spanEnd };
  });
  return o.group === 'operation' && o.includeEmpty ? out : out.sort((a, b) => a.label.localeCompare(b.label));
}

export interface SwctItem {
  operationId: string; start: number; end: number; category: string; machine: boolean;
  masked?: boolean; shared?: boolean; waitSec?: number; waitForOpId?: string; decoupledByBuffer?: string; labelSuffix?: string;
}
export interface SwctLane { key: string; label: string; items: SwctItem[]; totalSec: number; offCycleSec: number; }
export interface SwctResult {
  lanes: SwctLane[]; taktSec: number; maxSec: number;
  totalWaitSec: number;
  decoupledEdges: { fromOpId: string; toOpId: string; bufferName: string }[];
}

/** Standard cycle: sequential manual work per lane; enforces PERT precedence blocking unless decoupled by a WIP buffer or in steady-state pipeline. */
export function standardGantt(project: Project, group: 'operator' | 'station', analysis: Analysis = analyze(project), opts?: { future?: boolean; includeEmpty?: boolean; cycleRegime?: 'steady' | 'first'; includeWalk?: boolean }): SwctResult {
  const future = !!opts?.future;
  const disableMasking = opts?.cycleRegime === 'first';
  const pipelineSteady = opts?.cycleRegime === 'steady';
  const walkMatrix = opts?.includeWalk && group === 'operator' ? computeStationWalkMatrix(project, future) : undefined;
  const lastStationByLane = new Map<string, string>();
  const k = future ? project.kaizen : undefined;
  const lanes = new Map<string, SwctLane>();
  const clocks = new Map<string, number>();
  const sharedStationIds = new Set(project.stations.filter(s => (s.sharedOperatorIds?.length ?? 0) >= 2).map(s => s.id));
  const operatorIdSet = new Set(project.operators.map(o => o.id));
  const stationIdSet = new Set(project.stations.map(s => s.id));

  const labelFor = (key: string) => {
    const base = key === UNASSIGNED ? 'Unassigned' : key === OFF_STATION ? 'Off-Station / Line Support'
      : group === 'operator' ? project.operators.find(o => o.id === key)?.name ?? k?.virtualBars.find(v => v.id === key)?.name ?? key
      : project.stations.find(s => s.id === key)?.name ?? k?.virtualBars.find(v => v.id === key)?.name ?? key;
    const par = group === 'station' && k ? Math.max(1, Math.floor(k.stationParallel?.[key] ?? 1)) : 1;
    const sharedTag = group === 'station' && sharedStationIds.has(key) ? ' ⇄' : '';
    return `${base}${sharedTag}${par > 1 ? ` (×${par})` : ''}`;
  };
  const get = (key: string) => {
    if (!lanes.has(key)) {
      lanes.set(key, { key, label: labelFor(key), items: [], totalSec: 0, offCycleSec: 0 });
      clocks.set(key, 0);
    }
    return lanes.get(key)!;
  };
  if (group === 'operator') project.operators.forEach(o => get(o.id)); else project.stations.forEach(s => get(s.id));
  if (k) k.virtualBars.forEach(v => get(v.id));

  const opById = new Map(project.operations.map(o => [o.id, o]));
  const decoupledEdges: { fromOpId: string; toOpId: string; bufferName: string }[] = [];
  const seenDecoupled = new Set<string>();
  let totalWaitSec = 0;

  const variants = project.variants ?? [];
  const hasVariants = future && variants.length > 0;
  const totalMix = variants.reduce((s, v) => s + Math.max(0, v.mixPct), 0);
  const variantMult = (opId: string): number => {
    if (!hasVariants) return 1;
    if (totalMix > EPS) return variants.reduce((s, v) => s + (Math.max(0, v.mixPct) / totalMix) * Math.max(0, v.opMultipliers?.[opId] ?? 1), 0);
    return variants.reduce((s, v) => s + Math.max(0, v.opMultipliers?.[opId] ?? 1), 0) / variants.length;
  };

  const laneKeyForOp = (op: typeof project.operations[number]): string => {
    let key = (group === 'operator' ? primaryOperator(project, op) : primaryStation(project, op)) || UNASSIGNED;
    if (group === 'station' && op.scope === 'off_cycle') key = OFF_STATION;
    const moved = k?.moves?.[op.id];
    if (moved) {
      const validMove = group === 'operator' ? !stationIdSet.has(moved) : !operatorIdSet.has(moved);
      if (validMove) key = moved;
    }
    return key;
  };

  const cyclicOrdered = topologicalSortOps(opsWithEffectivePredecessors(project, future).filter(o => o.scope === 'cyclic')).order;
  const offCycleOps = project.operations.filter(o => o.scope === 'off_cycle').sort((a, b) => a.sequenceOrder - b.sequenceOrder);

  // Pass 1: Pre-index cyclic MACHINE operations and steady-state masked manual tasks on the same lane
  interface PlannedMaskedTask {
    op: typeof project.operations[number];
    laneKey: string;
    remainingDur: number;
    targetMachineIds: string[];
    freqSuffix: string;
    isShared: boolean;
  }
  const machineLaneByOp = new Map<string, string>();
  const machClusterRoot = new Map<string, string>();
  const clusterMembersByRoot = new Map<string, string[]>();
  const maskedTaskList: PlannedMaskedTask[] = [];
  const opDurMap = new Map<string, number>();
  const opKeyMap = new Map<string, string>();
  const opMaskRatio = new Map<string, number>();

  for (const op of cyclicOrdered) {
    if (k?.eliminateMuda && op.category === 'MUDA') continue;
    const key = laneKeyForOp(op);
    const stId = primaryStation(project, op);
    const par = k && stId ? Math.max(1, Math.floor(k.stationParallel?.[stId] ?? 1)) : 1;
    const baseDur = (future ? computeOpKaizen(project, op, 'lrt', analysis, true).afterSec : referenceBaseSec(analysis.ops[op.id], op, project.methodology)) / par;
    const dur = baseDur * variantMult(op.id);
    opDurMap.set(op.id, dur);
    opKeyMap.set(op.id, key);
    if (op.category === 'MACHINE') {
      machineLaneByOp.set(op.id, key);
    }
  }

  if (!disableMasking) {
    // Union-Find over cyclic MACHINE ops on the same lane linked by resolveOpMasking
    const machOps = cyclicOrdered.filter(o => o.category === 'MACHINE');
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
    for (const op of machOps) {
      const key = opKeyMap.get(op.id)!;
      const mCfg = resolveOpMasking(project, op, future);
      if (!mCfg || mCfg.ratio <= EPS) continue;
      for (const mid of mCfg.machineOpIds) {
        if (machineLaneByOp.get(mid) === key) ufUnion(op.id, mid);
      }
    }
    const comps = new Map<string, string[]>();
    for (const op of machOps) {
      const r = ufFind(op.id);
      const list = comps.get(r) ?? [];
      list.push(op.id);
      comps.set(r, list);
    }
    for (const comp of comps.values()) {
      if (comp.length < 2) continue;
      const firstId = comp[0]!;
      clusterMembersByRoot.set(firstId, comp);
      for (const mid of comp) machClusterRoot.set(mid, firstId);
    }

    for (const op of cyclicOrdered) {
      if (k?.eliminateMuda && op.category === 'MUDA') continue;
      if (op.category === 'MACHINE') continue;
      const key = opKeyMap.get(op.id)!;
      const split = k?.splits?.[op.id];
      const validSplit = split && split.targetBar && split.targetBar !== key && split.secondPct > 0 && split.secondPct < 100
        && (group === 'operator' ? !stationIdSet.has(split.targetBar) : !operatorIdSet.has(split.targetBar));
      if (validSplit) continue; // Split tasks are scheduled as sequential parts across lanes
      const mCfg = resolveOpMasking(project, op, future);
      if (!mCfg || mCfg.ratio <= EPS) continue;
      const targetMachineIds: string[] = [];
      for (const mid of mCfg.machineOpIds) {
        if (machineLaneByOp.get(mid) !== key) continue;
        const root = machClusterRoot.get(mid) ?? mid;
        if (!targetMachineIds.includes(root)) targetMachineIds.push(root);
      }
      if (targetMachineIds.length === 0) continue;
      const ratio = clamp(mCfg.ratio, 0, 1);
      const dur = opDurMap.get(op.id) ?? 0;
      const maskedDur = dur * ratio;
      if (maskedDur <= EPS) continue;
      const stId = primaryStation(project, op);
      const isShared = !!stId && sharedStationIds.has(stId);
      const freqSuffix = mCfg.everyK && mCfg.everyK > 1 ? `masked 1/${mCfg.everyK}` : ratio < 1 - EPS ? `masked ${Math.round(ratio * 100)}%` : 'masked';
      opMaskRatio.set(op.id, ratio);
      maskedTaskList.push({ op, laneKey: key, remainingDur: maskedDur, targetMachineIds, freqSuffix, isShared });
    }
  }

  // Pass 2: Schedule sequential work & machine windows
  const opEnd = new Map<string, number>();
  const opStart = new Map<string, number>();
  const resolvePredReady = (op: typeof project.operations[number], ignoreOpId?: string) => {
    let predReady = 0;
    let waitForOpId: string | undefined;
    let decoupledByBuffer: string | undefined;
    const myKey = opKeyMap.get(op.id);
    for (const pid of op.predecessorIds ?? []) {
      if (pid === ignoreOpId) continue;
      const predOp = opById.get(pid);
      if (!predOp) continue;
      // In explicit steady-state pipeline (2nd+ cycle), cross-lane precedence runs in parallel
      if (pipelineSteady && myKey && opKeyMap.get(pid) && opKeyMap.get(pid) !== myKey) continue;
      const buf = isDecoupledByBuffer(project, predOp, op, future);
      if (buf) {
        decoupledByBuffer = buf.name;
        const edgeKey = `${pid}->${op.id}`;
        if (!seenDecoupled.has(edgeKey)) {
          seenDecoupled.add(edgeKey);
          decoupledEdges.push({ fromOpId: pid, toOpId: op.id, bufferName: buf.name });
        }
        continue;
      }
      const pEnd = opEnd.get(pid) ?? 0;
      if (pEnd > predReady + EPS) { predReady = pEnd; waitForOpId = pid; }
    }
    return { predReady, waitForOpId, decoupledByBuffer };
  };

  for (const op of cyclicOrdered) {
    if (k?.eliminateMuda && op.category === 'MUDA') continue;
    const key = opKeyMap.get(op.id)!;
    const lane = get(key);
    const stId = primaryStation(project, op);
    const isShared = !!stId && sharedStationIds.has(stId);
    const dur = opDurMap.get(op.id) ?? 0;
    const { predReady, waitForOpId, decoupledByBuffer } = resolvePredReady(op);

    if (op.category === 'MACHINE') {
      const cRoot = machClusterRoot.get(op.id);
      if (cRoot && cRoot !== op.id) {
        const rootStart = opStart.get(cRoot) ?? Math.max(clocks.get(key) ?? 0, predReady);
        const start = Math.max(rootStart, predReady);
        const machEnd = start + dur;
        const rootOp = opById.get(cRoot);
        lane.items.push({
          operationId: op.id, start, end: machEnd, category: 'MACHINE', machine: true, masked: true, shared: isShared,
          ...(rootOp ? { labelSuffix: `// ${rootOp.name}` } : {}),
          ...(decoupledByBuffer ? { decoupledByBuffer } : {}),
        });
        opStart.set(op.id, start);
        opEnd.set(op.id, machEnd);
        clocks.set(key, Math.max(clocks.get(key) ?? 0, machEnd));
        continue;
      }

      const clock = clocks.get(key) ?? 0;
      const start = Math.max(clock, predReady);
      const waitSec = start > clock + EPS ? start - clock : 0;
      if (waitSec > 0) totalWaitSec += waitSec;
      const machEnd = start + dur;
      const members = clusterMembersByRoot.get(op.id);
      const clusterMaxDur = members ? Math.max(...members.map(mid => opDurMap.get(mid) ?? 0)) : dur;
      const clusterWindowEnd = start + clusterMaxDur;
      lane.items.push({
        operationId: op.id, start, end: machEnd, category: 'MACHINE', machine: true, shared: isShared,
        ...(waitSec > 0 ? { waitSec, waitForOpId } : {}),
        ...(decoupledByBuffer ? { decoupledByBuffer } : {}),
      });
      opStart.set(op.id, start);

      // Cascade masked manual tasks inside [start, clusterWindowEnd]
      let mCursor = start;
      for (const mt of maskedTaskList) {
        if (mt.laneKey !== key || mt.remainingDur <= EPS || !mt.targetMachineIds.includes(op.id)) continue;
        const mInfo = resolvePredReady(mt.op, op.id);
        const mStart = Math.max(mCursor, mInfo.predReady);
        const isLastTarget = mt.targetMachineIds[mt.targetMachineIds.length - 1] === op.id;
        const capLeft = Math.max(0, clusterWindowEnd - mStart);
        const alloc = isLastTarget ? mt.remainingDur : Math.min(mt.remainingDur, capLeft);
        if (alloc <= EPS) continue;
        const mEnd = mStart + alloc;
        lane.items.push({
          operationId: mt.op.id, start: mStart, end: mEnd, category: mt.op.category, machine: false, masked: true,
          shared: mt.isShared, labelSuffix: mt.freqSuffix,
          ...(mInfo.decoupledByBuffer ? { decoupledByBuffer: mInfo.decoupledByBuffer } : {}),
        });
        mt.remainingDur -= alloc;
        opEnd.set(mt.op.id, Math.max(opEnd.get(mt.op.id) ?? 0, mEnd));
        mCursor = mEnd;
      }
      opEnd.set(op.id, machEnd);
      clocks.set(key, Math.max(machEnd, mCursor));
      continue;
    }

    const split = k?.splits?.[op.id];
    const validSplit = split && split.targetBar && split.targetBar !== key && split.secondPct > 0 && split.secondPct < 100
      && (group === 'operator' ? !stationIdSet.has(split.targetBar) : !operatorIdSet.has(split.targetBar));
    if (validSplit && split) {
      const f2 = clamp(split.secondPct, 1, 99) / 100;
      const f1 = 1 - f2;
      const c1 = clocks.get(key) ?? 0;
      const s1 = Math.max(c1, predReady);
      const w1 = s1 > c1 + EPS ? s1 - c1 : 0;
      if (w1 > 0) totalWaitSec += w1;
      lane.items.push({
        operationId: op.id, start: s1, end: s1 + dur * f1, category: op.category, machine: false, shared: isShared,
        labelSuffix: split.part1Name || '1/2',
        ...(w1 > 0 ? { waitSec: w1, waitForOpId } : {}),
        ...(decoupledByBuffer ? { decoupledByBuffer } : {}),
      });
      clocks.set(key, s1 + dur * f1);

      const lane2 = get(split.targetBar);
      const c2 = clocks.get(split.targetBar) ?? 0;
      const s2 = Math.max(c2, predReady);
      const w2 = s2 > c2 + EPS ? s2 - c2 : 0;
      if (w2 > 0) totalWaitSec += w2;
      lane2.items.push({
        operationId: op.id, start: s2, end: s2 + dur * f2, category: op.category, machine: false, shared: isShared,
        labelSuffix: split.part2Name || '2/2',
        ...(w2 > 0 ? { waitSec: w2, waitForOpId } : {}),
        ...(decoupledByBuffer ? { decoupledByBuffer } : {}),
      });
      clocks.set(split.targetBar, s2 + dur * f2);
      opEnd.set(op.id, Math.max(s1 + dur * f1, s2 + dur * f2));
      continue;
    }

    const ratio = opMaskRatio.get(op.id) ?? 0;
    const seqDur = dur * (1 - ratio);
    if (seqDur <= EPS) continue; // Fully masked: already scheduled inside its MACHINE window
    let clock = clocks.get(key) ?? 0;
    if (walkMatrix && stId) {
      const prevSt = lastStationByLane.get(key);
      if (prevSt && prevSt !== stId) {
        const wSec = walkMatrix[prevSt]?.[stId] ?? 0;
        if (wSec > EPS) {
          lane.items.push({ operationId: op.id, start: clock, end: clock + wSec, category: 'MUDA', machine: false, labelSuffix: '🚶 Walk' });
          clock += wSec;
          clocks.set(key, clock);
        }
      }
      lastStationByLane.set(key, stId);
    }
    const start = Math.max(clock, predReady);
    const waitSec = start > clock + EPS ? start - clock : 0;
    if (waitSec > 0) totalWaitSec += waitSec;
    lane.items.push({
      operationId: op.id, start, end: start + seqDur, category: op.category, machine: false, shared: isShared,
      ...(waitSec > 0 ? { waitSec, waitForOpId } : {}),
      ...(decoupledByBuffer ? { decoupledByBuffer } : {}),
    });
    clocks.set(key, start + seqDur);
    opEnd.set(op.id, Math.max(opEnd.get(op.id) ?? 0, start + seqDur));
  }

  for (const op of offCycleOps) {
    const key = laneKeyForOp(op);
    const lane = get(key);
    const stId = primaryStation(project, op);
    const par = k && stId ? Math.max(1, Math.floor(k.stationParallel?.[stId] ?? 1)) : 1;
    const offDur = (future ? computeOpKaizen(project, op, 'lrt', analysis, true).afterSec : standardizeManualSec(analysis.offCycle[op.id]?.unitSec ?? 0, op.category, project.methodology, op)) * variantMult(op.id);
    lane.offCycleSec += offDur / par;
  }

  if (future && (k?.simSteps?.length ?? 0) > 0) {
    for (const step of k!.simSteps!) {
      const dur = Number.isFinite(step.durationSec) ? Math.max(0, step.durationSec) : 0;
      if (dur <= EPS) continue;
      const key = group === 'operator'
        ? (step.operatorId || project.operators[0]?.id || UNASSIGNED)
        : (step.stationId || (step.stationName ? `simst-${step.id}` : UNASSIGNED));
      const lane = get(key);
      const clock = clocks.get(key) ?? 0;
      lane.items.push({
        operationId: step.id, start: clock, end: clock + dur, category: step.category,
        machine: step.category === 'MACHINE', labelSuffix: `${step.name} (Sim)`,
      });
      clocks.set(key, clock + dur);
    }
  }

  const simTakt = future && k?.simTaktSec && k.simTaktSec > 0 ? k.simTaktSec : 0;
  const taktSec = simTakt > 0 ? simTakt : analysis.taktSec;
  const out = [...lanes.values()]
    .map(l => ({ ...l, totalSec: Math.max(0, ...l.items.map(i => i.end)) }))
    .filter(l => opts?.includeEmpty || l.items.length || l.offCycleSec > 0);
  return { lanes: out, taktSec, maxSec: Math.max(0, ...out.map(l => l.totalSec)), totalWaitSec, decoupledEdges };
}

