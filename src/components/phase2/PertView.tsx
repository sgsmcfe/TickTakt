import { useMemo, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, ChartFrame, Check, Empty, Kpi, Seg, pageTitle } from '../common';
import { Icon } from '../Icons';
import { checkPrecedenceViolations, computePert, effectivePredecessors, opsWithEffectivePredecessors, wouldCreateCycle } from '../../engine/pert';
import { primaryOperator, primaryStation } from '../../engine/statistics';

const WIN_SIZE = 5;

export function PertView() {
  const { project, store, ui } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const a = useAnalysis();
  const fmt = useFmt();
  const sim = project.kaizen.active;
  const [respectBuffers, setRespectBuffers] = useState<'logical' | 'buffered'>('buffered');
  const [respectContention, setRespectContention] = useState(false);
  const [pertZoom, setPertZoom] = useState<'fit' | '75' | '100'>('100');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selOps, setSelOps] = useState<string[]>([]);
  const [winOffset, setWinOffset] = useState<Record<string, number>>({});
  const [dragLink, setDragLink] = useState<{ fromId: string; x: number; y: number; hoverId?: string } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const effOps = useMemo(() => opsWithEffectivePredecessors(project, sim), [project, sim]);
  const pertCur = useMemo(
    () => computePert(project, a, { future: false, respectBuffers: respectBuffers === 'buffered', respectOperatorContention: respectContention }),
    [project, a, respectBuffers, respectContention],
  );
  const pert = useMemo(
    () => (sim ? computePert(project, a, { future: true, respectBuffers: respectBuffers === 'buffered', respectOperatorContention: respectContention }) : pertCur),
    [project, a, sim, respectBuffers, respectContention, pertCur],
  );
  const hasSimPredecessors = Object.keys(project.kaizen.simPredecessors ?? {}).length > 0;

  // Check current Yamazumi operator assignment for precedence violations
  const violations = useMemo(() => {
    const activeSc = sim && project.kaizen.activeScenarioId
      ? (project.kaizen.scenarios ?? []).find(s => s.id === project.kaizen.activeScenarioId)
      : undefined;
    const movesMap = sim ? (activeSc ? activeSc.moves : project.kaizen.moves) : undefined;
    const barRank: Record<string, number> = {};
    if (activeSc) {
      for (let i = 1; i <= activeSc.operatorCount; i++) barRank[`sc-op-${i}`] = i - 1;
    } else {
      project.operators.forEach((o, i) => { barRank[o.id] = i; });
    }
    const opToBar: Record<string, string> = {};
    for (const op of project.operations) {
      if (op.scope !== 'cyclic') continue;
      const bar = movesMap?.[op.id] || primaryOperator(project, op) || '';
      if (bar) opToBar[op.id] = bar;
    }
    const barLabel = (k: string) => (k.startsWith('sc-op-') ? `Operator ${k.slice(6)}` : project.operators.find(o => o.id === k)?.name ?? k);
    return checkPrecedenceViolations(project, opToBar, barRank, barLabel, sim);
  }, [project, sim]);

  const togglePredecessor = (opId: string, predId: string) => {
    store.commit(p => {
      if (p.kaizen.active) {
        const op = p.operations.find(o => o.id === opId);
        if (!op) return p;
        const eff = opsWithEffectivePredecessors(p, true);
        const cur = effectivePredecessors(p, op, true);
        let next: string[];
        if (cur.includes(predId)) {
          next = cur.filter(x => x !== predId);
        } else {
          if (wouldCreateCycle(eff, predId, opId)) return p;
          next = [...cur, predId];
        }
        const simPredecessors = { ...(p.kaizen.simPredecessors ?? {}), [opId]: next };
        return { ...p, kaizen: { ...p.kaizen, simPredecessors } };
      }
      return {
        ...p,
        operations: p.operations.map(o => {
          if (o.id !== opId) return o;
          const cur = o.predecessorIds ?? [];
          if (cur.includes(predId)) {
            const next = cur.filter(x => x !== predId);
            return { ...o, predecessorIds: next.length ? next : undefined };
          }
          if (wouldCreateCycle(p.operations, predId, opId)) return o;
          return { ...o, predecessorIds: [...cur, predId] };
        }),
      };
    });
  };

  const addLink = (fromId: string, toId: string) => {
    if (fromId === toId) return;
    const target = effOps.find(o => o.id === toId);
    if (!target || (target.predecessorIds ?? []).includes(fromId)) return;
    if (wouldCreateCycle(effOps, fromId, toId)) {
      store.toast('Cannot add link: would create a circular dependency.');
      return;
    }
    togglePredecessor(toId, fromId);
  };

  const autoChainFromSequence = () => {
    store.commit(p => {
      const cyc = [...p.operations].filter(o => o.scope === 'cyclic').sort((x, y) => x.sequenceOrder - y.sequenceOrder);
      const predMap = new Map<string, string[]>();
      for (let i = 1; i < cyc.length; i++) predMap.set(cyc[i]!.id, [cyc[i - 1]!.id]);
      if (p.kaizen.active) {
        const simPredecessors: Record<string, string[]> = {};
        for (const o of cyc) simPredecessors[o.id] = predMap.get(o.id) ?? [];
        return { ...p, kaizen: { ...p.kaizen, simPredecessors } };
      }
      return {
        ...p,
        operations: p.operations.map(o => (o.scope === 'cyclic' ? { ...o, predecessorIds: predMap.get(o.id) } : o)),
      };
    });
  };

  const clearAllLinks = () => {
    store.commit(p => {
      if (p.kaizen.active) {
        const simPredecessors: Record<string, string[]> = {};
        for (const o of p.operations) if (o.scope === 'cyclic') simPredecessors[o.id] = [];
        return { ...p, kaizen: { ...p.kaizen, simPredecessors } };
      }
      return {
        ...p,
        operations: p.operations.map(o => (o.predecessorIds ? { ...o, predecessorIds: undefined } : o)),
      };
    });
  };

  const resetSimPert = () => {
    store.commit(p => {
      const { simPredecessors: _removed, ...restKaizen } = p.kaizen;
      return { ...p, kaizen: restKaizen };
    });
  };

  // Layout nodes into layered columns by `level`
  const NODE_W = 204;
  const NODE_H = 74;
  const COL_GAP = 74;
  const ROW_GAP = 22;
  const PAD = 24;

  const pos = useMemo(() => {
    const byLevel = new Map<number, typeof pert.nodes>();
    for (const n of pert.nodes) {
      const list = byLevel.get(n.level) ?? [];
      list.push(n);
      byLevel.set(n.level, list);
    }
    const coords = new Map<string, { x: number; y: number }>();
    let maxRows = 1;
    for (const [lvl, list] of byLevel.entries()) {
      maxRows = Math.max(maxRows, list.length);
      list.forEach((n, row) => {
        coords.set(n.op.id, { x: PAD + lvl * (NODE_W + COL_GAP), y: PAD + row * (NODE_H + ROW_GAP) });
      });
    }
    const W = Math.max(680, PAD * 2 + (pert.maxLevel + 1) * NODE_W + pert.maxLevel * COL_GAP);
    const H = Math.max(260, PAD * 2 + maxRows * NODE_H + (maxRows - 1) * ROW_GAP);
    return { coords, W, H };
  }, [pert]);

  const cyclicOps = useMemo(
    () => [...project.operations].filter(o => o.scope === 'cyclic').sort((x, y) => x.sequenceOrder - y.sequenceOrder),
    [project.operations],
  );
  const rankByOpId = useMemo(() => {
    const map = new Map<string, number>();
    cyclicOps.forEach((o, i) => map.set(o.id, i + 1));
    return map;
  }, [cyclicOps]);

  const stName = (opId: string) => {
    const op = project.operations.find(o => o.id === opId);
    const sid = op ? primaryStation(project, op) : undefined;
    return sid ? project.stations.find(s => s.id === sid)?.code ?? '' : '';
  };

  const toSvgPt = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return { x: 0, y: 0 };
    return { x: ((clientX - r.left) / r.width) * pos.W, y: ((clientY - r.top) / r.height) * pos.H };
  };

  const hitNodeId = (x: number, y: number): string | undefined => {
    for (const [id, c] of pos.coords.entries()) {
      if (x >= c.x && x <= c.x + NODE_W && y >= c.y && y <= c.y + NODE_H) return id;
    }
    return undefined;
  };

  const cpDelta = pertCur.projectDurationSec - pert.projectDurationSec;

  return (
    <div id="view-pert">
      {pageTitle(
        `PERT & Precedence Network${sim ? ' (Simulation)' : ''}`,
        sim
          ? 'Simulation active — edit precedence links without altering your measured baseline'
          : 'Drag from a node connector (●) to link A → B, click an arrow to delete it, or edit predecessors in the numbered table below',
        'pert',
      )}

      <div className="kpis">
        <Kpi
          id="kpi-pert-cp"
          label={sim ? 'Critical path (Simulation)' : 'Critical path duration'}
          value={fmt(pert.projectDurationSec)}
          tone="bad"
          sub={
            sim && Math.abs(cpDelta) > 0.05
              ? `${pert.criticalPathIds.length} critical op(s) · Measured ${fmt(pertCur.projectDurationSec)} (${cpDelta > 0 ? '−' : '+'}${fmt(Math.abs(cpDelta))})`
              : `${pert.criticalPathIds.length} critical op(s)`
          }
        />
        <Kpi label="Precedence links" value={pert.edges.length} sub={`${pert.nodes.length} cyclic operations`} />
        <Kpi label="Buffer-decoupled links" value={pert.decoupledEdgeCount} tone={pert.decoupledEdgeCount > 0 ? 'good' : undefined} sub="WIP buffer lifts SWCT block" />
        <Kpi
          id="kpi-pert-violations"
          label="Yamazumi violations"
          value={violations.length}
          tone={violations.length > 0 ? 'bad' : 'good'}
          sub={violations.length > 0 ? 'B assigned before A' : 'Precedence respected'}
        />
      </div>

      {violations.length > 0 ? (
        <div className="card" style={{ borderColor: 'var(--muda)', background: 'var(--muda-soft)', marginBottom: 14 }} id="pert-violations-alert">
          <div className="body" style={{ padding: '10px 14px' }}>
            <b className="row" style={{ color: 'var(--muda-ink)', gap: 5 }}><Icon name="alert" size={14} /> Precedence Violation(s) in current Yamazumi assignment:</b>
            <ul style={{ margin: '6px 0 0 18px', fontSize: 12 }}>
              {violations.map((v, i) => (
                <li key={i}>
                  <b>{v.toName}</b> ({v.toBar}) cannot run before <b>{v.fromName}</b> ({v.fromBar}) — move {v.toName} downstream or add a WIP buffer between them.
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <Card
        title={`PERT / CPM Network (${respectBuffers === 'buffered' ? 'WIP buffers decouple blocking' : 'Strict 1-piece logical flow'})`}
        actions={
          <div className="row wrap">
            <Seg
              label="Buffer mode"
              value={respectBuffers}
              onChange={setRespectBuffers}
              options={[
                { v: 'logical', l: 'Logical (1-piece)' },
                { v: 'buffered', l: 'Buffered (lift WIP block)' },
              ]}
            />
            <Check
              id="chk-pert-rcpsp"
              checked={respectContention}
              onChange={setRespectContention}
              label={lang === 'fr' ? 'Contention opérateur (RCPSP)' : 'Operator contention (RCPSP)'}
            />
            <Seg
              label="Zoom"
              value={pertZoom}
              onChange={setPertZoom}
              options={[
                { v: 'fit', l: 'Fit' },
                { v: '75', l: '75%' },
                { v: '100', l: '100%' },
              ]}
            />
            <button type="button" className="btn sm" id="btn-pert-autochain" onClick={autoChainFromSequence}><Icon name="link" size={13} /> Auto-chain sequence</button>
            <button type="button" className="btn sm" id="btn-pert-clear" onClick={clearAllLinks}>Clear links</button>
            {sim && hasSimPredecessors ? (
              <button type="button" className="btn sm ghost" id="btn-pert-reset-sim" onClick={resetSimPert} title="Restore measured PERT links in Simulation">
                ↺ Reset Sim PERT
              </button>
            ) : null}
            {pert.criticalPathIds.length ? (
              <button
                type="button"
                className="btn sm"
                id="btn-pert-pdca"
                onClick={() => store.addPdcaAction({
                  title: `Reduce PERT critical path (${fmt(pert.projectDurationSec)})`,
                  source: 'pert',
                  operationIds: pert.criticalPathIds,
                  reductionMode: 'pct',
                  reductionValue: 15,
                  simLink: { kind: 'op_reduction', meta: `Critical Path -15% (${pert.criticalPathIds.length} ops)` },
                })}
              >
                + PDCA critical path
              </button>
            ) : null}
          </div>
        }
      >
        {pert.nodes.length ? (
          <ChartFrame name="pert-network">
            <div style={{ overflowX: 'auto', width: '100%' }}>
              <svg
                ref={svgRef}
                className="chart"
                id="chart-pert"
                viewBox={`0 0 ${pos.W} ${pos.H}`}
                style={{
                  width: pertZoom === 'fit' ? '100%' : pertZoom === '75' ? Math.max(Math.round(pos.W * 0.75), 540) : Math.max(pos.W, 720),
                  height: pertZoom === 'fit' ? 'auto' : pertZoom === '75' ? Math.round(pos.H * 0.75) : pos.H,
                  maxWidth: pertZoom === 'fit' ? '100%' : 'none',
                  display: 'block',
                  userSelect: dragLink ? 'none' : undefined,
                }}
                onPointerMove={e => {
                  if (!dragLink) return;
                  const pt = toSvgPt(e.clientX, e.clientY);
                  const hid = hitNodeId(pt.x, pt.y);
                  setDragLink(cur => (cur ? { ...cur, x: pt.x, y: pt.y, hoverId: hid && hid !== cur.fromId ? hid : undefined } : null));
                }}
                onPointerUp={e => {
                  if (!dragLink) return;
                  const pt = toSvgPt(e.clientX, e.clientY);
                  const hid = hitNodeId(pt.x, pt.y);
                  if (hid && hid !== dragLink.fromId) addLink(dragLink.fromId, hid);
                  setDragLink(null);
                }}
                onPointerLeave={() => { if (dragLink) setDragLink(null); }}
              >
                <defs>
                  <marker id="pert-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0,1 L10,5 L0,9 z" fill="var(--text-3)" />
                  </marker>
                  <marker id="pert-arr-crit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0,1 L10,5 L0,9 z" fill="var(--muda)" />
                  </marker>
                  <marker id="pert-arr-buf" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M0,1 L10,5 L0,9 z" fill="var(--machine)" />
                  </marker>
                </defs>

                {/* Edges */}
                {pert.edges.map((e, i) => {
                  const aP = pos.coords.get(e.from);
                  const bP = pos.coords.get(e.to);
                  if (!aP || !bP) return null;
                  const x1 = aP.x + NODE_W;
                  const y1 = aP.y + NODE_H / 2;
                  const x2 = bP.x;
                  const y2 = bP.y + NODE_H / 2;
                  const dx = Math.max(24, (x2 - x1) * 0.45);
                  const d = `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
                  const isBuf = !!e.decoupledByBuffer;
                  const stroke = isBuf ? 'var(--machine)' : e.critical ? 'var(--muda)' : 'var(--text-3)';
                  const marker = isBuf ? 'url(#pert-arr-buf)' : e.critical ? 'url(#pert-arr-crit)' : 'url(#pert-arr)';
                  const fromName = project.operations.find(o => o.id === e.from)?.name ?? e.from;
                  const toName = project.operations.find(o => o.id === e.to)?.name ?? e.to;
                  return (
                    <g key={`${e.from}-${e.to}-${i}`} style={{ cursor: 'pointer' }} onClick={() => togglePredecessor(e.to, e.from)}>
                      <path d={d} fill="none" stroke="transparent" strokeWidth={12}>
                        <title>{`Click to remove link: ${fromName} → ${toName}`}</title>
                      </path>
                      <path
                        d={d}
                        fill="none"
                        stroke={stroke}
                        strokeWidth={e.critical ? 2.5 : 1.5}
                        strokeDasharray={isBuf ? '5 4' : undefined}
                        markerEnd={marker}
                        style={{ pointerEvents: 'none' }}
                      />
                      {isBuf ? (
                        <g transform={`translate(${(x1 + x2) / 2}, ${(y1 + y2) / 2 - 6})`} style={{ pointerEvents: 'none' }}>
                          <rect x={-26} y={-9} width={52} height={16} rx={3} fill="var(--panel)" stroke="var(--machine)" strokeWidth={1} />
                          <text textAnchor="middle" y={3} fontSize={9} fill="var(--machine)" fontWeight={700}>WIP Buf</text>
                        </g>
                      ) : null}
                    </g>
                  );
                })}

                {/* Active drag preview line */}
                {dragLink ? (() => {
                  const sp = pos.coords.get(dragLink.fromId);
                  if (!sp) return null;
                  const sx = sp.x + NODE_W;
                  const sy = sp.y + NODE_H / 2;
                  const bad = !!(dragLink.hoverId && wouldCreateCycle(effOps, dragLink.fromId, dragLink.hoverId));
                  return (
                    <line
                      id="pert-drag-line"
                      x1={sx}
                      y1={sy}
                      x2={dragLink.x}
                      y2={dragLink.y}
                      stroke={bad ? 'var(--bad)' : 'var(--accent)'}
                      strokeWidth={2.5}
                      strokeDasharray="6 3"
                      style={{ pointerEvents: 'none' }}
                    />
                  );
                })() : null}

                {/* Nodes */}
                {pert.nodes.map(n => {
                  const p = pos.coords.get(n.op.id);
                  if (!p) return null;
                  const sel = selectedId === n.op.id;
                  const isHoverTarget = dragLink?.hoverId === n.op.id;
                  const isInvalid = isHoverTarget && wouldCreateCycle(effOps, dragLink!.fromId, n.op.id);
                  const border = isInvalid ? 'var(--bad)' : isHoverTarget ? 'var(--accent)' : n.critical ? 'var(--muda)' : sel ? 'var(--accent)' : 'var(--border-strong)';
                  const rank = rankByOpId.get(n.op.id);
                  const headText = `${rank ? `#${rank} ` : ''}${n.op.name}`;
                  return (
                    <g
                      key={n.op.id}
                      data-pert-node={n.op.id}
                      transform={`translate(${p.x},${p.y})`}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedId(sel ? null : n.op.id)}
                    >
                      <rect
                        width={NODE_W}
                        height={NODE_H}
                        rx={8}
                        fill="var(--panel)"
                        stroke={border}
                        strokeWidth={n.critical || sel || isHoverTarget ? 2.4 : 1.2}
                      />
                      <rect
                        width={NODE_W}
                        height={22}
                        rx={7}
                        fill={n.critical ? 'color-mix(in srgb, var(--muda) 16%, var(--panel-2))' : 'var(--panel-2)'}
                      />
                      <text x={7} y={14} fontSize={10.5} fontWeight={700} fill="var(--text)">
                        {headText.slice(0, 12)}{headText.length > 12 ? '…' : ''}
                      </text>
                      <text x={NODE_W - 6} y={14} textAnchor="end" fontSize={10} fontWeight={700} fill={n.critical ? 'var(--muda)' : 'var(--accent)'}>
                        {fmt(n.durationSec)}
                      </text>
                      <line x1={0} y1={22} x2={NODE_W} y2={22} stroke="var(--border)" />
                      <text x={7} y={37} fontSize={9.5} fill="var(--text-2)">ES: {fmt(n.es)}</text>
                      <text x={NODE_W - 6} y={37} textAnchor="end" fontSize={9.5} fill="var(--text-2)">EF: {fmt(n.ef)}</text>
                      <text x={7} y={51} fontSize={9.5} fill="var(--text-3)">LS: {fmt(n.ls)}</text>
                      <text x={NODE_W - 6} y={51} textAnchor="end" fontSize={9.5} fill="var(--text-3)">LF: {fmt(n.lf)}</text>
                      <text x={7} y={66} fontSize={9.5} fontWeight={700} fill={n.critical ? 'var(--muda)' : 'var(--va)'}>
                        {n.critical ? 'CRITICAL (0s)' : `Slack ${fmt(n.slack)}`}
                      </text>
                      <text x={NODE_W - 6} y={66} textAnchor="end" fontSize={9} fill="var(--text-3)">
                        {stName(n.op.id)}{n.sharedStation ? ' ⇄' : ''}
                      </text>
                      {/* Right-side connector handle for mouse linking */}
                      <circle
                        cx={NODE_W}
                        cy={NODE_H / 2}
                        r={6}
                        className="pert-port-out"
                        data-pert-port={n.op.id}
                        fill="var(--accent)"
                        stroke="var(--panel)"
                        strokeWidth={1.8}
                        style={{ cursor: 'crosshair' }}
                        onPointerDown={e => {
                          e.stopPropagation();
                          const pt = toSvgPt(e.clientX, e.clientY);
                          setDragLink({ fromId: n.op.id, x: pt.x, y: pt.y });
                          try { svgRef.current?.setPointerCapture?.(e.pointerId); } catch { /* synthetic */ }
                        }}
                      >
                        <title>{`Drag to another operation to link ${headText} → Target`}</title>
                      </circle>
                    </g>
                  );
                })}
              </svg>
            </div>
          </ChartFrame>
        ) : (
          <Empty>Add cyclic operations to build the PERT network.</Empty>
        )}
      </Card>

      <div style={{ height: 14 }} />

      <Card title="Precedence Constraints Editor (B cannot start before A finishes)" flush actions={selOps.length > 0 ? (
        <button type="button" className="btn sm primary" id="btn-pert-combined-pdca"
          onClick={() => {
            store.addPdcaAction({
              title: `Combined PERT optimization (${selOps.length} ops)`,
              source: 'pert',
              operationIds: selOps,
              reductionMode: 'pct',
              reductionValue: 15,
              simLink: { kind: 'op_reduction', meta: `-15% PERT (${selOps.length} ops)` },
            });
            setSelOps([]);
          }}>✅ + Combined PDCA ({selOps.length} ops)</button>
      ) : undefined}>
        <div className="tablewrap" style={{ border: 0 }}>
          <table className="t" id="table-pert">
            <caption className="visually-hidden">PERT network schedule, predecessors, early/late times, and slack</caption>
            <thead>
              <tr>
                <th scope="col" style={{ width: 30 }}>
                  <label className="check" title="Select all PERT nodes">
                    <input type="checkbox" aria-label="Select all PERT operations"
                      checked={pert.nodes.length > 0 && pert.nodes.every(x => selOps.includes(x.op.id))}
                      onChange={e => setSelOps(e.target.checked ? pert.nodes.map(x => x.op.id) : [])} />
                  </label>
                </th>
                <th scope="col" style={{ width: 40 }}>#</th>
                <th scope="col" style={{ width: 185, maxWidth: 195 }}>Operation (B)</th>
                <th scope="col" className="num">Duration</th>
                <th scope="col" style={{ whiteSpace: 'nowrap' }}>Predecessors (A → B)</th>
                <th scope="col" className="num">ES / EF</th>
                <th scope="col" className="num">LS / LF</th>
                <th scope="col" className="num">Slack</th>
                <th scope="col">Status</th>
                <th scope="col" />
              </tr>
            </thead>
            <tbody>
              {pert.nodes.map(n => {
                const preds = n.predecessorIds;
                const curDur = pertCur.nodeMap[n.op.id]?.durationSec ?? n.durationSec;
                const hasDurDelta = sim && Math.abs(curDur - n.durationSec) > 0.05;
                const bufEdges = pert.edges.filter(e => e.to === n.op.id && e.decoupledByBuffer);
                const checked = selOps.includes(n.op.id);
                const candidates = cyclicOps.filter(c => c.id !== n.op.id);
                const selfIdx = cyclicOps.findIndex(c => c.id === n.op.id);
                const baseStart = Math.max(0, Math.min(Math.max(0, candidates.length - WIN_SIZE), selfIdx - Math.floor(WIN_SIZE / 2)));
                const offset = winOffset[n.op.id] ?? 0;
                const wStart = Math.max(0, Math.min(Math.max(0, candidates.length - WIN_SIZE), baseStart + offset));
                const wEnd = Math.min(candidates.length, wStart + WIN_SIZE);
                const windowOps = candidates.slice(wStart, wEnd);
                const windowIds = new Set(windowOps.map(c => c.id));
                const pinnedActive = candidates.filter(c => preds.includes(c.id) && !windowIds.has(c.id));
                const rowRank = rankByOpId.get(n.op.id);

                const renderChip = (c: typeof cyclicOps[number]) => {
                  const active = preds.includes(c.id);
                  const blocked = !active && wouldCreateCycle(effOps, c.id, n.op.id);
                  const cRank = rankByOpId.get(c.id);
                  const baseLabel = `${cRank ? `#${cRank} ` : ''}${c.code ? `${c.code} — ` : ''}${c.name}`;
                  const tip = blocked
                    ? `Circular dependency blocked · ${baseLabel}`
                    : `${baseLabel}${c.kaizenNote.trim() ? ` · ${c.kaizenNote.trim()}` : ''}`;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={blocked}
                      className={`chip ${active ? 'on' : ''}`}
                      data-pert-pred={`${n.op.id}:${c.id}`}
                      data-tip={tip}
                      onClick={() => togglePredecessor(n.op.id, c.id)}
                      style={{ fontSize: 11, padding: '2px 7px', opacity: blocked ? 0.35 : 1 }}
                    >
                      {cRank ? `#${cRank} ` : ''}{c.code || c.name.slice(0, 12)}
                    </button>
                  );
                };

                return (
                  <tr key={n.op.id} style={selectedId === n.op.id ? { background: 'var(--accent-soft)' } : undefined}>
                    <td>
                      <label className="check">
                        <input type="checkbox" aria-label={`Select ${n.op.name}`} checked={checked}
                          onChange={e => setSelOps(cur => (e.target.checked ? [...new Set([...cur, n.op.id])] : cur.filter(x => x !== n.op.id)))} />
                      </label>
                    </td>
                    <td><span className="badge mono">#{rowRank ?? '—'}</span></td>
                    <td style={{ maxWidth: 240 }}>
                      <div className="row" style={{ gap: 4 }}>
                        <b title={n.op.name} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.op.name}</b>
                        {n.sharedStation ? <span className="badge" title="Shared Baton Zone station">⇄ Shared</span> : null}
                        {sim && n.durationSec <= 1e-6 && curDur > 0 ? <span className="badge good">Eliminated</span> : null}
                      </div>
                    </td>
                    <td className="num">
                      {hasDurDelta ? (
                        <span>
                          <span className="faint" style={{ textDecoration: 'line-through', marginRight: 4 }}>{fmt(curDur)}</span>
                          <b>{fmt(n.durationSec)}</b>
                        </span>
                      ) : fmt(n.durationSec)}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div className="row" style={{ gap: 4, alignItems: 'center', flexWrap: 'nowrap' }}>
                        {pinnedActive.map(renderChip)}
                        {candidates.length > WIN_SIZE ? (
                          <button
                            type="button"
                            className="btn sm ghost"
                            disabled={wStart <= 0}
                            aria-label={`Previous predecessor options for ${n.op.name}`}
                            onClick={() => setWinOffset(cur => ({ ...cur, [n.op.id]: (cur[n.op.id] ?? 0) - Math.max(1, WIN_SIZE - 1) }))}
                          >◀</button>
                        ) : null}
                        {windowOps.map(renderChip)}
                        {candidates.length > WIN_SIZE ? (
                          <button
                            type="button"
                            className="btn sm ghost"
                            disabled={wEnd >= candidates.length}
                            aria-label={`Next predecessor options for ${n.op.name}`}
                            onClick={() => setWinOffset(cur => ({ ...cur, [n.op.id]: (cur[n.op.id] ?? 0) + Math.max(1, WIN_SIZE - 1) }))}
                          >▶</button>
                        ) : null}
                        {candidates.length > 0 ? (
                          <>
                            <input
                              type="text"
                              list={`pert-pred-dl-${n.op.id}`}
                              aria-label={`Search predecessor for ${n.op.name}`}
                              placeholder="+ Pred…"
                              style={{ width: 92, fontSize: 11, padding: '2px 5px' }}
                              onChange={e => {
                                const val = e.target.value.trim();
                                const match = candidates.find(c => {
                                  const st = project.stations.find(s => s.id === c.defaultStationId);
                                  const lbl = `${c.code || ''} · ${st?.code || ''} · ${c.name}`;
                                  return lbl === val || c.code === val || c.name === val;
                                });
                                if (match && !preds.includes(match.id) && !wouldCreateCycle(effOps, match.id, n.op.id)) {
                                  togglePredecessor(n.op.id, match.id);
                                  e.target.value = '';
                                }
                              }}
                            />
                            <datalist id={`pert-pred-dl-${n.op.id}`}>
                              {candidates
                                .filter(c => !preds.includes(c.id) && !wouldCreateCycle(effOps, c.id, n.op.id))
                                .map(c => {
                                  const st = project.stations.find(s => s.id === c.defaultStationId);
                                  return <option key={c.id} value={`${c.code || ''} · ${st?.code || ''} · ${c.name}`} />;
                                })}
                            </datalist>
                          </>
                        ) : null}
                        <select
                          aria-label={`Link predecessor to ${n.op.name}`}
                          value=""
                          onChange={e => {
                            if (e.target.value) togglePredecessor(n.op.id, e.target.value);
                          }}
                          style={{ fontSize: 11, padding: '2px 4px', maxWidth: 118 }}
                        >
                          <option value="">+ Link pred…</option>
                          {candidates
                            .filter(c => !preds.includes(c.id) && !wouldCreateCycle(effOps, c.id, n.op.id))
                            .map(c => (
                              <option key={c.id} value={c.id}>
                                {c.code ? `${c.code} · ` : ''}{c.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </td>
                    <td className="num small">{fmt(n.es)} / {fmt(n.ef)}</td>
                    <td className="num small">{fmt(n.ls)} / {fmt(n.lf)}</td>
                    <td className="num"><b>{fmt(n.slack)}</b></td>
                    <td>
                      {n.critical ? <span className="badge bad">Critical</span> : <span className="badge good">Float</span>}
                      {bufEdges.length ? (
                        <span className="badge machine" style={{ marginLeft: 4 }} title={`Decoupled by WIP buffer: ${bufEdges.map(e => e.decoupledByBuffer?.name).join(', ')}`}>
                          <Icon name="box" size={11} /> Buffered
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        {(a.ops[n.op.id]?.obsCount ?? 0) > 0 ? (
                          <button type="button" className="btn sm ghost" data-pert-clips={n.op.id} title="Watch recorded takes"
                            onClick={() => store.openOpClips(n.op.id, { filter: 'lrt' })}>▶</button>
                        ) : null}
                        <button
                          type="button"
                          className="btn sm ghost"
                          onClick={() => store.addPdcaAction({
                            title: `Shorten critical task "${n.op.name}"`,
                            source: 'pert',
                            operationIds: [n.op.id],
                            reductionMode: 'pct',
                            reductionValue: 15,
                          })}
                        >
                          + PDCA
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
