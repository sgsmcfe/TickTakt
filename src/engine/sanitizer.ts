import type { Project, Observation, Operation, LayoutBlock, Category, BatchMode } from '../types/domain';
import { SCHEMA_VERSION } from '../types/domain';
import { BUILTIN_MUDA, defaultKaizen, defaultLayout, defaultLrt, defaultMethodology, defaultTakt, DEFAULT_REGIMES } from '../data/defaults';
import { assignMissingTakeAnchors, clamp, safe } from './timeFormat';
import { normalizeBlock } from './spaghetti';
import { upcastProjectSchema, type SupportedSchemaVersion } from './schemaUpcaster';

export interface SanitizeResult { project: Project | null; warnings: string[]; }
type R = Record<string, unknown>;
const isObj = (x: unknown): x is R => typeof x === 'object' && x !== null && !Array.isArray(x);
const arr = (x: unknown): R[] => (Array.isArray(x) ? x.filter(isObj) : []);
const str = (x: unknown, d = '') => (typeof x === 'string' ? x : x === undefined || x === null ? d : String(x));
const num = (x: unknown, d: number) => (typeof x === 'number' && Number.isFinite(x) ? x : d);
const oneOf = <T extends string>(x: unknown, allowed: readonly T[], d: T): T => (allowed.includes(x as T) ? (x as T) : d);
const optStr = (x: unknown) => (typeof x === 'string' && x.length ? x : undefined);

/**
 * Repair arbitrary (imported / autosaved / corrupted) JSON into a valid Project.
 * Never throws. Returns project=null only when the input is not an object at all.
 */
