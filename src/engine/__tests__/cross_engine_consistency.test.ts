import { describe, expect, it } from 'vitest';
import { emptyProject } from '../../data/defaults';
import { buildDemoProject } from '../../data/demoProject';
import { buildDemoProjectB } from '../../data/demoEvPack';
import { analyze } from '../statistics';
import { computeYamazumi } from '../yamazumi';
import { standardGantt, type SwctItem } from '../gantt';
import { computePert } from '../pert';
import { computeVsm } from '../vsm';
import { evaluatePdcaPortfolio } from '../pdca';
import { op as mkOp, obs as mkObs } from './helpers';
import type { Observation, Operator, Station, VideoAsset, WipBuffer } from '../../types/domain';

const mkOper = (id: string, name: string, color = '#2563eb'): Operator => ({ id, name, code: id, color, role: 'line' });
const mkSt = (id: string, name: string, order: number): Station => ({ id, name, code: id, color: '#64748b', order });
const mkVid = (id: string, durationSec = 120): VideoAsset => ({ id, name: id, fileName: `${id}.mp4`, durationSec, isSyntheticDemo: true });
const mkBuf = (id: string, fromStationId: string, toStationId: string, wipAvg: number): WipBuffer => ({
  id, name: `Tampon ${fromStationId}->${toStationId}`, fromStationId, toStationId, wipMin: 1, wipAvg, wipMax: wipAvg + 2, maxCapacity: wipAvg + 4, transferBatchSize: 1, note: '',
});

function findNonMaskedOverlaps(items: SwctItem[]) {
  const overlaps: { a: SwctItem; b: SwctItem; overlapSec: number }[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i]!;
      const b = items[j]!;
      const isExpectedMasking = (a.machine && b.masked) || (b.machine && a.masked);
      if (isExpectedMasking) continue;
      const ov = Math.min(a.end, b.end) - Math.max(a.start, b.start);
      if (ov > 1e-4) overlaps.push({ a, b, overlapSec: ov });
    }
  }
  return overlaps;
}

