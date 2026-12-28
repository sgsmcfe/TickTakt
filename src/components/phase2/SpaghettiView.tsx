import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis } from './shared';
import { Card, Check, Kpi, Legend, Seg, pageTitle } from '../common';
import { Icon } from '../Icons';
import { CELL_PX, LayoutCanvas } from '../shared/LayoutCanvas';
import { computeSpaghetti, type RouteMode } from '../../engine/spaghetti';
import { deleteSimBlock, resetSimLayout, upsertSimBlock } from '../../state/actions';
import { tr } from '../../utils/i18n';
import type { AccessSide } from '../../types/domain';

export function SpaghettiView() {
  const { project, ui, store } = useStudy();
  const a = useAnalysis();
  const L = project.layout;
  const sim = project.kaizen.active;
  const lang = ui.prefs.lang ?? 'en';
  const p1Label = tr(lang, 'pillar.mesure');
  const [route, setRoute] = useState<RouteMode>('astar');
  const [flowMode, setFlowMode] = useState<'classic' | 'aggregated'>('aggregated');
  const [off, setOff] = useState(true);
  const [ops, setOps] = useState<string[]>([]);
  const [selBlockId, setSelBlockId] = useState<string | null>(null);

  const opMeta = (id: string) => {
    const opr = project.operators.find(o => o.id === id);
    if (opr) return { name: opr.name, color: opr.color };
    const vb = project.kaizen.virtualBars.find(v => v.id === id);
    if (vb) return { name: vb.name, color: '#1746a2' };
    if (id.startsWith('sc-op-')) return { name: `Operator ${id.slice(6)}`, color: '#1746a2' };
    return { name: id, color: '#64748b' };
  };

  const validOps = useMemo(() => {
    const allowed = new Set([...project.operators.map(o => o.id), ...(sim ? project.kaizen.virtualBars.map(v => v.id) : [])]);
    return ops.filter(id => allowed.has(id) || (sim && id.startsWith('sc-op-')));
  }, [ops, project.operators, project.kaizen.virtualBars, sim]);

  const curRes = useMemo(
    () => computeSpaghetti(project, { route, includeOffCycle: off, operatorIds: validOps.length ? validOps : undefined, future: false }, a),
    [project, route, off, validOps, a],
  );
  const res = useMemo(
    () => (sim ? computeSpaghetti(project, { route, includeOffCycle: off, operatorIds: validOps.length ? validOps : undefined, future: true }, a) : curRes),
    [project, route, off, validOps, a, sim, curRes],
  );

  const unit = L.unitSystem === 'metric_25cm' ? 'm' : 'ft';
  const conv = (m: number) => (L.unitSystem === 'metric_25cm' ? m : m / 0.3048);
  const opColor = (id: string) => opMeta(id).color;
  const pts = (p: { x: number; y: number }[], j = 0) => p.map(q => `${(q.x + 0.5) * CELL_PX + j},${(q.y + 0.5) * CELL_PX + j}`).join(' ');
  const maxCount = Math.max(1, ...res.flows.map(f => f.count));

  const deltaPerPiece = curRes.totalPerPiece - res.totalPerPiece;
  const hasSimDelta = sim && Math.abs(deltaPerPiece) > 0.05;
  const hasLayoutSim = project.kaizen.layoutBlocks !== undefined;
  const activeBlocks = sim && hasLayoutSim ? project.kaizen.layoutBlocks! : L.blocks;
  const selBlock = sim && selBlockId ? activeBlocks.find(b => b.id === selBlockId) : undefined;
  const opChipIds = useMemo(() => {
    const base = project.operators.map(o => o.id);
    if (!sim) return base;
    const extras = Object.keys(res.byOperator).filter(id => !base.includes(id) && (project.kaizen.virtualBars.some(v => v.id === id) || id.startsWith('sc-op-')));
    return [...base, ...extras];
  }, [project.operators, project.kaizen.virtualBars, res.byOperator, sim]);

  const overlay = (
    <g>
      {flowMode === 'aggregated'
        ? res.flows.map((f, i) => (
          <polyline
            key={i}
            points={pts(f.points)}
            fill="none"
            stroke={f.kind === 'offcycle' ? 'var(--offcycle)' : f.blocked ? 'var(--bad)' : 'var(--accent)'}
            strokeOpacity={0.75}
            strokeWidth={1.5 + (f.count / maxCount) * 7}
            strokeDasharray={f.kind === 'offcycle' ? '6 4' : undefined}
            markerEnd="url(#arrow)"
            strokeLinejoin="round"
          >
            <title>{`${res.nodeLabels[f.from] ?? f.from} → ${res.nodeLabels[f.to] ?? f.to}: ${f.count} trip(s), ${conv(f.meters / Math.max(1, f.count)).toFixed(1)} ${unit} each`}</title>
          </polyline>
        ))
        : res.trips.map((t, i) => (
          <polyline
            key={i}
            points={pts(t.points, ((i % 7) - 3) * 0.8)}
            fill="none"
            stroke={t.kind === 'offcycle' ? 'var(--offcycle)' : opColor(t.operatorId)}
            strokeOpacity={0.45}
            strokeWidth={1.3}
            strokeDasharray={t.kind === 'offcycle' ? '5 4' : undefined}
          />
        ))}
    </g>
  );

  const opsForCorridor = (nodeA: string, nodeB: string) => {
    const cleanId = (n: string) => n.replace(/^(station:|location:)/, '');
    const idA = cleanId(nodeA);
    const idB = cleanId(nodeB);
    return project.operations
      .filter(o => o.defaultStationId === idA || o.defaultLocationId === idA || o.defaultStationId === idB || o.defaultLocationId === idB || o.frequencyConfig?.originStationId === idA || o.frequencyConfig?.originStationId === idB)
      .map(o => o.id);
  };

  return (
    <div id="view-spaghetti">
      {pageTitle(
        `Spaghetti Diagram${sim ? ' (Simulation)' : ''}`,
        sim
          ? 'Simulation active — drag/resize blocks to test layout changes, apply Water Spider/Yamazumi moves, or quantify corridor PDCAs without touching measured geometry'
          : `Operator walking paths generated automatically from station / location coordinates configured in ${p1Label} → Shopfloor Layout`,
        'spaghetti',
      )}
      <div className="kpis">
        <Kpi
          id="kpi-walk-piece"
          label={sim ? 'Walking per piece (Sim)' : 'Walking per piece'}
          value={`${conv(res.totalPerPiece).toFixed(1)} ${unit}`}
          tone={hasSimDelta ? (deltaPerPiece > 0 ? 'good' : 'warn') : undefined}
          sub={
            hasSimDelta
              ? `Measured ${conv(curRes.totalPerPiece).toFixed(1)} ${unit} (${deltaPerPiece > 0 ? '−' : '+'}${conv(Math.abs(deltaPerPiece)).toFixed(1)} ${unit}) · ${res.walkSecPerPiece.toFixed(1)} s`
              : `≈ ${res.walkSecPerPiece.toFixed(1)} s @ ${res.walkingSpeedMps.toFixed(2)} m/s · cyclic ${conv(res.cyclicPerPiece).toFixed(1)} ${unit}`
          }
        />
        <Kpi
          label={sim ? 'Walking per shift (Sim)' : 'Walking per shift'}
          value={`${(conv(res.perShift) / 1000).toFixed(2)} k${unit}`}
          tone={hasSimDelta && deltaPerPiece > 0 ? 'good' : undefined}
          sub={
            hasSimDelta
              ? `Measured ${(conv(curRes.perShift) / 1000).toFixed(2)} k${unit} · ≈ ${(res.walkSecPerShift / 60).toFixed(1)} min / shift`
              : `≈ ${(res.walkSecPerShift / 60).toFixed(1)} min / shift`
          }
        />
        <Kpi label="Trips analysed" value={res.tripCount} sub={`${res.cycleCount} cycle(s)`} />
        <Kpi label="Unmapped / blocked" value={`${res.unmappedTrips} / ${res.blockedPaths}`} tone={res.unmappedTrips || res.blockedPaths ? 'warn' : 'good'} sub={sim ? `adjust layout in simulation or ${p1Label}` : `place missing blocks in ${p1Label}`} />
      </div>
      <Card
        title={sim ? 'Walking Flow Map — Interactive Simulation' : 'Walking Flow Map'}
        actions={
          <div className="row wrap">
            <Seg label="Routing" value={route} onChange={setRoute} options={[{ v: 'astar', l: 'Aisle routing (A*)' }, { v: 'direct', l: 'Straight line' }]} />
            <Seg label="Flow display" value={flowMode} onChange={setFlowMode} options={[{ v: 'aggregated', l: 'Aggregated' }, { v: 'classic', l: 'Classic spaghetti' }]} />
            <Check checked={off} onChange={setOff} label="Off-cycle trips" />
            <button type="button" className="btn sm" id="btn-edit-layout" onClick={() => store.setView('layout')}>
              <Icon name="map" size={13} /> Edit Layout in {p1Label} →
            </button>
          </div>
        }
      >
        <div className="row wrap" style={{ marginBottom: 8 }}>
          <span className="small muted">Operators</span>
          {opChipIds.map(id => {
            const m = opMeta(id);
            return (
              <button key={id} type="button" className={`chip ${ops.includes(id) ? 'on' : ''}`}
                onClick={() => setOps(ops.includes(id) ? ops.filter(x => x !== id) : [...ops, id])}>
                <span className="dot" style={{ background: m.color }} />{m.name}
              </button>
            );
          })}
          {ops.length ? <button type="button" className="btn sm ghost" onClick={() => setOps([])}>All</button> : null}
        </div>
        {sim ? (
          <div className="row wrap small" id="spaghetti-sim-bar" style={{ marginBottom: 8, padding: '6px 10px', borderRadius: 4, background: 'var(--panel-2)', border: '1px solid var(--border)', gap: 8 }}>
            <span className="badge"><Icon name="flask" size={12} /> Layout simulation</span>
            <span className="muted">Drag/resize blocks directly on the map — dashed outlines show measured baseline.</span>
            {selBlock ? (
              <>
                <span className="mono"><b>{selBlock.label}</b></span>
                {selBlock.type !== 'obstacle' ? (
                  <label className="row small" style={{ gap: 4 }}>
                    <span className="muted">Access</span>
                    <select aria-label="Simulated block access side" value={selBlock.accessSide}
                      onChange={e => store.commit(p => upsertSimBlock(p, { ...selBlock, accessSide: e.target.value as AccessSide }))}>
                      {(['bottom', 'top', 'left', 'right', 'center'] as const).map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                ) : null}
                {selBlock.type === 'obstacle' ? (
                  <button type="button" className="btn sm danger" id="btn-spag-remove-obs" onClick={() => { store.commit(p => deleteSimBlock(p, selBlock.id)); setSelBlockId(null); }}>
                    Remove obstacle (Sim)
                  </button>
                ) : null}
              </>
            ) : null}
            <span className="spacer" />
            {hasLayoutSim && deltaPerPiece > 0.01 ? (
              <button type="button" className="btn sm primary" id="btn-spag-layout-pdca" onClick={() => {
                const savedSec = +(deltaPerPiece / res.walkingSpeedMps).toFixed(1);
                store.addPdcaAction({
                  title: `Relocate shopfloor layout (−${conv(deltaPerPiece).toFixed(1)} ${unit}/pc · −${savedSec}s)`,
                  source: 'spaghetti',
                  operationIds: [],
                  mudaTagId: 'muda-motion',
                  reductionMode: 'sec',
                  reductionValue: savedSec,
                  simLink: { kind: 'walking', refId: 'layout-sim', meta: `${conv(deltaPerPiece).toFixed(1)} ${unit}/pc · -${savedSec}s` },
                  note: `Simulated layout improvement (${conv(curRes.totalPerPiece).toFixed(1)} → ${conv(res.totalPerPiece).toFixed(1)} ${unit}/pc @ ${res.walkingSpeedMps.toFixed(2)} m/s)`,
                });
              }}>+ PDCA (Layout −{(deltaPerPiece / res.walkingSpeedMps).toFixed(1)}s)</button>
            ) : hasLayoutSim ? (
              <span className="badge muted" id="spag-no-saving-badge">No walking saved yet</span>
            ) : null}
            {hasLayoutSim ? (
              <button type="button" className="btn sm ghost" id="btn-spag-reset-layout" onClick={() => { store.commit(resetSimLayout); setSelBlockId(null); }}>
                Reset layout sim
              </button>
            ) : null}
          </div>
        ) : null}
        <LayoutCanvas editable={sim} simMode={sim} selectedId={selBlockId} onSelect={setSelBlockId} svgId="chart-spaghetti" frameName="spaghetti-diagram" overlay={overlay} />
        <Legend items={[{ label: 'Cyclic flow (width = frequency)', color: 'var(--accent)' }, { label: 'Off-cycle round trip (dashed)', color: 'var(--offcycle)' }, { label: 'Blocked path (fallback)', color: 'var(--bad)' }]} />
      </Card>
      <div style={{ height: 14 }} />
      <div className="col" style={{ gap: 14 }}>
        <Card title="Top corridors — Create quantified PDCA actions" flush>
          <div className="tablewrap" style={{ border: 0 }}>
            <table className="t" id="table-corridors">
              <thead><tr><th>Between</th><th className="num">Trips</th><th className="num">Distance ({unit})</th><th className="num">Walk / pc</th><th /></tr></thead>
              <tbody>
                {res.corridors.slice(0, 12).map(c => {
                  const perCycleMeters = c.meters / Math.max(1, res.cycleCount);
                  const estWalkSec = Math.max(0.2, +(perCycleMeters / Math.max(0.3, res.walkingSpeedMps)).toFixed(1));
                  const linkedOpIds = opsForCorridor(c.a, c.b);
                  const isCorSim = sim && c.baselineMeters !== undefined && c.meters < c.baselineMeters - 0.05;
                  return (
                    <tr key={`${c.a}|${c.b}`}>
                      <td>
                        {res.nodeLabels[c.a] ?? c.a} ↔ {res.nodeLabels[c.b] ?? c.b}
                        {isCorSim ? <span className="badge good" style={{ marginLeft: 6 }} title={`Baseline ${conv(c.baselineMeters!).toFixed(1)} ${unit} → Sim ${conv(c.meters).toFixed(1)} ${unit}`}>sim</span> : null}
                      </td>
                      <td className="num">{c.trips}</td>
                      <td className="num">{conv(c.meters).toFixed(1)}</td>
                      <td className="num mono">~{estWalkSec.toFixed(1)} s</td>
                      <td>
                        <button
                          type="button"
                          className="btn sm ghost"
                          data-corridor-pdca={`${c.a}|${c.b}`}
                          onClick={() => store.addPdcaAction({
                            title: `Reduce walking ${res.nodeLabels[c.a] ?? c.a} ↔ ${res.nodeLabels[c.b] ?? c.b} (-${estWalkSec.toFixed(1)}s/pc)`,
                            source: 'spaghetti',
                            operationIds: linkedOpIds,
                            mudaTagId: 'muda-motion',
                            reductionMode: 'sec',
                            reductionValue: estWalkSec,
                            simLink: { kind: 'walking', refId: `${c.a}|${c.b}`, meta: `${conv(perCycleMeters).toFixed(1)} ${unit}/pc · -${estWalkSec.toFixed(1)}s` },
                            note: `Point-of-use rack / relocate closer (${conv(c.meters).toFixed(1)} ${unit} total across ${c.trips} trips @ ${res.walkingSpeedMps.toFixed(2)} m/s)`,
                          })}
                        >
                          + PDCA (−{estWalkSec.toFixed(1)}s)
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title="Per operator (per piece)" flush>
          <table className="t"><thead><tr><th>Operator</th><th className="num">{unit} / piece</th><th className="num">Est. walk (s/pc)</th></tr></thead><tbody>
            {Object.entries(res.byOperator).map(([k, v]) => {
              const m = opMeta(k);
              return (
                <tr key={k}>
                  <td><span className="dot" style={{ background: m.color }} /> {m.name}</td>
                  <td className="num">{conv(v).toFixed(2)}</td>
                  <td className="num mono">{(v / Math.max(0.3, res.walkingSpeedMps)).toFixed(2)} s</td>
                </tr>
              );
            })}
          </tbody></table>
        </Card>
      </div>
    </div>
  );
}
