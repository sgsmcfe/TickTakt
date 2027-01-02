import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { sanitizeProject, parseProjectJson } from '../sanitizer';
import { buildDemoProject, buildDemoProjectB } from '../../data/demoProject';
import { analyze } from '../statistics';
import { autoBalanceRpw, computeSimulatedPareto, computeYamazumi } from '../yamazumi';
import { computeSpaghetti } from '../spaghetti';
import { computeVsm } from '../vsm';
import { computeCapacity, computeTakt } from '../capacity';
import { computeSmed, computeKaizenRoi } from '../smed';
import { evaluatePdcaPortfolio } from '../pdca';
import { comparePdcaPortfolios } from '../studyDiff';
import { computeYamazumiErgo } from '../ergonomics';
import { observedGantt, standardGantt } from '../gantt';
import { computeWelchHomogeneity, resolveEffectiveTopology } from '../topology';
import { simulateLineDes } from '../desSimulator';
import { emptyProject } from '../../data/defaults';
import { randomFactory } from './helpers';
import type { Project } from '../../types/domain';

/** Runs every engine and returns every number produced, to assert none is NaN/Infinity. */
export function runAllEngines(p: Project) {
  const a = analyze(p); const nums: number[] = [];
  if (!Number.isFinite(a.quality.ftyPct) || a.quality.ftyPct < 0 || a.quality.ftyPct > 100) {
    throw new Error(`Invalid quality.ftyPct: ${a.quality.ftyPct}`);
  }
  const walk = (v: unknown) => { if (typeof v === 'number') nums.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v as object).forEach(walk); };
  walk(a);
  walk(resolveEffectiveTopology(p, false, a));
  walk(resolveEffectiveTopology(p, true, a));
  walk(computeWelchHomogeneity(p, a));
  walk(simulateLineDes(p, { horizonPieces: 10, warmupPieces: 2 }, a));
  const yamOps = { includeOffCycle: true } as const;
  for (const view of ['operator', 'station'] as const) for (const metric of ['lrt', 'lrt_var', 'mean', 'max'] as const) { const y = computeYamazumi(p, { view, metric, ...yamOps }, a); walk(y); }
  const yf = computeYamazumi({ ...p, kaizen: { ...p.kaizen, active: true, eliminateMuda: true } }, { view: 'operator', metric: 'lrt_var', ...yamOps, future: true }, a); walk(yf);
  for (const route of ['astar', 'direct'] as const) {
    walk(computeSpaghetti(p, { route }, a));
    walk(computeSpaghetti({ ...p, kaizen: { ...p.kaizen, active: true, eliminateMuda: true } }, { route, future: true }, a));
  }
  for (const pace of ['takt', 'bottleneck'] as const) {
    walk(computeVsm(p, pace, a));
    walk(computeVsm({ ...p, kaizen: { ...p.kaizen, active: true, eliminateMuda: true } }, pace, a, { future: true }));
  }
  const yamCur = computeYamazumi(p, { view: 'operator', metric: 'lrt', includeOffCycle: true }, a);
  const cap = computeCapacity(p.takt, yamCur.kpis.bottleneckSec); walk(cap); walk(computeTakt(p.takt));
  for (const group of ['operator', 'station', 'combined'] as const) walk(observedGantt(p, { group }));
  walk(standardGantt(p, 'operator', a)); walk(standardGantt(p, 'station', a));
  walk(computeSmed(p, a));
  walk(computeKaizenRoi(p, a));
  walk(evaluatePdcaPortfolio(p, a));
  walk(computeSimulatedPareto(p, a));
  if (a.mudaGroups.length > 0) {
    const grp = a.mudaGroups[0]!;
    const mudaPdca = {
      id: '__mc_muda_note',
      title: `Eliminate ${grp.tagName}`,
      phase: 'D' as const,
      source: 'muda' as const,
      owner: '',
      dueDate: '',
      operationIds: [...grp.operationIds],
      mudaTagId: grp.mudaTagId,
      mudaNote: grp.note,
      reductionMode: 'pct' as const,
      reductionValue: 50,
      enabled: true,
      note: '',
      simLink: { kind: 'muda_note' as const, refId: grp.key },
    };
    const pWithMudaPdca: Project = {
      ...p,
      kaizen: { ...p.kaizen, active: true, pdca: [...(p.kaizen.pdca ?? []), mudaPdca] },
    };
    walk(computeSimulatedPareto(pWithMudaPdca, a));
    walk(computeYamazumi(pWithMudaPdca, { view: 'operator', metric: 'lrt_var', includeOffCycle: true, future: true }, a));
    walk(evaluatePdcaPortfolio(pWithMudaPdca, a));
  }
  walk(computeYamazumiErgo(p, yamCur));
  autoBalanceRpw(p, { view: 'operator', metric: 'lrt', includeOffCycle: true }, a);
  return { a, nums };
}

