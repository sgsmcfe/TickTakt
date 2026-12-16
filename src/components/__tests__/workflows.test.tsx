import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { App } from '../../App';
import { StudyProvider } from '../../state/StudyContext';
import { StudyStore } from '../../state/StudyStore';
import { MemoryKV, ProjectStore } from '../../storage/persistence';
import { buildDemoProject } from '../../data/demoProject';
import { handleHotkey } from '../phase1/Phase1Workspace';
import * as imageExport from '../../export/imageExport';

function mountApp() {
  const store = new StudyStore(new ProjectStore(new MemoryKV()), buildDemoProject());
  const utils = render(
    <StudyProvider store={store}>
      <App />
    </StudyProvider>,
  );
  return { store, ...utils };
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 1 capture & workspace workflows', () => {
  it('switches between all 3 layouts and opens the cinema inspector drawer', () => {
    const { container } = mountApp();
    const p1 = container.querySelector('#phase1')!;
    expect(p1.getAttribute('data-layout')).toBe('split_v');

    fireEvent.click(screen.getByText(/Left \/ Right/i));
    expect(p1.getAttribute('data-layout')).toBe('split_h');

    fireEvent.click(screen.getByText(/Cinema/i));
    expect(p1.getAttribute('data-layout')).toBe('cinema');
    expect(container.querySelector('#cinema-drawer')).toBeNull();

    fireEvent.click(container.querySelector('#btn-drawer')!);
    expect(container.querySelector('#cinema-drawer')).not.toBeNull();
  });

  it('defaults Video Timing to no Auto-Chain + Auto-Pause on Stop, supports explicit Auto-Chain, edits in Inspector, and undo/redo', () => {
    const { store, container } = mountApp();
    const initialCount = store.state.project.observations.length;

    const chkChain = container.querySelector('#chk-autochain') as HTMLInputElement;
    const chkPause = container.querySelector('#chk-autopause') as HTMLInputElement;
    expect(chkChain.checked).toBe(false);
    expect(chkPause.checked).toBe(true);
    expect(store.state.ui.autoChain).toBe(false);
    expect(store.state.ui.autoPause).toBe(true);
    expect(store.state.ui.liveAutoChain).toBe(true);

    // Play video, seek to 10s, click first operation lane to start capture
    act(() => { store.media.play(); store.media.seek(10); });
    expect(store.media.state.playing).toBe(true);
    const firstOp = store.state.project.operations[0]!;
    fireEvent.click(container.querySelector(`#lane-${firstOp.id}`)!);
    expect(Object.keys(store.state.ui.openCaptures)).toContain(firstOp.id);
    expect(container.querySelector('#rec-indicator')).not.toBeNull();

    // Advance virtual playhead to 15.5s and stop capture: no Auto-Chain & video auto-pauses
    act(() => store.media.seek(15.5));
    fireEvent.click(container.querySelector(`#lane-${firstOp.id}`)!);
    expect(store.state.project.observations.length).toBe(initialCount + 1);
    expect(Object.keys(store.state.ui.openCaptures)).toHaveLength(0);
    expect(store.media.state.playing).toBe(false);

    // Switch to docked Inspector tab to verify the newly created observation
    fireEvent.click(container.querySelector('#tab-inspector')!);
    expect(container.querySelector('#obs-inspector')).not.toBeNull();
    const note = container.querySelector('#obs-note') as HTMLTextAreaElement;
    fireEvent.change(note, { target: { value: 'Tool misplaced' } });
    expect(store.state.project.observations.at(-1)?.kaizenNote).toBe('Tool misplaced');

    // Undo restores note / observation count
    act(() => store.undo());
    expect(store.state.project.observations.at(-1)?.kaizenNote).toBe('');
    act(() => store.undo());
    expect(store.state.project.observations.length).toBe(initialCount);
    act(() => store.redo());
    expect(store.state.project.observations.length).toBe(initialCount + 1);

    // Explicitly enable Auto-Chain in Video mode and verify chaining opens 2nd cyclic op
    fireEvent.click(chkChain);
    expect(store.state.ui.autoChain).toBe(true);
    act(() => store.media.seek(16));
    fireEvent.click(container.querySelector(`#lane-${firstOp.id}`)!);
    act(() => store.media.seek(20));
    fireEvent.click(container.querySelector(`#lane-${firstOp.id}`)!);
    expect(store.state.project.observations.length).toBe(initialCount + 2);
    const secondOp = store.state.project.operations[1]!;
    expect(Object.keys(store.state.ui.openCaptures)).toContain(secondOp.id);
  });

  it('handles keyboard shortcuts (Space, Arrows, A-Z, Alt+M, Esc, Delete, Ctrl+Z/Y)', () => {
    const { store } = mountApp();
    const key = (k: string, opts: Partial<KeyboardEventInit> = {}) => {
      let res = false;
      act(() => { res = handleHotkey(store, new KeyboardEvent('keydown', { key: k, ...opts })); });
      return res;
    };

    expect(store.media.state.playing).toBe(false);
    expect(key(' ')).toBe(true);
    expect(store.media.state.playing).toBe(true);
    expect(key(' ')).toBe(true);
    expect(store.media.state.playing).toBe(false);

    act(() => store.media.seek(20));
    expect(key('ArrowRight', { shiftKey: true })).toBe(true);
    expect(store.media.state.time).toBeCloseTo(25, 1);
    expect(key('ArrowLeft', { shiftKey: true })).toBe(true);
    expect(store.media.state.time).toBeCloseTo(20, 1);

    // Start op #1 ('A') with 'a', cancel with Escape; digit '1' is no longer bound to op toggle
    expect(key('1')).toBe(false);
    expect(key('a')).toBe(true);
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([store.visibleOps()[0]!.id]);
    expect(key('Escape')).toBe(true);
    expect(Object.keys(store.state.ui.openCaptures).length).toBe(0);

    // Select an observation, tag Muda with Alt+M, undo with Ctrl+Z
    const obsId = store.state.project.observations[0]!.id;
    act(() => store.setUiFlag({ selectedObsId: obsId }));
    expect(key('m', { altKey: true })).toBe(true);
    expect(store.state.project.observations[0]!.mudaTagIds).toContain('muda-motion');
    expect(key('z', { ctrlKey: true })).toBe(true);
    expect(store.state.project.observations[0]!.mudaTagIds).not.toContain('muda-motion');
    expect(key('y', { ctrlKey: true })).toBe(true);
    expect(store.state.project.observations[0]!.mudaTagIds).toContain('muda-motion');
  });

  it('adds cyclic/off-cycle operations at bottom, bulk pastes lines, imports CSV, and edits line setup', () => {
    const { store, container } = mountApp();
    const opCount0 = store.state.project.operations.length;

    fireEvent.click(container.querySelector('#tab-operations')!);
    fireEvent.change(container.querySelector('#new-op-name')!, { target: { value: 'De-burr edge' } });
    fireEvent.click(container.querySelector('#btn-add-op')!);
    expect(store.state.project.operations.length).toBe(opCount0 + 1);

    // Bulk multiline creation
    fireEvent.click(container.querySelector('#btn-toggle-bulk-ops')!);
    fireEvent.change(container.querySelector('#bulk-ops-textarea')!, {
      target: { value: 'Check torque | VA\nWalk to bin | MUDA' },
    });
    fireEvent.click(container.querySelector('#btn-bulk-ops-add')!);
    expect(store.state.project.operations.length).toBe(opCount0 + 3);

    // Import CSV off-cycle tasks
    fireEvent.change(container.querySelector('#csv-offcycle')!, {
      target: { value: 'Change pallet;100;180\nCalibrate gauge;200;90' },
    });
    fireEvent.click(container.querySelector('#btn-import-csv')!);
    expect(store.state.project.operations.length).toBe(opCount0 + 5);

    // Line Setup tab: add operator & station & location
    fireEvent.click(container.querySelector('#tab-setup')!);
    const opr0 = store.state.project.operators.length;
    const st0 = store.state.project.stations.length;
    fireEvent.change(container.querySelector('#new-operator')!, { target: { value: 'Operator 4' } });
    fireEvent.click(container.querySelector('#btn-add-operator')!);
    fireEvent.change(container.querySelector('#new-station')!, { target: { value: 'St 5 · Ship' } });
    fireEvent.click(container.querySelector('#btn-add-station')!);
    expect(store.state.project.operators.length).toBe(opr0 + 1);
    expect(store.state.project.stations.length).toBe(st0 + 1);
  });

  it('loops Enter across all cyclic ops 1..N..1 (plus optional Op-only), stops with Shift+Enter / Alt+S, switches operators via Alt+0/Alt+1-9/Alt+O, jumps via /, reuses Mudas, and sets Muda duration', () => {
    const { store, container } = mountApp();
    const key = (k: string, opts: Partial<KeyboardEventInit> = {}) => {
      let res = false;
      act(() => { res = handleHotkey(store, new KeyboardEvent('keydown', { key: k, ...opts })); });
      return res;
    };

    // By default: Operator is Auto (undefined) and loopOperatorOnly = false, so Enter loops through ALL cyclic operations across operators
    expect(store.state.ui.activeOperatorId).toBeUndefined();
    expect(store.state.ui.loopOperatorOnly).toBe(false);
    act(() => store.media.seek(5));
    expect(key('Enter')).toBe(true);
    const seenOps: string[] = [store.getActiveOperatorCapture()!.operationId];
    for (let step = 1; step <= 8; step++) {
      act(() => store.media.seek(5 + step * 2));
      expect(key('Enter')).toBe(true);
      const cap = store.getActiveOperatorCapture();
      if (cap && !seenOps.includes(cap.operationId)) seenOps.push(cap.operationId);
    }
    expect(seenOps.length).toBeGreaterThan(3);

    // Stop without chaining with Shift+Enter, and verify Alt+S stops too
    act(() => store.media.seek(30));
    expect(key('Enter', { shiftKey: true })).toBe(true);
    expect(store.getActiveOperatorCapture()).toBeUndefined();
    act(() => store.media.seek(31));
    expect(key('a')).toBe(true);
    expect(store.getActiveOperatorCapture()).toBeDefined();
    act(() => store.media.seek(36));
    expect(key('s', { altKey: true })).toBe(true);
    expect(store.getActiveOperatorCapture()).toBeUndefined();

    // Switch to docked Inspector, tag Motion and set real Muda duration (3.5s)
    fireEvent.click(container.querySelector('#tab-inspector')!);
    const selId = store.state.ui.selectedObsId!;
    expect(selId).toBeDefined();
    const motionBtn = within(container.querySelector('#obs-muda')!).getByText('Motion');
    fireEvent.click(motionBtn);
    const durInput = container.querySelector('[data-muda-dur="muda-motion"]') as HTMLInputElement;
    expect(durInput).not.toBeNull();
    fireEvent.change(durInput, { target: { value: '3.5' } });
    expect(store.state.project.observations.find(o => o.id === selId)?.mudaDurations?.['muda-motion']).toBe(3.5);

    // Switch operator via Alt+2 -> cycle via Alt+O -> Auto via Alt+0
    expect(key('2', { altKey: true })).toBe(true);
    expect(store.state.ui.activeOperatorId).toBe('op2');
    expect(key('o', { altKey: true })).toBe(true);
    expect(store.state.ui.activeOperatorId).toBe('op3');
    expect(key('o', { altKey: true })).toBe(true);
    expect(store.state.ui.activeOperatorId).toBeUndefined();
    expect(key('o', { altKey: true })).toBe(true);
    expect(store.state.ui.activeOperatorId).toBe('op1');
    expect(key('0', { altKey: true })).toBe(true);
    expect(store.state.ui.activeOperatorId).toBeUndefined();

    // Quick-Jump palette via '/' to jump to any op (e.g., Pack & label)
    expect(key('/')).toBe(true);
    expect(container.querySelector('#jump-palette')).not.toBeNull();
    const search = container.querySelector('#jump-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Pack' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(container.querySelector('#jump-palette')).toBeNull();
    expect(store.state.ui.openCaptures['pack']).toBeDefined();
  });

  it('shifts an observation in time, links/unlinks split segments in Inspector, and imports a time matrix', () => {
    const { store, container } = mountApp();
    const first = store.state.project.observations[0]!;
    const peer = store.state.project.observations.find(o => o.operationId === first.operationId && o.id !== first.id)!;
    const origStart = first.startSec;

    fireEvent.click(container.querySelector('#tab-inspector')!);
    act(() => store.setUiFlag({ selectedObsId: first.id }));
    fireEvent.click(screen.getByText('+1s →'));
    expect(store.state.project.observations[0]!.startSec).toBeCloseTo(origStart + 1, 2);

    // Link two segments of the same operation via Inspector dropdown
    const linkSel = container.querySelector('#sel-link-segment') as HTMLSelectElement;
    expect(linkSel).not.toBeNull();
    fireEvent.change(linkSel, { target: { value: peer.id } });
    const aAfter = store.state.project.observations.find(o => o.id === first.id)!;
    const bAfter = store.state.project.observations.find(o => o.id === peer.id)!;
    expect(aAfter.segmentGroupId).toBeDefined();
    expect(aAfter.segmentGroupId).toBe(bAfter.segmentGroupId);

    // Unlink via button
    fireEvent.click(container.querySelector('#btn-unlink-seg')!);
    expect(store.state.project.observations.find(o => o.id === first.id)!.segmentGroupId).toBeUndefined();

    // Import an operations × cycles CSV matrix (sequential default)
    let imported = false;
    act(() => {
      imported = store.importMatrix('Operation,1,2\nStep A,10,12\nStep B,5,6\n', { label: 'Sheet1' });
    });
    expect(imported).toBe(true);
    const stepA = store.state.project.operations.find(o => o.name === 'Step A')!;
    const stepAObs = store.state.project.observations.filter(o => o.operationId === stepA.id);
    expect(stepAObs.length).toBe(2);
    expect(stepAObs[0]!.startSec).toBe(0);
    expect(stepAObs[1]!.startSec).toBe(15); // chained right after Step B (10 + 5)
  });

  it('adds operators, stations, and operations inline on-the-fly from ContextBar, Timeline, and / palette', () => {
    const { store, container } = mountApp();
    // Inline + Operator
    fireEvent.click(container.querySelector('#btn-quick-add-operator')!);
    const opInput = container.querySelector('#btn-quick-add-operator-input') as HTMLInputElement;
    fireEvent.change(opInput, { target: { value: 'Operator 4' } });
    fireEvent.keyDown(opInput, { key: 'Enter' });
    const newOpr = store.state.project.operators.find(o => o.name === 'Operator 4')!;
    expect(newOpr).toBeDefined();
    expect(store.state.ui.activeOperatorId).toBe(newOpr.id);

    // Inline + Station
    fireEvent.click(container.querySelector('#btn-quick-add-station')!);
    const stInput = container.querySelector('#btn-quick-add-station-input') as HTMLInputElement;
    fireEvent.change(stInput, { target: { value: 'St 5 · Ship' } });
    fireEvent.keyDown(stInput, { key: 'Enter' });
    const newSt = store.state.project.stations.find(s => s.name === 'St 5 · Ship')!;
    expect(newSt).toBeDefined();
    expect(store.state.ui.activeStationId).toBe(newSt.id);

    // Inline + Op -> Add & Start (inherits Operator 4 & St 5)
    act(() => store.media.seek(30));
    fireEvent.click(container.querySelector('#btn-quick-add-op')!);
    const qOpInput = container.querySelector('#quick-op-input') as HTMLInputElement;
    fireEvent.change(qOpInput, { target: { value: 'Scan barcode' } });
    fireEvent.click(container.querySelector('#btn-quick-op-start')!);
    const created = store.state.project.operations.find(o => o.name === 'Scan barcode')!;
    expect(created).toBeDefined();
    expect(created.defaultOperatorId).toBe(newOpr.id);
    expect(created.defaultStationId).toBe(newSt.id);
    expect(store.state.ui.openCaptures[created.id]).toBeDefined();

    // Quick-Jump palette create & start via Enter
    fireEvent.click(container.querySelector('#btn-jump-op')!);
    const search = container.querySelector('#jump-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Apply label' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    const created2 = store.state.project.operations.find(o => o.name === 'Apply label')!;
    expect(created2).toBeDefined();
    expect(store.state.ui.openCaptures[created2.id]).toBeDefined();
  });
});

describe('Phase 2 modules, PiP, Kaizen, and global controls', () => {
  it('navigates all 16 views without crashing and toggles theme, unit, sidebar, simulation mode, presets, PERT, and A3 mode', () => {
    const { store, container } = mountApp();
    const views = ['phase1', 'live', 'layout', 'settings', 'overview', 'variations', 'gantt', 'pert', 'yamazumi', 'smed', 'spaghetti', 'vsm', 'capacity', 'pdca', 'sop', 'exports'] as const;
    for (const v of views) {
      fireEvent.click(container.querySelector(`#nav-${v}`)!);
      const expectedSel = v === 'phase1' ? '#phase1' : `#view-${v}`;
      expect(container.querySelector(expectedSel)).not.toBeNull();
    }

    // PERT auto-chain test
    fireEvent.click(container.querySelector('#nav-pert')!);
    fireEvent.click(container.querySelector('#btn-pert-autochain')!);
    expect(store.state.project.operations.some(o => (o.predecessorIds?.length ?? 0) > 0)).toBe(true);
    fireEvent.click(container.querySelector('#btn-pert-clear')!);
    expect(store.state.project.operations.every(o => !o.predecessorIds?.length)).toBe(true);

    // Methodology Settings preset test
    fireEvent.click(container.querySelector('#nav-settings')!);
    fireEvent.click(container.querySelector('[data-preset="classic-bte"]')!);
    expect(store.state.project.methodology?.referenceBasis).toBe('mean');
    expect(store.state.project.methodology?.pfdAllowancePct).toBe(12);
    expect(container.querySelector('#kpi-meth-factor .v')?.textContent).toContain('1.120');
    fireEvent.click(container.querySelector('#btn-meth-reset')!);
    expect(store.state.project.methodology?.referenceBasis).toBe('lrt');
    expect(store.state.project.methodology?.pfdAllowancePct).toBe(0);

    // Global Measured vs Simulation mode banner (on Analyse/PDCA view)
    fireEvent.click(container.querySelector('#nav-overview')!);
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    expect(store.state.project.kaizen.active).toBe(true);
    expect(container.querySelector('#sim-banner')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-mode-measured')!);
    expect(store.state.project.kaizen.active).toBe(false);
    expect(container.querySelector('#sim-banner')).toBeNull();

    // A3 presentation mode
    fireEvent.click(container.querySelector('#btn-a3')!);
    expect(store.state.ui.a3).toBe(true);

    // Theme toggle
    fireEvent.click(container.querySelector('#btn-theme')!);
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Time unit toggle
    fireEvent.click(container.querySelector('#unit-cmin')!);
    expect(store.state.project.timeUnit).toBe('cmin');
    fireEvent.click(container.querySelector('#unit-mmss')!);
    expect(store.state.project.timeUnit).toBe('mmss');

    // Sidebar collapse
    fireEvent.click(container.querySelector('#btn-collapse')!);
    expect(store.state.ui.prefs.sidebarCollapsed).toBe(true);
  });

  it('opens PiP from Variations unexplained spikes and tagging a Muda removes the spike', () => {
    const { container } = mountApp();
    fireEvent.click(container.querySelector('#nav-variations')!);
    const spikesBefore = Number(container.querySelector('#kpi-spikes .v')!.textContent);
    expect(spikesBefore).toBeGreaterThan(0);

    const watchBtn = within(container.querySelector('#table-spikes')!).getAllByText(/Watch & tag/i)[0]!;
    fireEvent.click(watchBtn);
    expect(container.querySelector('#pip-modal')).not.toBeNull();

    // Tag Motion muda inside PiP
    const motionChip = within(container.querySelector('#pip-muda')!).getByText('Motion');
    fireEvent.click(motionChip);
    const spikesAfter = Number(container.querySelector('#kpi-spikes .v')!.textContent);
    expect(spikesAfter).toBe(spikesBefore - 1);

    fireEvent.click(container.querySelector('#pip-close')!);
    expect(container.querySelector('#pip-modal')).toBeNull();
  });

  it('runs Yamazumi Future State simulation with Water Spider, % reduction, 2-operator split, and interactive PDCA', () => {
    const { store, container } = mountApp();
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(screen.getByText('Kaizen Future State'));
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
    expect(store.state.project.kaizen.activeScenarioId).toBe('sc-1op');

    // Select 2-operator scenario and edit its target Takt
    fireEvent.click(container.querySelector('[data-scenario-row="sc-2op"]')!);
    expect(store.state.project.kaizen.activeScenarioId).toBe('sc-2op');
    const taktIn = container.querySelector('[data-scenario-takt="sc-2op"]') as HTMLInputElement;
    fireEvent.change(taktIn, { target: { value: '35' } });
    expect(store.state.project.kaizen.scenarios?.find(s => s.id === 'sc-2op')?.taktSeconds).toBe(35);
  });

  it('edits Shopfloor Layout from Mesure (linked from Spaghetti), Mini-VSM buffers, and Capacity demand', () => {
    const { store, container } = mountApp();

    // Spaghetti -> Edit Layout jumps to #view-layout in 1. Mesure
    fireEvent.click(container.querySelector('#nav-spaghetti')!);
    const blocks0 = store.state.project.layout.blocks.length;
    fireEvent.click(container.querySelector('#btn-edit-layout')!);
    expect(container.querySelector('#view-layout')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-add-obstacle')!);
    expect(store.state.project.layout.blocks.length).toBe(blocks0 + 1);

    // Mini-VSM + WIP PDCA link
    fireEvent.click(container.querySelector('#nav-vsm')!);
    const bufs0 = store.state.project.buffers.length;
    fireEvent.click(container.querySelector('#btn-add-buffer')!);
    expect(store.state.project.buffers.length).toBe(bufs0 + 1);

    // Capacity
    fireEvent.click(container.querySelector('#nav-capacity')!);
    fireEvent.click(screen.getByText('Calculate from demand'));
    expect(store.state.project.takt.mode).toBe('calculated');
    const demand = container.querySelector('#in-demand') as HTMLInputElement;
    fireEvent.change(demand, { target: { value: '20000' } });
    expect(store.state.project.takt.customerDemand).toBe(20000);
  });

  it('imports valid JSON and gracefully rejects corrupted JSON', async () => {
    const { store } = mountApp();
    let ok = true;
    await act(async () => { ok = await store.importText('{broken json'); });
    expect(ok).toBe(false);
    await waitFor(() => expect(store.state.ui.toast).toContain('Import failed'));

    const valid = JSON.stringify(buildDemoProject());
    await act(async () => { ok = await store.importText(valid); });
    expect(ok).toBe(true);
    expect(store.state.project.operations.length).toBeGreaterThan(10);
  });

  it('covers Lots 1-6 UI workflows: TMU unit, Live Stopwatch + Live Gantt, SOP/SWS, SMED -> PDCA, RPW+REBA+Variants, and Study Diff', () => {
    const { store, container } = mountApp();

    // TMU time unit switch in sidebar
    fireEvent.click(container.querySelector('#unit-tmu')!);
    expect(store.state.project.timeUnit).toBe('tmu');

    // Live Stopwatch Gemba mode with restored MultiTrackTimeline Gantt
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    expect(container.querySelector('#live-stopwatch-stage')).not.toBeNull();
    expect(container.querySelector('#live-timeline-wrap')).not.toBeNull();
    expect(container.querySelector('#timeline')).not.toBeNull();
    expect(store.state.project.videos.some(v => v.isLiveStopwatch)).toBe(true);

    // SOP & SWS view + Governance update
    fireEvent.click(container.querySelector('#nav-sop')!);
    expect(container.querySelector('#view-sop')).not.toBeNull();
    fireEvent.change(container.querySelector('#sel-gov-status')!, { target: { value: 'approved' } });
    expect(store.state.project.governance?.status).toBe('approved');
    fireEvent.click(screen.getByRole('button', { name: /Standardized Work Sheet/ }));
    expect(container.querySelector('#sws-sheet')).not.toBeNull();

    // SMED Analysis (in 2. Analyse) + Add Changeover Task
    fireEvent.click(container.querySelector('#nav-smed')!);
    expect(container.querySelector('#view-smed')).not.toBeNull();
    expect(container.querySelector('#roi-card')).toBeNull(); // ROI centralized in 3. PDCA!
    const ops0 = store.state.project.operations.length;
    fireEvent.click(container.querySelector('#btn-add-smed-task')!);
    expect(store.state.project.operations.length).toBe(ops0 + 1);
    expect(container.querySelector('#table-smed')).not.toBeNull();

    // Yamazumi: REBA coloring, Variants, and Auto-balance RPW
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(container.querySelector('#chk-yam-ergo')!);
    expect(container.querySelector('#table-ergo-exposure')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-add-variant')!);
    expect(container.querySelector('#sel-variant-mode')).not.toBeNull();
    fireEvent.click(screen.getByText('Kaizen Future State'));
    fireEvent.click(container.querySelector('#btn-autobalance-rpw')!);
    expect(store.state.project.kaizen.active).toBe(true);

    // Exports & Study Diff comparator
    fireEvent.click(container.querySelector('#nav-exports')!);
    fireEvent.click(container.querySelector('#btn-diff-sim')!);
    expect(container.querySelector('#table-study-diff')).not.toBeNull();
    expect(container.querySelector('#table-study-diff-kpis')).not.toBeNull();
  });

  it('runs standalone Live Stopwatch with zero videos (incl. Live Gantt & SMED steps) and switches cleanly between Mesure, Analyse, and PDCA pillars', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Blank Gemba Cell'); });
    expect(store.state.project.videos.filter(v => !v.isLiveStopwatch)).toHaveLength(0);

    fireEvent.click(container.querySelector('#pillar-mesure')!);
    fireEvent.click(container.querySelector('#nav-live')!);
    expect(container.querySelector('#view-live')).not.toBeNull();
    expect(container.querySelector('#live-timeline-wrap')).not.toBeNull();

    const opInput = container.querySelector('#live-new-op-input') as HTMLInputElement;
    fireEvent.change(opInput, { target: { value: 'Live Torque Step' } });
    fireEvent.click(container.querySelector('#btn-live-add-op')!);

    fireEvent.click(container.querySelector('#btn-live-next')!);
    act(() => { store.media.tick(4.5); });
    fireEvent.click(container.querySelector('#btn-live-stop')!);

    expect(store.state.project.observations).toHaveLength(1);
    const lap = store.state.project.observations[0]!;
    expect(lap.endSec - lap.startSec).toBeCloseTo(4.5, 2);

    fireEvent.click(container.querySelector('#pillar-analyse')!);
    expect(container.querySelector('#view-overview')).not.toBeNull();

    fireEvent.click(container.querySelector('#pillar-pdca')!);
    expect(container.querySelector('#view-pdca')).not.toBeNull();
    expect(container.querySelector('#roi-card')).not.toBeNull();

    fireEvent.click(container.querySelector('#btn-pdca-open-diff')!);
    expect(container.querySelector('#view-exports')).not.toBeNull();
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

  it('loads Demo B (EV-Pack 400V Lyon-Vénissieux) via #btn-load-demo-b across Live SMED, Simulation, and 3. PDCA Hub, then switches back to Demo A', async () => {
    const { store, container } = mountApp();
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-load-demo-b')!);
    });
    expect(store.state.project.id).toBe('demo-ev-pack-400v');
    expect(store.state.project.operations).toHaveLength(19);
    expect(store.state.project.kaizen.active).toBe(false);

    // Pre-recorded Live SMED session opens directly with 2 measured laps
    fireEvent.click(container.querySelector('#nav-live')!);
    expect(container.querySelector('#view-live')).not.toBeNull();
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

    // Switching back to Demo A preserves exact Demo A baseline
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-load-demo')!);
    });
    expect(store.state.project.id).toBe('demo-line-a');
  });

  it('supports floating popups, intra-study Muda preset reuse, multi-card PDCA merge, and Gantt All Operations', () => {
    const { store, container } = mountApp();
    const obs0 = store.state.project.observations[0]!;
    const obs1 = store.state.project.observations[1]!;

    // Single bar select opens #obs-popup containing single #obs-inspector mount
    act(() => store.selectObservation(obs0.id, 'replace', [], true));
    expect(container.querySelector('#obs-popup')).not.toBeNull();
    expect(container.querySelectorAll('#obs-inspector')).toHaveLength(1);

    // Declare reusable Muda on obs0 and apply preset to obs1
    act(() => store.applyDeclaredMuda([obs0.id], { tagName: 'Walking Tool', note: 'Rack far away', durationSec: 1.5 }));
    act(() => store.applyDeclaredMuda([obs1.id], { tagName: 'Walking Tool', note: 'Rack far away', durationSec: 1.5 }));
    expect(store.state.project.observations.find(o => o.id === obs1.id)!.kaizenNote).toContain('Rack far away');

    // Open operation editor popup (#op-editor-popup) & close with docked toggle
    fireEvent.click(container.querySelector(`#btn-edit-op-${store.state.project.operations[0]!.id}`)!);
    expect(container.querySelector('#op-editor-popup')).not.toBeNull();

    // Multi-card PDCA merge in #view-pdca
    act(() => {
      store.addPdcaAction({ title: 'Action One', operationIds: ['fetch'], reductionMode: 'sec', reductionValue: 1 });
      store.addPdcaAction({ title: 'Action Two', operationIds: ['load'], reductionMode: 'sec', reductionValue: 2 });
    });
    const ids = (store.state.project.kaizen.pdca ?? []).map(a => a.id);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    act(() => { store.mergePdcaActions(ids.slice(-2)); });
    expect((store.state.project.kaizen.pdca ?? []).at(-1)?.operationIds).toEqual(expect.arrayContaining(['fetch', 'load']));
  });

  it('exports the chart SVG (not the download button icon) when clicking ChartFrame PNG', () => {
    const spy = vi.spyOn(imageExport, 'downloadSvgAsPng').mockResolvedValue(undefined);
    const { container } = mountApp();
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    const btn = container.querySelector('#view-yamazumi .chart-frame button[title="Download PNG"]') as HTMLButtonElement;
    expect(btn).not.toBeNull();
    fireEvent.click(btn);
    expect(spy).toHaveBeenCalledTimes(1);
    const [passedSvg, passedName] = spy.mock.calls[0]!;
    expect(passedSvg.id).toBe('chart-yamazumi');
    expect(passedSvg.classList.contains('chart')).toBe(true);
    expect(passedName).toContain('yamazumi');
    const serialized = imageExport.svgToString(passedSvg);
    expect(serialized.width).toBe(900);
    expect(serialized.height).toBe(420);
  });

  it('svgToString normalizes absolute fragment URLs, strips root layout styles, and respects theme/explicit backgrounds', () => {
    expect(imageExport.normalizeSvgCssUrl('url("https://sgsmcfe.github.io/TimeStudy/#hatch-machine")')).toBe('url(#hatch-machine)');
    expect(imageExport.normalizeSvgCssUrl("url('#pert-arr-crit')")).toBe('url(#pert-arr-crit)');

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGSVGElement;
    svg.setAttribute('viewBox', '10 20 500 300');
    svg.style.setProperty('max-height', '68vh');
    svg.style.setProperty('width', '100%');
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    rect.setAttribute('x', '10');
    rect.setAttribute('y', '20');
    rect.setAttribute('width', '100');
    rect.setAttribute('height', '80');
    rect.setAttribute('fill', 'url(#hatch)');
    svg.appendChild(rect);
    document.body.appendChild(svg);
    try {
      const out = imageExport.svgToString(svg, '#1c1a17');
      expect(out.width).toBe(500);
      expect(out.height).toBe(300);
      expect(out.background).toBe('#1c1a17');
      expect(out.text).toContain('viewBox="10 20 500 300"');
      expect(out.text).not.toContain('max-height');
      expect(out.text).toMatch(/<rect[^>]*x="10"[^>]*y="20"[^>]*width="500"[^>]*height="300"[^>]*fill="#1c1a17"/);
    } finally {
      svg.remove();
    }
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

  it('keeps Video Timing and Live Stopwatch Auto-Chain defaults independent', () => {
    const { store, container } = mountApp();

    // Video Timing defaults: Auto-Chain OFF, Auto-Pause on Stop ON
    expect((container.querySelector('#chk-autochain') as HTMLInputElement).checked).toBe(false);
    expect((container.querySelector('#chk-autopause') as HTMLInputElement).checked).toBe(true);

    // Switch to Live Stopwatch: Auto-Chain ON by default, Auto-Pause hidden
    fireEvent.click(container.querySelector('#nav-live')!);
    expect(container.querySelector('#view-live')).not.toBeNull();
    const liveChainChk = container.querySelector('#chk-autochain') as HTMLInputElement;
    expect(liveChainChk.checked).toBe(true);
    expect(container.querySelector('#chk-autopause')).toBeNull();

    // Start & stop first live op card: auto-chains to next cyclic op without pausing clock
    const liveOps = container.querySelectorAll('#live-op-grid [data-live-op]');
    const firstId = liveOps[0]!.getAttribute('data-live-op')!;
    const secondOp = store.state.project.operations.filter(o => o.scope === 'cyclic')[1]!;
    fireEvent.click(liveOps[0]!);
    act(() => { store.media.tick(3); });
    fireEvent.click(container.querySelector(`[data-live-op="${firstId}"]`)!);
    expect(store.media.state.playing).toBe(true);
    expect(Object.keys(store.state.ui.openCaptures)).toContain(secondOp.id);

    // Toggling Auto-Chain OFF in Live leaves Video Auto-Chain untouched (still false), and vice versa
    fireEvent.click(container.querySelector('#chk-autochain')!);
    expect(store.state.ui.liveAutoChain).toBe(false);
    expect(store.state.ui.autoChain).toBe(false);

    fireEvent.click(container.querySelector('#btn-switch-video')!);
    expect(container.querySelector('#phase1')).not.toBeNull();
    const videoChainChk = container.querySelector('#chk-autochain') as HTMLInputElement;
    const videoPauseChk = container.querySelector('#chk-autopause') as HTMLInputElement;
    expect(videoChainChk.checked).toBe(false);
    expect(videoPauseChk.checked).toBe(true);

    fireEvent.click(videoChainChk);
    expect(store.state.ui.autoChain).toBe(true);
    expect(store.state.ui.liveAutoChain).toBe(false);
  });

  it('shows Browser Autosave status, Brave folder flag helper, and periodic JSON auto-backup selector', () => {
    const { store, container } = mountApp();

    const sideBtn = container.querySelector('#btn-autosave')!;
    expect(sideBtn.textContent).toContain('Autosaved · Browser');
    fireEvent.click(sideBtn);
    expect(container.querySelector('#view-exports')).not.toBeNull();
    expect(container.querySelector('#card-autosave')).not.toBeNull();
    expect(container.querySelector('#btn-copy-brave-flag')).not.toBeNull();

    const sel = container.querySelector('#sel-auto-backup') as HTMLSelectElement;
    expect(sel.value).toBe('0');
    fireEvent.change(sel, { target: { value: '5' } });
    expect(store.state.ui.prefs.autoBackupMin).toBe(5);
    expect(container.querySelector('#btn-autosave')!.textContent).toContain('Autosaved · Browser + 5m');
    fireEvent.change(sel, { target: { value: '0' } });
  });

  it('switches Variations & Mudas KPI and Pareto chart between Measured and Simulation modes', () => {
    const { container } = mountApp();
    fireEvent.click(container.querySelector('#nav-variations')!);
    const lostMeasured = parseFloat(container.querySelector('#kpi-total-lost .v')!.textContent ?? '0');
    expect(lostMeasured).toBeGreaterThan(0);

    const mudaInput = container.querySelector('#table-muda-sim input[data-muda-sim]') as HTMLInputElement;
    expect(mudaInput).not.toBeNull();
    fireEvent.change(mudaInput, { target: { value: '50' } });

    const lostSim = parseFloat(container.querySelector('#kpi-total-lost .v')!.textContent ?? '0');
    expect(lostSim).toBeLessThan(lostMeasured);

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

  it('uses piece count N (sum of batchSize) and study-piece amortization toggle across Variations & Yamazumi', () => {
    const { store, container } = mountApp();

    // Variations & Mudas: Pack (3 batches x 4 pcs = 12 pcs) displays 12 pieces and #chk-var-piece-basis defaults ON
    fireEvent.click(container.querySelector('#nav-variations')!);
    const varChk = container.querySelector('#chk-var-piece-basis') as HTMLInputElement;
    expect(varChk.checked).toBe(true);
    const packStat = store.state.project.observations.filter(o => o.operationId === 'pack');
    expect(packStat.length).toBe(3);
    expect(container.querySelector('#table-opstats')!.textContent).toContain('12 /');

    // Yamazumi: #chk-yam-piece-basis defaults ON, lists N (pcs) per op in Kaizen Future State (pack = 12/15 pcs), and toggles methodology flag
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(screen.getByText('Kaizen Future State'));
    const yamChk = container.querySelector('#chk-yam-piece-basis') as HTMLInputElement;
    expect(yamChk.checked).toBe(true);
    expect(container.querySelector('[data-yam-op-pcs="pack"]')!.textContent).toBe('12/15 pcs');
    fireEvent.click(yamChk);
    expect(store.state.project.methodology?.amortizeByStudyPieces).toBe(false);
    expect(container.querySelector('[data-yam-op-pcs="pack"]')!.textContent).toBe('12 pcs');
    fireEvent.click(container.querySelector('#chk-yam-piece-basis')!);
    expect(store.state.project.methodology?.amortizeByStudyPieces).toBe(true);
  });

  it('isolates Mini-VSM buffer edits, moves, deletions, additions, What-If & PDCA from Current baseline and strips quick-insert on PNG export', () => {
    const { store, container } = mountApp();
    const baseCount = store.state.project.buffers.length;
    const baseFirst = { ...store.state.project.buffers[0]! };
    const baseSecond = { ...store.state.project.buffers[1]! };

    fireEvent.click(container.querySelector('#nav-vsm')!);
    expect(container.querySelector('#btn-add-buffer')).not.toBeNull();
    expect(container.querySelector('#btn-add-sim-buffer')).toBeNull();

    // Switch to Simulation directly from Mini-VSM header Seg
    const vsmSimBtn = within(container.querySelector('#view-vsm')!).getByRole('button', { name: 'Simulation' });
    fireEvent.click(vsmSimBtn);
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

  it('supports A-Z hotkeys across 26 visible operations (#27+ unmapped), Auto vs Override operator routing, and unified Video/Live operator filter', () => {
    const { store, container } = mountApp();
    const key = (k: string, opts: Partial<KeyboardEventInit> = {}) => {
      let res = false;
      act(() => { res = handleHotkey(store, new KeyboardEvent('keydown', { key: k, ...opts })); });
      return res;
    };

    // 1. Default Operator is Auto, filter checkboxes are unchecked & disabled
    expect(store.state.ui.activeOperatorId).toBeUndefined();
    expect(container.querySelector('#chip-operator-auto')?.classList.contains('on')).toBe(true);
    const chkFilter = container.querySelector('#chk-filter-op') as HTMLInputElement;
    const chkLoop = container.querySelector('#chk-loop-op-only') as HTMLInputElement;
    expect(chkFilter.checked).toBe(false);
    expect(chkFilter.disabled).toBe(true);
    expect(chkLoop.checked).toBe(false);
    expect(chkLoop.disabled).toBe(true);

    // 2. Bulk-add enough operations to reach 28 visible operations
    const existingCount = store.visibleOps().length;
    const needed = Math.max(0, 28 - existingCount);
    const bulkLines = Array.from({ length: needed }, (_, i) => `Extra Op ${i + 1}`).join('\n');
    if (needed > 0) {
      act(() => { store.bulkAddOperations(bulkLines); });
    }
    const vis28 = store.visibleOps();
    expect(vis28.length).toBeGreaterThanOrEqual(28);

    // Lanes A..Z render letter badges and 27+ render #27, #28
    expect(container.querySelector(`#lane-${vis28[0]!.id} .badge`)?.textContent).toBe('A');
    expect(container.querySelector(`#lane-${vis28[25]!.id} .badge`)?.textContent).toBe('Z');
    expect(container.querySelector(`#lane-${vis28[26]!.id} .badge`)?.textContent).toBe('#27');

    // Keys 'a' and 'z' (plus Shift+Z) toggle operations #1 and #26 dynamically
    act(() => store.media.seek(40));
    expect(key('z')).toBe(true);
    expect(store.state.ui.openCaptures[vis28[25]!.id]).toBeDefined();
    act(() => store.media.seek(42));
    expect(key('Z', { shiftKey: true })).toBe(true);
    expect(store.state.ui.openCaptures[vis28[25]!.id]).toBeUndefined();

    // 3. Operator Auto follows each op.defaultOperatorId on direct A-Z capture AND across Enter Auto-Chain
    const opForOp1 = vis28.find(o => o.defaultOperatorId === 'op1' && o.scope === 'cyclic')!;
    const opForOp2 = vis28.find(o => o.defaultOperatorId === 'op2' && o.scope === 'cyclic')!;
    expect(opForOp1).toBeDefined();
    expect(opForOp2).toBeDefined();

    const idx1 = vis28.indexOf(opForOp1);
    const idx2 = vis28.indexOf(opForOp2);
    const k1 = String.fromCharCode(97 + idx1);
    const k2 = String.fromCharCode(97 + idx2);

    const obsBeforeAuto = store.state.project.observations.length;
    act(() => store.media.seek(50));
    expect(key(k1)).toBe(true);
    act(() => store.media.seek(53));
    expect(key(k1)).toBe(true);
    act(() => store.media.seek(54));
    expect(key(k2)).toBe(true);
    act(() => store.media.seek(58));
    expect(key(k2)).toBe(true);
    const recObs1 = store.state.project.observations[obsBeforeAuto]!;
    const recObs2 = store.state.project.observations[obsBeforeAuto + 1]!;
    expect(recObs1.operatorId).toBe('op1');
    expect(recObs2.operatorId).toBe('op2');

    // Auto-Chain Enter also preserves each operation's defaultOperatorId in Auto mode
    const firstCyclic = vis28.find(o => o.scope === 'cyclic')!;
    const nextAfterFirst = store.visibleOps().find(o => o.scope === 'cyclic' && o.sequenceOrder > firstCyclic.sequenceOrder && o.defaultOperatorId && o.defaultOperatorId !== firstCyclic.defaultOperatorId);
    if (nextAfterFirst) {
      act(() => {
        store.toggleCapture(firstCyclic.id, 60);
        store.advanceOperatorStep(62);
      });
      const chainedOpen = Object.values(store.state.ui.openCaptures)[0]!;
      expect(chainedOpen.operatorId).toBe(store.resolveOperatorId(store.state.project.operations.find(o => o.id === chainedOpen.operationId)));
      act(() => store.cancelCaptures());
    }

    // 4. Selecting operator override forces captures onto that operator & unlocks Filter
    fireEvent.click(container.querySelector('#chip-operator-op2')!);
    expect(store.state.ui.activeOperatorId).toBe('op2');
    expect(chkFilter.disabled).toBe(false);

    const obsBeforeOvr = store.state.project.observations.length;
    act(() => store.media.seek(70));
    expect(key(k1)).toBe(true); // opForOp1 belongs to op1, but op2 override forces op2!
    act(() => store.media.seek(74));
    expect(key(k1)).toBe(true);
    expect(store.state.project.observations[obsBeforeOvr]!.operatorId).toBe('op2');

    // Enable Filter ops (op2): visibleOps filters to op2 and dynamically re-maps letter A
    fireEvent.click(chkFilter);
    expect(store.state.ui.filterByOperator).toBe(true);
    const filteredOps = store.visibleOps();
    expect(filteredOps.every(o => o.defaultOperatorId === 'op2')).toBe(true);
    expect(container.querySelector(`#lane-${filteredOps[0]!.id} .badge`)?.textContent).toBe('A');

    // 5. Switch to Live Stopwatch -> #chk-live-filter-op mirrors ui.filterByOperator and Pad cards show A..Z
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    const chkLiveFilter = container.querySelector('#chk-live-filter-op') as HTMLInputElement;
    expect(chkLiveFilter.checked).toBe(true);
    expect(chkLiveFilter.disabled).toBe(false);
    expect(container.querySelector(`[data-live-op="${filteredOps[0]!.id}"] .badge`)?.textContent).toBe('A');

    // Switching back to Auto (Alt+0) resets filterByOperator to false & disables checkbox
    expect(key('0', { altKey: true })).toBe(true);
    expect(store.state.ui.activeOperatorId).toBeUndefined();
    expect(store.state.ui.filterByOperator).toBe(false);
    expect(chkLiveFilter.checked).toBe(false);
    expect(chkLiveFilter.disabled).toBe(true);
    expect(container.querySelector('#chip-operator-auto')?.classList.contains('on')).toBe(true);
  });

  it('keeps #obs-take-code immutable, links/unlinks grouped Muda presets, triggers 1 unified PDCA, and opens 4-take Grid 2x2 PiP from Yamazumi', () => {
    const { store, container } = mountApp();
    const targetOp = store.state.project.operations[0]!;
    const tag0 = store.state.project.mudaTags[0]!;

    // Seed an exact 4-take LRT cluster + 1 explained Muda spike on targetOp (while retaining a clean observation to link)
    act(() => {
      store.commit(p => {
        const rest = p.observations.filter(o => o.operationId !== targetOp.id);
        const opr = targetOp.defaultOperatorId || p.operators[0]!.id;
        const vid = p.videos[0]!.id;
        return {
          ...p,
          observations: [
            ...rest,
            { id: 'lt1', videoId: vid, operationId: targetOp.id, operatorId: opr, startSec: 2, endSec: 12, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false, takeSeq: 901, takeCode: 'Dem-T0901' },
            { id: 'lt2', videoId: vid, operationId: targetOp.id, operatorId: opr, startSec: 15, endSec: 25, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false, takeSeq: 902, takeCode: 'Dem-T0902' },
            { id: 'lt3', videoId: vid, operationId: targetOp.id, operatorId: opr, startSec: 28, endSec: 38, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false, takeSeq: 903, takeCode: 'Dem-T0903' },
            { id: 'lt4', videoId: vid, operationId: targetOp.id, operatorId: opr, startSec: 41, endSec: 51, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false, takeSeq: 904, takeCode: 'Dem-T0904' },
            { id: 'sp1', videoId: vid, operationId: targetOp.id, operatorId: opr, startSec: 55, endSec: 71, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [tag0.id], mudaNotes: { [tag0.id]: 'Wait container' }, kaizenNote: 'Wait container', excluded: false, takeSeq: 905, takeCode: 'Dem-T0905' },
          ],
          nextTakeSeq: 906,
        };
      });
    });

    // 1. Inspect lt1 in Phase 1: check #obs-take-code immutability across start/end edits
    act(() => store.setUiFlag({ selectedObsId: 'lt1' }));
    fireEvent.click(container.querySelector('#tab-inspector')!);
    const takeBadge = container.querySelector('#obs-take-code')!;
    expect(takeBadge.textContent?.trim()).toBe('Dem-T0901');

    fireEvent.change(container.querySelector('#obs-start')!, { target: { value: '2.5' } });
    fireEvent.change(container.querySelector('#obs-end')!, { target: { value: '12.5' } });
    expect(container.querySelector('#obs-take-code')?.textContent?.trim()).toBe('Dem-T0901');
    const updatedLt1 = store.state.project.observations.find(o => o.id === 'lt1')!;
    expect(updatedLt1.takeSeq).toBe(901);
    expect(updatedLt1.takeCode).toBe('Dem-T0901');

    // 2. Link & unlink a declared (Muda + Note) preset in 1 click on lt4 without changing takeCode
    act(() => store.setUiFlag({ selectedObsId: 'lt4' }));
    const reuseBtns = Array.from(container.querySelectorAll('#obs-reuse-mudas [data-muda-preset]')) as HTMLButtonElement[];
    const waitPreset = reuseBtns.find(b => b.textContent?.includes('Wait container'))!;
    expect(waitPreset).toBeDefined();
    expect(waitPreset.classList.contains('on')).toBe(false);
    fireEvent.click(waitPreset);
    expect(store.state.project.observations.find(o => o.id === 'lt4')!.mudaTagIds).toContain(tag0.id);
    expect(store.state.project.observations.find(o => o.id === 'lt4')!.mudaNotes?.[tag0.id]).toBe('Wait container');
    // Click again to unlink so lt4 returns to the 4-take LRT cluster clean state
    const waitPresetOn = Array.from(container.querySelectorAll('#obs-reuse-mudas [data-muda-preset]')).find(b => b.textContent?.includes('Wait container')) as HTMLButtonElement;
    expect(waitPresetOn.classList.contains('on')).toBe(true);
    fireEvent.click(waitPresetOn);
    expect(store.state.project.observations.find(o => o.id === 'lt4')!.mudaTagIds).not.toContain(tag0.id);

    // 3. Variations & Mudas grouped causes table + 1-click unified PDCA creation (no duplicates)
    fireEvent.click(container.querySelector('#nav-variations')!);
    expect(container.querySelector('#muda-groups-panel')).not.toBeNull();
    const pdcaBtn = container.querySelector('#table-muda-groups [data-muda-group-pdca]') as HTMLButtonElement;
    expect(pdcaBtn).not.toBeNull();
    const grpKey = pdcaBtn.getAttribute('data-muda-group-pdca')!;
    const pdcaBefore = (store.state.project.kaizen.pdca ?? []).filter(a => a.simLink?.kind === 'muda_note').length;
    fireEvent.click(pdcaBtn);
    const pdcaAfterFirst = (store.state.project.kaizen.pdca ?? []).filter(a => a.simLink?.kind === 'muda_note').length;
    expect(pdcaAfterFirst).toBe(pdcaBefore + 1);
    expect(container.querySelector(`#table-muda-groups [data-muda-group-pdca="${CSS.escape(grpKey)}"]`)).toBeNull();
    const rowEl = Array.from(container.querySelectorAll('#table-muda-groups [data-muda-group-row]')).find(r => r.getAttribute('data-muda-group-row') === grpKey)!;
    const pctInput = rowEl.querySelector('input[type="number"]') as HTMLInputElement;
    expect(pctInput).not.toBeNull();
    fireEvent.change(pctInput, { target: { value: '80' } });
    const linkedCards = (store.state.project.kaizen.pdca ?? []).filter(a => a.simLink?.kind === 'muda_note');
    expect(linkedCards.length).toBe(pdcaAfterFirst);
    expect(linkedCards.at(-1)?.reductionValue).toBe(80);

    // 4. Open 4-take LRT cluster from Yamazumi bar click, toggle Grid 2x2, and Open in timeline
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    const seg = container.querySelector(`#chart-yamazumi [data-op="${targetOp.id}"]`) as SVGElement;
    expect(seg).not.toBeNull();
    fireEvent.click(seg);
    expect(container.querySelector('#pip-modal')).not.toBeNull();
    expect(container.querySelector('#pip-take-code')?.textContent?.trim()).toBe('Dem-T0901');
    expect(container.querySelectorAll('#pip-take-list [data-pip-take]').length).toBe(4);

    fireEvent.click(container.querySelector('#btn-pip-grid')!);
    expect(container.querySelector('#pip-grid-stage')).not.toBeNull();
    expect(container.querySelectorAll('[data-pip-stage-cell]').length).toBe(4);

    fireEvent.click(container.querySelector('#pip-open-timeline')!);
    expect(store.state.ui.view).toBe('phase1');
    expect(store.media.state.time).toBeCloseTo(2.5, 1);
    expect(container.querySelector('#pip-modal')).toBeNull();
  });
});