describe('Cross-Engine Consistency (Yamazumi, SWCT Gantt, PERT, VSM, PDCA)', () => {
  it('Scenario 1 (Éprouvette): zero non-masked overlaps in SWCT and consistent PDCA baseline', () => {
    const p = emptyProject('Éprouvette');
    p.takt.mode = 'direct';
    p.takt.taktSeconds = 40;
    p.operators = [mkOper('OP1', 'Opérateur 1'), mkOper('OP2', 'Opérateur 2', '#16a34a')];
    p.stations = [mkSt('ST1', 'Station 1', 1), mkSt('ST2', 'Station 2', 2)];
    p.operations = [
      mkOp('A1', 1, { name: 'Pré-ébavurage', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1', maskedByMachineOpId: 'M1' }),
      mkOp('M1', 2, { name: 'CNC', category: 'MACHINE', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1' }),
      mkOp('A2', 3, { name: 'Contrôle', category: 'NNVA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1', maskedByMachineOpId: 'M1' }),
      mkOp('A3', 4, { name: 'Chargement', category: 'NNVA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1' }),
      mkOp('A4', 5, { name: 'Muda', category: 'MUDA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1', defaultMudaTagIds: ['muda-waiting'] }),
      mkOp('B1', 6, { name: 'Assemblage', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP2', defaultStationId: 'ST2', predecessorIds: ['A3'] }),
      mkOp('O1', 7, { name: 'Hors-cycle', category: 'NNVA', scope: 'off_cycle', defaultOperatorId: 'OP2', defaultStationId: 'ST2' }),
    ];
    p.videos = [mkVid('V1', 120)];
    p.buffers = [mkBuf('BUF1', 'ST1', 'ST2', 2)];
    p.variants = [
      { id: 'STD', code: 'STD', name: 'Standard', mixPct: 50, opMultipliers: {} },
      { id: 'PRO', code: 'PRO', name: 'Pro', mixPct: 50, opMultipliers: { B1: 1.5 } },
    ];
    const obs: Observation[] = [];
    let oid = 1;
    const addObs = (opId: string, operId: string, stId: string, dur: number, count: number, startBase: number, pieces?: number) => {
      for (let i = 0; i < count; i++) {
        const s = startBase + i * dur;
        obs.push(mkObs(`o-${oid++}`, opId, operId, s, s + dur, { videoId: 'V1', stationId: stId, batchMode: pieces ? 'batch' : 'one_piece', batchSize: pieces ?? 1 }));
      }
    };
    addObs('A1', 'OP1', 'ST1', 10, 3, 0);
    addObs('M1', 'OP1', 'ST1', 30, 3, 10);
    addObs('A2', 'OP1', 'ST1', 12, 3, 40);
    addObs('A3', 'OP1', 'ST1', 8, 3, 52);
    addObs('A4', 'OP1', 'ST1', 6, 3, 60);
    addObs('B1', 'OP2', 'ST2', 20, 3, 0);
    addObs('O1', 'OP2', 'ST2', 25, 1, 60, 5);
    p.observations = obs;
    p.kaizen = {
      active: true,
      moves: {},
      splits: { B1: { targetBar: 'OP1', secondPct: 50, part1Name: 'B1 (1)', part2Name: 'B1 (2)' } },
      virtualBars: [],
      eliminateMuda: true,
      eliminateVariation: false,
      targetTimes: {},
    };

    const a = analyze(p);
    for (const future of [false, true]) {
      for (const grp of ['operator', 'station'] as const) {
        const sw = standardGantt(p, grp, a, { future });
        for (const lane of sw.lanes) {
          expect(findNonMaskedOverlaps(lane.items)).toEqual([]);
        }
      }
    }
    const yamCur = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, variantMode: 'off' }, a);
    const yamStFut = computeYamazumi(p, { view: 'station', metric: 'lrt', includeOffCycle: true, future: true }, a);
    const pdca = evaluatePdcaPortfolio(p, a);
    expect(pdca.bottleneckBeforeSec).toBeCloseTo(yamCur.kpis.bottleneckSec, 4);
    expect(yamStFut.bars.some(b => b.key === 'OP1')).toBe(false);
  });

  it('Demo A & Demo B (EV-Pack 400V): zero non-masked overlaps, no operator leak in station view, 78,033 EUR/yr preserved', () => {
    for (const proj of [buildDemoProject(), buildDemoProjectB({ withKaizen: true })]) {
      const a = analyze(proj);
      for (const future of [false, true]) {
        for (const grp of ['operator', 'station'] as const) {
          const sw = standardGantt(proj, grp, a, { future });
          for (const lane of sw.lanes) {
            expect(findNonMaskedOverlaps(lane.items)).toEqual([]);
          }
        }
      }
    }

    const ev = buildDemoProjectB({ withKaizen: true });
    const aEv = analyze(ev);
    const yamOpFut = computeYamazumi(ev, { view: 'operator', metric: 'lrt', includeOffCycle: true, future: true }, aEv);
    const yamStFut = computeYamazumi(ev, { view: 'station', metric: 'lrt', includeOffCycle: true, future: true }, aEv);
    const pdca = evaluatePdcaPortfolio(ev, aEv);

    expect(yamStFut.bars.some(b => b.key.startsWith('ev-op'))).toBe(false);
    expect(yamOpFut.kpis.bottleneckSec).toBeCloseTo(pdca.bottleneckAfterSec, 2);
    expect(Math.round(pdca.totalAnnualSavings)).toBe(78033);
  });

  it('Scenario 4a (ST_A x2 -> ST_B): halves bottleneck without inventing fake per-piece labor savings', () => {
    const p = emptyProject('4a');
    p.takt.mode = 'direct';
    p.takt.taktSeconds = 30;
    p.operators = [mkOper('OP_A', 'Opérateur A'), mkOper('OP_B', 'Opérateur B', '#16a34a')];
    p.stations = [mkSt('ST_A', 'Station A', 1), mkSt('ST_B', 'Station B', 2)];
    p.operations = [
      mkOp('A1', 1, { name: 'Prépa', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP_A', defaultStationId: 'ST_A' }),
      mkOp('M_A', 2, { name: 'Machine', category: 'MACHINE', scope: 'cyclic', defaultOperatorId: 'OP_A', defaultStationId: 'ST_A', predecessorIds: ['A1'] }),
      mkOp('A2', 3, { name: 'Contrôle', category: 'NNVA', scope: 'cyclic', defaultOperatorId: 'OP_A', defaultStationId: 'ST_A', maskedByMachineOpId: 'M_A' }),
      mkOp('A3', 4, { name: 'Finition', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP_A', defaultStationId: 'ST_A', predecessorIds: ['M_A'] }),
      mkOp('B1', 5, { name: 'Assemblage', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP_B', defaultStationId: 'ST_B', predecessorIds: ['A3'] }),
      mkOp('B2', 6, { name: 'Emballage', category: 'NNVA', scope: 'cyclic', defaultOperatorId: 'OP_B', defaultStationId: 'ST_B', predecessorIds: ['B1'] }),
    ];
    p.videos = [mkVid('V1', 120)];
    p.buffers = [mkBuf('BUF_AB', 'ST_A', 'ST_B', 2)];
    const obs: Observation[] = [];
    let oid = 1;
    const addObs = (opId: string, operId: string, stId: string, dur: number, startBase: number) => {
      for (let i = 0; i < 3; i++) {
        const s = startBase + i * dur;
        obs.push(mkObs(`o4a-${oid++}`, opId, operId, s, s + dur, { videoId: 'V1', stationId: stId }));
      }
    };
    addObs('A1', 'OP_A', 'ST_A', 20, 0);
    addObs('M_A', 'OP_A', 'ST_A', 24, 20);
    addObs('A2', 'OP_A', 'ST_A', 14, 44);
    addObs('A3', 'OP_A', 'ST_A', 10, 58);
    addObs('B1', 'OP_B', 'ST_B', 16, 0);
    addObs('B2', 'OP_B', 'ST_B', 8, 16);
    p.observations = obs;
    p.kaizen.active = true;
    p.kaizen.stationParallel = { ST_A: 2 };

    const a = analyze(p);
    const pdca = evaluatePdcaPortfolio(p, a);
    expect(pdca.bottleneckBeforeSec).toBeCloseTo(54, 4);
    expect(pdca.bottleneckAfterSec).toBeCloseTo(27, 4);
    expect(pdca.totalCycleSavedSecPerPc).toBeCloseTo(0, 4);
  });

  it('Scenario 4b (ST_A1 + ST_A2 -> ST_B): convergent buffers are placed cleanly in VSM', () => {
    const p = emptyProject('4b');
    p.takt.mode = 'direct';
    p.takt.taktSeconds = 30;
    p.operators = [mkOper('OP1', 'OP1'), mkOper('OP2', 'OP2', '#f59e0b'), mkOper('OP3', 'OP3', '#16a34a')];
    p.stations = [mkSt('ST_A1', 'ST_A1', 1), mkSt('ST_A2', 'ST_A2', 2), mkSt('ST_B', 'ST_B', 3)];
    p.operations = [
      mkOp('A1_1', 1, { name: 'A1_1', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST_A1' }),
      mkOp('A1_2', 2, { name: 'A1_2', category: 'NNVA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST_A1', predecessorIds: ['A1_1'] }),
      mkOp('A2_1', 3, { name: 'A2_1', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP2', defaultStationId: 'ST_A2' }),
      mkOp('M_A2', 4, { name: 'M_A2', category: 'MACHINE', scope: 'cyclic', defaultOperatorId: 'OP2', defaultStationId: 'ST_A2', predecessorIds: ['A2_1'] }),
      mkOp('A2_2', 5, { name: 'A2_2', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP2', defaultStationId: 'ST_A2', maskedByMachineOpId: 'M_A2' }),
      mkOp('B1', 6, { name: 'B1', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP3', defaultStationId: 'ST_B', predecessorIds: ['A1_2', 'A2_2'] }),
      mkOp('B2', 7, { name: 'B2', category: 'NNVA', scope: 'cyclic', defaultOperatorId: 'OP3', defaultStationId: 'ST_B', predecessorIds: ['B1'] }),
    ];
    p.videos = [mkVid('V1', 120)];
    p.buffers = [mkBuf('BUF_A1_B', 'ST_A1', 'ST_B', 3), mkBuf('BUF_A2_B', 'ST_A2', 'ST_B', 2)];
    const obs: Observation[] = [];
    let oid = 1;
    const addObs = (opId: string, operId: string, stId: string, dur: number, startBase: number) => {
      for (let i = 0; i < 3; i++) {
        const s = startBase + i * dur;
        obs.push(mkObs(`o4b-${oid++}`, opId, operId, s, s + dur, { videoId: 'V1', stationId: stId }));
      }
    };
    addObs('A1_1', 'OP1', 'ST_A1', 14, 0);
    addObs('A1_2', 'OP1', 'ST_A1', 16, 14);
    addObs('A2_1', 'OP2', 'ST_A2', 12, 0);
    addObs('M_A2', 'OP2', 'ST_A2', 20, 12);
    addObs('A2_2', 'OP2', 'ST_A2', 15, 32);
    addObs('B1', 'OP3', 'ST_B', 15, 0);
    addObs('B2', 'OP3', 'ST_B', 10, 15);
    p.observations = obs;

    const a = analyze(p);
    const vsm = computeVsm(p, 'takt', a, { future: false });
    expect(vsm.unplaced).toEqual([]);
    expect(vsm.buffers.length).toBe(2);
    const sw = standardGantt(p, 'station', a, { future: false });
    for (const lane of sw.lanes) expect(findNonMaskedOverlaps(lane.items)).toEqual([]);
  });

  it('Scenario 5 (100% One-Piece Flow, 7 vs 1 vs 2 obs): default never divides cyclic ops by max study pieces', () => {
    const p = emptyProject('One-Piece Flow 7 pcs');
    p.takt.mode = 'direct';
    p.takt.taktSeconds = 45;
    p.operators = [mkOper('OP1', 'OP1')];
    p.stations = [mkSt('ST1', 'ST1', 1)];
    p.operations = [
      mkOp('Op1', 1, { name: 'Op1', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1' }),
      mkOp('Op2', 2, { name: 'Op2', category: 'VA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1' }),
      mkOp('Op3', 3, { name: 'Op3', category: 'NNVA', scope: 'cyclic', defaultOperatorId: 'OP1', defaultStationId: 'ST1' }),
    ];
    p.videos = [mkVid('V1', 200)];
    const obs: Observation[] = [];
    let t = 0;
    for (let i = 0; i < 7; i++) {
      obs.push(mkObs(`o1-${i}`, 'Op1', 'OP1', t, t + 10, { videoId: 'V1', stationId: 'ST1' }));
      t += 10;
    }
    obs.push(mkObs('o2-0', 'Op2', 'OP1', t, t + 21, { videoId: 'V1', stationId: 'ST1' }));
    t += 21;
    for (let i = 0; i < 2; i++) {
      obs.push(mkObs(`o3-${i}`, 'Op3', 'OP1', t, t + 14, { videoId: 'V1', stationId: 'ST1' }));
      t += 14;
    }
    p.observations = obs;

    const a = analyze(p);
    expect(a.ops['Op1']!.occurrenceRatio).toBe(1);
    expect(a.ops['Op2']!.occurrenceRatio).toBe(1);
    expect(a.ops['Op3']!.occurrenceRatio).toBe(1);
    expect(a.ops['Op2']!.lrt).toBeCloseTo(21, 5);
    expect(a.ops['Op3']!.lrt).toBeCloseTo(14, 5);
    const yam = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true }, a);
    const sw = standardGantt(p, 'operator', a);
    const pert = computePert(p, a);
    expect(yam.bars[0]!.total).toBeCloseTo(45, 5);
    expect(sw.maxSec).toBeCloseTo(45, 5);
    expect(pert.projectDurationSec).toBeCloseTo(21, 5);
  });
});
