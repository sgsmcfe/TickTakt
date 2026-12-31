import { describe, it, expect } from 'vitest';
import { astar, buildGrid, accessCell, computeSpaghetti, directPath, cellMeters, normalizeBlock, CELL_M } from '../spaghetti';
import { computeVsm } from '../vsm';
import { addSimBuffer, updateSimMeasuredBuffer, removeSimMeasuredBuffer, applySimVsmHalfWip, applySimVsmOnePiece } from '../../state/actions';
import { buildDemoProject, buildDemoProjectB } from '../../data/demoProject';
import { block, obs, op, proj } from './helpers';
import type { Project } from '../../types/domain';

const layoutProj = (): Project => {
  const p = proj();
  p.layout.gridCols = 40; p.layout.gridRows = 20;
  p.stations = [{ id: 's1', name: 'S1', code: '', color: '', order: 1 }, { id: 's2', name: 'S2', code: '', color: '', order: 2 }, { id: 's3', name: 'S3', code: '', color: '', order: 3 }];
  p.locations = [{ id: 'l1', name: 'Rack', code: '', kind: 'rack', isOffProcess: false, color: '' }, { id: 'l2', name: 'Super', code: '', kind: 'supermarket', isOffProcess: true, color: '' }];
  p.operators = [{ id: 'o1', name: 'O1', code: '', color: '', role: 'line' }];
  p.layout.blocks = [block('b1', 'station', 's1', 2, 2, 4, 3, 'bottom'), block('b2', 'station', 's2', 30, 2, 4, 3, 'bottom'), block('b3', 'station', 's3', 16, 2, 4, 3, 'bottom'), block('bl', 'location', 'l1', 2, 14, 4, 3, 'top'), block('bs', 'location', 'l2', 30, 14, 4, 3, 'top')];
  return p;
};

describe('grid geometry', () => {
  it('cell size: 0.25 m vs 1 ft', () => {
    expect(CELL_M.metric_25cm).toBe(0.25); expect(CELL_M.imperial_1ft).toBeCloseTo(0.3048, 4);
    expect(cellMeters({ ...layoutProj().layout, unitSystem: 'imperial_1ft' })).toBeCloseTo(0.3048, 4);
  });
  it('normalizeBlock clamps out-of-bounds & degenerate blocks', () => {
    const b = normalizeBlock(block('x', 'obstacle', undefined, -5, 99, 0, 500), 10, 10);
    expect(b.x).toBe(0); expect(b.width).toBe(1); expect(b.height).toBe(10); expect(b.y).toBe(0);
    expect(normalizeBlock(block('y', 'obstacle', undefined, NaN, NaN, NaN, NaN), 10, 10)).toMatchObject({ x: 0, y: 0, width: 1, height: 1 });
  });
  it('access cell sits outside the footprint on the chosen side', () => {
    const g = buildGrid(layoutProj().layout);
    const b = block('b', 'station', 's1', 10, 5, 4, 4, 'bottom');
    expect(accessCell(b, g)).toEqual({ x: 12, y: 9 }); expect(accessCell({ ...b, accessSide: 'top' }, g)).toEqual({ x: 12, y: 4 });
    expect(accessCell({ ...b, accessSide: 'left' }, g)).toEqual({ x: 9, y: 7 }); expect(accessCell({ ...b, accessSide: 'right' }, g)).toEqual({ x: 14, y: 7 });
    expect(accessCell({ ...b, accessSide: 'center' }, g)).toEqual({ x: 12, y: 7 });
    expect(accessCell(block('e', 'station', 's1', 0, 0, 2, 2, 'top'), g)).toEqual({ x: 1, y: 0 }); // clamped into the grid
  });
});

