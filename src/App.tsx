import { Component, useEffect, useRef, type ReactNode } from 'react';
import { useStudy } from './state/StudyContext';
import { VIEW_LABELS, viewPillar, type PillarId, type ViewId } from './state/StudyStore';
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
import { ExportsReportView } from './components/phase2/ExportsReportView';
import { PipVideoModal } from './components/phase2/shared';
import { FloatingPopup } from './components/FloatingPopup';
import { OperationEditor } from './components/phase1/SmartInspectorPanel';
import { TooltipOverlay } from './components/TooltipOverlay';
import { TableColumnResizer } from './components/TableColumnResizer';
import { Icon } from './components/Icons';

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
  useEffect(() => { document.documentElement.dataset.theme = ui.prefs.theme; }, [ui.prefs.theme]);
  useEffect(() => {
    const h = () => { void store.flushSave(); void store.autosaver.flush(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [store]);
  const view = ui.view;
  const pillar = viewPillar(view);
  const PILLAR_HOME: Record<PillarId, ViewId> = { mesure: 'phase1', analyse: 'overview', pdca: 'pdca' };
  const lastByPillar = useRef<Record<PillarId, ViewId>>({ ...PILLAR_HOME });
  lastByPillar.current[pillar] = view;
  const selectPillar = (target: PillarId) => {
    store.setView(pillar === target ? PILLAR_HOME[target] : lastByPillar.current[target]);
  };

  const isCapture = view === 'phase1';
  const isMesure = pillar === 'mesure';
  const sim = project.kaizen.active;
  const pdcaCount = (project.kaizen.pdca ?? []).length;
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
      case 'exports': return <ExportsReportView />;
    }
  })();
  const projectOptions = ui.projects.some(p => p.id === project.id)
    ? ui.projects
    : [{ id: project.id, name: project.name, updatedAt: project.updatedAt }, ...ui.projects];
  const saveLabel = ui.autosave.status === 'saving'
    ? 'Saving…'
    : ui.autosave.folder
      ? `📁 ${ui.autosave.folder} ✓`
      : '● Saved';

  return (
    <div className={`app ${ui.prefs.sidebarCollapsed ? 'collapsed' : ''} ${sim && !isMesure ? 'sim-active' : ''}`} data-view={view} data-pillar={pillar} data-mode={sim ? 'simulation' : 'measured'}>
      <Sidebar />
      <main className="main">
        <div className="topbar">
          <div className="seg" role="group" aria-label="Lean workspace pillars" id="pillar-nav">
            <button type="button" id="pillar-mesure" className={pillar === 'mesure' ? 'on' : ''} onClick={() => selectPillar('mesure')}><Icon name="ruler" size={13} /> 1. Mesure</button>
            <button type="button" id="pillar-analyse" className={pillar === 'analyse' ? 'on' : ''} onClick={() => selectPillar('analyse')}><Icon name="overview" size={13} /> 2. Analyse</button>
            <button type="button" id="pillar-pdca" className={pillar === 'pdca' ? 'on' : ''} onClick={() => selectPillar('pdca')}><Icon name="pdca" size={13} /> 3. PDCA ({pdcaCount})</button>
          </div>
          <span className="muted small" aria-hidden="true">›</span>
          <select
            id="topbar-view-select"
            aria-label="Active view"
            value={view}
            onChange={e => store.setView(e.target.value as ViewId)}
          >
            <optgroup label="1. Mesure">
              {(['ops_setup', 'phase1', 'layout', 'settings'] as ViewId[]).map(v => (
                <option key={v} value={v}>{VIEW_LABELS[v]}</option>
              ))}
            </optgroup>
            <optgroup label="2. Analyse">
              {(['overview', 'variations', 'gantt', 'pert', 'yamazumi', 'smed', 'spaghetti', 'vsm', 'capacity', 'sop'] as ViewId[]).map(v => (
                <option key={v} value={v}>{VIEW_LABELS[v]}</option>
              ))}
            </optgroup>
            <optgroup label="3. PDCA">
              {(['pdca', 'exports'] as ViewId[]).map(v => (
                <option key={v} value={v}>{VIEW_LABELS[v]}</option>
              ))}
            </optgroup>
          </select>
          <span className="spacer" />
          <select
            id="topbar-project-select"
            aria-label="Active study"
            title="Switch active study"
            value={project.id}
            onChange={e => void store.openProject(e.target.value)}
          >
            {projectOptions.map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
          <span className={`badge ${ui.autosave.status === 'saving' ? 'warn' : 'good'}`} id="topbar-save-status" title="Local persistence status">
            {saveLabel}
          </span>
          {!isMesure ? (
            <div className="seg" role="group" aria-label="Editing mode" id="mode-switch">
              <button type="button" id="btn-mode-measured" className={!sim ? 'on' : ''} onClick={() => store.setSimulationMode(false)} title="View & edit base measured data"><Icon name="ruler" size={13} /> Measured</button>
              <button type="button" id="btn-mode-simulation" className={sim ? 'on' : ''} onClick={() => store.setSimulationMode(true)} title="Simulate Kaizen improvements without altering measured data"><Icon name="flask" size={13} /> Simulation</button>
            </div>
          ) : (
            <span className="badge" id="mode-badge-measured" title="Mesure edits raw measured observations and baseline geometry"><Icon name="ruler" size={12} /> Measured baseline</span>
          )}
          <button className="btn sm" disabled={!ui.canUndo} onClick={() => store.undo()} title="Undo (Ctrl+Z)" aria-label="Undo">↶</button>
          <button className="btn sm" disabled={!ui.canRedo} onClick={() => store.redo()} title="Redo (Ctrl+Y)" aria-label="Redo">↷</button>
        </div>
        {sim && !isMesure ? (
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
            <button className="btn sm" onClick={() => store.setSimulationMode(false)}>Return to Measured</button>
          </div>
        ) : null}
        <div className={`content ${isCapture ? 'flush' : ''}`}>
          <ErrorBoundary resetKey={view}>{content}</ErrorBoundary>
        </div>
      </main>
      <PipVideoModal />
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
