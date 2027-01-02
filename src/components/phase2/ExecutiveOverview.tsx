import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { CAT_COLOR, Card, ChartFrame, Check, Kpi, Legend, pageTitle } from '../common';
import { ParetoChart, YamazumiChart } from './charts';
import { computeSimulatedPareto, computeYamazumi } from '../../engine/yamazumi';
import { computeSpaghetti } from '../../engine/spaghetti';
import { computeVsm } from '../../engine/vsm';
import { computeCapacity, computeTakt, isTaktConfigured } from '../../engine/capacity';
import { computeSmed } from '../../engine/smed';
import { evaluatePdcaPortfolio } from '../../engine/pdca';
import { manualStandardFactor, primaryOperator } from '../../engine/statistics';
import { checkPrecedenceViolations } from '../../engine/pert';
import { fmtInt } from '../../engine/timeFormat';
import { mudaTagLabel } from '../../utils/i18n';
import { Icon } from '../Icons';

export function ExecutiveOverview() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const fr = lang === 'fr';
  const a = useAnalysis(); const fmt = useFmt();
  const sim = project.kaizen.active;
  const [showMixedMeasured, setShowMixedMeasured] = useState(false);
  const [quickTakt, setQuickTakt] = useState('');
  const hasVariants = (project.variants?.length ?? 0) > 0;
  const showMixed = hasVariants && (sim || showMixedMeasured);
  const takt = computeTakt(project.takt);
  const taktOk = isTaktConfigured(project.takt);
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
    ? ` · ${fr ? 'Méthode' : 'Method'}: ${(project.methodology?.referenceBasis ?? 'lrt').toUpperCase()} ×${stdFactor.toFixed(2)}`
    : '';
  const applyQuickTakt = () => {
    const n = Number(quickTakt);
    if (!Number.isFinite(n) || n <= 0) return;
    store.commit(p => ({ ...p, takt: { ...p.takt, mode: 'direct', taktSeconds: n, configured: true } }), 'overview:takt');
    setQuickTakt('');
  };
  return (
    <div id="view-overview">
      {pageTitle(
        `${fr ? 'Synthèse Exécutive' : 'Executive Overview'} — ${project.name}${sim ? ' (Simulation)' : ''}`,
        `${(project.phaseLabel || (project.archives?.length ?? 0) > 0) ? `Phase ${project.phaseLabel ?? 'T0'} · ` : ''}${project.observations.length} ${project.observations.length === 1 ? (fr ? 'prise' : 'observation') : (fr ? 'prises' : 'observations')} · ${project.operations.length} ${fr ? 'opérations' : 'operations'} · ${project.operators.length} ${fr ? 'opérateurs' : 'operators'} · ${project.stations.length} ${fr ? 'postes' : 'stations'} · ${(project.kaizen.pdca ?? []).length} PDCA${methNote}`,
        'overview',
      )}
      {!taktOk ? (
        <div className="card" id="banner-takt-unset" style={{ borderColor: 'var(--warn)', background: 'rgba(245, 158, 11, 0.12)', marginBottom: 12 }}>
          <div className="card-b row wrap" style={{ padding: '8px 12px', fontSize: 12, gap: 8 }}>
            <b className="row" style={{ color: 'var(--warn)', gap: 5 }}>
              <Icon name="alert" size={14} /> {fr ? 'Takt non défini — définissez la cadence cible pour activer l’effectif théorique et le seuil Takt' : 'Takt time not set — enter a target pace to enable theoretical headcount and Takt line'}
            </b>
            <span className="spacer" />
            <label className="row small" style={{ gap: 6 }}>
              <span>{fr ? 'Définir Takt (s)' : 'Set Takt (s)'}</span>
              <input
                id="in-overview-quick-takt"
                type="number"
                min={0.5}
                step="0.5"
                placeholder="25"
                style={{ width: 80 }}
                value={quickTakt}
                onChange={e => setQuickTakt(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') applyQuickTakt(); }}
              />
              <button type="button" className="btn sm primary" id="btn-overview-quick-takt" onClick={applyQuickTakt}>
                {fr ? 'Appliquer' : 'Apply'}
              </button>
            </label>
          </div>
        </div>
      ) : null}
      {pertViolations.length > 0 ? (
        <div className="card" style={{ borderColor: 'var(--muda)', background: 'var(--muda-soft)', marginBottom: 12 }}>
          <div className="card-b row wrap" style={{ padding: '8px 12px', fontSize: 12 }}>
            <b className="row" style={{ color: 'var(--muda-ink)', gap: 5 }}><Icon name="alert" size={14} /> {pertViolations.length} {fr ? 'violation(s) de précédence PERT' : 'PERT Precedence Violation(s)'}</b>
            <span className="muted">({pertViolations.map(v => `${v.toName} ${fr ? 'avant' : 'before'} ${v.fromName}`).join('; ')})</span>
            <span className="spacer" />
            <button className="btn sm" onClick={() => store.setView('pert')}>{fr ? 'Corriger dans PERT →' : 'Fix in PERT →'}</button>
          </div>
        </div>
      ) : null}
      <div className="kpis kpis-4">
        <Kpi
          label="Takt"
          value={taktOk ? fmt(takt.taktSec) : '—'}
          tone={!taktOk ? 'warn' : undefined}
          sub={!taktOk ? (fr ? 'À définir' : 'Not set') : undefined}
          tip={fr ? 'Rythme cible imposé par la demande client (1 pièce toutes les X secondes)' : 'Target pace required by customer demand (1 piece every X seconds)'}
          guidedSub={(ui.prefs.guidedMode ?? true) ? (fr ? 'Rythme max à tenir pour livrer le client' : 'Max pace to meet customer demand') : undefined}
        />
        <Kpi
          id="kpi-bottleneck"
          label={sim ? (fr ? 'Goulot (Sim)' : 'Bottleneck (Sim)') : (fr ? 'Goulot' : 'Bottleneck')}
          value={fmt(yam.kpis.bottleneckSec)}
          tone={taktOk && takt.taktSec > 0 && yam.kpis.bottleneckSec > takt.taktSec ? 'bad' : 'good'}
          tip={fr ? 'Opérateur ou poste le plus lent : il fixe la cadence réelle de toute la ligne' : 'Slowest operator or station: sets the actual pace of the whole line'}
          guidedSub={(ui.prefs.guidedMode ?? true) ? (fr ? 'Temps le plus long (rouge si > Takt)' : 'Slowest step (red if > Takt)') : undefined}
          sub={(() => {
            const reg = fr
              ? `${ui.cycleRegime === 'first' ? '1er cycle' : '2e+ stabilisé'} · machine incl.`
              : `${ui.cycleRegime === 'first' ? '1st cycle' : '2nd+ steady'} · machine incl.`;
            const opBn = yam.kpis.operatorBottleneckSec ?? yam.kpis.bottleneckSec;
            if (yam.kpis.bottleneckKind && yam.kpis.bottleneckKind !== 'serial' && yam.kpis.bottleneckLabel) return `${yam.kpis.bottleneckLabel} · ${reg}`;
            if (opBn < yam.kpis.bottleneckSec - 0.05) return `${fr ? 'Op. seul' : 'Op. only'} ${fmt(opBn)} · ${reg}`;
            return reg;
          })()}
        />
        <Kpi
          label={fr ? 'Équilibrage (LBE)' : 'Line balance'}
          value={taktOk ? `${yam.kpis.lbePct.toFixed(0)}%` : '—'}
          tone={taktOk ? (yam.kpis.lbePct < 75 ? 'warn' : 'good') : undefined}
          tip={fr ? 'Line Balance Efficiency : % de remplissage homogène entre opérateurs (100 % = parfait)' : 'Line Balance Efficiency: workload balance across operators (100% = ideal)'}
          guidedSub={(ui.prefs.guidedMode ?? true) ? (fr ? 'Homogénéité de charge entre opérateurs' : 'Workload balance across operators') : undefined}
        />
        <Kpi
          label={fr ? 'Effectif théorique' : 'Headcount'}
          value={taktOk ? `${yam.kpis.headcountRaw.toFixed(2)} → ${yam.kpis.headcount}` : '—'}
          tip={fr ? 'Temps total par pièce ÷ Takt = nombre minimal d’opérateurs requis' : 'Total work content ÷ Takt = minimum operators needed'}
          guidedSub={(ui.prefs.guidedMode ?? true) ? (fr ? 'Travail total ÷ Takt (arrondi au-dessus)' : 'Total work ÷ Takt (rounded up)') : undefined}
        />
        <Kpi
          label={sim ? (fr ? 'Temps perdu vs LRT (Sim)' : 'Lost time vs LRT (Sim)') : (fr ? 'Temps perdu vs LRT' : 'Lost time vs LRT')}
          value={fmt(displayedLostSec)}
          tone={a.unexplainedCount ? 'bad' : 'warn'}
          tip={fr ? 'LRT (Lowest Repeatable Time) : meilleur temps répétable observé. L’écart mesure les pertes.' : 'LRT (Lowest Repeatable Time): best repeatable time observed. Excess measures waste.'}
          guidedSub={(ui.prefs.guidedMode ?? true) ? (fr ? 'Écart au meilleur temps répétable (LRT)' : 'Excess over best repeatable time (LRT)') : undefined}
          sub={fr ? `${a.unexplainedCount} pic(s) non expliqué(s)` : `${a.unexplainedCount} unexplained spike(s)`}
        />
        <Kpi label={fr ? 'Marche / pièce' : 'Walking / piece'} value={project.layout.unitSystem === 'imperial_1ft' ? `${(spag.totalPerPiece / 0.3048).toFixed(1)} ft` : `${spag.totalPerPiece.toFixed(1)} m`} />
        <Kpi
          label={fr ? 'Délai / PCE' : 'Lead time / PCE'}
          value={fmt(vsm.leadSec)}
          sub={`PCE ${vsm.pcePct.toFixed(1)}%`}
          tip={fr ? 'PCE (Process Cycle Efficiency) = part du temps à Valeur Ajoutée sur le délai total de traversée' : 'PCE (Process Cycle Efficiency) = Value-Added time divided by total lead time'}
          guidedSub={(ui.prefs.guidedMode ?? true) ? (fr ? 'PCE = % de temps utile sur le délai total' : 'PCE = % value-add time of total lead time') : undefined}
        />
        {smed.tasks.length > 0 ? (
          <Kpi label={sim ? (fr ? 'Arrêt SMED (Sim)' : 'SMED Downtime (Sim)') : (fr ? 'Arrêt SMED' : 'SMED Downtime')} value={fmt(smed.internalDowntimeAfterSec)} tone={smed.downtimeSavedSec > 0 ? 'good' : undefined} sub={smed.downtimeSavedSec > 0 ? `-${smed.downtimeSavedPct.toFixed(0)}% vs ${fr ? 'référence' : 'baseline'}` : `${smed.tasks.length} ${fr ? 'étapes' : 'steps'}`} />
        ) : null}
        <Kpi label={`${fr ? 'Capacité' : 'Capacity'} ${(active?.regime.label ?? '').replace(/(\d)d\b/g, fr ? '$1j' : '$1d')}`} value={`${Number.isFinite(active?.weeklyNet) ? Math.round(active!.weeklyNet).toLocaleString(fr ? 'fr-FR' : 'en-US') : '—'}/${fr ? 'sem' : 'wk'}`} tone={active?.status === 'over' ? 'bad' : active?.status === 'near' ? 'warn' : active?.status === 'meets' ? 'good' : undefined} sub={active && active.status !== 'n/a' && active.utilizationPct < 9999 ? `${active.utilizationPct.toFixed(0)}% ${fr ? 'utilisation' : 'utilization'}` : 'n/a'} />
        {(a.quality.reworkObs + a.quality.scrapObs) > 0 ? (
          <Kpi
            id="kpi-overview-fty"
            label={fr ? 'Qualité du 1er coup (FTY)' : 'First Time Yield (FTY)'}
            value={`${a.quality.ftyPct.toFixed(1)}%`}
            tone={a.quality.ftyPct < 95 ? 'bad' : 'good'}
            sub={fr ? `Retouche ${a.quality.reworkRatePct.toFixed(1)}% · Rebut ${a.quality.scrapRatePct.toFixed(1)}%` : `Rework ${a.quality.reworkRatePct.toFixed(1)}% · Scrap ${a.quality.scrapRatePct.toFixed(1)}%`}
          />
        ) : null}
        {portfolio.totalAnnualSavings > 0 ? (
          <Kpi id="kpi-overview-roi" label={fr ? 'ROI Consolidé PDCA' : 'PDCA Consolidated ROI'} value={`${fmtInt(portfolio.totalAnnualSavings)} ${portfolio.currency}/${fr ? 'an' : 'yr'}`} tone="good" sub={portfolio.paybackMonths > 0 ? `${fr ? 'Retour' : 'Payback'} ${portfolio.paybackMonths.toFixed(1)} ${fr ? 'mois' : 'mo'}` : `${portfolio.totalAnnualHoursSaved.toFixed(0)}${fr ? 'h/an économisées' : 'h/yr saved'}`} />
        ) : null}
      </div>
      <div className="grid2">
        <Card title={fr ? 'Yamazumi (opérateurs)' : 'Yamazumi (operators)'} actions={
          <div className="row" style={{ gap: 8 }}>
            {hasVariants && !sim ? (
              <Check id="chk-overview-mixed" checked={showMixedMeasured} onChange={setShowMixedMeasured} label={fr ? 'Plage Mixed-Model' : 'Mixed-Model range'} />
            ) : null}
            <button className="btn sm" onClick={() => store.setView('yamazumi')}>{fr ? 'Ouvrir →' : 'Open →'}</button>
          </div>
        }>
          <ChartFrame name="overview-yamazumi"><YamazumiChart bars={yam.bars} taktSec={taktOk ? takt.taktSec : 0} fmt={fmt} opName={opName} highlightKey={yam.kpis.bottleneckKey} /></ChartFrame>
          <div style={{ marginTop: 6 }}>
            <Legend items={[
              { label: 'VA', color: CAT_COLOR.VA! },
              { label: 'NNVA', color: CAT_COLOR.NNVA! },
              { label: 'Muda', color: CAT_COLOR.MUDA! },
              { label: 'Machine', color: CAT_COLOR.MACHINE! },
              { label: fr ? 'Hors-cycle' : 'Off-cycle', color: CAT_COLOR.OFFCYCLE! },
            ]} />
            {showMixed ? (
              <p className="small muted" style={{ margin: '4px 0 0 0' }}>
                {fr
                  ? <>Les crochets verticaux (<code>I</code>) indiquent la <b>plage min–max des variantes produit (Mixed-Model)</b>, et non des Mudas ou une dispersion de mesure.</>
                  : <>Vertical brackets (<code>I</code>) beside bars show <b>Mixed-Model product variant min–max range</b> across configured variants (not Mudas or observation variance).</>}
              </p>
            ) : null}
          </div>
        </Card>
        <Card title={sim ? (fr ? 'Pareto des Mudas (Sim)' : 'Muda Pareto (Sim)') : (fr ? 'Pareto des Mudas' : 'Muda Pareto')} actions={<button className="btn sm" onClick={() => store.setView('variations')}>{fr ? 'Ouvrir →' : 'Open →'}</button>}>
          <ChartFrame name="overview-pareto"><ParetoChart rows={displayedPareto} fmt={fmt} lang={lang} /></ChartFrame>
          <div style={{ marginTop: 6 }}>
            <Legend items={[
              { label: fr ? 'Muda qualifié' : 'Tagged Muda', color: 'var(--muda)' },
              { label: fr ? 'Non qualifié / inexpliqué' : 'Untagged / unexplained', color: 'var(--text-3)' },
              { label: fr ? '% cumulé' : 'Cumulative %', color: 'var(--accent)' },
            ]} />
          </div>
        </Card>
        <Card title={fr ? 'Capacité par régime horaire' : 'Capacity by regime'} actions={<button type="button" className="btn sm" onClick={() => store.setView('capacity')}>{fr ? 'Ouvrir →' : 'Open →'}</button>}>
          <table className="t"><thead><tr><th>{fr ? 'Régime' : 'Regime'}</th><th className="num">{fr ? 'Pcs / sem.' : 'Pcs / week'}</th><th className="num">{fr ? 'Utilisation' : 'Utilization'}</th></tr></thead><tbody>
            {cap.rows.map(r => <tr key={r.regime.id}><td>{r.regime.label.replace(/(\d)d\b/g, fr ? '$1j' : '$1d')}</td><td className="num">{Math.round(r.weeklyNet).toLocaleString(fr ? 'fr-FR' : 'en-US')}</td><td className="num"><span className={`badge ${r.status === 'meets' ? 'good' : r.status === 'near' ? 'warn' : r.status === 'over' ? 'bad' : ''}`}>{r.status !== 'n/a' && r.utilizationPct < 9999 ? `${r.utilizationPct.toFixed(0)}%` : '—'}</span></td></tr>)}
          </tbody></table>
        </Card>
        <Card title={fr ? 'Principales opportunités Kaizen' : 'Top Kaizen opportunities'} actions={<button type="button" className="btn sm" onClick={() => store.setView('variations')}>{fr ? 'Ouvrir →' : 'Open →'}</button>}>
          <table className="t">
            <caption className="visually-hidden">{fr ? 'Principales opportunités Kaizen par temps perdu vs LRT' : 'Top Kaizen opportunities by lost time vs LRT'}</caption>
            <thead><tr><th scope="col">{fr ? 'Opération / Cause' : 'Operation / Cause'}</th><th scope="col">{fr ? 'Détail' : 'Detail'}</th><th scope="col" className="num">{fr ? 'Perdu vs LRT' : 'Lost vs LRT'}</th></tr></thead>
            <tbody>
              {(a.mudaGroups.length
                ? a.mudaGroups.slice(0, 6).map(g => ({
                    key: g.key,
                    primary: mudaTagLabel(g.tagName, lang),
                    detail: `${g.note || (fr ? 'Gaspillage qualifié' : 'Tagged waste')} (${g.occurrences}×)`,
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
          {!a.mudaGroups.length && !a.kaizen.some(k => k.lostSec > 0.05) ? <p className="muted">{fr ? 'Aucune opportunité enregistrée pour le moment.' : 'No opportunities recorded yet.'}</p> : null}
        </Card>
      </div>
    </div>
  );
}
