import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CompareView } from '../phase2/CompareView';
import { StudyProvider } from '../../state/StudyContext';
import { StudyStore } from '../../state/StudyStore';
import { MemoryKV, ProjectStore } from '../../storage/persistence';
import { buildDemoProject } from '../../data/demoProject';

describe('CompareView graphical comparisons (Yamazumi, Mini-VSM, Spaghetti)', () => {
  it('renders side-by-side Base and Target SVG charts for Yamazumi, VSM, and Spaghetti and filters by chart type', () => {
    const store = new StudyStore(new ProjectStore(new MemoryKV()), buildDemoProject());
    render(
      <StudyProvider store={store}>
        <CompareView />
      </StudyProvider>,
    );

    expect(document.getElementById('compare-visuals-section')).not.toBeNull();
    expect(document.getElementById('chart-compare-yamazumi-base')).not.toBeNull();
    expect(document.getElementById('chart-compare-yamazumi-target')).not.toBeNull();
    expect(document.getElementById('chart-compare-vsm-base')).not.toBeNull();
    expect(document.getElementById('chart-compare-vsm-target')).not.toBeNull();
    expect(document.getElementById('chart-compare-spaghetti-base')).not.toBeNull();
    expect(document.getElementById('chart-compare-spaghetti-target')).not.toBeNull();

    // Filter to Mini-VSM only
    fireEvent.click(screen.getByRole('button', { name: 'Mini-VSM' }));
    expect(document.getElementById('card-compare-yamazumi')).toBeNull();
    expect(document.getElementById('card-compare-vsm')).not.toBeNull();
    expect(document.getElementById('card-compare-spaghetti')).toBeNull();

    // Filter to Spaghetti only
    fireEvent.click(screen.getByRole('button', { name: 'Spaghetti' }));
    expect(document.getElementById('card-compare-vsm')).toBeNull();
    expect(document.getElementById('card-compare-spaghetti')).not.toBeNull();

    // Switch back to All
    fireEvent.click(screen.getByRole('button', { name: 'All (Yamazumi + VSM + Spaghetti)' }));
    expect(document.getElementById('card-compare-yamazumi')).not.toBeNull();
    expect(document.getElementById('card-compare-vsm')).not.toBeNull();
    expect(document.getElementById('card-compare-spaghetti')).not.toBeNull();
  });
});
