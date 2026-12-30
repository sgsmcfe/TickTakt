import type { Category, LrtConfig, MethodologyConfig, MudaEntry, Observation, Operation, PartQualityStatus, Project, FrequencyConfig } from '../types/domain';
import { assignMissingTakeAnchors, clamp, EPS, parseBasicMost, safe } from './timeFormat';
import { computeTakt } from './capacity';

/** Resolve the root-cause note attached to a specific Muda tag on an observation (mudaEntries first, then per-tag mudaNotes, then kaizenNote fallback). */
export function resolveObsMudaNote(
  o: Pick<Observation, 'mudaTagIds' | 'mudaEntries' | 'mudaNotes' | 'kaizenNote'>,
  tagId: string,
): string {
  if (o.mudaEntries && o.mudaEntries.length > 0) {
    const match = o.mudaEntries.find(e => e.tagId === tagId && (e.note ?? '').trim().length > 0);
    if (match) return match.note!.trim();
    if (o.mudaEntries.some(e => e.tagId === tagId)) return '';
  }
  if (o.mudaNotes && typeof o.mudaNotes[tagId] === 'string') return o.mudaNotes[tagId]!.trim();
  if (o.mudaTagIds.length > 1 && o.mudaNotes && Object.keys(o.mudaNotes).length > 0) return '';
  return (o.kaizenNote ?? '').trim();
}

/** Resolve all Muda occurrences on an observation (multi-occurrence mudaEntries first, falling back to legacy mudaTagIds/mudaNotes/mudaDurations). */
export function resolveObsMudaEntries(
  o: Pick<Observation, 'mudaTagIds' | 'mudaEntries' | 'mudaNotes' | 'mudaDurations' | 'kaizenNote'>,
): MudaEntry[] {
  if (o.mudaEntries && o.mudaEntries.length > 0) return o.mudaEntries;
  return o.mudaTagIds.map(tagId => {
    const note = resolveObsMudaNote(o, tagId);
    const rawDur = o.mudaDurations?.[tagId];
    const durationSec = typeof rawDur === 'number' && Number.isFinite(rawDur) && rawDur >= 0 ? rawDur : undefined;
    return {
      id: `legacy-${tagId}`,
      tagId,
      ...(note ? { note } : {}),
      ...(durationSec !== undefined ? { durationSec } : {}),
    };
  });
}

/** Derive backward-compatible legacy fields (mudaTagIds, mudaNotes, mudaDurations) from a MudaEntry list. */
export function syncLegacyMudaFields(entries: MudaEntry[]): Pick<Observation, 'mudaTagIds' | 'mudaEntries' | 'mudaNotes' | 'mudaDurations'> {
  const mudaTagIds = [...new Set(entries.map(e => e.tagId))];
  const mudaNotes: Record<string, string> = {};
  const mudaDurations: Record<string, number> = {};
  for (const e of entries) {
    const txt = (e.note ?? '').trim();
    if (txt && !(e.tagId in mudaNotes)) mudaNotes[e.tagId] = txt;
    if (typeof e.durationSec === 'number' && Number.isFinite(e.durationSec) && e.durationSec >= 0) {
      mudaDurations[e.tagId] = (mudaDurations[e.tagId] ?? 0) + e.durationSec;
    }
  }
  return {
    mudaTagIds,
    mudaEntries: entries.length ? entries : undefined,
    mudaNotes: Object.keys(mudaNotes).length ? mudaNotes : undefined,
    mudaDurations: Object.keys(mudaDurations).length ? mudaDurations : undefined,
  };
}

/** Normalized deduplication / link key for a (Muda tag + Note) pair. Never splits by duration. */
export const mudaNoteGroupKey = (mudaTagId: string, note: string): string =>
  `${mudaTagId}::${note.trim().toLowerCase()}`;

export interface OpAllowanceOverrides {
  ratingPctOverride?: number;
  pfdPctOverride?: number;
}

/** Effective multiplier for a manual operation (uses per-op Rating/PFD overrides if defined, else project methodology). */
export function opStandardFactor(m?: MethodologyConfig, ov?: OpAllowanceOverrides): number {
  const rawRating = ov?.ratingPctOverride !== undefined && Number.isFinite(ov.ratingPctOverride) ? ov.ratingPctOverride : m?.performanceRatingPct;
  const rawPfd = ov?.pfdPctOverride !== undefined && Number.isFinite(ov.pfdPctOverride) ? ov.pfdPctOverride : m?.pfdAllowancePct;
  const rating = rawRating !== undefined && Number.isFinite(rawRating) ? Math.max(0.1, rawRating / 100) : 1;
  const pfd = rawPfd !== undefined && Number.isFinite(rawPfd) ? Math.max(0, rawPfd / 100) : 0;
  return rating * (1 + pfd);
}

/** Multiplier applied to manual operations: (Rating / 100) × (1 + PFD / 100). Equals 1.0 by default. */
export function manualStandardFactor(m?: MethodologyConfig): number {
  return opStandardFactor(m);
}

/** Standardize a duration: applies Performance Rating & PFD allowance to manual ops only (never to MACHINE). */
export function standardizeManualSec(sec: number, category: Category, m?: MethodologyConfig, ov?: OpAllowanceOverrides): number {
  const s = Math.max(0, safe(sec));
  if (category === 'MACHINE') return s;
  return s * opStandardFactor(m, ov);
}

/** Pick the configured reference time (LRT / Mean / Median / Min) for an operation and apply Rating & PFD if manual. */
export function referenceBaseSec(
  st: OpStats | undefined,
  op: Pick<Operation, 'category' | 'ratingPctOverride' | 'pfdPctOverride'>,
  m?: MethodologyConfig,
): number {
  if (!st) return 0;
  const basis = m?.referenceBasis ?? 'lrt';
  const raw = basis === 'mean' ? st.mean : basis === 'median' ? st.median : basis === 'min' ? st.min : st.lrt;
  return standardizeManualSec(raw, op.category, m, op);
}

/** Duration of an observation in seconds (never negative / NaN). */
export const rawDuration = (o: Pick<Observation, 'startSec' | 'endSec'>) => Math.max(0, safe(o.endSec) - safe(o.startSec));
/** Unit time per piece: raw / max(1, N). */
export const unitTime = (raw: number, batchSize: number) => Math.max(0, safe(raw)) / Math.max(1, safe(batchSize, 1));
/** Effective piece count for an observation: 1 when both observation and operation are 'one_piece'. */
export const effectiveBatchSize = (
  o: Pick<Observation, 'batchMode' | 'batchSize'>,
  op?: Pick<Operation, 'batchMode'>,
) => (o.batchMode === 'one_piece' && (!op || op.batchMode === 'one_piece')
  ? 1
  : Math.max(1, Math.round(safe(o.batchSize, 1))));

