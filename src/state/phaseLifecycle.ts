import { defaultKaizen } from '../data/defaults';
import { analyze } from '../engine/statistics';
import type {
  Operation,
  Project,
  StudyPhaseArchive,
  WipBuffer,
} from '../types/domain';

export function nextPhaseLabel(current?: string): string {
  const m = /^T(\d+)$/i.exec((current ?? 'T0').trim());
  if (!m) return 'T1';
  return `T${Number(m[1]) + 1}`;
}

export function stripHeavyArchiveFields(project: Project): Omit<Project, 'archives'> {
  const { archives: _drop, ...rest } = project;
  return {
    ...rest,
    operations: rest.operations.map(op =>
      op.sop?.snapshotDataUrl
        ? { ...op, sop: { ...op.sop, snapshotDataUrl: undefined } }
        : op,
    ),
    layout: rest.layout.backgroundImage?.dataUrl
      ? {
          ...rest.layout,
          backgroundImage: { ...rest.layout.backgroundImage, dataUrl: '' },
        }
      : rest.layout,
  };
}

export function promoteSimulationToNextPhase(
  project: Project,
  opts: { resetAllObservations?: boolean; note?: string } = {},
): Project {
  const prevPhase = project.phaseLabel?.trim() || 'T0';
  const nextPhase = nextPhaseLabel(prevPhase);
  const now = Date.now();
  const analysis = analyze(project);

  const archive: StudyPhaseArchive = {
    id: `arch-${prevPhase.toLowerCase()}-${now.toString(36)}`,
    phaseLabel: prevPhase,
    createdAt: now,
    ...(opts.note?.trim() ? { note: opts.note.trim() } : {}),
    snapshot: stripHeavyArchiveFields(project),
  };

  const k = project.kaizen;

  // 1. Merge virtual stations, operators, locations
  const stationIds = new Set(project.stations.map(s => s.id));
  const mergedStations = [
    ...project.stations,
    ...(k.simStations ?? []).filter(s => !stationIds.has(s.id)),
  ].map(s => {
    const par = k.stationParallel?.[s.id];
    const wm = k.simWorkMode?.[s.id];
    const rw = k.simReworkRatePct?.[s.id];
    return {
      ...s,
      ...(par && par >= 1 ? { parallelCount: par } : {}),
      ...(wm ? { workMode: wm } : {}),
      ...(typeof rw === 'number' ? { reworkRatePct: rw } : {}),
    };
  });
  const allStationIds = new Set(mergedStations.map(s => s.id));

  const operatorIds = new Set(project.operators.map(o => o.id));
  const mergedOperators = [
    ...project.operators,
    ...(k.simOperators ?? []).filter(o => !operatorIds.has(o.id)),
  ];
  const allOperatorIds = new Set(mergedOperators.map(o => o.id));

  const locationIds = new Set(project.locations.map(l => l.id));
  const mergedLocations = [
    ...project.locations,
    ...(k.simLocations ?? []).filter(l => !locationIds.has(l.id)),
  ];

  // 2. Materialize existing operations with sim overrides + inheritedFromPhase / resetAllObservations
  const obsCountByOp = new Map<string, number>();
  for (const o of project.observations) {
    if (!o.excluded) obsCountByOp.set(o.operationId, (obsCountByOp.get(o.operationId) ?? 0) + 1);
  }

  const nextOps: Operation[] = project.operations.map(op => {
    const movedTarget = k.moves[op.id];
    const nextOpId = movedTarget && allOperatorIds.has(movedTarget) ? movedTarget : op.defaultOperatorId;
    const nextStId = movedTarget && allStationIds.has(movedTarget) ? movedTarget : op.defaultStationId;
    const nextPreds = k.simPredecessors && op.id in k.simPredecessors ? k.simPredecessors[op.id] : op.predecessorIds;
    const nextShare = k.simRoutingShare && op.id in k.simRoutingShare ? k.simRoutingShare[op.id] : op.routingShare;
    const targetSec = k.targetTimes[op.id];
    const currentLrt = analysis.ops[op.id]?.lrt ?? 0;
    const hasObs = (obsCountByOp.get(op.id) ?? 0) > 0;
    const hasMaskOv = Boolean(k.maskedOverrides && op.id in k.maskedOverrides);
    const maskOv = hasMaskOv ? k.maskedOverrides![op.id] : undefined;
    const nextMaskFields = hasMaskOv
      ? (maskOv === null
          ? { maskedByMachineOpId: undefined, maskedByMachineOpIds: undefined, maskedFrequencyRatio: undefined, maskedEveryK: undefined }
          : {
              maskedByMachineOpId: maskOv?.machineOpId ?? maskOv?.machineOpIds?.[0],
              ...(maskOv?.machineOpIds?.length ? { maskedByMachineOpIds: [...maskOv.machineOpIds] } : {}),
              ...(typeof maskOv?.ratio === 'number' ? { maskedFrequencyRatio: maskOv.ratio } : {}),
              ...(typeof maskOv?.everyK === 'number' ? { maskedEveryK: maskOv.everyK } : {}),
            })
      : {};

    return {
      ...op,
      defaultOperatorId: nextOpId,
      defaultStationId: nextStId,
      ...(nextPreds ? { predecessorIds: [...nextPreds] } : {}),
      ...(typeof nextShare === 'number' ? { routingShare: nextShare } : {}),
      ...nextMaskFields,
      ...(opts.resetAllObservations
        ? {
            inheritedFromPhase: undefined,
            simFallbackSec: targetSec && targetSec > 0 ? targetSec : currentLrt > 0 ? currentLrt : op.simFallbackSec,
          }
        : hasObs
          ? { inheritedFromPhase: op.inheritedFromPhase || prevPhase }
          : targetSec && targetSec > 0
            ? { simFallbackSec: targetSec }
            : {}),
    };
  });

  // 3. Convert remaining simSteps into real Operations with simFallbackSec
  let maxSeq = nextOps.reduce((m, o) => Math.max(m, o.sequenceOrder), -1);
  for (const step of k.simSteps ?? []) {
    if (nextOps.some(o => o.id === step.id)) continue;
    maxSeq += 1;
    const fallbackSt = step.stationId && allStationIds.has(step.stationId)
      ? step.stationId
      : mergedStations[0]?.id;
    const fallbackOp = step.operatorId && allOperatorIds.has(step.operatorId)
      ? step.operatorId
      : mergedOperators[0]?.id;
    nextOps.push({
      id: step.id,
      sequenceOrder: maxSeq,
      name: step.name,
      code: `S${maxSeq + 1}`,
      scope: 'cyclic',
      category: step.category,
      defaultStationId: fallbackSt,
      defaultOperatorId: fallbackOp,
      batchMode: 'one_piece',
      defaultBatchSize: 1,
      defaultMudaTagIds: [],
      kaizenNote: 'Promoted from Simulation',
      simFallbackSec: step.durationSec > 0 ? step.durationSec : 1,
    });
  }

  // 4. Materialize buffers (measured + vsmBufferOverrides + vsmWipOverrides + simBuffers)
  const nextBuffers: WipBuffer[] = [];
  for (const b of project.buffers) {
    const ov = k.vsmBufferOverrides?.[b.id];
    if (ov === null) continue;
    const wipOv = k.vsmWipOverrides?.[b.id];
    nextBuffers.push({
      ...b,
      ...(ov ?? {}),
      ...(typeof wipOv === 'number' ? { wipAvg: wipOv } : {}),
    });
  }
  for (const sb of k.simBuffers ?? []) {
    if (!nextBuffers.some(b => b.id === sb.id)) nextBuffers.push({ ...sb });
  }

  // 5. Materialize FlowGroups, CONWIP, LayoutBlocks, Takt
  const nextFlowGroups = k.simFlowGroups === null
    ? []
    : k.simFlowGroups !== undefined
      ? k.simFlowGroups
      : project.flowGroups;

  const nextConwip = k.simConwipPallets === null
    ? undefined
    : k.simConwipPallets !== undefined
      ? k.simConwipPallets
      : project.conwipPallets;

  const nextBlocks = k.layoutBlocks ? k.layoutBlocks : project.layout.blocks;
  const nextTakt = typeof k.simTaktSec === 'number' && k.simTaktSec > 0
    ? { ...project.takt, mode: 'direct' as const, taktSeconds: k.simTaktSec }
    : project.takt;

  // 6. Transition enabled PDCA cards in P/D -> C (disabled so not double-counted)
  const nextPdca = (k.pdca ?? []).map(card =>
    card.enabled && (card.phase === 'P' || card.phase === 'D')
      ? { ...card, phase: 'C' as const, enabled: false }
      : card,
  );

  return {
    ...project,
    phaseLabel: nextPhase,
    archives: [...(project.archives ?? []), archive],
    stations: mergedStations,
    operators: mergedOperators,
    locations: mergedLocations,
    operations: nextOps,
    observations: opts.resetAllObservations ? [] : project.observations,
    buffers: nextBuffers,
    layout: { ...project.layout, blocks: nextBlocks },
    takt: nextTakt,
    flowGroups: nextFlowGroups,
    conwipPallets: nextConwip,
    kaizen: {
      ...defaultKaizen(),
      active: false,
      ...(nextPdca.length ? { pdca: nextPdca } : {}),
    },
    updatedAt: now,
  };
}

