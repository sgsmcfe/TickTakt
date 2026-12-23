import type {
  ErgoAssessment,
  LayoutBlock,
  Observation,
  Operation,
  PdcaAction,
  Project,
  WipBuffer,
} from '../types/domain';
import { SCHEMA_VERSION } from '../types/domain';
import {
  BUILTIN_MUDA,
  defaultGovernance,
  defaultKaizen,
  defaultLrt,
  defaultMethodology,
  defaultTakt,
} from './defaults';
import { mulberry32 } from './demoProject';

export const DEMO_PRO_PROJECT_ID = 'demo-aerodrive-800v';
export const DEMO_PRO_VIDEO_ID = 'ad-vid1';
export const DEMO_PRO_LIVE_ID = 'ad-live1';

/**
 * Flagship Industrial Showcase ("AeroDrive e-Axle 800V — Mulhouse Plant"):
 * Exercises all 16 views & advanced engines:
 * - 6 stations (converging multi-branch PERT ST1 + ST2 -> ST3 Fixed Monument -> ST4 Parallel x2 -> ST5 -> ST6 Batch x4)
 * - 5 operators (incl. Shared Baton Zone on ST3 & Water Spider candidate off-cycle logistics)
 * - 6 Mixed-Model variants (Base 400V, Perf 800V, AWD Dual, Export Cold, Heavy Duty, Fleet Spec)
 * - 12 cycles (~180 observations) with Batch x4, interrupted multi-segments (segmentGroupId),
 *   Basic MOST at N = 0, steady-state & 1/3 periodic machine masking, 3 Tukey/Grubbs outliers,
 *   and 2 recurring (Muda + Note) root-cause groups populating #muda-groups-panel
 * - 24 SMED changeover micro-operations (Video + Live + Estimate) across 3 Pit-Crew teams + EPEI
 * - 2 critical REBA >= 11/15 postures, complete TWI SOP cards, 2 A* obstacles, 3 WIP buffers (1 overflowing)
 * - 14 consolidated Master PDCA cards spanning all Lean sources with zero double counting
 */
