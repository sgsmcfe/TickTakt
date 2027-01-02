import { useMemo, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, ChartFrame, Check, Kpi, Legend, Seg, pageTitle, CAT_COLOR, Empty } from '../common';
import { Icon } from '../Icons';
import { MachineMaskPicker } from '../MachineMaskPicker';
import { YamazumiChart } from './charts';
import {
  computeYamazumi, computeOpKaizen, getOpMaskMachineIds, resolveOpMasking, wouldCreateMachineMaskCycle, addWaterSpider, moveOperation, resetKaizen,
  generateStaffingScenarios, evaluateScenario, scenarioBarKey, autoBalanceSharedZones, autoBalanceRpw,
  type YamView, type YamMetric, type YamKpis,
} from '../../engine/yamazumi';
import { computeReba, computeYamazumiErgo } from '../../engine/ergonomics';
import { checkPrecedenceViolations } from '../../engine/pert';
import { computeTakt, isTaktConfigured } from '../../engine/capacity';
import { primaryOperator, primaryStation } from '../../engine/statistics';
import { fmtInt } from '../../engine/timeFormat';
import { sortedOps, updateOperation } from '../../state/actions';
import { uid, defaultMethodology } from '../../data/defaults';
import { mudaTagLabel } from '../../utils/i18n';
import type { ErgoAssessment, KaizenSplit, KaizenState, PdcaAction, PdcaPhase, ProductVariant, StaffingScenario } from '../../types/domain';

const PHASES: PdcaPhase[] = ['P', 'D', 'C', 'A'];
const DEFAULT_ERGO: ErgoAssessment = { neck: 1, trunk: 1, legs: 1, force: 0, upperArm: 1, lowerArm: 1, wrist: 1, coupling: 0, activity: 0 };
const REBA_PRESETS: { key: 'neutral' | 'light' | 'heavy' | 'critical'; label: string; ergo: ErgoAssessment }[] = [
  { key: 'neutral', label: 'Neutral', ergo: { neck: 1, trunk: 1, legs: 1, force: 0, upperArm: 1, lowerArm: 1, wrist: 1, coupling: 0, activity: 0 } },
  { key: 'light', label: 'Light reach', ergo: { neck: 1, trunk: 2, legs: 1, force: 0, upperArm: 2, lowerArm: 1, wrist: 1, coupling: 0, activity: 1 } },
  { key: 'heavy', label: 'Heavy bend', ergo: { neck: 2, trunk: 3, legs: 2, force: 1, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 1, activity: 1 } },
  { key: 'critical', label: 'Critical lift', ergo: { neck: 2, trunk: 4, legs: 2, force: 2, upperArm: 4, lowerArm: 2, wrist: 2, coupling: 2, activity: 1 } },
];

