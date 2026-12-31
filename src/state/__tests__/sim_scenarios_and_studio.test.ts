import { describe, expect, it } from 'vitest';
import { buildDemoProject, buildDemoProjectB } from '../../data/demoProject';
import { buildDemoGigaD, buildDemoGigaE, buildDemoGigaF, buildDemoGigaG, buildDemoGigaH } from '../../data/demoGigafactory';
import { sanitizeProject } from '../../engine/sanitizer';
import { analyze } from '../../engine/statistics';
import { evaluatePdcaPortfolio } from '../../engine/pdca';
import {
  buildFlowGroupPresetFromStations,
  createSimScenario,
  deleteSimScenario,
  evaluateSimScenarioSummary,
  snapshotKaizenToScenario,
  switchSimScenario,
} from '../simScenarios';
import { promoteSimulationToNextPhase } from '../phaseLifecycle';
import { StudyStore } from '../StudyStore';

describe('Multi-Lever SimScenarios & Flow Studio (PR 2)', () => {
  it('snapshots, forks, switches, evaluates, and deletes named SimScenarios cleanly without mutating T0 observations', () => {
    const p0 = buildDemoGigaD();
    const obsCount = p0.observations.length;

    const k1 = createSimScenario(p0.kaizen, 'Scénario C · Test CONWIP W=5', true);
    expect(k1.simScenarios?.length).toBeGreaterThanOrEqual(3);
    const createdId = k1.activeSimScenarioId!;
    const p1 = { ...p0, kaizen: { ...k1, simConwipPallets: 5 } };

    const firstId = p1.kaizen.simScenarios![0]!.id;
    const kSwitched = switchSimScenario(p1.kaizen, firstId);
    expect(kSwitched.activeSimScenarioId).toBe(firstId);
    expect(p1.observations.length).toBe(obsCount);

    const kDeleted = deleteSimScenario(kSwitched, createdId);
    expect(kDeleted.simScenarios?.some(s => s.id === createdId)).toBe(false);

    // Sanitizer round-trip preserves simScenarios & activeSimScenarioId idempotently
    const { project: sanitized } = sanitizeProject(p1);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.kaizen.simScenarios?.length).toBe(p1.kaizen.simScenarios?.length);
    expect(sanitized!.kaizen.activeSimScenarioId).toBe(createdId);
  });

  it('builds 1-click FlowGroup presets over existing stations for all 4 topology kinds', () => {
    const p = buildDemoGigaD();
    for (const kind of ['or_parallel', 'parallel_lines', 'and_assembly', 'and_split'] as const) {
      const fg = buildFlowGroupPresetFromStations(p.stations.map(s => s.id), kind, 'fr');
      expect(fg).not.toBeNull();
      expect(fg!.kind).toBe(kind);
      expect(fg!.branches.length).toBeGreaterThanOrEqual(2);
      expect(fg!.branches[0]!.stationIds.length).toBeGreaterThan(0);
      expect(fg!.branches[1]!.stationIds.length).toBeGreaterThan(0);
    }
  });

  it('materializes kaizen.maskedOverrides during T0 -> T1 promotion', () => {
    const p0 = buildDemoProject();
    const firstOp = p0.operations.find(o => o.scope === 'cyclic')!;
    const machineOp = p0.operations.find(o => o.id !== firstOp.id && o.scope === 'cyclic')!;
    const withMask = {
      ...p0,
      kaizen: {
        ...p0.kaizen,
        active: true,
        maskedOverrides: {
          [firstOp.id]: { machineOpId: machineOp.id, ratio: 1, everyK: 2 },
        },
      },
    };
    const promoted = promoteSimulationToNextPhase(withMask);
    const promotedOp = promoted.operations.find(o => o.id === firstOp.id)!;
    expect(promotedOp.maskedByMachineOpId).toBe(machineOp.id);
    expect(promotedOp.maskedEveryK).toBe(2);
    expect(Object.keys(promoted.kaizen.maskedOverrides ?? {}).length).toBe(0);
  });

  it('parses rich Excel/TSV bulk paste (Name | Scope | Cat | Station | Operator | Batch) and stays compatible with legacy Name | Cat', () => {
    const store = new StudyStore();
    store.loadDemo();
    const pBefore = store.getSnapshot().project;
    const st = pBefore.stations[0]!;
    const op = pBefore.operators[0]!;

    const added = store.bulkAddOperations([
      `Inspect weld | CYC | VA | ${st.code} | ${op.code} | 4`,
      `Reload bin | OFF | NNVA | ${st.code} | ${op.code} | 20`,
      `Swap die | IED | NNVA | ${st.code} | ${op.code}`,
      `Legacy op | MUDA`,
    ].join('\n'));

    expect(added).toBe(4);
    const ops = store.getSnapshot().project.operations;
    const inspect = ops.find(o => o.name === 'Inspect weld')!;
    expect(inspect.scope).toBe('cyclic');
    expect(inspect.category).toBe('VA');
    expect(inspect.defaultStationId).toBe(st.id);
    expect(inspect.defaultOperatorId).toBe(op.id);
    expect(inspect.defaultBatchSize).toBe(4);

    const reload = ops.find(o => o.name === 'Reload bin')!;
    expect(reload.scope).toBe('off_cycle');
    expect(reload.frequencyConfig?.mode).toBe('every_x_pieces');
    expect(reload.frequencyConfig?.piecesInterval).toBe(20);

    const swap = ops.find(o => o.name === 'Swap die')!;
    expect(swap.scope).toBe('off_cycle');
    expect(swap.smedType).toBe('internal');
    expect(swap.frequencyConfig?.mode).toBe('per_changeover');

    const legacy = ops.find(o => o.name === 'Legacy op')!;
    expect(legacy.scope).toBe('cyclic');
    expect(legacy.category).toBe('MUDA');
  });

  it('equips Demos D-H with 2 named multi-lever SimScenarios each and preserves Demo A & B invariants', () => {
    for (const [label, builder] of [
      ['Demo D', buildDemoGigaD],
      ['Demo E', buildDemoGigaE],
      ['Demo F', buildDemoGigaF],
      ['Demo G', buildDemoGigaG],
      ['Demo H', buildDemoGigaH],
    ] as const) {
      const p = builder();
      expect(p.kaizen.simScenarios?.length, `${label} scenarios`).toBe(2);
      expect(p.kaizen.activeSimScenarioId).toBe(p.kaizen.simScenarios![1]!.id);
      const a = analyze(p);
      const sumA = evaluateSimScenarioSummary(p, p.kaizen.simScenarios![0]!, a);
      const sumB = evaluateSimScenarioSummary(p, p.kaizen.simScenarios![1]!, a);
      expect(Number.isFinite(sumA.bottleneckSec)).toBe(true);
      expect(Number.isFinite(sumB.bottleneckSec)).toBe(true);
      expect(Number.isFinite(sumA.desThroughputPerHour)).toBe(true);
      expect(Number.isFinite(sumB.desThroughputPerHour)).toBe(true);
      expect(sumB.bottleneckSec).toBeLessThanOrEqual(sumA.bottleneckSec + 0.5);
    }

    // Core Demo A & Demo B invariants untouched
    expect(analyze(buildDemoProject()).unexplainedCount).toBe(2);
    expect(Math.round(evaluatePdcaPortfolio(buildDemoProjectB()).totalAnnualSavings)).toBe(78033);
    expect(snapshotKaizenToScenario(buildDemoProjectB().kaizen, { id: 's1', name: 'Snap' }).id).toBe('s1');
  });
});
