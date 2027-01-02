import { describe, it, expect } from 'vitest';
import { computeYamazumi, computeOpKaizen, resolveOpMasking, balanceSequence, generateStaffingScenarios, evaluateScenario, addWaterSpider, moveOperation, autoBalanceRpw, OFF_STATION, UNASSIGNED } from '../yamazumi';
import { checkPrecedenceViolations } from '../pert';
import { buildDemoProject } from '../../data/demoProject';
import { obs, op, proj } from './helpers';
import { observedGantt, standardGantt, packRows, mergedBusy } from '../gantt';
import { analyze, getDeclaredMudaPresets } from '../statistics';
import { sanitizeProject } from '../sanitizer';
import { resolveEffectiveTopology, resolveStationParallelMachines } from '../topology';
import { simulateLineDes } from '../desSimulator';

const small = () => {
  const p = proj();
  p.takt.taktSeconds = 25;
  p.stations = [{ id: 's1', name: 'S1', code: '', color: '', order: 1 }, { id: 's2', name: 'S2', code: '', color: '', order: 2 }];
  p.operators = [{ id: 'o1', name: 'O1', code: '', color: '', role: 'line' }, { id: 'o2', name: 'O2', code: '', color: '', role: 'line' }];
  p.operations = [
    op('va', 1, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1' }), op('mud', 2, { category: 'MUDA', defaultOperatorId: 'o1', defaultStationId: 's1' }),
    op('mach', 3, { category: 'MACHINE', defaultOperatorId: 'o2', defaultStationId: 's2' }), op('nn', 4, { category: 'NNVA', defaultOperatorId: 'o2', defaultStationId: 's2' }),
    op('off', 5, { scope: 'off_cycle', category: 'NNVA', defaultOperatorId: 'o2', frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 10, timeIntervalSec: 1, manualDurationSec: 50 } }),
  ];
  const mk = (id: string, opId: string, who: string, st: string, d: number, k: number) => [obs(`${id}a`, opId, who, k * 100, k * 100 + d, { stationId: st }), obs(`${id}b`, opId, who, k * 100 + 50, k * 100 + 50 + d, { stationId: st })];
  p.observations = [...mk('va', 'va', 'o1', 's1', 10, 0), ...mk('mud', 'mud', 'o1', 's1', 3, 0), ...mk('mach', 'mach', 'o2', 's2', 12, 0), ...mk('nn', 'nn', 'o2', 's2', 5, 0)];
  return p;
};
const sum = (x: number[]) => x.reduce((s, v) => s + v, 0);

