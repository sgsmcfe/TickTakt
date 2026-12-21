import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { useStudy } from './state/StudyContext';
import { VIEW_LABELS, viewPillar } from './state/StudyStore';
import { Sidebar } from './components/Sidebar';
import { Phase1Workspace } from './components/phase1/Phase1Workspace';
import { setSimTakt } from './state/actions';
import { OperationsSetupView } from './components/phase1/OperationsSetupView';
import { LayoutEditorView } from './components/phase1/LayoutEditorView';
import { ExecutiveOverview } from './components/phase2/ExecutiveOverview';
import { VariationsMudasView } from './components/phase2/VariationsMudasView';
import { GanttView } from './components/phase2/GanttView';
import { PertView } from './components/phase2/PertView';
import { YamazumiView } from './components/phase2/YamazumiView';
import { StandardWorkSopView } from './components/phase2/StandardWorkSopView';
import { SmedView } from './components/phase2/SmedView';
import { SpaghettiView } from './components/phase2/SpaghettiView';
import { MiniVsmView } from './components/phase2/MiniVsmView';
import { CapacityTaktView } from './components/phase2/CapacityTaktView';
import { PdcaView } from './components/phase2/PdcaView';
import { MethodologySettingsView } from './components/phase2/MethodologySettingsView';
import { CompareView } from './components/phase2/CompareView';
import { printReport } from './export/imageExport';
import { PipVideoModal } from './components/phase2/shared';
import { FloatingPopup } from './components/FloatingPopup';
import { OperationEditor } from './components/phase1/SmartInspectorPanel';
import { TopbarCommandPalette } from './components/TopbarCommandPalette';
import { downloadStudyWorkbook } from './export/excelExport';
import { downloadProjectJson } from './storage/persistence';
import { TooltipOverlay } from './components/TooltipOverlay';
import { TableColumnResizer } from './components/TableColumnResizer';
import { Icon } from './components/Icons';
import { FileMenu } from './components/FileMenu';
import { SettingsDrawer, type SettingsTab } from './components/SettingsDrawer';
import { tr, type I18nKey } from './utils/i18n';

class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (this.state.error) return (
      <div className="empty" role="alert" id="error-boundary">
        <h3>Something went wrong in this view.</h3>
        <p className="small mono">{this.state.error.message}</p>
        <p className="small">Your data is safe. Try another view, Undo (Ctrl+Z), or export the project as .json.</p>
        <button className="btn" onClick={() => this.setState({ error: null })}>Retry</button>
      </div>
    );
    return this.props.children;
  }
}

