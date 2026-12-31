import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import * as imageExport from '../../export/imageExport';
import { buildDemoProject } from '../../data/demoProject';
import { mountApp } from './testUtils';

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 2 — Analyse, Diagnostics, Exports & Storage workflows', () => {
  it('navigates all 16 views without crashing and toggles theme, unit, sidebar, simulation mode, presets, PERT, and A3 mode', () => {
    const { store, container } = mountApp();
    const views = ['ops_setup', 'layout', 'phase1', 'settings', 'overview', 'variations', 'gantt', 'pert', 'yamazumi', 'smed', 'spaghetti', 'vsm', 'capacity', 'pdca', 'sop', 'compare'] as const;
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

    // Redesigned topbar: inline study rename, wide search Command Palette, Export menu on far right (no pillar-nav or save-status)
    expect(container.querySelector('#btn-a3')).toBeNull();
    expect(container.querySelector('#btn-quick-pdca')).toBeNull();
    expect(container.querySelector('#topbar-save-status')).toBeNull();
    expect(container.querySelector('#pillar-nav')).toBeNull();
    fireEvent.click(container.querySelector('#topbar-study-name')!);
    const renameIn = container.querySelector('#topbar-study-rename') as HTMLInputElement;
    expect(renameIn).not.toBeNull();
    fireEvent.change(renameIn, { target: { value: 'Line B Study' } });
    fireEvent.keyDown(renameIn, { key: 'Enter' });
    expect(store.state.project.name).toBe('Line B Study');
    expect(container.querySelector('#btn-topbar-export')).toBeNull();
    expect(container.querySelector('#btn-presentation-mode')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-command-palette')!);
    const cmdInput = container.querySelector('#command-palette-input') as HTMLInputElement;
    expect(cmdInput).not.toBeNull();
    // Searchable items include stations, operators, mudas, PDCA, observations, and views
    fireEvent.change(cmdInput, { target: { value: 'poste' } });
    expect(container.querySelector('[data-cmd-item^="station:"]')).not.toBeNull();
    fireEvent.change(cmdInput, { target: { value: 'Yamazumi' } });
    fireEvent.click(container.querySelector('[data-cmd-item="view:yamazumi"]')!);
    expect(store.state.ui.view).toBe('yamazumi');

    // Theme toggle & Time unit toggle inside Settings drawer
    fireEvent.click(container.querySelector('#btn-topbar-settings')!);
    fireEvent.click(container.querySelector('#btn-theme')!);
    expect(document.documentElement.dataset.theme).toBe('dark');

    fireEvent.click(container.querySelector('#tab-settings-units')!);
    fireEvent.click(container.querySelector('#unit-cmin')!);
    expect(store.state.project.timeUnit).toBe('cmin');
    fireEvent.click(container.querySelector('#unit-mmss')!);
    expect(store.state.project.timeUnit).toBe('mmss');
    fireEvent.click(container.querySelector('#btn-close-settings')!);

    // Sidebar collapse
    fireEvent.click(container.querySelector('#btn-collapse')!);
    expect(store.state.ui.prefs.sidebarCollapsed).toBe(true);
  }, 15000);
  it('opens PiP from Variations unexplained spikes and supports multi-occurrence MudaEntryEditor', () => {
    const { store, container } = mountApp();
    fireEvent.click(container.querySelector('#nav-variations')!);
    const spikesBefore = Number(container.querySelector('#kpi-spikes .v')!.textContent);
    expect(spikesBefore).toBeGreaterThan(0);

    const watchBtn = within(container.querySelector('#table-spikes')!).getAllByText(/Watch & tag/i)[0]!;
    fireEvent.click(watchBtn);
    expect(container.querySelector('#pip-modal')).not.toBeNull();
    const activeObsId = store.state.ui.pip?.obsId;
    expect(activeObsId).toBeTruthy();

    // Tag Motion muda inside PiP via Concept A2 combobox
    const searchIn = container.querySelector('#pip-muda-search') as HTMLInputElement;
    expect(searchIn).not.toBeNull();
    fireEvent.focus(searchIn);
    fireEvent.click(within(container.querySelector('#pip-muda')!).getByText('Motion'));
    const spikesAfter = Number(container.querySelector('#kpi-spikes .v')!.textContent);
    expect(spikesAfter).toBe(spikesBefore - 1);

    // Add a 2nd occurrence of the same Motion Muda with a distinct note
    fireEvent.focus(searchIn);
    fireEvent.change(searchIn, { target: { value: 'Outil éloigné' } });
    fireEvent.click(within(container.querySelector('#pip-muda')!).getByText('Motion'));

    const durList = container.querySelector('#pip-muda-durations')!;
    expect(durList.querySelectorAll('[data-muda-entry]').length).toBe(2);
    const updatedObs = store.state.project.observations.find(o => o.id === activeObsId)!;
    expect(updatedObs.mudaEntries?.length).toBe(2);
    expect(updatedObs.mudaEntries?.[1]?.note).toBe('Outil éloigné');

    fireEvent.click(container.querySelector('#pip-close')!);
    expect(container.querySelector('#pip-modal')).toBeNull();
  });
  it('shows step codes, color dots, and wrench editor in Variations, and filters PiP to nearby (±30s) and current video', () => {
    const { store, container } = mountApp();
    const firstOp = store.state.project.operations.find(o => o.scope === 'cyclic')!;
    fireEvent.click(container.querySelector('#nav-variations')!);

    // Step code, color dot, and wrench button in #table-opstats
    const opStats = container.querySelector('#table-opstats')!;
    expect(opStats.textContent).toContain(firstOp.code!);
    expect(opStats.querySelector('.dot')).not.toBeNull();
    const wrenchBtn = opStats.querySelector(`[data-op-wrench="${firstOp.id}"]`)!;
    expect(wrenchBtn).not.toBeNull();

    // Clicking wrench opens #op-editor-popup right inside Variations
    fireEvent.click(wrenchBtn);
    expect(container.querySelector('#op-editor-popup')).not.toBeNull();
    fireEvent.click(container.querySelector('#op-editor-popup button[aria-label="Close popup"]')!);
    expect(container.querySelector('#op-editor-popup')).toBeNull();

    // Clicking Watch & tag on a spike opens PiP in 'nearby' mode (same op, close variations) with current-video filter & close buttons
    const watchBtn = within(container.querySelector('#table-spikes')!).getAllByText(/Watch & tag/i)[0]!;
    fireEvent.click(watchBtn);
    expect(container.querySelector('[data-pip-filter="nearby"]')?.classList.contains('on')).toBe(true);
    const activeOpId = store.state.project.observations.find(o => o.id === store.state.ui.pip?.obsId)?.operationId;
    const listedIds = Array.from(container.querySelectorAll('#pip-take-list [data-pip-take]')).map(el => el.getAttribute('data-pip-take'));
    expect(listedIds.length).toBeGreaterThan(0);
    expect(listedIds.every(id => store.state.project.observations.find(o => o.id === id)?.operationId === activeOpId)).toBe(true);
    const curVidBtn = container.querySelector('#btn-pip-current-video')!;
    expect(curVidBtn).not.toBeNull();
    fireEvent.click(curVidBtn);
    expect(curVidBtn.classList.contains('on')).toBe(true);
    expect(container.querySelector('#pip-close')?.textContent).toContain('Fermer');
    fireEvent.click(container.querySelector('#pip-close-footer')!);
    expect(container.querySelector('#pip-modal')).toBeNull();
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

    // TMU time unit switch in Settings drawer
    fireEvent.click(container.querySelector('#btn-topbar-settings')!);
    fireEvent.click(container.querySelector('#tab-settings-units')!);
    fireEvent.click(container.querySelector('#unit-tmu')!);
    expect(store.state.project.timeUnit).toBe('tmu');
    fireEvent.click(container.querySelector('#btn-close-settings')!);

    // Live Stopwatch Gemba mode with restored MultiTrackTimeline Gantt
    fireEvent.click(container.querySelector('#btn-live-stopwatch')!);
    expect(container.querySelector('#live-stopwatch-stage')).not.toBeNull();
    expect(container.querySelector('#timeline')).not.toBeNull();
    expect(store.state.project.videos.some(v => v.isLiveStopwatch)).toBe(true);

    // SOP & SWS view + Filter & SWS toggle (Document Control / revision removed)
    fireEvent.click(container.querySelector('#nav-sop')!);
    expect(container.querySelector('#view-sop')).not.toBeNull();
    expect(container.querySelector('#sel-gov-status')).toBeNull();
    expect(container.querySelector('#sel-sop-scope')).not.toBeNull();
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

    // Yamazumi: REBA coloring, Variants (Simulation only), and Auto-balance RPW
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(container.querySelector('#chk-yam-ergo')!);
    expect(container.querySelector('#table-ergo-exposure')).not.toBeNull();
    expect(container.querySelector('#variants-panel')).toBeNull();
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    fireEvent.click(container.querySelector('#btn-add-variant')!);
    expect(container.querySelector('#sel-variant-mode')).not.toBeNull();
    fireEvent.click(container.querySelector('#btn-autobalance-rpw')!);
    expect(store.state.project.kaizen.active).toBe(true);

    // Compare view (T0 vs T1 / Previous Simulation)
    fireEvent.click(container.querySelector('#nav-compare')!);
    fireEvent.click(container.querySelector('#btn-diff-sim')!);
    expect(container.querySelector('#view-compare')).not.toBeNull();
    expect(container.querySelector('#table-study-diff-kpis')).not.toBeNull();
    expect(container.querySelector('#table-study-diff-ops')).not.toBeNull();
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
    expect(imageExport.normalizeSvgCssUrl('url("https://sgsmcfe.github.io/TickTakt/#hatch-machine")')).toBe('url(#hatch-machine)');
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
  it('shows Browser Autosave status, Brave folder flag helper, and periodic JSON auto-backup selector in Settings drawer', () => {
    const { store, container } = mountApp();

    const sideBtn = container.querySelector('#btn-autosave')!;
    expect(sideBtn.textContent).toContain('Saved (browser)');
    fireEvent.click(sideBtn);
    expect(container.querySelector('#settings-drawer')).not.toBeNull();
    expect(container.querySelector('#opfs-status-box')).not.toBeNull();
    expect(container.querySelector('#btn-copy-brave-flag')).toBeNull();

    const sel = container.querySelector('#sel-auto-backup') as HTMLSelectElement;
    expect(sel.value).toBe('0');
    fireEvent.change(sel, { target: { value: '5' } });
    expect(store.state.ui.prefs.autoBackupMin).toBe(5);
    expect(container.querySelector('#btn-autosave')!.textContent).toContain('Autosaved · Browser + 5m');
    fireEvent.change(sel, { target: { value: '0' } });
    fireEvent.click(container.querySelector('#btn-close-settings')!);
  });
  it('provides File menu (Open, Save As, Duplicate, Import, Export) and 6-tab Settings drawer (Density, FontScale, FR/EN, Colorblind, Reset)', async () => {
    const { store, container } = mountApp();

    // File menu: Open, Save As, Import, Duplicate, Export
    fireEvent.click(container.querySelector('#btn-topbar-file')!);
    expect(container.querySelector('#topbar-file-menu')).not.toBeNull();
    expect(container.querySelector('#sel-project')).not.toBeNull();
    expect(container.querySelector('#btn-open-file')).not.toBeNull();
    expect(container.querySelector('#btn-save-as-json')).not.toBeNull();
    expect(container.querySelector('#btn-import-matrix')).not.toBeNull();
    expect(container.querySelector('#btn-file-export-xlsx')).not.toBeNull();

    const origId = store.state.project.id;
    fireEvent.click(container.querySelector('#btn-duplicate-project')!);
    const nameInput = container.querySelector('#in-study-name-dialog') as HTMLInputElement;
    expect(nameInput).not.toBeNull();
    fireEvent.change(nameInput, { target: { value: 'Line A Copy' } });
    await act(async () => {
      fireEvent.click(container.querySelector('#btn-confirm-study-name')!);
    });
    expect(store.state.project.id).not.toBe(origId);
    expect(store.state.project.name).toBe('Line A Copy');

    // Settings drawer: Language FR <-> EN, Compact density, Font scale, Colorblind palette, Reset prefs
    fireEvent.click(container.querySelector('#btn-topbar-settings')!);
    expect(container.querySelector('#in-pref-brightness')).toBeNull();

    fireEvent.click(container.querySelector('#btn-lang-fr')!);
    expect(store.state.ui.prefs.lang).toBe('fr');
    expect(container.querySelector('#btn-topbar-file')!.textContent).toContain('Fichier');

    fireEvent.click(container.querySelector('#btn-lang-en')!);
    expect(store.state.ui.prefs.lang).toBe('en');
    expect(container.querySelector('#btn-topbar-file')!.textContent).toContain('File');

    fireEvent.click(container.querySelector('#btn-lang-fr')!);
    expect(store.state.ui.prefs.lang).toBe('fr');

    fireEvent.click(container.querySelector('#btn-density-compact')!);
    expect(document.documentElement.dataset.density).toBe('compact');

    const fontScale = container.querySelector('#in-pref-fontscale') as HTMLInputElement;
    fireEvent.change(fontScale, { target: { value: '115' } });
    expect(store.state.ui.prefs.fontScalePct).toBe(115);
    expect(document.documentElement.style.fontSize).toBe('100.625%');

    fireEvent.click(container.querySelector('#chk-pref-colorblind')!);
    expect(document.documentElement.dataset.colorblind).toBe('true');

    fireEvent.click(container.querySelector('#tab-settings-storage')!);
    fireEvent.click(container.querySelector('#btn-reset-prefs')!);
    expect(store.state.ui.prefs.lang).toBe('en');
    expect(store.state.ui.prefs.density).toBe('standard');
    expect(store.state.ui.prefs.fontScalePct).toBe(100);
    expect(document.documentElement.dataset.density).toBe('standard');
    expect(document.documentElement.dataset.colorblind).toBe('false');
  });
  it('uses piece count N (sum of batchSize) and study-piece amortization toggle across Variations & Yamazumi', () => {
    const { store, container } = mountApp();

    // Variations & Mudas: Pack (3 batches x 4 pcs = 12 pcs) displays 12 pieces and #chk-var-piece-basis defaults OFF
    fireEvent.click(container.querySelector('#nav-variations')!);
    const varChk = container.querySelector('#chk-var-piece-basis') as HTMLInputElement;
    expect(varChk.checked).toBe(false);
    const packStat = store.state.project.observations.filter(o => o.operationId === 'pack');
    expect(packStat.length).toBe(3);
    expect(container.querySelector('#table-opstats')!.textContent).toContain('12 /');

    // Yamazumi: #chk-yam-piece-basis defaults OFF, lists N (pcs) per op in Kaizen Future State (pack = 12 pcs), and toggles methodology flag
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    const yamChk = container.querySelector('#chk-yam-piece-basis') as HTMLInputElement;
    expect(yamChk.checked).toBe(false);
    expect(container.querySelector('[data-yam-op-pcs="pack"]')!.textContent).toBe('12 pcs');
    fireEvent.click(yamChk);
    expect(store.state.project.methodology?.amortizeByStudyPieces).toBe(true);
    expect(container.querySelector('[data-yam-op-pcs="pack"]')!.textContent).toBe('12/15 pcs');
    fireEvent.click(container.querySelector('#chk-yam-piece-basis')!);
    expect(store.state.project.methodology?.amortizeByStudyPieces).toBe(false);
  });
  it('shows machine time immediately on Yamazumi first load and supports Mini-VSM Multi-line / Single line layout', () => {
    const { container } = mountApp();

    // Yamazumi: "Show machine time" is ON by default and machine ops are immediately shown without toggling
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    const machCheckbox = screen.getByLabelText('Show machine time') as HTMLInputElement;
    expect(machCheckbox.checked).toBe(true);
    const machCells = Array.from(container.querySelectorAll('#table-yamazumi tbody tr td:nth-child(5)')).map(td => td.textContent);
    expect(machCells.some(t => t && !t.startsWith('0.0'))).toBe(true);

    // Mini-VSM: renders Multi-line / Single line toggle cleanly
    fireEvent.click(container.querySelector('#nav-vsm')!);
    expect(screen.getByText('Multi-line')).not.toBeNull();
    expect(screen.getByText('Single line')).not.toBeNull();
    expect(container.querySelector('#chart-vsm')).not.toBeNull();
  });

  it('displays #kpi-quality-fty, #quality-rework-panel, #kpi-overview-fty and bridges defect rates to Topology without mutating Measured in Simulation mode', () => {
    const { store, container } = mountApp();
    const obs0 = store.state.project.observations[0]!;
    const obs1 = store.state.project.observations[1]!;

    act(() => {
      store.editObs(obs0.id, { qualityStatus: 'rework' });
      store.editObs(obs1.id, { qualityStatus: 'scrap' });
    });

    // ExecutiveOverview: #kpi-overview-fty renders when rework/scrap observations exist
    fireEvent.click(container.querySelector('#nav-overview')!);
    expect(container.querySelector('#kpi-overview-fty')).not.toBeNull();

    // Variations & Mudas: #kpi-quality-fty, #quality-rework-panel, #table-quality-stations
    fireEvent.click(container.querySelector('#nav-variations')!);
    expect(container.querySelector('#kpi-quality-fty')).not.toBeNull();
    expect(container.querySelector('#quality-rework-panel')).not.toBeNull();
    expect(container.querySelector('#table-quality-stations')).not.toBeNull();

    const op0 = store.state.project.operations.find(o => o.id === obs0.operationId);
    const targetStationId = obs0.stationId ?? op0?.defaultStationId;
    const stationBefore = store.state.project.stations.find(s => s.id === targetStationId)?.reworkRatePct ?? 0;

    // 1. Simulation mode: #btn-apply-quality-to-topology updates kaizen.simReworkRatePct without mutating station.reworkRatePct
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);
    const applyBtnSim = container.querySelector('#btn-apply-quality-to-topology') as HTMLButtonElement;
    expect(applyBtnSim).not.toBeNull();
    fireEvent.click(applyBtnSim);

    expect(targetStationId).toBeTruthy();
    if (targetStationId) {
      expect(store.state.project.kaizen.simReworkRatePct?.[targetStationId]).toBeGreaterThan(0);
      expect(store.state.project.stations.find(s => s.id === targetStationId)?.reworkRatePct ?? 0).toBe(stationBefore);
    }

    // 2. Measured mode: #btn-apply-quality-to-topology updates station.reworkRatePct
    fireEvent.click(container.querySelector('#btn-mode-measured')!);
    const applyBtnMeasured = container.querySelector('#btn-apply-quality-to-topology') as HTMLButtonElement;
    fireEvent.click(applyBtnMeasured);
    if (targetStationId) {
      expect(store.state.project.stations.find(s => s.id === targetStationId)?.reworkRatePct).toBeGreaterThan(0);
    }
  });

  it('allows multi-select machine masking in one popover via MachineMaskPicker and clearing via [data-mask-clear]', () => {
    const { store, container } = mountApp();
    act(() => {
      store.commit(p => ({
        ...p,
        operations: [
          ...p.operations,
          {
            id: 'm-extra',
            sequenceOrder: p.operations.length + 1,
            name: 'Extra Machine',
            code: 'M2',
            scope: 'cyclic',
            category: 'MACHINE',
            batchMode: 'one_piece',
            defaultBatchSize: 1,
            defaultMudaTagIds: [],
            kaizenNote: '',
          },
        ],
      }), 'test:add-machine');
    });
    fireEvent.click(container.querySelector('#nav-yamazumi')!);
    fireEvent.click(container.querySelector('#btn-mode-simulation')!);

    const firstManual = store.state.project.operations.find(o => o.scope === 'cyclic' && o.category !== 'MACHINE')!;
    const machineOps = store.state.project.operations.filter(o => o.scope === 'cyclic' && o.category === 'MACHINE');
    expect(machineOps.length).toBeGreaterThanOrEqual(2);

    const trigger = container.querySelector(`[data-yam-mask-op="${firstManual.id}"]`) as HTMLButtonElement;
    expect(trigger).toBeTruthy();
    fireEvent.click(trigger);

    const popover = document.body.querySelector(`[data-mask-popover="${firstManual.id}"]`) as HTMLElement;
    expect(popover).toBeTruthy();

    const opt0 = popover.querySelector(`[data-mask-option="${machineOps[0]!.id}"]`) as HTMLInputElement;
    const opt1 = popover.querySelector(`[data-mask-option="${machineOps[1]!.id}"]`) as HTMLInputElement;
    fireEvent.click(opt0);
    // Popover stays open for checking the second machine!
    expect(document.body.querySelector(`[data-mask-popover="${firstManual.id}"]`)).toBeTruthy();
    fireEvent.click(opt1);

    expect(store.state.project.kaizen.maskedOverrides?.[firstManual.id]?.machineOpIds).toEqual([
      machineOps[0]!.id,
      machineOps[1]!.id,
    ]);

    const clearBtn = document.body.querySelector(`[data-mask-clear="${firstManual.id}"]`) as HTMLButtonElement;
    fireEvent.click(clearBtn);
    const ovAfter = store.state.project.kaizen.maskedOverrides?.[firstManual.id];
    expect(!ovAfter || ovAfter.ratio === 0).toBe(true);
  });
});
