import type { Observation, Operation, Operator, Project, SimStep, Station, Location, WipBuffer, LayoutBlock, MudaTag, FrequencyConfig, PartQualityStatus } from '../types/domain';
import { uid } from '../data/defaults';
import { formatTakeCode, videoAnchorPrefix, safe, clamp, EPS } from '../engine/timeFormat';
import { resolveObsMudaNote } from '../engine/statistics';
import { resolveEffectiveBuffers } from '../engine/buffers';

export interface OpenCapture { operationId: string; startSec: number; operatorId: string; stationId?: string; locationId?: string; batchMode: Observation['batchMode']; batchSize: number; qualityStatus?: PartQualityStatus; }

export type CaptureScope = 'all' | 'time_study' | 'smed';
export type LoopScope = 'cyclic' | 'off_cycle' | 'smed' | 'cyclic_smed' | 'all';

export type OperationKind = 'cyclic' | 'off_cycle' | 'smed';

export const isSmedOp = (o: Operation): boolean =>
  o.scope === 'off_cycle' && o.frequencyConfig?.mode === 'per_changeover';

export const getOperationKind = (o: Operation): OperationKind =>
  o.scope === 'cyclic' ? 'cyclic' : isSmedOp(o) ? 'smed' : 'off_cycle';

export const opMatchesLoopScope = (o: Operation, loopScope: LoopScope): boolean =>
  loopScope === 'all' ? true
    : loopScope === 'off_cycle' ? (o.scope === 'off_cycle' && !isSmedOp(o))
    : loopScope === 'smed' ? isSmedOp(o)
    : loopScope === 'cyclic_smed' ? (o.scope === 'cyclic' || isSmedOp(o))
    : o.scope === 'cyclic';

export const touch = (p: Project): Project => ({ ...p, updatedAt: Date.now() });

export const cyclicOps = (p: Project) => p.operations.filter(o => o.scope === 'cyclic').sort((a, b) => a.sequenceOrder - b.sequenceOrder);
export const sortedOps = (p: Project) => [...p.operations].sort((a, b) => a.sequenceOrder - b.sequenceOrder);
export const opHotkeyLetter = (index: number): string | undefined =>
  index >= 0 && index < 26
    ? String.fromCharCode(65 + index)
    : index >= 26 && index < 52
      ? `⇧${String.fromCharCode(65 + (index - 26))}`
      : undefined;
export const opIndexFromKey = (key: string, shiftKey = false): number => {
  if (!/^[a-zA-Z]$/.test(key)) return -1;
  const base = key.toUpperCase().charCodeAt(0) - 65;
  return shiftKey ? 26 + base : base;
};
export const opBadgeLabel = (index: number): string => opHotkeyLetter(index) ?? `#${index + 1}`;

/** Cyclic operations assigned to a given operator (falls back to all cyclic ops if none are explicitly assigned). */
export function cyclicOpsForOperator(p: Project, operatorId?: string): Operation[] {
  const all = cyclicOps(p);
  if (!operatorId) return all;
  const mine = all.filter(o => o.defaultOperatorId === operatorId);
  return mine.length ? mine : all;
}

/** All operations (cyclic + off-cycle) belonging to a given operator, or all if none assigned. */
export function opsForOperator(p: Project, operatorId?: string): Operation[] {
  const all = sortedOps(p);
  if (!operatorId) return all;
  const mine = all.filter(o => o.defaultOperatorId === operatorId);
  return mine.length ? mine : all;
}

export type OpFilterCategory = 'VA' | 'NNVA' | 'NVA' | 'OFFCYCLE' | 'SMED';
export type OpFilterState = 'unmeasured' | 'muda' | 'low_n';

export interface CaptureDisplayFilters {
  operatorIds: string[];
  stationIds: string[];
  categories: OpFilterCategory[];
  states: OpFilterState[];
  groupByStation?: boolean;
}

/** Filter operations for Phase 1 / Live timeline and pads by CaptureScope and optional operator/station/display filters. */
export function captureOps(
  p: Project,
  scope: CaptureScope,
  operatorId?: string,
  filterByOp = false,
  stationId?: string,
  filterByStation = false,
  displayFilters?: Partial<CaptureDisplayFilters>,
): Operation[] {
  const activeOpFilter = filterByOp && !!operatorId;
  const activeStFilter = filterByStation && !!stationId;
  let list = activeOpFilter ? opsForOperator(p, operatorId) : sortedOps(p);
  if (scope === 'smed') {
    const allSmed = sortedOps(p).filter(isSmedOp);
    if (activeOpFilter) {
      const mine = allSmed.filter(o => o.defaultOperatorId === operatorId);
      list = mine.length ? mine : allSmed;
    } else {
      list = allSmed;
    }
  } else if (scope === 'time_study') {
    list = list.filter(o => !isSmedOp(o));
  }
  if (activeStFilter) {
    const byStation = list.filter(o => o.defaultStationId === stationId);
    if (byStation.length) list = byStation;
  }
  if (displayFilters) {
    const { operatorIds, stationIds, categories, states } = displayFilters;
    if (operatorIds && operatorIds.length > 0) {
      list = list.filter(o => !!o.defaultOperatorId && operatorIds.includes(o.defaultOperatorId));
    }
    if (stationIds && stationIds.length > 0) {
      list = list.filter(o => !!o.defaultStationId && stationIds.includes(o.defaultStationId));
    }
    if (categories && categories.length > 0) {
      list = list.filter(o => {
        if (isSmedOp(o)) return categories.includes('SMED');
        if (o.scope === 'off_cycle') return categories.includes('OFFCYCLE');
        return (categories as readonly string[]).includes(o.category);
      });
    }
    if (states && states.length > 0) {
      list = list.filter(o => {
        const obs = p.observations.filter(x => x.operationId === o.id && !x.excluded);
        return states.some(st => {
          if (st === 'unmeasured') return obs.length === 0;
          if (st === 'muda') return obs.some(x => x.mudaTagIds.length > 0);
          if (st === 'low_n') return obs.length > 0 && obs.length < 5;
          return false;
        });
      });
    }
    if (displayFilters.groupByStation) {
      const stationRank = new Map(
        [...p.stations].sort((a, b) => a.order - b.order).map((s, i) => [s.id, i]),
      );
      const rankOf = (stationId?: string) => (stationId && stationRank.has(stationId) ? stationRank.get(stationId)! : Number.MAX_SAFE_INTEGER);
      list = [...list].sort((a, b) => rankOf(a.defaultStationId) - rankOf(b.defaultStationId));
    }
  }
  return list;
}

export function nextCyclicOp(p: Project, opId: string, operatorId?: string): { op: Operation; wrapped: boolean } | undefined {
  const ops = cyclicOpsForOperator(p, operatorId);
  if (ops.length === 0) return undefined;
  const i = ops.findIndex(o => o.id === opId);
  if (i < 0) return { op: ops[0]!, wrapped: false };
  const j = (i + 1) % ops.length;
  return { op: ops[j]!, wrapped: j === 0 };
}

