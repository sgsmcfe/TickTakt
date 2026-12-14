import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, ChartFrame, Kpi, Seg, pageTitle, Empty } from '../common';
import { computeVsm, type VsmPace } from '../../engine/vsm';
import {
  addBuffer, updateBuffer, deleteBuffer, cyclicOps, setSimVsmWip, resetSimVsm,
  addSimBuffer, updateSimBuffer, deleteSimBuffer, addSimStep, updateSimStep, deleteSimStep,
} from '../../state/actions';
import type { Category, WipBuffer } from '../../types/domain';

export function MiniVsmView() {
  const { project, store } = useStudy();
  const a = useAnalysis(); const fmt = useFmt();
  const [pace, setPace] = useState<VsmPace>(project.methodology?.vsmDefaultPace ?? 'takt');
  const sim = project.kaizen.active;
  const vCur = useMemo(() => computeVsm(project, pace, a, { future: false }), [project, pace, a]);
  const v = useMemo(() => (sim ? computeVsm(project, pace, a, { future: true }) : vCur), [project, pace, a, sim, vCur]);

  const stName = (id?: string) => project.stations.find(s => s.id === id)?.name ?? 'Unassigned';
  const opName = (id?: string) => {
    if (!id) return '';
    const opr = project.operators.find(o => o.id === id);
    if (opr) return opr.name;
    const vb = project.kaizen.virtualBars.find(x => x.id === id);
    if (vb) return vb.name;
    return id.startsWith('sc-op-') ? `Operator ${id.slice(6)}` : '';
  };
  const up = (id: string, patch: Partial<WipBuffer>) => store.commit(p => updateBuffer(p, id, patch), `buf:${id}:${Object.keys(patch).join()}`);

  const wipOverrides = project.kaizen.vsmWipOverrides ?? {};
  const hasWipOverrides = Object.keys(wipOverrides).length > 0;
  const wipSaved = vCur.totalWip - v.totalWip;
  const procSaved = vCur.processSec - v.processSec;
  const waitSaved = vCur.waitSec - v.waitSec;
  const leadSaved = vCur.leadSec - v.leadSec;
  const pceGain = v.pcePct - vCur.pcePct;

  const BW = 150; const GAP = 90; const W = Math.max(600, v.boxes.length * (BW + GAP) + 40); const H = 300;
  return (
    <div id="view-vsm">
      {pageTitle(
        `Mini-VSM & WIP${sim ? ' (Simulation)' : ''}`,
        sim
          ? 'Simulation active — test WIP buffer caps, What-If flows, and Kaizen cycle reductions without altering your measured baseline'
          : 'Process boxes from the timed operations, buffers between them, Little\'s Law lead time and process cycle efficiency',
      )}
      <div className="kpis">
        <Kpi
          label={sim ? 'Total WIP (Sim)' : 'Total WIP'}
          value={v.totalWip.toFixed(1)}
          tone={sim && Math.abs(wipSaved) > 0.05 ? (wipSaved > 0 ? 'good' : 'warn') : undefined}
          sub={sim && Math.abs(wipSaved) > 0.05 ? `Measured ${vCur.totalWip.toFixed(1)} pcs (${wipSaved > 0 ? '−' : '+'}${Math.abs(wipSaved).toFixed(1)})` : 'pieces (avg)'}
        />
        <Kpi
          label={sim ? 'Process time (Simulation)' : 'Process time'}
          value={fmt(v.processSec)}
          tone={sim && Math.abs(procSaved) > 0.05 ? (procSaved > 0 ? 'good' : 'warn') : undefined}
          sub={sim && Math.abs(procSaved) > 0.05 ? `Measured ${fmt(vCur.processSec)} (−${fmt(procSaved)})` : undefined}
        />
        <Kpi
          label={sim ? 'Waiting time (Sim)' : 'Waiting time (WIP × pace)'}
          value={fmt(v.waitSec)}
          tone={sim && Math.abs(waitSaved) > 0.05 ? (waitSaved > 0 ? 'good' : 'warn') : undefined}
          sub={sim && Math.abs(waitSaved) > 0.05 ? `Measured ${fmt(vCur.waitSec)} (${waitSaved > 0 ? '−' : '+'}${fmt(Math.abs(waitSaved))})` : undefined}
        />
        <Kpi
          id="kpi-lead"
          label={sim ? 'Lead time (Sim)' : 'Lead time'}
          value={fmt(v.leadSec)}
          tone={sim && Math.abs(leadSaved) > 0.05 ? (leadSaved > 0 ? 'good' : 'warn') : undefined}
          sub={sim && Math.abs(leadSaved) > 0.05 ? `Measured ${fmt(vCur.leadSec)} (${leadSaved > 0 ? '−' : '+'}${fmt(Math.abs(leadSaved))})` : undefined}
        />
        <Kpi
          label={sim ? 'PCE (Sim)' : 'PCE (VA / lead)'}
          value={`${v.pcePct.toFixed(1)}%`}
          tone={sim && pceGain > 0.1 ? 'good' : v.pcePct < 5 ? 'bad' : v.pcePct < 25 ? 'warn' : 'good'}
          sub={sim && Math.abs(pceGain) > 0.1 ? `Measured ${vCur.pcePct.toFixed(1)}% (+${pceGain.toFixed(1)} pts)` : undefined}
        />
      </div>
      <Card title={sim ? 'Value stream (Simulation)' : 'Value stream (current state)'} actions={<Seg label="Pace" value={pace} onChange={setPace} options={[{ v: 'takt', l: 'Pace = takt' }, { v: 'bottleneck', l: 'Pace = bottleneck' }]} />}>
        {v.boxes.length ? (
          <ChartFrame name="mini-vsm">
            <svg className="chart" viewBox={`0 0 ${W} ${H}`} id="chart-vsm">
              {v.boxes.map((b, i) => {
                const x = 20 + i * (BW + GAP);
                const bufs = v.buffers.filter(q => q.afterBoxIndex === i);
                const baseBox = sim ? vCur.boxes.find(cb => cb.stationId === b.stationId && cb.operatorId === b.operatorId) : undefined;
                const boxSaved = baseBox ? baseBox.total - b.total : 0;
                return (
                  <g key={b.id}>
                    <rect x={x} y={40} width={BW} height={110} rx={6} fill="var(--panel-2)" stroke={b.isSim ? 'var(--va)' : sim && boxSaved > 0.05 ? 'var(--va)' : 'var(--accent)'} strokeWidth={b.isSim || (sim && boxSaved > 0.05) ? 2 : 1.5} strokeDasharray={b.isSim ? '5 3' : undefined} />
                    <text x={x + 8} y={60} style={{ fontWeight: 700, fill: 'var(--text)' }}>{`${(b.stationName ?? stName(b.stationId)).slice(0, 16)}${b.parallel && b.parallel > 1 ? ` ×${b.parallel}` : ''}`}</text>
                    <text x={x + 8} y={78}>{opName(b.operatorId)}</text>
                    <text x={x + 8} y={98}>CT {fmt(b.total)}{sim && boxSaved > 0.05 ? ` (−${fmt(boxSaved)})` : ''}</text>
                    <text x={x + 8} y={114}>VA {fmt(b.va)}{b.maskedSec && b.maskedSec > 0.05 ? ` · // ${fmt(b.maskedSec)}` : ''}</text>
                    <text x={x + 8} y={130}>{b.opIds.length} op(s){b.machine > 0 ? ` · M ${fmt(b.machine)}` : ''}</text>
                    {i < v.boxes.length - 1 ? <line x1={x + BW} x2={x + BW + GAP} y1={95} y2={95} stroke="var(--text-2)" strokeWidth={2} strokeDasharray="6 4" /> : null}
                    {bufs.map((q, j) => (
                      <g key={q.buffer.id} transform={`translate(${x + BW + GAP / 2 - 18}, ${170 + j * 60})`}>
                        <polygon points="18,0 36,32 0,32" fill={q.overflow ? 'var(--bad)' : q.wip < q.baselineWip - 1e-6 ? 'var(--va)' : 'var(--nnva)'} />
                        <text x={18} y={26} textAnchor="middle" style={{ fill: '#fff', fontWeight: 700, fontSize: 11 }}>I</text>
                        <text x={18} y={46} textAnchor="middle">{q.wip < q.baselineWip - 1e-6 ? `${q.baselineWip.toFixed(0)}→${q.wip.toFixed(1)}` : `${q.wip.toFixed(1)} pcs`}</text>
                        <text x={18} y={58} textAnchor="middle">{fmt(q.waitSec)}</text>
                      </g>
                    ))}
                  </g>
                );
              })}
              <line x1={20} x2={W - 20} y1={H - 14} y2={H - 14} stroke="var(--border-strong)" />
              <text x={20} y={H - 20}>Lead {fmt(v.leadSec)} · VA {fmt(v.vaSec)} · PCE {v.pcePct.toFixed(1)}%</text>
            </svg>
          </ChartFrame>
        ) : <Empty>No cyclic operations timed yet.</Empty>}
      </Card>
      <div style={{ height: 14 }} />
      <Card
        title={sim ? 'Buffers / WIP (Simulation WIP & Sim Buffers protect measured baseline)' : 'Buffers / WIP'}
        actions={
          <div className="row wrap" style={{ gap: 6 }}>
            {sim && (hasWipOverrides || (project.kaizen.simSteps?.length ?? 0) > 0 || (project.kaizen.simBuffers?.length ?? 0) > 0) ? (
              <button type="button" className="btn sm ghost" id="btn-vsm-reset-overrides" onClick={() => store.commit(resetSimVsm)}>
                Reset Sim VSM
              </button>
            ) : null}
            {sim ? (
              <button type="button" className="btn sm primary" id="btn-add-sim-buffer" onClick={() => store.commit(p => addSimBuffer(p).project)}>＋ Sim Buffer</button>
            ) : null}
            <button type="button" className={`btn sm ${sim ? '' : 'primary'}`} id="btn-add-buffer" onClick={() => store.commit(p => addBuffer(p).project)}>＋ Buffer</button>
          </div>
        }
        flush
      >
        {project.buffers.length || (sim && (project.kaizen.simBuffers?.length ?? 0) > 0) ? (
          <div className="tablewrap" style={{ border: 0, maxHeight: 420 }}><table className="t" id="table-buffers"><thead><tr>
            <th>Name</th><th>After operation</th><th className="num">{sim ? 'Min (Meas.)' : 'Min'}</th><th className="num">{sim ? 'Avg (Meas.)' : 'Avg'}</th><th className="num">{sim ? 'Max (Meas.)' : 'Max'}</th>
            <th className="num">Capacity</th><th className="num">Transfer batch</th>
            {sim ? <th className="num">Sim WIP (avg)</th> : null}
            <th>Status</th><th />
          </tr></thead><tbody>
            {project.buffers.map(b => {
              const r = v.buffers.find(q => q.buffer.id === b.id);
              const hasOv = b.id in wipOverrides;
              const ovVal = wipOverrides[b.id];
              const targetWip = hasOv && ovVal !== undefined && ovVal < b.wipAvg
                ? ovVal
                : Math.max(1, b.maxCapacity > 0 && b.maxCapacity < b.wipAvg ? b.maxCapacity : Math.round(b.wipAvg * 0.5));
              return <tr key={b.id} data-buffer-row={b.id}>
                <td><input type="text" value={b.name} aria-label="Buffer name" onChange={e => up(b.id, { name: e.target.value })} /></td>
                <td><select value={b.afterOperationId ?? ''} aria-label="After operation" onChange={e => up(b.id, { afterOperationId: e.target.value || undefined })}><option value="">— not placed —</option>{cyclicOps(project).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></td>
                {(['wipMin', 'wipAvg', 'wipMax', 'maxCapacity', 'transferBatchSize'] as const).map(k => (
                  <td key={k} className="num"><input type="number" min={0} style={{ width: 64 }} aria-label={k} value={b[k]} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) up(b.id, { [k]: n }); }} /></td>
                ))}
                {sim ? (
                  <td className="num">
                    <input type="number" min={0} step="0.5" style={{ width: 68 }} data-vsm-sim-wip={b.id}
                      aria-label={`Sim WIP ${b.name}`}
                      value={hasOv && ovVal !== undefined ? ovVal : ''}
                      placeholder={String(r?.wip ?? b.wipAvg)}
                      onChange={e => {
                        const raw = e.target.value.trim();
                        if (raw === '') { store.commit(p => setSimVsmWip(p, b.id, undefined)); return; }
                        const n = Number(raw);
                        if (Number.isFinite(n) && n >= 0) store.commit(p => setSimVsmWip(p, b.id, n), `vsmSim:${b.id}`);
                      }} />
                  </td>
                ) : null}
                <td>{!r ? <span className="badge warn">not placed</span> : r.overflow ? <span className="badge bad">overflow</span> : r.wip < r.baselineWip - 1e-6 ? <span className="badge good">sim {r.wip} pcs</span> : <span className="badge good">ok</span>}</td>
                <td><div className="row" style={{ gap: 4 }}>
                  <button type="button" className="btn sm ghost" data-buffer-pdca={b.id} title="Create PDCA action to reduce WIP" onClick={() => {
                    if (hasOv) store.commit(p => setSimVsmWip(p, b.id, undefined));
                    store.addPdcaAction({
                      title: `Reduce WIP at "${b.name}" (${b.wipAvg} → ${targetWip} pcs)`,
                      source: 'vsm',
                      mudaTagId: 'muda-inventory',
                      reductionMode: 'sec',
                      reductionValue: 0,
                      vsmEffect: { bufferId: b.id, targetWipAvg: targetWip },
                      simLink: { kind: 'vsm_wip', refId: b.id, meta: `WIP ${b.wipAvg}→${targetWip}` },
                      note: `Kanban / FIFO lane cap <= ${targetWip} pcs (capacity ${b.maxCapacity})`,
                    });
                  }}>+ PDCA</button>
                  <button type="button" className="btn sm ghost" aria-label="Delete buffer" onClick={() => store.commit(p => deleteBuffer(p, b.id))}>✕</button>
                </div></td>
              </tr>;
            })}
            {sim ? (project.kaizen.simBuffers ?? []).map(b => {
              const r = v.buffers.find(q => q.buffer.id === b.id);
              const upSim = (patch: Partial<WipBuffer>) => store.commit(p => updateSimBuffer(p, b.id, patch), `simbuf:${b.id}`);
              return <tr key={b.id} data-sim-buffer-row={b.id} style={{ background: 'var(--accent-soft)' }}>
                <td>
                  <div className="row" style={{ gap: 4 }}>
                    <span className="badge good">Sim</span>
                    <input type="text" value={b.name} aria-label="Sim buffer name" onChange={e => upSim({ name: e.target.value })} />
                  </div>
                </td>
                <td>
                  <select value={b.afterOperationId ?? ''} aria-label="Sim buffer after operation" onChange={e => upSim({ afterOperationId: e.target.value || undefined })}>
                    <option value="">— not placed —</option>
                    {cyclicOps(project).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                    {(project.kaizen.simSteps ?? []).map(s => <option key={s.id} value={s.id}>[Sim] {s.name}</option>)}
                  </select>
                </td>
                <td className="num"><span className="small faint">—</span></td>
                <td className="num"><span className="small faint">—</span></td>
                <td className="num"><span className="small faint">—</span></td>
                <td className="num"><input type="number" min={0} style={{ width: 64 }} aria-label="Sim buffer capacity" value={b.maxCapacity} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSim({ maxCapacity: n }); }} /></td>
                <td className="num"><input type="number" min={1} style={{ width: 64 }} aria-label="Sim buffer transfer batch" value={b.transferBatchSize} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 1) upSim({ transferBatchSize: n }); }} /></td>
                <td className="num"><input type="number" min={0} step="0.5" style={{ width: 68 }} data-sim-buf-wip={b.id} aria-label={`Sim buffer WIP ${b.name}`} value={b.wipAvg} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSim({ wipAvg: n, wipMin: Math.min(b.wipMin, n), wipMax: Math.max(b.wipMax, n) }); }} /></td>
                <td>{!r ? <span className="badge warn">not placed</span> : r.overflow ? <span className="badge bad">overflow</span> : <span className="badge good">sim {r.wip} pcs</span>}</td>
                <td><button type="button" className="btn sm ghost" aria-label="Delete sim buffer" onClick={() => store.commit(p => deleteSimBuffer(p, b.id))}>✕</button></td>
              </tr>;
            }) : null}
          </tbody></table></div>
        ) : <Empty>No buffer yet — add one to model WIP between process steps.</Empty>}
      </Card>
      {sim ? (
        <>
          <div style={{ height: 14 }} />
          <Card
            title="Simulation Steps (new operations / stations — baseline untouched)"
            id="card-sim-steps"
            actions={<button type="button" className="btn sm primary" id="btn-add-sim-step" onClick={() => store.commit(p => addSimStep(p).project)}>＋ Sim Step</button>}
            flush
          >
            {(project.kaizen.simSteps?.length ?? 0) > 0 ? (
              <div className="tablewrap" style={{ border: 0 }}>
                <table className="t" id="table-sim-steps">
                  <thead><tr>
                    <th>Step name</th><th>Station / Box</th><th>Operator</th><th>Category</th><th className="num">Duration (s)</th><th>Insert after</th><th />
                  </tr></thead>
                  <tbody>
                    {(project.kaizen.simSteps ?? []).map(s => (
                      <tr key={s.id} data-sim-step-row={s.id}>
                        <td><input type="text" value={s.name} aria-label="Sim step name" onChange={e => store.commit(p => updateSimStep(p, s.id, { name: e.target.value }), `simstep:${s.id}`)} /></td>
                        <td>
                          <div className="row" style={{ gap: 4 }}>
                            <select value={s.stationId ?? ''} aria-label="Sim step station" onChange={e => store.commit(p => updateSimStep(p, s.id, { stationId: e.target.value || undefined, stationName: e.target.value ? undefined : (s.stationName || s.name) }))}>
                              <option value="">(New box)</option>
                              {project.stations.map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
                            </select>
                            {!s.stationId ? (
                              <input type="text" style={{ width: 110 }} value={s.stationName ?? ''} placeholder="Box name" aria-label="Sim box name"
                                onChange={e => store.commit(p => updateSimStep(p, s.id, { stationName: e.target.value }), `simstep:st:${s.id}`)} />
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <select value={s.operatorId ?? ''} aria-label="Sim step operator" onChange={e => store.commit(p => updateSimStep(p, s.id, { operatorId: e.target.value || undefined }))}>
                            <option value="">—</option>
                            {project.operators.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                            {project.kaizen.virtualBars.map(vb => <option key={vb.id} value={vb.id}>{vb.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <select value={s.category} aria-label="Sim step category" onChange={e => store.commit(p => updateSimStep(p, s.id, { category: e.target.value as Category }))}>
                            <option value="VA">VA</option>
                            <option value="NNVA">NNVA</option>
                            <option value="MUDA">MUDA</option>
                            <option value="MACHINE">MACHINE</option>
                          </select>
                        </td>
                        <td className="num">
                          <input type="number" min={0.1} step="0.5" style={{ width: 70 }} data-sim-step-dur={s.id} aria-label="Sim step duration"
                            value={s.durationSec}
                            onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n > 0) store.commit(p => updateSimStep(p, s.id, { durationSec: n }), `simstep:dur:${s.id}`); }} />
                        </td>
                        <td>
                          <select value={s.insertAfterOpId ?? ''} aria-label="Insert after step" onChange={e => store.commit(p => updateSimStep(p, s.id, { insertAfterOpId: e.target.value || undefined }))}>
                            <option value="">(At end)</option>
                            {cyclicOps(project).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                            {(project.kaizen.simSteps ?? []).filter(x => x.id !== s.id).map(x => <option key={x.id} value={x.id}>[Sim] {x.name}</option>)}
                          </select>
                        </td>
                        <td><button type="button" className="btn sm ghost" aria-label="Delete sim step" onClick={() => store.commit(p => deleteSimStep(p, s.id))}>✕</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <Empty>Click <b>＋ Sim Step</b> to add a new virtual operation or station in Simulation mode (appears in VSM &amp; Yamazumi, and can hold new Sim Buffers).</Empty>}
          </Card>
        </>
      ) : null}
      <div style={{ height: 14 }} />
      <Card
        title="What-if"
        actions={project.buffers.length ? (
          <div className="row wrap" style={{ gap: 6 }}>
            <button type="button" className="btn sm" id="btn-vsm-sim-half"
              onClick={() => store.commit(p => p.buffers.reduce((acc, b) => setSimVsmWip(acc, b.id, +(b.wipAvg / 2).toFixed(1)), p))}>
              Apply WIP ÷ 2 (Sim)
            </button>
            <button type="button" className="btn sm" id="btn-vsm-sim-opf"
              onClick={() => store.commit(p => p.buffers.reduce((acc, b) => setSimVsmWip(acc, b.id, Math.min(b.wipAvg, 1)), p))}>
              Apply One-Piece Flow (Sim)
            </button>
            {hasWipOverrides || (project.kaizen.simSteps?.length ?? 0) > 0 || (project.kaizen.simBuffers?.length ?? 0) > 0 ? (
              <button type="button" className="btn sm ghost" id="btn-vsm-sim-reset" onClick={() => store.commit(resetSimVsm)}>
                Reset VSM Sim
              </button>
            ) : null}
          </div>
        ) : undefined}
      >
        <div className="kpis" style={{ marginBottom: 0 }}>
          <Kpi label="WIP halved → lead time" value={fmt(v.whatIf.halfWip.leadSec)} sub={`PCE ${v.whatIf.halfWip.pcePct.toFixed(1)}%`} />
          <Kpi label="One-piece flow → lead time" value={fmt(v.whatIf.onePiece.leadSec)} sub={`PCE ${v.whatIf.onePiece.pcePct.toFixed(1)}%`} tone="good" />
        </div>
      </Card>
    </div>
  );
}
