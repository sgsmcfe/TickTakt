import { useStudy } from '../state/StudyContext';
import type { ViewId } from '../state/StudyStore';
import { supportsFolderAutosave } from '../storage/persistence';
import { BrandMark, BrandWordmark, Icon, type IconName } from './Icons';
import type { SettingsTab } from './SettingsDrawer';
import { tr, type I18nKey } from '../utils/i18n';

const ICONS: Record<ViewId, IconName> = {
  ops_setup: 'wrench', layout: 'map', phase1: 'video',
  settings: 'settings', overview: 'overview', variations: 'variations', gantt: 'gantt', pert: 'pert',
  yamazumi: 'yamazumi', smed: 'smed', spaghetti: 'spaghetti', vsm: 'vsm', capacity: 'capacity',
  studio: 'flask', pdca: 'pdca', sop: 'sop', compare: 'scale',
};
const MESURE: ViewId[] = ['layout', 'ops_setup', 'phase1'];
const ANALYSE: ViewId[] = ['settings', 'overview', 'variations', 'gantt', 'pert', 'yamazumi', 'smed', 'spaghetti', 'vsm', 'capacity'];
const PDCA: ViewId[] = ['studio', 'pdca', 'sop', 'compare'];

export function Sidebar({ onOpenSettings }: { onOpenSettings?: (tab?: SettingsTab) => void }) {
  const { ui, store } = useStudy();
  const collapsed = ui.prefs.sidebarCollapsed;
  const lang = ui.prefs.lang ?? 'en';

  const item = (v: ViewId) => {
    const label = tr(lang, `nav.${v}` as I18nKey);
    return (
      <button key={v} type="button" className="nav-item" id={`nav-${v}`} aria-current={ui.view === v ? 'page' : undefined} title={label} onClick={() => store.setView(v)}>
        <span className="nav-ico" aria-hidden="true"><Icon name={ICONS[v]} size={15} /></span><span className="nav-label">{label}</span>
      </button>
    );
  };
  const as = ui.autosave;
  const hasFolderApi = supportsFolderAutosave();
  const backupMin = ui.prefs.autoBackupMin ?? 0;
  const browserSavedLabel = lang === 'fr' ? 'Enregistré (navigateur)' : 'Saved (browser)';
  const asLabel = hasFolderApi && as.status === 'saved'
    ? tr(lang, 'autosave.folder', { folder: as.folder })
    : hasFolderApi && as.status === 'saving'
      ? tr(lang, 'autosave.saving')
      : hasFolderApi && as.status === 'needs_permission'
        ? tr(lang, 'autosave.reconnect')
        : hasFolderApi && as.status === 'error'
          ? tr(lang, 'autosave.error')
          : backupMin > 0
            ? tr(lang, 'autosave.browserMin', { min: String(backupMin) })
            : as.opfsActive
              ? (lang === 'fr' ? 'Enregistré (nav. + OPFS)' : 'Saved (browser + OPFS)')
              : browserSavedLabel;
  const asTone = as.status === 'needs_permission' || as.status === 'error' ? 'var(--bad)' : 'var(--ok)';
  const asTooltip = hasFolderApi && !as.folder
    ? `${asLabel}${as.lastBrowserSavedAt ? ` · ${new Date(as.lastBrowserSavedAt).toLocaleTimeString()}` : ''} (${lang === 'fr' ? 'Dossier disque miroir facultatif — cliquez pour configurer' : 'Optional disk mirror folder — click to configure'})`
    : asLabel;

  return (
    <aside className="sidebar" aria-label="Main navigation">
      <div className="brand">
        <button
          type="button"
          className="welcome-brand-btn"
          title={lang === 'fr' ? 'Ouvrir l’écran d’accueil' : 'Open welcome dialog'}
          aria-label={lang === 'fr' ? 'Ouvrir l’écran d’accueil' : 'Open welcome dialog'}
          onClick={() => store.openWelcome()}
        >
          <span className="logo"><BrandMark size={24} /></span>
          <BrandWordmark className="brand-name nav-label" />
        </button>
        <span className="spacer" />
        <button
          type="button"
          className="btn sm ghost"
          id="btn-collapse"
          aria-label={collapsed ? tr(lang, 'sidebar.expand') : tr(lang, 'sidebar.collapse')}
          onClick={() => store.setPrefs({ sidebarCollapsed: !collapsed })}
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>
      <nav className="nav" aria-label="Primary">
        <div className="nav-sec"><span>{tr(lang, 'pillar.mesure')}</span></div>
        {MESURE.map(item)}
        <div className="nav-sec"><span>{tr(lang, 'pillar.analyse')}</span></div>
        {ANALYSE.map(item)}
        <div className="nav-sec"><span>{tr(lang, 'pillar.pdca')}</span></div>
        {PDCA.map(item)}
      </nav>
      <footer className="side-foot">
        <button
          type="button"
          className="nav-item"
          id="btn-autosave"
          title={asTooltip}
          style={{ width: '100%' }}
          onClick={() => onOpenSettings?.('storage')}
        >
          <span className="nav-ico"><span className="dot" style={{ background: asTone }} /></span>
          <span className="nav-label small">{asLabel}</span>
        </button>
        <div className="side-legal label">
          <span>© 2026 Simon Guimas</span>
          <span aria-hidden>·</span>
          <a href="https://github.com/sgsmcfe/TickTakt/blob/main/LICENSE" target="_blank" rel="noopener noreferrer" title="PolyForm Shield License 1.0.0">{tr(lang, 'sidebar.license')}</a>
          <span aria-hidden>·</span>
          <a href="https://github.com/sgsmcfe/TickTakt" target="_blank" rel="noopener noreferrer" title="TickTakt on GitHub">{tr(lang, 'sidebar.source')}</a>
        </div>
      </footer>
    </aside>
  );
}
