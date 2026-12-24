// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  VideoRelinkManager,
  extractPathSegments,
  matchFilesToVideos,
  normalizeVideoPath,
  resolveFileInDirectoryByPath,
  scorePathMatch,
  VIDEO_DIR_KEY,
} from '../videoRelink';
import { MemoryKV, ProjectStore, serializeProject } from '../persistence';
import { StudyStore } from '../../state/StudyStore';
import { emptyProject } from '../../data/defaults';
import { parseProjectJson } from '../../engine/sanitizer';
import type { VideoAsset } from '../../types/domain';

interface MockNode {
  kind: 'file' | 'directory';
  name: string;
  file?: File;
  children?: Map<string, MockNode>;
  permission?: PermissionState;
}

function makeMockFile(name: string, content = 'mp4-bytes', relPath?: string): File {
  const f = new File([content], name, { type: 'video/mp4' });
  if (relPath) {
    Object.defineProperty(f, 'webkitRelativePath', { value: relPath, configurable: true });
  }
  return f;
}

function makeMockFileHandle(
  file: File,
  initialPerm: PermissionState = 'granted',
  grantOnRequest = true,
): FileSystemFileHandle {
  let perm: PermissionState = initialPerm;
  return {
    kind: 'file',
    name: file.name,
    getFile: async () => file,
    queryPermission: async () => perm,
    requestPermission: async () => {
      if (grantOnRequest) perm = 'granted';
      return perm;
    },
  } as unknown as FileSystemFileHandle;
}

function makeMockDirHandle(
  name: string,
  tree: Record<string, File | Record<string, unknown>>,
  initialPerm: PermissionState = 'granted',
  grantOnRequest = true,
): FileSystemDirectoryHandle {
  let perm: PermissionState = initialPerm;

  const buildDir = (dirName: string, obj: Record<string, unknown>, isRoot: boolean): FileSystemDirectoryHandle => {
    const entries = new Map<string, FileSystemHandle>();
    for (const [k, v] of Object.entries(obj)) {
      if (v instanceof File) {
        entries.set(k, makeMockFileHandle(v, 'granted', true));
      } else if (v && typeof v === 'object') {
        entries.set(k, buildDir(k, v as Record<string, unknown>, false));
      }
    }
    return {
      kind: 'directory',
      name: dirName,
      getDirectoryHandle: async (sub: string) => {
        const hit = entries.get(sub);
        if (!hit || hit.kind !== 'directory') throw new DOMException('NotFound', 'NotFoundError');
        return hit as FileSystemDirectoryHandle;
      },
      getFileHandle: async (fname: string) => {
        const hit = entries.get(fname);
        if (!hit || hit.kind !== 'file') throw new DOMException('NotFound', 'NotFoundError');
        return hit as FileSystemFileHandle;
      },
      values: async function* () {
        for (const h of entries.values()) yield h;
      },
      queryPermission: async () => (isRoot ? perm : 'granted'),
      requestPermission: async () => {
        if (isRoot && grantOnRequest) perm = 'granted';
        return isRoot ? perm : 'granted';
      },
    } as unknown as FileSystemDirectoryHandle;
  };

  return buildDir(name, tree, true);
}

