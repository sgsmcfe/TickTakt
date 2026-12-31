import { describe, it, expect } from 'vitest';
import { emptyProject } from '../../data/defaults';
import { sanitizeProject } from '../sanitizer';
import { analyze } from '../statistics';
import { simulateLineDes, sweepConwipCurve } from '../desSimulator';
import type { Observation, Project } from '../../types/domain';

const clean = (p: Project): Project => sanitizeProject(p).project!;

function makeObs(id: string, opId: string, stationId: string, operatorId: string, durationSec: number, idx: number, mudaTagIds: string[] = []): Observation {
  return {
    id,
    videoId: 'v1',
    operationId: opId,
    stationId,
    operatorId,
    startSec: idx * 30,
    endSec: idx * 30 + durationSec,
    batchMode: 'one_piece',
    batchSize: 1,
    mudaTagIds,
    kaizenNote: '',
    excluded: false,
    takeCode: `T${idx + 1}`,
  };
}

function buildLinearProject(nSamples = 4, includeWaitingMuda = false): Project {
  const p = emptyProject('Linear DES Test');
  p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 900, fileName: 'v1.mp4', isSyntheticDemo: true }];
  p.takt = { ...p.takt, mode: 'direct', taktSeconds: 25 };
  p.methodology = { ...p.methodology!, amortizeByStudyPieces: false, desExcludeWaitingMuda: true };
  p.operators = [
    { id: 'op1', name: 'Op 1', code: 'O1', color: '#3b82f6', role: 'line' },
    { id: 'op2', name: 'Op 2', code: 'O2', color: '#10b981', role: 'line' },
    { id: 'op3', name: 'Op 3', code: 'O3', color: '#f59e0b', role: 'line' },
  ];
  p.stations = [
    { id: 'st1', name: 'Station 1', code: 'S1', color: '#3b82f6', order: 0 },
    { id: 'st2', name: 'Station 2', code: 'S2', color: '#10b981', order: 1 },
    { id: 'st3', name: 'Station 3', code: 'S3', color: '#f59e0b', order: 2 },
  ];
  p.operations = [
    { id: 'o1', sequenceOrder: 0, name: 'Step 1', code: 'S1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    { id: 'o2', sequenceOrder: 1, name: 'Step 2', code: 'S2', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    { id: 'o3', sequenceOrder: 2, name: 'Step 3', code: 'S3', scope: 'cyclic', category: 'VA', defaultStationId: 'st3', defaultOperatorId: 'op3', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
  ];
  const obs: Observation[] = [];
  for (let i = 0; i < nSamples; i++) {
    obs.push(makeObs(`a-${i}`, 'o1', 'st1', 'op1', 12, i));
    // Bottleneck = 20s; if includeWaitingMuda, add 1 outlier-ish waiting spike of 26s (6s Waiting delta)
    obs.push(makeObs(`b-${i}`, 'o2', 'st2', 'op2', includeWaitingMuda && i === nSamples - 1 ? 26 : 20, i + 20, includeWaitingMuda && i === nSamples - 1 ? ['waiting'] : []));
    obs.push(makeObs(`c-${i}`, 'o3', 'st3', 'op3', 15, i + 40));
  }
  p.observations = obs;
  return clean(p);
}

