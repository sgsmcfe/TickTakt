import { useStudy } from '../state/StudyContext';
import type { ViewId } from '../state/StudyStore';
import { supportsFolderAutosave } from '../storage/persistence';
import { BrandMark, Icon, type IconName } from './Icons';
import type { SettingsTab } from './SettingsDrawer';
import { tr, type I18nKey } from '../utils/i18n';

const ICONS: Record<ViewId, IconName> = {
  ops_setup: 'wrench', layout: 'map', phase1: 'video',
  settings: 'settings', overview: 'overview', variations: 'variations', gantt: 'gantt', pert: 'pert',
  yamazumi: 'yamazumi', smed: 'smed', spaghetti: 'spaghetti', vsm: 'vsm', capacity: 'capacity',
  pdca: 'pdca', sop: 'sop', compare: 'scale',
};
const MESURE: ViewId[] = ['ops_setup', 'layout', 'phase1'];
const ANALYSE: ViewId[] = ['settings', 'overview', 'variations', 'gantt', 'pert', 'yamazumi', 'smed', 'spaghetti', 'vsm', 'capacity'];
const PDCA: ViewId[] = ['pdca', 'sop', 'compare'];

export function Sidebar({ onOpenSettings }: { onOpenSettings?: (tab?: SettingsTab) => void }) {
  const { ui, store } = useStudy();
  const collapsed = ui.prefs.sidebarCollapsed;
  const lang = ui.prefs.lang ?? 'fr';

  const item = (v: ViewId) => {
    const label = tr(lang, `nav.${v}` as I18nKey);
    return (
      <button key={v} className="nav-item" id={`nav-${v}`} aria-current={ui.view === v ? 'page' : undefined} title={label} onClick={() => store.setView(v)}>
        <span className="nav-ico" aria-hidden="true"><Icon name={ICONS[v]} size={15} /></span><span className="nav-label">{label}</span>
      </button>
    );
  };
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
          <span className="brand-sub">{tr(lang, 'brand.sub')}</span>
        </span>
        <span className="spacer" />
        <button
          className="btn sm ghost"
          id="btn-collapse"
          aria-label={collapsed ? tr(lang, 'sidebar.expand') : tr(lang, 'sidebar.collapse')}
          onClick={() => store.setPrefs({ sidebarCollapsed: !collapsed })}
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>
      <nav className="nav">
        <h4><span>{tr(lang, 'pillar.mesure')}</span></h4>
        {MESURE.map(item)}
        <h4><span>{tr(lang, 'pillar.analyse')}</span></h4>
        {ANALYSE.map(item)}
        <h4><span>{tr(lang, 'pillar.pdca')}</span></h4>
        {PDCA.map(item)}
      </nav>
      <div className="side-foot">
        <button
          type="button"
          className="nav-item"
          id="btn-autosave"
          title={asLabel}
          style={{ width: '100%' }}
          onClick={() => onOpenSettings?.('storage')}
        >
          <span className="nav-ico"><span className="dot" style={{ background: asTone }} /></span>
          <span className="nav-label small" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{asLabel}</span>
        </button>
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
