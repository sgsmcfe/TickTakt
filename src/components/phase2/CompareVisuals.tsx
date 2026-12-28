import { useMemo, useState } from 'react';
import { Card, ChartFrame, Empty, Legend, Seg } from '../common';
import { YamazumiChart } from './charts';
import { analyze } from '../../engine/statistics';
import { computeYamazumi, type YamBar, type YamMetric, type YamView } from '../../engine/yamazumi';
import { computeVsm, type VsmResult } from '../../engine/vsm';
import { computeSpaghetti, type SpaghettiResult } from '../../engine/spaghetti';
import { CELL_PX } from '../shared/LayoutCanvas';
import type { CompareFilterPrefs } from '../../storage/persistence';
import type { Project } from '../../types/domain';

const BLOCK_FILL: Record<string, string> = {
  station: 'var(--accent-soft)',
  operator: 'var(--va-soft)',
  location: 'var(--nnva-soft)',
  obstacle: 'var(--muda-soft)',
};

const BLOCK_STROKE: Record<string, string> = {
  station: 'var(--accent)',
  operator: 'var(--va)',
  location: 'var(--nnva)',
  obstacle: 'var(--bad)',
};

function DeltaPill({ delta, unit, lowerIsBetter, fmt }: { delta: number; unit: string; lowerIsBetter: boolean; fmt: (s: number) => string }) {
  if (Math.abs(delta) <= 1e-4) return <span className="badge">—</span>;
  const improved = lowerIsBetter ? delta < 0 : delta > 0;
  const sign = delta > 0 ? '+' : '−';
  const text = unit === 's' ? `${sign}${fmt(Math.abs(delta))}` : `${sign}${Math.abs(delta).toFixed(1)} ${unit}`;
  return <span className={`badge ${improved ? 'good' : 'warn'}`}>{text}</span>;
}

