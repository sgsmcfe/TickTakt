import type { LayoutBlock, Project, ShopfloorLayout } from '../types/domain';
import { analyze, mode, primaryStation, validObservation, type Analysis } from './statistics';
import { computeTakt } from './capacity';
import { computeOpKaizen } from './yamazumi';
import { EPS, safe } from './timeFormat';
import { resolveEffectiveTopology } from './topology';

export const CELL_M = { metric_25cm: 0.25, imperial_1ft: 0.3048 } as const;
export const cellMeters = (l: ShopfloorLayout) => CELL_M[l.unitSystem] ?? 0.25;
export interface Pt { x: number; y: number; }

export interface Grid { cols: number; rows: number; blocked: Uint8Array; }
const clampI = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.floor(v)));

/** Clamp a block inside the grid; width/height at least 1. */
export function normalizeBlock(b: LayoutBlock, cols: number, rows: number): LayoutBlock {
  const width = clampI(safe(b.width, 1), 1, Math.max(1, cols)); const height = clampI(safe(b.height, 1), 1, Math.max(1, rows));
  return { ...b, width, height, x: clampI(safe(b.x), 0, Math.max(0, cols - width)), y: clampI(safe(b.y), 0, Math.max(0, rows - height)) };
}

export function buildGrid(layout: ShopfloorLayout): Grid {
  const cols = Math.max(1, Math.floor(safe(layout.gridCols, 1))); const rows = Math.max(1, Math.floor(safe(layout.gridRows, 1)));
  const blocked = new Uint8Array(cols * rows);
  for (const raw of layout.blocks) {
    const b = normalizeBlock(raw, cols, rows);
    for (let y = b.y; y < b.y + b.height; y++) for (let x = b.x; x < b.x + b.width; x++) blocked[y * cols + x] = 1;
  }
  return { cols, rows, blocked };
}

/** Operator standing cell for a block (outside the footprint, except 'center'). */
export function accessCell(b: LayoutBlock, grid: Grid): Pt {
  const n = normalizeBlock(b, grid.cols, grid.rows);
  const cx = n.x + Math.floor(n.width / 2); const cy = n.y + Math.floor(n.height / 2);
  let p: Pt;
  switch (n.accessSide) {
    case 'top': p = { x: cx, y: n.y - 1 }; break;
    case 'bottom': p = { x: cx, y: n.y + n.height }; break;
    case 'left': p = { x: n.x - 1, y: cy }; break;
    case 'right': p = { x: n.x + n.width, y: cy }; break;
    default: p = { x: cx, y: cy };
  }
  return { x: clampI(p.x, 0, grid.cols - 1), y: clampI(p.y, 0, grid.rows - 1) };
}

class MinHeap {
  private a: { k: number; v: number }[] = [];
  get size() { return this.a.length; }
  push(k: number, v: number) { const a = this.a; a.push({ k, v }); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p]!.k <= a[i]!.k) break; [a[p], a[i]] = [a[i]!, a[p]!]; i = p; } }
  pop(): number { const a = this.a; const top = a[0]!; const last = a.pop()!; if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l]!.k < a[m]!.k) m = l; if (r < a.length && a[r]!.k < a[m]!.k) m = r; if (m === i) break; [a[m], a[i]] = [a[i]!, a[m]!]; i = m; } } return top.v; }
}

export interface PathResult { points: Pt[]; cells: number; meters: number; blocked: boolean; }
const SQ2 = Math.SQRT2;

