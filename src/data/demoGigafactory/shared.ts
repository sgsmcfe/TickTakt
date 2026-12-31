import type {
  Category,
  ErgoAssessment,
  LayoutBlock,
  Location,
  Observation,
  Operation,
  Operator,
  PdcaAction,
  Project,
  SimScenario,
  Station,
  VideoAsset,
  WipBuffer,
} from '../../types/domain';
import { SCHEMA_VERSION } from '../../types/domain';
import {
  BUILTIN_MUDA,
  defaultCosting,
  defaultGovernance,
  defaultKaizen,
  defaultLrt,
  defaultMethodology,
  defaultTakt,
} from '../defaults';
import { mulberry32 } from '../demoProject';

export interface GigaDemoMeta {
  variant: 'd' | 'e' | 'f' | 'g' | 'h';
  id: string;
  titleFr: string;
  titleEn: string;
  t0SummaryFr: string;
  t0SummaryEn: string;
  simSummaryFr: string;
  simSummaryEn: string;
}

export const YOKOTEN_GROUPS = {
  SMED_ZERO_POINT: 'yoko-giga-smed-zero-point',
  WS_MILKRUN: 'yoko-giga-ws-milkrun',
  CONWIP_SUPERVISION: 'yoko-giga-conwip-supervision',
  POKA_TORQUE_VISION: 'yoko-giga-poka-torque-vision',
} as const;

