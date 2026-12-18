import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import {
  addOperation, captureOps, convertOperationKind, defaultFrequency, deleteOperation,
  getOperationKind, moveOperationOrder, opHotkeyLetter, parseOffCycleCsv, reorderOperation,
  sortedOps, updateOperation, type OperationKind,
} from '../../state/actions';
import { Icon } from '../Icons';
import { LineSetupTab, OperationAdvancedFields } from './SmartInspectorPanel';
import type { BatchMode, Category, Operation } from '../../types/domain';

type SubTab = 'operations' | 'setup';

export function OperationsSetupView() {
  const { project, ui, store } = useStudy();
  const [subTab, setSubTab] = useState<SubTab>('operations');
  const [name, setName] = useState('');
  const [csv, setCsv] = useState('');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [expandedAdv, setExpandedAdv] = useState<Record<string, boolean>>({});
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [dragArmedId, setDragArmedId] = useState<string | null>(null);

  const ops = useMemo(() => sortedOps(project), [project]);
  const visibleIdx = useMemo(
    () => new Map(captureOps(project, ui.captureScope, ui.activeOperatorId, ui.filterByOperator && !!ui.activeOperatorId).map((o, idx) => [o.id, idx])),
    [project, ui.captureScope, ui.activeOperatorId, ui.filterByOperator],
  );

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
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="small muted">
                Edit all operation parameters directly inline. Drag <span className="mono">⋮⋮</span> or use ↑ / ↓ to reorder — auto codes (<span className="mono">OP1…</span>, <span className="mono">OFF1…</span>, <span className="mono">SMED1…</span>) update automatically.
              </span>
            </div>

            <div className="col" id="ops-inline-list" style={{ gap: 6 }}>
              {ops.map((op, i) => {
                const kind = getOperationKind(op);
                const smed = kind === 'smed';
                const allOpObs = project.observations.filter(x => x.operationId === op.id);
                const totalObs = allOpObs.length;
                const vidOpObs = allOpObs.filter(x => x.videoId === ui.activeVideoId);
                const vidObs = vidOpObs.length;
                const totalPieces = allOpObs.filter(x => !x.excluded).reduce((s, x) => s + Math.max(1, Math.round(x.batchSize || 1)), 0);
                const vidPieces = vidOpObs.filter(x => !x.excluded).reduce((s, x) => s + Math.max(1, Math.round(x.batchSize || 1)), 0);
                const vIdx = visibleIdx.get(op.id);
                const hotkey = vIdx !== undefined ? opHotkeyLetter(vIdx) : undefined;
                const advOpen = !!expandedAdv[op.id];
                const isDragging = dragId === op.id;
                const isDropTarget = dragOverId === op.id && dragId !== op.id;

                return (
                  <div
                    key={op.id}
                    data-op-row={op.id}
                    draggable={dragArmedId === op.id}
                    onDragStart={e => {
                      setDragId(op.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', op.id);
                    }}
                    onDragOver={e => {
                      if (!dragId || dragId === op.id) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverId !== op.id) setDragOverId(op.id);
                    }}
                    onDragLeave={() => {
                      if (dragOverId === op.id) setDragOverId(null);
                    }}
                    onDrop={e => {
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
                    className={`card op-inline-row ${isDragging ? 'dragging' : ''} ${isDropTarget ? 'drop-target' : ''}`}
                    style={{ boxShadow: 'none' }}
                  >
                    <div className="row wrap" style={{ padding: '6px 8px', gap: 6, alignItems: 'center' }}>
                      <span
                        className="drag-handle mono"
                        data-drag-handle={op.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Drag to reorder ${op.name}`}
                        data-tip="Drag to reorder operation"
                        onMouseDown={() => setDragArmedId(op.id)}
                        onMouseUp={() => setDragArmedId(null)}
                      >
                        ⋮⋮
                      </span>
                      <span className="badge mono" data-tip={hotkey ? `Hotkey: ${hotkey}` : `Order #${i + 1}`}>
                        {hotkey ?? `#${i + 1}`}
                      </span>
                      <span className="badge mono" data-op-code={op.id} data-tip={`Operation code: ${op.code || '—'}`}>
                        {op.code || '—'}
                      </span>

                      <select
                        aria-label={`Type ${op.name}`}
                        data-op-kind={op.id}
                        value={kind}
                        style={{ width: 76, fontSize: 11.5, padding: '3px 5px' }}
                        data-tip="Operation type (Cyclic / Off-cycle / SMED)"
                        onChange={e => store.commit(p => convertOperationKind(p, op.id, e.target.value as OperationKind), `op:${op.id}:kind`)}
                      >
                        <option value="cyclic">CYC</option>
                        <option value="off_cycle">OFF</option>
                        <option value="smed">SMED</option>
                      </select>

                      {smed ? (
                        <select
                          aria-label={`SMED type ${op.name}`}
                          data-op-smed-type={op.id}
                          value={op.smedType ?? 'internal'}
                          style={{ width: 72, fontSize: 11.5, padding: '3px 5px' }}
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
                          style={{ width: 72, fontSize: 11.5, padding: '3px 5px' }}
                          data-tip="Lean value category"
                          onChange={e => store.commit(p => updateOperation(p, op.id, { category: e.target.value as Category }), `op:${op.id}:cat`)}
                        >
                          <option value="VA">VA</option>
                          <option value="NNVA">NNVA</option>
                          <option value="MUDA">MUDA</option>
                          <option value="MACHINE">MACH</option>
                        </select>
                      )}

                      <input
                        type="text"
                        className="inline-input grow"
                        style={{ minWidth: 160 }}
                        aria-label={`Operation name ${op.name}`}
                        value={op.name}
                        data-tip={op.name}
                        onChange={e => store.commit(p => updateOperation(p, op.id, { name: e.target.value }), `op:${op.id}:name`)}
                      />

                      <select
                        aria-label={`Default station ${op.name}`}
                        value={op.defaultStationId ?? ''}
                        style={{ width: 120, fontSize: 12, padding: '3px 5px' }}
                        data-tip="Default station"
                        onChange={e => store.commit(p => updateOperation(p, op.id, { defaultStationId: e.target.value || undefined }), `op:${op.id}:st`)}
                      >
                        <option value="">Station —</option>
                        {project.stations.map(s => <option key={s.id} value={s.id}>{s.code || s.name}</option>)}
                      </select>

                      <select
                        aria-label={`Default operator ${op.name}`}
                        value={op.defaultOperatorId ?? ''}
                        style={{ width: 120, fontSize: 12, padding: '3px 5px' }}
                        data-tip="Default operator"
                        onChange={e => store.commit(p => updateOperation(p, op.id, { defaultOperatorId: e.target.value || undefined }), `op:${op.id}:opr`)}
                      >
                        <option value="">Operator —</option>
                        {project.operators.map(o => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}
                      </select>

                      <select
                        aria-label={`Default location ${op.name}`}
                        value={op.defaultLocationId ?? ''}
                        style={{ width: 115, fontSize: 12, padding: '3px 5px' }}
                        data-tip="Default location"
                        onChange={e => store.commit(p => updateOperation(p, op.id, { defaultLocationId: e.target.value || undefined }), `op:${op.id}:loc`)}
                      >
                        <option value="">Location —</option>
                        {project.locations.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </select>

                      <select
                        aria-label={`Batch mode ${op.name}`}
                        value={op.batchMode}
                        style={{ width: 92, fontSize: 12, padding: '3px 5px' }}
                        data-tip="Batch mode"
                        onChange={e => store.commit(p => updateOperation(p, op.id, { batchMode: e.target.value as BatchMode }), `op:${op.id}:bm`)}
                      >
                        <option value="one_piece">1-piece</option>
                        <option value="batch">Batch</option>
                        <option value="periodic">Periodic</option>
                      </select>

                      <input
                        type="number"
                        min={1}
                        aria-label={`Default batch size ${op.name}`}
                        value={op.defaultBatchSize}
                        style={{ width: 52, fontSize: 12, padding: '3px 5px' }}
                        data-tip="Default batch size (pieces)"
                        onChange={e => store.commit(p => updateOperation(p, op.id, { defaultBatchSize: Math.max(1, Math.floor(Number(e.target.value) || 1)) }), `op:${op.id}:bs`)}
                      />

                      <input
                        type="number"
                        min={0}
                        step="0.1"
                        aria-label={`Manual LRT (s) ${op.name}`}
                        value={op.manualLrtOverrideSec ?? ''}
                        placeholder="LRT auto"
                        style={{ width: 72, fontSize: 12, padding: '3px 5px' }}
                        data-tip="Manual LRT override (seconds)"
                        onChange={e => store.commit(p => updateOperation(p, op.id, { manualLrtOverrideSec: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) }), `op:${op.id}:lrt`)}
                      />

                      <span
                        className={`badge mono ${totalPieces === 0 ? 'warn' : ''}`}
                        data-tip={`${vidPieces} pcs (${vidObs} obs) on active video · ${totalPieces} pcs (${totalObs} obs) total in study`}
                      >
                        {totalPieces === 0 ? '0 pcs' : totalPieces > vidPieces ? `${vidPieces}/${totalPieces} pcs` : `${totalPieces} pcs`}
                      </span>

                      <button type="button" className="btn sm ghost" aria-label="Move up" data-tip="Move operation up" onClick={() => store.commit(p => moveOperationOrder(p, op.id, -1))}>↑</button>
                      <button type="button" className="btn sm ghost" aria-label="Move down" data-tip="Move operation down" onClick={() => store.commit(p => moveOperationOrder(p, op.id, 1))}>↓</button>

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

                    {advOpen ? (
                      <div style={{ padding: '0 8px 8px 8px' }}>
                        <OperationAdvancedFields op={op} />
                      </div>
                    ) : null}
                  </div>
                );
              })}

              {ops.length === 0 ? <p className="empty">No operations defined yet — add one below.</p> : null}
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