export function App() {
  const { project, ui, store } = useStudy();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');
  const [presentationMode, setPresentationMode] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const exportRef = useRef<HTMLDivElement>(null);
  const lang = ui.prefs.lang ?? 'fr';

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = ui.prefs.theme;
    root.dataset.density = ui.prefs.density ?? 'standard';
    root.dataset.colorblind = ui.prefs.colorblindPalette ? 'true' : 'false';
    root.dataset.reducedMotion = ui.prefs.reducedMotion ? 'true' : 'false';
    root.dataset.presentation = presentationMode ? 'true' : 'false';
    const bright = Math.max(70, Math.min(115, ui.prefs.brightnessPct ?? 100));
    const scale = Math.max(90, Math.min(115, ui.prefs.fontScalePct ?? 100));
    root.style.setProperty('--app-brightness', String(bright / 100));
    root.style.fontSize = `${(13.5 * scale) / 100}px`;
  }, [ui.prefs.theme, ui.prefs.density, ui.prefs.colorblindPalette, ui.prefs.reducedMotion, ui.prefs.brightnessPct, ui.prefs.fontScalePct, presentationMode]);

  useEffect(() => {
    const h = () => { void store.flushSave(); void store.autosaver.flush(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [store]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen(o => !o);
      } else if (e.key === 'Escape' && presentationMode) {
        setPresentationMode(false);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [presentationMode]);

  useEffect(() => {
    if (!exportOpen) return;
    const h = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
    };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [exportOpen]);

  const view = ui.view;
  const pillar = viewPillar(view);
  const isCapture = view === 'phase1';
  const sim = project.kaizen.active;

  useEffect(() => {
    if (ui.prefs.autoCollapseSidebarInCapture && isCapture && !ui.prefs.sidebarCollapsed) {
      store.setPrefs({ sidebarCollapsed: true });
    }
  }, [isCapture, ui.prefs.autoCollapseSidebarInCapture]);

  const openSettings = (tab: SettingsTab = 'appearance') => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  };

  const content = (() => {
    switch (view) {
      case 'ops_setup': return <OperationsSetupView />;
      case 'phase1': return <Phase1Workspace />;
      case 'layout': return <LayoutEditorView />;
      case 'overview': return <ExecutiveOverview />;
      case 'variations': return <VariationsMudasView />;
      case 'gantt': return <GanttView />;
      case 'pert': return <PertView />;
      case 'yamazumi': return <YamazumiView />;
      case 'sop': return <StandardWorkSopView />;
      case 'smed': return <SmedView />;
      case 'spaghetti': return <SpaghettiView />;
      case 'vsm': return <MiniVsmView />;
      case 'capacity': return <CapacityTaktView />;
      case 'pdca': return <PdcaView />;
      case 'settings': return <MethodologySettingsView />;
      case 'compare': return <CompareView />;
    }
  })();

  const commitRename = () => {
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== project.name) store.rename(trimmed);
    setRenaming(false);
  };

  return (
    <div className={`app ${ui.prefs.sidebarCollapsed ? 'collapsed' : ''} ${sim && !isCapture ? 'sim-active' : ''}`} data-view={view} data-pillar={pillar} data-mode={sim ? 'simulation' : 'measured'}>
      <Sidebar onOpenSettings={openSettings} />
      <main className="main">
        <div className="topbar">
          <FileMenu />
          {renaming ? (
            <input
              id="topbar-study-rename"
              type="text"
              autoFocus
              aria-label="Rename study"
              style={{ width: 200, fontWeight: 700 }}
              value={renameDraft}
              onChange={e => setRenameDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={e => {
                if (e.key === 'Enter') { e.preventDefault(); commitRename(); }
                else if (e.key === 'Escape') { e.preventDefault(); setRenaming(false); }
              }}
            />
          ) : (
            <button
              type="button"
              id="topbar-study-name"
              className="btn sm ghost topbar-study-btn"
              title={tr(lang, 'topbar.renameTip')}
              onClick={() => { setRenameDraft(project.name); setRenaming(true); }}
            >
              {project.name} <span className="faint">✎</span>
            </button>
          )}
          <button
            type="button"
            id="btn-command-palette"
            title={tr(lang, 'topbar.searchTip')}
            onClick={() => setCmdOpen(true)}
          >
            <Icon name="search" size={13} />
            <span className="topbar-search-placeholder">{tr(lang, 'topbar.search')}</span>
            <span className="badge" id="topbar-current-view">{tr(lang, `nav.${view}` as I18nKey) || VIEW_LABELS[view]}</span>
            <span className="kbd">⌘K</span>
          </button>
          <span className="spacer" />
          {!isCapture ? (
            <div className="seg" role="group" aria-label="Editing mode" id="mode-switch">
              <button type="button" id="btn-mode-measured" className={!sim ? 'on' : ''} onClick={() => store.setSimulationMode(false)} title={tr(lang, 'topbar.measuredTip')}><Icon name="ruler" size={13} /> {tr(lang, 'topbar.measured')}</button>
              <button type="button" id="btn-mode-simulation" className={sim ? 'on' : ''} onClick={() => store.setSimulationMode(true)} title={tr(lang, 'topbar.simulationTip')}><Icon name="flask" size={13} /> {tr(lang, 'topbar.simulation')}</button>
            </div>
          ) : (
            <span className="badge" id="mode-badge-measured" title={tr(lang, 'topbar.measuredTip')}><Icon name="ruler" size={12} /> {tr(lang, 'topbar.measuredBadge')}</span>
          )}
          <button className="btn sm" disabled={!ui.canUndo} onClick={() => store.undo()} title={tr(lang, 'topbar.undo')} aria-label="Undo">↶</button>
          <button className="btn sm" disabled={!ui.canRedo} onClick={() => store.redo()} title={tr(lang, 'topbar.redo')} aria-label="Redo">↷</button>
          <div ref={exportRef} style={{ position: 'relative' }}>
            <button type="button" className={`btn sm ${exportOpen ? 'primary' : ''}`} id="btn-topbar-export"
              onClick={() => setExportOpen(o => !o)} title={tr(lang, 'topbar.export')}>
              <Icon name="download" size={13} /> {tr(lang, 'topbar.export')} ▾
            </button>
            {exportOpen ? (
              <div id="topbar-export-menu" className="card col" style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 70, minWidth: 210, padding: 6, gap: 4 }}>
                <button type="button" id="btn-topbar-export-xlsx" className="btn sm ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={() => { try { downloadStudyWorkbook(project); store.toast('Excel workbook downloaded'); } catch (e) { store.toast(`Export failed: ${String(e)}`); } setExportOpen(false); }}>
                  📊 {tr(lang, 'file.exportXlsx')}
                </button>
                <button type="button" id="btn-topbar-export-json" className="btn sm ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={() => { downloadProjectJson(project); setExportOpen(false); }}>
                  💾 {tr(lang, 'file.exportJson')}
                </button>
                <button type="button" id="btn-topbar-export-print" className="btn sm ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={() => { setExportOpen(false); setTimeout(printReport, 60); }}>
                  🖨 {tr(lang, 'file.exportPrint')}
                </button>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            id="btn-topbar-settings"
            className={`btn sm ${settingsOpen ? 'primary' : ''}`}
            title={tr(lang, 'set.title')}
            aria-label={tr(lang, 'topbar.settings')}
            onClick={() => openSettings('appearance')}
          >
            <Icon name="settings" size={13} /> {tr(lang, 'topbar.settings')}
          </button>
        </div>
        {sim && !isCapture ? (
          <div className="sim-banner no-print" id="sim-banner">
            <span className="row" style={{ gap: 6 }}><Icon name="flask" size={14} /> <span><b>KAIZEN SIMULATION MODE</b> — changes to Takt, steps, buffers, Muda, splits, SMED, VSM &amp; Spaghetti do <b>not</b> alter your measured baseline.</span></span>
            <span className="spacer" />
            <label className="row small" style={{ gap: 4 }}>
              <span>Fixed Sim Takt (s)</span>
              <input
                id="in-sim-takt"
                type="number"
                min={0}
                step="0.5"
                style={{ width: 72 }}
                aria-label="Fixed simulation Takt (seconds)"
                placeholder="auto"
                value={project.kaizen.simTaktSec ?? ''}
                onChange={e => {
                  const raw = e.target.value.trim();
                  if (raw === '') { store.commit(p => setSimTakt(p, undefined)); return; }
                  const n = Number(raw);
                  if (Number.isFinite(n) && n > 0) store.commit(p => setSimTakt(p, n), 'simTakt');
                }}
              />
              {project.kaizen.simTaktSec ? (
                <button type="button" className="btn sm ghost" id="btn-clear-sim-takt" title="Reset to measured Takt" onClick={() => store.commit(p => setSimTakt(p, undefined))}>×</button>
              ) : null}
            </label>
            <button className="btn sm" onClick={() => store.setSimulationMode(false)}>{tr(lang, 'topbar.simReturn')}</button>
          </div>
        ) : null}
        <div className={`content ${isCapture ? 'flush' : ''}`}>
          <ErrorBoundary resetKey={view}>{content}</ErrorBoundary>
        </div>
      </main>
      {presentationMode ? (
        <button
          type="button"
          id="btn-exit-presentation"
          className="btn sm primary no-print"
          style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 95, boxShadow: 'var(--shadow-lg)' }}
          onClick={() => setPresentationMode(false)}
        >
          ✕ {tr(lang, 'topbar.exitPres')}
        </button>
      ) : null}
      <PipVideoModal />
      <TopbarCommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <SettingsDrawer
        open={settingsOpen}
        initialTab={settingsTab}
        presentationMode={presentationMode}
        onTogglePresentation={() => setPresentationMode(m => !m)}
        onClose={() => setSettingsOpen(false)}
      />
      {ui.editingOpId ? (() => {
        const editingOp = project.operations.find(o => o.id === ui.editingOpId);
        return editingOp ? (
          <FloatingPopup
            id="op-editor-popup"
            title={`⚙ Operation · ${editingOp.name}`}
            onClose={() => store.setUiFlag({ editingOpId: undefined })}
            defaultPos={{ x: 460, y: 100 }}
            defaultSize={{ w: 480, h: 520 }}
          >
            <OperationEditor op={editingOp} />
          </FloatingPopup>
        ) : null;
      })() : null}
      <TooltipOverlay />
      <TableColumnResizer />
      {ui.toast ? <div className="toast" role="status" id="toast">{ui.toast}</div> : null}
    </div>
  );
}
