import type { ReactNode } from 'react';
import type { YamBar } from '../../engine/yamazumi';
import type { ParetoRow, OpStats } from '../../engine/statistics';
import { CAT_COLOR } from '../common';

const niceMax = (v: number) => {
  if (!(v > 0)) return 10;
  const p = Math.pow(10, Math.floor(Math.log10(v))); const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};
const ticks = (max: number, n = 5) => Array.from({ length: n + 1 }, (_, i) => (max / n) * i);
const trunc = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function YamazumiChart({ bars, taktSec, targetSec, maxSec, fmt, onDropOp, onClickSeg, opName, highlightKey, ergoColors, id }: {
  bars: YamBar[]; taktSec: number; targetSec?: number; maxSec?: number; fmt: (s: number) => string;
  onDropOp?: (opId: string, barKey: string) => void; onClickSeg?: (opId: string) => void; opName: (id: string) => string; highlightKey?: string; ergoColors?: Record<string, string>; id?: string;
}) {
  const denseBars = bars.length > 8;
  const W = 900; const H = denseBars ? 450 : 420; const m = { l: denseBars ? 72 : 56, r: 20, t: 24, b: denseBars ? 98 : 70 };
  const max = niceMax(Math.max(maxSec ?? 0, taktSec, ...bars.map(b => Math.max(b.total, b.variantMaxTotal ?? 0, b.localTaktSec ?? 0)), 1) * 1.1);
  const iw = W - m.l - m.r; const ih = H - m.t - m.b;
  const bw = bars.length ? Math.min(90, (iw / bars.length) * 0.62) : 40;
  const y = (v: number) => m.t + ih - (v / max) * ih;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} id={id} role="img" aria-label="Yamazumi chart"
      onMouseUp={e => { delete (e.currentTarget as SVGSVGElement & { __drag?: { opId: string; fromBar: string } }).__drag; }}
      onMouseLeave={e => { delete (e.currentTarget as SVGSVGElement & { __drag?: { opId: string; fromBar: string } }).__drag; }}>
      {ticks(max).map(t => <g key={t}><line className="grid" x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} /><text x={m.l - 6} y={y(t) + 4} textAnchor="end">{fmt(t)}</text></g>)}
      <line className="axis" x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} />
      {bars.map((b, i) => {
        const cx = m.l + (iw / bars.length) * (i + 0.5); const x = cx - bw / 2;
        let acc = 0;
        const segs: ReactNode[] = b.segments.filter(s => !s.masked).map((s, j) => {
          const baseAcc = acc;
          const y0 = y(baseAcc + s.sec); const h = (s.sec / max) * ih; acc += s.sec;
          if (s.category === 'MACHINE' && ((s.maskedChildren && s.maskedChildren.length > 0) || (s.parallelMachines && s.parallelMachines.length >= 2))) {
            const inset = Math.min(6, Math.max(3, Math.round(bw * 0.08)));
            const parMachines = s.parallelMachines && s.parallelMachines.length >= 2 ? s.parallelMachines : [];
            const innerX = x + inset;
            const innerW = Math.max(4, bw - inset * 2);
            let mAcc = baseAcc;
            const waitSec = s.machineWaitSec ?? 0;
            const maskedVarSec = s.maskedVariationSec ?? 0;
            const maskedSum = Math.max(0, s.sec - waitSec - maskedVarSec);
            return (
              <g key={j} className="yam-machine-window" data-machine-op={s.operationId}>
                <rect x={x} y={y0} width={bw} height={Math.max(0, h)} fill="url(#hatch-machine)"
                  stroke="var(--machine)" strokeWidth={1.6}
                  className="yam-bar yam-machine-backdrop" data-op={s.operationId}
                  onMouseDown={e => { if (onDropOp) { (e.currentTarget.ownerSVGElement as SVGSVGElement & { __drag?: { opId: string; fromBar: string } }).__drag = { opId: s.operationId, fromBar: b.key }; } }}
                  onClick={() => onClickSeg?.(s.operationId)}>
                  <title>{`${s.label ?? opName(s.operationId)} (Machine) — ${fmt(s.sec)}${parMachines.length ? ` · // ${parMachines.map(pm => `${pm.label} ${fmt(pm.sec)}`).join(' | ')}` : ''}${s.maskedChildren?.length ? ` · Masked time: ${fmt(maskedSum)}` : ''}${maskedVarSec > 0.01 ? ` · Masked variation: ${fmt(maskedVarSec)}` : ''}${waitSec > 0.01 ? ` · Machine wait: ${fmt(waitSec)}` : ''}`}</title>
                </rect>
                {parMachines.length >= 2 ? (() => {
                  const n = parMachines.length;
                  const gap = 2;
                  const colW = Math.max(4, (bw - 4 - (n - 1) * gap) / n);
                  return parMachines.map((pm, k) => {
                    const px = x + 2 + k * (colW + gap);
                    const py0 = y(baseAcc + pm.sec);
                    const ph = Math.max(0, (pm.sec / max) * ih);
                    return (
                      <rect key={`${j}-pm-${k}`} x={px} y={py0} width={colW} height={ph}
                        fill="var(--machine)" fillOpacity={0.28}
                        stroke="var(--machine)" strokeWidth={1}
                        className="yam-bar yam-parallel-machine" data-op={pm.operationId} data-parallel-of={s.operationId}
                        onClick={() => onClickSeg?.(pm.operationId)}>
                        <title>{`${pm.label} (Machine //) — ${fmt(pm.sec)}`}</title>
                      </rect>
                    );
                  });
                })() : null}
                {(s.maskedChildren ?? []).map((mc, k) => {
                  const my0 = y(mAcc + mc.sec);
                  const mh = (mc.sec / max) * ih;
                  mAcc += mc.sec;
                  return (
                    <rect key={`${j}-m-${k}`} x={innerX} y={my0} width={innerW} height={Math.max(0, mh)}
                      fill={ergoColors?.[mc.operationId] ?? CAT_COLOR[mc.category]} fillOpacity={0.9}
                      stroke={mc.shared ? 'var(--text)' : 'var(--panel)'} strokeWidth={mc.shared ? 1.5 : 0.9} strokeDasharray={mc.shared ? '4 2' : undefined}
                      className="yam-bar yam-masked-child" data-op={mc.operationId} data-masked-by={s.operationId}
                      onMouseDown={e => { if (onDropOp) { (e.currentTarget.ownerSVGElement as SVGSVGElement & { __drag?: { opId: string; fromBar: string } }).__drag = { opId: mc.operationId, fromBar: b.key }; } }}
                      onClick={() => onClickSeg?.(mc.operationId)}>
                      <title>{`${mc.label ?? opName(mc.operationId)} — ${fmt(mc.sec)} · ⚙ En temps masqué // ${opName(s.operationId)}${mc.shared ? ' · ⇄ Shared Baton Zone' : ''}`}</title>
                    </rect>
                  );
                })}
                {maskedVarSec > 0.001 ? (() => {
                  const mvY0 = y(mAcc + maskedVarSec);
                  const mvH = Math.max(0, (maskedVarSec / max) * ih);
                  mAcc += maskedVarSec;
                  return (
                    <rect x={innerX} y={mvY0} width={innerW} height={mvH}
                      fill="url(#hatch)" stroke="var(--muda)" strokeWidth={1} strokeDasharray="3 2"
                      className="yam-masked-variation" data-masked-variation={s.operationId}>
                      <title>{`Variation masquée (${opName(s.operationId)}) — ${fmt(maskedVarSec)}`}</title>
                    </rect>
                  );
                })() : null}
                {waitSec > 0.001 ? (
                  <rect x={innerX} y={y(mAcc + waitSec)} width={innerW} height={Math.max(0, (waitSec / max) * ih)}
                    fill="url(#hatch-wait)" stroke="var(--text-3)" strokeWidth={1} strokeDasharray="3 2"
                    className="yam-machine-wait" data-machine-wait={s.operationId}>
                    <title>{`Machine wait (${opName(s.operationId)}) — ${fmt(waitSec)}`}</title>
                  </rect>
                ) : null}
              </g>
            );
          }
          if (s.isVariation) {
            return (
              <rect key={j} x={x} y={y0} width={bw} height={Math.max(0, h)} fill="url(#hatch)"
                stroke="var(--muda)" strokeWidth={1} strokeDasharray="3 2"
                className="yam-bar yam-variation-overflow" data-variation-overflow={s.operationId}>
                <title>{`${s.label ?? 'Variation masquée (dépassement)'} — ${fmt(s.sec)}`}</title>
              </rect>
            );
          }
          return (
            <rect key={j} x={x} y={y0} width={bw} height={Math.max(0, h)} fill={ergoColors?.[s.operationId] ?? CAT_COLOR[s.category]}
              stroke={s.shared ? 'var(--text)' : 'var(--panel)'} strokeWidth={s.shared ? 1.6 : 0.8} strokeDasharray={s.shared ? '4 2' : undefined}
              className="yam-bar" data-op={s.operationId}
              onMouseDown={e => { if (onDropOp) { (e.currentTarget.ownerSVGElement as SVGSVGElement & { __drag?: { opId: string; fromBar: string } }).__drag = { opId: s.operationId, fromBar: b.key }; } }}
              onClick={() => onClickSeg?.(s.operationId)}>
              <title>{`${s.label ?? opName(s.operationId)} — ${fmt(s.sec)}${s.shared ? ' · ⇄ Shared Baton Zone' : ''}`}</title>
            </rect>
          );
        });
        const varH = (b.variation / max) * ih;
        const wx = x + bw + 5;
        const hasWhisker = b.variantMinTotal !== undefined && b.variantMaxTotal !== undefined && b.variantMaxTotal > b.variantMinTotal + 0.05;
        return (
          <g key={b.key} data-bar={b.key}
            onMouseUp={e => {
              const svg = e.currentTarget.ownerSVGElement as SVGSVGElement & { __drag?: { opId: string; fromBar: string } };
              if (svg.__drag && onDropOp && svg.__drag.fromBar !== b.key) { onDropOp(svg.__drag.opId, b.key); }
              delete svg.__drag;
            }}>
            <rect x={cx - (iw / bars.length) / 2} y={m.t} width={iw / bars.length} height={ih} fill={highlightKey === b.key ? 'color-mix(in srgb, var(--muda) 10%, transparent)' : 'transparent'} />
            {segs}
            {b.variation > 0 ? <rect x={x} y={y(acc + b.variation)} width={bw} height={varH} fill="url(#hatch)" stroke="var(--muda)" strokeDasharray="3 2"><title>{`Variation — ${fmt(b.variation)}`}</title></rect> : null}
            {hasWhisker ? (
              <g className="yam-whisker">
                <line x1={wx} x2={wx} y1={y(b.variantMaxTotal!)} y2={y(b.variantMinTotal!)} stroke="var(--text)" strokeWidth={1.6} />
                <line x1={wx - 4} x2={wx + 4} y1={y(b.variantMaxTotal!)} y2={y(b.variantMaxTotal!)} stroke="var(--text)" strokeWidth={1.6} />
                <line x1={wx - 4} x2={wx + 4} y1={y(b.variantMinTotal!)} y2={y(b.variantMinTotal!)} stroke="var(--text)" strokeWidth={1.6} />
                <title>{`Mixed-Model range: ${fmt(b.variantMinTotal!)} – ${fmt(b.variantMaxTotal!)}${b.peakVariantCode ? ` (Peak: ${b.peakVariantCode})` : ''}`}</title>
              </g>
            ) : null}
            {(() => {
              const rawY = y(b.total) - 6;
              const taktY = taktSec > 0 ? y(taktSec) : -999;
              const lblY = taktSec > 0 && Math.abs(rawY - taktY) < 14 ? (b.total <= taktSec ? taktY - 12 : rawY - 6) : rawY;
              return (
                <g>
                  <rect x={cx - 26} y={lblY - 12} width={52} height={15} rx={3} fill="var(--panel)" opacity={0.92} />
                  <text x={cx} y={lblY} textAnchor="middle" style={{ fontWeight: 700, fill: b.total > taktSec && taktSec > 0 ? 'var(--bad)' : 'var(--text)' }}>{fmt(b.total)}</text>
                </g>
              );
            })()}
            {b.localTaktSec && b.localTaktSec > 0 && Math.abs(b.localTaktSec - taktSec) > 0.05 ? (
              <g>
                <line x1={x - 3} x2={x + bw + 3} y1={y(b.localTaktSec)} y2={y(b.localTaktSec)} stroke="var(--takt)" strokeWidth={2} strokeDasharray="3 2" />
                <title>{`Branch local Takt: ${fmt(b.localTaktSec)}`}</title>
              </g>
            ) : null}
            {denseBars ? (
              <text
                x={cx}
                y={H - m.b + 14}
                textAnchor="end"
                transform={`rotate(-28 ${cx} ${H - m.b + 14})`}
                style={{ fontSize: 10.5 }}
              >
                {trunc(b.label, 18)}
              </text>
            ) : (
              <>
                <text x={cx} y={H - m.b + 16} textAnchor="middle">{trunc(b.label, 18)}</text>
                {b.kind !== 'normal' ? <text x={cx} y={H - m.b + 31} textAnchor="middle" style={{ fontSize: 12 }}>{b.kind === 'virtual' ? '(future)' : '(support)'}</text> : null}
              </>
            )}
          </g>
        );
      })}
      <defs>
        <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="color-mix(in srgb, var(--muda) 18%, transparent)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--muda)" strokeWidth="2" />
        </pattern>
        <pattern id="hatch-machine" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="7" height="7" fill="color-mix(in srgb, var(--machine) 22%, transparent)" />
          <line x1="0" y1="0" x2="0" y2="7" stroke="var(--machine)" strokeWidth="2.2" />
        </pattern>
        <pattern id="hatch-wait" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width="6" height="6" fill="color-mix(in srgb, var(--text-3) 26%, transparent)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--text-3)" strokeWidth="1.4" />
        </pattern>
      </defs>
      {taktSec > 0 ? <g><line x1={m.l} x2={W - m.r} y1={y(taktSec)} y2={y(taktSec)} stroke="var(--takt)" strokeWidth={2} strokeDasharray="8 4" /><rect x={W - m.r - 92} y={y(taktSec) - 20} width={92} height={17} rx={3} fill="var(--panel)" opacity={0.94} /><text x={W - m.r - 4} y={y(taktSec) - 7} textAnchor="end" style={{ fill: 'var(--takt)', fontWeight: 700 }}>Takt {fmt(taktSec)}</text></g> : null}
      {targetSec && targetSec > 0 ? (() => {
        const ty = y(targetSec);
        const nearTakt = taktSec > 0 && Math.abs(ty - y(taktSec)) < 22;
        const boxY = nearTakt ? ty + 4 : ty - 18;
        const txtY = nearTakt ? ty + 16 : ty - 5;
        return (
          <g>
            <line x1={m.l} x2={W - m.r} y1={ty} y2={ty} stroke="var(--warn)" strokeWidth={1.5} strokeDasharray="2 3" />
            <rect x={W - m.r - 98} y={boxY} width={96} height={16} rx={3} fill="var(--panel)" opacity={0.94} />
            <text x={W - m.r - 6} y={txtY} textAnchor="end" style={{ fill: 'var(--warn)', fontWeight: 700 }}>Target {fmt(targetSec)}</text>
          </g>
        );
      })() : null}
    </svg>
  );
}

