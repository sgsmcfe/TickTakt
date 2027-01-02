import type { Project } from '../types/domain';
import { parseProjectJson } from '../engine/sanitizer';
import { safeFileName } from '../export/excelExport';

/** Minimal async key-value store (IndexedDB in browsers, Map in tests). */
export interface KV {
  get<T = unknown>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export class MemoryKV implements KV {
  private m = new Map<string, unknown>();
  async get<T>(key: string) { return this.m.get(key) as T | undefined; }
  async set(key: string, value: unknown) { this.m.set(key, value); }
  async del(key: string) { this.m.delete(key); }
  async keys() { return [...this.m.keys()]; }
}

export const DEFAULT_IDB_NAME = 'ticktakt-db';
export const LEGACY_IDB_NAME = 'timestudy-db';

export class IdbKV implements KV {
  private dbp?: Promise<IDBDatabase>;
  constructor(private name = DEFAULT_IDB_NAME, private store = 'kv') {}
  private db(): Promise<IDBDatabase> {
    if (!this.dbp) {
      this.dbp = new Promise((res, rej) => {
        const req = indexedDB.open(this.name, 1);
        req.onupgradeneeded = () => { req.result.createObjectStore(this.store); };
        req.onsuccess = () => res(req.result);
        req.onerror = () => rej(req.error);
      });
    }
    return this.dbp;
  }
  private async tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const db = await this.db();
    return new Promise<T>((res, rej) => {
      const req = fn(db.transaction(this.store, mode).objectStore(this.store));
      req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error);
    });
  }
  get<T>(key: string) { return this.tx<T | undefined>('readonly', s => s.get(key) as IDBRequest<T | undefined>); }
  async set(key: string, value: unknown) { await this.tx('readwrite', s => s.put(value, key)); }
  async del(key: string) { await this.tx('readwrite', s => s.delete(key)); }
  async keys() { return (await this.tx('readonly', s => s.getAllKeys())).map(String); }
}

export const hasIndexedDb = () => typeof indexedDB !== 'undefined';
export const makeDefaultKV = (): KV => (hasIndexedDb() ? new IdbKV(DEFAULT_IDB_NAME) : new MemoryKV());

/**
 * Non-destructive one-way migration: if the new TickTakt KV store is empty,
 * copy all keys from the legacy `timestudy-db` store without deleting the legacy store.
 */
export async function migrateLegacyKV(target: KV, legacy?: KV): Promise<number> {
  try {
    const existing = await target.keys();
    if (existing.length > 0) return 0;
    const src = legacy ?? (hasIndexedDb() ? new IdbKV(LEGACY_IDB_NAME) : undefined);
    if (!src) return 0;
    const legacyKeys = await src.keys();
    if (legacyKeys.length === 0) return 0;
    let copied = 0;
    for (const k of legacyKeys) {
      const v = await src.get(k);
      if (v !== undefined) {
        await target.set(k, v);
        copied++;
      }
    }
    return copied;
  } catch {
    return 0;
  }
}

const PROJECT_PREFIX = 'project:';
const ACTIVE_KEY = 'activeProjectId';
const DIR_KEY = 'autosaveDirHandle';
const PREFS_KEY = 'prefs';

