import { Fragment, useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import {
  addOperation, convertOperationKind, defaultFrequency, deleteOperation,
  getOperationKind, parseOffCycleCsv, reorderOperation, sortedOps, updateOperation,
  type OperationKind,
} from '../../state/actions';
import { Icon } from '../Icons';
import { LineSetupTab, OperationAdvancedFields } from './SmartInspectorPanel';
import type { BatchMode, Category, Operation } from '../../types/domain';

type SubTab = 'operations' | 'setup';

interface ColumnFilters {
  code: string;
  kind: string;
  catOrSmed: string;
  name: string;
  stationId: string;
  operatorId: string;
  locationId: string;
  batchMode: string;
  batchSize: string;
  lrt: string;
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
  batchSize: '',
  lrt: '',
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
  const [subTab, setSubTab] = useState<SubTab>('operations');
  const [name, setName] = useState('');
  const [csv, setCsv] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [expandedAdv, setExpandedAdv] = useState<Record<string, boolean>>({});
  const [filters, setFilters] = useState<ColumnFilters>(EMPTY_FILTERS);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragArmedId, setDragArmedId] = useState<string | null>(null);

  const ops = useMemo(() => sortedOps(project), [project]);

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
    const lrtQ = filters.lrt.trim().toLowerCase();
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
      if (filters.batchSize && !matchesNumExpr(op.defaultBatchSize, filters.batchSize)) return false;
      if (lrtQ) {
        if (lrtQ === 'auto') {
          if (op.manualLrtOverrideSec !== undefined) return false;
        } else if (op.manualLrtOverrideSec === undefined || !matchesNumExpr(op.manualLrtOverrideSec, lrtQ)) {
          return false;
        }
      }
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

  const toggleAdv = (id: string) => setExpandedAdv(prev => ({ ...prev, [id]: !prev[id] }));

  const hasAdvancedData = (op: Operation) =>
    !!(op.predecessorIds?.length || op.maskedByMachineOpId || op.mostCode || op.ergo || op.sop?.snapshotDataUrl
      || op.ratingPctOverride !== undefined || op.pfdPctOverride !== undefined || op.fixedStation || op.kaizenNote.trim());

  return (
    <div className="col" id="view-ops_setup" style={{ gap: 12 }}>
      <div className="card">
        <div className="tabs" role="tablist" aria-label="Operations and Line Setup sections">
          <button
            role="tab"
            type="button"
            id="tab-ops-setup-operations"
            aria-selected={subTab === 'operations'}
            className={subTab === 'operations' ? 'on' : ''}
            onClick={() => setSubTab('operations')}
          >
            Operations ({ops.length})
          </button>
          <button
            role="tab"
            type="button"
            id="tab-ops-setup-line"
            aria-selected={subTab === 'setup'}
            className={subTab === 'setup' ? 'on' : ''}
            onClick={() => setSubTab('setup')}
          >
            Line Setup ({project.operators.length} ops · {project.stations.length} stations)
          </button>
        </div>

        {subTab === 'operations' ? (
          <div className="body col" style={{ gap: 10 }}>
            <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
              <span className="small muted">
                Drag <span className="mono">⋮⋮</span> to reorder operations — auto codes (<span className="mono">OP1…</span>, <span className="mono">OFF1…</span>, <span className="mono">SMED1…</span>) update automatically.
              </span>
              <span className="spacer" />
              {hasActiveFilters ? (
                <>
                  <span className="badge mono">{filteredOps.length} / {ops.length} shown</span>
                  <button type="button" className="btn sm" id="btn-reset-op-filters" onClick={() => setFilters(EMPTY_FILTERS)}>
                    ✕ Reset filters
                  </button>
                </>
              ) : null}
            </div>

            <div className="tablewrap ops-table-wrap">
              <table className="t" id="ops-inline-table">
                <thead>
                  <tr>
                    <th style={{ width: 34 }} aria-label="Reorder">⋮⋮</th>
                    <th style={{ width: 78 }}>Code</th>
                    <th style={{ width: 82 }}>Type</th>
                    <th style={{ width: 84 }}>Cat / SMED</th>
                    <th style={{ minWidth: 180 }}>Designation</th>
                    <th style={{ width: 120 }}>Station</th>
                    <th style={{ width: 120 }}>Operator</th>
                    <th style={{ width: 120 }}>Location</th>
                    <th style={{ width: 96 }}>Batch</th>
                    <th style={{ width: 64 }}>Size</th>
                    <th style={{ width: 78 }}>LRT (s)</th>
                    <th style={{ width: 72 }}>Pcs</th>
                    <th style={{ width: 132 }}>Actions</th>
                  </tr>
                  <tr className="ops-filter-row">
                    <th>
                      {hasActiveFilters ? (
                        <button type="button" className="btn sm ghost" title="Reset all column filters" aria-label="Reset all column filters" onClick={() => setFilters(EMPTY_FILTERS)}>✕</button>
                      ) : null}
                    </th>
                    <th>
                      <input type="text" aria-label="Filter by code" data-op-filter="code" placeholder="Code…" value={filters.code} onChange={e => setFilter('code', e.target.value)} />
                    </th>
                    <th>
                      <select aria-label="Filter by type" data-op-filter="kind" value={filters.kind} onChange={e => setFilter('kind', e.target.value)}>
                        <option value="">All</option>
                        <option value="cyclic">CYC</option>
                        <option value="off_cycle">OFF</option>
                        <option value="smed">SMED</option>
                      </select>
                    </th>
                    <th>
                      <select aria-label="Filter by category or SMED" data-op-filter="catOrSmed" value={filters.catOrSmed} onChange={e => setFilter('catOrSmed', e.target.value)}>
                        <option value="">All</option>
                        <option value="VA">VA</option>
                        <option value="NNVA">NNVA</option>
                        <option value="MUDA">MUDA</option>
                        <option value="MACHINE">MACH</option>
                        <option value="internal">IED</option>
                        <option value="external">OED</option>
                      </select>
                    </th>
                    <th>
                      <input type="text" aria-label="Filter by designation" data-op-filter="name" placeholder="Filter name…" value={filters.name} onChange={e => setFilter('name', e.target.value)} />
                    </th>
                    <th>
                      <select aria-label="Filter by station" data-op-filter="stationId" value={filters.stationId} onChange={e => setFilter('stationId', e.target.value)}>
                        <option value="">All</option>
                        <option value="__none__">—</option>
                        {project.stations.map(s => <option key={s.id} value={s.id}>{s.code || s.name}</option>)}
                      </select>
                    </th>
                    <th>
                      <select aria-label="Filter by operator" data-op-filter="operatorId" value={filters.operatorId} onChange={e => setFilter('operatorId', e.target.value)}>
                        <option value="">All</option>
                        <option value="__none__">—</option>
                        {project.operators.map(o => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}
                      </select>
                    </th>
                    <th>
                      <select aria-label="Filter by location" data-op-filter="locationId" value={filters.locationId} onChange={e => setFilter('locationId', e.target.value)}>
                        <option value="">All</option>
                        <option value="__none__">—</option>
                        {project.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>
                    </th>
                    <th>
                      <select aria-label="Filter by batch mode" data-op-filter="batchMode" value={filters.batchMode} onChange={e => setFilter('batchMode', e.target.value)}>
                        <option value="">All</option>
                        <option value="one_piece">1-piece</option>
                        <option value="batch">Batch</option>
                        <option value="periodic">Periodic</option>
                      </select>
                    </th>
                    <th>
                      <input type="text" aria-label="Filter by batch size" data-op-filter="batchSize" placeholder="≥ / =" value={filters.batchSize} onChange={e => setFilter('batchSize', e.target.value)} />
                    </th>
                    <th>
                      <input type="text" aria-label="Filter by manual LRT" data-op-filter="lrt" placeholder="auto / s" value={filters.lrt} onChange={e => setFilter('lrt', e.target.value)} />
                    </th>
                    <th>
                      <input type="text" aria-label="Filter by pieces" data-op-filter="pcs" placeholder="0 / >0" value={filters.pcs} onChange={e => setFilter('pcs', e.target.value)} />
                    </th>
                    <th className="small faint">
                      {hasActiveFilters ? `${filteredOps.length}/${ops.length}` : '—'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOps.map(op => {
                    const kind = getOperationKind(op);
                    const smed = kind === 'smed';
                    const stats = obsStatsByOp.get(op.id) ?? { totalObs: 0, vidObs: 0, totalPieces: 0, vidPieces: 0 };
                    const advOpen = !!expandedAdv[op.id];
                    const isDragging = dragId === op.id;
                    const isDropTarget = dragOverId === op.id && dragId !== op.id;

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
                        >
                          <td>
                            <span
                              className="drag-handle mono"
                              data-drag-handle={op.id}
                              role="button"
                              tabIndex={hasActiveFilters ? -1 : 0}
                              aria-disabled={hasActiveFilters}
                              aria-label={`Drag to reorder ${op.name}`}
                              data-tip={hasActiveFilters ? 'Reset filters to drag & reorder' : 'Drag to reorder operation'}
                              style={hasActiveFilters ? { opacity: 0.35, cursor: 'not-allowed' } : undefined}
                              onMouseDown={() => { if (!hasActiveFilters) setDragArmedId(op.id); }}
                              onMouseUp={() => setDragArmedId(null)}
                            >
                              ⋮⋮
                            </span>
                          </td>
                          <td>
                            <span className="badge mono" data-op-code={op.id} data-tip={`Operation code: ${op.code || '—'}`}>
                              {op.code || '—'}
                            </span>
                          </td>
                          <td>
                            <select
                              aria-label={`Type ${op.name}`}
                              data-op-kind={op.id}
                              value={kind}
                              style={{ width: '100%', fontSize: 11.5, padding: '2px 4px' }}
                              data-tip="Operation type (Cyclic / Off-cycle / SMED)"
                              onChange={e => store.commit(p => convertOperationKind(p, op.id, e.target.value as OperationKind), `op:${op.id}:kind`)}
                            >
                              <option value="cyclic">CYC</option>
                              <option value="off_cycle">OFF</option>
                              <option value="smed">SMED</option>
                            </select>
                          </td>
                          <td>
                            {smed ? (
                              <select
                                aria-label={`SMED type ${op.name}`}
                                data-op-smed-type={op.id}
                                value={op.smedType ?? 'internal'}
                                style={{ width: '100%', fontSize: 11.5, padding: '2px 4px' }}
                                data-tip="SMED classification: IED (Internal, stopped) or OED (External, running)"
                                onChange={e => store.commit(p => updateOperation(p, op.id, { smedType: e.target.value as 'internal' | 'external' }), `op:${op.id}:smedType`)}
                              >
                                <option value="internal">IED</option>
                                <option value="external">OED</option>
                              </select>
                            ) : (
                              <select
                                aria-label={`Category ${op.name}`}
                                data-op-cat={op.id}
                                value={op.category}
                                style={{ width: '100%', fontSize: 11.5, padding: '2px 4px' }}
                                data-tip="Lean value category"
                                onChange={e => store.commit(p => updateOperation(p, op.id, { category: e.target.value as Category }), `op:${op.id}:cat`)}
                              >
                                <option value="VA">VA</option>
                                <option value="NNVA">NNVA</option>
                                <option value="MUDA">MUDA</option>
                                <option value="MACHINE">MACH</option>
                              </select>
                            )}
                          </td>
                          <td>
                            <input
                              type="text"
                              className="inline-input"
                              aria-label={`Operation name ${op.name}`}
                              value={op.name}
                              data-tip={op.name}
                              onChange={e => store.commit(p => updateOperation(p, op.id, { name: e.target.value }), `op:${op.id}:name`)}
                            />
                          </td>
                          <td>
                            <select
                              aria-label={`Default station ${op.name}`}
                              value={op.defaultStationId ?? ''}
                              style={{ width: '100%', fontSize: 12, padding: '2px 4px' }}
                              data-tip="Default station"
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
                              data-tip="Default operator"
                              onChange={e => store.commit(p => updateOperation(p, op.id, { defaultOperatorId: e.target.value || undefined }), `op:${op.id}:opr`)}
                            >
                              <option value="">—</option>
                              {project.operators.map(o => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <select
                              aria-label={`Default location ${op.name}`}
                              value={op.defaultLocationId ?? ''}
                              style={{ width: '100%', fontSize: 12, padding: '2px 4px' }}
                              data-tip="Default location"
                              onChange={e => store.commit(p => updateOperation(p, op.id, { defaultLocationId: e.target.value || undefined }), `op:${op.id}:loc`)}
                            >
                              <option value="">—</option>
                              {project.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <select
                              aria-label={`Batch mode ${op.name}`}
                              value={op.batchMode}
                              style={{ width: '100%', fontSize: 12, padding: '2px 4px' }}
                              data-tip="Batch mode"
                              onChange={e => store.commit(p => updateOperation(p, op.id, { batchMode: e.target.value as BatchMode }), `op:${op.id}:bm`)}
                            >
                              <option value="one_piece">1-piece</option>
                              <option value="batch">Batch</option>
                              <option value="periodic">Periodic</option>
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              min={1}
                              aria-label={`Default batch size ${op.name}`}
                              value={op.defaultBatchSize}
                              style={{ width: '100%', fontSize: 12, padding: '2px 4px' }}
                              data-tip="Default batch size (pieces)"
                              onChange={e => store.commit(p => updateOperation(p, op.id, { defaultBatchSize: Math.max(1, Math.floor(Number(e.target.value) || 1)) }), `op:${op.id}:bs`)}
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min={0}
                              step="0.1"
                              aria-label={`Manual LRT (s) ${op.name}`}
                              value={op.manualLrtOverrideSec ?? ''}
                              placeholder="auto"
                              style={{ width: '100%', fontSize: 12, padding: '2px 4px' }}
                              data-tip="Manual LRT override (seconds)"
                              onChange={e => store.commit(p => updateOperation(p, op.id, { manualLrtOverrideSec: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) }), `op:${op.id}:lrt`)}
                            />
                          </td>
                          <td>
                            <span
                              className={`badge mono ${stats.totalPieces === 0 ? 'warn' : ''}`}
                              data-tip={`${stats.vidPieces} pcs (${stats.vidObs} obs) on active video · ${stats.totalPieces} pcs (${stats.totalObs} obs) total in study`}
                            >
                              {stats.totalPieces === 0 ? '0' : stats.totalPieces > stats.vidPieces ? `${stats.vidPieces}/${stats.totalPieces}` : `${stats.totalPieces}`}
                            </span>
                          </td>
                          <td>
                            <div className="row" style={{ gap: 4 }}>
                              <button
                                type="button"
                                id={`btn-adv-op-${op.id}`}
                                className={`btn sm ${advOpen ? 'primary' : ''}`}
                                aria-expanded={advOpen}
                                data-tip="Show / hide advanced parameters (PERT, Masking, Frequency, MOST, REBA/SOP, Kaizen note)"
                                onClick={() => toggleAdv(op.id)}
                              >
                                {advOpen ? '▾ Avancé' : `+ Avancé${hasAdvancedData(op) ? ' •' : ''}`}
                              </button>
                              <button
                                type="button"
                                className="btn sm ghost danger"
                                aria-label={`Delete ${op.name}`}
                                data-tip="Delete operation and its observations"
                                onClick={() => { if (confirm(`Delete "${op.name}" and its observations?`)) store.commit(p => deleteOperation(p, op.id)); }}
                              >
                                <Icon name="trash" size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                        {advOpen ? (
                          <tr className="op-adv-subrow" data-op-adv={op.id}>
                            <td colSpan={13}>
                              <OperationAdvancedFields op={op} />
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                  {filteredOps.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="empty">
                        {ops.length === 0 ? 'No operations defined yet — add one below.' : 'No operations match the active column filters.'}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <div className="col p1-ops-add-foot" style={{ gap: 8, paddingTop: 10 }}>
              {bulkOpen ? (
                <div className="col" style={{ gap: 4 }}>
                  <textarea
                    rows={3}
                    id="bulk-ops-textarea"
                    aria-label="Paste multiple operations"
                    placeholder={'Paste one operation per line (optional | VA/NNVA/MUDA/MACHINE)\nPick housing | VA\nLoad fixture | NNVA'}
                    value={bulkText}
                    onChange={e => setBulkText(e.target.value)}
                  />
                  <div className="row wrap">
                    <button type="button" className="btn sm primary" id="btn-bulk-ops-add" onClick={() => { if (store.bulkAddOperations(bulkText) > 0) { setBulkText(''); setBulkOpen(false); } }}>＋ Add list</button>
                    <button type="button" className="btn sm ghost" onClick={() => setBulkOpen(false)}>Cancel</button>
                  </div>
                </div>
              ) : null}

              <div className="row wrap" style={{ gap: 6 }}>
                <input
                  type="text"
                  id="new-op-name"
                  className="grow"
                  style={{ minWidth: 220 }}
                  aria-label="New operation name"
                  placeholder="New operation / SMED step name…"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') add('cyclic'); }}
                />
                <button type="button" className="btn primary sm" id="btn-add-op" onClick={() => add('cyclic')}>＋ Cyclic</button>
                <button type="button" className="btn sm" id="btn-add-offcycle" onClick={() => add('off_cycle')}>＋ Off-cycle</button>
                <button type="button" className="btn sm" id="btn-add-smed-step" onClick={addSmed}>⚡＋ SMED Step</button>
                <button type="button" className="btn sm ghost" id="btn-toggle-bulk-ops" onClick={() => setBulkOpen(x => !x)} data-tip="Paste multiple lines to create many operations at once">📋 Bulk</button>
              </div>

              <details style={{ marginTop: 4 }}>
                <summary className="small muted" style={{ cursor: 'pointer' }}>📊 Matrix / CSV imports</summary>
                <div className="col" style={{ marginTop: 6, gap: 6 }}>
                  <label className="btn sm" style={{ alignSelf: 'flex-start' }}>
                    <Icon name="table" size={13} /> Import matrix (.xlsx / .csv)
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv,.tsv"
                      hidden
                      onChange={async e => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        const isText = /\.(csv|tsv|txt)$/i.test(f.name);
                        store.importMatrix(isText ? await f.text() : await f.arrayBuffer(), { mode: 'sequential', label: f.name.replace(/\.[^.]+$/, '') });
                      }}
                    />
                  </label>
                  <textarea rows={2} id="csv-offcycle" placeholder={'name;every X pieces;duration s\nRestock bins;50;120'} value={csv} onChange={e => setCsv(e.target.value)} />
                  <button
                    type="button"
                    className="btn sm"
                    id="btn-import-csv"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => {
                      const rows = parseOffCycleCsv(csv);
                      if (!rows.length) { store.toast('No valid row (expected: name;every;duration)'); return; }
                      store.commit(p => rows.reduce((acc, r) => addOperation(acc, { name: r.name, scope: 'off_cycle', category: 'NNVA', batchMode: 'periodic', frequencyConfig: { ...defaultFrequency(), piecesInterval: r.every, manualDurationSec: r.durationSec } }).project, p));
                      store.toast(`${rows.length} off-cycle task(s) imported`);
                      setCsv('');
                    }}
                  >
                    Import CSV
                  </button>
                </div>
              </details>
            </div>
          </div>
        ) : (
          <div className="body">
            <LineSetupTab />
          </div>
        )}
      </div>
    </div>
  );
}
