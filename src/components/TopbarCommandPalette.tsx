import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudy } from '../state/StudyContext';
import { VIEW_LABELS, viewPillar, type ViewId } from '../state/StudyStore';
import { downloadStudyWorkbook } from '../export/excelExport';
import { downloadProjectJson } from '../storage/persistence';
import { sortedOps } from '../state/actions';
import { printReport } from '../export/imageExport';
import { useNativeDialog } from './common';
import { Icon } from './Icons';
import { tr } from '../utils/i18n';

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  keywords: string;
  run: () => void;
}

const ALL_VIEWS: ViewId[] = [
  'ops_setup', 'layout', 'phase1',
  'settings', 'overview', 'variations', 'gantt', 'pert', 'yamazumi', 'studio', 'smed', 'spaghetti', 'vsm', 'capacity',
  'pdca', 'sop', 'compare',
];

const VIEW_KEYWORDS: Record<ViewId, string> = {
  ops_setup: 'operations line setup postes operateurs gammes import matrix template',
  layout: 'shopfloor layout implantation atelier plan zones postes spaghetti',
  phase1: 'time study video live stopwatch chrono timeline capture prises temps',
  settings: 'methodology methodologie lrt student takt costing regles formules',
  overview: 'overview synthese executive kpi tableau bord',
  variations: 'variations mudas pareto gaspillages ecarts outliers smed',
  gantt: 'gantt swct timeline enchainement operateurs',
  pert: 'pert cpm chemin critique precedence reseau',
  yamazumi: 'yamazumi equilibrage balancing takt postes rpw shojinka mixed model variant variants variantes mixte',
  studio: 'studio scenarios flux topology topologie or and split twin jumelles conwip bi-face presets oracles',
  smed: 'smed changement serie setup epei interne externe',
  spaghetti: 'spaghetti flux deplacements distance operateurs',
  vsm: 'vsm mini-vsm flux valeur wip lead time little',
  capacity: 'capacity capacite takt cadence production volume',
  sop: 'sop standard work twi fiche poste ergonomie reba rula',
  pdca: 'pdca kaizen roi actions capex economie',
  compare: 'compare diff baseline t0 t1 simulation json ecart',
};

