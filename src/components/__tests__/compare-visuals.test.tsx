import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { CompareView } from '../phase2/CompareView';
import { StudyProvider } from '../../state/StudyContext';
import { StudyStore } from '../../state/StudyStore';
import { MemoryKV, ProjectStore } from '../../storage/persistence';
import { buildDemoProject } from '../../data/demoProject';

describe('CompareView graphical comparisons & checkable filters', () => {
  it('renders side-by-side Base and Target SVG charts and supports checkable block, option, and entity filters persisted in prefs', () => {
    const store = new StudyStore(new ProjectStore(new MemoryKV()), buildDemoProject());
    render(
      <StudyProvider store={store}>
        <CompareView />
      </StudyProvider>,
    );

    expect(document.getElementById('compare-filters-bar')).not.toBeNull();
    expect(document.getElementById('table-study-diff-kpis')).not.toBeNull();
    expect(document.getElementById('table-study-diff-ops')).not.toBeNull();
    expect(document.getElementById('chart-compare-yamazumi-base')).not.toBeNull();
    expect(document.getElementById('chart-compare-yamazumi-target')).not.toBeNull();
    expect(document.getElementById('chart-compare-vsm-base')).not.toBeNull();
    expect(document.getElementById('chart-compare-vsm-target')).not.toBeNull();
    expect(document.getElementById('chart-compare-spaghetti-base')).not.toBeNull();
    expect(document.getElementById('chart-compare-spaghetti-target')).not.toBeNull();

    // Uncheck Mini-VSM and KPIs independently
    fireEvent.click(document.getElementById('chk-compare-vsm')!);
    expect(document.getElementById('card-compare-vsm')).toBeNull();
    expect(document.getElementById('card-compare-yamazumi')).not.toBeNull();
    expect(document.getElementById('card-compare-spaghetti')).not.toBeNull();
    expect(store.getSnapshot().ui.prefs.compareFilters?.showVsm).toBe(false);

    fireEvent.click(document.getElementById('chk-compare-kpis')!);
    expect(document.getElementById('table-study-diff-kpis')).toBeNull();
    expect(store.getSnapshot().ui.prefs.compareFilters?.showKpis).toBe(false);

    // Toggle advanced filters panel (Categories / Operators / Stations)
    fireEvent.click(document.getElementById('btn-compare-filters-toggle')!);
    expect(document.getElementById('compare-filters-advanced')).not.toBeNull();

    // Reset all filters
    fireEvent.click(document.getElementById('btn-compare-filters-reset')!);
    expect(document.getElementById('table-study-diff-kpis')).not.toBeNull();
    expect(document.getElementById('card-compare-vsm')).not.toBeNull();
    expect(store.getSnapshot().ui.prefs.compareFilters?.showVsm).toBe(true);
    expect(store.getSnapshot().ui.prefs.compareFilters?.showKpis).toBe(true);
  });

  it('duplicates a sister-line template without observations, compares local studies, and deploys Yokoten PDCA bidirectionally', async () => {
    const kv = new MemoryKV();
    const ps = new ProjectStore(kv);
    const line1 = buildDemoProject();
    line1.name = 'Line 1 Alpha';
    line1.kaizen = {
      ...line1.kaizen,
      active: true,
      pdca: [
        {
          id: 'l1-act-1',
          title: 'Standardize torque gun',
          phase: 'A',
          source: 'yamazumi',
          owner: 'Lead',
          dueDate: '',
          operationIds: [line1.operations[0]!.id],
          reductionMode: 'sec',
          reductionValue: 3,
          enabled: true,
          note: '',
          capexCost: 2500,
        },
      ],
    };
    await ps.saveProject(line1);

    const store = new StudyStore(ps, line1);
    await store.duplicateAsTemplate('Line 2 Beta', { keepOps: true, keepResources: true, keepLayout: true, keepSopErgo: true, keepPdca: false });

    const line2State = store.getSnapshot().project;
    expect(line2State.name).toBe('Line 2 Beta');
    expect(line2State.observations).toHaveLength(0);
    expect(line2State.videos).toHaveLength(0);
    expect(line2State.operations.length).toBe(line1.operations.length);

    // Add a Line-2-specific operation and a Line-2-specific PDCA action
    store.commit(p => ({
      ...p,
      operations: [
        ...p.operations,
        { id: 'op-l2-extra', code: 'L2-EX', name: 'Line 2 Extra Seal', category: 'VA', scope: 'cyclic', sequenceOrder: 99, batchMode: 'one_piece', defaultBatchSize: 1, defaultMudaTagIds: [], kaizenNote: '', defaultOperatorId: p.operators[0]!.id, defaultStationId: p.stations[0]!.id },
      ],
      kaizen: {
        ...p.kaizen,
        pdca: [
          {
            id: 'l2-act-1',
            title: 'Ergonomic bin tilt',
            phase: 'D',
            source: 'ergo',
            owner: 'Ergo',
            dueDate: '',
            operationIds: [p.operations[0]!.id],
            reductionMode: 'sec',
            reductionValue: 1.5,
            enabled: true,
            note: '',
          },
        ],
      },
    }));

    render(
      <StudyProvider store={store}>
        <CompareView />
      </StudyProvider>,
    );

    const localSel = document.getElementById('sel-compare-local-study') as HTMLSelectElement;
    expect(Array.from(localSel.options).some(o => o.value === line1.id)).toBe(true);
    fireEvent.change(localSel, { target: { value: line1.id } });

    await new Promise(r => setTimeout(r, 20));
    expect(document.getElementById('table-study-diff-ops')!.textContent).toContain('Line 2 Extra Seal');
    expect(document.getElementById('table-study-diff-ops')!.textContent).toContain('Target only');
    expect(document.getElementById('card-compare-pdca')).not.toBeNull();
    expect(document.getElementById('table-compare-pdca')!.textContent).toContain('Standardize torque gun');

    // Deploy Line 1 action to Target (Line 2)
    fireEvent.click(document.querySelector('[data-yokoten-deploy-target="l1-act-1"]')!);
    expect(store.getSnapshot().project.kaizen.pdca?.some(a => a.sharedGroupId === 'l1-act-1')).toBe(true);
    expect(document.getElementById('table-compare-pdca')!.textContent).toContain('🔗 Common');

    // Deploy Line 2 action back to Base (Line 1)
    fireEvent.click(document.querySelector('[data-yokoten-deploy-base="l2-act-1"]')!);
    await new Promise(r => setTimeout(r, 20));
    const reloadedL1 = await ps.loadProject(line1.id);
    expect(reloadedL1?.kaizen.pdca?.some(a => a.sharedGroupId === 'l2-act-1')).toBe(true);
  });
});
