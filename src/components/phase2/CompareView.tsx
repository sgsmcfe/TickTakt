import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useFmt } from './shared';
import { Card, Check, Kpi, Seg, pageTitle, Empty } from '../common';
import { sanitizeProject } from '../../engine/sanitizer';
import { comparePdcaPortfolios, compareStudies, type PdcaDiffStatus } from '../../engine/studyDiff';
import { fmtInt } from '../../engine/timeFormat';
import { defaultCompareFilters, type CompareFilterPrefs } from '../../storage/persistence';
import { CompareVisuals } from './CompareVisuals';
import type { Project } from '../../types/domain';

type SideMode = 'measured' | 'sim';
type ComparePreset = 't0_vs_sim' | 'embedded_archive' | 'local_study' | 'loaded_sim' | 'loaded_base';

const ALL_CATEGORIES = ['VA', 'NNVA', 'MUDA', 'MACHINE', 'OFFCYCLE'] as const;

export function CompareView() {
  const { project, ui, store } = useStudy();
  const fr = (ui.prefs.lang ?? 'en') === 'fr';
  const fmt = useFmt();
  const baseFileRef = useRef<HTMLInputElement>(null);
  const prevSimFileRef = useRef<HTMLInputElement>(null);

  const latestArchive = (project.archives?.length ?? 0) > 0 ? project.archives![project.archives!.length - 1] : undefined;
  const preferArchive = Boolean(latestArchive && !project.kaizen.active);

  const [preset, setPreset] = useState<ComparePreset>(preferArchive ? 'embedded_archive' : 't0_vs_sim');
  const [selectedLocalId, setSelectedLocalId] = useState('');
  const [selectedArchiveId, setSelectedArchiveId] = useState(preferArchive ? latestArchive!.id : '');
  const [loadedProject, setLoadedProject] = useState<Project | null>(preferArchive ? latestArchive!.snapshot : null);
  const [baseMode, setBaseMode] = useState<SideMode>('measured');
  const [targetMode, setTargetMode] = useState<SideMode>(preferArchive ? 'measured' : 'sim');
  const [showAdvFilters, setShowAdvFilters] = useState(false);
  const [pdcaFilter, setPdcaFilter] = useState<'all' | PdcaDiffStatus>('all');

  useEffect(() => {
    const archList = project.archives ?? [];
    const last = archList.length > 0 ? archList[archList.length - 1] : undefined;
    if (last && !project.kaizen.active) {
      setPreset('embedded_archive');
      setSelectedArchiveId(last.id);
      setLoadedProject(last.snapshot);
      setBaseMode('measured');
      setTargetMode('measured');
    } else if (!last && preset === 'embedded_archive') {
      setPreset('t0_vs_sim');
      setSelectedArchiveId('');
      setLoadedProject(null);
      setBaseMode('measured');
      setTargetMode(project.kaizen.active ? 'sim' : 'sim');
    }
  }, [project.id, project.archives?.length]);

  const filters: CompareFilterPrefs = useMemo(
    () => ({ ...defaultCompareFilters(), ...(ui.prefs.compareFilters ?? {}) }),
    [ui.prefs.compareFilters],
  );

  const updateFilters = (patch: Partial<CompareFilterPrefs>) => {
    store.setPrefs({ compareFilters: { ...filters, ...patch } });
  };

  const toggleExclusion = (list: string[], id: string, checked: boolean) =>
    checked ? list.filter(x => x !== id) : list.includes(id) ? list : [...list, id];

  const applyPreset = (p: ComparePreset) => {
    setPreset(p);
    if (p === 't0_vs_sim') {
      setSelectedLocalId('');
      setSelectedArchiveId('');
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

  const onSelectArchive = (archiveId: string) => {
    if (!archiveId) {
      applyPreset('t0_vs_sim');
      return;
    }
    const arch = (project.archives ?? []).find(a => a.id === archiveId);
    if (!arch) return;
    setPreset('embedded_archive');
    setSelectedArchiveId(arch.id);
    setSelectedLocalId('');
    setLoadedProject(arch.snapshot);
    setBaseMode('measured');
    setTargetMode(project.kaizen.active ? 'sim' : 'measured');
  };

  const onSelectLocalStudy = async (id: string) => {
    if (!id) {
      applyPreset('t0_vs_sim');
      return;
    }
    const loaded = await store.loadProjectById(id);
    if (!loaded) {
      store.toast('Could not load selected local study');
      return;
    }
    setSelectedLocalId(id);
    setLoadedProject(loaded);
    setPreset('local_study');
    setBaseMode(loaded.kaizen.active ? 'sim' : 'measured');
    setTargetMode(project.kaizen.active ? 'sim' : 'measured');
    store.toast(`Comparing against "${loaded.name}"`);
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
      setSelectedLocalId('');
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
      : preset === 'local_study'
        ? `${baseSrc.name} (${baseMode === 'sim' ? 'Simulation' : 'Measured'})`
        : `${baseSrc.name} (${baseMode === 'sim' ? 'Prev Sim' : 'Baseline T0'})`;
    const targetLabel = `${project.name} (${targetMode === 'sim' ? 'Active Sim' : 'Measured'})`;
    const pBase: Project = {
      ...baseSrc,
      name: baseLabel,
      kaizen: {
        ...baseSrc.kaizen,
        active: baseMode === 'sim',
        ...(preset === 't0_vs_sim' && baseMode === 'measured' ? { pdca: [] } : {}),
      },
    };
    const pTarget: Project = { ...project, name: targetLabel, kaizen: { ...project.kaizen, active: targetMode === 'sim' } };
    return {
      pBase,
      pTarget,
      baseLabel,
      targetLabel,
      diffResult: compareStudies(pBase, pTarget, {
        baseFuture: baseMode === 'sim',
        targetFuture: targetMode === 'sim',
        includeOffCycle: filters.includeOffCycle,
        showMachine: filters.showMachine,
      }),
      pdcaDiff: comparePdcaPortfolios(pBase, pTarget),
    };
  }, [preset, loadedProject, baseMode, targetMode, project, filters.includeOffCycle, filters.showMachine]);
  const diffResult = comparisonData?.diffResult ?? null;
  const pdcaDiff = comparisonData?.pdcaDiff ?? null;

  const allOperators = useMemo(() => {
    const map = new Map<string, string>();
    for (const o of comparisonData?.pBase.operators ?? []) map.set(o.id, o.name);
    for (const o of comparisonData?.pTarget.operators ?? []) map.set(o.id, o.name);
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [comparisonData]);

  const allStations = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of comparisonData?.pBase.stations ?? []) map.set(s.id, s.name);
    for (const s of comparisonData?.pTarget.stations ?? []) map.set(s.id, s.name);
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [comparisonData]);

  const filteredOps = useMemo(() => {
    if (!diffResult || !comparisonData) return [];
    const opMap = new Map<string, { opId?: string; stId?: string }>();
    for (const op of comparisonData.pBase.operations) {
      opMap.set(op.id, { opId: op.defaultOperatorId, stId: op.defaultStationId });
    }
    for (const op of comparisonData.pTarget.operations) {
      opMap.set(op.id, { opId: op.defaultOperatorId, stId: op.defaultStationId });
    }
    return diffResult.ops.filter(o => {
      if (filters.onlyChangedOps && Math.abs(o.deltaSec) <= 1e-4) return false;
      if (!filters.includeOffCycle && o.category === 'OFFCYCLE') return false;
      if (!filters.showMachine && o.category === 'MACHINE') return false;
      if (filters.excludedCategories.includes(o.category)) return false;
      const meta = opMap.get(o.operationId);
      if (meta?.opId && filters.excludedOperatorIds.includes(meta.opId)) return false;
      if (meta?.stId && filters.excludedStationIds.includes(meta.stId)) return false;
      return true;
    });
  }, [diffResult, comparisonData, filters]);

  const filteredTotals = useMemo(() => {
    const baseSec = filteredOps.reduce((a, o) => a + o.baseSec, 0);
    const targetSec = filteredOps.reduce((a, o) => a + o.actualSec, 0);
    const deltaSec = targetSec - baseSec;
    const deltaPct = Math.abs(baseSec) > 1e-9 ? (deltaSec / baseSec) * 100 : 0;
    return { baseSec, targetSec, deltaSec, deltaPct };
  }, [filteredOps]);

  const advCount = filters.excludedCategories.length + filters.excludedOperatorIds.length + filters.excludedStationIds.length;
  const hasAnyFilterModified =
    !filters.showKpis || !filters.showOps || !filters.showYamazumi || !filters.showVsm || !filters.showSpaghetti || !filters.showPdca
    || filters.onlyChangedOps || !filters.includeOffCycle || !filters.showMachine || advCount > 0;

  const fmtMetric = (v: number, unit: string) => (unit === 's' ? fmt(v) : `${v.toFixed(1)} ${unit}`);
  const fmtDelta = (d: number, unit: string) => {
    const sign = d > 1e-6 ? '+' : d < -1e-6 ? '-' : '';
    return unit === 's' ? `${sign}${fmt(Math.abs(d))}` : `${d > 1e-6 ? '+' : ''}${d.toFixed(1)} ${unit}`;
  };
  const otherLocalStudies = useMemo(() => ui.projects.filter(p => p.id !== project.id), [ui.projects, project.id]);

  return (
    <div id="view-compare">
      {pageTitle(fr ? 'Comparer (T0 vs T1)' : 'Compare', fr ? 'Comparez l’étude actuelle à la baseline mesurée (T0), une archive T0, une autre étude locale ou un fichier JSON' : 'Compare your current study against measured baseline (T0), another local line, or a JSON snapshot', 'compare')}

      <Card
        title={fr ? 'Mode de comparaison & Sources' : 'Comparison Mode & Sources'}
        id="card-study-diff"
        actions={
          <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
            <button
              type="button"
              className={`btn sm ${preset === 't0_vs_sim' ? 'primary' : ''}`}
              id="btn-diff-sim"
              onClick={() => applyPreset('t0_vs_sim')}
            >
              {fr ? '⇄ Mesuré T0 vs Sim active' : '⇄ Measured T0 vs Active Sim'}
            </button>
            {(project.archives?.length ?? 0) > 0 ? (
              <>
                <select
                  id="sel-compare-archive"
                  aria-label={fr ? 'Comparer à une archive embarquée' : 'Compare against embedded archive'}
                  value={preset === 'embedded_archive' ? selectedArchiveId : ''}
                  onChange={e => onSelectArchive(e.target.value)}
                >
                  <option value="">{fr ? '— Archive embarquée —' : '— Embedded archive —'}</option>
                  {(project.archives ?? []).map(a => (
                    <option key={a.id} value={a.id}>
                      {a.phaseLabel} ({new Date(a.createdAt).toLocaleDateString()}){a.note ? ` · ${a.note}` : ''}
                    </option>
                  ))}
                </select>
                {preset === 'embedded_archive' && selectedArchiveId ? (
                  <>
                    <button
                      type="button"
                      className="btn sm"
                      id="btn-compare-preview-archive"
                      onClick={() => store.setPreviewArchive(selectedArchiveId)}
                    >
                      👁 {fr ? 'Aperçu' : 'Preview'}
                    </button>
                    <button
                      type="button"
                      className="btn sm ghost"
                      id="btn-compare-restore-archive"
                      onClick={() => store.restoreArchivePhase(selectedArchiveId)}
                    >
                      ↺ {fr ? 'Restaurer' : 'Restore'}
                    </button>
                  </>
                ) : null}
              </>
            ) : null}
            <select
              id="sel-compare-local-study"
              aria-label={fr ? 'Comparer à une étude locale' : 'Compare against local study'}
              value={preset === 'local_study' ? selectedLocalId : ''}
              onChange={e => void onSelectLocalStudy(e.target.value)}
            >
              <option value="">{fr ? '— Comparer étude locale —' : '— Compare local study —'}</option>
              {otherLocalStudies.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button
              type="button"
              className={`btn sm ${preset === 'loaded_sim' ? 'primary' : ''}`}
              id="btn-diff-prev-sim"
              onClick={() => prevSimFileRef.current?.click()}
            >
              {fr ? '⬆ vs Simulation précédente (.json)…' : '⬆ vs Previous Simulation (.json)…'}
            </button>
            <button
              type="button"
              className={`btn sm ${preset === 'loaded_base' ? 'primary' : ''}`}
              id="btn-diff-file"
              onClick={() => baseFileRef.current?.click()}
            >
              {fr ? '⬆ vs Baseline (.json)…' : '⬆ vs Baseline (.json)…'}
            </button>
            <input ref={prevSimFileRef} id="in-diff-prev-sim-file" type="file" accept=".json,application/json" hidden
              onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; await onLoadJson(f, 'loaded_sim'); }} />
            <input ref={baseFileRef} id="in-diff-file" type="file" accept=".json,application/json" hidden
              onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; await onLoadJson(f, 'loaded_base'); }} />
          </div>
        }
      >
        <div className="row wrap" style={{ gap: 14, alignItems: 'center', marginBottom: 10, paddingBottom: 10, borderBottom: '1px solid var(--border)' }}>
          <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
            <span className="small muted"><b>{fr ? 'Base (gauche) :' : 'Base (left):'}</b></span>
            <span className="small">{preset === 't0_vs_sim' ? project.name : (loadedProject?.name ?? '—')}</span>
            <Seg<SideMode> label={fr ? 'État de base' : 'Base state'} value={baseMode} onChange={setBaseMode}
              options={[{ v: 'measured', l: fr ? 'Mesuré' : 'Measured' }, { v: 'sim', l: 'Simulation' }]} />
          </div>
          <span className="badge mono">vs</span>
          <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
            <span className="small muted"><b>{fr ? 'Cible (droite) :' : 'Target (right):'}</b></span>
            <span className="small">{project.name}</span>
            <Seg<SideMode> label={fr ? 'État cible' : 'Target state'} value={targetMode} onChange={setTargetMode}
              options={[{ v: 'measured', l: fr ? 'Mesuré' : 'Measured' }, { v: 'sim', l: 'Simulation' }]} />
          </div>
        </div>

        <div id="compare-filters-bar" className="col" style={{ gap: 8, marginBottom: 12, padding: '8px 10px', borderRadius: 'var(--radius-sm)', background: 'var(--panel-2)', border: '1px solid var(--border)' }}>
          <div className="row wrap" style={{ gap: 12, alignItems: 'center' }}>
            <span className="small muted"><b>{fr ? 'Affichage :' : 'Display:'}</b></span>
            <Check id="chk-compare-kpis" label="KPIs" checked={filters.showKpis} onChange={v => updateFilters({ showKpis: v })} />
            <Check id="chk-compare-ops" label={fr ? 'Opérations' : 'Operations'} checked={filters.showOps} onChange={v => updateFilters({ showOps: v })} />
            <Check id="chk-compare-yamazumi" label="Yamazumi" checked={filters.showYamazumi} onChange={v => updateFilters({ showYamazumi: v })} />
            <Check id="chk-compare-vsm" label="Mini-VSM" checked={filters.showVsm} onChange={v => updateFilters({ showVsm: v })} />
            <Check id="chk-compare-spaghetti" label="Spaghetti" checked={filters.showSpaghetti} onChange={v => updateFilters({ showSpaghetti: v })} />
            <Check id="chk-compare-pdca" label="PDCA / Yokoten" checked={filters.showPdca} onChange={v => updateFilters({ showPdca: v })} />

            <span style={{ width: 1, height: 16, background: 'var(--border)' }} />
            <span className="small muted"><b>Options :</b></span>
            <Check id="chk-compare-only-changed" label={fr ? 'Δ ≠ 0 seul' : 'Δ ≠ 0 only'} checked={filters.onlyChangedOps} onChange={v => updateFilters({ onlyChangedOps: v })} />
            <Check id="chk-compare-offcycle" label={fr ? 'Hors-cycle' : 'Off-cycle'} checked={filters.includeOffCycle} onChange={v => updateFilters({ includeOffCycle: v })} />
            <Check id="chk-compare-machine" label="Machine" checked={filters.showMachine} onChange={v => updateFilters({ showMachine: v })} />

            <span className="spacer" />
            <button
              type="button"
              id="btn-compare-filters-toggle"
              className={`btn sm ${showAdvFilters || advCount > 0 ? 'primary' : ''}`}
              onClick={() => setShowAdvFilters(s => !s)}
            >
              {showAdvFilters ? '▾' : '▸'} {fr ? 'Filtres' : 'Filters'}{advCount > 0 ? ` (${advCount})` : ''}
            </button>
            {hasAnyFilterModified ? (
              <button
                type="button"
                id="btn-compare-filters-reset"
                className="btn sm"
                onClick={() => store.setPrefs({ compareFilters: defaultCompareFilters() })}
              >
                ↺ {fr ? 'Réinitialiser' : 'Reset'}
              </button>
            ) : null}
          </div>

          {showAdvFilters ? (
            <div id="compare-filters-advanced" className="col" style={{ gap: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
                <span className="small muted" style={{ minWidth: 82 }}><b>{fr ? 'Catégories :' : 'Categories:'}</b></span>
                {ALL_CATEGORIES.map(cat => (
                  <Check
                    key={cat}
                    label={cat}
                    checked={!filters.excludedCategories.includes(cat)}
                    onChange={checked => updateFilters({ excludedCategories: toggleExclusion(filters.excludedCategories, cat, checked) })}
                  />
                ))}
                <button type="button" className="btn sm ghost" onClick={() => updateFilters({ excludedCategories: [] })}>{fr ? 'Tout' : 'All'}</button>
                <button type="button" className="btn sm ghost" onClick={() => updateFilters({ excludedCategories: [...ALL_CATEGORIES] })}>{fr ? 'Aucun' : 'None'}</button>
              </div>

              {allOperators.length > 0 ? (
                <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
                  <span className="small muted" style={{ minWidth: 82 }}><b>{fr ? 'Opérateurs :' : 'Operators:'}</b></span>
                  {allOperators.map(op => (
                    <Check
                      key={op.id}
                      label={op.name}
                      checked={!filters.excludedOperatorIds.includes(op.id)}
                      onChange={checked => updateFilters({ excludedOperatorIds: toggleExclusion(filters.excludedOperatorIds, op.id, checked) })}
                    />
                  ))}
                  <button type="button" className="btn sm ghost" onClick={() => updateFilters({ excludedOperatorIds: [] })}>{fr ? 'Tout' : 'All'}</button>
                  <button type="button" className="btn sm ghost" onClick={() => updateFilters({ excludedOperatorIds: allOperators.map(o => o.id) })}>{fr ? 'Aucun' : 'None'}</button>
                </div>
              ) : null}

              {allStations.length > 0 ? (
                <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
                  <span className="small muted" style={{ minWidth: 82 }}><b>{fr ? 'Postes :' : 'Stations:'}</b></span>
                  {allStations.map(st => (
                    <Check
                      key={st.id}
                      label={st.name}
                      checked={!filters.excludedStationIds.includes(st.id)}
                      onChange={checked => updateFilters({ excludedStationIds: toggleExclusion(filters.excludedStationIds, st.id, checked) })}
                    />
                  ))}
                  <button type="button" className="btn sm ghost" onClick={() => updateFilters({ excludedStationIds: [] })}>{fr ? 'Tout' : 'All'}</button>
                  <button type="button" className="btn sm ghost" onClick={() => updateFilters({ excludedStationIds: allStations.map(s => s.id) })}>{fr ? 'Aucun' : 'None'}</button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {diffResult ? (
          <div className="col" style={{ gap: 14 }}>
            {filters.showKpis ? (
              <div className="tablewrap" style={{ maxHeight: 'none' }}>
                <table className="t" id="table-study-diff-kpis">
                  <thead>
                    <tr>
                      <th>KPI</th>
                      <th className="num" title={diffResult.baseName}>Base</th>
                      <th className="num" title={diffResult.targetName}>{fr ? 'Cible' : 'Target'}</th>
                      <th className="num">Δ</th>
                      <th className="num">Δ %</th>
                      <th>{fr ? 'Tendance' : 'Trend'}</th>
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
                        <td>{k.improved ? <span className="badge good">{fr ? 'Amélioré' : 'Improved'}</span> : Math.abs(k.delta) <= 1e-6 ? null : <span className="badge warn">{fr ? 'Dégradé' : 'Regressed'}</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            {filters.showOps ? (
              <div className="tablewrap">
                <table className="t" id="table-study-diff-ops" data-sticky-cols="1">
                  <thead>
                    <tr>
                      <th>{fr ? 'Opération' : 'Operation'}</th>
                      <th>{fr ? 'Cat.' : 'Cat.'}</th>
                      <th className="num">{fr ? 'Base' : 'Base'}</th>
                      <th className="num">{fr ? 'Cible' : 'Target'}</th>
                      <th className="num">Δ</th>
                      <th className="num">Δ %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOps.map(o => (
                      <tr key={o.operationId}>
                        <td>
                          <b>{o.name}</b>
                          {o.presence === 'base_only' ? <span className="badge" style={{ marginLeft: 6 }}>{fr ? 'Base uniq.' : 'Base only'}</span> : null}
                          {o.presence === 'target_only' ? <span className="badge good" style={{ marginLeft: 6 }}>{fr ? 'Cible uniq.' : 'Target only'}</span> : null}
                        </td>
                        <td><span className="badge">{o.category}</span></td>
                        <td className="num">{fmt(o.baseSec)}</td>
                        <td className="num">{fmt(o.actualSec)}</td>
                        <td className="num" style={{ color: o.deltaSec < -1e-6 ? 'var(--ok)' : o.deltaSec > 1e-6 ? 'var(--bad)' : undefined }}>{fmtDelta(o.deltaSec, 's')}</td>
                        <td className="num">{o.deltaPct > 0.05 ? `+${o.deltaPct.toFixed(1)}%` : `${o.deltaPct.toFixed(1)}%`}</td>
                      </tr>
                    ))}
                    <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border-strong)' }}>
                      <td colSpan={2}>{fr ? `Contenu travail total (${filteredOps.length} / ${diffResult.ops.length} ops)` : `Total work content (${filteredOps.length} / ${diffResult.ops.length} ops)`}</td>
                      <td className="num">{fmt(filteredTotals.baseSec)}</td>
                      <td className="num">{fmt(filteredTotals.targetSec)}</td>
                      <td className="num" style={{ color: filteredTotals.deltaSec < -1e-6 ? 'var(--ok)' : filteredTotals.deltaSec > 1e-6 ? 'var(--bad)' : undefined }}>{fmtDelta(filteredTotals.deltaSec, 's')}</td>
                      <td className="num">{filteredTotals.deltaPct > 0.05 ? `+${filteredTotals.deltaPct.toFixed(1)}%` : `${filteredTotals.deltaPct.toFixed(1)}%`}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : (
          <Empty>{fr ? 'Sélectionnez une étude locale ou chargez un fichier Baseline / Simulation précédente .ticktakt.json ci-dessus pour comparer avec l’étude active.' : 'Select a local study or load a Baseline / Previous Simulation .ticktakt.json file above to compare against your active study.'}</Empty>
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
          filters={filters}
          fmt={fmt}
        />
      ) : null}

      {comparisonData && pdcaDiff && filters.showPdca ? (
        <Card
          id="card-compare-pdca"
          title={fr ? 'PDCA consolidé & Actions partagées (Yokoten)' : 'Consolidated PDCA & Shared Actions (Yokoten)'}
          actions={
            <Seg<'all' | PdcaDiffStatus>
              label={fr ? 'Filtre statut PDCA' : 'PDCA status filter'}
              value={pdcaFilter}
              onChange={setPdcaFilter}
              options={[
                { v: 'all', l: fr ? `Tous (${pdcaDiff.rows.length})` : `All (${pdcaDiff.rows.length})` },
                { v: 'common', l: fr ? `Communes (${pdcaDiff.commonCount})` : `Common (${pdcaDiff.commonCount})` },
                { v: 'base_only', l: fr ? `Base uniq. (${pdcaDiff.baseOnlyCount})` : `Base only (${pdcaDiff.baseOnlyCount})` },
                { v: 'target_only', l: fr ? `Cible uniq. (${pdcaDiff.targetOnlyCount})` : `Target only (${pdcaDiff.targetOnlyCount})` },
              ]}
            />
          }
        >
          <div className="kpis" style={{ marginBottom: 12 }}>
            <Kpi
              label={fr ? 'Communes (Yokoten)' : 'Common (Yokoten)'}
              value={`${pdcaDiff.commonCount}`}
              tone={pdcaDiff.commonCount > 0 ? 'good' : undefined}
              sub={fr ? `${pdcaDiff.baseOnlyCount} base uniq. · ${pdcaDiff.targetOnlyCount} cible uniq.` : `${pdcaDiff.baseOnlyCount} base only · ${pdcaDiff.targetOnlyCount} target only`}
            />
            <Kpi
              label={fr ? 'ROI annuel combiné' : 'Combined Annual ROI'}
              value={`${fmtInt(pdcaDiff.combinedAnnualSavings)} ${pdcaDiff.currency}/${fr ? 'an' : 'yr'}`}
              tone={pdcaDiff.combinedAnnualSavings > 0 ? 'good' : undefined}
              sub={fr ? `Base ${fmtInt(pdcaDiff.baseAnnualSavings)} + Cible ${fmtInt(pdcaDiff.targetAnnualSavings)}` : `Base ${fmtInt(pdcaDiff.baseAnnualSavings)} + Target ${fmtInt(pdcaDiff.targetAnnualSavings)}`}
            />
            <Kpi
              label={fr ? 'CapEx dédupliqué' : 'Deduplicated CapEx'}
              value={`${fmtInt(pdcaDiff.dedupedCapex)} ${pdcaDiff.currency}`}
              tone={pdcaDiff.capexSavedBySharing > 0 ? 'good' : undefined}
              sub={pdcaDiff.capexSavedBySharing > 0
                ? (fr ? `-${fmtInt(pdcaDiff.capexSavedBySharing)} ${pdcaDiff.currency} économisés par partage` : `-${fmtInt(pdcaDiff.capexSavedBySharing)} ${pdcaDiff.currency} saved via sharing`)
                : (fr ? `Somme brute ${fmtInt(pdcaDiff.rawCombinedCapex)} ${pdcaDiff.currency}` : `Raw sum ${fmtInt(pdcaDiff.rawCombinedCapex)} ${pdcaDiff.currency}`)}
            />
            <Kpi
              label={fr ? 'Retour combiné' : 'Combined Payback'}
              value={pdcaDiff.combinedPaybackMonths > 0 ? `${pdcaDiff.combinedPaybackMonths.toFixed(1)} ${fr ? 'mois' : 'mo'}` : '—'}
              tone={pdcaDiff.combinedPaybackMonths > 0 && pdcaDiff.combinedPaybackMonths <= 12 ? 'good' : undefined}
              sub={pdcaDiff.dedupedCapex > 0 ? (fr ? 'Retour net multi-lignes' : 'Net multi-line payback') : (fr ? 'Aucun CapEx saisi' : 'No CapEx entered')}
            />
          </div>

          {pdcaDiff.rows.length === 0 ? (
            <Empty>{fr ? 'Aucune action PDCA dans Base ou Cible pour le moment.' : 'No PDCA actions in Base or Target yet.'}</Empty>
          ) : (() => {
            const visibleRows = pdcaFilter === 'all' ? pdcaDiff.rows : pdcaDiff.rows.filter(r => r.status === pdcaFilter);
            const unmatchedBaseActions = pdcaDiff.rows.filter(r => r.status === 'base_only' && r.baseAction).map(r => r.baseAction!);
            const canDeployToBase = preset === 'local_study' && !!selectedLocalId;
            return (
              <div className="tablewrap" style={{ maxHeight: 'none' }}>
                <table className="t" id="table-compare-pdca">
                  <thead>
                    <tr>
                      <th>{fr ? 'Statut' : 'Status'}</th>
                      <th>Action</th>
                      <th className="num">{fr ? 'ROI Base' : 'Base ROI'}</th>
                      <th className="num">{fr ? 'ROI Cible' : 'Target ROI'}</th>
                      <th className="num">{fr ? 'ROI Combiné' : 'Combined ROI'}</th>
                      <th className="num">CapEx</th>
                      <th>Yokoten</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map(r => (
                      <tr key={r.key}>
                        <td>
                          {r.status === 'common' ? <span className="badge good">{fr ? '🔗 Commune' : '🔗 Common'}</span>
                            : r.status === 'base_only' ? <span className="badge">{fr ? 'Base uniq.' : 'Base only'}</span>
                              : <span className="badge warn">{fr ? 'Cible uniq.' : 'Target only'}</span>}
                        </td>
                        <td style={{ whiteSpace: 'normal', minWidth: 160, maxWidth: 300 }}>
                          <b>{r.title}</b>
                          <div className="small muted">
                            {r.baseAction ? `Base: ${r.baseAction.phase}${r.baseAction.enabled ? ' (Sim)' : ''}` : ''}
                            {r.baseAction && r.targetAction ? ' · ' : ''}
                            {r.targetAction ? `${fr ? 'Cible' : 'Target'}: ${r.targetAction.phase}${r.targetAction.enabled ? ' (Sim)' : ''}` : ''}
                          </div>
                        </td>
                        <td className="num mono">{fmtInt(r.baseSavings)} {pdcaDiff.currency}</td>
                        <td className="num mono">{fmtInt(r.targetSavings)} {pdcaDiff.currency}</td>
                        <td className="num mono"><b>{fmtInt(r.combinedSavings)} {pdcaDiff.currency}</b></td>
                        <td className="num mono">
                          {fmtInt(r.effectiveCapex)} {pdcaDiff.currency}
                          {r.status === 'common' && r.targetAction && (r.baseCapex > 0 || r.targetCapex > 0) ? (
                            <div style={{ marginTop: 2 }}>
                              <Check
                                checked={r.sharedCapex}
                                onChange={b => store.updatePdcaAction(r.targetAction!.id, { sharedCapex: b })}
                                label={<span className="small muted">{fr ? 'Partagé 1×' : 'Shared 1×'}</span>}
                              />
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
                            {r.status === 'base_only' && r.baseAction ? (
                              <button
                                type="button"
                                className="btn sm primary"
                                data-yokoten-deploy-target={r.baseAction.id}
                                onClick={() => store.importPdcaFromProject(comparisonData.pBase, [r.baseAction!.id])}
                              >
                                {fr ? '→ Déployer' : '→ Deploy'}
                              </button>
                            ) : null}
                            {r.status === 'target_only' && r.targetAction ? (
                              <>
                                {unmatchedBaseActions.length > 0 ? (
                                  <select
                                    aria-label={fr ? `Lier ${r.title} à une action Base` : `Link ${r.title} to Base action`}
                                    value=""
                                    onChange={e => {
                                      const baseAct = unmatchedBaseActions.find(b => b.id === e.target.value);
                                      if (baseAct) store.linkPdcaAsCommon(r.targetAction!.id, baseAct, comparisonData.pBase.name);
                                    }}
                                  >
                                    <option value="">{fr ? 'Lier à Base…' : 'Link to Base…'}</option>
                                    {unmatchedBaseActions.map(b => <option key={b.id} value={b.id}>{b.title}</option>)}
                                  </select>
                                ) : null}
                                {canDeployToBase ? (
                                  <button
                                    type="button"
                                    className="btn sm"
                                    data-yokoten-deploy-base={r.targetAction.id}
                                    onClick={async () => {
                                      const updated = await store.deployPdcaToLocalProject(selectedLocalId, [r.targetAction!.id]);
                                      if (updated) setLoadedProject(updated);
                                    }}
                                  >
                                    {fr ? '← Déployer' : '← Deploy'}
                                  </button>
                                ) : null}
                              </>
                            ) : null}
                            {r.status === 'common' ? <span className="small muted">{fr ? 'Liée' : 'Linked'}</span> : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </Card>
      ) : null}
    </div>
  );
}