/** Amortize a raw off-cycle duration to seconds per piece according to its frequency rule. */
export function offCycleUnitSec(durationSec: number, f: FrequencyConfig | undefined, taktSec: number): number {
  const d = Math.max(0, safe(durationSec));
  if (!f) return d;
  switch (f.mode) {
    case 'every_x_pieces':
    case 'per_changeover':
      return d / Math.max(1, safe(f.piecesInterval, 1));
    case 'per_time_interval':
      return (d * Math.max(0, safe(taktSec))) / Math.max(1, safe(f.timeIntervalSec, 1));
  }
}
/** Pieces between two occurrences of an off-cycle task (for frequency weighting); 0 if undefined. */
export function offCycleOccurrencesPerPiece(f: FrequencyConfig | undefined, taktSec: number): number {
  if (!f) return 1;
  switch (f.mode) {
    case 'every_x_pieces':
    case 'per_changeover': return 1 / Math.max(1, safe(f.piecesInterval, 1));
    case 'per_time_interval': return Math.max(0, safe(taktSec)) / Math.max(1, safe(f.timeIntervalSec, 1));
  }
}

export interface LrtResult { lrt: number; anchor: number; clusterSize: number; lowRepeatability: boolean; n: number; }

/**
 * Lowest Repeatable Time: the smallest value which repeats (>= minRepeats samples)
 * within max(toleranceSec, value * tolerancePct/100). Fallbacks: 2nd smallest, then smallest, else 0.
 */
export function computeLrt(times: number[], cfg: LrtConfig): LrtResult {
  const t = times.filter(x => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  const n = t.length;
  if (n === 0) return { lrt: 0, anchor: 0, clusterSize: 0, lowRepeatability: true, n };
  const minRep = Math.max(1, Math.floor(safe(cfg.minRepeats, 2)));
  for (let i = 0; i < n; i++) {
    const a = t[i]!;
    const tol = Math.max(Math.max(0, safe(cfg.toleranceSec)), (a * Math.max(0, safe(cfg.tolerancePct))) / 100);
    let count = 0;
    for (let j = i; j < n; j++) if (t[j]! <= a + tol + EPS) count++; else break;
    if (count >= minRep) return { lrt: a, anchor: a, clusterSize: count, lowRepeatability: false, n };
  }
  const fb = n >= 2 ? t[1]! : t[0]!;
  return { lrt: fb, anchor: fb, clusterSize: 1, lowRepeatability: true, n };
}

export const mean = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
export const median = (a: number[]) => {
  if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
export const stdDev = (a: number[]) => {
  if (a.length < 2) return 0; const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1));
};

const T_TABLE_90 = [0, 6.3138, 2.9200, 2.3534, 2.1318, 2.0150, 1.9432, 1.8946, 1.8595, 1.8331, 1.8125, 1.7959, 1.7823, 1.7709, 1.7613, 1.7531, 1.7459, 1.7396, 1.7341, 1.7291, 1.7247, 1.7207, 1.7171, 1.7139, 1.7109, 1.7081, 1.7056, 1.7033, 1.7011, 1.6991, 1.6973];
const T_TABLE_95 = [0, 12.7062, 4.3027, 3.1824, 2.7764, 2.5706, 2.4469, 2.3646, 2.3060, 2.2622, 2.2281, 2.2010, 2.1788, 2.1604, 2.1448, 2.1314, 2.1199, 2.1098, 2.1009, 2.0930, 2.0860, 2.0796, 2.0739, 2.0687, 2.0639, 2.0595, 2.0555, 2.0518, 2.0484, 2.0452, 2.0423];
const T_TABLE_99 = [0, 63.6567, 9.9248, 5.8409, 4.6041, 4.0321, 3.7074, 3.4995, 3.3554, 3.2498, 3.1693, 3.1058, 3.0545, 3.0123, 2.9768, 2.9467, 2.9208, 2.8982, 2.8784, 2.8609, 2.8453, 2.8314, 2.8188, 2.8073, 2.7969, 2.7874, 2.7787, 2.7707, 2.7633, 2.7564, 2.7500];

/** Two-tailed Student-t quantile for df >= 1 and confidence level 90%, 95%, or 99%. */
export function studentT(df: number, confidencePct: 90 | 95 | 99 = 95): number {
  const d = Math.max(1, Math.floor(safe(df, 1)));
  const tbl = confidencePct === 90 ? T_TABLE_90 : confidencePct === 99 ? T_TABLE_99 : T_TABLE_95;
  if (d <= 30) return tbl[d]!;
  const zInf = confidencePct === 90 ? 1.64485 : confidencePct === 99 ? 2.57583 : 1.95996;
  return zInf + (tbl[30]! - zInf) * (30 / d);
}

/**
 * ILO / Kanawaty sample adequacy using Student-t distribution:
 * N_req = ceil((t_{alpha/2, n-1} * s / (e * mean))^2)
 */
export function computeSampleAdequacy(
  unitTimes: number[],
  confidencePct: 90 | 95 | 99 = 95,
  targetPrecisionPct = 5,
): { requiredN: number; achievedErrorPct: number; sampleSufficient: boolean } {
  const valid = unitTimes.filter(x => Number.isFinite(x) && x >= 0);
  const n = valid.length;
  if (n < 2) return { requiredN: 5, achievedErrorPct: 0, sampleSufficient: false };
  const m = mean(valid);
  const s = stdDev(valid);
  if (m <= EPS || s <= EPS) return { requiredN: 2, achievedErrorPct: 0, sampleSufficient: true };
  const t = studentT(n - 1, confidencePct);
  const prec = clamp(safe(targetPrecisionPct, 5), 0.5, 50) / 100;
  const achievedErrorPct = (t * s / (m * Math.sqrt(n))) * 100;
  const rawReq = ((t * s) / (prec * m)) ** 2;
  const requiredN = clamp(Math.ceil(rawReq - 1e-9), 2, 10000);
  return { requiredN, achievedErrorPct, sampleSufficient: n >= requiredN };
}

const GRUBBS_05: Record<number, number> = {
  4: 1.481, 5: 1.715, 6: 1.887, 7: 2.020, 8: 2.126, 9: 2.215, 10: 2.290, 11: 2.355, 12: 2.412,
  13: 2.462, 14: 2.507, 15: 2.549, 16: 2.585, 17: 2.620, 18: 2.651, 19: 2.681, 20: 2.709,
  21: 2.733, 22: 2.758, 23: 2.781, 24: 2.802, 25: 2.822, 26: 2.841, 27: 2.859, 28: 2.876, 29: 2.893, 30: 2.908,
};

function percentileSorted(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (idx - lo);
}

/** Detect statistical outliers (Tukey 1.5*IQR fences + two-sided Grubbs alpha=0.05) for n >= 4. */
export function detectOutlierIndices(unitTimes: number[]): Set<number> {
  const out = new Set<number>();
  const n = unitTimes.length;
  if (n < 4) return out;
  const sorted = [...unitTimes].sort((a, b) => a - b);
  const q1 = percentileSorted(sorted, 0.25);
  const q3 = percentileSorted(sorted, 0.75);
  const iqr = q3 - q1;
  const lo = q1 - 1.5 * iqr;
  const hi = q3 + 1.5 * iqr;
  const m = mean(unitTimes);
  const s = stdDev(unitTimes);
  const gCrit = GRUBBS_05[n] ?? Math.min(3.6, 1.15 + 0.52 * Math.log(n));
  for (let i = 0; i < n; i++) {
    const u = unitTimes[i]!;
    const iqrOut = iqr > EPS && (u < lo - EPS || u > hi + EPS);
    const grubbsOut = s > EPS && Math.abs(u - m) / s > gCrit;
    if (iqrOut || grubbsOut) out.add(i);
  }
  return out;
}

