// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { buildStudyWorkbook, workbookToBuffer, SHEET_NAMES, safeFileName } from '../excelExport';
import { buildDemoAeroDrive, buildDemoProject, buildDemoProjectB } from '../../data/demoProject';
import { emptyProject } from '../../data/defaults';
import { MemoryKV, ProjectStore, FolderAutosaver, migrateLegacyKV, projectFileName, serializeProject, importProjectText } from '../../storage/persistence';
import { StudyStore, parseStartupDeepLink } from '../../state/StudyStore';
import { analyze } from '../../engine/statistics';
import { computePert } from '../../engine/pert';
import { computeVsm } from '../../engine/vsm';
import { computeSmed } from '../../engine/smed';
import { evaluatePdcaPortfolio } from '../../engine/pdca';

describe('excel export', () => {
  it('produces 12 sheets that round-trip through SheetJS (demo)', () => {
    const buf = workbookToBuffer(buildStudyWorkbook(buildDemoProject()));
    const wb = XLSX.read(buf, { type: 'array' });
    expect(wb.SheetNames).toEqual([...SHEET_NAMES]);
    const raw = XLSX.utils.sheet_to_json(wb.Sheets['Raw Observations']!);
    expect(raw.length).toBeGreaterThan(100);
    const cap = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['Capacity & Shifts']!, { header: 1 });
    expect(JSON.stringify(cap)).toContain('3×8');
    expect(wb.Props?.Title).toContain('TickTakt');
    expect(wb.Props?.Keywords).toContain('Simon Guimas');
    expect(wb.Props?.Comments).toContain('PolyForm Shield');
    expect(wb.Props?.Company).toContain('sgsmcfe/TickTakt');
  });
  it('does not crash on an empty project', () => {
    const wb = XLSX.read(workbookToBuffer(buildStudyWorkbook(emptyProject('x'))), { type: 'array' });
    expect(wb.SheetNames.length).toBe(SHEET_NAMES.length);
  });
  it('sanitizes file names', () => {
    expect(safeFileName('a/b:c*?')).toBe('a_b_c');
    expect(safeFileName('   ')).toBe('study');
    expect(safeFileName('é'.repeat(200)).length).toBeLessThanOrEqual(80);
  });
});