export function ParetoChart({ rows, fmt, id, lang }: { rows: ParetoRow[]; fmt: (s: number) => string; id?: string; lang?: 'fr' | 'en' }) {
  const W = 700; const H = 300; const m = { l: 56, r: 44, t: 16, b: 70 };
  const iw = W - m.l - m.r; const ih = H - m.t - m.b;
  const max = niceMax(Math.max(1, ...rows.map(r => r.lostSec)));
  const bw = rows.length ? (iw / rows.length) * 0.7 : 0;
  const y = (v: number) => m.t + ih - (v / max) * ih; const yp = (p: number) => m.t + ih - (p / 100) * ih;
  const pts = rows.map((r, i) => `${m.l + (iw / rows.length) * (i + 0.5)},${yp(r.cumPct)}`).join(' ');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} id={id} role="img" aria-label="Muda Pareto">
      {ticks(max, 4).map(t => <g key={t}><line className="grid" x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} /><text x={m.l - 6} y={y(t) + 4} textAnchor="end">{fmt(t)}</text></g>)}
      {[0, 50, 80, 100].map(p => <text key={p} x={W - m.r + 6} y={yp(p) + 4}>{p}%</text>)}
      <line x1={m.l} x2={W - m.r} y1={yp(80)} y2={yp(80)} stroke="var(--warn)" strokeDasharray="4 3" />
      {rows.map((r, i) => {
        const cx = m.l + (iw / rows.length) * (i + 0.5);
        return <g key={r.key}><rect x={cx - bw / 2} y={y(r.lostSec)} width={bw} height={(r.lostSec / max) * ih} fill={r.unexplained ? 'var(--text-3)' : 'var(--muda)'}><title>{`${r.name}: ${fmt(r.lostSec)} (${r.pct.toFixed(1)}%)`}</title></rect>
          <text x={cx} y={H - m.b + 14} textAnchor="middle">{trunc(r.name, 14)}</text></g>;
      })}
      {rows.length ? <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={2} /> : <text x={W / 2} y={H / 2} textAnchor="middle">{lang === 'fr' ? 'Aucune perte enregistrée' : 'No lost time recorded'}</text>}
    </svg>
  );
}

