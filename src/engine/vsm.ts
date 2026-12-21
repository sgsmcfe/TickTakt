import type { Category, Project, WipBuffer } from '../types/domain';
import { analyze, primaryOperator, primaryStation, referenceBaseSec, type Analysis } from './statistics';
import { computeTakt } from './capacity';
import { computeOpKaizen, resolveOpMasking } from './yamazumi';
import { clamp, EPS, safe } from './timeFormat';
import { normBufferWip, resolveEffectiveBuffers, type EffectiveBufferEntry } from './buffers';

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
}
export interface VsmBuffer {
  buffer: WipBuffer;
  afterBoxIndex: number;
  baselineWip: number;
  wip: number;
  waitSec: number;
  overflow: boolean;
  isSim?: boolean;
  isModified?: boolean;
}
export interface VsmResult {
  boxes: VsmBox[]; buffers: VsmBuffer[]; unplaced: WipBuffer[]; paceSec: number;
  totalWip: number; processSec: number; vaSec: number; waitSec: number; leadSec: number; pcePct: number;
  whatIf: { halfWip: { leadSec: number; pcePct: number }; onePiece: { leadSec: number; pcePct: number } };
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
    const key = `${st ?? ''}|${oper ?? ''}`;
    const par = future && st ? Math.max(1, Math.floor(project.kaizen.stationParallel?.[st] ?? 1)) : 1;
    if (!cur || key !== lastKey) {
      cur = { id: `box-${boxes.length}`, stationId: st, operatorId: oper, opIds: [], va: 0, nnva: 0, muda: 0, machine: 0, total: 0, ...(par > 1 ? { parallel: par } : {}) };
      curIdx = boxes.length;
      boxes.push(cur);
      boxOps.push([]);
      lastKey = key;
    }
    const t = (future ? computeOpKaizen(project, op, 'lrt', analysis, true).afterSec : referenceBaseSec(analysis.ops[op.id], op, project.methodology)) / par;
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

  // Steady-state parallel masked machine absorption within each box (2nd piece onwards)
  for (let bi = 0; bi < boxes.length; bi++) {
    const box = boxes[bi]!;
    const items = boxOps[bi] ?? [];
    const machineWin = new Map<string, { sec: number; used: number }>();
    for (const item of items) {
      if (item.op.category === 'MACHINE') {
        const prev = machineWin.get(item.op.id);
        machineWin.set(item.op.id, { sec: (prev?.sec ?? 0) + item.t, used: 0 });
      }
    }
    if (!machineWin.size) continue;
    let absorbed = 0;
    for (const item of items) {
      if (!item.canMask || item.op.category === 'MACHINE' || item.t <= EPS) continue;
      const mCfg = resolveOpMasking(project, item.op, future);
      if (!mCfg || mCfg.ratio <= EPS) continue;
      const win = machineWin.get(mCfg.machineOpId);
      if (!win) continue;
      const parallelAsk = item.t * clamp(mCfg.ratio, 0, 1);
      const free = Math.max(0, win.sec - win.used);
      const maskedPart = Math.min(parallelAsk, free);
      win.used += parallelAsk;
      absorbed += maskedPart;
    }
    if (absorbed > EPS) {
      box.maskedSec = absorbed;
      box.total = Math.max(0, box.total - Math.min(box.machine, absorbed));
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
    placed.push({
      buffer: b,
      afterBoxIndex: idx,
      baselineWip,
      wip: effWip,
      waitSec: effWip * paceSec,
      overflow: b.maxCapacity > 0 && overflowCheckVal > b.maxCapacity,
      ...(entry.isSimAdded ? { isSim: true } : {}),
      ...(entry.isSimModified ? { isModified: true } : {}),
    });
  }
  placed.sort((a, b) => a.afterBoxIndex - b.afterBoxIndex);
  const processSec = boxes.reduce((s, b) => s + b.total, 0); const vaSec = boxes.reduce((s, b) => s + b.va, 0);
  const waitSec = placed.reduce((s, b) => s + b.waitSec, 0); const leadSec = processSec + waitSec;
  const pce = (lead: number) => (lead > 0 ? Math.min(100, (vaSec / lead) * 100) : 0);
  const halfWait = waitSec / 2; const oneWait = placed.reduce((s, b) => s + Math.min(b.wip, 1) * paceSec, 0);
  return {
    boxes, buffers: placed, unplaced, paceSec, totalWip: placed.reduce((s, b) => s + b.wip, 0), processSec, vaSec, waitSec, leadSec, pcePct: pce(leadSec),
    whatIf: { halfWip: { leadSec: processSec + halfWait, pcePct: pce(processSec + halfWait) }, onePiece: { leadSec: processSec + oneWait, pcePct: pce(processSec + oneWait) } },
  };
}
