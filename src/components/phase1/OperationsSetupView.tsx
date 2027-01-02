import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import {
  addMudaTag, addOperation, addSimStep, addStation, convertOperationKind, defaultFrequency, deleteOperation, deleteSimStep,
  getOperationKind, parseOffCycleCsv, renumberAutoOperationCodes, reorderOperation, sortedOps, touch, updateOperation, updateSimStep,
  type OperationKind,
} from '../../state/actions';
import { detectTopologySuggestions, getOpMaskMachineIds, wouldCreateMachineMaskCycle } from '../../engine/topology';
import { uid } from '../../data/defaults';
import { downloadMatrixTemplate, type MatrixLayoutMode } from '../../export/matrixImport';
import { Card, Seg, pageTitle } from '../common';
import { Icon } from '../Icons';
import { MachineMaskPicker } from '../MachineMaskPicker';
import { OperationAdvancedFields } from './SmartInspectorPanel';
import { mudaTagLabel } from '../../utils/i18n';
import type { BatchMode, Category, FlowGroup, Operation } from '../../types/domain';

interface ColumnFilters {
  code: string;
  kind: string;
  catOrSmed: string;
  name: string;
  stationId: string;
  operatorId: string;
  locationId: string;
  batchMode: string;
  masked: string;
  pcs: string;
}

const EMPTY_FILTERS: ColumnFilters = {
  code: '',
  kind: '',
  catOrSmed: '',
  name: '',
  stationId: '',
  operatorId: '',
  locationId: '',
  batchMode: '',
  masked: '',
  pcs: '',
};

function matchesNumExpr(val: number, expr: string): boolean {
  const q = expr.trim();
  if (!q) return true;
  if (q.startsWith('>=')) return val >= Number(q.slice(2));
  if (q.startsWith('<=')) return val <= Number(q.slice(2));
  if (q.startsWith('>')) return val > Number(q.slice(1));
  if (q.startsWith('<')) return val < Number(q.slice(1));
  if (q.startsWith('=')) return val === Number(q.slice(1));
  return String(val).includes(q);
}