/** Unified next-step resolver for Auto-Chain across Time Study (cyclic), SMED changeover steps, and LoopScope. */
export function nextCaptureOp(
  p: Project,
  opId: string | undefined,
  scope: CaptureScope,
  operatorId?: string,
  filterByOp = !!operatorId,
  loopScope?: LoopScope,
): { op: Operation; wrapped: boolean } | undefined {
  // Explicit loopScope override when requested by user in Video Timing
  if (loopScope && scope !== 'smed') {
    const base = (filterByOp && operatorId ? opsForOperator(p, operatorId) : sortedOps(p))
      .filter(o => opMatchesLoopScope(o, loopScope));
    const pool = scope === 'time_study' ? base.filter(o => !isSmedOp(o)) : base;
    if (pool.length) {
      if (!opId) return { op: pool[0]!, wrapped: false };
      const i = pool.findIndex(o => o.id === opId);
      if (i < 0) return { op: pool[0]!, wrapped: false };
      const j = (i + 1) % pool.length;
      return { op: pool[j]!, wrapped: j === 0 };
    }
  }
  const cur = opId ? p.operations.find(o => o.id === opId) : undefined;
  const smedList = captureOps(p, 'smed', operatorId, filterByOp);
  if (scope === 'smed' || (scope === 'all' && cur && isSmedOp(cur))) {
    if (!smedList.length) return undefined;
    if (!opId) return { op: smedList[0]!, wrapped: false };
    const i = smedList.findIndex(o => o.id === opId);
    if (i < 0) return { op: smedList[0]!, wrapped: false };
    const j = (i + 1) % smedList.length;
    return { op: smedList[j]!, wrapped: j === 0 };
  }
  const opFilter = filterByOp ? operatorId : undefined;
  const cyc = opId ? nextCyclicOp(p, opId, opFilter) : undefined;
  if (cyc) return cyc;
  const cycAll = cyclicOpsForOperator(p, opFilter);
  if (cycAll.length) return { op: cycAll[0]!, wrapped: false };
  if (scope === 'all' && smedList.length) return { op: smedList[0]!, wrapped: false };
  return undefined;
}

/** Resolve operations belonging to the active timing loop (independent of display filters unless fallbackOps is provided). */
export function loopOps(
  p: Project,
  opts: {
    loopScope: LoopScope;
    operatorIds?: string[];
    stationIds?: string[];
    fallbackOps?: Operation[];
  },
): Operation[] {
  let list = (opts.fallbackOps ? [...opts.fallbackOps] : sortedOps(p))
    .filter(o => opMatchesLoopScope(o, opts.loopScope));
  if (opts.operatorIds && opts.operatorIds.length > 0) {
    const opSet = new Set(opts.operatorIds);
    list = list.filter(o => !!o.defaultOperatorId && opSet.has(o.defaultOperatorId));
  }
  if (opts.stationIds && opts.stationIds.length > 0) {
    const stSet = new Set(opts.stationIds);
    list = list.filter(o => !!o.defaultStationId && stSet.has(o.defaultStationId));
  }
  return list;
}

/** Next operation in a resolved loop pool (wraps 1 -> N -> 1). */
export function nextLoopOp(pool: Operation[], currentOpId?: string): { op: Operation; wrapped: boolean } | undefined {
  if (!pool.length) return undefined;
  if (!currentOpId) return { op: pool[0]!, wrapped: false };
  const i = pool.findIndex(o => o.id === currentOpId);
  if (i < 0) return { op: pool[0]!, wrapped: false };
  const j = (i + 1) % pool.length;
  return { op: pool[j]!, wrapped: j === 0 };
}

/** Allocate the next monotonic, globally unique take anchor (takeSeq + video-prefixed takeCode). */
export function allocateTakeAnchor(p: Project, videoId: string): { takeSeq: number; takeCode: string; nextTakeSeq: number } {
  const maxExisting = p.observations.reduce((m, o) => Math.max(m, o.takeSeq ?? 0), 0);
  const startSeq = Math.max(
    typeof p.nextTakeSeq === 'number' && Number.isFinite(p.nextTakeSeq) ? Math.floor(p.nextTakeSeq) : 1,
    maxExisting + 1,
  );
  const vIdx = p.videos.findIndex(v => v.id === videoId);
  const vid = vIdx >= 0 ? p.videos[vIdx] : undefined;
  const prefix = videoAnchorPrefix(vid, vIdx >= 0 ? vIdx + 1 : 1);
  const usedCodes = new Set(p.observations.map(o => o.takeCode).filter((x): x is string => !!x));
  let seq = startSeq;
  let candidate = formatTakeCode(prefix, seq);
  while (usedCodes.has(candidate)) {
    seq += 1;
    candidate = formatTakeCode(prefix, seq);
  }
  return { takeSeq: seq, takeCode: candidate, nextTakeSeq: seq + 1 };
}

/** Build an observation from an open capture + stop time. Returns undefined for a zero/negative-length capture. */
export function finishCapture(p: Project, c: OpenCapture, endSec: number, videoId: string): Observation | undefined {
  const start = safe(c.startSec); const end = safe(endSec);
  if (end <= start) return undefined;
  const op = p.operations.find(o => o.id === c.operationId);
  const cycleIndex = op?.scope === 'cyclic'
    ? p.observations.filter(o => o.operationId === c.operationId && o.videoId === videoId && o.operatorId === c.operatorId).length : undefined;
  const alloc = allocateTakeAnchor(p, videoId);
  return {
    id: uid('obs'), videoId, operationId: c.operationId, operatorId: c.operatorId, stationId: c.stationId, locationId: c.locationId,
    startSec: start, endSec: end, batchMode: c.batchMode, batchSize: Math.max(1, c.batchSize), mudaTagIds: [...(op?.defaultMudaTagIds ?? [])],
    takeSeq: alloc.takeSeq, takeCode: alloc.takeCode,
    ...(c.qualityStatus && c.qualityStatus !== 'ok' ? { qualityStatus: c.qualityStatus } : {}),
    kaizenNote: '', excluded: false, cycleIndex,
  };
}

/** Set qualityStatus across all observations in the same cycle (same videoId & cycleIndex), or just obsId if uncycled. */
export function setCycleQualityStatus(p: Project, obsId: string, status: PartQualityStatus): { project: Project; count: number } {
  const obs = p.observations.find(o => o.id === obsId);
  if (!obs) return { project: p, count: 0 };
  const targetStatus = status === 'ok' ? undefined : status;
  let count = 0;
  const observations = p.observations.map(o => {
    const match = obs.cycleIndex !== undefined
      ? (o.videoId === obs.videoId && o.cycleIndex === obs.cycleIndex)
      : o.id === obs.id;
    if (!match) return o;
    count += 1;
    if (targetStatus) return { ...o, qualityStatus: targetStatus };
    const { qualityStatus: _removed, ...rest } = o;
    return rest;
  });
  return { project: touch({ ...p, observations }), count };
}