export function TopbarCommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useNativeDialog(open, onClose);

  useEffect(() => {
    if (open) {
      setQuery('');
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    if (!open) return [];
    const stMap = new Map(project.stations.map(s => [s.id, s.name]));
    const opMap = new Map(project.operators.map(o => [o.id, o.name]));
    const locMap = new Map(project.locations.map(l => [l.id, l.name]));
    const opsById = new Map(project.operations.map(o => [o.id, o]));
    const mudaMap = new Map(project.mudaTags.map(m => [m.id, m.name]));

    const viewItems: PaletteItem[] = ALL_VIEWS.map(v => {
      const pk = viewPillar(v);
      const p = pk === 'mesure' ? tr(lang, 'pillar.mesure') : pk === 'analyse' ? tr(lang, 'pillar.analyse') : tr(lang, 'pillar.pdca');
      return {
        id: `view:${v}`,
        group: lang === 'fr' ? 'Onglets' : 'Tabs',
        label: VIEW_LABELS[v],
        hint: p,
        keywords: `${VIEW_LABELS[v]} ${v} ${p} ${VIEW_KEYWORDS[v]}`.toLowerCase(),
        run: () => { store.setView(v); onClose(); },
      };
    });

    const sim = project.kaizen.active;
    const isDark = ui.prefs.theme === 'dark';
    const isFr = (ui.prefs.lang ?? 'en') === 'fr';
    const actionItems: PaletteItem[] = [
      {
        id: 'act:live',
        group: 'Actions',
        label: isFr ? 'Démarrer Chrono Live (sans vidéo)' : 'Start Live Stopwatch (0-video)',
        hint: 'Live',
        keywords: 'live stopwatch chrono timer chronometre',
        run: () => { store.startLiveStopwatch(); onClose(); },
      },
      {
        id: 'act:sim',
        group: 'Actions',
        label: sim ? (isFr ? 'Revenir en mode Mesuré' : 'Return to Measured mode') : (isFr ? 'Activer le mode Simulation' : 'Enable Simulation mode'),
        hint: sim ? (isFr ? 'Mesuré' : 'Measured') : 'Simulation',
        keywords: 'simulation measured kaizen mode',
        run: () => { store.setSimulationMode(!sim); if (viewPillar(ui.view) === 'mesure') store.setView('overview'); onClose(); },
      },
      {
        id: 'act:xlsx',
        group: 'Actions',
        label: isFr ? 'Exporter le classeur Excel (.xlsx)' : 'Export Excel workbook (.xlsx)',
        hint: 'Export',
        keywords: 'export excel xlsx workbook download',
        run: () => { downloadStudyWorkbook(project); onClose(); },
      },
      {
        id: 'act:json',
        group: 'Actions',
        label: isFr ? 'Télécharger sauvegarde (.ticktakt.json)' : 'Download backup (.ticktakt.json)',
        hint: 'Backup',
        keywords: 'export json backup save download sauvegarde ticktakt',
        run: () => { downloadProjectJson(project); onClose(); },
      },
      {
        id: 'act:print',
        group: 'Actions',
        label: isFr ? 'Imprimer / Exporter PDF A3' : 'Print / Export PDF A3',
        hint: isFr ? 'Imprimer' : 'Print',
        keywords: 'print pdf a3 imprimer rapport report',
        run: () => { onClose(); setTimeout(printReport, 60); },
      },
      {
        id: 'act:theme',
        group: 'Actions',
        label: isDark ? (isFr ? 'Passer en thème Clair' : 'Switch to Light theme') : (isFr ? 'Passer en thème Sombre' : 'Switch to Dark theme'),
        hint: isDark ? (isFr ? 'Clair' : 'Light') : (isFr ? 'Sombre' : 'Dark'),
        keywords: 'theme dark light sombre clair mode',
        run: () => { store.setPrefs({ theme: isDark ? 'light' : 'dark' }); onClose(); },
      },
      {
        id: 'act:undo',
        group: 'Actions',
        label: 'Annuler la dernière action (Undo)',
        hint: 'Ctrl+Z',
        keywords: 'undo annuler retour arriere',
        run: () => { if (ui.canUndo) store.undo(); onClose(); },
      },
      {
        id: 'act:redo',
        group: 'Actions',
        label: 'Rétablir la dernière action (Redo)',
        hint: 'Ctrl+Y',
        keywords: 'redo retablir refaire',
        run: () => { if (ui.canRedo) store.redo(); onClose(); },
      },
    ];

    const studyItems: PaletteItem[] = ui.projects
      .filter(p => p.id !== project.id)
      .map(p => ({
        id: `study:${p.id}`,
        group: 'Études',
        label: p.name,
        hint: 'Ouvrir',
        keywords: `study etude project ${p.name}`.toLowerCase(),
        run: () => { void store.openProject(p.id); onClose(); },
      }));

    const opItems: PaletteItem[] = sortedOps(project).map(o => {
      const st = o.defaultStationId ? (stMap.get(o.defaultStationId) ?? '') : '';
      const oper = o.defaultOperatorId ? (opMap.get(o.defaultOperatorId) ?? '') : '';
      const loc = o.defaultLocationId ? (locMap.get(o.defaultLocationId) ?? '') : '';
      return {
        id: `op:${o.id}`,
        group: 'Opérations',
        label: `${o.code ? `${o.code} · ` : ''}${o.name}`,
        hint: [o.category, st].filter(Boolean).join(' · '),
        keywords: `operation op ${o.code ?? ''} ${o.name} ${o.category} ${st} ${oper} ${loc} ${o.kaizenNote} ${o.mostCode ?? ''}`.toLowerCase(),
        run: () => { store.setUiFlag({ editingOpId: o.id }); onClose(); },
      };
    });

    const stationItems: PaletteItem[] = project.stations.map(s => ({
      id: `station:${s.id}`,
      group: 'Postes',
      label: `${s.code ? `${s.code} · ` : ''}${s.name}`,
      hint: (s.sharedOperatorIds?.length ?? 0) >= 2 ? 'Partagé' : 'Poste',
      keywords: `station poste ${s.code} ${s.name}`.toLowerCase(),
      run: () => { store.setView('ops_setup'); onClose(); },
    }));

    const operatorItems: PaletteItem[] = project.operators.map(op => ({
      id: `operator:${op.id}`,
      group: 'Opérateurs',
      label: `${op.code ? `${op.code} · ` : ''}${op.name}`,
      hint: op.role === 'support' ? 'Water Spider' : 'Ligne',
      keywords: `operateur operator ${op.code} ${op.name} ${op.role}`.toLowerCase(),
      run: () => { store.setView('ops_setup'); onClose(); },
    }));

    const locationItems: PaletteItem[] = project.locations.map(l => ({
      id: `location:${l.id}`,
      group: 'Zones',
      label: `${l.code ? `${l.code} · ` : ''}${l.name}`,
      hint: l.kind,
      keywords: `location zone lieu ${l.code} ${l.name} ${l.kind}`.toLowerCase(),
      run: () => { store.setView('layout'); onClose(); },
    }));

    const mudaItems: PaletteItem[] = project.mudaTags.map(m => ({
      id: `muda:${m.id}`,
      group: 'Mudas',
      label: m.name,
      hint: 'Pareto',
      keywords: `muda gaspillage waste ${m.name}`.toLowerCase(),
      run: () => { store.setView('variations'); onClose(); },
    }));

    const pdcaItems: PaletteItem[] = (project.kaizen.pdca ?? []).map(a => ({
      id: `pdca:${a.id}`,
      group: 'PDCA',
      label: a.title,
      hint: `${a.phase.toUpperCase()}${a.owner ? ` · ${a.owner}` : ''}`,
      keywords: `pdca kaizen action ${a.title} ${a.phase} ${a.owner} ${a.note}`.toLowerCase(),
      run: () => { store.setView('pdca'); onClose(); },
    }));

    const videoItems: PaletteItem[] = project.videos
      .filter(v => !v.isLiveStopwatch)
      .map(v => ({
        id: `video:${v.id}`,
        group: 'Vidéos',
        label: v.name,
        hint: 'Vidéo',
        keywords: `video media film ${v.name}`.toLowerCase(),
        run: () => { store.setActive({ activeVideoId: v.id }); store.setView('phase1'); onClose(); },
      }));

    const bufferItems: PaletteItem[] = project.buffers.map(b => ({
      id: `buffer:${b.id}`,
      group: 'WIP',
      label: b.name,
      hint: `WIP ${b.wipAvg}`,
      keywords: `buffer wip stock encours vsm ${b.name} ${b.note}`.toLowerCase(),
      run: () => { store.setView('vsm'); onClose(); },
    }));

    const obsItems: PaletteItem[] = project.observations
      .filter(o => (o.kaizenNote ?? '').trim() || (o.mudaTagIds ?? []).length > 0 || o.takeCode)
      .slice(0, 80)
      .map(o => {
        const opName = opsById.get(o.operationId)?.name ?? 'Opération';
        const mudas = (o.mudaTagIds ?? []).map(id => mudaMap.get(id) ?? '').filter(Boolean).join(', ');
        const notes = [o.kaizenNote ?? '', ...Object.values(o.mudaNotes ?? {})].filter(Boolean).join(' · ');
        return {
          id: `obs:${o.id}`,
          group: 'Mesures',
          label: `${o.takeCode ? `${o.takeCode} · ` : ''}${opName}${notes ? ` — ${notes}` : ''}`,
          hint: mudas || `${(o.endSec - o.startSec).toFixed(1)}s`,
          keywords: `observation mesure prise ${o.takeCode ?? ''} ${opName} ${mudas} ${notes}`.toLowerCase(),
          run: () => {
            if (o.videoId) store.setActive({ activeVideoId: o.videoId });
            store.setView('phase1');
            store.media.seek(o.startSec);
            onClose();
          },
        };
      });

    return [
      ...viewItems,
      ...actionItems,
      ...opItems,
      ...pdcaItems,
      ...stationItems,
      ...operatorItems,
      ...locationItems,
      ...mudaItems,
      ...videoItems,
      ...bufferItems,
      ...studyItems,
      ...obsItems,
    ];
  }, [open, project, ui.projects, ui.view, ui.prefs.theme, ui.canUndo, ui.canRedo, store, onClose]);

  const filtered = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return items.slice(0, 24);
    return items.filter(it => terms.every(t => it.keywords.includes(t))).slice(0, 30);
  }, [items, query]);

  if (!open) return null;

  return (
    <dialog ref={dialogRef} className="tt-dialog" id="command-palette" aria-label="Search TickTakt">
      <div className="card col" style={{ width: 'min(640px, 94vw)', maxHeight: '74vh', padding: 12, gap: 8, border: 0 }}>
        <div className="row" style={{ gap: 8 }}>
          <Icon name="search" size={15} />
          <input
            ref={inputRef}
            id="command-palette-input"
            className="grow"
            type="text"
            placeholder={lang === 'fr' ? 'Rechercher onglets, opérations, postes, opérateurs, mudas, PDCA, mesures, vidéos…' : 'Search tabs, operations, stations, operators, mudas, PDCA, takes, videos…'}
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
            <p className="muted small" style={{ padding: 8 }}>{lang === 'fr' ? `Aucun résultat pour « ${query} »` : `No results for "${query}"`}</p>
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
    </dialog>
  );
}
