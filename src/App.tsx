import { Component, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useStudy } from './state/StudyContext';
import { VIEW_LABELS, viewPillar } from './state/StudyStore';
import { Sidebar } from './components/Sidebar';
import { Phase1Workspace } from './components/phase1/Phase1Workspace';
import { addSimStep, setSimTakt } from './state/actions';
import { nextPhaseLabel } from './state/phaseLifecycle';
import { analyze, primaryOperator } from './engine/statistics';
import { checkPrecedenceViolations } from './engine/pert';
import { OperationsSetupView } from './components/phase1/OperationsSetupView';
import { LayoutEditorView } from './components/phase1/LayoutEditorView';
import { Phase1ProgressBanner } from './components/phase1/Phase1ProgressBanner';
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
import { ScenarioStudioView, ScenarioStudioDrawer } from './components/phase2/ScenarioStudioView';
import { PipVideoModal } from './components/phase2/shared';
import { FloatingPopup } from './components/FloatingPopup';
import { OperationEditor } from './components/phase1/SmartInspectorPanel';
import { TopbarCommandPalette } from './components/TopbarCommandPalette';
import { TooltipOverlay } from './components/TooltipOverlay';
import { TableColumnResizer } from './components/TableColumnResizer';
import { BrandMark, BrandWordmark, Icon } from './components/Icons';
import { FileMenu } from './components/FileMenu';
import { SettingsDrawer, type SettingsTab } from './components/SettingsDrawer';
import { WelcomeModal } from './components/WelcomeModal';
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
        <p className="small">Your data is safe. Try another view, Undo (Ctrl+Z), or export the project as .ticktakt.json.</p>
        <button className="btn" onClick={() => this.setState({ error: null })}>Retry</button>
      </div>
    );
    return this.props.children;
  }
}