export function addObservation(p: Project, o: Observation): Project {
  const alloc = allocateTakeAnchor(p, o.videoId);
  const takeSeq = typeof o.takeSeq === 'number' && Number.isFinite(o.takeSeq) && o.takeSeq >= 1 ? Math.floor(o.takeSeq) : alloc.takeSeq;
  const takeCode = o.takeCode?.trim() || formatTakeCode(videoAnchorPrefix(p.videos.find(v => v.id === o.videoId), Math.max(1, p.videos.findIndex(v => v.id === o.videoId) + 1)), takeSeq);
  const finalObs: Observation = o.takeSeq === takeSeq && o.takeCode === takeCode ? o : { ...o, takeSeq, takeCode };
  return touch({
    ...p,
    nextTakeSeq: Math.max(p.nextTakeSeq ?? 1, takeSeq + 1, alloc.nextTakeSeq),
    observations: [...p.observations, finalObs],
  });
}

export function updateObservation(p: Project, id: string, patch: Partial<Observation>): Project {
  return touch({
    ...p,
    observations: p.observations.map(o => {
      if (o.id !== id) return o;
      // Preserve immutable take anchors & Muda notes when timestamps/duration change
      const merged: Observation = {
        ...o,
        ...patch,
        id: o.id,
        takeSeq: o.takeSeq ?? patch.takeSeq,
        takeCode: o.takeCode || patch.takeCode,
      };
      if (patch.kaizenNote !== undefined && patch.mudaNotes === undefined && o.mudaTagIds.length === 1) {
        const tagId = o.mudaTagIds[0]!;
        const nextNotes = { ...(o.mudaNotes ?? {}) };
        if (patch.kaizenNote.trim()) nextNotes[tagId] = patch.kaizenNote.trim();
        else delete nextNotes[tagId];
        merged.mudaNotes = Object.keys(nextNotes).length ? nextNotes : undefined;
      }
      return normalizeObs(merged);
    }),
  });
}
export const deleteObservation = (p: Project, id: string): Project => touch({ ...p, observations: p.observations.filter(o => o.id !== id) });

export function normalizeObs(o: Observation): Observation {
  const s = Math.max(0, safe(o.startSec)); const e = Math.max(s, safe(o.endSec));
  return { ...o, startSec: s, endSec: e, batchSize: Math.max(1, Math.round(safe(o.batchSize, 1))) };
}

export function splitObservation(p: Project, id: string, at: number, opts?: { link?: boolean }): Project {
  const o = p.observations.find(x => x.id === id);
  if (!o || at <= o.startSec || at >= o.endSec) return p;
  const alloc = allocateTakeAnchor(p, o.videoId);
  const gid = opts?.link ? (o.segmentGroupId || uid('seg')) : opts?.link === false ? undefined : o.segmentGroupId;
  const a: Observation = { ...o, endSec: at, ...(gid !== undefined ? { segmentGroupId: gid } : { segmentGroupId: undefined }) };
  const b: Observation = {
    ...o,
    id: uid('obs'),
    startSec: at,
    takeSeq: alloc.takeSeq,
    takeCode: alloc.takeCode,
    ...(gid !== undefined ? { segmentGroupId: gid } : { segmentGroupId: undefined }),
    mudaTagIds: [...o.mudaTagIds],
    ...(o.mudaDurations ? { mudaDurations: { ...o.mudaDurations } } : {}),
    ...(o.mudaNotes ? { mudaNotes: { ...o.mudaNotes } } : {}),
  };
  return touch({
    ...p,
    nextTakeSeq: alloc.nextTakeSeq,
    observations: p.observations.flatMap(x => (x.id === id ? [a, b] : [x])),
  });
}
export { resolveObsMudaNote };

const AUTO_E_CODE_RE = /^E[1-9]\d*$/;
const AUTO_LEGACY_OP_CODE_RE = /^OP[1-9]\d*$/;
const AUTO_OFF_CODE_RE = /^OFF[1-9]\d*$/;
const AUTO_SMED_CODE_RE = /^SMED[1-9]\d*$/;

export function renumberAutoOperationCodes(p: Project): Project {
  const sorted = sortedOps(p);
  let cyc = 0;
  let off = 0;
  let smed = 0;
  const nextCodes = new Map<string, string>();
  for (const o of sorted) {
    const kind = getOperationKind(o);
    if (kind === 'cyclic') {
      const idx = ++cyc;
      const autoCode = `E${idx}`;
      if (!o.code || AUTO_E_CODE_RE.test(o.code) || AUTO_OFF_CODE_RE.test(o.code) || AUTO_SMED_CODE_RE.test(o.code)) {
        if (o.code !== autoCode) nextCodes.set(o.id, autoCode);
      }
      // Preserve legacy OP1..OPn codes on existing cyclic operations
    } else if (kind === 'smed') {
      const autoCode = `SMED${++smed}`;
      if (!o.code || AUTO_E_CODE_RE.test(o.code) || AUTO_LEGACY_OP_CODE_RE.test(o.code) || AUTO_OFF_CODE_RE.test(o.code) || AUTO_SMED_CODE_RE.test(o.code)) {
        if (o.code !== autoCode) nextCodes.set(o.id, autoCode);
      }
    } else {
      const autoCode = `OFF${++off}`;
      if (!o.code || AUTO_E_CODE_RE.test(o.code) || AUTO_LEGACY_OP_CODE_RE.test(o.code) || AUTO_OFF_CODE_RE.test(o.code) || AUTO_SMED_CODE_RE.test(o.code)) {
        if (o.code !== autoCode) nextCodes.set(o.id, autoCode);
      }
    }
  }
  if (!nextCodes.size) return p;
  return {
    ...p,
    operations: p.operations.map(o => {
      const c = nextCodes.get(o.id);
      return c !== undefined ? { ...o, code: c } : o;
    }),
  };
}

export function addOperation(p: Project, partial: Partial<Operation> = {}): { project: Project; op: Operation } {
  const max = p.operations.reduce((m, o) => Math.max(m, o.sequenceOrder), 0);
  const op: Operation = {
    id: uid('op'), sequenceOrder: max + 1, name: partial.name?.trim() || `Operation ${p.operations.length + 1}`, code: partial.code ?? '',
    scope: 'cyclic', category: 'VA', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', ...partial,
  };
  if (op.scope === 'off_cycle' && !op.frequencyConfig) op.frequencyConfig = defaultFrequency();
  const next = renumberAutoOperationCodes(touch({ ...p, operations: [...p.operations, op] }));
  const finalOp = next.operations.find(o => o.id === op.id) ?? op;
  return { project: next, op: finalOp };
}
export const defaultFrequency = (): FrequencyConfig => ({ mode: 'every_x_pieces', piecesInterval: 50, timeIntervalSec: 600 });

export const updateOperation = (p: Project, id: string, patch: Partial<Operation>): Project => {
  const updated = touch({ ...p, operations: p.operations.map(o => (o.id === id ? { ...o, ...patch, id: o.id } : o)) });
  return patch.scope !== undefined || patch.frequencyConfig !== undefined || patch.sequenceOrder !== undefined
    ? renumberAutoOperationCodes(updated)
    : updated;
};

