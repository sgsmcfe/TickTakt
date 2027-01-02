import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within, act } from '@testing-library/react';
import * as imageExport from '../../export/imageExport';
import { mountApp } from './testUtils';

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 3 — PDCA Hub, Kaizen Simulation & Baseline Isolation workflows', () => {
  it('runs Yamazumi Future State simulation with Water Spider, % reduction, 2-operator split, and interactive PDCA', () => {
    const { store, container } = mountApp();
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    expect(container.querySelector('#kaizen-panel')).not.toBeNull();
    expect(container.querySelector('#pdca-panel')).not.toBeNull();

    fireEvent.click(container.querySelector('#btn-water-spider')!);
    expect(store.state.project.kaizen.virtualBars.length).toBe(1);
    expect(Object.keys(store.state.project.kaizen.moves).length).toBeGreaterThan(0);

    fireEvent.click(container.querySelector('#chk-eliminate-muda')!);
    expect(store.state.project.kaizen.eliminateMuda).toBe(true);

    // Per-operation % reduction on "torque"
    const pctInput = container.querySelector('[data-kaizen-pct="torque"]') as HTMLInputElement;
    fireEvent.change(pctInput, { target: { value: '20' } });
    expect(store.state.project.kaizen.reductionPct?.['torque']).toBe(20);

    // Split "torque" between 2 operators and create a PDCA action from it
    fireEvent.click(container.querySelector('[data-split-op="torque"]')!);
    expect(store.state.project.kaizen.splits?.['torque']).toBeDefined();
    fireEvent.click(container.querySelector('[data-split-pdca="torque"]')!);
    expect((store.state.project.kaizen.pdca ?? []).length).toBe(1);

    // Add a standalone PDCA action
    fireEvent.click(container.querySelector('#btn-add-pdca')!);
    expect((store.state.project.kaizen.pdca ?? []).length).toBe(2);

    // Auto-generate 1 -> 4 Flexible Staffing Scenarios (Shojinka)
    fireEvent.click(container.querySelector('#btn-gen-scenarios')!);
    expect((store.state.project.kaizen.scenarios ?? []).length).toBe(4);
    expect(store.state.project.kaizen.activeScenarioId).toBeUndefined();

    // Select 2-operator scenario and edit its target Takt
    fireEvent.click(container.querySelector('[data-scenario-row="sc-2op"]')!);
    expect(store.state.project.kaizen.activeScenarioId).toBe('sc-2op');
    const taktIn = container.querySelector('[data-scenario-takt="sc-2op"]') as HTMLInputElement;
    fireEvent.change(taktIn, { target: { value: '35' } });
    expect(store.state.project.kaizen.scenarios?.find(s => s.id === 'sc-2op')?.taktSeconds).toBe(35);
  });
  it('drives SMED gains & ROI through Master 3. PDCA hub, applies EPEI lot, scores REBA presets, and captures SOP snapshot', async () => {
    const { store, container } = mountApp();

    // SMED 4-step template + Externalize -> creates PDCA action inside 3. PDCA + EPEI lot
    fireEvent.click(container.querySelector('#nav-smed')!);
    expect(container.querySelector('#view-smed')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-load-smed-template')!);
    expect(container.querySelectorAll('#table-smed tbody tr').length).toBe(4);
    fireEvent.click(container.querySelectorAll('[data-smed-toggle]')[1]!);
    expect((store.state.project.kaizen.pdca ?? []).some(a => a.source === 'smed' && a.smedEffect?.kind === 'externalize')).toBe(true);
    const epeiBtn = container.querySelector('#btn-apply-epei');
    expect(epeiBtn).not.toBeNull();
    fireEvent.click(epeiBtn!);
    const smedTasks = store.state.project.operations.filter(o => o.frequencyConfig?.mode === 'per_changeover');
    expect(smedTasks.length).toBe(4);
    expect(smedTasks[0]!.frequencyConfig!.piecesInterval).toBeLessThan(200);

    // Open 3. PDCA Hub & verify SMED gain & ROI consolidated
    fireEvent.click(container.querySelector('#btn-smed-open-pdca')!);
    expect(container.querySelector('#view-pdca')).not.toBeNull();
    expect(container.querySelector('#table-pdca-consolidation')?.textContent).toContain('SMED');

    // Yamazumi interactive REBA presets
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(container.querySelector('#chk-yam-ergo')!);
    expect(container.querySelector('#table-ergo-ops')).not.toBeNull();
    fireEvent.click(container.querySelector('[data-ergo-preset$=":heavy"]')!);
    const ergoText = container.querySelector('#table-ergo-exposure')?.textContent ?? '';
    expect(ergoText).toMatch(/High Risk/);

    // Standard Work SOP diagram snapshot capture works directly from #view-sop
    fireEvent.click(container.querySelector('#nav-sop')!);
    await act(async () => {
      fireEvent.click(container.querySelector('[data-sop-capture]')!);
    });
    const hasSnap = store.state.project.operations.some(o => Boolean(o.sop?.snapshotDataUrl));
    expect(hasSnap).toBe(true);
  });
  it('loads Demo C (EV-Pack 400V) via #btn-load-demo-c, switches to Demo B via #btn-load-demo-b and Demo A (E-Drive 800V) via #btn-load-demo-a', async () => {
    const { store, container } = mountApp();
    fireEvent.click(container.querySelector('#btn-topbar-file')!);
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-load-demo-c')!);
    });
    expect(store.state.project.id).toBe('demo-ev-pack-400v');
    expect(store.state.project.operations).toHaveLength(19);
    expect(store.state.project.kaizen.active).toBe(false);

    // Pre-recorded Live SMED session opens directly with 2 measured laps
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    expect(container.querySelector('#live-stopwatch-stage')).not.toBeNull();
    expect(container.querySelectorAll('[data-live-lap]').length).toBe(2);

    // Master 3. PDCA Hub consolidates 11 active cards and 78,033 EUR/yr ROI
    fireEvent.click(container.querySelector('#nav-pdca')!);
    expect(container.querySelector('#table-pdca-consolidation')).not.toBeNull();
    expect(container.querySelectorAll('[data-pdca-card]').length).toBe(11);
    expect(container.querySelector('#kpi-pdca-roi-annual')?.textContent).toContain('78,033 EUR/yr');

    // Activating Simulation switches Yamazumi to Takt-compliant Future State
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    expect(store.state.project.kaizen.active).toBe(true);

    // Switching to Demo B preserves exact Assembly Line baseline
    fireEvent.click(container.querySelector('#btn-topbar-file')!);
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-load-demo-b')!);
    });
    expect(store.state.project.id).toBe('demo-line-a');

    // Switching to Demo A loads the full 16-module E-Drive 800V Assembly Cell
    fireEvent.click(container.querySelector('#btn-topbar-file')!);
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-load-demo-a')!);
    });
    expect(store.state.project.id).toBe('demo-edrive-800v');
    expect(store.state.project.kaizen.pdca?.length).toBeGreaterThanOrEqual(17);

    // Switching to Demo D from the Multi-Topology Gallery opens overview in Simulation mode (T0 -> Sim)
    fireEvent.click(container.querySelector('#btn-topbar-file')!);
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-load-demo-d')!);
    });
    expect(store.state.project.id).toBe('demo-giga-d');
    expect(store.state.project.operations.length).toBeGreaterThanOrEqual(50);
    expect(store.state.project.kaizen.active).toBe(true);
  });
  it('activates Simulation mode cleanly on both Mini-VSM and Spaghetti without altering measured baselines', () => {
    const { store, container } = mountApp();
    const baseAvg0 = store.state.project.buffers[0]!.wipAvg;

    // 1. Mini-VSM Simulation via What-If Apply WIP/2 and Sim WIP input
    fireEvent.click(container.querySelector('#nav-vsm')!);
    const leadCur = parseFloat(container.querySelector('#kpi-lead .v')!.textContent ?? '0');
    fireEvent.click(container.querySelector('#btn-vsm-sim-half')!);
    expect(store.state.project.kaizen.active).toBe(true);
    expect(store.state.project.buffers[0]!.wipAvg).toBe(baseAvg0); // measured buffer preserved!
    const leadSim = parseFloat(container.querySelector('#kpi-lead .v')!.textContent ?? '0');
    expect(leadSim).toBeLessThan(leadCur);
    const simInput = container.querySelector(`[data-vsm-sim-wip="${store.state.project.buffers[0]!.id}"]`) as HTMLInputElement;
    expect(simInput).not.toBeNull();
    fireEvent.change(simInput, { target: { value: '1' } });
    expect(parseFloat(container.querySelector('#kpi-lead .v')!.textContent ?? '0')).toBeLessThan(leadSim);
    fireEvent.click(container.querySelector('#btn-vsm-sim-reset')!);
    expect(parseFloat(container.querySelector('#kpi-lead .v')!.textContent ?? '0')).toBeCloseTo(leadCur, 1);

    // 2. Spaghetti Simulation: layout sim bar active, corridor PDCA lowers walking in Simulation, Measured mode restores baseline
    fireEvent.click(container.querySelector('#nav-spaghetti')!);
    fireEvent.click(container.querySelector('#btn-mode-measured')!);
    const walkMeasured = parseFloat(container.querySelector('#kpi-walk-piece .v')!.textContent ?? '0');
    expect(container.querySelector('#spaghetti-sim-bar')).toBeNull();
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    expect(container.querySelector('#spaghetti-sim-bar')).not.toBeNull();
    fireEvent.click(container.querySelector('#table-corridors [data-corridor-pdca]')!);
    const walkSim = parseFloat(container.querySelector('#kpi-walk-piece .v')!.textContent ?? '0');
    expect(walkSim).toBeLessThan(walkMeasured);
    fireEvent.click(container.querySelector('#btn-mode-measured')!);
    expect(parseFloat(container.querySelector('#kpi-walk-piece .v')!.textContent ?? '0')).toBeCloseTo(walkMeasured, 1);
  });
  it('switches Variations & Mudas KPI and Pareto chart between Measured and Simulation modes (without removed #muda-sim-panel)', () => {
    const { store, container } = mountApp();
    fireEvent.click(container.querySelector('#nav-variations')!);
    expect(container.querySelector('#muda-sim-panel')).toBeNull();
    const lostMeasured = parseFloat(container.querySelector('#kpi-total-lost .v')!.textContent ?? '0');
    expect(lostMeasured).toBeGreaterThan(0);

    act(() => {
      const firstTag = store.state.project.mudaTags[0]!.id;
      store.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: true, mudaReductionPct: { [firstTag]: 50 } } }));
    });
    const lostSim = parseFloat(container.querySelector('#kpi-total-lost .v')!.textContent ?? '0');
    expect(lostSim).toBeLessThanOrEqual(lostMeasured);

    fireEvent.click(container.querySelector('#btn-mode-measured')!);
    expect(parseFloat(container.querySelector('#kpi-total-lost .v')!.textContent ?? '0')).toBeCloseTo(lostMeasured, 1);
  });
  it('supports adding Simulation Steps, Simulation Buffers on new steps, and Fixed Sim Takt without altering measured baselines', () => {
    const { store, container } = mountApp();
    const ops0 = store.state.project.operations.length;
    const bufs0 = store.state.project.buffers.length;
    const takt0 = store.state.project.takt.taktSeconds;

    fireEvent.click(container.querySelector('#nav-vsm')!);
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);

    // 1. Add a new Simulation Step
    fireEvent.click(container.querySelector('#btn-add-sim-step')!);
    expect(store.state.project.kaizen.simSteps).toHaveLength(1);
    expect(store.state.project.operations).toHaveLength(ops0); // baseline untouched

    // 2. Add a new Simulation Buffer (defaults to after the new Sim Step)
    fireEvent.click(container.querySelector('#btn-add-sim-buffer')!);
    expect(store.state.project.kaizen.simBuffers).toHaveLength(1);
    expect(store.state.project.buffers).toHaveLength(bufs0); // baseline untouched
    expect(store.state.project.kaizen.simBuffers![0]!.afterOperationId).toBe(store.state.project.kaizen.simSteps![0]!.id);

    // 3. Set Fixed Sim Takt in global Simulation banner
    const leadBeforeTakt = parseFloat(container.querySelector('#kpi-lead .v')!.textContent ?? '0');
    const simTaktInput = container.querySelector('#in-sim-takt') as HTMLInputElement;
    fireEvent.change(simTaktInput, { target: { value: '120' } });
    expect(store.state.project.kaizen.simTaktSec).toBe(120);
    expect(store.state.project.takt.taktSeconds).toBe(takt0); // baseline untouched
    const leadAfterTakt = parseFloat(container.querySelector('#kpi-lead .v')!.textContent ?? '0');
    expect(leadAfterTakt).not.toBeCloseTo(leadBeforeTakt, 1);

    // Verify Capacity view reflects Fixed Sim Takt
    fireEvent.click(container.querySelector('#nav-capacity')!);
    expect(container.querySelector('#kpi-takt .v')!.textContent).toContain('120');
  });
  it('isolates Mini-VSM buffer edits, moves, deletions, additions, What-If & PDCA from Current baseline and strips quick-insert on PNG export', () => {
    const { store, container } = mountApp();
    const baseCount = store.state.project.buffers.length;
    const baseFirst = { ...store.state.project.buffers[0]! };
    const baseSecond = { ...store.state.project.buffers[1]! };

    fireEvent.click(container.querySelector('#nav-vsm')!);
    expect(container.querySelector('#btn-add-buffer')).not.toBeNull();
    expect(container.querySelector('#btn-add-sim-buffer')).toBeNull();

    // Switch to Simulation from the unified topbar switch (no duplicate toggle inside Mini-VSM)
    expect(within(container.querySelector('#view-vsm')!).queryByRole('button', { name: 'Simulation' })).toBeNull();
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    expect(store.state.project.kaizen.active).toBe(true);
    expect(container.querySelector('#btn-add-buffer')).toBeNull();
    expect(container.querySelector('#btn-add-sim-buffer')).not.toBeNull();

    // Edit measured buffer name & WIP Avg in Simulation -> Current buffer untouched + "Meas:" hints shown
    const firstRow = container.querySelector(`[data-buffer-row="${baseFirst.id}"]`)!;
    fireEvent.change(firstRow.querySelector('input[aria-label="Sim measured buffer name"]')!, { target: { value: 'Kanban Sim 1' } });
    fireEvent.change(firstRow.querySelector(`[data-vsm-sim-wip="${baseFirst.id}"]`)!, { target: { value: '2' } });
    expect(store.state.project.buffers[0]!.name).toBe(baseFirst.name);
    expect(store.state.project.buffers[0]!.wipAvg).toBe(baseFirst.wipAvg);
    expect(firstRow.textContent).toContain(`Meas: ${baseFirst.name}`);
    expect(firstRow.textContent).toContain(`Meas: ${baseFirst.wipAvg}`);

    // Remove second measured buffer in Simulation -> stays in project.buffers, shows "Removed in Sim" + restore button
    fireEvent.click(container.querySelector(`[data-remove-sim-buf="${baseSecond.id}"]`)!);
    expect(store.state.project.buffers.length).toBe(baseCount);
    expect(container.querySelector(`[data-removed-sim-buf="${baseSecond.id}"]`)!.textContent).toContain('Removed in Sim');

    // Quick-insert a Sim Buffer from the SVG chart & verify svgToString strips .svg-no-export
    const quickBtn = container.querySelector('[data-vsm-quick-buf]')!;
    expect(quickBtn).not.toBeNull();
    const chartSvg = container.querySelector('#chart-vsm') as SVGSVGElement;
    expect(imageExport.svgToString(chartSvg).text).not.toContain('data-vsm-quick-buf');
    fireEvent.click(quickBtn);
    expect(store.state.project.kaizen.simBuffers).toHaveLength(1);
    const simBufId = store.state.project.kaizen.simBuffers![0]!.id;

    // Create PDCA card on the new Sim Buffer & apply What-If WIP/2 covering both measured and Sim buffers
    fireEvent.click(container.querySelector(`[data-sim-buffer-pdca="${simBufId}"]`)!);
    expect(store.state.project.kaizen.pdca?.some(a => a.vsmEffect?.bufferId === simBufId)).toBe(true);
    const simBufBeforeHalf = store.state.project.kaizen.simBuffers![0]!.wipAvg;
    fireEvent.click(container.querySelector('#btn-vsm-sim-half')!);
    expect(store.state.project.kaizen.simBuffers![0]!.wipAvg).toBeCloseTo(simBufBeforeHalf / 2, 1);
    expect(store.state.project.buffers).toHaveLength(baseCount);

    // Clicking + PDCA on a Removed-in-Sim buffer clears the virtual removal & hands control to the new Eliminate PDCA card; Current stays untouched
    fireEvent.click(container.querySelector(`[data-buffer-pdca="${baseSecond.id}"]`)!);
    expect(container.querySelector(`[data-removed-sim-buf="${baseSecond.id}"]`)).toBeNull();
    expect(store.state.project.kaizen.pdca?.some(a => a.vsmEffect?.bufferId === baseSecond.id && a.vsmEffect.targetWipAvg === 0)).toBe(true);
    fireEvent.click(container.querySelector('#btn-mode-measured')!);
    expect(store.state.project.buffers[0]!.name).toBe(baseFirst.name);
    expect(store.state.project.buffers[0]!.wipAvg).toBe(baseFirst.wipAvg);
    expect(store.state.project.buffers[1]!.wipAvg).toBe(baseSecond.wipAvg);
  });

  it('imports Yokoten PDCA actions from another local study via #btn-pdca-import modal', async () => {
    const { store, container } = mountApp();
    const sister = JSON.parse(JSON.stringify(store.state.project)) as typeof store.state.project;
    sister.id = 'study-sister-1';
    sister.name = 'Sister Line A';
    sister.kaizen = {
      ...sister.kaizen,
      pdca: [
        {
          id: 'sis-pdca-1',
          title: 'Quick-release clamp',
          phase: 'A',
          source: 'smed',
          owner: 'Maint',
          dueDate: '',
          operationIds: [sister.operations[0]!.id],
          reductionMode: 'sec',
          reductionValue: 5,
          enabled: true,
          note: '',
          capexCost: 1200,
        },
      ],
    };
    await store.persistence.saveProject(sister);
    await store.flushSave();

    fireEvent.click(container.querySelector('#nav-pdca')!);
    fireEvent.click(container.querySelector('#btn-pdca-import')!);

    const sel = container.querySelector('#sel-pdca-import-study') as HTMLSelectElement;
    fireEvent.change(sel, { target: { value: 'study-sister-1' } });
    await act(async () => { await new Promise(r => setTimeout(r, 80)); });

    fireEvent.click(container.querySelector('#btn-confirm-pdca-import')!);
    const imported = store.state.project.kaizen.pdca?.find(a => a.sharedGroupId === 'sis-pdca-1');
    expect(imported).toBeDefined();
    expect(imported!.enabled).toBe(false);
    expect(container.querySelector(`[data-pdca-yokoten="${imported!.id}"]`)).not.toBeNull();
  });
});
