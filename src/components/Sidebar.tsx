import { useEffect, useRef, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { VIEW_LABELS, type ViewId } from '../state/StudyStore';
import { BRAVE_FSA_FLAG_URL, isBraveBrowser, projectFileName, supportsFolderAutosave } from '../storage/persistence';
import { BrandMark, Icon, type IconName } from './Icons';

const ICONS: Record<ViewId, IconName> = {
  ops_setup: 'wrench', layout: 'map', phase1: 'video',
  settings: 'settings', overview: 'overview', variations: 'variations', gantt: 'gantt', pert: 'pert',
  yamazumi: 'yamazumi', smed: 'smed', spaghetti: 'spaghetti', vsm: 'vsm', capacity: 'capacity',
  pdca: 'pdca', sop: 'sop', compare: 'scale',
};
const MESURE: ViewId[] = ['ops_setup', 'layout', 'phase1'];
const ANALYSE: ViewId[] = ['settings', 'overview', 'variations', 'gantt', 'pert', 'yamazumi', 'smed', 'spaghetti', 'vsm', 'capacity'];
const PDCA: ViewId[] = ['pdca', 'sop', 'compare'];

export function Sidebar() {
  const { project, ui, store } = useStudy();
  const collapsed = ui.prefs.sidebarCollapsed;
  const importRef = useRef<HTMLInputElement>(null);
  const autoRef = useRef<HTMLDivElement>(null);
  const [autoOpen, setAutoOpen] = useState(false);

  useEffect(() => {
    if (!autoOpen) return;
    const h = (e: MouseEvent) => {
      if (autoRef.current && !autoRef.current.contains(e.target as Node)) setAutoOpen(false);
    };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [autoOpen]);

  const item = (v: ViewId) => (
    <button key={v} className="nav-item" id={`nav-${v}`} aria-current={ui.view === v ? 'page' : undefined} title={VIEW_LABELS[v]} onClick={() => store.setView(v)}>
      <span className="nav-ico" aria-hidden="true"><Icon name={ICONS[v]} size={15} /></span><span className="nav-label">{VIEW_LABELS[v]}</span>
    </button>
  );
  const as = ui.autosave;
  const hasFolderApi = supportsFolderAutosave();
  const backupMin = ui.prefs.autoBackupMin ?? 0;
  const asLabel = !hasFolderApi
    ? (backupMin > 0 ? `Autosaved · Browser + ${backupMin}m` : 'Autosaved · Browser')
    : as.status === 'saved' ? `Autosaved · ${as.folder}` : as.status === 'saving' ? 'Saving…' : as.status === 'needs_permission' ? 'Reconnect autosave folder' : as.status === 'error' ? 'Autosave error' : 'Choose autosave folder';
  const asTone = !hasFolderApi
    ? 'var(--ok)'
    : as.status === 'saved' ? 'var(--ok)' : as.status === 'needs_permission' || as.status === 'error' ? 'var(--bad)' : 'var(--text-3)';
  return (
    <aside className="sidebar" aria-label="Main navigation">
      <div className="brand">
        <span className="logo"><BrandMark /></span>
        <span className="brand-title nav-label">
          <span className="brand-name">TimeStudy</span>
          <span className="brand-sub">Kaizen A3 · Lean</span>
        </span>
        <span className="spacer" />
        <button className="btn sm ghost" id="btn-collapse" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => store.setPrefs({ sidebarCollapsed: !collapsed })}>{collapsed ? '»' : '«'}</button>
      </div>
      <nav className="nav">
        <h4><span>1. Mesure · Gemba</span></h4>
        {MESURE.map(item)}
        <h4><span>2. Analyse · Diagnostic</span></h4>
        {ANALYSE.map(item)}
        <h4><span>3. PDCA · Standard &amp; ROI</span></h4>
        {PDCA.map(item)}
      </nav>
      <div className="side-foot">
        <div className="row">
          <span className="nav-ico"><Icon name="folder" size={14} /></span>
          <select className="grow label" id="sel-project" aria-label="Project" value={project.id} onChange={e => void store.openProject(e.target.value)}>
            {ui.projects.some(p => p.id === project.id) ? null : <option value={project.id}>{project.name}</option>}
            {ui.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="row label wrap" style={{ gap: 4 }}>
          <button className="btn sm" id="btn-new-project" onClick={() => { const n = prompt('Name of the new study', 'New Study'); if (n !== null) void store.newProject(n); }}>＋ New</button>
          <button className="btn sm" id="btn-import-json" title="Import a .timestudy.json project file" onClick={() => importRef.current?.click()}>⬆ Import</button>
          <input ref={importRef} type="file" accept=".json,application/json" hidden data-testid="input-import-json"
            onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) await store.importText(await f.text()); }} />
          <button className="btn sm" id="btn-load-demo" title="Load Demo A — Assembly Line A (15 cycles)" onClick={() => void store.loadDemo('a')}>Demo A</button>
          <button className="btn sm" id="btn-load-demo-b" title="Load Demo B — Ligne EV-Pack Module 400V (Usine Lyon-Vénissieux)" onClick={() => void store.loadDemo('b')}>Demo B</button>
          <button className="btn sm danger" title="Delete this study from the browser" aria-label="Delete study" onClick={() => { if (confirm(`Delete study "${project.name}" from this browser? (files in the autosave folder are kept)`)) void store.deleteProject(project.id); }}><Icon name="trash" size={13} /></button>
        </div>
        <div ref={autoRef} style={{ position: 'relative' }}>
          <button type="button" className="nav-item" id="btn-autosave" title={asLabel} style={{ width: '100%' }} onClick={() => setAutoOpen(o => !o)}>
            <span className="nav-ico"><span className="dot" style={{ background: asTone }} /></span><span className="nav-label small" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{asLabel}</span>
          </button>
          {autoOpen ? (
            <div id="autosave-popover" className="card col" style={{ position: 'absolute', left: 0, bottom: '100%', marginBottom: 6, zIndex: 80, width: 270, padding: 10, gap: 8, boxShadow: 'var(--shadow-lg)' }}>
              <b className="small">Autosave &amp; Backup</b>
              <p className="small muted" style={{ margin: 0 }}>
                IndexedDB active{ui.autosave.lastBrowserSavedAt ? ` · ${new Date(ui.autosave.lastBrowserSavedAt).toLocaleTimeString()}` : ''}.
              </p>
              {hasFolderApi ? (
                <div className="col" style={{ gap: 6 }}>
                  <p className="small muted" style={{ margin: 0 }}>
                    Folder: <b>{as.folder || '— none —'}</b> (<span className="mono">{projectFileName(project)}</span>)
                  </p>
                  <div className="row wrap" style={{ gap: 4 }}>
                    <button type="button" className="btn sm" id="btn-choose-folder" onClick={() => void store.autosaver.chooseFolder().then(ok => { if (ok) void store.flushSave(); })}>
                      <Icon name="folder" size={13} /> Choose folder…
                    </button>
                    {as.status === 'needs_permission' ? <button type="button" className="btn sm primary" onClick={() => void store.autosaver.reconnect()}>Reconnect</button> : null}
                    {as.folder ? <button type="button" className="btn sm ghost" onClick={() => void store.autosaver.forget()}>Stop</button> : null}
                  </div>
                </div>
              ) : (
                <div className="col" style={{ gap: 6 }}>
                  <p className="small muted" style={{ margin: 0 }}>
                    {isBraveBrowser() ? 'Brave disables File System Access by default.' : 'Direct folder sync requires Chrome/Edge or Brave FSA flag.'}
                  </p>
                  <button type="button" className="btn sm" id="btn-copy-brave-flag" onClick={() => {
                    void navigator.clipboard?.writeText(BRAVE_FSA_FLAG_URL).catch(() => {});
                    store.toast(`Copied ${BRAVE_FSA_FLAG_URL}`);
                  }}>Copy Brave flag URL</button>
                </div>
              )}
              <label className="row small" style={{ gap: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <span className="muted">Auto-backup</span>
                <select id="sel-auto-backup" className="grow" aria-label="Periodic JSON auto-backup" value={backupMin} onChange={e => store.setPrefs({ autoBackupMin: Number(e.target.value) || 0 })}>
                  <option value={0}>Off</option>
                  <option value={5}>Every 5 min</option>
                  <option value={10}>Every 10 min</option>
                  <option value={15}>Every 15 min</option>
                </select>
              </label>
            </div>
          ) : null}
        </div>
        <div className="row label">
          <div className="seg" role="group" aria-label="Time unit">
            {(['sec', 'cmin', 'tmu', 'mmss'] as const).map(u => <button key={u} id={`unit-${u}`} className={project.timeUnit === u ? 'on' : ''} onClick={() => store.setUnit(u)}>{u === 'sec' ? 's' : u === 'cmin' ? 'cmin' : u === 'tmu' ? 'TMU' : 'mm:ss'}</button>)}
          </div>
          <span className="spacer" />
          <button className="btn sm" id="btn-theme" aria-label="Toggle dark mode" onClick={() => store.setPrefs({ theme: ui.prefs.theme === 'dark' ? 'light' : 'dark' })}><Icon name={ui.prefs.theme === 'dark' ? 'sun' : 'moon'} size={14} /></button>
        </div>
        <div className="side-legal label">
          <span>© 2026 Simon Guimas</span>
          <span aria-hidden>·</span>
          <a href="https://github.com/sgsmcfe/TimeStudy/blob/main/LICENSE" target="_blank" rel="noopener noreferrer" title="PolyForm Shield License 1.0.0 — Source-Available (non-competing use)">License</a>
          <span aria-hidden>·</span>
          <a href="https://github.com/sgsmcfe/TimeStudy" target="_blank" rel="noopener noreferrer" title="TimeStudy source code on GitHub">Source</a>
        </div>
      </div>
    </aside>
  );
}