/** Non-destructive conversion between Cyclic, Off-cycle, and SMED: preserves observations and hidden type-specific fields. */
export function convertOperationKind(p: Project, id: string, target: OperationKind): Project {
  const op = p.operations.find(o => o.id === id);
  if (!op || getOperationKind(op) === target) return p;
  let patch: Partial<Operation>;
  if (target === 'cyclic') {
    patch = {
      scope: 'cyclic',
      batchMode: op.batchMode === 'periodic' ? 'one_piece' : op.batchMode,
    };
  } else if (target === 'off_cycle') {
    const prevFreq = op.frequencyConfig;
    const freq: FrequencyConfig = prevFreq && prevFreq.mode !== 'per_changeover'
      ? prevFreq
      : { ...(prevFreq ?? defaultFrequency()), mode: 'every_x_pieces' };
    patch = {
      scope: 'off_cycle',
      batchMode: 'periodic',
      frequencyConfig: freq,
    };
  } else {
    patch = {
      scope: 'off_cycle',
      batchMode: 'periodic',
      smedType: op.smedType ?? 'internal',
      smedCrewIndex: op.smedCrewIndex ?? 1,
      frequencyConfig: { ...(op.frequencyConfig ?? defaultFrequency()), mode: 'per_changeover' },
    };
  }
  return renumberAutoOperationCodes(touch({
    ...p,
    operations: p.operations.map(o => (o.id === id ? { ...o, ...patch, id: o.id } : o)),
  }));
}

export function deleteOperation(p: Project, id: string): Project {
  const nextBufOv: NonNullable<Project['kaizen']['vsmBufferOverrides']> = { ...(p.kaizen.vsmBufferOverrides ?? {}) };
  let bufOvChanged = false;
  for (const [bid, ov] of Object.entries(nextBufOv)) {
    if (ov && typeof ov === 'object' && ov.afterOperationId === id) {
      nextBufOv[bid] = { ...ov, afterOperationId: undefined };
      bufOvChanged = true;
    }
  }
  const nextSimSteps = p.kaizen.simSteps?.map(s => (s.insertAfterOpId === id ? { ...s, insertAfterOpId: undefined } : s));
  const nextSimBufs = p.kaizen.simBuffers?.map(b => (b.afterOperationId === id ? { ...b, afterOperationId: undefined } : b));
  const k = {
    ...p.kaizen,
    moves: { ...p.kaizen.moves },
    targetTimes: { ...p.kaizen.targetTimes },
    reductionPct: { ...(p.kaizen.reductionPct ?? {}) },
    splits: { ...(p.kaizen.splits ?? {}) },
    maskedOverrides: { ...(p.kaizen.maskedOverrides ?? {}) },
    ...(bufOvChanged ? { vsmBufferOverrides: nextBufOv } : {}),
    ...(nextSimSteps ? { simSteps: nextSimSteps } : {}),
    ...(nextSimBufs ? { simBuffers: nextSimBufs } : {}),
    pdca: (p.kaizen.pdca ?? []).map(a =>
      a.operationIds.includes(id)
        ? { ...a, operationIds: a.operationIds.filter(x => x !== id) }
        : a,
    ),
  };
  delete k.moves[id];
  delete k.targetTimes[id];
  delete k.reductionPct[id];
  delete k.splits[id];
  delete k.maskedOverrides[id];
  for (const [opKey, ov] of Object.entries(k.maskedOverrides)) {
    if (!ov) continue;
    if (ov.machineOpIds?.includes(id) || ov.machineOpId === id) {
      const nextIds = (ov.machineOpIds ?? [ov.machineOpId]).filter(mid => mid && mid !== id);
      if (nextIds.length === 0) delete k.maskedOverrides[opKey];
      else k.maskedOverrides[opKey] = { ...ov, machineOpId: nextIds[0]!, ...(nextIds.length > 1 ? { machineOpIds: nextIds } : { machineOpIds: undefined }) };
    }
  }
  return renumberAutoOperationCodes(touch({
    ...p,
    operations: p.operations
      .filter(o => o.id !== id)
      .map(o => {
        const nextMaskIds = o.maskedByMachineOpIds?.filter(mid => mid !== id);
        const nextPrimary = o.maskedByMachineOpId === id ? nextMaskIds?.[0] : o.maskedByMachineOpId;
        return {
          ...o,
          predecessorIds: o.predecessorIds?.filter(pid => pid !== id),
          maskedByMachineOpId: nextPrimary,
          ...(nextMaskIds && nextMaskIds.length > 1 ? { maskedByMachineOpIds: nextMaskIds } : { maskedByMachineOpIds: undefined }),
        };
      }),
    observations: p.observations
      .filter(o => o.operationId !== id)
      .map(o => (o.maskedByMachineOpId === id ? { ...o, maskedByMachineOpId: undefined } : o)),
    buffers: p.buffers.map(b => (b.afterOperationId === id ? { ...b, afterOperationId: undefined } : b)),
    kaizen: k,
  }));
}

export function batchUpdateObservations(p: Project, ids: string[], patch: Partial<Observation>): Project {
  if (!ids.length) return p;
  const set = new Set(ids);
  return touch({
    ...p,
    observations: p.observations.map(o => (set.has(o.id) ? normalizeObs({ ...o, ...patch, id: o.id, takeSeq: o.takeSeq, takeCode: o.takeCode }) : o)),
  });
}

export function shiftObservations(p: Project, ids: string[], deltaSec: number): Project {
  if (!ids.length || !Number.isFinite(deltaSec) || Math.abs(deltaSec) < 0.001) return p;
  const set = new Set(ids);
  return touch({
    ...p,
    observations: p.observations.map(o => {
      if (!set.has(o.id)) return o;
      const dur = Math.max(0.05, o.endSec - o.startSec);
      const startSec = Math.max(0, +(o.startSec + deltaSec).toFixed(3));
      const endSec = +(startSec + dur).toFixed(3);
      return normalizeObs({ ...o, startSec, endSec });
    }),
  });
}

export function moveOperationOrder(p: Project, id: string, dir: -1 | 1): Project {
  const ops = sortedOps(p); const i = ops.findIndex(o => o.id === id); const j = i + dir;
  if (i < 0 || j < 0 || j >= ops.length) return p;
  const a = ops[i]!; const b = ops[j]!;
  return renumberAutoOperationCodes(touch({
    ...p,
    operations: p.operations.map(o => (o.id === a.id ? { ...o, sequenceOrder: b.sequenceOrder } : o.id === b.id ? { ...o, sequenceOrder: a.sequenceOrder } : o)),
  }));
}

/** Reorder an operation via drag-and-drop by moving `fromId` to the position of `toId` and renumbering auto codes. */
export function reorderOperation(p: Project, fromId: string, toId: string): Project {
  if (fromId === toId) return p;
  const ops = sortedOps(p);
  const fromIdx = ops.findIndex(o => o.id === fromId);
  const toIdx = ops.findIndex(o => o.id === toId);
  if (fromIdx < 0 || toIdx < 0) return p;
  const reordered = [...ops];
  const [moved] = reordered.splice(fromIdx, 1);
  reordered.splice(toIdx, 0, moved!);
  const orderMap = new Map(reordered.map((o, idx) => [o.id, idx + 1]));
  return renumberAutoOperationCodes(touch({
    ...p,
    operations: p.operations.map(o => ({ ...o, sequenceOrder: orderMap.get(o.id) ?? o.sequenceOrder })),
  }));
}

