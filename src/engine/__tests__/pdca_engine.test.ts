import { describe, it, expect } from 'vitest';
import { computeOpKaizen, computeSimulatedPareto, computeYamazumi } from '../yamazumi';
import { computeSmed } from '../smed';
import { computeVsm } from '../vsm';
import { evaluatePdcaAction, evaluatePdcaPortfolio } from '../pdca';
import { compareStudies } from '../studyDiff';
import { analyze } from '../statistics';
import { buildDemoProjectB } from '../../data/demoProject';
import { obs, op, proj } from './helpers';

describe('Master PDCA Engine, Off-Cycle Sec Fix & Cross-Module Attribution', () => {
  it('B4 fix: applies raw second PDCA reductions proportionally on off_cycle / SMED operations', () => {
    const p = proj();
    p.operations = [
      op('sm1', 1, {
        scope: 'off_cycle',
        category: 'NNVA',
        smedType: 'internal',
        smedCrewIndex: 1,
        frequencyConfig: { mode: 'per_changeover', piecesInterval: 200, timeIntervalSec: 1800, manualDurationSec: 210 },
      }),
    ];
    p.kaizen = {
      ...p.kaizen,
      active: true,
      pdca: [
        {
          id: 'p1', title: 'Quick-clamp bolts (-30s)', phase: 'D', source: 'smed',
          owner: 'Lean', dueDate: '2026-12-31', operationIds: ['sm1'],
          reductionMode: 'sec', reductionValue: 30, enabled: true, note: '',
        },
      ],
    };
    const a = analyze(p);
    // 210s raw / 200 pcs = 1.05 s/pc; reducing raw occurrence by 30s -> 180s / 200 = 0.90 s/pc (NOT 0!)
    const prev = computeOpKaizen(p, p.operations[0]!, 'lrt', a, true);
    expect(prev.beforeBase).toBeCloseTo(1.05, 6);
    expect(prev.afterBase).toBeCloseTo(0.9, 6);

    const smed = computeSmed(p, a, { future: true });
    expect(smed.tasks[0]!.afterSec).toBeCloseTo(180, 6);
    expect(smed.downtimeSavedSec).toBeCloseTo(30, 6);
  });

  it('drives SMED externalize, parallelize, and streamline transformations purely via PDCA actions and reverts cleanly when toggled off', () => {
    const p = proj();
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 20, demandPeriod: 'week', customerDemand: 1000, workingWeeksPerYear: 50 };
    p.costing = { currency: 'EUR', laborRatePerHour: 40, machineDowntimeRatePerHour: 180, changeoversPerWeek: 10 };
    p.operators = [{ id: 'o1', name: 'Op1', code: 'O1', color: '#000', role: 'line' }];
    p.stations = [{ id: 'st1', name: 'Press', code: 'P1', color: '#000', order: 1 }];
    p.operations = [
      op('c1', 1, { scope: 'cyclic', category: 'VA', defaultOperatorId: 'o1', defaultStationId: 'st1' }),
      op('s1', 2, { scope: 'off_cycle', category: 'NNVA', smedType: 'internal', smedCrewIndex: 1, frequencyConfig: { mode: 'per_changeover', piecesInterval: 200, timeIntervalSec: 1800 } }),
      op('s2', 3, { scope: 'off_cycle', category: 'NNVA', smedType: 'internal', smedCrewIndex: 1, frequencyConfig: { mode: 'per_changeover', piecesInterval: 200, timeIntervalSec: 1800 } }),
    ];
    // Measure all three directly via observations (no manualDurationSec override!)
    p.observations = [
      obs('oc1', 'c1', 'o1', 0, 20, { stationId: 'st1' }),
      obs('oc2', 'c1', 'o1', 20, 40, { stationId: 'st1' }),
      obs('os1', 's1', 'o1', 40, 240, { stationId: 'st1' }), // 200s measured
      obs('os2', 's2', 'o1', 240, 360, { stationId: 'st1' }), // 120s measured
    ];

    // Measured state: zero gains, internal = 320s
    const smedMeasured = computeSmed(p, analyze(p), { future: false });
    expect(smedMeasured.sequentialTotalSec).toBeCloseTo(320, 6);
    expect(smedMeasured.internalDowntimeAfterSec).toBeCloseTo(320, 6);
    expect(smedMeasured.downtimeSavedSec).toBeCloseTo(0, 6);
    expect(smedMeasured.tasks.every(t => t.isMeasured)).toBe(true);

    // Enable PDCA actions: Externalize s2 (-120s IED), Parallelize/Streamline s1 (-25% -> 150s)
    p.kaizen = {
      ...p.kaizen,
      active: true,
      pdca: [
        {
          id: 'pd-ext', title: 'Externalize prep (s2)', phase: 'D', source: 'smed',
          owner: '', dueDate: '', operationIds: ['s2'], reductionMode: 'sec', reductionValue: 0,
          enabled: true, note: '', smedEffect: { kind: 'externalize' }, capexCost: 500,
        },
        {
          id: 'pd-str', title: 'Quick-locks (s1 -25%)', phase: 'P', source: 'smed',
          owner: '', dueDate: '', operationIds: ['s1'], reductionMode: 'pct', reductionValue: 25,
          enabled: true, note: '', smedEffect: { kind: 'streamline' }, capexCost: 1500,
        },
      ],
    };

    const smedFut = computeSmed(p, analyze(p), { future: true });
    expect(smedFut.externalRunSec).toBeCloseTo(120, 6);
    expect(smedFut.internalDowntimeAfterSec).toBeCloseTo(150, 6);
    expect(smedFut.downtimeSavedSec).toBeCloseTo(170, 6);

    const portfolio = evaluatePdcaPortfolio(p);
    // SMED hours/yr = (170 * 10 * 50) / 3600 = 23.611h -> * 180 EUR/h = 4250 EUR/yr
    expect(portfolio.smedSavedSecPerChangeover).toBeCloseTo(170, 4);
    expect(portfolio.smedSavingsPerYear).toBeCloseTo(4250, 1);
    expect(portfolio.byAction['pd-ext']!.smedDeltaSecPerChangeover).toBeCloseTo(120, 4);
    expect(portfolio.byAction['pd-str']!.smedDeltaSecPerChangeover).toBeCloseTo(50, 4);
    expect(portfolio.totalCapex).toBe(2000);
    expect(portfolio.bySource[0]!.source).toBe('smed');

    // Toggle pd-ext OFF -> downtime immediately climbs back by +120s
    p.kaizen.pdca![0]!.enabled = false;
    const smedReverted = computeSmed(p, analyze(p), { future: true });
    expect(smedReverted.externalRunSec).toBeCloseTo(0, 6);
    expect(smedReverted.internalDowntimeAfterSec).toBeCloseTo(270, 6);
    expect(smedReverted.downtimeSavedSec).toBeCloseTo(50, 6);

    // Study Diff includes SMED downtime delta
    const pBase = { ...p, kaizen: { ...p.kaizen, active: false } };
    const pSim = { ...p, kaizen: { ...p.kaizen, active: true } };
    const diff = compareStudies(pBase, pSim);
    const smedKpi = diff.kpis.find(k => k.label.includes('SMED'))!;
    expect(smedKpi.baseVal).toBeCloseTo(320, 4);
    expect(smedKpi.targetVal).toBeCloseTo(270, 4);
    expect(smedKpi.improved).toBe(true);
  });

  it('reduces Mini-VSM WIP and Lead Time via PdcaAction.vsmEffect and computes marginal impact', () => {
    const p = proj();
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 30 };
    p.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '#000', role: 'line' }];
    p.stations = [
      { id: 'st1', name: 'S1', code: 'S1', color: '#000', order: 1 },
      { id: 'st2', name: 'S2', code: 'S2', color: '#000', order: 2 },
    ];
    p.operations = [
      op('op1', 1, { scope: 'cyclic', category: 'VA', defaultOperatorId: 'o1', defaultStationId: 'st1' }),
      op('op2', 2, { scope: 'cyclic', category: 'VA', defaultOperatorId: 'o1', defaultStationId: 'st2' }),
    ];
    p.observations = [
      obs('ob1', 'op1', 'o1', 0, 10, { stationId: 'st1' }),
      obs('ob2', 'op2', 'o1', 10, 20, { stationId: 'st2' }),
    ];
    p.buffers = [
      { id: 'b1', name: 'WIP Queue', afterOperationId: 'op1', wipMin: 4, wipAvg: 18, wipMax: 24, maxCapacity: 10, transferBatchSize: 1, note: '' },
    ];
    const vBefore = computeVsm(p, 'takt', analyze(p), { future: false });
    expect(vBefore.buffers[0]!.overflow).toBe(true);
    expect(vBefore.waitSec).toBeCloseTo(18 * 30, 6);

    const pdVsm = {
      id: 'pv1', title: 'Kanban Cap WIP 18 -> 6', phase: 'D' as const, source: 'vsm' as const,
      owner: '', dueDate: '', operationIds: [], reductionMode: 'sec' as const, reductionValue: 0,
      enabled: true, note: '', vsmEffect: { bufferId: 'b1', targetWipAvg: 6 },
    };
    p.kaizen = { ...p.kaizen, active: true, pdca: [pdVsm] };

    const vAfter = computeVsm(p, 'takt', analyze(p), { future: true });
    expect(vAfter.buffers[0]!.wip).toBe(6);
    expect(vAfter.buffers[0]!.overflow).toBe(false);
    expect(vAfter.leadSec).toBeCloseTo(20 + 6 * 30, 6);

    const imp = evaluatePdcaAction(p, pdVsm);
    expect(imp.vsmWipDeltaPcs).toBeCloseTo(12, 6);
    expect(imp.vsmLeadDeltaSec).toBeCloseTo(12 * 30, 6);
  });

  it('dynamically eliminates all linked (Muda + Note) occurrences across operations, Pareto, Yamazumi & Financial ROI without altering clean LRT', () => {
    const p = proj();
    const tagA = p.mudaTags[0]!.id;
    p.videos = [{ id: 'v1', name: 'V1', fileName: 'v1.mp4', durationSec: 200, isSyntheticDemo: false }];
    p.operators = [{ id: 'opr1', name: 'Op 1', code: 'O1', color: '#2563eb', role: 'line' }];
    p.operations = [
      op('op1', 1, { category: 'VA', defaultOperatorId: p.operators[0]!.id }),
      op('op2', 2, { category: 'VA', defaultOperatorId: p.operators[0]!.id }),
    ];
    p.lrt = { tolerancePct: 5, toleranceSec: 0.5, minRepeats: 2, variationThresholdPct: 10 };
    // 4 pieces on v1: op1 has LRT=10s + one 14s spike (+4s), op2 has LRT=8s + one 12s spike (+4s)
    // Both spikes share (tagA + "Blocked aisle") -> totalLost = 8s (2.0 s/pc across 4 pcs)
    p.observations = [
      obs('a1', 'op1', p.operators[0]!.id, 0, 10),
      obs('a2', 'op1', p.operators[0]!.id, 10, 20),
      obs('a3', 'op1', p.operators[0]!.id, 20, 34, { mudaTagIds: [tagA], kaizenNote: 'Blocked aisle' }),
      obs('a4', 'op1', p.operators[0]!.id, 35, 45),
      obs('b1', 'op2', p.operators[0]!.id, 50, 58),
      obs('b2', 'op2', p.operators[0]!.id, 58, 66),
      obs('b3', 'op2', p.operators[0]!.id, 66, 78, { mudaTagIds: [tagA], mudaNotes: { [tagA]: 'blocked aisle' } }),
      obs('b4', 'op2', p.operators[0]!.id, 78, 86),
    ];

    const actMudaNote = {
      id: 'pmn1',
      title: 'Clear blocked aisle',
      phase: 'D' as const,
      source: 'muda' as const,
      owner: 'CI',
      dueDate: '',
      operationIds: ['op1', 'op2'],
      mudaTagId: tagA,
      mudaNote: 'Blocked aisle',
      reductionMode: 'pct' as const,
      reductionValue: 100,
      enabled: true,
      note: '',
      simLink: { kind: 'muda_note' as const, refId: `${tagA}::blocked aisle` },
    };
    const pSim = { ...p, kaizen: { ...p.kaizen, active: true, pdca: [actMudaNote] } };

    // 1. Pareto cuts the entire 8s of (tagA + "Blocked aisle")
    const pareto = computeSimulatedPareto(pSim);
    const row = pareto.find(r => r.key === tagA)!;
    expect(row.beforeSec).toBeCloseTo(8, 6);
    expect(row.afterSec).toBeCloseTo(0, 6);
    expect(row.reductionPct).toBeCloseTo(100, 6);

    // 2. Yamazumi metrics: clean VA LRT preserved (10s & 8s), while lrt_var, mean, max cut the spike impact
    const an = analyze(pSim);
    const kLrt = computeOpKaizen(pSim, pSim.operations[0]!, 'lrt', an, true);
    expect(kLrt.beforeSec).toBeCloseTo(10, 6);
    expect(kLrt.afterSec).toBeCloseTo(10, 6);

    const kVar1 = computeOpKaizen(pSim, pSim.operations[0]!, 'lrt_var', an, true);
    const kVar2 = computeOpKaizen(pSim, pSim.operations[1]!, 'lrt_var', an, true);
    expect(kVar1.beforeSec).toBeCloseTo(11, 6);
    expect(kVar1.afterSec).toBeCloseTo(10, 6);
    expect(kVar2.beforeSec).toBeCloseTo(9, 6);
    expect(kVar2.afterSec).toBeCloseTo(8, 6);

    expect(computeOpKaizen(pSim, pSim.operations[0]!, 'mean', an, true).afterSec).toBeCloseTo(10, 6);
    expect(computeOpKaizen(pSim, pSim.operations[0]!, 'max', an, true).afterSec).toBeLessThan(14);

    const yamAfter = computeYamazumi(pSim, { view: 'operator', metric: 'lrt_var', includeOffCycle: false, future: true }, an);
    expect(yamAfter.bars[0]!.total).toBeCloseTo(18, 6);

    // 3. Portfolio & Single Action ROI reflect 2.0 s/pc and dynamically double when a 3rd take (+8s spike -> +2.0 s/pc) is linked
    const imp1 = evaluatePdcaAction(pSim, actMudaNote);
    const port1 = evaluatePdcaPortfolio(pSim);
    expect(imp1.cycleDeltaSecPerPc).toBeCloseTo(2, 6);
    expect(port1.totalCycleSavedSecPerPc).toBeCloseTo(2, 6);
    expect(port1.totalAnnualSavings).toBeGreaterThan(0);

    const pThirdLinked = {
      ...pSim,
      observations: pSim.observations.map(o =>
        o.id === 'a4'
          ? { ...o, endSec: o.startSec + 18, mudaTagIds: [tagA], kaizenNote: 'Blocked aisle' } // +8s excess => total 16s / 4 pcs = 4.0 s/pc
          : o,
      ),
    };
    const imp2 = evaluatePdcaAction(pThirdLinked, actMudaNote);
    const port2 = evaluatePdcaPortfolio(pThirdLinked);
    expect(imp2.cycleDeltaSecPerPc).toBeCloseTo(4, 6);
    expect(port2.totalCycleSavedSecPerPc).toBeCloseTo(4, 6);
    expect(port2.totalAnnualSavings).toBeCloseTo(port1.totalAnnualSavings * 2, 1);

    // 4. Demo B Consolidated Financial ROI remains strictly invariant at 78,033 EUR/yr
    expect(Math.round(evaluatePdcaPortfolio(buildDemoProjectB()).totalAnnualSavings)).toBe(78033);
  });

  it('C1: reports consistent machine-included bottleneck (4.7 s) while keeping operatorBottleneckSec (1.9 s) distinct', () => {
    const base = proj();
    const st = { id: 'st1', name: 'ST1', code: 'ST1', color: '#2563eb', order: 0 };
    const opr = { id: 'op1', name: 'OP1', code: 'OP1', color: '#2563eb', role: 'line' as const, stationId: 'st1' };
    const opVa = op('o1', 0, { name: 'Manual', code: 'O1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1' });
    const opMach = op('o2', 1, { name: 'Machine', code: 'O2', scope: 'cyclic', category: 'MACHINE', defaultStationId: 'st1', defaultOperatorId: 'op1' });
    const p = {
      ...base,
      stations: [st],
      operators: [opr],
      operations: [opVa, opMach],
      videos: [{ id: 'v1', name: 'Live', durationSec: 0, fileName: 'live-session', isSyntheticDemo: false, isLiveStopwatch: true }],
      observations: [
        obs('obs1', 'o1', 'op1', 0, 1.9, { stationId: 'st1', videoId: 'v1' }),
        obs('obs2', 'o2', 'op1', 1.9, 4.7, { stationId: 'st1', videoId: 'v1' }),
      ],
    };
    const yamMach = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, showMachine: true });
    expect(yamMach.kpis.bottleneckSec).toBeCloseTo(4.7, 2);
    expect(yamMach.kpis.operatorBottleneckSec).toBeCloseTo(1.9, 2);
    const port = evaluatePdcaPortfolio(p);
    expect(port.bottleneckWithMachineBeforeSec).toBeCloseTo(4.7, 2);
    expect(port.bottleneckBeforeSec).toBeCloseTo(1.9, 2);
  });
});
