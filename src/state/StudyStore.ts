import { useSyncExternalStore } from 'react';
import type { Category, KaizenMaskedOverride, MudaEntry, Observation, Project, Operation, PdcaAction, PartQualityStatus } from '../types/domain';
import { defaultGovernance, defaultKaizen, emptyProject, uid } from '../data/defaults';
import {
  buildDemoEDrive,
  buildDemoGigaD,
  buildDemoGigaE,
  buildDemoGigaF,
  buildDemoGigaG,
  buildDemoGigaH,
  buildDemoProject,
  buildDemoProjectB,
  DEMO_A_PROJECT_ID,
  DEMO_EDRIVE_PROJECT_ID,
  DEMO_VIDEO_ID,
} from '../data/demoProject';
import { sanitizeProject } from '../engine/sanitizer';
import { evaluateStudyHealth, type StudyHealthReport } from '../engine/studyHealth';
import { remapPdcaActionForTarget } from '../engine/studyDiff';
import { analyze, resolveObsMudaEntries, resolveObsMudaNote, syncLegacyMudaFields, type MudaNoteGroup } from '../engine/statistics';
import { isMudaNotePdca } from '../engine/yamazumi';
import { clamp, assignMissingTakeAnchors } from '../engine/timeFormat';
import { MediaController } from '../utils/mediaController';
import { FolderAutosaver, OpfsAutosaver, ProjectStore, defaultPanePositions, defaultPrefs, downloadProjectJson, makeDefaultKV, migrateLegacyKV, projectFileName, requestPersistentStorage, serializeProject, type PanePosition, type PanePositions, type Prefs, importProjectText } from '../storage/persistence';
import { VideoRelinkManager, matchFilesToVideos, normalizeVideoPath, supportsFilePicker, type AutoRelinkMatch, type VideoFolderStatus } from '../storage/videoRelink';
import {
  type OpenCapture, type CaptureScope, type LoopScope, type OpFilterCategory, type OpFilterState,
  isSmedOp, opMatchesLoopScope, captureOps, nextCaptureOp, loopOps, nextLoopOp,
  addObservation, finishCapture, cyclicOps, updateObservation, deleteObservation, touch, splitObservation,
  addOperation, updateOperation, addOperator, addStation, addLocation,
  batchUpdateObservations, shiftObservations, setCycleQualityStatus,
} from './actions';
import { applyMatrixToProject, parseMatrixFile, type MatrixLayoutMode } from '../export/matrixImport';
import {
  promoteSimEntityToMeasured as promoteSimEntityOp,
  promoteSimulationToNextPhase as promoteSimPhaseOp,
  recordObservationWithEpochHygiene,
  restoreArchivePhase as restoreArchiveOp,
} from './phaseLifecycle';

export type ViewId =
  | 'ops_setup' | 'layout' | 'phase1'
  | 'settings' | 'overview' | 'variations' | 'gantt' | 'pert' | 'yamazumi' | 'studio' | 'smed' | 'spaghetti' | 'vsm' | 'capacity'
  | 'pdca' | 'sop' | 'compare';
export type PillarId = 'mesure' | 'analyse' | 'pdca';
export const VIEW_LABELS: Record<ViewId, string> = {
  ops_setup: 'Operations & Steps',
  layout: 'Shopfloor & Line Setup',
  phase1: 'Video & Live Timing',
  settings: 'Methodology & Rules',
  overview: 'Executive Overview', variations: 'Variations & Mudas', gantt: 'Gantt & SWCT', pert: 'PERT & Precedence',
  yamazumi: 'Yamazumi & Balance', studio: 'Flow & Scenario Studio', smed: 'SMED Analysis', spaghetti: 'Spaghetti Diagram', vsm: 'Mini-VSM & WIP', capacity: 'Takt & Capacity',
  pdca: 'PDCA & Kaizen ROI', sop: 'Standard Work & SOP', compare: 'Compare (T0 vs T1)',
};
export function viewPillar(v: ViewId): PillarId {
  if (v === 'ops_setup' || v === 'layout' || v === 'phase1') return 'mesure';
  if (v === 'pdca' || v === 'sop' || v === 'compare') return 'pdca';
  return 'analyse';
}

export interface StartupDeepLink {
  view?: ViewId;
  sim?: boolean;
  live?: boolean;
}

/** Parse optional client-side deep-link params (?view=yamazumi&sim=1&live=1), ignoring unknown values safely. */
export function parseStartupDeepLink(search: string): StartupDeepLink {
  if (!search) return {};
  const params = new URLSearchParams(search);
  const rawView = params.get('view') ?? '';
  const view = Object.prototype.hasOwnProperty.call(VIEW_LABELS, rawView) ? (rawView as ViewId) : undefined;
  const rawSim = params.get('sim');
  const sim = rawSim === '1' || rawSim === 'true' ? true : rawSim === '0' || rawSim === 'false' ? false : undefined;
  const rawLive = params.get('live');
  const live = rawLive === '1' || rawLive === 'true' ? true : undefined;
  return {
    ...(view ? { view } : {}),
    ...(sim !== undefined ? { sim } : {}),
    ...(live ? { live } : {}),
  };
}

export type PipFilterMode = 'lrt' | 'all' | 'muda' | 'nearby';
export interface PipClip {
  videoId: string;
  startSec: number;
  endSec: number;
  obsId?: string;
  /** Optional operation scope enabling Cluster LRT / All / Muda filter tabs inside #pip-modal. */
  operationId?: string;
  /** Optional explicit take list (e.g. linked occurrences of a Muda+Note cause). */
  obsIds?: string[];
  filter?: PipFilterMode;
  title?: string;
}
export interface UiState {
  view: ViewId; prefs: Prefs; a3: boolean; drawerOpen: boolean;
  activeVideoId: string; activeOperatorId?: string; activeStationId?: string; activeLocationId?: string;
  openCaptures: Record<string, OpenCapture>; autoChain: boolean; autoPause: boolean; captureParallel: boolean; captureScope: CaptureScope; captureQuality: PartQualityStatus; followPlayhead: boolean;
  selectedObsId?: string; selectedObsIds: string[]; obsPopupOpen: boolean; editingOpId?: string;
  sidePanelHidden: boolean; videoPopout: 'docked' | 'floating' | 'window'; timelinePopout: 'docked' | 'floating' | 'window'; feedPopout: 'docked' | 'floating' | 'window';
  loopOperatorOnly: boolean; loopScope: LoopScope; loopFollowFilters: boolean; loopOperatorIds: string[]; loopStationIds: string[]; videoLoop: boolean; cycleRegime: 'steady' | 'first';
  nextStepOverrideOpId?: string; tlLabelWidth: number; tlZoom: number; tlAutoScale: boolean; tlGroupByStation: boolean;
  welcomeOpen: boolean;
  pip: PipClip | null;
  videoUrls: Record<string, string>; projects: { id: string; name: string; updatedAt: number }[];
  toast?: string;
  toastAction?: { label: string; onClick: () => void };
  splitChoice?: { obsId: string; atSec: number };
  pendingCaptureGuard?: { kind: 'video'; videoId: string } | { kind: 'single' };
  canUndo: boolean; canRedo: boolean; loaded: boolean; groupBy: 'operation' | 'operator' | 'station';
  filterByOperator: boolean; filterByStation: boolean;
  filterOperatorIds: string[]; filterStationIds: string[]; filterCategories: OpFilterCategory[]; filterStates: OpFilterState[];
  jumpOpen: boolean; inspectorTab?: 'laps' | 'inspector';
  autosave: { status: string; folder: string; lastSavedAt: number; lastBrowserSavedAt: number; opfsActive: boolean; opfsLastSavedAt: number; opfsCount: number };
  videoRelink: { folder: string; status: VideoFolderStatus; pendingPermissionCount: number; lastAutoRelinkedCount: number };
  previewArchiveId?: string | null;
  importHealth?: StudyHealthReport | null;
}
export interface Snapshot { project: Project; ui: UiState; }

const MAX_HISTORY = 200;

export class StudyStore {
  readonly media = new MediaController();
  readonly persistence: ProjectStore;
  readonly autosaver: FolderAutosaver;
  readonly opfsAutosaver: OpfsAutosaver;
  readonly videoRelinker: VideoRelinkManager;
  private project: Project;
  private ui: UiState;
  private past: Project[] = [];
  private future: Project[] = [];
  private lastKey = ''; private lastKeyAt = 0;
  private subs = new Set<() => void>();
  private snap: Snapshot;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;
  private backupTimer: ReturnType<typeof setInterval> | undefined;
  private lastBackupUpdatedAt = 0;

  private withTakeAnchors(p: Project): Project {
    const anchored = assignMissingTakeAnchors(p.observations, p.videos, p.nextTakeSeq);
    if (anchored.nextTakeSeq === p.nextTakeSeq && anchored.observations.every((o, i) => o === p.observations[i])) {
      return p;
    }
    return { ...p, observations: anchored.observations, nextTakeSeq: anchored.nextTakeSeq };
  }

  constructor(persistence?: ProjectStore, initial?: Project) {
    this.persistence = persistence ?? new ProjectStore(makeDefaultKV());
    this.autosaver = new FolderAutosaver(this.persistence, () => this.refreshAutosave());
    this.opfsAutosaver = new OpfsAutosaver(() => this.refreshAutosave());
    this.videoRelinker = new VideoRelinkManager(this.persistence.kv, () => this.refreshVideoRelink());
    this.project = this.withTakeAnchors(initial ?? emptyProject(defaultPrefs().lang === 'fr' ? 'Nouvelle étude' : 'New Study'));
    this.ui = this.freshUi();
    this.snap = { project: this.project, ui: this.ui };
    this.applyProjectToUi();
  }

  private freshUi(): UiState {
    return {
      view: 'phase1', prefs: defaultPrefs(), a3: false, drawerOpen: false,
      activeVideoId: '', activeOperatorId: undefined, openCaptures: {}, autoChain: false, autoPause: true, captureParallel: false, captureScope: 'all', captureQuality: 'ok', followPlayhead: true,
      selectedObsIds: [], obsPopupOpen: false, sidePanelHidden: false, videoPopout: 'docked', timelinePopout: 'docked', feedPopout: 'docked',
      loopOperatorOnly: false, loopScope: 'cyclic', loopFollowFilters: false, loopOperatorIds: [], loopStationIds: [], videoLoop: false, cycleRegime: 'steady',
      tlLabelWidth: 260, tlZoom: 8, tlAutoScale: false, tlGroupByStation: false, welcomeOpen: false, pip: null,
      videoUrls: {}, projects: [], canUndo: false, canRedo: false, loaded: false, groupBy: 'operation',
      filterByOperator: false, filterByStation: false,
      filterOperatorIds: [], filterStationIds: [], filterCategories: [], filterStates: [],
      jumpOpen: false,
      importHealth: null,
      autosave: {
        status: this.autosaver.status, folder: '', lastSavedAt: 0, lastBrowserSavedAt: 0,
        opfsActive: this.opfsAutosaver.active, opfsLastSavedAt: 0, opfsCount: 0,
      },
      videoRelink: {
        folder: this.videoRelinker.videoDirName,
        status: this.videoRelinker.videoDirStatus,
        pendingPermissionCount: 0,
        lastAutoRelinkedCount: 0,
      },
    };
  }

  subscribe = (fn: () => void) => { this.subs.add(fn); return () => { this.subs.delete(fn); }; };
  getSnapshot = () => this.snap;
  private emit() {
    this.ui = { ...this.ui, canUndo: this.past.length > 0, canRedo: this.future.length > 0 };
    const arch = this.ui.previewArchiveId
      ? (this.project.archives ?? []).find(a => a.id === this.ui.previewArchiveId)
      : undefined;
    const effectiveProject = arch
      ? { ...arch.snapshot, archives: this.project.archives }
      : this.project;
    if (this.ui.previewArchiveId && !arch) this.ui = { ...this.ui, previewArchiveId: null };
    this.snap = { project: effectiveProject, ui: this.ui };
    this.subs.forEach(f => f());
  }
  private setUi(patch: Partial<UiState>) { this.ui = { ...this.ui, ...patch }; this.emit(); }
  private refreshAutosave() {
    this.setUi({
      autosave: {
        status: this.autosaver.status,
        folder: this.autosaver.folderName,
        lastSavedAt: this.autosaver.lastSavedAt,
        lastBrowserSavedAt: this.ui.autosave.lastBrowserSavedAt,
        opfsActive: this.opfsAutosaver.active,
        opfsLastSavedAt: this.opfsAutosaver.lastSavedAt,
        opfsCount: this.opfsAutosaver.snapshots.length,
      },
    });
  }
  private refreshVideoRelink() {
    this.setUi({
      videoRelink: {
        folder: this.videoRelinker.videoDirName,
        status: this.videoRelinker.videoDirStatus,
        pendingPermissionCount: this.videoRelinker.pendingPermissionCount,
        lastAutoRelinkedCount: this.ui.videoRelink.lastAutoRelinkedCount,
      },
    });
  }
  openWelcome() { this.setUi({ welcomeOpen: true }); }
  closeWelcome(dismiss?: boolean) {
    if (dismiss) this.setPrefs({ welcomeDismissed: true });
    this.setUi({ welcomeOpen: false });
  }
  private syncAutoBackupTimer() {
    if (this.backupTimer) { clearInterval(this.backupTimer); this.backupTimer = undefined; }
    const mins = this.ui.prefs.autoBackupMin ?? 0;
    if (!(mins > 0) || typeof window === 'undefined') return;
    this.lastBackupUpdatedAt = this.project.updatedAt;
    this.backupTimer = setInterval(() => {
      if (this.project.updatedAt > this.lastBackupUpdatedAt) {
        this.lastBackupUpdatedAt = this.project.updatedAt;
        downloadProjectJson(this.project);
        this.toast(`Auto-backup downloaded (${this.project.name})`);
      }
    }, mins * 60_000);
  }

  get state() { return this.snap; }

