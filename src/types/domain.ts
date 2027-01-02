export type Category = 'VA' | 'NNVA' | 'MUDA' | 'MACHINE';
export type BatchMode = 'one_piece' | 'batch' | 'periodic';
export type Scope = 'cyclic' | 'off_cycle';
export type FrequencyMode = 'every_x_pieces' | 'per_time_interval' | 'per_changeover';
export type TimeUnit = 'sec' | 'cmin' | 'tmu' | 'mmss';
export type UnitSystem = 'metric_25cm' | 'imperial_1ft';
export type RegimeId = '1x8' | '2x8' | '3x8_5d' | '4x8' | '5x8';
export type LocationKind = 'rack' | 'tool_board' | 'buffer' | 'qc' | 'scrap' | 'supermarket' | 'printer' | 'other';
export type AccessSide = 'top' | 'bottom' | 'left' | 'right' | 'center';

export interface VideoAsset {
  id: string; name: string; durationSec: number; fileName: string; isSyntheticDemo: boolean;
  /** True when created as a live stopwatch session without an attached video file. */
  isLiveStopwatch?: boolean;
  /** Optional relative or local file path hint used for automatic video relinking on startup or file open. */
  sourcePath?: string;
  /** Optional file size in bytes to disambiguate identically named videos during automatic relinking. */
  fileSize?: number;
}
export interface Station {
  id: string; name: string; code: string; color: string; order: number;
  /** Optional list of eligible operator IDs (>= 2 = Shared / Baton Zone where whoever has free time performs the tasks). */
  sharedOperatorIds?: string[];
  /** Optional number of identical parallel stations (>= 1, default 1). */
  parallelCount?: number;
  /** Single operator or simultaneous multi-operator (Bi-Face) station work mode. */
  workMode?: 'single' | 'multi_manned';
  /** Optional station rework rate % (0..50, default 0) scaling effective flow by 1 / (1 - p). */
  reworkRatePct?: number;
}
export interface Location { id: string; name: string; code: string; kind: LocationKind; isOffProcess: boolean; color: string; }
export interface Operator { id: string; name: string; code: string; color: string; role: 'line' | 'support'; defaultStationId?: string; }
export interface MudaTag { id: string; name: string; color: string; builtin: boolean; }

export interface FrequencyConfig {
  mode: FrequencyMode;
  piecesInterval: number;
  timeIntervalSec: number;
  manualDurationSec?: number;
  originStationId?: string;
}

export interface SopAnnotation {
  id: string;
  kind: 'arrow' | 'box' | 'badge';
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
  color?: string;
}

export interface OperationSopStep {
  keyPoints?: string;
  reasons?: string;
  safetyNotes?: string;
  qualityCheck?: string;
  toolsAndParts?: string;
  snapshotDataUrl?: string;
  snapshotTimeSec?: number;
  facesBlurred?: boolean;
  annotations?: SopAnnotation[];
}

export interface ErgoAssessment {
  neck: number;
  trunk: number;
  legs: number;
  force: number;
  upperArm: number;
  lowerArm: number;
  wrist: number;
  coupling: number;
  activity: number;
  postureTimeSec?: number;
  note?: string;
}

export interface Operation {
  id: string; sequenceOrder: number; name: string; code: string;
  scope: Scope; category: Category;
  defaultStationId?: string; defaultOperatorId?: string; defaultLocationId?: string;
  batchMode: BatchMode; defaultBatchSize: number;
  frequencyConfig?: FrequencyConfig;
  defaultMudaTagIds: string[]; kaizenNote: string; manualLrtOverrideSec?: number;
  /** Optional machine operation ID during which this operation runs in masked/parallel time. */
  maskedByMachineOpId?: string;
  /** Optional ordered list of machine operation IDs for multi-machine cascade masking (or parallel machine-during-machine). */
  maskedByMachineOpIds?: string[];
  /** Fraction (0..1] of this operation performed in parallel / masked behind machine time (default 1 = 100%, or derived from maskedEveryK). */
  maskedFrequencyRatio?: number;
  /** Periodic masking interval: masked 1 time every K cycles (e.g., 5 => once per 5 parts, ratio = 1/5). */
  maskedEveryK?: number;
  /** PERT precedence constraints: IDs of cyclic operations that must finish before this operation can start. */
  predecessorIds?: string[];
  /** Per-operation Performance Rating % override (manual ops only). */
  ratingPctOverride?: number;
  /** Per-operation PFD allowance % override (manual ops only). */
  pfdPctOverride?: number;
  /** Optional Basic MOST sequence formula (e.g. "A1 B0 G1 A1 B0 P3 A0"). */
  mostCode?: string;
  /** Anchor operation to its default station/operator during RPW auto-balancing (monument equipment). */
  fixedStation?: boolean;
  /** SMED classification for changeover operations. */
  smedType?: 'internal' | 'external';
  /** SMED crew assignment (1-based index: Crew 1, Crew 2...). */
  smedCrewIndex?: number;
  /** Standard Work Instruction (TWI SOP) step details and video snapshot. */
  sop?: OperationSopStep;
  /** Ergonomic posture & load assessment (REBA/RULA inputs). */
  ergo?: ErgoAssessment;
  /** Twin process operation ID for shared SOP/MOST/REBA & Welch homogeneity check (never pools samples). */
  sameProcessAsOpId?: string;
  /** Optional conditional routing share in (0, 1] (default 1). */
  routingShare?: number;
  /** Temporary simulated fallback duration (s) used strictly while n === 0 after 1-click handover to Measured. */
  simFallbackSec?: number;
  /** Source phase label (e.g. 'T0') when unchanged operation was carried over into T1+; purged on 1st new take. */
  inheritedFromPhase?: string;
}

