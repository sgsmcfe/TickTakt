import { useEffect, useRef, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { isBraveBrowser, supportsFolderAutosave } from '../storage/persistence';
import { BrandMark, BrandWordmark, Icon } from './Icons';
import { GIGAFACTORY_DEMOS } from '../data/demoProject';

type WelcomeTab = 'start' | 'guide';

export function WelcomeModal({ open, onClose }: { open: boolean; onClose: (dismiss?: boolean) => void }) {
  const { ui, store } = useStudy();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<WelcomeTab>('start');
  const [dontShow, setDontShow] = useState(Boolean(ui.prefs.welcomeDismissed));

  const lang = ui.prefs.lang === 'fr' ? 'fr' : 'en';
  const hasFolderApi = supportsFolderAutosave();
  const backupMin = ui.prefs.autoBackupMin ?? 0;

  useEffect(() => {
    setDontShow(Boolean(ui.prefs.welcomeDismissed));
  }, [open, ui.prefs.welcomeDismissed]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      setTab('start');
      if (!dlg.open) {
        try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
      }
    } else if (dlg.open) {
      try { dlg.close(); } catch { dlg.removeAttribute('open'); }
    }
  }, [open]);

  // Fallback light-dismiss for browsers without <dialog closedby="any">
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => { pressedOutside = isOutside(e); };
    const onUp = (e: PointerEvent) => { if (pressedOutside && isOutside(e)) dlg.close(); };
    dlg.addEventListener('pointerdown', onDown);
    dlg.addEventListener('pointerup', onUp);
    return () => {
      dlg.removeEventListener('pointerdown', onDown);
      dlg.removeEventListener('pointerup', onUp);
    };
  }, []);

  const finish = (cb?: () => void) => {
    cb?.();
    onClose(dontShow);
  };

  const t = lang === 'fr'
    ? {
        subtitle: 'Chronométrage & équilibrage Lean · 100 % local',
        tabStart: '1. Démarrer',
        tabGuide: '2. Parcours & Raccourcis',
        newStudy: 'Nouvelle étude vidéo',
        newStudyDesc: 'Importer une ou plusieurs vidéos et chronométrer au clavier (A–Z).',
        live: 'Nouvelle étude — chrono sans vidéo',
        liveDesc: 'Crée une étude vierge et lance le chrono Gemba avec Gantt temps réel.',
        openFile: 'Ouvrir .json / .xlsx',
        openFileDesc: 'Reprendre une étude sauvegardée ou une matrice d’opérations.',
        demos: 'Démos industrielles',
        demoA: 'Démo A · E-Drive 800V',
        demoB: 'Démo B · Assemblage',
        demoC: 'Démo C · EV-Pack 400V',
        recent: 'Études locales récentes (navigateur)',
        noRecent: 'Aucune étude locale enregistrée.',
        folderTitle: 'Synchronisation dossier local (miroir facultatif)',
        folderReady: ui.autosave.folder ? `Dossier miroir actif : ${ui.autosave.folder}` : 'Votre étude est déjà enregistrée automatiquement dans ce navigateur. Optionnel : écrire aussi un miroir .ticktakt.json sur disque.',
        folderBtn: 'Choisir un dossier',
        opfsTitle: 'Autosave privé Firefox / navigateur (OPFS)',
        opfsDesc: ui.autosave.opfsActive
          ? `Miroir local actif (${ui.autosave.opfsCount} snapshot(s)). Backup téléchargé : ${backupMin > 0 ? `toutes les ${backupMin} min` : 'désactivé'}.`
          : `Stockage IndexedDB actif. Backup téléchargé : ${backupMin > 0 ? `toutes les ${backupMin} min` : 'désactivé'}.`,
        braveHint: 'Sous Brave, activez brave://flags/#file-system-access-api pour un vrai dossier.',
        storageBtn: 'Paramètres stockage',
        p1: '1. Mesure', p1d: 'Implantation, opérations, vidéo & chrono Live.',
        p2: '2. Analyse', p2d: 'Variations, Yamazumi, PERT, Gantt, VSM, SMED.',
        p3: '3. PDCA', p3d: 'Simulation isolée, ROI consolidé & SOP TWI.',
        shortcuts: 'Raccourcis Gemba essentiels',
        scAZ: 'Démarrer / arrêter une opération',
        scEnter: 'Enchaîner vers l’étape suivante',
        scSpace: 'Lecture / pause vidéo',
        scCmdK: 'Palette de commandes et navigation',
        scUndo: 'Annuler / rétablir',
        privacyTitle: 'Confidentialité client-side',
        privacyDesc: 'Aucune vidéo ni donnée atelier ne quitte votre poste. Le floutage des photos SOP est appliqué de façon irréversible dans le navigateur.',
        dontShow: 'Ne plus afficher au démarrage',
        continueBtn: 'Continuer',
        close: 'Fermer l’accueil',
      }
    : {
        subtitle: 'Lean time study & line balancing · 100% client-side',
        tabStart: '1. Get started',
        tabGuide: '2. Workflow & Shortcuts',
        newStudy: 'New video study',
        newStudyDesc: 'Load one or more videos and time operations with A–Z hotkeys.',
        live: 'New study — 0-video stopwatch',
        liveDesc: 'Create a blank study and capture on the shop floor with live Gantt.',
        openFile: 'Open .json / .xlsx',
        openFileDesc: 'Resume a saved study or import an operation matrix.',
        demos: 'Industrial demos',
        demoA: 'Demo A · E-Drive 800V',
        demoB: 'Demo B · Assembly Line',
        demoC: 'Demo C · EV-Pack 400V',
        recent: 'Recent local studies (browser)',
        noRecent: 'No local studies saved yet.',
        folderTitle: 'Local folder autosave (optional mirror)',
        folderReady: ui.autosave.folder ? `Active mirror folder: ${ui.autosave.folder}` : 'Your study is already auto-saved in this browser. Optional: also mirror .ticktakt.json to a disk folder.',
        folderBtn: 'Choose folder',
        opfsTitle: 'Private browser autosave (OPFS)',
        opfsDesc: ui.autosave.opfsActive
          ? `Local OPFS mirror active (${ui.autosave.opfsCount} snapshot(s)). Periodic download backup: ${backupMin > 0 ? `every ${backupMin} min` : 'off'}.`
          : `IndexedDB storage active. Periodic download backup: ${backupMin > 0 ? `every ${backupMin} min` : 'off'}.`,
        braveHint: 'On Brave, enable brave://flags/#file-system-access-api for direct disk folders.',
        storageBtn: 'Storage settings',
        p1: '1. Measure', p1d: 'Layout, operations, video & Live stopwatch.',
        p2: '2. Analyse', p2d: 'Variations, Yamazumi, PERT, Gantt, VSM, SMED.',
        p3: '3. PDCA', p3d: 'Isolated simulation, consolidated ROI & TWI SOP.',
        shortcuts: 'Essential Gemba shortcuts',
        scAZ: 'Start / stop an operation',
        scEnter: 'Chain to next step',
        scSpace: 'Play / pause video',
        scCmdK: 'Command palette & navigation',
        scUndo: 'Undo / redo',
        privacyTitle: 'Client-side privacy',
        privacyDesc: 'No video or shopfloor data ever leaves your device. SOP privacy blur is baked irreversibly inside the browser.',
        dontShow: 'Don’t show on startup',
        continueBtn: 'Continue',
        close: 'Close welcome dialog',
      };

  const recent = ui.projects.filter(p => !p.id.startsWith('demo-')).slice(0, 4);

  return (
    <dialog
      ref={dialogRef}
      id="welcome-dialog"
      className="welcome-dialog no-print"
      aria-labelledby="welcome-dialog-title"
      {...({ closedby: 'any' } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        if (open) onClose(dontShow);
      }}
    >
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            await store.importText(await f.text());
            onClose(dontShow);
          }
        }}
      />

      <div className="help-modal-head">
        <div className="help-modal-title-wrap">
          <BrandMark size={22} />
          <div className="col" style={{ gap: 1 }}>
            <h1 id="welcome-dialog-title" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, lineHeight: 1.2 }}>
              <BrandWordmark />
            </h1>
            <span className="small muted">{t.subtitle}</span>
          </div>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <div className="seg" role="group" aria-label="Language">
            <button type="button" className={lang === 'fr' ? 'on' : ''} onClick={() => store.setPrefs({ lang: 'fr' })}>FR</button>
            <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => store.setPrefs({ lang: 'en' })}>EN</button>
          </div>
          <button type="button" id="btn-welcome-dismiss" className="btn sm ghost" aria-label={t.close} onClick={() => onClose(dontShow)}>✕</button>
        </div>
      </div>

      <div className="help-tabs" role="tablist" aria-label={lang === 'fr' ? 'Sections de l’accueil' : 'Welcome sections'}>
        <button
          type="button"
          id="tab-welcome-start"
          role="tab"
          aria-selected={tab === 'start'}
          className={`help-tab ${tab === 'start' ? 'active' : ''}`}
          onClick={() => setTab('start')}
        >
          {t.tabStart}
        </button>
        <button
          type="button"
          id="tab-welcome-guide"
          role="tab"
          aria-selected={tab === 'guide'}
          className={`help-tab ${tab === 'guide' ? 'active' : ''}`}
          onClick={() => setTab('guide')}
        >
          {t.tabGuide}
        </button>
      </div>

      <div className="help-modal-body">
        {tab === 'start' ? (
          <div className="col" style={{ gap: 12 }}>
            <div className="welcome-grid">
              <button type="button" id="btn-welcome-new" className="welcome-action" onClick={() => finish(() => { void store.newProject('New Study'); })}>
                <span className="wa-head"><Icon name="video" size={14} /> {t.newStudy}</span>
                <span className="wa-desc">{t.newStudyDesc}</span>
              </button>
              <button type="button" id="btn-welcome-live" className="welcome-action" onClick={() => finish(() => { void store.newProject(lang === 'fr' ? 'Nouvelle étude (Live)' : 'New Study (Live)').then(() => store.startLiveStopwatch()); })}>
                <span className="wa-head"><Icon name="stopwatch" size={14} /> {t.live}</span>
                <span className="wa-desc">{t.liveDesc}</span>
              </button>
              <button type="button" id="btn-welcome-import" className="welcome-action" onClick={() => fileRef.current?.click()}>
                <span className="wa-head"><Icon name="folder" size={14} /> {t.openFile}</span>
                <span className="wa-desc">{t.openFileDesc}</span>
              </button>
              <div className="welcome-action" style={{ cursor: 'default' }}>
                <span className="wa-head"><Icon name="yamazumi" size={14} /> {t.demos}</span>
                <div className="row wrap" style={{ gap: 6, marginTop: 2 }}>
                  <button type="button" id="btn-welcome-demo-a" className="btn sm" onClick={() => finish(() => { void store.loadDemo('a').then(() => store.setView('overview')); })}>{t.demoA}</button>
                  <button type="button" id="btn-welcome-demo-b" className="btn sm" onClick={() => finish(() => { void store.loadDemoB(); })}>{t.demoB}</button>
                  <button type="button" id="btn-welcome-demo-c" className="btn sm" onClick={() => finish(() => { void store.loadDemoC(); })}>{t.demoC}</button>
                </div>
              </div>
            </div>

            <div className="welcome-action" id="welcome-multi-topology-gallery" style={{ cursor: 'default', gap: 6 }}>
              <div className="row wrap" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <span className="wa-head">
                  <Icon name="yamazumi" size={14} />{' '}
                  {lang === 'fr' ? 'Galerie Multi-Topologies — Gigafactory (5 Démos · 50+ ops)' : 'Multi-Topology Gallery — Gigafactory (5 Demos · 50+ ops)'}
                </span>
                <span className="badge info mono">15/15 Topologies</span>
              </div>
              <div className="col" style={{ gap: 4 }}>
                {GIGAFACTORY_DEMOS.map(d => (
                  <button
                    key={d.id}
                    type="button"
                    id={`btn-welcome-demo-${d.variant}`}
                    className="welcome-recent-row"
                    style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '6px 10px', minHeight: 34 }}
                    onClick={() => finish(() => { void store.loadDemo(d.variant); })}
                  >
                    <div className="col" style={{ gap: 1, textAlign: 'left', minWidth: 0 }}>
                      <span style={{ fontWeight: 600, fontSize: 12.5 }}>{lang === 'fr' ? d.titleFr : d.titleEn}</span>
                      <span className="small muted" style={{ fontSize: 11 }}>
                        <b>T0:</b> {lang === 'fr' ? d.t0SummaryFr : d.t0SummaryEn} → <b>Sim:</b> {lang === 'fr' ? d.simSummaryFr : d.simSummaryEn}
                      </span>
                    </div>
                    <span className="badge accent mono" style={{ flexShrink: 0 }}>T0 → Sim</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="col" style={{ gap: 5 }}>
              <span className="small muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>{t.recent}</span>
              <div className="welcome-recent-list">
                {recent.length ? recent.map(p => (
                  <button key={p.id} type="button" className="welcome-recent-row" onClick={() => finish(() => { void store.openProject(p.id); })}>
                    <span style={{ fontWeight: 600 }}>{p.name}</span>
                    <span className="small muted mono">{new Date(p.updatedAt).toLocaleDateString()}</span>
                  </button>
                )) : (
                  <div className="small muted" style={{ padding: '8px 10px' }}>{t.noRecent}</div>
                )}
              </div>
            </div>

            <div className="welcome-storage-box">
              <div className="col" style={{ gap: 2, minWidth: 0, flex: '1 1 260px' }}>
                <span className="row" style={{ gap: 6 }}>
                  <span className="dot" style={{ background: hasFolderApi ? (ui.autosave.folder ? 'var(--ok)' : 'var(--warn)') : 'var(--ok)' }} />
                  <b>{hasFolderApi ? t.folderTitle : t.opfsTitle}</b>
                </span>
                <span className="small muted">
                  {hasFolderApi ? t.folderReady : t.opfsDesc}
                  {!hasFolderApi && isBraveBrowser() ? ` ${t.braveHint}` : ''}
                </span>
              </div>
              {hasFolderApi ? (
                <button type="button" className="btn sm" onClick={() => void store.chooseAutosaveFolder()}>
                  <Icon name="folder" size={13} /> {t.folderBtn}
                </button>
              ) : (
                <button type="button" className="btn sm" onClick={() => finish(() => store.toast(t.storageBtn))}>
                  <Icon name="settings" size={13} /> {t.storageBtn}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="col" style={{ gap: 12 }}>
            <div className="welcome-pillars">
              <div className="welcome-pillar-card">
                <b><Icon name="video" size={13} /> {t.p1}</b>
                <div className="muted">{t.p1d}</div>
              </div>
              <div className="welcome-pillar-card">
                <b><Icon name="yamazumi" size={13} /> {t.p2}</b>
                <div className="muted">{t.p2d}</div>
              </div>
              <div className="welcome-pillar-card">
                <b><Icon name="pdca" size={13} /> {t.p3}</b>
                <div className="muted">{t.p3d}</div>
              </div>
            </div>

            <div className="col" style={{ gap: 6 }}>
              <span className="small muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>{t.shortcuts}</span>
              <table className="t" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
                <tbody>
                  <tr><td style={{ width: 130 }}><span className="kbd">A</span>–<span className="kbd">Z</span></td><td>{t.scAZ}</td></tr>
                  <tr><td><span className="kbd">Enter</span></td><td>{t.scEnter}</td></tr>
                  <tr><td><span className="kbd">Space</span></td><td>{t.scSpace}</td></tr>
                  <tr><td><span className="kbd">Ctrl+K</span></td><td>{t.scCmdK}</td></tr>
                  <tr><td><span className="kbd">Ctrl+Z</span> / <span className="kbd">Y</span></td><td>{t.scUndo}</td></tr>
                </tbody>
              </table>
            </div>

            <div className="welcome-storage-box">
              <div className="col" style={{ gap: 2 }}>
                <span className="row" style={{ gap: 6 }}><Icon name="shield" size={14} /> <b>{t.privacyTitle}</b></span>
                <span className="small muted">{t.privacyDesc}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="help-modal-foot">
        <label className="check small muted">
          <input type="checkbox" id="chk-welcome-dont-show" checked={dontShow} onChange={e => setDontShow(e.target.checked)} />
          <span>{t.dontShow}</span>
        </label>
        <button type="button" id="btn-welcome-continue" className="btn sm primary" onClick={() => onClose(dontShow)}>{t.continueBtn}</button>
      </div>
    </dialog>
  );
}