/** 8-directional A* (octile heuristic, no corner cutting). Start/goal cells are always treated as walkable. Falls back to a flagged direct line when unreachable. */
export function astar(grid: Grid, start: Pt, goal: Pt, cellSize: number): PathResult {
  const { cols, rows, blocked } = grid;
  const s = start.y * cols + start.x; const g = goal.y * cols + goal.x;
  if (s === g) return { points: [start], cells: 0, meters: 0, blocked: false };
  const free = (x: number, y: number) => x >= 0 && y >= 0 && x < cols && y < rows && (!blocked[y * cols + x] || y * cols + x === s || y * cols + x === g);
  const gScore = new Float64Array(cols * rows).fill(Infinity); const came = new Int32Array(cols * rows).fill(-1); const closed = new Uint8Array(cols * rows);
  const h = (i: number) => { const dx = Math.abs((i % cols) - goal.x), dy = Math.abs(Math.floor(i / cols) - goal.y); return Math.max(dx, dy) + (SQ2 - 1) * Math.min(dx, dy); };
  const open = new MinHeap(); gScore[s] = 0; open.push(h(s), s);
  let found = false;
  while (open.size) {
    const cur = open.pop(); if (closed[cur]) continue; closed[cur] = 1;
    if (cur === g) { found = true; break; }
    const cx = cur % cols, cy = Math.floor(cur / cols);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const nx = cx + dx, ny = cy + dy;
      if (!free(nx, ny)) continue;
      if (dx && dy && (!free(cx + dx, cy) || !free(cx, cy + dy))) continue;
      const ni = ny * cols + nx; if (closed[ni]) continue;
      const ng = gScore[cur]! + (dx && dy ? SQ2 : 1);
      if (ng < gScore[ni]!) { gScore[ni] = ng; came[ni] = cur; open.push(ng + h(ni), ni); }
    }
  }
  if (!found) {
    const d = Math.hypot(goal.x - start.x, goal.y - start.y);
    return { points: [start, goal], cells: d, meters: d * cellSize, blocked: true };
  }
  const cells: Pt[] = []; for (let i = g; i !== -1; i = came[i]!) cells.push({ x: i % cols, y: Math.floor(i / cols) });
  cells.reverse();
  const pts: Pt[] = [cells[0]!];
  for (let i = 1; i < cells.length - 1; i++) {
    const a = cells[i - 1]!, b = cells[i]!, c = cells[i + 1]!;
    if (b.x - a.x !== c.x - b.x || b.y - a.y !== c.y - b.y) pts.push(b);
  }
  pts.push(cells[cells.length - 1]!);
  return { points: pts, cells: gScore[g]!, meters: gScore[g]! * cellSize, blocked: false };
}

export function directPath(a: Pt, b: Pt, cellSize: number): PathResult {
  const d = Math.hypot(b.x - a.x, b.y - a.y); return { points: [a, b], cells: d, meters: d * cellSize, blocked: false };
}

export type RouteMode = 'astar' | 'direct';
export interface SpaghettiOptions { route: RouteMode; operatorIds?: string[]; videoId?: string; cycleFrom?: number; cycleTo?: number; includeOffCycle?: boolean; future?: boolean; }
export interface Trip { operatorId: string; fromNode: string; toNode: string; kind: 'cyclic' | 'offcycle'; meters: number; weight: number; points: Pt[]; blocked: boolean; opId?: string; }
export interface Corridor { a: string; b: string; trips: number; meters: number; baselineMeters?: number; }
export interface Flow { from: string; to: string; kind: 'cyclic' | 'offcycle'; count: number; meters: number; points: Pt[]; blocked: boolean; }
export interface SpaghettiResult {
  trips: Trip[]; flows: Flow[]; corridors: Corridor[]; cycleCount: number; unmappedTrips: number; blockedPaths: number;
  cyclicMeters: number; cyclicPerPiece: number; offCyclePerPiece: number; totalPerPiece: number; perShift: number;
  walkSecPerPiece: number; walkSecPerShift: number; walkingSpeedMps: number;
  tripCount: number; byOperator: Record<string, number>;
  nodeLabels: Record<string, string>;
  pdcaSavedMetersPerPiece?: number;
  simLayoutActive?: boolean;
}

export function blockForNode(layout: ShopfloorLayout, node: string): LayoutBlock | undefined {
  return layout.blocks.find(b => b.refId === node && (b.type === 'station' || b.type === 'location'));
}