export function promoteSimEntityToMeasured(
  project: Project,
  kind: 'step' | 'station',
  id: string,
): Project {
  const k = project.kaizen;
  if (kind === 'station') {
    const st = (k.simStations ?? []).find(s => s.id === id);
    if (!st) return project;
    const exists = project.stations.some(s => s.id === id);
    return {
      ...project,
      stations: exists ? project.stations : [...project.stations, st],
      kaizen: {
        ...k,
        simStations: (k.simStations ?? []).filter(s => s.id !== id),
      },
      updatedAt: Date.now(),
    };
  }

  const step = (k.simSteps ?? []).find(s => s.id === id);
  if (!step) return project;

  const nextStations = [...project.stations];
  let nextSimStations = [...(k.simStations ?? [])];
  if (step.stationId && !nextStations.some(s => s.id === step.stationId)) {
    const vs = nextSimStations.find(s => s.id === step.stationId);
    if (vs) {
      nextStations.push(vs);
      nextSimStations = nextSimStations.filter(s => s.id !== step.stationId);
    }
  }

  const nextOperators = [...project.operators];
  let nextSimOperators = [...(k.simOperators ?? [])];
  if (step.operatorId && !nextOperators.some(o => o.id === step.operatorId)) {
    const vo = nextSimOperators.find(o => o.id === step.operatorId);
    if (vo) {
      nextOperators.push(vo);
      nextSimOperators = nextSimOperators.filter(o => o.id !== step.operatorId);
    }
  }

  const maxSeq = project.operations.reduce((m, o) => Math.max(m, o.sequenceOrder), -1);
  const newOp: Operation = {
    id: step.id,
    sequenceOrder: maxSeq + 1,
    name: step.name,
    code: `S${maxSeq + 2}`,
    scope: 'cyclic',
    category: step.category,
    defaultStationId: step.stationId ?? nextStations[0]?.id,
    defaultOperatorId: step.operatorId ?? nextOperators[0]?.id,
    batchMode: 'one_piece',
    defaultBatchSize: 1,
    defaultMudaTagIds: [],
    kaizenNote: 'Passé en réel depuis Simulation',
    simFallbackSec: step.durationSec > 0 ? step.durationSec : 1,
  };

  return {
    ...project,
    stations: nextStations,
    operators: nextOperators,
    operations: project.operations.some(o => o.id === newOp.id)
      ? project.operations
      : [...project.operations, newOp],
    kaizen: {
      ...k,
      simSteps: (k.simSteps ?? []).filter(s => s.id !== id),
      simStations: nextSimStations,
      simOperators: nextSimOperators,
    },
    updatedAt: Date.now(),
  };
}

export function recordObservationWithEpochHygiene(
  project: Project,
  opId: string,
): { project: Project; purgedCount: number; fromPhase?: string } {
  const op = project.operations.find(o => o.id === opId);
  if (!op?.inheritedFromPhase) {
    return { project, purgedCount: 0 };
  }
  const fromPhase = op.inheritedFromPhase;
  const purgedCount = project.observations.filter(o => o.operationId === opId).length;
  return {
    purgedCount,
    fromPhase,
    project: {
      ...project,
      observations: project.observations.filter(o => o.operationId !== opId),
      operations: project.operations.map(o =>
        o.id === opId ? { ...o, inheritedFromPhase: undefined, simFallbackSec: undefined } : o,
      ),
    },
  };
}

export function restoreArchivePhase(project: Project, archiveId: string): Project {
  const arch = (project.archives ?? []).find(a => a.id === archiveId);
  if (!arch) return project;
  return {
    ...arch.snapshot,
    archives: project.archives,
    updatedAt: Date.now(),
  };
}
