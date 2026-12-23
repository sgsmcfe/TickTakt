import { describe, expect, it } from 'vitest';
import { analyze } from '../statistics';
import { computeYamazumi } from '../yamazumi';
import { computeVsm } from '../vsm';
import { standardGantt } from '../gantt';
import { computeCapacity, computeTakt } from '../capacity';
import { compareStudies } from '../studyDiff';
import { obs, op, proj } from './helpers';

function makeStudy(amortizeByStudyPieces: boolean) {
  const base = proj();
  base.operators = [{ id: 'o1', name: 'Op1', code: 'O1', color: '#2563eb', role: 'line' }];
  base.stations = [{ id: 's1', name: 'St1', code: 'S1', color: '#2563eb', order: 1 }];
  base.videos = [
    { id: 'v1', name: 'V1', durationSec: 300, fileName: 'v1.mp4', isSyntheticDemo: false },
    { id: 'v2', name: 'V2', durationSec: 300, fileName: 'v2.mp4', isSyntheticDemo: false },
  ];
  base.methodology = { ...base.methodology!, amortizeByStudyPieces };
  return base;
}

describe('Diagnostic: Partial Amortization (amortizeByStudyPieces) & Batch Conflicts', () => {
  it('Conflict 1A: full-lot batch (batchSize=5 on 5-piece video) does NOT double-divide under amortizeByStudyPieces=true', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'one_piece', defaultBatchSize: 1 }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    p.observations = [
      obs('m1', 'main', 'o1', 0, 10, { videoId: 'v1', stationId: 's1' }),
      obs('m2', 'main', 'o1', 10, 20, { videoId: 'v1', stationId: 's1' }),
      obs('m3', 'main', 'o1', 20, 30, { videoId: 'v1', stationId: 's1' }),
      obs('m4', 'main', 'o1', 30, 40, { videoId: 'v1', stationId: 's1' }),
      obs('m5', 'main', 'o1', 40, 50, { videoId: 'v1', stationId: 's1' }),
      obs('p1', 'pack', 'o1', 50, 75, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
    ];

    const a = analyze(p);
    expect(a.ops['main']!.lrt).toBeCloseTo(10, 6);
    expect(a.ops['pack']!.occurrenceRatio).toBeCloseTo(1, 6);
    expect(a.ops['pack']!.lrt).toBeCloseTo(5, 6); // 25s / 5 = 5s/pc (not divided twice)
  });

  it('Conflict 1B: partial batch (1 batch of 5 in a 10-piece video) amortizes proportionally (25s / 10pcs = 2.5s/pc)', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'one_piece', defaultBatchSize: 1 }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    p.observations = [
      ...Array.from({ length: 10 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('p1', 'pack', 'o1', 100, 125, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
    ];

    const a = analyze(p);
    expect(a.ops['pack']!.pieceCount).toBe(5);
    expect(a.ops['pack']!.refPieces).toBe(10);
    expect(a.ops['pack']!.occurrenceRatio).toBeCloseTo(0.5, 6);
    expect(a.ops['pack']!.lrt).toBeCloseTo(2.5, 6);
  });

  it('Conflict 2A: batchMode="one_piece" with stale obs.batchSize=7 should NOT divide duration by 7', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'one_piece', defaultBatchSize: 1 }),
    ];
    p.observations = [
      obs('m1', 'main', 'o1', 0, 14, { videoId: 'v1', stationId: 's1', batchMode: 'one_piece', batchSize: 7 }),
      obs('m2', 'main', 'o1', 14, 28, { videoId: 'v1', stationId: 's1', batchMode: 'one_piece', batchSize: 7 }),
    ];

    const a = analyze(p);
    // Invariant: if batchMode is 'one_piece', each observation represents 1 piece (14s/pc), NOT 7 pieces (2s/pc)
    expect(a.ops['main']!.lrt).toBeCloseTo(14, 6);
  });

  it('Conflict 2B: heterogeneous batchSize across observations of same batch operation (25s/5=5s & 10s/2=5s)', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'one_piece', defaultBatchSize: 1 }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    p.observations = [
      ...Array.from({ length: 7 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('p1', 'pack', 'o1', 70, 95, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
      obs('p2', 'pack', 'o1', 95, 105, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 2 }),
    ];

    const a = analyze(p);
    expect(a.ops['pack']!.pieceCount).toBe(7);
    expect(a.ops['pack']!.refPieces).toBe(7);
    expect(a.ops['pack']!.occurrenceRatio).toBeCloseTo(1, 6);
    expect(a.ops['pack']!.lrt).toBeCloseTo(5, 6);
  });

  it('Conflict 3A: multi-video partial presence (op appears in V1=4pcs only while main is in V1=4pcs + V2=4pcs)', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('rare', 2, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
    ];
    p.observations = [
      // V1: 4 pieces of main, 1 piece of rare
      obs('m1', 'main', 'o1', 0, 10, { videoId: 'v1', stationId: 's1' }),
      obs('m2', 'main', 'o1', 10, 20, { videoId: 'v1', stationId: 's1' }),
      obs('m3', 'main', 'o1', 20, 30, { videoId: 'v1', stationId: 's1' }),
      obs('m4', 'main', 'o1', 30, 40, { videoId: 'v1', stationId: 's1' }),
      obs('r1', 'rare', 'o1', 40, 60, { videoId: 'v1', stationId: 's1' }),
      // V2: 4 pieces of main, 0 pieces of rare
      obs('m5', 'main', 'o1', 0, 10, { videoId: 'v2', stationId: 's1' }),
      obs('m6', 'main', 'o1', 10, 20, { videoId: 'v2', stationId: 's1' }),
      obs('m7', 'main', 'o1', 20, 30, { videoId: 'v2', stationId: 's1' }),
      obs('m8', 'main', 'o1', 30, 40, { videoId: 'v2', stationId: 's1' }),
    ];

    const a = analyze(p);
    // Note: currently refPieces only sums videos where `rare` was observed (V1 = 4pcs -> 20/4 = 5s), NOT studyPieces (V1+V2 = 8pcs -> 20/8 = 2.5s)
    expect(a.studyPieces).toBe(8);
    expect(a.ops['rare']!.refPieces).toBe(4);
    expect(a.ops['rare']!.occurrenceRatio).toBeCloseTo(0.25, 6);
    expect(a.ops['rare']!.lrt).toBeCloseTo(5, 6);
  });

  it('Conflict 3B: manualLrtOverrideSec & segmentGroupId with batchSize=5 under amortizeByStudyPieces=true', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('ov', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', manualLrtOverrideSec: 12 }),
      op('seg', 3, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    p.observations = [
      ...Array.from({ length: 5 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('ov1', 'ov', 'o1', 50, 55, { videoId: 'v1', stationId: 's1' }),
      // Segmented batch observation split into 2 segments totaling 20s for 1 batch of 5
      obs('sg1', 'seg', 'o1', 60, 72, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5, segmentGroupId: 'grp1' }),
      obs('sg2', 'seg', 'o1', 75, 83, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5, segmentGroupId: 'grp1' }),
    ];

    const a = analyze(p);
    // manualLrtOverrideSec must NOT be amortized
    expect(a.ops['ov']!.occurrenceRatio).toBe(1);
    expect(a.ops['ov']!.lrt).toBeCloseTo(12, 6);
    // segmentGroupId collapses 12s + 8s = 20s, batchSize = max(5,5) = 5 -> 4s/pc
    expect(a.ops['seg']!.obsCount).toBe(1);
    expect(a.ops['seg']!.pieceCount).toBe(5);
    expect(a.ops['seg']!.lrt).toBeCloseTo(4, 6);
  });

  it('Cross-engine consistency: Statistics, Yamazumi, Mini-VSM, Gantt SWCT, and Capacity agree under partial amortization + batch', () => {
    const p = makeStudy(true);
    p.takt = { ...p.takt, mode: 'direct', taktSeconds: 20 };
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    p.observations = [
      ...Array.from({ length: 10 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('p1', 'pack', 'o1', 100, 125, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
    ];

    const a = analyze(p);
    const yam = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true }, a);
    const vsm = computeVsm(p, 'takt', a);
    const gantt = standardGantt(p, 'operator', a);
    const takt = computeTakt(p.takt);
    const cap = computeCapacity(p.takt, yam.kpis.bottleneckSec);

    const expectedTotal = 10 + 2.5; // 12.5s
    expect(yam.kpis.bottleneckSec).toBeCloseTo(expectedTotal, 6);
    expect(vsm.totalProcessSec).toBeCloseTo(expectedTotal, 6);
    expect(gantt.lanes[0]!.totalSec).toBeCloseTo(expectedTotal, 6);
    expect(takt.taktSec).toBeCloseTo(20, 6);
    expect(cap.cycleSec).toBeCloseTo(expectedTotal, 6);
  });

  it('Case 4A: amortizeByStudyPieces=false still divides batch by batchSize (25/5=5s) without partial-study scaling', () => {
    const p = makeStudy(false);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    p.observations = [
      ...Array.from({ length: 10 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('p1', 'pack', 'o1', 100, 125, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
    ];

    const a = analyze(p);
    expect(a.ops['pack']!.occurrenceRatio).toBe(1);
    expect(a.ops['pack']!.lrt).toBeCloseTo(5, 6);
  });

  it('Case 4B: off_cycle (every_x_pieces=50) does NOT inflate videoPieces for cyclic/batch ops', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
      op('supply', 3, {
        scope: 'off_cycle',
        category: 'NNVA',
        defaultOperatorId: 'o1',
        defaultStationId: 's1',
        frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 50, timeIntervalSec: 1, manualDurationSec: 100 },
      }),
    ];
    p.observations = [
      ...Array.from({ length: 10 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('p1', 'pack', 'o1', 100, 125, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
    ];

    const a = analyze(p);
    expect(a.studyPieces).toBe(10); // NOT 50
    expect(a.ops['pack']!.lrt).toBeCloseTo(2.5, 6);
    expect(a.offCycle['supply']!.unitSec).toBeCloseTo(2.0, 6); // 100 / 50
  });

  it('Case 5A: cyclic operation with n=0 observations and Basic MOST code is immune to amortizeByStudyPieces', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('mostOp', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', mostCode: 'A1 B0 G1 A1 B0 P1 A0' }), // 4 TMU * 0.036 = 0.144s -> wait: 4*10*0.036 = 1.44s
    ];
    p.observations = Array.from({ length: 5 }, (_, i) =>
      obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
    );

    const a = analyze(p);
    expect(a.ops['mostOp']!.obsCount).toBe(0);
    expect(a.ops['mostOp']!.occurrenceRatio).toBe(1);
    expect(a.ops['mostOp']!.lrt).toBeGreaterThan(0);
  });

  it('Case 5B: SMED changeover step with batchSize>1 does NOT pollute cyclic videoPieces', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('smed1', 2, { scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, defaultOperatorId: 'o1', defaultStationId: 's1', frequencyConfig: { mode: 'per_changeover', piecesInterval: 200, timeIntervalSec: 1800 } }),
    ];
    p.observations = [
      ...Array.from({ length: 4 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('s1', 'smed1', 'o1', 40, 100, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 12 }),
    ];

    const a = analyze(p);
    expect(a.studyPieces).toBe(4); // SMED batchSize=12 ignored in cyclic videoPieces
    expect(a.smedOpStats!['smed1']!.occurrenceRatio).toBe(1);
    expect(a.smedOpStats!['smed1']!.lrt).toBeCloseTo(60, 6); // SMED step uses full changeover duration (not amortized by batch)
  });

  it('Case 6A: Muda Pareto & Outlier detection under batchSize=5 + partial amortization conserve lost time', () => {
    const p = makeStudy(true);
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    p.observations = [
      ...Array.from({ length: 25 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      // 4 normal batches of 5 (25s -> 5s/pc), 1 spike batch of 5 (75s -> 15s/pc) tagged with Muda
      obs('p1', 'pack', 'o1', 250, 275, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
      obs('p2', 'pack', 'o1', 275, 300, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
      obs('p3', 'pack', 'o1', 300, 325, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
      obs('p4', 'pack', 'o1', 325, 350, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
      obs('p5', 'pack', 'o1', 350, 425, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5, mudaTagIds: ['muda-wait'] }),
    ];

    const a = analyze(p);
    expect(a.ops['pack']!.lrt).toBeCloseTo(5, 6);
    expect(a.ops['pack']!.outlierIds).toContain('p5');
    // Weighted meanExcess per piece = (10s/pc * 5 pcs) / 25 pcs = 2.0s/pc
    expect(a.ops['pack']!.meanExcess).toBeCloseTo(2.0, 6);
    // Note: totalLostSec sums raw per-piece delta across observations (10s) without dividing by total study pieces
    expect(a.totalLostSec).toBeCloseTo(10.0, 6);
    expect(a.unexplainedLostSec).toBeCloseTo(0, 6);
  });

  it('Case 6B: Mixed-Model ProductVariants (weighted vs peak) with batch + partial amortization stays finite', () => {
    const p = makeStudy(true);
    p.variants = [
      { id: 'vA', code: '60kWh', name: 'Pack 60kWh', mixPct: 60, opMultipliers: { pack: 1 } },
      { id: 'vB', code: '82kWh', name: 'Pack 82kWh', mixPct: 40, opMultipliers: { pack: 2 } },
    ];
    p.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('pack', 2, {
        defaultOperatorId: 'o1',
        defaultStationId: 's1',
        batchMode: 'batch',
        defaultBatchSize: 5,
      }),
    ];
    p.observations = [
      ...Array.from({ length: 10 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('p1', 'pack', 'o1', 100, 125, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
    ];

    const a = analyze(p);
    const yWeighted = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, variantMode: 'weighted' }, a);
    const yPeak = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true, variantMode: 'peak' }, a);

    expect(Number.isFinite(yWeighted.kpis.bottleneckSec)).toBe(true);
    expect(Number.isFinite(yPeak.kpis.bottleneckSec)).toBe(true);
    expect(yPeak.kpis.bottleneckSec).toBeGreaterThanOrEqual(yWeighted.kpis.bottleneckSec);
  });

  it('Case 7: compareStudies accurately captures delta between amortizeByStudyPieces=false and true', () => {
    const pOff = makeStudy(false);
    pOff.operations = [
      op('main', 1, { defaultOperatorId: 'o1', defaultStationId: 's1' }),
      op('pack', 2, { defaultOperatorId: 'o1', defaultStationId: 's1', batchMode: 'batch', defaultBatchSize: 5 }),
    ];
    pOff.observations = [
      ...Array.from({ length: 10 }, (_, i) =>
        obs(`m${i}`, 'main', 'o1', i * 10, (i + 1) * 10, { videoId: 'v1', stationId: 's1' }),
      ),
      obs('p1', 'pack', 'o1', 100, 125, { videoId: 'v1', stationId: 's1', batchMode: 'batch', batchSize: 5 }),
    ];
    const pOn = { ...pOff, methodology: { ...pOff.methodology!, amortizeByStudyPieces: true } };

    const diff = compareStudies(pOff, pOn);
    expect(diff.totalBaseSec).toBeCloseTo(15, 6); // 10 + 5
    expect(diff.totalTargetSec).toBeCloseTo(12.5, 6); // 10 + 2.5
    expect(diff.totalDeltaSec).toBeCloseTo(-2.5, 6);
  });
});