export function buildDemoAeroDrive(opts: { withKaizen?: boolean } = {}): Project {
  const rnd = mulberry32(800);

  const stations = [
    { id: 'ad-st1', name: 'ST1 Stator Sub-Assembly', code: 'ST1', color: '#1746a2', order: 1 },
    { id: 'ad-st2', name: 'ST2 Inverter Sub-Assembly', code: 'ST2', color: '#0369a1', order: 2 },
    {
      id: 'ad-st3',
      name: 'ST3 Housing Marriage (Baton)',
      code: 'ST3',
      color: '#0f766e',
      order: 3,
      sharedOperatorIds: ['ad-op3', 'ad-op4'],
    },
    { id: 'ad-st4', name: 'ST4 Dyno & NVH Bench', code: 'ST4', color: '#b45309', order: 4 },
    { id: 'ad-st5', name: 'ST5 HV Flash & Leak Test', code: 'ST5', color: '#0d7f4d', order: 5 },
    { id: 'ad-st6', name: 'ST6 EOL Pack (Batch x4)', code: 'ST6', color: '#555047', order: 6 },
  ];

  const operators = [
    { id: 'ad-op1', name: 'OP1 · Stator', code: 'OP1', color: '#1746a2', role: 'line' as const, defaultStationId: 'ad-st1' },
    { id: 'ad-op2', name: 'OP2 · Inverter', code: 'OP2', color: '#0369a1', role: 'line' as const, defaultStationId: 'ad-st2' },
    { id: 'ad-op3', name: 'OP3 · Marriage', code: 'OP3', color: '#c81e1e', role: 'line' as const, defaultStationId: 'ad-st3' },
    { id: 'ad-op4', name: 'OP4 · Dyno/HV', code: 'OP4', color: '#0d7f4d', role: 'line' as const, defaultStationId: 'ad-st4' },
    { id: 'ad-op5', name: 'OP5 · Test/Pack', code: 'OP5', color: '#0f766e', role: 'line' as const, defaultStationId: 'ad-st5' },
  ];

  const locations = [
    { id: 'ad-loc1', name: 'Stator Rack A', code: 'RK-ST', kind: 'rack' as const, isOffProcess: false, color: '#1746a2' },
    { id: 'ad-loc2', name: 'Inverter Supermarket', code: 'SUP-INV', kind: 'supermarket' as const, isOffProcess: true, color: '#b45309' },
    { id: 'ad-loc3', name: 'Packaging & Export Zone', code: 'PKG-Z', kind: 'buffer' as const, isOffProcess: true, color: '#0f766e' },
  ];

  const criticalErgo: ErgoAssessment = {
    trunk: 4, neck: 2, legs: 2, force: 3, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 2, activity: 1,
    note: '26 kg stator/housing transfer — install articulated zero-gravity hoist',
  };
  const highErgo: ErgoAssessment = {
    trunk: 3, neck: 2, legs: 2, force: 3, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 2, activity: 1,
    note: 'Overhead torque on HV busbar — add counterbalanced arm',
  };
  const neutralErgo: ErgoAssessment = {
    trunk: 1, neck: 1, legs: 1, force: 0, upperArm: 2, lowerArm: 1, wrist: 1, coupling: 0, activity: 0,
    note: 'Neutral posture within ergonomic comfort envelope',
  };

  const cyclicOps: Operation[] = [
    // Branch A: ST1 Stator Sub-Assembly
    {
      id: 'ad-o1', sequenceOrder: 1, name: 'Load 26 kg Stator Core onto Jig', code: 'OP01', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st1', defaultOperatorId: 'ad-op1', defaultLocationId: 'ad-loc1',
      defaultMudaTagIds: [], kaizenNote: '26 kg manual lift (REBA 11) — add hoist assist', ergo: criticalErgo,
      sop: {
        keyPoints: 'Engage dual lift pins on stator flange and seat flush against ST1 datum.',
        reasons: 'Prevent lamination damage and lumbar overload.',
        safetyNotes: 'Cut-resistant gloves + S3 footwear mandatory; 26 kg load.',
        qualityCheck: 'Verify datum pin flushness (< 0.2 mm gap).',
        toolsAndParts: 'Stator core 800V, ST1 indexing cradle',
      },
    },
    {
      id: 'ad-o2', sequenceOrder: 2, name: 'Press Bearings & Thermal Paste', code: 'OP02', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st1', defaultOperatorId: 'ad-op1',
      defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['ad-o1'], ergo: neutralErgo,
    },
    {
      id: 'ad-o3', sequenceOrder: 3, name: 'Route Phase Busbar & Resolver', code: 'OP03', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st1', defaultOperatorId: 'ad-op1',
      defaultMudaTagIds: [], kaizenNote: 'Interrupted segment test on harness clip', predecessorIds: ['ad-o2'],
    },
    // Branch B: ST2 Inverter Sub-Assembly (parallel PERT feeder converging into ST3)
    {
      id: 'ad-o4', sequenceOrder: 4, name: 'Pick SiC Inverter Module from Supermarket', code: 'OP04', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st2', defaultOperatorId: 'ad-op2', defaultLocationId: 'ad-loc2',
      defaultMudaTagIds: [], kaizenNote: 'Walk around central pillar — candidate for point-of-use kitting',
    },
    {
      id: 'ad-o5', sequenceOrder: 5, name: 'Mount DC-Link Capacitor & Cooling Plate', code: 'OP05', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st2', defaultOperatorId: 'ad-op2',
      defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['ad-o4'], ergo: neutralErgo,
    },
    {
      id: 'ad-o6', sequenceOrder: 6, name: 'Torque 8 HV Busbar Studs', code: 'OP06', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st2', defaultOperatorId: 'ad-op2',
      defaultMudaTagIds: [], kaizenNote: 'Recurring missing socket waste — install shadow board', predecessorIds: ['ad-o5'], ergo: highErgo,
      sop: {
        keyPoints: 'Torque studs 1-8 in star sequence at 14 N·m with angle check.',
        reasons: 'Prevent HV joint thermal runaway under 800V load.',
        safetyNotes: 'Insulated 1000V DC torque spindle (IEC 60900).',
        qualityCheck: 'PLC green OK signal on all 8 spindles.',
        toolsAndParts: 'DC nutrunner 14 N·m, M6 busbar nuts (x8)',
      },
    },
    // Convergence ST3: Housing Marriage (Fixed Monument + Baton Zone OP3 <-> OP4)
    {
      id: 'ad-o7', sequenceOrder: 7, name: 'Mate Stator & Inverter into Cast Housing', code: 'OP07', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st3', defaultOperatorId: 'ad-op3',
      defaultMudaTagIds: [], kaizenNote: 'Fixed hydraulic press monument; convergence of ST1 + ST2 branches',
      predecessorIds: ['ad-o3', 'ad-o6'], fixedStation: true,
      sop: {
        keyPoints: 'Align stator keyway with cast housing guide, verify O-ring seating before closing press.',
        reasons: 'Convergence step joining both feeder sub-assemblies.',
        safetyNotes: 'Two-hand anti-tie-down press activation.',
        qualityCheck: 'Press force-displacement curve inside green envelope.',
        toolsAndParts: '60 kN servo press ST3, EPDM main seal',
      },
    },
    {
      id: 'ad-o8', sequenceOrder: 8, name: 'Automatic Servo-Press & Bolt Rundown', code: 'OP08', scope: 'cyclic', category: 'MACHINE',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st3', defaultOperatorId: 'ad-op3',
      defaultMudaTagIds: [], kaizenNote: 'Auto cycle masking OP09 preparation', predecessorIds: ['ad-o7'], fixedStation: true,
    },
    {
      id: 'ad-o9', sequenceOrder: 9, name: 'Pre-Kit Next Gasket & Harness Clips', code: 'OP09', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st3', defaultOperatorId: 'ad-op3',
      defaultMudaTagIds: [], kaizenNote: '100% masked behind ST3 automatic press OP08', maskedByMachineOpId: 'ad-o8',
    },
    {
      id: 'ad-o10', sequenceOrder: 10, name: 'Rework Burred Connector Housing', code: 'OP10', scope: 'cyclic', category: 'MUDA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st3', defaultOperatorId: 'ad-op3',
      defaultMudaTagIds: ['muda-defects'], kaizenNote: 'Supplier casting flash — eliminate via mold maintenance', predecessorIds: ['ad-o8'],
    },
    // ST4: Dyno & NVH Bench (parallel station candidate)
    {
      id: 'ad-o11', sequenceOrder: 11, name: 'Automated Dyno & NVH Acoustic Run', code: 'OP11', scope: 'cyclic', category: 'MACHINE',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st4', defaultOperatorId: 'ad-op4',
      defaultMudaTagIds: [], kaizenNote: 'Candidate for parallel x2 bench in Simulation', predecessorIds: ['ad-o10'],
    },
    {
      id: 'ad-o12', sequenceOrder: 12, name: 'Periodic Gear Oil Sample Check (1/3 Masked)', code: 'OP12', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st4', defaultOperatorId: 'ad-op4',
      defaultMudaTagIds: [], kaizenNote: 'Performed behind dyno 1 every 3 cycles (maskedEveryK = 3)',
      maskedByMachineOpId: 'ad-o11', maskedEveryK: 3, maskedFrequencyRatio: 1 / 3, predecessorIds: ['ad-o10'],
    },
    // ST5: HV Flash & Helium Leak Test + Basic MOST N=0 operation
    {
      id: 'ad-o13', sequenceOrder: 13, name: 'HV 3.5 kV Insulation & Helium Leak Test', code: 'OP13', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st5', defaultOperatorId: 'ad-op5',
      defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['ad-o11'],
    },
    {
      id: 'ad-o14', sequenceOrder: 14, name: 'Apply Laser QR Label & Cap Plugs (MOST N=0)', code: 'OP14', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ad-st5', defaultOperatorId: 'ad-op5',
      defaultMudaTagIds: [], kaizenNote: 'Engineered via Basic MOST (N = 0 timed cycles): A1 B0 G1 A1 B0 P3 A0 x 2 = 21.6 s fallback',
      mostCode: 'A3 B0 G3 A3 B0 P6 A0', manualLrtOverrideSec: undefined, predecessorIds: ['ad-o13'],
    },
    // ST6: EOL Pack Batch x4
    {
      id: 'ad-o15', sequenceOrder: 15, name: 'Palletize & Strap Export Crate (Batch x4)', code: 'OP15', scope: 'cyclic', category: 'VA',
      batchMode: 'batch', defaultBatchSize: 4, defaultStationId: 'ad-st6', defaultOperatorId: 'ad-op5', defaultLocationId: 'ad-loc3',
      defaultMudaTagIds: [], kaizenNote: 'Batch of 4 axles per export crate', predecessorIds: ['ad-o14'],
    },
  ];

  // Off-cycle logistics (Water Spider candidates)
  const offCycleOps: Operation[] = [
    {
      id: 'ad-off1', sequenceOrder: 16, name: 'Replenish Stator & Housing Pallets', code: 'OFF1', scope: 'off_cycle', category: 'NNVA',
      batchMode: 'periodic', defaultBatchSize: 1, defaultStationId: 'ad-st1', defaultOperatorId: 'ad-op3', defaultLocationId: 'ad-loc1',
      defaultMudaTagIds: ['muda-transport'], kaizenNote: 'Delegate to Water Spider milk-run',
      frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 16, timeIntervalSec: 3600, manualDurationSec: 220, originStationId: 'ad-st3' },
    },
    {
      id: 'ad-off2', sequenceOrder: 17, name: 'Restock Inverter Kanban Totes', code: 'OFF2', scope: 'off_cycle', category: 'NNVA',
      batchMode: 'periodic', defaultBatchSize: 1, defaultStationId: 'ad-st2', defaultOperatorId: 'ad-op2', defaultLocationId: 'ad-loc2',
      defaultMudaTagIds: ['muda-transport'], kaizenNote: 'Delegate to Water Spider milk-run',
      frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 20, timeIntervalSec: 3600, manualDurationSec: 185, originStationId: 'ad-st2' },
    },
    {
      id: 'ad-off3', sequenceOrder: 18, name: 'Clear Empty Crates & Shift 5S Audit', code: 'OFF3', scope: 'off_cycle', category: 'NNVA',
      batchMode: 'periodic', defaultBatchSize: 1, defaultStationId: 'ad-st6', defaultOperatorId: 'ad-op5', defaultLocationId: 'ad-loc3',
      defaultMudaTagIds: [], kaizenNote: '',
      frequencyConfig: { mode: 'per_time_interval', piecesInterval: 1, timeIntervalSec: 28800, manualDurationSec: 480, originStationId: 'ad-st6' },
    },
  ];

  // 24 SMED changeover micro-operations (400V -> 800V full line changeover, ~1,680s -> ~510s with 3 Pit-Crew teams)
  const smedDefs: { name: string; dur: number; st: string; op: string; mode: 'video' | 'live' | 'est'; note: string }[] = [
    { name: 'Stop line & lock out ST3 servo press', dur: 45, st: 'ad-st3', op: 'ad-op3', mode: 'video', note: 'Standardize LOTO key station' },
    { name: 'Purge residual 400V stators from ST1', dur: 65, st: 'ad-st1', op: 'ad-op1', mode: 'video', note: 'Parallelize with Crew 2' },
    { name: 'Stage 800V fixture cart beside ST3', dur: 110, st: 'ad-st3', op: 'ad-op3', mode: 'est', note: 'Externalize (OED) before changeover' },
    { name: 'Pre-heat 800V bearing induction ring', dur: 135, st: 'ad-st1', op: 'ad-op1', mode: 'est', note: 'Externalize (OED) on mobile pre-heater' },
    { name: 'Unbolt 400V stator cradle pins (8x M10)', dur: 82, st: 'ad-st1', op: 'ad-op1', mode: 'video', note: 'Quarter-turn cam clamps (-50%)' },
    { name: 'Swap ST1 stator locating blocks', dur: 74, st: 'ad-st1', op: 'ad-op1', mode: 'video', note: 'Zero-point quick plate' },
    { name: 'Swap ST2 inverter ESD nest', dur: 68, st: 'ad-st2', op: 'ad-op2', mode: 'live', note: 'Crew 2 parallel' },
    { name: 'Change DC nutrunner socket 10mm -> 13mm', dur: 42, st: 'ad-st2', op: 'ad-op2', mode: 'live', note: 'Dedicated color-coded spindle' },
    { name: 'Load 800V SiC kitting tray at ST2', dur: 95, st: 'ad-st2', op: 'ad-op2', mode: 'est', note: 'Externalize (OED) via Water Spider' },
    { name: 'Release ST3 press upper bolster clamps', dur: 78, st: 'ad-st3', op: 'ad-op3', mode: 'video', note: 'Hydraulic quick-lock' },
    { name: 'Extract 400V press punch die onto cart', dur: 88, st: 'ad-st3', op: 'ad-op3', mode: 'video', note: 'Roller transfer rails' },
    { name: 'Insert 800V press punch die & index', dur: 92, st: 'ad-st3', op: 'ad-op3', mode: 'video', note: 'Poka-yoke dowel pins' },
    { name: 'Lock ST3 hydraulic clamps & zero Z-axis', dur: 64, st: 'ad-st3', op: 'ad-op3', mode: 'live', note: 'Preset HMI height stop (-40%)' },
    { name: 'Swap ST4 dyno spline adapter coupling', dur: 85, st: 'ad-st4', op: 'ad-op4', mode: 'live', note: 'Crew 3 parallel' },
    { name: 'Connect 800V cooling glycol quick-coupler', dur: 54, st: 'ad-st4', op: 'ad-op4', mode: 'live', note: 'Dripless Staubli coupling' },
    { name: 'Load 800V NVH acoustic reference profile', dur: 48, st: 'ad-st4', op: 'ad-op4', mode: 'live', note: 'Barcode auto-recipe' },
    { name: 'Switch ST5 HV harness to 3.5 kV probes', dur: 72, st: 'ad-st5', op: 'ad-op5', mode: 'live', note: 'Crew 3 parallel' },
    { name: 'Verify helium sniffer zero calibration', dur: 58, st: 'ad-st5', op: 'ad-op5', mode: 'est', note: 'Auto-zero in background' },
    { name: 'Stage 800V export crates & foam inserts', dur: 105, st: 'ad-st6', op: 'ad-op5', mode: 'est', note: 'Externalize (OED) before changeover' },
    { name: 'Update MES traveler & printer ribbon', dur: 52, st: 'ad-st6', op: 'ad-op5', mode: 'est', note: 'Externalize (OED)' },
    { name: 'Run dry-cycle press interlock check', dur: 38, st: 'ad-st3', op: 'ad-op3', mode: 'video', note: 'Crew 1' },
    { name: 'Produce 1st-off 800V pilot axle', dur: 76, st: 'ad-st3', op: 'ad-op3', mode: 'video', note: 'Crew 1' },
    { name: 'CMM quick gauge check on 1st-off axle', dur: 84, st: 'ad-st5', op: 'ad-op5', mode: 'est', note: 'Go/no-go gauge (-35%)' },
    { name: 'Sign off green card & release full line', dur: 34, st: 'ad-st5', op: 'ad-op5', mode: 'live', note: 'Crew 3' },
  ];

  const smedOps: Operation[] = smedDefs.map((s, idx) => ({
    id: `ad-sm${idx + 1}`,
    sequenceOrder: 19 + idx,
    name: s.name,
    code: `SM${String(idx + 1).padStart(2, '0')}`,
    scope: 'off_cycle',
    category: 'NNVA',
    batchMode: 'periodic',
    defaultBatchSize: 1,
    defaultStationId: s.st,
    defaultOperatorId: s.op,
    defaultMudaTagIds: [],
    kaizenNote: s.note,
    smedType: 'internal',
    smedCrewIndex: 1,
    frequencyConfig: {
      mode: 'per_changeover',
      piecesInterval: 180,
      timeIntervalSec: 7200,
      ...(s.mode === 'est' ? { manualDurationSec: s.dur } : {}),
    },
  }));

  const operations: Operation[] = [...cyclicOps, ...offCycleOps, ...smedOps];

  // Base cyclic durations (Takt = 145.0s; ST3/OP3 bottleneck ~162s > Takt)
  const baseDur: Record<string, number> = {
    'ad-o1': 36, 'ad-o2': 44, 'ad-o3': 48,
    'ad-o4': 32, 'ad-o5': 46, 'ad-o6': 52,
    'ad-o7': 54, 'ad-o8': 56, 'ad-o9': 34, 'ad-o10': 24,
    'ad-o11': 84, 'ad-o12': 36,
    'ad-o13': 78,
    // ad-o14 intentionally has 0 timed observations (Basic MOST N=0 fallback!)
    'ad-o15': 112, // Batch of 4 => 28 s/pc
  };

  const observations: Observation[] = [];
  const CYCLES = 12;
  let videoT = 2;

  for (let cyc = 0; cyc < CYCLES; cyc++) {
    for (const op of cyclicOps) {
      if (op.id === 'ad-o14') continue; // N=0 Basic MOST fallback!
      if (op.id === 'ad-o15' && (cyc + 1) % 4 !== 0) continue; // Batch x4 every 4th piece

      const base = baseDur[op.id] ?? 30;
      const noise = (rnd() - 0.5) * 2.4;
      let extra = 0;
      const mudaTagIds: string[] = op.category === 'MUDA' ? ['muda-defects'] : [];
      const mudaDurations: Record<string, number> = {};
      const mudaNotes: Record<string, string> = {};
      let kaizenNote = '';

      // Recurring Muda+Note Group #1 (6 occurrences on ad-o7: "HV connector latch binding")
      if (op.id === 'ad-o7' && [1, 3, 4, 6, 8, 10].includes(cyc)) {
        extra = 12.5 + (cyc % 3) * 1.4;
        mudaTagIds.push('muda-defects');
        mudaDurations['muda-defects'] = +extra.toFixed(1);
        mudaNotes['muda-defects'] = 'HV connector latch binding';
        kaizenNote = 'HV connector latch binding';
      }
      // Recurring Muda+Note Group #2 (4 occurrences on ad-o6: "Torque socket missing from rack")
      if (op.id === 'ad-o6' && [2, 5, 7, 11].includes(cyc)) {
        extra = 9.2 + (cyc % 2) * 1.8;
        mudaTagIds.push('muda-motion');
        mudaDurations['muda-motion'] = +extra.toFixed(1);
        mudaNotes['muda-motion'] = 'Torque socket missing from rack';
        kaizenNote = 'Torque socket missing from rack';
      }
      // 3 Tukey/Grubbs statistical outliers
      if (op.id === 'ad-o2' && cyc === 9) extra = 26.0;
      if (op.id === 'ad-o5' && cyc === 10) extra = 29.5;
      if (op.id === 'ad-o13' && cyc === 11) extra = 34.0;

      const dur = Math.max(4, +(base + noise + extra).toFixed(1));

      // Interrupted multi-segment execution on ad-o3 (cycles 2 & 7)
      if (op.id === 'ad-o3' && (cyc === 2 || cyc === 7)) {
        const segId = `seg-irq-${cyc}`;
        const part1 = +(dur * 0.55).toFixed(1);
        const part2 = +(dur - part1).toFixed(1);
        observations.push({
          id: `ad-obs-${op.id}-${cyc}-a`,
          videoId: DEMO_PRO_VIDEO_ID,
          operationId: op.id,
          operatorId: op.defaultOperatorId!,
          stationId: op.defaultStationId,
          locationId: op.defaultLocationId,
          startSec: +videoT.toFixed(1),
          endSec: +(videoT + part1).toFixed(1),
          batchMode: 'one_piece',
          batchSize: 1,
          mudaTagIds: [],
          segmentGroupId: segId,
          kaizenNote: 'Interrupted segment 1/2',
          excluded: false,
          cycleIndex: cyc,
        });
        videoT += part1 + 3.5;
        observations.push({
          id: `ad-obs-${op.id}-${cyc}-b`,
          videoId: DEMO_PRO_VIDEO_ID,
          operationId: op.id,
          operatorId: op.defaultOperatorId!,
          stationId: op.defaultStationId,
          locationId: op.defaultLocationId,
          startSec: +videoT.toFixed(1),
          endSec: +(videoT + part2).toFixed(1),
          batchMode: 'one_piece',
          batchSize: 1,
          mudaTagIds: [],
          segmentGroupId: segId,
          kaizenNote: 'Interrupted segment 2/2',
          excluded: false,
          cycleIndex: cyc,
        });
        videoT += part2 + 0.5;
        continue;
      }

      observations.push({
        id: `ad-obs-${op.id}-${cyc}`,
        videoId: DEMO_PRO_VIDEO_ID,
        operationId: op.id,
        operatorId: op.defaultOperatorId!,
        stationId: op.defaultStationId,
        locationId: op.defaultLocationId,
        startSec: +videoT.toFixed(1),
        endSec: +(videoT + dur).toFixed(1),
        batchMode: op.batchMode,
        batchSize: op.defaultBatchSize,
        mudaTagIds,
        ...(Object.keys(mudaDurations).length ? { mudaDurations } : {}),
        ...(Object.keys(mudaNotes).length ? { mudaNotes } : {}),
        kaizenNote,
        excluded: false,
        cycleIndex: cyc,
      });
      videoT += dur + 0.5;
    }
  }

  // Real Video & Live SMED observations for measured SMED steps
  let smedVidT = videoT + 10;
  let smedLiveT = 4;
  smedDefs.forEach((s, idx) => {
    const opId = `ad-sm${idx + 1}`;
    if (s.mode === 'video') {
      observations.push({
        id: `ad-obs-${opId}-1`,
        videoId: DEMO_PRO_VIDEO_ID,
        operationId: opId,
        operatorId: s.op,
        stationId: s.st,
        startSec: +smedVidT.toFixed(1),
        endSec: +(smedVidT + s.dur).toFixed(1),
        batchMode: 'periodic',
        batchSize: 1,
        mudaTagIds: [],
        kaizenNote: 'Measured on changeover video',
        excluded: false,
      });
      smedVidT += s.dur + 2;
    } else if (s.mode === 'live') {
      observations.push({
        id: `ad-obs-${opId}-1`,
        videoId: DEMO_PRO_LIVE_ID,
        operationId: opId,
        operatorId: s.op,
        stationId: s.st,
        startSec: +smedLiveT.toFixed(1),
        endSec: +(smedLiveT + s.dur).toFixed(1),
        batchMode: 'periodic',
        batchSize: 1,
        mudaTagIds: [],
        kaizenNote: 'Measured live on shop floor',
        excluded: false,
      });
      smedLiveT += s.dur + 2;
    }
  });

  const buffers: WipBuffer[] = [
    {
      id: 'ad-buf1', name: 'WIP Stator ST1→ST3', afterOperationId: 'ad-o3', fromStationId: 'ad-st1', toStationId: 'ad-st3',
      wipMin: 14, wipAvg: 28, wipMax: 38, maxCapacity: 20, transferBatchSize: 2, note: 'Overflows during press micro-stops',
    },
    {
      id: 'ad-buf2', name: 'WIP Inverter ST2→ST3', afterOperationId: 'ad-o6', fromStationId: 'ad-st2', toStationId: 'ad-st3',
      wipMin: 6, wipAvg: 12, wipMax: 16, maxCapacity: 18, transferBatchSize: 2, note: 'Feeder branch B supermarket lane',
    },
    {
      id: 'ad-buf3', name: 'WIP EOL ST5→ST6 (Batch x4)', afterOperationId: 'ad-o14', fromStationId: 'ad-st5', toStationId: 'ad-st6',
      wipMin: 2, wipAvg: 8, wipMax: 12, maxCapacity: 16, transferBatchSize: 4, note: 'Accumulates 4 units per export crate',
    },
  ];

  const blocks: LayoutBlock[] = [
    { id: 'ad-b-st1', type: 'station', refId: 'ad-st1', label: 'ST1 Stator', x: 4, y: 4, width: 10, height: 6, accessSide: 'bottom', color: '#1746a2' },
    { id: 'ad-b-st2', type: 'station', refId: 'ad-st2', label: 'ST2 Inverter', x: 4, y: 20, width: 10, height: 6, accessSide: 'top', color: '#0369a1' },
    { id: 'ad-b-st3', type: 'station', refId: 'ad-st3', label: 'ST3 Marriage', x: 24, y: 11, width: 12, height: 8, accessSide: 'left', color: '#0f766e' },
    { id: 'ad-b-st4', type: 'station', refId: 'ad-st4', label: 'ST4 Dyno x2', x: 44, y: 5, width: 10, height: 7, accessSide: 'bottom', color: '#b45309' },
    { id: 'ad-b-st5', type: 'station', refId: 'ad-st5', label: 'ST5 HV/Leak', x: 44, y: 19, width: 10, height: 7, accessSide: 'top', color: '#0d7f4d' },
    { id: 'ad-b-st6', type: 'station', refId: 'ad-st6', label: 'ST6 EOL Pack', x: 62, y: 12, width: 10, height: 7, accessSide: 'left', color: '#555047' },
    { id: 'ad-b-obs1', type: 'obstacle', label: 'Pillar & Guard', x: 16, y: 11, width: 5, height: 8, accessSide: 'bottom', color: '#57534e' },
    { id: 'ad-b-obs2', type: 'obstacle', label: 'HV Test Cabinet', x: 38, y: 12, width: 4, height: 7, accessSide: 'bottom', color: '#57534e' },
    { id: 'ad-b-l1', type: 'location', refId: 'ad-loc1', label: 'Stator Rack', x: 4, y: 31, width: 12, height: 4, accessSide: 'top', color: '#1746a2' },
    { id: 'ad-b-l2', type: 'location', refId: 'ad-loc2', label: 'Inverter Super.', x: 24, y: 31, width: 14, height: 4, accessSide: 'top', color: '#b45309' },
    { id: 'ad-b-l3', type: 'location', refId: 'ad-loc3', label: 'Export Zone', x: 60, y: 31, width: 12, height: 4, accessSide: 'top', color: '#0f766e' },
  ];

  // Consolidated 14-card Master PDCA Portfolio across all Lean modules
  const pdca: PdcaAction[] = [
    {
      id: 'ad-pdca-muda-note-1', title: 'Poka-yoke HV connector guide (6 linked occurrences)',
      source: 'muda', phase: 'D', owner: 'Quality Eng.', dueDate: '2026-06-10',
      operationIds: ['ad-o7'], mudaTagId: 'muda-defects', mudaNote: 'HV connector latch binding',
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 3200,
      simLink: { kind: 'muda_note', refId: 'muda-defects::hv connector latch binding' },
      note: 'Eliminates all 6 linked HV connector latch binding occurrences on ST3.',
    },
    {
      id: 'ad-pdca-muda-note-2', title: 'Shadow board & captive torque socket at ST2 (4 linked occurrences)',
      source: 'muda', phase: 'C', owner: 'Line Lead', dueDate: '2026-06-05',
      operationIds: ['ad-o6'], mudaTagId: 'muda-motion', mudaNote: 'Torque socket missing from rack',
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 950,
      simLink: { kind: 'muda_note', refId: 'muda-motion::torque socket missing from rack' },
      note: 'Eliminates all 4 linked socket search occurrences on ST2.',
    },
    {
      id: 'ad-pdca-muda-burr', title: 'Supplier mold trim maintenance to eliminate OP10 deburring',
      source: 'muda', phase: 'P', owner: 'SQE', dueDate: '2026-07-01',
      operationIds: ['ad-o10'], mudaTagId: 'muda-defects',
      reductionMode: 'pct', reductionValue: 90, enabled: true, capexCost: 4800,
      simLink: { kind: 'muda_pct', refId: 'muda-defects' },
      note: 'Removes 90% of manual casting deburring at bottleneck ST3.',
    },
    {
      id: 'ad-pdca-ws', title: 'Delegate OFF1 & OFF2 replenishment to Water Spider',
      source: 'yamazumi', phase: 'D', owner: 'Logistics', dueDate: '2026-06-20',
      operationIds: ['ad-off1', 'ad-off2'],
      reductionMode: 'sec', reductionValue: 23.0, enabled: true, capexCost: 6500,
      simLink: { kind: 'op_reduction', refId: 'ad-off1' },
      note: 'Moves periodic pallet & kanban runs off line operators.',
    },
    {
      id: 'ad-pdca-parallel', title: 'Add 2nd parallel Dyno & NVH bench at ST4 (x2)',
      source: 'yamazumi', phase: 'P', owner: 'CapEx Team', dueDate: '2026-09-01',
      operationIds: ['ad-o11'],
      reductionMode: 'sec', reductionValue: 42.0, enabled: true, capexCost: 18000,
      simLink: { kind: 'station_parallel', refId: 'ad-st4' },
      note: 'Halves effective cycle load of automated dyno run.',
    },
    {
      id: 'ad-pdca-smed-oed1', title: 'SMED OED: Pre-stage 800V fixture cart & pre-heater outside changeover',
      source: 'smed', phase: 'D', owner: 'Tooling', dueDate: '2026-06-15',
      operationIds: ['ad-sm3', 'ad-sm4'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 4200,
      smedEffect: { kind: 'externalize' }, simLink: { kind: 'smed', refId: 'ad-sm3' },
      note: 'Converts 245 s of internal setup to external OED.',
    },
    {
      id: 'ad-pdca-smed-oed2', title: 'SMED OED: Pre-kit SiC trays, export crates & MES ribbon',
      source: 'smed', phase: 'D', owner: 'Logistics', dueDate: '2026-06-18',
      operationIds: ['ad-sm9', 'ad-sm19', 'ad-sm20'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 1500,
      smedEffect: { kind: 'externalize' }, simLink: { kind: 'smed', refId: 'ad-sm9' },
      note: 'Converts 252 s of logistics prep to external OED.',
    },
    {
      id: 'ad-pdca-smed-crew2', title: 'SMED Pit-Crew 2: Parallelize ST1 & ST2 swaps',
      source: 'smed', phase: 'C', owner: 'Maintenance', dueDate: '2026-06-25',
      operationIds: ['ad-sm2', 'ad-sm5', 'ad-sm6', 'ad-sm7', 'ad-sm8'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 2800,
      smedEffect: { kind: 'parallelize', targetCrewIndex: 2 }, simLink: { kind: 'smed', refId: 'crew2' },
      note: 'Dedicated Crew 2 runs ST1/ST2 swaps in parallel with ST3 press.',
    },
    {
      id: 'ad-pdca-smed-crew3', title: 'SMED Pit-Crew 3: Parallelize ST4 Dyno & ST5 HV swaps',
      source: 'smed', phase: 'C', owner: 'Test Eng.', dueDate: '2026-06-25',
      operationIds: ['ad-sm14', 'ad-sm15', 'ad-sm16', 'ad-sm17', 'ad-sm18', 'ad-sm24'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 2400,
      smedEffect: { kind: 'parallelize', targetCrewIndex: 3 }, simLink: { kind: 'smed', refId: 'crew3' },
      note: 'Crew 3 prepares Dyno/HV test benches simultaneously.',
    },
    {
      id: 'ad-pdca-smed-stream', title: 'SMED Stage 4: Hydraulic quick clamps & Go/No-Go gauge (-40%)',
      source: 'smed', phase: 'P', owner: 'Methods', dueDate: '2026-07-10',
      operationIds: ['ad-sm10', 'ad-sm11', 'ad-sm12', 'ad-sm13', 'ad-sm23'],
      reductionMode: 'pct', reductionValue: 40, enabled: true, capexCost: 5500,
      smedEffect: { kind: 'streamline' }, simLink: { kind: 'smed', refId: 'streamline' },
      note: 'Cuts remaining critical-path press setup by 40%.',
    },
    {
      id: 'ad-pdca-vsm', title: 'Kanban cap on ST1->ST3 WIP buffer (28 -> 12 pcs)',
      source: 'vsm', phase: 'D', owner: 'Supply Chain', dueDate: '2026-06-28',
      operationIds: ['ad-o3'],
      reductionMode: 'sec', reductionValue: 0, enabled: true, capexCost: 1200,
      vsmEffect: { bufferId: 'ad-buf1', targetWipAvg: 12 }, simLink: { kind: 'vsm_wip', refId: 'ad-buf1' },
      note: 'Eliminates buffer overflow and cuts lead time by > 38 min.',
    },
    {
      id: 'ad-pdca-spag', title: 'Point-of-use inverter flow rack bypassing central pillar',
      source: 'spaghetti', phase: 'P', owner: 'IE Team', dueDate: '2026-07-15',
      operationIds: ['ad-o4'],
      reductionMode: 'sec', reductionValue: 4.5, enabled: true, capexCost: 2600,
      simLink: { kind: 'walking', refId: 'ad-o4' },
      note: 'Cuts 5.4 m/pc walking around obstacle.',
    },
    {
      id: 'ad-pdca-ergo', title: 'Zero-gravity articulated hoist for 26 kg stator load (REBA 11 -> 3)',
      source: 'ergo', phase: 'P', owner: 'EHS / Ergo', dueDate: '2026-07-20',
      operationIds: ['ad-o1'],
      reductionMode: 'sec', reductionValue: 4.0, enabled: true, capexCost: 7800,
      simLink: { kind: 'ergo', refId: 'ad-o1' },
      note: 'Eliminates critical lumbar & shoulder exposure on ST1.',
    },
    {
      id: 'ad-pdca-pert', title: 'Standardize ST3 Baton Zone handoff sequence (OP3 <-> OP4)',
      source: 'pert', phase: 'A', owner: 'Supervisor', dueDate: '2026-06-12',
      operationIds: ['ad-o7', 'ad-o9'],
      reductionMode: 'sec', reductionValue: 3.5, enabled: true, capexCost: 600,
      note: 'Absorbs variant load swings across 6 product references.',
    },
  ];

  const baseKaizen = defaultKaizen();

  return {
    id: DEMO_PRO_PROJECT_ID,
    name: 'AeroDrive e-Axle 800V — Mulhouse',
    description: 'High-variability 800V e-Axle assembly line: 6 stations (converging PERT branches, Fixed press monument, Baton Zone, x2 Dyno, Batch x4), 5 operators, 6 Mixed-Model variants, ~180 obs (interrupted segments, Basic MOST N=0, 1/3 periodic masking, 3 outliers, 2 recurring Muda+Note groups), 24 SMED Pit-Crew steps & 14 Master PDCA actions.',
    schemaVersion: SCHEMA_VERSION,
    timeUnit: 'sec',
    videos: [
      { id: DEMO_PRO_VIDEO_ID, name: 'AeroDrive 800V — Line & SMED Video', durationSec: Math.ceil(smedVidT + 15), fileName: 'aerodrive-800v-demo', isSyntheticDemo: true },
      { id: DEMO_PRO_LIVE_ID, name: 'AeroDrive 800V — Live SMED Gemba', durationSec: Math.ceil(smedLiveT + 15), fileName: 'live-smed-session', isSyntheticDemo: false, isLiveStopwatch: true },
    ],
    stations,
    locations,
    operators,
    operations,
    observations,
    buffers,
    mudaTags: BUILTIN_MUDA.map(m => ({ ...m })),
    layout: { unitSystem: 'metric_25cm', gridCols: 76, gridRows: 40, blocks },
    takt: {
      ...defaultTakt(),
      mode: 'calculated',
      customerDemand: 1920,
      demandPeriod: 'week',
      activeRegime: '2x8',
      shiftGrossMin: 480,
      plannedBreaksMin: 30,
      oeePct: 88,
      workingWeeksPerYear: 47,
      taktSeconds: 140.6,
    },
    lrt: defaultLrt(),
    methodology: {
      ...defaultMethodology(),
      performanceRatingPct: 100,
      pfdAllowancePct: 10,
      walkingSpeedMps: 1.2,
    },
    variants: [
      { id: 'v-base400', code: 'V400', name: 'Base 400V', mixPct: 30, opMultipliers: { 'ad-o2': 0.9, 'ad-o6': 0.85, 'ad-o13': 0.85 } },
      { id: 'v-perf800', code: 'V800', name: 'Perf 800V', mixPct: 25, opMultipliers: { 'ad-o6': 1.15, 'ad-o7': 1.1, 'ad-o11': 1.15 } },
      { id: 'v-awd', code: 'AWD', name: 'AWD Dual', mixPct: 18, opMultipliers: { 'ad-o3': 1.25, 'ad-o6': 1.3, 'ad-o11': 1.25, 'ad-o13': 1.2 } },
      { id: 'v-cold', code: 'COLD', name: 'Export Cold', mixPct: 12, opMultipliers: { 'ad-o2': 1.2, 'ad-o5': 1.15, 'ad-o15': 1.1 } },
      { id: 'v-heavy', code: 'HD', name: 'Heavy Duty', mixPct: 10, opMultipliers: { 'ad-o1': 1.15, 'ad-o7': 1.25, 'ad-o8': 1.2, 'ad-o11': 1.3 } },
      { id: 'v-fleet', code: 'FLT', name: 'Fleet Spec', mixPct: 5, opMultipliers: { 'ad-o5': 0.9, 'ad-o10': 0.5, 'ad-o13': 1.05 } },
    ],
    costing: {
      laborRatePerHour: 46,
      currency: 'EUR',
      changeoversPerWeek: 6,
      machineDowntimeRatePerHour: 340,
    },
    governance: {
      ...defaultGovernance(),
      author: 'S. Guimas',
      reviewer: 'M. Weber (IE Lead)',
      version: '2.0',
      status: 'approved',
      effectiveDate: '2026-12-23',
    },
    kaizen: {
      ...baseKaizen,
      active: Boolean(opts.withKaizen),
      mudaReductionPct: { 'muda-defects': 90 },
      stationParallel: { 'ad-st4': 2 },
      vsmBufferOverrides: { 'ad-buf1': { wipAvg: 12, wipMax: 16 } },
      pdca,
    },
    updatedAt: Date.now(),
  };
}