describe('Yamazumi', () => {
  it('stacks categories by operator; machine excluded by default; off-cycle toggle', () => {
    const p = small();
    const r = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true });
    const o1 = r.bars.find(b => b.key === 'o1')!, o2 = r.bars.find(b => b.key === 'o2')!;
    expect(o1.va).toBe(10); expect(o1.muda).toBe(3); expect(o1.total).toBe(13);
    expect(o2.machine).toBe(0); expect(o2.nnva).toBe(5); expect(o2.offCycle).toBeCloseTo(5, 9); expect(o2.total).toBeCloseTo(10, 9);
    const noOff = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false });
    expect(noOff.bars.find(b => b.key === 'o2')!.total).toBe(5);
    const withMachine = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, showMachine: true });
    expect(withMachine.bars.find(b => b.key === 'o2')!.machine).toBe(12);
  });
  it('station view includes machine by default and puts off-cycle in the support column', () => {
    const r = computeYamazumi(small(), { view: 'station', metric: 'lrt', includeOffCycle: true });
    expect(r.bars.find(b => b.key === 's2')!.machine).toBe(12);
    const off = r.bars.find(b => b.key === OFF_STATION)!; expect(off.kind).toBe('support'); expect(off.offCycle).toBeCloseTo(5, 9);
    expect(r.bars[r.bars.length - 1]!.key).toBe(OFF_STATION);
    expect(r.kpis.bottleneckKey).toBe('s2'); // support column never the bottleneck
  });
  it('metric modes: lrt_var adds hatched variation, mean/max use stats', () => {
    const p = small(); p.observations.push(obs('vax', 'va', 'o1', 900, 916, { stationId: 's1' }));
    const lrtVar = computeYamazumi(p, { view: 'operator', metric: 'lrt_var', includeOffCycle: false }).bars.find(b => b.key === 'o1')!;
    expect(lrtVar.variation).toBeGreaterThan(0); expect(lrtVar.va).toBe(10);
    expect(computeYamazumi(p, { view: 'operator', metric: 'max', includeOffCycle: false }).bars.find(b => b.key === 'o1')!.va).toBe(16);
    expect(computeYamazumi(p, { view: 'operator', metric: 'mean', includeOffCycle: false }).bars.find(b => b.key === 'o1')!.va).toBeCloseTo((10 + 10 + 16) / 3, 9);
  });
  it('KPIs: bottleneck, LBE bounds, headcount rounding, VA %', () => {
    const k = computeYamazumi(small(), { view: 'operator', metric: 'lrt', includeOffCycle: false }).kpis;
    expect(k.bottleneckSec).toBe(13); expect(k.lbePct).toBeCloseTo(((13 + 5) / (2 * 13)) * 100, 9);
    expect(k.headcountRaw).toBeCloseTo(18 / 25, 9); expect(k.headcount).toBe(1);
    expect(k.vaPct).toBeCloseTo((10 / (10 + 3 + 5)) * 100, 9);
    const exact = small(); exact.takt.taktSeconds = 18; // 18/18 = 1.0000 must not become 2
    expect(computeYamazumi(exact, { view: 'operator', metric: 'lrt', includeOffCycle: false }).kpis.headcount).toBe(1);
  });
  it('Kaizen future state: moves conserve total work; water spider offloads off-cycle', () => {
    const p = small();
    const cur = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true });
    p.kaizen = moveOperation(p.kaizen, 'mud', 'o2');
    const moved = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, future: true });
    expect(sum(moved.bars.map(b => b.total))).toBeCloseTo(sum(cur.bars.map(b => b.total)), 9);
    expect(moved.bars.find(b => b.key === 'o1')!.muda).toBe(0);
    p.kaizen = addWaterSpider(p, 'operator');
    const ws = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, future: true });
    const spider = ws.bars.find(b => b.kind === 'virtual')!; expect(spider.offCycle).toBeCloseTo(5, 9);
    expect(ws.bars.find(b => b.key === 'o2')!.offCycle).toBe(0);
    expect(computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true }).bars.find(b => b.kind === 'virtual')).toBeUndefined(); // current state untouched
  });
  it('Kaizen: eliminate Muda, target times and variation removal', () => {
    const p = small(); p.kaizen = { ...p.kaizen, active: true, eliminateMuda: true, targetTimes: { va: 8 } };
    const r = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false, future: true }).bars.find(b => b.key === 'o1')!;
    expect(r.muda).toBe(0); expect(r.va).toBe(8);
  });
  it('unassigned operations are shown only when they carry load', () => {
    const p = small(); p.operations.push(op('orph', 9, { category: 'VA' }));
    p.observations.push(obs('or1', 'orph', '', 0, 5), obs('or2', 'orph', '', 10, 15));
    expect(computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false }).bars.some(b => b.key === UNASSIGNED)).toBe(true);
    expect(computeYamazumi(small(), { view: 'operator', metric: 'lrt', includeOffCycle: false }).bars.some(b => b.key === UNASSIGNED)).toBe(false);
  });
  it('empty project and zero takt yield zeros', () => {
    const r = computeYamazumi(proj(), { view: 'operator', metric: 'lrt', includeOffCycle: true });
    expect(r.bars).toEqual([]); expect(r.kpis.lbePct).toBe(0); expect(r.kpis.headcount).toBe(0);
    const p = small(); p.takt.taktSeconds = 0;
    expect(computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true }).kpis.headcount).toBe(0);
  });
  it('demo project: Operator 2 is the bottleneck above takt', () => {
    const d = buildDemoProject();
    const r = computeYamazumi(d, { view: 'operator', metric: 'lrt', includeOffCycle: true });
    expect(r.kpis.bottleneckKey).toBe('op2'); expect(r.kpis.bottleneckSec).toBeGreaterThan(25);
  });
  it('kaizen simulation: % reduction, interactive PDCA (sec & %), and 2-operator split preserve totals and reduce bottleneck', () => {
    const p = small();
    // small(): o1 has va (10s) + mud (3s) = 13s; o2 has nn (6s) + off (5s) = 11s
    p.kaizen = {
      active: true, moves: {}, virtualBars: [], eliminateMuda: false, eliminateVariation: false, targetTimes: {},
      reductionPct: { nn: 50 }, // nn: 6s -> 3s
      pdca: [
        { id: 'p1', title: 'Shadow board', phase: 'P', owner: 'Alex', dueDate: '2026-12-20', operationIds: ['va'], reductionMode: 'sec', reductionValue: 2, enabled: true, note: '' },
        { id: 'p2', title: 'Disabled action', phase: 'D', owner: '', dueDate: '', operationIds: ['va'], reductionMode: 'pct', reductionValue: 50, enabled: false, note: '' },
      ],
      splits: { va: { targetBar: 'o2', secondPct: 25 } }, // va becomes 8s: 6s on o1 + 2s on o2
    };
    const a = analyze(p);
    const vaPrev = computeOpKaizen(p, p.operations.find(o => o.id === 'va')!, 'lrt', a, true);
    expect(vaPrev.beforeSec).toBeCloseTo(10, 6);
    expect(vaPrev.pdcaGainSec).toBeCloseTo(2, 6);
    expect(vaPrev.afterSec).toBeCloseTo(8, 6);
    const nnPrev = computeOpKaizen(p, p.operations.find(o => o.id === 'nn')!, 'lrt', a, true);
    expect(nnPrev.nvaSec).toBeCloseTo(5, 6);
    expect(nnPrev.afterSec).toBeCloseTo(2.5, 6);

    const fut = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, future: true }, a);
    const o1 = fut.bars.find(b => b.key === 'o1')!;
    const o2 = fut.bars.find(b => b.key === 'o2')!;
    expect(o1.total).toBeCloseTo(6 + 3, 6); // 75% of 8s va + 3s mud = 9s
    expect(o2.total).toBeCloseTo(2.5 + 5 + 2, 6); // 2.5s nn + 5s off + 25% of 8s va = 9.5s
  });
  it('balanceSequence finds exact optimal contiguous partition (beats greedy) and generateStaffingScenarios scales 1..4 ops monotonically', () => {
    // Classic DP test: [10, 20, 30, 40] into 2 buckets -> optimal is [10,20,30]=60 & [40]=40 (max=60), NOT [10,20]=30 & [30,40]=70
    const b = balanceSequence([10, 20, 30, 40], 2);
    expect(b).toEqual([0, 0, 0, 1]);

    const d = buildDemoProject();
    const scs = generateStaffingScenarios(d, 4, { metric: 'lrt', includeOffCycle: true });
    expect(scs.map(s => s.operatorCount)).toEqual([1, 2, 3, 4]);
    const evals = scs.map(sc => evaluateScenario(d, sc, { metric: 'lrt', includeOffCycle: true }));
    // Bottleneck decreases monotonically and weekly net capacity increases monotonically as operators go 1 -> 4
    for (let i = 1; i < evals.length; i++) {
      expect(evals[i]!.yam.kpis.bottleneckSec).toBeLessThanOrEqual(evals[i - 1]!.yam.kpis.bottleneckSec + 1e-6);
      expect(evals[i]!.weeklyNet).toBeGreaterThanOrEqual(evals[i - 1]!.weeklyNet - 1e-6);
    }
    expect(evals[0]!.yam.bars.length).toBe(1);
    expect(evals[3]!.yam.bars.length).toBe(4);
  });
  it('Muda-only % reduction leaves pure VA untouched and only reduces variation/NVA; masked op & parallel station x2 propagate', () => {
    const p = small();
    // Add variation on VA op (10, 10, 14 => LRT=10, meanExcess=4/3) and complete 3rd cycle for remaining ops
    p.observations.push(
      obs('v3', 'va', 'o1', 40, 54, { stationId: 's1', mudaTagIds: ['muda-motion'] }),
      obs('m3', 'mud', 'o1', 54, 57, { stationId: 's1' }),
      obs('mc3', 'mach', 'o2', 57, 69, { stationId: 's2' }),
      obs('nn3', 'nn', 'o2', 69, 74, { stationId: 's2' }),
    );
    // Mark 'nn' (5s on s2) as masked during 'mach' (12s on s2)
    p.operations.find(o => o.id === 'nn')!.maskedByMachineOpId = 'mach';
    p.kaizen = {
      active: true, moves: {}, virtualBars: [], eliminateMuda: false, eliminateVariation: false, targetTimes: {},
      reductionPct: { va: 50, nn: 50 },
      stationParallel: { s1: 2 },
    };
    const a = analyze(p);
    // For VA with metric 'lrt_var': base VA (10s) stays 10s, variation (4/3) halved to 2/3
    const vaPrev = computeOpKaizen(p, p.operations.find(o => o.id === 'va')!, 'lrt_var', a, true);
    expect(vaPrev.afterBase).toBeCloseTo(10, 6);
    expect(vaPrev.afterVariation).toBeCloseTo((4 / 3) * 0.5, 6);

    // Station view: s1 is x2 parallel => (10 + 3) / 2 = 6.5s; s2 has mach=12s and masked nn=2.5s => total s2 stays 12s!
    const stYam = computeYamazumi(p, { view: 'station', metric: 'lrt', includeOffCycle: false, showMachine: true, future: true }, a);
    const s1 = stYam.bars.find(b => b.key === 's1')!;
    const s2 = stYam.bars.find(b => b.key === 's2')!;
    expect(s1.label).toContain('×2');
    expect(s1.total).toBeCloseTo(6.5, 6);
    expect(s2.total).toBeCloseTo(12, 6);
  });

  it('resolveOpMasking supports periodic 1/K masking and simulation-only maskedOverrides without mutating baseline', () => {
    const p = small();
    const nn = p.operations.find(o => o.id === 'nn')!;
    // Simulation override: nn masked 1/2 behind mach without editing baseline operation
    p.kaizen.active = true;
    p.kaizen.maskedOverrides = { nn: { machineOpId: 'mach', everyK: 2, ratio: 0.5 } };
    expect(resolveOpMasking(p, nn, false)).toBeUndefined();
    expect(resolveOpMasking(p, nn, true)).toMatchObject({ machineOpId: 'mach', ratio: 0.5, everyK: 2 });

    const stCur = computeYamazumi(p, { view: 'station', metric: 'lrt', includeOffCycle: false, showMachine: true, future: false });
    const stFut = computeYamazumi(p, { view: 'station', metric: 'lrt', includeOffCycle: false, showMachine: true, future: true });
    expect(stCur.bars.find(b => b.key === 's2')!.total).toBeCloseTo(17, 6); // 12 + 5
    expect(stFut.bars.find(b => b.key === 's2')!.total).toBeCloseTo(14.5, 6); // 12 + 2.5 seq (2.5 masked)
  });

  it('steady-state 2nd-piece masking: ops 1-3 (before machine 5) and 6 (after machine 5) share machine window with wait & overflow in station and operator views', () => {
    const mkPair = (id: string, opId: string, who: string, st: string, d: number, k: number) => [
      obs(`${id}a`, opId, who, k * 100, k * 100 + d, { stationId: st }),
      obs(`${id}b`, opId, who, k * 100 + 50, k * 100 + 50 + d, { stationId: st }),
    ];
    const mkSteady = (machineSec: number) => {
      const p = proj();
      p.operators = [{ id: 'o1', name: 'OP1', code: '', color: '#2563eb', role: 'line' }, { id: 'o2', name: 'OP2', code: '', color: '#16a34a', role: 'line' }];
      p.stations = [{ id: 's1', name: 'S1', code: '', color: '', order: 0 }, { id: 's2', name: 'S2', code: '', color: '', order: 1 }];
      p.operations = [
        op('op1', 1, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1', maskedByMachineOpId: 'op5' }),
        op('op2', 2, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1', maskedByMachineOpId: 'op5' }),
        op('op3', 3, { category: 'NNVA', defaultOperatorId: 'o1', defaultStationId: 's1', maskedByMachineOpId: 'op5' }),
        op('op4', 4, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1' }),
        op('op5', 5, { category: 'MACHINE', defaultOperatorId: 'o1', defaultStationId: 's1' }),
        op('op6', 6, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1', maskedByMachineOpId: 'op5' }),
        // OP2 has an unmasked machine + manual op -> should stay unchanged in default operator view
        op('other_m', 7, { category: 'MACHINE', defaultOperatorId: 'o2', defaultStationId: 's2' }),
        op('other_v', 8, { category: 'VA', defaultOperatorId: 'o2', defaultStationId: 's2' }),
      ];
      p.observations = [
        ...mkPair('op1', 'op1', 'o1', 's1', 10, 0),
        ...mkPair('op2', 'op2', 'o1', 's1', 8, 1),
        ...mkPair('op3', 'op3', 'o1', 's1', 6, 2),
        ...mkPair('op4', 'op4', 'o1', 's1', 15, 3),
        ...mkPair('op5', 'op5', 'o1', 's1', machineSec, 4),
        ...mkPair('op6', 'op6', 'o1', 's1', 10, 5),
        ...mkPair('other_m', 'other_m', 'o2', 's2', 20, 6),
        ...mkPair('other_v', 'other_v', 'o2', 's2', 12, 7),
      ];
      return p;
    };

    // Case A: Machine 5 (40s) > sum(1+2+3+6 = 34s) => 6s Attente machine, total = 15 + 40 = 55s
    const pLong = mkSteady(40);
    for (const view of ['station', 'operator'] as const) {
      const r = computeYamazumi(pLong, { view, metric: 'lrt', includeOffCycle: false });
      const b1 = r.bars.find(b => b.key === (view === 'station' ? 's1' : 'o1'))!;
      expect(b1.total).toBeCloseTo(55, 6);
      expect(b1.machine).toBeCloseTo(40, 6);
      expect(b1.maskedManual).toBeCloseTo(34, 6);
      expect(b1.machineWait).toBeCloseTo(6, 6);
      expect(b1.manual).toBeCloseTo(49, 6); // 15 unmasked + 34 masked
      const mSeg = b1.segments.find(s => s.operationId === 'op5' && !s.masked)!;
      expect(mSeg.maskedChildren?.map(c => c.operationId)).toEqual(['op1', 'op2', 'op3', 'op6']);
      expect(mSeg.machineWaitSec).toBeCloseTo(6, 6);
      if (view === 'operator') {
        const b2 = r.bars.find(b => b.key === 'o2')!;
        expect(b2.machine).toBe(0);
        expect(b2.total).toBeCloseTo(12, 6);
      }
    }

    // Case B: Machine 5 (28s) < sum(1+2+3+6 = 34s) => 0s wait, 6s of op6 stacked above machine 5, total = 15 + 34 = 49s
    const pShort = mkSteady(28);
    const rShort = computeYamazumi(pShort, { view: 'operator', metric: 'lrt', includeOffCycle: false });
    const bShort = rShort.bars.find(b => b.key === 'o1')!;
    expect(bShort.total).toBeCloseTo(49, 6);
    expect(bShort.machine).toBeCloseTo(28, 6);
    expect(bShort.maskedManual).toBeCloseTo(28, 6);
    expect(bShort.machineWait).toBeCloseTo(0, 6);
    const nonMasked = bShort.segments.filter(s => !s.masked);
    expect(nonMasked.map(s => s.operationId)).toEqual(['op4', 'op5', 'op6']);
    expect(nonMasked[1]!.maskedChildren?.map(c => [c.operationId, c.sec])).toEqual([['op1', 10], ['op2', 8], ['op3', 6], ['op6', 4]]);
    expect(nonMasked[2]!.sec).toBeCloseTo(6, 6);
  });

  it('computes Mixed-Model Yamazumi (weighted, peak, min-max bounds, single variant)', () => {
    const p = small();
    p.variants = [
      { id: 'v1', name: 'Standard', code: 'STD', mixPct: 60, opMultipliers: { va: 1 } },
      { id: 'v2', name: 'Heavy', code: 'HVY', mixPct: 40, opMultipliers: { va: 2, mud: 0 } },
    ];
    // Weighted: va = 10*(0.6*1 + 0.4*2) = 14s, mud = 3*(0.6*1 + 0.4*0) = 1.8s -> o1 = 15.8s
    const w = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false, variantMode: 'weighted' });
    const o1w = w.bars.find(b => b.key === 'o1')!;
    expect(o1w.total).toBeCloseTo(15.8, 6);
    expect(o1w.variantMinTotal).toBeCloseTo(13, 6);
    expect(o1w.variantMaxTotal).toBeCloseTo(20, 6);
    expect(o1w.peakVariantCode).toBe('HVY');

    // Peak: max across variants for each op -> va=20s, mud=3s -> o1 = 23s
    const pk = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false, variantMode: 'peak' });
    expect(pk.bars.find(b => b.key === 'o1')!.total).toBeCloseTo(23, 6);

    // Individual variant v2: va=20s, mud=0s -> o1 = 20s
    const v2 = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false, variantMode: 'v2' });
    expect(v2.bars.find(b => b.key === 'o1')!.total).toBeCloseTo(20, 6);
  });

  it('autoBalanceRpw respects PERT precedence order and fixedStation monuments', () => {
    const p = proj();
    p.takt.taktSeconds = 20;
    p.operators = [
      { id: 'o1', name: 'O1', code: 'O1', color: '', role: 'line' },
      { id: 'o2', name: 'O2', code: 'O2', color: '', role: 'line' },
    ];
    p.stations = [
      { id: 's1', name: 'S1', code: 'S1', color: '', order: 1 },
      { id: 's2', name: 'S2', code: 'S2', color: '', order: 2 },
    ];
    p.operations = [
      op('a', 1, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('b', 2, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1', predecessorIds: ['a'] }),
      op('mon', 3, { category: 'MACHINE', defaultOperatorId: 'o2', defaultStationId: 's2', fixedStation: true, predecessorIds: ['b'] }),
      op('c', 4, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1', predecessorIds: ['mon'] }),
    ];
    const mk = (id: string, who: string, st: string, d: number) => [obs(`${id}1`, id, who, 0, d, { stationId: st }), obs(`${id}2`, id, who, 50, 50 + d, { stationId: st })];
    p.observations = [
      ...mk('a', 'o1', 's1', 8),
      ...mk('b', 'o1', 's1', 8),
      ...mk('mon', 'o2', 's2', 6),
      ...mk('c', 'o1', 's1', 7),
    ];

    const moves = autoBalanceRpw(p, { view: 'operator', metric: 'lrt', targetTaktSec: 20, includeOffCycle: false, showMachine: true });
    // Fixed monument MUST remain anchored on o2
    expect(moves['mon']).toBe('o2');
    // Predecessors may be on o1 or o2, successor 'c' after 'mon' on o2 MUST NOT move backward before o2
    expect(moves['c']).toBe('o2');
    const violations = checkPrecedenceViolations(p, moves, { o1: 0, o2: 1 }, k => k);
    expect(violations).toEqual([]);
  });

  it('autoBalanceRpw preserves Water Spider (ws-*) and virtual bar off-cycle delegations', () => {
    const p = small();
    p.operations.push(
      op('off2', 6, { scope: 'off_cycle', category: 'NNVA', defaultOperatorId: 'o1', frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 10, timeIntervalSec: 1, manualDurationSec: 30 } }),
    );
    p.kaizen.virtualBars = [{ id: 'ws-1', name: 'Water Spider 1' }];
    p.kaizen.moves = { off: 'ws-1' };

    const moves = autoBalanceRpw(p, { view: 'operator', metric: 'lrt', targetTaktSec: 25, includeOffCycle: true, showMachine: true });
    expect(moves['off']).toBe('ws-1');
    expect(['o1', 'o2']).toContain(moves['off2']);
  });

  it('autoBalanceRpw assigns work to virtual operators in kaizen.simOperators and kaizen.virtualBars (vb-*)', () => {
    const p = small();
    p.kaizen.simOperators = [{ id: 'vop-3', code: 'VOP3', name: 'New operator 3 (future)', role: 'line', color: '#7aa2f7' }];
    p.kaizen.virtualBars = [{ id: 'vb-4', name: 'New operator 4 (future)' }, { id: 'ws-1', name: 'Water Spider' }];
    const moves = autoBalanceRpw(p, { view: 'operator', metric: 'lrt', targetTaktSec: 4, includeOffCycle: false, showMachine: true });
    expect(Object.values(moves)).toContain('vop-3');
    expect(Object.values(moves)).toContain('vb-4');
    expect(Object.values(moves)).not.toContain('ws-1');
  });
});

