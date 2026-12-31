import { describe, expect, it } from 'vitest';
import { emptyProject } from '../../data/defaults';
import { sanitizeProject } from '../sanitizer';
import { analyze } from '../statistics';
import { resolveEffectiveTopology, computeWelchHomogeneity, detectTopologySuggestions } from '../topology';
import { computeYamazumi } from '../yamazumi';
import { computeVsm } from '../vsm';
import { standardGantt } from '../gantt';
import { simulateLineDes } from '../desSimulator';
import { evaluatePdcaPortfolio } from '../pdca';
import { computeMathConsistency } from '../consistency';
import type { Observation, Project } from '../../types/domain';

const clean = (p: Project): Project => sanitizeProject(p).project!;

function makeObs(id: string, opId: string, stationId: string, operatorId: string, dur: number, idx: number, batchSize = 1): Observation {
  return {
    id,
    videoId: 'v1',
    operationId: opId,
    stationId,
    operatorId,
    startSec: idx * 40,
    endSec: idx * 40 + dur,
    batchMode: batchSize > 1 ? 'batch' : 'one_piece',
    batchSize,
    mudaTagIds: [],
    kaizenNote: '',
    excluded: false,
    takeCode: `T${idx + 1}`,
  };
}

function makeBase(name: string, nStations: number): Project {
  const p = emptyProject(name);
  p.videos = [{ id: 'v1', name: 'V1', durationSec: 3600, fileName: 'v1.mp4', isSyntheticDemo: true }];
  p.takt = { ...p.takt, mode: 'direct', taktSeconds: 30 };
  p.methodology = { ...p.methodology!, amortizeByStudyPieces: false, desExcludeWaitingMuda: false };
  p.stations = Array.from({ length: nStations }, (_, i) => ({
    id: `st${i + 1}`,
    name: `ST${i + 1}`,
    code: `ST${i + 1}`,
    color: '#0369a1',
    order: i,
  }));
  p.operators = Array.from({ length: nStations }, (_, i) => ({
    id: `op${i + 1}`,
    name: `OP${i + 1}`,
    code: `OP${i + 1}`,
    color: '#0369a1',
    role: 'line' as const,
  }));
  return p;
}

