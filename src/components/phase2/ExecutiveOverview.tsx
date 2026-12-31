import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { CAT_COLOR, Card, ChartFrame, Check, Kpi, Legend, pageTitle } from '../common';
import { ParetoChart, YamazumiChart } from './charts';
import { computeSimulatedPareto, computeYamazumi } from '../../engine/yamazumi';
import { computeSpaghetti } from '../../engine/spaghetti';
import { computeVsm } from '../../engine/vsm';
import { computeCapacity, computeTakt } from '../../engine/capacity';
import { computeSmed } from '../../engine/smed';
import { evaluatePdcaPortfolio } from '../../engine/pdca';
import { manualStandardFactor, primaryOperator } from '../../engine/statistics';
import { checkPrecedenceViolations } from '../../engine/pert';
import { fmtInt } from '../../engine/timeFormat';
import { Icon } from '../Icons';

export function ExecutiveOverview() {
  const { project, ui, store } = useStudy();
  const a = useAnalysis(); const fmt = useFmt();
  const sim = project.kaizen.active;
  const [showMixedMeasured, setShowMixedMeasured] = useState(false);
  const hasVariants = (project.variants?.length ?? 0) > 0;
  const showMixed = hasVariants && (sim || showMixedMeasured);
  const takt = computeTakt(project.takt);
  const yam = useMemo(
    () => computeYamazumi(project, {
      view: 'operator', metric: 'lrt', includeOffCycle: true, showMachine: true,
      future: sim, variantMode: showMixed ? 'weighted' : 'off', cycleRegime: ui.cycleRegime,
    }, a),
    [project, sim, showMixed, ui.cycleRegime, a],
  );
  const spag = useMemo(() => computeSpaghetti(project, { route: 'astar', includeOffCycle: true, future: sim }, a), [project, sim, a]);
  const vsm = useMemo(() => computeVsm(project, project.methodology?.vsmDefaultPace ?? 'takt', a, { future: sim }), [project, sim, a]);
  const cap = useMemo(() => computeCapacity(project.takt, yam.kpis.bottleneckSec, { meetsPct: project.methodology?.capacityMeetsPct, nearPct: project.methodology?.capacityNearPct }), [project.takt, project.methodology, yam]);
  const smed = useMemo(() => computeSmed(project, a, { future: sim }), [project, a, sim]);
  const portfolio = useMemo(() => evaluatePdcaPortfolio(project, a), [project, a]);
  const simPareto = useMemo(() => (sim ? computeSimulatedPareto(project, a) : []), [project, a, sim]);
  const displayedPareto = useMemo(() => {
    if (!sim) return a.pareto;
    const rows = simPareto.filter(r => r.afterSec > 1e-6).sort((x, y) => y.afterSec - x.afterSec);
    const total = rows.reduce((s, r) => s + r.afterSec, 0);
    let cum = 0;
    return rows.map(r => {
      cum += r.afterSec;
      return { key: r.key, name: r.name, lostSec: r.afterSec, pct: total > 0 ? (r.afterSec / total) * 100 : 0, cumPct: total > 0 ? (cum / total) * 100 : 0, unexplained: r.unexplained };
    });
  }, [sim, a.pareto, simPareto]);
  const displayedLostSec = useMemo(
    () => (sim ? simPareto.reduce((s, r) => s + r.afterSec, 0) : a.totalLostSec),
    [sim, simPareto, a.totalLostSec],
  );
  const active = cap.rows.find(r => r.regime.id === project.takt.activeRegime);
  const opName = (id: string) => project.operations.find(o => o.id === id)?.name ?? id;
  const stdFactor = manualStandardFactor(project.methodology);
  const pertViolations = useMemo(() => {
    const barRank: Record<string, number> = {};
    project.operators.forEach((o, i) => { barRank[o.id] = i; });
    const opToBar: Record<string, string> = {};
    for (const op of project.operations) {
      if (op.scope !== 'cyclic') continue;
      opToBar[op.id] = (sim ? project.kaizen.moves[op.id] : undefined) || primaryOperator(project, op) || '';
    }
    return checkPrecedenceViolations(project, opToBar, barRank, k => project.operators.find(o => o.id === k)?.name ?? k, sim);
  }, [project, sim]);
  const methNote = stdFactor !== 1 || (project.methodology?.referenceBasis && project.methodology.referenceBasis !== 'lrt')
    ? ` · Method: ${(project.methodology?.referenceBasis ?? 'lrt').toUpperCase()} ×${stdFactor.toFixed(2)}`
    : '';
  return (
    <div id="view-overview">
      {pageTitle(
        `${ui.prefs.lang === 'fr' ? 'Synthèse Exécutive' : 'Executive Overview'} — ${project.name}${sim ? ' (Simulation)' : ''}`,
        `${(project.phaseLabel || (project.archives?.length ?? 0) > 0) ? `Phase ${project.phaseLabel ?? 'T0'} · ` : ''}${project.observations.length} ${ui.prefs.lang === 'fr' ? 'prises' : 'observations'} · ${project.operations.length} ${ui.prefs.lang === 'fr' ? 'opérations' : 'operations'} · ${project.operators.length} ${ui.prefs.lang === 'fr' ? 'opérateurs' : 'operators'} · ${project.stations.length} stations · ${(project.kaizen.pdca ?? []).length} PDCA${methNote}`,
        'overview',
      )}
      {pertViolations.length > 0 ? (
        <div className="card" style={{ borderColor: 'var(--muda)', background: 'var(--muda-soft)', marginBottom: 12 }}>
          <div className="card-b row wrap" style={{ padding: '8px 12px', fontSize: 12 }}>
            <b className="row" style={{ color: 'var(--muda-ink)', gap: 5 }}><Icon name="alert" size={14} /> {pertViolations.length} PERT Precedence Violation(s)</b>
            <span className="muted">({pertViolations.map(v => `${v.toName} before ${v.fromName}`).join('; ')})</span>
            <span className="spacer" />
            <button className="btn sm" onClick={() => store.setView('pert')}>Fix in PERT →</button>
          </div>
        </div>
      ) : null}
      <div className="kpis">
        <Kpi label="Takt" value={fmt(takt.taktSec)} />
        <Kpi
          id="kpi-bottleneck"
          label={sim ? 'Bottleneck (Sim)' : 'Bottleneck'}
          value={fmt(yam.kpis.bottleneckSec)}
          tone={takt.taktSec > 0 && yam.kpis.bottleneckSec > takt.taktSec ? 'bad' : 'good'}
          sub={(() => {
            const reg = `${ui.cycleRegime === 'first' ? '1st cycle' : '2nd+ steady'} · machine incl.`;
            const opBn = yam.kpis.operatorBottleneckSec ?? yam.kpis.bottleneckSec;
            if (yam.kpis.bottleneckKind && yam.kpis.bottleneckKind !== 'serial' && yam.kpis.bottleneckLabel) return `${yam.kpis.bottleneckLabel} · ${reg}`;
            if (opBn < yam.kpis.bottleneckSec - 0.05) return `Op. only ${fmt(opBn)} · ${reg}`;
            return reg;
          })()}
        />
        <Kpi label="Line balance" value={`${yam.kpis.lbePct.toFixed(0)}%`} tone={yam.kpis.lbePct < 75 ? 'warn' : 'good'} />
        <Kpi label="Headcount" value={`${yam.kpis.headcountRaw.toFixed(2)} → ${yam.kpis.headcount}`} />
        <Kpi label={sim ? 'Lost time vs LRT (Sim)' : 'Lost time vs LRT'} value={fmt(displayedLostSec)} tone={a.unexplainedCount ? 'bad' : 'warn'} sub={`${a.unexplainedCount} unexplained spike(s)`} />
        <Kpi label="Walking / piece" value={project.layout.unitSystem === 'imperial_1ft' ? `${(spag.totalPerPiece / 0.3048).toFixed(1)} ft` : `${spag.totalPerPiece.toFixed(1)} m`} />
        <Kpi label="Lead time / PCE" value={fmt(vsm.leadSec)} sub={`PCE ${vsm.pcePct.toFixed(1)}%`} />
        {smed.tasks.length > 0 ? (
          <Kpi label={sim ? 'SMED Downtime (Sim)' : 'SMED Downtime'} value={fmt(smed.internalDowntimeAfterSec)} tone={smed.downtimeSavedSec > 0 ? 'good' : undefined} sub={smed.downtimeSavedSec > 0 ? `-${smed.downtimeSavedPct.toFixed(0)}% vs baseline` : `${smed.tasks.length} steps`} />
        ) : null}
        <Kpi label={`Capacity ${active?.regime.label ?? ''}`} value={`${fmtInt(active?.weeklyNet ?? 0)}/wk`} tone={active?.status === 'over' ? 'bad' : active?.status === 'near' ? 'warn' : active?.status === 'meets' ? 'good' : undefined} sub={active && active.status !== 'n/a' && active.utilizationPct < 9999 ? `${active.utilizationPct.toFixed(0)}% utilization` : 'n/a'} />
        {(a.quality.reworkObs + a.quality.scrapObs) > 0 ? (
          <Kpi
            id="kpi-overview-fty"
            label="First Time Yield (FTY)"
            value={`${a.quality.ftyPct.toFixed(1)}%`}
            tone={a.quality.ftyPct < 95 ? 'bad' : 'good'}
            sub={`Rework ${a.quality.reworkRatePct.toFixed(1)}% · Scrap ${a.quality.scrapRatePct.toFixed(1)}%`}
          />
        ) : null}
        {portfolio.totalAnnualSavings > 0 ? (
          <Kpi id="kpi-overview-roi" label="PDCA Consolidated ROI" value={`${fmtInt(portfolio.totalAnnualSavings)} ${portfolio.currency}/yr`} tone="good" sub={portfolio.paybackMonths > 0 ? `Payback ${portfolio.paybackMonths.toFixed(1)} mo` : `${portfolio.totalAnnualHoursSaved.toFixed(0)}h/yr saved`} />
        ) : null}
      </div>
      <div className="grid2">
        <Card title="Yamazumi (operators)" actions={
          <div className="row" style={{ gap: 8 }}>
            {hasVariants && !sim ? (
              <Check id="chk-overview-mixed" checked={showMixedMeasured} onChange={setShowMixedMeasured} label="Mixed-Model range" />
            ) : null}
            <button className="btn sm" onClick={() => store.setView('yamazumi')}>Open →</button>
          </div>
        }>
          <ChartFrame name="overview-yamazumi"><YamazumiChart bars={yam.bars} taktSec={takt.taktSec} fmt={fmt} opName={opName} highlightKey={yam.kpis.bottleneckKey} /></ChartFrame>
          <div style={{ marginTop: 6 }}>
            <Legend items={[
              { label: 'VA', color: CAT_COLOR.VA! },
              { label: 'NNVA', color: CAT_COLOR.NNVA! },
              { label: 'Muda', color: CAT_COLOR.MUDA! },
              { label: 'Machine', color: CAT_COLOR.MACHINE! },
              { label: 'Off-cycle', color: CAT_COLOR.OFFCYCLE! },
            ]} />
            {showMixed ? (
              <p className="small muted" style={{ margin: '4px 0 0 0' }}>
                Vertical brackets (<code>I</code>) beside bars show <b>Mixed-Model product variant min–max range</b> across configured variants (not Mudas or observation variance).
              </p>
            ) : null}
          </div>
        </Card>
        <Card title={sim ? 'Muda Pareto (Sim)' : 'Muda Pareto'} actions={<button className="btn sm" onClick={() => store.setView('variations')}>Open →</button>}>
          <ChartFrame name="overview-pareto"><ParetoChart rows={displayedPareto} fmt={fmt} /></ChartFrame>
          <div style={{ marginTop: 6 }}>
            <Legend items={[
              { label: 'Tagged Muda', color: 'var(--muda)' },
              { label: 'Untagged / unexplained', color: 'var(--text-3)' },
              { label: 'Cumulative %', color: 'var(--accent)' },
            ]} />
          </div>
        </Card>
        <Card title="Capacity by regime" actions={<button type="button" className="btn sm" onClick={() => store.setView('capacity')}>Open →</button>}>
          <table className="t"><thead><tr><th>Regime</th><th className="num">Pcs / week</th><th className="num">Utilization</th></tr></thead><tbody>
            {cap.rows.map(r => <tr key={r.regime.id}><td>{r.regime.label}</td><td className="num">{fmtInt(r.weeklyNet)}</td><td className="num"><span className={`badge ${r.status === 'meets' ? 'good' : r.status === 'near' ? 'warn' : r.status === 'over' ? 'bad' : ''}`}>{r.status !== 'n/a' && r.utilizationPct < 9999 ? `${r.utilizationPct.toFixed(0)}%` : '—'}</span></td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Top Kaizen opportunities" actions={<button type="button" className="btn sm" onClick={() => store.setView('variations')}>Open →</button>}>
          <table className="t">
            <caption className="visually-hidden">Top Kaizen opportunities by lost time vs LRT</caption>
            <thead><tr><th scope="col">Operation / Cause</th><th scope="col">Detail</th><th scope="col" className="num">Lost vs LRT</th></tr></thead>
            <tbody>
              {(a.mudaGroups.length
                ? a.mudaGroups.slice(0, 6).map(g => ({
                    key: g.key,
                    primary: g.tagName,
                    detail: `${g.note || 'Tagged waste'} (${g.occurrences}×)`,
                    lostSec: g.totalLostSec,
                  }))
                : a.kaizen
                    .filter(k => k.lostSec > 0.05)
                    .sort((x, y) => y.lostSec - x.lostSec)
                    .slice(0, 6)
                    .map((k, i) => ({
                      key: `${k.operationId}-${i}`,
                      primary: opName(k.operationId),
                      detail: k.note || k.mudaNames.join(', '),
                      lostSec: k.lostSec,
                    }))
              ).map(row => (
                <tr key={row.key}>
                  <td>{row.primary}</td>
                  <td style={{ whiteSpace: 'normal' }} className="small">{row.detail}</td>
                  <td className="num">{fmt(row.lostSec)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!a.mudaGroups.length && !a.kaizen.some(k => k.lostSec > 0.05) ? <p className="muted">No opportunities recorded yet.</p> : null}
        </Card>
      </div>
    </div>
  );
}
