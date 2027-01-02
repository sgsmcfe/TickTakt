import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, CAT_COLOR, ChartFrame, Check, Kpi, Legend, Seg, pageTitle, Empty } from '../common';
import { Icon } from '../Icons';
import { ParetoChart } from './charts';
import { computeSimulatedPareto, findMudaGroupForPdca, isMudaNotePdca } from '../../engine/yamazumi';
import { computeReba } from '../../engine/ergonomics';
import { computeWelchHomogeneity } from '../../engine/topology';
import { parseBasicMost } from '../../engine/timeFormat';
import { primaryOperator, primaryStation, type OpStats } from '../../engine/statistics';
import { addMudaTag, isSmedOp, sortedOps } from '../../state/actions';
import { defaultMethodology } from '../../data/defaults';
import { mudaTagLabel } from '../../utils/i18n';
import type { Category, Operation } from '../../types/domain';

type ScaleMode = 'global' | 'capped' | 'per_row';
type OptionalColKey = 'cat' | 'n' | 'margin' | 'lrt' | 'mean' | 'cv' | 'excess' | 'manualLrt' | 'rating' | 'pfd' | 'most' | 'reba' | 'outliers' | 'actions';

const DEFAULT_VISIBLE_COLS: Record<OptionalColKey, boolean> = {
  cat: true, n: true, margin: false, lrt: true, mean: true, cv: true, excess: true,
  manualLrt: true, rating: true, pfd: false, most: false, reba: true, outliers: true, actions: true,
};

const COL_LABELS: { key: OptionalColKey; label: string }[] = [
  { key: 'cat', label: 'Category' },
  { key: 'n', label: 'N / Req' },
  { key: 'margin', label: 'Margin ±%' },
  { key: 'lrt', label: 'LRT' },
  { key: 'mean', label: 'Mean' },
  { key: 'cv', label: 'CV %' },
  { key: 'excess', label: 'Mean excess' },
  { key: 'manualLrt', label: 'Manual LRT' },
  { key: 'rating', label: 'Rating %' },
  { key: 'pfd', label: 'PFD %' },
  { key: 'most', label: 'MOST' },
  { key: 'reba', label: 'REBA' },
  { key: 'outliers', label: 'Outliers' },
  { key: 'actions', label: 'Actions' },
];