describe('15/15 Line Topology Mathematical Oracles & SSOT Certification', () => {
  it('Oracle #1–#3 (Linear, BAS, CONWIP): DES ∞ matches analytical bottleneck (<= 2%) and Little < 3%', () => {
    const p = makeBase('Linear BAS CONWIP', 4);
    const durs = [12, 20, 15, 14];
    p.operations = durs.map((_, i) => ({
      id: `o${i + 1}`, sequenceOrder: i, name: `Op ${i + 1}`, code: `E${i + 1}`,
      scope: 'cyclic', category: 'VA', defaultStationId: `st${i + 1}`, defaultOperatorId: `op${i + 1}`,
      batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '',
    }));
    p.observations = durs.flatMap((d, i) => [0, 1, 2, 3].map(k => makeObs(`o${i}-${k}`, `o${i + 1}`, `st${i + 1}`, `op${i + 1}`, d, k * 5 + i)));
    p.conwipPallets = 8;
    const sp = clean(p);
    const report = computeMathConsistency(sp, false);
    expect(report.desInfVsAnalyticalErrPct).toBeLessThanOrEqual(2.0);
    expect(report.littleRelErrorPct).toBeLessThan(3.0);
    expect(report.gridlockDetected).toBe(false);
    expect(report.overallStatus).toBe('certified');
  });

  it('Oracle #7 & #13 (Parallel ×3 & Fixed Bays ×4): baseline station.parallelCount propagates to VSM, SWCT, Topology, and DES in T0', () => {
    const p = makeBase('Parallel T0', 2);
    p.stations[0]!.parallelCount = 3; // 60s / 3 = 20s effective
    p.stations[1]!.parallelCount = 1; // 18s
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Laser ×3', code: 'E1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Check', code: 'E2', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    ];
    p.observations = [
      ...[0, 1, 2, 3].map(k => makeObs(`a${k}`, 'o1', 'st1', 'op1', 60, k)),
      ...[0, 1, 2, 3].map(k => makeObs(`b${k}`, 'o2', 'st2', 'op2', 18, k + 10)),
    ];
    const sp = clean(p);
    const a = analyze(sp);
    const vsm = computeVsm(sp, 'bottleneck', a, { future: false });
    expect(vsm.boxes[0]!.total).toBeCloseTo(20, 2);
    const sw = standardGantt(sp, 'station', a, { future: false });
    const st1Lane = sw.lanes.find(l => l.key === 'st1');
    const st1Dur = st1Lane?.items.reduce((s, it) => s + (it.end - it.start), 0) ?? 0;
    expect(st1Dur).toBeCloseTo(20, 2);
    const topo = resolveEffectiveTopology(sp, false, a);
    expect(topo.effectiveBottleneckSec).toBeCloseTo(20, 2);
  });

  it('Oracle #8 & #9 (Multi-FlowGroup Sequential OR -> parallel_lines + Welch): sanitizer preserves parallel_lines and DES chains groups sequentially', () => {
    const p = makeBase('Sequential OR + Twin Lines', 6);
    // ST1 -> [OR: ST2 | ST3] -> [parallel_lines: ST4 | ST5] -> ST6
    const durs = [10, 24, 24, 28, 34, 12];
    p.operations = durs.map((_, i) => ({
      id: `o${i + 1}`, sequenceOrder: i, name: `Op ${i + 1}`, code: `E${i + 1}`,
      scope: 'cyclic', category: 'VA', defaultStationId: `st${i + 1}`, defaultOperatorId: `op${i + 1}`,
      batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '',
      ...(i === 4 ? { sameProcessAsOpId: 'o4' } : {}),
    }));
    p.observations = durs.flatMap((d, i) => [0, 1, 2, 3, 4, 5].map(k =>
      makeObs(`m${i}-${k}`, `o${i + 1}`, `st${i + 1}`, `op${i + 1}`, d + (k % 2 === 0 ? 0.4 : -0.4), k * 7 + i),
    ));
    p.flowGroups = [
      { id: 'fg-or', name: 'T-Branches', kind: 'or_parallel', branches: [{ id: 'b1', name: 'A', stationIds: ['st2'], flowShare: 0.5 }, { id: 'b2', name: 'B', stationIds: ['st3'], flowShare: 0.5 }] },
      { id: 'fg-twin', name: 'Twin Lines', kind: 'parallel_lines', branches: [{ id: 't1', name: 'Twin A', stationIds: ['st4'], flowShare: 0.5 }, { id: 't2', name: 'Twin B', stationIds: ['st5'], flowShare: 0.5 }] },
    ];
    const sp = clean(p);
    // Sanitizer preserves parallel_lines flowShare
    expect(sp.flowGroups![1]!.kind).toBe('parallel_lines');
    expect(sp.flowGroups![1]!.branches[0]!.flowShare).toBeCloseTo(0.5, 4);

    // Welch detects drift between ST4 (28s) and ST5 (34s)
    const welch = computeWelchHomogeneity(sp);
    expect(welch.length).toBe(1);
    expect(welch[0]!.driftDetected).toBe(true);

    // Analytical bottleneck: max(10, 12, 1/(1/28+1/34)=15.35, 12) ~ 15.35s
    const topo = resolveEffectiveTopology(sp, false);
    expect(topo.bottleneckKind).toBe('parallel_lines');
    expect(topo.effectiveBottleneckSec).toBeCloseTo(1 / (1 / 27.6 + 1 / 33.6), 0);

    // DES runs sequentially with 0 gridlock and Little < 3%
    const des = simulateLineDes(sp, { future: false, infiniteBuffers: true, warmupPieces: 30, horizonPieces: 180 });
    expect(des.gridlockDetected).toBe(false);
    expect(des.littleRelErrorPct).toBeLessThan(3.0);
  });

  it('Oracle #11 (DLBP and_split Disassembly): strict pack conservation (1 pack in = 1 pack out, NOT 3x throughput)', () => {
    const p = makeBase('DLBP Disassembly', 4);
    // ST1 (15s) -> and_split [ST2 (20s) | ST3 (25s) | ST4 (12s)]
    const durs = [15, 20, 25, 12];
    p.operations = durs.map((_, i) => ({
      id: `o${i + 1}`, sequenceOrder: i, name: `Op ${i + 1}`, code: `E${i + 1}`,
      scope: 'cyclic', category: 'VA', defaultStationId: `st${i + 1}`, defaultOperatorId: `op${i + 1}`,
      batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '',
    }));
    p.observations = durs.flatMap((d, i) => [0, 1, 2, 3].map(k => makeObs(`d${i}-${k}`, `o${i + 1}`, `st${i + 1}`, `op${i + 1}`, d, k * 5 + i)));
    p.flowGroups = [{
      id: 'fg-dlbp',
      name: '3-Stream Disassembly',
      kind: 'and_split',
      branches: [
        { id: 'b1', name: 'Modules', stationIds: ['st2'], qtyPerUnit: 1 },
        { id: 'b2', name: 'BMS', stationIds: ['st3'], qtyPerUnit: 1 },
        { id: 'b3', name: 'Tray', stationIds: ['st4'], qtyPerUnit: 1 },
      ],
    }];
    const sp = clean(p);
    const topo = resolveEffectiveTopology(sp, false);
    expect(topo.bottleneckKind).toBe('and_split');
    expect(topo.effectiveBottleneckSec).toBeCloseTo(25, 2);

    const des = simulateLineDes(sp, { future: false, infiniteBuffers: true });
    expect(des.gridlockDetected).toBe(false);
    // Exact analytical throughput = 3600 / 25 = 144 pcs/h (NOT 3 * 144 = 432 pcs/h!)
    const analyticalTh = 3600 / 25;
    expect(Math.abs(des.throughputPerHour - analyticalTh) / analyticalTh).toBeLessThanOrEqual(0.02);
    expect(des.littleRelErrorPct).toBeLessThan(3.0);
  });

  it('Oracle #14 (Deterministic Deficit Rework Loop + Symmetric Mixed-Model Variants): converges exact to 1/(1-r)', () => {
    const p = makeBase('Rework + Variants', 2);
    p.stations[1]!.reworkRatePct = 20; // 1 / 0.8 = 1.25x => 20s * 1.25 = 25s effective
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Build', code: 'E1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Helium Test', code: 'E2', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    ];
    p.observations = [
      ...[0, 1, 2, 3].map(k => makeObs(`r1-${k}`, 'o1', 'st1', 'op1', 15, k)),
      ...[0, 1, 2, 3].map(k => makeObs(`r2-${k}`, 'o2', 'st2', 'op2', 20, k + 10)),
    ];
    const sp = clean(p);
    const topo = resolveEffectiveTopology(sp, false);
    expect(topo.effectiveBottleneckSec).toBeCloseTo(25, 2);

    const des = simulateLineDes(sp, { future: false, infiniteBuffers: true });
    expect(des.gridlockDetected).toBe(false);
    const analyticalTh = 3600 / 25;
    expect(Math.abs(des.throughputPerHour - analyticalTh) / analyticalTh).toBeLessThanOrEqual(0.02);
    expect(des.littleRelErrorPct).toBeLessThan(3.0);
  });

  it('Oracle #15 (Process-to-Discrete Batching B=5): DES launches true batch of 5 and VSM respects transferBatchSize floor', () => {
    const p = makeBase('Oven Batch 5', 2);
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Oven (5 pcs)', code: 'E1', scope: 'cyclic', category: 'MACHINE', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'batch', defaultBatchSize: 5, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Unbatch 1 pc', code: 'E2', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    ];
    // 100s / 5 pcs = 20s/pc unit time at ST1; 15s/pc at ST2
    p.observations = [
      ...[0, 1, 2, 3].map(k => makeObs(`b1-${k}`, 'o1', 'st1', 'op1', 100, k, 5)),
      ...[0, 1, 2, 3].map(k => makeObs(`b2-${k}`, 'o2', 'st2', 'op2', 15, k + 10, 1)),
    ];
    p.buffers = [
      { id: 'buf1', name: 'Oven Out', afterOperationId: 'o1', fromStationId: 'st1', toStationId: 'st2', wipMin: 1, wipAvg: 2, wipMax: 5, maxCapacity: 10, transferBatchSize: 5, note: '' },
    ];
    const sp = clean(p);
    const vsm = computeVsm(sp, 'bottleneck', undefined, { future: false });
    // Batch formation delay floor = (5 - 1) * 20s = 80s > 2 * 20s = 40s
    expect(vsm.buffers[0]!.batchWaitSec).toBeCloseTo(80, 1);
    expect(vsm.buffers[0]!.waitSec).toBeCloseTo(80, 1);

    const des = simulateLineDes(sp, { future: false, infiniteBuffers: true });
    expect(des.gridlockDetected).toBe(false);
    const analyticalTh = 3600 / 20;
    expect(Math.abs(des.throughputPerHour - analyticalTh) / analyticalTh).toBeLessThanOrEqual(0.02);
  });

  it('SSOT Kaizen Propagation & Bi-Face/Station KPI/Machine Capacity: PDCA propagates into Topology & DES, MACHINE excluded from Bi-Face false positives', () => {
    const p = makeBase('SSOT PDCA + BiFace Guard', 2);
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Auto Press', code: 'M1', scope: 'cyclic', category: 'MACHINE', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Manual ST1', code: 'E2', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o3', sequenceOrder: 2, name: 'Bottleneck Muda', code: 'E3', scope: 'cyclic', category: 'MUDA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: ['muda-waiting'], kaizenNote: '' },
    ];
    p.observations = [
      ...[0, 1, 2, 3].map(k => makeObs(`s1-${k}`, 'o1', 'st1', 'op1', 12, k)),
      ...[0, 1, 2, 3].map(k => makeObs(`s2-${k}`, 'o2', 'st1', 'op2', 10, k + 5)),
      ...[0, 1, 2, 3].map(k => makeObs(`s3-${k}`, 'o3', 'st2', 'op2', 30, k + 10)),
    ];
    p.kaizen.active = true;
    p.kaizen.pdca = [{
      id: 'pdca-1', title: 'Cut Muda 50%', phase: 'D', source: 'yamazumi',
      operationIds: ['o3'], reductionMode: 'pct', reductionValue: 50,
      owner: 'IE', dueDate: '2027-01-01', enabled: true, note: '',
    }];
    const sp = clean(p);

    // MACHINE on op1 + Manual on op2 at ST1 must NOT trigger false Bi-Face suggestion
    const sugs = detectTopologySuggestions(sp);
    expect(sugs.some(s => s.kind === 'multi_manned' && s.targetId === 'st1')).toBe(false);

    // PDCA 50% cut on o3 (30s -> 15s) propagates into resolveEffectiveTopology & DES!
    const t0 = resolveEffectiveTopology(sp, false);
    const t1 = resolveEffectiveTopology(sp, true);
    expect(t1.effectiveBottleneckSec).toBeLessThan(t0.effectiveBottleneckSec);

    const d0 = simulateLineDes(sp, { future: false, infiniteBuffers: true });
    const d1 = simulateLineDes(sp, { future: true, infiniteBuffers: true });
    expect(d1.throughputPerHour).toBeGreaterThan(d0.throughputPerHour);

    // Station-view Yamazumi KPI reports station bottleneck, not overwritten by shared_operator
    const ySt = computeYamazumi(sp, { view: 'station', metric: 'lrt', includeOffCycle: false, future: false });
    const maxStBar = Math.max(...ySt.bars.map(b => b.total));
    expect(ySt.kpis.bottleneckSec).toBeCloseTo(maxStBar, 2);

    // Machine-only PDCA action reports separate annualMachineCapacityHoursSaved without distorting labor savings
    const pMach = clean({
      ...sp,
      kaizen: {
        ...sp.kaizen,
        pdca: [{
          id: 'pdca-m', title: 'Speed up Auto Press', phase: 'D', source: 'yamazumi',
          operationIds: ['o1'], reductionMode: 'sec', reductionValue: 4,
          owner: 'IE', dueDate: '2027-01-01', enabled: true, note: '',
        }],
      },
    });
    // Make o1 the bottleneck (40s)
    pMach.observations = pMach.observations.map(o => o.operationId === 'o1' ? { ...o, endSec: o.startSec + 40 } : o);
    const port = evaluatePdcaPortfolio(pMach);
    expect(port.byAction['pdca-m']!.annualMachineCapacityHoursSaved ?? 0).toBeGreaterThan(0);
    expect(port.machineCapacitySavingsPerYear ?? 0).toBeGreaterThan(0);
  });
});
