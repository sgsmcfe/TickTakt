import { describe, expect, it } from 'vitest';
import { emptyProject } from '../../data/defaults';
import { addOperation, addOperator, addStation, opHotkeyLetter, opIndexFromKey, opMatchesLoopScope } from '../actions';

describe('Phase 1 >26 ops hotkeys, off_cycle LoopScope, and sequential auto-codes (PR 3)', () => {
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

  it('filters non-SMED off-cycle operations cleanly with loopScope = off_cycle', () => {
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
  });
});
