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
});
