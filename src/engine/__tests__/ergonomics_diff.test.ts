import { describe, it, expect } from 'vitest';
import { computeReba, computeRula, computeYamazumiErgo, defaultErgoAssessment } from '../ergonomics';
import { comparePdcaPortfolios, compareStudies, remapPdcaActionForTarget } from '../studyDiff';
import { computeYamazumi } from '../yamazumi';
import { obs, op, proj } from './helpers';

describe('Ergonomics REBA / RULA & Yamazumi exposure', () => {
  it('scores neutral postures low and strained postures high with REBA/RULA', () => {
    const unassessed = computeReba(undefined);
    expect(unassessed.assessed).toBe(false);
    expect(unassessed.finalScore).toBe(0);
    expect(unassessed.level).toBe('negligible');

    const neutral = defaultErgoAssessment();
    const rebaLow = computeReba(neutral);
    const rulaLow = computeRula(neutral);
    expect(rebaLow.assessed).toBe(true);
    expect(rebaLow.finalScore).toBe(1);
    expect(rebaLow.level).toBe('negligible');
    expect(rulaLow.finalScore).toBeLessThanOrEqual(2);

    const highRisk = {
      neck: 3, trunk: 5, legs: 3, force: 2,
      upperArm: 5, lowerArm: 2, wrist: 3, coupling: 2, activity: 1,
    };
    const rebaHigh = computeReba(highRisk);
    const rulaHigh = computeRula(highRisk);
    expect(rebaHigh.finalScore).toBeGreaterThanOrEqual(8);
    expect(['high', 'very_high']).toContain(rebaHigh.level);
    expect(rulaHigh.finalScore).toBeGreaterThanOrEqual(6);
  });

  it('computes time-weighted REBA exposure per Yamazumi bar and flags REBA >= 8', () => {
    const p = proj();
    p.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '', role: 'line' }];
    p.operations = [
      op('ok', 1, { category: 'VA', defaultOperatorId: 'o1', ergo: defaultErgoAssessment() }),
      op('bad', 2, { category: 'NNVA', defaultOperatorId: 'o1', ergo: { neck: 3, trunk: 5, legs: 3, force: 2, upperArm: 5, lowerArm: 2, wrist: 3, coupling: 2, activity: 1 } }),
    ];
    p.observations = [
      obs('1', 'ok', 'o1', 0, 10), obs('2', 'ok', 'o1', 10, 20),
      obs('3', 'bad', 'o1', 20, 30), obs('4', 'bad', 'o1', 30, 40),
    ];
    const yam = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: false });
    const exp = computeYamazumiErgo(p, yam);
    expect(exp.length).toBe(1);
    const b = exp[0]!;
    expect(b.assessedCount).toBe(2);
    expect(b.peakReba).toBeGreaterThanOrEqual(8);
    expect(b.highRiskSec).toBeCloseTo(10, 6);
    expect(b.warning).toBe(true);
    expect(b.timeWeightedReba).toBeGreaterThan(4);
  });
});