describe('videoRelink path utilities & sanitizer', () => {
  it('normalizes Windows and POSIX paths and extracts clean segments', () => {
    expect(normalizeVideoPath('.\\videos\\\\LineA\\cycle1.mp4')).toBe('videos/LineA/cycle1.mp4');
    expect(extractPathSegments('C:\\Shopfloor\\LineA\\cycle1.mp4')).toEqual(['Shopfloor', 'LineA', 'cycle1.mp4']);
    expect(extractPathSegments('./videos/take1.mp4')).toEqual(['videos', 'take1.mp4']);
  });

  it('scores exact path > trailing path suffix > filename and disambiguates by fileSize', () => {
    const target: VideoAsset = {
      id: 'v1',
      name: 'Cycle 1',
      durationSec: 45,
      fileName: 'cycle1.mp4',
      sourcePath: 'C:/Shopfloor/LineA/videos/cycle1.mp4',
      fileSize: 1000,
      isSyntheticDemo: false,
    };
    const exact = scorePathMatch('C:/Shopfloor/LineA/videos/cycle1.mp4', 'cycle1.mp4', target, 1000);
    const suffix = scorePathMatch('videos/cycle1.mp4', 'cycle1.mp4', target, 1000);
    const nameOnlySameSize = scorePathMatch('other/cycle1.mp4', 'cycle1.mp4', target, 1000);
    const nameOnlyDiffSize = scorePathMatch('other/cycle1.mp4', 'cycle1.mp4', target, 2000);
    const mismatch = scorePathMatch('videos/cycle2.mp4', 'cycle2.mp4', target, 1000);

    expect(exact).toBeGreaterThan(suffix);
    expect(suffix).toBeGreaterThan(nameOnlySameSize);
    expect(nameOnlySameSize).toBeGreaterThan(nameOnlyDiffSize);
    expect(mismatch).toBe(0);
  });

  it('matches browser Files using webkitRelativePath to disambiguate duplicate filenames', () => {
    const vA: VideoAsset = { id: 'vA', name: 'A', durationSec: 10, fileName: 'take.mp4', sourcePath: 'LineA/take.mp4', isSyntheticDemo: false };
    const vB: VideoAsset = { id: 'vB', name: 'B', durationSec: 10, fileName: 'take.mp4', sourcePath: 'LineB/take.mp4', isSyntheticDemo: false };
    const fA = makeMockFile('take.mp4', 'aaaa', 'Project/LineA/take.mp4');
    const fB = makeMockFile('take.mp4', 'bbbb', 'Project/LineB/take.mp4');

    const matches = matchFilesToVideos([fA, fB], [vA, vB]);
    expect(matches.find(m => m.videoId === 'vA')?.file).toBe(fA);
    expect(matches.find(m => m.videoId === 'vB')?.file).toBe(fB);
  });

  it('sanitizes sourcePath and fileSize idempotently on VideoAsset', () => {
    const p = emptyProject('Path Test');
    p.videos.push({
      id: 'v1',
      name: 'Take 1',
      durationSec: 30,
      fileName: 'take1.mp4',
      sourcePath: '.\\LineA\\videos\\take1.mp4',
      fileSize: 12345.6,
      isSyntheticDemo: false,
    });
    const parsed = parseProjectJson(serializeProject(p));
    expect(parsed.project).not.toBeNull();
    expect(parsed.project!.videos[0]!.sourcePath).toBe('LineA/videos/take1.mp4');
    expect(parsed.project!.videos[0]!.fileSize).toBe(12346);
  });
});