export function VariationsMudasView() {
  const { project, ui, store } = useStudy();
  const a = useAnalysis(); const fmt = useFmt();
  const sim = project.kaizen.active;
  const amortizePieces = project.methodology?.amortizeByStudyPieces === true;

  // Unified filter & visualization controls
  const [search, setSearch] = useState('');
  const [onlyUnexplained, setOnly] = useState(false);
  const [onlyOutliers, setOnlyOutliers] = useState(false);
  const [scopeFilter, setScopeFilter] = useState<'all' | 'cyclic' | 'smed'>('all');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [opFilter, setOpFilter] = useState<string>('all');
  const [stFilter, setStFilter] = useState<string>('all');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('global');
  const [zoomPct, setZoomPct] = useState<number>(100);
  const [colsOpen, setColsOpen] = useState(false);
  const [visCols, setVisCols] = useState<Record<OptionalColKey, boolean>>(DEFAULT_VISIBLE_COLS);

  const [selOps, setSelOps] = useState<string[]>([]);
  const [newMuda, setNewMuda] = useState('');
  const [kaizenMode, setKaizenMode] = useState<'grouped' | 'per_take'>('grouped');

  const allSortedOps = useMemo(() => sortedOps(project), [project]);
  const welchGroups = useMemo(() => computeWelchHomogeneity(project, a), [project, a]);
  const seqByOpId = useMemo(() => {
    const map = new Map<string, number>();
    allSortedOps.forEach((o, i) => map.set(o.id, i + 1));
    return map;
  }, [allSortedOps]);

  const opName = (id: string) => project.operations.find(o => o.id === id)?.name ?? id;
  const opColor = (id: string) => {
    const o = project.operations.find(x => x.id === id);
    if (!o) return '#888';
    return CAT_COLOR[isSmedOp(o) ? 'OFFCYCLE' : o.scope === 'off_cycle' ? 'OFFCYCLE' : o.category] ?? '#888';
  };

  const renderWrench = (o: Operation) => (
    <button
      type="button"
      className="btn sm ghost"
      style={{ padding: '2px 4px', minWidth: 24, minHeight: 24 }}
      data-op-wrench={o.id}
      aria-label={`Configure ${o.name}`}
      title={`Configure ${o.code ? `${o.code} · ` : ''}${o.name}`}
      onClick={e => {
        e.stopPropagation();
        store.setUiFlag({ editingOpId: ui.editingOpId === o.id ? undefined : o.id });
      }}
    >
      <Icon name="wrench" size={12} />
    </button>
  );

  // Compact badge with wrench pinned right after #seq (never drifting after long op names)
  const opBadge = (id: string) => {
    const o = project.operations.find(x => x.id === id);
    if (!o) return <span>{id}</span>;
    const seq = seqByOpId.get(id);
    const smed = isSmedOp(o);
    const color = opColor(id);
    return (
      <span className="row" style={{ gap: 4, display: 'inline-flex', alignItems: 'center' }}>
        <span className="dot" style={{ background: color }} />
        {seq ? <span className="badge mono">#{seq}</span> : null}
        {renderWrench(o)}
        {o.code ? <span className="badge mono">{o.code}</span> : null}
        <span>{o.name}</span>
        {smed ? <span className="badge warn">SMED {o.smedType === 'external' ? 'EXT' : 'INT'}</span> : null}
      </span>
    );
  };

  const statForOp = (op: Operation): OpStats | undefined =>
    op.scope === 'cyclic' ? a.ops[op.id] : a.smedOpStats?.[op.id];

  const smedCount = useMemo(() => allSortedOps.filter(isSmedOp).length, [allSortedOps]);

  const opsList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allSortedOps.filter(o => {
      if (scopeFilter === 'cyclic' && o.scope !== 'cyclic') return false;
      if (scopeFilter === 'smed' && !isSmedOp(o)) return false;
      if (scopeFilter === 'all' && !(o.scope === 'cyclic' || isSmedOp(o))) return false;
      if (catFilter !== 'all' && o.category !== catFilter) return false;
      if (opFilter !== 'all' && primaryOperator(project, o) !== opFilter) return false;
      if (stFilter !== 'all' && primaryStation(project, o) !== stFilter) return false;
      const st = statForOp(o);
      if (onlyUnexplained && !(st?.obs.some(x => x.unexplained))) return false;
      if (onlyOutliers && !(st && st.outlierIds.length > 0)) return false;
      if (q) {
        const seq = seqByOpId.get(o.id);
        const match = o.name.toLowerCase().includes(q)
          || (o.code ?? '').toLowerCase().includes(q)
          || (seq ? `#${seq}`.includes(q) : false);
        if (!match) return false;
      }
      return true;
    });
  }, [allSortedOps, scopeFilter, catFilter, opFilter, stFilter, onlyUnexplained, onlyOutliers, search, project, a, seqByOpId]);

  const opsStats = useMemo(
    () => opsList.map(o => statForOp(o)).filter((s): s is NonNullable<typeof s> => !!s && s.n > 0),
    [opsList, a],
  );
  const cyclicStats = useMemo(
    () => allSortedOps.filter(o => o.scope === 'cyclic').map(o => a.ops[o.id]).filter((s): s is NonNullable<typeof s> => !!s && s.n > 0),
    [allSortedOps, a],
  );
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

  const dataMax = useMemo(() => {
    const source = scaleMode === 'capped'
      ? opsStats.filter(s => {
          const op = project.operations.find(o => o.id === s.operationId);
          return op && !isSmedOp(op);
        })
      : opsStats;
    const fallback = source.length ? source : opsStats;
    return Math.max(1, ...fallback.map(s => s.max));
  }, [opsStats, scaleMode, project.operations]);
  // 2% visual breathing room so the farthest dot radius never clips against the right edge
  const scaleMax = dataMax * 1.02;

  const groupedKaizen = useMemo(() => {
    const map = new Map<string, {
      key: string;
      operationId: string;
      note: string;
      mudaNames: string[];
      count: number;
      totalLostSec: number;
      avgLostSec: number;
      obsIds: string[];
      takes: { takeCode: string; observationId?: string }[];
    }>();
    for (const k of a.kaizen) {
      const normNote = (k.note ?? '').trim();
      const sortedMudas = [...k.mudaNames].sort();
      const key = `${k.operationId}||${normNote}||${sortedMudas.join('|')}`;
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          operationId: k.operationId,
          note: k.note,
          mudaNames: sortedMudas,
          count: 0,
          totalLostSec: 0,
          avgLostSec: 0,
          obsIds: [],
          takes: [],
        };
        map.set(key, g);
      }
      g.count += 1;
      g.totalLostSec += k.lostSec;
      if (k.observationId && !g.obsIds.includes(k.observationId)) g.obsIds.push(k.observationId);
      if (k.takeCode) g.takes.push({ takeCode: k.takeCode, observationId: k.observationId });
    }
    return [...map.values()].map(g => ({
      ...g,
      avgLostSec: g.count ? g.totalLostSec / g.count : 0,
    }));
  }, [a.kaizen]);

  const trackW = Math.round(280 * (zoomPct / 100));
  const trackPad = 10;
  const trackInner = Math.max(40, trackW - trackPad * 2);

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

  const renderAxisSvg = () => {
    if (scaleMode === 'per_row') {
      const ticks = [
        { p: 0, lbl: 'LRT' },
        { p: 0.5, lbl: '+50%' },
        { p: 1, lbl: 'Max' },
      ];
      return (
        <svg id="chart-dispersion" width={trackW} height={18} style={{ display: 'block' }} role="img" aria-label="Normalized dispersion axis">
          <line x1={trackPad} y1={16} x2={trackPad + trackInner} y2={16} stroke="var(--border-strong)" strokeWidth={1} />
          {ticks.map(t => {
            const tx = Math.round(trackPad + t.p * trackInner);
            const anchor = t.p === 0 ? 'start' : t.p === 1 ? 'end' : 'middle';
            return (
              <g key={t.lbl}>
                <line x1={tx} y1={12} x2={tx} y2={16} stroke="var(--text-3)" />
                <text x={tx} y={10} textAnchor={anchor} fill="var(--text-2)" fontSize={10} fontFamily="var(--mono)">{t.lbl}</text>
              </g>
            );
          })}
        </svg>
      );
    }
    const steps = zoomPct >= 200 ? 6 : 3;
    return (
      <svg id="chart-dispersion" width={trackW} height={18} style={{ display: 'block' }} role="img" aria-label="Dispersion time axis">
        <line x1={trackPad} y1={16} x2={trackPad + trackInner} y2={16} stroke="var(--border-strong)" strokeWidth={1} />
        {Array.from({ length: steps + 1 }, (_, i) => {
          const val = (dataMax / steps) * i;
          const tx = Math.round(trackPad + (val / scaleMax) * trackInner);
          const anchor = i === 0 ? 'start' : i === steps ? 'end' : 'middle';
          return (
            <g key={i}>
              <line x1={tx} y1={12} x2={tx} y2={16} stroke="var(--text-3)" />
              <text x={tx} y={10} textAnchor={anchor} fill="var(--text-2)" fontSize={10} fontFamily="var(--mono)">{fmt(val)}</text>
            </g>
          );
        })}
      </svg>
    );
  };

  const renderRowPlot = (op: Operation, s: OpStats | undefined) => {
    if (!s || s.n === 0) return <span className="faint small">Untimed</span>;
    const isPerRow = scaleMode === 'per_row';
    const lo = isPerRow ? Math.min(s.lrt, s.min) : 0;
    const hi = isPerRow ? Math.max(s.lrt * 2, s.max * 1.02) : scaleMax;
    const span = Math.max(1e-3, hi - lo);
    const hasOverflow = !isPerRow && s.max > scaleMax;
    const xOf = (v: number) => trackPad + (Math.min(Math.max(v, lo), hi) - lo) / span * trackInner;
    const steps = zoomPct >= 200 ? 6 : 3;
    return (
      <div style={{ position: 'relative', width: trackW, height: 24, display: 'flex', alignItems: 'center' }}>
        <svg width={trackW} height={24} style={{ display: 'block' }}>
          {Array.from({ length: steps + 1 }, (_, i) => {
            const gx = trackPad + (i / steps) * trackInner;
            return <line key={i} x1={gx} y1={2} x2={gx} y2={22} stroke="var(--border)" strokeDasharray="2 2" opacity={0.7} />;
          })}
          <line x1={xOf(s.min)} x2={xOf(s.max)} y1={12} y2={12} stroke="var(--border-strong)" strokeWidth={4} strokeLinecap="round" />
          <line x1={xOf(s.lrt)} x2={xOf(s.lrt)} y1={3} y2={21} stroke="var(--va)" strokeWidth={2.5}><title>{`LRT ${fmt(s.lrt)}`}</title></line>
          {s.obs.map(pt => {
            const clipped = !isPerRow && pt.unitSec > scaleMax;
            const cx = xOf(pt.unitSec);
            const fill = pt.mudaTagIds.length ? 'var(--muda)' : pt.unexplained ? 'var(--warn)' : 'var(--accent)';
            return clipped ? (
              <polygon key={pt.id} points={`${cx - 4},12 ${cx + 2},7 ${cx + 2},17`} fill={fill}
                style={{ cursor: 'pointer' }} onClick={() => store.openObsClips([pt.id], op.name, pt.id, 'nearby')}>
                <title>{`${fmt(pt.unitSec)} (off-scale)`}</title>
              </polygon>
            ) : (
              <circle key={pt.id} cx={cx} cy={12} r={4} fill={fill} stroke="var(--panel)" strokeWidth={1}
                style={{ cursor: 'pointer' }} onClick={() => store.openObsClips([pt.id], op.name, pt.id, 'nearby')}>
                <title>{`${fmt(pt.unitSec)} (Δ ${fmt(pt.delta)})${pt.mudaTagIds.length ? ' · Muda tagged' : pt.unexplained ? ' · UNEXPLAINED' : ''}`}</title>
              </circle>
            );
          })}
        </svg>
        {hasOverflow ? (
          <span className="badge warn mono" style={{ position: 'absolute', right: 0, padding: '1px 4px', fontSize: 10 }}>
            &gt;{fmt(s.max)}
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <div id="view-variations">
      {pageTitle(
        `${ui.prefs.lang === 'fr' ? 'Variations & Mudas' : 'Variations & Mudas'}${sim ? ' (Simulation)' : ''}`,
        ui.prefs.lang === 'fr' ? 'Plus Petit Temps Répétable (LRT) par opération cyclique & SMED, dispersion, adéquation d’échantillon Student, Pareto Muda & causes liées' : 'Lowest Repeatable Time (LRT) per cyclic & SMED operation, inline dispersion, ILO/Student sample adequacy, Muda Pareto & linked causes',
        'variations',
      )}
      <div className="kpis">
        <Kpi id="kpi-total-lost" label={sim ? 'Total lost time vs LRT (Sim)' : 'Total lost time vs LRT'} value={fmt(effectiveLostSec)} tone={effectiveLostSec > 0 ? 'warn' : 'good'} sub={sim && totalSimGain > 0 ? `Measured ${fmt(a.totalLostSec)} (−${fmt(totalSimGain)} saved)` : undefined} />
        <Kpi label="Unexplained lost time" value={fmt(a.unexplainedLostSec)} tone={a.unexplainedLostSec > 0 ? 'bad' : 'good'} />
        <Kpi id="kpi-spikes" label="Unexplained spikes" value={a.unexplainedCount} tone={a.unexplainedCount ? 'bad' : 'good'} sub={`> ${project.lrt.variationThresholdPct}% above LRT, no Muda tag`} />
        <Kpi label="Low repeatability ops" value={lowRep} tone={lowRep ? 'warn' : 'good'} sub={`< ${project.lrt.minRepeats} repeats within tolerance`} />
        <Kpi id="kpi-sample-adequacy" label={`Sample adequacy (${confPct}% CI)`} value={`${suffOps} / ${cyclicStats.length}`} tone={cyclicStats.length && suffOps === cyclicStats.length ? 'good' : 'warn'} sub={`Target ±${precPct}% precision (Student-t)`} />
        {(a.quality.reworkObs + a.quality.scrapObs) > 0 ? (
          <Kpi
            id="kpi-quality-fty"
            label="First Time Yield (FTY)"
            value={`${a.quality.ftyPct.toFixed(1)}%`}
            tone={a.quality.ftyPct < 95 ? 'bad' : 'good'}
            sub={`Rework ${a.quality.reworkRatePct.toFixed(1)}% · Scrap ${a.quality.scrapRatePct.toFixed(1)}% · ${fmt(a.quality.totalQualityLostSec)} lost`}
          />
        ) : null}
      </div>
      <div className="grid2">
        <Card title={sim && totalSimGain > 0 ? 'Muda Pareto (Simulation — after reductions)' : 'Muda Pareto (lost time vs LRT)'}><ChartFrame name="muda-pareto"><ParetoChart id="chart-pareto" rows={paretoChartRows} fmt={fmt} /></ChartFrame>
          <Legend items={[{ label: 'Tagged Muda', color: 'var(--muda)' }, { label: 'Untagged / unexplained', color: 'var(--text-3)' }, { label: 'Cumulative %', color: 'var(--accent)' }]} /></Card>
        <Card title={`Unexplained spikes (${spikes.length})`}>
          {spikes.length ? (
            <div className="tablewrap"><table className="t" id="table-spikes" data-sticky-cols="1"><thead><tr><th>Operation</th><th className="num">Time</th><th className="num">Δ vs LRT</th><th /></tr></thead><tbody>
              {spikes.map(s => <tr key={s.id}><td>{opBadge(s.opId)}</td><td className="num">{fmt(s.unitSec)}</td><td className="num" style={{ color: 'var(--bad)' }}>+{fmt(s.delta)}</td>
                <td><button className="btn sm" onClick={() => store.openObsClips([s.id], `${opName(s.opId)} · Spike`, s.id, 'nearby')}>▶ Watch &amp; tag</button></td></tr>)}
            </tbody></table></div>
          ) : <Empty>Every significant variation is explained by a Muda tag.</Empty>}
        </Card>
      </div>
      {(a.quality.reworkObs + a.quality.scrapObs) > 0 ? (
        <>
          <div style={{ height: 14 }} />
          <Card
            title={`Quality Losses — Rework & Scrap (FTY ${a.quality.ftyPct.toFixed(1)}%)`}
            id="quality-rework-panel"
            actions={
              <button
                type="button"
                className="btn sm primary"
                id="btn-apply-quality-to-topology"
                onClick={() => store.applyMeasuredQualityToTopology(a.quality.byStation)}
                title="Push measured station Rework/Scrap rates into Topology & Capacity (Simulation when Sim is active)"
              >
                {sim ? 'Apply to Topology (Sim)' : 'Apply to Topology / Capacity'}
              </button>
            }
            flush
          >
            <div className="tablewrap" style={{ border: 0 }}>
              <table className="t" id="table-quality-stations" data-sticky-cols="1">
                <thead>
                  <tr>
                    <th>Station</th>
                    <th className="num">OK (pcs)</th>
                    <th className="num">Rework</th>
                    <th className="num">Scrap</th>
                    <th className="num">FTY %</th>
                    <th className="num">Defect %</th>
                    <th className="num">Lost Time</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.values(a.quality.byStation)
                    .filter(r => r.reworkPieces + r.scrapPieces > 0 || r.stationId !== '__unassigned')
                    .map(r => {
                      const st = project.stations.find(x => x.id === r.stationId);
                      return (
                        <tr key={r.stationId} data-quality-station={r.stationId}>
                          <td><strong>{st ? `${st.code ? `${st.code} · ` : ''}${st.name}` : 'Unassigned'}</strong></td>
                          <td className="num mono">{r.okPieces}</td>
                          <td className="num mono" style={{ color: r.reworkPieces > 0 ? 'var(--nnva-ink)' : undefined }}>{r.reworkPieces} ({r.reworkRatePct.toFixed(1)}%)</td>
                          <td className="num mono" style={{ color: r.scrapPieces > 0 ? 'var(--muda-ink)' : undefined }}>{r.scrapPieces} ({r.scrapRatePct.toFixed(1)}%)</td>
                          <td className="num mono">{r.ftyPct.toFixed(1)}%</td>
                          <td className="num mono"><b>{r.defectRatePct.toFixed(1)}%</b></td>
                          <td className="num mono">{fmt(r.totalQualityLostSec)}</td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}
      {welchGroups.length > 0 ? (
        <>
          <div style={{ height: 14 }} />
          <Card title={`Homogénéité inter-postes jumeaux (Welch — ${welchGroups.length})`} id="welch-homogeneity-panel" flush>
            <div className="tablewrap" style={{ border: 0 }}>
              <table className="t" id="table-welch-homogeneity" data-sticky-cols="1">
                <thead>
                  <tr>
                    <th>Processus lié</th>
                    <th>Comparaison postes (Mean ± σ, N)</th>
                    <th className="num">Δ %</th>
                    <th className="num">p-value (Welch)</th>
                    <th>Statut</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {welchGroups.map(g => (
                    <tr key={g.groupId} data-welch-group={g.groupId}>
                      <td><strong>{g.rootName}</strong></td>
                      <td>
                        <div className="row wrap" style={{ gap: 6 }}>
                          {g.ops.map(op => (
                            <span key={op.operationId} className="tag" style={{ fontSize: 11 }}>
                              {op.code} ({op.stationName}): {fmt(op.mean)} ± {fmt(op.std)} (n={op.n})
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="num mono" style={{ color: g.driftDetected ? 'var(--bad)' : undefined }}>
                        {g.relDeltaPct.toFixed(1)}%
                      </td>
                      <td className="num mono">{g.pValue < 0.001 ? '<0.001' : g.pValue.toFixed(3)}</td>
                      <td>
                        <span className={`badge ${g.driftDetected ? 'warn' : 'good'}`}>
                          {g.driftDetected ? '⚠ Dérive' : 'Homogène'}
                        </span>
                      </td>
                      <td>
                        {g.driftDetected ? (
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => store.addPdcaAction({
                              title: `Aligner poste jumeau ${g.rootName} (Δ ${g.relDeltaPct.toFixed(0)}%)`,
                              source: 'muda',
                              operationIds: [g.slowestOpId],
                              reductionMode: 'pct',
                              reductionValue: Math.min(40, Math.max(5, Math.round(g.relDeltaPct))),
                              simLink: { kind: 'op_reduction', meta: `Welch p=${g.pValue.toFixed(3)}` },
                            })}
                          >
                            + PDCA
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}
      <div style={{ height: 14 }} />
      <Card title={`Linked Muda Causes — Frequency, Mean & Total (${a.mudaGroups.length})`} id="muda-groups-panel" flush>
        {a.mudaGroups.length ? (
          <div className="tablewrap" style={{ border: 0 }}>
            <table className="t" id="table-muda-groups" data-sticky-cols="1">
              <thead>
                <tr>
                  <th>Muda</th>
                  <th>Note / Linked cause</th>
                  <th>Operations</th>
                  <th className="num">Frequency</th>
                  <th className="num">Mean / occ.</th>
                  <th className="num">Total</th>
                  <th className="num">Impact / pc</th>
                  <th>Clips</th>
                  <th>PDCA</th>
                </tr>
              </thead>
              <tbody>
                {a.mudaGroups.map(g => {
                  const linkedPdca = pdcaList.find(act => isMudaNotePdca(act) && findMudaGroupForPdca(act, a)?.key === g.key);
                  return (
                    <tr key={g.key} data-muda-group-row={g.key}>
                      <td><span className="row" style={{ gap: 5 }}><span className="dot" style={{ background: g.color }} /><b>{mudaTagLabel(g.tagName, ui.prefs.lang)}</b></span></td>
                      <td style={{ whiteSpace: 'normal', minWidth: 140 }}>{g.note || <span className="faint">(no note)</span>}</td>
                      <td style={{ whiteSpace: 'normal', minWidth: 220 }}><div className="row wrap" style={{ gap: 6 }}>{g.operationIds.map(id => <span key={id}>{opBadge(id)}</span>)}</div></td>
                      <td className="num" title={`${g.occurrences} occurrences out of ${g.refPieces} pieces`}>
                        <b>{g.occurrences}</b> / {g.refPieces} pcs ({g.frequencyPct.toFixed(0)}%)
                      </td>
                      <td className="num">{fmt(g.meanPerOccurrenceSec)}</td>
                      <td className="num"><b>{fmt(g.totalLostSec)}</b></td>
                      <td className="num" style={{ color: 'var(--warn)', fontWeight: 700 }}>{fmt(g.impactPerPieceSec)}/pc</td>
                      <td>
                        <button type="button" className="btn sm" data-muda-group-clips={g.key}
                          onClick={() => store.openObsClips(g.observationIds, `${g.tagName}${g.note ? ` · ${g.note}` : ''} (${g.occurrences} clips)`)}>
                          ▶ Clips ({g.occurrences})
                        </button>
                      </td>
                      <td>
                        {linkedPdca ? (
                          <div className="row" style={{ gap: 4 }}>
                            <Check checked={linkedPdca.enabled}
                              onChange={b => store.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: b ? true : p.kaizen.active, pdca: (p.kaizen.pdca ?? []).map(x => (x.id === linkedPdca.id ? { ...x, enabled: b } : x)) } }))}
                              label="Sim" />
                            <input type="number" min={0} max={100} style={{ width: 52 }} aria-label={`PDCA reduction % for ${g.tagName} ${g.note}`}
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
        ) : <Empty>Tag multiple takes with the same Muda cause (via Inspector or Live) to group frequency and eliminate them together in PDCA.</Empty>}
      </Card>
      <div style={{ height: 14 }} />

      {/* Unified Proposition 2 Table: Variation Dispersion + Editable Operation Statistics */}
      <Card title={`Variation Analysis & Operation Statistics (${opsList.length})`} flush actions={
        <div className="row wrap" style={{ gap: 6 }}>
          <Check id="chk-var-piece-basis" checked={amortizePieces}
            onChange={b => store.commit(p => ({ ...p, methodology: { ...defaultMethodology(), ...(p.methodology ?? {}), amortizeByStudyPieces: b } }))}
            label={`Divide by study pieces (${a.studyPieces} pcs)`} />
          <button type="button" className="btn sm ghost" id="btn-var-open-lrt" onClick={() => store.setView('settings')} title="LRT settings are in Methodology">
            <Icon name="settings" size={12} /> LRT settings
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
              }}>+ Combined PDCA ({selOps.length} ops)</button>
          ) : null}
          {allOutlierIds.length ? <button type="button" className="btn sm" id="btn-exclude-all-outliers" onClick={() => excludeOutliers(allOutlierIds)}>Exclude all outliers ({allOutlierIds.length})</button> : null}
        </div>
      }>
        <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', background: 'var(--panel-2)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="row wrap" style={{ gap: 6 }}>
            <input
              type="search"
              id="in-var-search"
              aria-label="Filter operations by #, code or name"
              placeholder="Search #, code or name…"
              style={{ width: 190 }}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {smedCount > 0 ? (
              <Seg label="Scope" value={scopeFilter} onChange={setScopeFilter} options={[
                { v: 'all', l: `All (+${smedCount} SMED)` },
                { v: 'cyclic', l: 'Cyclic' },
                { v: 'smed', l: 'SMED' },
              ]} />
            ) : null}
            <select aria-label="Filter category" value={catFilter} onChange={e => setCatFilter(e.target.value)}>
              <option value="all">Category: All</option>
              <option value="VA">VA</option>
              <option value="NNVA">NNVA</option>
              <option value="MUDA">MUDA</option>
              <option value="MACHINE">MACHINE</option>
            </select>
            <select aria-label="Filter operator" value={opFilter} onChange={e => setOpFilter(e.target.value)}>
              <option value="all">Operator: All</option>
              {project.operators.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <select aria-label="Filter station" value={stFilter} onChange={e => setStFilter(e.target.value)}>
              <option value="all">Station: All</option>
              {project.stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <label className="check small"><input type="checkbox" checked={onlyUnexplained} onChange={e => setOnly(e.target.checked)} />Spikes only</label>
            <label className="check small"><input type="checkbox" checked={onlyOutliers} onChange={e => setOnlyOutliers(e.target.checked)} />Outliers only</label>
            <span className="spacer" />
            <div style={{ position: 'relative' }}>
              <button type="button" className="btn sm" id="btn-var-cols" aria-expanded={colsOpen} onClick={() => setColsOpen(v => !v)}>
                <Icon name="table" size={12} /> Columns ▾
              </button>
              {colsOpen ? (
                <div className="card col" style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 25, minWidth: 185, padding: 10, gap: 6, boxShadow: 'var(--shadow-lg)' }}>
                  {COL_LABELS.map(c => (
                    <label key={c.key} className="check small">
                      <input type="checkbox" checked={visCols[c.key]} onChange={e => setVisCols(prev => ({ ...prev, [c.key]: e.target.checked }))} />
                      {c.label}
                    </label>
                  ))}
                  <button type="button" className="btn sm" onClick={() => setVisCols(DEFAULT_VISIBLE_COLS)}>Reset columns</button>
                </div>
              ) : null}
            </div>
          </div>
          <div className="row wrap" style={{ gap: 10 }}>
            <div className="row" style={{ gap: 6 }}>
              <span className="small muted">Scale:</span>
              <Seg label="Dispersion X scale" value={scaleMode} onChange={setScaleMode} options={[
                { v: 'global', l: 'Global' },
                { v: 'capped', l: 'Capped (excl. SMED)' },
                { v: 'per_row', l: 'Per row (% vs LRT)' },
              ]} />
            </div>
            <div className="row" style={{ gap: 4 }}>
              <span className="small muted">Zoom:</span>
              <button type="button" className="btn sm" aria-label="Zoom out dispersion" onClick={() => setZoomPct(z => Math.max(100, z - 50))}>−</button>
              <input type="range" min={100} max={400} step={25} value={zoomPct} aria-label="Dispersion track zoom" style={{ width: 96 }} onChange={e => setZoomPct(Number(e.target.value))} />
              <button type="button" className="btn sm" aria-label="Zoom in dispersion" onClick={() => setZoomPct(z => Math.min(400, z + 50))}>+</button>
              <span className="small mono muted" style={{ minWidth: 38, textAlign: 'right' }}>{zoomPct}%</span>
              <button type="button" className="btn sm" onClick={() => setZoomPct(100)}>Fit</button>
            </div>
            <span className="spacer" />
            <Legend items={[{ label: 'LRT', color: 'var(--va)' }, { label: 'Obs', color: 'var(--accent)' }, { label: 'Muda', color: 'var(--muda)' }, { label: 'Spike', color: 'var(--warn)' }]} />
          </div>
        </div>
        <div className="tablewrap" style={{ border: 0, maxHeight: 480 }}>
          <table className="t" id="table-opstats" data-sticky-cols="5">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <label className="check" title="Select all shown operations">
                    <input type="checkbox" aria-label="Select all operations"
                      checked={opsList.length > 0 && opsList.every(o => selOps.includes(o.id))}
                      onChange={e => setSelOps(e.target.checked ? opsList.map(o => o.id) : [])} />
                  </label>
                </th>
                <th style={{ width: 42 }}>#</th>
                <th style={{ width: 32, textAlign: 'center' }} aria-label="Configure"><Icon name="wrench" size={11} /></th>
                <th style={{ width: 64 }}>Code</th>
                <th style={{ minWidth: 200 }}>Operation</th>
                <th style={{ width: trackW + 16, minWidth: trackW + 16 }}>{renderAxisSvg()}</th>
                {visCols.cat ? <th>Category</th> : null}
                {visCols.n ? <th className="num">N (pcs) / Req</th> : null}
                {visCols.margin ? <th className="num">Margin ±%</th> : null}
                {visCols.lrt ? <th className="num">LRT</th> : null}
                {visCols.mean ? <th className="num">Mean</th> : null}
                {visCols.cv ? <th className="num">CV %</th> : null}
                {visCols.excess ? <th className="num">Mean excess</th> : null}
                {visCols.manualLrt ? <th>Manual LRT</th> : null}
                {visCols.rating ? <th>Rating %</th> : null}
                {visCols.pfd ? <th>PFD %</th> : null}
                {visCols.most ? <th className="num">MOST</th> : null}
                {visCols.reba ? <th>REBA</th> : null}
                {visCols.outliers ? <th>Outliers</th> : null}
                {visCols.actions ? <th /> : null}
              </tr>
            </thead>
            <tbody>
              {opsList.map(op => {
                const s = statForOp(op);
                const seq = seqByOpId.get(op.id);
                const smed = isSmedOp(op);
                const most = op.mostCode ? parseBasicMost(op.mostCode) : undefined;
                const reba = op.ergo ? computeReba(op.ergo) : undefined;
                const isMachine = op.category === 'MACHINE';
                const checked = selOps.includes(op.id);
                const hasPartial = amortizePieces && op.scope === 'cyclic' && s && s.refPieces > 0 && s.pieceCount < s.refPieces;
                return (
                  <tr key={op.id} data-opstat-row={op.id} className={smed ? 'smed-row' : undefined}>
                    <td>
                      <label className="check">
                        <input type="checkbox" aria-label={`Select ${op.name}`} checked={checked}
                          onChange={e => setSelOps(cur => (e.target.checked ? [...new Set([...cur, op.id])] : cur.filter(x => x !== op.id)))} />
                      </label>
                    </td>
                    <td className="mono small muted">{seq ? `#${seq}` : '—'}</td>
                    <td style={{ textAlign: 'center' }}>{renderWrench(op)}</td>
                    <td className="mono small">{op.code ? <span className="badge mono">{op.code}</span> : '—'}</td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        <span className="dot" style={{ background: opColor(op.id) }} />
                        <span title={op.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 230 }}>{op.name}</span>
                        {smed ? <span className="badge warn">SMED {op.smedType === 'external' ? 'EXT' : 'INT'}</span> : null}
                        {!s || (s.n === 0 && !s.manualOverride) ? <span className="badge warn" title="Not yet measured">Untimed</span> : null}
                        {hasPartial ? <span className="badge" title={`Amortized: ${s.pieceCount}/${s.refPieces} pcs`}>{s.pieceCount}/{s.refPieces}</span> : null}
                        {s && s.maskedObsCount > 0 ? <span className="badge" title="Masked behind machine">{s.maskedObsCount}M</span> : null}
                      </div>
                    </td>
                    <td>{renderRowPlot(op, s)}</td>
                    {visCols.cat ? (
                      <td>
                        <select aria-label={`Category ${op.name}`} value={op.category} onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, category: e.target.value as Category } : x)) }))}>
                          <option value="VA">VA</option><option value="NNVA">NNVA</option><option value="MUDA">MUDA</option><option value="MACHINE">MACHINE</option>
                        </select>
                      </td>
                    ) : null}
                    {visCols.n ? (
                      <td className="num">
                        {s ? <span className={`badge ${s.sampleSufficient ? 'good' : 'warn'}`} title={`${s.pieceCount} pcs (${s.obsCount} obs)`}>{s.n} / {s.requiredN}</span> : '0'}
                      </td>
                    ) : null}
                    {visCols.margin ? <td className="num">{s && s.obsCount >= 2 ? `±${s.achievedErrorPct.toFixed(1)}%` : '—'}</td> : null}
                    {visCols.lrt ? <td className="num"><b>{fmt(s?.lrt ?? 0)}</b>{s?.manualOverride && s.n === 0 ? <> <span className="badge" title="Manual override or MOST baseline">ref</span></> : null}</td> : null}
                    {visCols.mean ? <td className="num">{fmt(s?.mean ?? 0)}</td> : null}
                    {visCols.cv ? <td className="num">{(s?.cv ?? 0) > (project.methodology?.cvWarningPct ?? 15) ? <span className="badge warn" title={`Above CV warning threshold (${project.methodology?.cvWarningPct ?? 15}%)`}>{(s?.cv ?? 0).toFixed(1)}%</span> : (s?.cv ?? 0).toFixed(1)}</td> : null}
                    {visCols.excess ? <td className="num">{fmt(s?.meanExcess ?? 0)}</td> : null}
                    {visCols.manualLrt ? <td><input type="number" min={0} style={{ width: 66 }} aria-label={`Manual LRT for ${op.name}`} value={op.manualLrtOverrideSec ?? ''} placeholder="auto" onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, manualLrtOverrideSec: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) } : x)) }), `lrt:${op.id}`)} /></td> : null}
                    {visCols.rating ? <td><input type="number" min={10} max={250} disabled={isMachine} style={{ width: 58 }} aria-label={`Rating % for ${op.name}`} value={op.ratingPctOverride ?? ''} placeholder={isMachine ? '100' : String(project.methodology?.performanceRatingPct ?? 100)} onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, ratingPctOverride: e.target.value === '' ? undefined : Math.max(10, Number(e.target.value) || 100) } : x)) }), `rating:${op.id}`)} /></td> : null}
                    {visCols.pfd ? <td><input type="number" min={0} max={50} disabled={isMachine} style={{ width: 54 }} aria-label={`PFD % for ${op.name}`} value={op.pfdPctOverride ?? ''} placeholder={isMachine ? '0' : String(project.methodology?.pfdAllowancePct ?? 0)} onChange={e => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, pfdPctOverride: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) } : x)) }), `pfd:${op.id}`)} /></td> : null}
                    {visCols.most ? <td className="num small">{op.mostCode ? (most?.valid ? `${most.sec.toFixed(1)}s` : op.mostCode) : '—'}</td> : null}
                    {visCols.reba ? <td>{reba?.assessed ? <span className="badge" style={{ background: reba.color, color: '#fff', borderColor: reba.color }}>REBA {reba.finalScore}</span> : <span className="faint small">—</span>}</td> : null}
                    {visCols.outliers ? <td>{s && s.outlierIds.length ? <button type="button" className="btn sm" data-exclude-outliers={op.id} onClick={() => excludeOutliers(s.outlierIds)}>Exclude ({s.outlierIds.length})</button> : <span className="faint small">—</span>}</td> : null}
                    {visCols.actions ? (
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          {s && s.obsCount > 0 ? <button type="button" className="btn sm ghost" data-op-clips={op.id} title={`Watch ${s.obsCount} clips`} onClick={() => store.openOpClips(op.id, { filter: 'lrt' })}>▶ ({s.obsCount})</button> : null}
                          <button type="button" className="btn sm ghost" data-op-pdca={op.id} onClick={() => {
                            const red = Math.max(0.5, +(s?.meanExcess ?? 1).toFixed(1));
                            store.addPdcaAction({ title: `Reduce variation on "${op.name}"`, source: isSmedOp(op) ? 'smed' : 'muda', operationIds: [op.id], reductionMode: 'sec', reductionValue: red, simLink: { kind: isSmedOp(op) ? 'smed' : 'op_reduction', refId: op.id, meta: `-${red}s var` } });
                          }}>+ PDCA</button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <div style={{ height: 14 }} />
      <Card
        title={kaizenMode === 'grouped' ? `Kaizen notes from video (${groupedKaizen.length} / ${a.kaizen.length})` : `Kaizen notes from video (${a.kaizen.length})`}
        actions={
          <div className="seg" role="group" aria-label="Kaizen notes view mode">
            <button type="button" id="btn-kaizen-grouped" className={kaizenMode === 'grouped' ? 'on' : ''} aria-pressed={kaizenMode === 'grouped'} onClick={() => setKaizenMode('grouped')}>Grouped</button>
            <button type="button" id="btn-kaizen-pertake" className={kaizenMode === 'per_take' ? 'on' : ''} aria-pressed={kaizenMode === 'per_take'} onClick={() => setKaizenMode('per_take')}>Per take</button>
          </div>
        }
        flush
      >
        {a.kaizen.length ? (
          <div className="tablewrap" style={{ border: 0 }}>
            <table className="t" id="table-kaizen" data-sticky-cols="1">
              <thead>
                <tr>
                  <th>Operation</th>
                  <th>Take</th>
                  <th>Muda</th>
                  <th>Note</th>
                  <th className="num">Lost</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {kaizenMode === 'grouped'
                  ? groupedKaizen.map(g => (
                      <tr key={g.key}>
                        <td>{opBadge(g.operationId)}</td>
                        <td style={{ whiteSpace: 'normal' }}>
                          {g.takes.length ? (
                            <div className="row wrap" style={{ gap: 3 }}>
                              {g.takes.slice(0, 4).map((t, ti) =>
                                t.observationId ? (
                                  <button
                                    key={`${t.takeCode}-${ti}`}
                                    type="button"
                                    className="badge mono"
                                    style={{ cursor: 'pointer' }}
                                    title={`Open clip ${t.takeCode}`}
                                    onClick={() => store.openObsClips([t.observationId!], `${opName(g.operationId)} · ${t.takeCode}`, t.observationId, 'nearby')}
                                  >{t.takeCode}</button>
                                ) : (
                                  <span key={`${t.takeCode}-${ti}`} className="badge mono">{t.takeCode}</span>
                                ),
                              )}
                              {g.takes.length > 4 ? <span className="badge faint">+{g.takes.length - 4}</span> : null}
                            </div>
                          ) : '—'}
                        </td>
                        <td>{g.mudaNames.join(', ')}</td>
                        <td style={{ whiteSpace: 'normal' }}>
                          {g.note}
                          {g.count > 1 ? <> <span className="badge mono" title={`${g.count} occurrences`}>×{g.count}</span></> : null}
                        </td>
                        <td className="num">
                          <div>{fmt(g.totalLostSec)}</div>
                          {g.count > 1 ? <div className="small faint mono">avg {fmt(g.avgLostSec)}</div> : null}
                        </td>
                        <td>
                          <div className="row" style={{ gap: 4 }}>
                            {g.obsIds.length ? (
                              <button type="button" className="btn sm" title={`Watch ${g.obsIds.length} clip(s)`} onClick={() => store.openObsClips(g.obsIds, `${opName(g.operationId)} · Kaizen`, g.obsIds[0], 'nearby')}>
                                ▶{g.obsIds.length > 1 ? ` (${g.obsIds.length})` : ''}
                              </button>
                            ) : null}
                            <button type="button" className="btn sm" onClick={() => store.addPdcaAction({ title: g.note || `Fix ${opName(g.operationId)}`, source: 'muda', operationIds: [g.operationId], reductionMode: 'sec', reductionValue: +(g.totalLostSec || 1).toFixed(1), simLink: { kind: 'op_reduction', refId: g.operationId } })}>+ PDCA</button>
                          </div>
                        </td>
                      </tr>
                    ))
                  : a.kaizen.map((k, i) => (
                      <tr key={i}>
                        <td>{opBadge(k.operationId)}</td>
                        <td>{k.takeCode ? <span className="badge mono">{k.takeCode}</span> : '—'}</td>
                        <td>{k.mudaNames.join(', ')}</td>
                        <td style={{ whiteSpace: 'normal' }}>{k.note}</td>
                        <td className="num">{fmt(k.lostSec)}</td>
                        <td>
                          <div className="row" style={{ gap: 4 }}>
                            {k.observationId ? <button type="button" className="btn sm" onClick={() => store.openObsClips([k.observationId!], `${opName(k.operationId)} · Kaizen`, k.observationId, 'nearby')}>▶</button> : null}
                            <button type="button" className="btn sm" onClick={() => store.addPdcaAction({ title: k.note || `Fix ${opName(k.operationId)}`, source: 'muda', operationIds: [k.operationId], reductionMode: 'sec', reductionValue: +(k.lostSec || 1).toFixed(1), simLink: { kind: 'op_reduction', refId: k.operationId } })}>+ PDCA</button>
                          </div>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>No Kaizen notes or Muda tags yet.</Empty>}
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
