import { describe, it, expect } from 'vitest';
import { computePert, wouldCreateCycle, checkPrecedenceViolations } from '../pert';
import { standardGantt } from '../gantt';
import { autoBalanceSharedZones } from '../yamazumi';
import { emptyProject } from '../../data/defaults';
import { sanitizeProject } from '../sanitizer';
import type { Project } from '../../types/domain';

function buildDiamond() {
  const p = emptyProject('PERT Test');
  p.operators = [
    { id: 'op1', name: 'Operator 1', code: 'O1', color: '#10b981', role: 'line' },
    { id: 'op2', name: 'Operator 2', code: 'O2', color: '#3b82f6', role: 'line' },
  ];
  p.stations = [
    { id: 'st1', name: 'Station 1', code: 'ST1', color: '#0ea5e9', order: 0 },
    { id: 'st2', name: 'Station 2', code: 'ST2', color: '#f59e0b', order: 1, sharedOperatorIds: ['op1', 'op2'] },
  ];
  // Diamond: A (10s) -> B (20s) -> D (5s) [critical = 35s]
  //          A (10s) -> C (8s)  -> D (5s) [slack = 12s]
  p.operations = [
    { id: 'A', sequenceOrder: 0, name: 'Op A', code: 'A', scope: 'cyclic', category: 'VA', defaultStationId: 'st1', defaultOperatorId: 'op1', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '' },
    { id: 'B', sequenceOrder: 1, name: 'Op B', code: 'B', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['A'] },
    { id: 'C', sequenceOrder: 2, name: 'Op C', code: 'C', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['A'] },
    { id: 'D', sequenceOrder: 3, name: 'Op D', code: 'D', scope: 'cyclic', category: 'VA', defaultStationId: 'st2', defaultOperatorId: 'op2', batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['B', 'C'] },
  ];
  p.observations = [
    { id: 'oA1', videoId: 'v1', operationId: 'A', stationId: 'st1', operatorId: 'op1', startSec: 0, endSec: 10, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
    { id: 'oA2', videoId: 'v1', operationId: 'A', stationId: 'st1', operatorId: 'op1', startSec: 10, endSec: 20, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
    { id: 'oB1', videoId: 'v1', operationId: 'B', stationId: 'st2', operatorId: 'op2', startSec: 0, endSec: 20, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
    { id: 'oB2', videoId: 'v1', operationId: 'B', stationId: 'st2', operatorId: 'op2', startSec: 20, endSec: 40, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
    { id: 'oC1', videoId: 'v1', operationId: 'C', stationId: 'st2', operatorId: 'op2', startSec: 0, endSec: 8, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
    { id: 'oC2', videoId: 'v1', operationId: 'C', stationId: 'st2', operatorId: 'op2', startSec: 8, endSec: 16, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
    { id: 'oD1', videoId: 'v1', operationId: 'D', stationId: 'st2', operatorId: 'op2', startSec: 0, endSec: 5, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
    { id: 'oD2', videoId: 'v1', operationId: 'D', stationId: 'st2', operatorId: 'op2', startSec: 5, endSec: 10, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
  ];
  return p;
}

describe('PERT / CPM & Shared Baton Zones', () => {
  it('computes ES/EF/LS/LF, slack, critical path, and prevents cycles', () => {
    const p = buildDiamond();
    const res = computePert(p);
    expect(res.projectDurationSec).toBeCloseTo(35, 6);
    expect(res.criticalPathIds).toEqual(['A', 'B', 'D']);
    expect(res.nodeMap['C']!.slack).toBeCloseTo(12, 6);
    expect(res.nodeMap['C']!.critical).toBe(false);
    expect(res.nodeMap['D']!.es).toBeCloseTo(30, 6);
    expect(res.nodeMap['D']!.ef).toBeCloseTo(35, 6);
    expect(wouldCreateCycle(p.operations, 'D', 'A')).toBe(true);
    expect(wouldCreateCycle(p.operations, 'B', 'C')).toBe(false);
  });

  it('blocks downstream SWCT operation until predecessor finishes, and lifts block when a WIP buffer decouples them', () => {
    const p = buildDiamond();
    // Without buffer: Op B (on op2) must wait 10s for Op A (on op1) to finish
    const gBlocked = standardGantt(p, 'operator');
    const lane2 = gBlocked.lanes.find(l => l.key === 'op2')!;
    const itemB = lane2.items.find(i => i.operationId === 'B')!;
    expect(itemB.start).toBeCloseTo(10, 6);
    expect(itemB.waitSec).toBeCloseTo(10, 6);
    expect(gBlocked.totalWaitSec).toBeCloseTo(10, 6);

    // Add WIP buffer after Op A -> lifts steady-state blocking!
    p.buffers.push({ id: 'buf1', name: 'Buf ST1-ST2', afterOperationId: 'A', wipMin: 2, wipAvg: 4, wipMax: 6, maxCapacity: 10, transferBatchSize: 1, note: '' });
    const gBuffered = standardGantt(p, 'operator');
    const itemB2 = gBuffered.lanes.find(l => l.key === 'op2')!.items.find(i => i.operationId === 'B')!;
    expect(itemB2.start).toBeCloseTo(0, 6);
    expect(itemB2.waitSec).toBeUndefined();
    expect(itemB2.decoupledByBuffer).toBe('Buf ST1-ST2');
    expect(gBuffered.totalWaitSec).toBe(0);

    // PERT with respectBuffers=true also sees decoupled edges
    const pertBuf = computePert(p, undefined, { respectBuffers: true });
    expect(pertBuf.decoupledEdgeCount).toBe(2); // A->B and A->C
    expect(pertBuf.projectDurationSec).toBeCloseTo(25, 6); // B(20) + D(5)
  });

  it('flags Yamazumi precedence violations when B is placed before A (unless buffered)', () => {
    const p = buildDiamond();
    const v1 = checkPrecedenceViolations(p, { A: 'op2', B: 'op1', C: 'op2', D: 'op2' }, { op1: 0, op2: 1 }, k => k);
    expect(v1.length).toBe(1);
    expect(v1[0]!.fromId).toBe('A');
    expect(v1[0]!.toId).toBe('B');

    p.buffers.push({ id: 'buf1', name: 'Buf', afterOperationId: 'A', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 5, transferBatchSize: 1, note: '' });
    const v2 = checkPrecedenceViolations(p, { A: 'op2', B: 'op1', C: 'op2', D: 'op2' }, { op1: 0, op2: 1 }, k => k);
    expect(v2.length).toBe(0);
  });

  it('auto-balances Shared Baton Zone tasks to whichever eligible operator has free time', () => {
    const p = buildDiamond();
    // Fixed load: op1 has A=10s; op2 has 0s. Shared ST2 ops: B=20s (after A), C=8s (after A), D=5s (after B & C).
    // Auto-balance assigns B->op2 (op1=10, op2=20), C->op1 (op1=18, op2=20), and D->op2 to respect unbuffered B->D precedence!
    const moves = autoBalanceSharedZones(p, { metric: 'lrt', includeOffCycle: false });
    expect(moves['B']).toBe('op2');
    expect(moves['C']).toBe('op1');
    expect(moves['D']).toBe('op2');
  });

  it('propagates Sim Buffers and Simulation buffer removals into Future PERT & SWCT while protecting Current baseline', () => {
    const p = buildDiamond();
    // 1. Adding a Sim Buffer after Op A decouples A->B in Future SWCT & PERT while Current stays blocked
    const withSimBuf: Project = {
      ...p,
      kaizen: {
        ...p.kaizen,
        active: true,
        simBuffers: [{ id: 'sb1', name: 'Sim Buffer A', afterOperationId: 'A', wipMin: 1, wipAvg: 3, wipMax: 4, maxCapacity: 10, transferBatchSize: 1, note: '' }],
      },
    };
    const swCurBlocked = standardGantt(withSimBuf, 'operator', undefined, { future: false });
    expect(swCurBlocked.totalWaitSec).toBeCloseTo(10, 6);
    const swFutDecoupled = standardGantt(withSimBuf, 'operator', undefined, { future: true });
    expect(swFutDecoupled.totalWaitSec).toBe(0);
    expect(swFutDecoupled.decoupledEdges.length).toBe(2);
    expect(computePert(withSimBuf, undefined, { future: false, respectBuffers: true }).decoupledEdgeCount).toBe(0);
    expect(computePert(withSimBuf, undefined, { future: true, respectBuffers: true }).decoupledEdgeCount).toBe(2);

    // 2. Removing a measured buffer in Simulation (or setting Sim WIP to 0) re-enables blocking in Future while Current stays decoupled
    const withBaseBuf: Project = {
      ...p,
      buffers: [{ id: 'b1', name: 'Measured Buf', afterOperationId: 'A', wipMin: 1, wipAvg: 4, wipMax: 6, maxCapacity: 10, transferBatchSize: 1, note: '' }],
    };
    const removedInSim: Project = {
      ...withBaseBuf,
      kaizen: { ...withBaseBuf.kaizen, active: true, vsmBufferOverrides: { b1: null } },
    };
    expect(standardGantt(removedInSim, 'operator', undefined, { future: false }).totalWaitSec).toBe(0);
    expect(standardGantt(removedInSim, 'operator', undefined, { future: true }).totalWaitSec).toBeCloseTo(10, 6);
    expect(checkPrecedenceViolations(removedInSim, { A: 'op2', B: 'op1', C: 'op2', D: 'op2' }, { op1: 0, op2: 1 }, k => k, false)).toHaveLength(0);
    expect(checkPrecedenceViolations(removedInSim, { A: 'op2', B: 'op1', C: 'op2', D: 'op2' }, { op1: 0, op2: 1 }, k => k, true)).toHaveLength(1);

    const zeroWipInSim: Project = {
      ...withBaseBuf,
      kaizen: { ...withBaseBuf.kaizen, active: true, vsmBufferOverrides: { b1: { wipAvg: 0 } } },
    };
    expect(standardGantt(zeroWipInSim, 'operator', undefined, { future: false }).totalWaitSec).toBe(0);
    expect(standardGantt(zeroWipInSim, 'operator', undefined, { future: true }).totalWaitSec).toBeCloseTo(10, 6);
  });

  it('isolates simulation-only simPredecessors without mutating measured operations, propagates to SWCT, supports Mixed-Model variants, and sanitizes cleanly', () => {
    const p = buildDiamond();
    // Measured diamond: A(10)->B(20)->D(5) = 35s
    // Simulation overrides: remove D's dependency on B (keep only C(8)), and apply 50/50 variant on C (1.0 / 2.0 => 1.5x => 12s)
    const simProj: Project = {
      ...p,
      variants: [
        { id: 'v1', code: 'STD', name: 'Std', mixPct: 50, opMultipliers: {} },
        { id: 'v2', code: 'PRO', name: 'Pro', mixPct: 50, opMultipliers: { C: 2 } },
      ],
      kaizen: {
        ...p.kaizen,
        active: true,
        simPredecessors: { B: [], D: ['C'] },
      },
    };

    const pertMeas = computePert(simProj, undefined, { future: false });
    const pertSim = computePert(simProj, undefined, { future: true });

    // Measured baseline untouched (35s, D still depends on B & C)
    expect(pertMeas.projectDurationSec).toBeCloseTo(35, 6);
    expect(pertMeas.nodeMap['D']!.predecessorIds).toEqual(['B', 'C']);

    // Simulation reflects simPredecessors (A(10) -> C(12) -> D(5) = 27s; B(20) has no predecessor)
    expect(pertSim.nodeMap['C']!.durationSec).toBeCloseTo(12, 6);
    expect(pertSim.nodeMap['B']!.predecessorIds).toEqual([]);
    expect(pertSim.nodeMap['D']!.predecessorIds).toEqual(['C']);
    expect(pertSim.projectDurationSec).toBeCloseTo(27, 6);

    // SWCT & checkPrecedenceViolations respect simPredecessors in future mode only
    const swMeas = standardGantt(simProj, 'operator', undefined, { future: false });
    const swSim = standardGantt(simProj, 'operator', undefined, { future: true });
    expect(swMeas.totalWaitSec).toBeCloseTo(10, 6);
    expect(swSim.totalWaitSec).toBeCloseTo(0, 6);
    expect(swMeas.lanes.find(l => l.key === 'op2')!.items.find(i => i.operationId === 'B')!.start).toBeCloseTo(10, 6);
    expect(swSim.lanes.find(l => l.key === 'op2')!.items.find(i => i.operationId === 'B')!.start).toBeCloseTo(0, 6);
    expect(checkPrecedenceViolations(simProj, { A: 'op1', B: 'op2', C: 'op1', D: 'op1' }, { op1: 0, op2: 1 }, k => k, false)).toHaveLength(1);
    expect(checkPrecedenceViolations(simProj, { A: 'op1', B: 'op2', C: 'op1', D: 'op1' }, { op1: 0, op2: 1 }, k => k, true)).toHaveLength(0);

    // Sanitizer strips orphan IDs and self-loops from simPredecessors
    const dirty: Project = {
      ...simProj,
      kaizen: { ...simProj.kaizen, simPredecessors: { D: ['C', 'D', 'orphan-op'], orphan: ['A'] } },
    };
    const { project: clean } = sanitizeProject(dirty);
    expect(clean?.kaizen.simPredecessors).toEqual({ D: ['C'] });
  });
});
