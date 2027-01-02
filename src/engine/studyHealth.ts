import { SCHEMA_VERSION, type Project } from '../types/domain';
import { isTaktConfigured } from './capacity';
import { parseBasicMost } from './timeFormat';

export type StudyHealthSeverity = 'error' | 'warn';
export type StudyHealthCode =
  | 'SCHEMA_VERSION'
  | 'OBS_VIDEO_BOUNDS'
  | 'BROKEN_REF'
  | 'BROKEN_SIMLINK'
  | 'INVALID_MOST'
  | 'BUFFER_OVERFLOW'
  | 'TAKT_UNSET';

export interface StudyHealthIssue {
  code: StudyHealthCode;
  severity: StudyHealthSeverity;
  titleFr: string;
  titleEn: string;
  detail: string;
}

export interface StudyHealthReport {
  status: 'ok' | 'warn' | 'error';
  issues: StudyHealthIssue[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/**
 * Pure audit of an imported study (raw JSON + sanitized Project + sanitizer warnings).
 * Detects silent repairs, schema version mismatches, out-of-bounds timestamps,
 * broken references/simLinks, invalid Basic MOST syntax, and buffer overflows.
 */
export function evaluateStudyHealth(
  rawInput: unknown,
  sanitized: Project,
  sanitizeWarnings: readonly string[] = [],
): StudyHealthReport {
  const issues: StudyHealthIssue[] = [];
  const raw = isRecord(rawInput) ? rawInput : undefined;

  // 1. Schema version check
  if (raw) {
    const rawSv = raw.schemaVersion;
    if (typeof rawSv !== 'number' || !Number.isFinite(rawSv)) {
      issues.push({
        code: 'SCHEMA_VERSION',
        severity: 'warn',
        titleFr: 'Version de schéma absente',
        titleEn: 'Missing schema version',
        detail: `schemaVersion absent (normalisé vers v${SCHEMA_VERSION})`,
      });
    } else if (rawSv > SCHEMA_VERSION) {
      issues.push({
        code: 'SCHEMA_VERSION',
        severity: 'warn',
        titleFr: 'Version de schéma plus récente',
        titleEn: 'Newer schema version',
        detail: `schemaVersion=${rawSv} > v${SCHEMA_VERSION}`,
      });
    }
  }

  // 2. Observation video bounds check (check raw + sanitized)
  const videoMap = new Map(sanitized.videos.map(v => [v.id, v]));
  const rawObs = raw && Array.isArray(raw.observations) ? raw.observations : [];
  let badBoundsCount = 0;
  let firstBadBounds = '';
  const hasVideoBounds = (vid: { durationSec: number; isLiveStopwatch?: boolean } | undefined): boolean =>
    Boolean(vid && !vid.isLiveStopwatch && vid.durationSec > 0);
  const checkObsBounds = (o: Record<string, unknown>) => {
    const s = typeof o.startSec === 'number' ? o.startSec : NaN;
    const e = typeof o.endSec === 'number' ? o.endSec : NaN;
    const vidId = typeof o.videoId === 'string' ? o.videoId : '';
    const vid = videoMap.get(vidId);
    const outOfRange = !Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e <= s || (hasVideoBounds(vid) ? e > vid!.durationSec + 1e-6 : false);
    if (outOfRange) {
      badBoundsCount++;
      if (!firstBadBounds) {
        firstBadBounds = `${String(o.id ?? '?')} [${s}..${e}]${hasVideoBounds(vid) ? ` > ${vid!.durationSec}s` : ''}`;
      }
    }
  };
  if (rawObs.length > 0) {
    for (const o of rawObs) if (isRecord(o)) checkObsBounds(o);
  } else {
    for (const o of sanitized.observations) {
      const vid = videoMap.get(o.videoId);
      if (o.startSec < 0 || o.endSec <= o.startSec || (hasVideoBounds(vid) && o.endSec > vid!.durationSec + 1e-6)) {
        badBoundsCount++;
        if (!firstBadBounds) firstBadBounds = `${o.id} [${o.startSec}..${o.endSec}]`;
      }
    }
  }
  if (badBoundsCount > 0) {
    issues.push({
      code: 'OBS_VIDEO_BOUNDS',
      severity: 'error',
      titleFr: 'Bornes temporelles vidéo dépassées',
      titleEn: 'Observation outside video bounds',
      detail: `${badBoundsCount} prise(s) hors bornes (ex: ${firstBadBounds})`,
    });
  }

  // 3. Broken references (from raw pre-sanitize + sanitizer warnings)
  const stationIds = new Set(sanitized.stations.map(s => s.id));
  const operatorIds = new Set(sanitized.operators.map(o => o.id));
  const opIds = new Set(sanitized.operations.map(o => o.id));
  const simOpIds = new Set([...opIds, ...(sanitized.kaizen.simSteps ?? []).map(s => s.id)]);
  const simStationIds = new Set([...stationIds, ...(sanitized.kaizen.simStations ?? []).map(s => s.id)]);
  const simLocationIds = new Set([...sanitized.locations.map(l => l.id), ...(sanitized.kaizen.simLocations ?? []).map(l => l.id)]);
  const simOperatorIds = new Set([...operatorIds, ...(sanitized.kaizen.simOperators ?? []).map(o => o.id)]);
  const simBufIds = new Set([...sanitized.buffers.map(b => b.id), ...(sanitized.kaizen.simBuffers ?? []).map(b => b.id)]);
  const mudaIds = new Set(sanitized.mudaTags.map(m => m.id));

  const brokenRefs: string[] = [];
  if (raw && Array.isArray(raw.operations)) {
    for (const ro of raw.operations) {
      if (!isRecord(ro)) continue;
      if (typeof ro.defaultStationId === 'string' && ro.defaultStationId && !stationIds.has(ro.defaultStationId)) {
        brokenRefs.push(`op:${String(ro.id)}.defaultStationId=${ro.defaultStationId}`);
      }
      if (typeof ro.defaultOperatorId === 'string' && ro.defaultOperatorId && !operatorIds.has(ro.defaultOperatorId)) {
        brokenRefs.push(`op:${String(ro.id)}.defaultOperatorId=${ro.defaultOperatorId}`);
      }
    }
  }
  for (const w of sanitizeWarnings) brokenRefs.push(w);
  if (brokenRefs.length > 0) {
    issues.push({
      code: 'BROKEN_REF',
      severity: 'error',
      titleFr: 'Références cassées ou réparées',
      titleEn: 'Broken or repaired references',
      detail: `${brokenRefs.length} référence(s) (ex: ${brokenRefs[0]})`,
    });
  }

  // 4. Broken PDCA simLink.refId
  const brokenSimLinks: string[] = [];
  for (const card of sanitized.kaizen.pdca ?? []) {
    const ref = card.simLink?.refId;
    const kind = card.simLink?.kind;
    if (!ref || !kind) continue;
    let ok = false;
    if (kind === 'op_reduction' || kind === 'op_split' || kind === 'ergo' || kind === 'smed') ok = simOpIds.has(ref);
    else if (kind === 'muda_pct') ok = mudaIds.has(ref);
    else if (kind === 'muda_note') {
      const refLow = ref.toLowerCase();
      ok = mudaIds.has(ref) || sanitized.observations.some(o =>
        Object.entries(o.mudaNotes ?? {}).some(([tid, n]) => `${tid}::${n.trim()}`.toLowerCase() === refLow) ||
        (o.mudaEntries ?? []).some(me => me.note && `${me.tagId}::${me.note.trim()}`.toLowerCase() === refLow),
      );
    }
    else if (kind === 'vsm_wip') ok = simBufIds.has(ref);
    else if (kind === 'station_parallel') ok = simStationIds.has(ref);
    else if (kind === 'walking') ok = ref === 'layout-sim' || ref.includes('|') || simStationIds.has(ref) || simLocationIds.has(ref) || simOperatorIds.has(ref) || simOpIds.has(ref);
    else if (kind === 'capacity') ok = sanitized.takt.regimes.some(r => r.id === ref) || simStationIds.has(ref);
    if (!ok) brokenSimLinks.push(`${card.id}(${kind}:${ref})`);
  }
  if (brokenSimLinks.length > 0) {
    issues.push({
      code: 'BROKEN_SIMLINK',
      severity: 'warn',
      titleFr: 'Liens PDCA ↔ Simulation cassés',
      titleEn: 'Broken PDCA simLink references',
      detail: `${brokenSimLinks.length} lien(s) (ex: ${brokenSimLinks[0]})`,
    });
  }

  // 5. Invalid Basic MOST codes
  const invalidMost: string[] = [];
  for (const op of sanitized.operations) {
    if (op.mostCode && !parseBasicMost(op.mostCode).valid) {
      invalidMost.push(`${op.id}("${op.mostCode}")`);
    }
  }
  if (invalidMost.length > 0) {
    issues.push({
      code: 'INVALID_MOST',
      severity: 'error',
      titleFr: 'Code Basic MOST invalide',
      titleEn: 'Invalid Basic MOST code',
      detail: `${invalidMost.length} opération(s) (ex: ${invalidMost[0]})`,
    });
  }

  // 6. Buffer capacity overflows (wipAvg > maxCapacity)
  const overflowBufs = sanitized.buffers.filter(b => b.maxCapacity > 0 && b.wipAvg > b.maxCapacity);
  if (overflowBufs.length > 0) {
    issues.push({
      code: 'BUFFER_OVERFLOW',
      severity: 'warn',
      titleFr: 'Débordement de tampon WIP',
      titleEn: 'WIP buffer overflow',
      detail: `${overflowBufs.length} tampon(s) (ex: ${overflowBufs[0]!.name} ${overflowBufs[0]!.wipAvg}/${overflowBufs[0]!.maxCapacity})`,
    });
  }

  // 7. Takt unset check
  if (!isTaktConfigured(sanitized.takt)) {
    issues.push({
      code: 'TAKT_UNSET',
      severity: 'warn',
      titleFr: 'Takt non défini',
      titleEn: 'Takt time not set',
      detail: 'Takt = 0 s (définissez la cadence cible dans Plan d’atelier)',
    });
  }

  const hasError = issues.some(i => i.severity === 'error');
  const status: StudyHealthReport['status'] = hasError ? 'error' : issues.length > 0 ? 'warn' : 'ok';
  return { status, issues };
}
