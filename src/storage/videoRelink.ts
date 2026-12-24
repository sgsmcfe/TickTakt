import type { VideoAsset } from '../types/domain';
import type { KV } from './persistence';

export const VIDEO_DIR_KEY = 'videoRootDirHandle';
const VIDEO_HANDLE_PREFIX = 'videoHandle:';
const VIDEO_PATH_HANDLE_PREFIX = 'videoPathHandle:';
const VIDEO_NAME_HANDLE_PREFIX = 'videoNameHandle:';

const IGNORED_DIRS = new Set(['.git', 'node_modules', '.DS_Store', '__MACOSX', '$RECYCLE.BIN', 'System Volume Information']);
const VIDEO_EXT_RE = /\.(mp4|m4v|mov|webm|mkv|avi|ogv|ogg|mpg|mpeg|wmv|3gp)$/i;

type ReadPermHandle = FileSystemHandle & {
  queryPermission?: (d: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: 'read' | 'readwrite' }) => Promise<PermissionState>;
};

type IterableDirHandle = FileSystemDirectoryHandle & {
  values?: () => AsyncIterable<FileSystemHandle>;
  resolve?: (possibleDescendant: FileSystemHandle) => Promise<string[] | null>;
};

export type VideoFolderStatus = 'unsupported' | 'no_folder' | 'needs_permission' | 'ready';

export interface AutoRelinkMatch {
  videoId: string;
  file: File;
  sourcePath?: string;
  fileSize?: number;
  handle?: FileSystemFileHandle;
}

export interface AutoRelinkResult {
  matched: AutoRelinkMatch[];
  needsPermissionCount: number;
}

export interface ScannedVideoEntry {
  relativePath: string;
  fileName: string;
  handle: FileSystemFileHandle;
}

