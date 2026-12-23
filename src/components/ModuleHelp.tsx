import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { MODULE_HELP } from '../data/moduleHelp';
import { useStudy } from '../state/StudyContext';
import type { ViewId } from '../state/StudyStore';

type HelpTab = 'method' | 'calc' | 'glossary';

const GITHUB_MEMOIR_BASE = 'https://github.com/sgsmcfe/TimeStudy/blob/main/docs/MEMOIRE_TECHNIQUE.md';

export function ModuleHelpButton({ viewId }: { viewId: ViewId }) {
  const { ui } = useStudy();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<HelpTab>('method');

  const lang = ui.prefs.lang === 'fr' ? 'fr' : 'en';
  const entry = MODULE_HELP[viewId];
  const loc = entry[lang];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const handleOpen = () => {
    setTab('method');
    setOpen(true);
  };

  const btnLabel = lang === 'fr' ? `Aide sur le module : ${loc.title}` : `Module help: ${loc.title}`;
  const pillarLabel =
    lang === 'fr'
      ? `Pilier ${entry.pillar}`
      : `Pillar ${entry.pillar}`;

  return (
    <>
      <button
        type="button"
        id={`btn-help-${viewId}`}
        className="help-btn no-print"
        aria-label={btnLabel}
        title={btnLabel}
        onClick={handleOpen}
      >
        ?
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="help-modal-backdrop no-print"
              onClick={(e) => {
                if (e.target === e.currentTarget) setOpen(false);
              }}
            >
              <div
                id="module-help-modal"
                className="help-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="module-help-title"
              >
                <div className="help-modal-head">
                  <div className="help-modal-title-wrap">
                    <span className="help-pillar-badge">{pillarLabel}</span>
                    <h3 id="module-help-title">{loc.title}</h3>
                  </div>
                  <button
                    type="button"
                    id="btn-close-help"
                    className="btn ghost help-close-btn"
                    aria-label={lang === 'fr' ? 'Fermer l’aide' : 'Close help'}
                    onClick={() => setOpen(false)}
                  >
                    ✕
                  </button>
                </div>

                <div className="help-tabs" role="tablist" aria-label={lang === 'fr' ? 'Sections de l’aide' : 'Help sections'}>
                  <button
                    type="button"
                    id="tab-help-method"
                    role="tab"
                    aria-selected={tab === 'method'}
                    className={`help-tab ${tab === 'method' ? 'active' : ''}`}
                    onClick={() => setTab('method')}
                  >
                    {lang === 'fr' ? '1. Méthode & Mode d’emploi' : '1. Method & How to Use'}
                  </button>
                  <button
                    type="button"
                    id="tab-help-calc"
                    role="tab"
                    aria-selected={tab === 'calc'}
                    className={`help-tab ${tab === 'calc' ? 'active' : ''}`}
                    onClick={() => setTab('calc')}
                  >
                    {lang === 'fr' ? '2. Calculs & Exemple' : '2. Formulas & Example'}
                  </button>
                  <button
                    type="button"
                    id="tab-help-glossary"
                    role="tab"
                    aria-selected={tab === 'glossary'}
                    className={`help-tab ${tab === 'glossary' ? 'active' : ''}`}
                    onClick={() => setTab('glossary')}
                  >
                    {lang === 'fr' ? '3. Glossaire & Limites' : '3. Glossary & Limits'}
                  </button>
                </div>

                <div className="help-modal-body">
                  {tab === 'method' ? (
                    <div className="help-section-stack">
                      <section className="help-block help-example">
                        <h4>{lang === 'fr' ? 'Comment l’utiliser correctement' : 'How to use this module properly'}</h4>
                        <ol className="help-example-steps">
                          {loc.howToUse.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </section>
                      <section className="help-block">
                        <h4>{lang === 'fr' ? 'Pourquoi ce module ?' : 'Why this module?'}</h4>
                        <p>{loc.why}</p>
                      </section>
                      <section className="help-block">
                        <h4>{lang === 'fr' ? 'Pourquoi ce choix méthodologique ?' : 'Why this methodological choice?'}</h4>
                        <p>{loc.whyThisWay}</p>
                      </section>
                      <section className="help-block help-dataflow">
                        <h4>{lang === 'fr' ? 'Flux de données inter-modules' : 'Cross-module data flow'}</h4>
                        <p>{loc.dataFlow}</p>
                      </section>
                    </div>
                  ) : null}

                  {tab === 'calc' ? (
                    <div className="help-section-stack">
                      <section className="help-block">
                        <h4>{lang === 'fr' ? 'Formules clés' : 'Key formulas'}</h4>
                        <div className="help-formulas">
                          {loc.formulas.map((f, idx) => (
                            <pre key={idx} className="help-formula">{f}</pre>
                          ))}
                        </div>
                      </section>
                      <section className="help-block help-example">
                        <h4>
                          {lang === 'fr' ? 'Exemple pas-à-pas : ' : 'Worked example: '}
                          {loc.workedExample.title}
                        </h4>
                        <ol className="help-example-steps">
                          {loc.workedExample.steps.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </section>
                    </div>
                  ) : null}

                  {tab === 'glossary' ? (
                    <div className="help-section-stack">
                      <section className="help-block">
                        <h4>{lang === 'fr' ? 'Glossaire' : 'Glossary'}</h4>
                        <dl className="help-glossary">
                          {loc.glossary.map((item, idx) => (
                            <div key={idx} className="help-glossary-item">
                              <dt>{item.term}</dt>
                              <dd>{item.def}</dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                      <section className="help-block">
                        <h4>{lang === 'fr' ? 'Limites du modèle' : 'Model limits'}</h4>
                        <ul className="help-list">
                          {loc.limits.map((lim, idx) => (
                            <li key={idx}>{lim}</li>
                          ))}
                        </ul>
                      </section>
                      <section className="help-block">
                        <h4>{lang === 'fr' ? 'Bonnes pratiques' : 'Best practices'}</h4>
                        <ul className="help-list">
                          {loc.tips.map((tip, idx) => (
                            <li key={idx}>{tip}</li>
                          ))}
                        </ul>
                      </section>
                    </div>
                  ) : null}
                </div>

                <div className="help-modal-foot">
                  <a
                    href={`${GITHUB_MEMOIR_BASE}#${entry.anchor}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="help-github-link"
                  >
                    {lang === 'fr'
                      ? 'Documentation complète sur GitHub (EN) ↗'
                      : 'Full technical documentation on GitHub ↗'}
                  </a>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => setOpen(false)}
                  >
                    {lang === 'fr' ? 'Fermer' : 'Close'}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