describe('Study Diff (T0 vs T1 & Kaizen Realization)', () => {
  it('computes KPI deltas and per-operation realization percentage between baseline and improved studies', () => {
    const base = proj({ name: 'Baseline T0' });
    base.takt.taktSeconds = 30;
    base.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '', role: 'line' }];
    base.operations = [
      op('a', 1, { name: 'Pick part', category: 'VA', defaultOperatorId: 'o1' }),
      op('b', 2, { name: 'Search tool', category: 'MUDA', defaultOperatorId: 'o1' }),
    ];
    base.observations = [
      obs('1', 'a', 'o1', 0, 10), obs('2', 'a', 'o1', 10, 20),
      obs('3', 'b', 'o1', 20, 30), obs('4', 'b', 'o1', 30, 40),
    ];
    base.kaizen = { ...base.kaizen, active: true, eliminateMuda: true }; // planned savings = 10s (op b)

    const followup = JSON.parse(JSON.stringify(base)) as typeof base;
    followup.name = 'Follow-up T1';
    followup.kaizen.active = false;
    followup.kaizen.eliminateMuda = false;
    // Actual improvement measured: op 'b' dropped from 10s to 2s (8s achieved out of 10s planned -> 80% realization)
    followup.observations = [
      obs('1', 'a', 'o1', 0, 10), obs('2', 'a', 'o1', 10, 20),
      obs('3', 'b', 'o1', 20, 22), obs('4', 'b', 'o1', 30, 32),
    ];

    const diff = compareStudies(base, followup);
    expect(diff.totalBaseSec).toBeCloseTo(20, 6);
    expect(diff.totalTargetSec).toBeCloseTo(12, 6);
    expect(diff.totalDeltaSec).toBeCloseTo(-8, 6);
    const opB = diff.ops.find(x => x.operationId === 'b')!;
    expect(opB.baseSec).toBeCloseTo(10, 6);
    expect(opB.simulatedSec).toBeCloseTo(0, 6);
    expect(opB.actualSec).toBeCloseTo(2, 6);
    expect(opB.realizationPct).toBeCloseTo(80, 6);
    const bnKpi = diff.kpis.find(k => k.label.includes('Bottleneck'))!;
    expect(bnKpi.improved).toBe(true);
    expect(bnKpi.delta).toBeCloseTo(-8, 6);
  });

  it('keeps untouched off-cycle ops at 0% delta and reflects simulated Muda PDCA in Muda lost vs LRT', () => {
    const p = proj();
    p.methodology = { ...p.methodology!, pfdAllowancePct: 10 };
    p.operators = [{ id: 'o1', name: 'O1', code: 'O1', color: '', role: 'line' }];
    p.operations = [
      op('a', 1, { name: 'Assemble', category: 'VA', defaultOperatorId: 'o1' }),
      op('off1', 2, {
        name: 'Replenish tote',
        scope: 'off_cycle',
        category: 'NNVA',
        defaultOperatorId: 'o1',
        frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 10, timeIntervalSec: 3600, manualDurationSec: 100 },
      }),
    ];
    p.observations = [
      obs('1', 'a', 'o1', 0, 10),
      obs('2', 'a', 'o1', 10, 10.5),
      obs('3', 'a', 'o1', 11, 21),
      { ...obs('4', 'a', 'o1', 21, 37), mudaTagIds: ['muda-motion'] },
    ];
    p.kaizen = {
      ...p.kaizen,
      active: true,
      mudaReductionPct: { 'muda-motion': 100 },
    };

    const diff = compareStudies(p, p, { baseFuture: false, targetFuture: true });
    const offRow = diff.ops.find(r => r.operationId === 'off1')!;
    expect(offRow.deltaSec).toBeCloseTo(0, 6);
    expect(offRow.deltaPct).toBeCloseTo(0, 6);

    const mudaKpi = diff.kpis.find(k => k.label === 'Muda lost vs LRT')!;
    expect(mudaKpi.baseVal).toBeGreaterThan(0);
    expect(mudaKpi.targetVal).toBeLessThan(mudaKpi.baseVal);
    expect(mudaKpi.improved).toBe(true);
  });

  it('includes target_only operations, remaps Yokoten PDCA by ID/name, and deduplicates shared CapEx', () => {
    const line1 = proj({
      name: 'Line 1',
      operations: [
        op('op1', 1, { name: 'Torque housing', defaultOperatorId: 'o1' }),
        op('op2', 2, { name: 'Press bearing', defaultOperatorId: 'o1' }),
      ],
      observations: [
        obs('l1-1', 'op1', 'o1', 0, 20),
        obs('l1-2', 'op2', 'o1', 20, 35),
      ],
    });
    line1.kaizen = {
      ...line1.kaizen,
      active: true,
      pdca: [
        {
          id: 'p1',
          title: 'Auto-feeder jig',
          phase: 'D',
          source: 'yamazumi',
          owner: 'IE',
          dueDate: '2026-06-01',
          operationIds: ['op1'],
          mudaTagId: 'muda-motion',
          reductionMode: 'sec',
          reductionValue: 4,
          enabled: true,
          note: '',
          capexCost: 5000,
        },
        {
          id: 'p2',
          title: 'Line 1 only fixture',
          phase: 'P',
          source: 'general',
          owner: '',
          dueDate: '',
          operationIds: ['op2'],
          reductionMode: 'sec',
          reductionValue: 2,
          enabled: true,
          note: '',
          capexCost: 1000,
        },
      ],
    };

    const line2 = proj({
      name: 'Line 2',
      operations: [
        op('op1-l2', 1, { name: 'Torque housing', defaultOperatorId: 'o1' }),
        op('op3-l2', 2, { name: 'Extra laser weld', defaultOperatorId: 'o1' }),
      ],
      observations: [
        obs('l2-1', 'op1-l2', 'o1', 0, 22),
        obs('l2-2', 'op3-l2', 'o1', 22, 34),
      ],
    });

    const diff = compareStudies(line1, line2);
    const l2Only = diff.ops.find(r => r.operationId === 'op3-l2')!;
    expect(l2Only.presence).toBe('target_only');
    expect(l2Only.baseSec).toBe(0);
    expect(l2Only.actualSec).toBeCloseTo(12, 4);
    expect(diff.totalTargetSec).toBeCloseTo(34, 4);

    // Remap p1 from Line 1 to Line 2 by normalized name ('Torque housing')
    const mapped = remapPdcaActionForTarget(line1.kaizen.pdca![0]!, line1, line2, 'p1-copy');
    expect(mapped.operationIds).toEqual(['op1-l2']);
    expect(mapped.sharedGroupId).toBe('p1');
    expect(mapped.originStudyName).toBe('Line 1');
    expect(mapped.sharedCapex).toBe(true);
    expect(mapped.enabled).toBe(false);

    // Enable mapped copy on Line 2 and consolidate portfolios
    line2.kaizen = { ...line2.kaizen, active: true, pdca: [{ ...mapped, enabled: true }] };
    const pdcaDiff = comparePdcaPortfolios(line1, line2);
    expect(pdcaDiff.commonCount).toBe(1);
    expect(pdcaDiff.baseOnlyCount).toBe(1);
    expect(pdcaDiff.rawCombinedCapex).toBe(11000); // 5000 + 1000 + 5000
    expect(pdcaDiff.dedupedCapex).toBe(6000); // max(5000, 5000) + 1000
    expect(pdcaDiff.capexSavedBySharing).toBe(5000);
    expect(Number.isFinite(pdcaDiff.combinedPaybackMonths)).toBe(true);

    // Toggle sharedCapex to false -> CapEx is counted on both lines
    line2.kaizen.pdca![0]!.sharedCapex = false;
    const perLineCapex = comparePdcaPortfolios(line1, line2);
    expect(perLineCapex.dedupedCapex).toBe(11000);
    expect(perLineCapex.capexSavedBySharing).toBe(0);
  });
});
