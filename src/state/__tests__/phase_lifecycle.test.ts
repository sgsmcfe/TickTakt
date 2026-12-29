import { describe, it, expect } from 'vitest';
import { buildDemoProject } from '../../data/demoProject';
import { analyze } from '../../engine/statistics';
import { sanitizeProject } from '../../engine/sanitizer';
import { StudyStore } from '../StudyStore';
import {
  promoteSimEntityToMeasured,
  promoteSimulationToNextPhase,
  recordObservationWithEpochHygiene,
  restoreArchivePhase,
} from '../phaseLifecycle';

describe('Lot 3 — Measured <-> Simulation Migration & T0 -> T1 Lifecycle', () => {
  it('promotes a SimStep in 1 click with simFallbackSec while n === 0', () => {
    let p = buildDemoProject();
    p = {
      ...p,
      kaizen: {
        ...p.kaizen,
        active: true,
        simSteps: [
          {
            id: 'sim-step-1',
            name: 'Contrôle couple virtuel',
            category: 'VA',
            durationSec: 14.5,
            stationId: p.stations[0]?.id,
            operatorId: p.operators[0]?.id,
          },
        ],
      },
    };
    const next = promoteSimEntityToMeasured(p, 'step', 'sim-step-1');
    expect(next.kaizen.simSteps?.length ?? 0).toBe(0);
    const promoted = next.operations.find(o => o.id === 'sim-step-1');
    expect(promoted).toBeTruthy();
    expect(promoted?.simFallbackSec).toBe(14.5);

    const a = analyze(next);
    expect(a.ops['sim-step-1']?.lrt).toBeCloseTo(14.5, 2);
    expect(a.ops['sim-step-1']?.n).toBe(0);
  });

  it('promotes Simulation to T1, strips heavy archive snapshots, marks inheritedFromPhase T0, and transitions PDCA -> C', () => {
    let p = buildDemoProject();
    const firstOp = p.operations[0]!;
    p = {
      ...p,
      operations: p.operations.map((o, i) =>
        i === 0 ? { ...o, sop: { ...(o.sop ?? {}), snapshotDataUrl: 'data:image/png;base64,HUGE_IMAGE_DATA' } } : o,
      ),
      kaizen: {
        ...p.kaizen,
        active: true,
        simConwipPallets: 6,
        pdca: [
          {
            id: 'pdca-1',
            title: 'Test action',
            phase: 'D',
            source: 'yamazumi',
            owner: 'Eng',
            dueDate: '2026-12-31',
            operationIds: [firstOp.id],
            reductionMode: 'pct',
            reductionValue: 10,
            enabled: true,
            note: '',
          },
        ],
      },
    };

    const t1 = promoteSimulationToNextPhase(p, { note: 'Equilibrage T1' });
    expect(t1.phaseLabel).toBe('T1');
    expect(t1.kaizen.active).toBe(false);
    expect(t1.conwipPallets).toBe(6);
    expect(t1.archives?.length).toBe(1);
    const arch = t1.archives![0]!;
    expect(arch.phaseLabel).toBe('T0');
    expect(arch.note).toBe('Equilibrage T1');
    // Heavy base64 image stripped from archive snapshot
    expect(arch.snapshot.operations[0]?.sop?.snapshotDataUrl).toBeUndefined();
    expect((arch.snapshot as Record<string, unknown>).archives).toBeUndefined();

    // Unchanged timed op marked inheritedFromPhase: 'T0'
    expect(t1.operations[0]?.inheritedFromPhase).toBe('T0');
    // Enabled PDCA card in D transitioned to C (disabled)
    expect(t1.kaizen.pdca?.[0]?.phase).toBe('C');
    expect(t1.kaizen.pdca?.[0]?.enabled).toBe(false);

    // Epoch hygiene: pure helper purges inherited observations on first new take
    const hyg = recordObservationWithEpochHygiene(t1, firstOp.id);
    expect(hyg.purgedCount).toBeGreaterThan(0);
    expect(hyg.fromPhase).toBe('T0');
    expect(hyg.project.observations.some(o => o.operationId === firstOp.id)).toBe(false);
    expect(hyg.project.operations[0]?.inheritedFromPhase).toBeUndefined();

    // Sanitizer roundtrip preserves archives without nested recursion
    const sanitized = sanitizeProject(t1).project!;
    expect(sanitized.phaseLabel).toBe('T1');
    expect(sanitized.archives?.length).toBe(1);

    // Restore archive restores T0 while keeping archives
    const restored = restoreArchivePhase(t1, arch.id);
    expect(restored.phaseLabel).toBeUndefined();
    expect(restored.archives?.length).toBe(1);
  });

  it('auto-purges inherited T0 takes on 1st StudyStore manual take with Undo & blocks edits in Read-Only Archive Preview', async () => {
    const store = new StudyStore();
    await store.loadProjectObject(buildDemoProject());
    const targetOp = store.getSnapshot().project.operations[0]!;
    const initialObsCount = store.getSnapshot().project.observations.filter(o => o.operationId === targetOp.id).length;
    expect(initialObsCount).toBeGreaterThan(0);

    store.setSimulationMode(true);
    store.promoteSimulationToNextPhase({ note: 'Lot 3 test' });
    const afterPromote = store.getSnapshot().project;
    expect(afterPromote.phaseLabel).toBe('T1');
    expect(afterPromote.archives?.length).toBe(1);
    const archId = afterPromote.archives![0]!.id;

    // Read-only archive preview blocks mutations until exited
    store.setPreviewArchive(archId);
    expect(store.getSnapshot().ui.previewArchiveId).toBe(archId);
    expect(store.getSnapshot().project.phaseLabel).toBeUndefined();
    store.rename('Should Be Blocked');
    store.setPreviewArchive(null);
    expect(store.getSnapshot().project.name).not.toBe('Should Be Blocked');
    expect(store.getSnapshot().project.phaseLabel).toBe('T1');

    // First T1 take purges inherited T0 takes for targetOp, leaving only the new 1 take
    const ok = store.addManualObservation(targetOp.id, 11.2);
    expect(ok).toBe(true);
    const afterTake = store.getSnapshot().project;
    const opObsAfter = afterTake.observations.filter(o => o.operationId === targetOp.id);
    expect(opObsAfter.length).toBe(1);
    expect(afterTake.operations.find(o => o.id === targetOp.id)?.inheritedFromPhase).toBeUndefined();

    // Undo restores all inherited T0 takes intact
    store.undo();
    const afterUndo = store.getSnapshot().project;
    expect(afterUndo.observations.filter(o => o.operationId === targetOp.id).length).toBe(initialObsCount);
    expect(afterUndo.operations.find(o => o.id === targetOp.id)?.inheritedFromPhase).toBe('T0');

    store.dispose();
  });
});