export interface MudaEntry {
  id: string;
  tagId: string;
  note?: string;
  durationSec?: number;
}

export type PartQualityStatus = 'ok' | 'rework' | 'scrap';

export interface Observation {
  id: string; videoId: string; operationId: string;
  stationId?: string; locationId?: string; operatorId: string;
  startSec: number; endSec: number;
  batchMode: BatchMode; batchSize: number;
  mudaTagIds: string[];
  /** Multi-occurrence Muda declarations (supports multiple entries of the same Muda type with independent notes & durations). */
  mudaEntries?: MudaEntry[];
  /** Optional real Muda duration (in raw seconds) per tagged mudaId for this observation. */
  mudaDurations?: Record<string, number>;
  /** Optional per-Muda-tag root-cause note (mudaTagId -> note) enabling exact multi-occurrence linking even when multiple Mudas share one observation. */
  mudaNotes?: Record<string, string>;
  /** Marks this single observation as performed in masked time behind a machine without converting the whole operation. */
  maskedOnce?: boolean;
  /** Optional machine operation ID behind which this single observation was masked. */
  maskedByMachineOpId?: string;
  /** Links multiple non-contiguous time segments that belong to the same execution of an operation. */
  segmentGroupId?: string;
  /** Monotonic 1-based take sequence number within the study (immutable once assigned). */
  takeSeq?: number;
  /** Human-readable unique take & video anchor ID (e.g. "LineA_1-T0014"), immutable across duration/timestamp edits. */
  takeCode?: string;
  /** Part quality outcome for this observation ('ok' default, 'rework', or 'scrap'). */
  qualityStatus?: PartQualityStatus;
  kaizenNote: string; excluded: boolean; cycleIndex?: number;
}

export interface WipBuffer {
  id: string; name: string; afterOperationId?: string; fromStationId?: string; toStationId?: string;
  wipMin: number; wipAvg: number; wipMax: number; maxCapacity: number; transferBatchSize: number;
  locationId?: string; note: string;
}

export interface LayoutBlock {
  id: string; type: 'station' | 'location' | 'obstacle'; refId?: string; label: string;
  x: number; y: number; width: number; height: number; accessSide: AccessSide; color: string;
  /** Optional buffer/rack piece capacity displayed on floorplan block. */
  capacity?: number;
}
export interface ShopfloorLayout {
  unitSystem: UnitSystem; gridCols: number; gridRows: number; blocks: LayoutBlock[];
  backgroundImage?: { dataUrl: string; opacity: number; scale: number; offsetX: number; offsetY: number };
}

export interface ShiftRegime { id: RegimeId; label: string; shiftsPerWeek: number; daysPerWeek: number; }
export interface TaktConfig {
  mode: 'direct' | 'calculated';
  taktSeconds: number;
  configured?: boolean;
  shiftGrossMin: number; plannedBreaksMin: number; oeePct: number;
  demandPeriod: 'shift' | 'day' | 'week' | 'year';
  customerDemand: number; activeRegime: RegimeId; workingWeeksPerYear: number;
  regimes: ShiftRegime[]; targetCyclePct: number;
}
export interface LrtConfig { tolerancePct: number; toleranceSec: number; minRepeats: number; variationThresholdPct: number; }

