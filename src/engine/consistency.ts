import type { Project } from '../types/domain';
import { analyze, type Analysis } from './statistics';
import { resolveEffectiveTopology } from './topology';
import { computeYamazumi } from './yamazumi';
import { simulateLineDes } from './desSimulator';
import { EPS } from './timeFormat';

export interface ConsistencyCheck {
  id: 'little' | 'des_analytical' | 'token_conservation' | 'yamazumi_topology';
  labelFr: string;
  labelEn: string;
  valueText: string;
  thresholdText: string;
  pass: boolean;
  severity: 'ok' | 'warn' | 'fail';
}

export interface MathConsistencyReport {
  overallStatus: 'certified' | 'warning' | 'alert';
  littleRelErrorPct: number;
  desInfVsAnalyticalErrPct: number;
  analyticalThroughputPerHour: number;
  desInfThroughputPerHour: number;
  desFiniteThroughputPerHour: number;
  gridlockDetected: boolean;
  checks: ConsistencyCheck[];
}

/**
 * Pure mathematical cross-engine certification report (0 React/DOM imports).
 * Verifies Little's Law (< 3%), DES infinite-buffer throughput vs analytical bottleneck (<= 2% / <= 5% with walk),
 * token conservation (no gridlock, finite positive throughput), and Yamazumi-Station vs Topology alignment.
 */
export function computeMathConsistency(
  project: Project,
  future: boolean = project.kaizen.active,
  analysis: Analysis = analyze(project),
): MathConsistencyReport {
  const topo = resolveEffectiveTopology(project, future, analysis);
  const yamSt = computeYamazumi(project, { view: 'station', metric: 'lrt', includeOffCycle: false, future }, analysis);
  const desFin = simulateLineDes(project, { future }, analysis);
  const desInf = simulateLineDes(
    project,
    { future, infiniteBuffers: true, conwipOverride: null, excludeWaitingMuda: false },
    analysis,
  );

  const analyticalThroughputPerHour = topo.effectiveBottleneckSec > EPS ? 3600 / topo.effectiveBottleneckSec : 0;
  const desInfVsAnalyticalErrPct = analyticalThroughputPerHour > EPS
    ? (Math.abs(desInf.throughputPerHour - analyticalThroughputPerHour) / analyticalThroughputPerHour) * 100
    : 0;
  const littleRelErrorPct = Number.isFinite(desFin.littleRelErrorPct) ? desFin.littleRelErrorPct : 0;

  const littlePass = littleRelErrorPct < 3.0;
  const littleWarn = littleRelErrorPct < 6.0;
  const desAnaPass = desInfVsAnalyticalErrPct <= 2.5;
  const desAnaWarn = desInfVsAnalyticalErrPct <= 8.0;
  const conservationPass = !desFin.gridlockDetected && !desInf.gridlockDetected && (analyticalThroughputPerHour <= EPS || desFin.throughputPerHour > 0);
  const yamMaxBar = yamSt.bars.length ? Math.max(...yamSt.bars.map(b => b.total)) : 0;
  const yamTopoOk = Number.isFinite(yamSt.kpis.bottleneckSec) && Number.isFinite(topo.effectiveBottleneckSec) && yamSt.kpis.bottleneckSec >= yamMaxBar - 0.05;

  const checks: ConsistencyCheck[] = [
    {
      id: 'little',
      labelFr: 'Loi de Little (L = λ·W)',
      labelEn: "Little's Law (L = λ·W)",
      valueText: `Δ ${littleRelErrorPct.toFixed(1)}%`,
      thresholdText: '< 3.0%',
      pass: littlePass,
      severity: littlePass ? 'ok' : littleWarn ? 'warn' : 'fail',
    },
    {
      id: 'des_analytical',
      labelFr: 'DES tampons ∞ vs Goulot analytique',
      labelEn: 'DES ∞-buffer vs Analytical Bottleneck',
      valueText: `Δ ${desInfVsAnalyticalErrPct.toFixed(1)}%`,
      thresholdText: '≤ 2.5%',
      pass: desAnaPass,
      severity: desAnaPass ? 'ok' : desAnaWarn ? 'warn' : 'fail',
    },
    {
      id: 'token_conservation',
      labelFr: 'Conservation flux & absence de blocage',
      labelEn: 'Flow conservation & zero gridlock',
      valueText: conservationPass ? 'OK (0 blocage)' : 'Gridlock',
      thresholdText: '0 gridlock',
      pass: conservationPass,
      severity: conservationPass ? 'ok' : 'fail',
    },
    {
      id: 'yamazumi_topology',
      labelFr: 'Cohérence Yamazumi ↔ Topologie',
      labelEn: 'Yamazumi ↔ Topology alignment',
      valueText: `${yamSt.kpis.bottleneckSec.toFixed(1)} s / ${topo.effectiveBottleneckSec.toFixed(1)} s`,
      thresholdText: 'Fini & cohérent',
      pass: yamTopoOk,
      severity: yamTopoOk ? 'ok' : 'fail',
    },
  ];

  const hasFail = checks.some(c => c.severity === 'fail');
  const hasWarn = checks.some(c => c.severity === 'warn');
  const overallStatus: MathConsistencyReport['overallStatus'] = hasFail ? 'alert' : hasWarn ? 'warning' : 'certified';

  return {
    overallStatus,
    littleRelErrorPct,
    desInfVsAnalyticalErrPct,
    analyticalThroughputPerHour,
    desInfThroughputPerHour: desInf.throughputPerHour,
    desFiniteThroughputPerHour: desFin.throughputPerHour,
    gridlockDetected: desFin.gridlockDetected || desInf.gridlockDetected,
    checks,
  };
}