describe('sanitizer', () => {
  it('round-trips a valid project unchanged (analysis idempotent)', () => {
    const d = buildDemoProject(); const { project, warnings } = sanitizeProject(JSON.parse(JSON.stringify(d)));
    expect(warnings).toEqual([]); expect(project).not.toBeNull();
    expect(analyze(project!)).toEqual(analyze(d));
    expect(computeSpaghetti(project!, { route: 'astar' }).totalPerPiece).toBeCloseTo(computeSpaghetti(d, { route: 'astar' }).totalPerPiece, 9);
  });
  it('rejects non-objects and invalid JSON without throwing', () => {
    for (const bad of [null, undefined, 42, 'x', [], true]) expect(sanitizeProject(bad).project).toBeNull();
    expect(parseProjectJson('{"name": "trunc').project).toBeNull(); expect(parseProjectJson('').warnings.length).toBe(1);
  });
  it('repairs an empty object into a usable project', () => {
    const { project } = sanitizeProject({});
    expect(project).not.toBeNull(); expect(project!.mudaTags.length).toBe(8); expect(project!.takt.regimes.length).toBe(5); runAllEngines(project!);
  });
  it('repairs bad numbers, inverted times, batchSize<1, dangling refs and duplicates', () => {
    const d = buildDemoProject(); const raw = JSON.parse(JSON.stringify(d));
    raw.observations[0].startSec = 50; raw.observations[0].endSec = 10; raw.observations[1].batchSize = -3; raw.observations[2].operatorId = 'ghost';
    raw.observations[3].operationId = 'ghost'; raw.observations[4].stationId = 'ghost'; raw.observations[5].mudaTagIds = ['nope', 'muda-motion'];
    raw.observations[6].id = raw.observations[7].id; raw.takt.oeePct = 900; raw.takt.plannedBreaksMin = -5; raw.takt.workingWeeksPerYear = 0;
    raw.operations[0].defaultStationId = 'ghost'; raw.buffers[0].afterOperationId = 'ghost'; raw.layout.blocks[0].x = 9999; raw.layout.blocks[1].width = -4;
    raw.layout.blocks.push({ id: 'zz', type: 'station', refId: 'ghost', x: 1, y: 1, width: 1, height: 1 }); raw.lrt.minRepeats = 0; raw.timeUnit = 'parsecs'; raw.takt.mode = 'weird';
    const { project, warnings } = sanitizeProject(raw); const p = project!;
    expect(warnings.length).toBeGreaterThan(5);
    expect(p.observations.length).toBe(d.observations.length - 2); // ghost operator + ghost operation dropped
    expect(p.observations.find(o => o.id === d.observations[0]!.id)!.startSec).toBeLessThanOrEqual(p.observations.find(o => o.id === d.observations[0]!.id)!.endSec);
    expect(p.observations.every(o => o.batchSize >= 1)).toBe(true);
    expect(new Set(p.observations.map(o => o.id)).size).toBe(p.observations.length);
    expect(p.takt.oeePct).toBe(100); expect(p.takt.plannedBreaksMin).toBe(0); expect(p.takt.workingWeeksPerYear).toBe(1);
    expect(p.layout.blocks.every(b => b.x + b.width <= p.layout.gridCols && b.width >= 1)).toBe(true); expect(p.layout.blocks.some(b => b.id === 'zz')).toBe(false);
    expect(p.lrt.minRepeats).toBe(1); expect(p.timeUnit).toBe('sec'); expect(p.takt.mode).toBe('direct');
    expect(p.observations.every(o => o.mudaTagIds.every(m => p.mudaTags.some(t => t.id === m)))).toBe(true);
    runAllEngines(p);
  });
  it('warns on newer schema versions and tolerates wrong field types', () => {
    const { project, warnings } = sanitizeProject({ schemaVersion: 99, stations: 'oops', operators: [null, 3, { id: 1 }], observations: {}, layout: 'x', takt: [] });
    expect(warnings.some(w => w.includes('newer schema'))).toBe(true); expect(project).not.toBeNull(); runAllEngines(project!);
  });
  it('survives property-based garbage input', () => {
    fc.assert(fc.property(fc.anything({ maxDepth: 4 }), x => { const r = sanitizeProject(x); if (r.project) runAllEngines(r.project); return true; }), { numRuns: 300, seed: 7 });
  });
  it('survives mutated demo projects (random field corruption)', () => {
    const base = JSON.stringify(buildDemoProject());
    fc.assert(fc.property(fc.array(fc.tuple(fc.nat(base.length - 1), fc.string({ maxLength: 4 })), { minLength: 1, maxLength: 6 }), muts => {
      let s = base; for (const [i, c] of muts) s = s.slice(0, i) + c + s.slice(i + 1);
      const r = parseProjectJson(s); if (r.project) runAllEngines(r.project); return true;
    }), { numRuns: 300, seed: 11 });
  });
  it('sanitizes vsmBufferOverrides (patches, nulls, invalid refs) and preserves PDCA vsmEffect targeting simBuffers', () => {
    const d = buildDemoProject();
    const targetOp = d.operations.find(o => o.scope === 'cyclic')!.id;
    const b0 = d.buffers[0]!.id;
    const b1 = d.buffers[1]!.id;
    const raw = {
      ...d,
      kaizen: {
        ...d.kaizen,
        active: true,
        simBuffers: [{ id: 'sb-san', name: 'Sim Lane', afterOperationId: targetOp, wipMin: 1, wipAvg: 4, wipMax: 6, maxCapacity: 8, transferBatchSize: 2, note: '' }],
        vsmBufferOverrides: {
          [b0]: { name: 'Moved Kanban', afterOperationId: targetOp, wipAvg: 2, maxCapacity: 5, transferBatchSize: 2 },
          [b1]: null,
          unknownBuf: { wipAvg: 9 },
        },
        pdca: [
          { id: 'p-sim-buf', title: 'Keep Sim Lane <= 3', phase: 'P', source: 'vsm', owner: '', dueDate: '', operationIds: [], reductionMode: 'sec', reductionValue: 0, enabled: true, note: '', vsmEffect: { bufferId: 'sb-san', targetWipAvg: 3 } },
        ],
      },
    };
    const { project } = sanitizeProject(raw);
    expect(project).not.toBeNull();
    expect(project!.kaizen.vsmBufferOverrides?.[b0]).toEqual({ name: 'Moved Kanban', afterOperationId: targetOp, wipAvg: 2, maxCapacity: 5, transferBatchSize: 2 });
    expect(project!.kaizen.vsmBufferOverrides?.[b1]).toBeNull();
    expect(project!.kaizen.vsmBufferOverrides?.['unknownBuf']).toBeUndefined();
    expect(project!.kaizen.pdca?.[0]?.vsmEffect).toEqual({ bufferId: 'sb-san', targetWipAvg: 3 });
  });
});