describe('persistence', () => {
  it('saves/lists/loads/deletes projects', async () => {
    const s = new ProjectStore(new MemoryKV());
    const p = buildDemoProject();
    await s.saveProject(p); await s.setActiveId(p.id);
    expect((await s.listProjects()).map(x => x.id)).toEqual([p.id]);
    expect((await s.loadProject(p.id))!.observations.length).toBe(p.observations.length);
    expect(await s.getActiveId()).toBe(p.id);
    await s.deleteProject(p.id);
    expect(await s.loadProject(p.id)).toBeNull();
  });
  it('json import round trip and corrupted file', () => {
    const p = buildDemoProject();
    expect(importProjectText(serializeProject(p)).project!.operations.length).toBe(p.operations.length);
    expect(importProjectText('{not json').project).toBeNull();
  });
  it('prefs default merge', async () => {
    const s = new ProjectStore(new MemoryKV());
    expect((await s.getPrefs()).theme).toBe('light');
    await s.setPrefs({ ...(await s.getPrefs()), theme: 'dark' });
    expect((await s.getPrefs()).theme).toBe('dark');
  });
  it('folder autosaver writes debounced files and handles errors', async () => {
    const files = new Map<string, string>();
    let fail = false;
    const handle = {
      name: 'MyFolder',
      getFileHandle: async (n: string) => ({
        createWritable: async () => ({
          write: async (t: string) => { if (fail) throw new DOMException('no', 'NotAllowedError'); files.set(n, t); },
          close: async () => {},
        }),
      }),
    } as unknown as FileSystemDirectoryHandle;
    const a = new FolderAutosaver(new ProjectStore(new MemoryKV()), () => {}, 10);
    a.status = 'no_folder';
    await a.chooseFolder(async () => handle);
    expect(a.folderName).toBe('MyFolder');
    const p = emptyProject('My Study');
    a.schedule(p); a.schedule({ ...p, description: 'v2' });
    await new Promise(r => setTimeout(r, 60)); await a.flush();
    expect(files.size).toBe(1);
    expect(JSON.parse(files.get(projectFileName(p))!).description).toBe('v2');
    expect(a.status).toBe('saved');
    fail = true; a.schedule(p); await a.flush();
    expect(a.status).toBe('needs_permission');
  });

  it('preserves concurrent UI view changes during async StudyStore.flushSave() and exports Demo B workbook', async () => {
    const wbB = XLSX.read(workbookToBuffer(buildStudyWorkbook(buildDemoProjectB())), { type: 'array' });
    expect(wbB.SheetNames).toEqual([...SHEET_NAMES]);

    const baseKv = new MemoryKV();
    const slowKv = {
      get: async <T>(k: string) => { await new Promise(r => setTimeout(r, 15)); return baseKv.get<T>(k); },
      set: (k: string, v: unknown) => baseKv.set(k, v),
      del: (k: string) => baseKv.del(k),
      keys: () => baseKv.keys(),
    };
    const store = new StudyStore(new ProjectStore(slowKv));
    await store.init();
    const saving = store.flushSave();
    await new Promise(r => setTimeout(r, 5));
    store.setView('layout');
    await saving;
    expect(store.state.ui.view).toBe('layout');
    expect(store.state.ui.projects.map(p => p.id)).toContain('demo-edrive-800v');
    expect(store.state.ui.projects.map(p => p.id)).toContain('demo-line-a');
    expect(store.state.ui.projects.map(p => p.id)).toContain('demo-ev-pack-400v');
  });

  it('migrates legacy timestudy-db KV entries non-destructively and writes .ticktakt.json while reading legacy JSON', async () => {
    const legacyKv = new MemoryKV();
    const targetKv = new MemoryKV();
    const legacyStudy = buildDemoProject();
    await new ProjectStore(legacyKv).saveProject(legacyStudy);
    await legacyKv.set('activeProjectId', legacyStudy.id);

    const copied = await migrateLegacyKV(targetKv, legacyKv);
    expect(copied).toBeGreaterThanOrEqual(2);
    expect(await targetKv.get('activeProjectId')).toBe(legacyStudy.id);
    // Legacy store remains untouched (non-destructive)
    expect(await legacyKv.get('activeProjectId')).toBe(legacyStudy.id);
    // Idempotent second run copies 0 keys once target is populated
    expect(await migrateLegacyKV(targetKv, legacyKv)).toBe(0);

    // New filename uses .ticktakt.json while legacy serialized JSON parses cleanly
    expect(projectFileName(legacyStudy)).toMatch(/\.ticktakt\.json$/);
    const parsed = importProjectText(serializeProject(legacyStudy));
    expect(parsed.project?.id).toBe(legacyStudy.id);
  });

  it('validates Demo A (E-Drive 800V Assembly Cell) across all 16 modules, 9 PDCA sources, and 12-sheet Excel export', () => {
    const demoA = buildDemoAeroDrive({ withKaizen: true });
    const a = analyze(demoA);
    const pert = computePert(demoA, a, { respectBuffers: true });
    const vsm = computeVsm(demoA, 'takt', a, { future: true });
    const smed = computeSmed(demoA, a, { future: true });
    const portfolio = evaluatePdcaPortfolio(demoA, a);

    expect(demoA.id).toBe('demo-edrive-800v');
    expect(demoA.name).not.toMatch(/Mulhouse/i);
    expect(demoA.videos.length).toBe(3); // 2 videos + 1 Live Gemba session
    expect(demoA.operators.some(o => o.role === 'support')).toBe(true);
    expect(demoA.locations.length).toBe(5);
    expect(demoA.variants?.length).toBe(6);
    expect(demoA.kaizen.scenarios?.length).toBe(3); // Shojinka 3/5/6 ops
    expect(demoA.kaizen.layoutBlocks?.length).toBeGreaterThanOrEqual(14); // Sim relayout
    expect(demoA.operations.filter(o => o.sop?.snapshotDataUrl && o.sop?.facesBlurred).length).toBeGreaterThanOrEqual(2);
    expect(a.mudaGroups.length).toBeGreaterThanOrEqual(3);
    expect(a.unexplainedCount).toBeGreaterThanOrEqual(2);
    expect(a.ops['ed-o14']?.lrt).toBeGreaterThan(0); // Basic MOST N=0 fallback
    expect(pert.projectDurationSec).toBeGreaterThan(0);
    expect(vsm.hasBranches).toBe(true); // Converging PERT x Stations VSM contraction
    expect(smed.tasks.length).toBe(24);
    expect(smed.internalDowntimeAfterSec).toBeLessThan(smed.internalDowntimeBeforeSec * 0.5);
    const pdcaSources = new Set((demoA.kaizen.pdca ?? []).map(c => c.source));
    for (const src of ['muda', 'yamazumi', 'smed', 'vsm', 'spaghetti', 'ergo', 'pert', 'capacity', 'sop'] as const) {
      expect(pdcaSources.has(src)).toBe(true);
    }
    expect(portfolio.totalAnnualSavings).toBeGreaterThan(50000);
    expect(Number.isFinite(portfolio.paybackMonths)).toBe(true);

    const wb = XLSX.read(workbookToBuffer(buildStudyWorkbook(demoA)), { type: 'array' });
    expect(wb.SheetNames).toEqual([...SHEET_NAMES]);
  });

  it('parses and applies client-side URL deep-links (?view=&sim=&live=) safely without mutating baseline observations', async () => {
    expect(parseStartupDeepLink('')).toEqual({});
    expect(parseStartupDeepLink('?view=yamazumi&sim=1')).toEqual({ view: 'yamazumi', sim: true });
    expect(parseStartupDeepLink('?view=phase1&live=1&sim=0')).toEqual({ view: 'phase1', sim: false, live: true });
    expect(parseStartupDeepLink('?view=__proto__&sim=invalid')).toEqual({});
    expect(parseStartupDeepLink('?view=nonexistent')).toEqual({});

    const store = new StudyStore(new ProjectStore(new MemoryKV()));
    await store.init();
    const obsBefore = store.state.project.observations.length;

    store.applyDeepLink('?view=yamazumi&sim=1');
    expect(store.state.ui.view).toBe('yamazumi');
    expect(store.state.project.kaizen.active).toBe(true);
    expect(store.state.ui.prefs.welcomeDismissed).toBe(true);
    expect(store.state.project.observations.length).toBe(obsBefore);

    store.applyDeepLink('?view=phase1&live=1&sim=0');
    expect(store.state.ui.view).toBe('phase1');
    expect(store.state.project.kaizen.active).toBe(false);
    expect(store.state.ui.activeVideoId).toBe('ed-live1');
  });
});

