import { Fragment, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { createPortal } from 'react-dom';
import { useMedia, useStudy } from '../../state/StudyContext';
import { captureOps, isSmedOp, opHotkeyLetter, sortedOps, touch, type LoopScope, type OpFilterCategory, type OpFilterState } from '../../state/actions';
import { CAT_COLOR, Check } from '../common';
import { Icon } from '../Icons';
import { FloatingPopup, useDetachedWindow } from '../FloatingPopup';
import { CaptureControlsInline } from './QuickCaptureBar';
import { timecode } from '../../engine/timeFormat';
import { tr } from '../../utils/i18n';
import type { Observation } from '../../types/domain';

function readableFg(color: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  let r = 0, g = 0, b = 0;
  if (m) { const n = parseInt(m[1]!, 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
  else { const p = color.match(/\d+/g); if (!p || p.length < 3) return '#ffffff'; [r, g, b] = p.slice(0, 3).map(Number) as [number, number, number]; }
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? '#ffffff' : '#0b0b0b';
}
const DEFAULT_LABEL_W = 260; const ROW_H = 40; const LANE_PAD = 4;

interface Lane {
  key: string;
  label: string;
  color: string;
  opId?: string;
  obs: (Observation & { row: number })[];
  totalStudyObs: number;
  videoPieces: number;
  totalStudyPieces: number;
  rows: number;
}

function packLane(obs: Observation[]): { items: (Observation & { row: number })[]; rows: number } {
  const ends: number[] = []; const items: (Observation & { row: number })[] = [];
  for (const o of [...obs].sort((a, b) => a.startSec - b.startSec)) {
    let r = ends.findIndex(e => e <= o.startSec + 1e-9);
    if (r < 0) { r = ends.length; ends.push(o.endSec); } else ends[r] = o.endSec;
    items.push({ ...o, row: r });
  }
  return { items, rows: Math.max(1, ends.length) };
}

function InlineQuickAdd({ id, placeholder, title, onAdd }: { id: string; placeholder: string; title: string; onAdd: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState('');
  if (!open) return <button type="button" className="chip" id={id} title={title} data-tip={title} onClick={() => setOpen(true)}>＋</button>;
  const commit = () => { if (val.trim()) onAdd(val.trim()); setVal(''); setOpen(false); };
  return (
    <input type="text" autoFocus id={`${id}-input`} value={val} placeholder={placeholder} style={{ width: 110, padding: '2px 6px', fontSize: 10 }}
      onChange={e => setVal(e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') { setVal(''); setOpen(false); } }}
      onBlur={() => { if (val.trim()) commit(); else setOpen(false); }} />
  );
}

function QuickManualTakeButton() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'fr';
  const [open, setOpen] = useState(false);
  const [opId, setOpId] = useState('');
  const [durStr, setDurStr] = useState('5');
  const wrapRef = useRef<HTMLDivElement>(null);
  const ops = useMemo(() => captureOps(project, ui.captureScope), [project, ui.captureScope]);
  const effectiveOpId = opId && ops.some(o => o.id === opId) ? opId : (ops[0]?.id ?? '');

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('mousedown', h);
    return () => window.removeEventListener('mousedown', h);
  }, [open]);

  if (!ops.length) return null;
  const submit = () => {
    const dur = Number(durStr);
    if (!effectiveOpId || !Number.isFinite(dur) || dur <= 0) return;
    store.addManualObservation(effectiveOpId, dur);
    setOpen(false);
  };
  return (
    <div ref={wrapRef} style={{ position: 'relative', flexShrink: 0 }}>
      <button type="button" className={`btn sm ${open ? 'primary' : ''}`} id="btn-quick-add-take" onClick={() => setOpen(o => !o)} data-tip={lang === 'fr' ? 'Enregistrer une durée manuelle sans lancer le chrono' : 'Log a manual observation duration without running the live timer'}>
        {tr(lang, 'p1.cap.take')}
      </button>
      {open ? (
        <div id="quick-take-popover" className="card col" style={{ position: 'absolute', left: 0, top: '100%', marginTop: 4, zIndex: 75, minWidth: 230, padding: 10, gap: 8 }}>
          <label className="field">{lang === 'fr' ? 'Opération' : 'Operation'}
            <select id="sel-quick-take-op" value={effectiveOpId} onChange={e => setOpId(e.target.value)}>
              {ops.map(o => <option key={o.id} value={o.id}>{o.code} · {o.name}</option>)}
            </select>
          </label>
          <label className="field">{lang === 'fr' ? 'Durée (s)' : 'Duration (s)'}
            <input id="in-quick-take-dur" type="number" min={0.1} step={0.1} value={durStr} onChange={e => setDurStr(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } else if (e.key === 'Escape') setOpen(false); }} />
          </label>
          <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" className="btn sm ghost" onClick={() => setOpen(false)}>{lang === 'fr' ? 'Annuler' : 'Cancel'}</button>
            <button type="button" className="btn sm primary" id="btn-quick-take-save" onClick={submit}>{lang === 'fr' ? 'Ajouter' : 'Add take'}</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

type PanePos = 'top' | 'bottom' | 'left' | 'right';
interface LayoutPreset {
  id: string;
  label: string;
  layout: 'split_v' | 'split_h' | 'cinema';
  positions: { video: PanePos; timeline: PanePos; feed: PanePos };
  thumb: { v: [number, number, number, number]; t: [number, number, number, number]; f?: [number, number, number, number] };
}

const LAYOUT_PRESETS: LayoutPreset[] = [
  { id: 'top_v_tf', label: 'V top · T | F', layout: 'split_v', positions: { video: 'top', timeline: 'bottom', feed: 'right' }, thumb: { v: [2, 2, 44, 13], t: [2, 17, 30, 15], f: [34, 17, 12, 15] } },
  { id: 'top_v_ft', label: 'V top · F | T', layout: 'split_v', positions: { video: 'top', timeline: 'bottom', feed: 'left' }, thumb: { v: [2, 2, 44, 13], f: [2, 17, 12, 15], t: [16, 17, 30, 15] } },
  { id: 'left_v_tf', label: 'V left · T / F', layout: 'split_h', positions: { video: 'left', timeline: 'top', feed: 'bottom' }, thumb: { v: [2, 2, 18, 30], t: [22, 2, 24, 15], f: [22, 19, 24, 13] } },
  { id: 'right_v_tf', label: 'V right · T / F', layout: 'split_h', positions: { video: 'right', timeline: 'top', feed: 'bottom' }, thumb: { t: [2, 2, 24, 15], f: [2, 19, 24, 13], v: [28, 2, 18, 30] } },
  { id: 'cols_3', label: '3 Cols (V | T | F)', layout: 'split_v', positions: { video: 'left', timeline: 'bottom', feed: 'right' }, thumb: { v: [2, 2, 14, 30], t: [18, 2, 14, 30], f: [34, 2, 12, 30] } },
  { id: 'cinema', label: 'Cinema', layout: 'cinema', positions: { video: 'top', timeline: 'bottom', feed: 'right' }, thumb: { v: [2, 2, 44, 20], t: [2, 24, 44, 8] } },
];

const LAYOUT_LABELS_FR: Record<string, string> = {
  top_v_tf: 'V haut · T | F',
  top_v_ft: 'V haut · F | T',
  left_v_tf: 'V gauche · T / F',
  right_v_tf: 'V droite · T / F',
  cols_3: '3 Cols (V | T | F)',
  cinema: 'Cinéma (Plein)',
};

function filterStateLabel(st: OpFilterState, lang: 'fr' | 'en'): string {
  if (st === 'unmeasured') return lang === 'fr' ? 'Non mesurées (0)' : 'Unmeasured (0)';
  if (st === 'muda') return lang === 'fr' ? 'Avec Mudas' : 'With Mudas';
  return lang === 'fr' ? 'N insuffisant (< 5)' : 'Low N (< 5)';
}

function filterCatLabel(c: OpFilterCategory, lang: 'fr' | 'en'): string {
  if (c === 'OFFCYCLE') return lang === 'fr' ? 'Hors-cycle' : 'Off-cycle';
  if (c === 'SMED') return 'SMED';
  return c;
}

export function ContextBar() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'fr';
  const open = Object.keys(ui.openCaptures).length;
  const [captureOpen, setCaptureOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loopOpen, setLoopOpen] = useState(false);
  const [filtersPos, setFiltersPos] = useState<React.CSSProperties>({ top: '100%', marginTop: 4, maxHeight: '70vh' });
  const [loopPos, setLoopPos] = useState<React.CSSProperties>({ top: '100%', marginTop: 4, maxHeight: '70vh' });
  const [menuOpen, setMenuOpen] = useState(false);
  const captureRef = useRef<HTMLDivElement>(null);
  const filtersRef = useRef<HTMLDivElement>(null);
  const loopRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const computePopoverPos = (el: HTMLElement | null): React.CSSProperties => {
    if (!el || typeof window === 'undefined') return { top: '100%', marginTop: 4, maxHeight: '70vh' };
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom - 12;
    const spaceAbove = r.top - 12;
    if (spaceBelow < 320 && spaceAbove > spaceBelow) {
      return { bottom: '100%', top: 'auto', marginBottom: 4, maxHeight: Math.max(180, Math.min(420, spaceAbove)) };
    }
    return { top: '100%', bottom: 'auto', marginTop: 4, maxHeight: Math.max(180, Math.min(420, spaceBelow)) };
  };
  const activeOperator = project.operators.find(o => o.id === ui.activeOperatorId);
  const activeStation = project.stations.find(s => s.id === ui.activeStationId);
  const activeLocation = project.locations.find(l => l.id === ui.activeLocationId);
  const layout = ui.prefs.layout;
  const pos = ui.prefs.panePositions ?? { video: 'top', timeline: 'bottom', feed: 'right' };

  useEffect(() => {
    if (!captureOpen && !filtersOpen && !loopOpen && !menuOpen) return;
    const h = (e: MouseEvent) => {
      if (captureOpen && captureRef.current && !captureRef.current.contains(e.target as Node)) setCaptureOpen(false);
      if (filtersOpen && filtersRef.current && !filtersRef.current.contains(e.target as Node)) setFiltersOpen(false);
      if (loopOpen && loopRef.current && !loopRef.current.contains(e.target as Node)) setLoopOpen(false);
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setCaptureOpen(false); setFiltersOpen(false); setLoopOpen(false); setMenuOpen(false); }
    };
    window.addEventListener('mousedown', h);
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('mousedown', h); window.removeEventListener('keydown', k); };
  }, [captureOpen, filtersOpen, loopOpen, menuOpen]);

  const totalOpsCount = useMemo(() => sortedOps(project).length, [project]);
  const visibleCount = useMemo(
    () => captureOps(
      project,
      ui.captureScope,
      ui.activeOperatorId,
      ui.filterByOperator && !!ui.activeOperatorId,
      ui.activeStationId,
      ui.filterByStation && !!ui.activeStationId,
      {
        operatorIds: ui.filterOperatorIds,
        stationIds: ui.filterStationIds,
        categories: ui.filterCategories,
        states: ui.filterStates,
      },
    ).length,
    [project, ui.captureScope, ui.activeOperatorId, ui.filterByOperator, ui.activeStationId, ui.filterByStation, ui.filterOperatorIds, ui.filterStationIds, ui.filterCategories, ui.filterStates],
  );

  const captureParts: string[] = [];
  if (activeOperator) captureParts.push(activeOperator.name);
  if (activeStation) captureParts.push(activeStation.code || activeStation.name);
  if (activeLocation) captureParts.push(activeLocation.code || activeLocation.name);
  const captureSummary = captureParts.length ? captureParts.join(' · ') : 'Auto';
  const hasCaptureOverride = !!(activeOperator || activeStation || activeLocation);

  const loopPool = store.getLoopPool();
  const loopScopeShort = ui.loopScope === 'off_cycle'
    ? (lang === 'fr' ? 'Hors-cycle' : 'Off-cycle')
    : ui.loopScope === 'smed'
      ? tr(lang, 'p1.ctx.loopSmed')
      : ui.loopScope === 'cyclic_smed'
        ? tr(lang, 'p1.ctx.loopCyclicSmed')
        : ui.loopScope === 'all'
          ? tr(lang, 'p1.ctx.loopAll')
          : tr(lang, 'p1.ctx.loopCyclic');
  const loopParts: string[] = [loopScopeShort];
  if (ui.loopFollowFilters) {
    loopParts.push(tr(lang, 'p1.ctx.filters'));
  } else {
    if (ui.loopStationIds.length === 1) {
      const s = project.stations.find(x => x.id === ui.loopStationIds[0]);
      if (s) loopParts.push(s.code || s.name);
    } else if (ui.loopStationIds.length > 1) {
      loopParts.push(`${ui.loopStationIds.length} st.`);
    }
    if (ui.loopOperatorIds.length === 1) {
      const o = project.operators.find(x => x.id === ui.loopOperatorIds[0]);
      if (o) loopParts.push(o.code || o.name);
    } else if (ui.loopOperatorIds.length > 1) {
      loopParts.push(`${ui.loopOperatorIds.length} op.`);
    }
  }
  const loopSummary = loopParts.join(' · ');
  const hasCustomLoop = ui.loopScope !== 'cyclic' || ui.loopFollowFilters || ui.loopStationIds.length > 0 || ui.loopOperatorIds.length > 0;

  const toggleId = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  const toggleCat = (c: OpFilterCategory) => {
    const next = ui.filterCategories.includes(c) ? ui.filterCategories.filter(x => x !== c) : [...ui.filterCategories, c];
    store.setUiFlag({ filterCategories: next });
  };
  const toggleState = (s: OpFilterState) => {
    const next = ui.filterStates.includes(s) ? ui.filterStates.filter(x => x !== s) : [...ui.filterStates, s];
    store.setUiFlag({ filterStates: next });
  };

  const chips: { key: string; label: string; onRemove: () => void }[] = [];
  ui.filterOperatorIds.forEach(id => {
    const o = project.operators.find(x => x.id === id);
    if (o) chips.push({ key: `op:${id}`, label: `Op: ${o.name}`, onRemove: () => store.setUiFlag({ filterOperatorIds: ui.filterOperatorIds.filter(x => x !== id) }) });
  });
  ui.filterStationIds.forEach(id => {
    const s = project.stations.find(x => x.id === id);
    if (s) chips.push({ key: `st:${id}`, label: s.code || s.name, onRemove: () => store.setUiFlag({ filterStationIds: ui.filterStationIds.filter(x => x !== id) }) });
  });
  if (ui.captureScope !== 'all') {
    chips.push({
      key: `scope:${ui.captureScope}`,
      label: `${tr(lang, 'p1.ctx.scope')}: ${ui.captureScope === 'smed' ? 'SMED' : tr(lang, 'p1.ctx.scopeTime')}`,
      onRemove: () => store.setUiFlag({ captureScope: 'all' }),
    });
  }
  ui.filterCategories.forEach(c => {
    chips.push({ key: `cat:${c}`, label: filterCatLabel(c, lang), onRemove: () => store.setUiFlag({ filterCategories: ui.filterCategories.filter(x => x !== c) }) });
  });
  ui.filterStates.forEach(st => {
    chips.push({ key: `state:${st}`, label: filterStateLabel(st, lang), onRemove: () => store.setUiFlag({ filterStates: ui.filterStates.filter(x => x !== st) }) });
  });

  return (
    <div className="ctx-bar" id="context-bar">
      <div ref={captureRef} style={{ position: 'relative', flexShrink: 0 }}>
        <button
          type="button"
          id="btn-ctx-capture"
          className={`btn sm ${hasCaptureOverride || captureOpen ? 'primary' : ''}`}
          aria-expanded={captureOpen}
          onClick={() => { setCaptureOpen(o => !o); setFiltersOpen(false); setLoopOpen(false); setMenuOpen(false); }}
          title={tr(lang, 'p1.ctx.assignTip')}
        >
          <span>{tr(lang, 'p1.ctx.assignLabel')} <b>{captureSummary}</b> ▾</span>
        </button>
        {captureOpen ? (
          <div id="ctx-capture-popover" className="card col" style={{ position: 'absolute', left: 0, top: '100%', marginTop: 4, zIndex: 75, minWidth: 290, padding: 10, gap: 8 }}>
            <div className="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
              <b className="small">{tr(lang, 'p1.ctx.assignTitle')}</b>
              <button type="button" className="btn sm ghost" aria-label={tr(lang, 'p1.ctx.close')} onClick={() => setCaptureOpen(false)}>✕</button>
            </div>
            <label className="col" style={{ gap: 3 }}>
              <span className="small muted">{tr(lang, 'p1.ctx.operator')}</span>
              <div className="row" style={{ gap: 4 }}>
                <select
                  id="sel-ctx-operator"
                  aria-label={tr(lang, 'p1.ctx.operator')}
                  className="grow"
                  value={ui.activeOperatorId ?? ''}
                  onChange={e => store.setActive({ activeOperatorId: e.target.value || undefined })}
                >
                  <option value="">Auto</option>
                  {project.operators.map((o, idx) => (
                    <option key={o.id} value={o.id}>{o.name}{idx < 9 ? ` (Alt+${idx + 1})` : ''}</option>
                  ))}
                </select>
                <InlineQuickAdd id="btn-quick-add-operator" placeholder={lang === 'fr' ? 'Opérateur…' : 'Operator…'} title={lang === 'fr' ? 'Ajouter un opérateur' : 'Add a new operator'} onAdd={n => store.quickAddOperator(n)} />
              </div>
            </label>
            <label className="col" style={{ gap: 3 }}>
              <span className="small muted">{tr(lang, 'p1.ctx.station')}</span>
              <div className="row" style={{ gap: 4 }}>
                <select
                  id="sel-ctx-station"
                  aria-label={tr(lang, 'p1.ctx.station')}
                  className="grow"
                  value={ui.activeStationId ?? ''}
                  onChange={e => store.setActive({ activeStationId: e.target.value || undefined })}
                >
                  <option value="">Auto</option>
                  {project.stations.map(s => (
                    <option key={s.id} value={s.id}>{s.code || s.name} · {s.name}</option>
                  ))}
                </select>
                <InlineQuickAdd id="btn-quick-add-station" placeholder={lang === 'fr' ? 'Station…' : 'Station…'} title={lang === 'fr' ? 'Ajouter une station' : 'Add a new station'} onAdd={n => store.quickAddStation(n)} />
              </div>
            </label>
            <label className="col" style={{ gap: 3 }}>
              <span className="small muted">{tr(lang, 'p1.ctx.location')}</span>
              <div className="row" style={{ gap: 4 }}>
                <select
                  id="sel-ctx-location"
                  aria-label={tr(lang, 'p1.ctx.location')}
                  className="grow"
                  value={ui.activeLocationId ?? ''}
                  onChange={e => store.setActive({ activeLocationId: e.target.value || undefined })}
                >
                  <option value="">Auto</option>
                  {project.locations.map(s => (
                    <option key={s.id} value={s.id}>{s.code || s.name} · {s.name}</option>
                  ))}
                </select>
                <InlineQuickAdd id="btn-quick-add-location" placeholder={lang === 'fr' ? 'Zone…' : 'Location…'} title={lang === 'fr' ? 'Ajouter une zone' : 'Add a new location'} onAdd={n => store.quickAddLocation(n)} />
              </div>
            </label>
            <div className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
              <button
                type="button"
                id="btn-ctx-capture-reset"
                className="btn sm ghost"
                onClick={() => store.setActive({ activeOperatorId: undefined, activeStationId: undefined, activeLocationId: undefined })}
              >
                {tr(lang, 'p1.ctx.resetAuto')}
              </button>
              <button type="button" className="btn sm primary" onClick={() => setCaptureOpen(false)}>{tr(lang, 'p1.ctx.close')}</button>
            </div>
          </div>
        ) : null}
      </div>

      <span className="ctx-divider" aria-hidden="true" />

      <div ref={filtersRef} style={{ position: 'relative', flexShrink: 0 }}>
        <button
          type="button"
          id="btn-ctx-filters"
          className={`btn sm ${chips.length > 0 || filtersOpen ? 'primary' : ''}`}
          aria-expanded={filtersOpen}
          onClick={() => {
            setFiltersOpen(o => {
              if (!o) setFiltersPos(computePopoverPos(filtersRef.current));
              return !o;
            });
            setCaptureOpen(false); setLoopOpen(false); setMenuOpen(false);
          }}
          title={filtersOpen ? undefined : tr(lang, 'p1.ctx.filtersTip')}
        >
          <Icon name="filter" size={12} />
          <span>{tr(lang, 'p1.ctx.filters')}</span>
          {chips.length > 0 ? <span className="badge mono">{chips.length}</span> : null}
          <span> ▾</span>
        </button>
        {filtersOpen ? (
          <div id="ctx-filters-popover" className="card col" style={{ position: 'absolute', left: 0, zIndex: 75, minWidth: 320, maxWidth: '90vw', overflowY: 'auto', padding: 10, gap: 10, ...filtersPos }}>
            <div className="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
              <b className="small">{tr(lang, 'p1.ctx.filtersTitle')}</b>
              <button type="button" className="btn sm ghost" aria-label={tr(lang, 'p1.ctx.close')} onClick={() => setFiltersOpen(false)}>✕</button>
            </div>
            {project.operators.length > 0 ? (
              <div className="col" style={{ gap: 4 }}>
                <span className="small muted">{tr(lang, 'p1.ctx.opsMulti')}</span>
                <div className="ctx-popover-grid">
                  {project.operators.map(o => (
                    <label key={o.id} className="ctx-popover-opt">
                      <input type="checkbox" data-filter-op={o.id} checked={ui.filterOperatorIds.includes(o.id)}
                        onChange={() => store.setUiFlag({ filterOperatorIds: toggleId(ui.filterOperatorIds, o.id) })} />
                      <span className="truncate">{o.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
            {project.stations.length > 0 ? (
              <div className="col" style={{ gap: 4 }}>
                <span className="small muted">{tr(lang, 'p1.ctx.stMulti')}</span>
                <div className="col" style={{ gap: 2 }}>
                  {project.stations.map(s => (
                    <label key={s.id} className="ctx-popover-opt">
                      <input type="checkbox" data-filter-st={s.id} checked={ui.filterStationIds.includes(s.id)}
                        onChange={() => store.setUiFlag({ filterStationIds: toggleId(ui.filterStationIds, s.id) })} />
                      <span className="truncate">{s.code && s.name.trim() !== s.code.trim() && !s.name.trim().startsWith(`${s.code.trim()} `) ? `${s.code} · ${s.name}` : s.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="col" style={{ gap: 4 }}>
              <span className="small muted">{tr(lang, 'p1.ctx.scope')}</span>
              <div className="row" style={{ gap: 4 }}>
                {(['all', 'time_study', 'smed'] as const).map(sc => (
                  <button
                    key={sc}
                    type="button"
                    data-filter-scope={sc}
                    className={`btn sm grow ${ui.captureScope === sc ? 'primary' : ''}`}
                    style={{ justifyContent: 'center' }}
                    onClick={() => store.setUiFlag({ captureScope: sc })}
                  >
                    {sc === 'all' ? tr(lang, 'p1.ctx.scopeAll') : sc === 'time_study' ? tr(lang, 'p1.ctx.scopeTime') : 'SMED'}
                  </button>
                ))}
              </div>
            </div>
            <div className="col" style={{ gap: 4 }}>
              <span className="small muted">{lang === 'fr' ? 'Catégorie Lean' : 'Lean category'}</span>
              <div className="ctx-popover-grid">
                {(['VA', 'NNVA', 'NVA', 'OFFCYCLE', 'SMED'] as const).map(c => (
                  <label key={c} className="ctx-popover-opt">
                    <input type="checkbox" data-filter-cat={c} checked={ui.filterCategories.includes(c)} onChange={() => toggleCat(c)} />
                    <span className="dot" style={{ background: CAT_COLOR[c === 'SMED' ? 'OFFCYCLE' : c] }} />
                    <span>{filterCatLabel(c, lang)}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="col" style={{ gap: 4 }}>
              <span className="small muted">{lang === 'fr' ? 'État de mesure' : 'Measurement status'}</span>
              <div className="col" style={{ gap: 2 }}>
                {(['unmeasured', 'muda', 'low_n'] as const).map(st => (
                  <label key={st} className="ctx-popover-opt">
                    <input type="checkbox" data-filter-state={st} checked={ui.filterStates.includes(st)} onChange={() => toggleState(st)} />
                    <span>{filterStateLabel(st, lang)}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
              <button type="button" id="btn-ctx-filters-clear-pop" className="btn sm ghost" onClick={() => store.clearDisplayFilters()}>{lang === 'fr' ? 'Tout effacer' : 'Clear all'}</button>
              <button type="button" className="btn sm primary" onClick={() => setFiltersOpen(false)}>{lang === 'fr' ? 'Appliquer' : 'Apply'}</button>
            </div>
          </div>
        ) : null}
      </div>

      <span className="ctx-divider" aria-hidden="true" />

      <div ref={loopRef} style={{ position: 'relative', flexShrink: 0 }}>
        <button
          type="button"
          id="btn-ctx-loop"
          className={`btn sm ${hasCustomLoop || loopOpen ? 'primary' : ''}`}
          aria-expanded={loopOpen}
          onClick={() => {
            setLoopOpen(o => {
              if (!o) setLoopPos(computePopoverPos(loopRef.current));
              return !o;
            });
            setCaptureOpen(false); setFiltersOpen(false); setMenuOpen(false);
          }}
          title={loopOpen ? undefined : tr(lang, 'p1.ctx.loopTitle')}
        >
          <span>🔁 {tr(lang, 'p1.ctx.loop')} : <b>{loopSummary}</b></span>
          <span className={`badge mono ${loopPool.length === 0 ? 'bad' : ''}`}>{loopPool.length}</span>
          <span> ▾</span>
        </button>
        {loopOpen ? (
          <div id="ctx-loop-popover" className="card col" style={{ position: 'absolute', left: 0, zIndex: 75, minWidth: 330, maxWidth: '90vw', overflowY: 'auto', padding: 10, gap: 10, ...loopPos }}>
            <div className="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 6 }}>
              <b className="small">{tr(lang, 'p1.ctx.loopTitle')}</b>
              <button type="button" className="btn sm ghost" aria-label={tr(lang, 'p1.ctx.close')} onClick={() => setLoopOpen(false)}>✕</button>
            </div>
            <div className="col" style={{ gap: 4 }}>
              <span className="small muted">{lang === 'fr' ? 'Type d’opérations' : 'Operation scope'}</span>
              <div className="ctx-popover-grid">
                {(['cyclic', 'off_cycle', 'smed', 'cyclic_smed', 'all'] as const).map((sc: LoopScope) => (
                  <button
                    key={sc}
                    type="button"
                    data-loop-scope={sc}
                    className={`btn sm ${ui.loopScope === sc ? 'primary' : ''}`}
                    style={{ justifyContent: 'center' }}
                    onClick={() => store.setUiFlag({ loopScope: sc })}
                  >
                    {sc === 'cyclic'
                      ? tr(lang, 'p1.ctx.loopCyclic')
                      : sc === 'off_cycle'
                        ? (lang === 'fr' ? 'Hors-cycle' : 'Off-cycle')
                        : sc === 'smed'
                          ? tr(lang, 'p1.ctx.loopSmed')
                          : sc === 'cyclic_smed'
                            ? tr(lang, 'p1.ctx.loopCyclicSmed')
                            : tr(lang, 'p1.ctx.loopAll')}
                  </button>
                ))}
              </div>
            </div>
            <Check
              id="chk-loop-follow-filters"
              checked={ui.loopFollowFilters}
              onChange={b => store.setUiFlag({ loopFollowFilters: b })}
              label={<span>{tr(lang, 'p1.ctx.loopFollowFilters')}</span>}
            />
            {project.operators.length > 0 ? (
              <div className="col" style={{ gap: 4, opacity: ui.loopFollowFilters ? 0.5 : 1 }}>
                <span className="small muted">{tr(lang, 'p1.ctx.opsMulti')}</span>
                <div className="ctx-popover-grid">
                  {project.operators.map(o => (
                    <label key={o.id} className="ctx-popover-opt">
                      <input
                        type="checkbox"
                        data-loop-op={o.id}
                        disabled={ui.loopFollowFilters}
                        checked={ui.loopOperatorIds.includes(o.id)}
                        onChange={() => store.setUiFlag({ loopOperatorIds: toggleId(ui.loopOperatorIds, o.id) })}
                      />
                      <span className="truncate">{o.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
            {project.stations.length > 0 ? (
              <div className="col" style={{ gap: 4, opacity: ui.loopFollowFilters ? 0.5 : 1 }}>
                <span className="small muted">{tr(lang, 'p1.ctx.stMulti')}</span>
                <div className="col" style={{ gap: 2 }}>
                  {project.stations.map(s => (
                    <label key={s.id} className="ctx-popover-opt">
                      <input
                        type="checkbox"
                        data-loop-st={s.id}
                        disabled={ui.loopFollowFilters}
                        checked={ui.loopStationIds.includes(s.id)}
                        onChange={() => store.setUiFlag({ loopStationIds: toggleId(ui.loopStationIds, s.id) })}
                      />
                      <span className="truncate">{s.code && s.name.trim() !== s.code.trim() && !s.name.trim().startsWith(`${s.code.trim()} `) ? `${s.code} · ${s.name}` : s.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
            {project.flowGroups && project.flowGroups.length > 0 ? (
              <div className="col" style={{ gap: 4, opacity: ui.loopFollowFilters ? 0.5 : 1 }}>
                <span className="small muted">{lang === 'fr' ? 'Branches (1 clic)' : 'Flow branches (1-click)'}</span>
                <div className="row wrap" style={{ gap: 4 }}>
                  {project.flowGroups.flatMap(g => g.branches).map(b => (
                    <button
                      key={b.id}
                      type="button"
                      data-loop-branch={b.id}
                      disabled={ui.loopFollowFilters}
                      className="btn sm"
                      onClick={() => store.setUiFlag({ loopStationIds: [...b.stationIds] })}
                    >
                      ⑂ {b.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="row" style={{ justifyContent: 'space-between', borderTop: '1px solid var(--border)', paddingTop: 6 }}>
              <span className={`badge mono ${loopPool.length === 0 ? 'bad' : ''}`} id="ctx-loop-pool-count">
                {loopPool.length} {lang === 'fr' ? 'ops dans la boucle' : 'ops in loop'}
              </span>
              <div className="row" style={{ gap: 4 }}>
                <button type="button" id="btn-ctx-loop-reset" className="btn sm ghost" onClick={() => store.resetLoopConfig()}>
                  {tr(lang, 'p1.ctx.loopReset')}
                </button>
                <button type="button" className="btn sm primary" onClick={() => setLoopOpen(false)}>
                  {tr(lang, 'p1.ctx.close')}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="ctx-scroll">
        {chips.map(ch => (
          <button key={ch.key} type="button" className="ctx-chip" data-remove-filter={ch.key} onClick={ch.onRemove} title={`${lang === 'fr' ? 'Retirer le filtre' : 'Remove filter'} ${ch.label}`}>
            <span>{ch.label}</span>
            <span aria-hidden="true">×</span>
          </button>
        ))}
        {chips.length > 0 ? (
          <button type="button" id="btn-ctx-filters-clear" className="btn sm ghost" style={{ flexShrink: 0 }} onClick={() => store.clearDisplayFilters()}>
            {lang === 'fr' ? 'Tout effacer' : 'Clear all'}
          </button>
        ) : null}
      </div>

      <span className="badge mono" id="ctx-ops-count" style={{ flexShrink: 0 }}>{visibleCount} / {totalOpsCount} ops</span>
      {open ? <span className="row small" id="rec-indicator" style={{ flexShrink: 0, whiteSpace: 'nowrap' }}><span className="rec-dot" />{open} rec <button type="button" className="btn sm" onClick={() => store.cancelCaptures()} data-tip={lang === 'fr' ? 'Annuler les chronos ouverts (Échap)' : 'Cancel open captures (Esc)'}>{lang === 'fr' ? 'Annuler' : 'Cancel'}</button></span> : null}
      {ui.videoPopout !== 'docked' ? (
        <button type="button" className="btn sm primary" id="btn-dock-video" onClick={() => store.setUiFlag({ videoPopout: 'docked' })} data-tip={lang === 'fr' ? 'Réancrer la vidéo dans l’espace de travail' : 'Dock floating video back into workspace'}>
          ↙ {lang === 'fr' ? 'Vidéo' : 'Video'}
        </button>
      ) : null}
      {ui.timelinePopout !== 'docked' ? (
        <button type="button" className="btn sm primary" id="btn-dock-timeline" onClick={() => store.setUiFlag({ timelinePopout: 'docked' })} data-tip={lang === 'fr' ? 'Réancrer la timeline dans l’espace de travail' : 'Dock floating timeline back into workspace'}>
          ↙ Timeline
        </button>
      ) : null}
      {ui.feedPopout !== 'docked' && layout !== 'cinema' ? (
        <button type="button" className="btn sm primary" id="btn-dock-feed" onClick={() => store.setUiFlag({ feedPopout: 'docked' })} data-tip={lang === 'fr' ? 'Réancrer le panneau Prises' : 'Dock floating Feed back into workspace'}>
          ↙ {lang === 'fr' ? 'Prises' : 'Feed'}
        </button>
      ) : null}
      {layout === 'cinema' ? (
        <button type="button" className="btn sm" id="btn-drawer" onClick={() => store.setUiFlag({ drawerOpen: !ui.drawerOpen })}>
          {ui.drawerOpen ? (lang === 'fr' ? 'Masquer Prises' : 'Close Feed') : (lang === 'fr' ? 'Ouvrir Prises' : 'Open Feed')}
        </button>
      ) : null}
      <div ref={menuRef} style={{ position: 'relative', flexShrink: 0 }}>
        <button type="button" className={`btn sm ${menuOpen ? 'primary' : ''}`} id="btn-layout-menu" onClick={() => setMenuOpen(o => !o)}
          title={tr(lang, 'p1.ctx.layoutTitle')}>
          ⊞ {tr(lang, 'p1.ctx.layout')} ▾
        </button>
        {menuOpen ? (
          <div id="layout-menu-popover" className="card col" style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 75, width: 290, padding: 10, gap: 8 }}>
            <div className="small muted">{tr(lang, 'p1.ctx.layoutTitle')}</div>
            <div className="layout-preset-grid">
              {LAYOUT_PRESETS.map(pr => {
                const active = layout === pr.layout && pos.video === pr.positions.video && pos.timeline === pr.positions.timeline && (pr.layout === 'cinema' || pos.feed === pr.positions.feed);
                return (
                  <button key={pr.id} type="button" data-layout-preset={pr.id}
                    className={`layout-thumb-btn ${active ? 'on' : ''}`}
                    onClick={() => { store.setPrefs({ layout: pr.layout, panePositions: pr.positions }); setMenuOpen(false); }}>
                    <svg viewBox="0 0 48 34" width="60" height="42" aria-hidden="true">
                      <rect x={pr.thumb.v[0]} y={pr.thumb.v[1]} width={pr.thumb.v[2]} height={pr.thumb.v[3]} rx={2} fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={1.1} />
                      <text x={pr.thumb.v[0] + pr.thumb.v[2] / 2} y={pr.thumb.v[1] + pr.thumb.v[3] / 2 + 2.5} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="var(--accent)">V</text>
                      <rect x={pr.thumb.t[0]} y={pr.thumb.t[1]} width={pr.thumb.t[2]} height={pr.thumb.t[3]} rx={2} fill="var(--panel-2)" stroke="var(--border-strong)" strokeWidth={1} />
                      <text x={pr.thumb.t[0] + pr.thumb.t[2] / 2} y={pr.thumb.t[1] + pr.thumb.t[3] / 2 + 2.5} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="var(--text-2)">T</text>
                      {pr.thumb.f ? (
                        <>
                          <rect x={pr.thumb.f[0]} y={pr.thumb.f[1]} width={pr.thumb.f[2]} height={pr.thumb.f[3]} rx={2} fill="var(--va-soft)" stroke="var(--va)" strokeWidth={1} />
                          <text x={pr.thumb.f[0] + pr.thumb.f[2] / 2} y={pr.thumb.f[1] + pr.thumb.f[3] / 2 + 2.5} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="var(--va)">F</text>
                        </>
                      ) : null}
                    </svg>
                    <span>{lang === 'fr' ? (LAYOUT_LABELS_FR[pr.id] ?? pr.label) : pr.label}</span>
                  </button>
                );
              })}
            </div>
            <hr style={{ margin: '2px 0', border: 0, borderTop: '1px solid var(--border)' }} />
            <button type="button" className={`btn sm ${ui.sidePanelHidden ? 'primary' : 'ghost'}`} id="btn-toggle-side"
              style={{ justifyContent: 'center' }}
              onClick={() => { store.setUiFlag({ sidePanelHidden: !ui.sidePanelHidden }); setMenuOpen(false); }}>
              {ui.sidePanelHidden ? tr(lang, 'p1.ctx.showFeed') : tr(lang, 'p1.ctx.hideFeed')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface DragState {
  id: string;
  edge: 'start' | 'end' | 'move';
  x0: number;
  y0: number;
  s0: number;
  e0: number;
  moved: boolean;
  targetIds: string[];
  initialMap: Map<string, { s: number; e: number }>;
  sourceLaneKey: string;
}

interface LassoState {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  moved: boolean;
}

export function MultiTrackTimeline({ onSelectObs, id = 'timeline' }: { onSelectObs?: (obsId: string) => void; id?: string } = {}) {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'fr';
  const m = useMedia();
  const zoom = ui.tlZoom;
  const [addingOp, setAddingOp] = useState(false);
  const [newOpName, setNewOpName] = useState('');
  const [hoverLaneKey, setHoverLaneKey] = useState<string | null>(null);
  const [lassoBox, setLassoBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const isMain = !onSelectObs;
  const popoutHost = useDetachedWindow({
    active: isMain && ui.timelinePopout === 'window',
    title: `Timeline · ${project.name}`,
    rootId: 'timeline-popout-root',
    windowName: 'TickTaktTimelineWindow',
    theme: ui.prefs.theme,
    width: 980,
    height: 460,
    onFallbackFloat: () => {
      store.toast('Popup window blocked by browser — opened floating popup instead');
      store.setUiFlag({ timelinePopout: 'floating' });
    },
    onClose: () => store.setUiFlag({ timelinePopout: 'docked' }),
  });

  const rawLabelW = ui.tlLabelWidth || DEFAULT_LABEL_W;
  const scrollRef = useRef<HTMLDivElement>(null);
  const [tlContainerW, setTlContainerW] = useState(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const measure = () => setTlContainerW(el.clientWidth || 0);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ui.timelinePopout, popoutHost]);
  const labelW = tlContainerW > 0 ? Math.min(rawLabelW, Math.max(130, Math.round(tlContainerW * 0.46))) : rawLabelW;
  const gridRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const lasso = useRef<LassoState | null>(null);
  const hoverLaneRef = useRef<string | null>(null);
  const suppressClick = useRef(false);
  const laneRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevOpenCapturesRef = useRef<typeof ui.openCaptures>({});
  const prevSelectedObsIdRef = useRef<string | undefined>(undefined);

  const video = project.videos.find(v => v.id === ui.activeVideoId);
  const duration = Math.max(m.duration, video?.durationSec ?? 0, video?.isLiveStopwatch ? m.time + 20 : 0, ...project.observations.filter(o => o.videoId === ui.activeVideoId).map(o => o.endSec), 10);
  const width = Math.ceil(duration * zoom) + 40;

  const autoZoom = useMemo(
    () => computeAutoScaleZoom(project.observations, ui.activeVideoId, project.operations),
    [project.observations, ui.activeVideoId, project.operations],
  );

  useEffect(() => {
    if (!ui.tlAutoScale) return;
    if (Math.abs(autoZoom - zoom) > 1e-4) {
      store.setUiFlag({ tlZoom: autoZoom });
    }
  }, [ui.tlAutoScale, autoZoom, zoom, store]);

  const [collapsedStations, setCollapsedStations] = useState<string[]>([]);
  const pendingCenterOpRef = useRef<string | null>(null);

  const visibleOps = useMemo(
    () => captureOps(
      project,
      ui.captureScope,
      ui.activeOperatorId,
      ui.filterByOperator && !!ui.activeOperatorId,
      ui.activeStationId,
      ui.filterByStation && !!ui.activeStationId,
      {
        operatorIds: ui.filterOperatorIds,
        stationIds: ui.filterStationIds,
        categories: ui.filterCategories,
        states: ui.filterStates,
        groupByStation: ui.tlGroupByStation,
      },
    ),
    [project, ui.captureScope, ui.activeOperatorId, ui.filterByOperator, ui.activeStationId, ui.filterByStation, ui.filterOperatorIds, ui.filterStationIds, ui.filterCategories, ui.filterStates, ui.tlGroupByStation],
  );

  const centerLaneByOpId = (opId: string) => {
    const el = scrollRef.current;
    const laneEl = laneRefs.current.get(opId);
    if (!el || !laneEl) return;
    const rulerH = 24;
    const scrollRect = el.getBoundingClientRect();
    const laneRect = laneEl.getBoundingClientRect();
    const viewH = el.clientHeight || scrollRect.height;
    const availH = Math.max(0, viewH - rulerH);
    const laneTop = (scrollRect.height > 0 && laneRect.height > 0)
      ? (laneRect.top - scrollRect.top + el.scrollTop)
      : laneEl.offsetTop;
    const laneH = laneRect.height || laneEl.offsetHeight || (ROW_H + LANE_PAD * 2);
    if (viewH > 0) {
      const rawTargetTop = laneTop + laneH / 2 - (rulerH + availH / 2);
      const maxTop = el.scrollHeight > viewH ? el.scrollHeight - viewH : Infinity;
      el.scrollTop = Math.max(0, Math.min(maxTop, rawTargetTop));
    } else if (typeof laneEl.scrollIntoView === 'function') {
      laneEl.scrollIntoView({ block: 'center' });
    }
  };

  useEffect(() => {
    if (!pendingCenterOpRef.current) return;
    const opId = pendingCenterOpRef.current;
    if (!laneRefs.current.has(opId)) return;
    pendingCenterOpRef.current = null;
    centerLaneByOpId(opId);
  }, [collapsedStations, ui.tlGroupByStation]);

  useEffect(() => {
    if (!ui.followPlayhead || (!m.playing && !video?.isLiveStopwatch)) return;
    const el = scrollRef.current;
    if (!el) return;
    const px = m.time * zoom + labelW;
    const viewW = el.clientWidth;
    if (viewW <= 0) return;
    if (px > el.scrollLeft + viewW * 0.8 || px < el.scrollLeft + labelW) {
      el.scrollLeft = Math.max(0, px - viewW * 0.55);
    }
  }, [m.time, m.playing, ui.followPlayhead, video?.isLiveStopwatch, zoom, labelW]);

  useEffect(() => {
    const prevOpen = prevOpenCapturesRef.current;
    prevOpenCapturesRef.current = ui.openCaptures;
    const prevSel = prevSelectedObsIdRef.current;
    prevSelectedObsIdRef.current = ui.selectedObsId;

    let startedOpId: string | undefined;
    for (const [opId, cap] of Object.entries(ui.openCaptures)) {
      if (prevOpen[opId] !== cap) {
        startedOpId = opId;
      }
    }

    const el = scrollRef.current;
    if (!el) return;

    if (startedOpId) {
      const cap = ui.openCaptures[startedOpId];
      const op = project.operations.find(o => o.id === startedOpId);
      const gk = (op?.defaultStationId && project.stations.some(s => s.id === op.defaultStationId))
        ? op.defaultStationId
        : '__unassigned__';
      if (ui.tlGroupByStation && collapsedStations.includes(gk)) {
        pendingCenterOpRef.current = startedOpId;
        setCollapsedStations(prev => prev.filter(k => k !== gk));
      } else {
        centerLaneByOpId(startedOpId);
      }
      if (cap && ui.followPlayhead) {
        const trackViewW = (el.clientWidth || el.getBoundingClientRect().width) - labelW;
        if (trackViewW > 0) {
          const startPx = cap.startSec * zoom;
          if (startPx < el.scrollLeft || startPx > el.scrollLeft + trackViewW * 0.85) {
            el.scrollLeft = Math.max(0, startPx - trackViewW * 0.45);
          }
        }
      }
      return;
    }

    if (ui.selectedObsId && ui.selectedObsId !== prevSel) {
      const obs = project.observations.find(o => o.id === ui.selectedObsId && o.videoId === ui.activeVideoId);
      if (!obs) return;
      const op = project.operations.find(o => o.id === obs.operationId);
      const gk = (op?.defaultStationId && project.stations.some(s => s.id === op.defaultStationId))
        ? op.defaultStationId
        : '__unassigned__';
      if (ui.tlGroupByStation && collapsedStations.includes(gk)) {
        pendingCenterOpRef.current = obs.operationId;
        setCollapsedStations(prev => prev.filter(k => k !== gk));
      }
      const viewW = el.clientWidth - labelW;
      if (viewW > 0) {
        el.scrollLeft = Math.max(0, obs.startSec * zoom - viewW * 0.35);
      }
      const barEl = el.querySelector(`[data-obs="${obs.id}"]`) as HTMLElement | null;
      if (barEl && typeof barEl.scrollIntoView === 'function') {
        barEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [ui.openCaptures, ui.selectedObsId, ui.activeVideoId, ui.followPlayhead, ui.tlGroupByStation, collapsedStations, project.observations, project.operations, project.stations, zoom, labelW]);

  const lanes: Lane[] = useMemo(() => {
    const vObs = project.observations.filter(o => o.videoId === ui.activeVideoId);
    const countPcs = (list: Observation[]) => list.filter(x => !x.excluded).reduce((s, x) => s + Math.max(1, Math.round(x.batchSize || 1)), 0);
    const mk = (key: string, label: string, color: string, obs: Observation[], totalStudyObs: number, opId?: string, allObs?: Observation[]): Lane => {
      const p = packLane(obs);
      return {
        key, label, color, opId, obs: p.items, totalStudyObs,
        videoPieces: countPcs(obs),
        totalStudyPieces: countPcs(allObs ?? obs),
        rows: p.rows,
      };
    };
    return visibleOps.map(op => {
      const all = project.observations.filter(x => x.operationId === op.id);
      return mk(
        op.id,
        op.name,
        CAT_COLOR[op.scope === 'off_cycle' ? 'OFFCYCLE' : op.category] ?? '#888',
        vObs.filter(x => x.operationId === op.id),
        all.length,
        op.id,
        all,
      );
    });
  }, [project, ui.activeVideoId, visibleOps]);

  const orderedObsIds = useMemo(() => lanes.flatMap(l => l.obs.map(o => o.id)), [lanes]);
  const selectedSet = useMemo(() => new Set(ui.selectedObsIds), [ui.selectedObsIds]);
  const opById = useMemo(() => new Map(project.operations.map(o => [o.id, o])), [project.operations]);
  const oprById = useMemo(() => new Map(project.operators.map(o => [o.id, o])), [project.operators]);
  const stById = useMemo(() => new Map(project.stations.map(s => [s.id, s])), [project.stations]);
  const operatorColor = (id: string) => oprById.get(id)?.color ?? '#64748b';
  const hotkeyPool = store.hotkeyOps();
  const sortedIndex = useMemo(() => new Map(hotkeyPool.map((o, i) => [o.id, i])), [hotkeyPool]);

  const stationGroups = useMemo(() => {
    if (!ui.tlGroupByStation) return [];
    const groups: {
      key: string;
      stationId?: string;
      code: string;
      name: string;
      color: string;
      lanes: Lane[];
      totalVideoPieces: number;
      hasRecording: boolean;
    }[] = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    for (const l of lanes) {
      const op = l.opId ? opById.get(l.opId) : undefined;
      const st = op?.defaultStationId ? stById.get(op.defaultStationId) : undefined;
      const key = st ? st.id : '__unassigned__';
      let grp = byKey.get(key);
      if (!grp) {
        grp = {
          key,
          stationId: st?.id,
          code: st?.code?.trim() ?? '',
          name: st?.name ?? tr(lang, 'p1.tl.unassignedStation'),
          color: st?.color ?? '#64748b',
          lanes: [],
          totalVideoPieces: 0,
          hasRecording: false,
        };
        byKey.set(key, grp);
        groups.push(grp);
      }
      grp.lanes.push(l);
      grp.totalVideoPieces += l.videoPieces;
      if (l.opId && ui.openCaptures[l.opId]) grp.hasRecording = true;
    }
    return groups;
  }, [ui.tlGroupByStation, lanes, opById, stById, ui.openCaptures, lang]);

  const detectLaneAtY = (clientY: number): string | null => {
    for (const [k, el] of laneRefs.current) {
      const r = el.getBoundingClientRect();
      if (r.height > 0 && clientY >= r.top && clientY <= r.bottom) return k;
    }
    return null;
  };

  const onPointerMove = (e: RPE) => {
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x0;
      const dy = e.clientY - d.y0;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      const dt = dx / zoom;

      if (d.edge === 'start') {
        store.editObs(d.id, { startSec: Math.min(d.e0 - 0.05, Math.max(0, d.s0 + dt)) });
      } else if (d.edge === 'end') {
        store.editObs(d.id, { endSec: Math.max(d.s0 + 0.05, d.e0 + dt) });
      } else {
        if (d.targetIds.length <= 1) {
          const nd = Math.max(-d.s0, dt);
          store.editObs(d.id, { startSec: +(d.s0 + nd).toFixed(3), endSec: +(d.e0 + nd).toFixed(3) });
        } else {
          let minS = Infinity;
          d.initialMap.forEach(v => { if (v.s < minS) minS = v.s; });
          const clampedDt = Math.max(-minS, dt);
          store.commit(
            p => touch({
              ...p,
              observations: p.observations.map(obs => {
                const init = d.initialMap.get(obs.id);
                if (!init) return obs;
                const ns = Math.max(0, +(init.s + clampedDt).toFixed(3));
                const ne = +(ns + Math.max(0.05, init.e - init.s)).toFixed(3);
                return { ...obs, startSec: ns, endSec: ne };
              }),
            }),
            'tl:batch-drag',
          );
        }
        const hitLane = detectLaneAtY(e.clientY);
        const nextHover = hitLane && hitLane !== d.sourceLaneKey ? hitLane : null;
        if (nextHover !== hoverLaneRef.current) {
          hoverLaneRef.current = nextHover;
          setHoverLaneKey(nextHover);
        }
      }
      return;
    }

    const ls = lasso.current;
    if (ls) {
      ls.x1 = e.clientX;
      ls.y1 = e.clientY;
      if (!ls.moved && Math.hypot(ls.x1 - ls.x0, ls.y1 - ls.y0) >= 6) ls.moved = true;
      if (ls.moved && gridRef.current) {
        const gr = gridRef.current.getBoundingClientRect();
        setLassoBox({
          left: Math.min(ls.x0, ls.x1) - gr.left,
          top: Math.min(ls.y0, ls.y1) - gr.top,
          width: Math.abs(ls.x1 - ls.x0),
          height: Math.abs(ls.y1 - ls.y0),
        });
      }
    }
  };

  const onPointerUp = (e: RPE) => {
    const d = drag.current;
    if (d) {
      drag.current = null;
      const dropLaneKey = hoverLaneRef.current;
      hoverLaneRef.current = null;
      setHoverLaneKey(null);

      if (!d.moved) {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 0);
        const mode = e.ctrlKey || e.metaKey ? 'toggle' : e.shiftKey ? 'range' : 'replace';
        const openPopup = ui.sidePanelHidden && (onSelectObs ? mode !== 'replace' : true);
        store.selectObservation(d.id, mode, orderedObsIds, openPopup);
        onSelectObs?.(d.id);
      } else {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 0);
        if (d.edge === 'move' && dropLaneKey && dropLaneKey !== d.sourceLaneKey) {
          const tl = lanes.find(x => x.key === dropLaneKey);
          if (tl) {
            store.batchEditObs(d.targetIds, { operationId: tl.key });
            store.toast(`Moved ${d.targetIds.length} obs to "${tl.label}"`);
          }
        }
      }
      return;
    }

    const ls = lasso.current;
    if (ls) {
      lasso.current = null;
      setLassoBox(null);
      if (ls.moved && gridRef.current) {
        const vxMin = Math.min(ls.x0, ls.x1);
        const vxMax = Math.max(ls.x0, ls.x1);
        const vyMin = Math.min(ls.y0, ls.y1);
        const vyMax = Math.max(ls.y0, ls.y1);
        const hits: string[] = [];
        gridRef.current.querySelectorAll<HTMLElement>('.tl-bar[data-obs]').forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.right >= vxMin && r.left <= vxMax && r.bottom >= vyMin && r.top <= vyMax) {
            const oid = el.dataset.obs;
            if (oid) hits.push(oid);
          }
        });
        store.selectObservations(hits, ui.sidePanelHidden && !onSelectObs && hits.length > 0);
        if (hits[0]) onSelectObs?.(hits[0]);
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; }, 0);
      }
    }
  };

  const startDrag = (e: RPE, o: Observation, edge: 'start' | 'end' | 'move', sourceLaneKey: string) => {
    e.stopPropagation();
    try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
    const targetIds = edge === 'move' && selectedSet.has(o.id) && ui.selectedObsIds.length > 1
      ? ui.selectedObsIds
      : [o.id];
    const initialMap = new Map<string, { s: number; e: number }>();
    for (const oid of targetIds) {
      const obs = project.observations.find(x => x.id === oid);
      if (obs) initialMap.set(oid, { s: obs.startSec, e: obs.endSec });
    }
    drag.current = {
      id: o.id, edge, x0: e.clientX, y0: e.clientY, s0: o.startSec, e0: o.endSec,
      moved: false, targetIds, initialMap, sourceLaneKey,
    };
  };

  const startColumnResize = (e: RPE) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const w0 = labelW;
    const onMove = (mEv: PointerEvent) => store.setUiFlag({ tlLabelWidth: w0 + (mEv.clientX - x0) });
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const seekAt = (clientX: number, el: HTMLElement) => {
    if (suppressClick.current) return;
    const r = el.getBoundingClientRect();
    store.media.seek((clientX - r.left) / zoom);
  };

  const submitQuickOp = (startNow: boolean) => {
    if (!newOpName.trim()) return;
    store.quickAddOperation(newOpName.trim(), { startNow });
    setNewOpName('');
    setAddingOp(false);
  };

  const isPopout = isMain && ui.timelinePopout !== 'docked';
  const timelineContent = (
    <div className="col" style={{ gap: 0, height: '100%', minHeight: 0, flex: 1 }}>
      <div className="tl-head">
        <div className="tl-head-scroll">
          {isMain ? <CaptureControlsInline /> : null}
          {addingOp ? (
            <div className="row" style={{ gap: 4, flexShrink: 0 }}>
              <input type="text" autoFocus id="quick-op-input" placeholder={ui.captureScope === 'smed' ? 'New SMED step…' : 'New operation name…'} value={newOpName} style={{ width: 160, padding: '3px 7px' }}
                onChange={e => setNewOpName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); submitQuickOp(e.shiftKey); }
                  else if (e.key === 'Escape') { setNewOpName(''); setAddingOp(false); }
                }} />
              <button type="button" className="btn sm" id="btn-quick-op-add" onClick={() => submitQuickOp(false)}>Add</button>
              <button type="button" className="btn sm primary" id="btn-quick-op-start" data-tip="Add and immediately start timing at playhead (Shift+Enter)" onClick={() => submitQuickOp(true)}>▶ Add &amp; Start</button>
              <button type="button" className="btn sm ghost" aria-label="Cancel adding operation" onClick={() => { setNewOpName(''); setAddingOp(false); }}>✕</button>
            </div>
          ) : (
            <button type="button" className="btn sm" id="btn-quick-add-op" style={{ flexShrink: 0 }} data-tip="Add an operation on-the-fly for the active operator/station" onClick={() => setAddingOp(true)}>
              {ui.captureScope === 'smed' ? '＋ SMED Step' : '＋ Op'}
            </button>
          )}
          <QuickManualTakeButton />
          {ui.selectedObsIds.length > 1 ? (
            <button type="button" className="btn sm primary" id="btn-open-batch-popup" style={{ flexShrink: 0 }} onClick={() => store.setUiFlag({ obsPopupOpen: true })}>
              ✎ {ui.selectedObsIds.length} selected
            </button>
          ) : null}
        </div>
        <div className="tl-island tl-island-zoom" aria-label="Timeline scale">
          <button
            type="button"
            id="btn-tl-zoom-out"
            className="btn sm"
            aria-label="Widen timeline scale"
            title="Widen ruler scale (Ctrl+Wheel down)"
            onClick={() => {
              const idx = Math.min(TL_SCALES.length - 1, nearestScaleIdx(zoom) + 1);
              const s = TL_SCALES[idx]!;
              store.setUiFlag({ tlZoom: TL_PX_PER_TICK / s.sec, tlAutoScale: false });
            }}
          >−</button>
          <select
            id="sel-tl-scale"
            aria-label="Timeline ruler scale"
            title="Ruler tick interval (0,5s to 30m)"
            value={TL_SCALES[nearestScaleIdx(zoom)]!.sec}
            style={{ width: 64, padding: '2px 4px', fontFamily: 'var(--mono)', fontSize: 12 }}
            onChange={e => {
              const sec = Number(e.target.value);
              if (sec > 0) store.setUiFlag({ tlZoom: TL_PX_PER_TICK / sec, tlAutoScale: false });
            }}
          >
            {TL_SCALES.map(s => (
              <option key={s.sec} value={s.sec}>{s.label}</option>
            ))}
          </select>
          <button
            type="button"
            id="btn-tl-zoom-in"
            className="btn sm"
            aria-label="Tighten timeline scale"
            title="Finer ruler scale (Ctrl+Wheel up)"
            onClick={() => {
              const idx = Math.max(0, nearestScaleIdx(zoom) - 1);
              const s = TL_SCALES[idx]!;
              store.setUiFlag({ tlZoom: TL_PX_PER_TICK / s.sec, tlAutoScale: false });
            }}
          >+</button>
          <button
            type="button"
            id="btn-tl-fit"
            className="btn sm ghost"
            aria-label="Fit timeline to window"
            title="Fit full duration into visible timeline width"
            onClick={() => {
              const avail = (scrollRef.current?.clientWidth ?? 800) - labelW - 40;
              const next = Math.max(0.02, Math.min(240, avail / Math.max(10, duration)));
              store.setUiFlag({ tlZoom: next, tlAutoScale: false });
            }}
          >Fit</button>
          <button
            type="button"
            id="btn-tl-auto"
            className={`btn sm ${ui.tlAutoScale ? 'primary' : 'ghost'}`}
            aria-pressed={ui.tlAutoScale}
            aria-label={ui.tlAutoScale ? 'Auto scale timeline enabled' : 'Auto scale timeline disabled'}
            title="Auto-scale: picks the best tick scale for entering and editing operation times"
            onClick={() => {
              if (ui.tlAutoScale) {
                store.setUiFlag({ tlAutoScale: false });
              } else {
                store.setUiFlag({ tlAutoScale: true, tlZoom: autoZoom });
              }
            }}
          >Auto</button>
          <button
            type="button"
            id="chk-follow-playhead"
            className={`btn sm ${ui.followPlayhead ? 'primary' : 'ghost'}`}
            aria-pressed={ui.followPlayhead}
            aria-label={lang === 'fr' ? 'Suivre la tête de lecture' : 'Follow Playhead'}
            title={lang === 'fr' ? 'Suivre automatiquement la tête de lecture dans la timeline' : 'Automatically scroll timeline to follow the playhead'}
            onClick={() => store.setUiFlag({ followPlayhead: !ui.followPlayhead })}
          >⌖ {tr(lang, 'p1.tl.follow')}</button>
          <button
            type="button"
            id="btn-tl-group-station"
            className={`btn sm ${ui.tlGroupByStation ? 'primary' : 'ghost'}`}
            aria-pressed={ui.tlGroupByStation}
            title={lang === 'fr' ? 'Regrouper les opérations par station (ordre des stations)' : 'Group operations by station (station order)'}
            onClick={() => store.setUiFlag({ tlGroupByStation: !ui.tlGroupByStation })}
          >{tr(lang, 'p1.tl.groupStation')}</button>
        </div>
        {isMain ? (
          <div className="row" style={{ gap: 2, flexShrink: 0 }}>
            {isPopout ? (
              <button type="button" className="btn sm primary" id="btn-dock-timeline-popup" onClick={() => store.setUiFlag({ timelinePopout: 'docked' })} title="Dock Timeline back">↙ Dock</button>
            ) : (
              <>
                <span
                  className="btn sm ghost pane-chrome-icon"
                  data-pane-drag="timeline"
                  draggable
                  aria-label="Drag timeline pane"
                  title="Drag onto Video or Feed to swap pane positions"
                  style={{ cursor: 'grab', userSelect: 'none' }}
                  onDragStart={e => { e.dataTransfer.setData('text/ticktakt-pane', 'timeline'); e.dataTransfer.effectAllowed = 'move'; }}
                >⋮⋮</span>
                <button type="button" className="btn sm ghost pane-chrome-icon" id="btn-float-timeline" aria-label="Float timeline" onClick={() => store.setUiFlag({ timelinePopout: 'floating' })} title="Detach Timeline into a floating window">▣</button>
                <button type="button" className="btn sm ghost pane-chrome-icon" id="btn-detach-timeline" aria-label="Detach timeline" onClick={() => store.setUiFlag({ timelinePopout: 'window' })} title="Open Timeline in a separate 2nd window">🗗</button>
              </>
            )}
          </div>
        ) : null}
      </div>
      <div className="p1-tl" ref={scrollRef} id={id} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        onWheel={e => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          const delta = e.deltaY < 0 ? 1.2 : 0.82;
          const next = Math.max(0.02, Math.min(240, zoom * delta));
          if (Math.abs(next - zoom) > 1e-4) store.setUiFlag({ tlZoom: next, tlAutoScale: false });
        }}>
        <div ref={gridRef} style={{ width: width + labelW, position: 'relative' }}>
          <div style={{ display: 'flex', height: 24, position: 'sticky', top: 0, zIndex: 8, background: 'var(--panel-2)', borderBottom: '1px solid var(--border)' }}>
            <div className="tl-label" style={{ width: labelW, flex: 'none', background: 'var(--panel-2)', position: 'sticky', left: 0, zIndex: 9 }}>
              <b className="small">Operation</b>
              <div className="tl-col-resizer" role="separator" aria-label="Resize operation column" data-tip="Drag to widen or narrow lane names" onPointerDown={startColumnResize} />
            </div>
            <div style={{ position: 'relative', width, cursor: 'pointer' }} onClick={e => seekAt(e.clientX, e.currentTarget)} id="tl-ruler">
              {(() => {
                const step = tickStep(zoom);
                const count = Math.min(2000, Math.ceil(duration / step) + 1);
                return Array.from({ length: count }, (_, i) => {
                  const t = i * step;
                  const lbl = step < 1 ? timecode(t) : timecode(t).replace(/\.\d$/, '');
                  return (
                    <span key={i} className="tl-tick faint mono" style={{ left: t * zoom }}>{lbl}</span>
                  );
                });
              })()}
              <div className="playhead ruler-head" style={{ left: m.time * zoom }} />
            </div>
          </div>
          {(() => {
            const renderLane = (l: Lane) => {
              const h = l.rows * ROW_H + LANE_PAD * 2;
              const recording = l.opId ? !!ui.openCaptures[l.opId] : false;
              const op = l.opId ? opById.get(l.opId) : undefined;
              const laneSt = op?.defaultStationId ? stById.get(op.defaultStationId) : undefined;
              const isSmed = op ? isSmedOp(op) : false;
              const smedType = isSmed ? (op?.smedType === 'external' ? 'EXT' : 'INT') : '';
              const dropTarget = hoverLaneKey === l.key;
              const hasMultiVidDiff = l.totalStudyPieces > l.videoPieces;
              const visIdx = l.opId ? sortedIndex.get(l.opId) : undefined;
              const hotkey = visIdx !== undefined ? opHotkeyLetter(visIdx) : undefined;
              const hasSelected = l.obs.some(o => o.id === ui.selectedObsId || ui.selectedObsIds.includes(o.id));
              const smedBg = isSmed ? 'repeating-linear-gradient(-45deg, transparent 0 6px, color-mix(in srgb, var(--nnva) 8%, transparent) 6px 12px)' : undefined;
              const stLabel = laneSt ? (laneSt.code?.trim() || laneSt.name.trim().slice(0, 4)) : '';
              const stFull = laneSt ? (laneSt.code ? `${laneSt.code} — ${laneSt.name}` : laneSt.name) : '';
              return (
                <div
                  key={l.key}
                  ref={el => { if (el) laneRefs.current.set(l.key, el); else laneRefs.current.delete(l.key); }}
                  className={`tl-lane${recording ? ' rec' : ''}${hasSelected ? ' tl-lane-sel' : ''}`}
                  style={{ display: 'flex', height: h, borderBottom: '1px solid var(--border)', background: dropTarget ? 'color-mix(in srgb, var(--accent) 14%, transparent)' : smedBg }}
                >
                  <div className={`tl-label ${recording ? 'rec' : ''} ${hasSelected ? 'sel' : ''}`} style={{ width: labelW, flex: 'none', zIndex: 7, borderLeft: `3px solid ${isSmed ? 'var(--nnva)' : (laneSt?.color ?? l.color)}` }} id={`lane-${l.key}`} role={l.opId ? 'button' : undefined}
                    data-tip={l.opId ? `${l.label}${stFull ? ` @ ${stFull}` : ''}${hotkey ? ` [Key ${hotkey}]` : ''} — click to start/stop timing at playhead (${l.videoPieces} pcs / ${l.obs.length} obs on this video, ${l.totalStudyPieces} pcs / ${l.totalStudyObs} obs total)` : l.label}
                    onClick={() => { if (l.opId) store.toggleCapture(l.opId); }}>
                    {recording ? <span className="rec-dot" /> : <span className="dot" style={{ background: isSmed ? 'var(--nnva)' : l.color }} />}
                    {hotkey ? <span className="badge mono tl-keycap" data-tip={`Hotkey: ${hotkey}`}>{hotkey}</span> : visIdx !== undefined ? <span className="badge mono">#{visIdx + 1}</span> : null}
                    {laneSt ? (
                      <span
                        className="tl-st-pill mono"
                        data-lane-station={laneSt.id}
                        style={{ background: laneSt.color, color: readableFg(laneSt.color) }}
                        data-tip={stFull}
                      >
                        {stLabel}
                      </span>
                    ) : null}
                    <span className="tl-label-text">{l.label}</span>
                    {isSmed ? (
                      <span
                        className={`tl-smed-pill ${smedType === 'EXT' ? 'external' : 'internal'}`}
                        data-tip={smedType === 'EXT'
                          ? (lang === 'fr' ? 'SMED Externe (temps masqué)' : 'SMED External (running / masked)')
                          : (lang === 'fr' ? 'SMED Interne (machine à l’arrêt)' : 'SMED Internal (machine stopped)')}
                      >
                        {smedType === 'EXT' ? 'E' : 'I'}
                      </span>
                    ) : op?.scope === 'off_cycle' ? (
                      <span className="tl-smed-pill offcycle" data-tip={lang === 'fr' ? 'Opération hors-cycle' : 'Off-cycle operation'}>O</span>
                    ) : null}
                    <span className="faint small mono" style={{ flexShrink: 0 }} data-tip={`${l.videoPieces} pcs (${l.obs.length} obs) in active video · ${l.totalStudyPieces} pcs (${l.totalStudyObs} obs) total in study`}>
                      {`${hasMultiVidDiff ? `${l.videoPieces}/${l.totalStudyPieces}` : l.videoPieces} pcs`}
                    </span>
                    {op ? (
                      <button
                        type="button"
                        className="btn sm ghost tl-op-wrench"
                        data-op-wrench={op.id}
                        aria-label={`Configure ${op.name}`}
                        data-tip={`Configure ${op.code ? `${op.code} · ` : ''}${op.name}`}
                        onClick={e => {
                          e.stopPropagation();
                          store.setUiFlag({ editingOpId: ui.editingOpId === op.id ? undefined : op.id });
                        }}
                      >
                        <Icon name="wrench" size={12} />
                      </button>
                    ) : null}
                    <div className="tl-col-resizer" role="separator" aria-label="Resize operation column" data-tip="Drag to widen or narrow lane names" onPointerDown={startColumnResize} onClick={e => e.stopPropagation()} />
                  </div>
                  <div
                    style={{ position: 'relative', width }}
                    onPointerDown={e => {
                      if (e.target !== e.currentTarget || e.button !== 0) return;
                      lasso.current = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, moved: false };
                    }}
                    onClick={e => { if (e.target === e.currentTarget) seekAt(e.clientX, e.currentTarget); }}
                  >
                    {l.obs.map(o => {
                      const opx = opById.get(o.operationId);
                      const opr = oprById.get(o.operatorId);
                      const st = o.stationId ? stById.get(o.stationId) : undefined;
                      const overrideSt = (o.stationId && o.stationId !== opx?.defaultStationId) ? st : undefined;
                      const overrideLabel = overrideSt ? (overrideSt.code?.trim() || overrideSt.name.trim().slice(0, 4)) : '';
                      const bg = isSmed ? 'var(--nnva)' : operatorColor(o.operatorId);
                      const fg = isSmed ? 'var(--bar-fg-nnva)' : readableFg(bg ?? '#64748b');
                      const sel = ui.selectedObsId === o.id || selectedSet.has(o.id);
                      const isMasked = !!(o.maskedOnce || o.maskedByMachineOpId || opx?.maskedByMachineOpId || (opx?.maskedByMachineOpIds?.length ?? 0) > 0);
                      const qStatus = o.qualityStatus;
                      const qLabel = qStatus === 'scrap' ? (lang === 'fr' ? ' · REBUT' : ' · SCRAP') : qStatus === 'rework' ? ' · REWORK' : '';
                      const tip = `${opx?.name ?? ''} · ${opr?.name ?? ''}${st ? ` @ ${st.name}` : ''} · ${timecode(o.startSec)} → ${timecode(o.endSec)} (${(o.endSec - o.startSec).toFixed(1)}s)${isSmed ? ` · SMED ${smedType}` : ''}${isMasked ? ' · Masked' : ''}${qLabel}${o.mudaTagIds.length ? ` · Muda (${o.mudaTagIds.length})` : ''}${o.kaizenNote ? ` · "${o.kaizenNote}"` : ''}`;
                      return (
                        <div key={o.id} className={`tl-bar ${sel ? 'sel' : ''} ${o.excluded ? 'excl' : ''} ${isMasked ? 'masked-bar' : ''} ${isSmed ? 'smed-bar' : ''} ${qStatus === 'rework' ? 'quality-rework' : qStatus === 'scrap' ? 'quality-scrap' : ''}`} data-obs={o.id}
                          style={{ left: o.startSec * zoom, width: Math.max(3, (o.endSec - o.startSec) * zoom), top: LANE_PAD + o.row * ROW_H, height: ROW_H - 4, background: bg, color: fg, lineHeight: `${ROW_H - 6}px` }}
                          data-tip={tip}
                          onPointerDown={e => startDrag(e, o, 'move', l.key)}
                          onDoubleClick={() => {
                            const mode = 'replace';
                            store.selectObservation(o.id, mode, orderedObsIds, ui.sidePanelHidden && !onSelectObs);
                            onSelectObs?.(o.id);
                            store.media.seek(o.startSec);
                          }}>
                          {qStatus === 'scrap' ? '✕ ' : qStatus === 'rework' ? '↺ ' : null}{isSmed ? <><Icon name="bolt" size={9} />{' '}</> : null}{isMasked ? 'M ' : null}{o.segmentGroupId ? <><Icon name="link" size={9} />{' '}</> : null}{o.mudaTagIds.length ? <><Icon name="alert" size={9} />{' '}</> : null}{overrideSt ? <span className="tl-bar-st-override" data-obs-st-override={overrideSt.id}>@{overrideLabel} </span> : null}{(o.endSec - o.startSec).toFixed(1)}
                          {sel ? <><span className="handle" style={{ left: 0 }} onPointerDown={e => startDrag(e, o, 'start', l.key)} /><span className="handle" style={{ right: 0 }} onPointerDown={e => startDrag(e, o, 'end', l.key)} /></> : null}
                        </div>
                      );
                    })}
                    {l.opId && ui.openCaptures[l.opId] ? (() => {
                      const oc = ui.openCaptures[l.opId]!;
                      const invalid = m.time < oc.startSec;
                      return (
                        <div
                          className={`tl-open${invalid ? ' invalid' : ''}${oc.qualityStatus === 'rework' ? ' quality-rework' : oc.qualityStatus === 'scrap' ? ' quality-scrap' : ''}`}
                          style={{ left: Math.min(oc.startSec, m.time) * zoom, width: Math.max(4, Math.abs(m.time - oc.startSec) * zoom), top: LANE_PAD, height: ROW_H - 4 }}
                        >
                          {invalid ? <span>{tr(lang, 'p1.tl.beforeStart')}</span> : null}
                        </div>
                      );
                    })() : null}
                    <div className="playhead" style={{ left: m.time * zoom }} />
                  </div>
                </div>
              );
            };

            if (!ui.tlGroupByStation) {
              return lanes.map(renderLane);
            }

            return stationGroups.map(g => {
              const collapsed = collapsedStations.includes(g.key);
              const isIsolated = !!g.stationId && ui.filterStationIds.length === 1 && ui.filterStationIds[0] === g.stationId;
              const headerTitle = g.code ? `${g.code} — ${g.name}` : g.name;
              return (
                <Fragment key={`st-grp:${g.key}`}>
                  <div className="tl-station-hdr" data-station-group={g.key} style={{ display: 'flex', height: 26, borderBottom: '1px solid var(--border)' }}>
                    <div className="tl-station-hdr-label" style={{ width: labelW, flex: 'none', position: 'sticky', left: 0, zIndex: 7, borderLeft: `3px solid ${g.color}` }}>
                      <button
                        type="button"
                        className="tl-station-toggle-btn"
                        data-station-toggle={g.key}
                        aria-expanded={!collapsed}
                        onClick={() => setCollapsedStations(prev => (prev.includes(g.key) ? prev.filter(k => k !== g.key) : [...prev, g.key]))}
                      >
                        <span className="mono" style={{ fontSize: '0.72rem', opacity: 0.8 }}>{collapsed ? '▸' : '▾'}</span>
                        <span className="dot" style={{ background: g.color }} />
                        {collapsed && g.hasRecording ? <span className="rec-dot" /> : null}
                        <span className="tl-station-hdr-name">{headerTitle}</span>
                      </button>
                      <span className="faint small mono" style={{ flexShrink: 0 }}>{`${g.lanes.length} ops · ${g.totalVideoPieces} pcs`}</span>
                      {g.stationId ? (
                        <button
                          type="button"
                          className={`btn sm tl-station-filter-btn ${isIsolated ? 'primary' : 'ghost'}`}
                          data-station-filter={g.stationId}
                          aria-pressed={isIsolated}
                          aria-label={isIsolated ? tr(lang, 'p1.tl.clearStationFilter') : tr(lang, 'p1.tl.isolateStation')}
                          data-tip={isIsolated ? tr(lang, 'p1.tl.clearStationFilter') : tr(lang, 'p1.tl.isolateStation')}
                          onClick={e => {
                            e.stopPropagation();
                            store.setUiFlag({
                              filterStationIds: isIsolated ? [] : [g.stationId!],
                              filterByStation: false,
                            });
                          }}
                        >
                          <Icon name="filter" size={11} />
                        </button>
                      ) : null}
                    </div>
                    <div style={{ width, flex: 'none', position: 'relative', background: `color-mix(in srgb, ${g.color} 6%, var(--panel-2))` }}>
                      <div className="playhead" style={{ left: m.time * zoom }} />
                    </div>
                  </div>
                  {!collapsed ? g.lanes.map(renderLane) : null}
                </Fragment>
              );
            });
          })()}
          {lassoBox ? <div className="tl-lasso" id="tl-lasso" style={lassoBox} /> : null}
          {lanes.length === 0 ? (
            <div className="empty row" style={{ gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
              <span>{tr(lang, 'p1.tl.empty')}</span>
              <button type="button" className="btn sm primary" id="btn-tl-empty-add-op" onClick={() => setAddingOp(true)}>
                {tr(lang, 'p1.cap.op')}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  if (isMain && ui.timelinePopout === 'floating') {
    return createPortal(
      <FloatingPopup
        id="timeline-float-popup"
        className="floating-popup-flush"
        title={`⏱ Timeline · ${project.name}`}
        onClose={() => store.setUiFlag({ timelinePopout: 'docked' })}
        defaultPos={{ x: 260, y: 360 }}
        defaultSize={{ w: 920, h: 420 }}
        minSize={{ w: 460, h: 260 }}
      >
        {timelineContent}
      </FloatingPopup>,
      document.body,
    );
  }
  if (isMain && ui.timelinePopout === 'window') {
    return popoutHost ? createPortal(timelineContent, popoutHost) : null;
  }
  return timelineContent;
}

const TL_PX_PER_TICK = 80;

const TL_SCALES: readonly { sec: number; label: string }[] = [
  { sec: 0.5, label: '0,5s' },
  { sec: 1, label: '1s' },
  { sec: 5, label: '5s' },
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '1m' },
  { sec: 300, label: '5m' },
  { sec: 1800, label: '30m' },
];

function nearestScaleIdx(zoom: number): number {
  const targetSec = TL_PX_PER_TICK / Math.max(0.01, zoom);
  const logTarget = Math.log(targetSec);
  let best = 0;
  let bestDist = Infinity;
  for (let i = 0; i < TL_SCALES.length; i++) {
    const dist = Math.abs(Math.log(TL_SCALES[i]!.sec) - logTarget);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

function tickStep(zoom: number): number {
  return TL_SCALES[nearestScaleIdx(zoom)]!.sec;
}

export function computeAutoScaleZoom(
  observations: readonly Observation[],
  activeVideoId: string,
  operations: readonly { manualLrtOverrideSec?: number }[] = [],
): number {
  const fromVideo = observations
    .filter(o => o.videoId === activeVideoId && !o.excluded && o.endSec - o.startSec > 0.05)
    .map(o => o.endSec - o.startSec);
  const fromProject = fromVideo.length
    ? fromVideo
    : observations
      .filter(o => !o.excluded && o.endSec - o.startSec > 0.05)
      .map(o => o.endSec - o.startSec);
  const durations = fromProject.length
    ? fromProject
    : operations
      .map(op => op.manualLrtOverrideSec ?? 0)
      .filter(d => d > 0.05);

  let medSec = 5;
  if (durations.length > 0) {
    const sorted = [...durations].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    medSec = sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
  }
  const targetZoom = 75 / Math.max(0.2, medSec);
  const scale = TL_SCALES[nearestScaleIdx(targetZoom)]!;
  return TL_PX_PER_TICK / scale.sec;
}
