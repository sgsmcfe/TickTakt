import type {
  ErgoAssessment,
  LayoutBlock,
  MudaTag,
  Observation,
  Operation,
  PdcaAction,
  Project,
  StaffingScenario,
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
import { assignMissingTakeAnchors } from '../engine/timeFormat';

export const DEMO_EDRIVE_PROJECT_ID = 'demo-edrive-800v';
export const DEMO_EDRIVE_VIDEO_1_ID = 'ed-vid1';
export const DEMO_EDRIVE_VIDEO_2_ID = 'ed-vid2';
export const DEMO_EDRIVE_LIVE_ID = 'ed-live1';

/** Build an offline, self-contained workstation schematic SVG (with privacy mosaic zone) as a data URL for SOP showcase cards. */
function makeWorkstationSopSvg(title: string, subtitle: string, accent: string, highlightLabel: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270">
    <rect width="480" height="270" fill="#F4F1EA"/>
    <rect x="12" y="12" width="456" height="246" rx="6" fill="#FFFFFF" stroke="#C2B9A9" stroke-width="1.5"/>
    <rect x="12" y="12" width="456" height="34" rx="6" fill="${accent}" fill-opacity="0.1"/>
    <text x="26" y="34" font-family="Inter,system-ui,sans-serif" font-size="13" font-weight="700" fill="#141311">${title}</text>
    <text x="454" y="34" text-anchor="end" font-family="monospace" font-size="11" fill="#555047">${subtitle}</text>
    <rect x="34" y="156" width="236" height="72" rx="4" fill="#EFECE4" stroke="#8C8375" stroke-width="1.5"/>
    <rect x="64" y="114" width="176" height="44" rx="4" fill="${accent}" fill-opacity="0.16" stroke="${accent}" stroke-width="2"/>
    <circle cx="94" cy="136" r="10" fill="#FFFFFF" stroke="${accent}" stroke-width="2"/>
    <circle cx="210" cy="136" r="10" fill="#FFFFFF" stroke="${accent}" stroke-width="2"/>
    <line x1="104" y1="136" x2="200" y2="136" stroke="${accent}" stroke-width="2" stroke-dasharray="4 3"/>
    <text x="152" y="196" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="12" font-weight="600" fill="#3A3630">${highlightLabel}</text>
    <path d="M 326 226 C 326 174 342 152 372 152 C 402 152 418 174 418 226" fill="#D9D2C4" stroke="#7A7265" stroke-width="1.5"/>
    <!-- Irreversible 14x14 px mosaic privacy zone over operator head -->
    <g>
      <rect x="348" y="84" width="16" height="16" fill="#A69F92"/><rect x="364" y="84" width="16" height="16" fill="#8E877B"/><rect x="380" y="84" width="16" height="16" fill="#B5AEA2"/>
      <rect x="348" y="100" width="16" height="16" fill="#8C8579"/><rect x="364" y="100" width="16" height="16" fill="#BDB6AA"/><rect x="380" y="100" width="16" height="16" fill="#9A9387"/>
      <rect x="348" y="116" width="16" height="16" fill="#B2ABA0"/><rect x="364" y="116" width="16" height="16" fill="#857E72"/><rect x="380" y="116" width="16" height="16" fill="#A39C90"/>
      <rect x="348" y="84" width="48" height="48" fill="none" stroke="#1746A2" stroke-width="1.2" stroke-dasharray="3 2"/>
    </g>
    <text x="372" y="146" text-anchor="middle" font-family="monospace" font-size="10" font-weight="700" fill="#1746A2">PRIVACY BLUR 14x14</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Demo A — Complete 16-Module Industrial Showcase ("E-Drive 800V Assembly Cell"):
 * Exercises every single module and engine across Pillars 1, 2, and 3 without tying to any specific plant:
 * - Pillar 1 (Measure): 6 stations, 6 operators (5 line + 1 support Water Spider), 5 location kinds (rack/supermarket/qc/scrap/buffer),
 *   3 A* obstacles + Simulation relayout, 2 synthetic videos + 1 Live Gemba session (cyclic + SMED), 14 cycles (~215 obs),
 *   interrupted segments, Batch x4, Basic MOST N=0, per-op Rating/PFD overrides, 100% & 1/3 periodic masking + maskedOnce.
 * - Pillar 2 (Analyse): Unexplained spikes, 3 Tukey/Grubbs outliers + 1 excluded take, 3 recurring (Muda+Note) groups + custom Muda tag,
 *   multi-video stitched Gantt & SWCT, converging 2-branch PERT with simPredecessors & WIP decoupling, Mixed-Model (6 variants),
 *   Fixed monument, Shared Baton Zone, Parallel x2, Yamazumi moves/splits/Water Spider, 3 Shojinka scenarios, 24 SMED Pit-Crew steps,
 *   Spaghetti Simulation relayout, Mini-VSM overflowing buffer + vsmBufferOverrides + simBuffers, Capacity shift-modulated regimes.
 * - Pillar 3 (PDCA): 17 consolidated Master PDCA cards spanning ALL 9 Lean sources with zero double counting, illustrated TWI SOPs
 *   with privacy-blur mosaic & numbered callouts, all 4 REBA risk bands, printable SWS, and full 8/8 KPI Study Diff (Measured vs Sim).
 */
export function buildDemoEDrive(opts: { withKaizen?: boolean } = {}): Project {
  const rnd = mulberry32(800);

  const stations = [
    { id: 'ed-st1', name: 'ST1 Stator Sub-Assembly', code: 'ST1', color: '#1746a2', order: 1 },
    { id: 'ed-st2', name: 'ST2 Inverter Sub-Assembly', code: 'ST2', color: '#0369a1', order: 2 },
    {
      id: 'ed-st3',
      name: 'ST3 Housing Marriage (Baton)',
      code: 'ST3',
      color: '#0f766e',
      order: 3,
      sharedOperatorIds: ['ed-op3', 'ed-op4'],
    },
    { id: 'ed-st4', name: 'ST4 Dyno & NVH Bench', code: 'ST4', color: '#b45309', order: 4 },
    { id: 'ed-st5', name: 'ST5 HV Flash & Leak Test', code: 'ST5', color: '#0d7f4d', order: 5 },
    { id: 'ed-st6', name: 'ST6 EOL Pack (Batch x4)', code: 'ST6', color: '#555047', order: 6 },
  ];

  const operators = [
    { id: 'ed-op1', name: 'OP1 · Stator', code: 'OP1', color: '#1746a2', role: 'line' as const, defaultStationId: 'ed-st1' },
    { id: 'ed-op2', name: 'OP2 · Inverter', code: 'OP2', color: '#0369a1', role: 'line' as const, defaultStationId: 'ed-st2' },
    { id: 'ed-op3', name: 'OP3 · Marriage', code: 'OP3', color: '#c81e1e', role: 'line' as const, defaultStationId: 'ed-st3' },
    { id: 'ed-op4', name: 'OP4 · Dyno/HV', code: 'OP4', color: '#0d7f4d', role: 'line' as const, defaultStationId: 'ed-st4' },
    { id: 'ed-op5', name: 'OP5 · Test/Pack', code: 'OP5', color: '#0f766e', role: 'line' as const, defaultStationId: 'ed-st5' },
    { id: 'ed-op6', name: 'OP6 · Water Spider', code: 'WS1', color: '#6b5b95', role: 'support' as const },
  ];

  const locations = [
    { id: 'ed-loc1', name: 'Stator Rack A', code: 'RK-ST', kind: 'rack' as const, isOffProcess: false, color: '#1746a2' },
    { id: 'ed-loc2', name: 'Inverter Supermarket', code: 'SUP-INV', kind: 'supermarket' as const, isOffProcess: true, color: '#b45309' },
    { id: 'ed-loc3', name: 'Export Packaging Zone', code: 'PKG-Z', kind: 'buffer' as const, isOffProcess: true, color: '#0f766e' },
    { id: 'ed-loc4', name: 'Calibration & Oil QC Bay', code: 'QC-BAY', kind: 'qc' as const, isOffProcess: true, color: '#0369a1' },
    { id: 'ed-loc5', name: 'Red-Bin Quarantine', code: 'SCRAP-Z', kind: 'scrap' as const, isOffProcess: true, color: '#c81e1e' },
  ];

  const customMudaTag: MudaTag = { id: 'muda-esd', name: 'ESD / Handling', color: '#0369a1', builtin: false };

  // All 4 REBA risk bands represented (Low 2-3, Medium 5, High 9, Very High 11)
  const criticalErgo: ErgoAssessment = {
    trunk: 4, neck: 2, legs: 2, force: 3, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 2, activity: 1,
    note: '26 kg stator transfer (REBA 11) — install articulated zero-gravity hoist',
  };
  const highErgo: ErgoAssessment = {
    trunk: 3, neck: 2, legs: 2, force: 2, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 2, activity: 1,
    note: 'Repeated torque reach on HV busbar (REBA 9) — add counterbalanced reaction arm',
  };
  const mediumErgo: ErgoAssessment = {
    trunk: 2, neck: 1, legs: 1, force: 1, upperArm: 2, lowerArm: 2, wrist: 2, coupling: 1, activity: 0,
    note: 'Moderate reach over fixture edge (REBA 5) — tilt cradle 15 deg',
  };
  const neutralErgo: ErgoAssessment = {
    trunk: 1, neck: 1, legs: 1, force: 0, upperArm: 2, lowerArm: 1, wrist: 1, coupling: 0, activity: 0,
    note: 'Neutral posture within ergonomic comfort envelope (REBA 2)',
  };

  const sopImgSt1 = makeWorkstationSopSvg('ST1 · Stator Core Indexing Cradle', 'OP01 · 26 kg Lift', '#1746a2', 'Dual Lift Pins + Datum Flush Check (&lt; 0.2 mm)');
  const sopImgSt3 = makeWorkstationSopSvg('ST3 · 60 kN Housing Marriage Press', 'OP07 · Fixed Monument', '#0f766e', 'Keyway Alignment + EPDM Seal + Two-Hand Start');

  const cyclicOps: Operation[] = [
    // Branch A: ST1 Stator Sub-Assembly
    {
      id: 'ed-o1', sequenceOrder: 1, name: 'Load 26 kg Stator Core onto Jig', code: 'OP01', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st1', defaultOperatorId: 'ed-op1', defaultLocationId: 'ed-loc1',
      defaultMudaTagIds: [], kaizenNote: '26 kg manual lift (REBA 11) — add hoist assist',
      ratingPctOverride: 105, pfdPctOverride: 14, ergo: criticalErgo,
      sop: {
        keyPoints: 'Engage dual lift pins on stator flange and seat flush against ST1 datum.',
        reasons: 'Prevent lamination damage and lumbar overload.',
        safetyNotes: 'Cut-resistant gloves + S3 footwear mandatory; 26 kg load (REBA 11).',
        qualityCheck: 'Verify datum pin flushness (< 0.2 mm gap).',
        toolsAndParts: 'Stator core 800V, ST1 indexing cradle, articulated hoist (target)',
        snapshotDataUrl: sopImgSt1,
        snapshotTimeSec: 18.4,
        facesBlurred: true,
        annotations: [
          { id: 'ann-1', kind: 'badge', x: 0.2, y: 0.5, text: 'Engage left indexing pin flush', color: '#1746a2' },
          { id: 'ann-2', kind: 'badge', x: 0.44, y: 0.5, text: 'Check < 0.2 mm datum seating gap', color: '#c81e1e' },
          { id: 'ann-3', kind: 'badge', x: 0.77, y: 0.4, text: 'Operator face blurred (14x14 mosaic)', color: '#0d7f4d' },
        ],
      },
    },
    {
      id: 'ed-o2', sequenceOrder: 2, name: 'Press Bearings & Thermal Paste', code: 'OP02', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st1', defaultOperatorId: 'ed-op1',
      defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['ed-o1'], ergo: neutralErgo,
      sop: {
        keyPoints: 'Dispense continuous 2.5 mm bead of thermal paste and seat bearing flush.',
        reasons: 'Uniform thermal transfer under 800V continuous load.',
        safetyNotes: 'Nitrile gloves; avoid skin contact with paste.',
        qualityCheck: 'Visual bead continuity 360 deg around bearing seat.',
        toolsAndParts: 'Pneumatic dispenser, 6208 ceramic hybrid bearings',
      },
    },
    {
      id: 'ed-o3', sequenceOrder: 3, name: 'Route Phase Busbar & Resolver', code: 'OP03', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st1', defaultOperatorId: 'ed-op1',
      defaultMudaTagIds: [], kaizenNote: 'Interrupted segment test on harness clip', predecessorIds: ['ed-o2'], ergo: mediumErgo,
      sop: {
        keyPoints: 'Clip U-V-W phase busbars into guide comb and lock resolver connector.',
        reasons: 'Prevent phase chafing and resolver signal noise.',
        safetyNotes: 'ESD wrist strap required.',
        qualityCheck: 'Tug test on resolver latch (audible click).',
        toolsAndParts: 'Phase busbar set, resolver harness, clip guide',
      },
    },
    // Branch B: ST2 Inverter Sub-Assembly (parallel PERT feeder converging into ST3)
    {
      id: 'ed-o4', sequenceOrder: 4, name: 'Pick SiC Inverter Module from Supermarket', code: 'OP04', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st2', defaultOperatorId: 'ed-op2', defaultLocationId: 'ed-loc2',
      defaultMudaTagIds: [], kaizenNote: 'Walk around central pillar — relocate flow rack next to ST2 in Sim', ergo: neutralErgo,
    },
    {
      id: 'ed-o5', sequenceOrder: 5, name: 'Mount DC-Link Capacitor & Cooling Plate', code: 'OP05', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st2', defaultOperatorId: 'ed-op2',
      defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['ed-o4'], ergo: mediumErgo,
    },
    {
      id: 'ed-o6', sequenceOrder: 6, name: 'Torque 8 HV Busbar Studs', code: 'OP06', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st2', defaultOperatorId: 'ed-op2',
      defaultMudaTagIds: [], kaizenNote: 'Recurring missing socket waste — install shadow board & split in Sim', predecessorIds: ['ed-o5'], ergo: highErgo,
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
      id: 'ed-o7', sequenceOrder: 7, name: 'Mate Stator & Inverter into Cast Housing', code: 'OP07', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st3', defaultOperatorId: 'ed-op3',
      defaultMudaTagIds: [], kaizenNote: 'Fixed hydraulic press monument; convergence of ST1 + ST2 branches',
      predecessorIds: ['ed-o3', 'ed-o6'], fixedStation: true, ergo: mediumErgo,
      sop: {
        keyPoints: 'Align stator keyway with cast housing guide, verify O-ring seating before closing press.',
        reasons: 'Convergence step joining both feeder sub-assemblies.',
        safetyNotes: 'Two-hand anti-tie-down press activation.',
        qualityCheck: 'Press force-displacement curve inside green envelope.',
        toolsAndParts: '60 kN servo press ST3, EPDM main seal',
        snapshotDataUrl: sopImgSt3,
        snapshotTimeSec: 214.6,
        facesBlurred: true,
        annotations: [
          { id: 'ann-4', kind: 'badge', x: 0.2, y: 0.5, text: 'Verify EPDM O-ring seated flat', color: '#0f766e' },
          { id: 'ann-5', kind: 'badge', x: 0.44, y: 0.5, text: 'Engage HV connector guide poka-yoke', color: '#c81e1e' },
          { id: 'ann-6', kind: 'badge', x: 0.32, y: 0.72, text: 'Confirm green force-curve OK on HMI', color: '#1746a2' },
        ],
      },
    },
    {
      id: 'ed-o8', sequenceOrder: 8, name: 'Automatic Servo-Press & Bolt Rundown', code: 'OP08', scope: 'cyclic', category: 'MACHINE',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st3', defaultOperatorId: 'ed-op3',
      defaultMudaTagIds: [], kaizenNote: 'Auto cycle masking OP09 preparation', predecessorIds: ['ed-o7'], fixedStation: true,
    },
    {
      id: 'ed-o9', sequenceOrder: 9, name: 'Pre-Kit Next Gasket & Harness Clips', code: 'OP09', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st3', defaultOperatorId: 'ed-op3',
      defaultMudaTagIds: [], kaizenNote: '100% masked behind ST3 automatic press OP08', maskedByMachineOpId: 'ed-o8', ergo: neutralErgo,
    },
    {
      id: 'ed-o10', sequenceOrder: 10, name: 'Deburr Connector Housing Flash', code: 'OP10', scope: 'cyclic', category: 'MUDA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st3', defaultOperatorId: 'ed-op3', defaultLocationId: 'ed-loc5',
      defaultMudaTagIds: ['muda-defects'], kaizenNote: 'Supplier casting flash — eliminate via mold maintenance', predecessorIds: ['ed-o8'],
    },
    // ST4: Dyno & NVH Bench (parallel station x2 candidate)
    {
      id: 'ed-o11', sequenceOrder: 11, name: 'Automated Dyno & NVH Acoustic Run', code: 'OP11', scope: 'cyclic', category: 'MACHINE',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st4', defaultOperatorId: 'ed-op4',
      defaultMudaTagIds: [], kaizenNote: 'Candidate for parallel x2 bench in Simulation', predecessorIds: ['ed-o10'],
      sop: {
        keyPoints: 'Clamp spline coupling, connect glycol quick-coupler, scan barcode to start NVH sweep.',
        reasons: 'Validates acoustic order signature and peak torque before HV flash.',
        safetyNotes: 'Acoustic enclosure door interlocked during 12,000 rpm sweep.',
        qualityCheck: 'NVH dB(A) trace below 74 dB ceiling.',
        toolsAndParts: 'Dyno bench ST4, dripless glycol coupler, barcode gun',
      },
    },
    {
      id: 'ed-o12', sequenceOrder: 12, name: 'Periodic Gear Oil Sample Check (1/3 Masked)', code: 'OP12', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st4', defaultOperatorId: 'ed-op4', defaultLocationId: 'ed-loc4',
      defaultMudaTagIds: [], kaizenNote: 'Performed behind dyno 1 every 3 cycles (maskedEveryK = 3); 100% masked in Sim',
      maskedByMachineOpId: 'ed-o11', maskedEveryK: 3, maskedFrequencyRatio: 1 / 3, predecessorIds: ['ed-o10'], ergo: neutralErgo,
    },
    // ST5: HV Flash & Helium Leak Test + Basic MOST N=0 operation
    {
      id: 'ed-o13', sequenceOrder: 13, name: 'HV 3.5 kV Insulation & Helium Leak Test', code: 'OP13', scope: 'cyclic', category: 'VA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st5', defaultOperatorId: 'ed-op5',
      defaultMudaTagIds: [], kaizenNote: '', predecessorIds: ['ed-o11'], ergo: neutralErgo,
      sop: {
        keyPoints: 'Attach 3.5 kV HV probes, close interlock hood, run insulation + helium sniff test.',
        reasons: 'Mandatory dielectric safety certification before shipment.',
        safetyNotes: 'Class-0 insulating gloves; verify zero-voltage indicator before opening hood.',
        qualityCheck: 'Insulation >= 500 MOhm & leak rate < 1e-4 mbar·l/s.',
        toolsAndParts: '3.5 kV hipot tester, helium mass spectrometer',
      },
    },
    {
      id: 'ed-o14', sequenceOrder: 14, name: 'Apply Laser QR Label & Cap Plugs (MOST N=0)', code: 'OP14', scope: 'cyclic', category: 'NNVA',
      batchMode: 'one_piece', defaultBatchSize: 1, defaultStationId: 'ed-st5', defaultOperatorId: 'ed-op5',
      defaultMudaTagIds: [], kaizenNote: 'Engineered via Basic MOST (N = 0 timed cycles): A3 B0 G3 A3 B0 P6 A0 = 5.4 s fallback',
      mostCode: 'A3 B0 G3 A3 B0 P6 A0', manualLrtOverrideSec: undefined, predecessorIds: ['ed-o13'],
    },
    // ST6: EOL Pack Batch x4
    {
      id: 'ed-o15', sequenceOrder: 15, name: 'Palletize & Strap Export Crate (Batch x4)', code: 'OP15', scope: 'cyclic', category: 'VA',
      batchMode: 'batch', defaultBatchSize: 4, defaultStationId: 'ed-st6', defaultOperatorId: 'ed-op5', defaultLocationId: 'ed-loc3',
      defaultMudaTagIds: [], kaizenNote: 'Batch of 4 drive units per export crate', predecessorIds: ['ed-o14'], ergo: mediumErgo,
      sop: {
        keyPoints: 'Place 4 certified e-drive units in foam nest, apply PET straps, scan master pallet label.',
        reasons: 'Prevent transit shock damage and guarantee FIFO traceability.',
        safetyNotes: 'Use ergonomic pneumatic strapper; keep hands clear of tensioner.',
        qualityCheck: '4 serialized QR codes matched to master pallet traveler.',
        toolsAndParts: 'Returnable crate (x4), foam inserts, PET strapper',
      },
    },
  ];

  // Off-cycle logistics (Water Spider delegation candidates)
  const offCycleOps: Operation[] = [
    {
      id: 'ed-off1', sequenceOrder: 16, name: 'Replenish Stator & Housing Pallets', code: 'OFF1', scope: 'off_cycle', category: 'NNVA',
      batchMode: 'periodic', defaultBatchSize: 1, defaultStationId: 'ed-st1', defaultOperatorId: 'ed-op3', defaultLocationId: 'ed-loc1',
      defaultMudaTagIds: ['muda-transport'], kaizenNote: 'Delegate to Water Spider milk-run',
      frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 16, timeIntervalSec: 3600, manualDurationSec: 220, originStationId: 'ed-st3' },
    },
    {
      id: 'ed-off2', sequenceOrder: 17, name: 'Restock Inverter Kanban Totes', code: 'OFF2', scope: 'off_cycle', category: 'NNVA',
      batchMode: 'periodic', defaultBatchSize: 1, defaultStationId: 'ed-st2', defaultOperatorId: 'ed-op2', defaultLocationId: 'ed-loc2',
      defaultMudaTagIds: ['muda-transport'], kaizenNote: 'Delegate to Water Spider milk-run',
      frequencyConfig: { mode: 'every_x_pieces', piecesInterval: 20, timeIntervalSec: 3600, manualDurationSec: 185, originStationId: 'ed-st2' },
    },
    {
      id: 'ed-off3', sequenceOrder: 18, name: 'Clear Empty Crates & Shift 5S Audit', code: 'OFF3', scope: 'off_cycle', category: 'NNVA',
      batchMode: 'periodic', defaultBatchSize: 1, defaultStationId: 'ed-st6', defaultOperatorId: 'ed-op5', defaultLocationId: 'ed-loc3',
      defaultMudaTagIds: [], kaizenNote: '',
      frequencyConfig: { mode: 'per_time_interval', piecesInterval: 1, timeIntervalSec: 28800, manualDurationSec: 480, originStationId: 'ed-st6' },
    },
  ];

  // 24 SMED changeover micro-operations (400V -> 800V full cell changeover, ~1,918s -> ~443s with 3 Pit-Crew teams)
  const smedDefs: { name: string; dur: number; st: string; op: string; mode: 'video' | 'live' | 'est'; note: string }[] = [
    { name: 'Stop cell & lock out ST3 servo press', dur: 45, st: 'ed-st3', op: 'ed-op3', mode: 'video', note: 'Standardize LOTO key station' },
    { name: 'Purge residual 400V stators from ST1', dur: 65, st: 'ed-st1', op: 'ed-op1', mode: 'video', note: 'Parallelize with Crew 2' },
    { name: 'Stage 800V fixture cart beside ST3', dur: 110, st: 'ed-st3', op: 'ed-op3', mode: 'est', note: 'Externalize (OED) before changeover' },
    { name: 'Pre-heat 800V bearing induction ring', dur: 135, st: 'ed-st1', op: 'ed-op1', mode: 'est', note: 'Externalize (OED) on mobile pre-heater' },
    { name: 'Unbolt 400V stator cradle pins (8x M10)', dur: 82, st: 'ed-st1', op: 'ed-op1', mode: 'video', note: 'Quarter-turn cam clamps (-50%)' },
    { name: 'Swap ST1 stator locating blocks', dur: 74, st: 'ed-st1', op: 'ed-op1', mode: 'video', note: 'Zero-point quick plate' },
    { name: 'Swap ST2 inverter ESD nest', dur: 68, st: 'ed-st2', op: 'ed-op2', mode: 'live', note: 'Crew 2 parallel' },
    { name: 'Change DC nutrunner socket 10mm -> 13mm', dur: 42, st: 'ed-st2', op: 'ed-op2', mode: 'live', note: 'Dedicated color-coded spindle' },
    { name: 'Load 800V SiC kitting tray at ST2', dur: 95, st: 'ed-st2', op: 'ed-op2', mode: 'est', note: 'Externalize (OED) via Water Spider' },
    { name: 'Release ST3 press upper bolster clamps', dur: 78, st: 'ed-st3', op: 'ed-op3', mode: 'video', note: 'Hydraulic quick-lock' },
    { name: 'Extract 400V press punch die onto cart', dur: 88, st: 'ed-st3', op: 'ed-op3', mode: 'video', note: 'Roller transfer rails' },
    { name: 'Insert 800V press punch die & index', dur: 92, st: 'ed-st3', op: 'ed-op3', mode: 'video', note: 'Poka-yoke dowel pins' },
    { name: 'Lock ST3 hydraulic clamps & zero Z-axis', dur: 64, st: 'ed-st3', op: 'ed-op3', mode: 'live', note: 'Preset HMI height stop (-40%)' },
    { name: 'Swap ST4 dyno spline adapter coupling', dur: 85, st: 'ed-st4', op: 'ed-op4', mode: 'live', note: 'Crew 3 parallel' },
    { name: 'Connect 800V cooling glycol quick-coupler', dur: 54, st: 'ed-st4', op: 'ed-op4', mode: 'live', note: 'Dripless coupling' },
    { name: 'Load 800V NVH acoustic reference profile', dur: 48, st: 'ed-st4', op: 'ed-op4', mode: 'live', note: 'Barcode auto-recipe' },
    { name: 'Switch ST5 HV harness to 3.5 kV probes', dur: 72, st: 'ed-st5', op: 'ed-op5', mode: 'live', note: 'Crew 3 parallel' },
    { name: 'Verify helium sniffer zero calibration', dur: 58, st: 'ed-st5', op: 'ed-op5', mode: 'est', note: 'Auto-zero in background' },
    { name: 'Stage 800V export crates & foam inserts', dur: 105, st: 'ed-st6', op: 'ed-op5', mode: 'est', note: 'Externalize (OED) before changeover' },
    { name: 'Update MES traveler & printer ribbon', dur: 52, st: 'ed-st6', op: 'ed-op5', mode: 'est', note: 'Externalize (OED)' },
    { name: 'Run dry-cycle press interlock check', dur: 38, st: 'ed-st3', op: 'ed-op3', mode: 'video', note: 'Crew 1' },
    { name: 'Produce 1st-off 800V pilot unit', dur: 76, st: 'ed-st3', op: 'ed-op3', mode: 'video', note: 'Crew 1' },
    { name: 'CMM quick gauge check on 1st-off unit', dur: 84, st: 'ed-st5', op: 'ed-op5', mode: 'est', note: 'Go/no-go gauge (-35%)' },
    { name: 'Sign off green card & release full cell', dur: 34, st: 'ed-st5', op: 'ed-op5', mode: 'live', note: 'Crew 3' },
  ];

  const smedOps: Operation[] = smedDefs.map((s, idx) => ({
    id: `ed-sm${idx + 1}`,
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

  // Base cyclic durations (Takt = 140.6 s; OP2 ~151.8 s & OP3 ~157.6 s exceed Takt in T0)
  const baseDur: Record<string, number> = {
    'ed-o1': 36, 'ed-o2': 44, 'ed-o3': 48,
    'ed-o4': 32, 'ed-o5': 46, 'ed-o6': 52,
    'ed-o7': 54, 'ed-o8': 56, 'ed-o9': 34, 'ed-o10': 24,
    'ed-o11': 84, 'ed-o12': 36,
    'ed-o13': 78,
    // ed-o14 intentionally has 0 timed observations (Basic MOST N=0 fallback)
    'ed-o15': 112, // Batch of 4 => 28 s/pc
  };

  const observations: Observation[] = [];
  const VIDEO1_CYCLES = 12;
  const TOTAL_VIDEO_CYCLES = 14; // 12 on Video 1 + 2 on Video 2 (multi-video stitching & anchors)
  let video1T = 2;
  let video2T = 2;

  for (let cyc = 0; cyc < TOTAL_VIDEO_CYCLES; cyc++) {
    const isVid2 = cyc >= VIDEO1_CYCLES;
    const vidId = isVid2 ? DEMO_EDRIVE_VIDEO_2_ID : DEMO_EDRIVE_VIDEO_1_ID;
    const machWin: Record<string, { start: number; end: number }> = {};

    for (const op of cyclicOps) {
      if (op.id === 'ed-o14') continue; // N=0 Basic MOST fallback
      if (op.id === 'ed-o15' && (cyc + 1) % 4 !== 0) continue; // Batch x4 every 4th piece

      const base = baseDur[op.id] ?? 30;
      const noise = (rnd() - 0.5) * 2.4;
      let extra = 0;
      const mudaTagIds: string[] = op.category === 'MUDA' ? ['muda-defects'] : [];
      const mudaDurations: Record<string, number> = {};
      const mudaNotes: Record<string, string> = {};
      let kaizenNote = '';
      let excluded = false;
      let maskedOnce = false;

      // Recurring Muda+Note Group #1 (6 occurrences on ed-o7: "HV connector latch binding")
      if (op.id === 'ed-o7' && [1, 3, 4, 6, 8, 10].includes(cyc)) {
        extra = 12.5 + (cyc % 3) * 1.4;
        mudaTagIds.push('muda-defects');
        mudaDurations['muda-defects'] = +extra.toFixed(1);
        mudaNotes['muda-defects'] = 'HV connector latch binding';
        if (cyc === 4) {
          // Multi-tag observation with isolated per-tag cause notes
          mudaTagIds.push('muda-esd');
          mudaDurations['muda-esd'] = 3.2;
          mudaNotes['muda-esd'] = 'ESD protective cap snagged';
        }
        kaizenNote = 'HV connector latch binding';
      }
      // Recurring Muda+Note Group #2 (4 occurrences on ed-o6: "Torque socket missing from rack")
      if (op.id === 'ed-o6' && [2, 5, 7, 11].includes(cyc)) {
        extra = 9.2 + (cyc % 2) * 1.8;
        mudaTagIds.push('muda-motion');
        mudaDurations['muda-motion'] = +extra.toFixed(1);
        mudaNotes['muda-motion'] = 'Torque socket missing from rack';
        kaizenNote = 'Torque socket missing from rack';
      }
      // Recurring Muda+Note Group #3 (4 occurrences on ed-o4: "AGV tote arrival delay")
      if (op.id === 'ed-o4' && [1, 4, 7, 10].includes(cyc)) {
        extra = 7.4 + (cyc % 2) * 1.5;
        mudaTagIds.push('muda-waiting');
        mudaDurations['muda-waiting'] = +extra.toFixed(1);
        mudaNotes['muda-waiting'] = 'AGV tote arrival delay';
        kaizenNote = 'AGV tote arrival delay';
      }
      // 3 active Tukey/Grubbs statistical outliers
      if (op.id === 'ed-o2' && cyc === 9) extra = 26.0;
      if (op.id === 'ed-o5' && cyc === 10) extra = 29.5;
      if (op.id === 'ed-o13' && cyc === 11) extra = 34.0;

      // 1 already-excluded abnormal disturbance (machine power trip)
      if (op.id === 'ed-o13' && cyc === 8) {
        extra = 58.0;
        excluded = true;
        kaizenNote = 'Excluded: helium line purge alarm';
      }
      // 2 unexplained spikes (no Muda tag -> populates Unexplained Spikes alert)
      if (op.id === 'ed-o3' && cyc === 5) extra = 18.5;
      if (op.id === 'ed-o5' && cyc === 3) extra = 16.0;

      // Occasional single-observation masking demo
      if (op.id === 'ed-o12' && cyc === 6) maskedOnce = true;

      const dur = Math.max(4, +(base + noise + extra).toFixed(1));
      const curT = isVid2 ? video2T : video1T;

      // Interrupted multi-segment execution on ed-o3 (cycles 2 & 7)
      if (op.id === 'ed-o3' && (cyc === 2 || cyc === 7)) {
        const segId = `seg-irq-${cyc}`;
        const part1 = +(dur * 0.55).toFixed(1);
        const part2 = +(dur - part1).toFixed(1);
        observations.push({
          id: `ed-obs-${op.id}-${cyc}-a`,
          videoId: vidId,
          operationId: op.id,
          operatorId: op.defaultOperatorId!,
          stationId: op.defaultStationId,
          locationId: op.defaultLocationId,
          startSec: +curT.toFixed(1),
          endSec: +(curT + part1).toFixed(1),
          batchMode: 'one_piece',
          batchSize: 1,
          mudaTagIds: [],
          segmentGroupId: segId,
          kaizenNote: 'Interrupted segment 1/2',
          excluded: false,
          cycleIndex: cyc,
        });
        const t2 = curT + part1 + 3.5;
        observations.push({
          id: `ed-obs-${op.id}-${cyc}-b`,
          videoId: vidId,
          operationId: op.id,
          operatorId: op.defaultOperatorId!,
          stationId: op.defaultStationId,
          locationId: op.defaultLocationId,
          startSec: +t2.toFixed(1),
          endSec: +(t2 + part2).toFixed(1),
          batchMode: 'one_piece',
          batchSize: 1,
          mudaTagIds: [],
          segmentGroupId: segId,
          kaizenNote: 'Interrupted segment 2/2',
          excluded: false,
          cycleIndex: cyc,
        });
        if (isVid2) video2T = t2 + part2 + 0.5;
        else video1T = t2 + part2 + 0.5;
        continue;
      }

      let obsStart = +curT.toFixed(1);
      let obsEnd = +(curT + dur).toFixed(1);
      let advanceCursor = true;
      if (op.id === 'ed-o9' && machWin['ed-o8']) {
        obsStart = +(machWin['ed-o8'].start + 1.0).toFixed(1);
        obsEnd = +(obsStart + dur).toFixed(1);
        advanceCursor = false;
      } else if (op.id === 'ed-o12' && machWin['ed-o11']) {
        obsStart = +(machWin['ed-o11'].start + 1.0).toFixed(1);
        obsEnd = +(obsStart + dur).toFixed(1);
        advanceCursor = false;
      }
      if (op.id === 'ed-o8' || op.id === 'ed-o11') {
        machWin[op.id] = { start: obsStart, end: obsEnd };
      }

      observations.push({
        id: `ed-obs-${op.id}-${cyc}`,
        videoId: vidId,
        operationId: op.id,
        operatorId: op.defaultOperatorId!,
        stationId: op.defaultStationId,
        locationId: op.defaultLocationId,
        startSec: obsStart,
        endSec: obsEnd,
        batchMode: op.batchMode,
        batchSize: op.defaultBatchSize,
        mudaTagIds,
        ...(Object.keys(mudaDurations).length ? { mudaDurations } : {}),
        ...(Object.keys(mudaNotes).length ? { mudaNotes } : {}),
        ...(maskedOnce ? { maskedOnce: true, maskedByMachineOpId: 'ed-o11' } : {}),
        kaizenNote,
        excluded,
        cycleIndex: cyc,
      });
      if (advanceCursor) {
        if (isVid2) video2T = obsEnd + 0.5;
        else video1T = obsEnd + 0.5;
      }
    }
  }

  // Live Gemba cyclic verification laps (so Live Mode -> Time Study & Gantt immediately display real laps!)
  let liveT = 2;
  for (const opId of ['ed-o1', 'ed-o2', 'ed-o3', 'ed-o4', 'ed-o5', 'ed-o6']) {
    const op = cyclicOps.find(o => o.id === opId)!;
    const dur = +((baseDur[opId] ?? 35) + (rnd() - 0.5) * 1.6).toFixed(1);
    observations.push({
      id: `ed-live-cyc-${opId}`,
      videoId: DEMO_EDRIVE_LIVE_ID,
      operationId: op.id,
      operatorId: op.defaultOperatorId!,
      stationId: op.defaultStationId,
      locationId: op.defaultLocationId,
      startSec: +liveT.toFixed(1),
      endSec: +(liveT + dur).toFixed(1),
      batchMode: 'one_piece',
      batchSize: 1,
      mudaTagIds: [],
      kaizenNote: 'Live Gemba verification lap',
      excluded: false,
      cycleIndex: TOTAL_VIDEO_CYCLES,
    });
    liveT += dur + 1.0;
  }

  // Real Video & Live SMED observations for measured SMED steps
  let smedVidT = video1T + 10;
  let smedLiveT = liveT + 6;
  smedDefs.forEach((s, idx) => {
    const opId = `ed-sm${idx + 1}`;
    if (s.mode === 'video') {
      observations.push({
        id: `ed-obs-${opId}-1`,
        videoId: DEMO_EDRIVE_VIDEO_1_ID,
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
        id: `ed-obs-${opId}-1`,
        videoId: DEMO_EDRIVE_LIVE_ID,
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
      id: 'ed-buf1', name: 'WIP Stator ST1→ST3', afterOperationId: 'ed-o3', fromStationId: 'ed-st1', toStationId: 'ed-st3',
      wipMin: 14, wipAvg: 28, wipMax: 38, maxCapacity: 20, transferBatchSize: 2, note: 'Overflows during press micro-stops',
    },
    {
      id: 'ed-buf2', name: 'WIP Inverter ST2→ST3', afterOperationId: 'ed-o6', fromStationId: 'ed-st2', toStationId: 'ed-st3',
      wipMin: 6, wipAvg: 12, wipMax: 16, maxCapacity: 18, transferBatchSize: 2, note: 'Feeder branch B supermarket lane',
    },
    {
      id: 'ed-buf3', name: 'WIP EOL ST5→ST6 (Batch x4)', afterOperationId: 'ed-o14', fromStationId: 'ed-st5', toStationId: 'ed-st6',
      wipMin: 2, wipAvg: 8, wipMax: 12, maxCapacity: 16, transferBatchSize: 4, note: 'Accumulates 4 units per export crate',
    },
  ];

  const blocks: LayoutBlock[] = [
    { id: 'ed-b-st1', type: 'station', refId: 'ed-st1', label: 'ST1 Stator', x: 4, y: 4, width: 10, height: 6, accessSide: 'bottom', color: '#1746a2' },
    { id: 'ed-b-st2', type: 'station', refId: 'ed-st2', label: 'ST2 Inverter', x: 4, y: 20, width: 10, height: 6, accessSide: 'top', color: '#0369a1' },
    { id: 'ed-b-st3', type: 'station', refId: 'ed-st3', label: 'ST3 Marriage', x: 24, y: 11, width: 12, height: 8, accessSide: 'left', color: '#0f766e' },
    { id: 'ed-b-st4', type: 'station', refId: 'ed-st4', label: 'ST4 Dyno x2', x: 44, y: 5, width: 10, height: 7, accessSide: 'bottom', color: '#b45309' },
    { id: 'ed-b-st5', type: 'station', refId: 'ed-st5', label: 'ST5 HV/Leak', x: 44, y: 19, width: 10, height: 7, accessSide: 'top', color: '#0d7f4d' },
    { id: 'ed-b-st6', type: 'station', refId: 'ed-st6', label: 'ST6 EOL Pack', x: 62, y: 12, width: 10, height: 7, accessSide: 'left', color: '#555047' },
    { id: 'ed-b-obs1', type: 'obstacle', label: 'Pillar & Guard', x: 16, y: 11, width: 5, height: 8, accessSide: 'bottom', color: '#57534e' },
    { id: 'ed-b-obs2', type: 'obstacle', label: 'HV Test Cabinet', x: 38, y: 12, width: 4, height: 7, accessSide: 'bottom', color: '#57534e' },
    { id: 'ed-b-obs3', type: 'obstacle', label: 'Conveyor Spine', x: 56, y: 14, width: 4, height: 3, accessSide: 'bottom', color: '#57534e' },
    { id: 'ed-b-l1', type: 'location', refId: 'ed-loc1', label: 'Stator Rack', x: 4, y: 32, width: 11, height: 4, accessSide: 'top', color: '#1746a2' },
    { id: 'ed-b-l2', type: 'location', refId: 'ed-loc2', label: 'Inverter Super.', x: 24, y: 32, width: 13, height: 4, accessSide: 'top', color: '#b45309' },
    { id: 'ed-b-l4', type: 'location', refId: 'ed-loc4', label: 'Oil QC Bay', x: 42, y: 32, width: 10, height: 4, accessSide: 'top', color: '#0369a1' },
    { id: 'ed-b-l5', type: 'location', refId: 'ed-loc5', label: 'Red-Bin Scrap', x: 26, y: 3, width: 8, height: 4, accessSide: 'bottom', color: '#c81e1e' },
    { id: 'ed-b-l3', type: 'location', refId: 'ed-loc3', label: 'Export Zone', x: 60, y: 32, width: 12, height: 4, accessSide: 'top', color: '#0f766e' },
  ];

  // Simulation relayout: move Inverter Supermarket right next to ST2 and bring Stator Rack closer to ST1
  const simLayoutBlocks: LayoutBlock[] = blocks.map(b => {
    if (b.id === 'ed-b-l2') return { ...b, x: 15, y: 21, width: 8, height: 5, accessSide: 'left', label: 'Inverter Flow Rack (Sim)' };
    if (b.id === 'ed-b-l1') return { ...b, x: 15, y: 4, width: 8, height: 5, accessSide: 'left', label: 'Stator Flow Rack (Sim)' };
    return { ...b };
  });

  // 3 ready-to-compare Shojinka flexible staffing scenarios (3 Ops / 5 Ops / 6 Ops)
  const scenarios: StaffingScenario[] = [
    {
      id: 'sc-3ops',
      name: 'Low Demand · 3 Ops (210 s)',
      operatorCount: 3,
      taktSeconds: 210,
      moves: {
        'ed-o1': 'sc-op-1', 'ed-o2': 'sc-op-1', 'ed-o3': 'sc-op-1', 'ed-o4': 'sc-op-1', 'ed-o5': 'sc-op-1',
        'ed-o6': 'sc-op-2', 'ed-o7': 'sc-op-2', 'ed-o8': 'sc-op-2', 'ed-o9': 'sc-op-2', 'ed-o10': 'sc-op-2',
        'ed-o11': 'sc-op-3', 'ed-o12': 'sc-op-3', 'ed-o13': 'sc-op-3', 'ed-o14': 'sc-op-3', 'ed-o15': 'sc-op-3',
      },
    },
    {
      id: 'sc-5ops',
      name: 'Nominal · 5 Ops (140.6 s)',
      operatorCount: 5,
      taktSeconds: 140.6,
      moves: {
        'ed-o1': 'sc-op-1', 'ed-o2': 'sc-op-1', 'ed-o3': 'sc-op-1',
        'ed-o4': 'sc-op-2', 'ed-o5': 'sc-op-2', 'ed-o6': 'sc-op-2',
        'ed-o7': 'sc-op-3', 'ed-o8': 'sc-op-3', 'ed-o9': 'sc-op-3', 'ed-o10': 'sc-op-3',
        'ed-o11': 'sc-op-4', 'ed-o12': 'sc-op-4',
        'ed-o13': 'sc-op-5', 'ed-o14': 'sc-op-5', 'ed-o15': 'sc-op-5',
      },
    },
    {
      id: 'sc-6ops',
      name: 'Peak Ramp · 6 Ops (115 s)',
      operatorCount: 6,
      taktSeconds: 115,
      moves: {
        'ed-o1': 'sc-op-1', 'ed-o2': 'sc-op-1',
        'ed-o3': 'sc-op-2', 'ed-o4': 'sc-op-2',
        'ed-o5': 'sc-op-3', 'ed-o6': 'sc-op-3',
        'ed-o7': 'sc-op-4', 'ed-o8': 'sc-op-4', 'ed-o9': 'sc-op-4', 'ed-o10': 'sc-op-4',
        'ed-o11': 'sc-op-5', 'ed-o12': 'sc-op-5',
        'ed-o13': 'sc-op-6', 'ed-o14': 'sc-op-6', 'ed-o15': 'sc-op-6',
      },
    },
  ];

  // Consolidated 17-card Master PDCA Portfolio spanning ALL 9 Lean source modules
  const pdca: PdcaAction[] = [
    {
      id: 'ed-pdca-muda-note-1', title: 'Poka-yoke HV connector guide (6 linked occurrences)',
      source: 'muda', phase: 'D', owner: 'Quality Eng.', dueDate: '2026-06-10',
      operationIds: ['ed-o7'], mudaTagId: 'muda-defects', mudaNote: 'HV connector latch binding',
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 3200,
      simLink: { kind: 'muda_note', refId: 'muda-defects::hv connector latch binding' },
      note: 'Eliminates all 6 linked HV connector latch binding occurrences on ST3.',
    },
    {
      id: 'ed-pdca-muda-note-2', title: 'Shadow board & captive torque socket at ST2 (4 linked occurrences)',
      source: 'muda', phase: 'C', owner: 'Line Lead', dueDate: '2026-06-05',
      operationIds: ['ed-o6'], mudaTagId: 'muda-motion', mudaNote: 'Torque socket missing from rack',
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 950,
      simLink: { kind: 'muda_note', refId: 'muda-motion::torque socket missing from rack' },
      note: 'Eliminates all 4 linked socket search occurrences on ST2.',
    },
    {
      id: 'ed-pdca-muda-note-3', title: 'Two-bin AGV buffer trigger at ST2 (4 linked occurrences)',
      source: 'muda', phase: 'P', owner: 'Logistics', dueDate: '2026-06-18',
      operationIds: ['ed-o4'], mudaTagId: 'muda-waiting', mudaNote: 'AGV tote arrival delay',
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 1400,
      simLink: { kind: 'muda_note', refId: 'muda-waiting::agv tote arrival delay' },
      note: 'Triggers AGV dispatch at 30% tote level to remove waiting delays.',
    },
    {
      id: 'ed-pdca-muda-burr', title: 'Supplier mold trim maintenance to eliminate OP10 deburring',
      source: 'muda', phase: 'P', owner: 'SQE', dueDate: '2026-07-01',
      operationIds: ['ed-o10'], mudaTagId: 'muda-defects',
      reductionMode: 'pct', reductionValue: 90, enabled: true, capexCost: 4800,
      simLink: { kind: 'muda_pct', refId: 'muda-defects' },
      note: 'Removes 90% of manual casting deburring at bottleneck ST3.',
    },
    {
      id: 'ed-pdca-ws', title: 'Delegate OFF1 & OFF2 replenishment to Water Spider + split OP06',
      source: 'yamazumi', phase: 'D', owner: 'Logistics', dueDate: '2026-06-20',
      operationIds: ['ed-off1', 'ed-off2', 'ed-o6'],
      reductionMode: 'sec', reductionValue: 18.0, enabled: true, capexCost: 6500,
      simLink: { kind: 'op_reduction', refId: 'ed-off1' },
      note: 'Moves periodic pallet/kanban runs to OP6 Water Spider and balances OP2 below Takt.',
    },
    {
      id: 'ed-pdca-parallel', title: 'Add 2nd parallel Dyno & NVH bench at ST4 (x2)',
      source: 'yamazumi', phase: 'P', owner: 'CapEx Team', dueDate: '2026-09-01',
      operationIds: ['ed-o11'],
      reductionMode: 'sec', reductionValue: 42.0, enabled: true, capexCost: 18000,
      simLink: { kind: 'station_parallel', refId: 'ed-st4' },
      note: 'Halves effective cycle load of automated dyno run and enables 100% masked oil check.',
    },
    {
      id: 'ed-pdca-smed-oed1', title: 'SMED OED: Pre-stage 800V fixture cart & pre-heater outside changeover',
      source: 'smed', phase: 'D', owner: 'Tooling', dueDate: '2026-06-15',
      operationIds: ['ed-sm3', 'ed-sm4'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 4200,
      smedEffect: { kind: 'externalize' }, simLink: { kind: 'smed', refId: 'ed-sm3' },
      note: 'Converts 245 s of internal setup to external OED.',
    },
    {
      id: 'ed-pdca-smed-oed2', title: 'SMED OED: Pre-kit SiC trays, export crates & MES ribbon',
      source: 'smed', phase: 'D', owner: 'Logistics', dueDate: '2026-06-18',
      operationIds: ['ed-sm9', 'ed-sm19', 'ed-sm20'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 1500,
      smedEffect: { kind: 'externalize' }, simLink: { kind: 'smed', refId: 'ed-sm9' },
      note: 'Converts 252 s of logistics prep to external OED.',
    },
    {
      id: 'ed-pdca-smed-crew2', title: 'SMED Pit-Crew 2: Parallelize ST1 & ST2 swaps',
      source: 'smed', phase: 'C', owner: 'Maintenance', dueDate: '2026-06-25',
      operationIds: ['ed-sm2', 'ed-sm5', 'ed-sm6', 'ed-sm7', 'ed-sm8'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 2800,
      smedEffect: { kind: 'parallelize', targetCrewIndex: 2 }, simLink: { kind: 'smed', refId: 'ed-sm2', meta: 'Crew 2' },
      note: 'Dedicated Crew 2 runs ST1/ST2 swaps in parallel with ST3 press.',
    },
    {
      id: 'ed-pdca-smed-crew3', title: 'SMED Pit-Crew 3: Parallelize ST4 Dyno & ST5 HV swaps',
      source: 'smed', phase: 'C', owner: 'Test Eng.', dueDate: '2026-06-25',
      operationIds: ['ed-sm14', 'ed-sm15', 'ed-sm16', 'ed-sm17', 'ed-sm18', 'ed-sm24'],
      reductionMode: 'pct', reductionValue: 100, enabled: true, capexCost: 2400,
      smedEffect: { kind: 'parallelize', targetCrewIndex: 3 }, simLink: { kind: 'smed', refId: 'ed-sm14', meta: 'Crew 3' },
      note: 'Crew 3 prepares Dyno/HV test benches simultaneously.',
    },
    {
      id: 'ed-pdca-smed-stream', title: 'SMED Stage 4: Hydraulic quick clamps & Go/No-Go gauge (-40%)',
      source: 'smed', phase: 'P', owner: 'Methods', dueDate: '2026-07-10',
      operationIds: ['ed-sm10', 'ed-sm11', 'ed-sm12', 'ed-sm13', 'ed-sm23'],
      reductionMode: 'pct', reductionValue: 40, enabled: true, capexCost: 5500,
      smedEffect: { kind: 'streamline' }, simLink: { kind: 'smed', refId: 'ed-sm10', meta: '-40%' },
      note: 'Cuts remaining critical-path press setup by 40%.',
    },
    {
      id: 'ed-pdca-vsm', title: 'Kanban cap on ST1→ST3 WIP buffer (28 → 10 pcs)',
      source: 'vsm', phase: 'D', owner: 'Supply Chain', dueDate: '2026-06-28',
      operationIds: ['ed-o3'],
      reductionMode: 'sec', reductionValue: 0, enabled: true, capexCost: 1200,
      vsmEffect: { bufferId: 'ed-buf1', targetWipAvg: 10 }, simLink: { kind: 'vsm_wip', refId: 'ed-buf1' },
      note: 'Eliminates buffer overflow and cuts end-to-end lead time by > 40 min.',
    },
    {
      id: 'ed-pdca-spag', title: 'Relocate Inverter & Stator flow racks beside ST1/ST2 bypassing pillar',
      source: 'spaghetti', phase: 'P', owner: 'IE Team', dueDate: '2026-07-15',
      operationIds: ['ed-o4'],
      reductionMode: 'sec', reductionValue: 4.5, enabled: true, capexCost: 2600,
      simLink: { kind: 'walking', refId: 'ed-o4' },
      note: 'Eliminates A* detour around central pillar and cuts operator walking distance.',
    },
    {
      id: 'ed-pdca-ergo', title: 'Zero-gravity articulated hoist for 26 kg stator load (REBA 11 → 3)',
      source: 'ergo', phase: 'P', owner: 'EHS / Ergo', dueDate: '2026-07-20',
      operationIds: ['ed-o1'],
      reductionMode: 'sec', reductionValue: 4.0, enabled: true, capexCost: 7800,
      simLink: { kind: 'ergo', refId: 'ed-o1' },
      note: 'Eliminates critical lumbar & shoulder exposure on ST1.',
    },
    {
      id: 'ed-pdca-pert', title: 'Standardize ST3 Baton Zone handoff & decouple OP12 oil sampling',
      source: 'pert', phase: 'A', owner: 'Supervisor', dueDate: '2026-06-12',
      operationIds: ['ed-o7', 'ed-o9', 'ed-o12'],
      reductionMode: 'sec', reductionValue: 3.5, enabled: true, capexCost: 600,
      note: 'Absorbs variant load swings across 6 product references.',
    },
    {
      id: 'ed-pdca-cap', title: 'Deploy Shojinka 5/5/3 modulated shift plan for 3x8 seasonal ramp',
      source: 'capacity', phase: 'P', owner: 'Plant Ops', dueDate: '2026-08-05',
      operationIds: ['ed-o7'],
      reductionMode: 'sec', reductionValue: 0, enabled: true, capexCost: 1100,
      simLink: { kind: 'capacity', refId: '3x8_5d' },
      note: 'Flexes night-shift staffing to 3 operators (210 s Takt) without overtime.',
    },
    {
      id: 'ed-pdca-sop', title: 'Roll out visual TWI SOP cards & Poka-Yoke callouts at ST1 & ST3',
      source: 'sop', phase: 'A', owner: 'Training Lead', dueDate: '2026-06-30',
      operationIds: ['ed-o1', 'ed-o7'],
      reductionMode: 'pct', reductionValue: 4, enabled: true, capexCost: 450,
      note: 'Locks standard key points and torque sequence across all shifts.',
    },
  ];

  const baseKaizen = defaultKaizen();

  const videos = [
    { id: DEMO_EDRIVE_VIDEO_1_ID, name: 'E-Drive 800V — Main Study & SMED Video', durationSec: Math.ceil(smedVidT + 15), fileName: 'edrive-800v-main', isSyntheticDemo: true },
    { id: DEMO_EDRIVE_VIDEO_2_ID, name: 'E-Drive 800V — Shift 2 Verification Clip', durationSec: Math.ceil(video2T + 10), fileName: 'edrive-800v-shift2', isSyntheticDemo: true },
    { id: DEMO_EDRIVE_LIVE_ID, name: 'E-Drive 800V — Live Gemba Session', durationSec: Math.ceil(smedLiveT + 15), fileName: 'edrive-800v-live', isSyntheticDemo: false, isLiveStopwatch: true },
  ];
  const anchored = assignMissingTakeAnchors(observations, videos);

  return {
    id: DEMO_EDRIVE_PROJECT_ID,
    name: 'E-Drive 800V Assembly Cell',
    description: 'Complete 16-module reference study: 6 stations (converging PERT branches, Fixed press monument, Baton Zone, x2 Dyno, Batch x4), 6 operators (incl. Water Spider), 5 location kinds, 3 A* obstacles + Sim relayout, 2 videos + Live Gemba session, 6 Mixed-Model variants, 210 obs (interrupted segments, Basic MOST N=0, Rating/PFD overrides, 1/3 periodic & once masking, 5 outliers + 1 excluded, 2 unexplained spikes, 4 recurring Muda+Note groups), 24 SMED Pit-Crew steps, 3 Shojinka scenarios, illustrated privacy-blurred TWI SOPs, and 17 Master PDCA actions across all 9 Lean sources.',
    schemaVersion: SCHEMA_VERSION,
    timeUnit: 'sec',
    videos,
    stations,
    locations,
    operators,
    operations,
    observations: anchored.observations,
    nextTakeSeq: anchored.nextTakeSeq,
    buffers,
    mudaTags: [...BUILTIN_MUDA.map(m => ({ ...m })), customMudaTag],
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
      confidenceLevelPct: 95,
      targetPrecisionPct: 5,
    },
    variants: [
      { id: 'v-base400', code: 'V400', name: 'Base 400V', mixPct: 30, opMultipliers: { 'ed-o2': 0.9, 'ed-o6': 0.85, 'ed-o13': 0.85 } },
      { id: 'v-perf800', code: 'V800', name: 'Perf 800V', mixPct: 25, opMultipliers: { 'ed-o6': 1.15, 'ed-o7': 1.1, 'ed-o11': 1.15 } },
      { id: 'v-awd', code: 'AWD', name: 'AWD Dual', mixPct: 18, opMultipliers: { 'ed-o3': 1.25, 'ed-o6': 1.3, 'ed-o11': 1.25, 'ed-o13': 1.2 } },
      { id: 'v-cold', code: 'COLD', name: 'Export Cold', mixPct: 12, opMultipliers: { 'ed-o2': 1.2, 'ed-o5': 1.15, 'ed-o15': 1.1 } },
      { id: 'v-heavy', code: 'HD', name: 'Heavy Duty', mixPct: 10, opMultipliers: { 'ed-o1': 1.15, 'ed-o7': 1.25, 'ed-o8': 1.2, 'ed-o11': 1.3 } },
      { id: 'v-fleet', code: 'FLT', name: 'Fleet Spec', mixPct: 5, opMultipliers: { 'ed-o5': 0.9, 'ed-o10': 0.5, 'ed-o13': 1.05 } },
    ],
    costing: {
      laborRatePerHour: 48,
      currency: 'EUR',
      changeoversPerWeek: 6,
      machineDowntimeRatePerHour: 360,
    },
    governance: {
      ...defaultGovernance(),
      author: 'A. Martin (Methods)',
      reviewer: 'L. Bernard (IE Lead)',
      version: '2.0',
      status: 'approved',
      effectiveDate: '2026-12-23',
    },
    kaizen: {
      ...baseKaizen,
      active: Boolean(opts.withKaizen),
      virtualBars: [{ id: 'ws-bar', name: 'Water Spider (Sim)' }],
      moves: {
        'ed-off1': 'ws-bar',
        'ed-off2': 'ws-bar',
      },
      splits: {
        'ed-o6': {
          part1Name: 'Torque HV Studs 1-4',
          part2Name: 'Torque HV Studs 5-8',
          targetBar: 'ed-op4',
          secondPct: 35,
        },
      },
      reductionPct: {
        'ed-o1': 11,
        'ed-o4': 14,
      },
      mudaReductionPct: { 'muda-defects': 90 },
      stationParallel: { 'ed-st4': 2 },
      maskedOverrides: {
        'ed-o12': { machineOpId: 'ed-o11', ratio: 1, everyK: 1 },
      },
      simPredecessors: {
        'ed-o12': ['ed-o8'],
      },
      vsmBufferOverrides: {
        'ed-buf1': { wipAvg: 10, wipMax: 14 },
      },
      simBuffers: [
        {
          id: 'ed-sim-buf-dyno',
          name: 'Sim FIFO Dyno Lane',
          afterOperationId: 'ed-o10',
          fromStationId: 'ed-st3',
          toStationId: 'ed-st4',
          wipMin: 2,
          wipAvg: 4,
          wipMax: 6,
          maxCapacity: 8,
          transferBatchSize: 1,
          note: 'Virtual FIFO lane decoupling press & parallel dyno benches',
        },
      ],
      simSteps: [
        {
          id: 'ed-sim-plc',
          name: 'PLC Auto-Verify HV Interlock',
          stationId: 'ed-st5',
          operatorId: 'ed-op5',
          category: 'VA',
          durationSec: 4,
          insertAfterOpId: 'ed-o13',
        },
      ],
      layoutBlocks: simLayoutBlocks,
      scenarios,
      shiftScenarios: {
        '2x8': ['sc-5ops', 'sc-5ops'],
        '3x8_5d': ['sc-5ops', 'sc-5ops', 'sc-3ops'],
        '4x8': ['sc-6ops', 'sc-5ops', 'sc-3ops'],
      },
      pdca,
    },
    updatedAt: Date.now(),
  };
}

// Backward-compatible aliases
export const DEMO_PRO_PROJECT_ID = DEMO_EDRIVE_PROJECT_ID;
export const DEMO_PRO_VIDEO_ID = DEMO_EDRIVE_VIDEO_1_ID;
export const DEMO_PRO_LIVE_ID = DEMO_EDRIVE_LIVE_ID;
export const buildDemoAeroDrive = buildDemoEDrive;