const palette = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#dc2626', '#4d7c0f', '#be185d'];
export const pickColor = (i: number) => palette[((i % palette.length) + palette.length) % palette.length]!;

/**
 * Generates an intuitive short code from a name by keeping the 1st character + consonants/digits
 * (removing vowels and spaces, collapsing consecutive duplicate consonants), max 4 chars.
 * Example: "Alice" -> "ALC", "Cell Prep" -> "CLPR", "Rack Vis" -> "RCKV", "St 5 Ship" -> "ST5S".
 */
export function makeConsonantCode(
  name: string,
  fallbackPrefix: string,
  existingCodes: Iterable<string>,
  maxLen = 4,
): string {
  const used = new Set(Array.from(existingCodes, c => c.trim().toUpperCase()).filter(Boolean));
  const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  const leadToken = normalized.split(/[^A-Z0-9]+/)[0] ?? '';
  let base = '';
  if (/^[A-Z]{1,4}\d{1,3}$/.test(leadToken) && leadToken.length <= maxLen) {
    base = leadToken;
  } else {
    const clean = normalized.replace(/[^A-Z0-9]+/g, '');
    if (clean.length > 0) {
      const chars: string[] = [clean[0]!];
      for (let i = 1; i < clean.length; i++) {
        const ch = clean[i]!;
        if (!'AEIOUY'.includes(ch) && ch !== chars[chars.length - 1]) {
          chars.push(ch);
        }
        if (chars.length >= maxLen) break;
      }
      base = chars.join('');
    }
  }
  if (!base) {
    let idx = 1;
    while (used.has(`${fallbackPrefix}${idx}`)) idx += 1;
    return `${fallbackPrefix}${idx}`;
  }
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}${suffix}`)) suffix += 1;
  return `${base}${suffix}`;
}

function makeSequentialCode(prefix: string, existingCodes: string[]): string {
  const used = new Set(existingCodes.map(c => c.toUpperCase()));
  let idx = 1;
  while (used.has(`${prefix}${idx}`)) idx += 1;
  return `${prefix}${idx}`;
}

export function addOperator(p: Project, name: string, role: Operator['role'] = 'line'): { project: Project; item: Operator } {
  const finalName = name.trim() || `Operator ${p.operators.length + 1}`;
  const prefix = role === 'support' ? 'WS' : 'OP';
  const code = makeSequentialCode(prefix, p.operators.map(o => o.code));
  const item: Operator = { id: uid('opr'), name: finalName, code, color: pickColor(p.operators.length), role };
  return { project: touch({ ...p, operators: [...p.operators, item] }), item };
}
export function addStation(p: Project, name: string): { project: Project; item: Station } {
  const finalName = name.trim() || `Station ${p.stations.length + 1}`;
  const code = makeSequentialCode('ST', p.stations.map(s => s.code));
  const item: Station = { id: uid('st'), name: finalName, code, color: pickColor(p.stations.length + 3), order: p.stations.length + 1 };
  return { project: touch({ ...p, stations: [...p.stations, item] }), item };
}
export function addLocation(p: Project, name: string, kind: Location['kind'] = 'rack', isOffProcess = false): { project: Project; item: Location } {
  const finalName = name.trim() || `Location ${p.locations.length + 1}`;
  const code = makeConsonantCode(finalName, 'LOC', p.locations.map(l => l.code));
  const item: Location = { id: uid('loc'), name: finalName, code, kind, isOffProcess, color: '#7c3aed' };
  return { project: touch({ ...p, locations: [...p.locations, item] }), item };
}
export function addMudaTag(p: Project, name: string): { project: Project; item: MudaTag } {
  const item: MudaTag = { id: uid('muda'), name: name.trim() || 'Custom Muda', color: pickColor(p.mudaTags.length), builtin: false };
  return { project: touch({ ...p, mudaTags: [...p.mudaTags, item] }), item };
}

export function removeStation(p: Project, id: string): Project {
  const cleanGroups = (groups?: import('../types/domain').FlowGroup[]) =>
    groups?.map(g => ({
      ...g,
      branches: g.branches.map(b => ({ ...b, stationIds: b.stationIds.filter(sid => sid !== id) })).filter(b => b.stationIds.length > 0),
    })).filter(g => g.branches.length >= 2);
  const nextFlowGroups = cleanGroups(p.flowGroups);
  const nextSimFlowGroups = p.kaizen.simFlowGroups ? cleanGroups(p.kaizen.simFlowGroups) : p.kaizen.simFlowGroups;
  const nextSimWorkMode = p.kaizen.simWorkMode ? { ...p.kaizen.simWorkMode } : undefined;
  if (nextSimWorkMode) delete nextSimWorkMode[id];
  const nextSimRework = p.kaizen.simReworkRatePct ? { ...p.kaizen.simReworkRatePct } : undefined;
  if (nextSimRework) delete nextSimRework[id];
  return touch({
    ...p, stations: p.stations.filter(s => s.id !== id),
    operations: p.operations.map(o => (o.defaultStationId === id ? { ...o, defaultStationId: undefined } : o)),
    observations: p.observations.map(o => (o.stationId === id ? { ...o, stationId: undefined } : o)),
    operators: p.operators.map(o => (o.defaultStationId === id ? { ...o, defaultStationId: undefined } : o)),
    layout: { ...p.layout, blocks: p.layout.blocks.filter(b => !(b.type === 'station' && b.refId === id)) },
    ...(p.flowGroups ? { flowGroups: nextFlowGroups } : {}),
    kaizen: {
      ...p.kaizen,
      ...(nextSimWorkMode ? { simWorkMode: nextSimWorkMode } : {}),
      ...(nextSimRework ? { simReworkRatePct: nextSimRework } : {}),
      ...(p.kaizen.simFlowGroups !== undefined ? { simFlowGroups: nextSimFlowGroups } : {}),
    },
  });
}
export function removeLocation(p: Project, id: string): Project {
  return touch({
    ...p, locations: p.locations.filter(s => s.id !== id),
    operations: p.operations.map(o => (o.defaultLocationId === id ? { ...o, defaultLocationId: undefined } : o)),
    observations: p.observations.map(o => (o.locationId === id ? { ...o, locationId: undefined } : o)),
    layout: { ...p.layout, blocks: p.layout.blocks.filter(b => !(b.type === 'location' && b.refId === id)) },
  });
}
export function removeOperator(p: Project, id: string): Project {
  if (p.operators.length <= 1) return p;
  const fallback = p.operators.find(o => o.id !== id)!.id;
  return touch({ ...p, operators: p.operators.filter(o => o.id !== id), observations: p.observations.map(o => (o.operatorId === id ? { ...o, operatorId: fallback } : o)),
    operations: p.operations.map(o => (o.defaultOperatorId === id ? { ...o, defaultOperatorId: undefined } : o)) });
}

export function addBuffer(p: Project): { project: Project; item: WipBuffer } {
  const item: WipBuffer = { id: uid('buf'), name: `Buffer ${p.buffers.length + 1}`, wipMin: 0, wipAvg: 1, wipMax: 2, maxCapacity: 5, transferBatchSize: 1, note: '' };
  return { project: touch({ ...p, buffers: [...p.buffers, item] }), item };
}
export const updateBuffer = (p: Project, id: string, patch: Partial<WipBuffer>): Project => touch({ ...p, buffers: p.buffers.map(b => (b.id === id ? { ...b, ...patch, id } : b)) });
export function deleteBuffer(p: Project, id: string): Project {
  let kaizen = p.kaizen;
  if (kaizen.vsmWipOverrides && id in kaizen.vsmWipOverrides) {
    const nextOv = { ...kaizen.vsmWipOverrides };
    delete nextOv[id];
    kaizen = { ...kaizen, vsmWipOverrides: nextOv };
  }
  if (kaizen.vsmBufferOverrides && id in kaizen.vsmBufferOverrides) {
    const nextBufOv = { ...kaizen.vsmBufferOverrides };
    delete nextBufOv[id];
    kaizen = { ...kaizen, vsmBufferOverrides: Object.keys(nextBufOv).length ? nextBufOv : undefined };
  }
  return touch({ ...p, buffers: p.buffers.filter(b => b.id !== id), kaizen });
}

export function upsertBlock(p: Project, b: LayoutBlock): Project {
  const w = Math.max(1, Math.round(b.width)); const h = Math.max(1, Math.round(b.height));
  const nb = { ...b, width: Math.min(w, p.layout.gridCols), height: Math.min(h, p.layout.gridRows) };
  nb.x = clamp(Math.round(nb.x), 0, Math.max(0, p.layout.gridCols - nb.width)); nb.y = clamp(Math.round(nb.y), 0, Math.max(0, p.layout.gridRows - nb.height));
  const exists = p.layout.blocks.some(x => x.id === b.id);
  return touch({ ...p, layout: { ...p.layout, blocks: exists ? p.layout.blocks.map(x => (x.id === b.id ? nb : x)) : [...p.layout.blocks, nb] } });
}
export const deleteBlock = (p: Project, id: string): Project => touch({ ...p, layout: { ...p.layout, blocks: p.layout.blocks.filter(b => b.id !== id) } });

/** Simulation-only block upsert (writes to project.kaizen.layoutBlocks without touching measured project.layout.blocks). */
export function upsertSimBlock(p: Project, b: LayoutBlock): Project {
  const w = Math.max(1, Math.round(b.width)); const h = Math.max(1, Math.round(b.height));
  const nb = { ...b, width: Math.min(w, p.layout.gridCols), height: Math.min(h, p.layout.gridRows) };
  nb.x = clamp(Math.round(nb.x), 0, Math.max(0, p.layout.gridCols - nb.width)); nb.y = clamp(Math.round(nb.y), 0, Math.max(0, p.layout.gridRows - nb.height));
  const baseBlocks = p.kaizen.layoutBlocks !== undefined ? p.kaizen.layoutBlocks : p.layout.blocks;
  const exists = baseBlocks.some(x => x.id === b.id);
  const nextBlocks = exists ? baseBlocks.map(x => (x.id === b.id ? nb : x)) : [...baseBlocks, nb];
  return touch({ ...p, kaizen: { ...p.kaizen, active: true, layoutBlocks: nextBlocks } });
}

export function deleteSimBlock(p: Project, id: string): Project {
  const baseBlocks = p.kaizen.layoutBlocks !== undefined ? p.kaizen.layoutBlocks : p.layout.blocks;
  return touch({ ...p, kaizen: { ...p.kaizen, active: true, layoutBlocks: baseBlocks.filter(b => b.id !== id) } });
}

export function addSimOperator(p: Project, name: string, role: Operator['role'] = 'line'): { project: Project; item: Operator } {
  const cur = p.kaizen.simOperators ?? [];
  const finalName = name.trim() || `Sim Operator ${cur.length + 1}`;
  const used = [...p.operators.map(o => o.code), ...cur.map(o => o.code)];
  const code = makeConsonantCode(finalName, 'SOP', used);
  const item: Operator = { id: uid('sim-opr'), name: finalName, code, color: pickColor(p.operators.length + cur.length), role };
  return { project: touch({ ...p, kaizen: { ...p.kaizen, active: true, simOperators: [...cur, item] } }), item };
}
export function updateSimOperator(p: Project, id: string, patch: Partial<Omit<Operator, 'id'>>): Project {
  const cur = p.kaizen.simOperators ?? [];
  return touch({ ...p, kaizen: { ...p.kaizen, active: true, simOperators: cur.map(o => (o.id === id ? { ...o, ...patch, id } : o)) } });
}
export function removeSimOperator(p: Project, id: string): Project {
  const next = (p.kaizen.simOperators ?? []).filter(o => o.id !== id);
  return touch({ ...p, kaizen: { ...p.kaizen, active: true, simOperators: next.length ? next : undefined } });
}

export function addSimStation(p: Project, name: string): { project: Project; item: Station } {
  const cur = p.kaizen.simStations ?? [];
  const finalName = name.trim() || `Sim Station ${cur.length + 1}`;
  const used = [...p.stations.map(s => s.code), ...cur.map(s => s.code)];
  const code = makeConsonantCode(finalName, 'SST', used);
  const item: Station = { id: uid('sim-st'), name: finalName, code, color: pickColor(p.stations.length + cur.length + 3), order: p.stations.length + cur.length + 1 };
  return { project: touch({ ...p, kaizen: { ...p.kaizen, active: true, simStations: [...cur, item] } }), item };
}
export function updateSimStation(p: Project, id: string, patch: Partial<Omit<Station, 'id'>>): Project {
  const cur = p.kaizen.simStations ?? [];
  return touch({ ...p, kaizen: { ...p.kaizen, active: true, simStations: cur.map(s => (s.id === id ? { ...s, ...patch, id } : s)) } });
}
export function removeSimStation(p: Project, id: string): Project {
  const next = (p.kaizen.simStations ?? []).filter(s => s.id !== id);
  const nextBlocks = p.kaizen.layoutBlocks?.filter(b => !(b.type === 'station' && b.refId === id));
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen, active: true,
      simStations: next.length ? next : undefined,
      ...(p.kaizen.layoutBlocks !== undefined ? { layoutBlocks: nextBlocks } : {}),
    },
  });
}

export function addSimLocation(p: Project, name: string, kind: Location['kind'] = 'rack', isOffProcess = false): { project: Project; item: Location } {
  const cur = p.kaizen.simLocations ?? [];
  const finalName = name.trim() || `Sim Location ${cur.length + 1}`;
  const used = [...p.locations.map(l => l.code), ...cur.map(l => l.code)];
  const code = makeConsonantCode(finalName, 'SLC', used);
  const item: Location = { id: uid('sim-loc'), name: finalName, code, kind, isOffProcess, color: '#0ea5e9' };
  return { project: touch({ ...p, kaizen: { ...p.kaizen, active: true, simLocations: [...cur, item] } }), item };
}
export function updateSimLocation(p: Project, id: string, patch: Partial<Omit<Location, 'id'>>): Project {
  const cur = p.kaizen.simLocations ?? [];
  return touch({ ...p, kaizen: { ...p.kaizen, active: true, simLocations: cur.map(l => (l.id === id ? { ...l, ...patch, id } : l)) } });
}
export function removeSimLocation(p: Project, id: string): Project {
  const next = (p.kaizen.simLocations ?? []).filter(l => l.id !== id);
  const nextBlocks = p.kaizen.layoutBlocks?.filter(b => !(b.type === 'location' && b.refId === id));
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen, active: true,
      simLocations: next.length ? next : undefined,
      ...(p.kaizen.layoutBlocks !== undefined ? { layoutBlocks: nextBlocks } : {}),
    },
  });
}

export function resetSimLayout(p: Project): Project {
  const { layoutBlocks: _removed, simStations: _st, simLocations: _lc, simOperators: _op, ...restKaizen } = p.kaizen;
  void _removed; void _st; void _lc; void _op;
  return touch({ ...p, kaizen: restKaizen });
}

function isSameBufferAsBaseline(base: WipBuffer, ov: Partial<Omit<WipBuffer, 'id'>>): boolean {
  const m = { ...base, ...ov, id: base.id };
  return (
    m.name === base.name &&
    (m.afterOperationId ?? '') === (base.afterOperationId ?? '') &&
    (m.fromStationId ?? '') === (base.fromStationId ?? '') &&
    (m.toStationId ?? '') === (base.toStationId ?? '') &&
    Math.abs((m.wipMin ?? 0) - (base.wipMin ?? 0)) <= EPS &&
    Math.abs((m.wipAvg ?? 0) - (base.wipAvg ?? 0)) <= EPS &&
    Math.abs((m.wipMax ?? 0) - (base.wipMax ?? 0)) <= EPS &&
    Math.abs((m.maxCapacity ?? 0) - (base.maxCapacity ?? 0)) <= EPS &&
    Math.round(m.transferBatchSize ?? 1) === Math.round(base.transferBatchSize ?? 1) &&
    (m.note ?? '') === (base.note ?? '')
  );
}

export function setSimVsmWip(p: Project, bufferId: string, wipAvg: number | undefined): Project {
  const nextOv = { ...(p.kaizen.vsmWipOverrides ?? {}) };
  const nextBufOv: NonNullable<Project['kaizen']['vsmBufferOverrides']> = { ...(p.kaizen.vsmBufferOverrides ?? {}) };
  if (wipAvg === undefined || !Number.isFinite(wipAvg) || wipAvg < 0) {
    delete nextOv[bufferId];
    const cur = nextBufOv[bufferId];
    if (cur && typeof cur === 'object' && 'wipAvg' in cur) {
      const { wipAvg: _w, ...restPatch } = cur;
      void _w;
      if (Object.keys(restPatch).length) nextBufOv[bufferId] = restPatch;
      else delete nextBufOv[bufferId];
    }
  } else {
    const rounded = Math.max(0, Math.round(wipAvg * 10) / 10);
    nextOv[bufferId] = rounded;
    if (bufferId in nextBufOv) {
      const cur = nextBufOv[bufferId];
      if (cur === null) delete nextBufOv[bufferId];
      else if (cur && typeof cur === 'object') nextBufOv[bufferId] = { ...cur, wipAvg: rounded };
    }
  }
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      active: wipAvg !== undefined ? true : p.kaizen.active,
      vsmWipOverrides: nextOv,
      vsmBufferOverrides: Object.keys(nextBufOv).length ? nextBufOv : undefined,
    },
  });
}

export function updateSimMeasuredBuffer(p: Project, id: string, patch: Partial<Omit<WipBuffer, 'id'>>): Project {
  const base = p.buffers.find(b => b.id === id);
  if (!base) return p;
  const prevBufOv = p.kaizen.vsmBufferOverrides ?? {};
  const existing = prevBufOv[id];
  const curPatch = existing && typeof existing === 'object' ? existing : {};
  const nextPatch: Partial<Omit<WipBuffer, 'id'>> = { ...curPatch, ...patch };
  if ('afterOperationId' in patch && (patch.afterOperationId ?? '') !== (base.afterOperationId ?? '')) {
    if (!('fromStationId' in patch)) nextPatch.fromStationId = undefined;
    if (!('toStationId' in patch)) nextPatch.toStationId = undefined;
  }
  const nextBufOv: NonNullable<Project['kaizen']['vsmBufferOverrides']> = { ...prevBufOv };
  if (isSameBufferAsBaseline(base, nextPatch)) delete nextBufOv[id];
  else nextBufOv[id] = nextPatch;

  let nextWipOv = p.kaizen.vsmWipOverrides;
  if ('wipAvg' in patch && nextWipOv && id in nextWipOv) {
    nextWipOv = { ...nextWipOv };
    delete nextWipOv[id];
  }
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      active: true,
      ...(nextWipOv ? { vsmWipOverrides: nextWipOv } : {}),
      vsmBufferOverrides: Object.keys(nextBufOv).length ? nextBufOv : undefined,
    },
  });
}

export function removeSimMeasuredBuffer(p: Project, id: string): Project {
  if (!p.buffers.some(b => b.id === id)) return p;
  const nextBufOv: NonNullable<Project['kaizen']['vsmBufferOverrides']> = {
    ...(p.kaizen.vsmBufferOverrides ?? {}),
    [id]: null,
  };
  let nextWipOv = p.kaizen.vsmWipOverrides;
  if (nextWipOv && id in nextWipOv) {
    nextWipOv = { ...nextWipOv };
    delete nextWipOv[id];
  }
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      active: true,
      ...(nextWipOv ? { vsmWipOverrides: nextWipOv } : {}),
      vsmBufferOverrides: nextBufOv,
    },
  });
}

export function restoreSimMeasuredBuffer(p: Project, id: string): Project {
  const nextBufOv: NonNullable<Project['kaizen']['vsmBufferOverrides']> = { ...(p.kaizen.vsmBufferOverrides ?? {}) };
  delete nextBufOv[id];
  let nextWipOv = p.kaizen.vsmWipOverrides;
  if (nextWipOv && id in nextWipOv) {
    nextWipOv = { ...nextWipOv };
    delete nextWipOv[id];
  }
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      ...(nextWipOv ? { vsmWipOverrides: nextWipOv } : {}),
      vsmBufferOverrides: Object.keys(nextBufOv).length ? nextBufOv : undefined,
    },
  });
}

export function applySimVsmHalfWip(p: Project): Project {
  const entries = resolveEffectiveBuffers(p, p.kaizen.active);
  let next: Project = { ...p, kaizen: { ...p.kaizen, active: true } };
  const simUpdates = new Map<string, number>();
  for (const entry of entries) {
    if (entry.isSimRemoved) continue;
    const nextAvg = +(entry.effectiveWipAvg / 2).toFixed(1);
    if (entry.isSimAdded) simUpdates.set(entry.buffer.id, nextAvg);
    else next = setSimVsmWip(next, entry.buffer.id, nextAvg);
  }
  if (simUpdates.size && next.kaizen.simBuffers?.length) {
    next = {
      ...next,
      kaizen: {
        ...next.kaizen,
        simBuffers: next.kaizen.simBuffers.map(b => {
          const val = simUpdates.get(b.id);
          if (val === undefined) return b;
          return { ...b, wipAvg: val, wipMin: Math.min(b.wipMin, val), wipMax: Math.max(b.wipMax, val) };
        }),
      },
    };
  }
  return touch(next);
}

export function applySimVsmOnePiece(p: Project): Project {
  const entries = resolveEffectiveBuffers(p, p.kaizen.active);
  let next: Project = { ...p, kaizen: { ...p.kaizen, active: true } };
  const simUpdates = new Map<string, number>();
  for (const entry of entries) {
    if (entry.isSimRemoved) continue;
    const nextAvg = Math.min(entry.effectiveWipAvg, 1);
    if (entry.isSimAdded) simUpdates.set(entry.buffer.id, nextAvg);
    else next = setSimVsmWip(next, entry.buffer.id, nextAvg);
  }
  if (simUpdates.size && next.kaizen.simBuffers?.length) {
    next = {
      ...next,
      kaizen: {
        ...next.kaizen,
        simBuffers: next.kaizen.simBuffers.map(b => {
          const val = simUpdates.get(b.id);
          if (val === undefined) return b;
          return { ...b, wipAvg: val, wipMin: Math.min(b.wipMin, val), wipMax: Math.max(b.wipMax, val) };
        }),
      },
    };
  }
  return touch(next);
}

export function resetSimVsm(p: Project): Project {
  const { vsmWipOverrides: _w, vsmBufferOverrides: _bo, simSteps: _s, simBuffers: _b, ...rest } = p.kaizen;
  void _w; void _bo; void _s; void _b;
  return touch({ ...p, kaizen: { ...rest, vsmWipOverrides: {} } });
}

export function setSimTakt(p: Project, taktSec: number | undefined): Project {
  if (taktSec === undefined || !Number.isFinite(taktSec) || taktSec <= 0) {
    const { simTaktSec: _removed, ...rest } = p.kaizen;
    void _removed;
    return touch({ ...p, kaizen: rest });
  }
  return touch({ ...p, kaizen: { ...p.kaizen, active: true, simTaktSec: Math.round(taktSec * 100) / 100 } });
}

export function addSimStep(p: Project, partial: Partial<SimStep> = {}): { project: Project; step: SimStep } {
  const existing = p.kaizen.simSteps ?? [];
  const lastCyclic = cyclicOps(p).at(-1);
  const step: SimStep = {
    id: uid('simstep'),
    name: partial.name?.trim() || `New Sim Step ${existing.length + 1}`,
    stationId: partial.stationId,
    stationName: partial.stationName ?? (partial.stationId ? undefined : `Sim Station ${existing.length + 1}`),
    operatorId: partial.operatorId ?? p.operators[0]?.id,
    category: partial.category ?? 'VA',
    durationSec: Math.max(0.1, Number.isFinite(partial.durationSec) ? partial.durationSec! : 15),
    insertAfterOpId: partial.insertAfterOpId ?? existing.at(-1)?.id ?? lastCyclic?.id,
  };
  return {
    project: touch({ ...p, kaizen: { ...p.kaizen, active: true, simSteps: [...existing, step] } }),
    step,
  };
}

export function updateSimStep(p: Project, id: string, patch: Partial<SimStep>): Project {
  const list = p.kaizen.simSteps ?? [];
  if (!list.some(s => s.id === id)) return p;
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      active: true,
      simSteps: list.map(s => (s.id === id ? { ...s, ...patch, durationSec: Math.max(0.1, patch.durationSec ?? s.durationSec) } : s)),
    },
  });
}

export function deleteSimStep(p: Project, id: string): Project {
  const list = (p.kaizen.simSteps ?? []).filter(s => s.id !== id);
  const simBuffers = (p.kaizen.simBuffers ?? []).map(b => (b.afterOperationId === id ? { ...b, afterOperationId: undefined } : b));
  const nextBufOv: NonNullable<Project['kaizen']['vsmBufferOverrides']> = { ...(p.kaizen.vsmBufferOverrides ?? {}) };
  let bufOvChanged = false;
  for (const [bid, ov] of Object.entries(nextBufOv)) {
    if (ov && typeof ov === 'object' && ov.afterOperationId === id) {
      nextBufOv[bid] = { ...ov, afterOperationId: undefined };
      bufOvChanged = true;
    }
  }
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      simSteps: list.length ? list : undefined,
      simBuffers: simBuffers.length ? simBuffers : undefined,
      ...(bufOvChanged ? { vsmBufferOverrides: nextBufOv } : {}),
    },
  });
}

export function addSimBuffer(p: Project, partial: Partial<WipBuffer> = {}): { project: Project; buffer: WipBuffer } {
  const existing = p.kaizen.simBuffers ?? [];
  const defaultAfter = partial.afterOperationId ?? p.kaizen.simSteps?.at(-1)?.id ?? cyclicOps(p).at(-1)?.id;
  const wipAvg = Math.max(0, partial.wipAvg ?? 3);
  const buffer: WipBuffer = {
    id: uid('simbuf'),
    name: partial.name?.trim() || `Sim Buffer ${existing.length + 1}`,
    afterOperationId: defaultAfter,
    wipMin: Math.max(0, partial.wipMin ?? Math.max(0, wipAvg - 1)),
    wipAvg,
    wipMax: Math.max(wipAvg, partial.wipMax ?? wipAvg + 2),
    maxCapacity: Math.max(0, partial.maxCapacity ?? Math.max(5, wipAvg + 2)),
    transferBatchSize: Math.max(1, partial.transferBatchSize ?? 1),
    note: partial.note ?? '',
  };
  return {
    project: touch({ ...p, kaizen: { ...p.kaizen, active: true, simBuffers: [...existing, buffer] } }),
    buffer,
  };
}

export function updateSimBuffer(p: Project, id: string, patch: Partial<WipBuffer>): Project {
  const list = p.kaizen.simBuffers ?? [];
  if (!list.some(b => b.id === id)) return p;
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      active: true,
      simBuffers: list.map(b => (b.id === id ? { ...b, ...patch } : b)),
    },
  });
}

export function deleteSimBuffer(p: Project, id: string): Project {
  const list = (p.kaizen.simBuffers ?? []).filter(b => b.id !== id);
  return touch({
    ...p,
    kaizen: {
      ...p.kaizen,
      simBuffers: list.length ? list : undefined,
    },
  });
}

/** Parse "name;frequency;..." style CSV pasted by users into off-cycle operations. */
export function parseOffCycleCsv(text: string): { name: string; every: number; durationSec: number }[] {
  const out: { name: string; every: number; durationSec: number }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/[;,\t]/).map(s => s.trim());
    if (cells.length < 3) continue;
    const every = Number(cells[1]); const dur = Number(cells[2]);
    if (!cells[0] || !Number.isFinite(every) || !Number.isFinite(dur) || every <= 0 || dur < 0) continue;
    out.push({ name: cells[0], every, durationSec: dur });
  }
  return out;
}