function MiniVsmCompareSvg({
  vsm,
  id,
  fmt,
  excludedOperatorIds,
  excludedStationIds,
}: {
  vsm: VsmResult;
  id: string;
  fmt: (s: number) => string;
  excludedOperatorIds: string[];
  excludedStationIds: string[];
}) {
  if (!vsm.boxes.length) {
    return <Empty>No operations timed for Mini-VSM.</Empty>;
  }

  const BW = 152;
  const GAP = 64;
  const PAD_X = 20;
  const cols = vsm.hasBranches
    ? Math.max(1, ...vsm.boxes.map(b => (b.col ?? 0) + 1))
    : Math.min(4, Math.max(1, vsm.boxes.length));
  const lanes = vsm.hasBranches
    ? Math.max(1, ...vsm.boxes.map(b => (b.lane ?? 0) + 1))
    : Math.max(1, Math.ceil(vsm.boxes.length / cols));

  const W = Math.max(520, cols * BW + Math.max(0, cols - 1) * GAP + PAD_X * 2);
  const ROW_H = 164;
  const H = Math.max(200, lanes * ROW_H + 24);

  const hasHighlightFilter = excludedOperatorIds.length > 0 || excludedStationIds.length > 0;

  const boxPos = (idx: number) => {
    const b = vsm.boxes[idx]!;
    if (vsm.hasBranches) {
      return { x: PAD_X + (b.col ?? 0) * (BW + GAP), y: 18 + (b.lane ?? 0) * ROW_H };
    }
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    return { x: PAD_X + c * (BW + GAP), y: 18 + r * ROW_H };
  };

  return (
    <div style={{ overflowX: 'auto' }}>
      <svg className="chart" style={{ minWidth: Math.min(W, 620), width: '100%' }} viewBox={`0 0 ${W} ${H}`} id={id} role="img" aria-label="Mini-VSM comparison chart">
        {vsm.hasBranches
          ? vsm.edges.map(e => {
              const p1 = boxPos(e.from);
              const p2 = boxPos(e.to);
              const x1 = p1.x + BW;
              const y1 = p1.y + 44;
              const x2 = p2.x;
              const y2 = p2.y + 44;
              const midX = x1 + Math.max(18, (x2 - x1) / 2);
              const edgeColor = e.critical ? 'var(--takt)' : 'var(--text-2)';
              const sameLane = Math.abs(y1 - y2) < 1;
              return (
                <g key={`e-${e.from}-${e.to}`}>
                  {sameLane ? (
                    <line x1={x1} x2={x2} y1={y1} y2={y2} stroke={edgeColor} strokeWidth={e.critical ? 2.2 : 1.5} strokeDasharray="5 3" />
                  ) : (
                    <path d={`M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`} fill="none" stroke={edgeColor} strokeWidth={e.critical ? 2.2 : 1.5} strokeDasharray="5 3" />
                  )}
                  <polygon points={`${x2},${y2} ${x2 - 5},${y2 - 3.5} ${x2 - 5},${y2 + 3.5}`} fill={edgeColor} />
                </g>
              );
            })
          : vsm.boxes.slice(0, -1).map((_, idx) => {
              const p1 = boxPos(idx);
              const p2 = boxPos(idx + 1);
              const sameRow = Math.abs(p1.y - p2.y) < 1;
              if (sameRow) {
                const x1 = p1.x + BW;
                const y1 = p1.y + 44;
                const x2 = p2.x;
                return (
                  <g key={`l-${idx}`}>
                    <line x1={x1} x2={x2} y1={y1} y2={y1} stroke="var(--text-2)" strokeWidth={1.6} />
                    <polygon points={`${x2},${y1} ${x2 - 5},${y1 - 3.5} ${x2 - 5},${y1 + 3.5}`} fill="var(--text-2)" />
                  </g>
                );
              }
              const x1 = p1.x + BW / 2;
              const y1 = p1.y + 92;
              const x2 = p2.x + BW / 2;
              const y2 = p2.y;
              const midY = (y1 + y2) / 2;
              return (
                <g key={`l-${idx}`}>
                  <path d={`M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`} fill="none" stroke="var(--text-2)" strokeWidth={1.5} />
                  <polygon points={`${x2},${y2} ${x2 - 3.5},${y2 - 5} ${x2 + 3.5},${y2 - 5}`} fill="var(--text-2)" />
                </g>
              );
            })}

        {vsm.boxes.map((b, i) => {
          const { x, y } = boxPos(i);
          const bufs = vsm.buffers.filter(q => q.afterBoxIndex === i);
          const stationExcluded = b.stationId ? excludedStationIds.includes(b.stationId) : false;
          const opExcluded = b.operatorId ? excludedOperatorIds.includes(b.operatorId) : false;
          const dimmed = hasHighlightFilter && (stationExcluded || opExcluded);

          return (
            <g key={b.id} opacity={dimmed ? 0.35 : 1}>
              <rect
                x={x}
                y={y}
                width={BW}
                height={92}
                rx={6}
                fill="var(--panel-2)"
                stroke={b.critical ? 'var(--takt)' : 'var(--border-strong)'}
                strokeWidth={b.critical ? 2 : 1.2}
              />
              <rect x={x} y={y} width={BW} height={24} rx={6} fill={b.critical ? 'var(--takt-soft, var(--muda-soft))' : 'var(--accent-soft)'} />
              <text x={x + BW / 2} y={y + 16} textAnchor="middle" style={{ fontSize: 12, fontWeight: 700, fill: 'var(--text)' }}>
                {(b.stationName || `Step ${i + 1}`).slice(0, 18)}
              </text>
              <text x={x + 8} y={y + 42} style={{ fontSize: 11.5, fill: 'var(--muted)' }}>CT: <tspan fontWeight={700} fill="var(--text)">{fmt(b.total)}</tspan></text>
              <text x={x + 8} y={y + 58} style={{ fontSize: 11.5, fill: 'var(--muted)' }}>VA: <tspan fontWeight={700} fill="var(--va)">{fmt(b.va)}</tspan></text>
              <text x={x + 8} y={y + 74} style={{ fontSize: 11.5, fill: 'var(--muted)' }}>Ops: <tspan fontWeight={700} fill="var(--text)">{b.opIds.length}</tspan></text>

              {bufs.map((q, bi) => {
                const bx = x + BW + GAP / 2;
                const by = y + 98 + bi * 34;
                return (
                  <g key={q.buffer.id}>
                    <polygon
                      points={`${bx},${by - 12} ${bx - 13},${by + 10} ${bx + 13},${by + 10}`}
                      fill={q.overflow ? 'var(--muda-soft)' : 'var(--nnva-soft)'}
                      stroke={q.overflow ? 'var(--bad)' : 'var(--nnva)'}
                      strokeWidth={1.5}
                    />
                    <text x={bx} y={by + 6} textAnchor="middle" style={{ fontSize: 9.5, fontWeight: 700, fill: 'var(--text)' }}>
                      {Math.round(q.wip)}
                    </text>
                    <text x={bx} y={by + 21} textAnchor="middle" style={{ fontSize: 9, fill: 'var(--muted)' }}>
                      {fmt(q.waitSec)}
                    </text>
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function SpaghettiCompareSvg({
  project,
  future,
  spaghetti,
  excludedStationIds,
  id,
}: {
  project: Project;
  future: boolean;
  spaghetti: SpaghettiResult;
  excludedStationIds: string[];
  id: string;
}) {
  const L = project.layout;
  const blocks = future && project.kaizen.layoutBlocks !== undefined ? project.kaizen.layoutBlocks : L.blocks;
  const W = L.gridCols * CELL_PX;
  const H = L.gridRows * CELL_PX;
  const visibleFlows = excludedStationIds.length
    ? spaghetti.flows.filter(f => !excludedStationIds.includes(f.from) && !excludedStationIds.includes(f.to))
    : spaghetti.flows;
  const maxCount = Math.max(1, ...visibleFlows.map(f => f.count));

  if (!blocks.length) {
    return <Empty>No shopfloor blocks configured.</Empty>;
  }

  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} id={id} role="img" aria-label="Spaghetti comparison map">
      <defs>
        <pattern id={`grid-${id}`} width={CELL_PX} height={CELL_PX} patternUnits="userSpaceOnUse">
          <path d={`M ${CELL_PX} 0 L 0 0 0 ${CELL_PX}`} fill="none" stroke="var(--border)" strokeWidth="0.6" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill={`url(#grid-${id})`} rx={4} />
      {blocks.map(b => (
        <g key={b.id} opacity={b.refId && excludedStationIds.includes(b.refId) ? 0.35 : 1}>
          <rect
            x={b.x * CELL_PX}
            y={b.y * CELL_PX}
            width={b.width * CELL_PX}
            height={b.height * CELL_PX}
            rx={3}
            fill={BLOCK_FILL[b.type] ?? 'var(--panel-2)'}
            stroke={BLOCK_STROKE[b.type] ?? 'var(--border-strong)'}
            strokeWidth={1.4}
            strokeDasharray={b.type === 'obstacle' ? '4 2' : undefined}
          />
          <text
            x={(b.x + b.width / 2) * CELL_PX}
            y={(b.y + b.height / 2) * CELL_PX + 3}
            textAnchor="middle"
            style={{ fontSize: 9.5, fontWeight: 600, fill: 'var(--text)' }}
          >
            {b.label.slice(0, 14)}
          </text>
        </g>
      ))}
      {visibleFlows.map((f, i) => (
        <polyline
          key={i}
          points={f.points.map(pt => `${(pt.x + 0.5) * CELL_PX},${(pt.y + 0.5) * CELL_PX}`).join(' ')}
          fill="none"
          stroke={f.kind === 'offcycle' ? 'var(--offcycle)' : f.blocked ? 'var(--bad)' : 'var(--accent)'}
          strokeOpacity={0.78}
          strokeWidth={1.4 + (f.count / maxCount) * 5.5}
          strokeDasharray={f.kind === 'offcycle' ? '5 3' : undefined}
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

function filterYamBars(bars: YamBar[], view: YamView, filters: CompareFilterPrefs): YamBar[] {
  const excludedSet = new Set(filters.excludedCategories);
  if (!filters.includeOffCycle) excludedSet.add('OFFCYCLE');
  if (!filters.showMachine) excludedSet.add('MACHINE');

  const entityExcluded = view === 'operator' ? filters.excludedOperatorIds : filters.excludedStationIds;

  return bars
    .filter(b => !entityExcluded.includes(b.key))
    .map(b => {
      if (excludedSet.size === 0) return b;
      const segments = b.segments.filter(s => !excludedSet.has(s.category));
      const total = segments.filter(s => !s.masked).reduce((acc, s) => acc + s.sec, 0);
      return { ...b, segments, total };
    });
}

export function CompareVisuals({
  baseProject,
  targetProject,
  baseFuture,
  targetFuture,
  baseLabel,
  targetLabel,
  filters,
  fmt,
}: {
  baseProject: Project;
  targetProject: Project;
  baseFuture: boolean;
  targetFuture: boolean;
  baseLabel: string;
  targetLabel: string;
  filters: CompareFilterPrefs;
  fmt: (s: number) => string;
}) {
  const [yamView, setYamView] = useState<YamView>('operator');
  const [yamMetric, setYamMetric] = useState<YamMetric>('lrt');

  const computed = useMemo(() => {
    const a0 = analyze(baseProject);
    const a1 = analyze(targetProject);
    const y0Raw = computeYamazumi(baseProject, { view: yamView, metric: yamMetric, includeOffCycle: filters.includeOffCycle, showMachine: filters.showMachine, future: baseFuture }, a0);
    const y1Raw = computeYamazumi(targetProject, { view: yamView, metric: yamMetric, includeOffCycle: filters.includeOffCycle, showMachine: filters.showMachine, future: targetFuture }, a1);
    const y0Bars = filterYamBars(y0Raw.bars, yamView, filters);
    const y1Bars = filterYamBars(y1Raw.bars, yamView, filters);
    const y0Bottleneck = y0Bars.length ? Math.max(...y0Bars.map(b => b.total)) : 0;
    const y1Bottleneck = y1Bars.length ? Math.max(...y1Bars.map(b => b.total)) : 0;

    const v0 = computeVsm(baseProject, baseProject.methodology?.vsmDefaultPace ?? 'takt', a0, { future: baseFuture });
    const v1 = computeVsm(targetProject, targetProject.methodology?.vsmDefaultPace ?? 'takt', a1, { future: targetFuture });

    const allowedOps0 = filters.excludedOperatorIds.length
      ? baseProject.operators.map(o => o.id).filter(id => !filters.excludedOperatorIds.includes(id))
      : undefined;
    const allowedOps1 = filters.excludedOperatorIds.length
      ? targetProject.operators.map(o => o.id).filter(id => !filters.excludedOperatorIds.includes(id))
      : undefined;
    const sp0 = computeSpaghetti(baseProject, { route: 'astar', includeOffCycle: filters.includeOffCycle, operatorIds: allowedOps0, future: baseFuture }, a0);
    const sp1 = computeSpaghetti(targetProject, { route: 'astar', includeOffCycle: filters.includeOffCycle, operatorIds: allowedOps1, future: targetFuture }, a1);

    return {
      y0: { ...y0Raw, bars: y0Bars, filteredBottleneck: y0Bottleneck },
      y1: { ...y1Raw, bars: y1Bars, filteredBottleneck: y1Bottleneck },
      v0,
      v1,
      sp0,
      sp1,
    };
  }, [baseProject, targetProject, baseFuture, targetFuture, yamView, yamMetric, filters]);

  if (!filters.showYamazumi && !filters.showVsm && !filters.showSpaghetti) {
    return null;
  }

  const opNameFrom = (p: Project) => (id: string) =>
    p.operations.find(o => o.id === id)?.name
    ?? p.kaizen.simSteps?.find(s => s.id === id)?.name
    ?? id;

  const baseDistUnit = baseProject.layout.unitSystem === 'imperial_1ft' ? 'ft' : 'm';
  const convDist = (p: Project, meters: number) => (p.layout.unitSystem === 'imperial_1ft' ? meters / 0.3048 : meters);
  const baseDist = convDist(baseProject, computed.sp0.totalPerPiece);
  const targetDist = convDist(targetProject, computed.sp1.totalPerPiece);

  return (
    <div className="col" id="compare-visuals-section" style={{ gap: 14, marginTop: 14 }}>
      {filters.showYamazumi ? (
        <Card
          id="card-compare-yamazumi"
          title="Yamazumi Visual Comparison"
          actions={
            <div className="row wrap" style={{ gap: 8 }}>
              <Seg<YamView>
                label="Group"
                value={yamView}
                onChange={setYamView}
                options={[{ v: 'operator', l: 'By Operator' }, { v: 'station', l: 'By Station' }]}
              />
              <Seg<YamMetric>
                label="Metric"
                value={yamMetric}
                onChange={setYamMetric}
                options={[{ v: 'lrt', l: 'LRT' }, { v: 'lrt_var', l: 'LRT+Var' }, { v: 'mean', l: 'Mean' }]}
              />
            </div>
          }
        >
          {(() => {
            const sharedYamMaxSec = Math.max(
              computed.y0.kpis.taktSec,
              computed.y1.kpis.taktSec,
              ...computed.y0.bars.map(b => Math.max(b.total, b.variantMaxTotal ?? 0)),
              ...computed.y1.bars.map(b => Math.max(b.total, b.variantMaxTotal ?? 0)),
              1,
            );
            const taktDiffers = Math.abs(computed.y0.kpis.taktSec - computed.y1.kpis.taktSec) > 0.05;
            return (
              <>
                {taktDiffers ? (
                  <div className="row wrap" style={{ gap: 8, marginBottom: 8, alignItems: 'center' }}>
                    <span id="badge-compare-takt-diff" className="badge warn">
                      Takt differs: Base {fmt(computed.y0.kpis.taktSec)} vs Target {fmt(computed.y1.kpis.taktSec)} (shared Y scale)
                    </span>
                  </div>
                ) : null}
                <div className="grid2" style={{ gap: 14 }}>
                  <div className="col" style={{ gap: 6 }}>
                    <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                      <span className="badge">Base</span>
                      <span className="small"><b>{baseLabel}</b></span>
                      <span className="spacer" />
                      <span className="small mono muted">Bottleneck: <b>{fmt(computed.y0.filteredBottleneck)}</b> · LBE: <b>{computed.y0.kpis.lbePct.toFixed(1)}%</b></span>
                    </div>
                    <ChartFrame name="compare-yamazumi-base">
                      <YamazumiChart
                        id="chart-compare-yamazumi-base"
                        bars={computed.y0.bars}
                        taktSec={computed.y0.kpis.taktSec}
                        maxSec={sharedYamMaxSec}
                        fmt={fmt}
                        opName={opNameFrom(baseProject)}
                      />
                    </ChartFrame>
                  </div>

                  <div className="col" style={{ gap: 6 }}>
                    <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                      <span className="badge good">Target</span>
                      <span className="small"><b>{targetLabel}</b></span>
                      <span className="spacer" />
                      <span className="small mono muted">
                        Bottleneck: <b>{fmt(computed.y1.filteredBottleneck)}</b>{' '}
                        <DeltaPill delta={computed.y1.filteredBottleneck - computed.y0.filteredBottleneck} unit="s" lowerIsBetter fmt={fmt} />
                        {' '}· LBE: <b>{computed.y1.kpis.lbePct.toFixed(1)}%</b>{' '}
                        <DeltaPill delta={computed.y1.kpis.lbePct - computed.y0.kpis.lbePct} unit="%" lowerIsBetter={false} fmt={fmt} />
                      </span>
                    </div>
                    <ChartFrame name="compare-yamazumi-target">
                      <YamazumiChart
                        id="chart-compare-yamazumi-target"
                        bars={computed.y1.bars}
                        taktSec={computed.y1.kpis.taktSec}
                        maxSec={sharedYamMaxSec}
                        fmt={fmt}
                        opName={opNameFrom(targetProject)}
                      />
                    </ChartFrame>
                  </div>
                </div>
              </>
            );
          })()}
          <Legend items={[
            { label: 'VA', color: 'var(--va)' },
            { label: 'NNVA', color: 'var(--nnva)' },
            { label: 'Muda', color: 'var(--muda)' },
            { label: 'Machine', color: 'var(--machine)' },
            { label: 'Off-cycle', color: 'var(--offcycle)' },
          ]} />
        </Card>
      ) : null}

      {filters.showVsm ? (
        <Card id="card-compare-vsm" title="Mini-VSM & WIP Visual Comparison">
          <div className="grid2" style={{ gap: 14 }}>
            <div className="col" style={{ gap: 6 }}>
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                <span className="badge">Base</span>
                <span className="small"><b>{baseLabel}</b></span>
                <span className="spacer" />
                <span className="small mono muted">LT: <b>{fmt(computed.v0.leadSec)}</b> · PCE: <b>{computed.v0.pcePct.toFixed(1)}%</b> · WIP: <b>{Math.round(computed.v0.totalWip)}</b></span>
              </div>
              <ChartFrame name="compare-vsm-base">
                <MiniVsmCompareSvg
                  vsm={computed.v0}
                  id="chart-compare-vsm-base"
                  fmt={fmt}
                  excludedOperatorIds={filters.excludedOperatorIds}
                  excludedStationIds={filters.excludedStationIds}
                />
              </ChartFrame>
            </div>

            <div className="col" style={{ gap: 6 }}>
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                <span className="badge good">Target</span>
                <span className="small"><b>{targetLabel}</b></span>
                <span className="spacer" />
                <span className="small mono muted">
                  LT: <b>{fmt(computed.v1.leadSec)}</b>{' '}
                  <DeltaPill delta={computed.v1.leadSec - computed.v0.leadSec} unit="s" lowerIsBetter fmt={fmt} />
                  {' '}· PCE: <b>{computed.v1.pcePct.toFixed(1)}%</b>{' '}
                  <DeltaPill delta={computed.v1.pcePct - computed.v0.pcePct} unit="%" lowerIsBetter={false} fmt={fmt} />
                </span>
              </div>
              <ChartFrame name="compare-vsm-target">
                <MiniVsmCompareSvg
                  vsm={computed.v1}
                  id="chart-compare-vsm-target"
                  fmt={fmt}
                  excludedOperatorIds={filters.excludedOperatorIds}
                  excludedStationIds={filters.excludedStationIds}
                />
              </ChartFrame>
            </div>
          </div>
        </Card>
      ) : null}

      {filters.showSpaghetti ? (
        <Card id="card-compare-spaghetti" title="Spaghetti & Shopfloor Layout Visual Comparison">
          <div className="grid2" style={{ gap: 14 }}>
            <div className="col" style={{ gap: 6 }}>
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                <span className="badge">Base</span>
                <span className="small"><b>{baseLabel}</b></span>
                <span className="spacer" />
                <span className="small mono muted">Walk: <b>{baseDist.toFixed(1)} {baseDistUnit}/pc</b> ({fmt(computed.sp0.walkSecPerPiece)})</span>
              </div>
              <ChartFrame name="compare-spaghetti-base">
                <SpaghettiCompareSvg
                  project={baseProject}
                  future={baseFuture}
                  spaghetti={computed.sp0}
                  excludedStationIds={filters.excludedStationIds}
                  id="chart-compare-spaghetti-base"
                />
              </ChartFrame>
            </div>

            <div className="col" style={{ gap: 6 }}>
              <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
                <span className="badge good">Target</span>
                <span className="small"><b>{targetLabel}</b></span>
                <span className="spacer" />
                <span className="small mono muted">
                  Walk: <b>{targetDist.toFixed(1)} {baseDistUnit}/pc</b>{' '}
                  <DeltaPill delta={targetDist - baseDist} unit={baseDistUnit} lowerIsBetter fmt={fmt} />
                  {' '}({fmt(computed.sp1.walkSecPerPiece)})
                </span>
              </div>
              <ChartFrame name="compare-spaghetti-target">
                <SpaghettiCompareSvg
                  project={targetProject}
                  future={targetFuture}
                  spaghetti={computed.sp1}
                  excludedStationIds={filters.excludedStationIds}
                  id="chart-compare-spaghetti-target"
                />
              </ChartFrame>
            </div>
          </div>
          <Legend items={[
            { label: 'Cyclic flow (width = frequency)', color: 'var(--accent)' },
            { label: 'Off-cycle round trip (dashed)', color: 'var(--offcycle)' },
            { label: 'Blocked path (fallback)', color: 'var(--bad)' },
          ]} />
        </Card>
      ) : null}
    </div>
  );
}