export function sanitizeProject(input: unknown): SanitizeResult {
  const warnings: string[] = [];
  if (!isObj(input)) return { project: null, warnings: ['File is not a valid TickTakt project (expected a JSON object).'] };
  const upcasted = upcastProjectSchema(input, SCHEMA_VERSION as SupportedSchemaVersion);
  const raw = upcasted.data;
  const w = (m: string) => { if (warnings.length < 200) warnings.push(m); };
  for (const uw of upcasted.warnings) w(uw);

  const dedupe = <T extends { id: string }>(list: T[], label: string): T[] => {
    const seen = new Set<string>(); const out: T[] = [];
    list.forEach((x, i) => { let id = x.id || `${label}-auto-${i}`; if (seen.has(id)) { w(`Duplicate ${label} id "${id}" renamed.`); id = `${id}-dup${i}`; } seen.add(id); out.push({ ...x, id }); });
    return out;
  };

  const cleanVideoPath = (v: unknown): string | undefined => {
    const s = optStr(v);
    if (!s) return undefined;
    const norm = s.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\.\//, '').trim();
    return norm || undefined;
  };
  const videos = dedupe(arr(raw.videos).map(v => {
    const sourcePath = cleanVideoPath(v.sourcePath);
    const rawSize = typeof v.fileSize === 'number' && Number.isFinite(v.fileSize) && v.fileSize > 0 ? Math.round(v.fileSize) : undefined;
    return {
      id: str(v.id), name: str(v.name, 'Video'), durationSec: Math.max(0, num(v.durationSec, 0)), fileName: str(v.fileName), isSyntheticDemo: v.isSyntheticDemo === true,
      ...(v.isLiveStopwatch === true ? { isLiveStopwatch: true } : {}),
      ...(sourcePath ? { sourcePath } : {}),
      ...(rawSize !== undefined ? { fileSize: rawSize } : {}),
    };
  }), 'video');
  const stations = dedupe(arr(raw.stations).map((s, i) => {
    const par = typeof s.parallelCount === 'number' && Number.isFinite(s.parallelCount) && s.parallelCount > 1 ? clamp(Math.floor(s.parallelCount), 1, 64) : undefined;
    const wm: 'multi_manned' | undefined = s.workMode === 'multi_manned' ? 'multi_manned' : undefined;
    const rw = typeof s.reworkRatePct === 'number' && Number.isFinite(s.reworkRatePct) && s.reworkRatePct > 0 ? clamp(s.reworkRatePct, 0, 50) : undefined;
    return {
      id: str(s.id), name: str(s.name, 'Station'), code: str(s.code), color: str(s.color, '#0ea5e9'), order: num(s.order, i),
      ...(Array.isArray(s.sharedOperatorIds) ? { sharedOperatorIds: [...new Set(s.sharedOperatorIds.filter((x): x is string => typeof x === 'string' && x.length > 0))] } : {}),
      ...(par && par > 1 ? { parallelCount: par } : {}),
      ...(wm ? { workMode: wm } : {}),
      ...(rw && rw > 0 ? { reworkRatePct: rw } : {}),
    };
  }), 'station');
  const locations = dedupe(arr(raw.locations).map(l => ({ id: str(l.id), name: str(l.name, 'Location'), code: str(l.code), kind: oneOf(l.kind, ['rack', 'tool_board', 'buffer', 'qc', 'scrap', 'supermarket', 'printer', 'other'] as const, 'other'), isOffProcess: l.isOffProcess === true, color: str(l.color, '#f59e0b') })), 'location');
  const operators = dedupe(arr(raw.operators).map(o => ({ id: str(o.id), name: str(o.name, 'Operator'), code: str(o.code), color: str(o.color, '#10b981'), role: oneOf(o.role, ['line', 'support'] as const, 'line'), defaultStationId: optStr(o.defaultStationId) })), 'operator');
  const stationIds = new Set(stations.map(s => s.id)); const locIds = new Set(locations.map(s => s.id)); const opIds = new Set(operators.map(s => s.id));
  stations.forEach(s => {
    if (s.sharedOperatorIds) {
      s.sharedOperatorIds = s.sharedOperatorIds.filter(id => opIds.has(id));
      if (!s.sharedOperatorIds.length) delete s.sharedOperatorIds;
    }
  });
  operators.forEach(o => { if (o.defaultStationId && !stationIds.has(o.defaultStationId)) { w(`Operator "${o.name}" referenced a missing station; cleared.`); o.defaultStationId = undefined; } });

  let mudaTags = dedupe(arr(raw.mudaTags).map(m => ({ id: str(m.id), name: str(m.name, 'Muda'), color: str(m.color, '#f43f5e'), builtin: m.builtin === true })), 'muda');
  if (!mudaTags.length) mudaTags = BUILTIN_MUDA.map(m => ({ ...m }));
  const mudaIds = new Set(mudaTags.map(m => m.id));
  const cleanMuda = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((i): i is string => typeof i === 'string' && mudaIds.has(i)))] : []);

  const operations: Operation[] = dedupe(arr(raw.operations).map((o, i) => {
    const scope = oneOf(o.scope, ['cyclic', 'off_cycle'] as const, 'cyclic');
    const f = isObj(o.frequencyConfig) ? o.frequencyConfig : undefined;
    const manual = f && typeof f.manualDurationSec === 'number' && Number.isFinite(f.manualDurationSec) && f.manualDurationSec >= 0 ? f.manualDurationSec : undefined;
    const rawPreds = Array.isArray(o.predecessorIds) ? [...new Set(o.predecessorIds.filter((x): x is string => typeof x === 'string' && x.length > 0))] : undefined;
    const ratingPctOverride = typeof o.ratingPctOverride === 'number' && Number.isFinite(o.ratingPctOverride) ? clamp(o.ratingPctOverride, 50, 200) : undefined;
    const pfdPctOverride = typeof o.pfdPctOverride === 'number' && Number.isFinite(o.pfdPctOverride) ? clamp(o.pfdPctOverride, 0, 100) : undefined;
    const mostCode = optStr(o.mostCode);
    const smedType = o.smedType === 'internal' || o.smedType === 'external' ? o.smedType : undefined;
    const smedCrewIndex = typeof o.smedCrewIndex === 'number' && Number.isFinite(o.smedCrewIndex) ? clamp(Math.floor(o.smedCrewIndex), 1, 8) : undefined;
    let sop: Operation['sop'];
    if (isObj(o.sop)) {
      const anns = Array.isArray(o.sop.annotations)
        ? o.sop.annotations.filter(isObj).map((an, ai) => ({
          id: str(an.id) || `ann-${ai}`,
          kind: oneOf(an.kind, ['arrow', 'box', 'badge'] as const, 'badge'),
          x: clamp(num(an.x, 0.5), 0, 1),
          y: clamp(num(an.y, 0.5), 0, 1),
          ...(typeof an.w === 'number' && Number.isFinite(an.w) ? { w: clamp(an.w, 0.01, 1) } : {}),
          ...(typeof an.h === 'number' && Number.isFinite(an.h) ? { h: clamp(an.h, 0.01, 1) } : {}),
          ...(optStr(an.text) ? { text: str(an.text) } : {}),
          ...(optStr(an.color) ? { color: str(an.color) } : {}),
        }))
        : undefined;
      sop = {
        ...(optStr(o.sop.keyPoints) ? { keyPoints: str(o.sop.keyPoints) } : {}),
        ...(optStr(o.sop.reasons) ? { reasons: str(o.sop.reasons) } : {}),
        ...(optStr(o.sop.safetyNotes) ? { safetyNotes: str(o.sop.safetyNotes) } : {}),
        ...(optStr(o.sop.qualityCheck) ? { qualityCheck: str(o.sop.qualityCheck) } : {}),
        ...(optStr(o.sop.toolsAndParts) ? { toolsAndParts: str(o.sop.toolsAndParts) } : {}),
        ...(optStr(o.sop.snapshotDataUrl) ? { snapshotDataUrl: str(o.sop.snapshotDataUrl) } : {}),
        ...(typeof o.sop.snapshotTimeSec === 'number' && Number.isFinite(o.sop.snapshotTimeSec) ? { snapshotTimeSec: Math.max(0, o.sop.snapshotTimeSec) } : {}),
        ...(o.sop.facesBlurred === true ? { facesBlurred: true } : {}),
        ...(anns && anns.length ? { annotations: anns } : {}),
      };
    }
    let ergo: Operation['ergo'];
    if (isObj(o.ergo)) {
      ergo = {
        neck: clamp(Math.round(num(o.ergo.neck, 1)), 1, 4),
        trunk: clamp(Math.round(num(o.ergo.trunk, 1)), 1, 6),
        legs: clamp(Math.round(num(o.ergo.legs, 1)), 1, 4),
        force: clamp(Math.round(num(o.ergo.force, 0)), 0, 3),
        upperArm: clamp(Math.round(num(o.ergo.upperArm, 1)), 1, 6),
        lowerArm: clamp(Math.round(num(o.ergo.lowerArm, 1)), 1, 2),
        wrist: clamp(Math.round(num(o.ergo.wrist, 1)), 1, 3),
        coupling: clamp(Math.round(num(o.ergo.coupling, 0)), 0, 3),
        activity: clamp(Math.round(num(o.ergo.activity, 0)), 0, 3),
        ...(typeof o.ergo.postureTimeSec === 'number' && Number.isFinite(o.ergo.postureTimeSec) ? { postureTimeSec: Math.max(0, o.ergo.postureTimeSec) } : {}),
        ...(optStr(o.ergo.note) ? { note: str(o.ergo.note) } : {}),
      };
    }
    const op: Operation = {
      id: str(o.id), sequenceOrder: num(o.sequenceOrder, i), name: str(o.name, 'Operation'), code: str(o.code), scope,
      category: oneOf<Category>(o.category, ['VA', 'NNVA', 'MUDA', 'MACHINE'], 'VA'),
      defaultStationId: optStr(o.defaultStationId), defaultOperatorId: optStr(o.defaultOperatorId), defaultLocationId: optStr(o.defaultLocationId),
      batchMode: oneOf<BatchMode>(o.batchMode, ['one_piece', 'batch', 'periodic'], 'one_piece'), defaultBatchSize: Math.max(1, Math.floor(num(o.defaultBatchSize, 1))),
      defaultMudaTagIds: cleanMuda(o.defaultMudaTagIds), kaizenNote: str(o.kaizenNote),
      manualLrtOverrideSec: typeof o.manualLrtOverrideSec === 'number' && Number.isFinite(o.manualLrtOverrideSec) && o.manualLrtOverrideSec >= 0 ? o.manualLrtOverrideSec : undefined,
      maskedByMachineOpId: optStr(o.maskedByMachineOpId),
      ...(Array.isArray(o.maskedByMachineOpIds)
        ? { maskedByMachineOpIds: o.maskedByMachineOpIds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map(x => x.trim()) }
        : {}),
      maskedFrequencyRatio: typeof o.maskedFrequencyRatio === 'number' && Number.isFinite(o.maskedFrequencyRatio) ? clamp(o.maskedFrequencyRatio, 0, 1) : undefined,
      maskedEveryK: typeof o.maskedEveryK === 'number' && Number.isFinite(o.maskedEveryK) && o.maskedEveryK >= 1 ? Math.min(100, Math.round(o.maskedEveryK)) : undefined,
      ...(rawPreds && rawPreds.length ? { predecessorIds: rawPreds } : {}),
      ...(ratingPctOverride !== undefined ? { ratingPctOverride } : {}),
      ...(pfdPctOverride !== undefined ? { pfdPctOverride } : {}),
      ...(mostCode ? { mostCode } : {}),
      ...(o.fixedStation === true ? { fixedStation: true } : {}),
      ...(smedType ? { smedType } : {}),
      ...(smedCrewIndex !== undefined ? { smedCrewIndex } : {}),
      ...(sop ? { sop } : {}),
      ...(ergo ? { ergo } : {}),
      ...(optStr(o.sameProcessAsOpId) ? { sameProcessAsOpId: optStr(o.sameProcessAsOpId) } : {}),
      ...(typeof o.routingShare === 'number' && Number.isFinite(o.routingShare) && o.routingShare > 0 && o.routingShare < 1 ? { routingShare: clamp(o.routingShare, 0.01, 1) } : {}),
      ...(typeof o.simFallbackSec === 'number' && Number.isFinite(o.simFallbackSec) && o.simFallbackSec > 0 ? { simFallbackSec: clamp(o.simFallbackSec, 0.001, 86400) } : {}),
      ...(optStr(o.inheritedFromPhase) ? { inheritedFromPhase: optStr(o.inheritedFromPhase) } : {}),
    };
    if (f || scope === 'off_cycle') {
      const defaultFreqMode = scope === 'off_cycle' && smedType ? 'per_changeover' : 'every_x_pieces';
      op.frequencyConfig = { mode: oneOf(f?.mode, ['every_x_pieces', 'per_time_interval', 'per_changeover'] as const, defaultFreqMode), piecesInterval: Math.max(1, num(f?.piecesInterval, 1)), timeIntervalSec: Math.max(1, num(f?.timeIntervalSec, 28800)), manualDurationSec: manual, originStationId: optStr(f?.originStationId) };
    }
    if (op.defaultStationId && !stationIds.has(op.defaultStationId)) { w(`Operation "${op.name}" referenced a missing station; cleared.`); op.defaultStationId = undefined; }
    if (op.defaultOperatorId && !opIds.has(op.defaultOperatorId)) { w(`Operation "${op.name}" referenced a missing operator; cleared.`); op.defaultOperatorId = undefined; }
    if (op.defaultLocationId && !locIds.has(op.defaultLocationId)) { w(`Operation "${op.name}" referenced a missing location; cleared.`); op.defaultLocationId = undefined; }
    if (op.frequencyConfig?.originStationId && !stationIds.has(op.frequencyConfig.originStationId)) op.frequencyConfig.originStationId = undefined;
    return op;
  }), 'operation');
  const operationIds = new Set(operations.map(o => o.id));
  const opById = new Map(operations.map(o => [o.id, o]));
  const machineOpIds = new Set(operations.filter(o => o.category === 'MACHINE').map(o => o.id));
  const machineMaskEdges = new Map<string, string[]>();
  const reaches = (start: string, target: string): boolean => {
    const seen = new Set<string>();
    const q = [start];
    while (q.length) {
      const cur = q.shift()!;
      if (cur === target) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const nxt of machineMaskEdges.get(cur) ?? []) q.push(nxt);
    }
    return false;
  };
  operations.forEach(o => {
    const rawList = [...(o.maskedByMachineOpIds ?? []), ...(o.maskedByMachineOpId ? [o.maskedByMachineOpId] : [])];
    const dedup: string[] = [];
    for (const mid of rawList) {
      if (!machineOpIds.has(mid) || mid === o.id || dedup.includes(mid)) continue;
      if (o.category === 'MACHINE' && reaches(mid, o.id)) continue;
      dedup.push(mid);
    }
    if (o.category === 'MACHINE' && dedup.length > 0) machineMaskEdges.set(o.id, dedup);
    if (dedup.length === 0) {
      o.maskedByMachineOpId = undefined;
      delete o.maskedByMachineOpIds;
    } else if (dedup.length === 1) {
      o.maskedByMachineOpId = dedup[0];
      delete o.maskedByMachineOpIds;
    } else {
      o.maskedByMachineOpId = dedup[0];
      o.maskedByMachineOpIds = dedup;
    }
    if (o.predecessorIds) {
      o.predecessorIds = o.predecessorIds.filter(id => operationIds.has(id) && id !== o.id);
      if (!o.predecessorIds.length) delete o.predecessorIds;
    }
    if (o.sameProcessAsOpId) {
      if (!operationIds.has(o.sameProcessAsOpId) || o.sameProcessAsOpId === o.id) {
        delete o.sameProcessAsOpId;
      } else {
        const seen = new Set<string>([o.id]);
        let cur: string | undefined = o.sameProcessAsOpId;
        while (cur) {
          if (seen.has(cur)) { delete o.sameProcessAsOpId; break; }
          seen.add(cur);
          cur = opById.get(cur)?.sameProcessAsOpId;
        }
      }
    }
  });

  const videoIds = new Set(videos.map(v => v.id));
  const observations: Observation[] = [];
  dedupe(arr(raw.observations).map(o => ({ ...o, id: str(o.id) })) as (R & { id: string })[], 'observation').forEach(o => {
    const operationId = str(o.operationId); const operatorId = str(o.operatorId);
    if (!operationIds.has(operationId)) { w(`Observation ${o.id} dropped: unknown operation.`); return; }
    if (!opIds.has(operatorId)) { w(`Observation ${o.id} dropped: unknown operator.`); return; }
    let s = Math.max(0, num(o.startSec, 0)); let e = Math.max(0, num(o.endSec, s));
    if (e < s) { w(`Observation ${o.id}: start/end were inverted; swapped.`); [s, e] = [e, s]; }
    const stationId = optStr(o.stationId); const locationId = optStr(o.locationId); const videoId = str(o.videoId);
    if (videoId && !videoIds.has(videoId)) w(`Observation ${o.id} references a missing video (kept, cannot be replayed).`);
    const dur = Math.max(0, e - s);
    let mudaEntries: import('../types/domain').MudaEntry[] | undefined;
    if (Array.isArray(o.mudaEntries)) {
      const seenEntryIds = new Set<string>();
      const validEntries: import('../types/domain').MudaEntry[] = [];
      for (let ei = 0; ei < o.mudaEntries.length; ei++) {
        const rawE = o.mudaEntries[ei];
        if (!isObj(rawE)) continue;
        const tagId = optStr(rawE.tagId);
        if (!tagId || !mudaIds.has(tagId)) continue;
        let eid = optStr(rawE.id) || `me-${o.id}-${ei}`;
        while (seenEntryIds.has(eid)) eid = `${eid}-${ei}`;
        seenEntryIds.add(eid);
        const note = typeof rawE.note === 'string' && rawE.note.trim() ? rawE.note.trim() : undefined;
        const durationSec = typeof rawE.durationSec === 'number' && Number.isFinite(rawE.durationSec) && rawE.durationSec >= 0
          ? Math.min(dur, rawE.durationSec)
          : undefined;
        validEntries.push({
          id: eid,
          tagId,
          ...(note !== undefined ? { note } : {}),
          ...(durationSec !== undefined ? { durationSec } : {}),
        });
      }
      if (validEntries.length > 0) mudaEntries = validEntries;
    }
    const cleanedMuda = mudaEntries
      ? [...new Set(mudaEntries.map(me => me.tagId))]
      : cleanMuda(o.mudaTagIds);
    let mudaDurations: Record<string, number> | undefined;
    if (isObj(o.mudaDurations)) {
      for (const [k, v] of Object.entries(o.mudaDurations)) {
        if (cleanedMuda.includes(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
          if (!mudaDurations) mudaDurations = {};
          mudaDurations[k] = Math.min(dur, v);
        }
      }
    }
    let mudaNotes: Record<string, string> | undefined;
    if (isObj(o.mudaNotes)) {
      for (const [k, v] of Object.entries(o.mudaNotes)) {
        const txt = typeof v === 'string' ? v.trim() : '';
        if (cleanedMuda.includes(k) && txt.length > 0) {
          if (!mudaNotes) mudaNotes = {};
          mudaNotes[k] = txt;
        }
      }
    }
    const rawTakeSeq = typeof o.takeSeq === 'number' && Number.isFinite(o.takeSeq) && o.takeSeq >= 1 ? Math.floor(o.takeSeq) : undefined;
    const rawTakeCode = optStr(o.takeCode)?.trim();
    const segmentGroupId = optStr(o.segmentGroupId);
    const obsMaskOp = optStr(o.maskedByMachineOpId);
    const qualityStatus = (o.qualityStatus === 'rework' || o.qualityStatus === 'scrap') ? o.qualityStatus : undefined;
    observations.push({
      id: o.id, videoId, operationId, operatorId, startSec: s, endSec: e,
      stationId: stationId && stationIds.has(stationId) ? stationId : undefined, locationId: locationId && locIds.has(locationId) ? locationId : undefined,
      batchMode: oneOf<BatchMode>(o.batchMode, ['one_piece', 'batch', 'periodic'], 'one_piece'), batchSize: Math.max(1, Math.floor(num(o.batchSize, 1))),
      mudaTagIds: cleanedMuda,
      ...(mudaEntries ? { mudaEntries } : {}),
      ...(mudaDurations ? { mudaDurations } : {}),
      ...(mudaNotes ? { mudaNotes } : {}),
      ...(o.maskedOnce === true ? { maskedOnce: true } : {}),
      ...(obsMaskOp && operationIds.has(obsMaskOp) && obsMaskOp !== operationId ? { maskedByMachineOpId: obsMaskOp } : {}),
      ...(segmentGroupId ? { segmentGroupId } : {}),
      ...(rawTakeSeq !== undefined ? { takeSeq: rawTakeSeq } : {}),
      ...(rawTakeCode ? { takeCode: rawTakeCode } : {}),
      ...(qualityStatus ? { qualityStatus } : {}),
      kaizenNote: str(o.kaizenNote), excluded: o.excluded === true, cycleIndex: typeof o.cycleIndex === 'number' && Number.isFinite(o.cycleIndex) ? Math.floor(o.cycleIndex) : undefined,
    });
  });
  const anchored = assignMissingTakeAnchors(
    observations,
    videos,
    typeof raw.nextTakeSeq === 'number' && Number.isFinite(raw.nextTakeSeq) ? raw.nextTakeSeq : undefined,
  );
  observations.splice(0, observations.length, ...anchored.observations);

  const buffers = dedupe(arr(raw.buffers).map(b => {
    const min = Math.max(0, num(b.wipMin, 0)); const max = Math.max(min, num(b.wipMax, min)); const avg = clamp(num(b.wipAvg, min), min, max);
    const after = optStr(b.afterOperationId); const from = optStr(b.fromStationId); const to = optStr(b.toStationId); const loc = optStr(b.locationId);
    return { id: str(b.id), name: str(b.name, 'Buffer'), afterOperationId: after && operationIds.has(after) ? after : undefined, fromStationId: from && stationIds.has(from) ? from : undefined, toStationId: to && stationIds.has(to) ? to : undefined, wipMin: min, wipAvg: avg, wipMax: max, maxCapacity: Math.max(0, num(b.maxCapacity, 0)), transferBatchSize: Math.max(1, Math.floor(num(b.transferBatchSize, 1))), locationId: loc && locIds.has(loc) ? loc : undefined, note: str(b.note) };
  }), 'buffer');

  const bufferIds = new Set(buffers.map(b => b.id));
  const lraw = isObj(raw.layout) ? raw.layout : {}; const dl = defaultLayout();
  const cols = clamp(Math.floor(num(lraw.gridCols, dl.gridCols)), 1, 400); const rows = clamp(Math.floor(num(lraw.gridRows, dl.gridRows)), 1, 400);
  const cleanLayoutBlocks = (rawBlocks: unknown, warnOnMissing: boolean): LayoutBlock[] =>
    dedupe(arr(rawBlocks).map(b => {
      const cap = typeof b.capacity === 'number' && Number.isFinite(b.capacity) && b.capacity > 0 ? Math.round(b.capacity) : undefined;
      return { id: str(b.id), type: oneOf(b.type, ['station', 'location', 'obstacle'] as const, 'obstacle'), refId: optStr(b.refId), label: str(b.label), x: num(b.x, 0), y: num(b.y, 0), width: num(b.width, 1), height: num(b.height, 1), accessSide: oneOf(b.accessSide, ['top', 'bottom', 'left', 'right', 'center'] as const, 'bottom'), color: str(b.color, '#64748b'), ...(cap !== undefined ? { capacity: cap } : {}) };
    }), 'block')
      .filter(b => { if (b.type === 'station' && b.refId && !stationIds.has(b.refId)) { if (warnOnMissing) w(`Layout block "${b.label}" references a missing station; removed.`); return false; } if (b.type === 'location' && b.refId && !locIds.has(b.refId)) { if (warnOnMissing) w(`Layout block "${b.label}" references a missing location; removed.`); return false; } return true; })
      .map(b => normalizeBlock(b, cols, rows));
  const blocks: LayoutBlock[] = cleanLayoutBlocks(lraw.blocks, true);
  const bg = isObj(lraw.backgroundImage) && typeof lraw.backgroundImage.dataUrl === 'string' ? { dataUrl: lraw.backgroundImage.dataUrl, opacity: clamp(num(lraw.backgroundImage.opacity, 0.4), 0, 1), scale: Math.max(0.01, num(lraw.backgroundImage.scale, 1)), offsetX: num(lraw.backgroundImage.offsetX, 0), offsetY: num(lraw.backgroundImage.offsetY, 0) } : undefined;

  const traw = isObj(raw.takt) ? raw.takt : {}; const dt = defaultTakt();
  let regimes = arr(traw.regimes).map(r => ({ id: oneOf(r.id, ['1x8', '2x8', '3x8_5d', '4x8', '5x8'] as const, '1x8'), label: str(r.label, str(r.id)), shiftsPerWeek: Math.max(0, num(r.shiftsPerWeek, 5)), daysPerWeek: clamp(num(r.daysPerWeek, 5), 1, 7) }));
  if (!regimes.length) regimes = DEFAULT_REGIMES.map(r => ({ ...r }));
  const configured = traw.configured === false ? false : traw.configured === true ? true : undefined;
  const takt = {
    mode: oneOf(traw.mode, ['direct', 'calculated'] as const, dt.mode), taktSeconds: Math.max(0, num(traw.taktSeconds, dt.taktSeconds)),
    ...(configured !== undefined ? { configured } : {}),
    shiftGrossMin: Math.max(0, num(traw.shiftGrossMin, dt.shiftGrossMin)), plannedBreaksMin: Math.max(0, num(traw.plannedBreaksMin, dt.plannedBreaksMin)),
    oeePct: clamp(num(traw.oeePct, dt.oeePct), 0, 100), demandPeriod: oneOf(traw.demandPeriod, ['shift', 'day', 'week', 'year'] as const, dt.demandPeriod),
    customerDemand: Math.max(0, num(traw.customerDemand, dt.customerDemand)), activeRegime: oneOf(traw.activeRegime, ['1x8', '2x8', '3x8_5d', '4x8', '5x8'] as const, dt.activeRegime),
    workingWeeksPerYear: clamp(num(traw.workingWeeksPerYear, dt.workingWeeksPerYear), 1, 53), regimes, targetCyclePct: clamp(num(traw.targetCyclePct, dt.targetCyclePct), 0, 100),
  };
  const lr = isObj(raw.lrt) ? raw.lrt : {}; const dlr = defaultLrt();
  const lrt = { tolerancePct: Math.max(0, num(lr.tolerancePct, dlr.tolerancePct)), toleranceSec: Math.max(0, num(lr.toleranceSec, dlr.toleranceSec)), minRepeats: Math.max(1, Math.floor(num(lr.minRepeats, dlr.minRepeats))), variationThresholdPct: Math.max(0, num(lr.variationThresholdPct, dlr.variationThresholdPct)) };
  const kr = isObj(raw.kaizen) ? raw.kaizen : {}; const dk = defaultKaizen();
  const moves: Record<string, string> = {};
  if (isObj(kr.moves)) for (const [k, v] of Object.entries(kr.moves)) if (operationIds.has(k) && typeof v === 'string') moves[k] = v;
  const targetTimes: Record<string, number> = {};
  if (isObj(kr.targetTimes)) for (const [k, v] of Object.entries(kr.targetTimes)) if (operationIds.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) targetTimes[k] = v;
  const reductionPct: Record<string, number> = {};
  if (isObj(kr.reductionPct)) for (const [k, v] of Object.entries(kr.reductionPct)) if (operationIds.has(k) && typeof v === 'number' && Number.isFinite(v)) reductionPct[k] = clamp(v, 0, 100);
  const mudaReductionPct: Record<string, number> = {};
  if (isObj(kr.mudaReductionPct)) for (const [k, v] of Object.entries(kr.mudaReductionPct)) if (mudaIds.has(k) && typeof v === 'number' && Number.isFinite(v)) mudaReductionPct[k] = clamp(v, 0, 100);
  const stationParallel: Record<string, number> = {};
  if (isObj(kr.stationParallel)) for (const [k, v] of Object.entries(kr.stationParallel)) if (stationIds.has(k) && typeof v === 'number' && Number.isFinite(v)) stationParallel[k] = clamp(Math.floor(v), 1, 10);
  const maskedOverrides: Record<string, { machineOpId: string; machineOpIds?: string[]; ratio: number; everyK?: number } | null> = {};
  if (isObj(kr.maskedOverrides)) {
    for (const [k, v] of Object.entries(kr.maskedOverrides)) {
      if (!operationIds.has(k)) continue;
      if (v === null) { maskedOverrides[k] = null; continue; }
      if (isObj(v)) {
        const rawIds = [
          ...(Array.isArray(v.machineOpIds) ? v.machineOpIds.filter((x): x is string => typeof x === 'string') : []),
          ...(typeof v.machineOpId === 'string' ? [v.machineOpId] : []),
        ];
        const dedup: string[] = [];
        for (const mid of rawIds) {
          if (machineOpIds.has(mid) && mid !== k && !dedup.includes(mid)) dedup.push(mid);
        }
        if (dedup.length > 0) {
          const everyK = typeof v.everyK === 'number' && Number.isFinite(v.everyK) && v.everyK >= 1 ? clamp(Math.round(v.everyK), 1, 1000) : undefined;
          maskedOverrides[k] = {
            machineOpId: dedup[0]!,
            ...(dedup.length > 1 ? { machineOpIds: dedup } : {}),
            ratio: clamp(num(v.ratio, 1), 0, 1),
            ...(everyK ? { everyK } : {}),
          };
        }
      }
    }
  }
  const cleanSplits = (rawSplits: unknown) => {
    const out: Record<string, { part1Name?: string; part2Name?: string; targetBar: string; secondPct: number }> = {};
    if (isObj(rawSplits)) {
      for (const [k, v] of Object.entries(rawSplits)) {
        if (operationIds.has(k) && isObj(v) && typeof v.targetBar === 'string' && v.targetBar) {
          out[k] = {
            ...(optStr(v.part1Name) ? { part1Name: String(v.part1Name) } : {}),
            ...(optStr(v.part2Name) ? { part2Name: String(v.part2Name) } : {}),
            targetBar: v.targetBar,
            secondPct: clamp(num(v.secondPct, 50), 1, 99),
          };
        }
      }
    }
    return out;
  };
  const splits = cleanSplits(kr.splits);
  const simSteps = dedupe(arr(kr.simSteps).map((s, idx) => ({
    id: str(s.id),
    name: str(s.name, `Sim Step ${idx + 1}`),
    ...(optStr(s.stationId) && stationIds.has(String(s.stationId)) ? { stationId: String(s.stationId) } : {}),
    ...(optStr(s.stationName) ? { stationName: str(s.stationName) } : {}),
    ...(optStr(s.operatorId) ? { operatorId: str(s.operatorId) } : {}),
    category: oneOf(s.category, ['VA', 'NNVA', 'MUDA', 'MACHINE'] as const, 'VA'),
    durationSec: Math.max(0.1, num(s.durationSec, 10)),
    ...(optStr(s.insertAfterOpId) ? { insertAfterOpId: str(s.insertAfterOpId) } : {}),
  })), 'simstep');
  const validStepIds = new Set<string>([...operationIds, ...simSteps.map(s => s.id)]);
  const simBuffers = dedupe(arr(kr.simBuffers).map((b, idx) => {
    const wipMin = Math.max(0, num(b.wipMin, 0));
    const wipAvg = Math.max(wipMin, num(b.wipAvg, 1));
    const wipMax = Math.max(wipAvg, num(b.wipMax, wipAvg));
    const afterOp = optStr(b.afterOperationId);
    return {
      id: str(b.id),
      name: str(b.name, `Sim Buffer ${idx + 1}`),
      ...(afterOp && validStepIds.has(afterOp) ? { afterOperationId: afterOp } : {}),
      wipMin, wipAvg, wipMax,
      maxCapacity: Math.max(0, num(b.maxCapacity, Math.max(wipMax, 5))),
      transferBatchSize: Math.max(1, Math.round(num(b.transferBatchSize, 1))),
      note: str(b.note),
    };
  }), 'simbuf');
  const allBufferIds = new Set<string>([...bufferIds, ...simBuffers.map(b => b.id)]);

  const pdca = dedupe(arr(kr.pdca).map(a => {
    const capexCost = typeof a.capexCost === 'number' && Number.isFinite(a.capexCost) ? Math.max(0, a.capexCost) : undefined;
    const smedEffect = isObj(a.smedEffect) && ['externalize', 'parallelize', 'streamline'].includes(String(a.smedEffect.kind))
      ? {
        kind: a.smedEffect.kind as 'externalize' | 'parallelize' | 'streamline',
        ...(typeof a.smedEffect.targetCrewIndex === 'number' && Number.isFinite(a.smedEffect.targetCrewIndex)
          ? { targetCrewIndex: clamp(Math.floor(a.smedEffect.targetCrewIndex), 1, 8) }
          : {}),
      }
      : undefined;
    const vsmEffect = isObj(a.vsmEffect) && optStr(a.vsmEffect.bufferId) && allBufferIds.has(String(a.vsmEffect.bufferId))
      ? { bufferId: String(a.vsmEffect.bufferId), targetWipAvg: Math.max(0, num(a.vsmEffect.targetWipAvg, 1)) }
      : undefined;
    const simLink = isObj(a.simLink) && ['op_reduction', 'muda_pct', 'muda_note', 'smed', 'vsm_wip', 'station_parallel', 'op_split', 'walking', 'ergo', 'capacity'].includes(String(a.simLink.kind))
      ? {
        kind: a.simLink.kind as NonNullable<import('../types/domain').PdcaAction['simLink']>['kind'],
        ...(optStr(a.simLink.refId) ? { refId: String(a.simLink.refId) } : {}),
        ...(optStr(a.simLink.meta) ? { meta: String(a.simLink.meta) } : {}),
      }
      : undefined;
    const mudaNote = typeof a.mudaNote === 'string' ? a.mudaNote.trim() : undefined;
    return {
      id: str(a.id),
      title: str(a.title, 'Kaizen action'),
      phase: oneOf(a.phase, ['P', 'D', 'C', 'A'] as const, 'P'),
      source: oneOf(a.source, ['muda', 'yamazumi', 'gantt', 'pert', 'spaghetti', 'vsm', 'capacity', 'smed', 'ergo', 'sop', 'layout', 'general'] as const, 'general'),
      owner: str(a.owner),
      dueDate: str(a.dueDate),
      operationIds: Array.isArray(a.operationIds) ? [...new Set(a.operationIds.filter((i): i is string => typeof i === 'string' && operationIds.has(i)))] : [],
      mudaTagId: optStr(a.mudaTagId) && mudaIds.has(String(a.mudaTagId)) ? String(a.mudaTagId) : undefined,
      ...(mudaNote !== undefined ? { mudaNote } : {}),
      reductionMode: oneOf(a.reductionMode, ['sec', 'pct'] as const, 'sec'),
      reductionValue: Math.max(0, num(a.reductionValue, 0)),
      enabled: a.enabled !== false,
      note: str(a.note),
      ...(capexCost !== undefined ? { capexCost } : {}),
      ...(smedEffect ? { smedEffect } : {}),
      ...(vsmEffect ? { vsmEffect } : {}),
      ...(simLink ? { simLink } : {}),
      ...(optStr(a.sharedGroupId) ? { sharedGroupId: String(a.sharedGroupId) } : {}),
      ...(optStr(a.originStudyName) ? { originStudyName: String(a.originStudyName) } : {}),
      ...(typeof a.sharedCapex === 'boolean' ? { sharedCapex: a.sharedCapex } : {}),
    };
  }), 'pdca');
  const scenarios = dedupe(arr(kr.scenarios).map((s, idx) => {
    const smoves: Record<string, string> = {};
    if (isObj(s.moves)) for (const [k, v] of Object.entries(s.moves)) if (operationIds.has(k) && typeof v === 'string' && v) smoves[k] = v;
    const ssplits = cleanSplits(s.splits);
    const cnt = clamp(Math.floor(num(s.operatorCount, idx + 1)), 1, 20);
    return {
      id: str(s.id),
      name: str(s.name, `${cnt} operator${cnt > 1 ? 's' : ''}`),
      operatorCount: cnt,
      taktSeconds: Math.max(0, num(s.taktSeconds, 0)),
      moves: smoves,
      ...(Object.keys(ssplits).length ? { splits: ssplits } : {}),
    };
  }), 'scenario');
  const shiftScenarios: Partial<Record<'1x8' | '2x8' | '3x8_5d' | '4x8' | '5x8', string[]>> = {};
  if (isObj(kr.shiftScenarios)) {
    for (const rid of ['1x8', '2x8', '3x8_5d', '4x8', '5x8'] as const) {
      const list = kr.shiftScenarios[rid];
      if (Array.isArray(list)) shiftScenarios[rid] = list.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 6);
    }
  }
  const activeScenarioId = optStr(kr.activeScenarioId) && scenarios.some(s => s.id === kr.activeScenarioId) ? String(kr.activeScenarioId) : undefined;
  const vsmWipOverrides: Record<string, number> = {};
  if (isObj(kr.vsmWipOverrides)) {
    for (const [k, v] of Object.entries(kr.vsmWipOverrides)) {
      if (bufferIds.has(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) vsmWipOverrides[k] = v;
    }
  }
  const vsmBufferOverrides: Record<string, Partial<Omit<import('../types/domain').WipBuffer, 'id'>> | null> = {};
  if (isObj(kr.vsmBufferOverrides)) {
    for (const [k, rawOv] of Object.entries(kr.vsmBufferOverrides)) {
      if (!bufferIds.has(k)) continue;
      if (rawOv === null) { vsmBufferOverrides[k] = null; continue; }
      if (!isObj(rawOv)) continue;
      const patch: Partial<Omit<import('../types/domain').WipBuffer, 'id'>> = {};
      if (typeof rawOv.name === 'string') patch.name = rawOv.name;
      if ('afterOperationId' in rawOv) {
        const ao = optStr(rawOv.afterOperationId);
        patch.afterOperationId = ao && validStepIds.has(ao) ? ao : undefined;
      }
      if ('fromStationId' in rawOv) {
        const fs = optStr(rawOv.fromStationId);
        patch.fromStationId = fs && stationIds.has(fs) ? fs : undefined;
      }
      if ('toStationId' in rawOv) {
        const ts = optStr(rawOv.toStationId);
        patch.toStationId = ts && stationIds.has(ts) ? ts : undefined;
      }
      if (typeof rawOv.wipMin === 'number' && Number.isFinite(rawOv.wipMin)) patch.wipMin = Math.max(0, rawOv.wipMin);
      if (typeof rawOv.wipAvg === 'number' && Number.isFinite(rawOv.wipAvg)) patch.wipAvg = Math.max(0, rawOv.wipAvg);
      if (typeof rawOv.wipMax === 'number' && Number.isFinite(rawOv.wipMax)) patch.wipMax = Math.max(0, rawOv.wipMax);
      if (typeof rawOv.maxCapacity === 'number' && Number.isFinite(rawOv.maxCapacity)) patch.maxCapacity = Math.max(0, rawOv.maxCapacity);
      if (typeof rawOv.transferBatchSize === 'number' && Number.isFinite(rawOv.transferBatchSize)) patch.transferBatchSize = Math.max(1, Math.round(rawOv.transferBatchSize));
      if (typeof rawOv.note === 'string') patch.note = rawOv.note;
      if (Object.keys(patch).length) vsmBufferOverrides[k] = patch;
    }
  }
  const simLayoutBlocks = Array.isArray(kr.layoutBlocks) ? cleanLayoutBlocks(kr.layoutBlocks, false) : undefined;
  const simTaktSec = typeof kr.simTaktSec === 'number' && Number.isFinite(kr.simTaktSec) && kr.simTaktSec > 0 ? kr.simTaktSec : undefined;
  const simStations = dedupe(arr(kr.simStations).map((s, i) => ({
    id: str(s.id), name: str(s.name, 'Sim Station'), code: str(s.code), color: str(s.color, '#0ea5e9'), order: num(s.order, i),
    ...(Array.isArray(s.sharedOperatorIds) ? { sharedOperatorIds: [...new Set(s.sharedOperatorIds.filter((x): x is string => typeof x === 'string' && x.length > 0))] } : {}),
  })), 'simStation');
  const simLocations = dedupe(arr(kr.simLocations).map(l => ({
    id: str(l.id), name: str(l.name, 'Sim Location'), code: str(l.code),
    kind: oneOf(l.kind, ['rack', 'tool_board', 'buffer', 'qc', 'scrap', 'supermarket', 'printer', 'other'] as const, 'other'),
    isOffProcess: l.isOffProcess === true, color: str(l.color, '#f59e0b'),
  })), 'simLocation');
  const simOperators = dedupe(arr(kr.simOperators).map(o => ({
    id: str(o.id), name: str(o.name, 'Sim Operator'), code: str(o.code), color: str(o.color, '#10b981'),
    role: oneOf(o.role, ['line', 'support'] as const, 'line'),
    ...(optStr(o.defaultStationId) ? { defaultStationId: optStr(o.defaultStationId) } : {}),
  })), 'simOperator');
  const simPredecessors: Record<string, string[]> = {};
  if (isObj(kr.simPredecessors)) {
    for (const [opId, rawPreds] of Object.entries(kr.simPredecessors)) {
      if (!operationIds.has(opId) || !Array.isArray(rawPreds)) continue;
      const clean = [...new Set(rawPreds.filter((id): id is string => typeof id === 'string' && id !== opId && operationIds.has(id)))];
      simPredecessors[opId] = clean;
    }
  }
  const simStationIds = new Set(simStations.map(s => s.id));
  const allStationIds = new Set([...stationIds, ...simStationIds]);
  const cleanFlowGroups = (rawGroups: unknown, validStIds: Set<string>): import('../types/domain').FlowGroup[] => {
    const claimedStations = new Set<string>();
    const rawList = arr(rawGroups);
    const revOut: import('../types/domain').FlowGroup[] = [];
    for (let gi = rawList.length - 1; gi >= 0; gi--) {
      const g = rawList[gi]!;
      const kind = oneOf(g.kind, ['or_parallel', 'and_assembly', 'and_split', 'parallel_lines'] as const, 'or_parallel');
      const isOrLike = kind === 'or_parallel' || kind === 'parallel_lines';
      const isAndLike = kind === 'and_assembly' || kind === 'and_split';
      const branches = dedupe(arr(g.branches).map((b, bi) => {
        const stIds = [...new Set((Array.isArray(b.stationIds) ? b.stationIds : []).filter((id): id is string => typeof id === 'string' && validStIds.has(id) && !claimedStations.has(id)))];
        const flowShare = typeof b.flowShare === 'number' && Number.isFinite(b.flowShare) && b.flowShare > 0 ? clamp(b.flowShare, 0.001, 1) : undefined;
        const qtyPerUnit = typeof b.qtyPerUnit === 'number' && Number.isFinite(b.qtyPerUnit) && b.qtyPerUnit > 0 ? clamp(b.qtyPerUnit, 0.01, 1000) : undefined;
        return {
          id: str(b.id) || `fb-${gi}-${bi}`,
          name: str(b.name, `Branch ${bi + 1}`),
          stationIds: stIds,
          ...(isOrLike && flowShare !== undefined ? { flowShare } : {}),
          ...(isAndLike && qtyPerUnit !== undefined ? { qtyPerUnit } : {}),
        };
      }), 'flowBranch').filter(b => b.stationIds.length > 0);
      if (branches.length < 2) continue;
      for (const b of branches) for (const sid of b.stationIds) claimedStations.add(sid);
      if (isOrLike) {
        const sumShare = branches.reduce((s, b) => s + (b.flowShare ?? (1 / branches.length)), 0);
        if (sumShare > 0) {
          for (const b of branches) b.flowShare = +((b.flowShare ?? (1 / branches.length)) / sumShare).toFixed(6);
        }
      }
      revOut.push({
        id: str(g.id) || `fg-${gi}`,
        name: str(g.name, `Flow Group ${gi + 1}`),
        kind,
        branches,
        ...(isOrLike && (g.coupling === 'async' || g.coupling === 'sync') ? { coupling: g.coupling } : {}),
        ...(g.includeWalkInSwct === true ? { includeWalkInSwct: true } : {}),
      });
    }
    return dedupe(revOut.reverse(), 'flowGroup');
  };

  const simWorkMode: Record<string, 'single' | 'multi_manned'> = {};
  if (isObj(kr.simWorkMode)) {
    for (const [k, v] of Object.entries(kr.simWorkMode)) {
      if (allStationIds.has(k) && (v === 'single' || v === 'multi_manned')) simWorkMode[k] = v;
    }
  }
  const simReworkRatePct: Record<string, number> = {};
  if (isObj(kr.simReworkRatePct)) {
    for (const [k, v] of Object.entries(kr.simReworkRatePct)) {
      if (allStationIds.has(k) && typeof v === 'number' && Number.isFinite(v)) simReworkRatePct[k] = clamp(v, 0, 50);
    }
  }
  const simRoutingShare: Record<string, number> = {};
  if (isObj(kr.simRoutingShare)) {
    for (const [k, v] of Object.entries(kr.simRoutingShare)) {
      if (operationIds.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) simRoutingShare[k] = clamp(v, 0.01, 1);
    }
  }
  const simFlowGroups = kr.simFlowGroups === null ? null : Array.isArray(kr.simFlowGroups) ? cleanFlowGroups(kr.simFlowGroups, allStationIds) : undefined;
  const simConwipPallets = kr.simConwipPallets === null
    ? null
    : typeof kr.simConwipPallets === 'number' && Number.isFinite(kr.simConwipPallets) && kr.simConwipPallets >= 1
      ? clamp(Math.floor(kr.simConwipPallets), 1, 10000)
      : undefined;

  const kaizen = {
    ...dk, active: kr.active === true, moves, targetTimes,
    ...(Object.keys(reductionPct).length ? { reductionPct } : {}),
    ...(Object.keys(mudaReductionPct).length ? { mudaReductionPct } : {}),
    ...(Object.keys(stationParallel).length ? { stationParallel } : {}),
    ...(Object.keys(maskedOverrides).length ? { maskedOverrides } : {}),
    ...(Object.keys(splits).length ? { splits } : {}),
    ...(pdca.length ? { pdca } : {}),
    ...(scenarios.length ? { scenarios } : {}),
    ...(Object.keys(shiftScenarios).length ? { shiftScenarios } : {}),
    ...(Object.keys(vsmWipOverrides).length ? { vsmWipOverrides } : {}),
    ...(Object.keys(vsmBufferOverrides).length ? { vsmBufferOverrides } : {}),
    ...(Object.keys(simPredecessors).length ? { simPredecessors } : {}),
    ...(simLayoutBlocks !== undefined ? { layoutBlocks: simLayoutBlocks } : {}),
    ...(simTaktSec !== undefined ? { simTaktSec } : {}),
    ...(simSteps.length ? { simSteps } : {}),
    ...(simBuffers.length ? { simBuffers } : {}),
    ...(simStations.length ? { simStations } : {}),
    ...(simLocations.length ? { simLocations } : {}),
    ...(simOperators.length ? { simOperators } : {}),
    ...(Object.keys(simWorkMode).length ? { simWorkMode } : {}),
    ...(Object.keys(simReworkRatePct).length ? { simReworkRatePct } : {}),
    ...(Object.keys(simRoutingShare).length ? { simRoutingShare } : {}),
    ...(simFlowGroups !== undefined ? { simFlowGroups } : {}),
    ...(simConwipPallets !== undefined ? { simConwipPallets } : {}),
    ...(activeScenarioId ? { activeScenarioId } : {}),
    ...(() => {
      const rawSimSc = arr(kr.simScenarios);
      if (!rawSimSc.length) return {};
      const cleaned: import('../types/domain').SimScenario[] = [];
      const seenIds = new Set<string>();
      for (let i = 0; i < rawSimSc.length; i++) {
        const s = rawSimSc[i]!;
        const id = str(s.id) || `sim-sc-${i + 1}`;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        const sc: import('../types/domain').SimScenario = {
          id,
          name: str(s.name, `Scenario ${i + 1}`),
          ...(optStr(s.description) ? { description: str(s.description) } : {}),
          ...(typeof s.createdAt === 'number' && Number.isFinite(s.createdAt) ? { createdAt: s.createdAt } : {}),
          ...(isObj(s.moves) ? { moves: { ...(s.moves as Record<string, string>) } } : {}),
          ...(Array.isArray(s.virtualBars) ? { virtualBars: arr(s.virtualBars).map(v => ({ id: str(v.id), name: str(v.name, 'Support') })).filter(v => v.id) } : {}),
          ...(typeof s.eliminateMuda === 'boolean' ? { eliminateMuda: s.eliminateMuda } : {}),
          ...(typeof s.eliminateVariation === 'boolean' ? { eliminateVariation: s.eliminateVariation } : {}),
          ...(isObj(s.targetTimes) ? { targetTimes: { ...(s.targetTimes as Record<string, number>) } } : {}),
          ...(isObj(s.reductionPct) ? { reductionPct: { ...(s.reductionPct as Record<string, number>) } } : {}),
          ...(isObj(s.mudaReductionPct) ? { mudaReductionPct: { ...(s.mudaReductionPct as Record<string, number>) } } : {}),
          ...(isObj(s.stationParallel) ? { stationParallel: { ...(s.stationParallel as Record<string, number>) } } : {}),
          ...(isObj(s.maskedOverrides) ? { maskedOverrides: { ...(s.maskedOverrides as Record<string, import('../types/domain').KaizenMaskedOverride | null>) } } : {}),
          ...(isObj(s.vsmWipOverrides) ? { vsmWipOverrides: { ...(s.vsmWipOverrides as Record<string, number>) } } : {}),
          ...(isObj(s.vsmBufferOverrides) ? { vsmBufferOverrides: { ...(s.vsmBufferOverrides as Record<string, Partial<Omit<import('../types/domain').WipBuffer, 'id'>> | null>) } } : {}),
          ...(isObj(s.simWorkMode) ? { simWorkMode: { ...(s.simWorkMode as Record<string, 'single' | 'multi_manned'>) } } : {}),
          ...(isObj(s.simReworkRatePct) ? { simReworkRatePct: { ...(s.simReworkRatePct as Record<string, number>) } } : {}),
          ...(isObj(s.simRoutingShare) ? { simRoutingShare: { ...(s.simRoutingShare as Record<string, number>) } } : {}),
          ...(s.simFlowGroups === null ? { simFlowGroups: null } : Array.isArray(s.simFlowGroups) ? { simFlowGroups: cleanFlowGroups(s.simFlowGroups, allStationIds) } : {}),
          ...(s.simConwipPallets === null ? { simConwipPallets: null } : typeof s.simConwipPallets === 'number' && Number.isFinite(s.simConwipPallets) && s.simConwipPallets >= 1 ? { simConwipPallets: Math.round(s.simConwipPallets) } : {}),
          ...(typeof s.simTaktSec === 'number' && Number.isFinite(s.simTaktSec) && s.simTaktSec > 0 ? { simTaktSec: s.simTaktSec } : {}),
          ...(Array.isArray(s.enabledPdcaIds) ? { enabledPdcaIds: s.enabledPdcaIds.filter((x): x is string => typeof x === 'string') } : {}),
        };
        cleaned.push(sc);
      }
      if (!cleaned.length) return {};
      const activeSimScenarioId = optStr(kr.activeSimScenarioId) && cleaned.some(c => c.id === kr.activeSimScenarioId)
        ? String(kr.activeSimScenarioId)
        : undefined;
      return { simScenarios: cleaned, ...(activeSimScenarioId ? { activeSimScenarioId } : {}) };
    })(),
    virtualBars: arr(kr.virtualBars).map(v => ({ id: str(v.id), name: str(v.name, 'Support') })).filter(v => v.id),
    eliminateMuda: kr.eliminateMuda === true, eliminateVariation: kr.eliminateVariation === true,
  };

  const mr = isObj(raw.methodology) ? raw.methodology : {}; const dm = defaultMethodology();
  const capacityMeetsPct = clamp(num(mr.capacityMeetsPct, dm.capacityMeetsPct), 10, 100);
  const capacityNearPct = clamp(num(mr.capacityNearPct, dm.capacityNearPct), capacityMeetsPct, 150);
  const confRaw = mr.confidenceLevelPct;
  const confidenceLevelPct: 90 | 95 | 99 = confRaw === 90 || confRaw === 95 || confRaw === 99 ? confRaw : 95;
  const methodology = {
    referenceBasis: oneOf(mr.referenceBasis, ['lrt', 'mean', 'median', 'min'] as const, dm.referenceBasis),
    performanceRatingPct: clamp(num(mr.performanceRatingPct, dm.performanceRatingPct), 50, 200),
    pfdAllowancePct: clamp(num(mr.pfdAllowancePct, dm.pfdAllowancePct), 0, 50),
    capacityMeetsPct,
    capacityNearPct,
    cvWarningPct: clamp(num(mr.cvWarningPct, dm.cvWarningPct), 1, 100),
    walkingSpeedMps: clamp(num(mr.walkingSpeedMps, dm.walkingSpeedMps), 0.3, 3.0),
    vsmDefaultPace: oneOf(mr.vsmDefaultPace, ['takt', 'bottleneck'] as const, dm.vsmDefaultPace),
    confidenceLevelPct,
    targetPrecisionPct: clamp(num(mr.targetPrecisionPct, dm.targetPrecisionPct ?? 5), 1, 50),
    amortizeByStudyPieces: mr.amortizeByStudyPieces === true,
    welchAlpha: clamp(num(mr.welchAlpha, dm.welchAlpha ?? 0.05), 0.001, 0.25),
    welchMinDeltaPct: clamp(num(mr.welchMinDeltaPct, dm.welchMinDeltaPct ?? 5), 0, 50),
    desExcludeWaitingMuda: mr.desExcludeWaitingMuda !== false,
  };

  const governance = isObj(raw.governance) ? {
    status: oneOf(raw.governance.status, ['draft', 'reviewed', 'approved'] as const, 'draft'),
    version: str(raw.governance.version, '1.0'),
    author: str(raw.governance.author),
    reviewer: str(raw.governance.reviewer),
    effectiveDate: str(raw.governance.effectiveDate),
  } : undefined;

  const costing = isObj(raw.costing) ? {
    currency: str(raw.costing.currency, 'EUR'),
    laborRatePerHour: Math.max(0, num(raw.costing.laborRatePerHour, 35)),
    ...(typeof raw.costing.machineDowntimeRatePerHour === 'number' && Number.isFinite(raw.costing.machineDowntimeRatePerHour) ? { machineDowntimeRatePerHour: Math.max(0, raw.costing.machineDowntimeRatePerHour) } : {}),
    ...(typeof raw.costing.changeoversPerWeek === 'number' && Number.isFinite(raw.costing.changeoversPerWeek) ? { changeoversPerWeek: Math.max(0, raw.costing.changeoversPerWeek) } : {}),
  } : undefined;

  const variantsRaw = dedupe(arr(raw.variants).map((v, vi) => {
    const mults: Record<string, number> = {};
    if (isObj(v.opMultipliers)) {
      for (const [k, mv] of Object.entries(v.opMultipliers)) {
        if (operationIds.has(k) && typeof mv === 'number' && Number.isFinite(mv) && mv >= 0) mults[k] = clamp(mv, 0, 20);
      }
    }
    return {
      id: str(v.id),
      name: str(v.name, `Variant ${vi + 1}`),
      code: str(v.code, `V${vi + 1}`),
      mixPct: clamp(num(v.mixPct, 0), 0, 100),
      ...(Object.keys(mults).length ? { opMultipliers: mults } : {}),
    };
  }), 'variant');

  const flowGroups = Array.isArray(raw.flowGroups) ? cleanFlowGroups(raw.flowGroups, stationIds) : [];
  const conwipPallets = typeof raw.conwipPallets === 'number' && Number.isFinite(raw.conwipPallets) && raw.conwipPallets >= 1
    ? clamp(Math.floor(raw.conwipPallets), 1, 10000)
    : undefined;
  const dismissedSuggestions = Array.isArray(raw.dismissedSuggestions)
    ? [...new Set(raw.dismissedSuggestions.filter((x): x is string => typeof x === 'string' && x.length > 0))]
    : [];

  const phaseLabel = optStr(raw.phaseLabel);
  const archives: NonNullable<Project['archives']> = [];
  if (Array.isArray(raw.archives)) {
    for (let ai = 0; ai < raw.archives.length; ai++) {
      const aRaw = raw.archives[ai];
      if (!isObj(aRaw) || !isObj(aRaw.snapshot)) continue;
      const snapNoArch = { ...aRaw.snapshot };
      delete (snapNoArch as Record<string, unknown>).archives;
      const cleaned = sanitizeProject(snapNoArch).project;
      if (!cleaned) continue;
      const { archives: _drop, ...snapRest } = cleaned;
      archives.push({
        id: str(aRaw.id) || `arch-${ai}`,
        phaseLabel: str(aRaw.phaseLabel, `T${ai}`),
        createdAt: safe(num(aRaw.createdAt, Date.now()), Date.now()),
        ...(optStr(aRaw.note) ? { note: optStr(aRaw.note) } : {}),
        snapshot: snapRest,
      });
    }
  }

  const project: Project = {
    id: str(raw.id) || `prj-${Date.now().toString(36)}`, name: str(raw.name, 'Imported Study'), description: str(raw.description), schemaVersion: SCHEMA_VERSION,
    videos, stations, locations, operators, operations, observations, buffers, mudaTags,
    layout: { unitSystem: oneOf(lraw.unitSystem, ['metric_25cm', 'imperial_1ft'] as const, 'metric_25cm'), gridCols: cols, gridRows: rows, blocks, backgroundImage: bg },
    takt, lrt, methodology,
    ...(governance ? { governance } : {}),
    ...(costing ? { costing } : {}),
    ...(variantsRaw.length ? { variants: variantsRaw } : {}),
    ...(flowGroups.length ? { flowGroups } : {}),
    ...(conwipPallets !== undefined ? { conwipPallets } : {}),
    ...(dismissedSuggestions.length ? { dismissedSuggestions } : {}),
    ...(phaseLabel ? { phaseLabel } : {}),
    ...(archives.length ? { archives } : {}),
    timeUnit: oneOf(raw.timeUnit, ['sec', 'cmin', 'tmu', 'mmss'] as const, 'sec'), kaizen,
    nextTakeSeq: anchored.nextTakeSeq,
    updatedAt: safe(num(raw.updatedAt, Date.now()), Date.now()),
  };
  return { project, warnings };
}

export function parseProjectJson(text: string): SanitizeResult {
  try { return sanitizeProject(JSON.parse(text)); } catch { return { project: null, warnings: ['File is not valid JSON (it may be truncated or corrupted).'] }; }
}