export function App() {
  const { project, ui, store } = useStudy();
  const [cmdOpen, setCmdOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [studioDrawerOpen, setStudioDrawerOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance');
  const [presentationMode, setPresentationMode] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const lang = ui.prefs.lang ?? 'en';

  const view = ui.view;
  const viewLabel = tr(lang, `nav.${view}` as I18nKey) || VIEW_LABELS[view];

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dataset.theme = ui.prefs.theme;
    root.dataset.density = ui.prefs.density ?? 'standard';
    root.dataset.colorblind = ui.prefs.colorblindPalette ? 'true' : 'false';
    root.dataset.reducedMotion = ui.prefs.reducedMotion ? 'true' : 'false';
    root.dataset.presentation = presentationMode ? 'true' : 'false';
    const scale = Math.max(90, Math.min(115, ui.prefs.fontScalePct ?? 100));
    root.style.fontSize = `${(87.5 * scale) / 100}%`;
    document.title = `${viewLabel} | TickTakt`;
  }, [lang, viewLabel, ui.prefs.theme, ui.prefs.density, ui.prefs.colorblindPalette, ui.prefs.reducedMotion, ui.prefs.fontScalePct, presentationMode]);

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

  const pillar = viewPillar(view);
  const isCapture = view === 'phase1';
  const sim = project.kaizen.active;
  const isArchivePreview = Boolean(ui.previewArchiveId);
  const [archivesOpen, setArchivesOpen] = useState(false);
  const [transformerOpen, setTransformerOpen] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [promoteResetObs, setPromoteResetObs] = useState(false);
  const [promoteForcePert, setPromoteForcePert] = useState(false);
  const [promoteNote, setPromoteNote] = useState('');
  const simPertViolations = useMemo(() => {
    if (!sim || !promoteOpen) return [];
    const barRank: Record<string, number> = {};
    project.operators.forEach((o, i) => { barRank[o.id] = i; });
    const opToBar: Record<string, string> = {};
    for (const op of project.operations) {
      if (op.scope !== 'cyclic') continue;
      opToBar[op.id] = project.kaizen.moves[op.id] || primaryOperator(project, op) || '';
    }
    return checkPrecedenceViolations(project, opToBar, barRank, k => project.operators.find(o => o.id === k)?.name ?? k, true);
  }, [sim, promoteOpen, project]);
  const targetConflicts = useMemo(() => {
    if (!sim || isCapture || isArchivePreview) return 0;
    const entries = Object.entries(project.kaizen.targetTimes);
    if (!entries.length) return 0;
    const a = analyze(project);
    let count = 0;
    for (const [opId, targetSec] of entries) {
      const st = a.ops[opId];
      if (st && st.n > 0 && Math.abs(targetSec - st.lrt) > 0.05) count += 1;
    }
    return count;
  }, [sim, isCapture, isArchivePreview, project]);
  const [welcomeSessionClosed, setWelcomeSessionClosed] = useState(false);
  const showWelcome = ui.welcomeOpen || (ui.loaded && !ui.prefs.welcomeDismissed && !welcomeSessionClosed && !presentationMode);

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
      case 'studio': return <ScenarioStudioView />;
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
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Sidebar onOpenSettings={openSettings} />
      <main className="main" id="main-content" tabIndex={-1}>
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
              title={`${project.name} — ${tr(lang, 'topbar.renameTip')}`}
              onClick={() => { setRenameDraft(project.name); setRenaming(true); }}
            >
              <span className="study-label">{project.name}</span> <span className="faint" aria-hidden="true">✎</span>
            </button>
          )}
          {project.id.startsWith('demo-') ? (
            <span className="badge warn mono" id="badge-demo-study" style={{ flexShrink: 0 }} title={lang === 'fr' ? 'Étude de démonstration préchargée' : 'Preloaded demonstration study'}>
              {lang === 'fr' ? 'DÉMO' : 'DEMO'}
            </span>
          ) : null}
          {(project.phaseLabel || (project.archives?.length ?? 0) > 0) ? (
            <span className="badge info mono" id="topbar-phase-badge" style={{ flexShrink: 0 }} title="Phase active de l'étude">{project.phaseLabel ?? 'T0'}</span>
          ) : null}
          <span className="spacer" />
          <button
            type="button"
            id="btn-command-palette"
            style={{ flex: '0 1 240px', minWidth: 120 }}
            title={tr(lang, 'topbar.searchTip')}
            onClick={() => setCmdOpen(true)}
          >
            <Icon name="search" size={13} />
            <span className="topbar-search-placeholder">{tr(lang, 'topbar.search')}</span>
            <span className="badge" id="topbar-current-view">{tr(lang, `nav.${view}` as I18nKey) || VIEW_LABELS[view]}</span>
            <span className="kbd">⌘K</span>
          </button>
          <span className="spacer" />
          {(project.archives?.length ?? 0) > 0 ? (
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <button
                type="button"
                id="btn-topbar-archives"
                className={`btn sm ${archivesOpen || isArchivePreview ? 'primary' : ''}`}
                style={{ whiteSpace: 'nowrap' }}
                title="Archives de phases (T0, T1…)"
                onClick={() => setArchivesOpen(o => !o)}
              >
                Archives ({project.archives!.length})
              </button>
              {archivesOpen ? (
                <div
                  id="topbar-archives-popover"
                  className="card"
                  style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 80, minWidth: 280, padding: 10, boxShadow: '0 10px 28px rgba(0,0,0,0.22)' }}
                >
                  <div className="row" style={{ marginBottom: 6 }}>
                    <b style={{ fontSize: 12 }}>Archives de phases</b>
                    <span className="spacer" />
                    <button type="button" className="btn sm ghost" onClick={() => setArchivesOpen(false)}>×</button>
                  </div>
                  <div className="col" style={{ gap: 6 }}>
                    {(project.archives ?? []).map(arch => (
                      <div key={arch.id} className="row wrap" style={{ gap: 6, padding: '6px 8px', borderRadius: 6, border: '1px solid var(--border)', background: ui.previewArchiveId === arch.id ? 'var(--bg-2)' : undefined }}>
                        <span className="badge info mono">{arch.phaseLabel}</span>
                        <span className="small muted" style={{ flex: 1, minWidth: 80 }}>
                          {new Date(arch.createdAt).toLocaleDateString()}
                          {arch.note ? ` · ${arch.note}` : ''}
                        </span>
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => {
                            store.setPreviewArchive(ui.previewArchiveId === arch.id ? null : arch.id);
                            setArchivesOpen(false);
                          }}
                        >
                          {ui.previewArchiveId === arch.id ? 'Quitter' : '👁 Aperçu'}
                        </button>
                        <button
                          type="button"
                          className="btn sm ghost"
                          onClick={() => { store.setPreviewArchive(null); store.setView('compare'); setArchivesOpen(false); }}
                        >
                          ⇄ Comparer
                        </button>
                        <button
                          type="button"
                          className="btn sm ghost"
                          onClick={() => { store.restoreArchivePhase(arch.id); setArchivesOpen(false); }}
                        >
                          ↺ Restaurer
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          {!isCapture ? (
            <div className="seg" role="group" aria-label={lang === 'fr' ? 'Mode d’édition' : 'Editing mode'} id="mode-switch" style={{ flexShrink: 0 }}>
              <button type="button" id="btn-mode-measured" className={!sim ? 'on' : ''} onClick={() => store.setSimulationMode(false)} title={tr(lang, 'topbar.measuredTip')}><Icon name="ruler" size={13} /> {tr(lang, 'topbar.measured')}</button>
              <button type="button" id="btn-mode-simulation" className={sim ? 'on' : ''} onClick={() => store.setSimulationMode(true)} title={tr(lang, 'topbar.simulationTip')}><Icon name="flask" size={13} /> {tr(lang, 'topbar.simulation')}</button>
            </div>
          ) : (
            <span className="badge" id="mode-badge-measured" style={{ flexShrink: 0 }} title={tr(lang, 'topbar.measuredTip')}><Icon name="ruler" size={12} /> {tr(lang, 'topbar.measuredBadge')}</span>
          )}
          <button type="button" className="btn sm" style={{ flexShrink: 0 }} disabled={!ui.canUndo} onClick={() => store.undo()} title={tr(lang, 'topbar.undo')} aria-label={lang === 'fr' ? 'Annuler' : 'Undo'}>↶</button>
          <button type="button" className="btn sm" style={{ flexShrink: 0 }} disabled={!ui.canRedo} onClick={() => store.redo()} title={tr(lang, 'topbar.redo')} aria-label={lang === 'fr' ? 'Rétablir' : 'Redo'}>↷</button>
          <div className="seg" role="group" aria-label={lang === 'fr' ? 'Niveau d’accompagnement' : 'Guidance level'} id="guided-mode-switch" style={{ flexShrink: 0 }}>
            <button
              type="button"
              id="btn-guided-on"
              className={(ui.prefs.guidedMode ?? true) ? 'on' : ''}
              title={lang === 'fr' ? 'Mode Guidé : affiche les étapes et sous-titres pédagogiques' : 'Guided mode: shows step banner and learning subtitles'}
              onClick={() => store.setPrefs({ guidedMode: true })}
            >
              {lang === 'fr' ? 'Guidé' : 'Guided'}
            </button>
            <button
              type="button"
              id="btn-guided-off"
              className={!(ui.prefs.guidedMode ?? true) ? 'on' : ''}
              title={lang === 'fr' ? 'Mode Expert : interface compacte sans sous-titres' : 'Expert mode: compact UI without subtitles'}
              onClick={() => store.setPrefs({ guidedMode: false })}
            >
              Expert
            </button>
          </div>
          <div className="seg" role="group" aria-label={lang === 'fr' ? 'Langue' : 'Language'} id="topbar-lang-switch" style={{ flexShrink: 0 }}>
            <button type="button" id="btn-lang-fr" className={lang === 'fr' ? 'on' : ''} onClick={() => store.setPrefs({ lang: 'fr' })}>FR</button>
            <button type="button" id="btn-lang-en" className={lang === 'en' ? 'on' : ''} onClick={() => store.setPrefs({ lang: 'en' })}>EN</button>
          </div>
          <button
            type="button"
            id="btn-presentation-mode"
            className={`btn sm ${presentationMode ? 'primary' : ''}`}
            style={{ flexShrink: 0 }}
            title={tr(lang, 'set.presMode')}
            aria-label={tr(lang, 'topbar.present')}
            onClick={() => setPresentationMode(p => !p)}
          >
            <Icon name="present" size={13} /> <span className="topbar-btn-label">{tr(lang, 'topbar.present')}</span>
          </button>
          <button
            type="button"
            id="btn-topbar-settings"
            className={`btn sm ${settingsOpen ? 'primary' : ''}`}
            style={{ flexShrink: 0, marginLeft: 4 }}
            title={tr(lang, 'set.title')}
            aria-label={tr(lang, 'topbar.settings')}
            onClick={() => openSettings('appearance')}
          >
            <Icon name="settings" size={13} /> <span className="topbar-btn-label">{tr(lang, 'topbar.settings')}</span>
          </button>
        </div>
        {isArchivePreview ? (
          <div
            className="sim-banner no-print"
            id="archive-preview-banner"
            style={{ background: 'color-mix(in srgb, var(--warn) 18%, var(--bg-1))', borderColor: 'var(--warn)' }}
          >
            <span className="row" style={{ gap: 6 }}>
              <b>🔒 Aperçu Archive {project.phaseLabel ?? 'T0'} — Lecture seule</b>
              <span className="small muted">Les modifications sont bloquées pendant la consultation de l’archive.</span>
            </span>
            <span className="spacer" />
            <button
              type="button"
              className="btn sm primary"
              id="btn-exit-archive-preview"
              onClick={() => store.setPreviewArchive(null)}
            >
              {lang === 'fr' ? 'Revenir à la phase active' : 'Return to active phase'}
            </button>
          </div>
        ) : null}
        {sim && !isCapture && !isArchivePreview ? (
          <div className="sim-banner no-print" id="sim-banner" style={{ position: 'relative' }}>
            <span className="row" style={{ gap: 6, minWidth: 0 }}><Icon name="flask" size={14} /> <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><b>{tr(lang, 'sim.bannerTitle')}</b> — {tr(lang, 'sim.bannerDesc')}</span></span>
            {targetConflicts > 0 ? (
              <span className="badge warn row" id="chip-sim-target-sync" style={{ gap: 4 }}>
                <span>{lang === 'fr' ? `Cibles simu fixes (${targetConflicts})` : `Fixed sim targets (${targetConflicts})`}</span>
                <button
                  type="button"
                  className="btn sm ghost"
                  style={{ padding: '0 4px', minHeight: 20 }}
                  onClick={() => store.commit(p => ({ ...p, kaizen: { ...p.kaizen, targetTimes: {} } }))}
                >
                  {lang === 'fr' ? 'Réaligner sur LRT' : 'Realign to LRT'}
                </button>
              </span>
            ) : null}
            <span className="spacer" />
            <button
              type="button"
              id="btn-sim-open-studio-drawer"
              className={`btn sm ${studioDrawerOpen ? 'primary' : ''}`}
              onClick={() => { setStudioDrawerOpen(o => !o); setTransformerOpen(false); setPromoteOpen(false); }}
            >
              Studio ⑂
            </button>
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                id="btn-sim-line-transformer"
                className={`btn sm ${transformerOpen ? 'primary' : ''}`}
                onClick={() => { setTransformerOpen(o => !o); setPromoteOpen(false); setStudioDrawerOpen(false); }}
              >
                {lang === 'fr' ? 'Transformer la ligne ▾' : 'Transform line ▾'}
              </button>
              {transformerOpen ? (
                <div
                  id="sim-line-transformer-popover"
                  className="card"
                  style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 80, width: 340, padding: 12, boxShadow: '0 12px 32px rgba(0,0,0,0.25)' }}
                >
                  <div className="row" style={{ marginBottom: 8 }}>
                    <b style={{ fontSize: 12 }}>{lang === 'fr' ? 'Transformer la ligne (Simulation)' : 'Transform line (Simulation)'}</b>
                    <span className="spacer" />
                    <button type="button" className="btn sm ghost" onClick={() => setTransformerOpen(false)}>×</button>
                  </div>
                  <div className="col" style={{ gap: 8 }}>
                    <label className="row small" style={{ justifyContent: 'space-between' }}>
                      <span>{lang === 'fr' ? 'Palettes CONWIP (W)' : 'CONWIP pallets (W)'}</span>
                      <input
                        id="in-sim-conwip"
                        type="number"
                        min={0}
                        max={999}
                        style={{ width: 76 }}
                        placeholder="illimité"
                        value={project.kaizen.simConwipPallets === null ? '' : (project.kaizen.simConwipPallets ?? project.conwipPallets ?? '')}
                        onChange={e => {
                          const raw = e.target.value.trim();
                          const val = raw === '' ? null : Math.max(1, Math.floor(Number(raw)));
                          store.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: true, simConwipPallets: val } }));
                        }}
                      />
                    </label>
                    <div className="col" style={{ gap: 4, maxHeight: 160, overflowY: 'auto' }}>
                      <span className="small muted">Postes (×N / Bi-Face / Retouche %)</span>
                      {project.stations.map(st => {
                        const par = project.kaizen.stationParallel?.[st.id] ?? st.parallelCount ?? 1;
                        const wm = project.kaizen.simWorkMode?.[st.id] ?? st.workMode ?? 'single';
                        const rw = project.kaizen.simReworkRatePct?.[st.id] ?? st.reworkRatePct ?? 0;
                        return (
                          <div key={st.id} className="row" style={{ gap: 4, fontSize: 11 }}>
                            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{st.code}</span>
                            <button
                              type="button"
                              className="btn sm ghost"
                              title="Postes parallèles ×N"
                              onClick={() => store.commit(p => ({
                                ...p,
                                kaizen: {
                                  ...p.kaizen,
                                  active: true,
                                  stationParallel: { ...(p.kaizen.stationParallel ?? {}), [st.id]: par >= 4 ? 1 : par + 1 },
                                },
                              }))}
                            >
                              ×{par}
                            </button>
                            <button
                              type="button"
                              className={`btn sm ${wm === 'multi_manned' ? 'primary' : 'ghost'}`}
                              title="Mode Bi-Face"
                              onClick={() => store.commit(p => ({
                                ...p,
                                kaizen: {
                                  ...p.kaizen,
                                  active: true,
                                  simWorkMode: { ...(p.kaizen.simWorkMode ?? {}), [st.id]: wm === 'multi_manned' ? 'single' : 'multi_manned' },
                                },
                              }))}
                            >
                              Bi-Face
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={50}
                              style={{ width: 46 }}
                              aria-label={`${st.code} ${lang === 'fr' ? 'Retouche %' : 'Rework %'}`}
                              title={lang === 'fr' ? 'Taux de retouche (%)' : 'Rework rate (%)'}
                              value={rw}
                              onChange={e => {
                                const v = Math.max(0, Math.min(50, Number(e.target.value) || 0));
                                store.commit(p => ({
                                  ...p,
                                  kaizen: { ...p.kaizen, active: true, simReworkRatePct: { ...(p.kaizen.simReworkRatePct ?? {}), [st.id]: v } },
                                }));
                              }}
                            />
                            <span className="small muted" title={lang === 'fr' ? 'Retouche %' : 'Rework %'}>%</span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="row wrap" style={{ gap: 6, paddingTop: 4, borderTop: '1px solid var(--border)' }}>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => {
                          store.commit(p => addSimStep(p, { name: `Étape Sim ${(p.kaizen.simSteps?.length ?? 0) + 1}`, durationSec: 10 }).project);
                        }}
                      >
                        + Étape virtuelle
                      </button>
                      <button
                        type="button"
                        className="btn sm ghost"
                        onClick={() => { setTransformerOpen(false); store.setView('ops_setup'); }}
                      >
                        ⑂ Structurer le flux →
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
            <label className="row small" style={{ gap: 4 }}>
              <span>{tr(lang, 'sim.fixedTakt')}</span>
              <input
                id="in-sim-takt"
                type="number"
                min={0}
                step="0.5"
                style={{ width: 86 }}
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
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                id="btn-promote-sim-phase"
                className="btn sm primary"
                onClick={() => { setPromoteOpen(o => !o); setTransformerOpen(false); }}
              >
                {lang === 'fr' ? `✓ Valider en ${nextPhaseLabel(project.phaseLabel)}` : `✓ Promote to ${nextPhaseLabel(project.phaseLabel)}`}
              </button>
              {promoteOpen ? (
                <div
                  id="promote-sim-popover"
                  className="card"
                  style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 80, width: 320, padding: 12, boxShadow: '0 12px 32px rgba(0,0,0,0.25)' }}
                >
                  <div className="row" style={{ marginBottom: 8 }}>
                    <b style={{ fontSize: 12 }}>{lang === 'fr' ? `Valider la ligne en ${nextPhaseLabel(project.phaseLabel)}` : `Promote line to ${nextPhaseLabel(project.phaseLabel)}`}</b>
                    <span className="spacer" />
                    <button type="button" className="btn sm ghost" onClick={() => setPromoteOpen(false)}>×</button>
                  </div>
                  <p className="small muted" style={{ margin: '0 0 8px' }}>
                    {lang === 'fr'
                      ? `Archive ${project.phaseLabel ?? 'T0'} en lecture seule et applique la topologie simulée comme nouvelle référence mesurée.`
                      : `Archive ${project.phaseLabel ?? 'T0'} as read-only and apply the simulated topology as the new measured baseline.`}
                  </p>
                  <div className="col" style={{ gap: 6, marginBottom: 8 }}>
                    <label className="row small" style={{ gap: 6 }}>
                      <input type="radio" name="promote-obs-mode" checked={!promoteResetObs} onChange={() => setPromoteResetObs(false)} />
                      <span>{lang === 'fr' ? `Conserver chronos inchangés (Hérité ${project.phaseLabel ?? 'T0'})` : `Keep unchanged takes (Inherited ${project.phaseLabel ?? 'T0'})`}</span>
                    </label>
                    <label className="row small" style={{ gap: 6 }}>
                      <input type="radio" name="promote-obs-mode" checked={promoteResetObs} onChange={() => setPromoteResetObs(true)} />
                      <span>{lang === 'fr' ? 'Remettre tous les chronos à zéro' : 'Reset all observations to zero'}</span>
                    </label>
                    <input
                      type="text"
                      aria-label={lang === 'fr' ? 'Note de version' : 'Version note'}
                      placeholder={lang === 'fr' ? 'Note de version (optionnel)' : 'Version note (optional)'}
                      value={promoteNote}
                      onChange={e => setPromoteNote(e.target.value)}
                    />
                    {simPertViolations.length > 0 ? (
                      <div className="col" style={{ gap: 4, padding: '6px 8px', borderRadius: 6, background: 'var(--muda-soft)', border: '1px solid var(--muda)' }}>
                        <span className="small" style={{ color: 'var(--muda-ink)', fontWeight: 600 }}>
                          ⚠ {simPertViolations.length} {lang === 'fr' ? 'violation(s) PERT active(s)' : 'active PERT violation(s)'} ({simPertViolations[0]!.toName} &lt; {simPertViolations[0]!.fromName})
                        </span>
                        <label className="row small" style={{ gap: 6 }}>
                          <input type="checkbox" id="chk-promote-force-pert" checked={promoteForcePert} onChange={e => setPromoteForcePert(e.target.checked)} />
                          <span>{lang === 'fr' ? 'Forcer malgré la violation PERT' : 'Force despite PERT violation'}</span>
                        </label>
                      </div>
                    ) : null}
                  </div>
                  <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                    <button type="button" className="btn sm ghost" onClick={() => { setPromoteOpen(false); setPromoteForcePert(false); }}>{lang === 'fr' ? 'Annuler' : 'Cancel'}</button>
                    <button
                      type="button"
                      id="btn-confirm-promote-phase"
                      className="btn sm primary"
                      disabled={simPertViolations.length > 0 && !promoteForcePert}
                      onClick={() => {
                        store.promoteSimulationToNextPhase({ resetAllObservations: promoteResetObs, note: promoteNote });
                        setPromoteOpen(false);
                        setPromoteForcePert(false);
                        setPromoteNote('');
                      }}
                    >
                      {lang === 'fr' ? '✓ Confirmer la bascule' : '✓ Confirm promotion'}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
            <button type="button" className="btn sm" onClick={() => store.setSimulationMode(false)}>{tr(lang, 'topbar.simReturn')}</button>
          </div>
        ) : null}
        {ui.importHealth && ui.importHealth.issues.length > 0 && !presentationMode ? (
          <div
            data-testid="study-health-banner"
            className="health-banner study-health no-print"
            role="alert"
            style={{
              margin: '8px 16px 0',
              padding: '10px 14px',
              borderRadius: 8,
              border: `1px solid ${ui.importHealth.status === 'error' ? '#b91c1c' : '#b45309'}`,
              background: ui.importHealth.status === 'error' ? 'rgba(185, 28, 28, 0.08)' : 'rgba(180, 83, 9, 0.08)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <strong style={{ fontSize: 13 }}>
                {lang === 'fr'
                  ? `Santé du relevé : ${ui.importHealth.issues.length} anomalie(s) détectée(s) à l'import`
                  : `Study Health: ${ui.importHealth.issues.length} issue(s) detected on import`}
              </strong>
              <button
                type="button"
                className="btn sm ghost"
                aria-label={lang === 'fr' ? 'Fermer le bandeau santé' : 'Dismiss health banner'}
                onClick={() => store.dismissImportHealth()}
              >
                ✕
              </button>
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2 }}>
              {ui.importHealth.issues.map((iss, idx) => (
                <li key={`${iss.code}-${idx}`}>
                  <span className="mono" style={{ fontWeight: 600 }}>[{iss.code}]</span>{' '}
                  <strong>{lang === 'fr' ? iss.titleFr : iss.titleEn}</strong> — {iss.detail}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className={`content ${isCapture ? 'flush' : ''}`}>
          <div className="print-only print-header">
            <div className="print-header-brand">
              <BrandMark size={24} />
              <BrandWordmark className="brand-name" />
              <span style={{ color: '#3a3630', fontWeight: 600 }}>· {project.name}</span>
            </div>
            <div className="print-header-meta mono">
              <span>{tr(lang, `nav.${view}` as I18nKey)}</span>
              <span>{sim ? 'Simulation (T1)' : 'Measured (T0)'}</span>
              {project.governance?.author ? <span>{project.governance.author}</span> : null}
              <span>{new Date().toISOString().slice(0, 10)}</span>
            </div>
          </div>
          <Phase1ProgressBanner activeView={view} />
          <ErrorBoundary resetKey={view}>{content}</ErrorBoundary>
          <div className="print-only print-footer mono">
            <span>TickTakt v2.0.0 · https://sgsmcfe.github.io/TickTakt/</span>
            <span>© 2026 Simon Guimas · PolyForm Shield 1.0.0</span>
          </div>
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
        onClose={() => setSettingsOpen(false)}
      />
      <ScenarioStudioDrawer
        open={studioDrawerOpen}
        onClose={() => setStudioDrawerOpen(false)}
      />
      <WelcomeModal
        open={showWelcome}
        onClose={(dismiss) => {
          setWelcomeSessionClosed(true);
          store.closeWelcome(dismiss);
        }}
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
      <div
        className="toast-region"
        role="status"
        aria-live="polite"
        onMouseEnter={() => store.pauseToast()}
        onMouseLeave={() => store.resumeToast()}
        onFocus={() => store.pauseToast()}
        onBlur={() => store.resumeToast()}
      >
        {ui.toast ? (
          <div className="toast" id="toast">
            <span>{ui.toast}</span>
            {ui.toastAction ? (
              <button type="button" className="btn sm ghost toast-action" style={{ color: 'inherit', borderColor: 'currentColor', padding: '1px 7px' }} onClick={() => { ui.toastAction?.onClick(); store.clearToast(); }}>
                {ui.toastAction.label}
              </button>
            ) : null}
            <button type="button" className="toast-close" aria-label="Dismiss notification" onClick={() => store.clearToast()}>✕</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
