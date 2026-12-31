import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, ChartFrame, Check, Kpi, Legend, Seg, pageTitle, CAT_COLOR, NumField } from '../common';
import { Icon } from '../Icons';
import { GanttChart, type GLane } from './charts';
import { observedGantt, packRows, standardGantt, type GanttGroup } from '../../engine/gantt';
import { simulateLineDes } from '../../engine/desSimulator';

export function GanttView() {
  const { project, ui, store } = useStudy();
  const a = useAnalysis(); const fmt = useFmt();
  const [group, setGroup] = useState<GanttGroup>('operator');
  const [swGroup, setSwGroup] = useState<'operator' | 'station'>('operator');
  const [selectedVideoId, setVideoId] = useState('__all');
  const [operatorFilter, setOperatorFilter] = useState('__all');
  const [showEmpty, setShowEmpty] = useState(true);
  const videoId = selectedVideoId === '__all' || project.videos.some(v => v.id === selectedVideoId)
    ? selectedVideoId
    : '__all';
  const [isFull, setIsFull] = useState(true);
  const [includeWalk, setIncludeWalk] = useState(false);
  const [desMode, setDesMode] = useState<'deterministic' | 'bootstrap'>('deterministic');
  const [win, setWin] = useState<{ from: number; len: number }>({ from: 0, len: 120 });
  const opName = (id: string) => project.operations.find(o => o.id === id)?.name ?? id;
  const opColor = (id: string) => project.operators.find(o => o.id === id)?.color ?? '#64748b';

  const sim = project.kaizen.active;
  const cycleRegime = ui.cycleRegime;
  const obsLanes = useMemo(() => observedGantt(project, { videoId, group, includeEmpty: showEmpty }), [project, videoId, group, showEmpty]);
  const swCur = useMemo(() => standardGantt(project, swGroup, a, { future: false, cycleRegime, includeWalk }), [project, swGroup, a, cycleRegime, includeWalk]);
  const sw = useMemo(() => (sim ? standardGantt(project, swGroup, a, { future: true, cycleRegime, includeWalk }) : swCur), [project, swGroup, a, sim, swCur, cycleRegime, includeWalk]);
  const des = useMemo(() => simulateLineDes(project, { future: sim, mode: desMode }, a), [project, sim, desMode, a]);
  const maxT = Math.max(10, ...obsLanes.map(l => l.spanEnd));
  const from = isFull ? 0 : Math.min(win.from, Math.max(0, maxT - 5));
  const to = isFull ? maxT : Math.min(maxT, from + Math.max(5, win.len));
  const lanesA: GLane[] = obsLanes
    .map(l => {
      const items = operatorFilter === '__all' ? l.items : l.items.filter(i => i.operatorId === operatorFilter);
      const util = l.spanEnd > l.spanStart ? (l.busySec / (l.spanEnd - l.spanStart)) * 100 : 0;
      return {
        key: l.key, label: l.label, rows: l.rows, suffix: l.untimed ? '0 obs (untimed)' : `${util.toFixed(0)}% busy`,
        bars: items.map(i => ({
          id: i.id, start: i.start, end: i.end, row: i.row,
          label: `${opName(i.operationId)}${i.masked ? ' (masked)' : ''}`,
          dashed: i.machine || i.masked,
          color: group === 'station' ? opColor(i.operatorId) : CAT_COLOR[i.scope === 'off_cycle' ? 'OFFCYCLE' : i.category] ?? '#888',
          onClick: () => store.openOpClips(i.operationId, { filter: 'all', initialObsId: i.id }),
        })),
      };
    })
    .filter(l => operatorFilter === '__all' || l.bars.length > 0);
  const lanesB: GLane[] = sw.lanes.map(l => {
    const rawBars: (GLane['bars'][number] & { row: number })[] = [
      ...l.items.flatMap(i => {
        const list: (GLane['bars'][number] & { row: number })[] = [];
        if (i.waitSec && i.waitSec > 0) {
          list.push({
            start: i.start - i.waitSec, end: i.start, row: 0,
            label: `Wait for ${i.waitForOpId ? opName(i.waitForOpId) : 'predecessor'} (${fmt(i.waitSec)})`,
            color: 'var(--nnva)', dashed: true,
          });
        }
        list.push({
          start: i.start, end: i.end, row: 0,
          label: `${opName(i.operationId)}${i.labelSuffix ? ` (${i.labelSuffix})` : i.masked ? ' (masked)' : ''}${i.shared ? ' ⇄' : ''}${i.decoupledByBuffer ? ` [WIP: ${i.decoupledByBuffer}]` : ''}`,
          color: CAT_COLOR[i.category] ?? '#888', dashed: i.machine || i.masked,
          onClick: () => store.openOpClips(i.operationId, { filter: 'lrt' }),
        });
        return list;
      }),
      ...(l.offCycleSec > 0 ? [{ start: l.totalSec, end: l.totalSec + l.offCycleSec, row: 0, label: 'Off-cycle (amortized)', color: CAT_COLOR.OFFCYCLE! }] : []),
    ];
    const rowCount = Math.max(1, packRows(rawBars));
    return {
      key: l.key, label: l.label, rows: rowCount, suffix: fmt(l.totalSec + l.offCycleSec),
      bars: rawBars,
    };
  });
  const swMaxCycle = Math.max(0, ...sw.lanes.map(l => l.totalSec + l.offCycleSec));
  const swCurMaxCycle = Math.max(0, ...swCur.lanes.map(l => l.totalSec + l.offCycleSec));
  const swMax = Math.max(sw.taktSec, swMaxCycle, 1) * 1.08;
  const over = sw.lanes.filter(l => sw.taktSec > 0 && l.totalSec + l.offCycleSec > sw.taktSec).length;
  const swDelta = swCurMaxCycle - swMaxCycle;
  return (
    <div id="view-gantt">
      {pageTitle(
        `${ui.prefs.lang === 'fr' ? 'Gantt & Table de Travail Standard (SWCT)' : 'Gantt & Standard Work Combination Table'}${sim ? ' (Simulation)' : ''}`,
        ui.prefs.lang === 'fr' ? 'Séquence chronologique observée (A) et cycle standard reconstruit depuis le LRT avec régime 1er/2e+ cycle (B)' : 'Observed real-time sequence (A) and standard cycle built from LRT with 1st/2nd cycle regime (B)',
        'gantt',
      )}
      <div className="kpis">
        <Kpi label="Takt" value={fmt(sw.taktSec)} />
        <Kpi label={sim ? 'Longest cycle (Simulation)' : 'Longest standard cycle'} value={fmt(swMaxCycle)} tone={swMaxCycle > sw.taktSec && sw.taktSec > 0 ? 'bad' : 'good'} sub={sim && Math.abs(swDelta) > 0.05 ? `Measured ${fmt(swCurMaxCycle)} (${swDelta > 0 ? '−' : '+'}${fmt(Math.abs(swDelta))})` : undefined} />
        <Kpi label="Lanes over takt" value={over} tone={over ? 'bad' : 'good'} />
        <Kpi id="kpi-gantt-wait" label="PERT blocking wait" value={fmt(sw.totalWaitSec)} tone={sw.totalWaitSec > 0 ? 'warn' : 'good'} sub={cycleRegime === 'steady' ? 'Steady-state pipeline (2nd+ cycle)' : sw.decoupledEdges.length ? `${sw.decoupledEdges.length} link(s) decoupled by buffer` : '1st cycle cold-start'} />
      </div>
      <Card title="A · Observed Gantt" actions={<div className="row wrap" style={{ gap: 6 }}>
        <select id="sel-gantt-video" aria-label="Video or Live session" value={videoId} onChange={e => { setVideoId(e.target.value); if (e.target.value !== '__all') store.setActive({ activeVideoId: e.target.value }); }}>
          <option value="__all">All videos &amp; sessions ({project.videos.length})</option>
          {project.videos.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
        {project.operators.length > 0 ? (
          <select id="sel-gantt-operator" aria-label={ui.prefs.lang === 'fr' ? 'Filtrer par opérateur' : 'Filter by operator'} value={operatorFilter} onChange={e => setOperatorFilter(e.target.value)}>
            <option value="__all">{ui.prefs.lang === 'fr' ? 'Tous opérateurs' : 'All operators'} ({project.operators.length})</option>
            {project.operators.map(o => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}
          </select>
        ) : null}
        <Seg label="Gantt grouping" value={group} onChange={setGroup} options={[{ v: 'operator', l: 'Operator' }, { v: 'station', l: 'Station' }, { v: 'operation', l: 'All Operations' }, { v: 'combined', l: 'Op@St' }]} />
        <Check id="chk-gantt-empty" checked={showEmpty} onChange={setShowEmpty} label="Untimed" />
        <NumField label="From" min={0} value={isFull ? 0 : win.from} onChange={v => { setIsFull(false); setWin(prev => ({ ...prev, from: v })); }} width={82} />
        <NumField label="Window" min={5} value={isFull ? Math.round(maxT) : win.len} onChange={v => { setIsFull(false); setWin(prev => ({ ...prev, len: v })); }} width={86} />
        <button className={`btn sm ${isFull ? 'primary' : ''}`} onClick={() => { setIsFull(true); setWin({ from: 0, len: maxT }); }}>Full</button>
      </div>}>
        <ChartFrame name="observed-gantt"><GanttChart id="chart-gantt-observed" lanes={lanesA} from={from} to={to} fmt={fmt} onMoveBar={(id, ns) => store.moveObs(id, ns)} /></ChartFrame>
        <Legend items={group === 'station' && project.operators.length > 0
          ? project.operators.map(o => ({ label: o.code ? `${o.code} (${o.name})` : o.name, color: o.color }))
          : [{ label: 'VA', color: CAT_COLOR.VA! }, { label: 'NNVA', color: CAT_COLOR.NNVA! }, { label: 'Muda', color: CAT_COLOR.MUDA! }, { label: 'Machine / Masked (dashed)', color: CAT_COLOR.MACHINE! }, { label: 'Off-cycle', color: CAT_COLOR.OFFCYCLE! }]} />
        <p className="small faint">Tip: drag any bar horizontally to reposition it in time (Ctrl+Z to undo), or click a bar to replay its clip and tag a Muda.</p>
      </Card>
      <div style={{ height: 14 }} />
      <Card title={sim ? 'B · Standard cycle (SWCT — Sim) vs takt' : 'B · Standard cycle (SWCT) vs takt'} actions={<div className="row wrap" style={{ gap: 6 }}>
        <Seg label="Cycle regime" value={cycleRegime} onChange={v => store.setUiFlag({ cycleRegime: v })} options={[{ v: 'first', l: '1st cycle (start)' }, { v: 'steady', l: '2nd+ cycle (steady)' }]} />
        <Seg label="SWCT grouping" value={swGroup} onChange={setSwGroup} options={[{ v: 'operator', l: 'Operator' }, { v: 'station', l: 'Station' }]} />
        <Check id="chk-swct-walk" checked={includeWalk} onChange={setIncludeWalk} label="+ Walk A*" />
        <button className="btn sm" onClick={() => store.setView('pert')}><Icon name="pert" size={13} /> Edit PERT links</button>
        {over > 0 || sw.totalWaitSec > 0 ? <button className="btn sm" onClick={() => {
          const val = Math.max(0.5, +Math.max(sw.maxSec - sw.taktSec, sw.totalWaitSec).toFixed(1));
          store.addPdcaAction({
            title: over > 0 ? `Balance ${over} SWCT lane(s) over takt` : `Eliminate PERT blocking wait (${fmt(sw.totalWaitSec)})`,
            source: 'gantt',
            reductionMode: 'sec',
            reductionValue: val,
            simLink: { kind: 'op_reduction', meta: `SWCT -${val}s` },
          });
        }}>+ PDCA</button> : null}
      </div>}>
        <ChartFrame name="standard-work-gantt"><GanttChart id="chart-gantt-swct" lanes={lanesB} from={0} to={swMax} fmt={fmt} refLine={sw.taktSec} refLabel={`Takt ${fmt(sw.taktSec)}`} /></ChartFrame>
        <p className="small faint">1st cycle: cold-start with inter-lane PERT waits and no machine masking. 2nd+ cycle (steady-state): parallel pipeline flow with active machine masking (packed on separate sub-rows).</p>
      </Card>
      <div style={{ height: 14 }} />
      <Card
        title="C · Man-Machine &amp; DES (Steady-State Interference &amp; Blocking)"
        id="card-des-man-machine"
        actions={
          <div className="row wrap" style={{ gap: 8 }}>
            <Seg
              label="DES mode"
              value={desMode}
              onChange={setDesMode}
              options={[
                { v: 'deterministic', l: 'Deterministic (LRT)' },
                { v: 'bootstrap', l: des.bootstrapEligible ? 'Bootstrap 30× (95% CI)' : `Bootstrap (N=${des.minSampleSize}<8)` },
              ]}
            />
            {des.mode === 'bootstrap' && des.throughputCi95 ? (
              <span className="badge good" id="badge-des-ci">
                95% CI: {des.throughputCi95[0].toFixed(1)}–{des.throughputCi95[1].toFixed(1)} pcs/h
              </span>
            ) : desMode === 'bootstrap' && des.bootstrapIneligibleReason ? (
              <span className="badge warn" id="badge-des-ci" title={des.bootstrapIneligibleReason}>
                {des.bootstrapIneligibleReason}
              </span>
            ) : null}
          </div>
        }
      >
        <div className="kpis" style={{ marginBottom: 10 }}>
          <Kpi
            label="DES Throughput"
            value={`${des.throughputPerHour.toFixed(1)} pcs/h`}
            sub={`Cycle eff. ${fmt(des.effectiveCycleSec)}`}
            tone={des.gridlockDetected ? 'bad' : 'good'}
          />
          <Kpi
            label="Machine / Op Interference (P_MI)"
            value={`${des.machineInterferencePct.toFixed(1)}%`}
            tone={des.machineInterferencePct > 5 ? 'warn' : 'good'}
          />
          <Kpi
            label="Peak Blocking / Starvation"
            value={`${Math.max(0, ...des.stations.map(s => s.blockedPct)).toFixed(0)}% / ${Math.max(0, ...des.stations.map(s => s.starvedPct)).toFixed(0)}%`}
          />
          <Kpi
            label="Little's Law check"
            value={`WIP ${des.avgWip.toFixed(1)} pcs`}
            sub={`LT ${fmt(des.avgLeadTimeSec)} (Δ ${des.littleRelErrorPct.toFixed(1)}%)`}
          />
        </div>
        {(() => {
          const laneOrder: { id: string; label: string }[] = [];
          const seen = new Set<string>();
          for (const seg of des.timeline) {
            if (!seen.has(seg.laneId)) { seen.add(seg.laneId); laneOrder.push({ id: seg.laneId, label: seg.laneLabel }); }
          }
          if (!laneOrder.length) return <p className="small muted">Aucune opération cyclique active pour la simulation DES.</p>;
          const W = 900;
          const m = { l: 110, r: 20, t: 18, b: 26 };
          const rowH = 26;
          const H = m.t + m.b + laneOrder.length * rowH;
          const iw = W - m.l - m.r;
          const t0 = des.timelineWindow.fromSec;
          const span = Math.max(1, des.timelineWindow.toSec - t0);
          const xOf = (t: number) => m.l + ((t - t0) / span) * iw;
          const segColor: Record<string, string> = {
            work: 'var(--va, #10b981)',
            machine: 'var(--machine, #64748b)',
            walk: 'var(--nnva, #f59e0b)',
            interference: '#ec4899',
            blocked: 'var(--bad, #ef4444)',
            starved: '#94a3b8',
            kitting: '#8b5cf6',
          };
          return (
            <>
              <ChartFrame name="des-man-machine">
                <svg className="chart" id="chart-des-man-machine" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="DES Man-Machine steady-state timeline">
                  {laneOrder.map((ln, idx) => {
                    const y = m.t + idx * rowH;
                    return (
                      <g key={ln.id}>
                        <line className="grid" x1={m.l} x2={W - m.r} y1={y + rowH - 4} y2={y + rowH - 4} />
                        <text x={m.l - 6} y={y + 15} textAnchor="end" fontSize={11}>{ln.label}</text>
                        {des.timeline.filter(s => s.laneId === ln.id).map((s, si) => {
                          const x1 = xOf(s.startSec);
                          const w = Math.max(1.5, xOf(s.endSec) - x1);
                          return (
                            <rect
                              key={si}
                              x={x1}
                              y={y + 3}
                              width={w}
                              height={rowH - 10}
                              rx={3}
                              fill={segColor[s.kind] ?? '#64748b'}
                              opacity={0.9}
                            >
                              <title>{`${s.label} (${fmt(s.endSec - s.startSec)})`}</title>
                            </rect>
                          );
                        })}
                      </g>
                    );
                  })}
                  <text x={m.l} y={H - 6} fontSize={10}>{fmt(t0)}</text>
                  <text x={W - m.r} y={H - 6} textAnchor="end" fontSize={10}>{fmt(des.timelineWindow.toSec)}</text>
                </svg>
              </ChartFrame>
              <Legend items={[
                { label: 'Working VA', color: 'var(--va, #10b981)' },
                { label: 'Machine Auto', color: 'var(--machine, #64748b)' },
                { label: 'Walk A*', color: 'var(--nnva, #f59e0b)' },
                { label: 'Interference P_MI', color: '#ec4899' },
                { label: 'Blocked', color: 'var(--bad, #ef4444)' },
                { label: 'Kitting Wait', color: '#8b5cf6' },
              ]} />
            </>
          );
        })()}
      </Card>
    </div>
  );
}
