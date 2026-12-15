import type { Project, WipBuffer } from '../types/domain';
import { EPS, safe } from './timeFormat';

export function normBufferWip(b: WipBuffer): { min: number; avg: number; max: number } {
  const min = Math.max(0, safe(b.wipMin));
  const max = Math.max(min, safe(b.wipMax));
  const avg = Math.min(max, Math.max(min, safe(b.wipAvg)));
  return { min, avg, max };
}

export interface EffectiveBufferEntry {
  buffer: WipBuffer;
  baseline?: WipBuffer;
  isSimAdded: boolean;
  isSimModified: boolean;
  isSimRemoved: boolean;
  effectiveWipAvg: number;
}

/**
 * Resolve effective WIP buffers for either Measured baseline (`future = false`)
 * or Kaizen Simulation (`future = true`).
 * Simulation overlays (`vsmBufferOverrides`, `vsmWipOverrides`, PDCA `vsmEffect`, `simBuffers`)
 * never mutate `project.buffers`.
 */
export function resolveEffectiveBuffers(project: Project, future: boolean): EffectiveBufferEntry[] {
  if (!future) {
    return project.buffers.map(b => {
      const n = normBufferWip(b);
      return {
        buffer: b,
        baseline: b,
        isSimAdded: false,
        isSimModified: false,
        isSimRemoved: false,
        effectiveWipAvg: n.avg,
      };
    });
  }

  const bufOv = project.kaizen.vsmBufferOverrides ?? {};
  const wipOv = project.kaizen.vsmWipOverrides ?? {};
  const enabledVsmPdca = (project.kaizen.pdca ?? []).filter(a => a.enabled && a.vsmEffect);
  const out: EffectiveBufferEntry[] = [];

  for (const b of project.buffers) {
    const rawPatch = bufOv[b.id];
    if (b.id in bufOv && rawPatch === null) {
      out.push({
        buffer: { ...b, wipMin: 0, wipAvg: 0, wipMax: 0 },
        baseline: b,
        isSimAdded: false,
        isSimModified: true,
        isSimRemoved: true,
        effectiveWipAvg: 0,
      });
      continue;
    }

    const patch = rawPatch && typeof rawPatch === 'object' ? rawPatch : undefined;
    const merged: WipBuffer = { ...b, ...(patch ?? {}), id: b.id };
    if (patch && 'afterOperationId' in patch && (patch.afterOperationId ?? '') !== (b.afterOperationId ?? '')) {
      if (!('fromStationId' in patch)) merged.fromStationId = undefined;
      if (!('toStationId' in patch)) merged.toStationId = undefined;
    }
    merged.wipMin = Math.max(0, safe(merged.wipMin));
    merged.wipMax = Math.max(merged.wipMin, safe(merged.wipMax));
    merged.maxCapacity = Math.max(0, safe(merged.maxCapacity));
    merged.transferBatchSize = Math.max(1, Math.round(safe(merged.transferBatchSize, 1)));

    let effAvg: number;
    if (patch?.wipAvg !== undefined) {
      effAvg = Math.max(0, safe(patch.wipAvg, normBufferWip(merged).avg));
      if (patch.wipMin === undefined && merged.wipMin > effAvg) merged.wipMin = effAvg;
      if (patch.wipMax === undefined && merged.wipMax < effAvg) merged.wipMax = effAvg;
    } else if (b.id in wipOv) {
      effAvg = Math.max(0, safe(wipOv[b.id], normBufferWip(merged).avg));
      if (merged.wipMin > effAvg) merged.wipMin = effAvg;
      if (merged.wipMax < effAvg) merged.wipMax = effAvg;
    } else {
      effAvg = normBufferWip(merged).avg;
      for (const act of enabledVsmPdca) {
        if (act.vsmEffect?.bufferId === b.id) {
          effAvg = Math.min(effAvg, Math.max(0, safe(act.vsmEffect.targetWipAvg, effAvg)));
        }
      }
      if (merged.wipMin > effAvg) merged.wipMin = effAvg;
    }

    const baseNorm = normBufferWip(b);
    const isSimModified =
      Math.abs(effAvg - baseNorm.avg) > EPS ||
      merged.name !== b.name ||
      (merged.afterOperationId ?? '') !== (b.afterOperationId ?? '') ||
      (merged.fromStationId ?? '') !== (b.fromStationId ?? '') ||
      (merged.toStationId ?? '') !== (b.toStationId ?? '') ||
      Math.abs(merged.wipMin - baseNorm.min) > EPS ||
      Math.abs(merged.wipMax - Math.max(baseNorm.min, safe(b.wipMax))) > EPS ||
      Math.abs(merged.maxCapacity - Math.max(0, safe(b.maxCapacity))) > EPS ||
      merged.transferBatchSize !== Math.max(1, Math.round(safe(b.transferBatchSize, 1))) ||
      merged.note !== b.note;

    out.push({
      buffer: { ...merged, wipAvg: effAvg },
      baseline: b,
      isSimAdded: false,
      isSimModified,
      isSimRemoved: false,
      effectiveWipAvg: effAvg,
    });
  }

  for (const sb of project.kaizen.simBuffers ?? []) {
    const n = normBufferWip(sb);
    let effAvg = n.avg;
    for (const act of enabledVsmPdca) {
      if (act.vsmEffect?.bufferId === sb.id) {
        effAvg = Math.min(effAvg, Math.max(0, safe(act.vsmEffect.targetWipAvg, effAvg)));
      }
    }
    out.push({
      buffer: { ...sb, wipMin: Math.min(n.min, effAvg), wipAvg: effAvg, wipMax: Math.max(n.max, effAvg) },
      baseline: undefined,
      isSimAdded: true,
      isSimModified: false,
      isSimRemoved: false,
      effectiveWipAvg: effAvg,
    });
  }

  return out;
}