export type PanePosition = 'top' | 'bottom' | 'left' | 'right';
export interface PanePositions { video: PanePosition; timeline: PanePosition; feed: PanePosition; }
export const defaultPanePositions = (): PanePositions => ({ video: 'top', timeline: 'bottom', feed: 'right' });
export type AppLang = 'fr' | 'en';
export interface CompareFilterPrefs {
  showKpis: boolean;
  showOps: boolean;
  showYamazumi: boolean;
  showVsm: boolean;
  showSpaghetti: boolean;
  showPdca: boolean;
  onlyChangedOps: boolean;
  includeOffCycle: boolean;
  showMachine: boolean;
  excludedCategories: string[];
  excludedOperatorIds: string[];
  excludedStationIds: string[];
}
export const defaultCompareFilters = (): CompareFilterPrefs => ({
  showKpis: true,
  showOps: true,
  showYamazumi: true,
  showVsm: true,
  showSpaghetti: true,
  showPdca: true,
  onlyChangedOps: false,
  includeOffCycle: true,
  showMachine: true,
  excludedCategories: [],
  excludedOperatorIds: [],
  excludedStationIds: [],
});
export interface Prefs {
  theme: 'light' | 'dark';
  sidebarCollapsed: boolean;
  layout: 'split_v' | 'split_h' | 'cinema';
  panePositions?: PanePositions;
  unit: 'sec' | 'cmin' | 'mmss';
  autoBackupMin?: number;
  lang?: AppLang;
  welcomeDismissed?: boolean;
  brightnessPct?: number;
  density?: 'compact' | 'standard';
  fontScalePct?: number;
  colorblindPalette?: boolean;
  reducedMotion?: boolean;
  timeDecimals?: 0 | 1 | 2;
  videoSeekStepSec?: 1 | 2 | 5;
  defaultVideoRate?: 0.5 | 1 | 1.5 | 2;
  confirmBeforeDelete?: boolean;
  sopBlurPixelSize?: 10 | 14 | 20;
  liveAudioBeep?: boolean;
  autoCollapseSidebarInCapture?: boolean;
  defaultPlantName?: string;
  defaultAuthorName?: string;
  printFormat?: 'a3' | 'a4';
  pngExportScale?: 1 | 2 | 3;
  csvDelimiter?: ';' | ',';
  compareFilters?: CompareFilterPrefs;
  guidedMode?: boolean;
}
export const defaultPrefs = (): Prefs => ({
  theme: 'light',
  sidebarCollapsed: false,
  layout: 'split_v',
  panePositions: defaultPanePositions(),
  unit: 'sec',
  autoBackupMin: 0,
  lang: typeof navigator !== 'undefined' && /^fr\b/i.test(navigator.language ?? '') ? 'fr' : 'en',
  welcomeDismissed: false,
  guidedMode: true,
  brightnessPct: 100,
  density: 'standard',
  fontScalePct: 100,
  colorblindPalette: false,
  reducedMotion: false,
  timeDecimals: 1,
  videoSeekStepSec: 2,
  defaultVideoRate: 1,
  confirmBeforeDelete: true,
  sopBlurPixelSize: 14,
  liveAudioBeep: false,
  autoCollapseSidebarInCapture: false,
  defaultPlantName: '',
  defaultAuthorName: '',
  printFormat: 'a3',
  pngExportScale: 2,
  csvDelimiter: ';',
  compareFilters: defaultCompareFilters(),
});

export class ProjectStore {
  constructor(public kv: KV) {}
  async saveProject(p: Project) { await this.kv.set(PROJECT_PREFIX + p.id, JSON.parse(JSON.stringify(p))); }
  async loadProject(id: string): Promise<Project | null> {
    const raw = await this.kv.get(PROJECT_PREFIX + id);
    if (!raw) return null;
    return parseProjectJson(JSON.stringify(raw)).project;
  }
  async listProjects(): Promise<{ id: string; name: string; updatedAt: number }[]> {
    const out: { id: string; name: string; updatedAt: number }[] = [];
    for (const k of await this.kv.keys()) {
      if (!k.startsWith(PROJECT_PREFIX)) continue;
      const p = await this.loadProject(k.slice(PROJECT_PREFIX.length));
      if (p) out.push({ id: p.id, name: p.name, updatedAt: p.updatedAt });
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async deleteProject(id: string) { await this.kv.del(PROJECT_PREFIX + id); }
  async getActiveId() { return this.kv.get<string>(ACTIVE_KEY); }
  async setActiveId(id: string) { await this.kv.set(ACTIVE_KEY, id); }
  async getPrefs(): Promise<Prefs> { return { ...defaultPrefs(), ...((await this.kv.get<Partial<Prefs>>(PREFS_KEY)) ?? {}) }; }
  async setPrefs(p: Prefs) { await this.kv.set(PREFS_KEY, p); }
  async getDirHandle() { return this.kv.get<FileSystemDirectoryHandle>(DIR_KEY); }
  async setDirHandle(h: FileSystemDirectoryHandle | undefined) { if (h) await this.kv.set(DIR_KEY, h); else await this.kv.del(DIR_KEY); }
}

export const projectFileName = (p: Pick<Project, 'name'>) => `${safeFileName(p.name)}.ticktakt.json`;
export const serializeProject = (p: Project) => JSON.stringify(p, null, 2);
export const importProjectText = (text: string) => parseProjectJson(text);

export function downloadProjectJson(p: Project) {
  const url = URL.createObjectURL(new Blob([serializeProject(p)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = projectFileName(p);
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const BRAVE_FSA_FLAG_URL = 'brave://flags/#file-system-access-api';
export const supportsFolderAutosave = () => typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
export const isBraveBrowser = () => typeof navigator !== 'undefined' && Boolean((navigator as unknown as { brave?: unknown }).brave);
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const s = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!s?.persist) return false;
    return await s.persist();
  } catch { return false; }
}

export type AutosaveStatus = 'unsupported' | 'no_folder' | 'needs_permission' | 'saving' | 'saved' | 'error';

type PermHandle = FileSystemDirectoryHandle & {
  queryPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: 'readwrite' }) => Promise<PermissionState>;
};

/** Debounced writer of `<slug>.ticktakt.json` into a user-picked folder (reads legacy `.timestudy.json` transparently). */
export class FolderAutosaver {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: Project | undefined;
  private writing: Promise<void> = Promise.resolve();
  status: AutosaveStatus = 'no_folder';
  folderName = '';
  lastSavedAt = 0;
  lastError = '';
  handle?: FileSystemDirectoryHandle;
  constructor(private store: ProjectStore, private onChange: () => void = () => {}, private debounceMs = 800) {
    if (!supportsFolderAutosave()) this.status = 'unsupported';
  }
  private set(s: AutosaveStatus) { this.status = s; this.onChange(); }

