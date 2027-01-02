import { useStudy } from '../../state/StudyContext';
import { isTaktConfigured } from '../../engine/capacity';
import type { ViewId } from '../../state/StudyStore';

export function Phase1ProgressBanner({ activeView }: { activeView: ViewId }) {
  const { project, ui, store } = useStudy();
  if (!(ui.prefs.guidedMode ?? true)) return null;
  if (activeView !== 'layout' && activeView !== 'ops_setup' && activeView !== 'phase1') return null;

  const lang = ui.prefs.lang ?? 'en';
  const fr = lang === 'fr';
  const taktOk = isTaktConfigured(project.takt);
  const s1Done = project.stations.length > 0 && project.operators.length > 0 && taktOk;
  const s2Done = project.operations.length > 0;
  const s3Done = project.observations.length > 0;

  const steps: { id: ViewId; num: number; label: string; meta: string; done: boolean }[] = [
    {
      id: 'layout',
      num: 1,
      label: fr ? 'Plan d’atelier & Postes' : 'Shopfloor & Stations',
      meta: fr
        ? `${project.stations.length} poste(s) · ${project.operators.length} op. · ${taktOk ? `Takt ${project.takt.taktSeconds}s` : 'Takt à saisir'}`
        : `${project.stations.length} st. · ${project.operators.length} op. · ${taktOk ? `Takt ${project.takt.taktSeconds}s` : 'Takt unset'}`,
      done: s1Done,
    },
    {
      id: 'ops_setup',
      num: 2,
      label: fr ? 'Opérations & Gamme' : 'Operations & Steps',
      meta: fr ? `${project.operations.length} opération(s)` : `${project.operations.length} operation(s)`,
      done: s2Done,
    },
    {
      id: 'phase1',
      num: 3,
      label: fr ? 'Chrono Vidéo & Live' : 'Video & Live Timing',
      meta: fr ? `${project.observations.length} prise(s)` : `${project.observations.length} observation(s)`,
      done: s3Done,
    },
  ];

  return (
    <nav
      className="guided-only guided-progress-banner no-print"
      id="phase1-guided-banner"
      aria-label={fr ? 'Progression Phase 1' : 'Phase 1 progress'}
    >
      {steps.map((st, idx) => {
        const isCurrent = st.id === activeView;
        return (
          <div key={st.id} className="row" style={{ gap: 6, flex: 1, minWidth: 0 }}>
            <button
              type="button"
              id={`btn-guided-step-${st.id}`}
              className={`guided-step-btn ${isCurrent ? 'current' : ''} ${st.done ? 'done' : ''}`}
              onClick={() => store.setView(st.id)}
            >
              <span className="guided-step-num">{st.done ? '✓' : st.num}</span>
              <span className="col" style={{ gap: 0, textAlign: 'left', minWidth: 0 }}>
                <span className="guided-step-title">{st.label}</span>
                <span className="guided-step-meta">{st.meta}</span>
              </span>
            </button>
            {idx < steps.length - 1 ? <span className="guided-step-arrow" aria-hidden="true">→</span> : null}
          </div>
        );
      })}
    </nav>
  );
}
