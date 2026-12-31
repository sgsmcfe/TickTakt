import { describe, expect, it } from 'vitest';
import { upcastProjectSchema } from '../schemaUpcaster';
import { sanitizeProject } from '../sanitizer';
import { analyze } from '../statistics';
import { computeTakt } from '../capacity';
import { resolveEffectiveTopology } from '../topology';
import { computeVsm } from '../vsm';
import {
  buildDemoEDrive,
  buildDemoProject,
  buildDemoProjectB,
  buildDemoGigaD,
  buildDemoGigaE,
  buildDemoGigaF,
  buildDemoGigaG,
  buildDemoGigaH,
} from '../../data/demoProject';
import type { Project } from '../../types/domain';

describe('upcastProjectSchema (V1 -> V2 -> V3)', () => {
  it('chains V1 -> V2 -> V3 without mutating input and is idempotent on V3', () => {
    const raw = { id: 'p1', name: 'Test', schemaVersion: 1, observations: [{ id: 'o1', startSec: 0, endSec: 5 }] };
    const snap = JSON.stringify(raw);
    const res = upcastProjectSchema(raw, 3);
    expect(JSON.stringify(raw)).toBe(snap);
    expect(res.stepsApplied).toEqual(['V1->V2', 'V2->V3']);
    expect(res.data.schemaVersion).toBe(3);
    expect(res.warnings).toEqual([]);

    const idem = upcastProjectSchema(res.data, 3);
    expect(idem.stepsApplied).toEqual([]);
    expect(idem.data.schemaVersion).toBe(3);
  });

  it('normalizes missing or v0 schemaVersion and warns on newer schemas', () => {
    const v0 = upcastProjectSchema({ id: 'p0', schemaVersion: 0 }, 2);
    expect(v0.stepsApplied).toEqual(['V1->V2']);
    expect(v0.data.schemaVersion).toBe(2);

    const v99 = upcastProjectSchema({ id: 'p99', schemaVersion: 99 }, 1);
    expect(v99.stepsApplied).toEqual([]);
    expect(v99.warnings[0]).toMatch(/v99/);
  });

  it('migrates all 8 built-in demos V1 -> V3 with 0 KPI drift', () => {
    const builders = [
      buildDemoEDrive,
      buildDemoProject,
      buildDemoProjectB,
      buildDemoGigaD,
      buildDemoGigaE,
      buildDemoGigaF,
      buildDemoGigaG,
      buildDemoGigaH,
    ];
    for (const build of builders) {
      const base = build();
      const baseAn = analyze(base);
      const takt0 = computeTakt(base.takt).taktSec;
      const bn0 = resolveEffectiveTopology(base, false, baseAn).effectiveBottleneckSec;
      const lead0 = computeVsm(base, 'takt', baseAn, { future: false }).leadSec;

      const raw = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
      const up = upcastProjectSchema(raw, 3);
      expect(up.stepsApplied).toEqual(['V1->V2', 'V2->V3']);
      expect(up.warnings).toEqual([]);
      expect(up.data.schemaVersion).toBe(3);

      const { project, warnings } = sanitizeProject(raw);
      expect(warnings).toEqual([]);
      expect(project).not.toBeNull();
      const p: Project = project!;
      const an = analyze(p);
      expect(computeTakt(p.takt).taktSec).toBeCloseTo(takt0, 4);
      expect(resolveEffectiveTopology(p, false, an).effectiveBottleneckSec).toBeCloseTo(bn0, 4);
      expect(computeVsm(p, 'takt', an, { future: false }).leadSec).toBeCloseTo(lead0, 4);
    }
  });
});