  async restore() {
    if (this.status === 'unsupported') return;
    try {
      const h = await this.store.getDirHandle();
      if (!h) return this.set('no_folder');
      this.handle = h; this.folderName = h.name;
      const perm = await (h as PermHandle).queryPermission?.({ mode: 'readwrite' });
      this.set(perm === 'granted' ? 'saved' : 'needs_permission');
    } catch { this.set('no_folder'); }
  }
  async chooseFolder(picker?: () => Promise<FileSystemDirectoryHandle>) {
    try {
      const pick = picker ?? (() => (window as unknown as { showDirectoryPicker: (o: object) => Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: 'readwrite', id: 'ticktakt' }));
      const h = await pick();
      this.handle = h; this.folderName = h.name;
      await this.store.setDirHandle(h);
      this.set('saved');
      return true;
    } catch (e) {
      if ((e as DOMException)?.name !== 'AbortError') { this.lastError = String(e); this.set('error'); }
      return false;
    }
  }
  async reconnect() {
    if (!this.handle) return false;
    try {
      const perm = await (this.handle as PermHandle).requestPermission?.({ mode: 'readwrite' });
      if (perm === 'granted') { this.set('saved'); if (this.pending) this.schedule(this.pending); return true; }
    } catch { /* ignore */ }
    this.set('needs_permission');
    return false;
  }
  async forget() { this.handle = undefined; this.folderName = ''; await this.store.setDirHandle(undefined); this.set('no_folder'); }

  schedule(p: Project) {
    this.pending = p;
    if (!this.handle || this.status === 'unsupported') return;
    if (this.status === 'needs_permission') return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush(); }, this.debounceMs);
  }
  /** Write immediately the latest pending project. */
  flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    const p = this.pending;
    if (!p || !this.handle) return this.writing;
    this.pending = undefined;
    this.writing = this.writing.then(async () => {
      this.set('saving');
      try {
        const fh = await this.handle!.getFileHandle(projectFileName(p), { create: true });
        const w = await fh.createWritable();
        await w.write(serializeProject(p)); await w.close();
        this.lastSavedAt = Date.now(); this.lastError = ''; this.set('saved');
      } catch (e) {
        const name = (e as DOMException)?.name;
        this.lastError = String(e);
        this.set(name === 'NotAllowedError' || name === 'SecurityError' ? 'needs_permission' : 'error');
      }
    });
    return this.writing;
  }
}