describe('A* pathfinding', () => {
  const open = (c: number, r: number) => ({ cols: c, rows: r, blocked: new Uint8Array(c * r) });
  it('straight and diagonal distances', () => {
    expect(astar(open(20, 20), { x: 0, y: 0 }, { x: 10, y: 0 }, 0.25).meters).toBeCloseTo(2.5, 9);
    expect(astar(open(20, 20), { x: 0, y: 0 }, { x: 5, y: 5 }, 1).meters).toBeCloseTo(5 * Math.SQRT2, 9);
    expect(astar(open(20, 20), { x: 3, y: 3 }, { x: 3, y: 3 }, 1)).toMatchObject({ meters: 0, blocked: false });
  });
  it('routes around a wall and is never shorter than the straight line', () => {
    const g = open(30, 15); for (let y = 0; y < 12; y++) g.blocked[y * 30 + 15] = 1; // wall with a gap at y>=12
    const r = astar(g, { x: 5, y: 3 }, { x: 25, y: 3 }, 0.25);
    expect(r.blocked).toBe(false); expect(r.meters).toBeGreaterThan(directPath({ x: 5, y: 3 }, { x: 25, y: 3 }, 0.25).meters);
    for (const p of r.points) expect(g.blocked[p.y * 30 + p.x]).toBe(0);
  });
  it('never cuts a blocked corner diagonally', () => {
    const g = open(5, 5); g.blocked[1 * 5 + 2] = 1; g.blocked[2 * 5 + 1] = 1; // diagonal squeeze between (2,1) and (1,2)
    const r = astar(g, { x: 1, y: 1 }, { x: 2, y: 2 }, 1);
    expect(r.meters).toBeGreaterThan(Math.SQRT2 + 1e-9);
  });
  it('fully walled-off goal terminates fast with a flagged direct fallback', () => {
    const g = open(60, 60); for (let i = 20; i <= 40; i++) { g.blocked[20 * 60 + i] = 1; g.blocked[40 * 60 + i] = 1; g.blocked[i * 60 + 20] = 1; g.blocked[i * 60 + 40] = 1; }
    const t0 = performance.now(); const r = astar(g, { x: 30, y: 30 }, { x: 2, y: 2 }, 0.25);
    expect(performance.now() - t0).toBeLessThan(500); expect(r.blocked).toBe(true); expect(Number.isFinite(r.meters)).toBe(true);
  });
  it('200×200 grid performance and a path through a maze-like obstacle field', () => {
    const g = open(200, 200); for (let x = 20; x < 180; x += 20) for (let y = 0; y < 180; y++) g.blocked[(x % 40 === 0 ? y : 199 - y) * 200 + x] = 1;
    const t0 = performance.now(); const r = astar(g, { x: 1, y: 1 }, { x: 198, y: 198 }, 0.25);
    expect(performance.now() - t0).toBeLessThan(1500); expect(Number.isFinite(r.meters)).toBe(true); expect(r.meters).toBeGreaterThan(0);
  });
  it('goal inside a block footprint is still reachable (start/goal cells forced walkable)', () => {
    const g = open(10, 10); g.blocked[5 * 10 + 5] = 1;
    expect(astar(g, { x: 0, y: 0 }, { x: 5, y: 5 }, 1).blocked).toBe(false);
  });
});

