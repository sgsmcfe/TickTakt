import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within, act } from '@testing-library/react';
import { handleHotkey } from '../phase1/Phase1Workspace';
import { clearAllVideoZooms, getVideoZoom } from '../../utils/videoZoom';
import { mountApp } from './testUtils';

beforeEach(() => {
  vi.restoreAllMocks();
  clearAllVideoZooms();
});

describe('Phase 1 — Mesure, Capture, Live Stopwatch & Timeline workflows', () => {
  it('switches between all 3 layouts via Disposition menu and opens the cinema inspector drawer', () => {
    const { container } = mountApp();
    const p1 = container.querySelector('#phase1')!;
    expect(p1.getAttribute('data-layout')).toBe('split_v');

    fireEvent.click(container.querySelector('#btn-layout-menu')!);
    fireEvent.click(container.querySelector('[data-layout-preset="left_v_tf"]')!);
    expect(p1.getAttribute('data-layout')).toBe('split_h');
    expect(container.querySelector('#phase1 .p1-col-left #pane-video')).not.toBeNull();
    expect(container.querySelector('#phase1 .p1-stack #pane-timeline')).not.toBeNull();
    expect(container.querySelector('#phase1 .p1-stack #pane-feed')).not.toBeNull();

    // Drag-swapping Timeline and Feed inside split_h preserves split_h layout
    const dt = { data: {} as Record<string, string>, setData(k: string, v: string) { this.data[k] = v; }, getData(k: string) { return this.data[k] ?? ''; }, types: ['text/ticktakt-pane'], effectAllowed: 'move' };
    fireEvent.dragStart(container.querySelector('[data-pane-drag="timeline"]')!, { dataTransfer: dt });
    fireEvent.drop(container.querySelector('#pane-feed')!, { dataTransfer: dt });
    expect(p1.getAttribute('data-layout')).toBe('split_h');

    fireEvent.click(container.querySelector('#btn-layout-menu')!);
    fireEvent.click(container.querySelector('[data-layout-preset="right_v_tf"]')!);
    expect(p1.getAttribute('data-layout')).toBe('split_h');
    expect(container.querySelector('#phase1 .p1-stack #pane-timeline')).not.toBeNull();
    expect(container.querySelector('#phase1 .p1-stack #pane-feed')).not.toBeNull();
    expect(container.querySelector('#phase1 .p1-col-right #pane-video')).not.toBeNull();

    fireEvent.click(container.querySelector('#btn-layout-menu')!);
    fireEvent.click(container.querySelector('[data-layout-preset="cinema"]')!);
    expect(p1.getAttribute('data-layout')).toBe('cinema');
    expect(container.querySelector('#phase1 .splitter.h')).not.toBeNull();
    expect(container.querySelector('#cinema-drawer')).toBeNull();

    fireEvent.click(container.querySelector('#btn-drawer')!);
    expect(container.querySelector('#cinema-drawer')).not.toBeNull();
  }, 15000);
  it('swaps Video, Timeline, and Feed via drag-and-drop and expands Timeline when Video or Feed floats', () => {
    const { store, container } = mountApp();
    // All 3 independent panes are docked in #phase1 with drag handles
    expect(container.querySelector('#phase1 #pane-video [data-pane-drag="video"]')).not.toBeNull();
    expect(container.querySelector('#phase1 #pane-timeline [data-pane-drag="timeline"]')).not.toBeNull();
    expect(container.querySelector('#phase1 #pane-feed [data-pane-drag="feed"]')).not.toBeNull();

    // Swap Video and Timeline via drag-and-drop
    const fakeDt = { data: {} as Record<string, string>, setData(k: string, v: string) { this.data[k] = v; }, getData(k: string) { return this.data[k] ?? ''; }, types: ['text/timestudy-pane'], effectAllowed: 'move' };
    fireEvent.dragStart(container.querySelector('[data-pane-drag="video"]')!, { dataTransfer: fakeDt });
    fireEvent.drop(container.querySelector('#pane-timeline')!, { dataTransfer: fakeDt });
    expect(store.state.ui.prefs.panePositions).toEqual({ video: 'bottom', timeline: 'top', feed: 'right' });

    // Float Video -> #pane-video leaves #phase1, #video-float-popup opens, #btn-dock-video is unique
    fireEvent.click(container.querySelector('#btn-float-video')!);
    expect(container.querySelector('#phase1 #pane-video')).toBeNull();
    expect(document.querySelector('#video-float-popup')).not.toBeNull();
    expect(document.querySelectorAll('#btn-dock-video')).toHaveLength(1);

    // Float Feed -> #pane-feed leaves #phase1, #feed-float-popup opens, #btn-dock-feed is unique, #pane-timeline takes 100% of #phase1
    fireEvent.click(container.querySelector('#btn-float-feed')!);
    expect(container.querySelector('#phase1 #pane-feed')).toBeNull();
    expect(document.querySelector('#feed-float-popup')).not.toBeNull();
    expect(document.querySelectorAll('#btn-dock-feed')).toHaveLength(1);
    expect(container.querySelectorAll('#phase1 .p1-pane')).toHaveLength(1);
    expect(container.querySelector('#phase1 #pane-timeline')).not.toBeNull();

    // Re-dock both via toolbar buttons
    fireEvent.click(container.querySelector('#btn-dock-video')!);
    fireEvent.click(container.querySelector('#btn-dock-feed')!);
    expect(container.querySelector('#phase1 #pane-video')).not.toBeNull();
    expect(container.querySelector('#phase1 #pane-feed')).not.toBeNull();

    // 3rd row #quick-capture-bar removed; controls unified inside Timeline header + top-right overlay on Video
    expect(container.querySelector('#quick-capture-bar')).toBeNull();
    expect(container.querySelector('#phase1 #pane-timeline #btn-next-step')).not.toBeNull();
    expect(container.querySelector('#phase1 #pane-timeline #btn-tl-pause')).not.toBeNull();
    expect(container.querySelector('#phase1 #pane-timeline #btn-tl-auto')).not.toBeNull();
    expect(container.querySelector('#btn-auto-mode')).toBeNull();
    expect(container.querySelector('#sel-next-step')).toBeNull();
    expect(container.querySelector('#btn-jump-op')).toBeNull();
    expect(container.querySelector('[aria-label="Group timeline by"]')).toBeNull();
    expect(store.state.ui.tlAutoScale).toBe(false);
    fireEvent.click(container.querySelector('#btn-tl-fit')!);
    const fitZoom = store.state.ui.tlZoom;
    fireEvent.click(container.querySelector('#btn-tl-auto')!);
    expect(store.state.ui.tlAutoScale).toBe(true);
    expect(store.state.ui.tlZoom).toBeGreaterThan(fitZoom);
    fireEvent.click(container.querySelector('#btn-tl-zoom-in')!);
    expect(store.state.ui.tlAutoScale).toBe(false);
    expect(store.media.state.playing).toBe(false);
    fireEvent.click(container.querySelector('#btn-tl-pause')!);
    expect(store.media.state.playing).toBe(true);
    fireEvent.click(container.querySelector('#btn-tl-pause')!);
    expect(store.media.state.playing).toBe(false);
    expect(container.querySelector('#phase1 #pane-video .pane-overlay-controls #btn-float-video')).not.toBeNull();
    expect(container.querySelector('#phase1 #pane-video .pane-overlay-controls #btn-detach-video')).not.toBeNull();
    expect(container.querySelector('#phase1 #pane-feed #btn-detach-feed')).not.toBeNull();

    // Variant A Capture Context pill, Filters & inline Loop module in #context-bar; Follow Playhead + Zoom in Timeline header
    const ctxText = container.querySelector('#context-bar')!.textContent ?? '';
    expect(ctxText).toContain('Next takes assigned to: Auto');
    expect(ctxText).toContain('Filters');
    expect(container.querySelector('#btn-ctx-options')).toBeNull();
    expect(container.querySelector('#btn-toggle-shortcuts')).toBeNull();
    expect(container.querySelector('#context-bar #btn-ctx-loop')).not.toBeNull();
    expect(container.querySelector('#pane-timeline .tl-head #chk-follow-playhead')).not.toBeNull();
    expect(container.querySelector('#pane-timeline .tl-head #sel-tl-scale')).not.toBeNull();
    expect(container.querySelector('#pane-timeline .tl-head #btn-tl-fit')).not.toBeNull();

    // Float & Dock Timeline
    fireEvent.click(container.querySelector('#btn-float-timeline')!);
    expect(container.querySelector('#phase1 #pane-timeline')).toBeNull();
    expect(document.querySelector('#timeline-float-popup')).not.toBeNull();
    expect(document.querySelectorAll('#btn-dock-timeline')).toHaveLength(1);
    fireEvent.click(container.querySelector('#btn-dock-timeline')!);
    expect(container.querySelector('#phase1 #pane-timeline')).not.toBeNull();

    // Sticky timeline operation column has resizer handles and adjusts width between 120..700px
    expect(container.querySelectorAll('#timeline .tl-col-resizer').length).toBeGreaterThan(1);
    act(() => store.setUiFlag({ tlLabelWidth: 260 }));
    expect((container.querySelector('#timeline .tl-label') as HTMLElement).style.width).toBe('260px');
    act(() => store.setUiFlag({ tlLabelWidth: 900 }));
    expect(store.state.ui.tlLabelWidth).toBe(700);
  });
  it('defaults Video Timing to no Auto-Chain + Auto-Pause on Stop, supports explicit Auto-Chain, edits in Inspector, and undo/redo', () => {
    const { store, container } = mountApp();
    const initialCount = store.state.project.observations.length;

    const btnChain = container.querySelector('#btn-autochain-quick') as HTMLButtonElement;
    const btnPause = container.querySelector('#btn-autopause-quick') as HTMLButtonElement;
    expect(btnChain.getAttribute('aria-pressed')).toBe('false');
    expect(btnPause.getAttribute('aria-pressed')).toBe('true');
    expect(store.state.ui.autoChain).toBe(false);
    expect(store.state.ui.autoPause).toBe(true);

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

    // Unified Lap Feed auto-expands Détails (#obs-inspector) for the newly created observation, with Mix M2+M3 mini-track and no global #obs-note
    const newObsId = store.state.ui.selectedObsId!;
    expect(container.querySelector(`[data-lap-details="${newObsId}"]`)).not.toBeNull();
    expect(container.querySelector('#obs-inspector')).not.toBeNull();
    expect(container.querySelector('#obs-time-card')).not.toBeNull();
    expect(container.querySelector('#obs-mini-track')).not.toBeNull();
    expect(container.querySelector('#obs-note')).toBeNull();
    const firstMudaTag = store.state.project.mudaTags[0]!;
    fireEvent.focus(container.querySelector('#obs-muda-search')!);
    fireEvent.click(container.querySelector(`[data-live-muda="${newObsId}:${firstMudaTag.id}"]`)!);
    const note = container.querySelector(`[data-muda-causes="${newObsId}"] [data-muda-note="${firstMudaTag.id}"]`) as HTMLInputElement;
    fireEvent.change(note, { target: { value: 'Tool misplaced' } });
    expect(store.state.project.observations.at(-1)?.kaizenNote).toBe('Tool misplaced');

    // Undo restores note, muda entry, and observation count
    act(() => store.undo());
    expect(store.state.project.observations.at(-1)?.kaizenNote).toBe('');
    act(() => store.undo()); // undo addObsMudaEntry
    act(() => store.undo()); // undo observation capture
    expect(store.state.project.observations.length).toBe(initialCount);
    act(() => store.redo());
    expect(store.state.project.observations.length).toBe(initialCount + 1);

    // Explicitly enable Auto-Chain in Video mode and verify chaining opens 2nd cyclic op
    fireEvent.click(container.querySelector('#btn-autochain-quick')!);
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
    expect(document.querySelector('#obs-muda')).not.toBeNull();
    fireEvent.click(within(document.querySelector('#obs-muda')! as HTMLElement).getByText('Motion'));
    expect(store.state.project.observations[0]!.mudaTagIds).toContain('muda-motion');
    expect(key('z', { ctrlKey: true })).toBe(true);
    expect(store.state.project.observations[0]!.mudaTagIds).not.toContain('muda-motion');
    expect(key('y', { ctrlKey: true })).toBe(true);
    expect(store.state.project.observations[0]!.mudaTagIds).toContain('muda-motion');
  });
  it('adds cyclic/off-cycle operations at bottom, bulk pastes lines, imports CSV, and edits line setup', () => {
    const { store, container } = mountApp();
    const opCount0 = store.state.project.operations.length;

    fireEvent.click(container.querySelector('#nav-ops_setup')!);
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

    // Shopfloor Layout: add operator & station & location
    fireEvent.click(container.querySelector('#nav-layout')!);
    const opr0 = store.state.project.operators.length;
    const st0 = store.state.project.stations.length;
    fireEvent.change(container.querySelector('#new-operator')!, { target: { value: 'Operator 4' } });
    fireEvent.click(container.querySelector('#btn-add-operator')!);
    fireEvent.change(container.querySelector('#new-station')!, { target: { value: 'St 5 · Ship' } });
    fireEvent.click(container.querySelector('#btn-add-station')!);
    expect(store.state.project.operators.length).toBe(opr0 + 1);
    expect(store.state.project.stations.length).toBe(st0 + 1);
    expect(store.state.project.operators.at(-1)?.code).toBe('OP4');
    expect(store.state.project.stations.at(-1)?.code).toBe('ST5');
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

    // Unified Lap Feed auto-expands #obs-inspector for the selected observation
    const selId = store.state.ui.selectedObsId!;
    expect(selId).toBeDefined();
    fireEvent.focus(container.querySelector('#obs-muda-search')!);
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
  }, 15000);
  it('shifts an observation in time, links/unlinks split segments in Inspector, and imports a time matrix', () => {
    const { store, container } = mountApp();
    const first = store.state.project.observations[0]!;
    const peer = store.state.project.observations.find(o => o.operationId === first.operationId && o.id !== first.id)!;
    const origStart = first.startSec;

    act(() => store.setUiFlag({ selectedObsId: first.id }));
    fireEvent.click(screen.getByText('+1s'));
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
    // Inline + Operator inside Capture Context popover
    fireEvent.click(container.querySelector('#btn-ctx-capture')!);
    fireEvent.click(container.querySelector('#btn-quick-add-operator')!);
    const opInput = container.querySelector('#btn-quick-add-operator-input') as HTMLInputElement;
    fireEvent.change(opInput, { target: { value: 'Operator 4' } });
    fireEvent.keyDown(opInput, { key: 'Enter' });
    const newOpr = store.state.project.operators.find(o => o.name === 'Operator 4')!;
    expect(newOpr).toBeDefined();
    expect(store.state.ui.activeOperatorId).toBe(newOpr.id);

    // Inline + Station inside Capture Context popover
    fireEvent.click(container.querySelector('#btn-quick-add-station')!);
    const stInput = container.querySelector('#btn-quick-add-station-input') as HTMLInputElement;
    fireEvent.change(stInput, { target: { value: 'St 5 · Ship' } });
    fireEvent.keyDown(stInput, { key: 'Enter' });
    const newSt = store.state.project.stations.find(s => s.name === 'St 5 · Ship')!;
    expect(newSt).toBeDefined();
    expect(store.state.ui.activeStationId).toBe(newSt.id);
    fireEvent.click(container.querySelector('#btn-ctx-capture')!);

    // + Op & + Prise were removed from MultiTrackTimeline (moved to OperationsSetupView side drawer)
    expect(container.querySelector('#btn-quick-add-op')).toBeNull();
    expect(container.querySelector('#btn-quick-add-take')).toBeNull();

    // Quick-Jump palette create & start via '/' hotkey + Enter (inherits Operator 4 & St 5)
    act(() => { handleHotkey(store, new KeyboardEvent('keydown', { key: '/' })); });
    const search = container.querySelector('#jump-search') as HTMLInputElement;
    fireEvent.change(search, { target: { value: 'Apply label' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    const created2 = store.state.project.operations.find(o => o.name === 'Apply label')!;
    expect(created2).toBeDefined();
    expect(created2.defaultOperatorId).toBe(newOpr.id);
    expect(created2.defaultStationId).toBe(newSt.id);
    expect(store.state.ui.openCaptures[created2.id]).toBeDefined();

    // OperationsSetupView side drawer (#ops-detail-drawer): manual duration entry + chained mode
    fireEvent.click(container.querySelector('#nav-ops_setup')!);
    fireEvent.click(container.querySelector(`#btn-adv-op-${created2.id}`)!);
    expect(container.querySelector('#ops-detail-drawer')).not.toBeNull();
    const durInput = container.querySelector('#in-drawer-manual-dur') as HTMLInputElement;
    fireEvent.change(durInput, { target: { value: '5.4' } });
    fireEvent.click(container.querySelector('#btn-drawer-manual-add')!);
    expect(store.state.project.observations.filter(o => o.operationId === created2.id)).toHaveLength(1);
    // keepChained is ON by default: drawer stays open for a 2nd chained observation
    expect(container.querySelector('#ops-detail-drawer')).not.toBeNull();
    fireEvent.change(container.querySelector('#in-drawer-manual-dur') as HTMLInputElement, { target: { value: '6.1' } });
    fireEvent.click(container.querySelector('#btn-drawer-manual-add')!);
    expect(store.state.project.observations.filter(o => o.operationId === created2.id)).toHaveLength(2);
  });
  it('runs standalone Live Stopwatch with zero videos (incl. Live Gantt & SMED steps) and switches cleanly between Mesure, Analyse, and PDCA pillars', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Blank Gemba Cell'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    expect(store.state.project.videos.filter(v => !v.isLiveStopwatch)).toHaveLength(0);

    fireEvent.click(container.querySelector('#nav-phase1')!);
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    expect(container.querySelector('#live-stopwatch-stage')).not.toBeNull();
    expect(container.querySelector('#timeline')).not.toBeNull();

    act(() => { store.quickAddOperation('Live Torque Step'); });

    fireEvent.click(container.querySelector('#btn-next-step')!);
    act(() => { store.media.tick(4.5); });
    fireEvent.click(container.querySelector('#btn-stop-step')!);

    expect(store.state.project.observations).toHaveLength(1);
    const lap = store.state.project.observations[0]!;
    expect(lap.endSec - lap.startSec).toBeCloseTo(4.5, 2);

    fireEvent.click(container.querySelector('#nav-overview')!);
    expect(container.querySelector('#view-overview')).not.toBeNull();

    fireEvent.click(container.querySelector('#nav-pdca')!);
    expect(container.querySelector('#view-pdca')).not.toBeNull();
    expect(container.querySelector('#roi-card')).not.toBeNull();

    fireEvent.click(container.querySelector('#btn-pdca-open-diff')!);
    expect(container.querySelector('#view-compare')).not.toBeNull();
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

    // Open operation editor popup (#op-editor-popup) via timeline wrench icon
    fireEvent.click(container.querySelector(`[data-op-wrench="${store.state.project.operations[0]!.id}"]`)!);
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
  it('uses unified Auto-Chain and Auto-Pause across Video and Live modes', () => {
    const { store, container } = mountApp();

    // Video Timing defaults: Auto-Chain OFF, Auto-Pause on Stop ON
    expect(container.querySelector('#btn-autochain-quick')?.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('#btn-autopause-quick')?.getAttribute('aria-pressed')).toBe('true');

    // Switch to Live Stopwatch inside unified workspace: Auto-Chain and Auto-Pause stay unified
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    expect(container.querySelector('#live-stopwatch-stage')).not.toBeNull();
    expect(container.querySelector('#btn-autochain-quick')?.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('#btn-autopause-quick')?.getAttribute('aria-pressed')).toBe('true');

    // Stopping a capture in Live Mode pauses the stopwatch when Auto-Pause is ON
    const opId = store.state.project.operations[0]!.id;
    act(() => {
      store.media.play();
      store.toggleCapture(opId);
      store.media.seek(4.2);
      store.toggleCapture(opId);
    });
    expect(store.media.state.playing).toBe(false);

    // Toggle Auto-Chain ON in Live -> persists when switching back to Video
    fireEvent.click(container.querySelector('#btn-autochain-quick')!);
    expect(store.state.ui.autoChain).toBe(true);

    const firstVideo = store.state.project.videos.find(v => !v.isLiveStopwatch)!;
    fireEvent.change(container.querySelector('#sel-video')!, { target: { value: firstVideo.id } });
    expect(container.querySelector('#phase1')).not.toBeNull();
    expect(container.querySelector('#btn-autochain-quick')?.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('#btn-autopause-quick')?.getAttribute('aria-pressed')).toBe('true');
  });
  it('supports A-Z hotkeys across 26 visible operations (#27+ unmapped), Auto vs Override operator routing, and unified Video/Live operator filter', () => {
    const { store, container } = mountApp();
    const key = (k: string, opts: Partial<KeyboardEventInit> = {}) => {
      let res = false;
      act(() => { res = handleHotkey(store, new KeyboardEvent('keydown', { key: k, ...opts })); });
      return res;
    };

    // 1. Default Capture Context is Auto; Loop is centralized in #btn-ctx-loop (default cyclic)
    expect(store.state.ui.activeOperatorId).toBeUndefined();
    fireEvent.click(container.querySelector('#btn-ctx-capture')!);
    expect((container.querySelector('#sel-ctx-operator') as HTMLSelectElement).value).toBe('');
    expect(container.querySelector('#chk-loop-op-only')).toBeNull();
    fireEvent.click(container.querySelector('#btn-ctx-capture')!);
    expect(store.state.ui.loopScope).toBe('cyclic');

    // 2. Bulk-add enough operations to reach 28 visible operations
    const existingCount = store.visibleOps().length;
    const needed = Math.max(0, 28 - existingCount);
    const bulkLines = Array.from({ length: needed }, (_, i) => `Extra Op ${i + 1}`).join('\n');
    if (needed > 0) {
      act(() => { store.bulkAddOperations(bulkLines); });
    }
    const vis28 = store.visibleOps();
    expect(vis28.length).toBeGreaterThanOrEqual(28);

    // Lanes A..Z render letter badges and 27..52 render ⇧A..⇧Z
    expect(container.querySelector(`#lane-${vis28[0]!.id} .badge`)?.textContent).toBe('A');
    expect(container.querySelector(`#lane-${vis28[25]!.id} .badge`)?.textContent).toBe('Z');
    expect(container.querySelector(`#lane-${vis28[26]!.id} .badge`)?.textContent).toBe('⇧A');

    // Keys 'z' toggles #26 and Shift+A toggles #27 dynamically
    act(() => store.media.seek(40));
    expect(key('z')).toBe(true);
    expect(store.state.ui.openCaptures[vis28[25]!.id]).toBeDefined();
    act(() => store.media.seek(42));
    expect(key('z')).toBe(true);
    expect(store.state.ui.openCaptures[vis28[25]!.id]).toBeUndefined();
    act(() => store.media.seek(43));
    expect(key('A', { shiftKey: true })).toBe(true);
    expect(store.state.ui.openCaptures[vis28[26]!.id]).toBeDefined();
    act(() => store.media.seek(45));
    expect(key('A', { shiftKey: true })).toBe(true);
    expect(store.state.ui.openCaptures[vis28[26]!.id]).toBeUndefined();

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

    // 4. Selecting operator override inside Capture Context forces captures onto op2 WITHOUT filtering Timeline lanes
    fireEvent.click(container.querySelector('#btn-ctx-capture')!);
    fireEvent.change(container.querySelector('#sel-ctx-operator')!, { target: { value: 'op2' } });
    expect(store.state.ui.activeOperatorId).toBe('op2');
    expect(store.visibleOps().length).toBe(vis28.length);
    fireEvent.click(container.querySelector('#btn-ctx-capture')!);

    const obsBeforeOvr = store.state.project.observations.length;
    act(() => store.media.seek(70));
    expect(key(k1)).toBe(true); // opForOp1 belongs to op1, but op2 override forces op2!
    act(() => store.media.seek(74));
    expect(key(k1)).toBe(true);
    expect(store.state.project.observations[obsBeforeOvr]!.operatorId).toBe('op2');

    // 5. Display Filters popover (#btn-ctx-filters) filters Timeline lanes & A-Z hotkeys independently and renders removable chips
    fireEvent.click(container.querySelector('#btn-ctx-filters')!);
    const op2Chk = container.querySelector('#ctx-filters-popover [data-filter-op="op2"]') as HTMLInputElement;
    fireEvent.click(op2Chk);
    expect(store.state.ui.filterOperatorIds).toEqual(['op2']);
    const filteredOps = store.visibleOps();
    expect(filteredOps.every(o => o.defaultOperatorId === 'op2')).toBe(true);
    expect(container.querySelector(`#lane-${filteredOps[0]!.id} .badge`)?.textContent).toBe('A');
    expect(container.querySelector('[data-remove-filter="op:op2"]')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-ctx-filters')!);

    // Switching to Live Stopwatch preserves display filters
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    expect(store.state.ui.filterOperatorIds).toEqual(['op2']);
    expect(container.querySelector(`#lane-${filteredOps[0]!.id} .badge`)?.textContent).toBe('A');

    // Alt+0 resets Capture Context back to Auto without losing display filters; Tout effacer clears display filters
    expect(key('0', { altKey: true })).toBe(true);
    expect(store.state.ui.activeOperatorId).toBeUndefined();
    expect(store.state.ui.filterOperatorIds).toEqual([]);
    expect(store.visibleOps().length).toBeGreaterThanOrEqual(28);
  }, 15000);
  it('supports multi-select stations, categories, scope, and measurement states in Variant A Filters popover without altering Lap Feed', () => {
    const { store, container } = mountApp();
    const targetStation = store.state.project.stations[1] ?? store.state.project.stations[0]!;
    const feedBefore = container.querySelectorAll('#pane-feed [data-lap-row]').length;

    fireEvent.click(container.querySelector('#btn-ctx-filters')!);
    const stChk = container.querySelector(`#ctx-filters-popover [data-filter-st="${targetStation.id}"]`) as HTMLInputElement;
    fireEvent.click(stChk);
    expect(store.state.ui.filterStationIds).toEqual([targetStation.id]);
    const filteredOps = store.visibleOps();
    expect(filteredOps.length).toBeGreaterThan(0);
    expect(filteredOps.every(o => o.defaultStationId === targetStation.id)).toBe(true);
    expect(container.querySelector(`#lane-${filteredOps[0]!.id} .badge`)?.textContent).toBe('A');
    expect(container.querySelector('#ctx-ops-count')?.textContent).toContain(`${filteredOps.length} /`);

    // Lap Feed remains untouched by Timeline display filters
    expect(container.querySelectorAll('#pane-feed [data-lap-row]').length).toBe(feedBefore);

    // Filter by Lean category & measurement state
    fireEvent.click(container.querySelector('#ctx-filters-popover [data-filter-cat="VA"]')!);
    expect(store.state.ui.filterCategories).toEqual(['VA']);
    fireEvent.click(container.querySelector('#ctx-filters-popover [data-filter-state="muda"]')!);
    expect(store.state.ui.filterStates).toEqual(['muda']);

    // Clear all via popover button
    fireEvent.click(container.querySelector('#btn-ctx-filters-clear-pop')!);
    expect(store.state.ui.filterStationIds).toEqual([]);
    expect(store.state.ui.filterCategories).toEqual([]);
    expect(store.state.ui.filterStates).toEqual([]);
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

    // 1. Inspect lt1 in Phase 1: #obs-take-code is hidden from Inspector DOM (kept internal), #obs-segment-link is always inside #obs-time-card
    act(() => store.setUiFlag({ selectedObsId: 'lt1' }));
    const lt1DetailsBtn = container.querySelector('[data-lap-details="lt1"]')!;
    expect(lt1DetailsBtn.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelectorAll('#obs-take-code')).toHaveLength(0);
    expect(container.querySelectorAll('#obs-muda-search')).toHaveLength(1);
    expect(container.querySelectorAll('#obs-note')).toHaveLength(0);
    expect(container.querySelectorAll('#obs-time-card')).toHaveLength(1);
    expect(container.querySelectorAll('#obs-time-card #obs-segment-link')).toHaveLength(1);
    expect(container.querySelectorAll('#obs-mini-track')).toHaveLength(1);
    expect(container.querySelectorAll('#btn-delete-obs')).toHaveLength(0);
    expect(container.querySelectorAll('#obs-inspector #obs-operation')).toHaveLength(0);
    expect(container.querySelectorAll('#obs-inspector #obs-batchmode')).toHaveLength(0);
    const lt1Card = lt1DetailsBtn.closest('[data-live-lap="lt1"]')!;
    expect(lt1Card.querySelector('#obs-batchsize')).toBeNull();
    fireEvent.change(lt1Card.querySelector('#obs-batchmode')!, { target: { value: 'batch' } });
    expect(lt1Card.querySelector('#obs-batchsize')).not.toBeNull();
    fireEvent.change(lt1Card.querySelector('#obs-batchmode')!, { target: { value: 'one_piece' } });
    expect(lt1Card.querySelector('#obs-batchsize')).toBeNull();
    expect(lt1Card.querySelector('#obs-operation')).toBeNull();
    fireEvent.click(lt1Card.querySelector('[data-inline-edit="op"]')!);
    expect(lt1Card.querySelector('#obs-operation')).not.toBeNull();

    fireEvent.change(container.querySelector('#obs-start')!, { target: { value: '2.5' } });
    fireEvent.change(container.querySelector('#obs-end')!, { target: { value: '12.5' } });
    const updatedLt1 = store.state.project.observations.find(o => o.id === 'lt1')!;
    expect(updatedLt1.takeSeq).toBe(901);
    expect(updatedLt1.takeCode).toBe('Dem-T0901');

    // 2. Add & remove a declared (Muda + Note) preset in 1 click on lt4 without changing takeCode
    act(() => store.setUiFlag({ selectedObsId: 'lt4' }));
    fireEvent.focus(container.querySelector('#obs-muda-search')!);
    const reuseBtns = Array.from(container.querySelectorAll('#obs-reuse-mudas [data-muda-preset]')) as HTMLButtonElement[];
    const waitPreset = reuseBtns.find(b => b.textContent?.includes('Wait container'))!;
    expect(waitPreset).toBeDefined();
    fireEvent.click(waitPreset);
    expect(store.state.project.observations.find(o => o.id === 'lt4')!.mudaTagIds).toContain(tag0.id);
    expect(store.state.project.observations.find(o => o.id === 'lt4')!.mudaNotes?.[tag0.id]).toBe('Wait container');
    // Remove the added entry so lt4 returns to the 4-take LRT cluster clean state
    const removeBtn = container.querySelector('[data-muda-causes="lt4"] button.danger') as HTMLButtonElement;
    fireEvent.click(removeBtn);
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
    const openedObsId = store.state.ui.selectedObsId!;
    expect(container.querySelector(`#lane-${targetOp.id}`)?.classList.contains('sel')).toBe(true);
    expect(container.querySelector(`[data-obs="${openedObsId}"]`)?.classList.contains('sel')).toBe(true);
    expect(container.querySelector(`#live-laps-feed [data-live-lap="${openedObsId}"]`)?.classList.contains('sel')).toBe(true);

    // 5. Open a Live Stopwatch observation from PiP -> switches to Live session, seeks to startSec, and highlights in timeline & Lap Feed
    let liveSessionId = '';
    let liveObsId = '';
    act(() => {
      liveSessionId = store.createNewLiveSession('Gemba Live Check');
      store.commit(p => ({
        ...p,
        observations: [
          ...p.observations,
          { id: 'obs-live-pip', videoId: liveSessionId, operationId: targetOp.id, operatorId: p.operators[0]!.id, startSec: 18.4, endSec: 21.9, batchMode: 'one_piece', batchSize: 1, mudaTagIds: [], kaizenNote: '', excluded: false },
        ],
      }));
      liveObsId = 'obs-live-pip';
      store.setActive({ activeVideoId: pVideoId(store) });
      store.openObsClips([liveObsId], 'Live Check');
    });
    function pVideoId(s: typeof store) {
      return s.state.project.videos.find(v => !v.isLiveStopwatch)?.id ?? '';
    }
    fireEvent.click(container.querySelector('#pip-open-timeline')!);
    expect(store.state.ui.activeVideoId).toBe(liveSessionId);
    expect(store.media.state.time).toBeCloseTo(18.4, 1);
    expect(container.querySelector(`#live-laps-feed [data-live-lap="${liveObsId}"]`)?.classList.contains('sel')).toBe(true);
    expect(container.querySelector(`[data-obs="${liveObsId}"]`)?.classList.contains('sel')).toBe(true);
  });

  it('supports dedicated Operations & Line Setup tab, non-destructive type conversion, separate OP/OFF/SMED renumbering, PERT hover tooltips, and Live wrench popup', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Renumber & Convert'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });

    // Open Operations & Line Setup
    fireEvent.click(container.querySelector('#nav-ops_setup')!);
    expect(container.querySelector('#view-ops_setup')).not.toBeNull();

    // Create 2 cyclic, 1 off-cycle, 1 SMED
    fireEvent.change(container.querySelector('#new-op-name')!, { target: { value: 'First step' } });
    fireEvent.click(container.querySelector('#btn-add-op')!);
    fireEvent.change(container.querySelector('#new-op-name')!, { target: { value: 'Second step' } });
    fireEvent.click(container.querySelector('#btn-add-op')!);
    fireEvent.change(container.querySelector('#new-op-name')!, { target: { value: 'Restock' } });
    fireEvent.click(container.querySelector('#btn-add-offcycle')!);
    fireEvent.change(container.querySelector('#new-op-name')!, { target: { value: 'Die swap' } });
    fireEvent.click(container.querySelector('#btn-add-smed-step')!);

    const ops0 = store.state.project.operations;
    expect(ops0.map(o => o.code)).toEqual(['E1', 'E2', 'OFF1', 'SMED1']);
    const firstId = ops0[0]!.id;
    const secondId = ops0[1]!.id;
    const smedId = ops0[3]!.id;

    // Verify table format with no Move up/down buttons and no hotkey badges
    expect(container.querySelector('#ops-inline-table')).not.toBeNull();
    expect(container.querySelector('#ops-inline-table button[aria-label="Move up"]')).toBeNull();
    expect(container.querySelector('#ops-inline-table button[aria-label="Move down"]')).toBeNull();

    // Add Kaizen note + open + Avancé sub-row on second op, verify PERT chip data-tip
    act(() => {
      store.commit(p => ({
        ...p,
        operations: p.operations.map(o => (o.id === firstId ? { ...o, kaizenNote: 'Check fixture pin' } : o)),
      }));
    });
    fireEvent.click(container.querySelector(`#btn-adv-op-${secondId}`)!);
    const predChip = container.querySelector(`[data-op-adv="${secondId}"] button.chip`);
    expect(predChip?.getAttribute('data-tip')).toContain('E1 — First step');
    expect(predChip?.getAttribute('data-tip')).toContain('Check fixture pin');

    // Drag-and-drop second row onto first row -> E1 and E2 swap codes!
    const row1 = container.querySelector(`tr[data-op-row="${firstId}"]`)!;
    const row2 = container.querySelector(`tr[data-op-row="${secondId}"]`)!;
    fireEvent.dragStart(row2, { dataTransfer: { effectAllowed: 'move', setData: () => {} } });
    fireEvent.drop(row1, { dataTransfer: { getData: () => secondId } });
    expect(store.state.project.operations.find(o => o.id === secondId)!.code).toBe('E1');
    expect(store.state.project.operations.find(o => o.id === firstId)!.code).toBe('E2');

    // Column filtering: filter by Type=smed and by Designation, then reset
    fireEvent.change(container.querySelector('[data-op-filter="kind"]')!, { target: { value: 'smed' } });
    expect(container.querySelectorAll('#ops-inline-table tbody tr[data-op-row]')).toHaveLength(1);
    fireEvent.click(container.querySelector('#btn-reset-op-filters')!);
    expect(container.querySelectorAll('#ops-inline-table tbody tr[data-op-row]')).toHaveLength(4);
    fireEvent.change(container.querySelector('[data-op-filter="name"]')!, { target: { value: 'First' } });
    expect(container.querySelectorAll('#ops-inline-table tbody tr[data-op-row]')).toHaveLength(1);
    fireEvent.click(container.querySelector('#btn-reset-op-filters')!);

    // Non-destructive SMED -> OFF -> SMED conversion preserves smedType='external'
    fireEvent.change(container.querySelector(`[data-op-smed-type="${smedId}"]`)!, { target: { value: 'external' } });
    expect(store.state.project.operations.find(o => o.id === smedId)!.smedType).toBe('external');
    fireEvent.change(container.querySelector(`[data-op-kind="${smedId}"]`)!, { target: { value: 'off_cycle' } });
    expect(store.state.project.operations.find(o => o.id === smedId)!.code).toBe('OFF2');
    expect(store.state.project.operations.find(o => o.id === smedId)!.smedType).toBe('external');
    fireEvent.change(container.querySelector(`[data-op-kind="${smedId}"]`)!, { target: { value: 'smed' } });
    expect(store.state.project.operations.find(o => o.id === smedId)!.code).toBe('SMED1');
    expect(store.state.project.operations.find(o => o.id === smedId)!.smedType).toBe('external');

    // Simulation mode in Operations (topbar switch) adds SimSteps without mutating measured project.operations
    const measuredCountBefore = store.state.project.operations.length;
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    expect(container.querySelector('#ops-sim-panel')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-ops-add-sim-step')!);
    expect(store.state.project.kaizen.simSteps).toHaveLength(1);
    expect(store.state.project.operations).toHaveLength(measuredCountBefore);

    // Consonant auto-codes on Layout (Operators, Stations, Locations) in Measured mode
    fireEvent.click(container.querySelector('#nav-layout')!);
    fireEvent.click(container.querySelector('#btn-mode-measured')!);
    fireEvent.change(container.querySelector('#new-operator')!, { target: { value: 'Alice' } });
    fireEvent.click(container.querySelector('#btn-add-operator')!);
    fireEvent.change(container.querySelector('#new-station')!, { target: { value: 'Cell Prep' } });
    fireEvent.click(container.querySelector('#btn-add-station')!);
    fireEvent.change(container.querySelector('#new-location')!, { target: { value: 'Rack Vis' } });
    fireEvent.click(container.querySelector('#btn-add-location')!);
    expect(store.state.project.operators.at(-1)?.code).toBe('OP2');
    expect(store.state.project.stations.at(-1)?.code).toBe('ST2');
    expect(store.state.project.locations.at(-1)?.code).toBe('RCKV');

    // Unified Time Study (Live mode): timeline wrench button opens #op-editor-popup without starting capture
    fireEvent.click(container.querySelector('#nav-phase1')!);
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    expect(container.querySelector('#live-stopwatch-stage')).not.toBeNull();
    fireEvent.click(container.querySelector(`[data-op-wrench="${secondId}"]`)!);
    expect(container.querySelector('#op-editor-popup')).not.toBeNull();
    expect(Object.keys(store.state.ui.openCaptures)).toHaveLength(0);
  });

  it('isolates per-tag Muda notes when checking a second Muda, editing Gemba note, or declaring custom Mudas', () => {
    const { store, container } = mountApp();
    const obs0 = store.state.project.observations[0]!;
    const tag0 = store.state.project.mudaTags[0]!;
    const tag1 = store.state.project.mudaTags[1]!;

    // 1. Select obs0, type a note-first cause in #obs-muda-search and categorize it under tag0
    act(() => {
      store.setUiFlag({ selectedObsId: obs0.id, obsPopupOpen: false });
      store.editObs(obs0.id, { mudaTagIds: [], mudaEntries: undefined, mudaNotes: undefined, mudaDurations: undefined, kaizenNote: '' });
    });
    const searchIn = container.querySelector('#obs-muda-search') as HTMLInputElement;
    fireEvent.focus(searchIn);
    fireEvent.change(searchIn, { target: { value: 'Attente chariot' } });
    fireEvent.click(container.querySelector(`[data-muda-pick-type="${tag0.id}"]`)!);
    let cur = store.state.project.observations.find(o => o.id === obs0.id)!;
    expect(cur.mudaEntries).toHaveLength(1);
    expect(cur.mudaEntries![0]!.tagId).toBe(tag0.id);
    expect(cur.mudaEntries![0]!.note).toBe('Attente chariot');

    // 2. Add a SECOND occurrence of the SAME Muda type (tag0) with a different cause note -> both coexist!
    fireEvent.focus(searchIn);
    fireEvent.change(searchIn, { target: { value: 'Attente validation scan' } });
    fireEvent.click(container.querySelector(`[data-muda-pick-type="${tag0.id}"]`)!);
    cur = store.state.project.observations.find(o => o.id === obs0.id)!;
    expect(cur.mudaEntries).toHaveLength(2);
    expect(cur.mudaEntries!.map(e => [e.tagId, e.note])).toEqual([
      [tag0.id, 'Attente chariot'],
      [tag0.id, 'Attente validation scan'],
    ]);

    // 3. Add a third occurrence on tag1 via bare type click -> opens inline editor cleanly
    fireEvent.focus(searchIn);
    fireEvent.click(container.querySelector(`[data-muda-pick-type="${tag1.id}"]`)!);
    const tag1NoteInput = container.querySelector(`[data-muda-causes="${obs0.id}"] [data-muda-note="${tag1.id}"]`) as HTMLInputElement;
    expect(tag1NoteInput).not.toBeNull();
    fireEvent.change(tag1NoteInput, { target: { value: 'Outil mal rangé' } });
    cur = store.state.project.observations.find(o => o.id === obs0.id)!;
    expect(cur.mudaEntries).toHaveLength(3);
    expect(cur.kaizenNote).toBe('Attente chariot · Attente validation scan · Outil mal rangé');

    // 4. Collapsing Details switches to ultra-compact badge strip [data-muda-collapsed] + "+ Muda"
    fireEvent.click(container.querySelector(`[data-lap-details="${obs0.id}"]`)!);
    expect(container.querySelector('#obs-inspector')).toBeNull();
    const collapsedStrip = container.querySelector(`[data-muda-collapsed="${obs0.id}"]`)!;
    expect(collapsedStrip).not.toBeNull();
    expect(collapsedStrip.textContent).toContain('Attente chariot');
    expect(collapsedStrip.textContent).toContain('Attente validation scan');
    expect(collapsedStrip.querySelector(`[data-muda-quick-add="${obs0.id}"]`)).not.toBeNull();

    // 5. Declaring a rare custom Muda type via the bottom button inside A2 picker
    fireEvent.click(collapsedStrip.querySelector(`[data-muda-quick-add="${obs0.id}"]`)!);
    const search2 = container.querySelector('#obs-muda-search') as HTMLInputElement;
    fireEvent.change(search2, { target: { value: 'Reprise' } });
    fireEvent.click(container.querySelector('#btn-create-custom-muda-type')!);
    expect(store.state.project.mudaTags.some(t => t.name === 'Reprise')).toBe(true);
    expect(store.state.project.observations.find(o => o.id === obs0.id)!.mudaEntries).toHaveLength(4);
  });

  it('supports Single exclusive lap-split vs Parallel concurrent capture, stopAllCaptures, addManualObservation, and #obs-dur / #obs-start', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Capture Ergonomics'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => {
      store.quickAddOperation('Step Alpha');
      store.quickAddOperation('Step Beta');
    });
    const opA = store.state.project.operations.find(o => o.name === 'Step Alpha')!;
    const opB = store.state.project.operations.find(o => o.name === 'Step Beta')!;

    fireEvent.click(container.querySelector('#nav-phase1')!);
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);

    // Single mode (default): starting opB splits/closes opA
    expect(store.state.ui.captureParallel).toBe(false);
    act(() => { store.toggleCapture(opA.id); });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([opA.id]);
    act(() => { store.media.tick(2.0); store.toggleCapture(opB.id); });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([opB.id]);
    expect(store.state.project.observations.some(o => o.operationId === opA.id)).toBe(true);

    // Parallel mode: starting opA keeps opB open concurrently, then stopAllCaptures closes both
    fireEvent.click(container.querySelector('#btn-capture-parallel')!);
    expect(store.state.ui.captureParallel).toBe(true);
    act(() => { store.media.tick(1.5); store.toggleCapture(opA.id); });
    expect(Object.keys(store.state.ui.openCaptures).sort()).toEqual([opA.id, opB.id].sort());
    act(() => { store.media.tick(1.0); store.stopAllCaptures(); });
    expect(Object.keys(store.state.ui.openCaptures)).toHaveLength(0);

    // Manual observation + SmartInspector #obs-dur and #obs-start
    act(() => { store.addManualObservation(opA.id, 6.5); });
    const manualObs = store.state.project.observations.at(-1)!;
    expect(manualObs.operationId).toBe(opA.id);
    const manualObsId = manualObs.id;
    const obsDur = container.querySelector('#obs-dur') as HTMLInputElement;
    expect(obsDur).not.toBeNull();
    fireEvent.change(obsDur, { target: { value: '8.0' } });
    let updated = store.state.project.observations.find(o => o.id === manualObsId)!;
    expect(updated.endSec - updated.startSec).toBeCloseTo(8.0, 2);

    const obsStart = container.querySelector('#obs-start') as HTMLInputElement;
    fireEvent.change(obsStart, { target: { value: String(updated.endSec + 2) } });
    updated = store.state.project.observations.find(o => o.id === manualObsId)!;
    expect(updated.startSec).toBeCloseTo(updated.endSec - 8.0, 2);
  });

  it('isolates Phase 1 hotkeys when #settings-drawer or dialogs are open', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Modal Guard'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => { store.quickAddOperation('Op One'); });
    fireEvent.click(container.querySelector('#nav-phase1')!);
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    const op = store.state.project.operations[0]!;
    act(() => { store.toggleCapture(op.id); });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([op.id]);

    // Open settings drawer
    fireEvent.click(container.querySelector('#btn-autosave')!);
    expect(container.querySelector('#settings-drawer')).not.toBeNull();

    // Pressing 'a' or 'Escape' while #settings-drawer is open must NOT toggle/cancel open capture
    fireEvent.keyDown(window, { key: 'a', code: 'KeyA' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([op.id]);
  });

  it('prompts Alt+X split choice dialog for linked segments vs 2 separate takes', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Split Choice'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => { store.quickAddOperation('Op Split'); });
    const op = store.state.project.operations[0]!;
    fireEvent.click(container.querySelector('#nav-phase1')!);
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);

    act(() => { store.addManualObservation(op.id, 10); });
    const obs = store.state.project.observations.at(-1)!;
    act(() => {
      store.selectObservation(obs.id);
      store.media.seek((obs.startSec + obs.endSec) / 2);
    });

    // Trigger Alt+X -> opens #split-choice-dialog
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX', altKey: true });
    expect(container.querySelector('#split-choice-dialog')).not.toBeNull();

    // Choose Linked Segments (#btn-split-linked)
    fireEvent.click(container.querySelector('#btn-split-linked')!);
    expect(container.querySelector('#split-choice-dialog')).toBeNull();
    const linked = store.state.project.observations.filter(o => o.operationId === op.id);
    expect(linked).toHaveLength(2);
    expect(linked[0]!.segmentGroupId).toBeTruthy();
    expect(linked[0]!.segmentGroupId).toBe(linked[1]!.segmentGroupId);

    // Trigger Alt+X again on first half and choose Separate Takes (#btn-split-separate)
    act(() => {
      store.selectObservation(linked[0]!.id);
      store.media.seek((linked[0]!.startSec + linked[0]!.endSec) / 2);
    });
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX', altKey: true });
    fireEvent.click(container.querySelector('#btn-split-separate')!);
    const afterSep = store.state.project.observations.filter(o => o.operationId === op.id);
    expect(afterSep).toHaveLength(3);
    const segIds = afterSep.map(o => o.segmentGroupId).filter(Boolean);
    expect(segIds.length).toBeLessThan(3);
  });

  it('ignores Backspace deletion, supports Delete with #toast Undo button, and honors confirmBeforeDelete', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Delete Guard'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => { store.quickAddOperation('Op Del'); });
    const op = store.state.project.operations[0]!;
    fireEvent.click(container.querySelector('#nav-phase1')!);
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    act(() => { store.addManualObservation(op.id, 4); });
    const obs = store.state.project.observations.at(-1)!;
    act(() => { store.selectObservation(obs.id); });

    // Backspace must NOT delete
    fireEvent.keyDown(window, { key: 'Backspace' });
    expect(store.state.project.observations.some(o => o.id === obs.id)).toBe(true);

    // Delete deletes and shows Undo button in #toast
    act(() => { store.setPrefs({ confirmBeforeDelete: false }); });
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(store.state.project.observations.some(o => o.id === obs.id)).toBe(false);
    const undoBtn = container.querySelector('#toast .toast-action') as HTMLButtonElement | null;
    expect(undoBtn).not.toBeNull();
    fireEvent.click(undoBtn!);
    expect(store.state.project.observations.some(o => o.id === obs.id)).toBe(true);

    // confirmBeforeDelete = true asks confirmation
    act(() => {
      store.setPrefs({ confirmBeforeDelete: true });
      store.selectObservation(obs.id);
    });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(store.state.project.observations.some(o => o.id === obs.id)).toBe(true);
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(store.state.project.observations.some(o => o.id === obs.id)).toBe(false);
    confirmSpy.mockRestore();
  });

  it('guards active openCaptures on video switch and Parallel -> Single with #active-capture-confirm-dialog', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Capture Guard'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => {
      store.quickAddOperation('Op G1');
      store.quickAddOperation('Op G2');
      store.addVideo(new File([''], 'Video 1.mp4', { type: 'video/mp4' }), 30);
      store.addVideo(new File([''], 'Video 2.mp4', { type: 'video/mp4' }), 30);
    });
    const v1 = store.state.project.videos[0]!;
    const v2 = store.state.project.videos[1]!;
    const op1 = store.state.project.operations[0]!;
    const op2 = store.state.project.operations[1]!;
    fireEvent.click(container.querySelector('#nav-phase1')!);
    act(() => { store.setActive({ activeVideoId: v1.id }); });

    // Enable Parallel mode and open 2 captures
    fireEvent.click(container.querySelector('#btn-capture-parallel')!);
    act(() => {
      store.toggleCapture(op1.id);
      store.media.seek(1.0);
      store.toggleCapture(op2.id);
      store.media.seek(2.5);
    });
    expect(Object.keys(store.state.ui.openCaptures)).toHaveLength(2);

    // Clicking Parallel -> Single opens guard dialog; Stay keeps both open
    fireEvent.click(container.querySelector('#btn-capture-parallel')!);
    expect(container.querySelector('#active-capture-confirm-dialog')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-guard-stay')!);
    expect(store.state.ui.captureParallel).toBe(true);
    expect(Object.keys(store.state.ui.openCaptures)).toHaveLength(2);

    // Switching video V1 -> V2 opens guard dialog; Save & Switch closes captures and switches to V2
    fireEvent.change(container.querySelector('#sel-video')!, { target: { value: v2.id } });
    expect(container.querySelector('#active-capture-confirm-dialog')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-guard-save')!);
    expect(store.state.ui.activeVideoId).toBe(v2.id);
    expect(Object.keys(store.state.ui.openCaptures)).toHaveLength(0);
    expect(store.state.project.observations.filter(o => o.videoId === v1.id)).toHaveLength(2);
  });

  it('provides #btn-autopause-quick toggle, disables #btn-next-step at 0 ops, and supports #btn-sample-demo-ready onboarding', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Cold Start'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    fireEvent.click(container.querySelector('#nav-phase1')!);

    // 0 ops -> #btn-next-step disabled
    const nextBtn = container.querySelector('#btn-next-step') as HTMLButtonElement;
    expect(nextBtn.disabled).toBe(true);

    // #btn-autopause-quick toggles ui.autoPause
    const beforePause = store.state.ui.autoPause;
    fireEvent.click(container.querySelector('#btn-autopause-quick')!);
    expect(store.state.ui.autoPause).toBe(!beforePause);

    // #btn-sample-demo-ready adds demo video + 3 starter ops
    const readyBtn = container.querySelector('#btn-sample-demo-ready') as HTMLButtonElement;
    expect(readyBtn).not.toBeNull();
    fireEvent.click(readyBtn);
    expect(store.state.project.videos.length).toBeGreaterThanOrEqual(1);
    expect(store.state.project.operations.length).toBe(3);
    expect((container.querySelector('#btn-next-step') as HTMLButtonElement).disabled).toBe(false);
  });

  it('supports dedicated #btn-ctx-loop / #ctx-loop-popover scoping (cyclic default, station, operator, SMED, follow-filters, reset)', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Loop Module Test'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    fireEvent.click(container.querySelector('#nav-phase1')!);

    // Set up 2 stations, 2 operators, and 4 operations (2 cyclic across ST1/ST2, 1 off-cycle, 1 SMED)
    let st1Id = '';
    let st2Id = '';
    let op1Id = '';
    let op2Id = '';
    let cyc1Id = '';
    let cyc2Id = '';
    let offId = '';
    let smedId = '';
    act(() => {
      store.quickAddStation('ST1');
      store.quickAddStation('ST2');
      store.quickAddOperator('OP1');
      store.quickAddOperator('OP2');
      st1Id = store.state.project.stations.find(s => s.name === 'ST1')!.id;
      st2Id = store.state.project.stations.find(s => s.name === 'ST2')!.id;
      op1Id = store.state.project.operators.find(o => o.name === 'OP1')!.id;
      op2Id = store.state.project.operators.find(o => o.name === 'OP2')!.id;
      store.setActive({ activeStationId: st1Id, activeOperatorId: op1Id });
      cyc1Id = store.quickAddOperation('Cyclic ST1')!.id;
      store.setActive({ activeStationId: st2Id, activeOperatorId: op2Id });
      cyc2Id = store.quickAddOperation('Cyclic ST2')!.id;
      store.setActive({ activeStationId: st1Id, activeOperatorId: op1Id });
      offId = store.quickAddOperation('Off-Cycle')!.id;
      store.setActive({ activeStationId: st2Id, activeOperatorId: op2Id });
      smedId = store.quickAddSmedOperation('SMED Setup', { smedType: 'internal' })!.id;
      store.commit(p => ({
        ...p,
        videos: [{ id: 'v1', name: 'demo.mp4', fileName: 'demo.mp4', durationSec: 60, isSyntheticDemo: true }],
        operations: p.operations.map(o => o.id === offId ? { ...o, scope: 'off_cycle' } : o),
      }));
      store.setActive({ activeStationId: undefined, activeOperatorId: undefined, activeVideoId: 'v1' });
    });

    // All 4 ops remain visible in the timeline
    expect(store.visibleOps().map((o) => o.id)).toEqual([cyc1Id, cyc2Id, offId, smedId]);

    // 1. Default loopScope === 'cyclic' excludes off-cycle and SMED ops from Enter even when visible
    expect(store.state.ui.loopScope).toBe('cyclic');
    expect(store.getLoopPool().map((o) => o.id)).toEqual([cyc1Id, cyc2Id]);
    act(() => {
      store.media.seek(1);
      store.advanceOperatorStep(); // starts cyc1Id
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([cyc1Id]);
    act(() => {
      store.media.seek(3);
      store.advanceOperatorStep(); // closes cyc1Id -> starts cyc2Id
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([cyc2Id]);
    act(() => {
      store.media.seek(5);
      store.advanceOperatorStep(); // wraps cyc2Id -> cyc1Id (skips offId and smedId)
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([cyc1Id]);
    // Close open capture before switching loop scope
    act(() => {
      store.media.seek(6);
      store.stopCapture(cyc1Id);
    });

    // 2. Open #ctx-loop-popover and select station ST1 -> loops strictly on ST1 cyclic ops while all 4 stay visible
    fireEvent.click(container.querySelector('#btn-ctx-loop')!);
    expect(container.querySelector('#ctx-loop-popover')).not.toBeNull();
    fireEvent.click(container.querySelector(`[data-loop-st="${st1Id}"]`)!);
    expect(store.getLoopPool().map((o) => o.id)).toEqual([cyc1Id]);
    expect(store.visibleOps().length).toBe(4);
    act(() => {
      store.media.seek(7);
      store.advanceOperatorStep();
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([cyc1Id]);
    act(() => {
      store.media.seek(8);
      store.advanceOperatorStep(); // loops back on cyc1Id only
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([cyc1Id]);
    act(() => {
      store.media.seek(9);
      store.stopCapture(cyc1Id);
    });

    // Clear ST1 station filter, select [data-loop-scope="smed"] -> loops strictly on SMED ops
    fireEvent.click(container.querySelector(`[data-loop-st="${st1Id}"]`)!);
    fireEvent.click(container.querySelector('[data-loop-scope="smed"]')!);
    expect(store.state.ui.loopScope).toBe('smed');
    expect(store.getLoopPool().map((o) => o.id)).toEqual([smedId]);
    act(() => {
      store.media.seek(10);
      store.advanceOperatorStep();
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([smedId]);
    act(() => {
      store.media.seek(11);
      store.stopCapture(smedId);
    });

    // 3. Select [data-loop-scope="all"] + [data-loop-op=op1Id] -> loops strictly on OP1 ops
    fireEvent.click(container.querySelector('[data-loop-scope="all"]')!);
    fireEvent.click(container.querySelector(`[data-loop-op="${op1Id}"]`)!);
    expect(store.getLoopPool().map((o) => o.id)).toEqual([cyc1Id, offId]);

    // 4. Checking #chk-loop-follow-filters synchronizes loop with active display filters
    act(() => { store.setUiFlag({ filterStationIds: [st2Id] }); });
    const followChk = container.querySelector('#chk-loop-follow-filters') as HTMLInputElement;
    fireEvent.click(followChk);
    expect(store.state.ui.loopFollowFilters).toBe(true);
    expect(store.getLoopPool().map((o) => o.id)).toEqual([cyc2Id, smedId]);

    // 5. #btn-ctx-loop-reset resets loop config back to default cyclic
    fireEvent.click(container.querySelector('#btn-ctx-loop-reset')!);
    expect(store.state.ui.loopScope).toBe('cyclic');
    expect(store.state.ui.loopFollowFilters).toBe(false);
    expect(store.state.ui.loopOperatorIds).toEqual([]);
    expect(store.state.ui.loopStationIds).toEqual([]);
    expect(store.getLoopPool().map((o) => o.id)).toEqual([cyc1Id, cyc2Id]);
  });

  it('stops capture on Shift+Enter even when #btn-next-step is focused, deduplicates loop station labels, and edits Takt in Phase 1', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Lot1 Polish'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => {
      store.quickAddStation('A1');
      const st = store.state.project.stations.at(-1)!;
      store.commit(p => ({ ...p, stations: p.stations.map(s => (s.id === st.id ? { ...s, code: 'A1' } : s)) }));
      store.quickAddOperation('Step 1');
      store.quickAddOperation('Step 2');
    });
    const op1 = store.state.project.operations[0]!;
    fireEvent.click(container.querySelector('#nav-phase1')!);
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);

    // 1. Station label deduplication & no title on #btn-ctx-loop when open
    fireEvent.click(container.querySelector('#btn-ctx-loop')!);
    const loopBtn = container.querySelector('#btn-ctx-loop')!;
    expect(loopBtn.getAttribute('title')).toBeNull();
    const loopPop = container.querySelector('#ctx-loop-popover')!;
    expect(loopPop.textContent).not.toContain('A1 · A1');
    fireEvent.click(loopBtn); // close popover

    // 2. Shift+Enter when #btn-next-step has focus stops active capture without chaining Step 2
    const nextBtn = container.querySelector('#btn-next-step') as HTMLButtonElement;
    act(() => { store.media.seek(1); store.toggleCapture(op1.id); });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([op1.id]);
    nextBtn.focus();
    act(() => {
      store.media.seek(4);
      nextBtn.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }));
    });
    expect(Object.keys(store.state.ui.openCaptures)).toHaveLength(0);
    expect(store.state.project.observations).toHaveLength(1);

    // 3. Takt editable directly in Operations & Steps
    fireEvent.click(container.querySelector('#nav-ops_setup')!);
    const taktIn = container.querySelector('#in-p1-takt') as HTMLInputElement;
    expect(taktIn).not.toBeNull();
    fireEvent.change(taktIn, { target: { value: '20' } });
    expect(store.state.project.takt.taktSeconds).toBe(20);
  });
});

describe('Video Zoom Mode (Phase 1, Compare & PiP 2x2)', () => {
  const mockRect = (el: Element, w = 640, h = 360) => {
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h, toJSON: () => ({}),
    } as DOMRect);
  };

  it('supports wheel zoom, interactive minimap, zone marquee, pan vs short-click play/pause, and Alt+Z / Escape', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Zoom Study'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => { store.addSampleDemoWithStarterOps(); });
    fireEvent.click(container.querySelector('#nav-phase1')!);

    const stage = container.querySelector('#video-zoom-stage')!;
    expect(stage).not.toBeNull();
    mockRect(stage, 640, 360);

    // 1. Wheel zoom in centered on cursor -> badge > 1.0x and minimap visible
    fireEvent.wheel(stage, { deltaY: -220, clientX: 320, clientY: 180 });
    const badge = container.querySelector('#video-zoom-badge')!;
    expect(badge.textContent).not.toBe('1.0×');
    expect(container.querySelector('[data-testid="video-zoom-minimap"]')).not.toBeNull();

    // 2. Pan drag (>= 4px) updates pan without toggling playback
    expect(store.media.state.playing).toBe(false);
    fireEvent.pointerDown(stage, { button: 0, pointerId: 1, clientX: 300, clientY: 200 });
    fireEvent.pointerMove(stage, { button: 0, pointerId: 1, clientX: 220, clientY: 150 });
    fireEvent.pointerUp(stage, { button: 0, pointerId: 1, clientX: 220, clientY: 150 });
    const vidId = store.state.ui.activeVideoId;
    expect(getVideoZoom(`main:${vidId}`).panX).toBeGreaterThan(0);
    expect(store.media.state.playing).toBe(false);

    // 3. Alt+Z when zoomed resets to 1.0x
    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', altKey: true });
    expect(badge.textContent).toBe('1.0×');
    expect(container.querySelector('[data-testid="video-zoom-minimap"]')).toBeNull();

    // 4. Alt+Z at 1x arms Zone mode; Escape disarms Zone mode WITHOUT cancelling an active capture
    const op = store.state.project.operations[0]!;
    act(() => { store.toggleCapture(op.id); });
    expect(store.getActiveOperatorCapture()).toBeDefined();

    fireEvent.keyDown(window, { key: 'z', code: 'KeyZ', altKey: true });
    const zoneBtn = container.querySelector('#btn-video-zoom-zone')!;
    expect(zoneBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });
    expect(zoneBtn.getAttribute('aria-pressed')).toBe('false');
    expect(store.getActiveOperatorCapture()).toBeDefined();

    // 5. Zone marquee drag zooms into region and auto-disarms Zone mode without mutating project JSON
    const obsBefore = store.state.project.observations.length;
    fireEvent.click(zoneBtn);
    expect(zoneBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.pointerDown(stage, { button: 0, pointerId: 2, clientX: 160, clientY: 90 });
    fireEvent.pointerMove(stage, { button: 0, pointerId: 2, clientX: 320, clientY: 180 });
    fireEvent.pointerUp(stage, { button: 0, pointerId: 2, clientX: 320, clientY: 180 });
    expect(zoneBtn.getAttribute('aria-pressed')).toBe('false');
    expect(getVideoZoom(`main:${vidId}`).scale).toBeCloseTo(4, 1);
    expect(store.state.project.observations.length).toBe(obsBefore);

    // 6. Reset button returns to 1.0x
    fireEvent.click(container.querySelector('#btn-video-zoom-reset')!);
    expect(badge.textContent).toBe('1.0×');
  });

  it('persists zoom per video in session memory and supports Compare & PiP 2x2 Synchro', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Multi Video Zoom'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => {
      store.addSampleDemoWithStarterOps();
      store.commit(p => ({
        ...p,
        videos: [...p.videos, { id: 'v2', name: 'Cam 2', fileName: 'cam2.mp4', durationSec: 30, isSyntheticDemo: true }],
      }));
    });
    fireEvent.click(container.querySelector('#nav-phase1')!);

    const v1Id = store.state.project.videos[0]!.id;
    const stage1 = container.querySelector('#video-zoom-stage')!;
    mockRect(stage1, 640, 360);
    fireEvent.doubleClick(stage1, { clientX: 320, clientY: 180 });
    expect(container.querySelector('#video-zoom-badge')!.textContent).toBe('2.5×');

    // Switch to v2 -> 1.0x; switch back to v1 -> 2.5x restored
    act(() => { store.requestVideoSwitch('v2'); });
    expect(container.querySelector('#video-zoom-badge')!.textContent).toBe('1.0×');
    act(() => { store.requestVideoSwitch(v1Id); });
    expect(container.querySelector('#video-zoom-badge')!.textContent).toBe('2.5×');

    // Compare mode + Synchro propagates zoom to compare stage
    fireEvent.click(container.querySelector('#btn-compare-video')!);
    const syncBtn = container.querySelector('#btn-compare-zoom-sync')!;
    fireEvent.click(syncBtn);
    expect(syncBtn.getAttribute('aria-pressed')).toBe('true');
    expect(getVideoZoom('cmp:v2').scale).toBeCloseTo(2.5, 2);

    // Open PiP 2x2 Grid and test #btn-pip-zoom-sync
    const op = store.state.project.operations[0]!;
    act(() => {
      store.addManualObservation(op.id, 3);
      store.addManualObservation(op.id, 4);
      store.openOpClips(op.id, { filter: 'all' });
    });
    expect(container.querySelector('#pip-modal')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-pip-grid')!);
    const cells = container.querySelectorAll('[data-pip-stage-cell]');
    expect(cells.length).toBe(2);

    const pipCell0 = cells[0]!.querySelector('.video-zoom-viewport')!;
    mockRect(pipCell0, 320, 180);
    fireEvent.doubleClick(pipCell0, { clientX: 160, clientY: 90 });
    expect(container.querySelector('#pip-zoom-badge')!.textContent).toBe('2.5×');

    const pipSyncBtn = container.querySelector('#btn-pip-zoom-sync')!;
    fireEvent.click(pipSyncBtn);
    expect(pipSyncBtn.getAttribute('aria-pressed')).toBe('true');
    const obsIds = Array.from(cells).map(c => c.getAttribute('data-pip-stage-cell')!);
    expect(getVideoZoom(`pip-cell:${obsIds[1]}`).scale).toBeCloseTo(2.5, 2);
  });

  it('vertically centers newly started recording operation on the timeline (Enter / hotkey / toggleCapture)', async () => {
    const { store, container } = mountApp();
    await act(async () => { await store.newProject('Timeline Center'); store.quickAddOperator("Operator 1"); store.quickAddStation("Station 1"); store.setView("phase1"); });
    act(() => {
      store.addSampleDemoVideo();
      for (let i = 1; i <= 12; i++) store.quickAddOperation(`Op ${i}`);
    });
    fireEvent.click(container.querySelector('#nav-phase1')!);

    const tlEl = container.querySelector('.p1-tl') as HTMLDivElement;
    expect(tlEl).not.toBeNull();
    Object.defineProperty(tlEl, 'clientHeight', { value: 224, configurable: true });
    Object.defineProperty(tlEl, 'scrollHeight', { value: 600, configurable: true });
    Object.defineProperty(tlEl, 'clientWidth', { value: 800, configurable: true });
    vi.spyOn(tlEl, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 224, width: 800, height: 224, toJSON: () => ({}),
    } as DOMRect);

    const laneEls = Array.from(tlEl.querySelectorAll('.tl-lane')) as HTMLDivElement[];
    expect(laneEls).toHaveLength(12);
    laneEls.forEach((lane, idx) => {
      vi.spyOn(lane, 'getBoundingClientRect').mockImplementation(() => {
        const top = 24 + idx * 48 - tlEl.scrollTop;
        return { x: 0, y: top, left: 0, top, right: 800, bottom: top + 48, width: 800, height: 48, toJSON: () => ({}) } as DOMRect;
      });
    });

    // 1. Enter across steps 1..6 -> Op 6 (idx=5) centered at scrollTop = 24 + 5*48 + 24 - (24 + 100) = 164
    for (let step = 0; step < 6; step++) {
      act(() => {
        store.media.seek(step + 1);
        store.advanceOperatorStep();
      });
    }
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([store.state.project.operations[5]!.id]);
    expect(tlEl.scrollTop).toBe(164);

    // 2. Starting another operation directly (Op 10, idx=9) centers Op 10 at scrollTop = 24 + 9*48 + 24 - 124 = 356
    const op10 = store.state.project.operations[9]!;
    act(() => {
      store.media.seek(10);
      store.toggleCapture(op10.id);
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([op10.id]);
    expect(tlEl.scrollTop).toBe(356);

    // 3. Advancing to Op 12 and wrapping back to Op 1 resets scrollTop to 0
    const op12 = store.state.project.operations[11]!;
    act(() => {
      store.media.seek(12);
      store.toggleCapture(op12.id);
    });
    expect(tlEl.scrollTop).toBe(376); // clamped to scrollHeight - clientHeight (600 - 224)
    act(() => {
      store.media.seek(13);
      store.advanceOperatorStep();
    });
    expect(Object.keys(store.state.ui.openCaptures)).toEqual([store.state.project.operations[0]!.id]);
    expect(tlEl.scrollTop).toBe(0);
  });

  it('cycles #btn-capture-quality, tags captured takes, edits #obs-quality, and marks full cycle via [data-mark-cycle-quality]', () => {
    const { store, container } = mountApp();
    fireEvent.click(container.querySelector('#nav-phase1')!);

    const qualityBtn = container.querySelector('#btn-capture-quality') as HTMLButtonElement;
    expect(qualityBtn).toBeTruthy();
    expect(store.state.ui.captureQuality).toBe('ok');

    // Cycle OK -> Rework -> Scrap -> OK
    fireEvent.click(qualityBtn);
    expect(store.state.ui.captureQuality).toBe('rework');
    fireEvent.click(qualityBtn);
    expect(store.state.ui.captureQuality).toBe('scrap');
    fireEvent.click(qualityBtn);
    expect(store.state.ui.captureQuality).toBe('ok');

    // Set captureQuality to 'rework' and record a take
    fireEvent.click(qualityBtn);
    expect(store.state.ui.captureQuality).toBe('rework');
    const firstOp = store.state.project.operations[0]!;
    const beforeCount = store.state.project.observations.length;
    act(() => {
      store.media.seek(20);
      store.toggleCapture(firstOp.id, 20);
    });
    act(() => {
      store.media.seek(24);
      store.stopCapture(firstOp.id, 24);
    });
    expect(store.state.project.observations.length).toBe(beforeCount + 1);
    const created = store.state.project.observations[store.state.project.observations.length - 1]!;
    expect(created.qualityStatus).toBe('rework');

    // Select the newly created take and change #obs-quality to 'scrap'
    act(() => {
      store.selectObservation(created.id);
    });
    const obsQualitySelect = container.querySelector('#obs-quality') as HTMLSelectElement;
    expect(obsQualitySelect).toBeTruthy();
    expect(obsQualitySelect.value).toBe('rework');
    fireEvent.change(obsQualitySelect, { target: { value: 'scrap' } });
    expect(store.state.project.observations.find(o => o.id === created.id)?.qualityStatus).toBe('scrap');

    // Bulk mark all takes in the same videoId + cycleIndex via [data-mark-cycle-quality]
    const cycleBtn = container.querySelector('[data-mark-cycle-quality]') as HTMLButtonElement;
    expect(cycleBtn).toBeTruthy();
    fireEvent.click(cycleBtn);
    const sameCycle = store.state.project.observations.filter(
      o => o.videoId === created.videoId && o.cycleIndex === created.cycleIndex,
    );
    expect(sameCycle.length).toBeGreaterThan(0);
    expect(sameCycle.every(o => o.qualityStatus === 'scrap')).toBe(true);
  });

  it('displays station pills, groups by station with dynamic A-Z hotkeys, auto-unfolds on capture, isolates station, and marks @ST override on bars', () => {
    const { store, container } = mountApp();
    fireEvent.click(container.querySelector('#nav-phase1')!);

    const stations = [...store.state.project.stations].sort((a, b) => a.order - b.order);
    expect(stations.length).toBeGreaterThanOrEqual(2);
    const stFirst = stations[0]!;
    const stSecond = stations[1]!;

    // Make an operation out of station order (op[0] -> stSecond, op[1] -> stFirst, op[2] -> unassigned)
    const ops = [...store.state.project.operations].sort((a, b) => a.sequenceOrder - b.sequenceOrder);
    const op0 = ops[0]!;
    const op1 = ops[1]!;
    const op2 = ops[2]!;
    act(() => {
      store.commit(p => ({
        ...p,
        operations: p.operations.map(o =>
          o.id === op0.id ? { ...o, defaultStationId: stSecond.id }
            : o.id === op1.id ? { ...o, defaultStationId: stFirst.id }
              : o.id === op2.id ? { ...o, defaultStationId: undefined }
                : o,
        ),
      }), 'test:assign-stations');
    });

    // 1. Station pills render on lanes and #btn-next-step
    expect(container.querySelector(`[id="lane-${op0.id}"] [data-lane-station="${stSecond.id}"]`)).not.toBeNull();
    expect(container.querySelector(`[id="lane-${op1.id}"] [data-lane-station="${stFirst.id}"]`)).not.toBeNull();
    expect(container.querySelector('#btn-next-step [data-next-station]')).not.toBeNull();

    // 2. Toggle #btn-tl-group-station ON -> groups by station order, unassigned at bottom, A-Z remapped
    const groupBtn = container.querySelector('#btn-tl-group-station') as HTMLButtonElement;
    expect(groupBtn).toBeTruthy();
    fireEvent.click(groupBtn);
    expect(store.state.ui.tlGroupByStation).toBe(true);

    const groupHeaders = Array.from(container.querySelectorAll('[data-station-group]')).map(el => el.getAttribute('data-station-group'));
    expect(groupHeaders[0]).toBe(stFirst.id);
    expect(groupHeaders[groupHeaders.length - 1]).toBe('__unassigned__');

    // First visible op in grouped order is op1 (stFirst), so toggleByIndex(0) starts op1 and shows [data-active-station]
    act(() => {
      store.media.seek(12);
      store.toggleByIndex(0);
    });
    expect(store.state.ui.openCaptures[op1.id]).toBeTruthy();
    expect(container.querySelector(`#active-step-pill [data-active-station="${stFirst.id}"]`)).not.toBeNull();
    act(() => {
      store.stopCapture(op1.id, 14);
    });

    // 3. Collapse stSecond, verify its lane is hidden, then start capture on op0 -> auto-unfolds
    const toggleSecond = container.querySelector(`[data-station-toggle="${stSecond.id}"]`) as HTMLButtonElement;
    expect(toggleSecond).toBeTruthy();
    fireEvent.click(toggleSecond);
    expect(container.querySelector(`#lane-${op0.id}`)).toBeNull();

    act(() => {
      store.media.seek(15);
      store.toggleCapture(op0.id, 15);
    });
    expect(container.querySelector(`#lane-${op0.id}`)).not.toBeNull();
    act(() => {
      store.stopCapture(op0.id, 17);
    });

    // 4. Quick station isolate filter
    const filterBtn = container.querySelector(`[data-station-filter="${stFirst.id}"]`) as HTMLButtonElement;
    expect(filterBtn).toBeTruthy();
    fireEvent.click(filterBtn);
    expect(store.state.ui.filterStationIds).toEqual([stFirst.id]);
    expect(container.querySelector(`#lane-${op1.id}`)).not.toBeNull();
    expect(container.querySelector(`#lane-${op0.id}`)).toBeNull();
    fireEvent.click(container.querySelector(`[data-station-filter="${stFirst.id}"]`) as HTMLButtonElement);
    expect(store.state.ui.filterStationIds).toEqual([]);

    // 5. Station override on an observation renders [data-obs-st-override] on .tl-bar
    const obsForOp1 = store.state.project.observations.find(
      o => o.operationId === op1.id && o.videoId === store.state.ui.activeVideoId,
    );
    expect(obsForOp1).toBeTruthy();
    act(() => {
      store.editObs(obsForOp1!.id, { stationId: stSecond.id });
    });
    expect(container.querySelector(`[data-obs="${obsForOp1!.id}"] [data-obs-st-override="${stSecond.id}"]`)).not.toBeNull();
  });
});

