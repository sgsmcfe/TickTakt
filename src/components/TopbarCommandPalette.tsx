import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { VIEW_LABELS, viewPillar, type ViewId } from '../state/StudyStore';
import { downloadStudyWorkbook } from '../export/excelExport';
import { downloadProjectJson } from '../storage/persistence';
import { sortedOps } from '../state/actions';
import { Icon } from './Icons';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords: string;
  run: () => void;
}

const ALL_VIEWS: ViewId[] = [
  'ops_setup', 'phase1', 'layout', 'settings',
  'overview', 'variations', 'gantt', 'pert', 'yamazumi', 'smed', 'spaghetti', 'vsm', 'capacity', 'sop',
  'pdca', 'exports',
];

const PILLAR_TAG: Record<string, string> = {
  mesure: '1. Mesure',
  analyse: '2. Analyse',
  pdca: '3. PDCA',
};

export function TopbarCommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { project, ui, store } = useStudy();
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const viewItems: PaletteItem[] = ALL_VIEWS.map(v => {
      const p = PILLAR_TAG[viewPillar(v)] ?? '';
      return {
        id: `view:${v}`,
        group: 'Onglets',
        label: VIEW_LABELS[v],
        hint: p,
        keywords: `${VIEW_LABELS[v]} ${v} ${p}`.toLowerCase(),
        run: () => { store.setView(v); onClose(); },
      };
    });

    const sim = project.kaizen.active;
    const actionItems: PaletteItem[] = [
      {
        id: 'act:live',
        group: 'Actions',
        label: 'Démarrer Live Stopwatch (chronomètre sans vidéo)',
        hint: 'Live',
        keywords: 'live stopwatch chrono timer',
        run: () => { store.startLiveStopwatch(); onClose(); },
      },
      {
        id: 'act:sim',
        group: 'Actions',
        label: sim ? 'Revenir en mode Mesuré' : 'Activer le mode Simulation Kaizen',
        hint: sim ? 'Measured' : 'Simulation',
        keywords: 'simulation measured kaizen mode',
        run: () => { store.setSimulationMode(!sim); if (viewPillar(ui.view) === 'mesure') store.setView('overview'); onClose(); },
      },
      {
        id: 'act:xlsx',
        group: 'Actions',
        label: 'Exporter le classeur Excel (.xlsx)',
        hint: 'Export',
        keywords: 'export excel xlsx workbook download',
        run: () => { downloadStudyWorkbook(project); onClose(); },
      },
      {
        id: 'act:json',
        group: 'Actions',
        label: 'Télécharger sauvegarde JSON (.timestudy.json)',
        hint: 'Backup',
        keywords: 'export json backup save download',
        run: () => { downloadProjectJson(project); onClose(); },
      },
    ];

    const studyItems: PaletteItem[] = ui.projects
      .filter(p => p.id !== project.id)
      .map(p => ({
        id: `study:${p.id}`,
        group: 'Études enregistrées',
        label: p.name,
        hint: 'Ouvrir',
        keywords: `study etude project ${p.name}`.toLowerCase(),
        run: () => { void store.openProject(p.id); onClose(); },
      }));

    const opItems: PaletteItem[] = sortedOps(project).map(o => ({
      id: `op:${o.id}`,
      group: 'Opérations',
      label: `${o.code ? `${o.code} · ` : ''}${o.name}`,
      hint: o.category,
      keywords: `operation op ${o.code ?? ''} ${o.name} ${o.category}`.toLowerCase(),
      run: () => { store.setUiFlag({ editingOpId: o.id }); onClose(); },
    }));

    return [...viewItems, ...actionItems, ...studyItems, ...opItems];
  }, [project, ui.projects, ui.view, store, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 22);
    return items.filter(it => it.keywords.includes(q)).slice(0, 22);
  }, [items, query]);

  if (!open) return null;

  return (
    <div className="jump-backdrop" id="command-palette" role="dialog" aria-label="Aller à…" onClick={onClose}>
      <div className="card col" style={{ width: 'min(540px, 92vw)', maxHeight: '72vh', padding: 12, gap: 8 }} onClick={e => e.stopPropagation()}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="search" size={15} />
          <input
            ref={inputRef}
            id="command-palette-input"
            className="grow"
            type="text"
            placeholder="Aller à un onglet, une opération, une étude ou une action…"
            value={query}
            onChange={e => { setQuery(e.target.value); setIdx(0); }}
            onKeyDown={e => {
              if (e.key === 'Escape') { e.preventDefault(); onClose(); }
              else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(i => Math.min(Math.max(0, filtered.length - 1), i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(i => Math.max(0, i - 1)); }
              else if (e.key === 'Enter' && filtered[idx]) { e.preventDefault(); filtered[idx]!.run(); }
            }}
          />
          <span className="kbd">Esc</span>
        </div>
        <div className="col" style={{ overflow: 'auto', gap: 3 }}>
          {filtered.length === 0 ? (
            <p className="muted small" style={{ padding: 8 }}>Aucun résultat pour « {query} »</p>
          ) : filtered.map((it, i) => (
            <button
              key={it.id}
              type="button"
              data-cmd-item={it.id}
              className={`btn sm ${i === idx ? 'primary' : 'ghost'}`}
              style={{ justifyContent: 'space-between', textAlign: 'left' }}
              onClick={() => it.run()}
            >
              <span className="row" style={{ gap: 8, minWidth: 0 }}>
                <span className="badge" style={{ fontSize: 10 }}>{it.group}</span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.label}</span>
              </span>
              {it.hint ? <span className="small muted">{it.hint}</span> : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