export type PdcaPhase = 'P' | 'D' | 'C' | 'A';
export type PdcaSource = 'muda' | 'yamazumi' | 'gantt' | 'pert' | 'spaghetti' | 'vsm' | 'capacity' | 'smed' | 'ergo' | 'sop' | 'layout' | 'general';
export interface PdcaSmedEffect {
  kind: 'externalize' | 'parallelize' | 'streamline';
  targetCrewIndex?: number;
}
export interface PdcaVsmEffect {
  bufferId: string;
  targetWipAvg: number;
}
export interface PdcaSimLink {
  kind: 'op_reduction' | 'muda_pct' | 'muda_note' | 'smed' | 'vsm_wip' | 'station_parallel' | 'op_split' | 'walking' | 'ergo' | 'capacity';
  refId?: string;
  meta?: string;
}
export interface PdcaAction {
  id: string;
  title: string;
  phase: PdcaPhase;
  source?: PdcaSource;
  owner: string;
  dueDate: string;
  operationIds: string[];
  mudaTagId?: string;
  /** Optional trimmed Muda cause note; when set alongside mudaTagId, dynamically targets all occurrences matching (mudaTagId + mudaNote). */
  mudaNote?: string;
  reductionMode: 'sec' | 'pct';
  reductionValue: number;
  enabled: boolean;
  note: string;
  /** Optional one-off implementation CapEx for ROI / payback calculation. */
  capexCost?: number;
  /** Optional SMED simulation transformation driven by this PDCA card. */
  smedEffect?: PdcaSmedEffect;
  /** Optional Mini-VSM WIP buffer reduction target driven by this PDCA card. */
  vsmEffect?: PdcaVsmEffect;
  /** Optional structured link back to the originating simulation action/parameter. */
  simLink?: PdcaSimLink;
  /** Stable Yokoten identifier linking common actions across sister lines. */
  sharedGroupId?: string;
  /** Readable name of the originating study/line (e.g., "Line 1 — E-Drive 800V"). */
  originStudyName?: string;
  /** When true (default on Yokoten copies), CapEx is counted once in multi-line consolidation instead of per line. */
  sharedCapex?: boolean;
}
export interface KaizenSplit {
  /** Custom name for the first sub-task (remains on primary bar). */
  part1Name?: string;
  /** Custom name for the second sub-task (moved to targetBar). */
  part2Name?: string;
  targetBar: string;
  /** Percentage (1..99) of this operation assigned to part 2 (targetBar). */
  secondPct: number;
}

export interface StaffingScenario {
  id: string;
  name: string;
  operatorCount: number;
  /** Target takt time (s) for this flexible staffing scenario. */
  taktSeconds: number;
  /** operationId -> scenario bar key ('sc-op-1', 'sc-op-2', ...) */
  moves: Record<string, string>;
  /** Optional operation splits within this scenario */
  splits?: Record<string, KaizenSplit>;
}

export interface KaizenMaskedOverride {
  machineOpId: string;
  /** Optional ordered list of machine operation IDs for multi-machine cascade masking. */
  machineOpIds?: string[];
  /** Parallel frequency ratio in [0, 1] (e.g. 0.5 = 1 out of 2 cycles). */
  ratio: number;
  everyK?: number;
}

export interface SimStep {
  id: string;
  name: string;
  stationId?: string;
  stationName?: string;
  operatorId?: string;
  category: Category;
  durationSec: number;
  insertAfterOpId?: string;
}

export interface SimScenario {
  id: string;
  name: string;
  description?: string;
  createdAt?: number;
  moves?: Record<string, string>;
  virtualBars?: { id: string; name: string }[];
  eliminateMuda?: boolean;
  eliminateVariation?: boolean;
  targetTimes?: Record<string, number>;
  reductionPct?: Record<string, number>;
  mudaReductionPct?: Record<string, number>;
  splits?: Record<string, KaizenSplit>;
  stationParallel?: Record<string, number>;
  maskedOverrides?: Record<string, KaizenMaskedOverride | null>;
  vsmWipOverrides?: Record<string, number>;
  vsmBufferOverrides?: Record<string, Partial<Omit<WipBuffer, 'id'>> | null>;
  simPredecessors?: Record<string, string[]>;
  layoutBlocks?: LayoutBlock[];
  simTaktSec?: number;
  simSteps?: SimStep[];
  simBuffers?: WipBuffer[];
  simStations?: Station[];
  simLocations?: Location[];
  simOperators?: Operator[];
  simWorkMode?: Record<string, 'single' | 'multi_manned'>;
  simReworkRatePct?: Record<string, number>;
  simRoutingShare?: Record<string, number>;
  simFlowGroups?: FlowGroup[] | null;
  simConwipPallets?: number | null;
  /** IDs of project.kaizen.pdca cards enabled when this scenario is active (undefined = keep all currently enabled). */
  enabledPdcaIds?: string[];
}

