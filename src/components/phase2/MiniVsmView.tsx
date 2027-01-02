import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, ChartFrame, Check, Kpi, Seg, pageTitle, Empty } from '../common';
import { computeVsm, resolveEffectiveBuffers, type VsmPace } from '../../engine/vsm';
import { simulateLineDes, sweepConwipCurve } from '../../engine/desSimulator';
import {
  addBuffer, updateBuffer, deleteBuffer, cyclicOps,
  setSimVsmWip, updateSimMeasuredBuffer, removeSimMeasuredBuffer, restoreSimMeasuredBuffer,
  applySimVsmHalfWip, applySimVsmOnePiece, resetSimVsm,
  addSimBuffer, updateSimBuffer, deleteSimBuffer, addSimStep, updateSimStep, deleteSimStep,
} from '../../state/actions';
import type { Category, WipBuffer } from '../../types/domain';
import { MathConsistencyBadge } from './ScenarioStudioView';

export function MiniVsmView() {
  const { project, ui, store } = useStudy();
  const fr = (ui.prefs.lang ?? 'en') === 'fr';
  const a = useAnalysis(); const fmt = useFmt();
  const [pace, setPace] = useState<VsmPace>(project.methodology?.vsmDefaultPace ?? 'takt');
  const [layout, setLayout] = useState<'wrap' | 'single'>('wrap');
  const sim = project.kaizen.active;
  const vCur = useMemo(() => computeVsm(project, pace, a, { future: false }), [project, pace, a]);
  const v = useMemo(() => (sim ? computeVsm(project, pace, a, { future: true }) : vCur), [project, pace, a, sim, vCur]);
  const resolvedBuffers = useMemo(() => resolveEffectiveBuffers(project, sim), [project, sim]);
  const [showDes, setShowDes] = useState(() => ((v.conwipPallets ?? 0) > 0 || (v.flowGroups?.length ?? 0) > 0));
  const desVsm = useMemo(() => (showDes ? simulateLineDes(project, { future: sim }, a) : null), [showDes, project, sim, a]);
  const conwipSweep = useMemo(() => (showDes ? sweepConwipCurve(project, { future: sim }, a) : null), [showDes, project, sim, a]);

  const stName = (id?: string) => project.stations.find(s => s.id === id)?.name ?? 'Unassigned';
  const opName = (id?: string) => {
    if (!id) return '';
    const opr = project.operators.find(o => o.id === id);
    if (opr) return opr.name;
    const vb = project.kaizen.virtualBars.find(x => x.id === id);
    if (vb) return vb.name;
    return id.startsWith('sc-op-') ? `Operator ${id.slice(6)}` : '';
  };
  const stepLabel = (id?: string) => {
    if (!id) return '— not placed —';
    const op = project.operations.find(o => o.id === id);
    if (op) return op.name;
    const ss = (project.kaizen.simSteps ?? []).find(s => s.id === id);
    return ss ? `[Sim] ${ss.name}` : id;
  };
  const up = (id: string, patch: Partial<WipBuffer>) => store.commit(p => updateBuffer(p, id, patch), `buf:${id}:${Object.keys(patch).join()}`);
  const upSimMeasured = (id: string, patch: Partial<Omit<WipBuffer, 'id'>>) =>
    store.commit(p => updateSimMeasuredBuffer(p, id, patch), `simmeasbuf:${id}:${Object.keys(patch).join()}`);

  const wipOverrides = project.kaizen.vsmWipOverrides ?? {};
  const bufOverrides = project.kaizen.vsmBufferOverrides ?? {};
  const hasWipOverrides = Object.keys(wipOverrides).length > 0;
  const hasBufOverrides = Object.keys(bufOverrides).length > 0;
  const hasVsmSimChanges = hasWipOverrides || hasBufOverrides || (project.kaizen.simSteps?.length ?? 0) > 0 || (project.kaizen.simBuffers?.length ?? 0) > 0;
  const wipSaved = vCur.totalWip - v.totalWip;
  const procSaved = vCur.processSec - v.processSec;
  const waitSaved = vCur.waitSec - v.waitSec;
  const leadSaved = vCur.leadSec - v.leadSec;
  const pceGain = v.pcePct - vCur.pcePct;

  const BW = 160;
  const GAP = v.hasBranches ? 92 : 84;
  const PAD_X = 24;
  const quickR = 13;
  const cyclic = cyclicOps(project);

  // Linear (Multi-lignes / 1 ligne) vs Converging PERT x Stations swimlane geometry
  let W = 640;
  let H = 260;
  const linearCols = layout === 'wrap' ? Math.min(5, Math.max(1, v.boxes.length)) : Math.max(1, v.boxes.length);
  const rowY: number[] = [];
  const laneY: number[] = [];

  if (v.hasBranches) {
    const branchCols = Math.max(1, ...v.boxes.map(b => (b.col ?? 0) + 1));
    const lanes = Math.max(1, ...v.boxes.map(b => (b.lane ?? 0) + 1));
    W = Math.max(640, branchCols * BW + Math.max(0, branchCols - 1) * GAP + PAD_X * 2 + 24);
    let curY = 24;
    for (let l = 0; l < lanes; l++) {
      laneY.push(curY);
      const laneBoxIndices = v.boxes.map((b, idx) => ((b.lane ?? 0) === l ? idx : -1)).filter(idx => idx >= 0);
      let laneMaxBufs = 0;
      for (const idx of laneBoxIndices) {
        laneMaxBufs = Math.max(laneMaxBufs, v.buffers.filter(q => q.afterBoxIndex === idx).length);
      }
      const laneH = 120 + (laneMaxBufs > 0 ? 16 + laneMaxBufs * 60 : 14) + 26;
      curY += laneH;
    }
    H = Math.max(260, curY + 32);
  } else {
    const rows = Math.max(1, Math.ceil(v.boxes.length / linearCols));
    W = Math.max(640, linearCols * BW + Math.max(0, linearCols - 1) * GAP + PAD_X * 2 + 24);
    let curY = 24;
    for (let r = 0; r < rows; r++) {
      rowY.push(curY);
      const startIdx = r * linearCols;
      const endIdx = Math.min(v.boxes.length, startIdx + linearCols);
      let rowMaxBufs = 0;
      for (let idx = startIdx; idx < endIdx; idx++) {
        rowMaxBufs = Math.max(rowMaxBufs, v.buffers.filter(q => q.afterBoxIndex === idx).length);
      }
      const rowH = 120 + (rowMaxBufs > 0 ? 16 + rowMaxBufs * 60 : 12) + 28;
      curY += rowH;
    }
    H = Math.max(260, curY + 32);
  }

  const boxPos = (idx: number) => {
    const b = v.boxes[idx]!;
    if (v.hasBranches) {
      return {
        x: PAD_X + (b.col ?? 0) * (BW + GAP),
        y: laneY[b.lane ?? 0] ?? 24,
      };
    }
    const r = Math.floor(idx / linearCols);
    const c = idx % linearCols;
    return {
      x: PAD_X + c * (BW + GAP),
      y: rowY[r] ?? 24,
    };
  };

  return (
    <div id="view-vsm">
      {pageTitle(
        `Mini-VSM & WIP${sim ? ' (Simulation)' : ''}`,
        sim
          ? 'Simulation active — modify, place, remove, or create buffers & steps without altering your measured baseline'
          : 'Process boxes from the timed operations, buffers between them, Little\'s Law lead time and process cycle efficiency',
        'vsm',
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
          sub={sim && Math.abs(procSaved) > 0.05
            ? `Measured ${fmt(vCur.processSec)} (${procSaved > 0 ? '−' : '+'}${fmt(Math.abs(procSaved))})`
            : v.hasBranches ? `Critical path · Total work ${fmt(v.totalProcessSec)}` : undefined}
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
          sub={sim && Math.abs(pceGain) > 0.1 ? `Measured ${vCur.pcePct.toFixed(1)}% (${pceGain >= 0 ? '+' : ''}${pceGain.toFixed(1)} pts)` : undefined}
        />
      </div>
      <Card
        title={sim ? 'Value stream (Simulation)' : 'Value stream (current state)'}
        actions={
          <div className="row wrap" style={{ gap: 6 }}>
            {v.hasBranches ? (
              <span className="badge good" id="badge-vsm-converging" title="Converging branches from PERT × Stations — Lead Time follows critical path">
                Converging flow (PERT × Stations · Critical path)
              </span>
            ) : (
              <Seg
                label="Layout"
                value={layout}
                onChange={setLayout}
                options={[{ v: 'wrap', l: 'Multi-line' }, { v: 'single', l: 'Single line' }]}
              />
            )}
            {(v.flowGroups ?? []).map(fg => {
              const label = fg.kind === 'or_parallel'
                ? `⑂ OR (÷) ${fg.name}`
                : fg.kind === 'parallel_lines'
                  ? `⑂ Twin (∥) ${fg.name}`
                  : fg.kind === 'and_split'
                    ? `⑂ Split (1→N) ${fg.name}`
                    : `⑂ AND (+ Kitting) ${fg.name}`;
              const tone = (fg.kind === 'or_parallel' || fg.kind === 'parallel_lines') ? 'info' : 'warn';
              return (
                <span
                  key={fg.id}
                  className={`badge ${tone}`}
                  data-vsm-flow-group={fg.id}
                  title={label}
                >
                  {label}
                </span>
              );
            })}
            {(v.conwipPallets ?? 0) > 0 ? (
              <span className="badge info" id="badge-vsm-conwip" title="Active CONWIP card/pallet ceiling">
                🔄 CONWIP {v.conwipPallets} pal.
              </span>
            ) : null}
            <label className="row small" style={{ gap: 4, whiteSpace: 'nowrap' }} title="CONWIP pallet/card limit W (empty = open flow)">
              <span>CONWIP W</span>
              <input
                id="in-vsm-conwip"
                type="number"
                min={0}
                max={999}
                style={{ width: 58, padding: '2px 5px' }}
                placeholder="∞"
                value={sim
                  ? (project.kaizen.simConwipPallets === null ? '' : (project.kaizen.simConwipPallets ?? project.conwipPallets ?? ''))
                  : (project.conwipPallets ?? '')}
                onChange={e => {
                  const raw = e.target.value.trim();
                  const val = raw === '' ? (sim ? null : undefined) : Math.max(1, Math.floor(Number(raw)));
                  if (sim) {
                    store.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: true, simConwipPallets: val ?? null } }), 'vsm:conwip');
                  } else {
                    store.commit(p => ({ ...p, conwipPallets: typeof val === 'number' ? val : undefined, updatedAt: Date.now() }), 'vsm:conwip:t0');
                  }
                }}
              />
            </label>
            {showDes ? <MathConsistencyBadge future={sim} /> : null}
            <Check id="chk-vsm-des" checked={showDes} onChange={setShowDes} label="DES & CONWIP" />
            <Seg
              label="Pace"
              value={pace}
              onChange={setPace}
              options={[{ v: 'takt', l: 'Pace = takt' }, { v: 'bottleneck', l: 'Pace = bottleneck' }]}
            />
          </div>
        }
      >
        {v.boxes.length ? (
          <ChartFrame name="mini-vsm">
            <div style={{ overflowX: 'auto' }}>
              <svg
                className="chart"
                viewBox={`0 0 ${W} ${H}`}
                id="chart-vsm"
                style={(v.hasBranches || layout === 'single') && W > 1000 ? { width: W, maxWidth: 'none' } : undefined}
              >
                {v.hasBranches ? v.edges.map(e => {
                  const p1 = boxPos(e.from);
                  const p2 = boxPos(e.to);
                  const x1 = p1.x + BW;
                  const y1 = p1.y + 55;
                  const x2 = p2.x;
                  const y2 = p2.y + 55;
                  const midX = x1 + Math.max(22, (x2 - x1) / 2);
                  const fromBox = v.boxes[e.from]!;
                  const lastOpId = fromBox.opIds[fromBox.opIds.length - 1];
                  const edgeColor = e.critical ? 'var(--takt)' : 'var(--text-2)';
                  const sameLane = Math.abs(y1 - y2) < 1;
                  const quickX = sameLane ? (x1 + x2) / 2 : midX;
                  const quickY = sameLane ? y1 : (y1 + y2) / 2;
                  return (
                    <g key={`edge-${e.from}-${e.to}`} data-vsm-edge={`${e.from}-${e.to}`} data-critical={e.critical ? 'true' : 'false'}>
                      {sameLane ? (
                        <line x1={x1} x2={x2} y1={y1} y2={y2} stroke={edgeColor} strokeWidth={e.critical ? 2.4 : 1.8} strokeDasharray="6 4" />
                      ) : (
                        <path
                          d={`M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`}
                          fill="none"
                          stroke={edgeColor}
                          strokeWidth={e.critical ? 2.4 : 1.8}
                          strokeDasharray="6 4"
                        />
                      )}
                      <polygon points={`${x2},${y2} ${x2 - 6},${y2 - 4} ${x2 - 6},${y2 + 4}`} fill={edgeColor} />
                      {sim && lastOpId ? (
                        <g
                          className="svg-no-export"
                          data-vsm-quick-buf={lastOpId}
                          role="button"
                          tabIndex={0}
                          aria-label={`Insert Sim Buffer after ${fromBox.stationName ?? stName(fromBox.stationId)}`}
                          transform={`translate(${quickX}, ${quickY})`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => store.commit(p => addSimBuffer(p, { afterOperationId: lastOpId }).project)}
                          onKeyDown={ev => {
                            if (ev.key === 'Enter' || ev.key === ' ') {
                              ev.preventDefault();
                              store.commit(p => addSimBuffer(p, { afterOperationId: lastOpId }).project);
                            }
                          }}
                        >
                          <title>Insert new Simulation Buffer on this branch (baseline untouched)</title>
                          <circle r={quickR} fill="var(--panel)" stroke="var(--accent)" strokeWidth={1.5} />
                          <text y={5} textAnchor="middle" style={{ fill: 'var(--accent-text)', fontWeight: 700, fontSize: 15 }}>+</text>
                        </g>
                      ) : null}
                    </g>
                  );
                }) : null}
                {v.boxes.map((b, i) => {
                  const pos = boxPos(i);
                  const x = pos.x;
                  const y = pos.y;
                  const r = Math.floor(i / linearCols);
                  const c = i % linearCols;
                  const bufs = v.buffers.filter(q => q.afterBoxIndex === i);
                  const baseBox = sim ? vCur.boxes.find(cb => cb.stationId === b.stationId && cb.operatorId === b.operatorId) : undefined;
                  const boxSaved = baseBox ? baseBox.total - b.total : 0;
                  const lastOpId = b.opIds[b.opIds.length - 1];
                  const isWrapEdge = !v.hasBranches && i < v.boxes.length - 1 && c === linearCols - 1;
                  const nextY = rowY[r + 1] ?? (y + 180);
                  const midY = nextY - 14;
                  const connX = isWrapEdge ? x + BW + 14 : x + BW + GAP / 2;
                  const connY = isWrapEdge ? y + 86 : y + 55;
                  const outEdge = v.hasBranches ? v.edges.find(e => e.from === i) : undefined;
                  const outTargetPos = outEdge ? boxPos(outEdge.to) : undefined;
                  const bufX = outTargetPos
                    ? x + BW + Math.max(22, (outTargetPos.x - (x + BW)) / 2) - 18
                    : (isWrapEdge ? x + BW - 18 : x + BW + GAP / 2 - 18);
                  const bufYBase = outTargetPos
                    ? (y + 55 + (outTargetPos.y + 55)) / 2 - 16
                    : (y + 122);
                  const boxStroke = b.isSim
                    ? 'var(--va)'
                    : sim && boxSaved > 0.05
                      ? 'var(--va)'
                      : v.hasBranches && b.critical
                        ? 'var(--takt)'
                        : 'var(--accent)';
                  return (
                    <g key={b.id} data-vsm-box-row={v.hasBranches ? (b.lane ?? 0) : r} data-vsm-box-col={v.hasBranches ? (b.col ?? 0) : c}>
                      <rect
                        x={x} y={y} width={BW} height={110} rx={6} fill="var(--panel-2)"
                        stroke={boxStroke}
                        strokeWidth={b.isSim || (sim && boxSaved > 0.05) || (v.hasBranches && b.critical) ? 2.2 : 1.5}
                        strokeDasharray={b.isSim ? '5 3' : undefined}
                      />
                      <text x={x + 8} y={y + 20} style={{ fontWeight: 700, fill: 'var(--text)' }}>
                        {`${(b.stationName ?? stName(b.stationId)).slice(0, 17)}${b.parallel && b.parallel > 1 ? ` ×${b.parallel}` : ''}`}
                      </text>
                      <text x={x + 8} y={y + 38}>{opName(b.operatorId)}</text>
                      <text x={x + 8} y={y + 58}>CT {fmt(b.total)}{sim && boxSaved > 0.05 ? ` (−${fmt(boxSaved)})` : ''}</text>
                      <text x={x + 8} y={y + 74}>VA {fmt(b.va)}{b.maskedSec && b.maskedSec > 0.05 ? ` · // ${fmt(b.maskedSec)}` : ''}</text>
                      <text x={x + 8} y={y + 90}>{b.opIds.length} op(s){b.machine > 0 ? ` · M ${fmt(b.machine)}` : ''}</text>
                      {!v.hasBranches && i < v.boxes.length - 1 ? (
                        <>
                          {isWrapEdge ? (
                            <>
                              <path
                                d={`M ${x + BW} ${y + 55} L ${x + BW + 14} ${y + 55} L ${x + BW + 14} ${midY} L ${PAD_X - 14} ${midY} L ${PAD_X - 14} ${nextY + 55} L ${PAD_X} ${nextY + 55}`}
                                fill="none"
                                stroke="var(--text-2)"
                                strokeWidth={1.8}
                                strokeDasharray="6 4"
                              />
                              <polygon points={`${PAD_X},${nextY + 55} ${PAD_X - 6},${nextY + 51} ${PAD_X - 6},${nextY + 59}`} fill="var(--text-2)" />
                            </>
                          ) : (
                            <line x1={x + BW} x2={x + BW + GAP} y1={y + 55} y2={y + 55} stroke="var(--text-2)" strokeWidth={2} strokeDasharray="6 4" />
                          )}
                          {sim && lastOpId ? (
                            <g
                              className="svg-no-export"
                              data-vsm-quick-buf={lastOpId}
                              role="button"
                              tabIndex={0}
                              aria-label={`Insert Sim Buffer after ${b.stationName ?? stName(b.stationId)}`}
                              transform={`translate(${connX}, ${connY})`}
                              style={{ cursor: 'pointer' }}
                              onClick={() => store.commit(p => addSimBuffer(p, { afterOperationId: lastOpId }).project)}
                              onKeyDown={e => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  store.commit(p => addSimBuffer(p, { afterOperationId: lastOpId }).project);
                                }
                              }}
                            >
                              <title>Insert new Simulation Buffer between these steps (baseline untouched)</title>
                              <circle r={quickR} fill="var(--panel)" stroke="var(--accent)" strokeWidth={1.5} />
                              <text y={5} textAnchor="middle" style={{ fill: 'var(--accent-text)', fontWeight: 700, fontSize: 15 }}>+</text>
                            </g>
                          ) : null}
                        </>
                      ) : null}
                      {bufs.map((q, j) => {
                        const fill = q.overflow
                          ? 'var(--bad)'
                          : q.isSim
                            ? 'var(--accent)'
                            : q.isModified
                              ? (q.wip < q.baselineWip - 1e-6 ? 'var(--va)' : q.wip > q.baselineWip + 1e-6 ? 'var(--warn)' : 'var(--accent)')
                              : 'var(--nnva)';
                        const wipText = Math.abs(q.wip - q.baselineWip) > 0.05
                          ? `${q.baselineWip.toFixed(0)}→${q.wip.toFixed(1)}`
                          : `${q.wip.toFixed(1)} pcs`;
                        const modeTag = q.isSim ? 'Sim (new)' : q.isModified ? 'Sim (modified)' : 'Measured';
                        return (
                          <g key={q.buffer.id} transform={`translate(${bufX}, ${bufYBase + j * 60})`}>
                            <title>{`${q.buffer.name} [${modeTag}]: ${q.wip.toFixed(1)} pcs · ${fmt(q.waitSec)}${q.overflow ? ' (OVERFLOW)' : ''}`}</title>
                            <polygon
                              points="18,0 36,32 0,32"
                              fill={fill}
                              stroke={q.isSim || q.isModified ? 'var(--text)' : undefined}
                              strokeWidth={q.isSim || q.isModified ? 1.2 : undefined}
                              strokeDasharray={q.isSim ? '3 2' : undefined}
                            />
                            <text x={18} y={26} textAnchor="middle" style={{ fill: '#fff', fontWeight: 700, fontSize: 11 }}>{q.isSim ? 'S' : 'I'}</text>
                            <text x={18} y={46} textAnchor="middle" style={{ fill: 'var(--text)' }}>
                              {q.isSim ? `SIM · ${wipText}` : wipText}
                            </text>
                            <text x={18} y={59} textAnchor="middle">{fmt(q.waitSec)}</text>
                          </g>
                        );
                      })}
                    </g>
                  );
                })}
                <line x1={PAD_X} x2={W - PAD_X} y1={H - 14} y2={H - 14} stroke="var(--border-strong)" />
                <text x={PAD_X} y={H - 20}>
                  {v.hasBranches
                    ? `Lead (Crit.) ${fmt(v.leadSec)} · VA (Crit.) ${fmt(v.vaSec)} · PCE ${v.pcePct.toFixed(1)}% · Total work ${fmt(v.totalProcessSec)}`
                    : `Lead ${fmt(v.leadSec)} · VA ${fmt(v.vaSec)} · PCE ${v.pcePct.toFixed(1)}%`}
                </text>
              </svg>
            </div>
          </ChartFrame>
        ) : <Empty>No cyclic operations timed yet.</Empty>}
      </Card>
      <div style={{ height: 14 }} />
      <Card
        title={sim ? 'Buffers / WIP (Simulation edits, moves, additions & removals leave Current untouched)' : 'Buffers / WIP'}
        actions={
          <div className="row wrap" style={{ gap: 6 }}>
            {sim && hasVsmSimChanges ? (
              <button type="button" className="btn sm ghost" id="btn-vsm-reset-overrides" onClick={() => store.commit(resetSimVsm)}>
                Reset Sim VSM
              </button>
            ) : null}
            {sim ? (
              <button type="button" className="btn sm primary" id="btn-add-sim-buffer" onClick={() => store.commit(p => addSimBuffer(p).project)}>＋ Sim Buffer</button>
            ) : (
              <button type="button" className="btn sm primary" id="btn-add-buffer" onClick={() => store.commit(p => addBuffer(p).project)}>＋ Buffer</button>
            )}
          </div>
        }
        flush
      >
        {project.buffers.length || (sim && (project.kaizen.simBuffers?.length ?? 0) > 0) ? (
          <div className="tablewrap" style={{ border: 0, maxHeight: 460 }}><table className="t" id="table-buffers" data-sticky-cols="1"><caption className="visually-hidden">WIP Buffers and Little's Law queue lead times</caption><thead><tr>
            <th scope="col">Name</th><th scope="col">After operation</th><th scope="col" className="num">Min</th><th scope="col" className="num">{sim ? 'Avg (WIP)' : 'Avg'}</th><th scope="col" className="num">Max</th>
            <th scope="col" className="num">Capacity</th><th scope="col" className="num">Transfer batch</th><th scope="col">Status</th><th scope="col" />
          </tr></thead><tbody>
            {!sim ? (
              project.buffers.map(b => {
                const r = v.buffers.find(q => q.buffer.id === b.id);
                const targetWip = Math.max(1, b.maxCapacity > 0 && b.maxCapacity < b.wipAvg ? b.maxCapacity : Math.round(b.wipAvg * 0.5));
                return (
                  <tr key={b.id} data-buffer-row={b.id}>
                    <td><input type="text" value={b.name} aria-label="Buffer name" onChange={e => up(b.id, { name: e.target.value })} /></td>
                    <td>
                      <select value={b.afterOperationId ?? ''} aria-label="After operation" onChange={e => up(b.id, { afterOperationId: e.target.value || undefined })}>
                        <option value="">— not placed —</option>
                        {cyclic.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                      </select>
                    </td>
                    {(['wipMin', 'wipAvg', 'wipMax', 'maxCapacity', 'transferBatchSize'] as const).map(k => (
                      <td key={k} className="num">
                        <input type="number" min={0} style={{ width: 64 }} aria-label={k} value={b[k]}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) up(b.id, { [k]: n }); }} />
                      </td>
                    ))}
                    <td>
                      <div className="row wrap" style={{ gap: 4 }}>
                        {!r ? <span className="badge warn">not placed</span> : r.overflow ? <span className="badge bad">overflow</span> : <span className="badge good">ok</span>}
                        {(() => {
                          const ov = bufOverrides[b.id];
                          if (ov === null) return <span className="badge good mono">Brut {b.wipAvg} → Simulé 0</span>;
                          if (ov && typeof ov.wipAvg === 'number' && Math.abs(ov.wipAvg - b.wipAvg) > 1e-6) {
                            return <span className="badge good mono">Brut {b.wipAvg} → Simulé {ov.wipAvg}</span>;
                          }
                          return null;
                        })()}
                      </div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        <button type="button" className="btn sm ghost" data-buffer-pdca={b.id} title="Create PDCA action to reduce WIP" onClick={() => {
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
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              resolvedBuffers.map(entry => {
                const b = entry.buffer;
                const r = v.buffers.find(q => q.buffer.id === b.id);
                if (entry.isSimRemoved && entry.baseline) {
                  const base = entry.baseline;
                  return (
                    <tr key={base.id} data-removed-sim-buf={base.id} style={{ opacity: 0.85, background: 'var(--panel-2)' }}>
                      <td>
                        <div className="col" style={{ gap: 2 }}>
                          <span style={{ textDecoration: 'line-through', fontWeight: 600 }}>{base.name}</span>
                          <span className="badge warn" style={{ alignSelf: 'flex-start' }}>Removed in Sim</span>
                        </div>
                      </td>
                      <td><span className="small muted">{stepLabel(base.afterOperationId)}</span></td>
                      <td colSpan={5} className="small muted">Measured baseline preserved ({base.wipAvg} pcs · cap {base.maxCapacity}) — removed in Simulation only</td>
                      <td><span className="badge warn">removed</span></td>
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          <button type="button" className="btn sm" data-restore-sim-buf={base.id} aria-label={`Restore ${base.name} in Simulation`}
                            onClick={() => store.commit(p => restoreSimMeasuredBuffer(p, base.id))}>↺ Restore</button>
                          <button type="button" className="btn sm ghost" data-buffer-pdca={base.id} title="Create PDCA action to eliminate this buffer" onClick={() => {
                            store.commit(p => restoreSimMeasuredBuffer(p, base.id));
                            store.addPdcaAction({
                              title: `Eliminate buffer "${base.name}" (${base.wipAvg} → 0 pcs)`,
                              source: 'vsm',
                              mudaTagId: 'muda-inventory',
                              reductionMode: 'sec',
                              reductionValue: 0,
                              vsmEffect: { bufferId: base.id, targetWipAvg: 0 },
                              simLink: { kind: 'vsm_wip', refId: base.id, meta: `Eliminate WIP (${base.wipAvg}→0)` },
                              note: 'Eliminate intermediate queue via One-Piece Flow / line rebalance',
                            });
                          }}>+ PDCA</button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                if (entry.isSimAdded) {
                  const upSim = (patch: Partial<WipBuffer>) => store.commit(p => updateSimBuffer(p, b.id, patch), `simbuf:${b.id}:${Object.keys(patch).join()}`);
                  return (
                    <tr key={b.id} data-sim-buffer-row={b.id} style={{ background: 'var(--accent-soft)' }}>
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          <span className="badge good">Sim</span>
                          <input type="text" value={b.name} aria-label="Sim buffer name" onChange={e => upSim({ name: e.target.value })} />
                        </div>
                      </td>
                      <td>
                        <select value={b.afterOperationId ?? ''} aria-label="Sim buffer after operation" onChange={e => upSim({ afterOperationId: e.target.value || undefined })}>
                          <option value="">— not placed —</option>
                          {cyclic.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                          {(project.kaizen.simSteps ?? []).map(s => <option key={s.id} value={s.id}>[Sim] {s.name}</option>)}
                        </select>
                      </td>
                      <td className="num">
                        <input type="number" min={0} style={{ width: 64 }} aria-label="Sim buffer min" value={b.wipMin}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSim({ wipMin: n }); }} />
                      </td>
                      <td className="num">
                        <input type="number" min={0} step="0.5" style={{ width: 68 }} data-sim-buf-wip={b.id} aria-label={`Sim buffer WIP ${b.name}`} value={b.wipAvg}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSim({ wipAvg: n, wipMin: Math.min(b.wipMin, n), wipMax: Math.max(b.wipMax, n) }); }} />
                      </td>
                      <td className="num">
                        <input type="number" min={0} style={{ width: 64 }} aria-label="Sim buffer max" value={b.wipMax}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSim({ wipMax: n }); }} />
                      </td>
                      <td className="num">
                        <input type="number" min={0} style={{ width: 64 }} aria-label="Sim buffer capacity" value={b.maxCapacity}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSim({ maxCapacity: n }); }} />
                      </td>
                      <td className="num">
                        <input type="number" min={1} style={{ width: 64 }} aria-label="Sim buffer transfer batch" value={b.transferBatchSize}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 1) upSim({ transferBatchSize: n }); }} />
                      </td>
                      <td>{!r ? <span className="badge warn">not placed</span> : r.overflow ? <span className="badge bad">overflow</span> : <span className="badge good">sim {r.wip} pcs</span>}</td>
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          <button type="button" className="btn sm ghost" data-sim-buffer-pdca={b.id} title="Create PDCA action for this Sim Buffer" onClick={() => {
                            store.addPdcaAction({
                              title: `FIFO / Kanban lane "${b.name}" (${b.wipAvg} pcs after ${stepLabel(b.afterOperationId)})`,
                              source: 'vsm',
                              mudaTagId: 'muda-inventory',
                              reductionMode: 'sec',
                              reductionValue: 0,
                              vsmEffect: { bufferId: b.id, targetWipAvg: b.wipAvg },
                              simLink: { kind: 'vsm_wip', refId: b.id, meta: `Sim Buffer ${b.wipAvg} pcs` },
                              note: `Decouple flow after ${stepLabel(b.afterOperationId)} (cap ${b.maxCapacity}, batch ${b.transferBatchSize})`,
                            });
                          }}>+ PDCA</button>
                          <button type="button" className="btn sm ghost" aria-label="Delete sim buffer" onClick={() => store.commit(p => deleteSimBuffer(p, b.id))}>✕</button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                // Active measured buffer edited cleanly in Simulation (baseline untouched)
                const base = entry.baseline!;
                const targetWip = entry.effectiveWipAvg < base.wipAvg
                  ? entry.effectiveWipAvg
                  : Math.max(1, b.maxCapacity > 0 && b.maxCapacity < base.wipAvg ? b.maxCapacity : Math.round(base.wipAvg * 0.5));
                const nameChanged = b.name !== base.name;
                const afterChanged = (b.afterOperationId ?? '') !== (base.afterOperationId ?? '');
                const minChanged = Math.abs(b.wipMin - base.wipMin) > 1e-6;
                const avgChanged = Math.abs(entry.effectiveWipAvg - base.wipAvg) > 1e-6;
                const maxChanged = Math.abs(b.wipMax - base.wipMax) > 1e-6;
                const capChanged = Math.abs(b.maxCapacity - base.maxCapacity) > 1e-6;
                const batchChanged = b.transferBatchSize !== base.transferBatchSize;

                return (
                  <tr key={b.id} data-buffer-row={b.id} style={entry.isSimModified ? { background: 'var(--accent-soft)' } : undefined}>
                    <td>
                      <div className="col" style={{ gap: 2 }}>
                        <input type="text" value={b.name} aria-label="Sim measured buffer name" onChange={e => upSimMeasured(b.id, { name: e.target.value })} />
                        {nameChanged ? <span className="small muted">Meas: {base.name}</span> : null}
                      </div>
                    </td>
                    <td>
                      <div className="col" style={{ gap: 2 }}>
                        <select value={b.afterOperationId ?? ''} aria-label="Sim measured buffer after operation" onChange={e => upSimMeasured(b.id, { afterOperationId: e.target.value || undefined })}>
                          <option value="">— not placed —</option>
                          {cyclic.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
                          {(project.kaizen.simSteps ?? []).map(s => <option key={s.id} value={s.id}>[Sim] {s.name}</option>)}
                        </select>
                        {afterChanged ? <span className="small muted">Meas: {stepLabel(base.afterOperationId)}</span> : null}
                      </div>
                    </td>
                    <td className="num">
                      <div className="col" style={{ gap: 2, alignItems: 'flex-end' }}>
                        <input type="number" min={0} style={{ width: 64 }} aria-label={`Sim Min ${b.name}`} value={b.wipMin}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSimMeasured(b.id, { wipMin: n }); }} />
                        {minChanged ? <span className="small muted">Meas: {base.wipMin}</span> : null}
                      </div>
                    </td>
                    <td className="num">
                      <div className="col" style={{ gap: 2, alignItems: 'flex-end' }}>
                        <input type="number" min={0} step="0.5" style={{ width: 68 }} data-vsm-sim-wip={b.id} aria-label={`Sim WIP ${b.name}`} value={entry.effectiveWipAvg}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSimMeasured(b.id, { wipAvg: n }); }} />
                        {avgChanged ? (
                          <>
                            <span className="small muted">Meas: {base.wipAvg}</span>
                            <span className="badge good mono">Brut {base.wipAvg} → Simulé {entry.effectiveWipAvg}</span>
                          </>
                        ) : null}
                      </div>
                    </td>
                    <td className="num">
                      <div className="col" style={{ gap: 2, alignItems: 'flex-end' }}>
                        <input type="number" min={0} style={{ width: 64 }} aria-label={`Sim Max ${b.name}`} value={b.wipMax}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSimMeasured(b.id, { wipMax: n }); }} />
                        {maxChanged ? <span className="small muted">Meas: {base.wipMax}</span> : null}
                      </div>
                    </td>
                    <td className="num">
                      <div className="col" style={{ gap: 2, alignItems: 'flex-end' }}>
                        <input type="number" min={0} style={{ width: 64 }} aria-label={`Sim Capacity ${b.name}`} value={b.maxCapacity}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) upSimMeasured(b.id, { maxCapacity: n }); }} />
                        {capChanged ? <span className="small muted">Meas: {base.maxCapacity}</span> : null}
                      </div>
                    </td>
                    <td className="num">
                      <div className="col" style={{ gap: 2, alignItems: 'flex-end' }}>
                        <input type="number" min={1} style={{ width: 64 }} aria-label={`Sim Transfer batch ${b.name}`} value={b.transferBatchSize}
                          onChange={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 1) upSimMeasured(b.id, { transferBatchSize: Math.round(n) }); }} />
                        {batchChanged ? <span className="small muted">Meas: {base.transferBatchSize}</span> : null}
                      </div>
                    </td>
                    <td>{!r ? <span className="badge warn">not placed</span> : r.overflow ? <span className="badge bad">overflow</span> : entry.isSimModified ? <span className="badge good">sim {r.wip} pcs</span> : <span className="badge good">ok</span>}</td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        {entry.isSimModified ? (
                          <button type="button" className="btn sm" data-restore-sim-buf={b.id} title="Restore measured baseline in Simulation" aria-label={`Restore ${b.name}`}
                            onClick={() => store.commit(p => restoreSimMeasuredBuffer(p, b.id))}>↺</button>
                        ) : null}
                        <button type="button" className="btn sm ghost" data-buffer-pdca={b.id} title="Create PDCA action for this buffer" onClick={() => {
                          store.commit(p => setSimVsmWip(p, b.id, undefined));
                          store.addPdcaAction({
                            title: afterChanged
                              ? `Relocate / size WIP "${b.name}" (${base.wipAvg} → ${targetWip} pcs)`
                              : `Reduce WIP at "${b.name}" (${base.wipAvg} → ${targetWip} pcs)`,
                            source: 'vsm',
                            mudaTagId: 'muda-inventory',
                            reductionMode: 'sec',
                            reductionValue: 0,
                            vsmEffect: { bufferId: b.id, targetWipAvg: targetWip },
                            simLink: { kind: 'vsm_wip', refId: b.id, meta: `WIP ${base.wipAvg}→${targetWip}` },
                            note: `Kanban / FIFO lane cap <= ${targetWip} pcs (capacity ${b.maxCapacity}${afterChanged ? `, after ${stepLabel(b.afterOperationId)}` : ''})`,
                          });
                        }}>+ PDCA</button>
                        <button type="button" className="btn sm ghost" data-remove-sim-buf={b.id} title="Remove buffer in Simulation (measured untouched)" aria-label="Remove buffer in Simulation"
                          onClick={() => store.commit(p => removeSimMeasuredBuffer(p, b.id))}>✕</button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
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
                            {cyclic.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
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
        actions={project.buffers.length || (sim && (project.kaizen.simBuffers?.length ?? 0) > 0) ? (
          <div className="row wrap" style={{ gap: 6 }}>
            <button type="button" className="btn sm" id="btn-vsm-sim-half"
              onClick={() => store.commit(applySimVsmHalfWip)}>
              Apply WIP ÷ 2 (Sim)
            </button>
            <button type="button" className="btn sm" id="btn-vsm-sim-opf"
              onClick={() => store.commit(applySimVsmOnePiece)}>
              Apply One-Piece Flow (Sim)
            </button>
            {hasVsmSimChanges ? (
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
      {showDes && desVsm && conwipSweep && v.boxes.length > 0 ? (
        <>
          <div style={{ height: 14 }} />
          <Card title="CONWIP Throughput Curve &amp; Buffer Dynamics (DES Lite)" id="card-vsm-conwip-des">
            <div className="row wrap" style={{ gap: 8, marginBottom: 10 }}>
              {desVsm.buffers.map(b => (
                <span key={b.bufferId} className="badge" title={`${fr ? 'WIP moyen DES' : 'DES avg WIP'}: ${b.avgWip.toFixed(1)} pcs`}>
                  {b.name}: {fr ? 'Blocage' : 'Blocking'} {b.fullBlockingPct.toFixed(0)}% · {fr ? 'Famine' : 'Starvation'} {b.emptyStarvationPct.toFixed(0)}%
                </span>
              ))}
              {desVsm.stations.filter(s => s.kittingWaitPct > 0.5).map(s => (
                <span key={s.stationId} className="badge warn">
                  {s.label} Kitting {s.kittingWaitPct.toFixed(0)}%
                </span>
              ))}
            </div>
            {(() => {
              const pts = conwipSweep.points;
              if (!pts.length) return null;
              const W = 820; const H = 240; const m = { l: 56, r: 24, t: 20, b: 36 };
              const iw = W - m.l - m.r; const ih = H - m.t - m.b;
              const maxTh = Math.max(1, conwipSweep.asymptoticThroughputPerHour, ...pts.map(p => p.throughputPerHour)) * 1.12;
              const maxW = Math.max(2, pts[pts.length - 1]!.w);
              const xOf = (w: number) => m.l + ((w - 1) / Math.max(1, maxW - 1)) * iw;
              const yOf = (th: number) => m.t + ih - (th / maxTh) * ih;
              const poly = pts.map(p => `${xOf(p.w).toFixed(1)},${yOf(p.throughputPerHour).toFixed(1)}`).join(' ');
              const yAsym = yOf(conwipSweep.asymptoticThroughputPerHour);
              const xCrit = xOf(Math.min(maxW, conwipSweep.criticalWip));
              return (
                <ChartFrame name="conwip-curve">
                  <svg className="chart" id="chart-conwip-curve" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="CONWIP throughput curve">
                    <line className="grid" x1={m.l} x2={W - m.r} y1={yAsym} y2={yAsym} strokeDasharray="4 4" />
                    <text x={W - m.r} y={yAsym - 4} textAnchor="end" fontSize={10}>
                      Max {conwipSweep.asymptoticThroughputPerHour.toFixed(1)} pcs/h
                    </text>
                    <line className="grid" x1={xCrit} x2={xCrit} y1={m.t} y2={H - m.b} strokeDasharray="4 4" />
                    <text x={xCrit + 4} y={m.t + 12} fontSize={10}>W₀={conwipSweep.criticalWip}</text>
                    {conwipSweep.activeConwip && conwipSweep.activeConwip <= maxW ? (
                      <line x1={xOf(conwipSweep.activeConwip)} x2={xOf(conwipSweep.activeConwip)} y1={m.t} y2={H - m.b} stroke="var(--accent, #3b82f6)" strokeWidth={2} />
                    ) : null}
                    <line className="axis" x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} />
                    <line className="axis" x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} />
                    <polyline fill="none" stroke="var(--accent, #3b82f6)" strokeWidth={2.5} points={poly} />
                    {pts.map(p => (
                      <circle key={p.w} cx={xOf(p.w)} cy={yOf(p.throughputPerHour)} r={3.5} fill="var(--accent, #3b82f6)">
                        <title>{`W=${p.w} pal. → ${p.throughputPerHour.toFixed(1)} pcs/h (LT ${fmt(p.leadTimeSec)})`}</title>
                      </circle>
                    ))}
                    {pts.filter((_, idx) => idx % 2 === 0 || idx === pts.length - 1).map(p => (
                      <text key={`xl-${p.w}`} x={xOf(p.w)} y={H - 12} textAnchor="middle" fontSize={10}>W={p.w}</text>
                    ))}
                  </svg>
                </ChartFrame>
              );
            })()}
          </Card>
        </>
      ) : null}
    </div>
  );
}
