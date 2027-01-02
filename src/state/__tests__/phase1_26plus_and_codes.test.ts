import { describe, expect, it } from 'vitest';
import { emptyProject } from '../../data/defaults';
import { buildDemoGigaF } from '../../data/demoGigafactory';
import { standardGantt } from '../../engine/gantt';
import { detectTopologySuggestions } from '../../engine/topology';
import { autoBalanceRpw } from '../../engine/yamazumi';
import { MODULE_HELP } from '../../data/moduleHelp';
import { addOperation, addOperator, addStation, captureOps, opHotkeyLetter, opIndexFromKey, opMatchesLoopScope } from '../actions';
import { StudyStore } from '../StudyStore';

describe('Phase 1 >26 ops hotkeys, off_cycle LoopScope, and sequential auto-codes (PR 3 + PR 5)', () => {
  it('maps indices 0..25 to A..Z and 26..51 to Shift+A..Shift+Z', () => {
    expect(opHotkeyLetter(0)).toBe('A');
    expect(opHotkeyLetter(25)).toBe('Z');
    expect(opHotkeyLetter(26)).toBe('⇧A');
    expect(opHotkeyLetter(51)).toBe('⇧Z');
    expect(opHotkeyLetter(52)).toBeUndefined();

    expect(opIndexFromKey('a', false)).toBe(0);
    expect(opIndexFromKey('z', false)).toBe(25);
    expect(opIndexFromKey('A', true)).toBe(26);
    expect(opIndexFromKey('Z', true)).toBe(51);
    expect(opIndexFromKey('1', false)).toBe(-1);
  });

  it('filters non-SMED off-cycle operations cleanly with loopScope = off_cycle and separates OFFCYCLE vs SMED in captureOps', () => {
    let p = emptyProject('Loop Test');
    const cyc = addOperation(p, { name: 'Assemble', scope: 'cyclic', category: 'VA' });
    p = cyc.project;
    const off = addOperation(p, { name: 'Reload tray', scope: 'off_cycle', category: 'NNVA', frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 10, timeIntervalSec: 0 } });
    p = off.project;
    const smed = addOperation(p, { name: 'Change die', scope: 'off_cycle', smedType: 'internal', category: 'NNVA', frequencyConfig: { mode: 'per_changeover', piecesInterval: 200, timeIntervalSec: 0 } });
    p = smed.project;

    expect(opMatchesLoopScope(cyc.op, 'off_cycle')).toBe(false);
    expect(opMatchesLoopScope(off.op, 'off_cycle')).toBe(true);
    expect(opMatchesLoopScope(smed.op, 'off_cycle')).toBe(false);
    expect(opMatchesLoopScope(smed.op, 'smed')).toBe(true);

    const onlyOff = captureOps(p, 'all', undefined, false, undefined, false, { categories: ['OFFCYCLE'] });
    expect(onlyOff.map(o => o.id)).toEqual([off.op.id]);

    const onlySmed = captureOps(p, 'all', undefined, false, undefined, false, { categories: ['SMED'] });
    expect(onlySmed.map(o => o.id)).toEqual([smed.op.id]);
  });

  it('generates clean sequential auto-codes ST1..STN, OP1..OPN, and WS1 for Water Spiders', () => {
    let p = emptyProject('Codes Test');
    const s1 = addStation(p, 'Laser Weld'); p = s1.project;
    const s2 = addStation(p, 'Laser Inspect'); p = s2.project;
    expect(s1.item.code).toBe('ST1');
    expect(s2.item.code).toBe('ST2');

    const o1 = addOperator(p, 'Alice', 'line'); p = o1.project;
    const o2 = addOperator(p, 'Bob', 'line'); p = o2.project;
    const ws = addOperator(p, 'Charlie', 'support'); p = ws.project;
    expect(o1.item.code).toBe('OP1');
    expect(o2.item.code).toBe('OP2');
    expect(ws.item.code).toBe('WS1');

    const e1 = addOperation(p, { name: 'Step A', scope: 'cyclic' }); p = e1.project;
    const e2 = addOperation(p, { name: 'Step B', scope: 'cyclic' }); p = e2.project;
    expect(e1.op.code).toBe('E1');
    expect(e2.op.code).toBe('E2');

    // Legacy OP1..OPn codes on existing cyclic operations are preserved on reorder/add
    let legacy = emptyProject('Legacy');
    legacy = addOperation(legacy, { name: 'Old 1', code: 'OP1', scope: 'cyclic' }).project;
    legacy = addOperation(legacy, { name: 'Old 2', code: 'OP2', scope: 'cyclic' }).project;
    const e3 = addOperation(legacy, { name: 'New 3', scope: 'cyclic' });
    expect(e3.project.operations.find(o => o.name === 'Old 1')?.code).toBe('OP1');
    expect(e3.project.operations.find(o => o.name === 'Old 2')?.code).toBe('OP2');
    expect(e3.op.code).toBe('E3');
  });

  it('resets activeStationId/activeLocationId on resetCaptureContextAndFilters and remaps hotkeyOps on custom Loop', () => {
    const store = new StudyStore();
    store.loadDemo();
    const stId = store.getSnapshot().project.stations[0]!.id;
    const locId = store.getSnapshot().project.locations[0]?.id;
    store.setActive({ activeStationId: stId, activeLocationId: locId });
    store.setUiFlag({ loopScope: 'off_cycle' });

    const offLoop = store.hotkeyOps();
    expect(offLoop.every(o => o.scope === 'off_cycle')).toBe(true);

    store.resetCaptureContextAndFilters();
    const uiAfter = store.getSnapshot().ui;
    expect(uiAfter.activeOperatorId).toBeUndefined();
    expect(uiAfter.activeStationId).toBeUndefined();
    expect(uiAfter.activeLocationId).toBeUndefined();
    expect(uiAfter.loopScope).toBe('cyclic');
  });

  it('provides French-free English titleEn/detailEn on all topology suggestions', () => {
    const sugs = detectTopologySuggestions(buildDemoGigaF());
    for (const s of sugs) {
      const enTitle = s.titleEn ?? s.title;
      const enDetail = s.detailEn ?? s.detail;
      expect(enTitle).not.toMatch(/détecté|Chevauchement|opérateurs|Activer/i);
      expect(enDetail).not.toMatch(/détecté|Chevauchement|opérateurs|Activer/i);
    }
  });

  it('does not fall back to OP1 for MACHINE ops without defaultOperatorId and propagates T0 parallelCount in gantt & yamazumi', () => {
    const store = new StudyStore();
    store.loadDemo();
    const machOp = { ...store.getSnapshot().project.operations[0]!, category: 'MACHINE' as const, defaultOperatorId: undefined };
    expect(store.resolveOperatorId(machOp)).toBe('');

    const demoF = buildDemoGigaF();
    const t0Gantt = standardGantt(demoF, 'station', undefined, { future: false });
    const parLane = t0Gantt.lanes.find(l => l.label.includes('×'));
    expect(parLane).toBeDefined();

    const rpwMoves = autoBalanceRpw(demoF, { view: 'operator', metric: 'lrt' });
    expect(Object.keys(rpwMoves).length).toBeGreaterThan(0);
  });

  it('realignObservationsToDefaults realigns stale stationId/operatorId on observations and supports undo', () => {
    const store = new StudyStore();
    store.newProject('Realign Test');
    store.commit(p => {
      let cur = addStation(p, 'Poste 1').project;
      cur = addOperator(cur, 'Opérateur 1').project;
      cur = addStation(cur, 'Poste 2').project;
      cur = addOperator(cur, 'Opérateur 2').project;
      cur = addOperation(cur, {
        name: 'Op 1',
        scope: 'cyclic',
        category: 'VA',
        defaultStationId: cur.stations[0]!.id,
        defaultOperatorId: cur.operators[0]!.id,
      }).project;
      return cur;
    });
    const st1 = store.getSnapshot().project.stations[0]!.id;
    const op1 = store.getSnapshot().project.operators[0]!.id;
    const st2 = store.getSnapshot().project.stations[1]!.id;
    const op2 = store.getSnapshot().project.operators[1]!.id;
    const opId = store.getSnapshot().project.operations[0]!.id;

    // Import observation while operation still points to ST1 / OP1
    store.commit(p => ({
      ...p,
      observations: [
        ...p.observations,
        {
          id: 'obs-realign-1',
          videoId: 'live-session',
          operationId: opId,
          stationId: st1,
          operatorId: op1,
          startSec: 0,
          endSec: 12.5,
          batchMode: 'one_piece',
          batchSize: 1,
          mudaTagIds: [],
          kaizenNote: '',
          excluded: false,
        },
      ],
    }));
    const obsBefore = store.getSnapshot().project.observations[0]!;
    expect(obsBefore.stationId).toBe(st1);

    // Now reassign operation defaults to ST2 / OP2 and realign observations
    store.commit(p => ({
      ...p,
      operations: p.operations.map(o => (o.id === opId ? { ...o, defaultStationId: st2, defaultOperatorId: op2 } : o)),
    }));
    const updatedCount = store.realignObservationsToDefaults();
    expect(updatedCount).toBe(1);
    const obsAfter = store.getSnapshot().project.observations[0]!;
    expect(obsAfter.stationId).toBe(st2);
    expect(obsAfter.operatorId).toBe(op2);

    // Undo restores previous observation assignment
    store.undo();
    const obsUndone = store.getSnapshot().project.observations[0]!;
    expect(obsUndone.stationId).toBe(st1);
    expect(obsUndone.operatorId).toBe(op1);
  });

  it('MODULE_HELP contains zero banned internal code identifiers', () => {
    const banned = /sameProcessAsOpId|simFallbackSec|project\.kaizen|project\.observations|stationParallel\[|walkingSpeedMps|LRT_op/;
    for (const [key, mod] of Object.entries(MODULE_HELP)) {
      const frText = JSON.stringify(mod.fr);
      const enText = JSON.stringify(mod.en);
      expect(frText, `${key}.fr contains banned internal identifier`).not.toMatch(banned);
      expect(enText, `${key}.en contains banned internal identifier`).not.toMatch(banned);
    }
  });
});
