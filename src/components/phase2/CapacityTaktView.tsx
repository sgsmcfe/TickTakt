import { useMemo } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, ChartFrame, Kpi, Seg, pageTitle, NumField } from '../common';
import { computeCapacity, computeTakt, computeShiftModulatedCapacity, demandPerWeek, impliedDemandForPeriod, netShiftMin, shiftsPerDayForRegime, type ShiftSpec } from '../../engine/capacity';
import { computeYamazumi, evaluateScenario } from '../../engine/yamazumi';
import { fmtInt } from '../../engine/timeFormat';
import type { TaktConfig, RegimeId } from '../../types/domain';
import { DEFAULT_REGIMES } from '../../data/defaults';

const SHIFT_NAMES = ['Shift 1 (Morning)', 'Shift 2 (Afternoon)', 'Shift 3 (Night)'];

export function CapacityTaktView() {
  const { project, ui, store } = useStudy();
  const a = useAnalysis(); const fmt = useFmt();
  const t = project.takt;
  const sim = project.kaizen.active;
  const up = (patch: Partial<TaktConfig>) => store.commit(p => ({ ...p, takt: { ...p.takt, ...patch } }), `takt:${Object.keys(patch).join()}`);
  const takt = computeTakt(t);
  const effectiveTaktSec = sim && project.kaizen.simTaktSec && project.kaizen.simTaktSec > 0 ? project.kaizen.simTaktSec : takt.taktSec;
  const effectiveTargetCycleSec = effectiveTaktSec * (t.targetCyclePct / 100);
  const yamCur = useMemo(() => computeYamazumi(project, { view: 'operator', metric: 'lrt', includeOffCycle: true, showMachine: true, cycleRegime: ui.cycleRegime }, a), [project, ui.cycleRegime, a]);
  const yamFut = useMemo(() => computeYamazumi(project, { view: 'operator', metric: 'lrt', includeOffCycle: true, showMachine: true, cycleRegime: ui.cycleRegime, future: true }, a), [project, ui.cycleRegime, a]);
  const baseYam = sim ? yamFut : yamCur;
  const capThresh = useMemo(() => ({ meetsPct: project.methodology?.capacityMeetsPct, nearPct: project.methodology?.capacityNearPct }), [project.methodology?.capacityMeetsPct, project.methodology?.capacityNearPct]);
  const cap = useMemo(() => computeCapacity(t, baseYam.kpis.bottleneckSec, capThresh), [t, baseYam, capThresh]);
  const capF = useMemo(() => computeCapacity(t, yamFut.kpis.bottleneckSec, capThresh), [t, yamFut, capThresh]);

  // Build selectable Yamazumi scenarios for per-shift modulation
  const scenarioChoices = useMemo(() => {
    const list: { id: string; spec: ShiftSpec }[] = [
      { id: '__current', spec: { cycleSec: yamCur.kpis.bottleneckSec, operators: project.operators.length, label: `Current (${project.operators.length} ops · ${fmt(yamCur.kpis.bottleneckSec)})` } },
      { id: '__future', spec: { cycleSec: yamFut.kpis.bottleneckSec, operators: yamFut.bars.filter(b => b.kind !== 'support' && b.total > 0).length, label: `Base Future (${fmt(yamFut.kpis.bottleneckSec)})` } },
    ];
    for (const sc of project.kaizen.scenarios ?? []) {
      const ev = evaluateScenario(project, sc, { metric: 'lrt', includeOffCycle: true, showMachine: true }, a);
      list.push({ id: sc.id, spec: { cycleSec: ev.yam.kpis.bottleneckSec, operators: sc.operatorCount, label: `${sc.name} (${fmt(ev.yam.kpis.bottleneckSec)})` } });
    }
    return list;
  }, [project, yamCur, yamFut, a, fmt]);

  const choiceMap = useMemo(() => new Map(scenarioChoices.map(c => [c.id, c.spec])), [scenarioChoices]);
  const defaultChoiceId = sim ? '__future' : '__current';

  const specsByRegime = useMemo(() => {
    const map: Record<string, ShiftSpec[]> = {};
    for (const r of t.regimes) {
      const spd = shiftsPerDayForRegime(r);
      const saved = project.kaizen.shiftScenarios?.[r.id] ?? [];
      map[r.id] = Array.from({ length: spd }, (_, idx) => {
        const cid = saved[idx] ?? saved[0] ?? defaultChoiceId;
        return choiceMap.get(cid) ?? choiceMap.get(defaultChoiceId)!;
      });
    }
    return map;
  }, [t.regimes, project.kaizen.shiftScenarios, choiceMap, defaultChoiceId]);

  const modulated = useMemo(() => computeShiftModulatedCapacity(t, specsByRegime, capThresh), [t, specsByRegime, capThresh]);

  const setShiftScenario = (regimeId: RegimeId, shiftIdx: number, scenarioId: string, spd: number) => {
    store.commit(p => {
      const prev = p.kaizen.shiftScenarios?.[regimeId] ?? Array.from({ length: spd }, () => defaultChoiceId);
      const next = Array.from({ length: spd }, (_, i) => (i === shiftIdx ? scenarioId : (prev[i] ?? defaultChoiceId)));
      return { ...p, kaizen: { ...p.kaizen, shiftScenarios: { ...(p.kaizen.shiftScenarios ?? {}), [regimeId]: next } } };
    });
  };

  const statusBadge = (s: string) => <span className={`badge ${s === 'meets' ? 'good' : s === 'near' ? 'warn' : s === 'over' ? 'bad' : ''}`}>{s === 'meets' ? 'meets demand' : s === 'near' ? 'near limit' : s === 'over' ? 'over capacity' : 'n/a'}</span>;
  const maxWeekly = Math.max(1, cap.demandPerWeek, ...modulated.map(r => r.weeklyNet));
  const fr = ui.prefs.lang === 'fr';
  const regimeNote = `${ui.cycleRegime === 'first' ? (fr ? '1er cycle' : '1st cycle') : (fr ? '2e+ établi' : '2nd+ steady')} · machine incl.`;
  const opBn = baseYam.kpis.operatorBottleneckSec ?? baseYam.kpis.bottleneckSec;
  const bnSub = baseYam.kpis.bottleneckKind && baseYam.kpis.bottleneckKind !== 'serial' && baseYam.kpis.bottleneckLabel
    ? `${baseYam.kpis.bottleneckLabel} · ${regimeNote}`
    : opBn < baseYam.kpis.bottleneckSec - 0.05
      ? `${fr ? 'Op. seul' : 'Op. only'} ${fmt(opBn)} · ${regimeNote}`
      : regimeNote;

  return (
    <div id="view-capacity">
      {pageTitle(
        `${fr ? 'Takt & Capacité' : 'Takt & Capacity'}${sim ? ' (Simulation)' : ''}`,
        fr ? 'Takt Time depuis la demande client, capacité par équipe et modulation des scénarios Yamazumi sur 1×8 à 5×8' : 'Takt time from customer demand, capacity per shift and shift-by-shift Yamazumi scenario modulation across 1×8 to 5×8 regimes',
        'capacity',
      )}
      <div className="kpis">
        <Kpi id="kpi-takt" label={sim && project.kaizen.simTaktSec ? 'Fixed Sim Takt' : 'Takt time'} value={effectiveTaktSec > 0 ? fmt(effectiveTaktSec) : '—'} sub={sim && project.kaizen.simTaktSec ? `Measured ${fmt(takt.taktSec)} · target ${fmt(effectiveTargetCycleSec)}` : `target cycle ${fmt(takt.targetCycleSec)} (${t.targetCyclePct}%)`} />
        <Kpi label={sim ? 'Bottleneck (Simulation)' : 'Bottleneck (Measured)'} value={fmt(baseYam.kpis.bottleneckSec)} tone={effectiveTaktSec > 0 && baseYam.kpis.bottleneckSec > effectiveTaktSec ? 'bad' : 'good'} sub={bnSub} />
        <Kpi label="Net shift time" value={`${netShiftMin(t)} min`} />
        <Kpi label="Demand / week" value={fmtInt(demandPerWeek(t))} />
        <Kpi label="Minimum regime" value={cap.minRegime?.label ?? 'none sufficient'} tone={cap.minRegime ? 'good' : 'bad'} />
      </div>
      <div className="grid2">
        <Card title="Takt settings" id="takt-settings">
          <div className="col">
            <Seg label="Takt mode" value={t.mode} onChange={v => up({ mode: v })} options={[{ v: 'direct', l: 'Enter takt directly' }, { v: 'calculated', l: 'Calculate from demand' }]} />
            {t.mode === 'direct' ? (
              <div className="row wrap" style={{ alignItems: 'flex-end', gap: 8 }}>
                <NumField id="in-takt" label="Takt time (s)" min={0} value={t.taktSeconds} onChange={v => up({ taktSeconds: v })} />
                {t.taktSeconds > 0 ? (
                  <button
                    type="button"
                    className="btn sm ghost"
                    title="Sync customer demand to match this direct takt at 100% net shift time"
                    onClick={() => up({ customerDemand: impliedDemandForPeriod(t, t.taktSeconds) })}
                  >
                    Sync demand ({Math.round(impliedDemandForPeriod(t, t.taktSeconds))}/{t.demandPeriod})
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className="row wrap">
              <NumField label="Shift gross (min)" min={0} max={1440} value={t.shiftGrossMin} onChange={v => up({ shiftGrossMin: v })} />
              <NumField label="Planned breaks (min)" min={0} max={1440} value={t.plannedBreaksMin} onChange={v => up({ plannedBreaksMin: v })} />
              <NumField label="OEE (%)" min={0} max={100} value={t.oeePct} onChange={v => up({ oeePct: v })} />
              <NumField label="Target cycle (% takt)" min={1} max={100} value={t.targetCyclePct} onChange={v => up({ targetCyclePct: v })} />
            </div>
            <div className="row wrap">
              <NumField id="in-demand" label="Customer demand" min={0} value={t.customerDemand} onChange={v => up({ customerDemand: v })} />
              <label className="field">per<select value={t.demandPeriod} onChange={e => up({ demandPeriod: e.target.value as TaktConfig['demandPeriod'] })}><option value="shift">shift</option><option value="day">day</option><option value="week">week</option><option value="year">year</option></select></label>
              <label className="field">Active regime<select id="sel-regime" value={t.activeRegime} onChange={e => up({ activeRegime: e.target.value as RegimeId })}>{t.regimes.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label>
              <NumField label="Weeks / year" int min={1} max={53} value={t.workingWeeksPerYear} onChange={v => up({ workingWeeksPerYear: v })} />
            </div>
          </div>
        </Card>
        <Card title="Shift regimes (editable)">
          <table className="t"><thead><tr><th>Regime</th><th className="num">Shifts / week</th><th className="num">Days / week</th></tr></thead><tbody>
            {t.regimes.map(r => <tr key={r.id}><td>{r.label}</td>
              <td className="num"><input type="number" min={0} max={42} style={{ width: 60 }} aria-label={`Shifts per week ${r.label}`} value={r.shiftsPerWeek} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) up({ regimes: t.regimes.map(x => (x.id === r.id ? { ...x, shiftsPerWeek: n } : x)) }); }} /></td>
              <td className="num"><input type="number" min={1} max={7} style={{ width: 60 }} aria-label={`Days per week ${r.label}`} value={r.daysPerWeek} onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 1 && n <= 7) up({ regimes: t.regimes.map(x => (x.id === r.id ? { ...x, daysPerWeek: n } : x)) }); }} /></td></tr>)}
          </tbody></table>
          <button className="btn sm" style={{ marginTop: 8 }} onClick={() => up({ regimes: DEFAULT_REGIMES.map(r => ({ ...r })) })}>Reset regimes</button>
        </Card>
      </div>
      <div style={{ height: 14 }} />
      <Card title="Shift-Modulated Staffing & Capacity (choose Yamazumi scenario per shift)" id="card-shift-modulated" actions={
        <button className="btn sm" onClick={() => store.setView('yamazumi')}>Manage Yamazumi scenarios ({(project.kaizen.scenarios ?? []).length}) →</button>
      } flush>
        <div className="tablewrap" style={{ border: 0, maxHeight: 'none' }}>
          <table className="t" id="table-modulated-capacity" data-sticky-cols="1">
            <thead><tr><th>Regime</th><th>Scenario per shift (Morning / Afternoon / Night)</th><th className="num">Ops / day</th><th className="num">Pcs / day</th><th className="num">Pcs / week</th><th className="num">Pcs / year</th><th className="num">Util.</th><th>Status</th><th /></tr></thead>
            <tbody>
              {modulated.map(m => {
                const saved = project.kaizen.shiftScenarios?.[m.regime.id] ?? [];
                return (
                  <tr key={m.regime.id} className={m.regime.id === t.activeRegime ? 'sel' : ''}>
                    <td><b>{m.regime.label}</b></td>
                    <td style={{ whiteSpace: 'normal' }}>
                      <div className="row wrap" style={{ gap: 6 }}>
                        {Array.from({ length: m.shiftsPerDay }, (_, idx) => {
                          const val = saved[idx] ?? saved[0] ?? defaultChoiceId;
                          return (
                            <label key={idx} className="row small" style={{ gap: 4 }}>
                              <span className="faint">{SHIFT_NAMES[idx]?.split(' ')[0] ?? `S${idx + 1}`}{idx + 1}:</span>
                              <select aria-label={`${m.regime.label} shift ${idx + 1} scenario`} data-shift-scenario={`${m.regime.id}:${idx}`} value={choiceMap.has(val) ? val : defaultChoiceId}
                                onChange={e => setShiftScenario(m.regime.id, idx, e.target.value, m.shiftsPerDay)}>
                                {scenarioChoices.map(c => <option key={c.id} value={c.id}>{c.spec.label}</option>)}
                              </select>
                            </label>
                          );
                        })}
                      </div>
                    </td>
                    <td className="num"><b>{m.operatorsPerDay}</b></td>
                    <td className="num">{fmtInt(m.perDayNet)}</td>
                    <td className="num"><b>{fmtInt(m.weeklyNet)}</b></td>
                    <td className="num">{fmtInt(m.annualNet)}</td>
                    <td className="num">{m.status !== 'n/a' && m.utilizationPct < 9999 ? `${m.utilizationPct.toFixed(0)}%` : '—'}</td>
                    <td>{statusBadge(m.status)}</td>
                    <td>
                      {m.status === 'over' ? (
                        <button type="button" className="btn sm ghost" data-cap-pdca={m.regime.id} onClick={() => {
                          const bnKey = baseYam.kpis.bottleneckKey;
                          const bnOpIds = project.operations.filter(o => o.scope === 'cyclic' && (o.defaultOperatorId === bnKey || o.defaultStationId === bnKey)).map(o => o.id);
                          const gapSec = Math.max(1, +(baseYam.kpis.bottleneckSec - takt.taktSec).toFixed(1));
                          store.addPdcaAction({
                            title: `Close capacity gap on ${m.regime.label} (${m.utilizationPct.toFixed(0)}% util.)`,
                            source: 'capacity',
                            operationIds: bnOpIds.slice(0, 2),
                            reductionMode: 'sec',
                            reductionValue: gapSec,
                            simLink: { kind: 'capacity', refId: m.regime.id, meta: `${m.regime.label} · -${gapSec}s` },
                          });
                        }}>+ PDCA</button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <div style={{ height: 14 }} />
      <Card title={`Standard capacity at bottleneck ${fmt(cap.cycleSec)} (OEE ${t.oeePct}%)`} flush>
        <div className="tablewrap" style={{ border: 0, maxHeight: 'none' }}><table className="t" id="table-capacity" data-sticky-cols="1"><thead><tr><th>Regime</th><th className="num">Pcs / hour (net)</th><th className="num">Pcs / shift (theo.)</th><th className="num">Pcs / shift (net)</th><th className="num">Pcs / week (net)</th><th className="num">Pcs / month</th><th className="num">Pcs / year</th><th className="num">Utilization</th><th>Status</th><th className="num">Future-state / week</th></tr></thead><tbody>
          {cap.rows.map((r, i) => <tr key={r.regime.id} className={r.regime.id === t.activeRegime ? 'sel' : ''}><td><b>{r.regime.label}</b></td>
            <td className="num">{fmtInt(r.perHourNet)}</td><td className="num">{fmtInt(r.perShiftTheo)}</td><td className="num">{fmtInt(r.perShiftNet)}</td><td className="num">{fmtInt(r.weeklyNet)}</td><td className="num">{fmtInt(r.monthlyNet)}</td><td className="num">{fmtInt(r.annualNet)}</td>
            <td className="num">{r.status !== 'n/a' && r.utilizationPct < 9999 ? `${r.utilizationPct.toFixed(0)}%` : '—'}</td><td>{statusBadge(r.status)}</td><td className="num">{fmtInt(capF.rows[i]?.weeklyNet ?? 0)}</td></tr>)}
        </tbody></table></div>
      </Card>
      <div style={{ height: 14 }} />
      <Card title="Weekly capacity (shift-modulated) vs demand">
        <ChartFrame name="capacity-vs-demand">
          <svg className="chart" viewBox="0 0 880 264" id="chart-capacity">
            {(() => {
              const demandY = cap.demandPerWeek > 0 ? 210 - (cap.demandPerWeek / maxWeekly) * 180 : -999;
              return (
                <>
                  {modulated.map((r, i) => {
                    const x = 64 + i * 136; const h = (r.weeklyNet / maxWeekly) * 180;
                    const rawLblY = 203 - h;
                    const lblY = Math.abs(rawLblY - demandY) < 14 ? (rawLblY <= demandY ? demandY - 12 : rawLblY + 14) : rawLblY;
                    return (
                      <g key={r.regime.id}>
                        <rect x={x} y={210 - h} width={78} height={h} fill={r.status === 'meets' ? 'var(--va)' : r.status === 'near' ? 'var(--nnva)' : 'var(--muda)'} opacity={0.88} />
                        <rect x={x + 11} y={lblY - 12} width={56} height={15} rx={3} fill="var(--panel)" opacity={0.92} />
                        <text x={x + 39} y={lblY} textAnchor="middle" style={{ fontWeight: 600 }}>{fmtInt(r.weeklyNet)}</text>
                        <text x={x + 39} y={230} textAnchor="middle">{r.regime.label}</text>
                      </g>
                    );
                  })}
                  {cap.demandPerWeek > 0 ? (
                    <g>
                      <line x1={48} x2={752} y1={demandY} y2={demandY} stroke="var(--takt)" strokeWidth={2} strokeDasharray="8 4" />
                      <rect x={756} y={demandY - 11} width={118} height={22} rx={4} fill="var(--muda-soft)" stroke="var(--takt)" strokeWidth={1.2} />
                      <text x={815} y={demandY + 4} textAnchor="middle" style={{ fill: 'var(--muda-ink)', fontWeight: 700, fontSize: 11.5 }}>{fmtInt(cap.demandPerWeek)}/wk</text>
                    </g>
                  ) : null}
                  <line x1={48} x2={752} y1={210} y2={210} className="axis" />
                </>
              );
            })()}
          </svg>
        </ChartFrame>
      </Card>
    </div>
  );
}