export interface KaizenState {
  active: boolean;
  /** operationId -> new bar key (operatorId or stationId depending on view) */
  moves: Record<string, string>;
  virtualBars: { id: string; name: string }[];
  eliminateMuda: boolean;
  eliminateVariation: boolean;
  targetTimes: Record<string, number>;
  /** operationId -> percentage reduction (0..100) applied strictly to the Muda/NVA portion of the operation */
  reductionPct?: Record<string, number>;
  /** mudaTagId -> percentage reduction (0..100) applied in simulation across observations tagged with this Muda */
  mudaReductionPct?: Record<string, number>;
  /** operationId -> split into 2 named sub-tasks with custom distribution */
  splits?: Record<string, KaizenSplit>;
  /** stationId -> number of parallel identical stations (>= 1, linked operations) */
  stationParallel?: Record<string, number>;
  /** operationId -> simulation-only occasional parallel-with-machine override (null removes baseline masking in sim) */
  maskedOverrides?: Record<string, KaizenMaskedOverride | null>;
  /** Interactive PDCA actions linked to operations / Muda tags */
  pdca?: PdcaAction[];
  /** Flexible staffing scenarios (Shojinka: 1, 2, 3... N operators) */
  scenarios?: StaffingScenario[];
  activeScenarioId?: string;
  /** Multi-lever named simulation scenarios (Scenario A, B, C...) synced with flat kaizen.* state */
  simScenarios?: SimScenario[];
  activeSimScenarioId?: string;
  /** regimeId -> array of scenarioIds (or '__current' / '__future') per shift of the day (e.g. [Morning, Afternoon, Night]) */
  shiftScenarios?: Partial<Record<RegimeId, string[]>>;
  /** bufferId -> simulation-only WIP average override (pieces) without altering measured project.buffers */
  vsmWipOverrides?: Record<string, number>;
  /** bufferId -> simulation-only partial override of a measured buffer, or null to remove/disable it in Simulation (never alters project.buffers). */
  vsmBufferOverrides?: Record<string, Partial<Omit<WipBuffer, 'id'>> | null>;
  /** Simulation-only PERT predecessor overrides (opId -> predecessorIds); never mutates measured project.operations. */
  simPredecessors?: Record<string, string[]>;
  /** simulation-only shopfloor layout blocks override (leaves measured project.layout.blocks intact) */
  layoutBlocks?: LayoutBlock[];
  /** simulation-only fixed Takt time override in seconds (leaves measured project.takt intact) */
  simTaktSec?: number;
  /** simulation-only new cyclic steps / stations (leaves measured project.operations intact) */
  simSteps?: SimStep[];
  /** simulation-only new WIP buffers placeable after measured ops or simSteps (leaves measured project.buffers intact) */
  simBuffers?: WipBuffer[];
  /** simulation-only virtual stations (leaves measured project.stations intact) */
  simStations?: Station[];
  /** simulation-only virtual locations (leaves measured project.locations intact) */
  simLocations?: Location[];
  /** simulation-only virtual operators (leaves measured project.operators intact) */
  simOperators?: Operator[];
  /** simulation-only station workMode overrides (Bi-Face) */
  simWorkMode?: Record<string, 'single' | 'multi_manned'>;
  /** simulation-only station rework % overrides (0..50) */
  simReworkRatePct?: Record<string, number>;
  /** simulation-only operation routingShare overrides (0 < s <= 1) */
  simRoutingShare?: Record<string, number>;
  /** simulation-only FlowGroups override (null flattens branches to linear in Simulation) */
  simFlowGroups?: FlowGroup[] | null;
  /** simulation-only closed-loop CONWIP pallet count W (null opens loop in Simulation) */
  simConwipPallets?: number | null;
}

export interface FlowBranch {
  id: string;
  name: string;
  stationIds: string[];
  /** For or_parallel: normalized share of total line flow (sum = 1, default 1/K). */
  flowShare?: number;
  /** For and_assembly / DLBP: units required/produced per finished product (default 1). */
  qtyPerUnit?: number;
}

