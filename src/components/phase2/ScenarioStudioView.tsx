import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import type { FlowBranch, FlowGroup, Station } from '../../types/domain';
import {
  buildFlowGroupPresetFromStations,
  createSimScenario,
  deleteSimScenario,
  evaluateSimScenarioSummary,
  snapshotKaizenToScenario,
  switchSimScenario,
  syncActiveSimScenario,
} from '../../state/simScenarios';
import { computeMathConsistency } from '../../engine/consistency';
import { resolveEffectiveTopology } from '../../engine/topology';
import { uid } from '../../data/defaults';
import { useAnalysis, useFmt } from './shared';
import { Card, Kpi, Seg, pageTitle } from '../common';

const fmtCurrency = (v: number, currency = 'EUR') => `${Math.round(v).toLocaleString()} ${currency === 'EUR' ? '€' : currency}`;

function FlowGraphPreview({ stations, flowGroups, conwip }: { stations: Station[]; flowGroups: FlowGroup[]; conwip?: number | null }) {
  const ordered = [...stations].sort((a, b) => a.order - b.order);
  if (!ordered.length) return null;
  const inGroup = new Set<string>();
  for (const g of flowGroups) for (const b of g.branches) for (const sid of b.stationIds) inGroup.add(sid);

  interface BlockItem {
    orderIdx: number;
    kind: 'single' | FlowGroup['kind'];
    label: string;
    branches: { name: string; shareText: string; stations: Station[] }[];
  }
  const stById = new Map(ordered.map(s => [s.id, s]));
  const blocks: BlockItem[] = [];
  for (const g of flowGroups) {
    let minIdx = Infinity;
    const branches = g.branches.map(b => {
      const sts = b.stationIds.map(id => stById.get(id)).filter((x): x is Station => Boolean(x));
      for (const s of sts) {
        const idx = ordered.findIndex(o => o.id === s.id);
        if (idx >= 0 && idx < minIdx) minIdx = idx;
      }
      const shareText = g.kind === 'or_parallel' || g.kind === 'parallel_lines'
        ? `${Math.round((b.flowShare ?? 1 / Math.max(1, g.branches.length)) * 100)}%`
        : `×${b.qtyPerUnit ?? 1}`;
      return { name: b.name, shareText, stations: sts };
    }).filter(b => b.stations.length > 0);
    if (branches.length) blocks.push({ orderIdx: minIdx, kind: g.kind, label: g.name, branches });
  }
  ordered.forEach((s, i) => {
    if (!inGroup.has(s.id)) blocks.push({ orderIdx: i, kind: 'single', label: s.code || s.name, branches: [{ name: s.name, shareText: '', stations: [s] }] });
  });
  blocks.sort((a, b) => a.orderIdx - b.orderIdx);

  const kindColor = (k: BlockItem['kind']) =>
    k === 'or_parallel' ? '#0284c7' : k === 'parallel_lines' ? '#7c3aed' : k === 'and_assembly' ? '#b45309' : k === 'and_split' ? '#0f766e' : 'var(--accent)';
  const kindTag = (k: BlockItem['kind']) =>
    k === 'or_parallel' ? 'OU (÷)' : k === 'parallel_lines' ? 'Jumelles //' : k === 'and_assembly' ? 'ET Kitting' : k === 'and_split' ? 'ET Split' : '';

  const COL_W = 136;
  const GAP_X = 28;
  const PAD = 18;
  const BOX_H = 44;
  const BR_GAP = 10;
  const hasConwip = !!(conwip && conwip > 0);
  const maxBranches = Math.max(1, ...blocks.map(b => b.branches.length));
  const graphH = Math.max(110, PAD * 2 + maxBranches * BOX_H + (maxBranches - 1) * BR_GAP + (hasConwip ? 28 : 0));
  const graphW = Math.max(520, PAD * 2 + blocks.length * COL_W + Math.max(0, blocks.length - 1) * GAP_X);
  const midY = (hasConwip ? 24 : 0) + (graphH - (hasConwip ? 24 : 0)) / 2;

  return (
    <div style={{ overflowX: 'auto', padding: '6px 4px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg-subtle)' }}>
      <svg
        className="chart"
        id="chart-studio-flow"
        viewBox={`0 0 ${graphW} ${graphH}`}
        style={{ width: '100%', minWidth: Math.min(graphW, 560), height: graphH, display: 'block' }}
        role="img"
        aria-label="Scenario flow topology preview"
      >
        <defs>
          <marker id="studio-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--text-3)" />
          </marker>
        </defs>
        {hasConwip ? (
          <g>
            <path
              d={`M ${PAD + blocks.length * (COL_W + GAP_X) - GAP_X - 10} ${midY - BOX_H / 2} C ${PAD + blocks.length * (COL_W + GAP_X) - GAP_X - 10} 12, ${PAD + 10} 12, ${PAD + 10} ${midY - BOX_H / 2}`}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={1.6}
              strokeDasharray="4 3"
              markerEnd="url(#studio-arrow)"
            />
            <rect x={graphW / 2 - 52} y={4} width={104} height={18} rx={9} fill="var(--accent-soft)" stroke="var(--accent)" />
            <text x={graphW / 2} y={16} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="var(--accent)">
              CONWIP W={conwip}
            </text>
          </g>
        ) : null}
        {blocks.map((bl, idx) => {
          const x = PAD + idx * (COL_W + GAP_X);
          const nextX = x + COL_W + GAP_X;
          const totalH = bl.branches.length * BOX_H + (bl.branches.length - 1) * BR_GAP;
          const startY = midY - totalH / 2;
          return (
            <g key={idx}>
              {idx < blocks.length - 1 ? (
                <line x1={x + COL_W} y1={midY} x2={nextX - 2} y2={midY} stroke="var(--text-3)" strokeWidth={1.6} markerEnd="url(#studio-arrow)" />
              ) : null}
              {bl.kind === 'single' ? (
                <g transform={`translate(${x}, ${midY - BOX_H / 2})`}>
                  <rect width={COL_W} height={BOX_H} rx={6} fill="var(--panel)" stroke="var(--border-strong)" strokeWidth={1.2} />
                  <text x={8} y={17} fontSize={11.5} fontWeight={700} fill="var(--text)">{bl.branches[0]!.stations[0]!.code}</text>
                  <text x={8} y={33} fontSize={10} fill="var(--text-2)">{bl.branches[0]!.stations[0]!.name.slice(0, 17)}</text>
                </g>
              ) : (
                <g>
                  <rect x={x - 4} y={startY - 14} width={COL_W + 8} height={totalH + 20} rx={8} fill="none" stroke={kindColor(bl.kind)} strokeWidth={1.5} strokeDasharray="4 2" />
                  <text x={x + 2} y={startY - 3} fontSize={9.5} fontWeight={700} fill={kindColor(bl.kind)}>
                    {`⑂ ${kindTag(bl.kind)} · ${bl.label.slice(0, 12)}`}
                  </text>
                  {bl.branches.map((br, bi) => {
                    const by = startY + bi * (BOX_H + BR_GAP);
                    const codes = br.stations.map(s => s.code).join('→');
                    return (
                      <g key={bi} transform={`translate(${x}, ${by})`}>
                        <rect width={COL_W} height={BOX_H} rx={5} fill="var(--panel)" stroke={kindColor(bl.kind)} strokeWidth={1.1} />
                        <text x={7} y={16} fontSize={10.5} fontWeight={700} fill={kindColor(bl.kind)}>{br.shareText}</text>
                        <text x={7} y={32} fontSize={10.5} fontWeight={600} fill="var(--text)">{codes.slice(0, 18)}</text>
                      </g>
                    );
                  })}
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function MathConsistencyBadge({ future }: { future: boolean }) {
  const { project, ui } = useStudy();
  const analysis = useAnalysis();
  const lang = ui.prefs.lang ?? 'en';
  const report = useMemo(() => computeMathConsistency(project, future, analysis), [project, future, analysis]);
  const [expanded, setExpanded] = useState(false);

  const tone = report.overallStatus === 'certified' ? 'good' : report.overallStatus === 'warning' ? 'warn' : 'bad';
  const label = report.overallStatus === 'certified'
    ? (lang === 'fr' ? 'Cohérence mathématique certifiée' : 'Math consistency certified')
    : report.overallStatus === 'warning'
      ? (lang === 'fr' ? 'Cohérence mathématique (avertissement)' : 'Math consistency (warning)')
      : (lang === 'fr' ? 'Écart mathématique détecté' : 'Math discrepancy detected');

  return (
    <div id="math-consistency-panel" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 12px', background: 'var(--panel)' }}>
      <div className="row wrap" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div className="row wrap" style={{ alignItems: 'center', gap: 8 }}>
          <span className={`badge ${tone}`}>{label}</span>
          {report.checks.map(c => (
            <span key={c.id} className={`badge ${c.severity === 'ok' ? 'good' : c.severity === 'warn' ? 'warn' : 'bad'} mono`} style={{ fontSize: 10.5 }}>
              {lang === 'fr' ? c.labelFr : c.labelEn}: {c.valueText}
            </span>
          ))}
        </div>
        <button type="button" className="btn sm ghost" onClick={() => setExpanded(e => !e)}>
          {expanded ? (lang === 'fr' ? 'Masquer détails' : 'Hide details') : (lang === 'fr' ? 'Détails oracles' : 'Oracle details')}
        </button>
      </div>
      {report.desInfVsAnalyticalErrPct > 5 && !expanded ? (
        <div className="small muted" style={{ marginTop: 4 }}>
          {lang === 'fr'
            ? 'Écart DES vs Analytique dû à la contention opérateur/machine ou au blocage inter-postes — cliquez « Détails oracles ».'
            : 'DES vs Analytical gap caused by operator/machine contention or inter-station blocking — click "Oracle details".'}
        </div>
      ) : null}
      {expanded ? (
        <div className="small muted" style={{ marginTop: 8, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
          <div><b>{lang === 'fr' ? 'Débit analytique (3600/CT_bn)' : 'Analytical throughput'}</b>: {report.analyticalThroughputPerHour.toFixed(1)} pcs/h</div>
          <div><b>{lang === 'fr' ? 'DES tampons ∞' : 'DES ∞-buffer'}</b>: {report.desInfThroughputPerHour.toFixed(1)} pcs/h (Δ {report.desInfVsAnalyticalErrPct.toFixed(1)}%)</div>
          <div><b>{lang === 'fr' ? 'DES tampons finis' : 'DES finite-buffer'}</b>: {report.desFiniteThroughputPerHour.toFixed(1)} pcs/h</div>
          <div><b>{lang === 'fr' ? 'Loi de Little' : "Little's Law"}</b>: Δ {report.littleRelErrorPct.toFixed(2)}% ({lang === 'fr' ? 'cible < 3%' : 'target < 3%'})</div>
        </div>
      ) : null}
    </div>
  );
}

export function ScenarioStudioView({ compact = false }: { compact?: boolean }) {
  const { project, store, ui } = useStudy();
  const analysis = useAnalysis();
  const fmt = useFmt();
  const lang = ui.prefs.lang ?? 'en';
  const fr = lang === 'fr';
  const sim = project.kaizen.active;
  const k = project.kaizen;

  const [newScName, setNewScName] = useState('');
  const [fgName, setFgName] = useState('');
  const [fgKind, setFgKind] = useState<FlowGroup['kind']>('or_parallel');
  const [fgBranches, setFgBranches] = useState<{ name: string; stationIds: string[]; weight: number }[]>([
    { name: 'Branche A', stationIds: [], weight: 50 },
    { name: 'Branche B', stationIds: [], weight: 50 },
  ]);

  const allStations = useMemo(() => [
    ...project.stations,
    ...(sim ? (k.simStations ?? []) : []),
  ].sort((a, b) => a.order - b.order), [project.stations, k.simStations, sim]);

  const activeFlowGroups: FlowGroup[] = sim && k.simFlowGroups !== undefined
    ? (k.simFlowGroups ?? [])
    : (project.flowGroups ?? []);

  const activeConwip = sim && k.simConwipPallets !== undefined
    ? k.simConwipPallets
    : (project.conwipPallets ?? null);

  const topo = useMemo(() => resolveEffectiveTopology(project, sim, analysis), [project, sim, analysis]);

  const scenarios = useMemo(() => {
    const list = k.simScenarios ?? [];
    if (list.length > 0) return list;
    return [snapshotKaizenToScenario(k, { id: '__current_flat', name: fr ? 'Scénario actif (Simulation)' : 'Active Scenario (Simulation)' })];
  }, [k, fr]);

  const scenarioSummaries = useMemo(
    () => scenarios.map(sc => evaluateSimScenarioSummary(project, sc, analysis)),
    [project, scenarios, analysis],
  );

  const commitFlowGroups = (nextGroups: FlowGroup[]) => {
    if (sim) {
      store.commit(p => ({ ...p, kaizen: syncActiveSimScenario({ ...p.kaizen, simFlowGroups: nextGroups }) }));
    } else {
      store.commit(p => ({ ...p, flowGroups: nextGroups }));
    }
  };

  const commitConwip = (val: number | null) => {
    if (sim) {
      store.commit(p => ({ ...p, kaizen: syncActiveSimScenario({ ...p.kaizen, simConwipPallets: val }) }));
    } else {
      store.commit(p => ({ ...p, conwipPallets: val ?? undefined }));
    }
  };

  const handleAddFlowGroup = () => {
    const validBranches: FlowBranch[] = fgBranches
      .filter(b => b.stationIds.length > 0)
      .map((b, i) => ({
        id: uid('fb'),
        name: b.name.trim() || `Branche ${i + 1}`,
        stationIds: b.stationIds,
        ...(fgKind === 'or_parallel' || fgKind === 'parallel_lines'
          ? { flowShare: Math.max(0.01, b.weight / 100) }
          : { qtyPerUnit: Math.max(0.1, b.weight) }),
      }));
    if (validBranches.length < 2) {
      store.toast(fr ? 'Assignez au moins 1 poste à au moins 2 branches.' : 'Assign at least 1 station to at least 2 branches.');
      return;
    }
    const g: FlowGroup = {
      id: uid('fg'),
      name: fgName.trim() || (fgKind === 'or_parallel' ? 'Routage OU' : fgKind === 'parallel_lines' ? 'Lignes Jumelles //' : fgKind === 'and_split' ? 'Désassemblage DLBP' : 'Kitting ET'),
      kind: fgKind,
      branches: validBranches,
    };
    commitFlowGroups([...activeFlowGroups, g]);
    setFgName('');
    setFgBranches([
      { name: 'Branche A', stationIds: [], weight: fgKind === 'or_parallel' || fgKind === 'parallel_lines' ? 50 : 1 },
      { name: 'Branche B', stationIds: [], weight: fgKind === 'or_parallel' || fgKind === 'parallel_lines' ? 50 : 1 },
    ]);
    store.toast(fr ? `Groupe de flux « ${g.name} » ajouté.` : `Flow group "${g.name}" added.`);
  };

  const applyPreset = (preset: 'or' | 'twin' | 'and_join' | 'and_split' | 'conwip') => {
    const stIds = allStations.map(s => s.id);
    if (preset === 'conwip') {
      if (activeConwip && activeConwip > 0) {
        store.toast(fr ? `Boucle CONWIP W=${activeConwip} déjà active (conservée).` : `CONWIP loop W=${activeConwip} already active (preserved).`);
        return;
      }
      const targetW = Math.max(4, Math.min(20, allStations.length + 2));
      commitConwip(targetW);
      store.toast(fr ? `Boucle CONWIP W=${targetW} activée.` : `CONWIP loop W=${targetW} enabled.`);
      return;
    }
    if (stIds.length < 2) {
      store.toast(fr ? 'Ajoutez au moins 2 postes.' : 'Add at least 2 stations first.');
      return;
    }
    const kindMap = {
      or: { kind: 'or_parallel' as const, name: 'Ligne en T (OU)' },
      twin: { kind: 'parallel_lines' as const, name: 'Lignes Jumelles (//)' },
      and_join: { kind: 'and_assembly' as const, name: 'Ligne en Y (ET Kitting)' },
      and_split: { kind: 'and_split' as const, name: 'Désassemblage DLBP (ET Split)' },
    }[preset];
    // Use middle stations if >=4 stations exist so upstream/downstream stations remain clear
    const slice = stIds.length >= 4 ? stIds.slice(1, stIds.length - 1) : stIds;
    const sliceSet = new Set(slice);
    const fg = buildFlowGroupPresetFromStations(slice, kindMap.kind, kindMap.name);
    if (!fg) return;
    const nonOverlapping = activeFlowGroups.filter(g => !g.branches.some(b => b.stationIds.some(sid => sliceSet.has(sid))));
    const replaced = nonOverlapping.length < activeFlowGroups.length;
    commitFlowGroups([...nonOverlapping, fg]);
    store.toast(fr
      ? `Preset « ${kindMap.name} » appliqué${replaced ? ' (remplace le groupe précédent sur ces postes)' : ' sur postes existants'}.`
      : `Preset "${kindMap.name}" applied${replaced ? ' (replaced overlapping group on these stations)' : ' on existing stations'}.`);
  };

  const toggleStationInBranch = (bi: number, stId: string) => {
    setFgBranches(prev => prev.map((b, idx) => {
      if (idx === bi) {
        const has = b.stationIds.includes(stId);
        return { ...b, stationIds: has ? b.stationIds.filter(x => x !== stId) : [...b.stationIds, stId] };
      }
      // Keep station unique across branches of the same new group
      return { ...b, stationIds: b.stationIds.filter(x => x !== stId) };
    }));
  };

  return (
    <div className="col" id="view-scenario-studio" style={{ gap: compact ? 10 : 14 }}>
      {!compact ? pageTitle(
        fr ? 'Studio Flux & Scénarios Multi-Leviers' : 'Flow & Multi-Lever Scenario Studio',
        fr
          ? 'Construisez vos 15 topologies sur postes existants (T0 & Simulation), comparez vos scénarios A/B/C côte à côte et vérifiez la cohérence mathématique en direct.'
          : 'Build all 15 line topologies over existing stations (T0 & Simulation), compare Scenario A/B/C side-by-side, and verify mathematical consistency live.',
        'studio',
      ) : null}

      <MathConsistencyBadge future={sim} />

      <div className="kpi-grid">
        <Kpi label={fr ? 'Mode d’édition' : 'Editing Mode'} value={sim ? 'Simulation' : (fr ? `Mesuré ${project.phaseLabel ?? 'T0'}` : `Measured ${project.phaseLabel ?? 'T0'}`)} tone={sim ? 'good' : undefined} />
        <Kpi label={fr ? 'Goulot Poste / Topologie' : 'Effective Station Bottleneck'} value={fmt(topo.effectiveBottleneckSec)} sub={topo.bottleneckLabel} />
        <Kpi label={fr ? 'Groupes de flux' : 'Flow Groups'} value={String(activeFlowGroups.length)} sub={activeConwip ? `CONWIP W=${activeConwip}` : (fr ? 'Flux ouvert' : 'Open flow')} />
        <Kpi label={fr ? 'Scénarios nommés' : 'Named Scenarios'} value={String(k.simScenarios?.length ?? 0)} />
      </div>

      {/* Section 1: Multi-Lever Named Scenarios Comparator */}
      <Card
        id="studio-scenarios-card"
        title={fr ? '1. Scénarios Multi-Leviers (A / B / C) — Comparateur Côte à Côte' : '1. Multi-Lever Scenarios (A / B / C) — Side-by-Side Comparator'}
        actions={
          <div className="row wrap" style={{ gap: 6 }}>
            <input
              id="in-new-sim-scenario-name"
              type="text"
              placeholder={fr ? 'Nom du scénario (ex. Scénario B Cible)…' : 'Scenario name (e.g. Scenario B Target)…'}
              value={newScName}
              onChange={e => setNewScName(e.target.value)}
              style={{ width: 200 }}
            />
            <button
              id="btn-create-sim-scenario-fork"
              type="button"
              className="btn sm primary"
              onClick={() => {
                const name = newScName.trim() || `${fr ? 'Scénario' : 'Scenario'} ${String.fromCharCode(65 + (k.simScenarios?.length ?? 1))}`;
                store.commit(p => ({ ...p, kaizen: createSimScenario(p.kaizen, name, true) }));
                setNewScName('');
              }}
            >
              + {fr ? 'Dupliquer actuel' : 'Fork current'}
            </button>
            <button
              id="btn-create-sim-scenario-blank"
              type="button"
              className="btn sm"
              onClick={() => {
                const name = newScName.trim() || `${fr ? 'Scénario' : 'Scenario'} ${String.fromCharCode(65 + (k.simScenarios?.length ?? 1))}`;
                store.commit(p => ({ ...p, kaizen: createSimScenario(p.kaizen, name, false) }));
                setNewScName('');
              }}
            >
              + {fr ? 'Vierge' : 'Blank'}
            </button>
          </div>
        }
      >
        <div className="tablewrap">
          <table className="t" id="table-sim-scenarios">
            <thead>
              <tr>
                <th>{fr ? 'Scénario' : 'Scenario'}</th>
                <th className="num">{fr ? 'Goulot Op. (mach. incl.)' : 'Op. Bottleneck (mach. incl.)'}</th>
                <th className="num">LBE %</th>
                <th className="num">Lead Time</th>
                <th className="num">DES (pcs/h)</th>
                <th className="num">CapEx</th>
                <th className="num">ROI / an</th>
                <th className="num">{fr ? 'Loi de Little' : "Little's Law"}</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {scenarioSummaries.map(s => {
                const isActive = (k.activeSimScenarioId === s.scenarioId) || (!k.simScenarios?.length && s.scenarioId === '__current_flat');
                return (
                  <tr key={s.scenarioId} style={isActive ? { background: 'var(--accent-soft)' } : undefined}>
                    <td>
                      <div className="row" style={{ gap: 6, alignItems: 'center' }}>
                        <b>{s.name}</b>
                        {isActive ? <span className="badge accent">{fr ? 'Actif' : 'Active'}</span> : null}
                      </div>
                    </td>
                    <td className="num mono">{fmt(s.bottleneckSec)}</td>
                    <td className="num mono">{s.lbePct.toFixed(1)}%</td>
                    <td className="num mono">{fmt(s.leadTimeSec)}</td>
                    <td className="num mono">{s.desThroughputPerHour.toFixed(1)}</td>
                    <td className="num mono">{fmtCurrency(s.totalCapex, project.costing?.currency ?? 'EUR')}</td>
                    <td className="num mono">
                      {fmtCurrency(s.annualSavings, project.costing?.currency ?? 'EUR')}
                      {s.machineCapacitySavings > 1 ? (
                        <div className="small muted">+{fmtCurrency(s.machineCapacitySavings, project.costing?.currency ?? 'EUR')} mach.</div>
                      ) : null}
                    </td>
                    <td className="num">
                      {(() => {
                        const lErr = s.consistency.littleRelErrorPct;
                        const lTone = lErr < 3 ? 'good' : lErr < 10 ? 'warn' : 'bad';
                        return (
                          <span
                            className={`badge ${lTone} mono`}
                            style={{ fontSize: 10 }}
                            title={fr ? 'Loi de Little : WIP = Débit × Lead Time · écart < 3 % = certifié' : "Little's Law: WIP = Throughput × Lead Time · gap < 3% = certified"}
                          >
                            Little {lErr.toFixed(1)}%
                          </span>
                        );
                      })()}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        {!isActive && s.scenarioId !== '__current_flat' ? (
                          <button type="button" className="btn sm primary" onClick={() => store.commit(p => ({ ...p, kaizen: switchSimScenario(p.kaizen, s.scenarioId) }))}>
                            {fr ? 'Activer' : 'Activate'}
                          </button>
                        ) : null}
                        {s.scenarioId !== '__current_flat' ? (
                          <button type="button" className="btn sm ghost" aria-label={`Delete ${s.name}`} onClick={() => store.commit(p => ({ ...p, kaizen: deleteSimScenario(p.kaizen, s.scenarioId) }))}>
                            ✕
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {(k.pdca?.length ?? 0) > 0 ? (
          <div className="col" style={{ marginTop: 10, gap: 4 }}>
            <div className="small muted" style={{ fontWeight: 700 }}>
              {fr ? 'Cartes PDCA activées dans le scénario actif :' : 'PDCA actions enabled in the active scenario:'}
            </div>
            <div className="row wrap" style={{ gap: 6 }}>
              {k.pdca!.map(act => (
                <label key={act.id} className="badge" style={{ cursor: 'pointer', gap: 5, display: 'inline-flex', alignItems: 'center' }}>
                  <input
                    type="checkbox"
                    checked={act.enabled}
                    onChange={e => store.commit(p => {
                      const nextPdca = (p.kaizen.pdca ?? []).map(a => (a.id === act.id ? { ...a, enabled: e.target.checked } : a));
                      return { ...p, kaizen: syncActiveSimScenario({ ...p.kaizen, active: true, pdca: nextPdca }) };
                    })}
                  />
                  <span>{act.title}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null}
      </Card>

      {/* Section 2: Topology Builder over Existing Stations (T0 & Sim) */}
      <Card
        id="studio-topology-card"
        title={fr ? `2. Constructeur de Topologies & Flux sur Postes Existants (${sim ? 'Simulation' : `Mesuré ${project.phaseLabel ?? 'T0'}`})` : `2. Topology & Flow Builder over Existing Stations (${sim ? 'Simulation' : `Measured ${project.phaseLabel ?? 'T0'}`})`}
        actions={
          <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
            <label className="row" style={{ gap: 4, alignItems: 'center', fontSize: 12 }}>
              <span>CONWIP W:</span>
              <input
                id="in-studio-conwip"
                type="number"
                min={0}
                max={200}
                style={{ width: 92 }}
                value={activeConwip ?? ''}
                placeholder={fr ? 'Ouvert' : 'Open'}
                onChange={e => {
                  const raw = e.target.value.trim();
                  if (!raw || Number(raw) <= 0) commitConwip(null);
                  else commitConwip(Math.max(1, Math.round(Number(raw))));
                }}
              />
            </label>
          </div>
        }
      >
        <div className="col" style={{ gap: 10 }}>
          {/* 1-click 15-family presets */}
          <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
            <span className="small muted" style={{ fontWeight: 700 }}>{fr ? 'Presets 1-clic :' : '1-Click Presets:'}</span>
            <button type="button" className="btn sm" onClick={() => applyPreset('or')}>⑂ {fr ? 'Ligne en T (OU)' : 'T-Line (OR)'}</button>
            <button type="button" className="btn sm" onClick={() => applyPreset('twin')}>⑂ {fr ? 'Lignes Jumelles (//)' : 'Twin Lines (//)'}</button>
            <button type="button" className="btn sm" onClick={() => applyPreset('and_join')}>⑂ {fr ? 'Ligne en Y (ET Kitting)' : 'Y-Line (AND Join)'}</button>
            <button type="button" className="btn sm" onClick={() => applyPreset('and_split')}>⑂ {fr ? 'Désassemblage DLBP (Split)' : 'DLBP Disassembly (Split)'}</button>
            <button type="button" className="btn sm" onClick={() => applyPreset('conwip')}>🔄 {fr ? 'Boucle CONWIP' : 'CONWIP Loop'}</button>
          </div>

          {/* Live visual topology preview */}
          <FlowGraphPreview stations={allStations} flowGroups={activeFlowGroups} conwip={activeConwip} />

          {/* Existing FlowGroups list */}
          {activeFlowGroups.length > 0 ? (
            <div className="col" style={{ gap: 6 }}>
              {activeFlowGroups.map(fg => (
                <div key={fg.id} className="row wrap" style={{ justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 6 }}>
                  <div className="row wrap" style={{ gap: 6, alignItems: 'center' }}>
                    <span className="badge info mono">{fg.kind}</span>
                    <b>{fg.name}</b>
                    <span className="small muted">
                      {fg.branches.map(b => `${b.name} (${b.stationIds.map(id => allStations.find(s => s.id === id)?.code ?? id).join('→')}${b.flowShare ? ` · ${Math.round(b.flowShare * 100)}%` : b.qtyPerUnit ? ` · ×${b.qtyPerUnit}` : ''})`).join(' | ')}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn sm ghost"
                    onClick={() => commitFlowGroups(activeFlowGroups.filter(x => x.id !== fg.id))}
                  >
                    ✕ {fr ? 'Supprimer' : 'Remove'}
                  </button>
                </div>
              ))}
            </div>
          ) : null}

          {/* Builder form for grouping existing stations into 2..N branches */}
          <div style={{ border: '1px dashed var(--border)', borderRadius: 8, padding: 10 }}>
            <div className="row wrap" style={{ gap: 8, alignItems: 'center', marginBottom: 8 }}>
              <input
                id="in-studio-fg-name"
                type="text"
                placeholder={fr ? 'Nom du groupe de flux…' : 'Flow group name…'}
                value={fgName}
                onChange={e => setFgName(e.target.value)}
                style={{ width: 200 }}
              />
              <Seg
                label="Flow group kind"
                value={fgKind}
                onChange={v => {
                  setFgKind(v);
                  const isOr = v === 'or_parallel' || v === 'parallel_lines';
                  setFgBranches(prev => prev.map(b => ({ ...b, weight: isOr ? Math.round(100 / prev.length) : 1 })));
                }}
                options={[
                  { v: 'or_parallel', l: fr ? 'OU (÷ débit)' : 'OR (÷ flow)' },
                  { v: 'parallel_lines', l: fr ? 'Jumelles (//)' : 'Twin Lines (//)' },
                  { v: 'and_assembly', l: fr ? 'ET Kitting' : 'AND Kitting' },
                  { v: 'and_split', l: fr ? 'ET Désassemblage' : 'AND Split (DLBP)' },
                ]}
              />
              <button
                type="button"
                className="btn sm"
                onClick={() => setFgBranches(prev => [...prev, { name: `Branche ${String.fromCharCode(65 + prev.length)}`, stationIds: [], weight: fgKind === 'or_parallel' || fgKind === 'parallel_lines' ? 25 : 1 }])}
              >
                + {fr ? 'Branche' : 'Branch'}
              </button>
              <button id="btn-studio-add-fg" type="button" className="btn sm primary" onClick={handleAddFlowGroup}>
                ✓ {fr ? 'Créer le groupe' : 'Create group'}
              </button>
            </div>
            <div className="col" style={{ gap: 6 }}>
              {fgBranches.map((br, bi) => (
                <div key={bi} className="row wrap" style={{ gap: 6, alignItems: 'center', padding: '4px 6px', background: 'var(--bg-subtle)', borderRadius: 6 }}>
                  <input
                    type="text"
                    value={br.name}
                    onChange={e => setFgBranches(prev => prev.map((x, i) => (i === bi ? { ...x, name: e.target.value } : x)))}
                    style={{ width: 120 }}
                  />
                  <label className="row" style={{ gap: 4, alignItems: 'center', fontSize: 11 }}>
                    <span>{fgKind === 'or_parallel' || fgKind === 'parallel_lines' ? '%' : 'qty'}:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      style={{ width: 52 }}
                      value={br.weight}
                      onChange={e => setFgBranches(prev => prev.map((x, i) => (i === bi ? { ...x, weight: Number(e.target.value) || 1 } : x)))}
                    />
                  </label>
                  <div className="row wrap" style={{ gap: 4, flex: 1 }}>
                    {allStations.map(s => {
                      const active = br.stationIds.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          className={`btn sm ${active ? 'primary' : 'ghost'}`}
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          onClick={() => toggleStationInBranch(bi, s.id)}
                        >
                          {s.code}
                        </button>
                      );
                    })}
                  </div>
                  {fgBranches.length > 2 ? (
                    <button type="button" className="btn sm ghost" onClick={() => setFgBranches(prev => prev.filter((_, i) => i !== bi))}>✕</button>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          {/* Station Levers ×N / Bi-Face / Rework % (works in T0 & Sim) */}
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>{fr ? 'Poste' : 'Station'}</th>
                  <th className="num" title={fr ? 'Synchronisé avec Duplicate station dans Yamazumi' : 'Synced with Duplicate station in Yamazumi'}>
                    {fr ? 'Parallèle ×N (synchro Yamazumi)' : 'Parallel ×N (Yamazumi synced)'}
                  </th>
                  <th>{fr ? 'Mode (Bi-Face)' : 'Work Mode'}</th>
                  <th className="num">{fr ? 'Retouche %' : 'Rework %'}</th>
                </tr>
              </thead>
              <tbody>
                {allStations.map(st => {
                  const par = (sim ? k.stationParallel?.[st.id] : undefined) ?? st.parallelCount ?? 1;
                  const wm = (sim ? k.simWorkMode?.[st.id] : undefined) ?? st.workMode ?? 'single';
                  const rw = (sim ? k.simReworkRatePct?.[st.id] : undefined) ?? st.reworkRatePct ?? 0;
                  return (
                    <tr key={st.id}>
                      <td><b>{st.code}</b> · {st.name}</td>
                      <td className="num">
                        <input
                          type="number"
                          min={1}
                          max={64}
                          style={{ width: 56 }}
                          value={par}
                          onChange={e => {
                            const v = Math.max(1, Math.min(64, Math.round(Number(e.target.value) || 1)));
                            if (sim) {
                              store.commit(p => ({ ...p, kaizen: syncActiveSimScenario({ ...p.kaizen, stationParallel: { ...(p.kaizen.stationParallel ?? {}), [st.id]: v } }) }));
                            } else {
                              store.commit(p => ({ ...p, stations: p.stations.map(s => (s.id === st.id ? { ...s, parallelCount: v } : s)) }));
                            }
                          }}
                        />
                      </td>
                      <td>
                        <div className="row wrap" style={{ gap: 4, alignItems: 'center' }}>
                          <select
                            value={wm}
                            onChange={e => {
                              const v = e.target.value === 'multi_manned' ? 'multi_manned' : 'single';
                              if (sim) {
                                store.commit(p => ({ ...p, kaizen: syncActiveSimScenario({ ...p.kaizen, simWorkMode: { ...(p.kaizen.simWorkMode ?? {}), [st.id]: v } }) }));
                              } else {
                                store.commit(p => ({ ...p, stations: p.stations.map(s => (s.id === st.id ? { ...s, workMode: v } : s)) }));
                              }
                            }}
                          >
                            <option value="single">{fr ? 'Standard (1 op.)' : 'Single'}</option>
                            <option value="multi_manned">{fr ? 'Bi-Face (multi-op CPM)' : 'Bi-Face (multi-manned)'}</option>
                          </select>
                          {wm === 'multi_manned' && project.operators.length >= 2 ? (
                            <button
                              type="button"
                              className="btn sm ghost"
                              data-biface-split={st.id}
                              title={fr ? 'Répartir automatiquement les opérations manuelles de ce poste entre 2 opérateurs' : 'Auto-balance cyclic manual ops of this station between 2 operators'}
                              onClick={() => {
                                const stOps = project.operations
                                  .filter(o => o.scope === 'cyclic' && o.category !== 'MACHINE' && o.defaultStationId === st.id)
                                  .map(o => ({ op: o, sec: analysis.ops[o.id]?.lrt ?? analysis.ops[o.id]?.mean ?? 10 }))
                                  .sort((a, b) => b.sec - a.sec);
                                if (stOps.length < 2) {
                                  store.toast(fr ? 'Au moins 2 opérations manuelles requises sur ce poste' : 'Need at least 2 manual ops on this station');
                                  return;
                                }
                                const opA = project.operators[0]!.id;
                                const opB = project.operators.find(o => o.id !== opA && stOps.some(x => x.op.defaultOperatorId === o.id))?.id ?? project.operators[1]!.id;
                                let sumA = 0; let sumB = 0;
                                const assignments: Record<string, string> = {};
                                for (const item of stOps) {
                                  if (sumA <= sumB) { assignments[item.op.id] = opA; sumA += item.sec; }
                                  else { assignments[item.op.id] = opB; sumB += item.sec; }
                                }
                                if (sim) {
                                  store.commit(p => ({ ...p, kaizen: syncActiveSimScenario({ ...p.kaizen, moves: { ...p.kaizen.moves, ...assignments } }) }));
                                } else {
                                  store.commit(p => ({
                                    ...p,
                                    operations: p.operations.map(o => (assignments[o.id] ? { ...o, defaultOperatorId: assignments[o.id] } : o)),
                                    updatedAt: Date.now(),
                                  }));
                                }
                                store.toast(fr ? `Bi-Face réparti entre 2 opérateurs (${sumA.toFixed(1)}s / ${sumB.toFixed(1)}s)` : `Split Bi-Face across 2 operators (${sumA.toFixed(1)}s / ${sumB.toFixed(1)}s)`);
                              }}
                            >
                              {fr ? '⇄ Répartir 2 op.' : '⇄ Split 2 ops'}
                            </button>
                          ) : null}
                        </div>
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          min={0}
                          max={50}
                          style={{ width: 56 }}
                          value={rw}
                          onChange={e => {
                            const v = Math.max(0, Math.min(50, Number(e.target.value) || 0));
                            if (sim) {
                              store.commit(p => ({ ...p, kaizen: syncActiveSimScenario({ ...p.kaizen, simReworkRatePct: { ...(p.kaizen.simReworkRatePct ?? {}), [st.id]: v } }) }));
                            } else {
                              store.commit(p => ({ ...p, stations: p.stations.map(s => (s.id === st.id ? { ...s, reworkRatePct: v } : s)) }));
                            }
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </div>
  );
}

export function ScenarioStudioDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ui } = useStudy();
  if (!open) return null;
  const fr = (ui.prefs.lang ?? 'en') === 'fr';
  return (
    <div
      id="studio-drawer-backdrop"
      style={{ position: 'fixed', inset: 0, zIndex: 90, background: 'rgba(0,0,0,0.35)', display: 'flex', justifyContent: 'flex-end' }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        id="studio-drawer-panel"
        style={{
          width: 'min(760px, 92vw)',
          height: '100%',
          background: 'var(--bg)',
          borderLeft: '1px solid var(--border)',
          padding: 16,
          overflowY: 'auto',
          boxShadow: '-8px 0 32px rgba(0,0,0,0.28)',
        }}
      >
        <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{fr ? 'Studio Flux & Scénarios (Accès rapide)' : 'Flow & Scenario Studio (Quick Drawer)'}</h2>
          <button type="button" className="btn sm" onClick={onClose}>✕ {fr ? 'Fermer' : 'Close'}</button>
        </div>
        <ScenarioStudioView compact />
      </div>
    </div>
  );
}
