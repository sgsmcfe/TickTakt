import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, CAT_COLOR, ChartFrame, Check, Kpi, Legend, Seg, pageTitle, Empty } from '../common';
import { Icon } from '../Icons';
import { DispersionChart, ParetoChart } from './charts';
import { computeSimulatedPareto, findMudaGroupForPdca, isMudaNotePdca } from '../../engine/yamazumi';
import { computeReba } from '../../engine/ergonomics';
import { parseBasicMost } from '../../engine/timeFormat';
import { addMudaTag, isSmedOp, sortedOps } from '../../state/actions';
import { defaultMethodology } from '../../data/defaults';
import type { Category, Operation } from '../../types/domain';

export function VariationsMudasView() {
  const { project, ui, store } = useStudy();
  const a = useAnalysis(); const fmt = useFmt();
  const sim = project.kaizen.active;
  const amortizePieces = project.methodology?.amortizeByStudyPieces === true;
  const [onlyUnexplained, setOnly] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'cyclic' | 'smed'>('all');
  const [selOps, setSelOps] = useState<string[]>([]);
  const [newMuda, setNewMuda] = useState('');

  const allSortedOps = useMemo(() => sortedOps(project), [project]);
  const seqByOpId = useMemo(() => {
    const map = new Map<string, number>();
    allSortedOps.forEach((o, i) => map.set(o.id, i + 1));
    return map;
  }, [allSortedOps]);

  const opName = (id: string) => project.operations.find(o => o.id === id)?.name ?? id;
  const opFullLabel = (id: string) => {
    const o = project.operations.find(x => x.id === id);
    if (!o) return id;
    const seq = seqByOpId.get(id);
    const prefix = seq ? `#${seq}` : '';
    const smed = isSmedOp(o) ? '⚡ ' : '';
    return `${smed}${prefix}${o.code ? ` ${o.code}` : ''} · ${o.name}`.trim();
  };
  const opColor = (id: string) => {
    const o = project.operations.find(x => x.id === id);
    if (!o) return '#888';
    return CAT_COLOR[isSmedOp(o) ? 'OFFCYCLE' : o.scope === 'off_cycle' ? 'OFFCYCLE' : o.category] ?? '#888';
  };
  const opBadge = (id: string) => {
    const o = project.operations.find(x => x.id === id);
    if (!o) return <span>{id}</span>;
    const seq = seqByOpId.get(id);
    const smed = isSmedOp(o);
    const color = opColor(id);
    return (
      <span className="row" style={{ gap: 5, display: 'inline-flex', alignItems: 'center' }}>
        <span className="dot" style={{ background: color }} />
        {seq ? <span className="badge mono" style={{ fontSize: 10 }}>#{seq}</span> : null}
        {o.code ? <span className="badge mono">{o.code}</span> : null}
        <span>{o.name}</span>
        {smed ? <span className="badge warn" style={{ fontSize: 9.5 }}>SMED {o.smedType === 'external' ? 'EXT' : 'INT'}</span> : null}
        <button
          type="button"
          className="btn sm ghost"
          data-op-wrench={o.id}
          aria-label={`Configure ${o.name}`}
          title={`Paramètres ${o.code ? `${o.code} · ` : ''}${o.name}`}
          onClick={e => {
            e.stopPropagation();
            store.setUiFlag({ editingOpId: ui.editingOpId === o.id ? undefined : o.id });
          }}
        >
          <Icon name="wrench" size={12} />
        </button>
      </span>
    );
  };

  const statForOp = (op: Operation) => op.scope === 'cyclic' ? a.ops[op.id] : a.smedOpStats?.[op.id];
  const opsList = useMemo(
    () => allSortedOps.filter(o => {
      if (scopeFilter === 'cyclic') return o.scope === 'cyclic';
      if (scopeFilter === 'smed') return isSmedOp(o);
      return o.scope === 'cyclic' || isSmedOp(o);
    }),
    [allSortedOps, scopeFilter],
  );
  const opsStats = useMemo(
    () => opsList.map(o => statForOp(o)).filter((s): s is NonNullable<typeof s> => !!s && s.n > 0),
    [opsList, a],
  );
  const cyclicStats = useMemo(
    () => allSortedOps.filter(o => o.scope === 'cyclic').map(o => a.ops[o.id]).filter((s): s is NonNullable<typeof s> => !!s && s.n > 0),
    [allSortedOps, a],
  );
  const smedCount = useMemo(() => allSortedOps.filter(isSmedOp).length, [allSortedOps]);
  const allOutlierIds = useMemo(() => opsStats.flatMap(s => s.outlierIds), [opsStats]);
  const spikes = useMemo(() => cyclicStats.flatMap(s => s.obs.filter(o => o.unexplained).map(o => ({ ...o, opId: s.operationId }))).sort((x, y) => y.delta - x.delta), [cyclicStats]);
  const lowRep = cyclicStats.filter(s => s.lowRepeatability).length;
  const suffOps = cyclicStats.filter(s => s.sampleSufficient).length;
  const confPct = project.methodology?.confidenceLevelPct ?? 95;
  const precPct = project.methodology?.targetPrecisionPct ?? 5;
  const simPareto = useMemo(() => computeSimulatedPareto(project, a), [project, a]);
  const totalSimGain = simPareto.reduce((s, r) => s + r.gainSec, 0);
  const effectiveLostSec = sim ? Math.max(0, a.totalLostSec - totalSimGain) : a.totalLostSec;
  const paretoChartRows = useMemo(() => {
    if (!sim || totalSimGain <= 0) return a.pareto;
    const sorted = [...simPareto].filter(r => r.afterSec > 1e-6).sort((x, y) => y.afterSec - x.afterSec);
    const total = sorted.reduce((s, r) => s + r.afterSec, 0) || 1;
    let acc = 0;
    return sorted.map(r => {
      acc += r.afterSec;
      return { key: r.key, name: r.name, lostSec: r.afterSec, pct: (r.afterSec / total) * 100, cumPct: (acc / total) * 100, unexplained: r.unexplained };
    });
  }, [sim, totalSimGain, a.pareto, simPareto]);

  const excludeOutliers = (ids: string[]) => {
    if (!ids.length) return;
    const set = new Set(ids);
    store.commit(p => ({
      ...p,
      observations: p.observations.map(o => (set.has(o.id) ? { ...o, excluded: true } : o)),
    }));
    store.toast(`Excluded ${ids.length} statistical outlier(s)`);
  };
  const pdcaList = project.kaizen.pdca ?? [];
  const rows = onlyUnexplained ? opsStats.filter(s => s.obs.some(o => o.unexplained)) : opsStats;

  return (
    <div id="view-variations">
      {pageTitle(`Variations & Mudas${sim ? ' (Simulation)' : ''}`, 'Lowest Repeatable Time (LRT) per cyclic & SMED operation, dispersion, ILO/Student sample adequacy, Muda Pareto & linked causes', 'variations')}
      <div className="kpis">
        <Kpi id="kpi-total-lost" label={sim ? 'Total lost time vs LRT (Sim)' : 'Total lost time vs LRT'} value={fmt(effectiveLostSec)} tone={effectiveLostSec > 0 ? 'warn' : 'good'} sub={sim && totalSimGain > 0 ? `Measured ${fmt(a.totalLostSec)} (−${fmt(totalSimGain)} saved)` : totalSimGain > 0 ? `sim: -${fmt(totalSimGain)} saved` : undefined} />
        <Kpi label="Unexplained lost time" value={fmt(a.unexplainedLostSec)} tone={a.unexplainedLostSec > 0 ? 'bad' : 'good'} />
        <Kpi id="kpi-spikes" label="Unexplained spikes" value={a.unexplainedCount} tone={a.unexplainedCount ? 'bad' : 'good'} sub={`> ${project.lrt.variationThresholdPct}% above LRT, no Muda tag`} />
        <Kpi label="Low repeatability ops" value={lowRep} tone={lowRep ? 'warn' : 'good'} sub={`< ${project.lrt.minRepeats} repeats within tolerance`} />
        <Kpi id="kpi-sample-adequacy" label={`Sample adequacy (${confPct}% IC)`} value={`${suffOps} / ${cyclicStats.length}`} tone={cyclicStats.length && suffOps === cyclicStats.length ? 'good' : 'warn'} sub={`Target ±${precPct}% precision (Student-t)`} />
      </div>
      <div className="grid2">
        <Card title={sim && totalSimGain > 0 ? 'Muda Pareto (Simulation — after reductions)' : 'Muda Pareto (lost time vs LRT)'}><ChartFrame name="muda-pareto"><ParetoChart id="chart-pareto" rows={paretoChartRows} fmt={fmt} /></ChartFrame>
          <Legend items={[{ label: 'Tagged Muda', color: 'var(--muda)' }, { label: 'Untagged / unexplained', color: 'var(--text-3)' }, { label: 'Cumulative %', color: 'var(--accent)' }]} /></Card>
        <Card title={`Unexplained spikes (${spikes.length})`}>
          {spikes.length ? (
            <div className="tablewrap"><table className="t" id="table-spikes"><thead><tr><th>Operation</th><th className="num">Time</th><th className="num">Δ vs LRT</th><th /></tr></thead><tbody>
              {spikes.map(s => <tr key={s.id}><td>{opBadge(s.opId)}</td><td className="num">{fmt(s.unitSec)}</td><td className="num" style={{ color: 'var(--bad)' }}>+{fmt(s.delta)}</td>
                <td><button className="btn sm" onClick={() => store.openObsClips([s.id], `${opName(s.opId)} · Spike`, s.id, 'nearby')}>▶ Watch &amp; tag</button></td></tr>)}
            </tbody></table></div>
          ) : <Empty>✔ Every significant variation is explained by a Muda tag.</Empty>}
        </Card>
      </div>
      <div style={{ height: 14 }} />
      <Card title={`Causes Muda liées — Fréquence, Temps moyen & Somme (${a.mudaGroups.length})`} id="muda-groups-panel" flush>
        {a.mudaGroups.length ? (
          <div className="tablewrap" style={{ border: 0 }}>
            <table className="t" id="table-muda-groups">
              <thead>
                <tr>
                  <th>Type Muda</th>
                  <th>Note / Cause liée</th>
                  <th>Opérations</th>
                  <th className="num">Fréquence</th>
                  <th className="num">Temps moy. / app.</th>
                  <th className="num">Somme totale</th>
                  <th className="num">Impact / pièce</th>
                  <th>Prises vidéo</th>
                  <th>Action PDCA (multi-prises)</th>
                </tr>
              </thead>
              <tbody>
                {a.mudaGroups.map(g => {
                  const linkedPdca = pdcaList.find(act => isMudaNotePdca(act) && findMudaGroupForPdca(act, a)?.key === g.key);
                  return (
                    <tr key={g.key} data-muda-group-row={g.key}>
                      <td><span className="row" style={{ gap: 5 }}><span className="dot" style={{ background: g.color }} /><b>{g.tagName}</b></span></td>
                      <td style={{ whiteSpace: 'normal', minWidth: 140 }}>{g.note || <span className="faint">(sans note)</span>}</td>
                      <td style={{ whiteSpace: 'normal' }}><div className="row wrap" style={{ gap: 6 }}>{g.operationIds.map(id => <span key={id}>{opBadge(id)}</span>)}</div></td>
                      <td className="num" title={`${g.occurrences} apparition(s) sur ${g.refPieces} pièce(s)`}>
                        <b>{g.occurrences}</b> / {g.refPieces} pcs ({g.frequencyPct.toFixed(0)}%)
                      </td>
                      <td className="num">{fmt(g.meanPerOccurrenceSec)}</td>
                      <td className="num"><b>{fmt(g.totalLostSec)}</b></td>
                      <td className="num" style={{ color: 'var(--warn)', fontWeight: 700 }}>{fmt(g.impactPerPieceSec)}/pc</td>
                      <td>
                        <button type="button" className="btn sm" data-muda-group-clips={g.key}
                          onClick={() => store.openObsClips(g.observationIds, `${g.tagName}${g.note ? ` · ${g.note}` : ''} (${g.occurrences} prises)`)}>
                          ▶ Prises ({g.occurrences})
                        </button>
                      </td>
                      <td>
                        {linkedPdca ? (
                          <div className="row wrap" style={{ gap: 4 }}>
                            <Check checked={linkedPdca.enabled}
                              onChange={b => store.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: b ? true : p.kaizen.active, pdca: (p.kaizen.pdca ?? []).map(x => (x.id === linkedPdca.id ? { ...x, enabled: b } : x)) } }))}
                              label="Sim" />
                            <input type="number" min={0} max={100} style={{ width: 54 }} aria-label={`PDCA reduction % for ${g.tagName} ${g.note}`}
                              value={linkedPdca.reductionValue}
                              onChange={e => store.upsertMudaNotePdca(g, e.target.value === '' ? 0 : Number(e.target.value))} />
                            <span className="small muted">%</span>
                            <button type="button" className="btn sm ghost" aria-label="Open PDCA view" onClick={() => store.setView('pdca')}>↗</button>
                          </div>
                        ) : (
                          <button type="button" className="btn sm primary" data-muda-group-pdca={g.key}
                            onClick={() => store.upsertMudaNotePdca(g, 100)}>
                            + PDCA (×{g.occurrences})
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <Empty>Taguez plusieurs prises avec la même cause Muda (via l'inspecteur ou Live) pour regrouper leur fréquence et les éliminer ensemble en PDCA.</Empty>}
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Dispersion per operation" actions={
        <div className="row wrap" style={{ gap: 8 }}>
          {smedCount > 0 ? (
            <Seg label="Scope" value={scopeFilter} onChange={setScopeFilter} options={[
              { v: 'all', l: `All (+${smedCount} SMED)` },
              { v: 'cyclic', l: 'Cyclic' },
              { v: 'smed', l: 'SMED' },
            ]} />
          ) : null}
          <label className="check small"><input type="checkbox" checked={onlyUnexplained} onChange={e => setOnly(e.target.checked)} />Only with spikes</label>
        </div>
      }>
        <ChartFrame name="variation-dispersion"><DispersionChart id="chart-dispersion" ops={rows} opName={opFullLabel} opColor={opColor} fmt={fmt} onPick={(id, opId) => store.openObsClips([id], opName(opId), id, 'nearby')} /></ChartFrame>
        <Legend items={[{ label: 'LRT', color: 'var(--va)' }, { label: 'Observation', color: 'var(--accent)' }, { label: 'Muda tagged', color: 'var(--muda)' }, { label: 'Unexplained spike', color: 'var(--warn)' }]} />
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Operation statistics (editable baseline & ILO sample check)" flush actions={
        <div className="row wrap" style={{ gap: 6 }}>
          <Check id="chk-var-piece-basis" checked={amortizePieces}
            onChange={b => store.commit(p => ({ ...p, methodology: { ...defaultMethodology(), ...(p.methodology ?? {}), amortizeByStudyPieces: b } }))}
            label={`Divide by study pieces (${a.studyPieces} pcs)`} />
          <button type="button" className="btn sm ghost" id="btn-var-open-lrt" onClick={() => store.setView('settings')} title="LRT settings are in Methodology">
            ⚙ LRT settings →
          </button>
          {selOps.length > 0 ? (
            <button type="button" className="btn sm primary" id="btn-var-combined-pdca"
              onClick={() => {
                store.addPdcaAction({
                  title: `Combined Muda/variation reduction (${selOps.length} ops)`,
                  source: 'muda',
                  operationIds: selOps,
                  reductionMode: 'pct',
                  reductionValue: 20,
                  simLink: { kind: 'op_reduction', meta: `-20% variation (${selOps.length} ops)` },
                });
                setSelOps([]);
              }}>✅ + Combined PDCA ({selOps.length} ops)</button>
          ) : null}
          {allOutlierIds.length ? <button type="button" className="btn sm" id="btn-exclude-all-outliers" onClick={() => excludeOutliers(allOutlierIds)}>Exclude all outliers ({allOutlierIds.length})</button> : null}
        </div>
      }>
        <div className="tablewrap" style={{ border: 0 }}><table className="t" id="table-opstats"><thead><tr>
          <th style={{ width: 28 }}>
            <label className="check" title="Select all shown operations">
              <input type="checkbox" aria-label="Select all operations"
                checked={opsList.length > 0 && opsList.every(o => selOps.includes(o.id))}
                onChange={e => setSelOps(e.target.checked ? opsList.map(o => o.id) : [])} />
            </label>
          </th>
          <th>Operation</th><th>Category</th><th className="num">N (pcs) / Req</th><th className="num">Margin ±%</th><th className="num">LRT</th><th className="num">Mean</th><th className="num">CV %</th><th className="num">Mean excess</th><th>Manual LRT</th><th>Rating %</th><th>PFD %</th><th>Outliers</th><th /></tr></thead><tbody>
          {opsList.map(op => {
            const s = statForOp(op);
            const most = op.mostCode ? parseBasicMost(op.mostCode) : undefined;
            const reba = op.ergo ? computeReba(op.ergo) : undefined;
            const isMachine = op.category === 'MACHINE';
            const checked = selOps.includes(op.id);
            const hasPartial = amortizePieces && op.scope === 'cyclic' && s && s.refPieces > 0 && s.pieceCount < s.refPieces;
            return <tr key={op.id} data-opstat-row={op.id}>
              <td>
                <label className="check">
                  <input type="checkbox" aria-label={`Select ${op.name}`} checked={checked}
                    onChange={e => setSelOps(cur => (e.target.checked ? [...new Set([...cur, op.id])] : cur.filter(x => x !== op.id)))} />
                </label>
              </td>
              <td>
                <div className="row wrap" style={{ gap: 4 }}>
                  {opBadge(op.id)}
                  {!s || (s.n === 0 && !s.manualOverride) ? <span className="badge warn" title="Not yet measured in any video or live session">Untimed (0 pcs)</span> : null}
                  {hasPartial ? <span className="badge" title={`Amortized over study pieces: ${s.pieceCount} of ${s.refPieces} pcs (${Math.round(s.occurrenceRatio * 100)}% · ${s.obsCount} obs)`}>{s.pieceCount}/{s.refPieces} pcs</span> : null}
                  {s && s.maskedObsCount > 0 ? <span className="badge" title="Observations marked Masked behind machine">⚙ {s.maskedObsCount} masked</span> : null}
                  {op.mostCode ? <span className="badge" title={`Basic MOST: ${op.mostCode}`}>{most?.valid ? `MOST ${most.sec.toFixed(1)}s` : 'MOST'}</span> : null}
                  {reba?.assessed ? <span className="badge" style={{ background: reba.color, color: '#fff', borderColor: reba.color }} title={`REBA score ${reba.finalScore}`}>REBA {reba.finalScore}</span> : null}
                </div>
              </td>
              <td><select aria-label={`Category ${op.name}`} value={op.category} onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, category: e.target.value as Category } : x)) }))}><option value="VA">VA</option><option value="NNVA">NNVA</option><option value="MUDA">MUDA</option><option value="MACHINE">MACHINE</option></select></td>
              <td className="num">
                {s ? <span className={`badge ${s.sampleSufficient ? 'good' : 'warn'}`} title={`${s.pieceCount} pcs (${s.obsCount} obs) · ${s.sampleSufficient ? 'Sufficient sample size' : `Collect ${Math.max(0, s.requiredN - s.obsCount)} more obs (${s.requiredN} req)`}`}>{s.n} / {s.requiredN}</span> : '0'}
              </td>
              <td className="num">{s && s.obsCount >= 2 ? `±${s.achievedErrorPct.toFixed(1)}%` : '—'}</td>
              <td className="num"><b>{fmt(s?.lrt ?? 0)}</b>{s?.manualOverride && s.n === 0 ? <> <span className="badge" title="Manual override or MOST baseline">ref</span></> : null}</td><td className="num">{fmt(s?.mean ?? 0)}</td>
              <td className="num">{(s?.cv ?? 0) > (project.methodology?.cvWarningPct ?? 15) ? <span className="badge warn" title={`Above CV warning threshold (${project.methodology?.cvWarningPct ?? 15}%)`}>{(s?.cv ?? 0).toFixed(1)}%</span> : (s?.cv ?? 0).toFixed(1)}</td><td className="num">{fmt(s?.meanExcess ?? 0)}</td>
              <td><input type="number" min={0} style={{ width: 66 }} aria-label={`Manual LRT for ${op.name}`} value={op.manualLrtOverrideSec ?? ''} placeholder="auto" onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, manualLrtOverrideSec: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) } : x)) }), `lrt:${op.id}`)} /></td>
              <td><input type="number" min={10} max={250} disabled={isMachine} style={{ width: 58 }} aria-label={`Rating % for ${op.name}`} value={op.ratingPctOverride ?? ''} placeholder={isMachine ? '100' : String(project.methodology?.performanceRatingPct ?? 100)} onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, ratingPctOverride: e.target.value === '' ? undefined : Math.max(10, Number(e.target.value) || 100) } : x)) }), `rating:${op.id}`)} /></td>
              <td><input type="number" min={0} max={50} disabled={isMachine} style={{ width: 54 }} aria-label={`PFD % for ${op.name}`} value={op.pfdPctOverride ?? ''} placeholder={isMachine ? '0' : String(project.methodology?.pfdAllowancePct ?? 0)} onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, pfdPctOverride: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) } : x)) }), `pfd:${op.id}`)} /></td>
              <td>{s && s.outlierIds.length ? <button type="button" className="btn sm" data-exclude-outliers={op.id} onClick={() => excludeOutliers(s.outlierIds)}>Exclude ({s.outlierIds.length})</button> : <span className="faint small">—</span>}</td>
              <td><div className="row" style={{ gap: 4 }}>
                {s && s.obsCount > 0 ? <button type="button" className="btn sm ghost" data-op-clips={op.id} title={`Voir les ${s.obsCount} prises vidéo`} onClick={() => store.openOpClips(op.id, { filter: 'lrt' })}>▶ ({s.obsCount})</button> : null}
                <button type="button" className="btn sm ghost" data-op-pdca={op.id} onClick={() => {
                  const red = Math.max(0.5, +(s?.meanExcess ?? 1).toFixed(1));
                  store.addPdcaAction({ title: `Reduce variation on "${op.name}"`, source: isSmedOp(op) ? 'smed' : 'muda', operationIds: [op.id], reductionMode: 'sec', reductionValue: red, simLink: { kind: isSmedOp(op) ? 'smed' : 'op_reduction', refId: op.id, meta: `-${red}s var` } });
                }}>+ PDCA</button>
              </div></td></tr>;
          })}
        </tbody></table></div>
      </Card>
      <div style={{ height: 14 }} />
      <Card title={`Kaizen notes from video (${a.kaizen.length})`} flush>
        {a.kaizen.length ? <div className="tablewrap" style={{ border: 0 }}><table className="t" id="table-kaizen"><thead><tr><th>Operation</th><th>Take</th><th>Muda</th><th>Note</th><th className="num">Lost</th><th /></tr></thead><tbody>
          {a.kaizen.map((k, i) => <tr key={i}><td>{opBadge(k.operationId)}</td><td>{k.takeCode ? <span className="badge mono">{k.takeCode}</span> : '—'}</td><td>{k.mudaNames.join(', ')}</td><td style={{ whiteSpace: 'normal' }}>{k.note}</td><td className="num">{fmt(k.lostSec)}</td>
            <td><div className="row" style={{ gap: 4 }}>{k.observationId ? <button className="btn sm" onClick={() => store.openObsClips([k.observationId!], `${opName(k.operationId)} · Kaizen`, k.observationId, 'nearby')}>▶</button> : null}<button className="btn sm" onClick={() => store.addPdcaAction({ title: k.note || `Fix ${opName(k.operationId)}`, source: 'muda', operationIds: [k.operationId], reductionMode: 'sec', reductionValue: +(k.lostSec || 1).toFixed(1), simLink: { kind: 'op_reduction', refId: k.operationId } })}>+ PDCA</button></div></td></tr>)}
        </tbody></table></div> : <Empty>No Kaizen notes or Muda tags yet.</Empty>}
      </Card>
      <div style={{ height: 14 }} />
      <Card title={`Muda Tags (${project.mudaTags.length})`} id="card-muda-tags">
        <div className="col" style={{ gap: 8 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            {project.mudaTags.map(t => (
              <span key={t.id} className="chip"><span className="dot" style={{ background: t.color }} />{t.name}</span>
            ))}
          </div>
          <div className="row" style={{ gap: 6, maxWidth: 420 }}>
            <input type="text" id="new-muda" className="grow" placeholder="Custom muda / optimization tag" value={newMuda}
              onChange={e => setNewMuda(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && newMuda.trim()) { store.commit(p => addMudaTag(p, newMuda).project); setNewMuda(''); } }} />
            <button type="button" className="btn sm" id="btn-add-muda" aria-label="Add custom muda tag"
              onClick={() => { store.commit(p => addMudaTag(p, newMuda).project); setNewMuda(''); }}>＋ Add tag</button>
          </div>
        </div>
      </Card>
    </div>
  );
}