export interface DeclaredMudaPreset {
  key: string;
  mudaTagId: string;
  tagName: string;
  color: string;
  note: string;
  durationSec?: number;
  totalDurationSec: number;
  meanDurationSec: number;
  count: number;
  observationIds: string[];
}
export interface ObsStat {
  id: string;
  unitSec: number;
  rawUnitSec: number;
  rawSec: number;
  batchSize: number;
  delta: number;
  unexplained: boolean;
  outlier: boolean;
  inLrtCluster: boolean;
  mudaTagIds: string[];
  mudaNotes?: Record<string, string>;
  kaizenNote: string;
  operatorId: string;
  startSec: number;
  endSec: number;
  videoId: string;
  takeCode: string;
  maskedOnce?: boolean;
  qualityStatus?: PartQualityStatus;
}
export interface OpStats {
  operationId: string; n: number; obsCount: number; pieceCount: number; refPieces: number; occurrenceRatio: number;
  lrt: number; anchor: number; clusterSize: number; lowRepeatability: boolean; manualOverride: boolean;
  mean: number; median: number; min: number; max: number; std: number; cv: number; meanExcess: number; maxSpread: number;
  requiredN: number; achievedErrorPct: number; sampleSufficient: boolean; outlierIds: string[];
  maskedObsCount: number;
  okCount?: number;
  reworkCount?: number;
  scrapCount?: number;
  qualityLostSec?: number;
  obs: ObsStat[];
}
export interface StationQualityRow {
  stationId: string;
  okPieces: number;
  reworkPieces: number;
  scrapPieces: number;
  totalPieces: number;
  reworkRatePct: number;
  scrapRatePct: number;
  defectRatePct: number;
  ftyPct: number;
  reworkLostSec: number;
  scrapLostSec: number;
  totalQualityLostSec: number;
}
export interface QualitySummary {
  okObs: number;
  reworkObs: number;
  scrapObs: number;
  totalObs: number;
  okPieces: number;
  reworkPieces: number;
  scrapPieces: number;
  totalPieces: number;
  ftyPct: number;
  reworkRatePct: number;
  scrapRatePct: number;
  reworkLostSec: number;
  scrapLostSec: number;
  totalQualityLostSec: number;
  byStation: Record<string, StationQualityRow>;
}
export interface OffCycleStats { operationId: string; rawSec: number; unitSec: number; source: 'manual' | 'video' | 'none'; n: number; occurrencesPerPiece: number; }
export interface ParetoRow { key: string; name: string; lostSec: number; pct: number; cumPct: number; unexplained: boolean; }
export interface KaizenRow { operationId: string; observationId?: string; takeCode?: string; note: string; mudaNames: string[]; lostSec: number; videoId?: string; startSec?: number; }
export interface MudaNoteOpLoss {
  rawTotalSec: number;
  totalPerPieceSec: number;
  embeddedBasePerPieceSec: number;
  spikeExcessPerPieceSec: number;
  occurrences: number;
}
export interface MudaNoteGroup {
  key: string;
  mudaTagId: string;
  tagName: string;
  color: string;
  note: string;
  occurrences: number;
  refPieces: number;
  frequencyRatio: number;
  frequencyPct: number;
  totalLostSec: number;
  meanPerOccurrenceSec: number;
  impactPerPieceSec: number;
  paretoLostSec: number;
  operationIds: string[];
  observationIds: string[];
  byOp: Record<string, MudaNoteOpLoss>;
}
export interface Analysis {
  taktSec: number; ops: Record<string, OpStats>; offCycle: Record<string, OffCycleStats>;
  smedOpStats?: Record<string, OpStats>;
  pareto: ParetoRow[]; totalLostSec: number; unexplainedLostSec: number; unexplainedCount: number; kaizen: KaizenRow[];
  mudaGroups: MudaNoteGroup[];
  quality: QualitySummary;
  studyPieces: number; videoPieces: Record<string, number>;
}

export const validObservation = (o: Observation) => !o.excluded && Number.isFinite(o.startSec) && Number.isFinite(o.endSec) && o.endSec >= o.startSec;