export function computeSpaghetti(project: Project, opts: SpaghettiOptions, analysis: Analysis = analyze(project)): SpaghettiResult {
  const future = !!opts.future;
  const simLayoutActive = future && project.kaizen.layoutBlocks !== undefined;
  const layout = simLayoutActive ? { ...project.layout, blocks: project.kaizen.layoutBlocks! } : project.layout;
  const grid = buildGrid(layout); const cs = cellMeters(layout);
  const cache = new Map<string, PathResult>(); let unmapped = 0;
  const nodeLabels: Record<string, string> = {};
  project.stations.forEach(s => (nodeLabels[s.id] = s.name)); project.locations.forEach(l => (nodeLabels[l.id] = l.name));
  const route = (a: string, b: string): PathResult | undefined => {
    const ba = blockForNode(layout, a), bb = blockForNode(layout, b); if (!ba || !bb) return undefined;
    const key = `${a}>${b}`; const hit = cache.get(key); if (hit) return hit;
    const pa = accessCell(ba, grid), pb = accessCell(bb, grid);
    const r = opts.route === 'direct' ? directPath(pa, pb, cs) : astar(grid, pa, pb, cs);
    cache.set(key, r); return r;
  };

  const activeSc = future && project.kaizen.activeScenarioId
    ? (project.kaizen.scenarios ?? []).find(s => s.id === project.kaizen.activeScenarioId)
    : undefined;
  const movesMap = future ? (activeSc ? activeSc.moves : project.kaizen.moves) : undefined;
  const stationIds = new Set(project.stations.map(s => s.id));
  const operatorIds = new Set([...project.operators.map(o => o.id), ...(future ? project.kaizen.virtualBars.map(v => v.id) : [])]);
  const eliminatedOps = new Set<string>();
  if (future) {
    for (const op of project.operations) {
      if (project.kaizen.eliminateMuda && op.scope === 'cyclic' && op.category === 'MUDA') {
        eliminatedOps.add(op.id);
        continue;
      }
      const prev = computeOpKaizen(project, op, 'lrt', analysis, true);
      if (prev.beforeSec > EPS && prev.afterSec <= EPS) eliminatedOps.add(op.id);
    }
  }

  const rawCyc = project.observations.filter(o => validObservation(o)
    && !!project.operations.find(p => p.id === o.operationId && p.scope === 'cyclic')
    && (!opts.videoId || o.videoId === opts.videoId)
    && (opts.cycleFrom === undefined || (o.cycleIndex ?? 0) >= opts.cycleFrom)
    && (opts.cycleTo === undefined || (o.cycleIndex ?? 0) <= opts.cycleTo)
    && (!future || !eliminatedOps.has(o.operationId)));

  const cycMapped = rawCyc.map(o => {
    if (!future) return { obs: o, operatorId: o.operatorId, node: o.locationId ?? o.stationId, stationId: o.stationId };
    const moved = movesMap?.[o.operationId];
    const operatorId = moved && (activeSc || operatorIds.has(moved) || moved.startsWith('sc-op-')) ? moved : o.operatorId;
    const stationId = moved && !activeSc && stationIds.has(moved) ? moved : o.stationId;
    const node = o.locationId ?? stationId;
    return { obs: o, operatorId, node, stationId };
  }).filter(x => !opts.operatorIds || opts.operatorIds.includes(x.operatorId));

  const trips: Trip[] = [];
  const byOp = new Map<string, typeof cycMapped>();
  for (const x of cycMapped) { if (!byOp.has(x.operatorId)) byOp.set(x.operatorId, []); byOp.get(x.operatorId)!.push(x); }
  for (const [operatorId, list] of byOp) {
    list.sort((a, b) => a.obs.videoId.localeCompare(b.obs.videoId) || a.obs.startSec - b.obs.startSec || a.obs.endSec - b.obs.endSec);
    let prev: string | undefined; let prevVideo = '';
    for (const x of list) {
      const node = x.node;
      if (!node) continue;
      if (prev && prev !== node && prevVideo === x.obs.videoId) {
        const r = route(prev, node);
        if (!r) unmapped++; else trips.push({ operatorId, fromNode: prev, toNode: node, kind: 'cyclic', meters: r.meters, weight: 1, points: r.points, blocked: r.blocked });
      }
      prev = node; prevVideo = x.obs.videoId;
    }
  }

  const cycIdx = new Set(cycMapped.map(x => x.obs.cycleIndex).filter((v): v is number => v !== undefined));
  const perOpCount = new Map<string, number>(); for (const x of cycMapped) perOpCount.set(x.obs.operationId, (perOpCount.get(x.obs.operationId) ?? 0) + 1);
  const cycleCount = Math.max(1, cycIdx.size || Math.max(0, ...perOpCount.values()));

  const { taktSec: baseTaktSec, netShiftSec } = computeTakt(project.takt);
  const taktSec = future && activeSc && activeSc.taktSeconds > 0 ? activeSc.taktSeconds : baseTaktSec;
  let offPerPiece = 0;
  if (opts.includeOffCycle !== false) {
    for (const op of project.operations.filter(p => p.scope === 'off_cycle')) {
      if (future && eliminatedOps.has(op.id)) continue;
      const st = analysis.offCycle[op.id]; if (!st) continue;
      const obs = project.observations.filter(o => o.operationId === op.id && !o.excluded);
      const baseOperatorId = mode(obs.map(o => o.operatorId), op.defaultOperatorId) ?? op.defaultOperatorId ?? '';
      const moved = future ? movesMap?.[op.id] : undefined;
      const operatorId = moved && (activeSc || operatorIds.has(moved) || moved.startsWith('sc-op-')) ? moved : baseOperatorId;
      if (opts.operatorIds && operatorId && !opts.operatorIds.includes(operatorId)) continue;
      const baseOrigin = op.frequencyConfig?.originStationId ?? primaryStation(project, { ...op, defaultStationId: op.defaultStationId }) ?? mode(cycMapped.filter(x => x.operatorId === operatorId).map(x => x.stationId));
      const origin = moved && !activeSc && stationIds.has(moved) ? moved : baseOrigin;
      const dest = op.defaultLocationId ?? mode(obs.map(o => o.locationId));
      if (!origin || !dest || origin === dest) continue;
      const out = route(origin, dest); const back = route(dest, origin);
      if (!out || !back) { unmapped++; continue; }
      const w = st.occurrencesPerPiece;
      trips.push({ operatorId, fromNode: origin, toNode: dest, kind: 'offcycle', meters: out.meters, weight: w, points: out.points, blocked: out.blocked, opId: op.id });
      trips.push({ operatorId, fromNode: dest, toNode: origin, kind: 'offcycle', meters: back.meters, weight: w, points: back.points, blocked: back.blocked, opId: op.id });
      offPerPiece += (out.meters + back.meters) * w;
    }
  }

  const topo = resolveEffectiveTopology(project, future, analysis);
  const stWeight = (stId?: string) => {
    if (!stId) return 1;
    const bInfo = topo.stationBranchMap[stId];
    return bInfo && (bInfo.kind === 'or_parallel' || bInfo.kind === 'parallel_lines') ? bInfo.share : 1;
  };
  const cyclicTrips = trips.filter(t => t.kind === 'cyclic');
  const cyclicMeters = cyclicTrips.reduce((s, t) => s + t.meters, 0);
  let cyclicPerPiece = cyclicTrips.reduce((s, t) => s + t.meters * stWeight(t.fromNode), 0) / cycleCount;
  let offCyclePerPiece = offPerPiece;
  let totalPerPiece = cyclicPerPiece + offCyclePerPiece;
  const piecesPerShift = taktSec > 0 ? netShiftSec / taktSec : 0;
  const flowMap = new Map<string, Flow>(); const corMap = new Map<string, Corridor>(); const corPerPiece = new Map<string, number>();
  const byOperator: Record<string, number> = {};
  for (const t of trips) {
    const fk = `${t.kind}|${t.fromNode}>${t.toNode}`; const f = flowMap.get(fk) ?? { from: t.fromNode, to: t.toNode, kind: t.kind, count: 0, meters: 0, points: t.points, blocked: t.blocked };
    f.count += 1; f.meters += t.meters; flowMap.set(fk, f);
    const [a, b] = [t.fromNode, t.toNode].sort(); const ck = `${a}|${b}`; const c = corMap.get(ck) ?? { a: a!, b: b!, trips: 0, meters: 0 };
    c.trips += 1; c.meters += t.meters; corMap.set(ck, c);
    const w = t.kind === 'cyclic' ? stWeight(t.fromNode) / cycleCount : t.weight;
    corPerPiece.set(ck, (corPerPiece.get(ck) ?? 0) + t.meters * w);
    byOperator[t.operatorId] = (byOperator[t.operatorId] ?? 0) + t.meters * w;
  }

  const walkingSpeedMps = Math.max(0.1, project.methodology?.walkingSpeedMps ?? 1.2);
  const corridors = [...corMap.values()];
  let pdcaSavedMetersPerPiece = 0;

  if (future && totalPerPiece > EPS) {
    const baseTotal = totalPerPiece;
    const walkingPdcas = (project.kaizen.pdca ?? []).filter(
      act => act.enabled && (act.source === 'spaghetti' || act.simLink?.kind === 'walking') && act.reductionValue > 0,
    );
    const corSavedMap = new Map<string, number>();
    let unlinkedSavedMeters = 0;
    for (const act of walkingPdcas) {
      const refId = act.simLink?.refId;
      if (refId === 'layout-sim' && simLayoutActive) continue;
      const parts = refId ? refId.split('|') : [];
      const ck = parts.length === 2 && parts[0] && parts[1] ? [parts[0], parts[1]].sort().join('|') : undefined;
      const corBase = ck ? (corPerPiece.get(ck) ?? 0) : 0;
      if (ck && corBase > EPS) {
        const askM = act.reductionMode === 'pct'
          ? corBase * (Math.min(100, Math.max(0, act.reductionValue)) / 100)
          : act.reductionValue * walkingSpeedMps;
        const prevSaved = corSavedMap.get(ck) ?? 0;
        corSavedMap.set(ck, prevSaved + Math.min(Math.max(0, corBase - prevSaved), Math.max(0, askM)));
      } else {
        const askM = act.reductionMode === 'pct'
          ? baseTotal * (Math.min(100, Math.max(0, act.reductionValue)) / 100)
          : act.reductionValue * walkingSpeedMps;
        unlinkedSavedMeters += Math.max(0, askM);
      }
    }

    let corSavedTotal = 0;
    for (const v of corSavedMap.values()) corSavedTotal += v;
    const remainingAfterCor = Math.max(0, baseTotal - corSavedTotal);
    const appliedUnlinked = Math.min(remainingAfterCor, unlinkedSavedMeters);
    pdcaSavedMetersPerPiece = Math.min(baseTotal, corSavedTotal + appliedUnlinked);

    if (pdcaSavedMetersPerPiece > EPS) {
      const overallRatio = Math.max(0, baseTotal - pdcaSavedMetersPerPiece) / baseTotal;
      const unlinkedKeepRatio = remainingAfterCor > EPS ? Math.max(0, remainingAfterCor - appliedUnlinked) / remainingAfterCor : 1;
      for (const c of corridors) {
        const [a, b] = [c.a, c.b].sort(); const ck = `${a}|${b}`;
        const cp = corPerPiece.get(ck) ?? 0;
        const cs = corSavedMap.get(ck) ?? 0;
        const corKeep = cp > EPS ? Math.max(0, cp - cs) / cp : 1;
        c.baselineMeters = c.meters;
        c.meters = Math.max(0, c.meters * corKeep * unlinkedKeepRatio);
      }
      cyclicPerPiece = Math.max(0, cyclicPerPiece * overallRatio);
      offCyclePerPiece = Math.max(0, offCyclePerPiece * overallRatio);
      totalPerPiece = cyclicPerPiece + offCyclePerPiece;
      for (const k of Object.keys(byOperator)) {
        byOperator[k] = Math.max(0, byOperator[k]! * overallRatio);
      }
    }
  }

  const perShift = totalPerPiece * piecesPerShift;
  return {
    trips, flows: [...flowMap.values()], corridors: corridors.sort((x, y) => y.meters - x.meters || y.trips - x.trips), cycleCount, unmappedTrips: unmapped,
    blockedPaths: trips.filter(t => t.blocked).length, cyclicMeters, cyclicPerPiece, offCyclePerPiece, totalPerPiece, perShift,
    walkSecPerPiece: totalPerPiece / walkingSpeedMps, walkSecPerShift: perShift / walkingSpeedMps, walkingSpeedMps,
    tripCount: cyclicTrips.length, byOperator, nodeLabels,
    ...(pdcaSavedMetersPerPiece > EPS ? { pdcaSavedMetersPerPiece } : {}),
    ...(simLayoutActive ? { simLayoutActive: true } : {}),
  };
}

/** Pairwise A* walking time (seconds) between all mapped stations for SWCT and DES. */
export function computeStationWalkMatrix(project: Project, future = false): Record<string, Record<string, number>> {
  const blocks = future && project.kaizen.layoutBlocks !== undefined ? project.kaizen.layoutBlocks : project.layout.blocks;
  const effLayout = blocks === project.layout.blocks ? project.layout : { ...project.layout, blocks };
  const grid = buildGrid(effLayout);
  const cm = cellMeters(effLayout);
  const speed = Math.max(0.1, project.methodology?.walkingSpeedMps ?? 1.2);
  const stBlocks = blocks.filter(b => b.type === 'station' && b.refId);
  const out: Record<string, Record<string, number>> = {};
  for (const a of stBlocks) {
    const idA = a.refId!;
    out[idA] = out[idA] ?? {};
    for (const b of stBlocks) {
      const idB = b.refId!;
      if (idA === idB) { out[idA]![idB] = 0; continue; }
      const pA = accessCell(a, grid);
      const pB = accessCell(b, grid);
      const res = astar(grid, pA, pB, cm);
      out[idA]![idB] = res.meters / speed;
    }
  }
  return out;
}
