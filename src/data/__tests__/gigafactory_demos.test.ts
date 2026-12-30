import { describe, expect, it } from 'vitest';
import {
  buildDemoGigaD,
  buildDemoGigaE,
  buildDemoGigaF,
  buildDemoGigaG,
  buildDemoGigaH,
} from '../demoProject';
import { sanitizeProject } from '../../engine/sanitizer';
import { runAllEngines } from '../../engine/__tests__/robustness.test';
import { computeWelchHomogeneity, resolveEffectiveTopology } from '../../engine/topology';
import { simulateLineDes } from '../../engine/desSimulator';
import { comparePdcaPortfolios } from '../../engine/studyDiff';

const DEMOS = [
  { key: 'D', build: buildDemoGigaD },
  { key: 'E', build: buildDemoGigaE },
  { key: 'F', build: buildDemoGigaF },
  { key: 'G', build: buildDemoGigaG },
  { key: 'H', build: buildDemoGigaH },
] as const;

describe('Gigafactory Multi-Topology Demos (D-H)', () => {
  it.each(DEMOS)('Demo $key satisfies scale, structure, sanitizer, and engine invariants in T0 and Simulation', ({ build }) => {
    const p = build();

    // Scale invariants
    expect(p.operations.length).toBeGreaterThanOrEqual(50);
    expect(p.stations.length).toBeGreaterThanOrEqual(10);
    expect(p.buffers.length).toBeGreaterThanOrEqual(4);
    expect(p.operators.length).toBeGreaterThanOrEqual(7);
    expect(p.phaseLabel).toBe('T0');
    expect(p.kaizen.active).toBe(true);

    // Operation mix invariants
    const cyclic = p.operations.filter(o => o.scope === 'cyclic');
    const machineOps = cyclic.filter(o => o.category === 'MACHINE');
    const maskedOps = cyclic.filter(o => Boolean(o.maskedByMachineOpId));
    const offCycle = p.operations.filter(o => o.scope === 'off_cycle' && !o.smedType);
    const smed = p.operations.filter(o => Boolean(o.smedType));

    expect(machineOps.length).toBeGreaterThanOrEqual(5);
    expect(maskedOps.length).toBeGreaterThanOrEqual(3);
    expect(offCycle.length).toBeGreaterThanOrEqual(6);
    expect(smed.length).toBeGreaterThanOrEqual(8);

    // N=10 observations per cyclic operation
    for (const op of cyclic) {
      const obs = p.observations.filter(o => o.operationId === op.id && !o.excluded);
      expect(obs.length).toBeGreaterThanOrEqual(10);
    }

    // Round-trip sanitizer with 0 warnings
    const { project: sanitized, warnings } = sanitizeProject(JSON.parse(JSON.stringify(p)));
    expect(warnings).toEqual([]);
    expect(sanitized).not.toBeNull();

    // All pure engines finite in T0 Measured and Simulation
    const pT0 = { ...p, kaizen: { ...p.kaizen, active: false } };
    const { nums: numsT0 } = runAllEngines(pT0);
    const { nums: numsSim } = runAllEngines(p);
    expect(numsT0.every(Number.isFinite)).toBe(true);
    expect(numsSim.every(Number.isFinite)).toBe(true);

    // Topology resolution & improvement in Simulation
    const topoT0 = resolveEffectiveTopology(p, false);
    const topoSim = resolveEffectiveTopology(p, true);
    expect(topoT0.hasNonTrivialTopology).toBe(true);
    expect(topoSim.hasNonTrivialTopology).toBe(true);
    expect(topoSim.effectiveBottleneckSec).toBeLessThan(topoT0.effectiveBottleneckSec);

    // DES Lite: no gridlock, bootstrap eligible, Simulation throughput > T0 throughput
    const desT0 = simulateLineDes(pT0, { horizonPieces: 40, warmupPieces: 10 });
    const desSim = simulateLineDes(p, { horizonPieces: 40, warmupPieces: 10 });
    expect(desT0.gridlockDetected).toBe(false);
    expect(desSim.gridlockDetected).toBe(false);
    expect(desT0.bootstrapEligible).toBe(true);
    expect(desSim.bootstrapEligible).toBe(true);
    expect(desSim.throughputPerHour).toBeGreaterThan(desT0.throughputPerHour);
  });

  it('Demo E detects Welch twin-branch drift and Demo G carries 3 Mixed-Model variants + rework', () => {
    const e = buildDemoGigaE();
    const welch = computeWelchHomogeneity(e);
    expect(welch.length).toBeGreaterThanOrEqual(1);
    expect(welch.some(g => g.driftDetected)).toBe(true);

    const g = buildDemoGigaG();
    expect(g.variants?.length).toBe(3);
    expect(g.stations.some(s => (s.reworkRatePct ?? 0) > 0)).toBe(true);
  });

  it('Yokoten PDCA consolidation across Demo D and Demo G deduplicates shared CapEx', () => {
    const d = buildDemoGigaD();
    const g = buildDemoGigaG();
    const consolidated = comparePdcaPortfolios(d, g);
    expect(consolidated.commonCount).toBeGreaterThanOrEqual(3);
    expect(consolidated.capexSavedBySharing).toBeGreaterThan(0);
  });
});
