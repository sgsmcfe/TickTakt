import { describe, it, expect } from 'vitest';
import { emptyProject } from '../../data/defaults';
import { sanitizeProject } from '../sanitizer';
import { analyze } from '../statistics';
import { computeWelchHomogeneity, resolveEffectiveTopology, computeIntraStationMakespan } from '../topology';
import { computeYamazumi } from '../yamazumi';
import { computeVsm } from '../vsm';
import { computeSpaghetti } from '../spaghetti';
import { simulateLineDes } from '../desSimulator';
import type { Observation, Project } from '../../types/domain';

const clean = (p: Project): Project => sanitizeProject(p).project!;

function makeObs(id: string, opId: string, stationId: string, operatorId: string, durationSec: number, idx: number): Observation {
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
    mudaTagIds: [],
    kaizenNote: '',
    excluded: false,
    takeCode: `T${idx + 1}`,
  };
}

function buildTLineProject(): Project {
  const p = emptyProject('T-Line Parallel Test');
  p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 600, fileName: 'v1.mp4', isSyntheticDemo: true }];
  p.takt = { ...p.takt, mode: 'direct', taktSeconds: 30 };
  p.methodology = { ...p.methodology!, amortizeByStudyPieces: false };
  p.operators = [
    { id: 'opA', name: 'Op A', code: 'A', color: '#3b82f6', role: 'line' },
    { id: 'opAbis', name: 'Op A bis', code: 'A*', color: '#0ea5e9', role: 'line' },
    { id: 'opB', name: 'Op B', code: 'B', color: '#10b981', role: 'line' },
  ];
  p.stations = [
    { id: 'stA', name: 'Poste A', code: 'A', color: '#3b82f6', order: 0 },
    { id: 'stAbis', name: 'Poste A bis', code: 'A*', color: '#0ea5e9', order: 1 },
    { id: 'stB', name: 'Poste B', code: 'B', color: '#10b981', order: 2 },
    { id: 'stBbis', name: 'Poste B bis', code: 'B*', color: '#14b8a6', order: 3 },
  ];
  p.layout.blocks = [
    { id: 'blk-a', type: 'station', refId: 'stA', label: 'A', x: 0, y: 0, width: 2, height: 2, accessSide: 'center', color: '#3b82f6' },
    { id: 'blk-abis', type: 'station', refId: 'stAbis', label: 'A*', x: 0, y: 8, width: 2, height: 2, accessSide: 'center', color: '#0ea5e9' },
    { id: 'blk-b', type: 'station', refId: 'stB', label: 'B', x: 8, y: 4, width: 2, height: 2, accessSide: 'center', color: '#10b981' },
    { id: 'blk-bbis', type: 'station', refId: 'stBbis', label: 'B*', x: 16, y: 4, width: 2, height: 2, accessSide: 'center', color: '#14b8a6' },
  ];
  p.operations = [
    { id: 'op-a1', sequenceOrder: 0, name: 'Assemblage A', code: 'A1', scope: 'cyclic', category: 'VA', defaultStationId: 'stA', defaultOperatorId: 'opA', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    { id: 'op-a2', sequenceOrder: 1, name: 'Assemblage A bis', code: 'A2', scope: 'cyclic', category: 'VA', defaultStationId: 'stAbis', defaultOperatorId: 'opAbis', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', sameProcessAsOpId: 'op-a1' },
    { id: 'op-b1', sequenceOrder: 2, name: 'Test B', code: 'B1', scope: 'cyclic', category: 'VA', defaultStationId: 'stB', defaultOperatorId: 'opB', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['op-a1'] },
    { id: 'op-b2', sequenceOrder: 3, name: 'Test B bis', code: 'B2', scope: 'cyclic', category: 'VA', defaultStationId: 'stBbis', defaultOperatorId: 'opB', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['op-a2'], sameProcessAsOpId: 'op-b1' },
  ];
  p.observations = [
    makeObs('o1', 'op-a1', 'stA', 'opA', 20, 0),
    makeObs('o2', 'op-a1', 'stA', 'opA', 20, 1),
    makeObs('o3', 'op-a2', 'stAbis', 'opAbis', 20, 2),
    makeObs('o4', 'op-a2', 'stAbis', 'opAbis', 20, 3),
    makeObs('o5', 'op-b1', 'stB', 'opB', 20.32, 4),
    makeObs('o6', 'op-b1', 'stB', 'opB', 20.32, 5),
    makeObs('o7', 'op-b2', 'stBbis', 'opB', 20.32, 6),
    makeObs('o8', 'op-b2', 'stBbis', 'opB', 20.32, 7),
  ];
  p.buffers = [
    { id: 'buf-ab', name: 'Buffer A->B', afterOperationId: 'op-a1', fromStationId: 'stA', toStationId: 'stB', wipMin: 0, wipAvg: 5, wipMax: 10, maxCapacity: 10, transferBatchSize: 1, note: '' },
  ];
  p.flowGroups = [
    {
      id: 'fg-t',
      name: 'Branches T',
      kind: 'or_parallel',
      branches: [
        { id: 'br-a', name: 'Branche A', flowShare: 0.5, stationIds: ['stA', 'stB'] },
        { id: 'br-abis', name: 'Branche A bis', flowShare: 0.5, stationIds: ['stAbis', 'stBbis'] },
      ],
    },
  ];
  return clean(p);
}

describe('Generalized Parallel Topology Engine (Lot 2)', () => {
  it('computes T-line OR parallel piece-weighted cycle (20.32 s), VSM buffer wait, and Spaghetti walk', () => {
    const p = buildTLineProject();
    const a = analyze(p);

    const yam = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false }, a);
    const barOpA = yam.bars.find(b => b.key === 'opA');
    const barOpB = yam.bars.find(b => b.key === 'opB');
    // Branch A operator: 20s * 0.5 share = 10s piece-equivalent
    expect(barOpA?.total).toBeCloseTo(10, 2);
    // Shared central operator B: 20.32s * 0.5 + 20.32s * 0.5 = 20.32s
    expect(barOpB?.total).toBeCloseTo(20.32, 2);
    expect(yam.kpis.bottleneckSec).toBeCloseTo(20.32, 2);

    // Local branch cycle view: opA works at 20s/local unit, localTaktSec = 60s
    const yamLocal = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false, branchBasis: 'local' }, a);
    const barOpALocal = yamLocal.bars.find(b => b.key === 'opA');
    expect(barOpALocal?.total).toBeCloseTo(20, 2);
    expect(barOpALocal?.localTaktSec).toBeCloseTo(60, 2);

    // VSM buffer wait: 5 pcs * (pace / 0.5 share)
    const vsm = computeVsm(p, 'bottleneck', a);
    const bufAB = vsm.buffers.find(b => b.buffer.id === 'buf-ab');
    expect(bufAB?.waitSec).toBeCloseTo(5 * (20.32 / 0.5), 1);

    // Spaghetti cyclic walk: opB walks between stB and stBbis, weighted by branch flowShare (0.5)
    const spag = computeSpaghetti(p, { route: 'direct' }, a);
    expect(spag.byOperator['opB']).toBeGreaterThan(0);
    expect(Number.isFinite(spag.totalPerPiece)).toBe(true);
    expect(spag.cyclicPerPiece).toBeGreaterThan(0);
  });

  it('computes Y-line AND kitting assembly (full branch demand & critical path lead time)', () => {
    const p = emptyProject('Y-Line Kitting');
    p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 600, fileName: 'v1.mp4', isSyntheticDemo: true }];
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 60 };
    p.methodology = { ...p.methodology!, amortizeByStudyPieces: false };
    p.operators = [
      { id: 'op1', name: 'Op 1', code: 'O1', color: '#3b82f6', role: 'line' },
      { id: 'op2', name: 'Op 2', code: 'O2', color: '#10b981', role: 'line' },
    ];
    p.stations = [
      { id: 'st1', name: 'Branch 1', code: 'B1', color: '#3b82f6', order: 0 },
      { id: 'st2', name: 'Branch 2', code: 'B2', color: '#10b981', order: 1 },
      { id: 'st3', name: 'Kitting Join', code: 'KJ', color: '#f59e0b', order: 2 },
    ];
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Sub 1', code: 'S1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Sub 2', code: 'S2', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o3', sequenceOrder: 2, name: 'Final Kit', code: 'FK', scope: 'cyclic', category: 'VA', defaultStationId: 'st3', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['o1', 'o2'] },
    ];
    p.observations = [
      makeObs('a1', 'o1', 'st1', 'op1', 15, 0),
      makeObs('a2', 'o2', 'st2', 'op2', 35, 1),
      makeObs('a3', 'o3', 'st3', 'op1', 10, 2),
    ];
    p.flowGroups = [{
      id: 'fg-y',
      name: 'Kitting Y',
      kind: 'and_assembly',
      branches: [
        { id: 'b1', name: 'Sous-ens 1', qtyPerUnit: 1, stationIds: ['st1'] },
        { id: 'b2', name: 'Sous-ens 2', qtyPerUnit: 1, stationIds: ['st2'] },
      ],
    }];
    const sp = clean(p);
    const a = analyze(sp);
    const yam = computeYamazumi(sp, { view: 'operator', metric: 'lrt', includeOffCycle: false }, a);
    // In AND assembly, full demand flows through every branch
    expect(yam.bars.find(b => b.key === 'op1')?.total).toBeCloseTo(25, 2); // 15 + 10
    expect(yam.bars.find(b => b.key === 'op2')?.total).toBeCloseTo(35, 2);
    const vsm = computeVsm(sp, 'bottleneck', a);
    // Converging lead time takes critical path max(15, 35) + 10 = 45s
    expect(vsm.leadSec).toBeCloseTo(45, 1);
  });

  it('computes Bi-Face multi_manned station with and without internal PERT precedence', () => {
    const p = emptyProject('Bi-Face');
    p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 600, fileName: 'v1.mp4', isSyntheticDemo: true }];
    p.methodology = { ...p.methodology!, amortizeByStudyPieces: false };
    p.operators = [
      { id: 'op1', name: 'Gauche', code: 'G', color: '#3b82f6', role: 'line' },
      { id: 'op2', name: 'Droite', code: 'D', color: '#10b981', role: 'line' },
    ];
    p.stations = [
      { id: 'st1', name: 'Poste Bi-Face', code: 'BF', color: '#8b5cf6', order: 0, workMode: 'multi_manned' },
    ];
    p.operations = [
      { id: 'o1', sequenceOrder: 0, name: 'Côté G', code: 'G1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'o2', sequenceOrder: 1, name: 'Côté D', code: 'D1', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    ];
    p.observations = [
      makeObs('x1', 'o1', 'st1', 'op1', 18, 0),
      makeObs('x2', 'o2', 'st1', 'op2', 12, 1),
    ];
    const sp = clean(p);
    const a = analyze(sp);

    // Without internal precedence: parallel makespan = max(18, 12) = 18s
    const cpmNoPred = computeIntraStationMakespan(sp.operations, { o1: 18, o2: 12 }, false, sp);
    expect(cpmNoPred.makespanSec).toBeCloseTo(18, 2);
    expect(cpmNoPred.byOperator['op1']?.workSec).toBeCloseTo(18, 2);
    expect(cpmNoPred.byOperator['op2']?.workSec).toBeCloseTo(12, 2);

    const yam = computeYamazumi(sp, { view: 'station', metric: 'lrt', includeOffCycle: false }, a);
    expect(yam.bars.some(b => b.key === 'st1::op1')).toBe(true);
    expect(yam.bars.some(b => b.key === 'st1::op2')).toBe(true);
    expect(yam.kpis.bottleneckSec).toBeCloseTo(18, 2);

    // With internal precedence o1 -> o2: sequential makespan = 18 + 12 = 30s, op2 waits 18s
    const spPred = clean({
      ...sp,
      operations: sp.operations.map(o => o.id === 'o2' ? { ...o, predecessorIds: ['o1'] } : o),
    });
    const cpmWithPred = computeIntraStationMakespan(spPred.operations, { o1: 18, o2: 12 }, false, spPred);
    expect(cpmWithPred.makespanSec).toBeCloseTo(30, 2);
    expect(cpmWithPred.byOperator['op2']?.syncWaitSec).toBeCloseTo(18, 2);
  });

  it('handles Chaku-Chaku U-cell steady-state machine masking, 10% rework, and CONWIP ceiling', () => {
    const p = emptyProject('Chaku-Chaku + Rework + CONWIP');
    p.videos = [{ id: 'v1', name: 'Vid 1', durationSec: 600, fileName: 'v1.mp4', isSyntheticDemo: true }];
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 30 };
    p.methodology = { ...p.methodology!, amortizeByStudyPieces: false };
    p.conwipPallets = 4;
    p.operators = [{ id: 'op1', name: 'Cell Op', code: 'C1', color: '#3b82f6', role: 'line' }];
    p.stations = [
      { id: 'st1', name: 'CNC 1', code: 'M1', color: '#64748b', order: 0, reworkRatePct: 10 },
    ];
    p.operations = [
      { id: 'm1', sequenceOrder: 0, name: 'Usinage CNC', code: 'CNC', scope: 'cyclic', category: 'MACHINE', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      { id: 'l1', sequenceOrder: 1, name: 'Chargement/Déchargement', code: 'CH', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', maskedByMachineOpId: 'm1' },
    ];
    p.observations = [
      makeObs('o1', 'm1', 'st1', 'op1', 20, 0),
      makeObs('o2', 'l1', 'st1', 'op1', 8, 1),
    ];
    const sp = clean(p);
    const a = analyze(sp);
    const topo = resolveEffectiveTopology(sp, false, a);
    // 10% rework multiplies effective time by 1 / (1 - 0.1) = 1.1111...
    expect(topo.stationReworkFactor['st1']).toBeCloseTo(1 / 0.9, 4);
    // Machine masks l1 (8s <= 20s), so effective bottleneck is 20/0.9 = 22.22s
    expect(topo.effectiveBottleneckSec).toBeCloseTo(20 / 0.9, 2);
    expect(topo.bottleneckKind).not.toBe('conwip');

    // Tight CONWIP W=1 with 2 stations creates WIP ceiling above station bottleneck (T0 = 22.22 + 25 = 47.22s > 25s)
    const pTight = clean({
      ...sp,
      conwipPallets: 1,
      stations: [
        ...sp.stations,
        { id: 'st2', name: 'CNC 2', code: 'M2', color: '#64748b', order: 1 },
      ],
      operations: [
        ...sp.operations,
        { id: 'm2', sequenceOrder: 2, name: 'Finition', code: 'FN', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
      ],
      observations: [
        ...sp.observations,
        makeObs('o3', 'm2', 'st2', 'op1', 25, 2),
      ],
    });
    const topoTight = resolveEffectiveTopology(pTight, false, analyze(pTight));
    expect(topoTight.bottleneckKind).toBe('conwip');
    expect(topoTight.effectiveBottleneckSec).toBeGreaterThan(40);
  });

  it('detects Welch t-test drift (29.7 s vs 24.9 s) without variance pooling', () => {
    const p = buildTLineProject();
    const a1Vals = [29.4, 29.8, 30.1, 29.5, 29.7];
    const a2Vals = [24.2, 25.5, 24.8, 25.1, 24.9];
    p.observations = [
      ...a1Vals.map((v, i) => makeObs(`w1-${i}`, 'op-a1', 'stA', 'opA', v, i)),
      ...a2Vals.map((v, i) => makeObs(`w2-${i}`, 'op-a2', 'stAbis', 'opAbis', v, i + 10)),
    ];
    const sp = clean(p);
    const welch = computeWelchHomogeneity(sp, analyze(sp));
    expect(welch.length).toBeGreaterThanOrEqual(1);
    const g = welch[0]!;
    expect(g.driftDetected).toBe(true);
    expect(g.pValue).toBeLessThan(0.01);
    expect(g.relDeltaPct).toBeGreaterThan(15);
    expect(g.slowestOpId).toBe('op-a1');
    expect(g.fastestOpId).toBe('op-a2');
  });

  it('matches VSM KPI waitSec to diagram buffer wait (WIP * pace / branchShare) on 50%/50% OU branches & uses human station names in DES buffers', () => {
    const p = buildTLineProject();
    // In buildTLineProject, buf-ab has wipAvg=5 on 50% branch (stA -> stB), pace = 20.32s => wait = 5 * (20.32 / 0.5) = 203.2s
    const a = analyze(p);
    const vsm = computeVsm(p, 'bottleneck', a);
    const bufAB = vsm.buffers.find(b => b.buffer.id === 'buf-ab');
    expect(bufAB?.waitSec).toBeCloseTo(203.2, 1);
    expect(vsm.waitSec).toBeCloseTo(203.2, 1);

    // DES auto-generated buffers use human station names rather than raw station IDs
    const des = simulateLineDes(p, { horizonPieces: 40, seed: 1, future: false });
    expect(des.buffers.length).toBeGreaterThan(0);
    for (const buf of des.buffers) {
      expect(buf.name.startsWith('st')).toBe(false);
    }
  });
});