describe('Universal DES Lite Engine (Lot 4)', () => {
  it('R2 & Little invariants: infinite-buffer TH_DES matches analytical bottleneck (<2%) and Little error < 5%', () => {
    const p = buildLinearProject(4, true);
    const a = analyze(p);
    const res = simulateLineDes(p, { infiniteBuffers: true, horizonPieces: 80, warmupPieces: 15 }, a);
    expect(res.gridlockDetected).toBe(false);
    // Analytical bottleneck = 20s -> 180 pcs/h
    const analyticalTh = 3600 / 20;
    expect(Math.abs(res.throughputPerHour - analyticalTh) / analyticalTh).toBeLessThan(0.02);
    expect(res.littleRelErrorPct).toBeLessThan(5);
  });

  it('T-line shared island (Op B) + finite buffer=5 produces walk/interference without deadlock', () => {
    const p = emptyProject('T-Line DES');
    p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 900, fileName: 'v1.mp4', isSyntheticDemo: true }];
    p.methodology = { ...p.methodology!, amortizeByStudyPieces: false };
    p.operators = [
      { id: 'opA', name: 'Op A', code: 'A', color: '#3b82f6', role: 'line' },
      { id: 'opAbis', name: 'Op A*', code: 'A*', color: '#0ea5e9', role: 'line' },
      { id: 'opB', name: 'Op B', code: 'B', color: '#10b981', role: 'line' },
    ];
    p.stations = [
      { id: 'stA', name: 'Poste A', code: 'A', color: '#3b82f6', order: 0 },
      { id: 'stAbis', name: 'Poste A*', code: 'A*', color: '#0ea5e9', order: 1 },
      { id: 'stB', name: 'Poste B', code: 'B', color: '#10b981', order: 2 },
      { id: 'stBbis', name: 'Poste B*', code: 'B*', color: '#14b8a6', order: 3 },
    ];
    p.layout.blocks = [
      { id: 'ba', type: 'station', refId: 'stA', label: 'A', x: 0, y: 0, width: 2, height: 2, accessSide: 'center', color: '#3b82f6' },
      { id: 'bab', type: 'station', refId: 'stAbis', label: 'A*', x: 0, y: 8, width: 2, height: 2, accessSide: 'center', color: '#0ea5e9' },
      { id: 'bb', type: 'station', refId: 'stB', label: 'B', x: 8, y: 4, width: 2, height: 2, accessSide: 'center', color: '#10b981' },
      { id: 'bbb', type: 'station', refId: 'stBbis', label: 'B*', x: 20, y: 4, width: 2, height: 2, accessSide: 'center', color: '#14b8a6' },
    ];
    p.operations = [
      { id: 'oa1', sequenceOrder: 0, name: 'Assy A', code: 'A1', scope: 'cyclic', category: 'VA', defaultStationId: 'stA', defaultOperatorId: 'opA', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'oa2', sequenceOrder: 1, name: 'Assy A*', code: 'A2', scope: 'cyclic', category: 'VA', defaultStationId: 'stAbis', defaultOperatorId: 'opAbis', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'ob1', sequenceOrder: 2, name: 'Test B', code: 'B1', scope: 'cyclic', category: 'VA', defaultStationId: 'stB', defaultOperatorId: 'opB', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'ob2', sequenceOrder: 3, name: 'Test B*', code: 'B2', scope: 'cyclic', category: 'VA', defaultStationId: 'stBbis', defaultOperatorId: 'opB', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    ];
    p.observations = [
      makeObs('t1', 'oa1', 'stA', 'opA', 20, 0),
      makeObs('t2', 'oa2', 'stAbis', 'opAbis', 20, 1),
      makeObs('t3', 'ob1', 'stB', 'opB', 10, 2),
      makeObs('t4', 'ob2', 'stBbis', 'opB', 10, 3),
    ];
    p.buffers = [
      { id: 'buf1', name: 'Buf A->B', fromStationId: 'stA', toStationId: 'stB', wipMin: 0, wipAvg: 5, wipMax: 5, maxCapacity: 5, transferBatchSize: 1, note: '' },
    ];
    p.flowGroups = [{
      id: 'fg-t',
      name: 'T-Branches',
      kind: 'or_parallel',
      branches: [
        { id: 'br1', name: 'A', flowShare: 0.5, stationIds: ['stA', 'stB'] },
        { id: 'br2', name: 'A*', flowShare: 0.5, stationIds: ['stAbis', 'stBbis'] },
      ],
    }];
    const sp = clean(p);
    const res = simulateLineDes(sp, { horizonPieces: 24, warmupPieces: 4 });
    expect(res.gridlockDetected).toBe(false);
    expect(res.throughputPerHour).toBeGreaterThan(0);
    expect(res.timeline.some(s => s.kind === 'walk')).toBe(true);
    expect(res.buffers.find(b => b.bufferId === 'buf1')?.capacity).toBe(5);
  });

  it('Y-line AND kitting records kittingWaitPct when branches are asymmetric (15s vs 35s)', () => {
    const p = emptyProject('Y-Line DES');
    p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 900, fileName: 'v1.mp4', isSyntheticDemo: true }];
    p.methodology = { ...p.methodology!, amortizeByStudyPieces: false };
    p.operators = [
      { id: 'op1', name: 'Op 1', code: 'O1', color: '#3b82f6', role: 'line' },
      { id: 'op2', name: 'Op 2', code: 'O2', color: '#10b981', role: 'line' },
      { id: 'op3', name: 'Op 3', code: 'O3', color: '#f59e0b', role: 'line' },
    ];
    p.stations = [
      { id: 'st1', name: 'B1', code: 'B1', color: '#3b82f6', order: 0 },
      { id: 'st2', name: 'B2', code: 'B2', color: '#10b981', order: 1 },
      { id: 'st3', name: 'Join', code: 'KJ', color: '#f59e0b', order: 2 },
    ];
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Sub 1', code: 'S1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Sub 2', code: 'S2', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o3', sequenceOrder: 2, name: 'Kit', code: 'KJ', scope: 'cyclic', category: 'VA', defaultStationId: 'st3', defaultOperatorId: 'op3', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['o1', 'o2'] },
    ];
    p.observations = [
      makeObs('k1', 'o1', 'st1', 'op1', 15, 0),
      makeObs('k2', 'o2', 'st2', 'op2', 35, 1),
      makeObs('k3', 'o3', 'st3', 'op3', 10, 2),
    ];
    p.flowGroups = [{
      id: 'fg-y',
      name: 'Kitting Y',
      kind: 'and_assembly',
      branches: [
        { id: 'b1', name: 'B1', stationIds: ['st1'] },
        { id: 'b2', name: 'B2', stationIds: ['st2'] },
      ],
    }];
    const sp = clean(p);
    const res = simulateLineDes(sp, { horizonPieces: 18, warmupPieces: 4 });
    expect(res.gridlockDetected).toBe(false);
    const joinSt = res.stations.find(s => s.stationId === 'st3');
    expect(joinSt?.kittingWaitPct).toBeGreaterThan(0);
  });

  it('CONWIP sweep is monotonically non-decreasing up to asymptotic ceiling with 0 deadlock', () => {
    const p = buildLinearProject(4, false);
    const sweep = sweepConwipCurve(p, { maxW: 8 });
    expect(sweep.points.length).toBe(8);
    expect(sweep.points.every(pt => !pt.gridlock)).toBe(true);
    for (let i = 1; i < sweep.points.length; i++) {
      expect(sweep.points[i]!.throughputPerHour).toBeGreaterThanOrEqual(sweep.points[i - 1]!.throughputPerHour - 0.5);
    }
    expect(sweep.points[sweep.points.length - 1]!.throughputPerHour).toBeLessThanOrEqual(sweep.asymptoticThroughputPerHour + 1);
  });

  it('R3 Bootstrap guard: refuses when N < 8 and returns seeded 95% CI when N >= 8', () => {
    const pSmall = buildLinearProject(4, false);
    const resSmall = simulateLineDes(pSmall, { mode: 'bootstrap' });
    expect(resSmall.bootstrapEligible).toBe(false);
    expect(resSmall.mode).toBe('deterministic');
    expect(resSmall.throughputCi95).toBeUndefined();
    expect(resSmall.bootstrapIneligibleReason).toContain('< 8');

    const pLarge = buildLinearProject(10, false);
    const resLarge = simulateLineDes(pLarge, { mode: 'bootstrap', replications: 12, seed: 123 });
    expect(resLarge.bootstrapEligible).toBe(true);
    expect(resLarge.mode).toBe('bootstrap');
    expect(resLarge.throughputCi95).toBeDefined();
    expect(resLarge.throughputCi95![0]).toBeLessThanOrEqual(resLarge.throughputPerHour);
    expect(resLarge.throughputCi95![1]).toBeGreaterThanOrEqual(resLarge.throughputPerHour);
  });

  it('Converging OR-parallel branches feeding a shared downstream station merge without gridlock', () => {
    const p = emptyProject('OR Convergence DES');
    p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 900, fileName: 'v1.mp4', isSyntheticDemo: true }];
    p.methodology = { ...p.methodology!, amortizeByStudyPieces: false };
    p.operators = [
      { id: 'op1', name: 'Op 1', code: 'O1', color: '#3b82f6', role: 'line' },
      { id: 'op2', name: 'Op 2', code: 'O2', color: '#0ea5e9', role: 'line' },
      { id: 'op3', name: 'Op 3', code: 'O3', color: '#10b981', role: 'line' },
      { id: 'op4', name: 'Op 4', code: 'O4', color: '#f59e0b', role: 'line' },
    ];
    p.stations = [
      { id: 'st1', name: 'Upstream', code: 'S1', color: '#3b82f6', order: 0 },
      { id: 'st2', name: 'Branch A', code: 'SA', color: '#0ea5e9', order: 1 },
      { id: 'st3', name: 'Branch B', code: 'SB', color: '#10b981', order: 2 },
      { id: 'st4', name: 'Shared Merge EOL', code: 'EOL', color: '#f59e0b', order: 3 },
    ];
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Prep', code: 'P1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Sub A', code: 'SA', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o3', sequenceOrder: 2, name: 'Sub B', code: 'SB', scope: 'cyclic', category: 'VA', defaultStationId: 'st3', defaultOperatorId: 'op3', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o4', sequenceOrder: 3, name: 'EOL Test', code: 'EOL', scope: 'cyclic', category: 'VA', defaultStationId: 'st4', defaultOperatorId: 'op4', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    ];
    p.observations = [
      makeObs('m1', 'o1', 'st1', 'op1', 10, 0),
      makeObs('m2', 'o2', 'st2', 'op2', 18, 1),
      makeObs('m3', 'o3', 'st3', 'op3', 18, 2),
      makeObs('m4', 'o4', 'st4', 'op4', 12, 3),
    ];
    p.flowGroups = [{
      id: 'fg-or',
      name: 'Branches OR',
      kind: 'or_parallel',
      branches: [
        { id: 'br-a', name: 'A', flowShare: 0.5, stationIds: ['st2'] },
        { id: 'br-b', name: 'B', flowShare: 0.5, stationIds: ['st3'] },
      ],
    }];
    const sp = clean(p);
    const res = simulateLineDes(sp, { horizonPieces: 40, warmupPieces: 10 });
    expect(res.gridlockDetected).toBe(false);
    expect(res.throughputPerHour).toBeGreaterThan(0);
    const mergeSt = res.stations.find(s => s.stationId === 'st4');
    expect(mergeSt?.kittingWaitPct).toBe(0);
  });

  it('V3-C1: never crashes with inputQueue undefined when 3 incompatible flowGroups overlap on the same stations', () => {
    const p = emptyProject('Stacked Presets');
    p.stations = [
      { id: 'st1', name: 'ST1', code: 'ST1', color: '#2563eb', order: 0 },
      { id: 'st2', name: 'ST2', code: 'ST2', color: '#0ea5e9', order: 1 },
      { id: 'st3', name: 'ST3', code: 'ST3', color: '#8b5cf6', order: 2 },
      { id: 'st4', name: 'ST4', code: 'ST4', color: '#10b981', order: 3 },
    ];
    p.operators = [
      { id: 'op1', name: 'OP1', code: 'OP1', color: '#2563eb', role: 'line' },
      { id: 'op2', name: 'OP2', code: 'OP2', color: '#0ea5e9', role: 'line' },
    ];
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Op1', code: 'O1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Op2', code: 'O2', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o3', sequenceOrder: 2, name: 'Op3', code: 'O3', scope: 'cyclic', category: 'VA', defaultStationId: 'st3', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o4', sequenceOrder: 3, name: 'Op4', code: 'O4', scope: 'cyclic', category: 'VA', defaultStationId: 'st4', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    ];
    p.observations = [
      makeObs('m1', 'o1', 'st1', 'op1', 5, 0),
      makeObs('m2', 'o2', 'st2', 'op1', 5, 5),
      makeObs('m3', 'o3', 'st3', 'op2', 5, 10),
      makeObs('m4', 'o4', 'st4', 'op2', 5, 15),
    ];
    p.flowGroups = [
      { id: 'fg1', name: 'T-Line', kind: 'or_parallel', branches: [{ id: 'b1', name: 'A', flowShare: 0.5, stationIds: ['st2'] }, { id: 'b2', name: 'B', flowShare: 0.5, stationIds: ['st3'] }] },
      { id: 'fg2', name: 'Twin', kind: 'parallel_lines', branches: [{ id: 'b3', name: 'A', flowShare: 0.5, stationIds: ['st2'] }, { id: 'b4', name: 'B', flowShare: 0.5, stationIds: ['st3'] }] },
      { id: 'fg3', name: 'Y-Line', kind: 'and_assembly', branches: [{ id: 'b5', name: 'A', qtyPerUnit: 1, stationIds: ['st2'] }, { id: 'b6', name: 'B', qtyPerUnit: 1, stationIds: ['st3'] }] },
    ];
    // Even without sanitizer (raw stacked groups)
    const rawRes = simulateLineDes(p, { horizonPieces: 20, warmupPieces: 5 });
    expect(Number.isFinite(rawRes.throughputPerHour)).toBe(true);
    // With sanitizer: deduplicates to last winning group
    const sanitized = clean(p);
    expect(sanitized.flowGroups).toHaveLength(1);
    expect(sanitized.flowGroups![0]!.id).toBe('fg3');
    const cleanRes = simulateLineDes(sanitized, { horizonPieces: 20, warmupPieces: 5 });
    expect(Number.isFinite(cleanRes.throughputPerHour)).toBe(true);
  });
});