export interface FlowGroup {
  id: string;
  name: string;
  kind: 'or_parallel' | 'and_assembly' | 'and_split' | 'parallel_lines';
  branches: FlowBranch[];
  coupling?: 'async' | 'sync';
  includeWalkInSwct?: boolean;
}

export type ReferenceTimeBasis = 'lrt' | 'mean' | 'median' | 'min';

export interface MethodologyConfig {
  /** Default reference time basis used across Overview, Yamazumi, Gantt, VSM & Capacity. Default: 'lrt'. */
  referenceBasis: ReferenceTimeBasis;
  /** Performance rating % applied to manual operations (100 = normal pace; never applied to MACHINE). Default: 100. */
  performanceRatingPct: number;
  /** Personal, Fatigue & Delay (PFD) allowance % applied to manual operations (0 = raw measured; never applied to MACHINE). Default: 0. */
  pfdAllowancePct: number;
  /** Capacity utilization % threshold up to which a shift regime meets demand (green). Default: 90. */
  capacityMeetsPct: number;
  /** Capacity utilization % threshold up to which a shift regime is near limit (amber); above is over capacity (red). Default: 100. */
  capacityNearPct: number;
  /** Coefficient of Variation (CV %) threshold above which an operation is flagged as unstable/high-variation. Default: 15. */
  cvWarningPct: number;
  /** Operator walking speed in m/s used to convert Spaghetti walking distance into walking time. Default: 1.2. */
  walkingSpeedMps: number;
  /** Default VSM pace basis ('takt' | 'bottleneck'). Default: 'takt'. */
  vsmDefaultPace: 'takt' | 'bottleneck';
  /** Statistical confidence level for ILO/Student required sample size (90 | 95 | 99). Default: 95. */
  confidenceLevelPct?: 90 | 95 | 99;
  /** Target relative precision ±% for ILO/Student sample size check. Default: 5. */
  targetPrecisionPct?: number;
  /** Amortize cyclic operations by total video/study pieces (sum of batchSize) instead of per-observation occurrences. Default: true. */
  amortizeByStudyPieces?: boolean;
  /** Welch homogeneity test alpha threshold (0.001..0.25). Default: 0.05. */
  welchAlpha?: number;
  /** Welch minimum relative drift % threshold (0..50). Default: 5. */
  welchMinDeltaPct?: number;
  /** Exclude Waiting-tagged Muda from DES service times to prevent EPT double-counting. Default: true. */
  desExcludeWaitingMuda?: boolean;
}

export interface StudyGovernance {
  status: 'draft' | 'reviewed' | 'approved';
  version: string;
  author: string;
  reviewer: string;
  effectiveDate: string;
}

export interface CostingConfig {
  currency: string;
  laborRatePerHour: number;
  machineDowntimeRatePerHour?: number;
  changeoversPerWeek?: number;
}

export interface ProductVariant {
  id: string;
  name: string;
  code: string;
  mixPct: number;
  /** operationId -> multiplier (0 = absent on this variant, 1 = baseline, >1 = heavier option) */
  opMultipliers?: Record<string, number>;
}

export interface StudyPhaseArchive {
  id: string;
  phaseLabel: string;
  createdAt: number;
  note?: string;
  snapshot: Omit<Project, 'archives'>;
}

export interface Project {
  id: string; name: string; description: string; schemaVersion: number;
  videos: VideoAsset[]; stations: Station[]; locations: Location[]; operators: Operator[];
  operations: Operation[]; observations: Observation[]; buffers: WipBuffer[]; mudaTags: MudaTag[];
  layout: ShopfloorLayout; takt: TaktConfig; lrt: LrtConfig; methodology?: MethodologyConfig;
  governance?: StudyGovernance;
  costing?: CostingConfig;
  variants?: ProductVariant[];
  timeUnit: TimeUnit; kaizen: KaizenState;
  /** Monotonic counter for assigning unique takeSeq / takeCode values (never decremented on delete). */
  nextTakeSeq?: number;
  updatedAt: number;
  /** Optional parallel/convergent flow groups (Lever 2). */
  flowGroups?: FlowGroup[];
  /** Optional closed-loop CONWIP pallet limit W. */
  conwipPallets?: number;
  /** Dismissed auto-inference suggestion IDs. */
  dismissedSuggestions?: string[];
  /** Active study phase label (default 'T0'). */
  phaseLabel?: string;
  /** Embedded historical phase snapshots (T0, T1, ...) for 1-click Compare & Restore. */
  archives?: StudyPhaseArchive[];
}

export const SCHEMA_VERSION = 1;