export function analyze(project: Project): Analysis {
  const taktSec = computeTakt(project.takt).taktSec;
  const confPct: 90 | 95 | 99 = project.methodology?.confidenceLevelPct ?? 95;
  const precPct = project.methodology?.targetPrecisionPct ?? 5;
  const amortize = project.methodology?.amortizeByStudyPieces === true;
  const ops: Record<string, OpStats> = {}; const offCycle: Record<string, OffCycleStats> = {};
  const smedOpStats: Record<string, OpStats> = {};
  const lossByTag = new Map<string, number>(); let unexplainedLost = 0; let unexplainedCount = 0; let totalLost = 0;
  const kaizen: KaizenRow[] = [];
  const tagName = (id: string) => id === '__rework' ? 'Rework (Quality)' : id === '__scrap' ? 'Scrap (Quality)' : (project.mudaTags.find(m => m.id === id)?.name ?? id);
  const tagInfo = (id: string) => project.mudaTags.find(m => m.id === id);
  let qOkObs = 0; let qReworkObs = 0; let qScrapObs = 0;
  let qOkPieces = 0; let qReworkPieces = 0; let qScrapPieces = 0;
  let qReworkLostSec = 0; let qScrapLostSec = 0;
  const stationQualityAcc = new Map<string, { okPieces: number; reworkPieces: number; scrapPieces: number; reworkLostSec: number; scrapLostSec: number }>();
  const bumpStationQuality = (stId: string | undefined, status: PartQualityStatus, pieces: number, lostSec: number) => {
    const key = stId || '__unassigned';
    let acc = stationQualityAcc.get(key);
    if (!acc) {
      acc = { okPieces: 0, reworkPieces: 0, scrapPieces: 0, reworkLostSec: 0, scrapLostSec: 0 };
      stationQualityAcc.set(key, acc);
    }
    if (status === 'scrap') { acc.scrapPieces += pieces; acc.scrapLostSec += lostSec; }
    else if (status === 'rework') { acc.reworkPieces += pieces; acc.reworkLostSec += lostSec; }
    else acc.okPieces += pieces;
  };

  const anchoredObs = assignMissingTakeAnchors(project.observations, project.videos, project.nextTakeSeq).observations;
  const anchoredById = new Map(anchoredObs.map(o => [o.id, o]));
  const rawSegIdsByGroup = new Map<string, string[]>();
  for (const o of anchoredObs) {
    if (!validObservation(o) || !o.segmentGroupId) continue;
    const gkey = `${o.operationId}::${o.segmentGroupId}`;
    const arr = rawSegIdsByGroup.get(gkey);
    if (arr) arr.push(o.id); else rawSegIdsByGroup.set(gkey, [o.id]);
  }

  const opById = new Map(project.operations.map(op => [op.id, op]));

  /** Merge valid observations sharing the same segmentGroupId into a single logical occurrence (sum of durations). */
  const collapseSegments = (list: Observation[]): Observation[] => {
    const out: Observation[] = [];
    const groups = new Map<string, Observation[]>();
    for (const o of list) {
      if (!o.segmentGroupId) { out.push(o); continue; }
      const g = groups.get(o.segmentGroupId);
      if (g) g.push(o); else groups.set(o.segmentGroupId, [o]);
    }
    for (const segs of groups.values()) {
      segs.sort((a, b) => a.startSec - b.startSec);
      const first = segs[0]!;
      const segOp = opById.get(first.operationId);
      const totalRaw = segs.reduce((s, x) => s + rawDuration(x), 0);
      const batchSize = Math.max(1, ...segs.map(x => effectiveBatchSize(x, segOp)));
      const mudaTagIds = [...new Set(segs.flatMap(x => x.mudaTagIds))];
      let mudaDurations: Record<string, number> | undefined;
      for (const x of segs) {
        if (!x.mudaDurations) continue;
        for (const [k, v] of Object.entries(x.mudaDurations)) {
          if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
            if (!mudaDurations) mudaDurations = {};
            mudaDurations[k] = (mudaDurations[k] ?? 0) + Math.min(rawDuration(x), v);
          }
        }
      }
      let mudaNotes: Record<string, string> | undefined;
      if (segs.some(s => s.mudaNotes && Object.keys(s.mudaNotes).length > 0)) {
        for (const mid of mudaTagIds) {
          const perTag = [...new Set(segs.filter(s => s.mudaTagIds.includes(mid)).map(s => resolveObsMudaNote(s, mid)).filter(Boolean))];
          if (perTag.length) {
            if (!mudaNotes) mudaNotes = {};
            mudaNotes[mid] = perTag.join(' · ');
          }
        }
      }
      const notes = [...new Set(segs.map(x => (x.kaizenNote ?? '').trim()).filter(Boolean))];
      const maskedOnce = segs.some(x => x.maskedOnce);
      const maskedByMachineOpId = segs.find(x => x.maskedByMachineOpId)?.maskedByMachineOpId;
      const hasEntries = segs.some(x => x.mudaEntries && x.mudaEntries.length > 0);
      const mergedEntries = hasEntries ? segs.flatMap(x => resolveObsMudaEntries(x)) : undefined;
      const mergedQuality: PartQualityStatus | undefined = segs.some(x => x.qualityStatus === 'scrap')
        ? 'scrap'
        : segs.some(x => x.qualityStatus === 'rework')
          ? 'rework'
          : undefined;
      out.push({
        ...first,
        endSec: first.startSec + totalRaw,
        batchSize,
        mudaTagIds,
        ...(mergedEntries && mergedEntries.length ? { mudaEntries: mergedEntries } : {}),
        ...(mudaDurations ? { mudaDurations } : {}),
        ...(mudaNotes ? { mudaNotes } : {}),
        ...(maskedOnce ? { maskedOnce: true } : {}),
        ...(maskedByMachineOpId ? { maskedByMachineOpId } : {}),
        ...(mergedQuality ? { qualityStatus: mergedQuality } : {}),
        kaizenNote: notes.join(' · '),
      });
    }
    return out.sort((a, b) => a.startSec - b.startSec);
  };

  // Pre-collapse valid observations per operation and derive produced pieces per video automatically from batchSize
  const collapsedByOp = new Map<string, Observation[]>();
  const opPiecesByVid = new Map<string, Map<string, number>>();
  const groupVideosByOp = new Map<string, Set<string>>();
  for (const op of project.operations) {
    const obs = collapseSegments(anchoredObs.filter(o => o.operationId === op.id && validObservation(o)));
    collapsedByOp.set(op.id, obs);
    if (op.scope !== 'cyclic') continue;
    const vidSet = new Set<string>();
    for (const o of obs) {
      const vidKey = o.videoId || '__default';
      vidSet.add(vidKey);
      let opMap = opPiecesByVid.get(vidKey);
      if (!opMap) { opMap = new Map(); opPiecesByVid.set(vidKey, opMap); }
      const pcs = effectiveBatchSize(o, op);
      opMap.set(op.id, (opMap.get(op.id) ?? 0) + pcs);
    }
    groupVideosByOp.set(op.id, vidSet);
  }
  const videoPieces: Record<string, number> = {};
  for (const [vidKey, opMap] of opPiecesByVid.entries()) {
    videoPieces[vidKey] = Math.max(0, ...opMap.values());
  }
  const studyPieces = Object.values(videoPieces).reduce((s, x) => s + x, 0);

  interface GroupAcc {
    key: string;
    mudaTagId: string;
    note: string;
    occurrences: number;
    totalLostSec: number;
    paretoLostSec: number;
    opIds: Set<string>;
    obsIds: Set<string>;
    vidKeys: Set<string>;
    byOp: Record<string, MudaNoteOpLoss>;
  }
  const groupAcc = new Map<string, GroupAcc>();
  const recordGroupOccurrence = (
    mid: string,
    note: string,
    opId: string,
    o: Observation,
    rawSec: number,
    embeddedPerPc: number,
    spikePerPc: number,
    paretoSec: number,
  ) => {
    const trimmed = note.trim();
    const key = mudaNoteGroupKey(mid, trimmed);
    let acc = groupAcc.get(key);
    if (!acc) {
      acc = {
        key,
        mudaTagId: mid,
        note: trimmed,
        occurrences: 0,
        totalLostSec: 0,
        paretoLostSec: 0,
        opIds: new Set(),
        obsIds: new Set(),
        vidKeys: new Set(),
        byOp: {},
      };
      groupAcc.set(key, acc);
    } else if (!acc.note && trimmed) {
      acc.note = trimmed;
    }
    acc.occurrences += 1;
    acc.totalLostSec += Math.max(0, rawSec);
    acc.paretoLostSec += Math.max(0, paretoSec);
    acc.opIds.add(opId);
    if (o.videoId || '__default') acc.vidKeys.add(o.videoId || '__default');
    const segIds = o.segmentGroupId ? rawSegIdsByGroup.get(`${opId}::${o.segmentGroupId}`) : undefined;
    if (segIds && segIds.length) {
      for (const sid of segIds) acc.obsIds.add(sid);
    } else {
      acc.obsIds.add(o.id);
    }
    const perOp = acc.byOp[opId] ?? { rawTotalSec: 0, totalPerPieceSec: 0, embeddedBasePerPieceSec: 0, spikeExcessPerPieceSec: 0, occurrences: 0 };
    perOp.rawTotalSec += Math.max(0, rawSec);
    perOp.embeddedBasePerPieceSec += Math.max(0, embeddedPerPc);
    perOp.spikeExcessPerPieceSec += Math.max(0, spikePerPc);
    perOp.totalPerPieceSec = perOp.embeddedBasePerPieceSec + perOp.spikeExcessPerPieceSec;
    perOp.occurrences += 1;
    acc.byOp[opId] = perOp;
  };

  for (const op of project.operations) {
    const obs = collapsedByOp.get(op.id) ?? [];
    if (op.scope === 'off_cycle') {
      const manual = op.frequencyConfig?.manualDurationSec;
      let raw = 0; let source: OffCycleStats['source'] = 'none';
      if (manual !== undefined && Number.isFinite(manual) && manual > 0) { raw = manual; source = 'manual'; }
      else if (obs.length) { raw = computeLrt(obs.map(rawDuration), { ...project.lrt, minRepeats: Math.min(project.lrt.minRepeats, 2) }).lrt; source = 'video'; }
      if (op.manualLrtOverrideSec !== undefined && Number.isFinite(op.manualLrtOverrideSec) && op.manualLrtOverrideSec >= 0) { raw = op.manualLrtOverrideSec; source = 'manual'; }
      else if (raw <= 0 && op.mostCode) {
        const most = parseBasicMost(op.mostCode);
        if (most.valid && most.sec > 0) { raw = most.sec; source = 'manual'; }
      }
      const occPerPc = offCycleOccurrencesPerPiece(op.frequencyConfig, taktSec);
      offCycle[op.id] = { operationId: op.id, rawSec: raw, unitSec: offCycleUnitSec(raw, op.frequencyConfig, taktSec), source, n: obs.length, occurrencesPerPiece: occPerPc };
      for (const o of obs) {
        const entries = resolveObsMudaEntries(o);
        if (!entries.length) continue;
        const oRaw = rawDuration(o);
        const autoCount = entries.filter(e => !(typeof e.durationSec === 'number' && Number.isFinite(e.durationSec) && e.durationSec >= 0)).length;
        const explicitSum = entries.reduce((s, e) => {
          const d = e.durationSec;
          return s + (typeof d === 'number' && Number.isFinite(d) && d >= 0 ? Math.min(oRaw, d) : 0);
        }, 0);
        const remRaw = Math.max(0, oRaw - explicitSum);
        for (const e of entries) {
          const d = e.durationSec;
          const hasExp = typeof d === 'number' && Number.isFinite(d) && d >= 0;
          const occRaw = hasExp ? Math.min(oRaw, d!) : (autoCount > 0 ? remRaw / autoCount : 0);
          const perPc = (occRaw / Math.max(1, obs.length)) * occPerPc;
          recordGroupOccurrence(e.tagId, (e.note ?? '').trim(), op.id, o, occRaw, perPc, 0, 0);
        }
      }
      if (op.smedType) {
        const sBatches = obs.map(o => effectiveBatchSize(o, op));
        const sPieces = sBatches.reduce((s, b) => s + b, 0);
        const sUnits = obs.map((o, i) => unitTime(rawDuration(o), sBatches[i]!));
        const sLrt = computeLrt(sUnits, project.lrt);
        const sOverride = op.manualLrtOverrideSec !== undefined && Number.isFinite(op.manualLrtOverrideSec) && op.manualLrtOverrideSec >= 0;
        const baseLrt = sOverride ? op.manualLrtOverrideSec! : raw > 0 ? raw : sLrt.lrt;
        const sTol = Math.max(Math.max(0, safe(project.lrt.toleranceSec)), (sLrt.anchor * Math.max(0, safe(project.lrt.tolerancePct))) / 100);
        const sThr = baseLrt * (1 + Math.max(0, safe(project.lrt.variationThresholdPct)) / 100);
        const sOutIdx = detectOutlierIndices(sUnits);
        const sOutIds: string[] = [];
        let sExcSum = 0;
        const sStats: ObsStat[] = obs.map((o, i) => {
          const u = sUnits[i]!;
          const d = Math.max(0, u - baseLrt);
          const isOut = sOutIdx.has(i);
          if (isOut) sOutIds.push(o.id);
          sExcSum += sBatches[i]! * d;
          const anchored = anchoredById.get(o.id);
          return {
            id: o.id, unitSec: u, rawUnitSec: u, rawSec: rawDuration(o), batchSize: sBatches[i]!,
            delta: d, unexplained: u > sThr + EPS && o.mudaTagIds.length === 0 && d > EPS,
            outlier: isOut, inLrtCluster: !sOverride && sUnits.length > 0 && u >= sLrt.anchor - EPS && u <= sLrt.anchor + sTol + EPS,
            mudaTagIds: o.mudaTagIds, ...(o.mudaNotes ? { mudaNotes: o.mudaNotes } : {}),
            kaizenNote: o.kaizenNote ?? '', operatorId: o.operatorId, startSec: o.startSec,
            endSec: anchored?.endSec ?? o.endSec, videoId: o.videoId,
            takeCode: anchored?.takeCode ?? o.takeCode ?? o.id,
          };
        });
        const sMean = sUnits.length ? mean(sUnits) : baseLrt;
        const sStd = stdDev(sUnits);
        const sAdeq = computeSampleAdequacy(sUnits, confPct, precPct);
        smedOpStats[op.id] = {
          operationId: op.id, n: sPieces, obsCount: obs.length, pieceCount: sPieces, refPieces: sPieces,
          occurrenceRatio: 1, lrt: baseLrt, anchor: sLrt.anchor, clusterSize: sLrt.clusterSize,
          lowRepeatability: sLrt.lowRepeatability && !sOverride, manualOverride: sOverride,
          mean: sMean, median: sUnits.length ? median(sUnits) : baseLrt,
          min: sUnits.length ? Math.min(...sUnits) : baseLrt, max: sUnits.length ? Math.max(...sUnits) : baseLrt,
          std: sStd, cv: sUnits.length && sMean > 0 ? (sStd / sMean) * 100 : 0,
          meanExcess: sPieces > 0 ? sExcSum / sPieces : 0,
          maxSpread: sUnits.length ? Math.max(0, Math.max(...sUnits) - baseLrt) : 0,
          requiredN: sAdeq.requiredN, achievedErrorPct: sAdeq.achievedErrorPct, sampleSufficient: sAdeq.sampleSufficient,
          outlierIds: sOutIds, maskedObsCount: 0, obs: sStats,
        };
      }
      if (op.kaizenNote) kaizen.push({ operationId: op.id, note: op.kaizenNote, mudaNames: op.defaultMudaTagIds.map(tagName), lostSec: 0 });
      continue;
    }
    const obsCount = obs.length;
    const obsBatches = obs.map(o => effectiveBatchSize(o, op));
    const pieceCount = obsBatches.reduce((s, b) => s + b, 0);
    const opVideoIds = groupVideosByOp.get(op.id) ?? new Set(obs.map(o => o.videoId || '__default'));
    const refPieces = [...opVideoIds].reduce((s, vidKey) => s + (videoPieces[vidKey] ?? 0), 0);

    const rawUnitTimes = obs.map((o, i) => unitTime(rawDuration(o), obsBatches[i]!));
    const okIndices = obs.map((o, i) => (o.qualityStatus !== 'rework' && o.qualityStatus !== 'scrap' ? i : -1)).filter(i => i >= 0);
    const statUnitTimes = okIndices.length > 0 ? okIndices.map(i => rawUnitTimes[i]!) : rawUnitTimes;
    const okTotalSec = okIndices.length > 0 ? okIndices.reduce((s, i) => s + rawDuration(obs[i]!), 0) : obs.reduce((s, o) => s + rawDuration(o), 0);
    const okPieceCount = okIndices.length > 0 ? okIndices.reduce((s, i) => s + obsBatches[i]!, 0) : pieceCount;

    const l = computeLrt(statUnitTimes, project.lrt);
    const override = op.manualLrtOverrideSec !== undefined && Number.isFinite(op.manualLrtOverrideSec) && op.manualLrtOverrideSec >= 0;
    const twinSrc = !op.mostCode && op.sameProcessAsOpId ? project.operations.find(x => x.id === op.sameProcessAsOpId) : undefined;
    const effectiveMostCode = op.mostCode || twinSrc?.mostCode;
    const mostFallback = !override && statUnitTimes.length === 0 && effectiveMostCode ? parseBasicMost(effectiveMostCode) : undefined;
    const hasMostFallback = !!(mostFallback?.valid && mostFallback.sec > 0);
    const hasSimFallback = !override && !hasMostFallback && statUnitTimes.length === 0 && typeof op.simFallbackSec === 'number' && Number.isFinite(op.simFallbackSec) && op.simFallbackSec > 0;
    const rawLrt = override ? op.manualLrtOverrideSec! : hasMostFallback ? mostFallback!.sec : hasSimFallback ? op.simFallbackSec! : l.lrt;
    const effectiveOverride = override || hasMostFallback || hasSimFallback;
    const occurrenceRatio = amortize && !effectiveOverride && pieceCount > 0 && refPieces > 0
      ? pieceCount / refPieces
      : 1;
    const denomPieces = Math.max(1, pieceCount > 0 && occurrenceRatio > EPS ? pieceCount / occurrenceRatio : (refPieces || pieceCount || studyPieces || 1));

    const lrtTol = Math.max(Math.max(0, safe(project.lrt.toleranceSec)), (l.anchor * Math.max(0, safe(project.lrt.tolerancePct))) / 100);
    const thr = rawLrt * (1 + Math.max(0, safe(project.lrt.variationThresholdPct)) / 100);
    const okOutlierLocal = detectOutlierIndices(statUnitTimes);
    const outlierIdx = new Set<number>();
    const mapSourceIdx = okIndices.length > 0 ? okIndices : obs.map((_, i) => i);
    for (const localIdx of okOutlierLocal) {
      const origIdx = mapSourceIdx[localIdx];
      if (origIdx !== undefined) outlierIdx.add(origIdx);
    }
    const outlierIds: string[] = [];
    let weightedExcessSum = 0;
    let opOkCount = 0; let opReworkCount = 0; let opScrapCount = 0; let opQualityLostSec = 0;
    const stats: ObsStat[] = obs.map((o, i) => {
      const u = rawUnitTimes[i]!;
      const qStatus: PartQualityStatus = o.qualityStatus ?? 'ok';
      const isQualityDefect = qStatus === 'rework' || qStatus === 'scrap';
      const rawDelta = Math.max(0, u - rawLrt);
      const isOutlier = !isQualityDefect && outlierIdx.has(i);
      if (isOutlier) outlierIds.push(o.id);
      const inLrtCluster = !isQualityDefect && !effectiveOverride && statUnitTimes.length > 0 && u >= l.anchor - EPS && u <= l.anchor + lrtTol + EPS;
      const batch = obsBatches[i]!;
      if (!isQualityDefect) weightedExcessSum += batch * rawDelta;
      const raw = rawDuration(o);
      const entries = resolveObsMudaEntries(o);
      const explicitEntries: { entry: MudaEntry; sec: number; rawSec: number }[] = [];
      const autoEntries: MudaEntry[] = [];
      for (const e of entries) {
        const d = e.durationSec;
        if (typeof d === 'number' && Number.isFinite(d) && d >= 0) {
          const capped = Math.min(raw, d);
          explicitEntries.push({ entry: e, sec: capped / batch, rawSec: capped });
        } else autoEntries.push(e);
      }
      const sumExplicit = explicitEntries.reduce((s, x) => s + x.sec, 0);
      const sumExpRaw = explicitEntries.reduce((s, x) => s + x.rawSec, 0);
      for (const x of explicitEntries) if (x.sec > 0) lossByTag.set(x.entry.tagId, (lossByTag.get(x.entry.tagId) ?? 0) + x.sec);

      const stId = o.stationId || op.defaultStationId;
      let remainingDelta = 0;
      if (isQualityDefect) {
        const qKey = qStatus === 'scrap' ? '__scrap' : '__rework';
        const qLostUnit = Math.max(0, u - sumExplicit);
        if (qLostUnit > 0) lossByTag.set(qKey, (lossByTag.get(qKey) ?? 0) + qLostUnit);
        totalLost += sumExplicit + qLostUnit;
        opQualityLostSec += u;
        if (qStatus === 'scrap') {
          opScrapCount += 1; qScrapObs += 1; qScrapPieces += batch; qScrapLostSec += u;
        } else {
          opReworkCount += 1; qReworkObs += 1; qReworkPieces += batch; qReworkLostSec += u;
        }
        bumpStationQuality(stId, qStatus, batch, u);
      } else {
        opOkCount += 1; qOkObs += 1; qOkPieces += batch;
        bumpStationQuality(stId, 'ok', batch, 0);
        remainingDelta = Math.max(0, rawDelta - sumExplicit);
        const perAutoPareto = autoEntries.length > 0 ? remainingDelta / autoEntries.length : 0;
        if (remainingDelta > 0) {
          if (autoEntries.length > 0) {
            for (const e of autoEntries) lossByTag.set(e.tagId, (lossByTag.get(e.tagId) ?? 0) + perAutoPareto);
          } else {
            unexplainedLost += remainingDelta;
          }
        }
        const attributed = sumExplicit + (autoEntries.length > 0 ? remainingDelta : 0);
        totalLost += attributed + (autoEntries.length === 0 ? remainingDelta : 0);
      }

      const perAutoPareto = !isQualityDefect && autoEntries.length > 0 ? remainingDelta / autoEntries.length : 0;
      const obsExcessRaw = batch * rawDelta;
      const autoShare = !isQualityDefect && autoEntries.length > 0 ? perAutoPareto : 0;
      for (const e of entries) {
        const exp = explicitEntries.find(x => x.entry.id === e.id);
        let occRawSec = 0;
        let spikeRaw = 0;
        let paretoPart = 0;
        if (exp) {
          occRawSec = exp.rawSec;
          paretoPart = exp.sec;
          if (op.category === 'MUDA') {
            spikeRaw = Math.min(occRawSec, obsExcessRaw / Math.max(1, entries.length));
          } else {
            const cap = sumExpRaw > EPS ? obsExcessRaw * (occRawSec / sumExpRaw) : 0;
            spikeRaw = Math.min(occRawSec, cap);
          }
        } else if (op.category === 'MUDA') {
          const autoRemRaw = Math.max(0, raw - sumExpRaw);
          occRawSec = autoEntries.length > 0 ? autoRemRaw / autoEntries.length : 0;
          const baseMudaCap = Math.min(occRawSec, (batch * rawLrt) / Math.max(1, autoEntries.length));
          spikeRaw = Math.max(0, occRawSec - baseMudaCap);
          paretoPart = autoShare;
        } else {
          occRawSec = batch * autoShare;
          spikeRaw = occRawSec;
          paretoPart = autoShare;
        }
        const embeddedRaw = Math.max(0, occRawSec - spikeRaw);
        recordGroupOccurrence(e.tagId, (e.note ?? '').trim(), op.id, o, occRawSec, embeddedRaw / denomPieces, spikeRaw / denomPieces, paretoPart);
      }

      const unexplained = !isQualityDefect && u > thr + EPS && entries.length === 0 && rawDelta > EPS;
      if (unexplained) unexplainedCount++;
      const obsLost = isQualityDefect ? Math.max(u, sumExplicit) : Math.max(rawDelta, sumExplicit);
      const anchored = anchoredById.get(o.id);
      const takeCode = anchored?.takeCode ?? o.takeCode ?? o.id;
      const mergedTagNotes = [...new Set(entries.map(e => (e.note ?? '').trim()).filter(Boolean))];
      const displayNote = (o.kaizenNote ?? '').trim() || mergedTagNotes.join(' · ');
      if (displayNote) kaizen.push({ operationId: op.id, observationId: o.id, takeCode, note: displayNote, mudaNames: o.mudaTagIds.map(tagName), lostSec: obsLost, videoId: o.videoId, startSec: o.startSec });
      return {
        id: o.id,
        unitSec: u * occurrenceRatio,
        rawUnitSec: u,
        rawSec: raw,
        batchSize: batch,
        delta: rawDelta * occurrenceRatio,
        unexplained,
        outlier: isOutlier,
        inLrtCluster,
        mudaTagIds: o.mudaTagIds,
        ...(o.mudaNotes ? { mudaNotes: o.mudaNotes } : {}),
        kaizenNote: o.kaizenNote ?? '',
        operatorId: o.operatorId,
        startSec: o.startSec,
        endSec: anchored?.endSec ?? o.endSec,
        videoId: o.videoId,
        takeCode,
        ...(o.maskedOnce || o.maskedByMachineOpId ? { maskedOnce: true } : {}),
        ...(isQualityDefect ? { qualityStatus: qStatus } : {}),
      };
    });

    const rawMean = okPieceCount > 0 ? okTotalSec / okPieceCount : rawLrt;
    const rawMeanExcess = okPieceCount > 0 ? weightedExcessSum / okPieceCount : 0;
    const lrt = effectiveOverride ? rawLrt : rawLrt * occurrenceRatio;
    const m = statUnitTimes.length ? rawMean * occurrenceRatio : lrt;
    const med = statUnitTimes.length ? median(statUnitTimes) * occurrenceRatio : lrt;
    const minVal = statUnitTimes.length ? Math.min(...statUnitTimes) * occurrenceRatio : lrt;
    const maxVal = statUnitTimes.length ? Math.max(...statUnitTimes) * occurrenceRatio : lrt;
    const std = stdDev(statUnitTimes) * occurrenceRatio;
    const adeq = computeSampleAdequacy(statUnitTimes, confPct, precPct);
    ops[op.id] = {
      operationId: op.id,
      n: pieceCount,
      obsCount,
      pieceCount,
      refPieces,
      occurrenceRatio,
      lrt,
      anchor: l.anchor * occurrenceRatio,
      clusterSize: l.clusterSize,
      lowRepeatability: l.lowRepeatability && !effectiveOverride,
      manualOverride: effectiveOverride,
      mean: m,
      median: med,
      min: minVal,
      max: maxVal,
      std,
      cv: statUnitTimes.length && m > 0 ? (std / m) * 100 : 0,
      meanExcess: statUnitTimes.length ? rawMeanExcess * occurrenceRatio : 0,
      maxSpread: statUnitTimes.length ? Math.max(0, maxVal - lrt) : 0,
      requiredN: adeq.requiredN,
      achievedErrorPct: adeq.achievedErrorPct,
      sampleSufficient: adeq.sampleSufficient,
      outlierIds,
      maskedObsCount: stats.filter(s => s.maskedOnce).length,
      ...(opReworkCount + opScrapCount > 0 ? { okCount: opOkCount, reworkCount: opReworkCount, scrapCount: opScrapCount, qualityLostSec: opQualityLostSec } : {}),
      obs: stats,
    };
    if (op.kaizenNote) kaizen.push({ operationId: op.id, note: op.kaizenNote, mudaNames: op.defaultMudaTagIds.map(tagName), lostSec: ops[op.id]!.meanExcess });
  }

  const rows = [...lossByTag.entries()].map(([key, lostSec]) => ({ key, name: tagName(key), lostSec, unexplained: false }));
  if (unexplainedLost > 0) rows.push({ key: '__unexplained', name: 'Unexplained Variation', lostSec: unexplainedLost, unexplained: true });
  rows.sort((a, b) => b.lostSec - a.lostSec || a.name.localeCompare(b.name));
  const sum = rows.reduce((s, r) => s + r.lostSec, 0); let cum = 0;
  const pareto: ParetoRow[] = rows.map(r => { cum += r.lostSec; return { ...r, pct: sum > 0 ? (r.lostSec / sum) * 100 : 0, cumPct: sum > 0 ? (cum / sum) * 100 : 0 }; });
  kaizen.sort((a, b) => b.lostSec - a.lostSec);

  const mudaGroups: MudaNoteGroup[] = [...groupAcc.values()].map(acc => {
    const tag = tagInfo(acc.mudaTagId);
    let grpRefPieces = 0;
    const vidUnion = new Set<string>();
    for (const opId of acc.opIds) {
      const vs = groupVideosByOp.get(opId);
      if (vs) for (const vk of vs) vidUnion.add(vk);
    }
    if (vidUnion.size) {
      for (const vk of vidUnion) grpRefPieces += videoPieces[vk] ?? 0;
    }
    if (grpRefPieces <= 0) {
      for (const vk of acc.vidKeys) grpRefPieces += videoPieces[vk] ?? 0;
    }
    if (grpRefPieces <= 0) grpRefPieces = Math.max(1, studyPieces || acc.occurrences);
    const impactPerPieceSec = Object.values(acc.byOp).reduce((s, x) => s + x.totalPerPieceSec, 0);
    const frequencyRatio = acc.occurrences / Math.max(1, grpRefPieces);
    return {
      key: acc.key,
      mudaTagId: acc.mudaTagId,
      tagName: tag?.name ?? acc.mudaTagId,
      color: tag?.color ?? '#f43f5e',
      note: acc.note,
      occurrences: acc.occurrences,
      refPieces: grpRefPieces,
      frequencyRatio,
      frequencyPct: frequencyRatio * 100,
      totalLostSec: acc.totalLostSec,
      meanPerOccurrenceSec: acc.occurrences > 0 ? acc.totalLostSec / acc.occurrences : 0,
      impactPerPieceSec,
      paretoLostSec: acc.paretoLostSec,
      operationIds: [...acc.opIds],
      observationIds: [...acc.obsIds],
      byOp: acc.byOp,
    };
  }).sort((a, b) => b.impactPerPieceSec - a.impactPerPieceSec || b.totalLostSec - a.totalLostSec || b.occurrences - a.occurrences || a.tagName.localeCompare(b.tagName) || a.note.localeCompare(b.note));

  const qTotalObs = qOkObs + qReworkObs + qScrapObs;
  const qTotalPieces = qOkPieces + qReworkPieces + qScrapPieces;
  const byStation: Record<string, StationQualityRow> = {};
  for (const [stId, acc] of stationQualityAcc.entries()) {
    const stTotal = acc.okPieces + acc.reworkPieces + acc.scrapPieces;
    const rwPct = stTotal > 0 ? (acc.reworkPieces / stTotal) * 100 : 0;
    const scPct = stTotal > 0 ? (acc.scrapPieces / stTotal) * 100 : 0;
    byStation[stId] = {
      stationId: stId,
      okPieces: acc.okPieces,
      reworkPieces: acc.reworkPieces,
      scrapPieces: acc.scrapPieces,
      totalPieces: stTotal,
      reworkRatePct: rwPct,
      scrapRatePct: scPct,
      defectRatePct: rwPct + scPct,
      ftyPct: stTotal > 0 ? (acc.okPieces / stTotal) * 100 : 100,
      reworkLostSec: acc.reworkLostSec,
      scrapLostSec: acc.scrapLostSec,
      totalQualityLostSec: acc.reworkLostSec + acc.scrapLostSec,
    };
  }
  const quality: QualitySummary = {
    okObs: qOkObs,
    reworkObs: qReworkObs,
    scrapObs: qScrapObs,
    totalObs: qTotalObs,
    okPieces: qOkPieces,
    reworkPieces: qReworkPieces,
    scrapPieces: qScrapPieces,
    totalPieces: qTotalPieces,
    ftyPct: qTotalPieces > 0 ? (qOkPieces / qTotalPieces) * 100 : 100,
    reworkRatePct: qTotalPieces > 0 ? (qReworkPieces / qTotalPieces) * 100 : 0,
    scrapRatePct: qTotalPieces > 0 ? (qScrapPieces / qTotalPieces) * 100 : 0,
    reworkLostSec: qReworkLostSec,
    scrapLostSec: qScrapLostSec,
    totalQualityLostSec: qReworkLostSec + qScrapLostSec,
    byStation,
  };

  return { taktSec, ops, offCycle, smedOpStats, pareto, totalLostSec: totalLost, unexplainedLostSec: unexplainedLost, unexplainedCount, kaizen, mudaGroups, quality, studyPieces, videoPieces };
}