  /** Make UI-context fields consistent with the current project (active video/live session, operator, media duration). */
  private applyProjectToUi() {
    const p = this.project;
    const video = p.videos.find(v => v.id === this.ui.activeVideoId)
      ?? p.videos.find(v => !v.isLiveStopwatch)
      ?? p.videos[0];
    const activeOp = this.ui.activeOperatorId && p.operators.some(o => o.id === this.ui.activeOperatorId) ? this.ui.activeOperatorId : undefined;
    const st = this.ui.activeStationId && p.stations.some(s => s.id === this.ui.activeStationId) ? this.ui.activeStationId : undefined;
    const lc = this.ui.activeLocationId && p.locations.some(s => s.id === this.ui.activeLocationId) ? this.ui.activeLocationId : undefined;
    this.ui = {
      ...this.ui,
      activeVideoId: video?.id ?? '',
      activeOperatorId: activeOp,
      activeStationId: st,
      activeLocationId: lc,
      ...(!activeOp ? { filterByOperator: false, loopOperatorOnly: false } : {}),
      ...(!st ? { filterByStation: false } : {}),
    };
    if (this.media.isVirtual) this.media.setLive(!!video?.isLiveStopwatch);
    if (video && this.media.state.duration !== video.durationSec && this.media.isVirtual) this.media.setDuration(video.durationSec);
    else if (!video && this.media.isVirtual && this.media.state.duration !== 0) this.media.setDuration(0);
    this.emit();
  }

  /* ---------- lifecycle ---------- */
  async init() {
    try {
      await migrateLegacyKV(this.persistence.kv);
      const prefs = await this.persistence.getPrefs();
      const id = await this.persistence.getActiveId();
      let p = id ? await this.persistence.loadProject(id) : null;
      this.ui = { ...this.ui, prefs };
      if (p) this.project = this.withTakeAnchors(p);
      else {
        p = this.project;
        await this.persistence.saveProject(p);
        await this.persistence.setActiveId(p.id);
      }
      await this.autosaver.restore();
      await this.videoRelinker.restore();
      void this.opfsAutosaver.refreshSnapshots();
      void requestPersistentStorage();
      const projects = await this.persistence.listProjects();
      this.ui = { ...this.ui, loaded: true, projects, autosave: { ...this.ui.autosave, lastBrowserSavedAt: Date.now() } };
    } catch { this.ui = { ...this.ui, loaded: true }; }
    if (typeof window !== 'undefined' && window.location?.search) {
      this.applyDeepLink(window.location.search);
    }
    this.applyProjectToUi(); this.refreshAutosave(); this.refreshVideoRelink(); this.syncAutoBackupTimer();
    await this.autoRelinkVideos({ silent: true });
  }

  /** Apply client-side URL deep-link (?view=&sim=&live=) without mutating measured observations or saved preferences. */
  applyDeepLink(search: string) {
    const link = parseStartupDeepLink(search);
    let changed = false;
    if (link.sim !== undefined && this.project.kaizen.active !== link.sim) {
      this.project = { ...this.project, kaizen: { ...this.project.kaizen, active: link.sim } };
      changed = true;
    }
    if (link.view) {
      this.ui = { ...this.ui, view: link.view, prefs: { ...this.ui.prefs, welcomeDismissed: true } };
      changed = true;
    }
    if (link.live) {
      const liveVid = this.project.videos.find(v => v.isLiveStopwatch);
      if (liveVid) {
        this.ui = { ...this.ui, activeVideoId: liveVid.id };
        if (this.media.isVirtual) this.media.setLive(true);
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  private persistSoon() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { void this.flushSave(); }, 250);
  }
  async flushSave() {
    if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = undefined; }
    const snapshot = this.project;
    try {
      await this.persistence.saveProject(snapshot); await this.persistence.setActiveId(snapshot.id);
      this.autosaver.schedule(snapshot);
      this.opfsAutosaver.schedule(snapshot);
      const projects = await this.persistence.listProjects();
      this.setUi({ projects, autosave: { ...this.ui.autosave, lastBrowserSavedAt: Date.now() } });
    } catch { this.toast('Could not save to browser storage'); }
  }

