import { useEffect, useRef, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { Check, useNativeDialog } from './common';
import { Icon } from './Icons';
import { downloadStudyWorkbook } from '../export/excelExport';
import { printReport } from '../export/imageExport';
import { tr } from '../utils/i18n';
import { GIGAFACTORY_DEMOS } from '../data/demoProject';

export function FileMenu() {
  const { project, ui, store } = useStudy();
  const [open, setOpen] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState('');
  const [keepOps, setKeepOps] = useState(true);
  const [keepResources, setKeepResources] = useState(true);
  const [keepLayout, setKeepLayout] = useState(true);
  const [keepSopErgo, setKeepSopErgo] = useState(true);
  const [keepPdca, setKeepPdca] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const matrixRef = useRef<HTMLInputElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const lang = ui.prefs.lang ?? 'en';
  const tplDialogRef = useNativeDialog(tplOpen, () => setTplOpen(false));
  const [nameDialogMode, setNameDialogMode] = useState<'new' | 'dup' | null>(null);
  const [nameDialogVal, setNameDialogVal] = useState('');
  const nameDialogRef = useNativeDialog(nameDialogMode !== null, () => setNameDialogMode(null));

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      setTimeout(() => {
        const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
        first?.focus();
      }, 0);
    } else if (wasOpen.current) {
      wasOpen.current = false;
      btnRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={menuRef} style={{ position: 'relative' }}>
      <button
        ref={btnRef}
        type="button"
        id="btn-topbar-file"
        className={`btn sm ${open ? 'primary' : ''}`}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(o => !o)}
      >
        <Icon name="folder" size={13} /> {tr(lang, 'topbar.file')} ▾
      </button>

      {/* Keep hidden file inputs mounted so tests & file pickers always find them */}
      <input
        ref={importRef}
        type="file"
        accept=".json,application/json"
        hidden
        data-testid="input-import-json"
        onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            await store.importText(await f.text());
            setOpen(false);
          }
        }}
      />
      <input
        ref={matrixRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        hidden
        data-testid="input-file-import-matrix"
        onChange={async e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            const data = f.name.toLowerCase().endsWith('.csv') ? await f.text() : await f.arrayBuffer();
            if (store.importMatrix(data, { label: f.name.replace(/\.[^.]+$/, '') })) {
              store.setView('ops_setup');
            }
            setOpen(false);
          }
        }}
      />

      {open ? (
        <div
          id="topbar-file-menu"
          role="menu"
          className="card col file-menu-popover"
        >
          <button
            type="button"
            role="menuitem"
            id="btn-menu-welcome"
            className="btn sm ghost file-menu-item"
            onClick={() => {
              setOpen(false);
              store.openWelcome();
            }}
          >
            <span className="file-menu-ico"><Icon name="overview" size={13} /></span>
            <span>{lang === 'fr' ? 'Accueil…' : 'Welcome…'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-new-project"
            className="btn sm ghost file-menu-item"
            onClick={() => {
              setOpen(false);
              setNameDialogVal(lang === 'fr' ? 'Nouvelle étude' : 'New Study');
              setNameDialogMode('new');
            }}
          >
            <span className="file-menu-ico"><Icon name="edit" size={13} /></span>
            <span>{tr(lang, 'file.new')}</span>
          </button>

          <div className="file-menu-section">
            <label className="small muted" htmlFor="sel-project" style={{ display: 'block', marginBottom: 4 }}>
              {tr(lang, 'file.openLocal')}
            </label>
            <select
              id="sel-project"
              aria-label="Project"
              style={{ width: '100%' }}
              value={project.id}
              onChange={e => {
                void store.openProject(e.target.value);
                setOpen(false);
              }}
            >
              {ui.projects.some(p => p.id === project.id) ? null : <option value={project.id}>{project.id.startsWith('demo-') ? `[DEMO] ${project.name}` : project.name}</option>}
              {ui.projects.filter(p => !p.id.startsWith('demo-')).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              {ui.projects.some(p => p.id.startsWith('demo-')) ? (
                <optgroup label={lang === 'fr' ? 'Démos' : 'Demos'}>
                  {ui.projects.filter(p => p.id.startsWith('demo-')).map(p => <option key={p.id} value={p.id}>[DEMO] {p.name}</option>)}
                </optgroup>
              ) : null}
            </select>
          </div>

          <button
            type="button"
            role="menuitem"
            id="btn-open-file"
            className="btn sm ghost file-menu-item"
            onClick={() => importRef.current?.click()}
          >
            <span className="file-menu-ico"><Icon name="folder" size={13} /></span>
            <span>{tr(lang, 'file.openFile')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-duplicate-project"
            className="btn sm ghost file-menu-item"
            onClick={() => {
              setOpen(false);
              setNameDialogVal(`${project.name} (${lang === 'fr' ? 'Copie' : 'Copy'})`);
              setNameDialogMode('dup');
            }}
          >
            <span className="file-menu-ico"><Icon name="box" size={13} /></span>
            <span>{tr(lang, 'file.duplicate')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-duplicate-template"
            className="btn sm ghost file-menu-item"
            onClick={() => {
              setOpen(false);
              setTplName(`${project.name} — ${lang === 'fr' ? 'Ligne 2' : 'Line 2'}`);
              setKeepOps(true);
              setKeepResources(true);
              setKeepLayout(true);
              setKeepSopErgo(true);
              setKeepPdca(false);
              setTplOpen(true);
            }}
          >
            <span className="file-menu-ico"><Icon name="yamazumi" size={13} /></span>
            <span>{tr(lang, 'file.duplicateTemplate')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-save-as-json"
            className="btn sm ghost file-menu-item"
            onClick={() => {
              setOpen(false);
              void store.saveProjectAs();
            }}
          >
            <span className="file-menu-ico"><Icon name="download" size={13} /></span>
            <span>{tr(lang, 'file.saveAs')}</span>
          </button>

          <div className="file-menu-divider" />

          <button
            type="button"
            role="menuitem"
            id="btn-import-matrix"
            className="btn sm ghost file-menu-item"
            onClick={() => matrixRef.current?.click()}
          >
            <span className="file-menu-ico"><Icon name="table" size={13} /></span>
            <span>{tr(lang, 'file.importMatrix')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-file-export-xlsx"
            className="btn sm ghost file-menu-item"
            onClick={() => {
              try {
                downloadStudyWorkbook(project);
                store.toast('Excel workbook downloaded');
              } catch (e) {
                store.toast(`Export failed: ${String(e)}`);
              }
              setOpen(false);
            }}
          >
            <span className="file-menu-ico"><Icon name="exports" size={13} /></span>
            <span>{tr(lang, 'file.exportXlsx')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-file-export-print"
            className="btn sm ghost file-menu-item"
            onClick={() => {
              setOpen(false);
              setTimeout(printReport, 60);
            }}
          >
            <span className="file-menu-ico"><Icon name="printer" size={13} /></span>
            <span>{tr(lang, 'file.exportPrint')}</span>
          </button>

          <div className="file-menu-divider" />
          <div className="small muted" style={{ padding: '2px 8px' }}>{tr(lang, 'file.demos')}</div>

          <button
            type="button"
            role="menuitem"
            id="btn-load-demo-a"
            className="btn sm ghost file-menu-item"
            title="Load Demo A — E-Drive 800V Assembly Cell (all 16 modules, 6 variants, 24 SMED steps, 17 PDCA)"
            onClick={() => {
              void store.loadDemo('a');
              setOpen(false);
            }}
          >
            <span className="file-menu-ico"><Icon name="yamazumi" size={13} /></span>
            <span>{tr(lang, 'file.demoA')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-load-demo-b"
            className="btn sm ghost file-menu-item"
            title="Load Demo B — Assembly Line (15 cycles)"
            onClick={() => {
              void store.loadDemo('b');
              setOpen(false);
            }}
          >
            <span className="file-menu-ico"><Icon name="overview" size={13} /></span>
            <span>{tr(lang, 'file.demoB')}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            id="btn-load-demo-c"
            className="btn sm ghost file-menu-item"
            title="Load Demo C — EV-Pack Module 400V"
            onClick={() => {
              void store.loadDemo('c');
              setOpen(false);
            }}
          >
            <span className="file-menu-ico"><Icon name="bolt" size={13} /></span>
            <span>{tr(lang, 'file.demoC')}</span>
          </button>

          <div className="file-menu-divider" />
          <div className="small muted" style={{ padding: '2px 8px' }}>{tr(lang, 'file.demosGallery')}</div>

          {GIGAFACTORY_DEMOS.map(d => (
            <button
              key={d.id}
              type="button"
              role="menuitem"
              id={`btn-load-demo-${d.variant}`}
              className="btn sm ghost file-menu-item"
              title={`${lang === 'fr' ? d.titleFr : d.titleEn} — T0: ${lang === 'fr' ? d.t0SummaryFr : d.t0SummaryEn} → Sim: ${lang === 'fr' ? d.simSummaryFr : d.simSummaryEn}`}
              onClick={() => {
                void store.loadDemo(d.variant);
                setOpen(false);
              }}
            >
              <span className="file-menu-ico"><Icon name="yamazumi" size={13} /></span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {tr(lang, `file.demo${d.variant.toUpperCase()}` as 'file.demoD')}
              </span>
              <span className="badge accent mono" style={{ fontSize: 9.5, padding: '1px 5px', flexShrink: 0 }}>T0→Sim</span>
            </button>
          ))}

          <div className="file-menu-divider" />

          <button
            type="button"
            role="menuitem"
            id="btn-delete-project"
            className="btn sm danger file-menu-item"
            onClick={() => {
              const needConfirm = ui.prefs.confirmBeforeDelete !== false;
              if (!needConfirm || confirm(tr(lang, 'file.confirmDel', { name: project.name }))) {
                void store.deleteProject(project.id);
                setOpen(false);
              }
            }}
          >
            <span className="file-menu-ico"><Icon name="trash" size={13} /></span>
            <span>{tr(lang, 'file.delete')}</span>
          </button>
        </div>
      ) : null}

      <dialog ref={tplDialogRef} id="dlg-duplicate-template" aria-label={tr(lang, 'file.duplicateTemplate')} style={{ maxWidth: 440, width: '92vw', padding: 16, borderRadius: 'var(--radius)', border: '1px solid var(--border-strong)', background: 'var(--panel)', color: 'var(--text)' }}>
        <div className="col" style={{ gap: 12 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>{tr(lang, 'file.duplicateTemplate')}</h3>
            <button type="button" className="btn sm ghost" aria-label="Close" onClick={() => setTplOpen(false)}>✕</button>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            {lang === 'fr'
              ? 'Crée une nouvelle étude avec 0 chrono et 0 vidéo pour démarrer une ligne sœur.'
              : 'Creates a clean sister-line study with 0 observations and 0 videos.'}
          </p>
          <label className="field">
            {lang === 'fr' ? 'Nom de la nouvelle étude' : 'New study name'}
            <input id="in-template-name" type="text" aria-label="New study name" value={tplName} onChange={e => setTplName(e.target.value)} />
          </label>
          <div className="col" style={{ gap: 6, padding: '8px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--panel-2)', border: '1px solid var(--border)' }}>
            <span className="small muted"><b>{lang === 'fr' ? 'Blocs à conserver :' : 'Blocks to keep:'}</b></span>
            <Check id="chk-tpl-ops" checked={keepOps} onChange={setKeepOps} label={lang === 'fr' ? 'Opérations, variantes & buffers' : 'Operations, variants & buffers'} />
            <Check id="chk-tpl-res" checked={keepResources} onChange={setKeepResources} label={lang === 'fr' ? 'Stations, Opérateurs & Zones' : 'Stations, Operators & Locations'} />
            <Check id="chk-tpl-layout" checked={keepLayout} onChange={setKeepLayout} label={lang === 'fr' ? 'Implantation Shopfloor' : 'Shopfloor Layout'} />
            <Check id="chk-tpl-sop" checked={keepSopErgo} onChange={setKeepSopErgo} label={lang === 'fr' ? 'SOP & Ergonomie' : 'SOP & Ergonomics'} />
            <Check id="chk-tpl-pdca" checked={keepPdca} onChange={setKeepPdca} label={lang === 'fr' ? 'Actions PDCA (modèle Yokoten, désactivées)' : 'PDCA Actions (Yokoten template, disabled)'} />
          </div>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn sm" onClick={() => setTplOpen(false)}>
              {lang === 'fr' ? 'Annuler' : 'Cancel'}
            </button>
            <button
              type="button"
              id="btn-confirm-duplicate-template"
              className="btn sm primary"
              onClick={() => {
                setTplOpen(false);
                void store.duplicateAsTemplate(tplName, { keepOps, keepResources, keepLayout, keepSopErgo, keepPdca });
              }}
            >
              {lang === 'fr' ? 'Créer le modèle' : 'Create template'}
            </button>
          </div>
        </div>
      </dialog>
      <dialog ref={nameDialogRef} id="study-name-dialog" aria-label={nameDialogMode === 'dup' ? tr(lang, 'file.duplicate') : tr(lang, 'file.new')} style={{ maxWidth: 400, width: '92vw', padding: 16, borderRadius: 'var(--radius)', border: '1px solid var(--border-strong)', background: 'var(--panel)', color: 'var(--text)' }}>
        <form
          className="col"
          style={{ gap: 12 }}
          onSubmit={e => {
            e.preventDefault();
            const mode = nameDialogMode;
            const trimmed = nameDialogVal.trim();
            setNameDialogMode(null);
            if (!trimmed) return;
            if (mode === 'dup') void store.duplicateProject(trimmed);
            else if (mode === 'new') void store.newProject(trimmed);
          }}
        >
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>{nameDialogMode === 'dup' ? tr(lang, 'file.duplicate') : tr(lang, 'file.new')}</h3>
            <button type="button" className="btn sm ghost" aria-label={lang === 'fr' ? 'Fermer' : 'Close'} onClick={() => setNameDialogMode(null)}>✕</button>
          </div>
          <label className="field">
            {nameDialogMode === 'dup' ? tr(lang, 'file.promptDup') : tr(lang, 'file.promptNew')}
            <input
              id="in-study-name-dialog"
              type="text"
              autoFocus
              aria-label={lang === 'fr' ? 'Nom de l’étude' : 'Study name'}
              value={nameDialogVal}
              onChange={e => setNameDialogVal(e.target.value)}
            />
          </label>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" id="btn-cancel-study-name" className="btn sm" onClick={() => setNameDialogMode(null)}>
              {lang === 'fr' ? 'Annuler' : 'Cancel'}
            </button>
            <button type="submit" id="btn-confirm-study-name" className="btn sm primary">
              {lang === 'fr' ? 'Valider' : 'Confirm'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