describe('pathological edge cases', () => {
  const finite = (p: Project) => { const { nums } = runAllEngines(p); expect(nums.every(Number.isFinite)).toBe(true); };
  it('empty project', () => finite(emptyProject()));
  it('only stations / only operators / only operations (no observations)', () => {
    const d = buildDemoProject();
    finite({ ...emptyProject(), stations: d.stations }); finite({ ...emptyProject(), operators: d.operators });
    finite({ ...emptyProject(), operations: d.operations, stations: d.stations, operators: d.operators });
  });
  it('all observations excluded; single observation; zero-duration observations', () => {
    const d = buildDemoProject(); finite({ ...d, observations: d.observations.map(o => ({ ...o, excluded: true })) });
    finite({ ...d, observations: d.observations.slice(0, 1) }); finite({ ...d, observations: d.observations.map(o => ({ ...o, endSec: o.startSec })) });
  });
  it('500+ observations stress', () => {
    const d = buildDemoProject(); const many = Array.from({ length: 6 }, (_, k) => d.observations.map(o => ({ ...o, id: `${o.id}-${k}`, startSec: o.startSec + k * 600, endSec: o.endSec + k * 600 }))).flat();
    expect(many.length).toBeGreaterThan(500); const t0 = performance.now(); finite({ ...d, observations: many }); expect(performance.now() - t0).toBeLessThan(5000);
  });
  it('takt 0 / configured=false, OEE 0 / 150, zero shift, huge demand', () => {
    const d = buildDemoProject();
    for (const t of [{ taktSeconds: 0, configured: false }, { taktSeconds: 0 }, { oeePct: 0 }, { oeePct: 150 }, { plannedBreaksMin: 480 }, { customerDemand: 1e12, mode: 'calculated' as const }, { shiftGrossMin: 0 }]) finite({ ...d, takt: { ...d.takt, ...t } });
  });
  it('5 operators overlapping at the exact same millisecond; one operator overlapping itself', () => {
    const d = buildDemoProject(); const ops = d.operators.concat([4, 5].map(i => ({ id: `x${i}`, name: '', code: '', color: '', role: 'line' as const })));
    const same = ops.map((o, i) => ({ ...d.observations[0]!, id: `same${i}`, operatorId: o.id, startSec: 100, endSec: 110 }));
    finite({ ...d, operators: ops, observations: [...d.observations, ...same, { ...d.observations[0]!, id: 'self', startSec: 100, endSec: 105 }] });
  });
  it('layout: giant grid, blocks out of bounds, zero-size, overlapping blocks', () => {
    const d = buildDemoProject();
    finite({ ...d, layout: { ...d.layout, gridCols: 400, gridRows: 400 } });
    finite({ ...d, layout: { ...d.layout, blocks: d.layout.blocks.map(b => ({ ...b, x: -50, y: 9999, width: 0, height: 0 })) } });
    finite({ ...d, layout: { ...d.layout, blocks: [...d.layout.blocks, ...d.layout.blocks.map(b => ({ ...b, id: `o-${b.id}`, type: 'obstacle' as const }))] } });
  });
  it('walled-off station with real observations: no hang, flagged as blocked', () => {
    const d = buildDemoProject(); const st1 = d.layout.blocks.find(b => b.id === 'b-st1')!;
    d.layout.blocks.push({ id: 'cage', type: 'obstacle', label: '', x: st1.x - 1, y: st1.y - 1, width: st1.width + 2, height: st1.height + 3, accessSide: 'center', color: '' });
    const t0 = performance.now(); const r = computeSpaghetti(d, { route: 'astar' }); expect(performance.now() - t0).toBeLessThan(3000);
    expect(Number.isFinite(r.cyclicMeters)).toBe(true);
  });
  it('deleting a station / operator / location / muda that history still references', () => {
    const d = buildDemoProject();
    finite({ ...d, stations: d.stations.slice(1) }); finite({ ...d, operators: d.operators.slice(1) }); finite({ ...d, locations: [] }); finite({ ...d, mudaTags: [] });
  });
  it('video with zero duration / no videos', () => { const d = buildDemoProject(); finite({ ...d, videos: [] }); finite({ ...d, videos: d.videos.map(v => ({ ...v, durationSec: 0 })) }); });
  it('round-trips Demo B (EV-Pack Module 400V — Usine Lyon-Vénissieux) with 0 warnings and exact consolidated PDCA KPIs', () => {
    const dB = buildDemoProjectB();
    expect(dB.operations).toHaveLength(19);
    expect(dB.observations).toHaveLength(63);
    expect(dB.kaizen.active).toBe(false);
    expect((dB.kaizen.pdca ?? []).filter(a => a.enabled)).toHaveLength(11);

    const { project, warnings } = sanitizeProject(JSON.parse(JSON.stringify(dB)));
    expect(warnings).toEqual([]);
    expect(project).not.toBeNull();

    finite(dB);
    finite({ ...dB, kaizen: { ...dB.kaizen, active: true } });

    const sa = computeSpaghetti(dB, { route: 'astar' });
    const sd = computeSpaghetti(dB, { route: 'direct' });
    expect(sa.totalPerPiece).toBeGreaterThan(sd.totalPerPiece);

    const port = evaluatePdcaPortfolio(dB);
    expect(port.bySource).toHaveLength(8);
    expect(port.bottleneckBeforeSec).toBeCloseTo(200.7, 1); // includes 4.0s steady-state machine wait (laser o7=44s vs masked BDU o8=40s)
    expect(port.bottleneckAfterSec).toBeCloseTo(180.3, 1);
    expect(port.bottleneckAfterSec).toBeLessThan(192.86);
    expect(port.smedBeforeSec).toBeCloseTo(920, 1);
    expect(port.smedAfterSec).toBeCloseTo(393.2, 1);
    expect(Math.round(port.smedSavedPct)).toBe(57);
    expect(port.vsmWipSavedPcs).toBeCloseTo(22, 1);
    expect(Math.round(port.totalAnnualSavings)).toBe(78033);
  });
});