describe('Spaghetti trips & frequency weighting', () => {
  const withObs = (p: Project) => {
    p.operations = [op('a', 1, { defaultOperatorId: 'o1' }), op('b', 2, { defaultOperatorId: 'o1' })];
    for (let k = 0; k < 4; k++) {
      p.observations.push(obs(`a${k}`, 'a', 'o1', k * 100, k * 100 + 10, { stationId: 's1', cycleIndex: k }));
      p.observations.push(obs(`b${k}`, 'b', 'o1', k * 100 + 20, k * 100 + 30, { stationId: 's2', cycleIndex: k }));
    }
    return p;
  };
  it('extracts A→B and next-cycle B→A trips per operator, in direct mode distance', () => {
    const p = withObs(layoutProj()); const r = computeSpaghetti(p, { route: 'direct' });
    expect(r.cycleCount).toBe(4); expect(r.tripCount).toBe(7); // 4 x s1→s2 + 3 x s2→s1
    const d = directPath({ x: 4, y: 5 }, { x: 32, y: 5 }, 0.25).meters; // access cells bottom of each block
    expect(r.cyclicMeters).toBeCloseTo(7 * d, 6); expect(r.cyclicPerPiece).toBeCloseTo((7 * d) / 4, 6);
    expect(r.corridors[0]).toMatchObject({ trips: 7 });
  });
  it('1 ft grid scales distances by 0.3048/0.25', () => {
    const p = withObs(layoutProj()); const m = computeSpaghetti(p, { route: 'direct' }).cyclicMeters;
    p.layout.unitSystem = 'imperial_1ft'; expect(computeSpaghetti(p, { route: 'direct' }).cyclicMeters).toBeCloseTo(m * (0.3048 / 0.25), 6);
  });
  it('A* with an obstacle is longer than direct', () => {
    const p = withObs(layoutProj()); p.layout.blocks.push(block('wall', 'obstacle', undefined, 15, 0, 3, 8, 'center'));
    p.layout.blocks = p.layout.blocks.filter(b => b.id !== 'b3');
    expect(computeSpaghetti(p, { route: 'astar' }).cyclicMeters).toBeGreaterThan(computeSpaghetti(p, { route: 'direct' }).cyclicMeters);
  });
  it('uses location when tagged and skips nodes without a layout block', () => {
    const p = withObs(layoutProj()); p.observations[0]!.locationId = 'l1';
    expect(computeSpaghetti(p, { route: 'direct' }).trips.some(t => t.fromNode === 'l1' || t.toNode === 'l1')).toBe(true);
    p.layout.blocks = p.layout.blocks.filter(b => b.refId !== 's2');
    const r = computeSpaghetti(p, { route: 'direct' }); expect(r.unmappedTrips).toBeGreaterThan(0); expect(r.tripCount).toBeLessThan(7);
  });
  it('off-cycle round trip is frequency weighted (every X pieces and per time interval)', () => {
    const p = withObs(layoutProj()); p.takt.taktSeconds = 25;
    p.operations.push(op('r', 3, { scope: 'off_cycle', defaultOperatorId: 'o1', defaultLocationId: 'l2', frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 50, timeIntervalSec: 1, manualDurationSec: 100, originStationId: 's2' } }));
    const r = computeSpaghetti(p, { route: 'direct' });
    const rt = 2 * directPath({ x: 32, y: 5 }, { x: 32, y: 13 }, 0.25).meters;
    expect(r.offCyclePerPiece).toBeCloseTo(rt / 50, 6); expect(r.totalPerPiece).toBeCloseTo(r.cyclicPerPiece + rt / 50, 6);
    expect(computeSpaghetti(p, { route: 'direct', includeOffCycle: false }).offCyclePerPiece).toBe(0);
    p.operations[2]!.frequencyConfig = { mode: 'per_time_interval', piecesInterval: 1, timeIntervalSec: 28800, manualDurationSec: 100, originStationId: 's2' };
    expect(computeSpaghetti(p, { route: 'direct' }).offCyclePerPiece).toBeCloseTo((rt * 25) / 28800, 6);
  });
  it('per-shift extrapolation = per-piece × (net shift / takt)', () => {
    const p = withObs(layoutProj()); p.takt.taktSeconds = 30; const r = computeSpaghetti(p, { route: 'direct' });
    expect(r.perShift).toBeCloseTo(r.totalPerPiece * (27000 / 30), 6);
    p.takt.taktSeconds = 0; expect(computeSpaghetti(p, { route: 'direct' }).perShift).toBe(0);
  });
  it('filters by operator, video and cycle window', () => {
    const p = withObs(layoutProj());
    expect(computeSpaghetti(p, { route: 'direct', operatorIds: ['nobody'] }).tripCount).toBe(0);
    expect(computeSpaghetti(p, { route: 'direct', videoId: 'other' }).tripCount).toBe(0);
    expect(computeSpaghetti(p, { route: 'direct', cycleFrom: 1, cycleTo: 1 }).tripCount).toBe(1);
  });
  it('empty / single-block layouts do not crash', () => {
    expect(computeSpaghetti(proj(), { route: 'astar' }).totalPerPiece).toBe(0);
    const p = layoutProj(); p.layout.blocks = [p.layout.blocks[0]!]; expect(computeSpaghetti(withObs(p), { route: 'astar' }).tripCount).toBe(0);
  });
  it('start node equals end node produces no trip', () => {
    const p = layoutProj(); p.operations = [op('a', 1)];
    p.observations = [obs('1', 'a', 'o1', 0, 5, { stationId: 's1' }), obs('2', 'a', 'o1', 6, 9, { stationId: 's1' })];
    expect(computeSpaghetti(p, { route: 'astar' }).tripCount).toBe(0);
  });
  it('demo project: A* around the conveyor, off-cycle trips weighted', () => {
    const d = buildDemoProject(); const r = computeSpaghetti(d, { route: 'astar' });
    expect(r.tripCount).toBeGreaterThan(20); expect(r.offCyclePerPiece).toBeGreaterThan(0); expect(r.blockedPaths).toBe(0);
    expect(computeSpaghetti(d, { route: 'astar' }).cyclicMeters).toBeGreaterThanOrEqual(computeSpaghetti(d, { route: 'direct' }).cyclicMeters - 1e-9);
  });
  it('simulates kaizen.layoutBlocks, Water Spider / eliminateMuda, and corridor walking PDCAs without altering measured baseline', () => {
    const p = layoutProj();
    p.operators.push({ id: 'o2', name: 'O2', code: '', color: '', role: 'line' });
    p.layout.blocks.push(block('obs1', 'obstacle', undefined, 14, 1, 2, 10, 'bottom'));
    p.operations = [
      op('a', 1, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('b', 2, { category: 'VA', defaultStationId: 's2', defaultOperatorId: 'o1' }),
      op('w', 3, { category: 'MUDA', defaultStationId: 's3', defaultOperatorId: 'o1' }),
      op('off', 4, { scope: 'off_cycle', category: 'NNVA', defaultOperatorId: 'o1', defaultLocationId: 'l2', frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 10, timeIntervalSec: 1, manualDurationSec: 30, originStationId: 's2' } }),
    ];
    p.observations = [
      obs('1', 'a', 'o1', 0, 5, { stationId: 's1', cycleIndex: 1 }),
      obs('2', 'b', 'o1', 5, 10, { stationId: 's2', cycleIndex: 1 }),
      obs('3', 'w', 'o1', 10, 14, { stationId: 's3', cycleIndex: 1 }),
    ];
    const base = computeSpaghetti(p, { route: 'astar' });

    // Remove obstacle in kaizen.layoutBlocks + add Water Spider + eliminate MUDA
    p.kaizen.active = true;
    p.kaizen.virtualBars = [{ id: 'ws-1', name: 'Water Spider' }];
    p.kaizen.moves = { off: 'ws-1' };
    p.kaizen.eliminateMuda = true;
    p.kaizen.layoutBlocks = p.layout.blocks.filter(b => b.id !== 'obs1').map(b => (b.refId === 's2' ? { ...b, x: 10, y: 2 } : b));

    const sim = computeSpaghetti(p, { route: 'astar', future: true });
    expect(sim.simLayoutActive).toBe(true);
    expect(sim.totalPerPiece).toBeLessThan(base.totalPerPiece);
    expect(sim.byOperator['ws-1']).toBeGreaterThan(0);
    // Measured baseline remains untouched!
    expect(computeSpaghetti(p, { route: 'astar', future: false }).totalPerPiece).toBeCloseTo(base.totalPerPiece, 9);

    // layout-sim PDCA is NOT double-counted when layoutBlocks is active, while a corridor PDCA applies on remaining distance
    p.kaizen.pdca = [
      { id: 'pl', title: 'Layout move', phase: 'P', source: 'spaghetti', owner: '', dueDate: '', operationIds: [], reductionMode: 'sec', reductionValue: 5, enabled: true, note: '', simLink: { kind: 'walking', refId: 'layout-sim' } },
    ];
    expect(computeSpaghetti(p, { route: 'astar', future: true }).totalPerPiece).toBeCloseTo(sim.totalPerPiece, 9);
    const cor = sim.corridors[0]!;
    p.kaizen.pdca.push({
      id: 'pc', title: 'Rack closer', phase: 'D', source: 'spaghetti', owner: '', dueDate: '', operationIds: [], reductionMode: 'pct', reductionValue: 50, enabled: true, note: '', simLink: { kind: 'walking', refId: `${cor.a}|${cor.b}` },
    });
    const simWithCor = computeSpaghetti(p, { route: 'astar', future: true });
    expect(simWithCor.totalPerPiece).toBeLessThan(sim.totalPerPiece);
    expect(simWithCor.totalPerPiece).toBeGreaterThanOrEqual(0);
  });
});