/** Build intra-study list of previously declared (Muda tag + note) causes grouped cleanly without splitting by duration. */
export function getDeclaredMudaPresets(project: Project): DeclaredMudaPreset[] {
  const map = new Map<string, DeclaredMudaPreset>();
  for (const o of project.observations) {
    const entries = resolveObsMudaEntries(o);
    if (!entries.length) continue;
    const raw = rawDuration(o);
    for (const e of entries) {
      const mid = e.tagId;
      const tag = project.mudaTags.find(t => t.id === mid);
      const note = (e.note ?? '').trim();
      const key = mudaNoteGroupKey(mid, note);
      const rawDur = e.durationSec;
      const contribDur = typeof rawDur === 'number' && Number.isFinite(rawDur) && rawDur >= 0 ? Math.min(raw, rawDur) : raw / entries.length;
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalDurationSec += contribDur;
        existing.meanDurationSec = existing.totalDurationSec / existing.count;
        if (!existing.note && note) existing.note = note;
        if (!existing.observationIds.includes(o.id)) existing.observationIds.push(o.id);
        continue;
      }
      map.set(key, {
        key,
        mudaTagId: mid,
        tagName: tag?.name ?? mid,
        color: tag?.color ?? '#f43f5e',
        note,
        totalDurationSec: contribDur,
        meanDurationSec: contribDur,
        count: 1,
        observationIds: [o.id],
      });
    }
  }
  for (const op of project.operations) {
    if (!op.defaultMudaTagIds.length || !(op.kaizenNote ?? '').trim()) continue;
    const note = op.kaizenNote.trim();
    for (const mid of op.defaultMudaTagIds) {
      const key = mudaNoteGroupKey(mid, note);
      if (map.has(key)) continue;
      const tag = project.mudaTags.find(t => t.id === mid);
      map.set(key, {
        key,
        mudaTagId: mid,
        tagName: tag?.name ?? mid,
        color: tag?.color ?? '#f43f5e',
        note,
        totalDurationSec: 0,
        meanDurationSec: 0,
        count: 0,
        observationIds: [],
      });
    }
  }
  const tagOrder = new Map(project.mudaTags.map((t, i) => [t.id, i]));
  return [...map.values()].sort(
    (a, b) =>
      (tagOrder.get(a.mudaTagId) ?? 999) - (tagOrder.get(b.mudaTagId) ?? 999)
      || b.count - a.count
      || b.totalDurationSec - a.totalDurationSec
      || a.note.localeCompare(b.note),
  );
}

/** Most frequent value of a list; ties broken by first occurrence order in `prefer` then list order. */
export function mode<T extends string>(vals: (T | undefined)[], prefer?: T): T | undefined {
  const c = new Map<T, number>();
  for (const v of vals) if (v) c.set(v, (c.get(v) ?? 0) + 1);
  let best: T | undefined; let bc = 0;
  for (const [k, n] of c) if (n > bc || (n === bc && k === prefer)) { best = k; bc = n; }
  return best;
}

export function primaryOperator(project: Project, op: Operation): string | undefined {
  const obs = project.observations.filter(o => o.operationId === op.id && !o.excluded);
  return mode(obs.map(o => o.operatorId), op.defaultOperatorId) ?? op.defaultOperatorId;
}
export function primaryStation(project: Project, op: Operation): string | undefined {
  const obs = project.observations.filter(o => o.operationId === op.id && !o.excluded);
  return mode(obs.map(o => o.stationId), op.defaultStationId) ?? op.defaultStationId;
}