describe('Gantt', () => {
  it('packRows places overlapping items on separate rows and reuses freed rows', () => {
    const items = [{ start: 0, end: 10, row: 0 }, { start: 5, end: 12, row: 0 }, { start: 10, end: 14, row: 0 }, { start: 12, end: 20, row: 0 }];
    expect(packRows(items)).toBe(2);
    expect(items[0]!.row).toBe(0); expect(items[1]!.row).toBe(1); expect(items[2]!.row).toBe(0); expect(items[3]!.row).toBe(1);
    expect(packRows([])).toBe(0);
  });
  it('mergedBusy merges overlaps', () => { expect(mergedBusy([[0, 5], [3, 8], [10, 12]])).toBe(10); expect(mergedBusy([])).toBe(0); });
  it('observed gantt: lanes by operator / station / combined, idle gaps, off-station lane', () => {
    const p = small(); p.observations.push(obs('ns', 'off', 'o2', 300, 310));
    const byOp = observedGantt(p, { group: 'operator' });
    expect(byOp.map(l => l.key).sort()).toEqual(['o1', 'o2']);
    const o1 = byOp.find(l => l.key === 'o1')!; expect(o1.busySec + o1.idleSec).toBeCloseTo(o1.spanEnd - o1.spanStart, 9);
    const bySt = observedGantt(p, { group: 'station' }); expect(bySt.some(l => l.key === OFF_STATION)).toBe(true);
    expect(observedGantt(p, { group: 'combined' }).length).toBeGreaterThanOrEqual(3);
  });
  it('observed gantt supports __all multi-video stitching, operation grouping with untimed lanes, and maskedOnce busy exclusion', () => {
    const p = small();
    p.videos = [
      { id: 'v1', name: 'Vid 1', durationSec: 20, fileName: 'v1.mp4', isSyntheticDemo: true },
      { id: 'v2', name: 'Vid 2', durationSec: 15, fileName: 'v2.mp4', isSyntheticDemo: true },
    ];
    p.observations = [
      obs('m1', 'va', 'o1', 0, 10, { videoId: 'v1', maskedOnce: true, kaizenNote: 'Waiting bolt', mudaTagIds: ['muda-motion'], mudaDurations: { 'muda-motion': 2 } }),
      obs('m2', 'mud', 'o1', 2, 6, { videoId: 'v2', kaizenNote: 'Waiting bolt', mudaTagIds: ['muda-motion'], mudaDurations: { 'muda-motion': 2 } }),
    ];
    const stitched = observedGantt(p, { videoId: '__all', group: 'operation', includeEmpty: true });
    expect(stitched.find(l => l.key === 'nn')?.untimed).toBe(true);
    expect(stitched.find(l => l.key === 'mud')!.items[0]!.start).toBeCloseTo(27, 6); // 20 + 5 gap + 2
    const opLanes = observedGantt(p, { videoId: 'v1', group: 'operator' });
    expect(opLanes.find(l => l.key === 'o1')!.busySec).toBe(0); // maskedOnce excluded from operator busy total

    const presets = getDeclaredMudaPresets(p);
    expect(presets).toHaveLength(1);
    expect(presets[0]!.count).toBe(2);
    expect(presets[0]!.note).toBe('Waiting bolt');
  });
  it('simultaneous operations of one operator are stacked in sub-rows', () => {
    const p = small(); p.observations = [obs('a', 'va', 'o1', 0, 10), obs('b', 'mud', 'o1', 5, 12), obs('c', 'nn', 'o1', 6, 9)];
    const lane = observedGantt(p, { group: 'operator' })[0]!; expect(lane.rows).toBe(3);
  });
  it('filters by video and time window; ignores excluded/invalid', () => {
    const p = small(); p.observations = [obs('a', 'va', 'o1', 0, 10), obs('b', 'va', 'o1', 50, 60, { videoId: 'v2' }), obs('c', 'va', 'o1', 70, 80, { excluded: true }), obs('d', 'va', 'o1', 90, 80)];
    expect(observedGantt(p, { group: 'operator', videoId: 'v1' })[0]!.items.length).toBe(1);
    expect(observedGantt(p, { group: 'operator', from: 40 })[0]!.items.map(i => i.id)).toEqual(['b']);
  });
  it('standard cycle: sequential manual work, machine masked in parallel when linked, off-cycle reported separately', () => {
    const pSeq = small();
    const s = standardGantt(pSeq, 'operator');
    const o2 = s.lanes.find(l => l.key === 'o2')!;
    const mach = o2.items.find(i => i.machine)!; const nn = o2.items.find(i => !i.machine)!;
    expect(mach.start).toBe(0); expect(mach.end).toBe(12); expect(nn.start).toBe(12); expect(nn.end).toBe(17);
    expect(o2.offCycleSec).toBeCloseTo(5, 9);
    const o1 = s.lanes.find(l => l.key === 'o1')!; expect(o1.totalSec).toBe(13);
    expect(s.taktSec).toBe(25); expect(s.maxSec).toBe(17);
    const st = standardGantt(pSeq, 'station'); expect(st.lanes.length).toBe(3); expect(st.lanes.find(l => l.key === OFF_STATION)!.offCycleSec).toBeCloseTo(5, 9);

    // When nn is explicitly masked by mach, it runs in parallel inside [0..12]
    const pMasked = small();
    pMasked.operations.find(o => o.id === 'nn')!.maskedByMachineOpId = 'mach';
    const sm = standardGantt(pMasked, 'operator');
    const o2m = sm.lanes.find(l => l.key === 'o2')!;
    const nnm = o2m.items.find(i => !i.machine)!;
    expect(nnm.masked).toBe(true); expect(nnm.start).toBe(0); expect(nnm.end).toBe(5);
    expect(sm.maxSec).toBe(13);
  });
  it('standard gantt on empty project', () => { expect(standardGantt(proj(), 'operator')).toMatchObject({ lanes: [], maxSec: 0 }); });
  it('analysis passthrough: demo has 2 unexplained spikes', () => { expect(analyze(buildDemoProject()).unexplainedCount).toBe(2); });

  it('Yamazumi keeps 1-piece flow cyclic ops un-divided by default, and divides when amortizeByStudyPieces=true', () => {
    const p = proj();
    p.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '', role: 'line' }];
    p.stations = [{ id: 's1', name: 'S1', code: '', color: '', order: 1 }];
    p.operations = [
      op('main', 1, { category: 'VA', defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('rare', 2, { category: 'NNVA', defaultOperatorId: 'o1', defaultStationId: 's1' }),
    ];
    p.observations = [
      ...Array.from({ length: 10 }, (_, i) => obs(`m${i}`, 'main', 'o1', i * 10, i * 10 + 10, { stationId: 's1', videoId: 'v1' })),
      obs('r1', 'rare', 'o1', 100, 120, { stationId: 's1', videoId: 'v1' }),
      obs('r2', 'rare', 'o1', 120, 140, { stationId: 's1', videoId: 'v1' }),
    ];

    const yDefault = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false });
    expect(yDefault.bars.find(b => b.key === 'o1')!.nnva).toBeCloseTo(20.0, 6);

    const pAmort = { ...p, methodology: { ...p.methodology!, amortizeByStudyPieces: true } };
    for (const metric of ['lrt', 'mean', 'max'] as const) {
      const y = computeYamazumi(pAmort, { view: 'operator', metric, includeOffCycle: false });
      const o1 = y.bars.find(b => b.key === 'o1')!;
      expect(o1.va).toBeCloseTo(10.0, 6);
      expect(o1.nnva).toBeCloseTo(4.0, 6);
      expect(o1.total).toBeCloseTo(14.0, 6);
    }
  });

  it('addWaterSpider reuses support operator, skips SMED per_changeover ops, and makeConsonantCode keeps ST2 token', async () => {
    const { makeConsonantCode } = await import('../../state/actions');
    expect(makeConsonantCode('ST2 Inverter', 'ST', [])).toBe('ST2');
    expect(makeConsonantCode('St 5 Ship', 'ST', [])).toBe('ST5S');

    const p = small();
    p.operators.push({ id: 'sup1', name: 'Support WS', code: 'WS', color: '#0f766e', role: 'support' });
    p.operations.push(op('smed1', 6, { scope: 'off_cycle', defaultOperatorId: 'o1', frequencyConfig: { mode: 'per_changeover', piecesInterval: 1, timeIntervalSec: 0, manualDurationSec: 30 } }));

    const next = addWaterSpider(p, 'operator');
    expect(next.virtualBars).toHaveLength(0);
    expect(next.moves['off']).toBe('sup1');
    expect(next.moves['smed1']).toBeUndefined();
  });

  it('groups masked operation variation inside Machine windows in lrt_var mode and places surplus right above Machine', () => {
    // Test 1: Full absorption inside Machine window (30s machine, masked Op1 LRT=12 Var=4, Op2 LRT=10 Var=3 -> Wait=1s, Total=30s)
    const pAbsorb = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('op1', 2, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
        op('op2', 3, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
      ],
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 30),
        obs('m1-2', 'm1', 'o1', 30, 60),
        obs('op1-1', 'op1', 'o1', 0, 12),
        obs('op1-2', 'op1', 'o1', 12, 24),
        obs('op1-3', 'op1', 'o1', 24, 48), // LRT=12, Mean=16 -> Var=4
        obs('op2-1', 'op2', 'o1', 0, 10),
        obs('op2-2', 'op2', 'o1', 10, 20),
        obs('op2-3', 'op2', 'o1', 20, 39), // LRT=10, Mean=13 -> Var=3
      ],
    });
    const rAbsorb = computeYamazumi(pAbsorb, { view: 'operator', metric: 'lrt_var', includeOffCycle: false });
    const bAbsorb = rAbsorb.bars.find(b => b.key === 'o1')!;
    const mAbsorb = bAbsorb.segments.find(s => s.operationId === 'm1' && !s.masked)!;
    expect(bAbsorb.variation).toBeCloseTo(0, 6);
    expect(mAbsorb.maskedVariationSec).toBeCloseTo(7, 6);
    expect(mAbsorb.machineWaitSec).toBeCloseTo(1, 6);
    expect(bAbsorb.machineWait).toBeCloseTo(1, 6);
    expect(bAbsorb.total).toBeCloseTo(30, 6);

    // Test 2: Partial overflow above Machine block (20s machine, Op1 LRT=16 Var=8 -> 4s absorbed, 4s overflow segment right after Machine)
    const pOv = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('op1', 2, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
      ],
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 20),
        obs('m1-2', 'm1', 'o1', 20, 40),
        obs('op1-1', 'op1', 'o1', 0, 16),
        obs('op1-2', 'op1', 'o1', 16, 32),
        obs('op1-3', 'op1', 'o1', 32, 72), // LRT=16, Mean=24 -> Var=8
      ],
    });
    const rOv = computeYamazumi(pOv, { view: 'operator', metric: 'lrt_var', includeOffCycle: false });
    const bOv = rOv.bars.find(b => b.key === 'o1')!;
    const nonMaskedOv = bOv.segments.filter(s => !s.masked);
    expect(bOv.variation).toBeCloseTo(0, 6);
    expect(bOv.maskedVariationOverflow).toBeCloseTo(4, 6);
    expect(bOv.machineWait).toBeCloseTo(0, 6);
    expect(nonMaskedOv[0]!.operationId).toBe('m1');
    expect(nonMaskedOv[0]!.maskedVariationSec).toBeCloseTo(4, 6);
    expect(nonMaskedOv[1]!.isVariation).toBe(true);
    expect(nonMaskedOv[1]!.sec).toBeCloseTo(4, 6);
    expect(bOv.total).toBeCloseTo(24, 6);

    // Test 3: Partial masking (maskedRatio = 0.5) + Machine's own variation (stays at top)
    const pPart = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('op1', 2, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1', maskedFrequencyRatio: 0.5 }),
      ],
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 20),
        obs('m1-2', 'm1', 'o1', 20, 40),
        obs('m1-3', 'm1', 'o1', 40, 66), // LRT=20, Mean=22 -> Machine own Var=2
        obs('op1-1', 'op1', 'o1', 0, 10),
        obs('op1-2', 'op1', 'o1', 10, 20),
        obs('op1-3', 'op1', 'o1', 20, 42), // LRT=10, Mean=14 -> Var=4 (2s masked, 2s top)
      ],
    });
    const rPart = computeYamazumi(pPart, { view: 'operator', metric: 'lrt_var', includeOffCycle: false });
    const bPart = rPart.bars.find(b => b.key === 'o1')!;
    const mPart = bPart.segments.find(s => s.operationId === 'm1' && !s.masked)!;
    expect(mPart.maskedVariationSec).toBeCloseTo(2, 6);
    expect(bPart.variation).toBeCloseTo(4, 6); // 2s from Op1 (1 - 0.5) + 2s from Machine own variation
    expect(bPart.total).toBeCloseTo(29, 6); // 5s seq Op1 + 20s Machine + 4s top variation
  });

  it('cascades manual masking across multiple machines (maskedByMachineOpIds) and handles overflow cleanly', () => {
    const pCascade = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('m2', 2, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('op1', 3, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1', maskedByMachineOpIds: ['m1', 'm2'] }),
      ],
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 10),
        obs('m2-1', 'm2', 'o1', 10, 22), // M1=10s, M2=12s
        obs('op1-1', 'op1', 'o1', 22, 40), // 18s manual -> 10s in M1, 8s in M2, 4s wait on M2
      ],
    });
    const r1 = computeYamazumi(pCascade, { view: 'station', metric: 'lrt', includeOffCycle: false });
    const b1 = r1.bars.find(b => b.key === 's1')!;
    const segM1 = b1.segments.find(s => s.operationId === 'm1' && !s.masked)!;
    const segM2 = b1.segments.find(s => s.operationId === 'm2' && !s.masked)!;
    expect(segM1.maskedChildren?.reduce((s, c) => s + c.sec, 0)).toBeCloseTo(10, 6);
    expect(segM1.machineWaitSec).toBeCloseTo(0, 6);
    expect(segM2.maskedChildren?.reduce((s, c) => s + c.sec, 0)).toBeCloseTo(8, 6);
    expect(segM2.machineWaitSec).toBeCloseTo(4, 6);
    expect(b1.total).toBeCloseTo(22, 6);

    // Overflow case: 25s manual across M1=10s + M2=12s -> 3s overflow stacked above M2
    const pOver = proj({
      ...pCascade,
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 10),
        obs('m2-1', 'm2', 'o1', 10, 22),
        obs('op1-1', 'op1', 'o1', 22, 47), // 25s
      ],
    });
    const r2 = computeYamazumi(pOver, { view: 'station', metric: 'lrt', includeOffCycle: false });
    const b2 = r2.bars.find(b => b.key === 's1')!;
    expect(b2.total).toBeCloseTo(25, 6);
    expect(b2.va).toBeCloseTo(3, 6);

    // Topology, DES, and SWCT Gantt agree on 22s (no overflow)
    expect(resolveStationParallelMachines(pCascade.operations, { m1: 10, m2: 12, op1: 18 }, pCascade, false).totalSec).toBeCloseTo(22, 6);
    expect(resolveEffectiveTopology(pCascade, false, analyze(pCascade)).opFlowShare['op1']).toBeCloseTo(1, 6);
    const des1 = simulateLineDes(pCascade, { future: false }, analyze(pCascade));
    expect(des1.stations[0]!.workingPct).toBeLessThan(5);
    expect(des1.stations[0]!.machinePct).toBeGreaterThan(50);
    const gantt1 = standardGantt(pCascade, 'station', analyze(pCascade), { future: false, cycleRegime: 'steady' });
    expect(gantt1.lanes.find(l => l.key === 's1')!.totalSec).toBeCloseTo(22, 6);
  });

  it('models parallel MACHINE // MACHINE with physical max(M1, M2) envelope, overflow, and cycle protection', () => {
    // M2 (15s) runs in parallel inside M1 (25s); manual op (30s) masked by [M1, M2] can only absorb max(25,15)=25s
    const pPar = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('m2', 2, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
        op('op1', 3, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1', maskedByMachineOpIds: ['m1', 'm2'] }),
      ],
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 25),
        obs('m2-1', 'm2', 'o1', 0, 15),
        obs('op1-1', 'op1', 'o1', 25, 55), // 30s
      ],
    });
    const rPar = computeYamazumi(pPar, { view: 'station', metric: 'lrt', includeOffCycle: false });
    const bPar = rPar.bars.find(b => b.key === 's1')!;
    const hostSeg = bPar.segments.find(s => s.operationId === 'm1' && !s.masked)!;
    expect(hostSeg.parallelMachines?.some(pm => pm.operationId === 'm2' && Math.abs(pm.sec - 15) < 1e-6)).toBe(true);
    expect(bPar.machine).toBeCloseTo(25, 6);
    expect(bPar.va).toBeCloseTo(5, 6);
    expect(bPar.total).toBeCloseTo(30, 6);
    expect(resolveStationParallelMachines(pPar.operations, { m1: 25, m2: 15, op1: 30 }, pPar, false).totalSec).toBeCloseTo(30, 6);

    // M2 (30s) > M1 (20s): total machine = max(20, 30) = 30s (10s overflow segment); manual 26s -> 20s in M1 + 6s in M2 overflow -> 4s wait
    const pParOver = proj({
      ...pPar,
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 20),
        obs('m2-1', 'm2', 'o1', 0, 30),
        obs('op1-1', 'op1', 'o1', 30, 56), // 26s
      ],
    });
    const rOver = computeYamazumi(pParOver, { view: 'station', metric: 'lrt', includeOffCycle: false });
    const bOver = rOver.bars.find(b => b.key === 's1')!;
    expect(bOver.machine).toBeCloseTo(30, 6);
    expect(bOver.va).toBeCloseTo(0, 6);
    expect(bOver.machineWait).toBeCloseTo(4, 6);
    expect(bOver.total).toBeCloseTo(30, 6);

    // SWCT Gantt schedules M2 in parallel with M1
    const gPar = standardGantt(pPar, 'station', analyze(pPar), { future: false, cycleRegime: 'steady' });
    const s1Items = gPar.lanes.find(l => l.key === 's1')!.items;
    const m1Item = s1Items.find(it => it.operationId === 'm1' && !it.masked)!;
    const m2Item = s1Items.find(it => it.operationId === 'm2')!;
    expect(m2Item.start).toBeCloseTo(m1Item.start, 6);
    expect(m2Item.end - m2Item.start).toBeCloseTo(15, 6);

    // Cycle protection in sanitizeProject: M1 // M2 and M2 // M1 breaks cycle cleanly
    const pCyclic = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm2' }),
        op('m2', 2, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
      ],
      observations: [obs('m1-1', 'm1', 'o1', 0, 10), obs('m2-1', 'm2', 'o1', 0, 12)],
    });
    const clean = sanitizeProject(pCyclic).project!;
    const cleanM1 = clean.operations.find(o => o.id === 'm1')!;
    const cleanM2 = clean.operations.find(o => o.id === 'm2')!;
    expect(Boolean(cleanM1.maskedByMachineOpId && cleanM2.maskedByMachineOpId)).toBe(false);

    // Simulation override with machineOpIds never mutates project.operations
    const pSim = proj({
      ...pPar,
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('m2', 2, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('op1', 3, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      ],
      kaizen: {
        ...pPar.kaizen,
        active: true,
        maskedOverrides: { op1: { machineOpId: 'm1', machineOpIds: ['m1', 'm2'], ratio: 1 } },
      },
    });
    const rSim = computeYamazumi(pSim, { view: 'station', metric: 'lrt', includeOffCycle: false, future: true });
    expect(rSim.bars.find(b => b.key === 's1')!.total).toBeCloseTo(40, 6); // M1(25)+M2(15)=40 sequential machines, 30s manual fully masked inside 40s
    expect(pSim.operations.find(o => o.id === 'op1')!.maskedByMachineOpId).toBeUndefined();
  });

  it('unifies 3+ parallel machines into max(M1, M2, M3), avoids false machineWait, preserves Operator view, and scales with flowMult', () => {
    // 1. M1=10s, M2=20s // M1, M3=25s // M1 (0 manual ops) -> machine=25s, total=25s, machineWait=0
    const p3 = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('m2', 2, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
        op('m3', 3, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
      ],
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 10),
        obs('m2-1', 'm2', 'o1', 0, 20),
        obs('m3-1', 'm3', 'o1', 0, 25),
      ],
    });
    const r3 = computeYamazumi(p3, { view: 'station', metric: 'lrt', includeOffCycle: false });
    const b3 = r3.bars.find(b => b.key === 's1')!;
    const host3 = b3.segments.find(s => s.operationId === 'm1' && !s.masked)!;
    expect(b3.machine).toBeCloseTo(25, 6);
    expect(b3.total).toBeCloseTo(25, 6);
    expect(b3.machineWait).toBeCloseTo(0, 6);
    expect(host3.machineWaitSec).toBeUndefined();
    expect(host3.parallelMachines?.length).toBe(3);
    expect(resolveStationParallelMachines(p3.operations, { m1: 10, m2: 20, m3: 25 }, p3, false).totalSec).toBeCloseTo(25, 6);

    // 2. Operator view (showMachine omitted) keeps M2 // M1 visible when op1 masks behind M2
    const pOpView = proj({
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0 }],
      operators: [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }],
      operations: [
        op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
        op('m2', 2, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
        op('op1', 3, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm2' }),
      ],
      observations: [
        obs('m1-1', 'm1', 'o1', 0, 15),
        obs('m2-1', 'm2', 'o1', 0, 25),
        obs('op1-1', 'op1', 'o1', 0, 20),
      ],
    });
    const rOp = computeYamazumi(pOpView, { view: 'operator', metric: 'lrt', includeOffCycle: false });
    const bOp = rOp.bars.find(b => b.key === 'o1')!;
    expect(bOp.machine).toBeCloseTo(25, 6);
    expect(bOp.total).toBeCloseTo(25, 6);
    expect(bOp.machineWait).toBeCloseTo(5, 6);

    // 3. Station reworkRatePct = 20% (flowMult = 1.25) scales unified envelope 25 * 1.25 = 31.25s
    const pRw = proj({
      ...p3,
      stations: [{ id: 's1', name: 'S1', code: 'S1', color: '#000', order: 0, reworkRatePct: 20 }],
    });
    const rRw = computeYamazumi(pRw, { view: 'station', metric: 'lrt', includeOffCycle: false });
    const bRw = rRw.bars.find(b => b.key === 's1')!;
    expect(bRw.machine).toBeCloseTo(31.25, 6);
    expect(bRw.total).toBeCloseTo(31.25, 6);
  });

  it('handles 2-station ping-pong parallel Operator M (Base pièce vs Cycle branche), LRT+Var KPI bottleneck & SWCT parallel order', () => {
    const pPing = proj({
      takt: { ...proj().takt, taktSeconds: 26.4 },
      stations: [
        { id: 'stL', name: 'TESTL', code: 'TL', color: '#000', order: 1 },
        { id: 'stR', name: 'TESTR', code: 'TR', color: '#000', order: 2 },
      ],
      operators: [
        { id: 'opM', name: 'Operator M', code: 'OM', color: '#000', role: 'line' },
      ],
      flowGroups: [
        {
          id: 'fg-or',
          name: 'Split Test',
          kind: 'or_parallel',
          branches: [
            { id: 'bL', name: 'Left', stationIds: ['stL'], flowShare: 0.5 },
            { id: 'bR', name: 'Right', stationIds: ['stR'], flowShare: 0.5 },
          ],
        },
      ],
      operations: [
        // Deliberately put op43 BEFORE op19 in sequenceOrder to test Union-Find order-independence in SWCT
        op('op43', 1, { name: 'OP43', category: 'MACHINE', defaultStationId: 'stR', defaultOperatorId: 'opM', maskedByMachineOpId: 'op19' }),
        op('unldR', 2, { name: 'Unload R', category: 'VA', defaultStationId: 'stR', defaultOperatorId: 'opM' }),
        op('chkR', 3, { name: 'Check R', category: 'NNVA', defaultStationId: 'stR', defaultOperatorId: 'opM', maskedByMachineOpId: 'op19' }),
        op('op19', 4, { name: 'OP19', category: 'MACHINE', defaultStationId: 'stL', defaultOperatorId: 'opM' }),
        op('loadL', 5, { name: 'Load L', category: 'VA', defaultStationId: 'stL', defaultOperatorId: 'opM' }),
        op('chkL', 6, { name: 'Check L', category: 'NNVA', defaultStationId: 'stL', defaultOperatorId: 'opM', maskedByMachineOpId: 'op43' }),
      ],
      observations: [
        obs('o43-1', 'op43', 'opM', 0, 54.7, { stationId: 'stR' }),
        obs('ouR-1', 'unldR', 'opM', 60, 73.48, { stationId: 'stR' }),
        obs('ocR-1', 'chkR', 'opM', 80, 90, { stationId: 'stR' }),
        obs('o19-1', 'op19', 'opM', 100, 156.0, { stationId: 'stL' }),
        obs('olL-1', 'loadL', 'opM', 230, 241.96, { stationId: 'stL' }),
        obs('olL-2', 'loadL', 'opM', 245, 256.96, { stationId: 'stL' }),
        obs('olL-3', 'loadL', 'opM', 260, 280.0, { stationId: 'stL' }), // adds variation for LRT + Var test
        obs('ocL-1', 'chkL', 'opM', 285, 295, { stationId: 'stL' }),
      ],
    });
    const sp = sanitizeProject(pPing).project!;

    // (a) Base pièce: envelope max(28.0+5.0, 27.35+5.0) = 33.0 s + unmasked (5.98+6.74) = 45.72 s, flowShare = 0.5
    const rBase = computeYamazumi(sp, { view: 'operator', metric: 'lrt', includeOffCycle: false, branchBasis: 'piece' });
    const bBase = rBase.bars.find(b => b.key === 'opM')!;
    expect(bBase.machine).toBeCloseTo(33.0, 1);
    expect(bBase.total).toBeCloseTo(45.72, 1);
    expect(bBase.flowShare).toBeCloseTo(0.5, 4);

    // Cycle branche: 91.44 s
    const rLocal = computeYamazumi(sp, { view: 'operator', metric: 'lrt', includeOffCycle: false, branchBasis: 'local' });
    const bLocal = rLocal.bars.find(b => b.key === 'opM')!;
    expect(bLocal.total).toBeCloseTo(91.44, 1);
    expect(bLocal.flowShare).toBeUndefined();

    // (b) LRT + Var KPI bottleneckSec exceeds LRT bottleneck (not capped at LRT effectiveBottleneckSec)
    const rVar = computeYamazumi(sp, { view: 'operator', metric: 'lrt_var', includeOffCycle: false, branchBasis: 'piece' });
    expect(rVar.kpis.bottleneckSec).toBeGreaterThan(rBase.kpis.bottleneckSec);
    expect(rVar.kpis.bottleneckSec).toBeCloseTo(rVar.bars.find(b => b.key === 'opM')!.total, 6);

    // (c) standardGantt schedules OP43 // OP19 in parallel even when OP43 precedes OP19
    const gStd = standardGantt(sp, 'operator');
    expect(gStd.lanes.find(l => l.key === 'opM')!.totalSec).toBeLessThan(85);
  });
});
