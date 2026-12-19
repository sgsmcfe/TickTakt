import { describe, it, expect } from 'vitest';
import { computeYamazumi } from '../yamazumi';
import { standardGantt } from '../gantt';
import { impliedDemandForPeriod } from '../capacity';
import { compareStudies } from '../studyDiff';
import { sanitizeProject } from '../sanitizer';
import { analyze } from '../statistics';
import { proj, op, obs } from './helpers';

describe('Multi-module overhaul invariants', () => {
  it('yamazumi preserves MACHINE segment sequenceOrder and ignores variants when variantMode="off"', () => {
    const p = proj();
    p.stations = [{ id: 's1', name: 'S1', code: 'S1', color: '#0ea5e9', order: 1 }];
    p.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '#10b981', role: 'line' }];
    p.operations = [
      op('m1', 1, { name: 'Load', category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('mc', 2, { name: 'Cycle', category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('m2', 3, { name: 'Unload', category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'mc' }),
    ];
    p.observations = [
      obs('ob1', 'm1', 'o1', 0, 5), obs('ob2', 'm1', 'o1', 10, 15),
      obs('ob3', 'mc', 'o1', 20, 40), obs('ob4', 'mc', 'o1', 50, 70),
      obs('ob5', 'm2', 'o1', 80, 86), obs('ob6', 'm2', 'o1', 90, 96),
    ];
    p.variants = [{ id: 'v1', code: 'V1', name: 'Heavy', mixPct: 100, opMultipliers: { m1: 2 } }];
    const a = analyze(p);
    const yOff = computeYamazumi(p, { view: 'station', metric: 'lrt', includeOffCycle: false, showMachine: true, variantMode: 'off' }, a);
    const bar = yOff.bars[0]!;
    const nonMaskedIds = bar.segments.filter(s => !s.masked && s.category !== 'OFFCYCLE').map(s => s.operationId);
    expect(nonMaskedIds.slice(0, 2)).toEqual(['m1', 'mc']);
    expect(bar.va).toBeCloseTo(5, 5); // m1 NOT multiplied by variant 2x

    const yVar = computeYamazumi(p, { view: 'station', metric: 'lrt', includeOffCycle: false, showMachine: true, variantMode: 'weighted' }, a);
    expect(yVar.bars[0]!.va).toBeCloseTo(10, 5);
  });

  it('standardGantt operator lane never overlaps two non-machine (manual/masked) operations', () => {
    const p = proj();
    p.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '#10b981', role: 'line' }];
    p.operations = [
      op('mc', 1, { name: 'Machine', category: 'MACHINE', defaultOperatorId: 'o1' }),
      op('a', 2, { name: 'Masked A', category: 'VA', defaultOperatorId: 'o1', maskedByMachineOpId: 'mc' }),
      op('b', 3, { name: 'Masked B', category: 'VA', defaultOperatorId: 'o1', maskedByMachineOpId: 'mc' }),
      op('c', 4, { name: 'Seq C', category: 'VA', defaultOperatorId: 'o1' }),
    ];
    p.observations = [
      obs('1', 'mc', 'o1', 0, 20), obs('2', 'mc', 'o1', 30, 50),
      obs('3', 'a', 'o1', 0, 6), obs('4', 'a', 'o1', 30, 36),
      obs('5', 'b', 'o1', 6, 14), obs('6', 'b', 'o1', 36, 44),
      obs('7', 'c', 'o1', 14, 19), obs('8', 'c', 'o1', 44, 49),
    ];
    const sw = standardGantt(p, 'operator', analyze(p));
    const manual = sw.lanes[0]!.items.filter(i => !i.machine).sort((x, y) => x.start - y.start);
    expect(manual.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < manual.length; i++) {
      expect(manual[i]!.start).toBeGreaterThanOrEqual(manual[i - 1]!.end - 1e-6);
    }
  });

  it('impliedDemandForPeriod updates inversely with direct Takt time', () => {
    const p = proj();
    const base = { ...p.takt, mode: 'direct' as const, shiftGrossMin: 480, plannedBreaksMin: 30, demandPeriod: 'shift' as const };
    const d30 = impliedDemandForPeriod(base, 30);
    const d15 = impliedDemandForPeriod(base, 15);
    expect(d30).toBeCloseTo(900, 1);
    expect(d15).toBeCloseTo(1800, 1);
  });

  it('compareStudies respects baseFuture and targetFuture for Simulation-vs-Simulation diff', () => {
    const p1 = proj({ name: 'Sim A' });
    p1.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '', role: 'line' }];
    p1.operations = [op('a', 1, { category: 'MUDA', defaultOperatorId: 'o1' })];
    p1.observations = [obs('1', 'a', 'o1', 0, 10), obs('2', 'a', 'o1', 10, 20)];
    p1.kaizen = { ...p1.kaizen, active: true, reductionPct: { a: 20 } };

    const p2 = JSON.parse(JSON.stringify(p1)) as typeof p1;
    p2.name = 'Sim B';
    p2.kaizen = { ...p2.kaizen, active: true, reductionPct: { a: 50 } };

    const diff = compareStudies(p1, p2, { baseFuture: true, targetFuture: true });
    expect(diff.totalBaseSec).toBeCloseTo(8, 5);
    expect(diff.totalTargetSec).toBeCloseTo(5, 5);
    expect(diff.totalDeltaSec).toBeCloseTo(-3, 5);
  });

  it('sanitizer idempotently cleans kaizen.simStations, simLocations, and simOperators', () => {
    const p = proj();
    p.kaizen = {
      ...p.kaizen,
      active: true,
      simStations: [{ id: 'ss1', name: 'Sim Cell', code: 'SC1', color: '#0ea5e9', order: 1 }],
      simLocations: [{ id: 'sl1', name: 'Sim Rack', code: 'SR1', kind: 'rack', isOffProcess: false, color: '#0ea5e9' }],
      simOperators: [{ id: 'so1', name: 'Sim Op', code: 'SO1', color: '#10b981', role: 'support' }],
    };
    const r = sanitizeProject(JSON.parse(JSON.stringify(p)));
    expect(r.project).not.toBeNull();
    expect(r.project!.kaizen.simStations).toHaveLength(1);
    expect(r.project!.kaizen.simLocations).toHaveLength(1);
    expect(r.project!.kaizen.simOperators).toHaveLength(1);
  });
});
