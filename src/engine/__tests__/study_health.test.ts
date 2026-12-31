import { describe, expect, it } from 'vitest';
import { evaluateStudyHealth } from '../studyHealth';
import { sanitizeProject } from '../sanitizer';
import { buildDemoProject } from '../../data/demoProject';

describe('evaluateStudyHealth', () => {
  it('returns ok / 0 error issues on a clean built-in demo', () => {
    const clean = buildDemoProject();
    const { project, warnings } = sanitizeProject(JSON.parse(JSON.stringify(clean)));
    expect(project).not.toBeNull();
    const report = evaluateStudyHealth(clean, project!, warnings);
    expect(report.issues.filter(i => i.severity === 'error')).toHaveLength(0);
  });

  it('detects all 6 defect classes on a corrupted import payload', () => {
    const raw = JSON.parse(JSON.stringify(buildDemoProject()));
    delete raw.schemaVersion;
    raw.observations[0].endSec = raw.videos[0].durationSec + 120;
    raw.operations[0].defaultStationId = 'st-missing';
    raw.operations[1].mostCode = 'Z99 INVALID';
    raw.buffers[0].wipAvg = 45;
    raw.buffers[0].maxCapacity = 10;
    raw.kaizen.pdca = [{
      id: 'p1', title: 'Broken', phase: 'P', source: 'vsm', owner: 'QA', dueDate: '2026-12-31',
      operationIds: [], reductionMode: 'sec', reductionValue: 1, enabled: true, note: '',
      simLink: { kind: 'vsm_wip', refId: 'buf-missing' },
    }];

    const { project, warnings } = sanitizeProject(raw);
    expect(project).not.toBeNull();
    const report = evaluateStudyHealth(raw, project!, warnings);
    expect(report.status).toBe('error');
    const codes = new Set(report.issues.map(i => i.code));
    expect(codes.has('SCHEMA_VERSION')).toBe(true);
    expect(codes.has('OBS_VIDEO_BOUNDS')).toBe(true);
    expect(codes.has('BROKEN_REF')).toBe(true);
    expect(codes.has('BROKEN_SIMLINK')).toBe(true);
    expect(codes.has('INVALID_MOST')).toBe(true);
    expect(codes.has('BUFFER_OVERFLOW')).toBe(true);
  });

  it('does not trigger OBS_VIDEO_BOUNDS on 0-video Live Stopwatch sessions (durationSec = 0)', () => {
    const p = buildDemoProject();
    p.videos = [{ id: 'v-live', name: 'Live Stopwatch', durationSec: 0, fileName: 'live-session', isSyntheticDemo: false, isLiveStopwatch: true }];
    p.observations = p.observations.slice(0, 3).map((o, i) => ({ ...o, videoId: 'v-live', startSec: i * 5, endSec: i * 5 + 3.2 }));
    const raw = JSON.parse(JSON.stringify(p));
    const { project, warnings } = sanitizeProject(raw);
    expect(project).not.toBeNull();
    const report = evaluateStudyHealth(raw, project!, warnings);
    expect(report.issues.some(i => i.code === 'OBS_VIDEO_BOUNDS')).toBe(false);
  });
});