export function makeGigaSopSvg(title: string, subtitle: string, accent: string, highlight: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270">
    <rect width="480" height="270" fill="#F4F1EA"/>
    <rect x="12" y="12" width="456" height="246" rx="6" fill="#FFFFFF" stroke="#C2B9A9" stroke-width="1.5"/>
    <rect x="12" y="12" width="456" height="34" rx="6" fill="${accent}" fill-opacity="0.12"/>
    <text x="24" y="34" font-family="Inter,system-ui,sans-serif" font-size="13" font-weight="700" fill="#141311">${title}</text>
    <text x="454" y="34" text-anchor="end" font-family="monospace" font-size="11" fill="#555047">${subtitle}</text>
    <rect x="30" y="148" width="248" height="80" rx="4" fill="#EFECE4" stroke="#8C8375" stroke-width="1.5"/>
    <rect x="58" y="102" width="192" height="46" rx="4" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="2"/>
    <circle cx="92" cy="125" r="10" fill="#FFFFFF" stroke="${accent}" stroke-width="2"/>
    <circle cx="216" cy="125" r="10" fill="#FFFFFF" stroke="${accent}" stroke-width="2"/>
    <line x1="102" y1="125" x2="206" y2="125" stroke="${accent}" stroke-width="2" stroke-dasharray="4 3"/>
    <text x="154" y="192" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="600" fill="#3A3630">${highlight}</text>
    <path d="M 328 226 C 328 174 344 152 374 152 C 404 152 420 174 420 226" fill="#D9D2C4" stroke="#7A7265" stroke-width="1.5"/>
    <g>
      <rect x="350" y="84" width="16" height="16" fill="#A69F92"/><rect x="366" y="84" width="16" height="16" fill="#8E877B"/><rect x="382" y="84" width="16" height="16" fill="#B5AEA2"/>
      <rect x="350" y="100" width="16" height="16" fill="#8C8579"/><rect x="366" y="100" width="16" height="16" fill="#BDB6AA"/><rect x="382" y="100" width="16" height="16" fill="#9A9387"/>
      <rect x="350" y="116" width="16" height="16" fill="#B2ABA0"/><rect x="366" y="116" width="16" height="16" fill="#857E72"/><rect x="382" y="116" width="16" height="16" fill="#A39C90"/>
      <rect x="350" y="84" width="48" height="48" fill="none" stroke="${accent}" stroke-width="1.2" stroke-dasharray="3 2"/>
    </g>
    <text x="374" y="146" text-anchor="middle" font-family="monospace" font-size="10" font-weight="700" fill="${accent}">PRIVACY BLUR 14x14</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export interface OpSpec {
  id: string;
  name: string;
  category: Category;
  stationId?: string;
  operatorId?: string;
  locationId?: string;
  durSec: number;
  scope?: 'cyclic' | 'off_cycle';
  batchMode?: Operation['batchMode'];
  batchSize?: number;
  piecesInterval?: number;
  timeIntervalSec?: number;
  originStationId?: string;
  smedType?: 'internal' | 'external';
  smedCrewIndex?: number;
  maskedByMachineOpId?: string;
  maskedFrequencyRatio?: number;
  maskedEveryK?: number;
  predecessorIds?: string[];
  sameProcessAsOpId?: string;
  routingShare?: number;
  fixedStation?: boolean;
  mostCode?: string;
  ergo?: ErgoAssessment;
  sop?: Operation['sop'];
  kaizenNote?: string;
  mudaTagIds?: string[];
  mudaNote?: string;
  mudaShare?: number;
  spikeCycle?: number;
  spikeExtraSec?: number;
}

export function buildOperationsFromSpecs(specs: OpSpec[]): Operation[] {
  let cycIdx = 0;
  let offIdx = 0;
  let smedIdx = 0;
  return specs.map((sp, i) => {
    const scope = sp.scope ?? 'cyclic';
    const isSmed = Boolean(sp.smedType);
    const code = isSmed
      ? `SM${++smedIdx}`
      : scope === 'off_cycle'
        ? `OFF${++offIdx}`
        : `E${++cycIdx}`;
    const op: Operation = {
      id: sp.id,
      sequenceOrder: i + 1,
      name: sp.name,
      code,
      scope,
      category: sp.category,
      defaultStationId: sp.stationId,
      defaultOperatorId: sp.operatorId,
      defaultLocationId: sp.locationId,
      batchMode: sp.batchMode ?? (scope === 'off_cycle' ? 'periodic' : 'one_piece'),
      defaultBatchSize: sp.batchSize ?? 1,
      defaultMudaTagIds: sp.mudaTagIds ?? [],
      kaizenNote: sp.kaizenNote ?? '',
    };
    if (scope === 'off_cycle') {
      op.frequencyConfig = {
        mode: isSmed ? 'per_changeover' : (sp.piecesInterval ? 'every_x_pieces' : 'per_time_interval'),
        piecesInterval: sp.piecesInterval ?? (isSmed ? 200 : 40),
        timeIntervalSec: sp.timeIntervalSec ?? 28800,
        ...(sp.originStationId ? { originStationId: sp.originStationId } : {}),
      };
    }
    if (sp.smedType) op.smedType = sp.smedType;
    if (sp.smedCrewIndex) op.smedCrewIndex = sp.smedCrewIndex;
    if (sp.maskedByMachineOpId) op.maskedByMachineOpId = sp.maskedByMachineOpId;
    if (sp.maskedFrequencyRatio !== undefined) op.maskedFrequencyRatio = sp.maskedFrequencyRatio;
    if (sp.maskedEveryK !== undefined) op.maskedEveryK = sp.maskedEveryK;
    if (sp.predecessorIds?.length) op.predecessorIds = sp.predecessorIds;
    if (sp.sameProcessAsOpId) op.sameProcessAsOpId = sp.sameProcessAsOpId;
    if (sp.routingShare !== undefined) op.routingShare = sp.routingShare;
    if (sp.fixedStation) op.fixedStation = true;
    if (sp.mostCode) op.mostCode = sp.mostCode;
    if (sp.ergo) op.ergo = sp.ergo;
    if (sp.sop) op.sop = sp.sop;
    return op;
  });
}

/**
 * Partition cyclic operations in sequence order into balanced sc-op-1..N keys
 * so Shojinka staffing scenarios display evenly distributed operator bars.
 */
export function buildBalancedScenarioMoves(specs: OpSpec[], operatorCount: number): Record<string, string> {
  const n = Math.max(1, Math.floor(operatorCount));
  const cyclic = specs.filter(s => (s.scope ?? 'cyclic') === 'cyclic');
  const weights = cyclic.map(s => (s.batchMode === 'batch' && (s.batchSize ?? 1) > 1 ? s.durSec / (s.batchSize ?? 1) : s.durSec));
  const total = weights.reduce((a, b) => a + b, 0);
  const target = total / n;
  const moves: Record<string, string> = {};
  let bucket = 1;
  let acc = 0;
  for (let i = 0; i < cyclic.length; i++) {
    const sp = cyclic[i]!;
    const w = weights[i]!;
    if (bucket < n && acc > 0 && acc + w * 0.5 > target) {
      bucket++;
      acc = 0;
    }
    moves[sp.id] = `sc-op-${bucket}`;
    acc += w;
  }
  return moves;
}

export function generateDeterministicObservations(
  prefix: string,
  mainVideoId: string,
  smedVideoId: string,
  specs: OpSpec[],
  seed: number,
  cycles = 10,
): { observations: Observation[]; nextTakeSeq: number } {
  const rnd = mulberry32(seed);
  const observations: Observation[] = [];
  let seq = 1;
  const cyclicSpecs = specs.filter(s => (s.scope ?? 'cyclic') === 'cyclic');
  const periodicSpecs = specs.filter(s => s.scope === 'off_cycle' && !s.smedType);
  const smedSpecs = specs.filter(s => Boolean(s.smedType));

  const opCursor = new Map<string, number>();

  for (let k = 0; k < cycles; k++) {
    const cycleMachineWindow = new Map<string, { startSec: number; endSec: number }>();
    const maskedOpCursor = new Map<string, number>();
    for (const sp of cyclicSpecs) {
      const jitter = sp.category === 'MACHINE' ? (rnd() - 0.5) * 0.01 : (rnd() - 0.5) * 0.06;
      const spike = sp.spikeCycle === k ? (sp.spikeExtraSec ?? 0) : 0;
      const dur = Math.max(0.8, +(sp.durSec * (1 + jitter) + spike).toFixed(2));
      const opId = sp.operatorId ?? 'op1';
      let startSec: number;
      let endSec: number;
      if (sp.maskedByMachineOpId && cycleMachineWindow.has(sp.maskedByMachineOpId)) {
        const m = cycleMachineWindow.get(sp.maskedByMachineOpId)!;
        const mKey = `${sp.maskedByMachineOpId}::${opId}`;
        const prevMaskedEnd = maskedOpCursor.get(mKey);
        const rawStart = prevMaskedEnd !== undefined ? prevMaskedEnd : m.startSec + 0.5;
        startSec = +Math.max(m.startSec, Math.min(Math.max(m.startSec, m.endSec - 0.5), rawStart)).toFixed(2);
        endSec = +(startSec + dur).toFixed(2);
        maskedOpCursor.set(mKey, endSec + 0.3);
        if (endSec + 0.3 > (opCursor.get(opId) ?? 2)) {
          opCursor.set(opId, endSec + 0.3);
        }
      } else {
        startSec = +(opCursor.get(opId) ?? 2).toFixed(2);
        endSec = +(startSec + dur).toFixed(2);
        opCursor.set(opId, endSec + 0.3);
        if (sp.category === 'MACHINE') {
          cycleMachineWindow.set(sp.id, { startSec, endSec });
        }
      }
      const tagIds = sp.mudaTagIds ? [...sp.mudaTagIds] : [];
      const mudaNotes: Record<string, string> = {};
      const mudaDurations: Record<string, number> = {};
      const mudaEntries: Observation['mudaEntries'] = [];
      if (tagIds.length > 0 && sp.mudaNote) {
        const primaryTag = tagIds[0]!;
        mudaNotes[primaryTag] = sp.mudaNote;
        const mudaSec = +(dur * (sp.mudaShare ?? 0.45)).toFixed(2);
        mudaDurations[primaryTag] = mudaSec;
        mudaEntries.push({
          id: `${prefix}-me-${seq}`,
          tagId: primaryTag,
          note: sp.mudaNote,
          durationSec: mudaSec,
        });
      }
      observations.push({
        id: `${prefix}-obs-${seq}`,
        videoId: mainVideoId,
        operationId: sp.id,
        stationId: sp.stationId,
        locationId: sp.locationId,
        operatorId: opId,
        startSec,
        endSec,
        batchMode: sp.batchMode ?? 'one_piece',
        batchSize: sp.batchSize ?? 1,
        mudaTagIds: tagIds,
        ...(Object.keys(mudaNotes).length ? { mudaNotes } : {}),
        ...(Object.keys(mudaDurations).length ? { mudaDurations } : {}),
        ...(mudaEntries.length ? { mudaEntries } : {}),
        kaizenNote: sp.kaizenNote ?? '',
        excluded: false,
        cycleIndex: k,
        takeSeq: seq,
        takeCode: `${prefix.toUpperCase()}-T${String(seq).padStart(4, '0')}`,
      });
      seq++;
    }
  }

  // Periodic off-cycle observations (2 takes each, placed after all cyclic observations to avoid overlaps)
  let pt = Math.max(20, ...observations.map(o => o.endSec)) + 10;
  for (const sp of periodicSpecs) {
    for (let k = 0; k < 2; k++) {
      const dur = Math.max(2, +(sp.durSec * (1 + (rnd() - 0.5) * 0.08)).toFixed(2));
      const startSec = +pt.toFixed(2);
      const endSec = +(startSec + dur).toFixed(2);
      const tagIds = sp.mudaTagIds ? [...sp.mudaTagIds] : [];
      observations.push({
        id: `${prefix}-obs-${seq}`,
        videoId: mainVideoId,
        operationId: sp.id,
        stationId: sp.originStationId ?? sp.stationId,
        locationId: sp.locationId,
        operatorId: sp.operatorId ?? 'op1',
        startSec,
        endSec,
        batchMode: 'periodic',
        batchSize: sp.batchSize ?? 1,
        mudaTagIds: tagIds,
        ...(tagIds.length && sp.mudaNote ? { mudaNotes: { [tagIds[0]!]: sp.mudaNote } } : {}),
        kaizenNote: sp.kaizenNote ?? '',
        excluded: false,
        cycleIndex: k,
        takeSeq: seq,
        takeCode: `${prefix.toUpperCase()}-T${String(seq).padStart(4, '0')}`,
      });
      seq++;
      pt = endSec + 4;
    }
  }

  // SMED live changeover observations (2 sequential changeovers, zero overlap)
  let st = 5;
  for (let k = 0; k < 2; k++) {
    for (const sp of smedSpecs) {
      const dur = Math.max(2, +(sp.durSec * (1 + (rnd() - 0.5) * 0.07)).toFixed(2));
      const startSec = +st.toFixed(2);
      const endSec = +(startSec + dur).toFixed(2);
      observations.push({
        id: `${prefix}-obs-${seq}`,
        videoId: smedVideoId,
        operationId: sp.id,
        stationId: sp.stationId ?? sp.originStationId,
        locationId: sp.locationId,
        operatorId: sp.operatorId ?? 'op1',
        startSec,
        endSec,
        batchMode: 'periodic',
        batchSize: 1,
        mudaTagIds: sp.mudaTagIds ?? [],
        kaizenNote: sp.kaizenNote ?? '',
        excluded: false,
        cycleIndex: k,
        takeSeq: seq,
        takeCode: `${prefix.toUpperCase()}-T${String(seq).padStart(4, '0')}`,
      });
      seq++;
      st = endSec + 0.5;
    }
    st += 20;
  }

  return { observations, nextTakeSeq: seq };
}

export function mkBlock(
  id: string,
  type: LayoutBlock['type'],
  refId: string | undefined,
  label: string,
  x: number,
  y: number,
  width: number,
  height: number,
  accessSide: LayoutBlock['accessSide'],
  color: string,
  capacity?: number,
): LayoutBlock {
  return {
    id,
    type,
    ...(refId ? { refId } : {}),
    label,
    x,
    y,
    width,
    height,
    accessSide,
    color,
    ...(capacity !== undefined ? { capacity } : {}),
  };
}

export function mkGigaBaseProject(params: {
  id: string;
  name: string;
  description: string;
  taktSeconds: number;
  customerDemand: number;
  stations: Station[];
  operators: Operator[];
  locations: Location[];
  operations: Operation[];
  observations: Observation[];
  buffers: WipBuffer[];
  videos: VideoAsset[];
  layoutBlocks: LayoutBlock[];
  nextTakeSeq: number;
  flowGroups?: Project['flowGroups'];
  conwipPallets?: number;
  variants?: Project['variants'];
  kaizen: Project['kaizen'];
}): Project {
  const baseKaizen = defaultKaizen();
  const mergedKaizen: Project['kaizen'] = { ...baseKaizen, ...params.kaizen };
  if (!mergedKaizen.simScenarios || mergedKaizen.simScenarios.length === 0) {
    const quickWinReductions: Record<string, number> = {};
    for (const [k, v] of Object.entries(mergedKaizen.reductionPct ?? {})) {
      quickWinReductions[k] = Math.round(v * 0.5);
    }
    const lowCapexPdcaIds = (mergedKaizen.pdca ?? [])
      .filter(c => (c.capexCost ?? 0) <= 10000)
      .map(c => c.id);
    const allPdcaIds = (mergedKaizen.pdca ?? []).map(c => c.id);
    const scenA: SimScenario = {
      id: `${params.id}-sc-quickwin`,
      name: 'Scénario A · Quick-Win (Bas CapEx)',
      description: 'Topologie T0 conservée + élimination Mudas prioritaires & gains SMED/ergo sans investissement lourd.',
      mudaReductionPct: { ...(mergedKaizen.mudaReductionPct ?? {}) },
      reductionPct: quickWinReductions,
      maskedOverrides: mergedKaizen.maskedOverrides ? { ...mergedKaizen.maskedOverrides } : undefined,
      simFlowGroups: params.flowGroups ? params.flowGroups.map(g => ({ ...g, branches: g.branches.map(b => ({ ...b, stationIds: [...b.stationIds] })) })) : null,
      simConwipPallets: params.conwipPallets ?? null,
      enabledPdcaIds: lowCapexPdcaIds.length > 0 ? lowCapexPdcaIds : allPdcaIds.slice(0, 2),
    };
    const scenB: SimScenario = {
      id: `${params.id}-sc-target`,
      name: 'Scénario B · Cible 15/15 (Topologie & Flux)',
      description: 'Migration complète de topologie (flux, CONWIP, doublements/Bi-Face, rééquilibrage et portefeuille PDCA complet).',
      moves: { ...(mergedKaizen.moves ?? {}) },
      virtualBars: (mergedKaizen.virtualBars ?? []).map(v => ({ ...v })),
      eliminateMuda: mergedKaizen.eliminateMuda,
      eliminateVariation: mergedKaizen.eliminateVariation,
      targetTimes: { ...(mergedKaizen.targetTimes ?? {}) },
      reductionPct: { ...(mergedKaizen.reductionPct ?? {}) },
      mudaReductionPct: { ...(mergedKaizen.mudaReductionPct ?? {}) },
      splits: { ...(mergedKaizen.splits ?? {}) },
      stationParallel: { ...(mergedKaizen.stationParallel ?? {}) },
      maskedOverrides: mergedKaizen.maskedOverrides ? { ...mergedKaizen.maskedOverrides } : undefined,
      vsmWipOverrides: { ...(mergedKaizen.vsmWipOverrides ?? {}) },
      vsmBufferOverrides: { ...(mergedKaizen.vsmBufferOverrides ?? {}) },
      simPredecessors: mergedKaizen.simPredecessors ? { ...mergedKaizen.simPredecessors } : undefined,
      simTaktSec: mergedKaizen.simTaktSec,
      simWorkMode: mergedKaizen.simWorkMode ? { ...mergedKaizen.simWorkMode } : undefined,
      simReworkRatePct: mergedKaizen.simReworkRatePct ? { ...mergedKaizen.simReworkRatePct } : undefined,
      simRoutingShare: mergedKaizen.simRoutingShare ? { ...mergedKaizen.simRoutingShare } : undefined,
      simFlowGroups: mergedKaizen.simFlowGroups !== undefined ? mergedKaizen.simFlowGroups : undefined,
      simConwipPallets: mergedKaizen.simConwipPallets,
      enabledPdcaIds: allPdcaIds,
    };
    mergedKaizen.simScenarios = [scenA, scenB];
    mergedKaizen.activeSimScenarioId = scenB.id;
  }
  const maxEndByVideo = new Map<string, number>();
  for (const obs of params.observations) {
    maxEndByVideo.set(obs.videoId, Math.max(maxEndByVideo.get(obs.videoId) ?? 0, obs.endSec));
  }
  const sizedVideos = params.videos.map(v => ({
    ...v,
    durationSec: Math.max(v.durationSec, Math.ceil((maxEndByVideo.get(v.id) ?? 0) + 20)),
  }));
  const alignedDemand = Math.max(1, Math.round(27000 / Math.max(1, params.taktSeconds)));
  const alignedTaktSec = +(27000 / alignedDemand).toFixed(2);
  return {
    id: params.id,
    name: params.name,
    description: params.description,
    schemaVersion: SCHEMA_VERSION,
    videos: sizedVideos,
    stations: params.stations,
    locations: params.locations,
    operators: params.operators,
    operations: params.operations,
    observations: params.observations,
    buffers: params.buffers,
    mudaTags: BUILTIN_MUDA.map(m => ({ ...m })),
    layout: {
      unitSystem: 'metric_25cm',
      gridCols: 64,
      gridRows: 40,
      blocks: params.layoutBlocks,
    },
    takt: {
      ...defaultTakt(),
      mode: 'calculated',
      taktSeconds: alignedTaktSec,
      shiftGrossMin: 480,
      plannedBreaksMin: 30,
      oeePct: 88,
      demandPeriod: 'shift',
      customerDemand: alignedDemand,
    },
    lrt: defaultLrt(),
    methodology: {
      ...defaultMethodology(),
      confidenceLevelPct: 95,
      targetPrecisionPct: 5,
      desExcludeWaitingMuda: true,
    },
    governance: {
      ...defaultGovernance(),
      status: 'reviewed',
      version: '1.0',
      author: 'Gigafactory IE Team',
      reviewer: 'Plant Lean Director',
      effectiveDate: '2026-12-30',
    },
    costing: {
      ...defaultCosting(),
      currency: 'EUR',
      laborRatePerHour: 38,
      machineDowntimeRatePerHour: 145,
      changeoversPerWeek: 10,
    },
    ...(params.variants ? { variants: params.variants } : {}),
    timeUnit: 'sec',
    kaizen: mergedKaizen,
    nextTakeSeq: params.nextTakeSeq,
    updatedAt: Date.now(),
    ...(params.flowGroups ? { flowGroups: params.flowGroups } : {}),
    ...(params.conwipPallets !== undefined ? { conwipPallets: params.conwipPallets } : {}),
    phaseLabel: 'T0',
  };
}

export function mkPdca(partial: Partial<PdcaAction> & Pick<PdcaAction, 'id' | 'title' | 'phase' | 'operationIds' | 'reductionMode' | 'reductionValue'>): PdcaAction {
  return {
    source: 'yamazumi',
    owner: 'Atelier IE',
    dueDate: '2027-02-15',
    enabled: true,
    note: '',
    ...partial,
  };
}