export function OperationsSetupView() {
  const { project, ui, store } = useStudy();
  const sim = project.kaizen.active;
  const matrixRef = useRef<HTMLInputElement>(null);
  const [matrixMode, setMatrixMode] = useState<MatrixLayoutMode>('sequential');
  const [name, setName] = useState('');
  const [csv, setCsv] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [drawerOpId, setDrawerOpId] = useState<string | null>(null);
  const [manualDur, setManualDur] = useState('');
  const [keepChained, setKeepChained] = useState(true);
  const manualDurRef = useRef<HTMLInputElement>(null);
  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragArmedId, setDragArmedId] = useState<string | null>(null);
  const [newMudaName, setNewMudaName] = useState('');
  const [flowOpen, setFlowOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [cloneStationIds, setCloneStationIds] = useState<string[]>([]);
  const [cloneKind, setCloneKind] = useState<'or_parallel' | 'parallel_lines' | 'and_assembly' | 'and_split'>('or_parallel');

  const ops = useMemo(() => sortedOps(project), [project]);
  const machineOps = useMemo(() => ops.filter(o => o.category === 'MACHINE'), [ops]);
  const simSteps = project.kaizen.simSteps ?? [];
  const lang = ui.prefs.lang ?? 'en';
  const suggestions = useMemo(() => detectTopologySuggestions(project), [project]);
  const activeFlowGroups = sim && project.kaizen.simFlowGroups !== undefined
    ? (project.kaizen.simFlowGroups ?? [])
    : (project.flowGroups ?? []);
  const activeConwip = sim && project.kaizen.simConwipPallets !== undefined
    ? (project.kaizen.simConwipPallets ?? undefined)
    : project.conwipPallets;

  const obsStatsByOp = useMemo(() => {
    const map = new Map<string, { totalObs: number; vidObs: number; totalPieces: number; vidPieces: number }>();
    for (const op of ops) {
      map.set(op.id, { totalObs: 0, vidObs: 0, totalPieces: 0, vidPieces: 0 });
    }
    for (const x of project.observations) {
      const s = map.get(x.operationId);
      if (!s) continue;
      s.totalObs += 1;
      const isVid = x.videoId === ui.activeVideoId;
      if (isVid) s.vidObs += 1;
      if (!x.excluded) {
        const pcs = Math.max(1, Math.round(x.batchSize || 1));
        s.totalPieces += pcs;
        if (isVid) s.vidPieces += pcs;
      }
    }
    return map;
  }, [ops, project.observations, ui.activeVideoId]);

  const hasActiveFilters = Object.values(filters).some(v => v.trim() !== '');

  const filteredOps = useMemo(() => {
    if (!hasActiveFilters) return ops;
    const codeQ = filters.code.trim().toLowerCase();
    const nameQ = filters.name.trim().toLowerCase();
    return ops.filter(op => {
      const kind = getOperationKind(op);
      const smed = kind === 'smed';
      const catVal = smed ? (op.smedType ?? 'internal') : op.category;
      const stats = obsStatsByOp.get(op.id) ?? { totalObs: 0, vidObs: 0, totalPieces: 0, vidPieces: 0 };

      if (codeQ && !(op.code || '').toLowerCase().includes(codeQ)) return false;
      if (filters.kind && kind !== filters.kind) return false;
      if (filters.catOrSmed && catVal !== filters.catOrSmed) return false;
      if (nameQ && !op.name.toLowerCase().includes(nameQ)) return false;
      if (filters.stationId === '__none__' ? !!op.defaultStationId : filters.stationId && op.defaultStationId !== filters.stationId) return false;
      if (filters.operatorId === '__none__' ? !!op.defaultOperatorId : filters.operatorId && op.defaultOperatorId !== filters.operatorId) return false;
      if (filters.locationId === '__none__' ? !!op.defaultLocationId : filters.locationId && op.defaultLocationId !== filters.locationId) return false;
      if (filters.batchMode && op.batchMode !== filters.batchMode) return false;
      if (filters.masked === '__any__' ? getOpMaskMachineIds(op).length === 0 : filters.masked === '__none__' ? getOpMaskMachineIds(op).length > 0 : filters.masked && !getOpMaskMachineIds(op).includes(filters.masked)) return false;
      if (filters.pcs && !matchesNumExpr(stats.totalPieces, filters.pcs)) return false;
      return true;
    });
  }, [ops, filters, hasActiveFilters, obsStatsByOp]);

  const setFilter = <K extends keyof ColumnFilters>(k: K, v: ColumnFilters[K]) =>
    setFilters(prev => ({ ...prev, [k]: v }));

  const add = (scope: Operation['scope']) => {
    store.commit(p => addOperation(p, {
      name,
      scope,
      category: scope === 'off_cycle' ? 'NNVA' : 'VA',
      batchMode: scope === 'off_cycle' ? 'periodic' : 'one_piece',
      defaultOperatorId: ui.activeOperatorId || undefined,
      defaultStationId: ui.activeStationId,
      defaultLocationId: ui.activeLocationId,
    }).project);
    setName('');
  };

  const addSmed = () => {
    store.quickAddSmedOperation(name || `Changeover step ${ops.filter(o => getOperationKind(o) === 'smed').length + 1}`);
    setName('');
  };

  const toggleAdv = (id: string) => setDrawerOpId(cur => (cur === id ? null : id));
  const drawerOp = useMemo(() => (drawerOpId ? ops.find(o => o.id === drawerOpId) ?? null : null), [drawerOpId, ops]);
  useEffect(() => {
    if (!drawerOp) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOp]);

  const hasAdvancedData = (op: Operation) =>
    !!(op.defaultBatchSize > 1 || op.manualLrtOverrideSec !== undefined
      || op.predecessorIds?.length || op.mostCode || op.ergo || op.sop?.snapshotDataUrl
      || op.ratingPctOverride !== undefined || op.pfdPctOverride !== undefined || op.fixedStation || op.kaizenNote.trim());

  const fr = (ui.prefs.lang ?? 'en') === 'fr';
  return (
    <div className="col" id="view-ops_setup" style={{ gap: 12 }}>
      {pageTitle(
        fr ? 'Opérations & Gamme' : 'Operations & Steps',
        fr ? 'Opérations cycliques & SMED, précédences, codes MOST & risque ergonomique' : 'Cyclic & SMED operations, precedence, MOST codes & ergonomic risk setup',
        'ops_setup',
        true,
      )}
      <div className="card">
        <header>
          <b>{fr ? 'Opérations' : 'Operations'} ({ops.length}{simSteps.length > 0 ? ` + ${simSteps.length} Sim` : ''})</b>
          {sim ? <span className="badge warn" style={{ marginLeft: 8 }}><Icon name="flask" size={11} /> Simulation ({simSteps.length})</span> : null}
          <span className="spacer" />
          <label className="row small" style={{ gap: 4, whiteSpace: 'nowrap' }}>
            <span>Takt (s)</span>
            <input
              id="in-p1-takt"
              type="number"
              min={0.5}
              step="0.5"
              style={{ width: 86 }}
              aria-label="Target Takt time (seconds)"
              value={sim ? (project.kaizen.simTaktSec ?? project.takt.taktSeconds) : project.takt.taktSeconds}
              onChange={e => {
                const n = Number(e.target.value);
                if (!Number.isFinite(n) || n <= 0) return;
                if (sim) {
                  store.commit(p => ({ ...p, kaizen: { ...p.kaizen, simTaktSec: n } }), 'p1:simtakt');
                } else {
                  store.commit(p => ({ ...p, takt: { ...p.takt, mode: 'direct', taktSeconds: n } }), 'p1:takt');
                }
              }}
            />
          </label>
          {!sim && hasActiveFilters ? (
            <>
              <span className="badge mono">{filteredOps.length} / {ops.length} {fr ? 'affichées' : 'shown'}</span>
              <button type="button" className="btn sm" id="btn-reset-op-filters" onClick={() => setFilters(EMPTY_FILTERS)}>
                ✕ {fr ? 'Réinitialiser filtres' : 'Reset filters'}
              </button>
            </>
          ) : null}
          <button type="button" className={`btn sm ${flowOpen || activeFlowGroups.length > 0 || activeConwip ? 'primary' : ''}`} id="btn-flow-structure" onClick={() => setFlowOpen(o => !o)}>
            ⑂ {fr ? 'Flux parallèle / Cloner' : 'Parallel Flow / Clone'}{activeFlowGroups.length ? ` (${activeFlowGroups.length})` : ''}
          </button>
          <button type="button" className="btn sm" id="btn-ops-open-layout" onClick={() => store.setView('layout')}>
            <Icon name="map" size={13} /> {fr ? 'Plan d’atelier & Ligne →' : 'Shopfloor & Line Setup →'}
          </button>
        </header>

        {suggestions.length > 0 ? (
          <div className="row wrap" id="auto-inference-chips" style={{ gap: 6, padding: '6px 14px', borderBottom: '1px solid var(--border)', background: 'var(--panel-2)' }}>
            {suggestions.length > 2 ? (
              <div className="row wrap" style={{ width: '100%', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="small">
                  💡 <b>{suggestions.length}</b> {fr ? 'suggestions topologiques détectées' : 'topology suggestions detected'}
                </span>
                <button
                  type="button"
                  id="btn-toggle-suggestions"
                  className="btn sm ghost"
                  onClick={() => setSuggestionsOpen(o => !o)}
                >
                  {suggestionsOpen
                    ? (fr ? 'Masquer ▴' : 'Hide ▴')
                    : (fr ? 'Afficher ▾' : 'Show ▾')}
                </button>
              </div>
            ) : null}
            {(suggestions.length <= 2 || suggestionsOpen) ? suggestions.map(sug => {
              const sTitle = fr ? sug.title : (sug.titleEn ?? sug.title);
              const sDetail = fr ? sug.detail : (sug.detailEn ?? sug.detail);
              const sPreview = fr ? sug.previewFr : sug.previewEn;
              return (
              <div key={sug.id} className="row wrap" style={{ gap: 6, padding: '4px 10px', borderRadius: 12, border: '1px solid var(--warn)', background: 'var(--panel)' }}>
                <div className="col" style={{ gap: 1 }}>
                  <span className="small">💡 <b>{sTitle}</b> — {sDetail}</span>
                  {sPreview ? <span className="small faint" style={{ fontSize: 11 }}>{sPreview}</span> : null}
                </div>
                <button
                  type="button"
                  className="btn sm primary"
                  style={{ minHeight: 24, padding: '1px 7px' }}
                  onClick={() => {
                    if (sug.kind === 'multi_manned' && sug.targetId) {
                      store.commit(p => touch({ ...p, stations: p.stations.map(s => (s.id === sug.targetId ? { ...s, workMode: 'multi_manned' } : s)) }));
                    } else if (sug.kind === 'auto_masking' && sug.targetId && sug.secondaryId) {
                      store.commit(p => updateOperation(p, sug.targetId!, { maskedByMachineOpId: sug.secondaryId! }));
                    } else if (sug.kind === 'branch_flow') {
                      setFlowOpen(true);
                    } else if (sug.kind === 'welch_drift' && sug.targetId) {
                      store.addPdcaAction({
                        title: sTitle,
                        source: 'yamazumi',
                        operationIds: [sug.targetId],
                        reductionMode: 'pct',
                        reductionValue: 15,
                      }, { openPdca: true });
                    }
                  }}
                >
                  {fr ? '✓ Appliquer' : '✓ Apply'}
                </button>
                <button
                  type="button"
                  className="btn sm ghost"
                  aria-label={`Dismiss ${sug.title}`}
                  style={{ minHeight: 24, minWidth: 24, padding: '0 4px' }}
                  onClick={() => store.commit(p => touch({ ...p, dismissedSuggestions: [...(p.dismissedSuggestions ?? []), sug.id] }))}
                >
                  ×
                </button>
              </div>
              );
            }) : null}
          </div>
        ) : null}

        {flowOpen ? (
          <div className="body col" id="flow-structure-panel" style={{ gap: 10, borderBottom: '1px solid var(--border)', background: 'var(--panel-2)' }}>
            <div className="row wrap" style={{ gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
              <b>{(ui.prefs.lang ?? 'en') === 'fr' ? '⑂ Structurer un flux parallèle / Cloner une branche (Levier 2)' : '⑂ Parallel Flow / Clone Branch (Lever 2)'}</b>
              <label className="row small" style={{ gap: 6 }}>
                <span>{(ui.prefs.lang ?? 'en') === 'fr' ? 'Boucle fermée CONWIP (palettes W) :' : 'Closed-loop CONWIP (pallets W):'}</span>
                <input
                  id="in-conwip-pallets"
                  type="number"
                  min={0}
                  max={1000}
                  placeholder="Ouvert"
                  aria-label="CONWIP pallets W"
                  style={{ width: 72 }}
                  value={activeConwip ?? ''}
                  onChange={e => {
                    const raw = e.target.value.trim();
                    const n = raw === '' ? undefined : Math.max(1, Math.floor(Number(raw) || 0));
                    if (sim) {
                      store.commit(p => ({ ...p, kaizen: { ...p.kaizen, simConwipPallets: n ?? null } }), 'simconwip');
                    } else {
                      store.commit(p => touch({ ...p, conwipPallets: n }), 'conwip');
                    }
                  }}
                />
              </label>
                <button
                  type="button"
                  id="btn-ops-open-studio"
                  className="btn sm"
                  onClick={() => store.setView('studio')}
                >
                  {lang === 'fr' ? '⑂ Ouvrir Studio Flux (2..N branches) →' : '⑂ Open Flow Studio (2..N branches) →'}
                </button>
            </div>
            {!sim && project.stations.length > 0 ? (
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                <span className="small muted">{lang === 'fr' ? '1. Postes source à cloner :' : '1. Source stations to clone:'}</span>
                {project.stations.map(st => {
                  const sel = cloneStationIds.includes(st.id);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      className={`chip ${sel ? 'on' : ''}`}
                      onClick={() => setCloneStationIds(prev => (sel ? prev.filter(x => x !== st.id) : [...prev, st.id]))}
                    >
                      {st.code || st.name}
                    </button>
                  );
                })}
                <Seg
                  label={lang === 'fr' ? 'Type de jonction' : 'Flow kind'}
                  value={cloneKind}
                  onChange={setCloneKind}
                  options={[
                    { v: 'or_parallel', l: lang === 'fr' ? 'OU (÷2)' : 'OR (÷2)' },
                    { v: 'parallel_lines', l: lang === 'fr' ? 'Jumelles (∥)' : 'Twin (∥)' },
                    { v: 'and_assembly', l: lang === 'fr' ? 'ET (Kitting)' : 'AND (Kitting)' },
                    { v: 'and_split', l: lang === 'fr' ? 'Split (1→N)' : 'Split (1→N)' },
                  ]}
                />
                <button
                  type="button"
                  id="btn-clone-branch"
                  className="btn sm primary"
                  disabled={cloneStationIds.length === 0}
                  onClick={() => {
                    const srcStIds = [...cloneStationIds];
                    const isShareKind = cloneKind === 'or_parallel' || cloneKind === 'parallel_lines';
                    store.commit(p => {
                      let next = p;
                      const stMap = new Map<string, string>();
                      const clonedStationIds: string[] = [];
                      for (const sid of srcStIds) {
                        const srcSt = next.stations.find(s => s.id === sid);
                        if (!srcSt) continue;
                        const added = addStation(next, `${srcSt.name} bis`);
                        next = added.project;
                        stMap.set(sid, added.item.id);
                        clonedStationIds.push(added.item.id);
                      }
                      const opMap = new Map<string, string>();
                      const srcOps = next.operations.filter(o => o.scope === 'cyclic' && o.defaultStationId && stMap.has(o.defaultStationId));
                      const newOps: Operation[] = [];
                      for (const o of srcOps) {
                        const newId = uid('op');
                        opMap.set(o.id, newId);
                        newOps.push({
                          ...o,
                          id: newId,
                          name: `${o.name} bis`,
                          code: '',
                          defaultStationId: stMap.get(o.defaultStationId!) ?? o.defaultStationId,
                          sameProcessAsOpId: o.sameProcessAsOpId ?? o.id,
                          sequenceOrder: next.operations.length + newOps.length,
                        });
                      }
                      for (const no of newOps) {
                        if (no.predecessorIds?.length) {
                          no.predecessorIds = no.predecessorIds.map(pid => opMap.get(pid) ?? pid);
                        }
                      }
                      const fg: FlowGroup = {
                        id: uid('fg'),
                        name: cloneKind === 'or_parallel' ? 'Branches parallèles OU' : cloneKind === 'parallel_lines' ? 'Lignes jumelles PALBP' : cloneKind === 'and_split' ? 'Désassemblage 1→N' : 'Sous-assemblage ET',
                        kind: cloneKind,
                        branches: [
                          { id: uid('fb'), name: 'Branche 1', stationIds: srcStIds, ...(isShareKind ? { flowShare: 0.5 } : { qtyPerUnit: 1 }) },
                          { id: uid('fb'), name: 'Branche 2 (bis)', stationIds: clonedStationIds, ...(isShareKind ? { flowShare: 0.5 } : { qtyPerUnit: 1 }) },
                        ],
                      };
                      next = renumberAutoOperationCodes(touch({
                        ...next,
                        operations: [...next.operations, ...newOps],
                        flowGroups: [...(next.flowGroups ?? []), fg],
                      }));
                      return next;
                    });
                    setCloneStationIds([]);
                    store.toast(lang === 'fr' ? 'Branche clonée et liée (SOP + test Welch actifs)' : 'Branch cloned & linked (SOP + Welch active)');
                  }}
                >
                  ⑂ Cloner &amp; Structurer
                </button>
              </div>
            ) : null}
            {activeFlowGroups.length > 0 ? (
              <div className="row wrap" style={{ gap: 6 }}>
                {activeFlowGroups.map(fg => (
                  <span key={fg.id} className="badge accent" style={{ gap: 6 }}>
                    <b>{fg.kind === 'or_parallel' ? 'OU (÷)' : 'ET (+ Kitting)'}</b> · {fg.name} ({fg.branches.length} branches)
                    <button
                      type="button"
                      className="btn sm ghost"
                      aria-label={`Remove flow group ${fg.name}`}
                      style={{ minHeight: 20, minWidth: 20, padding: '0 4px' }}
                      onClick={() => {
                        const next = activeFlowGroups.filter(x => x.id !== fg.id);
                        if (sim) {
                          store.commit(p => ({ ...p, kaizen: { ...p.kaizen, simFlowGroups: next.length ? next : null } }));
                        } else {
                          store.commit(p => touch({ ...p, flowGroups: next }));
                        }
                      }}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {sim ? (
          <div className="body col" style={{ gap: 12 }} id="ops-sim-panel">
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
              <span className="small muted">
                Add virtual Kaizen operations (<b>Sim Steps</b>) without modifying your measured baseline. Reflected live in <b>Yamazumi</b> and <b>Mini-VSM</b>.
              </span>
              <span className="spacer" />
              <button
                type="button"
                className="btn sm primary"
                id="btn-ops-add-sim-step"
                onClick={() => store.commit(p => addSimStep(p).project)}
              >
                ＋ Add Sim Operation
              </button>
            </div>

            {simSteps.length > 0 ? (
              <div className="tablewrap">
                <table className="t" id="sim-ops-table">
                  <thead>
                    <tr>
                      <th>Sim Operation Name</th>
                      <th>Station</th>
                      <th>Operator</th>
                      <th>Category</th>
                      <th>Duration (s)</th>
                      <th>Insert After</th>
                      <th style={{ width: 52 }}>Del</th>
                    </tr>
                  </thead>
                  <tbody>
                    {simSteps.map(s => (
                      <tr key={s.id} data-sim-step={s.id}>
                        <td>
                          <input
                            type="text"
                            className="inline-input"
                            aria-label="Sim step name"
                            value={s.name}
                            onChange={e => store.commit(p => updateSimStep(p, s.id, { name: e.target.value }), `simstep:${s.id}`)}
                          />
                        </td>
                        <td>
                          <select
                            aria-label="Sim step station"
                            value={s.stationId ?? ''}
                            onChange={e => store.commit(p => updateSimStep(p, s.id, { stationId: e.target.value || undefined, stationName: e.target.value ? undefined : (s.stationName || s.name) }))}
                          >
                            <option value="">New virtual station</option>
                            {project.stations.map(st => <option key={st.id} value={st.id}>{st.code || st.name}</option>)}
                            {(project.kaizen.simStations ?? []).map(st => <option key={st.id} value={st.id}>[Sim] {st.code || st.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <select
                            aria-label="Sim step operator"
                            value={s.operatorId ?? ''}
                            onChange={e => store.commit(p => updateSimStep(p, s.id, { operatorId: e.target.value || undefined }))}
                          >
                            <option value="">Unassigned</option>
                            {project.operators.map(o => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}
                            {(project.kaizen.simOperators ?? []).map(o => <option key={o.id} value={o.id}>[Sim] {o.code || o.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <select
                            aria-label="Sim step category"
                            value={s.category}
                            onChange={e => store.commit(p => updateSimStep(p, s.id, { category: e.target.value as Category }))}
                          >
                            <option value="VA">VA</option>
                            <option value="NNVA">NNVA</option>
                            <option value="MUDA">MUDA</option>
                            <option value="MACHINE">MACH</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0.1}
                            step="0.5"
                            style={{ width: 80 }}
                            aria-label="Sim step duration"
                            value={s.durationSec}
                            onChange={e => {
                              const n = Number(e.target.value);
                              if (Number.isFinite(n) && n > 0) store.commit(p => updateSimStep(p, s.id, { durationSec: n }), `simstep:dur:${s.id}`);
                            }}
                          />
                        </td>
                        <td>
                          <select
                            aria-label="Insert after step"
                            value={s.insertAfterOpId ?? ''}
                            onChange={e => store.commit(p => updateSimStep(p, s.id, { insertAfterOpId: e.target.value || undefined }))}
                          >
                            <option value="">End of line</option>
                            {ops.filter(o => o.scope === 'cyclic').map(o => <option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}
                            {simSteps.filter(x => x.id !== s.id).map(x => <option key={x.id} value={x.id}>[Sim] {x.name}</option>)}
                          </select>
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn sm ghost"
                            data-promote-sim-step={s.id}
                            title="Passer cette étape virtuelle en opération réelle à chronométrer"
                            onClick={() => store.promoteSimEntityToMeasured('step', s.id)}
                          >
                            Passer en réel
                          </button>
                          <button
                            type="button"
                            className="btn sm ghost danger"
                            aria-label="Delete sim step"
                            onClick={() => store.commit(p => deleteSimStep(p, s.id))}
                          >
                            <Icon name="trash" size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="empty">No simulated operations yet — click <b>＋ Add Sim Operation</b> above to add a future-state step without altering your measured baseline.</p>
            )}

            <details>
              <summary className="small muted" style={{ cursor: 'pointer' }}>
                Measured baseline reference ({ops.length} operations · read-only in Simulation)
              </summary>
              <div className="tablewrap" style={{ marginTop: 8 }}>
                <table className="t">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Type</th>
                      <th>Cat</th>
                      <th>Designation</th>
                      <th>Station</th>
                      <th>Operator</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ops.map(op => {
                      const st = project.stations.find(s => s.id === op.defaultStationId);
                      const opr = project.operators.find(o => o.id === op.defaultOperatorId);
                      return (
                        <tr key={op.id}>
                          <td className="mono">{op.code}</td>
                          <td>{getOperationKind(op).toUpperCase()}</td>
                          <td>{op.category}</td>
                          <td>{op.name}</td>
                          <td>{st?.code || st?.name || '—'}</td>
                          <td>{opr?.code || opr?.name || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        ) : (
          <div className="body col" style={{ gap: 10 }}>
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
              <span className="small muted">
                {fr
                  ? <>Glissez <span className="mono">⋮⋮</span> pour réordonner — codes auto (<span className="mono">E1…</span>, <span className="mono">OFF1…</span>, <span className="mono">SMED1…</span>). Cliquez sur une ligne ou <b>✎</b> pour ouvrir le panneau détaillé (Lot, Masqué, Saisie manuelle, PERT, MOST).</>
                  : <>Drag <span className="mono">⋮⋮</span> to reorder — auto codes (<span className="mono">E1…</span>, <span className="mono">OFF1…</span>, <span className="mono">SMED1…</span>). Click a badge or <b>✎</b> to open the detail drawer (Batch, Masked, Manual duration, PERT, MOST).</>}
              </span>
            </div>

            <div className={`ops-workspace-grid ${drawerOp ? 'has-drawer' : ''}`}>
              <div className="tablewrap ops-table-wrap" style={{ overflowX: 'visible' }}>
                <table className="t" id="ops-inline-table" style={{ width: '100%', tableLayout: 'fixed' }}>
                  <thead>
                    <tr>
                      <th style={{ width: 32 }} aria-label={fr ? 'Réordonner' : 'Reorder'}>⋮⋮</th>
                      <th style={{ width: 58 }}>Code</th>
                      <th>{fr ? 'Désignation' : 'Designation'}</th>
                      <th style={{ width: (ui.prefs.guidedMode ?? true) ? 130 : 76 }}>Type</th>
                      <th style={{ width: (ui.prefs.guidedMode ?? true) ? 156 : 84 }}>{fr ? 'Catégorie' : 'Category'}</th>
                      <th style={{ width: 92 }}>{fr ? 'Poste' : 'Station'}</th>
                      <th style={{ width: 108 }}>{fr ? 'Opérateur' : 'Operator'}</th>
                      <th style={{ width: 86 }}>{fr ? 'Obs. / ✎' : 'Obs. / ✎'}</th>
                    </tr>
                    <tr className="ops-filter-row">
                      <th>
                        {hasActiveFilters ? (
                          <button type="button" className="btn sm ghost" id="btn-reset-op-filters" title={fr ? 'Réinitialiser tous les filtres' : 'Reset all column filters'} aria-label={fr ? 'Réinitialiser tous les filtres' : 'Reset all column filters'} onClick={() => setFilters(EMPTY_FILTERS)}>✕</button>
                        ) : null}
                      </th>
                      <th>
                        <input type="text" aria-label={fr ? 'Filtrer par code' : 'Filter by code'} data-op-filter="code" placeholder="Code…" value={filters.code} onChange={e => setFilter('code', e.target.value)} />
                      </th>
                      <th>
                        <input type="text" aria-label={fr ? 'Filtrer par désignation' : 'Filter by designation'} data-op-filter="name" placeholder={fr ? 'Filtrer nom…' : 'Filter name…'} value={filters.name} onChange={e => setFilter('name', e.target.value)} />
                      </th>
                      <th>
                        <select aria-label="Filter by type" data-op-filter="kind" value={filters.kind} onChange={e => setFilter('kind', e.target.value)}>
                          <option value="">{fr ? 'Tous' : 'All'}</option>
                          <option value="cyclic">CYC</option>
                          <option value="off_cycle">OFF</option>
                          <option value="smed">SMED</option>
                        </select>
                      </th>
                      <th>
                        <select aria-label="Filter by category or SMED" data-op-filter="catOrSmed" value={filters.catOrSmed} onChange={e => setFilter('catOrSmed', e.target.value)}>
                          <option value="">{fr ? 'Toutes' : 'All'}</option>
                          <option value="VA">VA</option>
                          <option value="NNVA">NNVA</option>
                          <option value="MUDA">MUDA</option>
                          <option value="MACHINE">MACH</option>
                          <option value="internal">IED</option>
                          <option value="external">OED</option>
                        </select>
                      </th>
                      <th>
                        <select aria-label="Filter by station" data-op-filter="stationId" value={filters.stationId} onChange={e => setFilter('stationId', e.target.value)}>
                          <option value="">{fr ? 'Tous' : 'All'}</option>
                          <option value="__none__">—</option>
                          {project.stations.map(s => <option key={s.id} value={s.id}>{s.code || s.name}</option>)}
                        </select>
                      </th>
                      <th>
                        <select aria-label="Filter by operator" data-op-filter="operatorId" value={filters.operatorId} onChange={e => setFilter('operatorId', e.target.value)}>
                          <option value="">{fr ? 'Tous' : 'All'}</option>
                          <option value="__none__">—</option>
                          {project.operators.map(o => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}
                        </select>
                      </th>
                      <th>
                        <input type="text" aria-label="Filter by pieces" data-op-filter="pcs" placeholder="0 / >0" value={filters.pcs} onChange={e => setFilter('pcs', e.target.value)} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOps.map(op => {
                      const kind = getOperationKind(op);
                      const smed = kind === 'smed';
                      const stats = obsStatsByOp.get(op.id) ?? { totalObs: 0, vidObs: 0, totalPieces: 0, vidPieces: 0 };
                      const advOpen = drawerOpId === op.id;
                      const isDragging = dragId === op.id;
                      const isDropTarget = dragOverId === op.id && dragId !== op.id;
                      const maskIds = getOpMaskMachineIds(op);

                      return (
                        <Fragment key={op.id}>
                          <tr
                            data-op-row={op.id}
                            draggable={!hasActiveFilters && dragArmedId === op.id}
                            onDragStart={e => {
                              if (hasActiveFilters) { e.preventDefault(); return; }
                              setDragId(op.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', op.id);
                            }}
                            onDragOver={e => {
                              if (hasActiveFilters || !dragId || dragId === op.id) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (dragOverId !== op.id) setDragOverId(op.id);
                            }}
                            onDragLeave={() => {
                              if (dragOverId === op.id) setDragOverId(null);
                            }}
                            onDrop={e => {
                              if (hasActiveFilters) return;
                              e.preventDefault();
                              const src = dragId || e.dataTransfer.getData('text/plain');
                              if (src && src !== op.id) store.commit(p => reorderOperation(p, src, op.id));
                              setDragId(null);
                              setDragOverId(null);
                              setDragArmedId(null);
                            }}
                            onDragEnd={() => {
                              setDragId(null);
                              setDragOverId(null);
                              setDragArmedId(null);
                            }}
                            className={`op-inline-row ${isDragging ? 'dragging' : ''} ${isDropTarget ? 'drop-target' : ''}`}
                            style={advOpen ? { background: 'var(--accent-soft)' } : undefined}
                          >
                            <td>
                              <span
                                className="drag-handle mono"
                                data-drag-handle={op.id}
                                role="button"
                                tabIndex={hasActiveFilters ? -1 : 0}
                                aria-disabled={hasActiveFilters}
                                aria-label={`Drag to reorder ${op.name}`}
                                data-tip={hasActiveFilters ? (fr ? 'Réinitialisez les filtres pour réordonner' : 'Reset filters to drag & reorder') : (fr ? 'Glisser pour réordonner' : 'Drag to reorder operation')}
                                style={hasActiveFilters ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                                onMouseDown={() => { if (!hasActiveFilters) setDragArmedId(op.id); }}
                                onMouseUp={() => setDragArmedId(null)}
                              >
                                ⋮⋮
                              </span>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="badge mono"
                                data-op-code={op.id}
                                style={{ cursor: 'pointer', border: '1px solid var(--border)' }}
                                data-tip={fr ? `Ouvrir les détails de ${op.code || op.name}` : `Open details for ${op.code || op.name}`}
                                onClick={() => setDrawerOpId(op.id)}
                              >
                                {op.code || '—'}
                              </button>
                            </td>
                            <td>
                              <div className="row" style={{ gap: 4, minWidth: 0, flexWrap: 'nowrap' }}>
                                <input
                                  type="text"
                                  className="inline-input"
                                  style={{ flex: 1, minWidth: 80, width: 'auto' }}
                                  aria-label={`Operation name ${op.name}`}
                                  value={op.name}
                                  data-tip={op.name}
                                  onChange={e => store.commit(p => updateOperation(p, op.id, { name: e.target.value }), `op:${op.id}:name`)}
                                />
                                <div className="ops-inline-badges">
                                  {op.batchMode === 'batch' && (op.defaultBatchSize ?? 1) > 1 ? (
                                    <button type="button" className="ops-badge-btn mono" onClick={() => setDrawerOpId(op.id)} title={fr ? 'Taille du lot (Batch)' : 'Batch size'}>÷{op.defaultBatchSize}</button>
                                  ) : null}
                                  {op.batchMode === 'periodic' ? (
                                    <button type="button" className="ops-badge-btn mono" onClick={() => setDrawerOpId(op.id)} title={fr ? 'Fréquence périodique' : 'Periodic frequency'}>1/{op.frequencyConfig?.piecesInterval ?? 50}</button>
                                  ) : null}
                                  {maskIds.length > 0 ? (
                                    <button type="button" className="ops-badge-btn" onClick={() => setDrawerOpId(op.id)} title={fr ? 'Travail en temps masqué pendant machine' : 'Masked work during machine run'}>{fr ? 'Masqué' : 'Masked'}</button>
                                  ) : null}
                                  {op.mostCode ? (
                                    <button type="button" className="ops-badge-btn mono" onClick={() => setDrawerOpId(op.id)} title={`Basic MOST: ${op.mostCode}`}>MOST</button>
                                  ) : null}
                                  {op.inheritedFromPhase ? (
                                    <span className="badge info" data-inherited-phase={op.inheritedFromPhase} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                                      {lang === 'fr' ? `Hérité ${op.inheritedFromPhase}` : `Inherited ${op.inheritedFromPhase}`}
                                    </span>
                                  ) : null}
                                  {op.simFallbackSec && !project.observations.some(o => !o.excluded && o.operationId === op.id) ? (
                                    <span className="badge warn" style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                                      {lang === 'fr' ? `Cible ${op.simFallbackSec}s` : `Target ${op.simFallbackSec}s`}
                                    </span>
                                  ) : null}
                                </div>
                              </div>
                            </td>
                            <td>
                              <select
                                aria-label={`Type ${op.name}`}
                                data-op-kind={op.id}
                                value={kind}
                                style={{ width: '100%', fontSize: 11.5, padding: '2px 4px' }}
                                data-tip={fr ? 'CYC = sur chaque pièce · OFF = périodique/ravitaillement · SMED = changement de série' : 'CYC = every piece · OFF = periodic/restock · SMED = changeover step'}
                                onChange={e => store.commit(p => convertOperationKind(p, op.id, e.target.value as OperationKind), `op:${op.id}:kind`)}
                              >
                                <option value="cyclic">{(ui.prefs.guidedMode ?? true) ? (fr ? 'CYC — Cyclique' : 'CYC — Cyclic') : 'CYC'}</option>
                                <option value="off_cycle">{(ui.prefs.guidedMode ?? true) ? (fr ? 'OFF — Hors-cycle' : 'OFF — Off-cycle') : 'OFF'}</option>
                                <option value="smed">{(ui.prefs.guidedMode ?? true) ? 'SMED — Changement' : 'SMED'}</option>
                              </select>
                            </td>
                            <td>
                              {smed ? (
                                <select
                                  aria-label={`SMED type ${op.name}`}
                                  data-op-smed-type={op.id}
                                  value={op.smedType ?? 'internal'}
                                  style={{ width: '100%', fontSize: 11.5, padding: '2px 4px' }}
                                  data-tip={fr ? 'IED = Interne (machine à l’arrêt) · OED = Externe (pendant que la machine tourne)' : 'IED = Internal (machine stopped) · OED = External (machine running)'}
                                  onChange={e => store.commit(p => updateOperation(p, op.id, { smedType: e.target.value as 'internal' | 'external' }), `op:${op.id}:smedType`)}
                                >
                                  <option value="internal">{(ui.prefs.guidedMode ?? true) ? (fr ? 'IED — Interne' : 'IED — Internal') : 'IED'}</option>
                                  <option value="external">{(ui.prefs.guidedMode ?? true) ? (fr ? 'OED — Externe' : 'OED — External') : 'OED'}</option>
                                </select>
                              ) : (
                                <select
                                  aria-label={`Category ${op.name}`}
                                  data-op-cat={op.id}
                                  value={op.category}
                                  style={{ width: '100%', fontSize: 11.5, padding: '2px 4px' }}
                                  data-tip={fr ? 'VA = transforme le produit · NNVA = nécessaire sans VA · MUDA = gaspillage · MACH = temps machine auto' : 'VA = transforms part · NNVA = necessary NVA · MUDA = waste · MACH = auto machine time'}
                                  onChange={e => store.commit(p => updateOperation(p, op.id, { category: e.target.value as Category }), `op:${op.id}:cat`)}
                                >
                                  <option value="VA">{(ui.prefs.guidedMode ?? true) ? (fr ? 'VA — Valeur ajoutée' : 'VA — Value-Added') : 'VA'}</option>
                                  <option value="NNVA">{(ui.prefs.guidedMode ?? true) ? (fr ? 'NNVA — Nécessaire' : 'NNVA — Necessary') : 'NNVA'}</option>
                                  <option value="MUDA">{(ui.prefs.guidedMode ?? true) ? (fr ? 'MUDA — Gaspillage' : 'MUDA — Waste') : 'MUDA'}</option>
                                  <option value="MACHINE">{(ui.prefs.guidedMode ?? true) ? (fr ? 'MACH — Machine' : 'MACH — Machine') : 'MACH'}</option>
                                </select>
                              )}
                            </td>
                            <td>
                              <select
                                aria-label={`Default station ${op.name}`}
                                value={op.defaultStationId ?? ''}
                                style={{ width: '100%', fontSize: 12, padding: '2px 4px' }}
                                data-tip={fr ? 'Poste par défaut' : 'Default station'}
                                onChange={e => store.commit(p => updateOperation(p, op.id, { defaultStationId: e.target.value || undefined }), `op:${op.id}:st`)}
                              >
                                <option value="">—</option>
                                {project.stations.map(s => <option key={s.id} value={s.id}>{s.code || s.name}</option>)}
                              </select>
                            </td>
                            <td>
                              <select
                                aria-label={`Default operator ${op.name}`}
                                value={op.defaultOperatorId ?? ''}
                                style={{ width: '100%', fontSize: 12, padding: '2px 4px' }}
                                data-tip={fr ? 'Opérateur par défaut' : 'Default operator'}
                                onChange={e => store.commit(p => updateOperation(p, op.id, { defaultOperatorId: e.target.value || undefined }), `op:${op.id}:opr`)}
                              >
                                <option value="">—</option>
                                {project.operators.map(o => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}
                              </select>
                            </td>
                            <td>
                              <div className="row" style={{ gap: 4, flexWrap: 'nowrap', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  className={`badge mono ${stats.totalPieces === 0 ? 'warn' : ''}`}
                                  style={{ cursor: 'pointer', border: '1px solid var(--border)' }}
                                  data-tip={fr ? `${stats.vidObs} prise(s) sur cette source · ${stats.totalObs} au total (${stats.totalPieces} pcs)` : `${stats.vidObs} obs on active source · ${stats.totalObs} total (${stats.totalPieces} pcs)`}
                                  onClick={() => setDrawerOpId(op.id)}
                                >
                                  {stats.totalObs === 0 ? '0' : `${stats.totalObs}`}
                                </button>
                                <button
                                  type="button"
                                  id={`btn-adv-op-${op.id}`}
                                  className={`btn sm ${advOpen ? 'primary' : ''}`}
                                  aria-expanded={advOpen}
                                  aria-label={fr ? `Éditer ${op.name}` : `Edit ${op.name}`}
                                  data-tip={fr ? 'Ouvrir le panneau latéral (Lot, Masqué, Saisie manuelle, PERT, MOST)' : 'Open detail drawer (Batch, Masked, Manual duration, PERT, MOST)'}
                                  onClick={() => toggleAdv(op.id)}
                                >
                                  ✎{hasAdvancedData(op) ? '•' : ''}
                                </button>
                              </div>
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })}
                    {filteredOps.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="empty">
                          {ops.length === 0
                            ? (fr ? 'Aucune opération définie — ajoutez-en une ci-dessous.' : 'No operations defined yet — add one below.')
                            : (fr ? 'Aucune opération ne correspond aux filtres.' : 'No operations match the active column filters.')}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>

              {drawerOp ? (() => {
                const dKind = getOperationKind(drawerOp);
                const dCanMask = drawerOp.scope === 'cyclic' && (drawerOp.category !== 'MACHINE' || machineOps.length > 1);
                const dMaskIds = getOpMaskMachineIds(drawerOp);
                const dAvailMachines = machineOps.filter(m => m.id !== drawerOp.id && !wouldCreateMachineMaskCycle(project.operations, drawerOp.id, m.id));
                const dRatioPct = drawerOp.maskedFrequencyRatio !== undefined
                  ? Math.round(drawerOp.maskedFrequencyRatio * 100)
                  : (drawerOp.maskedEveryK && drawerOp.maskedEveryK > 1 ? Math.round(100 / drawerOp.maskedEveryK) : 100);
                const submitManualTake = () => {
                  const dur = Number(manualDur);
                  if (!Number.isFinite(dur) || dur <= 0) return;
                  store.addManualObservation(drawerOp.id, dur);
                  if (keepChained) {
                    setManualDur('');
                    setTimeout(() => manualDurRef.current?.focus(), 20);
                  } else {
                    setManualDur('');
                  }
                };
                return (
                  <>
                    <div className="ops-drawer-backdrop" onClick={() => setDrawerOpId(null)} />
                    <aside className="ops-drawer" id="ops-detail-drawer" data-op-adv={drawerOp.id} aria-label={fr ? 'Détails de l’opération' : 'Operation details'}>
                      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                        <div className="row" style={{ gap: 6, minWidth: 0 }}>
                          <span className="badge info mono">{drawerOp.code || '—'}</span>
                          <b style={{ fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{drawerOp.name}</b>
                        </div>
                        <button type="button" className="btn sm ghost" id="btn-close-ops-drawer" aria-label={fr ? 'Fermer le panneau' : 'Close drawer'} onClick={() => setDrawerOpId(null)}>✕</button>
                      </div>

                      <div className="ops-drawer-section">
                        <h4>{fr ? '1. Routage, Lot & Masquage' : '1. Routing, Batch & Masking'}</h4>
                        <div className="row wrap" style={{ gap: 8 }}>
                          <label className="field" style={{ flex: '0 0 84px' }}>
                            <span>Code</span>
                            <input
                              type="text"
                              className="mono"
                              value={drawerOp.code}
                              onChange={e => store.commit(p => updateOperation(p, drawerOp.id, { code: e.target.value }), `op:${drawerOp.id}:code`)}
                            />
                          </label>
                          <label className="field" style={{ flex: 1, minWidth: 140 }}>
                            <span>{fr ? 'Emplacement' : 'Location'}</span>
                            <select
                              value={drawerOp.defaultLocationId ?? ''}
                              onChange={e => store.commit(p => updateOperation(p, drawerOp.id, { defaultLocationId: e.target.value || undefined }), `op:${drawerOp.id}:loc`)}
                            >
                              <option value="">—</option>
                              {project.locations.map(l => <option key={l.id} value={l.id}>{l.code || l.name}</option>)}
                            </select>
                          </label>
                        </div>
                        <div className="row wrap" style={{ gap: 8 }}>
                          <label className="field" style={{ flex: 1, minWidth: 120 }}>
                            <span>{fr ? 'Mode de lot' : 'Batch mode'}</span>
                            <select
                              value={drawerOp.batchMode}
                              onChange={e => store.commit(p => updateOperation(p, drawerOp.id, { batchMode: e.target.value as BatchMode }), `op:${drawerOp.id}:bm`)}
                            >
                              <option value="one_piece">{fr ? 'Pièce à pièce' : '1-piece'}</option>
                              <option value="batch">{fr ? 'Lot (÷ B)' : 'Batch (÷ B)'}</option>
                              <option value="periodic">{fr ? 'Périodique (1/F)' : 'Periodic (1/F)'}</option>
                            </select>
                          </label>
                          {dKind === 'cyclic' ? (
                            <label className="field" style={{ flex: '0 0 96px' }}>
                              <span>{fr ? 'Taille lot (B)' : 'Batch (B)'}</span>
                              <input
                                type="number"
                                min={1}
                                max={9999}
                                data-op-batch={drawerOp.id}
                                value={drawerOp.defaultBatchSize ?? 1}
                                onChange={e => {
                                  const b = Math.max(1, Math.floor(Number(e.target.value) || 1));
                                  store.commit(p => updateOperation(p, drawerOp.id, { defaultBatchSize: b }), `op:${drawerOp.id}:batch`);
                                }}
                              />
                            </label>
                          ) : null}
                        </div>
                        {dCanMask ? (
                          <div className="col" style={{ gap: 4 }}>
                            <span className="small muted">{fr ? 'Temps masqué pendant machine :' : 'Masked during machine:'}</span>
                            <MachineMaskPicker
                              opId={drawerOp.id}
                              opName={drawerOp.name}
                              isMachineOp={drawerOp.category === 'MACHINE'}
                              lang={ui.prefs.lang ?? 'en'}
                              selectedIds={dMaskIds}
                              ratioPct={dRatioPct}
                              triggerAttr={{ 'data-op-masked': drawerOp.id }}
                              options={dAvailMachines.map(m => {
                                const st = m.defaultStationId ? project.stations.find(s => s.id === m.defaultStationId) : undefined;
                                return {
                                  id: m.id,
                                  code: m.code,
                                  name: m.name,
                                  stationLabel: st ? (st.code || st.name) : undefined,
                                  stationColor: st?.color,
                                  durationSec: m.manualLrtOverrideSec,
                                };
                              })}
                              onChangeIds={next => store.commit(
                                p => updateOperation(p, drawerOp.id, {
                                  maskedByMachineOpId: next[0],
                                  maskedByMachineOpIds: next.length > 1 ? next : undefined,
                                }),
                                `op:${drawerOp.id}:mask`,
                              )}
                            />
                          </div>
                        ) : null}
                      </div>

                      <div className="ops-drawer-section">
                        <h4>{fr ? '2. Saisie manuelle d’une durée connue' : '2. Manual observation entry'}</h4>
                        <div className="row" style={{ gap: 6 }}>
                          <input
                            ref={manualDurRef}
                            id="in-drawer-manual-dur"
                            type="number"
                            min={0.1}
                            step={0.1}
                            placeholder={fr ? 'Durée (s) ex. 12.4' : 'Duration (s) e.g. 12.4'}
                            value={manualDur}
                            onChange={e => setManualDur(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submitManualTake(); } }}
                            style={{ flex: 1 }}
                          />
                          <button type="button" className="btn sm primary" id="btn-drawer-manual-add" onClick={submitManualTake}>
                            ＋ {fr ? 'Ajouter' : 'Add take'}
                          </button>
                        </div>
                        <label className="check small" style={{ gap: 6 }}>
                          <input type="checkbox" checked={keepChained} onChange={e => setKeepChained(e.target.checked)} />
                          <span>{fr ? 'Saisie enchaînée (garder le focus pour ajouter plusieurs temps)' : 'Chained entry (keep focus for multiple takes)'}</span>
                        </label>
                      </div>

                      <div className="ops-drawer-section">
                        <h4>{fr ? '3. Paramètres avancés (MOST, LRT, PERT, Ergo)' : '3. Advanced settings (MOST, LRT, PERT, Ergo)'}</h4>
                        <OperationAdvancedFields op={drawerOp} hideBatchSize />
                      </div>

                      <div className="row wrap" style={{ gap: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                        <button
                          type="button"
                          className="btn sm"
                          id="btn-drawer-duplicate-op"
                          onClick={() => store.commit(p => addOperation(p, {
                            name: `${drawerOp.name} (${fr ? 'copie' : 'copy'})`,
                            scope: drawerOp.scope,
                            category: drawerOp.category,
                            batchMode: drawerOp.batchMode,
                            defaultBatchSize: drawerOp.defaultBatchSize,
                            defaultStationId: drawerOp.defaultStationId,
                            defaultOperatorId: drawerOp.defaultOperatorId,
                            defaultLocationId: drawerOp.defaultLocationId,
                          }).project)}
                        >
                          {fr ? 'Dupliquer' : 'Duplicate'}
                        </button>
                        <button type="button" className="btn sm" onClick={() => setFlowOpen(true)}>
                          ⑂ {fr ? 'Flux parallèle' : 'Parallel flow'}
                        </button>
                        <span className="spacer" />
                        <button
                          type="button"
                          className="btn sm danger"
                          id="btn-drawer-delete-op"
                          onClick={() => {
                            if (confirm(fr ? `Supprimer « ${drawerOp.name} » et ses prises ?` : `Delete "${drawerOp.name}" and its observations?`)) {
                              store.commit(p => deleteOperation(p, drawerOp.id));
                              setDrawerOpId(null);
                            }
                          }}
                        >
                          <Icon name="trash" size={13} /> {fr ? 'Supprimer' : 'Delete'}
                        </button>
                      </div>
                    </aside>
                  </>
                );
              })() : null}
            </div>

            <div className="col p1-ops-add-foot" style={{ gap: 8, paddingTop: 10 }}>
              {bulkOpen ? (
                <div className="col" style={{ gap: 4 }}>
                  <textarea
                    rows={4}
                    id="bulk-ops-textarea"
                    aria-label="Paste multiple operations"
                    placeholder={fr ? 'Collez des lignes Excel/TSV ou séparées par | : Nom | Type(CYC/OFF/IED/OED) | Cat(VA/NNVA/MUDA/MACHINE) | CodePoste | CodeOpérateur | Lot\nPrendre boîtier | CYC | VA | ST1 | OP1\nRecharger bac | OFF | NNVA | ST1 | WS1 | 10' : 'Paste Excel/TSV or pipe-separated rows: Name | Scope(CYC/OFF/IED/OED) | Cat(VA/NNVA/MUDA/MACHINE) | StationCode | OperatorCode | Batch\nPick housing | CYC | VA | ST1 | OP1\nReload tray | OFF | NNVA | ST1 | WS1 | 10'}
                    value={bulkText}
                    onChange={e => setBulkText(e.target.value)}
                  />
                  <div className="row wrap">
                    <button type="button" className="btn sm primary" id="btn-bulk-ops-add" onClick={() => { if (store.bulkAddOperations(bulkText) > 0) { setBulkText(''); setBulkOpen(false); } }}>＋ {fr ? 'Ajouter la liste' : 'Add list'}</button>
                    <button type="button" className="btn sm ghost" onClick={() => setBulkOpen(false)}>{fr ? 'Annuler' : 'Cancel'}</button>
                  </div>
                </div>
              ) : null}

              <div className="row wrap" style={{ gap: 6 }}>
                <input
                  type="text"
                  id="new-op-name"
                  className="grow"
                  style={{ minWidth: 220 }}
                  aria-label={fr ? 'Nom de la nouvelle opération' : 'New operation name'}
                  placeholder={fr ? 'Nouvelle opération / étape SMED…' : 'New operation / SMED step name…'}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') add('cyclic'); }}
                />
                <button type="button" className="btn primary sm" id="btn-add-op" onClick={() => add('cyclic')}>＋ {fr ? 'Cyclique' : 'Cyclic'}</button>
                <button type="button" className="btn sm" id="btn-add-offcycle" onClick={() => add('off_cycle')}>＋ {fr ? 'Hors-cycle' : 'Off-cycle'}</button>
                <button type="button" className="btn sm" id="btn-add-smed-step" onClick={addSmed}>⚡＋ {fr ? 'Étape SMED' : 'SMED Step'}</button>
                <button type="button" className="btn sm ghost" id="btn-toggle-bulk-ops" onClick={() => setBulkOpen(x => !x)} data-tip={fr ? 'Coller plusieurs lignes pour créer plusieurs opérations d’un coup' : 'Paste multiple lines to create many operations at once'}>📋 {fr ? 'Liste' : 'Bulk'}</button>
              </div>

              <details style={{ marginTop: 4 }}>
                <summary className="small muted" style={{ cursor: 'pointer' }}>{fr ? 'Import rapide CSV hors-cycle' : 'Off-cycle CSV quick import'}</summary>
                <div className="col" style={{ marginTop: 6, gap: 6 }}>
                  <textarea rows={2} id="csv-offcycle" placeholder={fr ? 'nom;toutes les X pièces;durée s\nRéapprovisionner bacs;50;120' : 'name;every X pieces;duration s\nRestock bins;50;120'} value={csv} onChange={e => setCsv(e.target.value)} />
                  <button
                    type="button"
                    className="btn sm"
                    id="btn-import-csv"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => {
                      const rows = parseOffCycleCsv(csv);
                      if (!rows.length) { store.toast(fr ? 'Aucune ligne valide (attendu : nom;fréquence;durée)' : 'No valid row (expected: name;every;duration)'); return; }
                      store.commit(p => rows.reduce((acc, r) => addOperation(acc, { name: r.name, scope: 'off_cycle', category: 'NNVA', batchMode: 'periodic', frequencyConfig: { ...defaultFrequency(), piecesInterval: r.every, manualDurationSec: r.durationSec } }).project, p));
                      store.toast(fr ? `${rows.length} tâche(s) hors-cycle importée(s)` : `${rows.length} off-cycle task(s) imported`);
                      setCsv('');
                    }}
                  >
                    {fr ? 'Importer CSV' : 'Import CSV'}
                  </button>
                </div>
              </details>
            </div>
          </div>
        )}
      </div>

      <Card title={fr ? 'Importer une matrice de chronométrage (.xlsx / .csv)' : 'Import Time Study Matrix (.xlsx / .csv)'} id="card-matrix-import">
        <div className="row wrap" style={{ gap: 12, alignItems: 'center' }}>
          <Seg<MatrixLayoutMode> label={fr ? 'Disposition timeline' : 'Matrix timeline layout'} value={matrixMode} onChange={setMatrixMode}
            options={[{ v: 'sequential', l: fr ? 'Cycles enchaînés (défaut)' : 'Chained cycles (default)' }, { v: 'raw', l: fr ? 'Brut depuis 0 s' : 'Raw from 0 s' }]} />
          <div className="row wrap" style={{ gap: 6 }}>
            <button type="button" className="btn primary sm" id="btn-import-matrix" onClick={() => matrixRef.current?.click()}><Icon name="table" size={14} /> {fr ? 'Importer .xlsx / .csv…' : 'Import .xlsx / .csv…'}</button>
            <button type="button" className="btn sm" id="btn-matrix-template" onClick={() => downloadMatrixTemplate()}><Icon name="download" size={14} /> {fr ? 'Modèle (.xlsx)' : 'Template (.xlsx)'}</button>
            <input ref={matrixRef} type="file" accept=".xlsx,.xls,.csv,.tsv" hidden data-testid="input-import-matrix"
              onChange={async e => {
                const f = e.target.files?.[0]; e.target.value = '';
                if (!f) return;
                const isText = /\.(csv|tsv|txt)$/i.test(f.name);
                const data = isText ? await f.text() : await f.arrayBuffer();
                if (store.importMatrix(data, { mode: matrixMode, label: f.name.replace(/\.[^.]+$/, '') })) {
                  store.setView('gantt');
                }
              }} />
          </div>
          <span className="small muted">{fr ? 'Lignes = noms d’opérations (col A), colonnes = prises 1..20+ (cols B+), cellules = secondes.' : 'Rows = operation names (col A), columns = takes 1..20+ (cols B+), cells = seconds.'}</span>
          {(() => {
            const unassignedOpsCount = ops.filter(o => !o.defaultStationId || (o.category !== 'MACHINE' && !o.defaultOperatorId)).length;
            return (
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                {unassignedOpsCount > 0 ? (
                  <span className="badge warn" id="badge-matrix-unassigned">
                    ⚠ {fr
                      ? `${unassignedOpsCount} op(s) sans poste/opérateur — affectez-les avant import CSV ou réaffectez après`
                      : `${unassignedOpsCount} op(s) missing station/operator — assign before CSV import or realign after`}
                  </span>
                ) : null}
                {project.observations.length > 0 ? (
                  <button
                    type="button"
                    id="btn-realign-obs"
                    className="btn sm"
                    onClick={() => store.realignObservationsToDefaults()}
                  >
                    {fr ? '↺ Réaffecter les prises aux postes/opérateurs actuels' : '↺ Realign takes to current station/operator defaults'}
                  </button>
                ) : null}
              </div>
            );
          })()}
        </div>
      </Card>

      <Card title={fr ? `Tags Muda personnalisés (${project.mudaTags.length})` : `Custom Muda Tags (${project.mudaTags.length})`} id="card-custom-muda-tags">
        <div className="col" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            {project.mudaTags.map(m => (
              <span key={m.id} className="badge" style={{ borderColor: m.color }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: m.color, display: 'inline-block' }} />
                {mudaTagLabel(m.name, ui.prefs.lang)}
              </span>
            ))}
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            <input
              id="in-new-muda-name"
              type="text"
              placeholder={fr ? 'Nouveau tag Muda…' : 'New custom Muda tag…'}
              aria-label={fr ? 'Nom du nouveau tag Muda' : 'New custom Muda tag name'}
              value={newMudaName}
              onChange={e => setNewMudaName(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && newMudaName.trim()) {
                  store.commit(p => addMudaTag(p, newMudaName).project);
                  setNewMudaName('');
                }
              }}
              style={{ flex: '1 1 220px', maxWidth: 320 }}
            />
            <button
              type="button"
              id="btn-add-muda-tag"
              className="btn sm primary"
              disabled={!newMudaName.trim()}
              onClick={() => {
                if (!newMudaName.trim()) return;
                store.commit(p => addMudaTag(p, newMudaName).project);
                setNewMudaName('');
              }}
            >
              {fr ? '＋ Ajouter tag Muda' : '＋ Add Muda tag'}
            </button>
          </div>
        </div>
      </Card>
    </div>
  );
}
