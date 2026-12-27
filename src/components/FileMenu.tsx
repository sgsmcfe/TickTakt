import { useEffect, useRef, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { Icon } from './Icons';
import { downloadStudyWorkbook } from '../export/excelExport';
import { printReport } from '../export/imageExport';
import { tr } from '../utils/i18n';

export function FileMenu() {
  const { project, ui, store } = useStudy();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const matrixRef = useRef<HTMLInputElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const lang = ui.prefs.lang ?? 'en';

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
              const n = prompt(tr(lang, 'file.promptNew'), 'New Study');
              if (n !== null) void store.newProject(n);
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
              {ui.projects.some(p => p.id === project.id) ? null : <option value={project.id}>{project.name}</option>}
              {ui.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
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
              const n = prompt(tr(lang, 'file.promptDup'), `${project.name} (Copie)`);
              if (n !== null) void store.duplicateProject(n);
            }}
          >
            <span className="file-menu-ico"><Icon name="box" size={13} /></span>
            <span>{tr(lang, 'file.duplicate')}</span>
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
    </div>
  );
}
