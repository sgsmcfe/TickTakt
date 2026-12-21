import { useEffect, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { Icon } from './Icons';
import { BRAVE_FSA_FLAG_URL, isBraveBrowser, projectFileName, supportsFolderAutosave } from '../storage/persistence';
import { tr } from '../utils/i18n';

export type SettingsTab = 'appearance' | 'units' | 'capture' | 'export' | 'storage' | 'shortcuts';

export function SettingsDrawer({
  open,
  initialTab = 'appearance',
  presentationMode,
  onTogglePresentation,
  onClose,
}: {
  open: boolean;
  initialTab?: SettingsTab;
  presentationMode: boolean;
  onTogglePresentation: () => void;
  onClose: () => void;
}) {
  const { project, ui, store } = useStudy();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const prefs = ui.prefs;
  const lang = prefs.lang ?? 'fr';

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const as = ui.autosave;
  const hasFolderApi = supportsFolderAutosave();
  const backupMin = prefs.autoBackupMin ?? 0;

  const TABS: { id: SettingsTab; label: string }[] = [
    { id: 'appearance', label: tr(lang, 'set.tab.appearance') },
    { id: 'units', label: tr(lang, 'set.tab.units') },
    { id: 'capture', label: tr(lang, 'set.tab.capture') },
    { id: 'export', label: tr(lang, 'set.tab.export') },
    { id: 'storage', label: tr(lang, 'set.tab.storage') },
    { id: 'shortcuts', label: tr(lang, 'set.tab.shortcuts') },
  ];

  return (
    <div
      className="settings-drawer-backdrop"
      role="presentation"
      onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <aside
        id="settings-drawer"
        className="settings-drawer card col"
        role="dialog"
        aria-modal="true"
        aria-label={tr(lang, 'set.title')}
      >
        <div className="head row" style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
          <b style={{ fontSize: 15 }}>⚙ {tr(lang, 'set.title')}</b>
          <span className="spacer" />
          <button type="button" id="btn-close-settings" className="btn sm ghost" aria-label="Close settings" onClick={onClose}>✕</button>
        </div>

        <div className="settings-tabs" role="tablist" aria-label={tr(lang, 'set.title')}>
          {TABS.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`tab-settings-${t.id}`}
              aria-selected={tab === t.id}
              className={`chip ${tab === t.id ? 'on' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="body col settings-body">
          {tab === 'appearance' ? (
            <div className="col" style={{ gap: 14 }}>
              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.lang')}</b></span>
                <div className="seg" role="group" aria-label={tr(lang, 'set.lang')}>
                  <button type="button" id="btn-lang-fr" className={lang === 'fr' ? 'on' : ''} onClick={() => store.setPrefs({ lang: 'fr' })}>🇫🇷 Français</button>
                  <button type="button" id="btn-lang-en" className={lang === 'en' ? 'on' : ''} onClick={() => store.setPrefs({ lang: 'en' })}>🇬🇧 English</button>
                </div>
              </div>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.theme')}</b></span>
                <div className="row" style={{ gap: 8 }}>
                  <button
                    type="button"
                    id="btn-theme"
                    className="btn sm"
                    aria-label="Toggle dark mode"
                    onClick={() => store.setPrefs({ theme: prefs.theme === 'dark' ? 'light' : 'dark' })}
                  >
                    <Icon name={prefs.theme === 'dark' ? 'sun' : 'moon'} size={14} />{' '}
                    {prefs.theme === 'dark' ? tr(lang, 'set.themeDark') : tr(lang, 'set.themeLight')}
                  </button>
                </div>
              </div>

              <label className="col" style={{ gap: 4 }}>
                <div className="row">
                  <span className="small muted"><b>{tr(lang, 'set.brightness')}</b></span>
                  <span className="spacer" />
                  <span className="badge mono" id="val-pref-brightness">{prefs.brightnessPct ?? 100}%</span>
                </div>
                <input
                  id="in-pref-brightness"
                  type="range"
                  min={70}
                  max={115}
                  step={1}
                  value={prefs.brightnessPct ?? 100}
                  onChange={e => store.setPrefs({ brightnessPct: Number(e.target.value) || 100 })}
                />
              </label>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.density')}</b></span>
                <div className="seg">
                  <button type="button" id="btn-density-std" className={(prefs.density ?? 'standard') === 'standard' ? 'on' : ''} onClick={() => store.setPrefs({ density: 'standard' })}>{tr(lang, 'set.densityStd')}</button>
                  <button type="button" id="btn-density-compact" className={prefs.density === 'compact' ? 'on' : ''} onClick={() => store.setPrefs({ density: 'compact' })}>{tr(lang, 'set.densityCompact')}</button>
                </div>
              </div>

              <label className="col" style={{ gap: 4 }}>
                <div className="row">
                  <span className="small muted"><b>{tr(lang, 'set.fontScale')}</b></span>
                  <span className="spacer" />
                  <span className="badge mono">{prefs.fontScalePct ?? 100}%</span>
                </div>
                <input
                  id="in-pref-fontscale"
                  type="range"
                  min={90}
                  max={115}
                  step={5}
                  value={prefs.fontScalePct ?? 100}
                  onChange={e => store.setPrefs({ fontScalePct: Number(e.target.value) || 100 })}
                />
              </label>

              <label className="check">
                <input id="chk-pref-colorblind" type="checkbox" checked={prefs.colorblindPalette === true} onChange={e => store.setPrefs({ colorblindPalette: e.target.checked })} />
                <span>{tr(lang, 'set.colorblind')}</span>
              </label>

              <label className="check">
                <input id="chk-pref-reduced-motion" type="checkbox" checked={prefs.reducedMotion === true} onChange={e => store.setPrefs({ reducedMotion: e.target.checked })} />
                <span>{tr(lang, 'set.reducedMotion')}</span>
              </label>

              <label className="check">
                <input id="chk-pref-autocollapse" type="checkbox" checked={prefs.autoCollapseSidebarInCapture === true} onChange={e => store.setPrefs({ autoCollapseSidebarInCapture: e.target.checked })} />
                <span>{tr(lang, 'set.autoCollapse')}</span>
              </label>

              <div style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <button
                  type="button"
                  id="btn-presentation-mode"
                  className={`btn sm ${presentationMode ? 'primary' : ''}`}
                  onClick={() => {
                    onTogglePresentation();
                    onClose();
                  }}
                >
                  🖥 {tr(lang, 'set.presMode')}
                </button>
              </div>
            </div>
          ) : null}

          {tab === 'units' ? (
            <div className="col" style={{ gap: 14 }}>
              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.timeUnit')}</b></span>
                <div className="seg" role="group" aria-label="Time unit">
                  {(['sec', 'cmin', 'tmu', 'mmss'] as const).map(u => (
                    <button key={u} type="button" id={`unit-${u}`} className={project.timeUnit === u ? 'on' : ''} onClick={() => store.setUnit(u)}>
                      {u === 'sec' ? 's' : u === 'cmin' ? 'cmin' : u === 'tmu' ? 'TMU' : 'mm:ss'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.decimals')}</b></span>
                <div className="seg">
                  {([0, 1, 2] as const).map(d => (
                    <button key={d} type="button" className={(prefs.timeDecimals ?? 1) === d ? 'on' : ''} onClick={() => store.setPrefs({ timeDecimals: d })}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.distUnit')}</b></span>
                <div className="seg">
                  <button
                    type="button"
                    id="btn-dist-metric"
                    className={project.layout.unitSystem !== 'imperial_1ft' ? 'on' : ''}
                    onClick={() => store.commit(p => ({ ...p, layout: { ...p.layout, unitSystem: 'metric_25cm' } }))}
                  >
                    {tr(lang, 'set.distMetric')}
                  </button>
                  <button
                    type="button"
                    id="btn-dist-imperial"
                    className={project.layout.unitSystem === 'imperial_1ft' ? 'on' : ''}
                    onClick={() => store.commit(p => ({ ...p, layout: { ...p.layout, unitSystem: 'imperial_1ft' } }))}
                  >
                    {tr(lang, 'set.distImperial')}
                  </button>
                </div>
              </div>

              <label className="field">
                <span>{tr(lang, 'set.currency')}</span>
                <select
                  id="sel-pref-currency"
                  value={project.costing?.currency || 'EUR'}
                  onChange={e => store.commit(p => ({ ...p, costing: { laborRatePerHour: 35, machineDowntimeRatePerHour: 120, changeoversPerWeek: 5, ...p.costing, currency: e.target.value } }))}
                >
                  <option value="EUR">EUR (€)</option>
                  <option value="USD">USD ($)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="CHF">CHF</option>
                </select>
              </label>

              <div style={{ paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <button type="button" className="btn sm ghost" onClick={() => { store.setView('settings'); onClose(); }}>
                  ⚙ {tr(lang, 'set.leanLink')} →
                </button>
              </div>
            </div>
          ) : null}

          {tab === 'capture' ? (
            <div className="col" style={{ gap: 14 }}>
              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.seekStep')}</b></span>
                <div className="seg">
                  {([1, 2, 5] as const).map(s => (
                    <button key={s} type="button" className={(prefs.videoSeekStepSec ?? 2) === s ? 'on' : ''} onClick={() => store.setPrefs({ videoSeekStepSec: s })}>
                      ±{s} s
                    </button>
                  ))}
                </div>
              </div>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.videoRate')}</b></span>
                <div className="seg">
                  {([0.5, 1, 1.5, 2] as const).map(r => (
                    <button key={r} type="button" className={(prefs.defaultVideoRate ?? 1) === r ? 'on' : ''} onClick={() => store.setPrefs({ defaultVideoRate: r })}>
                      {r}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.sopBlur')}</b></span>
                <div className="seg">
                  {([10, 14, 20] as const).map(px => (
                    <button key={px} type="button" className={(prefs.sopBlurPixelSize ?? 14) === px ? 'on' : ''} onClick={() => store.setPrefs({ sopBlurPixelSize: px })}>
                      {px} px
                    </button>
                  ))}
                </div>
              </div>

              <label className="check">
                <input id="chk-pref-live-beep" type="checkbox" checked={prefs.liveAudioBeep === true} onChange={e => store.setPrefs({ liveAudioBeep: e.target.checked })} />
                <span>{tr(lang, 'set.liveBeep')}</span>
              </label>

              <label className="check">
                <input id="chk-pref-confirm-del" type="checkbox" checked={prefs.confirmBeforeDelete !== false} onChange={e => store.setPrefs({ confirmBeforeDelete: e.target.checked })} />
                <span>{tr(lang, 'set.confirmDel')}</span>
              </label>
            </div>
          ) : null}

          {tab === 'export' ? (
            <div className="col" style={{ gap: 14 }}>
              <label className="field">
                <span>{tr(lang, 'set.defaultPlant')}</span>
                <input type="text" placeholder="Ex: Lyon-Vénissieux" value={prefs.defaultPlantName ?? ''} onChange={e => store.setPrefs({ defaultPlantName: e.target.value })} />
              </label>

              <label className="field">
                <span>{tr(lang, 'set.defaultAuthor')}</span>
                <input type="text" placeholder="Ex: IE Engineer" value={prefs.defaultAuthorName ?? ''} onChange={e => store.setPrefs({ defaultAuthorName: e.target.value })} />
              </label>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.printFormat')}</b></span>
                <div className="seg">
                  <button type="button" className={(prefs.printFormat ?? 'a3') === 'a3' ? 'on' : ''} onClick={() => store.setPrefs({ printFormat: 'a3' })}>A3 Paysage</button>
                  <button type="button" className={prefs.printFormat === 'a4' ? 'on' : ''} onClick={() => store.setPrefs({ printFormat: 'a4' })}>A4</button>
                </div>
              </div>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.pngScale')}</b></span>
                <div className="seg">
                  {([1, 2, 3] as const).map(sc => (
                    <button key={sc} type="button" className={(prefs.pngExportScale ?? 2) === sc ? 'on' : ''} onClick={() => store.setPrefs({ pngExportScale: sc })}>
                      {sc}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="col" style={{ gap: 6 }}>
                <span className="small muted"><b>{tr(lang, 'set.csvSep')}</b></span>
                <div className="seg">
                  <button type="button" className={(prefs.csvDelimiter ?? ';') === ';' ? 'on' : ''} onClick={() => store.setPrefs({ csvDelimiter: ';' })}>; (FR / Excel EU)</button>
                  <button type="button" className={prefs.csvDelimiter === ',' ? 'on' : ''} onClick={() => store.setPrefs({ csvDelimiter: ',' })}>, (US / Standard)</button>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'storage' ? (
            <div className="col" style={{ gap: 14 }}>
              <div className="col" style={{ gap: 6 }}>
                <b>Autosave &amp; Backup</b>
                <p className="small muted" style={{ margin: 0 }}>
                  IndexedDB active{as.lastBrowserSavedAt ? ` · ${new Date(as.lastBrowserSavedAt).toLocaleTimeString()}` : ''}.
                </p>
                {hasFolderApi ? (
                  <div className="col" style={{ gap: 6 }}>
                    <p className="small muted" style={{ margin: 0 }}>
                      Folder: <b>{as.folder || '— none —'}</b> (<span className="mono">{projectFileName(project)}</span>)
                    </p>
                    <div className="row wrap" style={{ gap: 6 }}>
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
              </div>

              <label className="field" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span>Auto-backup JSON</span>
                <select id="sel-auto-backup" aria-label="Periodic JSON auto-backup" value={backupMin} onChange={e => store.setPrefs({ autoBackupMin: Number(e.target.value) || 0 })}>
                  <option value={0}>Off</option>
                  <option value={5}>Every 5 min</option>
                  <option value={10}>Every 10 min</option>
                  <option value={15}>Every 15 min</option>
                </select>
              </label>

              <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <button type="button" id="btn-reset-prefs" className="btn sm danger" onClick={() => { store.resetPrefs(); store.toast('Preferences reset'); }}>
                  ↺ {tr(lang, 'set.resetPrefs')}
                </button>
              </div>
            </div>
          ) : null}

          {tab === 'shortcuts' ? (
            <div className="tablewrap">
              <table className="t" style={{ tableLayout: 'fixed', width: '100%' }}>
                <thead><tr><th style={{ width: 124 }}>Touche</th><th>Action</th></tr></thead>
                <tbody>
                  <tr><td><span className="kbd">A</span>–<span className="kbd">Z</span></td><td style={{ whiteSpace: 'normal' }}>Démarrer / arrêter l’opération associée (Capture)</td></tr>
                  <tr><td><span className="kbd">Espace</span></td><td style={{ whiteSpace: 'normal' }}>Lecture / Pause vidéo ou chrono</td></tr>
                  <tr><td><span className="kbd">←</span> / <span className="kbd">→</span></td><td style={{ whiteSpace: 'normal' }}>Saut vidéo (±{prefs.videoSeekStepSec ?? 2} s)</td></tr>
                  <tr><td><span className="kbd">Ctrl+K</span> / <span className="kbd">⌘K</span></td><td style={{ whiteSpace: 'normal' }}>Palette de recherche rapide</td></tr>
                  <tr><td><span className="kbd">Ctrl+Z</span> / <span className="kbd">Ctrl+Y</span></td><td style={{ whiteSpace: 'normal' }}>Annuler / Rétablir</td></tr>
                  <tr><td><span className="kbd">Échap</span></td><td style={{ whiteSpace: 'normal' }}>Fermer tiroir / modale / pop-up</td></tr>
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