export function YamazumiView() {
  const { project, ui, store } = useStudy();
  const a = useAnalysis(); const fmt = useFmt();
  const [view, setView] = useState<YamView>('operator');
  const [metric, setMetric] = useState<YamMetric>('lrt');
  const [off, setOff] = useState(true);
  const [machine, setMachine] = useState<boolean>(true);
  const [variantMode, setVariantMode] = useState<'weighted' | 'peak' | string>('weighted');
  const [branchBasis, setBranchBasis] = useState<'piece' | 'local'>('piece');
  const [colorByErgo, setColorByErgo] = useState(false);
  const [expandedPdcaOps, setExpandedPdcaOps] = useState<string | null>(null);
  const [expandedErgoOpId, setExpandedErgoOpId] = useState<string | null>(null);
  const [selOps, setSelOps] = useState<string[]>([]);
  const [minOps, setMinOps] = useState(1);
  const [maxOps, setMaxOps] = useState(() => Math.max(4, project.operators.length + 1));

  const k = project.kaizen;
  const future = k.active;
  const cycleRegime = ui.cycleRegime;
  const amortizePieces = project.methodology?.amortizeByStudyPieces === true;
  const showMachine = machine;
  const scenarios = k.scenarios ?? [];
  const activeScenario = future && k.activeScenarioId ? scenarios.find(s => s.id === k.activeScenarioId) : undefined;
  const hasOrFlow = (future && k.simFlowGroups !== undefined ? (k.simFlowGroups ?? []) : (project.flowGroups ?? [])).some(g => g.kind === 'or_parallel' || g.kind === 'parallel_lines');

  const cur = useMemo(() => computeYamazumi(project, { view, metric, includeOffCycle: off, showMachine, variantMode: 'off', cycleRegime, branchBasis }, a), [project, view, metric, off, showMachine, cycleRegime, branchBasis, a]);
  const fut = useMemo(() => computeYamazumi(project, { view, metric, includeOffCycle: off, showMachine, future: true, scenario: activeScenario, variantMode, cycleRegime, branchBasis }, a), [project, view, metric, off, showMachine, activeScenario, variantMode, cycleRegime, branchBasis, a]);
  const shown = future ? fut : cur;
  const totalMachineWait = useMemo(() => shown.bars.reduce((s, b) => s + b.machineWait, 0), [shown]);
  const hasParallelMasking = useMemo(() => shown.bars.some(b => b.maskedManual > 0 || b.machineWait > 0), [shown]);
  const ergoColors = useMemo(() => {
    if (!colorByErgo) return undefined;
    const map: Record<string, string> = {};
    for (const op of project.operations) map[op.id] = op.ergo ? computeReba(op.ergo).color : '#57534e';
    return map;
  }, [colorByErgo, project.operations]);
  const ergoExposure = useMemo(() => computeYamazumiErgo(project, shown), [project, shown]);
  const takt = computeTakt(project.takt);
  const taktOk = isTaktConfigured(project.takt) || (activeScenario !== undefined && activeScenario.taktSeconds > 0);
  const [quickTakt, setQuickTakt] = useState('');
  const effectiveTakt = taktOk ? (shown.kpis.taktSec > 0 ? shown.kpis.taktSec : (activeScenario && activeScenario.taktSeconds > 0 ? activeScenario.taktSeconds : takt.taktSec)) : 0;
  const effectiveTarget = effectiveTakt * (project.takt.targetCyclePct / 100);
  const applyQuickTakt = () => {
    const n = Number(quickTakt);
    if (!Number.isFinite(n) || n <= 0) return;
    store.commit(p => ({ ...p, takt: { ...p.takt, mode: 'direct', taktSeconds: n, configured: true } }), 'yam:takt');
    setQuickTakt('');
  };

  const opName = (id: string) => project.operations.find(o => o.id === id)?.name ?? id;
  const setK = (fn: (kz: KaizenState) => KaizenState) => store.commit(p => ({ ...p, kaizen: fn(p.kaizen) }));

  const barOptions = activeScenario
    ? Array.from({ length: activeScenario.operatorCount }, (_, i) => ({ id: scenarioBarKey(i + 1), name: `Operator ${i + 1}` }))
    : [...(view === 'operator' ? project.operators.map(o => ({ id: o.id, name: o.name })) : project.stations.map(s => ({ id: s.id, name: s.name }))), ...k.virtualBars];
  const barName = (id?: string) => barOptions.find(b => b.id === id)?.name ?? (id === '__off_station' ? 'Off-Station' : '—');

  const simOps = useMemo(() => sortedOps(project).filter(o => (off || o.scope === 'cyclic') && (showMachine || o.category !== 'MACHINE' || o.scope === 'off_cycle')), [project, off, showMachine]);
  const previews = useMemo(() => simOps.map(op => ({ op, p: computeOpKaizen(project, op, metric, a, true) })), [project, simOps, metric, a]);
  const totals = useMemo(() => previews.reduce((acc, x) => ({
    before: acc.before + x.p.beforeSec,
    nva: acc.nva + x.p.nvaSec,
    after: acc.after + x.p.afterSec,
    gain: acc.gain + x.p.gainSec,
    pdca: acc.pdca + x.p.pdcaGainSec,
  }), { before: 0, nva: 0, after: 0, gain: 0, pdca: 0 }), [previews]);

  const scenarioEvals = useMemo(() => scenarios.map(sc => evaluateScenario(project, sc, { metric, includeOffCycle: off, showMachine }, a)), [project, scenarios, metric, off, showMachine, a]);

  /* ---- scenario helpers ---- */
  const updateScenario = (id: string, fn: (s: StaffingScenario) => StaffingScenario) => {
    setK(kz => ({ ...kz, scenarios: (kz.scenarios ?? []).map(s => (s.id === id ? fn(s) : s)) }));
  };
  const assignOp = (opId: string, barKey: string) => {
    if (activeScenario) {
      updateScenario(activeScenario.id, s => ({ ...s, moves: { ...s.moves, [opId]: barKey } }));
    } else {
      setK(kz => {
        const moves = { ...kz.moves };
        if (barKey) moves[opId] = barKey; else delete moves[opId];
        return { ...kz, active: true, moves };
      });
    }
  };
  const setOpSplit = (opId: string, split: KaizenSplit | undefined) => {
    if (activeScenario) {
      updateScenario(activeScenario.id, s => {
        const next = { ...(s.splits ?? {}) };
        if (split) next[opId] = split; else delete next[opId];
        return { ...s, splits: next };
      });
    } else {
      setK(kz => {
        const next = { ...(kz.splits ?? {}) };
        if (split) next[opId] = split; else delete next[opId];
        return { ...kz, splits: next };
      });
    }
  };
  const autoGenerateScenarios = () => {
    if (scenarios.length > 0 && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(fr ? 'Remplacer les scénarios Shojinka existants ?' : 'Replace existing Shojinka scenarios?')) return;
    const raw = generateStaffingScenarios(project, maxOps, { metric, includeOffCycle: off, showMachine }, a);
    const generated = minOps > 1 ? raw.filter(s => s.operatorCount >= minOps) : raw;
    if (!generated.length) return;
    setK(kz => ({ ...kz, active: true, scenarios: generated, activeScenarioId: undefined }));
    store.toast(fr ? `${generated.length} scénarios Shojinka générés — cliquez une ligne pour prévisualiser` : `${generated.length} Shojinka scenarios generated — click any row to preview`);
  };
  const addCustomScenario = () => {
    const cnt = Math.min(12, scenarios.length + 1);
    const single = generateStaffingScenarios(project, cnt, { metric, includeOffCycle: off, showMachine }, a).at(-1);
    const sc: StaffingScenario = single
      ? { ...single, id: uid('sc'), name: `Custom · ${cnt} Op${cnt > 1 ? 's' : ''}` }
      : { id: uid('sc'), name: `Custom · ${cnt} Op${cnt > 1 ? 's' : ''}`, operatorCount: cnt, taktSeconds: takt.taktSec || 30, moves: {} };
    setK(kz => ({ ...kz, active: true, scenarios: [...(kz.scenarios ?? []), sc], activeScenarioId: sc.id }));
  };
  const duplicateScenario = (sc: StaffingScenario) => {
    const copy: StaffingScenario = { ...sc, id: uid('sc'), name: `${sc.name} (copy)`, moves: { ...sc.moves }, splits: sc.splits ? { ...sc.splits } : undefined };
    setK(kz => ({ ...kz, scenarios: [...(kz.scenarios ?? []), copy], activeScenarioId: copy.id }));
  };
  const deleteScenario = (id: string) => {
    setK(kz => ({ ...kz, scenarios: (kz.scenarios ?? []).filter(s => s.id !== id), activeScenarioId: kz.activeScenarioId === id ? undefined : kz.activeScenarioId }));
  };

  /* ---- PDCA helpers ---- */
  const addPdcaAction = (partial: Partial<PdcaAction> = {}) => {
    const bnBar = fut.bars.find(b => b.key === fut.kpis.bottleneckKey) ?? fut.bars[0];
    const defaultOpId = bnBar?.segments.slice().sort((x, y) => y.sec - x.sec)[0]?.operationId ?? project.operations[0]?.id;
    const act: PdcaAction = {
      id: uid('pdca'), title: fr ? 'Nouvelle action Kaizen' : 'New Kaizen action', phase: 'P', owner: '', dueDate: '',
      operationIds: defaultOpId ? [defaultOpId] : [], reductionMode: 'sec', reductionValue: 2, enabled: true, note: '', ...partial,
    };
    setK(kz => ({ ...kz, active: true, pdca: [...(kz.pdca ?? []), act] }));
  };
  const updatePdca = (id: string, patch: Partial<PdcaAction>) => {
    setK(kz => ({ ...kz, pdca: (kz.pdca ?? []).map(x => (x.id === id ? { ...x, ...patch } : x)) }));
  };
  const deletePdca = (id: string) => {
    setK(kz => ({ ...kz, pdca: (kz.pdca ?? []).filter(x => x.id !== id) }));
  };
  const togglePdcaOp = (actId: string, opId: string) => {
    setK(kz => ({
      ...kz,
      pdca: (kz.pdca ?? []).map(x => {
        if (x.id !== actId) return x;
        const has = x.operationIds.includes(opId);
        return { ...x, operationIds: has ? x.operationIds.filter(i => i !== opId) : [...x.operationIds, opId] };
      }),
    }));
  };

  const pdcaList = k.pdca ?? [];
  const phaseCounts = PHASES.map(ph => `${ph}:${pdcaList.filter(x => x.phase === ph).length}`).join(' · ');

  const fr = ui.prefs.lang === 'fr';
  return (
    <div id="view-yamazumi">
      {pageTitle(
        fr ? 'Yamazumi & Équilibrage (Line Balance)' : 'Yamazumi & Line Balance',
        fr ? 'Charge empilée par opérateur ou poste face au Takt — simulation isolée, scénarios Shojinka & PDCA' : 'Stacked work content per operator or station versus takt — with Kaizen future-state simulation, flexible staffing scenarios & PDCA',
        'yamazumi',
      )}
      {!taktOk ? (
        <div className="card" id="banner-yamazumi-takt-unset" style={{ borderColor: 'var(--warn)', background: 'rgba(245, 158, 11, 0.12)', marginBottom: 12 }}>
          <div className="card-b row wrap" style={{ padding: '8px 12px', fontSize: 12, gap: 8 }}>
            <b className="row" style={{ color: 'var(--warn)', gap: 5 }}>
              <Icon name="alert" size={14} /> {fr ? 'Takt non défini — la ligne Takt est masquée tant que la cadence cible n’est pas saisie' : 'Takt time not set — Takt line is hidden until a target pace is entered'}
            </b>
            <span className="spacer" />
            <label className="row small" style={{ gap: 6 }}>
              <span>{fr ? 'Définir Takt (s)' : 'Set Takt (s)'}</span>
              <input
                id="in-yamazumi-quick-takt"
                type="number"
                min={0.5}
                step="0.5"
                placeholder="25"
                style={{ width: 80 }}
                value={quickTakt}
                onChange={e => setQuickTakt(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') applyQuickTakt(); }}
              />
              <button type="button" className="btn sm primary" id="btn-yamazumi-quick-takt" onClick={applyQuickTakt}>
                {fr ? 'Appliquer' : 'Apply'}
              </button>
            </label>
          </div>
        </div>
      ) : null}
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <Seg label={fr ? 'Vue Yamazumi' : 'Yamazumi view'} value={view} onChange={v => { setView(v); if (v === 'station' && activeScenario) setK(kz => ({ ...kz, activeScenarioId: undefined })); }} options={[{ v: 'operator', l: fr ? 'Par opérateur' : 'By Operator' }, { v: 'station', l: fr ? 'Par poste' : 'By Station' }]} />
        <Seg label={fr ? 'Régime cycle' : 'Cycle regime'} value={cycleRegime} onChange={v => store.setUiFlag({ cycleRegime: v })} options={[{ v: 'first', l: fr ? '1er cycle' : '1st cycle' }, { v: 'steady', l: fr ? '2e+ stabilisé' : '2nd+ steady' }]} />
        <Seg label={fr ? 'Métrique' : 'Metric'} value={metric} onChange={setMetric} options={[{ v: 'lrt', l: 'LRT' }, { v: 'lrt_var', l: 'LRT + Variation' }, { v: 'mean', l: fr ? 'Moyenne' : 'Mean' }, { v: 'max', l: 'Max' }]} />
        <Check id="chk-yam-offcycle" checked={off} onChange={setOff} label={fr ? 'Inclure hors-cycle' : 'Include off-cycle'} />
        <Check checked={showMachine} onChange={setMachine} label={fr ? 'Temps machine' : 'Show machine time'} />
        <Check id="chk-yam-ergo" checked={colorByErgo} onChange={setColorByErgo} label={<span className="row" style={{ gap: 4 }}><Icon name="ergo" size={13} /> {fr ? 'Ergonomie REBA' : 'REBA Ergonomics'}</span>} />
        <Check id="chk-yam-piece-basis" checked={amortizePieces}
          onChange={b => store.commit(p => ({ ...p, methodology: { ...defaultMethodology(), ...(p.methodology ?? {}), amortizeByStudyPieces: b } }))}
          label={fr ? `Amortir cycliques partiels (${a.studyPieces} pcs)` : `Amortize partial cyclic (${a.studyPieces} pcs)`} />
        {(project.variants?.length ?? 0) > 0 ? (
          <label className="row small" style={{ gap: 6 }}>
            <span className="muted">Mix</span>
            <select id="sel-variant-mode" value={variantMode} onChange={e => setVariantMode(e.target.value)}>
              <option value="weighted">{fr ? 'Mix pondéré' : 'Weighted Mix'}</option>
              <option value="peak">{fr ? 'Pire cas (Peak)' : 'Worst-case Peak'}</option>
              {(project.variants ?? []).map(v => <option key={v.id} value={v.id}>{v.code} — {v.name} ({v.mixPct}%)</option>)}
            </select>
          </label>
        ) : null}
        {hasOrFlow ? (
          <Seg label={fr ? 'Base branche' : 'Branch basis'} value={branchBasis} onChange={setBranchBasis} options={[{ v: 'piece', l: fr ? 'Base pièce' : 'Per-piece basis' }, { v: 'local', l: fr ? 'Cycle branche' : 'Branch cycle' }]} />
        ) : null}
        <span className="spacer" />
        {future ? (
          <span className="badge accent" id="badge-yam-sim-active" title={fr ? 'Mode Simulation actif (bascule globale en haut)' : 'Simulation mode active (global toggle in header)'}>
            Simulation
          </span>
        ) : null}
      </div>
      {!future && taktOk && cur.kpis.bottleneckSec > effectiveTakt + 0.05 ? (
        <div className="card" id="banner-yam-sim-cta" style={{ borderColor: 'var(--accent)', background: 'var(--accent-soft)', marginBottom: 12 }}>
          <div className="card-b row wrap" style={{ padding: '8px 12px', fontSize: 12, gap: 8 }}>
            <b style={{ color: 'var(--accent)' }}>
              {fr
                ? `Goulot (${fmt(cur.kpis.bottleneckSec)}) > Takt (${fmt(effectiveTakt)}) — passez en Simulation pour rééquilibrer les tâches sans modifier vos mesures.`
                : `Bottleneck (${fmt(cur.kpis.bottleneckSec)}) > Takt (${fmt(effectiveTakt)}) — switch to Simulation to rebalance tasks without altering measured data.`}
            </b>
            <span className="spacer" />
            <button type="button" className="btn sm primary" id="btn-yam-enter-sim" onClick={() => store.setSimulationMode(true)}>
              {fr ? 'Passer en Simulation →' : 'Switch to Simulation →'}
            </button>
          </div>
        </div>
      ) : null}
      <div className="kpis kpis-6">
        <KpiCompare
          label={fr ? 'Goulot' : 'Bottleneck'}
          a={cur.kpis}
          b={fut.kpis}
          k="bottleneckSec"
          fmt={fmt}
          future={future}
          lowerBetter
          fr={fr}
          tone={shown.kpis.bottleneckSec > effectiveTakt && effectiveTakt > 0 ? 'bad' : 'good'}
          subExtra={(() => {
            const reg = fr
              ? `${cycleRegime === 'first' ? '1er cycle' : '2e+ stabilisé'} · ${showMachine ? 'machine incl.' : 'op. seul'}`
              : `${cycleRegime === 'first' ? '1st cycle' : '2nd+ steady'} · ${showMachine ? 'machine incl.' : 'op. only'}`;
            const opBn = shown.kpis.operatorBottleneckSec ?? shown.kpis.bottleneckSec;
            return showMachine && opBn < shown.kpis.bottleneckSec - 0.05 ? `${fr ? 'Op. seul' : 'Op. only'} ${fmt(opBn)} · ${reg}` : reg;
          })()}
        />
        <KpiCompare label={fr ? 'Équilibrage (LBE)' : 'Line balance eff.'} a={cur.kpis} b={fut.kpis} k="lbePct" fmt={v => `${v.toFixed(1)}%`} future={future} fr={fr} />
        <KpiCompare label={fr ? 'Effectif théorique' : 'Headcount (theoretical)'} a={cur.kpis} b={fut.kpis} k="headcountRaw" fmt={v => v.toFixed(2)} future={future} lowerBetter fr={fr} />
        <KpiCompare label={fr ? 'Part Valeur Ajoutée' : 'Value-added share'} a={cur.kpis} b={fut.kpis} k="vaPct" fmt={v => `${v.toFixed(1)}%`} future={future} fr={fr} />
        <KpiCompare label={fr ? 'Barres > Takt' : 'Bars over takt'} a={cur.kpis} b={fut.kpis} k="barsOverTakt" fmt={v => String(v)} future={future} lowerBetter fr={fr} />
        <Kpi label={fr ? 'Potentiel Muda + var.' : 'Muda + variation potential'} value={fmt(cur.kpis.savingsSec)} />
      </div>
      <Card title={future ? (activeScenario ? `${fr ? 'Scénario' : 'Scenario'} : ${activeScenario.name} — Takt ${fmt(effectiveTakt)} (${fr ? 'glisser les segments' : 'drag segments between bars'})` : (fr ? 'Yamazumi État Futur (glisser les segments entre barres)' : 'Future State Yamazumi (drag segments between bars)')) : (fr ? 'Yamazumi État Actuel (Mesuré)' : 'Current State Yamazumi')}
        actions={(() => {
          const supportHasCyclic = project.operators.some(o => o.role === 'support' && shown.bars.some(b => b.key === o.id && (b.va + b.nnva + b.muda) > 0.05));
          return (hasOrFlow || activeScenario || totalMachineWait > 0.01 || supportHasCyclic || (shown.kpis.bottleneckLabel && shown.kpis.bottleneckKind !== 'serial')) ? (
          <div className="row wrap" style={{ gap: 6 }}>
            {supportHasCyclic ? (
              <span className="badge warn" id="badge-yam-support-cyclic" title={fr ? 'Un opérateur Sup (Water Spider) conserve du travail cyclique : réaffectez ses opérations cycliques ou passez-le en Line.' : 'A Sup (Water Spider) operator still has cyclic work assigned: reassign cyclic ops or switch role to Line.'}>
                ⚠ {fr ? 'Sup chargé en cyclique' : 'Support op has cyclic work'}
              </span>
            ) : null}
            {hasOrFlow ? (
              <span
                className={`badge ${branchBasis === 'piece' ? 'warn' : 'info'}`}
                id="badge-yam-branch-basis"
                title={branchBasis === 'piece'
                  ? (fr ? 'Mode Base pièce : chaque opération sur branche parallèle OU est pondérée par sa part de flux (ex. ÷2 sur 50%/50%) pour comparer au Takt ligne. Basculez sur « Cycle branche » pour voir les temps locaux ×1.' : 'Per-piece basis: each OR branch operation is weighted by its flow share (e.g. ÷2 on 50%/50%) to compare against line Takt. Switch to Branch cycle for ×1 local times.')
                  : (fr ? 'Mode Cycle branche : temps locaux réels ×1 comparés au Takt branche en pointillés.' : 'Branch cycle mode: unscaled ×1 local times compared against dashed branch Takt.')}
              >
                {branchBasis === 'piece'
                  ? (fr ? 'Base pièce · OU pondéré (÷N)' : 'Per-piece · OR weighted (÷N)')
                  : (fr ? 'Cycle branche · temps locaux (×1)' : 'Branch cycle · local times (×1)')}
              </span>
            ) : null}
            {shown.kpis.bottleneckLabel && shown.kpis.bottleneckKind && shown.kpis.bottleneckKind !== 'serial' ? (
              <span className="badge accent" id="badge-yam-bottleneck-kind">{fr ? 'Goulot :' : 'Bottleneck :'} {shown.kpis.bottleneckLabel}</span>
            ) : null}
            {totalMachineWait > 0.01 ? <span className="badge" id="badge-yam-machine-wait" title={fr ? 'Temps d’attente opérateur en régime établi (2e pièce+) pendant la fin du cycle machine' : 'Steady-state (2nd piece+) operator idle time waiting for machine cycle to finish'}>{fr ? 'Attente machine :' : 'Machine wait:'} {fmt(totalMachineWait)}</span> : null}
            {activeScenario ? <button className="btn sm" id="btn-exit-scenario" onClick={() => setK(kz => ({ ...kz, activeScenarioId: undefined }))}>{fr ? '← Retour État Futur de base' : '← Back to Base Future State'}</button> : null}
          </div>
          ) : undefined;
        })()}>
        <ChartFrame name={`yamazumi-${view}-${future ? (activeScenario?.id ?? 'future') : 'current'}`}>
          <YamazumiChart id="chart-yamazumi" bars={shown.bars} taktSec={effectiveTakt} targetSec={effectiveTarget} fmt={fmt} opName={opName} highlightKey={shown.kpis.bottleneckKey} ergoColors={ergoColors}
            onDropOp={future ? (opId, bar) => (activeScenario ? assignOp(opId, bar) : setK(kz => moveOperation(kz, opId, bar))) : undefined}
            onClickSeg={opId => store.openOpClips(opId, { filter: metric === 'lrt' ? 'lrt' : metric === 'max' ? 'muda' : 'all' })} />
        </ChartFrame>
        <Legend items={colorByErgo
          ? [{ label: fr ? 'REBA 1–3 Faible' : 'REBA 1–3 Low', color: '#0d7f4d' }, { label: fr ? 'REBA 4–7 Moyen' : 'REBA 4–7 Med', color: '#b45309' }, { label: fr ? 'REBA 8–10 Élevé' : 'REBA 8–10 High', color: '#c2410c' }, { label: fr ? 'REBA ≥11 Critique' : 'REBA ≥11 Very High', color: '#b91c1c' }, { label: fr ? 'Non évalué' : 'Unassessed', color: '#57534e' }, { label: 'Takt', color: 'var(--takt)' }]
          : [
              { label: 'VA', color: CAT_COLOR.VA! },
              { label: 'NNVA', color: CAT_COLOR.NNVA! },
              { label: 'Muda', color: CAT_COLOR.MUDA! },
              { label: hasParallelMasking ? (fr ? 'Machine (hachuré // masqué)' : 'Machine (hatched // masked)') : 'Machine', color: CAT_COLOR.MACHINE! },
              ...(hasParallelMasking ? [{ label: fr ? 'Attente machine' : 'Machine wait', color: 'var(--text-3)' }] : []),
              { label: fr ? 'Hors-cycle (amorti)' : 'Off-cycle (amortized)', color: CAT_COLOR.OFFCYCLE! },
              { label: fr ? 'Variation (hachuré)' : 'Variation (hatched)', color: 'rgba(207,34,28,.35)' },
              { label: 'Takt', color: 'var(--takt)' },
              ...(effectiveTarget > 0 ? [{ label: fr ? `Cible ${fmt(effectiveTarget)} (85 % Takt = marge variabilité)` : `Target ${fmt(effectiveTarget)} (85% Takt buffer)`, color: 'var(--warn)' }] : []),
              { label: fr ? 'Barre rouge = dépassement Takt' : 'Red total = over Takt', color: 'var(--bad)' },
            ]} />
        {(() => {
          const unusedSts = project.stations.length > 1
            ? project.stations.filter(s => !project.operations.some(o => o.defaultStationId === s.id) && !project.observations.some(o => o.stationId === s.id))
            : [];
          const unusedOps = project.operators.length > 1
            ? project.operators.filter(op => !project.operations.some(o => o.defaultOperatorId === op.id) && !project.observations.some(o => o.operatorId === op.id))
            : [];
          if (unusedSts.length + unusedOps.length === 0) return null;
          return (
            <div className="row wrap" style={{ gap: 8, marginTop: 8, alignItems: 'center' }}>
              <span className="badge warn" id="badge-yam-empty-defaults">
                ⚠ {fr
                  ? `${unusedSts.length} poste(s) / ${unusedOps.length} opérateur(s) vides (ex. Station 1 / Operator 1)`
                  : `${unusedSts.length} empty station(s) / ${unusedOps.length} empty operator(s)`}
              </span>
              <button
                type="button"
                id="btn-clean-empty-defaults"
                className="btn sm"
                onClick={() => store.commit(p => ({
                  ...p,
                  stations: p.stations.filter(s => !unusedSts.some(u => u.id === s.id)),
                  operators: p.operators.filter(op => !unusedOps.some(u => u.id === op.id)),
                  updatedAt: Date.now(),
                }))}
              >
                {fr ? '🧹 Nettoyer vides' : '🧹 Clean empty'}
              </button>
            </div>
          );
        })()}
      </Card>
      {future ? (
        <>
          <div style={{ height: 14 }} />
          <Card title={fr ? 'Scénarios d’effectifs flexibles (Shojinka — 1 → N opérateurs)' : 'Flexible Staffing Scenarios (Shojinka — 1 → N operators)'} id="scenarios-panel" actions={
            <div className="row wrap">
              <label className="row small muted">{fr ? 'Min op.' : 'Min ops'}
                <input type="number" min={1} max={12} style={{ width: 48 }} id="in-min-ops" value={minOps} onChange={e => setMinOps(Math.min(maxOps, Math.max(1, Number(e.target.value) || 1)))} />
              </label>
              <label className="row small muted">{fr ? 'Max op.' : 'Max ops'}
                <input type="number" min={1} max={12} style={{ width: 52 }} id="in-max-ops" value={maxOps} onChange={e => setMaxOps(Math.min(12, Math.max(minOps, Number(e.target.value) || 1)))} />
              </label>
              <button className="btn sm primary" id="btn-gen-scenarios" onClick={autoGenerateScenarios}><Icon name="bolt" size={13} /> {fr ? `Auto-générer ${minOps} → ${maxOps}` : `Auto-generate ${minOps} → ${maxOps}`}</button>
              <button className="btn sm" id="btn-add-scenario" onClick={addCustomScenario}>＋ {fr ? 'Perso' : 'Custom'}</button>
              {activeScenario ? <button className="btn sm ghost" onClick={() => setK(kz => ({ ...kz, activeScenarioId: undefined }))}>{fr ? 'État Futur de base' : 'Base Future'}</button> : null}
            </div>
          }>
            {scenarioEvals.length ? (
              <div className="tablewrap" style={{ maxHeight: 300 }}>
                <table className="t" id="table-scenarios">
                  <thead><tr>
                    <th>{fr ? 'Scénario (cliquer pour prévisualiser)' : 'Scenario (click to preview & edit)'}</th><th className="num">{fr ? 'Op.' : 'Ops'}</th><th className="num">{fr ? 'Takt cible (s)' : 'Target Takt (s)'}</th><th className="num">{fr ? 'Goulot' : 'Bottleneck'}</th><th className="num">LBE %</th>
                    <th className="num">Pcs / h</th><th className="num">{fr ? 'Pcs / poste' : 'Pcs / shift'}</th><th className="num">{fr ? 'Pcs / sem.' : 'Pcs / week'}</th><th />
                  </tr></thead>
                  <tbody>
                    {scenarioEvals.map(ev => {
                      const sc = ev.scenario;
                      const sel = activeScenario?.id === sc.id;
                      return (
                        <tr key={sc.id} className={sel ? 'sel' : ''} data-scenario-row={sc.id} style={{ cursor: 'pointer' }}
                          onClick={() => setK(kz => ({ ...kz, active: true, activeScenarioId: sc.id }))}>
                          <td onClick={e => e.stopPropagation()}>
                            <div className="row" style={{ gap: 6 }}>
                              <input type="radio" name="active-scenario" checked={sel} aria-label={`Select ${sc.name}`} onChange={() => setK(kz => ({ ...kz, active: true, activeScenarioId: sc.id }))} />
                              <input type="text" value={sc.name} style={{ width: 150 }} aria-label="Scenario name" onChange={e => updateScenario(sc.id, s => ({ ...s, name: e.target.value }))} />
                            </div>
                          </td>
                          <td className="num"><b>{sc.operatorCount}</b></td>
                          <td className="num" onClick={e => e.stopPropagation()}>
                            <input type="number" min={0} step="0.5" style={{ width: 68 }} aria-label={`Target Takt ${sc.name}`} data-scenario-takt={sc.id}
                              value={sc.taktSeconds} onChange={e => updateScenario(sc.id, s => ({ ...s, taktSeconds: Math.max(0, Number(e.target.value) || 0) }))} />
                          </td>
                          <td className="num" style={{ fontWeight: 700, color: ev.overTakt ? 'var(--bad)' : 'var(--ok)' }}>{fmt(ev.yam.kpis.bottleneckSec)}</td>
                          <td className="num">{ev.yam.kpis.lbePct.toFixed(1)}%</td>
                          <td className="num">{fmtInt(ev.perHourNet)}</td>
                          <td className="num">{fmtInt(ev.perShiftNet)}</td>
                          <td className="num">{fmtInt(ev.weeklyNet)}</td>
                          <td onClick={e => e.stopPropagation()}>
                            <button type="button" className="btn sm ghost" title={fr ? 'Dupliquer' : 'Duplicate scenario'} onClick={() => duplicateScenario(sc)}>⧉</button>
                            <button type="button" className="btn sm ghost" title={fr ? 'Supprimer' : 'Delete scenario'} onClick={() => deleteScenario(sc.id)}>✕</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <Empty>{fr ? <>Cliquez sur <b>Auto-générer 1 → {maxOps}</b> pour calculer des scénarios d’équilibrage pour 1, 2, 3… opérateurs.</> : <>Click <b>Auto-generate 1 → {maxOps}</b> to build optimally balanced line configurations for 1, 2, 3… operators using your Kaizen Future times.</>}</Empty>}
          </Card>

          <div style={{ height: 14 }} />
          <Card
            title={activeScenario ? `${fr ? 'Simulation Kaizen' : 'Kaizen simulation'} — ${activeScenario.name} (${fr ? 'Avant / NVA / Après' : 'Before / NVA / After'})` : (fr ? 'Simulation Kaizen — Avant / NVA / Après' : 'Kaizen simulation — Before / NVA / After')}
            id="kaizen-panel"
            actions={
              <button
                className="btn sm danger"
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(fr ? 'Réinitialiser toutes les simulations Kaizen ?' : 'Reset all Kaizen simulation changes?')) return;
                  setK(() => resetKaizen());
                }}
              >
                {fr ? 'Réinitialiser l’état futur' : 'Reset future state'}
              </button>
            }
          >
            <div className="row wrap" style={{ marginBottom: 10 }}>
              {!activeScenario ? (
                <>
                  <button type="button" className="btn" id="btn-autobalance-rpw" data-tip={fr ? 'Répartit les opérations entre tous les opérateurs/postes (y compris virtuels) en respectant l’ordre PERT' : 'Balances operations across all operators/stations (incl. virtual) while respecting PERT precedence'} onClick={() => store.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: true, moves: autoBalanceRpw(p, { view, metric, targetTaktSec: effectiveTarget > 0 ? effectiveTarget : effectiveTakt, includeOffCycle: off, showMachine }, a) } }))}><Icon name="scale" size={14} /> {fr ? 'Équilibrage auto (RPW + PERT)' : 'Auto-balance (RPW + PERT)'}</button>
                  <button type="button" className="btn" id="btn-water-spider" data-tip={fr ? 'Délègue les tâches hors-cycle (ravitaillement) à un approvisionneur dédié (Water Spider)' : 'Moves off-cycle replenishment tasks to a dedicated Water Spider'} onClick={() => store.commit(p => ({ ...p, kaizen: addWaterSpider(p, view) }))}><Icon name="route" size={14} /> {fr ? 'Ajouter Water Spider (hors-cycle)' : 'Add Water Spider (move all off-cycle tasks)'}</button>
                  <button type="button" className="btn" onClick={() => setK(kz => ({ ...kz, virtualBars: [...kz.virtualBars, { id: `vb-${Date.now().toString(36)}`, name: `${fr ? (view === 'operator' ? 'Nouvel opérateur' : 'Nouveau poste') : (view === 'operator' ? 'New operator' : 'New station')} ${kz.virtualBars.length + 1}` }] }))}>＋ {fr ? (view === 'operator' ? 'Opérateur virtuel' : 'Poste virtuel') : `Virtual ${view}`}</button>
                </>
              ) : null}
              <Check id="chk-eliminate-muda" checked={k.eliminateMuda} onChange={b => setK(kz => ({ ...kz, eliminateMuda: b }))} label={fr ? 'Éliminer les opérations Muda' : 'Eliminate Muda operations'} />
              <Check checked={k.eliminateVariation} onChange={b => setK(kz => ({ ...kz, eliminateVariation: b }))} label={fr ? 'Éliminer variabilité (LRT seul)' : 'Eliminate variation (LRT only)'} />
            </div>
            {!activeScenario && project.stations.length ? (
              <div className="col" style={{ gap: 8, marginBottom: 10 }}>
                <div className="row wrap" id="parallel-stations-bar" style={{ background: 'var(--panel-2)', padding: 8, borderRadius: 6 }}>
                  <span className="small muted" title={fr ? 'Synchronisé avec Parallèle ×N du Studio Flux & Scénarios' : 'Synced with Flow Studio Parallel ×N'}>
                    <b>{fr ? 'Doubler un poste (parallèle ×N, synchro Studio) :' : 'Duplicate station (parallel, synced with Studio ×N):'}</b>
                  </span>
                  {project.stations.map(st => {
                    const n = Math.max(1, Math.floor((k.stationParallel?.[st.id] ?? st.parallelCount) ?? 1));
                    const opts = Array.from(new Set([1, 2, 3, 4, 6, 8, 10, 12, n])).sort((a, b) => a - b);
                    return (
                      <span key={st.id} className="row small" style={{ gap: 4, background: 'var(--panel)', padding: '2px 7px', borderRadius: 6, border: '1px solid var(--border)' }}>
                        <span className="dot" style={{ background: st.color }} />
                        <span>{st.code}</span>
                        <select aria-label={`Parallel count ${st.name}`} data-parallel-station={st.id} value={n} style={{ padding: '1px 4px' }}
                          onChange={e => {
                            const v = Math.max(1, Number(e.target.value) || 1);
                            setK(kz => {
                              const sp = { ...(kz.stationParallel ?? {}) };
                              if (v <= 1) delete sp[st.id]; else sp[st.id] = v;
                              return { ...kz, stationParallel: sp };
                            });
                          }}>
                          {opts.map(x => <option key={x} value={x}>×{x}</option>)}
                        </select>
                        {n > 1 ? <button type="button" className="btn sm ghost" data-parallel-pdca={st.id} title="Add PDCA action for this parallel station"
                          onClick={() => store.addPdcaAction({
                            title: `Duplicate station ${st.name} (×${n} parallel)`,
                            source: 'yamazumi',
                            operationIds: project.operations.filter(o => o.defaultStationId === st.id).map(o => o.id),
                            reductionMode: 'sec',
                            reductionValue: 0,
                            simLink: { kind: 'station_parallel', refId: st.id, meta: `×${n} ${st.code}` },
                            note: `Balance load with ×${n} identical ${st.name} stations`,
                          })}>+ PDCA</button> : null}
                      </span>
                    );
                  })}
                </div>
                <details open={project.stations.length * project.operators.length <= 24 || project.stations.some(s => (s.sharedOperatorIds?.length ?? 0) >= 2)}>
                  <summary className="small muted" style={{ cursor: 'pointer', padding: '4px 8px', background: 'var(--panel-2)', borderRadius: 6 }}>
                    <b title={fr ? 'Zone partagée (Baton Zone) : 2 opérateurs voisins s’entraident (ex. OP1 32 s + OP2 24 s avec Takt 28 s → OP2 absorbe 4 s, les deux passent à 28 s)' : 'Shared Baton Zone: adjacent operators flex-share tasks (e.g. OP1 32s + OP2 24s at Takt 28s → OP2 absorbs 4s, both hit 28s)'}>⇄ Shared Baton Zones ({project.stations.filter(s => (s.sharedOperatorIds?.length ?? 0) >= 2).length} active)</b>
                  </summary>
                  <div className="row wrap" id="shared-stations-bar" style={{ background: 'var(--panel-2)', padding: 8, borderRadius: '0 0 6px 6px', marginTop: 2 }}>
                    {project.stations.map(st => {
                      const shared = st.sharedOperatorIds ?? [];
                      return (
                        <span key={st.id} className="row small" style={{ gap: 4, background: 'var(--panel)', padding: '2px 7px', borderRadius: 6, border: shared.length >= 2 ? '1px solid var(--accent)' : '1px solid var(--border)' }}>
                          <span className="dot" style={{ background: st.color }} />
                          <b>{st.code}</b>
                          {project.operators.map(o => {
                            const on = shared.includes(o.id);
                            return (
                              <button key={o.id} type="button" className={`chip ${on ? 'on' : ''}`} data-shared-st={`${st.id}:${o.id}`}
                                style={{ fontSize: 10.5, padding: '1px 5px' }}
                                onClick={() => store.commit(p => ({
                                  ...p,
                                  stations: p.stations.map(x => {
                                    if (x.id !== st.id) return x;
                                    const cur = x.sharedOperatorIds ?? [];
                                    const next = on ? cur.filter(id => id !== o.id) : [...cur, o.id];
                                    return { ...x, sharedOperatorIds: next.length ? next : undefined };
                                  }),
                                }))}>
                                {o.code || o.name.slice(0, 4)}
                              </button>
                            );
                          })}
                        </span>
                      );
                    })}
                    {project.stations.some(s => (s.sharedOperatorIds?.length ?? 0) >= 2) ? (
                      <button type="button" className="btn sm primary" id="btn-autobalance-shared"
                        onClick={() => store.commit(p => ({ ...p, kaizen: { ...p.kaizen, active: true, moves: autoBalanceSharedZones(p, { metric, includeOffCycle: off }, a) } }))}>
                        <Icon name="bolt" size={13} /> Auto-balance shared zones
                      </button>
                    ) : null}
                  </div>
                </details>
              </div>
            ) : null}
            {(() => {
              if (view !== 'operator') return null;
              const barRank: Record<string, number> = {};
              if (activeScenario) {
                for (let i = 1; i <= activeScenario.operatorCount; i++) barRank[scenarioBarKey(i)] = i - 1;
              } else {
                project.operators.forEach((o, i) => { barRank[o.id] = i; });
              }
              const opToBar: Record<string, string> = {};
              for (const op of project.operations) {
                if (op.scope !== 'cyclic') continue;
                opToBar[op.id] = activeScenario ? (activeScenario.moves[op.id] || scenarioBarKey(1)) : (k.moves[op.id] || primaryOperator(project, op) || '');
              }
              const vList = checkPrecedenceViolations(project, opToBar, barRank, barName, future);
              if (!vList.length) return null;
              return (
                <div id="yam-pert-violations" style={{ background: 'var(--muda-soft)', border: '1px solid var(--muda)', borderRadius: 4, padding: '8px 10px', marginBottom: 10, fontSize: 12 }}>
                  <b className="row" style={{ color: 'var(--muda-ink)', gap: 5, display: 'inline-flex' }}><Icon name="alert" size={14} /> PERT Precedence Violation ({vList.length}):</b>{' '}
                  {vList.map((v, i) => <span key={i}>{i > 0 ? ' · ' : ''}<b>{v.toName}</b> ({v.toBar}) cannot run before <b>{v.fromName}</b> ({v.fromBar})</span>)}{' '}
                  <button type="button" className="btn sm ghost" onClick={() => store.setView('pert')}>Open PERT →</button>
                </div>
              );
            })()}
            <div className="row wrap" style={{ marginBottom: 8, justifyContent: 'space-between' }}>
              <span className="small muted">{selOps.length ? `${selOps.length} ${fr ? 'opération(s) sélectionnée(s)' : 'operation(s) selected'}` : (fr ? 'Sélectionnez des lignes pour grouper en 1 action PDCA combinée' : 'Select rows to bundle into one Combined PDCA action')}</span>
              {selOps.length > 0 ? (
                <button type="button" className="btn sm primary" id="btn-yam-combined-pdca"
                  onClick={() => {
                    store.addPdcaAction({
                      title: `${fr ? 'Équilibrage / Kaizen Muda combiné' : 'Combined balance / Muda Kaizen'} (${selOps.length} ops)`,
                      source: 'yamazumi',
                      operationIds: selOps,
                      reductionMode: 'pct',
                      reductionValue: 20,
                      simLink: { kind: 'op_reduction', meta: `-20% NVA (${selOps.length} ops)` },
                    });
                    setSelOps([]);
                  }}>✅ + {fr ? 'PDCA Combiné' : 'Combined PDCA'} ({selOps.length} ops)</button>
              ) : null}
            </div>
            <div className="tablewrap" style={{ maxHeight: 420 }}><table className="t" id="table-kaizen-moves" style={{ fontSize: 12 }}>
              <thead><tr>
                <th style={{ width: 26 }}>
                  <label className="check" title={fr ? 'Tout sélectionner pour PDCA combiné' : 'Select all operations for combined PDCA'}>
                    <input type="checkbox" aria-label={fr ? 'Tout sélectionner' : 'Select all operations'}
                      checked={previews.length > 0 && previews.every(({ op }) => selOps.includes(op.id))}
                      onChange={e => setSelOps(e.target.checked ? previews.map(({ op }) => op.id) : [])} />
                  </label>
                </th>
                <th>{fr ? 'Opération' : 'Operation'}</th><th className="num">N</th><th className="num">{fr ? 'Avant' : 'Before'}</th><th className="num">NVA / Muda</th><th className="num">{fr ? 'Après' : 'After'}</th><th className="num">Δ Gain</th>
                <th className="num" title={fr ? 'Réduit uniquement la part Muda / NVA de l’opération' : 'Applies strictly to the Muda / NVA portion of the operation'}>{fr ? 'Réd. Muda (%)' : 'Reduce Muda (%)'}</th><th className="num">{fr ? 'Cible (s)' : 'Target (s)'}</th><th>{fr ? 'Affectation future' : 'Future assignment'}</th><th>⚙ // Mach</th><th>{fr ? 'Scinder (2)' : 'Split (2)'}</th>
              </tr></thead>
              <tbody>
                {previews.map(({ op, p }) => {
                  const curKey = activeScenario
                    ? (activeScenario.moves[op.id] || scenarioBarKey(1))
                    : (view === 'operator' ? primaryOperator(project, op) : (op.scope === 'off_cycle' ? '__off_station' : primaryStation(project, op)));
                  const effectiveKey = activeScenario ? curKey : (k.moves[op.id] ?? curKey);
                  const split = activeScenario ? activeScenario.splits?.[op.id] : k.splits?.[op.id];
                  const otherBars = barOptions.filter(b => b.id !== effectiveKey);
                  const isVa = op.scope === 'cyclic' && op.category === 'VA';
                  const stObj = project.stations.find(s => s.id === primaryStation(project, op));
                  const sharedOps = (stObj?.sharedOperatorIds?.length ?? 0) >= 2 ? stObj!.sharedOperatorIds! : undefined;
                  const machineOps = project.operations.filter(x => x.id !== op.id && x.scope === 'cyclic' && x.category === 'MACHINE' && !wouldCreateMachineMaskCycle(project.operations, op.id, x.id));
                  const mCfg = resolveOpMasking(project, op, true);
                  const curMachIds = mCfg && mCfg.ratio > 0 ? mCfg.machineOpIds : [];
                  const curMachId = curMachIds[0] ?? '';
                  const curEveryK = mCfg?.everyK ?? (mCfg && mCfg.ratio > 0 ? Math.max(1, Math.round(1 / mCfg.ratio)) : 1);
                  const checked = selOps.includes(op.id);
                  const st = a.ops[op.id];
                  const offSt = a.offCycle[op.id];
                  const hasPartial = op.scope === 'cyclic' && amortizePieces && st && st.refPieces > 0 && st.pieceCount < st.refPieces;
                  return (
                    <tr key={op.id}>
                      <td>
                        <label className="check">
                          <input type="checkbox" aria-label={`Select ${op.name}`} checked={checked}
                            onChange={e => setSelOps(cur => (e.target.checked ? [...new Set([...cur, op.id])] : cur.filter(x => x !== op.id)))} />
                        </label>
                      </td>
                      <td>
                        <span className={`badge ${op.scope === 'off_cycle' ? '' : op.category.toLowerCase()}`}>{op.scope === 'off_cycle' ? 'OFF' : op.category}</span>{' '}
                        {op.name}
                        {mCfg && mCfg.ratio > 0 ? <span className="badge" style={{ marginLeft: 4 }} title="Runs in masked time during machine op">{mCfg.everyK && mCfg.everyK > 1 ? `masked 1/${mCfg.everyK}` : mCfg.ratio < 0.999 ? `masked ${Math.round(mCfg.ratio * 100)}%` : 'masked'}</span> : null}
                        {sharedOps ? <span className="badge" style={{ marginLeft: 4, borderColor: 'var(--accent)', color: 'var(--accent)' }} title="Shared Baton Zone station">⇄ Shared</span> : null}
                        {((st?.obsCount ?? 0) > 0 || (offSt?.n ?? 0) > 0) ? (
                          <button type="button" className="btn sm ghost" style={{ marginLeft: 4 }} data-yam-clips={op.id}
                            title={`Watch ${st?.obsCount ?? offSt?.n ?? 0} take(s)`}
                            onClick={() => store.openOpClips(op.id, { filter: metric === 'lrt' ? 'lrt' : 'all' })}>▶</button>
                        ) : null}
                        <button type="button" className={`chip ${op.fixedStation ? 'on' : ''}`} style={{ marginLeft: 4, fontSize: 10, padding: '1px 5px' }}
                          data-fixed-op={op.id}
                          title="Anchor operation to its current station/operator during RPW Auto-Balance"
                          onClick={() => store.commit(pr => updateOperation(pr, op.id, { fixedStation: !op.fixedStation }))}>
                          {op.fixedStation ? 'Fixed' : 'Pin'}
                        </button>
                      </td>
                      <td className="num" data-yam-op-pcs={op.id}>
                        {op.scope === 'off_cycle' ? (
                          <span className="small muted mono" title={`Off-cycle (${offSt?.n ?? 0} obs)`}>
                            {op.frequencyConfig?.mode === 'per_time_interval'
                              ? `/${op.frequencyConfig.timeIntervalSec}s`
                              : `1/${op.frequencyConfig?.piecesInterval ?? 1} pcs`}
                          </span>
                        ) : st ? (
                          hasPartial ? (
                            <span className="badge warn" title={`${st.pieceCount} of ${st.refPieces} study pcs (${Math.round(st.occurrenceRatio * 100)}% · ${st.obsCount} obs)`}>{st.pieceCount}/{st.refPieces} pcs</span>
                          ) : (
                            <span className="small mono" title={`${st.pieceCount} pcs (${st.obsCount} obs)`}>{st.pieceCount} pcs</span>
                          )
                        ) : (
                          <span className="small faint">0 pcs</span>
                        )}
                      </td>
                      <td className="num">{fmt(p.beforeSec)}</td>
                      <td className="num" style={{ color: p.nvaSec > 0 ? 'var(--warn)' : undefined }}>{fmt(p.nvaSec)}</td>
                      <td className="num" style={{ fontWeight: 700, color: p.gainSec > 0 ? 'var(--ok)' : undefined }}>{fmt(p.afterSec)}</td>
                      <td className="num" style={{ color: p.gainSec > 0 ? 'var(--ok)' : 'var(--text-3)' }}>{p.gainSec > 0 ? `-${fmt(p.gainSec)}` : '—'}</td>
                      <td className="num">
                        <input type="number" min={0} max={100} style={{ width: 58 }} aria-label={`Reduce % ${op.name}`} data-kaizen-pct={op.id} placeholder="0"
                          title={isVa ? 'Reduces ONLY the Muda/variation portion (pure VA untouched)' : 'Reduces the non-VA duration'}
                          value={k.reductionPct?.[op.id] ?? ''}
                          onChange={e => setK(kz => {
                            const r = { ...(kz.reductionPct ?? {}) };
                            const v = Number(e.target.value);
                            if (e.target.value === '' || !Number.isFinite(v) || v <= 0) delete r[op.id]; else r[op.id] = Math.min(100, v);
                            return { ...kz, reductionPct: r };
                          })} />
                      </td>
                      <td className="num">
                        <input type="number" min={0} style={{ width: 64 }} aria-label={`Target time ${op.name}`} placeholder="—" value={k.targetTimes[op.id] ?? ''}
                          onChange={e => setK(kz => {
                            const t = { ...kz.targetTimes }; const v = Number(e.target.value);
                            if (e.target.value === '' || !Number.isFinite(v) || v < 0) delete t[op.id]; else t[op.id] = v;
                            return { ...kz, targetTimes: t };
                          })} />
                      </td>
                      <td>
                        <div className="row wrap" style={{ gap: 4 }}>
                          <select aria-label={`Move ${op.name}`} value={activeScenario ? effectiveKey : (k.moves[op.id] ?? '')} onChange={e => assignOp(op.id, e.target.value)}>
                            {!activeScenario ? <option value="">{barName(curKey)}</option> : null}
                            {barOptions.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                          </select>
                          {!activeScenario && view === 'operator' && sharedOps ? (
                            sharedOps.map(oid => {
                              const o = project.operators.find(x => x.id === oid);
                              if (!o) return null;
                              return (
                                <button key={oid} type="button" className={`chip ${effectiveKey === oid ? 'on' : ''}`} style={{ fontSize: 10, padding: '1px 5px' }}
                                  title={`Hand off to ${o.name}`} onClick={() => assignOp(op.id, oid)}>
                                  {o.code || o.name.slice(0, 4)}
                                </button>
                              );
                            })
                          ) : null}
                        </div>
                      </td>
                      <td>
                        {op.scope === 'cyclic' && machineOps.length > 0 ? (
                          <MachineMaskPicker
                            opId={op.id}
                            opName={op.name}
                            isMachineOp={op.category === 'MACHINE'}
                            lang={ui.prefs.lang ?? 'en'}
                            selectedIds={curMachIds}
                            ratioPct={Math.round((1 / curEveryK) * 100)}
                            everyK={curEveryK}
                            triggerAttr={{ 'data-yam-mask-op': op.id }}
                            freqAttr={{ 'data-yam-mask-freq': op.id }}
                            options={machineOps.map(mx => {
                              const stM = mx.defaultStationId ? project.stations.find(s => s.id === mx.defaultStationId) : undefined;
                              return {
                                id: mx.id,
                                code: mx.code,
                                name: mx.name,
                                stationLabel: stM ? (stM.code || stM.name) : undefined,
                                stationColor: stM?.color,
                                durationSec: a.ops[mx.id]?.lrt ?? mx.manualLrtOverrideSec,
                              };
                            })}
                            onChangeIds={nextIds => {
                              if (nextIds.length === 0) {
                                store.setKaizenMaskedOverride(op.id, getOpMaskMachineIds(op).length > 0 ? { machineOpId: op.maskedByMachineOpId ?? '', ratio: 0 } : null);
                              } else {
                                store.setKaizenMaskedOverride(op.id, {
                                  machineOpId: nextIds[0]!,
                                  ...(nextIds.length > 1 ? { machineOpIds: nextIds } : {}),
                                  everyK: curEveryK,
                                  ratio: +(1 / curEveryK).toFixed(4),
                                });
                              }
                            }}
                            onChangeEveryK={ek => {
                              if (!curMachId) return;
                              store.setKaizenMaskedOverride(op.id, {
                                machineOpId: curMachId,
                                ...(curMachIds.length > 1 ? { machineOpIds: curMachIds } : {}),
                                everyK: ek,
                                ratio: +(1 / ek).toFixed(4),
                              });
                            }}
                          />
                        ) : <span className="small faint">—</span>}
                      </td>
                      <td>
                        {split ? (
                          <div className="col" style={{ gap: 4 }}>
                            <div className="row wrap" style={{ gap: 4 }}>
                              <input type="text" style={{ width: 96 }} aria-label={`Task 1 name ${op.name}`} value={split.part1Name ?? `${op.name} (1/2)`}
                                onChange={e => setOpSplit(op.id, { ...split, part1Name: e.target.value })} />
                              <span className="small muted">{100 - split.secondPct}%</span>
                            </div>
                            <div className="row wrap" style={{ gap: 4 }}>
                              <input type="text" style={{ width: 96 }} aria-label={`Task 2 name ${op.name}`} value={split.part2Name ?? `${op.name} (2/2)`}
                                onChange={e => setOpSplit(op.id, { ...split, part2Name: e.target.value })} />
                              <select aria-label={`Split target ${op.name}`} value={split.targetBar} onChange={e => setOpSplit(op.id, { ...split, targetBar: e.target.value })}>
                                {otherBars.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                              </select>
                              <input type="number" min={1} max={99} style={{ width: 46 }} aria-label={`Split % ${op.name}`} value={split.secondPct}
                                onChange={e => setOpSplit(op.id, { ...split, secondPct: Math.min(99, Math.max(1, Number(e.target.value) || 50)) })} />
                              <span className="small muted">%</span>
                              <button type="button" className="btn sm" data-split-pdca={op.id} title="Create a PDCA action for this split"
                                onClick={() => store.addPdcaAction({
                                  title: `Split "${op.name}" → "${split.part1Name || 'Part 1'}" + "${split.part2Name || 'Part 2'}" (${split.secondPct}% → ${barName(split.targetBar)})`,
                                  source: 'yamazumi',
                                  operationIds: [op.id],
                                  reductionMode: 'sec',
                                  reductionValue: 0,
                                  simLink: { kind: 'op_split', refId: op.id, meta: `Split ${split.secondPct}% → ${barName(split.targetBar)}` },
                                  note: `Rebalance ${split.secondPct}% to ${barName(split.targetBar)}`,
                                })}>+ PDCA</button>
                              <button type="button" className="btn sm ghost" title="Remove split" onClick={() => setOpSplit(op.id, undefined)}>✕</button>
                            </div>
                          </div>
                        ) : (
                          <div className="row" style={{ gap: 4 }}>
                            <button type="button" className="btn sm" data-split-op={op.id} disabled={!otherBars.length}
                              onClick={() => setOpSplit(op.id, { part1Name: `${op.name} — Part 1`, part2Name: `${op.name} — Part 2`, targetBar: otherBars[0]!.id, secondPct: 50 })}><Icon name="scissors" size={12} /> Split 2 tasks</button>
                            <button type="button" className="btn sm ghost" title="Add PDCA action for this operation"
                              onClick={() => store.addPdcaAction({ title: `Improve "${op.name}"`, source: 'yamazumi', operationIds: [op.id], reductionMode: 'pct', reductionValue: 30, simLink: { kind: 'op_reduction', refId: op.id, meta: '-30% NVA' } })}>+ PDCA</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ fontWeight: 700, background: 'var(--panel-2)' }}>
                  <td />
                  <td>Total ({previews.length} ops)</td>
                  <td className="num">{a.studyPieces} pcs</td>
                  <td className="num">{fmt(totals.before)}</td>
                  <td className="num" style={{ color: 'var(--warn)' }}>{fmt(totals.nva)}</td>
                  <td className="num" style={{ color: 'var(--ok)' }}>{fmt(totals.after)}</td>
                  <td className="num" style={{ color: 'var(--ok)' }}>-{fmt(totals.gain)}</td>
                  <td colSpan={5} className="small muted">{totals.pdca > 0 ? `incl. -${fmt(totals.pdca)} from simulated PDCA actions` : ''}</td>
                </tr>
              </tfoot>
            </table></div>
            {!activeScenario && k.virtualBars.length ? <div className="row wrap" style={{ marginTop: 8 }}>{k.virtualBars.map(v => <span key={v.id} className="chip">{v.name}<button className="btn sm ghost" aria-label={`Remove ${v.name}`} onClick={() => setK(kz => ({ ...kz, virtualBars: kz.virtualBars.filter(x => x.id !== v.id), moves: Object.fromEntries(Object.entries(kz.moves).filter(([, b]) => b !== v.id)) }))}>✕</button></span>)}</div> : null}
          </Card>

          <div style={{ height: 14 }} />
          <Card title={`${fr ? 'Plan d’action PDCA' : 'PDCA Action Plan'} (${pdcaList.length})`} id="pdca-panel" actions={
            <div className="row wrap">
              <span className="small muted mono">{phaseCounts}</span>
              <button type="button" className="btn sm" id="btn-yam-open-pdca" onClick={() => store.setView('pdca')}>{fr ? 'Ouvrir PDCA & ROI →' : 'Open Master PDCA & ROI →'}</button>
              <button className="btn sm primary" id="btn-add-pdca" onClick={() => addPdcaAction()}>＋ {fr ? 'Ajouter action PDCA' : 'Add PDCA Action'}</button>
            </div>
          }>
            {pdcaList.length ? (
              <div className="col" style={{ gap: 8 }}>
                {pdcaList.map(act => (
                  <div key={act.id} className="card" style={{ boxShadow: 'none', padding: 10 }} data-pdca-id={act.id}>
                    <div className="row wrap">
                      <Check checked={act.enabled} onChange={b => updatePdca(act.id, { enabled: b })} label={<span className="small">Sim</span>} />
                      <Seg<PdcaPhase> label="PDCA phase" value={act.phase} onChange={ph => updatePdca(act.id, { phase: ph })} options={PHASES.map(ph => ({ v: ph, l: ph }))} />
                      <input type="text" className="grow" aria-label={fr ? 'Titre action PDCA' : 'PDCA title'} value={act.title} onChange={e => updatePdca(act.id, { title: e.target.value })} placeholder={fr ? 'Titre de l’action…' : 'Action title…'} />
                      <input type="text" style={{ width: 110 }} aria-label={fr ? 'Responsable' : 'Owner'} value={act.owner} onChange={e => updatePdca(act.id, { owner: e.target.value })} placeholder={fr ? 'Responsable' : 'Owner'} />
                      <input type="text" style={{ width: 126, minWidth: 126 }} aria-label={fr ? 'Échéance' : 'Due date'} value={act.dueDate} onChange={e => updatePdca(act.id, { dueDate: e.target.value })} placeholder={fr ? 'AAAA-MM-JJ' : 'YYYY-MM-DD'} />
                      <select aria-label="Target Muda" value={act.mudaTagId ?? ''} onChange={e => updatePdca(act.id, { mudaTagId: e.target.value || undefined })}>
                        <option value="">— Muda —</option>
                        {project.mudaTags.map(m => <option key={m.id} value={m.id}>{mudaTagLabel(m.name, ui.prefs.lang)}</option>)}
                      </select>
                      <input type="number" min={0} step="0.5" style={{ width: 64 }} aria-label="PDCA reduction value" data-pdca-val={act.id}
                        value={act.reductionValue} onChange={e => updatePdca(act.id, { reductionValue: Math.max(0, Number(e.target.value) || 0) })} />
                      <select aria-label="Reduction unit" value={act.reductionMode} onChange={e => updatePdca(act.id, { reductionMode: e.target.value as 'sec' | 'pct' })}>
                        <option value="sec">s</option><option value="pct">%</option>
                      </select>
                      <button type="button" className="btn sm" onClick={() => setExpandedPdcaOps(expandedPdcaOps === act.id ? null : act.id)}>
                        Ops ({act.operationIds.length})
                      </button>
                      <button type="button" className="btn sm ghost" aria-label={fr ? 'Supprimer action PDCA' : 'Delete PDCA action'} onClick={() => deletePdca(act.id)}>✕</button>
                    </div>
                    {expandedPdcaOps === act.id ? (
                      <div className="row wrap" style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
                        <span className="small muted">{fr ? 'Opérations liées :' : 'Linked operations:'}</span>
                        {simOps.map(op => (
                          <button key={op.id} type="button" className={`chip ${act.operationIds.includes(op.id) ? 'on' : ''}`} data-pdca-op={`${act.id}:${op.id}`} onClick={() => togglePdcaOp(act.id, op.id)}>
                            {op.name}
                          </button>
                        ))}
                      </div>
                    ) : act.operationIds.length ? (
                      <div className="small faint" style={{ marginTop: 4 }}>{fr ? 'Liée à :' : 'Linked to:'} {act.operationIds.map(opName).join(', ')}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : <Empty>{fr ? <>Aucune action PDCA — cliquez sur <b>＋ Ajouter action PDCA</b> pour lier des améliorations aux opérations et simuler le gain.</> : <>No PDCA actions yet — click <b>＋ Add PDCA Action</b> (or <b>+ PDCA</b> on a split) to link improvements to operations and simulate their gain live.</>}</Empty>}
          </Card>
        </>
      ) : null}
      {future ? (
      <>
      <div style={{ height: 14 }} />
      <Card title={`Mixed-Model Product Variants (${(project.variants ?? []).length})`} id="variants-panel" actions={
        <button className="btn sm primary" id="btn-add-variant" onClick={() => store.commit(p => {
          const list = p.variants ?? [];
          const n = list.length + 1;
          const v: ProductVariant = { id: uid('var'), code: `V${n}`, name: `Variant ${n}`, mixPct: list.length === 0 ? 100 : 25, opMultipliers: {} };
          return { ...p, variants: [...list, v] };
        })}>＋ Add Variant</button>
      }>
        {(project.variants ?? []).length ? (
          <div className="col" style={{ gap: 10 }}>
            <div className="tablewrap" style={{ maxHeight: 280 }}>
              <table className="t" id="table-variants">
                <thead><tr><th>Code</th><th>Variant Name</th><th className="num">Mix %</th><th>Cyclic Op Multipliers (0=skip, 1=base)</th><th /></tr></thead>
                <tbody>
                  {(project.variants ?? []).map(v => (
                    <tr key={v.id} data-variant-id={v.id}>
                      <td><input type="text" style={{ width: 64 }} value={v.code} aria-label="Variant code"
                        onChange={e => store.commit(p => ({ ...p, variants: (p.variants ?? []).map(x => x.id === v.id ? { ...x, code: e.target.value } : x) }))} /></td>
                      <td><input type="text" style={{ width: 140 }} value={v.name} aria-label="Variant name"
                        onChange={e => store.commit(p => ({ ...p, variants: (p.variants ?? []).map(x => x.id === v.id ? { ...x, name: e.target.value } : x) }))} /></td>
                      <td className="num"><input type="number" min={0} max={100} step={5} style={{ width: 68 }} value={v.mixPct} aria-label="Mix %"
                        onChange={e => store.commit(p => ({ ...p, variants: (p.variants ?? []).map(x => x.id === v.id ? { ...x, mixPct: Math.max(0, Number(e.target.value) || 0) } : x) }))} /></td>
                      <td>
                        <div className="row wrap" style={{ gap: 6 }}>
                          {sortedOps(project).filter(o => o.scope === 'cyclic').map(op => {
                            const mult = v.opMultipliers?.[op.id] ?? 1;
                            return (
                              <label key={op.id} className="row small" style={{ gap: 3, background: 'var(--panel-2)', padding: '2px 6px', borderRadius: 4 }}>
                                <span>{op.code || op.name}:</span>
                                <input type="number" min={0} max={5} step={0.1} style={{ width: 52, padding: '1px 3px' }} value={mult}
                                  aria-label={`${v.code} ${op.name} multiplier`}
                                  onChange={e => store.commit(p => ({
                                    ...p,
                                    variants: (p.variants ?? []).map(x => x.id === v.id ? {
                                      ...x,
                                      opMultipliers: { ...(x.opMultipliers ?? {}), [op.id]: Math.max(0, Number(e.target.value) || 0) },
                                    } : x),
                                  }))} />
                              </label>
                            );
                          })}
                        </div>
                      </td>
                      <td>
                        <button type="button" className="btn sm ghost" aria-label={`Delete variant ${v.code}`}
                          onClick={() => store.commit(p => ({ ...p, variants: (p.variants ?? []).filter(x => x.id !== v.id) }))}>✕</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Whisker bars on Yamazumi show each station/operator’s min–max range across variants; use the <b>Mix</b> selector above to toggle between Weighted Mix, Worst-case Peak, or an individual variant.
            </p>
          </div>
        ) : <Empty>Define product variants (e.g. Standard vs Option Pack) with mix % and per-operation time multipliers (<code>0</code> = absent, <code>1.4</code> = +40% work) to analyze mixed-model Yamazumi.</Empty>}
      </Card>
      </>
      ) : null}

      {colorByErgo ? (
        <>
          <div style={{ height: 14 }} />
          <Card title="REBA Ergonomic Exposure by Operator / Station" id="ergo-exposure-panel" flush>
            <div className="tablewrap" style={{ border: 0 }}>
              <table className="t" id="table-ergo-exposure">
                <caption className="visually-hidden">REBA ergonomic exposure by operator or station</caption>
                <thead><tr><th scope="col">Bar</th><th scope="col" className="num">Assessed Ops</th><th scope="col" className="num">Time-Weighted REBA</th><th scope="col" className="num">Peak REBA</th><th scope="col" className="num">High-Risk Time (REBA ≥ 8)</th><th scope="col">Flag</th></tr></thead>
                <tbody>
                  {ergoExposure.map(er => (
                    <tr key={er.barKey}>
                      <td><b>{er.label}</b></td>
                      <td className="num">{er.assessedCount}</td>
                      <td className="num mono">{er.assessedCount > 0 ? er.timeWeightedReba.toFixed(1) : '—'}</td>
                      <td className="num mono"><b>{er.peakReba > 0 ? er.peakReba : '—'}</b></td>
                      <td className="num">{er.highRiskSec > 0 ? fmt(er.highRiskSec) : '0s'}</td>
                      <td>
                        {er.warning
                          ? <span className="badge bad">High Risk{er.highRiskOps.length ? `: ${er.highRiskOps.join(', ')}` : ''}</span>
                          : er.assessedCount > 0 ? <span className="badge good">OK</span> : <span className="badge">Unassessed</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ borderTop: '1px solid var(--border)', padding: '10px 14px', background: 'var(--panel-2)' }}>
              <b className="small">Quick Posture Scoring &amp; Fine-Tuning (REBA · Manual Operations)</b>
            </div>
            <div className="tablewrap" style={{ border: 0 }}>
              <table className="t" id="table-ergo-ops" data-sticky-cols="2">
                <caption className="visually-hidden">Quick REBA posture scoring and fine-tuning per manual operation</caption>
                <thead><tr><th scope="col" style={{ width: 48 }}>#</th><th scope="col">Operation</th><th scope="col">REBA Score</th><th scope="col">1-Click Posture Preset</th><th scope="col">Fine-tune</th><th scope="col" /></tr></thead>
                <tbody>
                  {sortedOps(project).filter(o => o.category !== 'MACHINE' && !(o.scope === 'off_cycle' && o.frequencyConfig?.mode === 'per_changeover')).map((op, idx) => {
                    const curErgo = op.ergo ?? DEFAULT_ERGO;
                    const curReba = op.ergo ? computeReba(op.ergo) : undefined;
                    const expanded = expandedErgoOpId === op.id;
                    const setField = (field: keyof ErgoAssessment, val: number) =>
                      store.commit(pr => updateOperation(pr, op.id, { ergo: { ...(op.ergo ?? DEFAULT_ERGO), [field]: val } }), `ergo:${op.id}:${field}`);
                    return (
                      <tr key={op.id} data-ergo-row={op.id}>
                        <td className="mono small muted">#{idx + 1}</td>
                        <td>
                          {op.code ? <span className="badge mono faint" style={{ marginRight: 4 }}>{op.code}</span> : null}
                          <b>{op.name}</b>
                          {expanded ? (
                            <div className="row wrap" style={{ gap: 6, marginTop: 6 }}>
                              {([
                                ['neck', 'Neck', 1, 3],
                                ['trunk', 'Trunk', 1, 5],
                                ['legs', 'Legs', 1, 4],
                                ['force', 'Load', 0, 3],
                                ['upperArm', 'UpperArm', 1, 6],
                                ['lowerArm', 'Forearm', 1, 2],
                                ['wrist', 'Wrist', 1, 3],
                                ['coupling', 'Grip', 0, 3],
                                ['activity', 'Activity', 0, 3],
                              ] as const).map(([fld, lbl, min, max]) => (
                                <label key={fld} className="small muted row" style={{ gap: 3 }}>
                                  <span>{lbl}</span>
                                  <input type="number" min={min} max={max} style={{ width: 44, padding: '1px 4px' }}
                                    aria-label={`${op.name} ${lbl}`}
                                    value={Number(curErgo[fld] ?? min)}
                                    onChange={e => setField(fld, Math.min(max, Math.max(min, Number(e.target.value) || min)))} />
                                </label>
                              ))}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          {curReba?.assessed
                            ? <span className="badge" style={{ background: curReba.color, color: '#fff', borderColor: curReba.color }}>REBA {curReba.finalScore}</span>
                            : <span className="badge">Unassessed</span>}
                        </td>
                        <td>
                          <div className="row wrap" style={{ gap: 4 }}>
                            {REBA_PRESETS.map(preset => {
                              const ps = computeReba(preset.ergo);
                              return (
                                <button key={preset.key} type="button" className="btn sm" data-ergo-preset={`${op.id}:${preset.key}`}
                                  onClick={() => store.commit(pr => updateOperation(pr, op.id, { ergo: { ...preset.ergo } }), `ergo-preset:${op.id}:${preset.key}`)}>
                                  {preset.label} ({ps.finalScore})
                                </button>
                              );
                            })}
                          </div>
                        </td>
                        <td>
                          <button type="button" className={`btn sm ${expanded ? 'primary' : ''}`} data-ergo-edit={op.id}
                            onClick={() => setExpandedErgoOpId(prev => (prev === op.id ? null : op.id))}>
                            {expanded ? 'Done' : '9 Joints'}
                          </button>
                        </td>
                        <td>
                          <button type="button" className="btn sm ghost" data-ergo-pdca={op.id}
                            onClick={() => store.addPdcaAction({
                              title: `Improve ergonomics on "${op.name}"${curReba?.assessed ? ` (REBA ${curReba.finalScore})` : ''}`,
                              source: 'ergo',
                              operationIds: [op.id],
                              reductionMode: 'pct',
                              reductionValue: 10,
                              simLink: { kind: 'ergo', refId: op.id, meta: curReba?.assessed ? `REBA ${curReba.finalScore} · -10%` : 'Ergonomics -10%' },
                            })}>+ PDCA Ergo</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      ) : null}

      <div style={{ height: 14 }} />
      <Card title={fr ? 'Détail des barres' : 'Bar details'} flush>
        <div className="tablewrap" style={{ border: 0 }}><table className="t" id="table-yamazumi"><caption className="visually-hidden">{fr ? 'Détail de charge Yamazumi par opérateur ou poste' : 'Yamazumi balance breakdown by operator or station'}</caption><thead><tr><th scope="col">{fr ? 'Barre' : 'Bar'}</th><th scope="col" className="num">VA</th><th scope="col" className="num">NNVA</th><th scope="col" className="num">Muda</th><th scope="col" className="num">Machine</th><th scope="col" className="num">{fr ? 'Hors-cycle' : 'Off-cycle'}</th><th scope="col" className="num">Variation</th><th scope="col" className="num">Total</th><th scope="col" className="num">{fr ? '% du Takt' : '% of takt'}</th></tr></thead><tbody>
          {shown.bars.map(b => {
            const refTakt = branchBasis === 'local' && b.localTaktSec ? b.localTaktSec : effectiveTakt;
            const totalVar = b.variation + (b.maskedVariationOverflow ?? 0);
            return (
              <tr key={b.key}>
                <td>
                  {b.label}
                  {branchBasis === 'piece' && b.flowShare !== undefined && b.flowShare < 0.999 ? (
                    <span className="badge mono small" style={{ marginLeft: 6 }} title={`Temps cycliques pondérés ×${b.flowShare} (branche parallèle OU)`}>
                      ×{b.flowShare}
                    </span>
                  ) : null}
                </td>
                <td className="num">{fmt(b.va)}</td><td className="num">{fmt(b.nnva)}</td><td className="num">{fmt(b.muda)}</td><td className="num">{fmt(b.machine)}</td><td className="num">{fmt(b.offCycle)}</td><td className="num">{fmt(totalVar)}</td><td className="num"><b>{fmt(b.total)}</b></td>
                <td className="num" style={{ color: refTakt > 0 && b.total > refTakt + 1e-6 ? 'var(--bad)' : undefined }} title={refTakt > 0 ? `vs ${fmt(refTakt)} (${branchBasis === 'local' && b.localTaktSec ? 'Takt branche' : 'Takt ligne'})` : undefined}>
                  {refTakt > 0 ? `${((b.total / refTakt) * 100).toFixed(0)}%` : '—'}
                </td>
              </tr>
            );
          })}
        </tbody></table></div>
      </Card>
    </div>
  );
}

function KpiCompare({ label, a, b, k, fmt, future, lowerBetter, tone, subExtra, fr }: { label: string; a: YamKpis; b: YamKpis; k: keyof YamKpis; fmt: (v: number) => string; future: boolean; lowerBetter?: boolean; tone?: 'good' | 'warn' | 'bad'; subExtra?: string; fr?: boolean }) {
  const va = Number(a[k] ?? 0); const vb = Number(b[k] ?? 0);
  if (!future) return <Kpi label={label} value={fmt(va)} tone={tone} sub={subExtra} />;
  const d = vb - va; const better = lowerBetter ? d < 0 : d > 0;
  const baseSub = `${fr ? 'actuel' : 'current'} ${fmt(va)} · Δ ${d >= 0 ? '+' : ''}${fmt(d)}`;
  return <Kpi label={label} value={fmt(vb)} tone={Math.abs(d) < 1e-9 ? undefined : better ? 'good' : 'bad'} sub={subExtra ? `${baseSub} · ${subExtra}` : baseSub} />;
}
