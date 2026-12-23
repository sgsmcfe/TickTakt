import { useMemo, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useFmt } from './shared';
import { Card, Seg, pageTitle, Empty } from '../common';
import { sanitizeProject } from '../../engine/sanitizer';
import { compareStudies } from '../../engine/studyDiff';
import { CompareVisuals } from './CompareVisuals';
import type { Project } from '../../types/domain';

type SideMode = 'measured' | 'sim';
type ComparePreset = 't0_vs_sim' | 'loaded_sim' | 'loaded_base';

export function CompareView() {
  const { project, store } = useStudy();
  const fmt = useFmt();
  const baseFileRef = useRef<HTMLInputElement>(null);
  const prevSimFileRef = useRef<HTMLInputElement>(null);

  const [preset, setPreset] = useState<ComparePreset>('t0_vs_sim');
  const [loadedProject, setLoadedProject] = useState<Project | null>(null);
  const [baseMode, setBaseMode] = useState<SideMode>('measured');
  const [targetMode, setTargetMode] = useState<SideMode>('sim');

  const applyPreset = (p: ComparePreset) => {
    setPreset(p);
    if (p === 't0_vs_sim') {
      setLoadedProject(null);
      setBaseMode('measured');
      setTargetMode('sim');
    } else if (p === 'loaded_sim') {
      setBaseMode('sim');
      setTargetMode(project.kaizen.active ? 'sim' : 'measured');
    } else {
      setBaseMode('measured');
      setTargetMode(project.kaizen.active ? 'sim' : 'measured');
    }
  };

  const onLoadJson = async (f: File | undefined, targetPreset: 'loaded_sim' | 'loaded_base') => {
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text()) as unknown;
      const res = sanitizeProject(parsed);
      if (!res.project) {
        store.toast(`Invalid JSON study: ${res.warnings[0] ?? 'unknown format'}`);
        return;
      }
      setLoadedProject(res.project);
      setPreset(targetPreset);
      setBaseMode(targetPreset === 'loaded_sim' ? 'sim' : 'measured');
      setTargetMode(project.kaizen.active ? 'sim' : 'measured');
      store.toast(`Loaded "${res.project.name}" for comparison`);
    } catch (e) {
      store.toast(`Could not read JSON: ${String(e)}`);
    }
  };

  const comparisonData = useMemo(() => {
    const baseSrc = preset === 't0_vs_sim' ? project : loadedProject;
    if (!baseSrc) return null;
    const baseLabel = preset === 't0_vs_sim'
      ? `${project.name} (${baseMode === 'sim' ? 'Simulation' : 'Measured T0'})`
      : `${baseSrc.name} (${baseMode === 'sim' ? 'Prev Sim' : 'Baseline T0'})`;
    const targetLabel = `${project.name} (${targetMode === 'sim' ? 'Active Sim' : 'Measured'})`;
    const pBase: Project = { ...baseSrc, name: baseLabel, kaizen: { ...baseSrc.kaizen, active: baseMode === 'sim' } };
    const pTarget: Project = { ...project, name: targetLabel, kaizen: { ...project.kaizen, active: targetMode === 'sim' } };
    return {
      pBase,
      pTarget,
      baseLabel,
      targetLabel,
      diffResult: compareStudies(pBase, pTarget, { baseFuture: baseMode === 'sim', targetFuture: targetMode === 'sim' }),
    };
  }, [preset, loadedProject, baseMode, targetMode, project]);
  const diffResult = comparisonData?.diffResult ?? null;

  const fmtMetric = (v: number, unit: string) => (unit === 's' ? fmt(v) : `${v.toFixed(1)} ${unit}`);
  const fmtDelta = (d: number, unit: string) => {
    const sign = d > 1e-6 ? '+' : d < -1e-6 ? '-' : '';
    return unit === 's' ? `${sign}${fmt(Math.abs(d))}` : `${d > 1e-6 ? '+' : ''}${d.toFixed(1)} ${unit}`;
  };

  return (
    <div id="view-compare">
      {pageTitle('Compare', 'Compare your current study against measured baseline (T0) or a previous Simulation / Baseline JSON snapshot', 'compare')}

      <Card
        title="Comparison Mode & Sources"
        id="card-study-diff"
        actions={
          <div className="row wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`btn sm ${preset === 't0_vs_sim' ? 'primary' : ''}`}
              id="btn-diff-sim"
              onClick={() => applyPreset('t0_vs_sim')}
            >
              ⇄ Measured T0 vs Active Sim
            </button>
            <button
              type="button"
              className={`btn sm ${preset === 'loaded_sim' ? 'primary' : ''}`}
              id="btn-diff-prev-sim"
              onClick={() => prevSimFileRef.current?.click()}
            >
              ⬆ vs Previous Simulation (.json)…
            </button>
            <button
              type="button"
              className={`btn sm ${preset === 'loaded_base' ? 'primary' : ''}`}
              id="btn-diff-file"
              onClick={() => baseFileRef.current?.click()}
            >
              ⬆ vs Baseline (.json)…
            </button>
            <input ref={prevSimFileRef} id="in-diff-prev-sim-file" type="file" accept=".json,application/json" hidden
              onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; await onLoadJson(f, 'loaded_sim'); }} />
            <input ref={baseFileRef} id="in-diff-file" type="file" accept=".json,application/json" hidden
              onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; await onLoadJson(f, 'loaded_base'); }} />
          </div>
        }
      >
        <div className="row wrap" style={{ gap: 16, marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
          <div className="row" style={{ gap: 8 }}>
            <span className="small muted"><b>Base (left):</b></span>
            <span className="small">{preset === 't0_vs_sim' ? project.name : (loadedProject?.name ?? '—')}</span>
            <Seg<SideMode> label="Base state" value={baseMode} onChange={setBaseMode}
              options={[{ v: 'measured', l: 'Measured' }, { v: 'sim', l: 'Simulation' }]} />
          </div>
          <span className="muted">vs</span>
          <div className="row" style={{ gap: 8 }}>
            <span className="small muted"><b>Target (right):</b></span>
            <span className="small">{project.name}</span>
            <Seg<SideMode> label="Target state" value={targetMode} onChange={setTargetMode}
              options={[{ v: 'measured', l: 'Measured' }, { v: 'sim', l: 'Simulation' }]} />
          </div>
        </div>

        {diffResult ? (
          <div className="col" style={{ gap: 14 }}>
            <div className="tablewrap">
              <table className="t" id="table-study-diff-kpis">
                <thead>
                  <tr>
                    <th>KPI</th>
                    <th className="num" title={diffResult.baseName}>Base</th>
                    <th className="num" title={diffResult.targetName}>Target</th>
                    <th className="num">Δ</th>
                    <th className="num">Δ %</th>
                    <th>Trend</th>
                  </tr>
                </thead>
                <tbody>
                  {diffResult.kpis.map(k => (
                    <tr key={k.label}>
                      <td><b>{k.label}</b></td>
                      <td className="num">{fmtMetric(k.baseVal, k.unit)}</td>
                      <td className="num"><b>{fmtMetric(k.targetVal, k.unit)}</b></td>
                      <td className="num" style={{ color: k.improved ? 'var(--ok)' : Math.abs(k.delta) > 1e-6 ? 'var(--bad)' : undefined }}>{fmtDelta(k.delta, k.unit)}</td>
                      <td className="num">{k.deltaPct > 0.05 ? `+${k.deltaPct.toFixed(1)}%` : `${k.deltaPct.toFixed(1)}%`}</td>
                      <td>{k.improved ? <span className="badge good">Improved</span> : Math.abs(k.delta) <= 1e-6 ? <span className="badge">—</span> : <span className="badge warn">Regressed</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="tablewrap">
              <table className="t" id="table-study-diff-ops">
                <thead>
                  <tr>
                    <th>Operation</th>
                    <th>Cat.</th>
                    <th className="num">Base</th>
                    <th className="num">Target</th>
                    <th className="num">Δ</th>
                    <th className="num">Δ %</th>
                  </tr>
                </thead>
                <tbody>
                  {diffResult.ops.map(o => (
                    <tr key={o.operationId}>
                      <td><b>{o.name}</b></td>
                      <td><span className="badge">{o.category}</span></td>
                      <td className="num">{fmt(o.baseSec)}</td>
                      <td className="num">{fmt(o.actualSec)}</td>
                      <td className="num" style={{ color: o.deltaSec < -1e-6 ? 'var(--ok)' : o.deltaSec > 1e-6 ? 'var(--bad)' : undefined }}>{fmtDelta(o.deltaSec, 's')}</td>
                      <td className="num">{o.deltaPct > 0.05 ? `+${o.deltaPct.toFixed(1)}%` : `${o.deltaPct.toFixed(1)}%`}</td>
                    </tr>
                  ))}
                  <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border-strong)' }}>
                    <td colSpan={2}>Total work content</td>
                    <td className="num">{fmt(diffResult.totalBaseSec)}</td>
                    <td className="num">{fmt(diffResult.totalTargetSec)}</td>
                    <td className="num" style={{ color: diffResult.totalDeltaSec < -1e-6 ? 'var(--ok)' : diffResult.totalDeltaSec > 1e-6 ? 'var(--bad)' : undefined }}>{fmtDelta(diffResult.totalDeltaSec, 's')}</td>
                    <td className="num">{diffResult.totalDeltaPct > 0.05 ? `+${diffResult.totalDeltaPct.toFixed(1)}%` : `${diffResult.totalDeltaPct.toFixed(1)}%`}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <Empty>Load a Baseline or Previous Simulation <code>.timestudy.json</code> file above to compare against your active study.</Empty>
        )}
      </Card>

      {comparisonData ? (
        <CompareVisuals
          baseProject={comparisonData.pBase}
          targetProject={comparisonData.pTarget}
          baseFuture={baseMode === 'sim'}
          targetFuture={targetMode === 'sim'}
          baseLabel={comparisonData.baseLabel}
          targetLabel={comparisonData.targetLabel}
          fmt={fmt}
        />
      ) : null}
    </div>
  );
}