/** Dot plot of every observation per operation vs its LRT (variation chart). */
export function DispersionChart({ ops, opName, opColor, fmt, onPick, id }: { ops: OpStats[]; opName: (id: string) => string; opColor?: (id: string) => string; fmt: (s: number) => string; onPick?: (obsId: string, opId: string) => void; id?: string }) {
  const rowH = 26; const W = 940; const m = { l: 274, r: 30, t: 20, b: 30 };
  const H = m.t + m.b + Math.max(1, ops.length) * rowH;
  const max = niceMax(Math.max(1, ...ops.map(o => o.max)) * 1.05);
  const iw = W - m.l - m.r; const x = (v: number) => m.l + (v / max) * iw;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} id={id} role="img" aria-label="Variation dispersion">
      {ticks(max, 6).map(t => <g key={t}><line className="grid" x1={x(t)} x2={x(t)} y1={m.t} y2={H - m.b} /><text x={x(t)} y={H - m.b + 16} textAnchor="middle">{fmt(t)}</text></g>)}
      {ops.map((o, i) => {
        const cy = m.t + i * rowH + rowH / 2;
        const c = opColor?.(o.operationId);
        return (
          <g key={o.operationId}>
            {c ? <circle cx={12} cy={cy} r={4} fill={c} /> : null}
            <text x={24} y={cy + 4} textAnchor="start">{trunc(opName(o.operationId), 28)}<title>{opName(o.operationId)}</title></text>
            <line x1={x(o.min)} x2={x(o.max)} y1={cy} y2={cy} stroke="var(--border-strong)" strokeWidth={6} strokeLinecap="round" />
            <line x1={x(o.lrt)} x2={x(o.lrt)} y1={cy - 9} y2={cy + 9} stroke="var(--va)" strokeWidth={3}><title>{`LRT ${fmt(o.lrt)}`}</title></line>
            {o.obs.map(s => (
              <circle key={s.id} cx={x(s.unitSec)} cy={cy} r={5} fill={s.mudaTagIds.length ? 'var(--muda)' : s.unexplained ? 'var(--warn)' : 'var(--accent)'} stroke="var(--panel)" strokeWidth={1.2}
                style={{ cursor: onPick ? 'pointer' : undefined }} onClick={() => onPick?.(s.id, o.operationId)}>
                <title>{`${fmt(s.unitSec)} (Δ ${fmt(s.delta)})${s.mudaTagIds.length ? ' · Muda tagged' : s.unexplained ? ' · UNEXPLAINED' : ''}`}</title>
              </circle>
            ))}
          </g>
        );
      })}
      {!ops.length ? <text x={W / 2} y={H / 2} textAnchor="middle">No observations yet</text> : null}
    </svg>
  );
}