  toast(msg: string, action?: { label: string; onClick: () => void }) {
    this.setUi({ toast: msg, toastAction: action });
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.setUi({ toast: undefined, toastAction: undefined }), action ? 5500 : 3500);
  }
  pauseToast() {
    if (this.toastTimer) { clearTimeout(this.toastTimer); this.toastTimer = undefined; }
  }
  resumeToast() {
    if (!this.ui.toast) return;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.setUi({ toast: undefined, toastAction: undefined }), 2500);
  }
  clearToast() {
    if (this.toastTimer) { clearTimeout(this.toastTimer); this.toastTimer = undefined; }
    if (this.ui.toast) this.setUi({ toast: undefined, toastAction: undefined });
  }

  /* ---------- project mutation with undo ---------- */
  commit(fn: (p: Project) => Project, coalesceKey = '') {
    if (this.ui.previewArchiveId) {
      this.toast('Aperçu archive en lecture seule — revenez à la phase active pour modifier.');
      return;
    }
    const next = fn(this.project);
    if (next === this.project) return;
    const now = Date.now();
    if (!(coalesceKey && coalesceKey === this.lastKey && now - this.lastKeyAt < 700)) {
      this.past.push(this.project); if (this.past.length > MAX_HISTORY) this.past.shift();
    }
    this.lastKey = coalesceKey; this.lastKeyAt = now;
    this.future = [];
    this.project = next.updatedAt === this.project.updatedAt ? touch(next) : next;
    this.applyProjectToUi(); this.persistSoon();
  }
  undo() { const p = this.past.pop(); if (!p) return; this.future.push(this.project); this.project = p; this.lastKey = ''; this.applyProjectToUi(); this.persistSoon(); }
  redo() { const p = this.future.pop(); if (!p) return; this.past.push(this.project); this.project = p; this.lastKey = ''; this.applyProjectToUi(); this.persistSoon(); }

  /* ---------- projects ---------- */
  async loadProjectObject(p: Project, opts: { keepUrls?: boolean } = {}) {
    this.past = []; this.future = [];
    this.project = this.withTakeAnchors(p);
    this.ui = { ...this.ui, previewArchiveId: null, openCaptures: {}, selectedObsId: undefined, selectedObsIds: [], obsPopupOpen: false, editingOpId: undefined, nextStepOverrideOpId: undefined, pip: null, activeVideoId: '', activeOperatorId: '', activeStationId: undefined, activeLocationId: undefined, filterOperatorIds: [], filterStationIds: [], filterCategories: [], filterStates: [], videoUrls: opts.keepUrls ? this.ui.videoUrls : {} };
    this.media.pause(); this.media.seek(0);
    this.applyProjectToUi(); await this.flushSave();
    await this.autoRelinkVideos({ silent: true });
  }
  async newProject(name: string) {
    const p = emptyProject(name.trim() || (this.ui.prefs.lang === 'fr' ? 'Nouvelle étude' : 'New Study'));
    p.takt = { ...p.takt, taktSeconds: 0, configured: false };
    if (this.ui.prefs.defaultAuthorName?.trim()) {
      p.governance = { ...defaultGovernance(), ...(p.governance ?? {}), author: this.ui.prefs.defaultAuthorName.trim() };
    }
    await this.loadProjectObject(p); this.setUi({ view: 'layout' });
  }
  async duplicateProject(newName?: string) {
    const now = Date.now();
    const copy: Project = JSON.parse(JSON.stringify(this.project));
    copy.id = uid('study');
    copy.name = newName?.trim() || `${this.project.name} (Copy)`;
    copy.updatedAt = now;
    await this.loadProjectObject(copy);
    this.toast(`Duplicated study "${copy.name}"`);
  }
  /** Duplicate the current study as a clean sister-line template (0 observations/videos, selectable blocks). */
  async duplicateAsTemplate(
    newName?: string,
    opts?: { keepOps?: boolean; keepResources?: boolean; keepLayout?: boolean; keepSopErgo?: boolean; keepPdca?: boolean },
  ) {
    const keepOps = opts?.keepOps ?? true;
    const keepResources = opts?.keepResources ?? true;
    const keepLayout = opts?.keepLayout ?? true;
    const keepSopErgo = opts?.keepSopErgo ?? true;
    const keepPdca = opts?.keepPdca ?? false;
    const now = Date.now();
    const copy: Project = JSON.parse(JSON.stringify(this.project));
    copy.id = uid('study');
    copy.name = newName?.trim() || `${this.project.name} — Line 2`;
    copy.updatedAt = now;
    copy.observations = [];
    copy.videos = [];
    copy.nextTakeSeq = 1;
    copy.kaizen = defaultKaizen();
    if (!keepResources) {
      copy.stations = [];
      copy.operators = [];
      copy.locations = [];
      copy.operations = copy.operations.map(o => ({
        ...o,
        defaultStationId: undefined,
        defaultOperatorId: undefined,
        locationId: undefined,
      }));
    }
    if (!keepOps) {
      copy.operations = [];
      copy.variants = [];
      copy.buffers = [];
    } else if (!keepSopErgo) {
      copy.operations = copy.operations.map(o => {
        const next = { ...o };
        delete next.sop;
        delete next.ergo;
        return next;
      });
    }
    if (!keepLayout) {
      copy.layout = { ...copy.layout, blocks: [] };
    }
    if (keepPdca) {
      copy.kaizen.pdca = (this.project.kaizen.pdca ?? []).map(a =>
        remapPdcaActionForTarget(a, this.project, copy, uid('pdca')),
      );
    }
    await this.loadProjectObject(copy);
    this.toast(`Created template "${copy.name}" (0 observations)`);
  }
  /** Load another local study from persistence without switching the active study. */
  async loadProjectById(id: string): Promise<Project | null> {
    return this.persistence.loadProject(id);
  }
  async saveProjectAs() {
    const picker = (window as unknown as { showSaveFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
    if (typeof picker === 'function' && !navigator.webdriver) {
      try {
        const handle = await picker({
          suggestedName: projectFileName(this.project),
          types: [{ description: 'TickTakt JSON', accept: { 'application/json': ['.json'] } }],
        });
        const writable = await handle.createWritable();
        await writable.write(serializeProject(this.project));
        await writable.close();
        this.toast(`Saved "${handle.name}"`);
        return;
      } catch (e) {
        if ((e as { name?: string })?.name === 'AbortError') return;
      }
    }
    downloadProjectJson(this.project);
    this.toast(`Downloaded ${projectFileName(this.project)}`);
  }
  async loadDemo(variant: 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'pro' = 'a') {
    const p = (variant === 'a' || variant === 'pro')
      ? buildDemoEDrive()
      : variant === 'c'
        ? buildDemoProjectB()
        : variant === 'd'
          ? buildDemoGigaD()
          : variant === 'e'
            ? buildDemoGigaE()
            : variant === 'f'
              ? buildDemoGigaF()
              : variant === 'g'
                ? buildDemoGigaG()
                : variant === 'h'
                  ? buildDemoGigaH()
                  : buildDemoProject();
    await this.loadProjectObject(p);
    const isGiga = variant === 'd' || variant === 'e' || variant === 'f' || variant === 'g' || variant === 'h';
    this.setUi({ view: isGiga ? 'overview' : 'phase1', importHealth: null });
    const toastLabels: Record<string, string> = {
      a: 'Loaded Demo A — E-Drive 800V Assembly Cell',
      pro: 'Loaded Demo A — E-Drive 800V Assembly Cell',
      b: 'Loaded Demo B — Assembly Line',
      c: 'Loaded Demo C — EV-Pack Module 400V',
      d: 'Loaded Demo D — Atelier 1 Cellules & Thermique (T0 → Simulation)',
      e: 'Loaded Demo E — Atelier 2 Modules & SiC (T0 → Simulation)',
      f: 'Loaded Demo F — Atelier 3 Stator/Rotor/Carter (T0 → Simulation)',
      g: 'Loaded Demo G — Atelier 4 Pack Final Multi-Variantes (T0 → Simulation)',
      h: 'Loaded Demo H — Atelier 5 Remanufacturing & Recyclage (T0 → Simulation)',
    };
    this.toast(toastLabels[variant] ?? 'Loaded Demo');
  }
  async loadDemoA() { await this.loadDemo('a'); }
  async loadDemoB() { await this.loadDemo('b'); }
  async loadDemoC() { await this.loadDemo('c'); }
  async loadDemoD() { await this.loadDemo('d'); }
  async loadDemoE() { await this.loadDemo('e'); }
  async loadDemoF() { await this.loadDemo('f'); }
  async loadDemoG() { await this.loadDemo('g'); }
  async loadDemoH() { await this.loadDemo('h'); }
  async loadDemoPro() { await this.loadDemo('a'); }
  async openProject(id: string) { const p = await this.persistence.loadProject(id); if (p) await this.loadProjectObject(p); }
  async deleteProject(id: string) {
    await this.persistence.deleteProject(id);
    if (id === this.project.id) {
      const rest = (await this.persistence.listProjects())[0];
      if (rest) await this.openProject(rest.id); else await this.newProject('New Study');
    } else {
      const projects = await this.persistence.listProjects();
      this.setUi({ projects });
    }
  }
  async importText(text: string): Promise<boolean> {
    const r = importProjectText(text);
    if (!r.project) { this.toast(`Import failed: ${r.warnings[0] ?? 'invalid file'}`); return false; }
    let rawObj: unknown;
    try { rawObj = JSON.parse(text); } catch { rawObj = undefined; }
    const existing = (await this.persistence.listProjects()).some(x => x.id === r.project!.id);
    const p = existing ? { ...r.project, id: uid('proj') } : r.project;
    const health = evaluateStudyHealth(rawObj, p, r.warnings);
    await this.loadProjectObject(p);
    this.setUi({ importHealth: health.issues.length > 0 ? health : null });
    const fr = this.ui.prefs.lang === 'fr';
    const simNote = p.kaizen.active
      ? (fr ? ' · Ouvert en mode Simulation (cliquez « Mesuré » en haut pour la baseline)' : ' · Opened in Simulation mode (switch to "Measured" in header for baseline)')
      : '';
    this.toast((health.issues.length ? `Imported with ${health.issues.length} health issue(s)` : (fr ? 'Étude importée' : 'Project imported')) + simNote);
    return true;
  }
  dismissImportHealth() { this.setUi({ importHealth: null }); }
  rename(name: string) { this.commit(p => ({ ...p, name: name.trim() || p.name })); }

  /* ---------- ui ---------- */
  setView(view: ViewId | 'live') {
    if (view === 'live') {
      this.ensureLiveSession();
      this.setUi({ view: 'phase1', drawerOpen: false, obsPopupOpen: false, editingOpId: undefined });
      return;
    }
    this.setUi({ view, drawerOpen: false });
  }
  setPrefs(patch: Partial<Prefs>) {
    const syncedPositions: PanePositions | undefined = patch.panePositions
      ?? (patch.layout === 'split_v'
        ? { video: 'top', timeline: 'bottom', feed: 'right' }
        : patch.layout === 'split_h'
          ? { video: 'left', timeline: 'top', feed: 'bottom' }
          : patch.layout === 'cinema'
            ? { video: 'top', timeline: 'bottom', feed: 'right' }
            : undefined);
    const prefs: Prefs = {
      ...this.ui.prefs,
      ...patch,
      ...(syncedPositions ? { panePositions: syncedPositions } : {}),
    };
    this.setUi({ prefs });
    if ('autoBackupMin' in patch) this.syncAutoBackupTimer();
    void this.persistence.setPrefs(prefs).catch(() => {});
  }
  resetPrefs() {
    const prefs = defaultPrefs();
    this.setUi({ prefs });
    this.syncAutoBackupTimer();
    void this.persistence.setPrefs(prefs).catch(() => {});
  }
  setPanePosition(pane: 'video' | 'timeline' | 'feed', pos: PanePosition | 'float') {
    if (pos === 'float') {
      if (pane === 'video') this.setUiFlag({ videoPopout: 'floating' });
      else if (pane === 'timeline') this.setUiFlag({ timelinePopout: 'floating' });
      else if (pane === 'feed') this.setUiFlag({ feedPopout: 'floating' });
      return;
    }
    const cur = this.ui.prefs.panePositions ?? defaultPanePositions();
    const nextPositions: PanePositions = { ...cur, [pane]: pos };
    if (pane === 'video' && this.ui.videoPopout !== 'docked') this.setUiFlag({ videoPopout: 'docked' });
    if (pane === 'timeline' && this.ui.timelinePopout !== 'docked') this.setUiFlag({ timelinePopout: 'docked' });
    if (pane === 'feed') this.setUiFlag({ feedPopout: 'docked', sidePanelHidden: false });
    this.setPrefs({ panePositions: nextPositions });
  }
  swapPanePositions(a: 'video' | 'timeline' | 'feed', b: 'video' | 'timeline' | 'feed') {
    if (a === b) return;
    const cur = this.ui.prefs.panePositions ?? defaultPanePositions();
    if (cur[a] === cur[b]) return;
    this.setPrefs({ layout: this.ui.prefs.layout === 'cinema' ? 'split_v' : this.ui.prefs.layout, panePositions: { ...cur, [a]: cur[b], [b]: cur[a] } });
  }
  setUnit(unit: Project['timeUnit']) { this.commit(p => ({ ...p, timeUnit: unit })); }
  setUiFlag(
    patch: Partial<
      Pick<
        UiState,
        | 'a3' | 'drawerOpen' | 'autoChain' | 'autoPause' | 'captureScope' | 'captureQuality' | 'followPlayhead' | 'groupBy'
        | 'captureParallel' | 'selectedObsId' | 'selectedObsIds' | 'obsPopupOpen' | 'editingOpId'
        | 'filterByOperator' | 'filterByStation' | 'filterOperatorIds' | 'filterStationIds' | 'filterCategories' | 'filterStates' | 'loopOperatorOnly' | 'loopScope' | 'loopFollowFilters' | 'loopOperatorIds' | 'loopStationIds' | 'videoLoop' | 'cycleRegime' | 'jumpOpen' | 'inspectorTab'
        | 'sidePanelHidden' | 'videoPopout' | 'timelinePopout' | 'feedPopout' | 'nextStepOverrideOpId' | 'tlLabelWidth' | 'tlZoom' | 'tlAutoScale' | 'tlGroupByStation'
      >
    >,
  ) {
    const next: Partial<UiState> = { ...patch };
    if (!this.ui.activeOperatorId) {
      if ('filterByOperator' in next) next.filterByOperator = false;
      if ('loopOperatorOnly' in next) next.loopOperatorOnly = false;
    }
    if (!this.ui.activeStationId) {
      if ('filterByStation' in next) next.filterByStation = false;
    }
    if ('selectedObsId' in patch && !('selectedObsIds' in patch)) {
      next.selectedObsIds = patch.selectedObsId ? [patch.selectedObsId] : [];
    }
    if ('selectedObsIds' in patch && !('selectedObsId' in patch)) {
      next.selectedObsId = patch.selectedObsIds?.[0];
    }
    if ('tlLabelWidth' in patch && patch.tlLabelWidth !== undefined) {
      next.tlLabelWidth = Math.max(120, Math.min(700, Math.round(patch.tlLabelWidth)));
    }
    if ('tlZoom' in patch && patch.tlZoom !== undefined) {
      next.tlZoom = Math.max(0.02, Math.min(240, patch.tlZoom));
    }
    this.setUi(next);
  }
  selectObservation(id: string, mode: 'replace' | 'toggle' | 'range' = 'replace', orderedIds: string[] = [], openPopup = true) {
    if (mode === 'toggle') {
      const exists = this.ui.selectedObsIds.includes(id);
      const next = exists ? this.ui.selectedObsIds.filter(x => x !== id) : [...this.ui.selectedObsIds, id];
      this.setUi({ selectedObsIds: next, selectedObsId: next[0], obsPopupOpen: openPopup && next.length > 0 });
      return;
    }
    if (mode === 'range' && orderedIds.length) {
      const anchor = this.ui.selectedObsId ?? id;
      const i0 = orderedIds.indexOf(anchor);
      const i1 = orderedIds.indexOf(id);
      if (i0 >= 0 && i1 >= 0) {
        const lo = Math.min(i0, i1);
        const hi = Math.max(i0, i1);
        const range = orderedIds.slice(lo, hi + 1);
        const merged = [...new Set([...this.ui.selectedObsIds, ...range])];
        this.setUi({ selectedObsIds: merged, selectedObsId: anchor, obsPopupOpen: openPopup && merged.length > 0 });
        return;
      }
    }
    this.setUi({ selectedObsIds: [id], selectedObsId: id, obsPopupOpen: openPopup });
  }
  selectObservations(ids: string[], openPopup = ids.length > 0) {
    const uniq = [...new Set(ids)];
    this.setUi({ selectedObsIds: uniq, selectedObsId: uniq[0], obsPopupOpen: uniq.length > 0 ? openPopup : false });
  }
  setActive(patch: Partial<Pick<UiState, 'activeOperatorId' | 'activeStationId' | 'activeLocationId' | 'activeVideoId'>>) {
    const switchingVideo = patch.activeVideoId !== undefined && patch.activeVideoId !== this.ui.activeVideoId;
    const clearingOp = 'activeOperatorId' in patch && !patch.activeOperatorId;
    const clearingSt = 'activeStationId' in patch && !patch.activeStationId;
    this.setUi({
      ...patch,
      ...(switchingVideo ? { openCaptures: {} } : {}),
      ...(clearingOp ? { filterByOperator: false, loopOperatorOnly: false } : {}),
      ...(clearingSt ? { filterByStation: false } : {}),
    });
    if (patch.activeVideoId) {
      const v = this.project.videos.find(x => x.id === patch.activeVideoId);
      if (v) {
        this.media.pause();
        if (v.isLiveStopwatch) {
          this.media.attach(null);
          this.media.setRate(1);
          this.media.setLive(true);
          this.media.setDuration(0);
        } else {
          this.media.setLive(false);
          if (this.media.isVirtual) this.media.setDuration(v.durationSec);
        }
        this.media.seek(0);
      }
    }
  }
  selectOperatorByIndex(index: number) {
    if (index < 0) { this.setActive({ activeOperatorId: undefined }); return; }
    const op = this.project.operators[index];
    if (op) this.setActive({ activeOperatorId: op.id });
  }
  cycleOperator() {
    const ops = this.project.operators;
    if (!ops.length) return;
    if (!this.ui.activeOperatorId) {
      this.setActive({ activeOperatorId: ops[0]!.id });
      return;
    }
    const i = ops.findIndex(o => o.id === this.ui.activeOperatorId);
    if (i < 0 || i + 1 >= ops.length) {
      this.setActive({ activeOperatorId: undefined });
      return;
    }
    this.setActive({ activeOperatorId: ops[i + 1]!.id });
  }
  setPip(pip: PipClip | null) { this.setUi({ pip }); }
  openOpClips(operationId: string, opts: { filter?: PipFilterMode; initialObsId?: string } = {}) {
    const a = analyze(this.project);
    const st = a.ops[operationId];
    const vidOrder = new Map(this.project.videos.map((v, i) => [v.id, i]));
    const allObs = this.project.observations
      .filter(o => o.operationId === operationId && !o.excluded && o.endSec >= o.startSec)
      .sort((x, y) => ((vidOrder.get(x.videoId) ?? 999) - (vidOrder.get(y.videoId) ?? 999)) || (x.startSec - y.startSec));
    if (!allObs.length) {
      this.toast('No recorded takes for this operation yet');
      return;
    }
    const lrtIds = new Set((st?.obs ?? []).filter(s => s.inLrtCluster).map(s => s.id));
    const mudaIds = new Set((st?.obs ?? []).filter(s => s.mudaTagIds.length > 0 || s.unexplained).map(s => s.id));
    let filter: PipFilterMode = opts.filter ?? 'lrt';
    if (filter === 'lrt' && lrtIds.size === 0) filter = 'all';
    if (filter === 'muda' && mudaIds.size === 0) filter = 'all';
    const picked = opts.initialObsId ? allObs.find(o => o.id === opts.initialObsId) : undefined;
    if (picked) {
      if (filter === 'lrt' && !lrtIds.has(picked.id)) filter = 'all';
      if (filter === 'muda' && !mudaIds.has(picked.id)) filter = 'all';
    }
    const filteredList = filter === 'lrt'
      ? allObs.filter(o => lrtIds.has(o.id))
      : filter === 'muda'
        ? allObs.filter(o => mudaIds.has(o.id))
        : allObs;
    const first = picked ?? filteredList[0] ?? allObs[0]!;
    this.setPip({
      videoId: first.videoId,
      startSec: first.startSec,
      endSec: first.endSec,
      obsId: first.id,
      operationId,
      filter,
    });
  }
  openObsClips(obsIds: string[], title?: string, initialObsId?: string, filter?: PipFilterMode) {
    const uniqIds = [...new Set(obsIds)];
    const valid = uniqIds
      .map(id => this.project.observations.find(o => o.id === id))
      .filter((o): o is Observation => !!o && !o.excluded && o.endSec >= o.startSec);
    if (!valid.length) {
      this.toast('No video clips linked to these occurrences');
      return;
    }
    const first = (initialObsId ? valid.find(o => o.id === initialObsId) : undefined) ?? valid[0]!;
    this.setPip({
      videoId: first.videoId,
      startSec: first.startSec,
      endSec: first.endSec,
      obsId: first.id,
      obsIds: valid.map(o => o.id),
      ...(filter ? { filter } : {}),
      title,
    });
  }
  openObservationInTimeline(obsId?: string, fallback?: { videoId: string; startSec: number }) {
    const obs = obsId ? this.project.observations.find(o => o.id === obsId) : undefined;
    const videoId = obs?.videoId ?? fallback?.videoId ?? this.ui.activeVideoId;
    const startSec = obs?.startSec ?? fallback?.startSec ?? 0;
    const video = this.project.videos.find(v => v.id === videoId);
    const switchingVideo = !!video && video.id !== this.ui.activeVideoId;
    this.media.pause();
    if (switchingVideo) this.media.attach(null);
    if (video?.isLiveStopwatch) {
      this.media.setLive(true);
      this.media.setDuration(0);
    } else if (video) {
      this.media.setLive(false);
      this.media.setDuration(video.durationSec);
    }
    this.media.seek(startSec);
    this.setUi({
      ...(video ? { activeVideoId: video.id } : {}),
      view: 'phase1',
      openCaptures: {},
      ...(obs ? { selectedObsId: obs.id, selectedObsIds: [obs.id] } : {}),
      obsPopupOpen: false,
      inspectorTab: 'laps',
      pip: null,
    });
  }

  /* ---------- video & live stopwatch sessions ---------- */
  private extraRelinkDirs(): FileSystemDirectoryHandle[] {
    return this.autosaver.handle ? [this.autosaver.handle] : [];
  }

  private applyRelinkMatches(matches: AutoRelinkMatch[], opts: { recordMetadata?: boolean } = {}): number {
    if (!matches.length) return 0;
    const nextUrls = { ...this.ui.videoUrls };
    const metaById = new Map<string, { sourcePath?: string; fileSize?: number }>();
    for (const m of matches) {
      const old = nextUrls[m.videoId];
      if (old) URL.revokeObjectURL(old);
      nextUrls[m.videoId] = URL.createObjectURL(m.file);
      if (opts.recordMetadata !== false) {
        metaById.set(m.videoId, {
          ...(m.sourcePath ? { sourcePath: normalizeVideoPath(m.sourcePath) } : {}),
          ...(m.fileSize && m.fileSize > 0 ? { fileSize: m.fileSize } : {}),
        });
      }
    }

    let projectChanged = false;
    if (metaById.size > 0) {
      const nextVideos = this.project.videos.map(v => {
        const meta = metaById.get(v.id);
        if (!meta) return v;
        const nextPath = meta.sourcePath || v.sourcePath;
        const nextSize = meta.fileSize ?? v.fileSize;
        if (nextPath === v.sourcePath && nextSize === v.fileSize) return v;
        projectChanged = true;
        return {
          ...v,
          ...(nextPath ? { sourcePath: nextPath } : {}),
          ...(nextSize !== undefined ? { fileSize: nextSize } : {}),
        };
      });
      if (projectChanged) {
        this.project = { ...this.project, videos: nextVideos };
      }
    }

    this.ui = {
      ...this.ui,
      videoUrls: nextUrls,
      videoRelink: {
        ...this.ui.videoRelink,
        folder: this.videoRelinker.videoDirName,
        status: this.videoRelinker.videoDirStatus,
        pendingPermissionCount: this.videoRelinker.pendingPermissionCount,
        lastAutoRelinkedCount: matches.length,
      },
    };
    this.emit();
    if (projectChanged) this.persistSoon();
    return matches.length;
  }

  /**
   * Automatically relink unlinked videos in the active project using saved FileSystemFileHandles
   * and/or path resolution inside the saved Video Folder and Project Autosave Folder.
   */
  async autoRelinkVideos(opts: { requestPermission?: boolean; silent?: boolean } = {}): Promise<number> {
    const res = await this.videoRelinker.autoRelinkProject(
      this.project.videos,
      this.ui.videoUrls,
      this.extraRelinkDirs(),
      { requestPermission: opts.requestPermission },
    );
    const count = this.applyRelinkMatches(res.matched);
    if (count > 0) {
      const fr = this.ui.prefs.lang === 'fr';
      this.toast(
        fr
          ? `${count} vidéo${count > 1 ? 's' : ''} reliée${count > 1 ? 's' : ''} automatiquement`
          : `Auto-relinked ${count} video file${count > 1 ? 's' : ''}`,
      );
    } else if (!opts.silent) {
      const fr = this.ui.prefs.lang === 'fr';
      if (res.needsPermissionCount > 0) {
        this.toast(fr ? 'Autorisation dossier/fichier requise pour relier les vidéos' : 'Folder/file permission required to auto-relink videos');
      } else {
        this.toast(fr ? 'Aucune vidéo correspondante trouvée via le chemin enregistré' : 'No matching video found via saved path or folder');
      }
    }
    return count;
  }

  async chooseAutosaveFolder(): Promise<boolean> {
    const ok = await this.autosaver.chooseFolder();
    if (ok) {
      await this.flushSave();
      await this.autoRelinkVideos({ silent: true });
    }
    return ok;
  }

  async reconnectAutosaveFolder(): Promise<boolean> {
    const ok = await this.autosaver.reconnect();
    if (ok) {
      await this.autoRelinkVideos({ silent: true });
    }
    return ok;
  }

  async chooseVideoFolder(picker?: () => Promise<FileSystemDirectoryHandle>): Promise<boolean> {
    const ok = await this.videoRelinker.chooseVideoFolder(picker);
    if (ok) {
      await this.autoRelinkVideos({ silent: false });
    }
    return ok;
  }

  async reconnectVideoFolder(): Promise<boolean> {
    const ok = await this.videoRelinker.reconnectVideoFolder();
    if (ok) {
      await this.autoRelinkVideos({ silent: false });
    }
    return ok;
  }

  async forgetVideoFolder(): Promise<void> {
    await this.videoRelinker.forgetVideoFolder();
  }

  setVideoSourcePath(videoId: string, sourcePath: string, opts: { silent?: boolean } = {}) {
    const norm = normalizeVideoPath(sourcePath);
    const cur = this.project.videos.find(v => v.id === videoId);
    if (!cur || (cur.sourcePath ?? '') === norm) return;
    this.commit(p => ({
      ...p,
      videos: p.videos.map(v => {
        if (v.id !== videoId) return v;
        if (!norm) {
          const { sourcePath: _dropped, ...rest } = v;
          return rest;
        }
        return { ...v, sourcePath: norm };
      }),
    }));
    if (!opts.silent && norm && !this.ui.videoUrls[videoId]) {
      void this.autoRelinkVideos({ silent: true });
    }
  }

  attachVideoFile(videoId: string, file: File): string {
    const old = this.ui.videoUrls[videoId]; if (old) URL.revokeObjectURL(old);
    const url = URL.createObjectURL(file);
    this.setUi({ videoUrls: { ...this.ui.videoUrls, [videoId]: url } });
    return url;
  }
  relinkVideoFiles(files: FileList | File[], fallbackVideoId?: string): number {
    const list = Array.from(files);
    if (!list.length) return 0;
    const targets = this.project.videos.filter(v => !v.isLiveStopwatch && !v.isSyntheticDemo);
    const matched = matchFilesToVideos(list, targets);
    const matches: AutoRelinkMatch[] = matched.map(m => ({
      videoId: m.videoId,
      file: m.file,
      sourcePath: m.sourcePath,
      fileSize: m.fileSize,
    }));
    if (matches.length === 0 && list.length === 1 && fallbackVideoId) {
      const f = list[0]!;
      const rel = normalizeVideoPath((f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name);
      matches.push({ videoId: fallbackVideoId, file: f, sourcePath: rel || f.name, fileSize: f.size });
    }
    if (matches.length > 0) {
      const relinked = this.applyRelinkMatches(matches);
      this.toast(`Relinked ${relinked} video file${relinked > 1 ? 's' : ''}`);
      return relinked;
    }
    this.toast('No matching video filename found in selection');
    return 0;
  }

  /** Pick video file(s) via File System Access API so handles persist across restarts for automatic relink. */
  async pickAndRelinkVideos(fallbackVideoId?: string): Promise<boolean> {
    if (!supportsFilePicker() || (typeof navigator !== 'undefined' && navigator.webdriver)) return false;
    const picker = (window as unknown as {
      showOpenFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle[]>;
    }).showOpenFilePicker;
    if (typeof picker !== 'function') return false;
    try {
      const handles = await picker({
        multiple: true,
        id: 'ticktakt-videos',
        types: [{
          description: 'Videos',
          accept: { 'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.ogv'] },
        }],
      });
      if (!handles.length) return true;
      const filesWithHandles = await Promise.all(handles.map(async handle => ({ handle, file: await handle.getFile() })));
      const targets = this.project.videos.filter(v => !v.isLiveStopwatch && !v.isSyntheticDemo);
      const matched = matchFilesToVideos(filesWithHandles.map(x => x.file), targets);
      const handleByFile = new Map(filesWithHandles.map(x => [x.file, x.handle]));

      const matches: AutoRelinkMatch[] = [];
      for (const m of matched) {
        const handle = handleByFile.get(m.file);
        const resolvedPath = handle
          ? await this.videoRelinker.rememberVideoHandle(m.videoId, handle, this.extraRelinkDirs(), m.sourcePath)
          : m.sourcePath;
        matches.push({
          videoId: m.videoId,
          file: m.file,
          sourcePath: resolvedPath ?? m.sourcePath,
          fileSize: m.fileSize,
          ...(handle ? { handle } : {}),
        });
      }
      if (matches.length === 0 && filesWithHandles.length === 1 && fallbackVideoId) {
        const item = filesWithHandles[0]!;
        const resolvedPath = await this.videoRelinker.rememberVideoHandle(fallbackVideoId, item.handle, this.extraRelinkDirs(), item.file.name);
        matches.push({
          videoId: fallbackVideoId,
          file: item.file,
          sourcePath: resolvedPath ?? item.file.name,
          fileSize: item.file.size,
          handle: item.handle,
        });
      }
      if (matches.length > 0) {
        const relinked = this.applyRelinkMatches(matches);
        this.toast(`Relinked ${relinked} video file${relinked > 1 ? 's' : ''}`);
      } else {
        this.toast('No matching video filename found in selection');
      }
      return true;
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return true;
      return false;
    }
  }

  /** Pick a single video file via File System Access API so its handle persists for automatic relink. */
  async pickAndAddVideo(): Promise<boolean> {
    if (!supportsFilePicker() || (typeof navigator !== 'undefined' && navigator.webdriver)) return false;
    const picker = (window as unknown as {
      showOpenFilePicker?: (opts: unknown) => Promise<FileSystemFileHandle[]>;
    }).showOpenFilePicker;
    if (typeof picker !== 'function') return false;
    try {
      const handles = await picker({
        multiple: false,
        id: 'ticktakt-videos',
        types: [{
          description: 'Videos',
          accept: { 'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi', '.ogv'] },
        }],
      });
      const handle = handles[0];
      if (!handle) return true;
      const file = await handle.getFile();
      this.media.attach(null);
      this.addVideo(file, 0, { handle });
      return true;
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return true;
      return false;
    }
  }

  addVideo(file: File, durationSec: number, opts?: { handle?: FileSystemFileHandle; sourcePath?: string }): string {
    const id = uid('vid');
    const rel = normalizeVideoPath(opts?.sourcePath || (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name);
    const fileSize = file.size > 0 ? file.size : undefined;
    this.commit(p => touch({
      ...p,
      videos: [
        ...p.videos,
        {
          id,
          name: file.name.replace(/\.[^.]+$/, ''),
          durationSec: Math.max(0, durationSec),
          fileName: file.name,
          isSyntheticDemo: false,
          ...(rel ? { sourcePath: rel } : {}),
          ...(fileSize !== undefined ? { fileSize } : {}),
        },
      ],
    }));
    this.attachVideoFile(id, file);
    this.setActive({ activeVideoId: id });
    if (opts?.handle) {
      void this.videoRelinker.rememberVideoHandle(id, opts.handle, this.extraRelinkDirs(), rel).then(resolved => {
        if (resolved && resolved !== rel) {
          this.setVideoSourcePath(id, resolved, { silent: true });
        }
      });
    }
    return id;
  }
  createNewLiveSession(name?: string): string {
    const count = this.project.videos.filter(v => v.isLiveStopwatch).length + 1;
    const sessionName = name?.trim() || (this.state.ui.prefs.lang === 'fr' ? `Session Live ${count}` : `Live Session ${count}`);
    const id = uid('live');
    this.media.attach(null);
    this.media.pause();
    this.media.setRate(1);
    this.media.setLive(true);
    this.media.setDuration(0);
    this.media.seek(0);
    this.commit(p => touch({
      ...p,
      videos: [...p.videos, { id, name: sessionName, durationSec: 0, fileName: 'live-session', isSyntheticDemo: false, isLiveStopwatch: true }],
    }));
    this.setUi({
      activeVideoId: id,
      openCaptures: {},
    });
    return id;
  }
  ensureLiveSession(name?: string): string {
    const p = this.project;
    if (name) return this.createNewLiveSession(name);
    const cur = p.videos.find(v => v.id === this.ui.activeVideoId && v.isLiveStopwatch);
    if (cur) {
      this.media.attach(null);
      this.media.setRate(1);
      this.media.setLive(true);
      this.media.setDuration(0);
      return cur.id;
    }
    const existing = [...p.videos].reverse().find(v => v.isLiveStopwatch);
    if (existing) {
      this.media.attach(null);
      this.media.pause();
      this.media.setRate(1);
      this.media.setLive(true);
      this.media.setDuration(0);
      this.media.seek(0);
      this.setUi({
        activeVideoId: existing.id,
        openCaptures: {},
      });
      return existing.id;
    }
    return this.createNewLiveSession();
  }
  startLiveStopwatch(name?: string): string {
    const id = name ? this.createNewLiveSession(name) : this.ensureLiveSession();
    this.setUi({ view: 'phase1', drawerOpen: false });
    this.media.attach(null);
    this.media.setRate(1);
    this.media.setLive(true);
    const fr = this.ui.prefs.lang === 'fr';
    if (this.project.operations.length === 0) {
      this.media.pause();
      this.media.seek(0);
      this.toast(fr ? 'Chrono prêt à 00:00.0 — ajoutez d’abord des opérations avant de démarrer' : 'Stopwatch ready at 00:00.0 — add operations before starting');
    } else {
      this.media.play();
      this.toast(fr ? 'Chrono Live démarré — cliquez ▶ ou appuyez sur Entrée / A–Z' : 'Live Stopwatch started — press Enter or A–Z to time steps');
    }
    return id;
  }
  /** Add a lightweight synthetic demo video track to the current study so Phase 1 capture can be tried without a file. */
  addSampleDemoVideo(): string {
    const existing = this.project.videos.find(v => v.isSyntheticDemo && !v.isLiveStopwatch);
    if (existing) {
      this.setUi({ view: 'phase1', activeVideoId: existing.id, drawerOpen: false });
      this.media.attach(null);
      this.media.setLive(false);
      this.media.setDuration(existing.durationSec);
      this.media.seek(0);
      return existing.id;
    }
    const id = uid('vid');
    const durationSec = 180;
    this.commit(p => touch({
      ...p,
      videos: [...p.videos, { id, name: 'Sample Demo Stage', durationSec, fileName: 'synthetic-demo', isSyntheticDemo: true }],
    }));
    this.setUi({ view: 'phase1', activeVideoId: id, drawerOpen: false });
    this.media.attach(null);
    this.media.setLive(false);
    this.media.setDuration(durationSec);
    this.media.seek(0);
    this.toast('Sample demo stage added — press Space to play or A–Z to time');
    return id;
  }
  addSampleDemoWithStarterOps(): string {
    const id = this.addSampleDemoVideo();
    if (this.project.operations.length === 0) {
      this.quickAddOperation('1. Pick & Load Part');
      this.quickAddOperation('2. Fasten & Assemble');
      this.quickAddOperation('3. Inspect & Unload');
    }
    return id;
  }
  /** Switch directly from SMED Analysis to Live Stopwatch or Video Timing focused on SMED capture. */
  timeSmedStep(opId: string, mode: 'live' | 'video' = 'live') {
    const op = this.project.operations.find(o => o.id === opId);
    if (!op) return;
    if (op.frequencyConfig?.manualDurationSec !== undefined) {
      this.commit(p => updateOperation(p, opId, { frequencyConfig: { ...op.frequencyConfig!, manualDurationSec: undefined } }));
    }
    this.setUi({ captureScope: 'smed' });
    if (mode === 'live') {
      this.startLiveStopwatch();
      if (!this.ui.openCaptures[opId]) this.toggleCapture(opId);
    } else {
      this.setView('phase1');
      this.toast(`SMED Video timing ready — click lane "${op.name}" or press Enter`);
    }
  }
  setVideoDuration(videoId: string, d: number) {
    if (!(d > 0)) return;
    const v = this.project.videos.find(x => x.id === videoId);
    if (v && Math.abs(v.durationSec - d) > 0.05) this.commit(p => ({ ...p, videos: p.videos.map(x => (x.id === videoId ? { ...x, durationSec: d } : x)) }));
  }
  removeVideo(videoId: string) {
    const old = this.ui.videoUrls[videoId];
    if (old) {
      URL.revokeObjectURL(old);
      const nextUrls = { ...this.ui.videoUrls };
      delete nextUrls[videoId];
      this.setUi({ videoUrls: nextUrls });
    }
    void this.videoRelinker.forgetVideoHandle(videoId);
    this.commit(p => touch({ ...p, videos: p.videos.filter(v => v.id !== videoId), observations: p.observations.filter(o => o.videoId !== videoId) }));
  }

  /* ---------- capture ---------- */
  /** Resolve capture operator: manual override if active, otherwise operation's default operator from routing. */
  resolveOperatorId(op?: Operation): string {
    if (this.ui.activeOperatorId && this.project.operators.some(o => o.id === this.ui.activeOperatorId)) {
      return this.ui.activeOperatorId;
    }
    if (op?.defaultOperatorId && this.project.operators.some(o => o.id === op.defaultOperatorId)) {
      return op.defaultOperatorId;
    }
    if (op?.category === 'MACHINE') return '';
    return this.project.operators[0]?.id ?? '';
  }
  private ensureCaptureContext(): { isLive: boolean; ready: boolean } {
    const activeAsset = this.project.videos.find(v => v.id === this.ui.activeVideoId);
    const isLive = !!activeAsset?.isLiveStopwatch;
    if (isLive && (!activeAsset || !activeAsset.isLiveStopwatch)) {
      this.ensureLiveSession();
    }
    return { isLive, ready: !!this.ui.activeVideoId && this.project.operators.length > 0 };
  }
  private buildOpen(op: Operation, at: number, operatorId?: string): OpenCapture {
    const u = this.ui;
    return {
      operationId: op.id, startSec: at, operatorId: operatorId ?? this.resolveOperatorId(op),
      stationId: u.activeStationId ?? op.defaultStationId, locationId: u.activeLocationId ?? op.defaultLocationId,
      batchMode: op.batchMode, batchSize: op.defaultBatchSize || 1,
      ...(u.captureQuality !== 'ok' ? { qualityStatus: u.captureQuality } : {}),
    };
  }
  getActiveOperatorCapture(): OpenCapture | undefined {
    const list = Object.values(this.ui.openCaptures);
    if (!list.length) return undefined;
    if (this.ui.activeOperatorId) {
      return list.find(c => c.operatorId === this.ui.activeOperatorId)
        ?? (!this.ui.loopOperatorOnly ? list[0] : undefined);
    }
    return list[0];
  }
  getLoopPool(): Operation[] {
    if (this.ui.loopFollowFilters) {
      const visible = captureOps(
        this.project,
        this.ui.captureScope,
        this.ui.activeOperatorId,
        this.ui.filterByOperator && !!this.ui.activeOperatorId,
        this.ui.activeStationId,
        this.ui.filterByStation && !!this.ui.activeStationId,
        {
          operatorIds: this.ui.filterOperatorIds,
          stationIds: this.ui.filterStationIds,
          categories: this.ui.filterCategories,
          states: this.ui.filterStates,
        },
      );
      return visible.filter(o => opMatchesLoopScope(o, this.ui.loopScope));
    }
    const opIds = this.ui.loopOperatorIds.length > 0
      ? this.ui.loopOperatorIds
      : (this.ui.loopOperatorOnly && this.ui.activeOperatorId ? [this.ui.activeOperatorId] : []);
    return loopOps(this.project, {
      loopScope: this.ui.loopScope,
      operatorIds: opIds,
      stationIds: this.ui.loopStationIds,
    });
  }
  resetLoopConfig() {
    this.setUi({
      loopScope: 'cyclic',
      loopFollowFilters: false,
      loopOperatorIds: [],
      loopStationIds: [],
      loopOperatorOnly: false,
    });
  }
  getNextOpForActiveOperator(): Operation | undefined {
    if (this.ui.nextStepOverrideOpId) {
      const ov = captureOps(this.project, this.ui.captureScope).find(o => o.id === this.ui.nextStepOverrideOpId);
      if (ov) return ov;
    }
    const pool = this.getLoopPool();
    if (!pool.length) return undefined;
    const cur = this.getActiveOperatorCapture();
    if (cur) return nextLoopOp(pool, cur.operationId)?.op;
    const lastObs = [...this.project.observations].reverse().find(o => o.videoId === this.ui.activeVideoId && pool.some(x => x.id === o.operationId));
    return lastObs ? nextLoopOp(pool, lastObs.operationId)?.op : pool[0];
  }
  /** Enter key / Next Step button: stop current step for active operator and immediately start their next step (looping). */
  advanceOperatorStep(at?: number) {
    const ctx = this.ensureCaptureContext();
    if (!ctx.ready) { this.toast('Select a video (or Live mode) and an operator first'); return; }
    if (ctx.isLive && !this.media.state.playing) {
      this.media.setRate(1); this.media.setLive(true); this.media.play();
    }
    const ts = at ?? this.media.state.time;
    const cur = this.getActiveOperatorCapture();
    if (!cur) {
      const first = this.getNextOpForActiveOperator();
      if (!first) { this.toast(this.ui.loopScope === 'smed' ? 'Add a SMED step first' : 'No operations match the active loop'); return; }
      this.setUi({ openCaptures: { ...this.ui.openCaptures, [first.id]: this.buildOpen(first, ts) }, nextStepOverrideOpId: undefined });
      return;
    }
    this.stopCapture(cur.operationId, ts, { forceChain: true });
  }
  /** Shift+Enter / Alt+S / Stop button: stop active capture without starting the next step. */
  stopActiveOperatorCapture(at = this.media.state.time) {
    const cur = this.getActiveOperatorCapture();
    if (cur) this.stopCapture(cur.operationId, at, { forceChain: false });
  }
  /** Start (or, if already running, stop) the capture of an operation at the current media time. */
  toggleCapture(operationId: string, at?: number) {
    const op = this.project.operations.find(o => o.id === operationId);
    const ctx = this.ensureCaptureContext();
    if (!op || !ctx.ready) { this.toast('Select a video (or Live mode), an operator and an operation first'); return; }
    const open = this.ui.openCaptures[operationId];
    if (!open) {
      if (ctx.isLive && !this.media.state.playing) {
        this.media.setRate(1); this.media.setLive(true); this.media.play();
      }
      const ts = at ?? this.media.state.time;
      // Single (exclusive lap-split) mode: close other open non-MACHINE manual timers at ts before starting the new one.
      if (!this.ui.captureParallel && op.category !== 'MACHINE') {
        const toClose = Object.keys(this.ui.openCaptures).filter(id => {
          if (id === operationId) return false;
          const otherOp = this.project.operations.find(o => o.id === id);
          return otherOp ? otherOp.category !== 'MACHINE' : true;
        });
        for (const id of toClose) {
          this.stopCapture(id, ts, { forceChain: false, skipAutoPause: true });
        }
      }
      this.setUi({ openCaptures: { ...this.ui.openCaptures, [operationId]: this.buildOpen(op, ts) } });
      return;
    }
    this.stopCapture(operationId, at ?? this.media.state.time);
  }
  stopCapture(operationId: string, at = this.media.state.time, opts?: { forceChain?: boolean; skipAutoPause?: boolean }) {
    const open = this.ui.openCaptures[operationId];
    if (!open) return;
    const rest = { ...this.ui.openCaptures }; delete rest[operationId];
    const obs = finishCapture(this.project, open, at, this.ui.activeVideoId);
    if (!obs) { this.setUi({ openCaptures: rest }); this.toast('Ignored: stop time must be after start time'); return; }
    const recordedOp = this.project.operations.find(o => o.id === operationId);
    const clearedManualSmed = !!(recordedOp && isSmedOp(recordedOp) && recordedOp.frequencyConfig?.manualDurationSec !== undefined);
    const effectiveAutoChain = this.ui.autoChain;
    const shouldChain = opts?.forceChain !== undefined ? opts.forceChain : effectiveAutoChain;
    const pool = this.getLoopPool();
    const canChain = !!recordedOp && (opts?.forceChain === true || pool.some(o => o.id === recordedOp.id));
    const overrideNext = shouldChain && this.ui.nextStepOverrideOpId
      ? captureOps(this.project, this.ui.captureScope).find(o => o.id === this.ui.nextStepOverrideOpId)
      : undefined;
    const next = overrideNext
      ? { op: overrideNext, wrapped: false }
      : shouldChain && canChain
        ? nextLoopOp(pool, operationId)
        : undefined;
    const nextOpen = next && !rest[next.op.id]
      ? { ...rest, [next.op.id]: this.buildOpen(next.op, at, this.ui.activeOperatorId) }
      : rest;

    this.ui = {
      ...this.ui,
      openCaptures: nextOpen,
      selectedObsId: obs.id,
      selectedObsIds: [obs.id],
      obsPopupOpen: false,
      ...(overrideNext ? { nextStepOverrideOpId: undefined } : {}),
    };
    let purgedCount = 0;
    let purgedFromPhase: string | undefined;
    this.commit(p => {
      const hygiene = recordObservationWithEpochHygiene(p, obs.operationId);
      purgedCount = hygiene.purgedCount;
      purgedFromPhase = hygiene.fromPhase;
      let updated = addObservation(hygiene.project, obs);
      if (clearedManualSmed && recordedOp?.frequencyConfig) {
        updated = updateOperation(updated, operationId, { frequencyConfig: { ...recordedOp.frequencyConfig, manualDurationSec: undefined } });
      }
      return updated;
    });
    if (purgedCount > 0) {
      this.toast(`Purge auto de ${purgedCount} prise(s) héritées de ${purgedFromPhase ?? 'T0'}`, { label: 'Annuler', onClick: () => this.undo() });
    } else if (clearedManualSmed) {
      this.toast(`Measured "${recordedOp?.name}" from live/video timer`);
    }
    if (this.ui.autoPause && !next && !opts?.skipAutoPause) this.media.pause();
  }
  /** Stop every running capture at the given timestamp without chaining. */
  stopAllCaptures(at = this.media.state.time) {
    const ids = Object.keys(this.ui.openCaptures);
    if (!ids.length) return;
    ids.forEach((id, idx) => this.stopCapture(id, at, { forceChain: false, skipAutoPause: idx < ids.length - 1 }));
    this.toast(`Stopped ${ids.length} running timer${ids.length > 1 ? 's' : ''}`);
  }
  /** Split the selected observation at the current playhead time (Alt+X) via quick choice dialog. */
  splitSelectedAtPlayhead() {
    const id = this.ui.selectedObsId;
    if (!id) { this.toast('Select a take first to split at playhead'); return; }
    const o = this.project.observations.find(x => x.id === id);
    const t = this.media.state.time;
    if (!o || t <= o.startSec + 0.05 || t >= o.endSec - 0.05) {
      this.toast('Move playhead inside the selected take to split it');
      return;
    }
    this.setUi({ splitChoice: { obsId: id, atSec: t } });
  }
  confirmSplitChoice(link: boolean) {
    const sc = this.ui.splitChoice;
    if (!sc) return;
    this.setUi({ splitChoice: undefined });
    this.splitObs(sc.obsId, sc.atSec, { link });
    this.toast(link ? 'Split into linked segments (interrupted cycle)' : 'Split into 2 separate takes');
  }
  cancelSplitChoice() {
    if (this.ui.splitChoice) this.setUi({ splitChoice: undefined });
  }
  requestVideoSwitch(videoId: string) {
    if (videoId === this.ui.activeVideoId) return;
    if (Object.keys(this.ui.openCaptures).length > 0) {
      this.setUi({ pendingCaptureGuard: { kind: 'video', videoId } });
      return;
    }
    this.setActive({ activeVideoId: videoId });
  }
  requestSingleMode() {
    if (!this.ui.captureParallel) {
      this.setUiFlag({ captureParallel: true });
      return;
    }
    if (Object.keys(this.ui.openCaptures).length > 1) {
      this.setUi({ pendingCaptureGuard: { kind: 'single' } });
      return;
    }
    this.setUiFlag({ captureParallel: false });
  }
  resolveCaptureGuard(action: 'save' | 'discard' | 'stay') {
    const g = this.ui.pendingCaptureGuard;
    if (!g) return;
    this.setUi({ pendingCaptureGuard: undefined });
    if (action === 'stay') return;
    if (action === 'save') {
      this.stopAllCaptures();
    } else {
      this.cancelCaptures();
      this.toast('Open capture(s) discarded');
    }
    if (g.kind === 'video') this.setActive({ activeVideoId: g.videoId });
    else this.setUiFlag({ captureParallel: false });
  }
  /** Quickly log a manual observation duration on the active video/live session. */
  addManualObservation(operationId: string, durationSec: number): boolean {
    const op = this.project.operations.find(o => o.id === operationId);
    if (!op || !Number.isFinite(durationSec) || durationSec <= 0) return false;
    if (!this.project.operators.length) { this.toast('Add an operator first'); return false; }
    const videoId = this.ui.activeVideoId || this.ensureLiveSession();
    const vidObs = this.project.observations.filter(o => o.videoId === videoId);
    const lastEnd = vidObs.reduce((m, o) => Math.max(m, o.endSec), 0);
    const startSec = +Math.max(lastEnd, this.media.state.time).toFixed(3);
    const endSec = +(startSec + durationSec).toFixed(3);
    const obs = finishCapture(this.project, this.buildOpen(op, startSec), endSec, videoId);
    if (!obs) return false;
    let purgedCount = 0;
    let purgedFromPhase: string | undefined;
    this.commit(p => {
      const hygiene = recordObservationWithEpochHygiene(p, obs.operationId);
      purgedCount = hygiene.purgedCount;
      purgedFromPhase = hygiene.fromPhase;
      return addObservation(hygiene.project, obs);
    });
    this.setUi({ selectedObsId: obs.id, selectedObsIds: [obs.id] });
    if (purgedCount > 0) {
      this.toast(`Purge auto de ${purgedCount} prise(s) héritées de ${purgedFromPhase ?? 'T0'}`, { label: 'Annuler', onClick: () => this.undo() });
    } else {
      this.toast(`Added ${durationSec.toFixed(1)}s take for "${op.name}"`);
    }
    return true;
  }
  cancelCaptures() { this.setUi({ openCaptures: {} }); }
  clearDisplayFilters() {
    this.setUi({
      filterOperatorIds: [],
      filterStationIds: [],
      filterCategories: [],
      filterStates: [],
      captureScope: 'all',
      filterByOperator: false,
      filterByStation: false,
    });
  }
  /** Full Alt+0 reset: clear active operator, station, location, display filters, and custom Loop scope. */
  resetCaptureContextAndFilters() {
    this.setUi({
      activeOperatorId: undefined,
      activeStationId: undefined,
      activeLocationId: undefined,
      filterByOperator: false,
      filterByStation: false,
      filterOperatorIds: [],
      filterStationIds: [],
      filterCategories: [],
      filterStates: [],
      loopScope: 'cyclic',
      loopStationIds: [],
      loopOperatorIds: [],
      loopFollowFilters: false,
    });
  }
  /** Visible operations list in Phase 1 & Live (respects captureScope and display filters). */
  visibleOps(): Operation[] {
    return captureOps(
      this.project,
      this.ui.captureScope,
      this.ui.activeOperatorId,
      this.ui.filterByOperator && !!this.ui.activeOperatorId,
      this.ui.activeStationId,
      this.ui.filterByStation && !!this.ui.activeStationId,
      {
        operatorIds: this.ui.filterOperatorIds,
        stationIds: this.ui.filterStationIds,
        categories: this.ui.filterCategories,
        states: this.ui.filterStates,
        groupByStation: this.ui.tlGroupByStation,
      },
    );
  }
  /** Operations mapped to A–Z / Shift+A–Z hotkeys (remaps to active Loop pool when custom Loop is configured). */
  hotkeyOps(): Operation[] {
    const customLoop = this.ui.loopScope !== 'cyclic' || this.ui.loopStationIds.length > 0 || this.ui.loopOperatorIds.length > 0;
    return customLoop ? this.getLoopPool() : this.visibleOps();
  }
  /** Hotkey A–Z / Shift+A–Z: toggle the mapped operation at 0-based index (0..51). */
  toggleByIndex(index: number) { const op = this.hotkeyOps()[index]; if (op) this.toggleCapture(op.id); }
  /** Legacy 1-based helper delegating to toggleByIndex. */
  toggleNth(n: number) { this.toggleByIndex(n - 1); }

  /** Create a new SMED changeover operation inheriting active operator/station/location with purely measured baseline. */
  quickAddSmedOperation(name: string, opts: { startNow?: boolean; at?: number; smedType?: 'internal' | 'external' } = {}): Operation | undefined {
    const trimmed = name.trim();
    if (!trimmed) return undefined;
    const cur = this.getActiveOperatorCapture();
    let created: Operation | undefined;
    this.commit(p => {
      const idx = p.operations.filter(isSmedOp).length + 1;
      const res = addOperation(p, {
        name: trimmed,
        code: `SMED${idx}`,
        scope: 'off_cycle',
        category: 'NNVA',
        batchMode: 'periodic',
        smedType: opts.smedType ?? 'internal',
        smedCrewIndex: 1,
        defaultOperatorId: this.ui.activeOperatorId || undefined,
        defaultStationId: this.ui.activeStationId,
        defaultLocationId: this.ui.activeLocationId,
        frequencyConfig: { mode: 'per_changeover', piecesInterval: 200, timeIntervalSec: 1800 },
      });
      created = res.op;
      return res.project;
    });
    if (created && opts.startNow && this.ui.activeVideoId && this.project.operators.length > 0) {
      const at = opts.at ?? this.media.state.time;
      if (cur) this.stopCapture(cur.operationId, at, { forceChain: false });
      this.setUi({ openCaptures: { ...this.ui.openCaptures, [created.id]: this.buildOpen(created, at) } });
    }
    return created;
  }

  /** Create a new cyclic operation (or SMED step when captureScope === 'smed') inheriting active operator/station/location. */
  quickAddOperation(name: string, opts: { startNow?: boolean; at?: number } = {}): Operation | undefined {
    if (this.ui.captureScope === 'smed') return this.quickAddSmedOperation(name, opts);
    const trimmed = name.trim();
    if (!trimmed) return undefined;
    const cur = this.getActiveOperatorCapture();
    const curOp = cur ? this.project.operations.find(o => o.id === cur.operationId) : undefined;
    let created: Operation | undefined;
    this.commit(p => {
      const res = addOperation(p, {
        name: trimmed,
        scope: 'cyclic',
        category: 'VA',
        defaultOperatorId: this.ui.activeOperatorId || undefined,
        defaultStationId: this.ui.activeStationId,
        defaultLocationId: this.ui.activeLocationId,
      });
      created = res.op;
      if (!curOp) return res.project;
      // Insert right after curOp in sequenceOrder
      const insertOrder = curOp.sequenceOrder + 1;
      return touch({
        ...res.project,
        operations: res.project.operations.map(o => {
          if (o.id === res.op.id) return { ...o, sequenceOrder: insertOrder };
          if (o.sequenceOrder >= insertOrder) return { ...o, sequenceOrder: o.sequenceOrder + 1 };
          return o;
        }),
      });
    });
    if (created && opts.startNow && this.ui.activeVideoId && this.project.operators.length > 0) {
      const at = opts.at ?? this.media.state.time;
      if (cur) this.stopCapture(cur.operationId, at, { forceChain: false });
      this.setUi({ openCaptures: { ...this.ui.openCaptures, [created.id]: this.buildOpen(created, at) } });
    }
    return created;
  }
  quickAddOperator(name: string) {
    const trimmed = name.trim(); if (!trimmed) return;
    let id = '';
    this.commit(p => { const r = addOperator(p, trimmed); id = r.item.id; return r.project; });
    if (id) this.setActive({ activeOperatorId: id });
  }
  quickAddStation(name: string) {
    const trimmed = name.trim(); if (!trimmed) return;
    let id = '';
    this.commit(p => { const r = addStation(p, trimmed); id = r.item.id; return r.project; });
    if (id) this.setActive({ activeStationId: id });
  }
  quickAddLocation(name: string) {
    const trimmed = name.trim(); if (!trimmed) return;
    let id = '';
    this.commit(p => { const r = addLocation(p, trimmed); id = r.item.id; return r.project; });
    if (id) this.setActive({ activeLocationId: id });
  }

  editObs(id: string, patch: Partial<Observation>) { this.commit(p => updateObservation(p, id, patch), `obs:${id}:${Object.keys(patch).join(',')}`); }
  batchEditObs(ids: string[], patch: Partial<Observation>) { this.commit(p => batchUpdateObservations(p, ids, patch)); }
  setCycleQualityStatus(obsId: string, status: PartQualityStatus) {
    let updatedCount = 0;
    this.commit(p => {
      const res = setCycleQualityStatus(p, obsId, status);
      updatedCount = res.count;
      return res.project;
    });
    if (updatedCount > 0) {
      const lbl = status === 'scrap' ? 'Scrap' : status === 'rework' ? 'Rework' : 'OK';
      this.toast(`Updated ${updatedCount} take(s) in cycle to ${lbl}`, { label: 'Undo', onClick: () => this.undo() });
    }
  }
  applyMeasuredQualityToTopology(byStation: Record<string, { defectRatePct: number }>): number {
    const entries = Object.entries(byStation).filter(([stId]) => this.project.stations.some(s => s.id === stId));
    if (entries.length === 0) return 0;
    const sim = this.project.kaizen.active;
    this.commit(p => {
      if (sim) {
        const nextSimRw = { ...(p.kaizen.simReworkRatePct ?? {}) };
        for (const [stId, row] of entries) {
          nextSimRw[stId] = +clamp(row.defectRatePct, 0, 50).toFixed(1);
        }
        return { ...p, kaizen: { ...p.kaizen, simReworkRatePct: nextSimRw } };
      }
      const nextById = new Map<string, number>();
      for (const [stId, row] of entries) {
        nextById.set(stId, +clamp(row.defectRatePct, 0, 50).toFixed(1));
      }
      return touch({
        ...p,
        stations: p.stations.map(s => {
          if (!nextById.has(s.id)) return s;
          const rw = nextById.get(s.id)!;
          return { ...s, reworkRatePct: rw > 0 ? rw : undefined };
        }),
      });
    });
    this.toast(
      sim
        ? `Applied measured Rework/Scrap rates to ${entries.length} station(s) in Simulation`
        : `Applied measured Rework/Scrap rates to ${entries.length} station(s) in Topology / Capacity`,
      { label: 'Undo', onClick: () => this.undo() },
    );
    return entries.length;
  }
  batchShiftObs(ids: string[], deltaSec: number) { this.commit(p => shiftObservations(p, ids, deltaSec)); }
  batchDeleteObs(ids: string[]) {
    if (!ids.length) return;
    const set = new Set(ids);
    this.commit(p => touch({ ...p, observations: p.observations.filter(o => !set.has(o.id)) }));
    const next = this.ui.selectedObsIds.filter(id => !set.has(id));
    this.setUi({ selectedObsIds: next, selectedObsId: next[0], obsPopupOpen: next.length > 0 && this.ui.obsPopupOpen });
  }
  /** Apply a previously declared or inline Muda preset (tag + cause note + optional duration) to 1+ observations. */
  applyDeclaredMuda(
    obsIds: string[],
    preset: { mudaTagId?: string; tagName?: string; note?: string; durationSec?: number; color?: string },
  ) {
    if (!obsIds.length) return;
    const set = new Set(obsIds);
    this.commit(p => {
      let tagId = preset.mudaTagId;
      let nextTags = p.mudaTags;
      if (!tagId && preset.tagName?.trim()) {
        const clean = preset.tagName.trim();
        const found = p.mudaTags.find(t => t.name.toLowerCase() === clean.toLowerCase());
        if (found) tagId = found.id;
        else {
          tagId = uid('m');
          nextTags = [...p.mudaTags, { id: tagId, name: clean, color: preset.color ?? '#f43f5e', builtin: false }];
        }
      }
      if (!tagId) return p;
      const trimmedNote = preset.note?.trim() ?? '';
      return touch({
        ...p,
        mudaTags: nextTags,
        observations: p.observations.map(o => {
          if (!set.has(o.id)) return o;
          const dur = Math.max(0, o.endSec - o.startSec);
          const tags = o.mudaTagIds.includes(tagId!) ? o.mudaTagIds : [...o.mudaTagIds, tagId!];
          const nextDurs = { ...(o.mudaDurations ?? {}) };
          if (preset.durationSec !== undefined && Number.isFinite(preset.durationSec) && preset.durationSec > 0) {
            nextDurs[tagId!] = Math.min(dur, Math.round(preset.durationSec * 100) / 100);
          }
          const nextNotes = { ...(o.mudaNotes ?? {}) };
          if (o.mudaTagIds.length === 1) {
            const prevTag = o.mudaTagIds[0]!;
            if (!(prevTag in nextNotes) && (o.kaizenNote ?? '').trim()) nextNotes[prevTag] = o.kaizenNote.trim();
          }
          if (trimmedNote) nextNotes[tagId!] = trimmedNote;
          else if (!(tagId! in nextNotes) && (tags.length > 1 || (o.kaizenNote ?? '').trim())) nextNotes[tagId!] = '';
          const tagNoteList = [...new Set(tags.map(id => (nextNotes[id] ?? '').trim()).filter(Boolean))];
          const kaizenNote = tagNoteList.length ? tagNoteList.join(' · ') : (trimmedNote || o.kaizenNote);
          return {
            ...o,
            mudaTagIds: tags,
            ...(Object.keys(nextDurs).length ? { mudaDurations: nextDurs } : {}),
            ...(Object.keys(nextNotes).length ? { mudaNotes: nextNotes } : {}),
            kaizenNote,
          };
        }),
      });
    });
  }
  /** 1-click toggle link/unlink of an existing (Muda Tag + Cause Note) pair on 1+ observations without altering duration/auto mode. */
  toggleDeclaredMudaNote(obsIds: string[], preset: { mudaTagId: string; note: string }) {
    if (!obsIds.length) return;
    const targetIds = new Set(obsIds);
    const trimmed = preset.note.trim();
    const norm = trimmed.toLowerCase();
    const targets = this.project.observations.filter(o => targetIds.has(o.id));
    if (!targets.length) return;
    const allLinked = targets.every(
      o => o.mudaTagIds.includes(preset.mudaTagId) && resolveObsMudaNote(o, preset.mudaTagId).toLowerCase() === norm,
    );
    this.commit(p => touch({
      ...p,
      observations: p.observations.map(o => {
        if (!targetIds.has(o.id)) return o;
        if (allLinked) {
          const nextTags = o.mudaTagIds.filter(m => m !== preset.mudaTagId);
          const nextDurs = o.mudaDurations ? { ...o.mudaDurations } : undefined;
          if (nextDurs) delete nextDurs[preset.mudaTagId];
          const nextNotes = o.mudaNotes ? { ...o.mudaNotes } : undefined;
          if (nextNotes) delete nextNotes[preset.mudaTagId];
          const remainingNotes = nextTags
            .map(id => (nextNotes?.[id] ?? '').trim())
            .filter(Boolean);
          const kaizenNote = remainingNotes.length
            ? [...new Set(remainingNotes)].join(' · ')
            : ((o.kaizenNote ?? '').trim().toLowerCase() === norm ? '' : o.kaizenNote);
          return {
            ...o,
            mudaTagIds: nextTags,
            mudaDurations: nextDurs && Object.keys(nextDurs).length ? nextDurs : undefined,
            mudaNotes: nextNotes && Object.keys(nextNotes).length ? nextNotes : undefined,
            kaizenNote,
          };
        }
        const nextTags = o.mudaTagIds.includes(preset.mudaTagId) ? o.mudaTagIds : [...o.mudaTagIds, preset.mudaTagId];
        const nextNotes = { ...(o.mudaNotes ?? {}) };
        if (o.mudaTagIds.length === 1 && !(o.mudaTagIds[0]! in nextNotes) && (o.kaizenNote ?? '').trim()) {
          nextNotes[o.mudaTagIds[0]!] = o.kaizenNote.trim();
        }
        if (trimmed) nextNotes[preset.mudaTagId] = trimmed;
        else if (nextTags.length > 1) nextNotes[preset.mudaTagId] = '';
        else delete nextNotes[preset.mudaTagId];
        const mergedNotes = [...new Set(nextTags.map(id => (nextNotes[id] ?? '').trim()).filter(Boolean))];
        return {
          ...o,
          mudaTagIds: nextTags,
          mudaNotes: Object.keys(nextNotes).length ? nextNotes : undefined,
          kaizenNote: mergedNotes.join(' · '),
        };
      }),
    }));
  }
  /** Edit the root-cause note for a specific Muda tag on an observation (safely synced with kaizenNote). */
  setMudaNote(obsId: string, mudaId: string, note: string) {
    const o = this.project.observations.find(x => x.id === obsId);
    if (!o) return;
    const nextTags = o.mudaTagIds.includes(mudaId) ? o.mudaTagIds : [...o.mudaTagIds, mudaId];
    const nextNotes = { ...(o.mudaNotes ?? {}) };
    if (o.mudaTagIds.length === 1 && !(o.mudaTagIds[0]! in nextNotes) && (o.kaizenNote ?? '').trim() && o.mudaTagIds[0] !== mudaId) {
      nextNotes[o.mudaTagIds[0]!] = o.kaizenNote.trim();
    }
    if (note.length > 0) nextNotes[mudaId] = note;
    else if (nextTags.length > 1) nextNotes[mudaId] = '';
    else delete nextNotes[mudaId];
    const kaizenNote = nextTags.length <= 1
      ? note
      : [...new Set(nextTags.map(id => (nextNotes[id] ?? '').trim()).filter(Boolean))].join(' · ');
    this.editObs(obsId, {
      mudaTagIds: nextTags,
      mudaNotes: Object.keys(nextNotes).length ? nextNotes : undefined,
      kaizenNote,
    });
  }
  bulkAddOperations(rawText: string, opts: { scope?: 'cyclic' | 'off_cycle'; category?: Category } = {}): number {
    const lines = rawText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => l.length > 0 && !l.startsWith('#'));
    if (!lines.length) return 0;
    const parseCat = (tok?: string): Category | undefined => {
      const u = tok?.toUpperCase();
      if (u === 'VA') return 'VA';
      if (u === 'NVA' || u === 'NNVA') return 'NNVA';
      if (u === 'MUDA') return 'MUDA';
      if (u === 'MACHINE' || u === 'AUTO') return 'MACHINE';
      return undefined;
    };
    const parseScope = (tok?: string): { scope: 'cyclic' | 'off_cycle'; smedType?: 'internal' | 'external' } | undefined => {
      const u = tok?.toUpperCase();
      if (u === 'CYC' || u === 'CYCLIC' || u === 'CYCLIQUE') return { scope: 'cyclic' };
      if (u === 'OFF' || u === 'OFF_CYCLE' || u === 'OFFCYCLE' || u === 'HORS-CYCLE') return { scope: 'off_cycle' };
      if (u === 'SMED' || u === 'IED' || u === 'INTERNAL') return { scope: 'off_cycle', smedType: 'internal' };
      if (u === 'OED' || u === 'EXTERNAL') return { scope: 'off_cycle', smedType: 'external' };
      return undefined;
    };
    let added = 0;
    this.commit(p => {
      let cur = p;
      for (const line of lines) {
        const parts = line.split(/[|;\t]/).map(x => x.trim());
        const name = parts[0];
        if (!name) continue;
        const firstScope = parseScope(parts[1]);
        const scope = firstScope?.scope ?? opts.scope ?? 'cyclic';
        const smedType = firstScope?.smedType;
        const catIdx = firstScope ? 2 : 1;
        const parsedCat = parseCat(parts[catIdx]);
        const defCat: Category = opts.category ?? (scope === 'off_cycle' ? 'NNVA' : 'VA');
        const category: Category = parsedCat ?? defCat;
        const stTok = (firstScope || parsedCat) ? parts[catIdx + 1] : parts[1];
        const opTok = (firstScope || parsedCat) ? parts[catIdx + 2] : parts[2];
        const batchTok = (firstScope || parsedCat) ? parts[catIdx + 3] : parts[3];
        const matchedStation = stTok
          ? cur.stations.find(s => s.code.toLowerCase() === stTok.toLowerCase() || s.name.toLowerCase() === stTok.toLowerCase())
          : undefined;
        const matchedOperator = opTok
          ? cur.operators.find(o => o.code.toLowerCase() === opTok.toLowerCase() || o.name.toLowerCase() === opTok.toLowerCase())
          : undefined;
        const batchVal = batchTok ? Number(batchTok) : NaN;
        const batchSize = Number.isFinite(batchVal) && batchVal > 1 ? Math.floor(batchVal) : undefined;
        cur = addOperation(cur, {
          name,
          scope,
          smedType,
          frequencyConfig: smedType
            ? { mode: 'per_changeover', piecesInterval: 200, timeIntervalSec: 0 }
            : (scope === 'off_cycle' && batchSize ? { mode: 'every_x_pieces', piecesInterval: batchSize, timeIntervalSec: 0 } : undefined),
          category,
          defaultOperatorId: matchedOperator?.id ?? (this.ui.activeOperatorId || undefined),
          defaultStationId: matchedStation?.id ?? this.ui.activeStationId,
          defaultLocationId: this.ui.activeLocationId,
          defaultBatchSize: scope === 'cyclic' ? batchSize : undefined,
        }).project;
        added++;
      }
      return cur;
    });
    if (added > 0) this.toast(`Added ${added} operation${added > 1 ? 's' : ''}`);
    return added;
  }
  moveObs(id: string, newStartSec: number) {
    const o = this.project.observations.find(x => x.id === id); if (!o) return;
    const dur = Math.max(0, o.endSec - o.startSec);
    const s = Math.max(0, newStartSec);
    this.editObs(id, { startSec: +s.toFixed(3), endSec: +(s + dur).toFixed(3) });
  }
  removeObs(id: string) {
    this.commit(p => deleteObservation(p, id));
    const next = this.ui.selectedObsIds.filter(x => x !== id);
    if (this.ui.selectedObsId === id || next.length !== this.ui.selectedObsIds.length) {
      this.setUi({ selectedObsIds: next, selectedObsId: next[0], obsPopupOpen: next.length > 0 && this.ui.obsPopupOpen });
    }
  }
  splitObs(id: string, at: number, opts?: { link?: boolean }) { this.commit(p => splitObservation(p, id, at, opts)); }
  /** Link two observations of the same operation as non-contiguous parts of the same occurrence. */
  linkObservationSegments(obsIdA: string, obsIdB: string) {
    const a = this.project.observations.find(x => x.id === obsIdA);
    const b = this.project.observations.find(x => x.id === obsIdB);
    if (!a || !b || a.id === b.id || a.operationId !== b.operationId) return;
    const gid = a.segmentGroupId || b.segmentGroupId || uid('seg');
    const cyc = a.cycleIndex ?? b.cycleIndex;
    const oldGids = new Set([a.segmentGroupId, b.segmentGroupId].filter((x): x is string => !!x));
    this.commit(p => touch({
      ...p,
      observations: p.observations.map(o => {
        if (o.id === a.id || o.id === b.id || (o.segmentGroupId && oldGids.has(o.segmentGroupId))) {
          return { ...o, segmentGroupId: gid, ...(cyc !== undefined ? { cycleIndex: cyc } : {}) };
        }
        return o;
      }),
    }));
  }
  unlinkObservationSegment(obsId: string) {
    const target = this.project.observations.find(x => x.id === obsId);
    if (!target?.segmentGroupId) return;
    const gid = target.segmentGroupId;
    this.commit(p => {
      const remaining = p.observations.filter(o => o.segmentGroupId === gid && o.id !== obsId);
      const dissolve = remaining.length <= 1;
      return touch({
        ...p,
        observations: p.observations.map(o => {
          if (o.id === obsId || (dissolve && o.segmentGroupId === gid)) {
            const copy = { ...o }; delete copy.segmentGroupId; return copy;
          }
          return o;
        }),
      });
    });
  }
  realignObservationsToDefaults(): number {
    let updated = 0;
    const opMap = new Map(this.project.operations.map(o => [o.id, o]));
    this.commit(p => {
      const nextObs = p.observations.map(o => {
        if (o.excluded) return o;
        const op = opMap.get(o.operationId);
        if (!op) return o;
        const nextSt = op.defaultStationId ?? o.stationId;
        const nextOp = op.category === 'MACHINE' ? (op.defaultOperatorId ?? '') : (op.defaultOperatorId ?? o.operatorId);
        if (nextSt !== o.stationId || nextOp !== o.operatorId) {
          updated++;
          return { ...o, stationId: nextSt, operatorId: nextOp };
        }
        return o;
      });
      return updated > 0 ? touch({ ...p, observations: nextObs }) : p;
    });
    const fr = (this.ui.prefs.lang ?? 'en') === 'fr';
    this.toast(
      updated > 0
        ? (fr ? `${updated} prise(s) réaffectée(s) aux postes/opérateurs actuels` : `Realigned ${updated} take(s) to current station/operator defaults`)
        : (fr ? 'Toutes les prises sont déjà alignées' : 'All takes already match current defaults'),
    );
    return updated;
  }
  importMatrix(data: ArrayBuffer | string, opts: { mode?: MatrixLayoutMode; label?: string } = {}): boolean {
    const parsed = parseMatrixFile(data);
    if (!parsed.rows.length) {
      this.toast(parsed.warnings[0] ?? 'Import failed: no valid rows found');
      return false;
    }
    const res = applyMatrixToProject(this.project, parsed, {
      mode: opts.mode ?? 'sequential',
      label: opts.label,
      operatorId: this.ui.activeOperatorId ?? this.project.operators[0]?.id ?? '',
      stationId: this.ui.activeStationId,
    });
    this.commit(() => res.project);
    this.setActive({ activeVideoId: res.videoId });
    this.toast(`Imported ${res.addedObs} observations (${parsed.rows.length} ops × ${res.cycleCount} cycles)`);
    return true;
  }
  toggleMuda(obsId: string, mudaId: string) {
    const o = this.project.observations.find(x => x.id === obsId); if (!o) return;
    const has = o.mudaTagIds.includes(mudaId);
    const nextTags = has ? o.mudaTagIds.filter(m => m !== mudaId) : [...o.mudaTagIds, mudaId];
    let nextDurs = o.mudaDurations ? { ...o.mudaDurations } : undefined;
    let nextNotes = o.mudaNotes ? { ...o.mudaNotes } : undefined;
    let nextKaizenNote = o.kaizenNote;
    if (has) {
      const removedNote = (nextNotes?.[mudaId] ?? '').trim();
      if (nextDurs) { delete nextDurs[mudaId]; if (!Object.keys(nextDurs).length) nextDurs = undefined; }
      if (nextNotes) { delete nextNotes[mudaId]; if (!Object.keys(nextNotes).length) nextNotes = undefined; }
      const remaining = [...new Set(nextTags.map(id => (nextNotes?.[id] ?? '').trim()).filter(Boolean))];
      if (remaining.length) nextKaizenNote = remaining.join(' · ');
      else if (nextTags.length === 0 && removedNote && (o.kaizenNote ?? '').trim() === removedNote) nextKaizenNote = '';
    } else {
      nextNotes = { ...(o.mudaNotes ?? {}) };
      if (o.mudaTagIds.length === 0) {
        if ((o.kaizenNote ?? '').trim()) nextNotes[mudaId] = o.kaizenNote.trim();
      } else {
        if (o.mudaTagIds.length === 1) {
          const prevTag = o.mudaTagIds[0]!;
          if (!(prevTag in nextNotes) && (o.kaizenNote ?? '').trim()) nextNotes[prevTag] = o.kaizenNote.trim();
        }
        if (!(mudaId in nextNotes)) nextNotes[mudaId] = '';
      }
      if (!Object.keys(nextNotes).length) nextNotes = undefined;
    }
    this.editObs(obsId, { mudaTagIds: nextTags, mudaDurations: nextDurs, mudaNotes: nextNotes, kaizenNote: nextKaizenNote });
  }
  setMudaDuration(obsId: string, mudaId: string, sec: number | undefined) {
    const o = this.project.observations.find(x => x.id === obsId); if (!o) return;
    const dur = Math.max(0, o.endSec - o.startSec);
    const nextTags = o.mudaTagIds.includes(mudaId) ? o.mudaTagIds : [...o.mudaTagIds, mudaId];
    const nextDurs: Record<string, number> = { ...(o.mudaDurations ?? {}) };
    if (sec === undefined || !Number.isFinite(sec) || sec < 0) delete nextDurs[mudaId];
    else nextDurs[mudaId] = Math.min(dur, sec);
    this.editObs(obsId, { mudaTagIds: nextTags, mudaDurations: Object.keys(nextDurs).length ? nextDurs : undefined });
  }
  /** Append a new Muda occurrence on an observation (allows multiple occurrences of the same Muda type). */
  addObsMudaEntry(obsId: string, entry: { tagId: string; note?: string; durationSec?: number }): string | undefined {
    const o = this.project.observations.find(x => x.id === obsId);
    if (!o) return undefined;
    const dur = Math.max(0, o.endSec - o.startSec);
    const existing = resolveObsMudaEntries(o).map(e => ({ ...e }));
    const id = uid('me');
    const cleanNote = (entry.note ?? '').trim();
    const cleanDur = typeof entry.durationSec === 'number' && Number.isFinite(entry.durationSec) && entry.durationSec >= 0
      ? Math.min(dur, entry.durationSec)
      : undefined;
    const next: MudaEntry[] = [
      ...existing,
      { id, tagId: entry.tagId, ...(cleanNote ? { note: cleanNote } : {}), ...(cleanDur !== undefined ? { durationSec: cleanDur } : {}) },
    ];
    const synced = syncLegacyMudaFields(next);
    const mergedNotes = [...new Set(next.map(e => (e.note ?? '').trim()).filter(Boolean))];
    this.editObs(obsId, { ...synced, kaizenNote: mergedNotes.join(' · ') });
    return id;
  }
  /** Edit a single Muda occurrence (type, cause note, or explicit duration; null/undefined duration = smart auto). */
  updateObsMudaEntry(obsId: string, entryId: string, patch: { tagId?: string; note?: string; durationSec?: number | null }) {
    const o = this.project.observations.find(x => x.id === obsId);
    if (!o) return;
    const dur = Math.max(0, o.endSec - o.startSec);
    const existing = resolveObsMudaEntries(o);
    const next: MudaEntry[] = existing.map(e => {
      if (e.id !== entryId) return e;
      const nextTagId = patch.tagId ?? e.tagId;
      const nextNote = patch.note !== undefined ? patch.note : e.note;
      let nextDur = e.durationSec;
      if (patch.durationSec === null) nextDur = undefined;
      else if (patch.durationSec !== undefined) {
        nextDur = Number.isFinite(patch.durationSec) && patch.durationSec >= 0 ? Math.min(dur, patch.durationSec) : undefined;
      }
      return {
        id: e.id,
        tagId: nextTagId,
        ...(nextNote !== undefined && nextNote.length > 0 ? { note: nextNote } : {}),
        ...(nextDur !== undefined ? { durationSec: nextDur } : {}),
      };
    });
    const synced = syncLegacyMudaFields(next);
    const mergedNotes = [...new Set(next.map(e => (e.note ?? '').trim()).filter(Boolean))];
    this.editObs(obsId, { ...synced, kaizenNote: mergedNotes.join(' · ') });
  }
  /** Remove a single Muda occurrence by entry ID without affecting other occurrences of the same Muda type. */
  removeObsMudaEntry(obsId: string, entryId: string) {
    const o = this.project.observations.find(x => x.id === obsId);
    if (!o) return;
    const existing = resolveObsMudaEntries(o);
    const next = existing.filter(e => e.id !== entryId);
    const synced = syncLegacyMudaFields(next);
    const mergedNotes = [...new Set(next.map(e => (e.note ?? '').trim()).filter(Boolean))];
    this.editObs(obsId, { ...synced, kaizenNote: mergedNotes.join(' · ') });
  }
  /** Create a custom Muda category if it does not already exist (case-insensitive) and return its tag ID. */
  addCustomMudaType(name: string): string | undefined {
    const clean = name.trim();
    if (!clean) return undefined;
    const existing = this.project.mudaTags.find(t => t.name.trim().toLowerCase() === clean.toLowerCase());
    if (existing) return existing.id;
    const palette = ['#dc2626', '#d97706', '#7c3aed', '#2563eb', '#db2777', '#0891b2', '#65a30d', '#ea580c'];
    const id = uid('muda');
    const color = palette[this.project.mudaTags.length % palette.length]!;
    this.commit(p => touch({
      ...p,
      mudaTags: [...p.mudaTags, { id, name: clean, color, builtin: false }],
    }));
    return id;
  }
  /** Create or update a single unified PDCA card dynamically linked to a (Muda Tag + Cause Note) group. */
  upsertMudaNotePdca(group: MudaNoteGroup, pct = 100, opts?: { openPdca?: boolean }): PdcaAction {
    const cleanPct = clamp(Number.isFinite(pct) ? pct : 100, 0, 100);
    const cleanNote = group.note.trim();
    const normNote = cleanNote.toLowerCase();
    const meta = `${group.tagName}${cleanNote ? ` · ${cleanNote}` : ''} (−${cleanPct}% · ×${group.occurrences})`;
    const title = cleanNote ? `Éliminer Muda ${group.tagName} : ${cleanNote}` : `Éliminer Muda ${group.tagName}`;
    const existing = (this.project.kaizen.pdca ?? []).find(
      a => isMudaNotePdca(a) && a.mudaTagId === group.mudaTagId && (a.mudaNote ?? '').trim().toLowerCase() === normNote,
    );
    if (existing) {
      const updated: PdcaAction = {
        ...existing,
        enabled: cleanPct > 0,
        operationIds: group.operationIds,
        mudaNote: cleanNote,
        reductionMode: 'pct',
        reductionValue: cleanPct,
        simLink: { kind: 'muda_note', refId: group.mudaTagId, meta },
      };
      this.commit(p => ({
        ...p,
        kaizen: {
          ...p.kaizen,
          active: cleanPct > 0 ? true : p.kaizen.active,
          pdca: (p.kaizen.pdca ?? []).map(x => (x.id === existing.id ? updated : x)),
        },
      }), `mudapdca:${group.key}`);
      if (opts?.openPdca) this.setView('pdca');
      return updated;
    }
    return this.addPdcaAction({
      title,
      source: 'muda',
      phase: 'P',
      operationIds: group.operationIds,
      mudaTagId: group.mudaTagId,
      mudaNote: cleanNote,
      reductionMode: 'pct',
      reductionValue: cleanPct,
      enabled: cleanPct > 0,
      note: `Cause liée à ${group.occurrences} prise(s) (${group.frequencyPct.toFixed(0)}% des pièces · moy. ${group.meanPerOccurrenceSec.toFixed(1)} s · Σ ${group.totalLostSec.toFixed(1)} s)`,
      simLink: { kind: 'muda_note', refId: group.mudaTagId, meta },
    }, opts);
  }
  /** Trigger a PDCA action from any module (automatically enables Kaizen simulation if enabled). */
  addPdcaAction(partial: Partial<PdcaAction> = {}, opts?: { openPdca?: boolean }): PdcaAction {
    const act: PdcaAction = {
      id: uid('pdca'), title: 'New Kaizen action', phase: 'P', source: 'general', owner: '', dueDate: '',
      operationIds: [], reductionMode: 'sec', reductionValue: 2, enabled: true, note: '', ...partial,
    };
    this.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: true, pdca: [...(p.kaizen.pdca ?? []), act] } }));
    this.toast(`PDCA action added: "${act.title}"`);
    if (opts?.openPdca) this.setView('pdca');
    return act;
  }
  updatePdcaAction(id: string, patch: Partial<PdcaAction>) {
    this.commit(p => ({ ...p, kaizen: { ...p.kaizen, pdca: (p.kaizen.pdca ?? []).map(x => (x.id === id ? { ...x, ...patch } : x)) } }), `pdca:${id}:${Object.keys(patch).join(',')}`);
  }
  /** Import selected PDCA actions from another study as Yokoten copies (remapped ops/Mudas, enabled=false). */
  importPdcaFromProject(source: Project, actionIds: string[]): number {
    const idSet = new Set(actionIds);
    const existingKeys = new Set((this.project.kaizen.pdca ?? []).map(x => x.sharedGroupId || x.id));
    const toImport = (source.kaizen.pdca ?? []).filter(a => {
      if (!idSet.has(a.id)) return false;
      const key = a.sharedGroupId || a.id;
      return !existingKeys.has(key);
    });
    if (!toImport.length) {
      this.toast('Selected PDCA actions are already linked');
      return 0;
    }
    const mapped = toImport.map(a => remapPdcaActionForTarget(a, source, this.project, uid('pdca')));
    this.commit(p => ({
      ...p,
      kaizen: { ...p.kaizen, pdca: [...(p.kaizen.pdca ?? []), ...mapped] },
    }));
    this.toast(`Imported ${mapped.length} Yokoten PDCA action${mapped.length > 1 ? 's' : ''} from "${source.name}"`);
    return mapped.length;
  }
  /** Bidirectional Yokoten: deploy selected PDCA actions from the active study into another local study in persistence. */
  async deployPdcaToLocalProject(targetProjectId: string, actionIds: string[]): Promise<Project | null> {
    const target = await this.persistence.loadProject(targetProjectId);
    if (!target) return null;
    const idSet = new Set(actionIds);
    const existingKeys = new Set((target.kaizen.pdca ?? []).map(x => x.sharedGroupId || x.id));
    const toDeploy = (this.project.kaizen.pdca ?? []).filter(a => {
      if (!idSet.has(a.id)) return false;
      const key = a.sharedGroupId || a.id;
      return !existingKeys.has(key);
    });
    if (!toDeploy.length) {
      this.toast(`Already linked in "${target.name}"`);
      return target;
    }
    const mapped = toDeploy.map(a => remapPdcaActionForTarget(a, this.project, target, uid('pdca')));
    const updatedTarget: Project = {
      ...target,
      updatedAt: Date.now(),
      kaizen: {
        ...target.kaizen,
        pdca: [...(target.kaizen.pdca ?? []), ...mapped],
      },
    };
    await this.persistence.saveProject(updatedTarget);
    this.toast(`Deployed ${mapped.length} Yokoten action${mapped.length > 1 ? 's' : ''} to "${target.name}"`);
    return updatedTarget;
  }
  /** Manually link an existing Target PDCA action with a Base PDCA action as a common Yokoten group. */
  linkPdcaAsCommon(targetActionId: string, baseAction: PdcaAction, originStudyName: string) {
    this.updatePdcaAction(targetActionId, {
      sharedGroupId: baseAction.sharedGroupId || baseAction.id,
      originStudyName: baseAction.originStudyName || originStudyName,
      sharedCapex: true,
    });
    this.toast(`Linked "${baseAction.title}" as common Yokoten action`);
  }
  deletePdcaAction(id: string) {
    this.commit(p => ({ ...p, kaizen: { ...p.kaizen, pdca: (p.kaizen.pdca ?? []).filter(x => x.id !== id) } }));
  }
  /** Combine multiple PDCA action cards into one unified multi-operation action card. */
  mergePdcaActions(ids: string[], customTitle?: string): PdcaAction | undefined {
    const idSet = new Set(ids);
    const pdca = this.project.kaizen.pdca ?? [];
    const srcs = pdca.filter(a => idSet.has(a.id));
    if (srcs.length < 2) return undefined;
    const opUnion = [...new Set(srcs.flatMap(a => a.operationIds ?? []))];
    const first = srcs[0]!;
    const totalCapex = srcs.some(s => (s.capexCost ?? 0) > 0)
      ? srcs.reduce((sum, s) => sum + (s.capexCost ?? 0), 0)
      : undefined;
    const combined: PdcaAction = {
      ...first,
      id: uid('pdca'),
      title: customTitle?.trim() || srcs.map(s => s.title).join(' + '),
      operationIds: opUnion,
      mudaTagId: srcs.find(s => s.mudaTagId)?.mudaTagId,
      owner: srcs.find(s => s.owner)?.owner ?? '',
      dueDate: srcs.find(s => s.dueDate)?.dueDate ?? '',
      reductionMode: first.reductionMode,
      reductionValue: srcs.reduce((m, s) => Math.max(m, s.reductionValue), 0),
      ...(totalCapex !== undefined ? { capexCost: totalCapex } : {}),
      ...(srcs.find(s => s.smedEffect)?.smedEffect ? { smedEffect: srcs.find(s => s.smedEffect)!.smedEffect } : {}),
      ...(srcs.find(s => s.vsmEffect)?.vsmEffect ? { vsmEffect: srcs.find(s => s.vsmEffect)!.vsmEffect } : {}),
      ...(srcs.find(s => s.simLink)?.simLink ? { simLink: srcs.find(s => s.simLink)!.simLink } : {}),
      note: srcs.map(s => (s.note ? `[${s.title}] ${s.note}` : s.title)).join(' | '),
      enabled: srcs.some(s => s.enabled),
    };
    const firstIdx = pdca.findIndex(a => idSet.has(a.id));
    const remaining = pdca.filter(a => !idSet.has(a.id));
    const nextList = [...remaining.slice(0, firstIdx), combined, ...remaining.slice(firstIdx)];
    this.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: true, pdca: nextList } }));
    this.toast(`Merged ${srcs.length} PDCA actions into "${combined.title}"`);
    return combined;
  }
  setKaizenMaskedOverride(opId: string, ov: KaizenMaskedOverride | null) {
    this.commit(p => {
      const next = { ...(p.kaizen.maskedOverrides ?? {}) };
      if (!ov) delete next[opId];
      else next[opId] = ov;
      return { ...p, kaizen: { ...p.kaizen, active: true, maskedOverrides: next } };
    });
  }
  setSimulationMode(active: boolean) {
    this.commit(p => ({ ...p, kaizen: { ...p.kaizen, active } }));
  }
  setPreviewArchive(archiveId: string | null) {
    this.setUi({ previewArchiveId: archiveId });
  }
  promoteSimulationToNextPhase(opts: { resetAllObservations?: boolean; note?: string } = {}) {
    if (this.ui.previewArchiveId) this.setUi({ previewArchiveId: null });
    let nextLabel = 'T1';
    this.commit(p => {
      const next = promoteSimPhaseOp(p, opts);
      nextLabel = next.phaseLabel ?? 'T1';
      return next;
    });
    this.toast(`Ligne validée en ${nextLabel} — archive précédente conservée.`, { label: 'Annuler', onClick: () => this.undo() });
  }
  promoteSimEntityToMeasured(kind: 'step' | 'station', id: string) {
    if (this.ui.previewArchiveId) this.setUi({ previewArchiveId: null });
    this.commit(p => promoteSimEntityOp(p, kind, id));
    this.toast(kind === 'step' ? 'Étape virtuelle passée en réel à chronométrer.' : 'Poste virtuel passé en réel.');
  }
  restoreArchivePhase(archiveId: string) {
    if (this.ui.previewArchiveId) this.setUi({ previewArchiveId: null });
    const arch = (this.project.archives ?? []).find(a => a.id === archiveId);
    if (!arch) return;
    this.commit(p => restoreArchiveOp(p, archiveId));
    this.toast(`Phase ${arch.phaseLabel} restaurée.`, { label: 'Annuler', onClick: () => this.undo() });
  }
  get firstCyclic() { return cyclicOps(this.project)[0]; }
  get demoVideoId() { return DEMO_VIDEO_ID; }
  sanitizeCheck(x: unknown) { return sanitizeProject(x); }

  dispose() { this.media.dispose(); if (this.saveTimer) clearTimeout(this.saveTimer); }
}

export function useStudySnapshot(store: StudyStore): Snapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot);
}