export const supportsOpfs = () =>
  typeof navigator !== 'undefined' &&
  typeof navigator.storage?.getDirectory === 'function';

export interface OpfsSnapshotInfo {
  name: string;
  size: number;
  lastModified: number;
}

const OPFS_DIR = 'ticktakt-autosave';
const OPFS_MAX_SNAPSHOTS = 5;

/**
 * Private-folder autosaver backed by the Origin Private File System (OPFS).
 * Works 100% client-side in Firefox 111+, Safari 15.2+, Chrome & Edge where
 * `window.showDirectoryPicker` is unavailable or blocked.
 */
export class OpfsAutosaver {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: Project | undefined;
  private writing: Promise<void> = Promise.resolve();
  active = false;
  lastSavedAt = 0;
  lastError = '';
  snapshots: OpfsSnapshotInfo[] = [];

  constructor(private onChange: () => void = () => {}, private debounceMs = 1200) {
    this.active = supportsOpfs();
  }

  private async getDir(): Promise<FileSystemDirectoryHandle | null> {
    if (!supportsOpfs()) return null;
    try {
      const root = await navigator.storage.getDirectory();
      return await root.getDirectoryHandle(OPFS_DIR, { create: true });
    } catch {
      return null;
    }
  }

  async refreshSnapshots(): Promise<OpfsSnapshotInfo[]> {
    const dir = await this.getDir();
    if (!dir) { this.snapshots = []; return []; }
    const list: OpfsSnapshotInfo[] = [];
    try {
      const iter = (dir as unknown as { values?: () => AsyncIterable<FileSystemHandle> }).values?.();
      if (iter) {
        for await (const entry of iter) {
          if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue;
          const f = await (entry as FileSystemFileHandle).getFile();
          list.push({ name: entry.name, size: f.size, lastModified: f.lastModified });
        }
      }
      list.sort((a, b) => b.lastModified - a.lastModified);
      this.snapshots = list;
    } catch {
      this.snapshots = [];
    }
    this.onChange();
    return this.snapshots;
  }

  schedule(p: Project) {
    if (!this.active) return;
    this.pending = p;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush(); }, this.debounceMs);
  }

  flush(): Promise<void> {
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    const p = this.pending;
    if (!p || !this.active) return this.writing;
    this.pending = undefined;
    this.writing = this.writing.then(async () => {
      const dir = await this.getDir();
      if (!dir) return;
      try {
        const json = serializeProject(p);
        const latestName = projectFileName(p);
        const fh = await dir.getFileHandle(latestName, { create: true });
        if (typeof fh.createWritable === 'function') {
          const w = await fh.createWritable();
          await w.write(json);
          await w.close();
        } else {
          return;
        }
        // Keep up to OPFS_MAX_SNAPSHOTS rolling snapshots spaced by >= 60s
        const now = Date.now();
        const newestSnap = this.snapshots.find(s => s.name.startsWith('snap-'));
        if (!newestSnap || now - newestSnap.lastModified >= 60_000) {
          const stamp = new Date(now).toISOString().replace(/[:.]/g, '-').slice(0, 19);
          const snapName = `snap-${stamp}-${safeFileName(p.name)}.json`;
          const sh = await dir.getFileHandle(snapName, { create: true });
          const sw = await sh.createWritable();
          await sw.write(json);
          await sw.close();
          await this.refreshSnapshots();
          const snaps = this.snapshots.filter(s => s.name.startsWith('snap-'));
          for (const old of snaps.slice(OPFS_MAX_SNAPSHOTS)) {
            await dir.removeEntry(old.name).catch(() => {});
          }
        }
        this.lastSavedAt = now;
        this.lastError = '';
        await this.refreshSnapshots();
      } catch (e) {
        this.lastError = String(e);
        this.onChange();
      }
    });
    return this.writing;
  }

  async readSnapshot(name: string): Promise<string | null> {
    const dir = await this.getDir();
    if (!dir) return null;
    try {
      const fh = await dir.getFileHandle(name);
      return await (await fh.getFile()).text();
    } catch {
      return null;
    }
  }

  async downloadSnapshot(name: string): Promise<boolean> {
    const txt = await this.readSnapshot(name);
    if (!txt) return false;
    const url = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  }
}