describe('VideoRelinkManager & StudyStore auto-relink lifecycle', () => {
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  let seq = 0;

  beforeEach(() => {
    seq = 0;
    URL.createObjectURL = () => `blob:mock-${++seq}`;
    URL.revokeObjectURL = () => {};
  });

  afterEach(() => {
    URL.createObjectURL = origCreate;
    URL.revokeObjectURL = origRevoke;
  });

  it('resolves exact relative path inside a directory handle (including leading root folder name)', async () => {
    const f = makeMockFile('cycle1.mp4', 'video-data');
    const dir = makeMockDirHandle('Shopfloor', { videos: { LineA: { 'cycle1.mp4': f } } });

    const hit1 = await resolveFileInDirectoryByPath(dir, 'videos/LineA/cycle1.mp4');
    expect(hit1?.relativePath).toBe('videos/LineA/cycle1.mp4');
    expect(await hit1?.handle.getFile()).toBe(f);

    const hit2 = await resolveFileInDirectoryByPath(dir, 'Shopfloor/videos/LineA/cycle1.mp4');
    expect(hit2?.relativePath).toBe('videos/LineA/cycle1.mp4');
  });

  it('auto-relinks via saved folder on StudyStore.init() (startup) and StudyStore.importText() (file open)', async () => {
    const kv = new MemoryKV();
    const f1 = makeMockFile('cycle1.mp4', 'data-1');
    const f2 = makeMockFile('cycle2.mp4', 'data-2');
    const videoDir = makeMockDirHandle('FactoryVideos', {
      LineA: { 'cycle1.mp4': f1 },
      SubFolder: { Nested: { 'cycle2.mp4': f2 } },
    });
    await kv.set(VIDEO_DIR_KEY, videoDir);

    // Prepare a persisted project with an unlinked video referencing its path
    const ps = new ProjectStore(kv);
    const startupProj = emptyProject('Startup Study');
    startupProj.videos.push({
      id: 'vid-start',
      name: 'Cycle 1',
      durationSec: 25,
      fileName: 'cycle1.mp4',
      sourcePath: 'LineA/cycle1.mp4',
      isSyntheticDemo: false,
    });
    await ps.saveProject(startupProj);
    await ps.setActiveId(startupProj.id);

    // 1. Software startup -> init() automatically relinks vid-start via sourcePath!
    const store = new StudyStore(ps);
    await store.videoRelinker.chooseVideoFolder(async () => videoDir);
    await store.init();
    expect(store.getSnapshot().ui.videoUrls['vid-start']).toMatch(/^blob:mock-/);
    expect(store.getSnapshot().ui.videoRelink.lastAutoRelinkedCount).toBe(1);

    // 2. Opening a .ticktakt.json file -> importText() automatically relinks vid-import via recursive path scan!
    const importedProj = emptyProject('Opened File Study');
    importedProj.videos.push({
      id: 'vid-import',
      name: 'Cycle 2',
      durationSec: 40,
      fileName: 'cycle2.mp4',
      sourcePath: 'C:/OldPC/Nested/cycle2.mp4',
      isSyntheticDemo: false,
    });
    const ok = await store.importText(serializeProject(importedProj));
    expect(ok).toBe(true);
    expect(store.getSnapshot().ui.videoUrls['vid-import']).toMatch(/^blob:mock-/);
    // Resolved relative path is updated on the video asset
    expect(store.getSnapshot().project.videos.find(v => v.id === 'vid-import')?.sourcePath).toBe('SubFolder/Nested/cycle2.mp4');
  });

  it('tracks pendingPermissionCount on silent startup and auto-relinks on 1-click requestPermission', async () => {
    const kv = new MemoryKV();
    const f = makeMockFile('take.mp4', 'video-bytes');
    const promptDir = makeMockDirHandle('Videos', { 'take.mp4': f }, 'prompt', true);
    const mgr = new VideoRelinkManager(kv);
    mgr.videoDirHandle = promptDir;
    mgr.videoDirName = 'Videos';
    mgr.videoDirStatus = 'needs_permission';

    const videos: VideoAsset[] = [
      { id: 'v1', name: 'Take', durationSec: 12, fileName: 'take.mp4', sourcePath: 'take.mp4', isSyntheticDemo: false },
    ];

    // Silent startup: does NOT prompt, reports 1 video ready to auto-relink
    const silentRes = await mgr.autoRelinkProject(videos, {}, [], { requestPermission: false });
    expect(silentRes.matched.length).toBe(0);
    expect(silentRes.needsPermissionCount).toBe(1);

    // 1-click Auto-relink: requests permission and relinks immediately
    const grantedRes = await mgr.autoRelinkProject(videos, {}, [], { requestPermission: true });
    expect(grantedRes.matched.length).toBe(1);
    expect(grantedRes.matched[0]!.videoId).toBe('v1');
    expect(grantedRes.matched[0]!.file).toBe(f);
    expect(grantedRes.needsPermissionCount).toBe(0);
  });

  it('auto-relinks via persisted FileSystemFileHandle matched by path even across different video IDs', async () => {
    const kv = new MemoryKV();
    const f = makeMockFile('assembly.mp4', 'bytes');
    const fh = makeMockFileHandle(f, 'granted');
    const mgr = new VideoRelinkManager(kv);

    await mgr.rememberVideoHandle('old-vid-id', fh, [], 'Line1/assembly.mp4');

    const newStudyVideo: VideoAsset = {
      id: 'new-vid-id',
      name: 'Assembly',
      durationSec: 20,
      fileName: 'assembly.mp4',
      sourcePath: 'Line1/assembly.mp4',
      isSyntheticDemo: false,
    };
    const res = await mgr.autoRelinkProject([newStudyVideo], {}, [], { requestPermission: false });
    expect(res.matched.length).toBe(1);
    expect(res.matched[0]!.videoId).toBe('new-vid-id');
    expect(res.matched[0]!.file).toBe(f);
  });
});