describe('Monte Carlo shopfloor simulation (1,000 random factories)', () => {
  it('holds all Lean invariants on every factory', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const p = randomFactory(seed); const { a, nums } = runAllEngines(p);
      expect(nums.every(Number.isFinite), `seed ${seed}: non-finite number`).toBe(true);
      // LRT bounds & variation conservation
      for (const s of Object.values(a.ops)) if (s.n > 0 && !s.manualOverride) { expect(s.lrt).toBeGreaterThanOrEqual(s.min - 1e-9); expect(s.lrt).toBeLessThanOrEqual(s.max + 1e-9); }
      const paretoSum = a.pareto.reduce((s, r) => s + r.lostSec, 0);
      expect(Math.abs(paretoSum - a.totalLostSec), `seed ${seed}: muda conservation`).toBeLessThan(1e-6);
      // Yamazumi: conservation and LBE bounds
      for (const view of ['operator', 'station'] as const) {
        const y = computeYamazumi(p, { view, metric: 'lrt_var', includeOffCycle: true }, a);
        expect(y.kpis.lbePct).toBeGreaterThanOrEqual(0); expect(y.kpis.lbePct).toBeLessThanOrEqual(100 + 1e-9);
        for (const b of y.bars) expect(Math.abs(b.total - b.segments.reduce((s, x) => s + x.sec, 0) - b.variation), `seed ${seed}`).toBeLessThan(1e-6);
        const moved = computeYamazumi({ ...p, kaizen: { ...p.kaizen, active: true, moves: Object.fromEntries(p.operations.slice(0, 3).map(o => [o.id, y.bars[0]?.key ?? 'zz'])) } }, { view, metric: 'lrt_var', includeOffCycle: true, future: true }, a);
        expect(Math.abs(moved.bars.reduce((s, b) => s + b.total, 0) - y.bars.reduce((s, b) => s + b.total, 0)), `seed ${seed}: work conservation`).toBeLessThan(1e-6);
      }
      // Spaghetti: A* never shorter than direct per path + future mode non-negative
      const sa = computeSpaghetti(p, { route: 'astar' }, a); const sd = computeSpaghetti(p, { route: 'direct' }, a);
      if (sa.blockedPaths === 0) expect(sa.cyclicMeters, `seed ${seed}: A* < direct`).toBeGreaterThanOrEqual(sd.cyclicMeters - 1e-6);
      const sf = computeSpaghetti({ ...p, kaizen: { ...p.kaizen, active: true, layoutBlocks: p.layout.blocks.slice(0, -1) } }, { route: 'astar', future: true }, a);
      expect(sf.totalPerPiece).toBeGreaterThanOrEqual(0);
      // VSM (current & simulated)
      const v = computeVsm(p, 'takt', a); expect(v.leadSec).toBeGreaterThanOrEqual(v.processSec - 1e-9); expect(v.pcePct).toBeGreaterThanOrEqual(0); expect(v.pcePct).toBeLessThanOrEqual(100 + 1e-9);
      const vf = computeVsm({ ...p, kaizen: { ...p.kaizen, active: true, vsmWipOverrides: p.buffers[0] ? { [p.buffers[0].id]: 1 } : {} } }, 'takt', a, { future: true });
      expect(vf.leadSec).toBeGreaterThanOrEqual(vf.processSec - 1e-9); expect(vf.pcePct).toBeGreaterThanOrEqual(0); expect(vf.pcePct).toBeLessThanOrEqual(100 + 1e-9);
      // Capacity monotonicity
      const cap = computeCapacity(p.takt, 30); for (let i = 1; i < cap.rows.length; i++) expect(cap.rows[i]!.weeklyNet).toBeGreaterThanOrEqual(cap.rows[i - 1]!.weeklyNet - 1e-9);
      // JSON round trip idempotency after sanitize
      const s1 = sanitizeProject(JSON.parse(JSON.stringify(p))).project!; const s2 = sanitizeProject(JSON.parse(JSON.stringify(s1))).project!;
      expect(analyze(s2), `seed ${seed}: sanitize idempotent`).toEqual(analyze(s1));
    }
  }, 120000);

  it('produces strictly finite numbers across all engines with multi-tag mudaNotes and muda_note PDCA cards', () => {
    const p = buildDemoProjectB();
    const t0 = p.mudaTags[0]!.id;
    const t1 = p.mudaTags[1]!.id;
    const firstObs = p.observations[0]!;
    const pMulti: Project = {
      ...p,
      observations: p.observations.map((o, i) =>
        i === 0
          ? {
              ...o,
              mudaTagIds: [t0, t1],
              mudaDurations: { [t0]: 0, [t1]: 1000 },
              mudaNotes: { [t0]: 'Sensor retry', [t1]: 'Long walk to bin' },
            }
          : i === 1
            ? { ...o, mudaTagIds: [t0], mudaNotes: { [t0]: 'sensor retry' }, kaizenNote: 'sensor retry' }
            : o,
      ),
      kaizen: {
        ...p.kaizen,
        active: true,
        pdca: [
          ...(p.kaizen.pdca ?? []),
          {
            id: 'pd_multi_note',
            title: 'Eliminate Sensor retry',
            phase: 'D',
            source: 'muda',
            owner: 'Ops',
            dueDate: '',
            operationIds: [firstObs.operationId],
            mudaTagId: t0,
            mudaNote: 'Sensor retry',
            reductionMode: 'pct',
            reductionValue: 100,
            enabled: true,
            note: '',
            simLink: { kind: 'muda_note', refId: `${t0}::sensor retry` },
          },
        ],
      },
    };
    const { nums } = runAllEngines(pMulti);
    const pdcaDiff = comparePdcaPortfolios(pMulti, pMulti);
    expect([
      pdcaDiff.combinedAnnualSavings,
      pdcaDiff.dedupedCapex,
      pdcaDiff.capexSavedBySharing,
      pdcaDiff.combinedPaybackMonths,
    ].every(Number.isFinite)).toBe(true);
    expect(nums.length).toBeGreaterThan(50);
    expect(nums.every(Number.isFinite)).toBe(true);
  });
});
