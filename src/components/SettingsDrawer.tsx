import { useEffect, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { Icon } from './Icons';
import { BRAVE_FSA_FLAG_URL, isBraveBrowser, projectFileName, supportsFolderAutosave } from '../storage/persistence';
import { tr } from '../utils/i18n';

export type SettingsTab = 'appearance' | 'units' | 'capture' | 'export' | 'storage' | 'shortcuts';

export function SettingsDrawer({
  open,
  initialTab = 'appearance',
  onClose,
}: {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}) {
  const { project, ui, store } = useStudy();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const prefs = ui.prefs;
  const lang = prefs.lang ?? 'en';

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
                  <button type="button" className={(prefs.printFormat ?? 'a3') === 'a3' ? 'on' : ''} onClick={() => store.setPrefs({ printFormat: 'a3' })}>{tr(lang, 'set.printA3')}</button>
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
                  <button type="button" className={(prefs.csvDelimiter ?? ';') === ';' ? 'on' : ''} onClick={() => store.setPrefs({ csvDelimiter: ';' })}>; (EU / FR)</button>
                  <button type="button" className={prefs.csvDelimiter === ',' ? 'on' : ''} onClick={() => store.setPrefs({ csvDelimiter: ',' })}>, (Standard)</button>
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'storage' ? (
            <div className="col" style={{ gap: 14 }}>
              <div className="col" style={{ gap: 6 }}>
                <b>{tr(lang, 'set.storageTitle')}</b>
                <p className="small muted" style={{ margin: 0 }}>
                  {tr(lang, 'set.idbActive')}{as.lastBrowserSavedAt ? ` · ${new Date(as.lastBrowserSavedAt).toLocaleTimeString()}` : ''}.
                </p>
                {hasFolderApi ? (
                  <div className="col" style={{ gap: 6 }}>
                    <p className="small muted" style={{ margin: 0 }}>
                      {tr(lang, 'set.folder')}: <b>{as.folder || tr(lang, 'set.none')}</b> (<span className="mono">{projectFileName(project)}</span>)
                    </p>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <button type="button" className="btn sm" id="btn-choose-folder" onClick={() => void store.chooseAutosaveFolder()}>
                        <Icon name="folder" size={13} /> {tr(lang, 'set.chooseFolder')}
                      </button>
                      {as.status === 'needs_permission' ? <button type="button" className="btn sm primary" onClick={() => void store.reconnectAutosaveFolder()}>{tr(lang, 'set.reconnect')}</button> : null}
                      {as.folder ? <button type="button" className="btn sm ghost" onClick={() => void store.autosaver.forget()}>{tr(lang, 'set.stop')}</button> : null}
                    </div>
                  </div>
                ) : (
                  <div className="col" style={{ gap: 8 }}>
                    <p className="small muted" style={{ margin: 0 }}>
                      {isBraveBrowser() ? tr(lang, 'set.braveNote') : (
                        lang === 'fr'
                          ? 'Firefox / Safari ne prennent pas en charge la sélection directe de dossier disque (showDirectoryPicker). TickTakt active un miroir privé automatique OPFS + la sauvegarde périodique vers Téléchargements.'
                          : 'Firefox / Safari do not expose direct disk directory pickers (showDirectoryPicker). TickTakt enables an automatic private OPFS mirror plus periodic Downloads backups.'
                      )}
                    </p>
                    <div className="welcome-storage-box" id="opfs-status-box">
                      <div className="col" style={{ gap: 2 }}>
                        <span className="row" style={{ gap: 6 }}>
                          <span className="dot" style={{ background: as.opfsActive ? 'var(--ok)' : 'var(--warn)' }} />
                          <b>{as.opfsActive ? (lang === 'fr' ? 'Miroir OPFS actif' : 'OPFS mirror active') : (lang === 'fr' ? 'OPFS indisponible' : 'OPFS unavailable')}</b>
                        </span>
                        <span className="small muted">
                          {as.opfsActive
                            ? `${as.opfsCount} snapshot(s)${as.opfsLastSavedAt ? ` · ${new Date(as.opfsLastSavedAt).toLocaleTimeString()}` : ''}`
                            : (lang === 'fr' ? 'IndexedDB reste actif.' : 'IndexedDB remains active.')}
                        </span>
                      </div>
                      {as.opfsActive && store.opfsAutosaver.snapshots.length > 0 ? (
                        <button type="button" className="btn sm" id="btn-export-opfs-latest" onClick={() => {
                          const latest = store.opfsAutosaver.snapshots[0];
                          if (latest) void store.opfsAutosaver.downloadSnapshot(latest.name);
                        }}>
                          <Icon name="download" size={12} /> {lang === 'fr' ? 'Exporter dernier' : 'Export latest'}
                        </button>
                      ) : null}
                    </div>
                    {isBraveBrowser() ? (
                      <button type="button" className="btn sm" id="btn-copy-brave-flag" onClick={() => {
                        void navigator.clipboard?.writeText(BRAVE_FSA_FLAG_URL).catch(() => {});
                        store.toast(`Copied ${BRAVE_FSA_FLAG_URL}`);
                      }}>{tr(lang, 'set.copyBrave')}</button>
                    ) : null}
                  </div>
                )}
              </div>

              <div className="col" style={{ gap: 6, borderTop: '1px solid var(--border)', paddingTop: 12 }} id="video-relink-settings">
                <b>{lang === 'fr' ? 'Relink automatique des vidéos' : 'Automatic video relinking'}</b>
                <p className="small muted" style={{ margin: 0 }}>
                  {lang === 'fr'
                    ? 'À l’ouverture du logiciel ou d’un fichier .ticktakt.json, TickTakt relie automatiquement les vidéos via leur chemin enregistré (dossier vidéos + dossier projet).'
                    : 'On app startup or when opening a .ticktakt.json file, TickTakt automatically relinks videos via their saved path (video folder + project folder).'}
                </p>
                {hasFolderApi ? (
                  <div className="col" style={{ gap: 6 }}>
                    <p className="small muted" style={{ margin: 0 }}>
                      {lang === 'fr' ? 'Dossier vidéos' : 'Video folder'}:{' '}
                      <b>{ui.videoRelink.folder || tr(lang, 'set.none')}</b>
                      {ui.videoRelink.status === 'needs_permission' ? ` (${lang === 'fr' ? 'autorisation requise' : 'permission needed'})` : ''}
                    </p>
                    <div className="row wrap" style={{ gap: 6 }}>
                      <button type="button" className="btn sm" id="btn-choose-video-folder" onClick={() => void store.chooseVideoFolder()}>
                        <Icon name="folder" size={13} /> {lang === 'fr' ? 'Choisir dossier vidéos…' : 'Choose video folder…'}
                      </button>
                      {ui.videoRelink.status === 'needs_permission' || ui.videoRelink.pendingPermissionCount > 0 ? (
                        <button type="button" className="btn sm primary" id="btn-reconnect-video-folder" onClick={() => void store.autoRelinkVideos({ requestPermission: true })}>
                          <Icon name="link" size={13} /> {lang === 'fr' ? 'Reconnecter & relier' : 'Reconnect & relink'}
                        </button>
                      ) : (
                        <button type="button" className="btn sm" id="btn-run-auto-relink" onClick={() => void store.autoRelinkVideos({ requestPermission: true })}>
                          <Icon name="link" size={13} /> {lang === 'fr' ? 'Relier maintenant' : 'Relink now'}
                        </button>
                      )}
                      {ui.videoRelink.folder ? (
                        <button type="button" className="btn sm ghost" id="btn-forget-video-folder" onClick={() => void store.forgetVideoFolder()}>
                          {tr(lang, 'set.stop')}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <p className="small muted" style={{ margin: 0 }}>
                    {lang === 'fr'
                      ? 'Sur ce navigateur, utilisez le bouton « Dossier vidéos » dans Phase 1 pour relier toutes les vidéos par chemin relatif.'
                      : 'On this browser, use the "Video Folder" button in Phase 1 to relink all videos by relative path.'}
                  </p>
                )}
              </div>

              <label className="field" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                <span>{tr(lang, 'set.autoBackup')}</span>
                <select id="sel-auto-backup" aria-label="Periodic JSON auto-backup" value={backupMin} onChange={e => store.setPrefs({ autoBackupMin: Number(e.target.value) || 0 })}>
                  <option value={0}>{tr(lang, 'set.off')}</option>
                  <option value={5}>{tr(lang, 'set.everyMin', { min: '5' })}</option>
                  <option value={10}>{tr(lang, 'set.everyMin', { min: '10' })}</option>
                  <option value={15}>{tr(lang, 'set.everyMin', { min: '15' })}</option>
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
                <thead><tr><th style={{ width: 124 }}>{tr(lang, 'set.scKey')}</th><th>{tr(lang, 'set.scAction')}</th></tr></thead>
                <tbody>
                  <tr><td><span className="kbd">A</span>–<span className="kbd">Z</span></td><td style={{ whiteSpace: 'normal' }}>{tr(lang, 'set.scAZ')}</td></tr>
                  <tr><td><span className="kbd">Space</span></td><td style={{ whiteSpace: 'normal' }}>{tr(lang, 'set.scSpace')}</td></tr>
                  <tr><td><span className="kbd">←</span> / <span className="kbd">→</span></td><td style={{ whiteSpace: 'normal' }}>{tr(lang, 'set.scArrows', { s: String(prefs.videoSeekStepSec ?? 2) })}</td></tr>
                  <tr><td><span className="kbd">Ctrl+K</span> / <span className="kbd">⌘K</span></td><td style={{ whiteSpace: 'normal' }}>{tr(lang, 'set.scCmdK')}</td></tr>
                  <tr><td><span className="kbd">Ctrl+Z</span> / <span className="kbd">Ctrl+Y</span></td><td style={{ whiteSpace: 'normal' }}>{tr(lang, 'set.scUndo')}</td></tr>
                  <tr><td><span className="kbd">Esc</span></td><td style={{ whiteSpace: 'normal' }}>{tr(lang, 'set.scEsc')}</td></tr>
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