describe('Mini-VSM / WIP', () => {
  it('builds boxes per station/operator handoff and places buffers', () => {
    const v = computeVsm(buildDemoProject(), 'takt');
    expect(v.boxes.length).toBe(4); expect(v.buffers.length).toBe(3); expect(v.unplaced.length).toBe(0);
    expect(v.boxes.map(b => b.stationId)).toEqual(['st1', 'st2', 'st3', 'st4']);
  });
  it("Little's Law: wait = WIP × pace (takt vs bottleneck)", () => {
    const d = buildDemoProject(); const t = computeVsm(d, 'takt'); const b = computeVsm(d, 'bottleneck');
    expect(t.waitSec).toBeCloseTo((8 + 6 + 3) * 25, 6);
    expect(b.paceSec).toBeCloseTo(Math.max(...b.boxes.map(x => x.total)), 9); expect(b.waitSec).toBeCloseTo(17 * b.paceSec, 6);
  });
  it('lead time ≥ process time and PCE within [0,100]; what-if scenarios reduce lead time', () => {
    const v = computeVsm(buildDemoProject(), 'takt');
    expect(v.leadSec).toBeCloseTo(v.processSec + v.waitSec, 9); expect(v.pcePct).toBeGreaterThan(0); expect(v.pcePct).toBeLessThanOrEqual(100);
    expect(v.whatIf.halfWip.leadSec).toBeLessThan(v.leadSec); expect(v.whatIf.onePiece.leadSec).toBeLessThanOrEqual(v.whatIf.halfWip.leadSec + v.waitSec);
    expect(v.whatIf.halfWip.pcePct).toBeGreaterThan(v.pcePct);
  });
  it('flags capacity overflow and clamps inconsistent min/avg/max', () => {
    const d = buildDemoProject(); const v = computeVsm(d, 'takt');
    expect(v.buffers.find(b => b.buffer.id === 'buf2')!.overflow).toBe(true); expect(v.buffers.find(b => b.buffer.id === 'buf1')!.overflow).toBe(false);
    d.buffers[0] = { ...d.buffers[0]!, wipMin: 10, wipAvg: 2, wipMax: 5 };
    expect(computeVsm(d, 'takt').buffers.find(b => b.buffer.id === 'buf1')!.wip).toBe(10); // avg clamped up to max(min,…)
  });
  it('station revisit (St1 → St2 → St1) creates separate boxes', () => {
    const p = proj(); p.operators = [{ id: 'o1', name: '', code: '', color: '', role: 'line' }];
    p.stations = [1, 2].map(i => ({ id: `s${i}`, name: `S${i}`, code: '', color: '', order: i }));
    p.operations = [op('a', 1, { defaultStationId: 's1', defaultOperatorId: 'o1' }), op('b', 2, { defaultStationId: 's2', defaultOperatorId: 'o1' }), op('c', 3, { defaultStationId: 's1', defaultOperatorId: 'o1' })];
    p.observations = ['a', 'b', 'c'].flatMap((o, i) => [obs(`${o}1`, o, 'o1', i * 10, i * 10 + 5, { stationId: i === 1 ? 's2' : 's1' }), obs(`${o}2`, o, 'o1', i * 10 + 100, i * 10 + 105, { stationId: i === 1 ? 's2' : 's1' })]);
    p.buffers = [{ id: 'x', name: 'x', fromStationId: 's2', toStationId: 's1', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 5, transferBatchSize: 1, note: '' }];
    const v = computeVsm(p, 'takt'); expect(v.boxes.map(b => b.stationId)).toEqual(['s1', 's2', 's1']); expect(v.buffers[0]!.afterBoxIndex).toBe(1);
  });
  it('unplaceable buffers are reported; empty project is safe', () => {
    const d = buildDemoProject(); d.buffers.push({ id: 'z', name: 'z', wipMin: 0, wipAvg: 1, wipMax: 1, maxCapacity: 0, transferBatchSize: 1, note: '' });
    expect(computeVsm(d, 'takt').unplaced.length).toBe(1);
    const e = computeVsm(proj(), 'takt'); expect(e).toMatchObject({ leadSec: 0, pcePct: 0, totalWip: 0 });
  });
  it('simulates vsmWipOverrides, Kaizen splits, steady-state masked machine windows, and scenario takt without mutating measured baseline', () => {
    const p = proj();
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 40 };
    p.operators = [{ id: 'o1', name: 'O1', code: '', color: '', role: 'line' }, { id: 'o2', name: 'O2', code: '', color: '', role: 'line' }];
    p.stations = [{ id: 's1', name: 'S1', code: '', color: '', order: 1 }, { id: 's2', name: 'S2', code: '', color: '', order: 2 }];
    p.operations = [
      op('m1', 1, { category: 'MACHINE', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('va1', 2, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1', maskedByMachineOpId: 'm1' }),
      op('va2', 3, { category: 'VA', defaultStationId: 's2', defaultOperatorId: 'o2' }),
    ];
    p.observations = [
      obs('om', 'm1', 'o1', 0, 20, { stationId: 's1' }),
      obs('ov1', 'va1', 'o1', 20, 32, { stationId: 's1' }), // 12s absorbed inside m1 (20s)
      obs('ov2', 'va2', 'o2', 40, 60, { stationId: 's2' }), // 20s
    ];
    p.buffers = [{ id: 'b1', name: 'Queue', afterOperationId: 'va1', wipMin: 2, wipAvg: 10, wipMax: 12, maxCapacity: 6, transferBatchSize: 1, note: '' }];

    const cur = computeVsm(p, 'takt', undefined, { future: false });
    expect(cur.boxes[0]!.maskedSec).toBeCloseTo(12, 6);
    expect(cur.boxes[0]!.total).toBeCloseTo(20, 6); // 20 + 12 - 12 masked = 20s
    expect(cur.processSec).toBeCloseTo(40, 6);
    expect(cur.buffers[0]!.wip).toBe(10);
    expect(cur.buffers[0]!.overflow).toBe(true);

    p.kaizen = {
      ...p.kaizen,
      active: true,
      vsmWipOverrides: { b1: 3 },
      splits: { va2: { targetBar: 'o1', secondPct: 50 } },
      scenarios: [{ id: 'sc1', name: 'Fast 20s', operatorCount: 2, taktSeconds: 20, moves: {}, splits: { va2: { targetBar: 'o1', secondPct: 50 } } }],
      activeScenarioId: 'sc1',
    };
    const sim = computeVsm(p, 'takt', undefined, { future: true });
    expect(sim.paceSec).toBe(20);
    expect(sim.buffers[0]!.wip).toBe(3);
    expect(sim.buffers[0]!.overflow).toBe(false);
    expect(sim.waitSec).toBeCloseTo(60, 6); // 3 * 20s
    expect(sim.boxes[1]!.total).toBeCloseTo(10, 6); // half of 20s split onto box 0
    expect(sim.processSec).toBeCloseTo(40, 6);
    expect(p.buffers[0]!.wipAvg).toBe(10); // measured buffer untouched
  });

  it('isolates vsmBufferOverrides edits/moves/removals, Sim Buffer box cutting, and What-If across measured and Sim buffers', () => {
    const p = proj();
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 20 };
    p.operators = [{ id: 'o1', name: 'O1', code: '', color: '', role: 'line' }, { id: 'o2', name: 'O2', code: '', color: '', role: 'line' }];
    p.stations = [{ id: 's1', name: 'S1', code: '', color: '', order: 1 }, { id: 's2', name: 'S2', code: '', color: '', order: 2 }];
    p.operations = [
      op('op1', 1, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('op2', 2, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1' }), // shares (s1, o1) with op1 unless buffer cuts them!
      op('op3', 3, { category: 'VA', defaultStationId: 's2', defaultOperatorId: 'o2' }),
    ];
    p.observations = [
      obs('o1a', 'op1', 'o1', 0, 5, { stationId: 's1' }),
      obs('o2a', 'op2', 'o1', 5, 10, { stationId: 's1' }),
      obs('o3a', 'op3', 'o2', 10, 15, { stationId: 's2' }),
    ];
    p.buffers = [
      { id: 'b1', name: 'Meas Buf', afterOperationId: 'op2', wipMin: 2, wipAvg: 6, wipMax: 8, maxCapacity: 10, transferBatchSize: 1, note: '' },
    ];

    // Current has 2 boxes ([op1, op2], [op3]) and 1 buffer b1
    const base = computeVsm(p, 'takt', undefined, { future: false });
    expect(base.boxes).toHaveLength(2);
    expect(base.buffers).toHaveLength(1);
    expect(base.totalWip).toBe(6);

    // 1. Add Sim Buffer after op1 -> splits (s1,o1) into 2 boxes ONLY in Simulation!
    let simProj = addSimBuffer(p, { name: 'Mid Kanban', afterOperationId: 'op1', wipAvg: 4, wipMax: 6, maxCapacity: 8 }).project;
    // 2. Edit measured buffer b1 (rename + move to op2/wipAvg 2) & later remove it cleanly
    simProj = updateSimMeasuredBuffer(simProj, 'b1', { name: 'Kanban B1', wipMin: 1, wipAvg: 2, wipMax: 4, maxCapacity: 4, transferBatchSize: 2 });
    const simEdited = computeVsm(simProj, 'takt', undefined, { future: true });
    expect(simEdited.boxes).toHaveLength(3); // Mid Kanban cut op1 from op2!
    expect(simEdited.buffers.map(b => b.buffer.name)).toEqual(['Mid Kanban', 'Kanban B1']);
    expect(simEdited.buffers[1]!.isModified).toBe(true);
    expect(simEdited.buffers[0]!.isSim).toBe(true);
    expect(simEdited.totalWip).toBe(6); // 4 + 2

    // Current remains 100% untouched!
    const curCheck = computeVsm(simProj, 'takt', undefined, { future: false });
    expect(curCheck.boxes).toHaveLength(2);
    expect(simProj.buffers[0]!.name).toBe('Meas Buf');
    expect(simProj.buffers[0]!.wipAvg).toBe(6);

    // 3. Half-WIP covers both active measured and Sim buffers; OPF caps both to 1
    simProj = applySimVsmHalfWip(simProj);
    const afterHalf = computeVsm(simProj, 'takt', undefined, { future: true });
    expect(afterHalf.totalWip).toBeCloseTo(3, 6); // 2 + 1
    simProj = applySimVsmOnePiece(simProj);
    const afterOpf = computeVsm(simProj, 'takt', undefined, { future: true });
    expect(afterOpf.totalWip).toBeCloseTo(2, 6); // 1 + 1

    // 4. Remove measured buffer b1 in Simulation -> only Sim Buffer stays active; baseline b1 untouched
    simProj = removeSimMeasuredBuffer(simProj, 'b1');
    const afterRemove = computeVsm(simProj, 'takt', undefined, { future: true });
    expect(afterRemove.buffers).toHaveLength(1);
    expect(afterRemove.buffers[0]!.buffer.name).toBe('Mid Kanban');
    expect(simProj.buffers).toHaveLength(1);
    expect(simProj.buffers[0]!.wipAvg).toBe(6);
  });

  it('contracts internal parallel PERT ops within the same station into linear VSM boxes (no false branches)', () => {
    const p = proj();
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 20 };
    p.operators = [{ id: 'o1', name: 'O1', code: '', color: '', role: 'line' }, { id: 'o2', name: 'O2', code: '', color: '', role: 'line' }];
    p.stations = [{ id: 's1', name: 'S1', code: '', color: '', order: 1 }, { id: 's2', name: 'S2', code: '', color: '', order: 2 }];
    p.operations = [
      op('a1', 1, { defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('a2', 2, { defaultStationId: 's1', defaultOperatorId: 'o1', predecessorIds: [] }), // parallel inside S1
      op('b1', 3, { defaultStationId: 's2', defaultOperatorId: 'o2', predecessorIds: ['a1', 'a2'] }),
      op('b2', 4, { defaultStationId: 's2', defaultOperatorId: 'o2', predecessorIds: ['a2'] }),
    ];
    p.observations = [
      obs('oa1', 'a1', 'o1', 0, 5, { stationId: 's1' }),
      obs('oa2', 'a2', 'o1', 5, 10, { stationId: 's1' }),
      obs('ob1', 'b1', 'o2', 10, 15, { stationId: 's2' }),
      obs('ob2', 'b2', 'o2', 15, 20, { stationId: 's2' }),
    ];
    const v = computeVsm(p, 'takt');
    expect(v.boxes).toHaveLength(2);
    expect(v.hasBranches).toBe(false);
    expect(v.edges).toEqual([{ from: 0, to: 1, critical: true }]);
    expect(v.processSec).toBeCloseTo(20, 6);
  });

  it('models converging PERT x Stations branches with critical-path Lead Time, PCE <= 100%, and branch-exact WIP buffers', () => {
    const p = proj();
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 10 };
    p.operators = [
      { id: 'o1', name: 'O1', code: '', color: '', role: 'line' },
      { id: 'o2', name: 'O2', code: '', color: '', role: 'line' },
      { id: 'o3', name: 'O3', code: '', color: '', role: 'line' },
    ];
    p.stations = [
      { id: 's1', name: 'Main S1', code: '', color: '', order: 1 },
      { id: 's2', name: 'Merge S2', code: '', color: '', order: 2 },
      { id: 's3', name: 'SubAssy S3', code: '', color: '', order: 3 },
    ];
    p.operations = [
      op('m1', 1, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1' }), // 15s
      op('sub', 2, { category: 'VA', defaultStationId: 's3', defaultOperatorId: 'o3' }), // 10s
      op('merge', 3, { category: 'VA', defaultStationId: 's2', defaultOperatorId: 'o2', predecessorIds: ['m1', 'sub'] }), // 20s
    ];
    p.observations = [
      obs('om1', 'm1', 'o1', 0, 15, { stationId: 's1' }),
      obs('osub', 'sub', 'o3', 0, 10, { stationId: 's3' }),
      obs('omerge', 'merge', 'o2', 20, 40, { stationId: 's2' }),
    ];
    // Buffer on feeder branch S3 -> S2 (4 pcs * 10s takt = 40s wait -> feeder = 10 + 40 = 50s > main 15s)
    p.buffers = [
      { id: 'bf', name: 'SubAssy WIP', afterOperationId: 'sub', toStationId: 's2', wipMin: 2, wipAvg: 4, wipMax: 6, maxCapacity: 10, transferBatchSize: 1, note: '' },
    ];

    const v = computeVsm(p, 'takt');
    expect(v.hasBranches).toBe(true);
    expect(v.boxes).toHaveLength(3);
    expect(v.edges).toHaveLength(2);

    const s1Idx = v.boxes.findIndex(b => b.stationId === 's1');
    const s3Idx = v.boxes.findIndex(b => b.stationId === 's3');
    const s2Idx = v.boxes.findIndex(b => b.stationId === 's2');
    expect(v.boxes[s3Idx]!.critical).toBe(true);
    expect(v.boxes[s2Idx]!.critical).toBe(true);
    expect(v.boxes[s1Idx]!.critical).toBe(false);
    expect(v.boxes[s3Idx]!.lane).toBe(0);
    expect(v.boxes[s1Idx]!.lane).toBe(1);
    expect(v.boxes[s2Idx]!.col).toBe(1);

    // Critical path: S3 (10s) + bf (40s) + S2 (20s) = 70s; total work = 15 + 10 + 20 = 45s
    expect(v.leadSec).toBeCloseTo(70, 6);
    expect(v.processSec).toBeCloseTo(30, 6);
    expect(v.totalProcessSec).toBeCloseTo(45, 6);
    expect(v.pcePct).toBeCloseTo((30 / 70) * 100, 6);
    expect(v.pcePct).toBeLessThanOrEqual(100);
    expect(v.buffers[0]!.afterBoxIndex).toBe(s3Idx);
    expect(v.buffers[0]!.toBoxIndex).toBe(s2Idx);

    // Half-WIP: S3 (10 + 20 = 30s) + S2 (20s) = 50s (still > S1 15s + S2 20s = 35s)
    expect(v.whatIf.halfWip.leadSec).toBeCloseTo(50, 6);
    // One-piece (WIP = 1 -> 10s wait): S3 (10 + 10 = 20s) + S2 (20s) = 40s
    expect(v.whatIf.onePiece.leadSec).toBeCloseTo(40, 6);
  });

  it('computes PCE strictly from VA time (not processSec) and scales buffer wait by branchShare (kills M07/M08)', () => {
    const p = proj();
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 20 };
    p.stations = [
      { id: 's1', name: 'Branch A', code: 'A', color: '', order: 1 },
      { id: 's2', name: 'Branch B', code: 'B', color: '', order: 2 },
    ];
    p.operators = [
      { id: 'o1', name: 'O1', code: 'O1', color: '', role: 'line' },
      { id: 'o2', name: 'O2', code: 'O2', color: '', role: 'line' },
    ];
    p.flowGroups = [{
      id: 'fg1', name: 'OR split', kind: 'or_parallel',
      branches: [
        { id: 'ba', name: 'A', stationIds: ['s1'], flowShare: 0.5 },
        { id: 'bb', name: 'B', stationIds: ['s2'], flowShare: 0.5 },
      ],
    }];
    p.operations = [
      op('va1', 1, { category: 'VA', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('nnva1', 2, { category: 'NNVA', defaultStationId: 's1', defaultOperatorId: 'o1' }),
      op('va2', 3, { category: 'VA', defaultStationId: 's2', defaultOperatorId: 'o2' }),
    ];
    p.observations = [
      obs('o_va1', 'va1', 'o1', 0, 10, { stationId: 's1' }),
      obs('o_nnva1', 'nnva1', 'o1', 10, 20, { stationId: 's1' }),
      obs('o_va2', 'va2', 'o2', 0, 10, { stationId: 's2' }),
    ];
    // Sequential s1 (20s: VA 10 + NNVA 10) -> s2 (10s: VA 10) with buffer on s1 (flowShare=0.5): wait = 80s; process = 30s; va = 20s; lead = 110s; PCE = 20/110*100
    p.buffers = [
      { id: 'b1', name: 'WIP A', afterOperationId: 'nnva1', fromStationId: 's1', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 5, transferBatchSize: 1, note: '' },
    ];
    const v = computeVsm(p, 'takt');
    expect(v.waitSec).toBeCloseTo(80, 6);
    expect(v.processSec).toBeCloseTo(30, 6);
    expect(v.vaSec).toBeCloseTo(20, 6);
    expect(v.leadSec).toBeCloseTo(110, 6);
    expect(v.pcePct).toBeCloseTo((20 / 110) * 100, 6);
  });

  it('keeps Demo C (EV-Pack 400V) VSM T1 PCE > 0 when eliminated 0s MUDA op carries a buffer', () => {
    const demoC = buildDemoProjectB();
    const vT1 = computeVsm(demoC, 'takt', undefined, { future: true });
    expect(vT1.processSec).toBeGreaterThan(0);
    expect(vT1.vaSec).toBeGreaterThan(0);
    expect(vT1.pcePct).toBeGreaterThan(1);
  });
});