export const supportsFilePicker = () =>
  typeof window !== 'undefined' &&
  typeof (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker === 'function';

export const supportsVideoFolderPicker = () =>
  typeof window !== 'undefined' &&
  typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

/** Normalize a local or relative video path to clean forward-slash form. */
export function normalizeVideoPath(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/^\.\//, '')
    .replace(/\/$/, '');
}

/** Extract clean path segments, stripping Windows drive letters (e.g. "C:") and empty segments. */
export function extractPathSegments(raw: string | undefined | null): string[] {
  const norm = normalizeVideoPath(raw);
  if (!norm) return [];
  const parts = norm.split('/').filter(Boolean);
  if (parts.length > 0 && /^[a-zA-Z]:$/.test(parts[0]!)) {
    parts.shift();
  }
  return parts.filter(p => p !== '.' && p !== '..');
}

/**
 * Score how well a candidate relative path / filename matches a target VideoAsset.
 * Higher score = stronger match (0 = no match).
 */
export function scorePathMatch(
  candidateRelPath: string,
  candidateFileName: string,
  target: Pick<VideoAsset, 'fileName' | 'sourcePath' | 'fileSize'>,
  candidateSize?: number,
): number {
  const candPath = normalizeVideoPath(candidateRelPath).toLowerCase();
  const candName = (candidateFileName || candPath.split('/').pop() || '').trim().toLowerCase();
  const targetPath = normalizeVideoPath(target.sourcePath).toLowerCase();
  const targetName = (target.fileName || targetPath.split('/').pop() || '').trim().toLowerCase();

  if (!candName) return 0;

  let score = 0;

  // 1. Exact normalized sourcePath match
  if (targetPath && candPath && candPath === targetPath) {
    score = 100;
  } else if (targetPath && candPath) {
    // 2. Trailing path segments suffix match (works even when targetPath is an absolute OS path
    //    like "C:/Shopfloor/LineA/videos/take1.mp4" and candidate is "videos/take1.mp4")
    const targetSegs = extractPathSegments(targetPath).map(s => s.toLowerCase());
    const candSegs = extractPathSegments(candPath).map(s => s.toLowerCase());
    let matchedTail = 0;
    while (
      matchedTail < targetSegs.length &&
      matchedTail < candSegs.length &&
      targetSegs[targetSegs.length - 1 - matchedTail] === candSegs[candSegs.length - 1 - matchedTail]
    ) {
      matchedTail += 1;
    }
    if (matchedTail >= 2) {
      score = 50 + Math.min(40, matchedTail * 10);
    } else if (matchedTail === 1 && targetSegs[targetSegs.length - 1] === candName) {
      score = 25;
    }
  }

  // 3. Fallback to exact filename match (case-insensitive)
  if (score === 0 && targetName && candName === targetName) {
    score = 20;
  }

  if (score === 0) return 0;

  // Disambiguate using fileSize when both are known
  if (target.fileSize && candidateSize && candidateSize > 0) {
    if (target.fileSize === candidateSize) score += 15;
    else score = Math.max(1, score - 5);
  }

  return score;
}

/** Match a flat list of browser Files (e.g. from <input multiple> or <input webkitdirectory>) to unlinked videos. */
export function matchFilesToVideos(
  files: File[],
  videos: VideoAsset[],
): Array<{ videoId: string; file: File; sourcePath: string; fileSize: number }> {
  const candidates = files.map(file => {
    const rel = normalizeVideoPath((file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name);
    return { file, rel, name: file.name, size: file.size };
  });
  const out: Array<{ videoId: string; file: File; sourcePath: string; fileSize: number }> = [];
  for (const v of videos) {
    let best: (typeof candidates)[number] | undefined;
    let bestScore = 0;
    for (const c of candidates) {
      const s = scorePathMatch(c.rel, c.name, v, c.size);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    if (best && bestScore > 0) {
      out.push({
        videoId: v.id,
        file: best.file,
        sourcePath: best.rel || v.sourcePath || best.name,
        fileSize: best.size,
      });
    }
  }
  return out;
}

async function queryReadPermission(handle: FileSystemHandle): Promise<PermissionState> {
  try {
    const h = handle as ReadPermHandle;
    if (typeof h.queryPermission === 'function') {
      return await h.queryPermission({ mode: 'read' });
    }
    return 'granted';
  } catch {
    return 'denied';
  }
}

async function requestReadPermission(handle: FileSystemHandle): Promise<PermissionState> {
  try {
    const h = handle as ReadPermHandle;
    if (typeof h.requestPermission === 'function') {
      return await h.requestPermission({ mode: 'read' });
    }
    return 'granted';
  } catch {
    return 'denied';
  }
}

/** Attempt to traverse exact relative path segments inside a directory handle. */
export async function resolveFileInDirectoryByPath(
  dir: FileSystemDirectoryHandle,
  sourcePath: string,
): Promise<{ handle: FileSystemFileHandle; relativePath: string } | null> {
  const segs = extractPathSegments(sourcePath);
  if (!segs.length) return null;

  // Try exact full segment list first; if the first segment equals dir.name (common with webkitRelativePath),
  // also try stripping the leading root folder name.
  const variants: string[][] = [segs];
  if (segs.length > 1 && segs[0]!.toLowerCase() === dir.name.toLowerCase()) {
    variants.push(segs.slice(1));
  }

  for (const pathSegs of variants) {
    try {
      let cur: FileSystemDirectoryHandle = dir;
      for (let i = 0; i < pathSegs.length - 1; i++) {
        cur = await cur.getDirectoryHandle(pathSegs[i]!);
      }
      const fh = await cur.getFileHandle(pathSegs[pathSegs.length - 1]!);
      return { handle: fh, relativePath: pathSegs.join('/') };
    } catch {
      // Try next variant
    }
  }
  return null;
}

/** Recursively scan a directory handle for video files (bounded depth and entry count). */
export async function scanDirectoryForVideos(
  dir: FileSystemDirectoryHandle,
  maxDepth = 4,
  maxEntries = 600,
): Promise<ScannedVideoEntry[]> {
  const results: ScannedVideoEntry[] = [];
  let visited = 0;

  const walk = async (cur: FileSystemDirectoryHandle, prefix: string, depth: number) => {
    if (depth > maxDepth || visited >= maxEntries) return;
    const iter = (cur as IterableDirHandle).values?.();
    if (!iter) return;
    try {
      for await (const entry of iter) {
        if (visited >= maxEntries) break;
        visited += 1;
        if (entry.kind === 'directory') {
          if (IGNORED_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
          await walk(entry as FileSystemDirectoryHandle, prefix ? `${prefix}/${entry.name}` : entry.name, depth + 1);
        } else if (entry.kind === 'file') {
          if (VIDEO_EXT_RE.test(entry.name)) {
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            results.push({ relativePath: rel, fileName: entry.name, handle: entry as FileSystemFileHandle });
          }
        }
      }
    } catch {
      // Ignore unreadable subdirectories
    }
  };

  await walk(dir, '', 0);
  return results;
}

/**
 * Manages persisted FileSystemFileHandles and an optional dedicated Video Folder handle in IndexedDB
 * so videos automatically relink on app startup and when opening/importing a project file.
 */
export class VideoRelinkManager {
  videoDirHandle?: FileSystemDirectoryHandle;
  videoDirName = '';
  videoDirStatus: VideoFolderStatus = 'no_folder';
  pendingPermissionCount = 0;

  constructor(private kv: KV, private onChange: () => void = () => {}) {
    if (!supportsVideoFolderPicker()) this.videoDirStatus = 'unsupported';
  }

  private setDirStatus(status: VideoFolderStatus) {
    this.videoDirStatus = status;
    this.onChange();
  }

  async restore(): Promise<void> {
    if (!supportsVideoFolderPicker()) {
      this.videoDirStatus = 'unsupported';
      this.onChange();
      return;
    }
    try {
      const h = await this.kv.get<FileSystemDirectoryHandle>(VIDEO_DIR_KEY);
      if (!h) {
        this.videoDirHandle = undefined;
        this.videoDirName = '';
        this.setDirStatus('no_folder');
        return;
      }
      this.videoDirHandle = h;
      this.videoDirName = h.name;
      const perm = await queryReadPermission(h);
      this.setDirStatus(perm === 'granted' ? 'ready' : 'needs_permission');
    } catch {
      this.videoDirHandle = undefined;
      this.videoDirName = '';
      this.setDirStatus('no_folder');
    }
  }

  async chooseVideoFolder(picker?: () => Promise<FileSystemDirectoryHandle>): Promise<boolean> {
    try {
      const pick = picker ?? (() =>
        (window as unknown as { showDirectoryPicker: (o: object) => Promise<FileSystemDirectoryHandle> })
          .showDirectoryPicker({ mode: 'read', id: 'ticktakt-videos' })
      );
      const h = await pick();
      this.videoDirHandle = h;
      this.videoDirName = h.name;
      await this.kv.set(VIDEO_DIR_KEY, h);
      this.setDirStatus('ready');
      return true;
    } catch {
      return false;
    }
  }

  async reconnectVideoFolder(): Promise<boolean> {
    if (!this.videoDirHandle) return false;
    const perm = await requestReadPermission(this.videoDirHandle);
    if (perm === 'granted') {
      this.setDirStatus('ready');
      return true;
    }
    this.setDirStatus('needs_permission');
    return false;
  }

  async forgetVideoFolder(): Promise<void> {
    this.videoDirHandle = undefined;
    this.videoDirName = '';
    await this.kv.del(VIDEO_DIR_KEY);
    this.setDirStatus(supportsVideoFolderPicker() ? 'no_folder' : 'unsupported');
  }

  /**
   * Persist a FileSystemFileHandle for a video (indexed by videoId, sourcePath, and fileName)
   * and resolve its relative path inside any known directory handles if possible.
   */
  async rememberVideoHandle(
    videoId: string,
    handle: FileSystemFileHandle,
    extraDirs: FileSystemDirectoryHandle[] = [],
    existingPath?: string,
  ): Promise<string | undefined> {
    let resolvedPath = normalizeVideoPath(existingPath);
    const dirs = [this.videoDirHandle, ...extraDirs].filter((d): d is FileSystemDirectoryHandle => Boolean(d));
    for (const dir of dirs) {
      try {
        const resolveFn = (dir as IterableDirHandle).resolve;
        if (typeof resolveFn === 'function') {
          const segs = await resolveFn.call(dir, handle);
          if (segs && segs.length > 0) {
            resolvedPath = normalizeVideoPath(segs.join('/'));
            break;
          }
        }
      } catch {
        // Ignore resolve errors across roots
      }
    }

    try {
      await this.kv.set(VIDEO_HANDLE_PREFIX + videoId, handle);
      if (resolvedPath) {
        await this.kv.set(VIDEO_PATH_HANDLE_PREFIX + resolvedPath.toLowerCase(), handle);
      }
      if (handle.name) {
        await this.kv.set(VIDEO_NAME_HANDLE_PREFIX + handle.name.trim().toLowerCase(), handle);
      }
    } catch {
      // Ignore storage failures (e.g. non-clonable mock or quota)
    }
    return resolvedPath || undefined;
  }

  async forgetVideoHandle(videoId: string): Promise<void> {
    try {
      await this.kv.del(VIDEO_HANDLE_PREFIX + videoId);
    } catch {
      // Ignore
    }
  }

  private async lookupSavedHandle(video: VideoAsset): Promise<FileSystemFileHandle | undefined> {
    try {
      const byId = await this.kv.get<FileSystemFileHandle>(VIDEO_HANDLE_PREFIX + video.id);
      if (byId) return byId;
      const normPath = normalizeVideoPath(video.sourcePath).toLowerCase();
      if (normPath) {
        const byPath = await this.kv.get<FileSystemFileHandle>(VIDEO_PATH_HANDLE_PREFIX + normPath);
        if (byPath) return byPath;
      }
      const normName = video.fileName.trim().toLowerCase();
      if (normName) {
        const byName = await this.kv.get<FileSystemFileHandle>(VIDEO_NAME_HANDLE_PREFIX + normName);
        if (byName) return byName;
      }
    } catch {
      // Ignore
    }
    return undefined;
  }

  /**
   * Automatically relink unlinked videos in a project using:
   * 1) Persisted FileSystemFileHandle (by videoId -> sourcePath -> fileName)
   * 2) Exact sourcePath traversal inside persisted Video Folder and/or Project Autosave Folder
   * 3) Bounded recursive path-suffix & filename (+ fileSize) scan inside persisted folders
   *
   * When `opts.requestPermission` is false (startup / file open), never prompts the user —
   * instead counts handles/folders needing permission in `pendingPermissionCount` so the UI
   * can offer a 1-click "Auto-relink" button.
   */
  async autoRelinkProject(
    videos: VideoAsset[],
    existingUrls: Record<string, string>,
    extraDirs: FileSystemDirectoryHandle[] = [],
    opts: { requestPermission?: boolean } = {},
  ): Promise<AutoRelinkResult> {
    const targets = videos.filter(v => !v.isLiveStopwatch && !v.isSyntheticDemo && !existingUrls[v.id]);
    if (targets.length === 0) {
      if (this.pendingPermissionCount !== 0) {
        this.pendingPermissionCount = 0;
        this.onChange();
      }
      return { matched: [], needsPermissionCount: 0 };
    }

    const request = opts.requestPermission === true;
    const matched: AutoRelinkMatch[] = [];
    const matchedIds = new Set<string>();
    const pendingIds = new Set<string>();

    // Prepare candidate directories (deduplicated by reference)
    const rawDirs = [this.videoDirHandle, ...extraDirs].filter((d): d is FileSystemDirectoryHandle => Boolean(d));
    const grantedDirs: FileSystemDirectoryHandle[] = [];
    let hasPromptDir = false;

    for (const dir of rawDirs) {
      let perm = await queryReadPermission(dir);
      if (perm === 'prompt' && request) {
        perm = await requestReadPermission(dir);
        if (dir === this.videoDirHandle) {
          this.videoDirStatus = perm === 'granted' ? 'ready' : 'needs_permission';
        }
      }
      if (perm === 'granted') grantedDirs.push(dir);
      else if (perm === 'prompt') hasPromptDir = true;
    }

    // Pass 1: Persisted direct FileSystemFileHandle per video / path / filename
    for (const video of targets) {
      const fh = await this.lookupSavedHandle(video);
      if (!fh) continue;
      let perm = await queryReadPermission(fh);
      if (perm === 'prompt' && request) {
        perm = await requestReadPermission(fh);
      }
      if (perm === 'granted') {
        try {
          const file = await fh.getFile();
          const resolvedPath = await this.rememberVideoHandle(video.id, fh, extraDirs, video.sourcePath);
          matched.push({
            videoId: video.id,
            file,
            sourcePath: resolvedPath ?? video.sourcePath ?? file.name,
            fileSize: file.size,
            handle: fh,
          });
          matchedIds.add(video.id);
        } catch {
          // File moved or deleted — fall through to folder search
        }
      } else if (perm === 'prompt') {
        pendingIds.add(video.id);
      }
    }

    // Pass 2: Exact path traversal in granted directories
    const remainingAfterPass1 = targets.filter(v => !matchedIds.has(v.id));
    if (remainingAfterPass1.length > 0 && grantedDirs.length > 0) {
      for (const video of remainingAfterPass1) {
        const pathCandidate = video.sourcePath || video.fileName;
        if (!pathCandidate) continue;
        for (const dir of grantedDirs) {
          const found = await resolveFileInDirectoryByPath(dir, pathCandidate);
          if (!found) continue;
          try {
            const file = await found.handle.getFile();
            await this.rememberVideoHandle(video.id, found.handle, extraDirs, found.relativePath);
            matched.push({
              videoId: video.id,
              file,
              sourcePath: found.relativePath,
              fileSize: file.size,
              handle: found.handle,
            });
            matchedIds.add(video.id);
            pendingIds.delete(video.id);
            break;
          } catch {
            // Try next directory
          }
        }
      }
    }

    // Pass 3: Bounded recursive scan in granted directories for remaining unlinked videos
    const remainingAfterPass2 = targets.filter(v => !matchedIds.has(v.id));
    if (remainingAfterPass2.length > 0 && grantedDirs.length > 0) {
      const scannedEntries: ScannedVideoEntry[] = [];
      for (const dir of grantedDirs) {
        const entries = await scanDirectoryForVideos(dir);
        scannedEntries.push(...entries);
      }
      if (scannedEntries.length > 0) {
        for (const video of remainingAfterPass2) {
          let bestEntry: ScannedVideoEntry | undefined;
          let bestScore = 0;
          let bestFile: File | undefined;
          for (const entry of scannedEntries) {
            const prelimScore = scorePathMatch(entry.relativePath, entry.fileName, video);
            if (prelimScore <= 0) continue;
            try {
              const f = await entry.handle.getFile();
              const fullScore = scorePathMatch(entry.relativePath, entry.fileName, video, f.size);
              if (fullScore > bestScore) {
                bestScore = fullScore;
                bestEntry = entry;
                bestFile = f;
              }
            } catch {
              // Skip unreadable file
            }
          }
          if (bestEntry && bestFile && bestScore > 0) {
            await this.rememberVideoHandle(video.id, bestEntry.handle, extraDirs, bestEntry.relativePath);
            matched.push({
              videoId: video.id,
              file: bestFile,
              sourcePath: bestEntry.relativePath,
              fileSize: bestFile.size,
              handle: bestEntry.handle,
            });
            matchedIds.add(video.id);
            pendingIds.delete(video.id);
          }
        }
      }
    }

    // If any persisted folder still needs permission, all remaining unlinked videos may be inside it
    if (hasPromptDir) {
      for (const v of targets) {
        if (!matchedIds.has(v.id)) pendingIds.add(v.id);
      }
    }

    this.pendingPermissionCount = pendingIds.size;
    this.onChange();
    return { matched, needsPermissionCount: pendingIds.size };
  }
}