export interface GBar { id?: string; start: number; end: number; color: string; label: string; dashed?: boolean; row?: number; onClick?: () => void; }
export interface GLane { key: string; label: string; bars: GBar[]; rows?: number; suffix?: string; }
export function GanttChart({ lanes, from, to, fmt, refLine, refLabel, onMoveBar, id }: {
  lanes: GLane[]; from: number; to: number; fmt: (s: number) => string; refLine?: number; refLabel?: string;
  onMoveBar?: (barId: string, newStartSec: number) => void; id?: string;
}) {
  const W = 1040; const m = { l: 224, r: 124, t: 34, b: 28 }; const rowH = 20;
  const heights = lanes.map(l => Math.max(1, l.rows ?? 1) * rowH + 8);
  const H = m.t + m.b + heights.reduce((s, h) => s + h, 0);
  const span = Math.max(1e-6, to - from); const iw = W - m.l - m.r;
  const x = (v: number) => m.l + ((v - from) / span) * iw;
  const laneTops: number[] = [];
  let yAcc = m.t;
  for (const h of heights) { laneTops.push(yAcc); yAcc += h; }
  const step = niceMax(span / 8) / (niceMax(span / 8) / (span / 8) > 1.6 ? 2 : 1);
  const tk: number[] = []; for (let t = Math.ceil(from / step) * step; t <= to + 1e-9; t += step) tk.push(t);
  const clipId = `gantt-lbl-clip-${id ?? 'default'}`;
  type DragState = { id: string; x0: number; s0: number; moved: boolean; pxPerSec: number };
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} id={id} role="img" aria-label="Gantt chart" style={{ userSelect: onMoveBar ? 'none' : undefined }}
      onPointerMove={e => {
        const svg = e.currentTarget as SVGSVGElement & { __gdrag?: DragState };
        const d = svg.__gdrag;
        if (!d || !onMoveBar) return;
        const dx = e.clientX - d.x0;
        if (Math.abs(dx) > 3) d.moved = true;
        if (d.moved) onMoveBar(d.id, Math.max(0, d.s0 + dx / d.pxPerSec));
      }}
      onPointerUp={e => {
        const svg = e.currentTarget as SVGSVGElement & { __gdrag?: DragState };
        if (svg.__gdrag?.moved) (svg as SVGSVGElement & { __suppressClickUntil?: number }).__suppressClickUntil = Date.now() + 120;
        delete svg.__gdrag;
      }}
      onPointerLeave={e => { delete (e.currentTarget as SVGSVGElement & { __gdrag?: DragState }).__gdrag; }}>
      <defs>
        <clipPath id={clipId}><rect x={0} y={0} width={m.l - 6} height={H} /></clipPath>
      </defs>
      {/* 1. Paint zebra lane backgrounds FIRST so vertical gridlines show uniformly across row 0 and odd rows */}
      {lanes.map((l, i) => (
        <rect key={`bg-${l.key}`} x={0} y={laneTops[i]!} width={W} height={heights[i]} fill={i % 2 ? 'var(--zebra)' : 'transparent'} />
      ))}
      {/* 2. Paint vertical gridlines & axis labels on top of zebra fills */}
      {tk.map(t => <g key={t}><line className="grid" x1={x(t)} x2={x(t)} y1={m.t} y2={H - m.b} /><text x={x(t)} y={H - m.b + 16} textAnchor="middle">{fmt(t)}</text></g>)}
      <line className="axis" x1={m.l} x2={W - m.r} y1={m.t} y2={m.t} />
      {/* 3. Paint labels, bars, and right suffixes */}
      {lanes.map((l, i) => {
        const y0 = laneTops[i]!;
        return (
          <g key={l.key}>
            <text x={10} y={y0 + heights[i]! / 2 + 4} textAnchor="start" clipPath={`url(#${clipId})`}>{trunc(l.label, 25)}<title>{l.label}</title></text>
            {l.suffix ? <text x={W - m.r + 8} y={y0 + heights[i]! / 2 + 4}>{l.suffix}</text> : null}
            {l.bars.map((b, j) => {
              if (b.end < from || b.start >= to) return null;
              const bx = x(Math.max(from, b.start));
              const maxRight = W - m.r;
              const bwid = Math.max(2, Math.min(maxRight - bx, x(Math.min(to, b.end)) - bx));
              return <rect key={b.id ?? j} data-gantt-bar={b.id} x={bx} y={y0 + 4 + (b.row ?? 0) * rowH} width={bwid} height={rowH - 4} rx={3} fill={b.color} opacity={b.dashed ? 0.72 : 1}
                stroke={b.dashed ? 'var(--text)' : 'rgba(20,19,17,.28)'} strokeDasharray={b.dashed ? '4 2' : undefined}
                style={{ cursor: onMoveBar && b.id ? 'grab' : b.onClick ? 'pointer' : undefined }}
                onPointerDown={e => {
                  if (!onMoveBar || !b.id) return;
                  const svg = e.currentTarget.ownerSVGElement as SVGSVGElement & { __gdrag?: DragState };
                  const rect = svg.getBoundingClientRect();
                  const pxPerSec = ((iw / W) * rect.width) / span;
                  if (pxPerSec > 0) {
                    svg.__gdrag = { id: b.id, x0: e.clientX, s0: b.start, moved: false, pxPerSec };
                    try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
                  }
                }}
                onClick={e => {
                  const svg = e.currentTarget.ownerSVGElement as SVGSVGElement & { __suppressClickUntil?: number };
                  if (svg.__suppressClickUntil && Date.now() < svg.__suppressClickUntil) return;
                  b.onClick?.();
                }}><title>{`${b.label}: ${fmt(b.start)} → ${fmt(b.end)} (${fmt(b.end - b.start)})`}</title></rect>;
            })}
          </g>
        );
      })}
      {refLine !== undefined && refLine > from && refLine <= to + 1e-9 ? (
        <g>
          <line x1={x(refLine)} x2={x(refLine)} y1={m.t - 8} y2={H - m.b} stroke="var(--takt)" strokeWidth={2} strokeDasharray="6 3" />
          <rect x={Math.max(m.l, Math.min(W - m.r - 102, x(refLine) - 51))} y={m.t - 27} width={102} height={17} rx={3} fill="var(--panel)" opacity={0.95} />
          <text x={Math.max(m.l + 51, Math.min(W - m.r - 51, x(refLine)))} y={m.t - 14} textAnchor="middle" style={{ fill: 'var(--takt)', fontWeight: 700 }}>{refLabel}</text>
        </g>
      ) : null}
      {!lanes.length ? <text x={W / 2} y={H / 2 + 10} textAnchor="middle">No data</text> : null}
    </svg>
  );
}
