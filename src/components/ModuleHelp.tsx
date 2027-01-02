import { Fragment, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MODULE_HELP } from '../data/moduleHelp';
import { useStudy } from '../state/StudyContext';
import type { ViewId } from '../state/StudyStore';
import { useNativeDialog } from './common';

type HelpTab = 'method' | 'calc' | 'glossary' | 'eng';

const GITHUB_MEMOIR_BASE = 'https://github.com/sgsmcfe/TickTakt/blob/main/docs/MEMOIRE_TECHNIQUE.md';

/** Safe inline renderer for **bold**, *italic*, and `keycap/code` tokens without HTML injection. */
function renderHelpInline(text: string): ReactNode {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g);
  if (tokens.length === 1) return text;
  return tokens.map((tok, i) => {
    if (!tok) return null;
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={i}>{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return <kbd key={i} className="help-kbd">{tok.slice(1, -1)}</kbd>;
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return <em key={i}>{tok.slice(1, -1)}</em>;
    }
    return <Fragment key={i}>{tok}</Fragment>;
  });
}

export function ModuleHelpButton({ viewId }: { viewId: ViewId }) {
  const { ui } = useStudy();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<HelpTab>('method');
  const dialogRef = useNativeDialog(open, () => setOpen(false));

  const lang = ui.prefs.lang === 'fr' ? 'fr' : 'en';
  const entry = MODULE_HELP[viewId];
  const loc = entry[lang];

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
            <dialog
              ref={dialogRef}
              id="module-help-modal"
              className="help-modal tt-dialog no-print"
              aria-labelledby="module-help-title"
            >
              <div className="help-modal-head">
                <div className="help-modal-title-wrap">
                  <span className="help-pillar-badge">{pillarLabel}</span>
                  <h2 id="module-help-title">{loc.title}</h2>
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
                  aria-controls="panel-help-method"
                  className={`help-tab ${tab === 'method' ? 'active' : ''}`}
                  onClick={() => setTab('method')}
                >
                  {lang === 'fr' ? '1. Guide clic par clic' : '1. Click-by-Click'}
                </button>
                <button
                  type="button"
                  id="tab-help-calc"
                  role="tab"
                  aria-selected={tab === 'calc'}
                  aria-controls="panel-help-calc"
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
                  aria-controls="panel-help-glossary"
                  className={`help-tab ${tab === 'glossary' ? 'active' : ''}`}
                  onClick={() => setTab('glossary')}
                >
                  {lang === 'fr' ? '3. Glossaire' : '3. Glossary'}
                </button>
                <button
                  type="button"
                  id="tab-help-eng"
                  role="tab"
                  aria-selected={tab === 'eng'}
                  aria-controls="panel-help-eng"
                  className={`help-tab ${tab === 'eng' ? 'active' : ''}`}
                  onClick={() => setTab('eng')}
                >
                  {lang === 'fr' ? '4. Ingénierie & Limites' : '4. Engineering & Limits'}
                </button>
              </div>

              <div className="help-modal-body">
                {tab === 'method' ? (
                  <div className="help-section-stack" id="panel-help-method" role="tabpanel" aria-labelledby="tab-help-method">
                    <section className="help-block" style={{ background: 'var(--panel-2)', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px' }}>
                      <h3>{lang === 'fr' ? 'Pourquoi ce module ?' : 'Why this module?'}</h3>
                      <div className="col" style={{ gap: 4, fontSize: 12.5 }}>
                        <div><b>{lang === 'fr' ? 'À quoi ça sert :' : 'What it’s for:'}</b> {renderHelpInline(loc.why)}</div>
                        <div><b>{lang === 'fr' ? 'Que lire :' : 'What to read:'}</b> {renderHelpInline(loc.dataFlow)}</div>
                        <div><b>{lang === 'fr' ? 'Que faire ensuite :' : 'What to do next:'}</b> {renderHelpInline(loc.howToUse[0] ?? '')}</div>
                      </div>
                    </section>
                    <section className="help-block help-howto">
                      <h3>{lang === 'fr' ? 'Guide clic par clic' : 'How to use this module properly'}</h3>
                      <ol className="help-howto-steps" role="list">
                        {loc.howToUse.map((step, idx) => (
                          <li key={idx} className="help-howto-item">
                            <span className="help-step-num" aria-hidden="true">{idx + 1}</span>
                            <div className="help-step-body">{renderHelpInline(step)}</div>
                          </li>
                        ))}
                      </ol>
                    </section>
                    {loc.quickShortcuts && loc.quickShortcuts.length > 0 ? (
                      <section className="help-block help-shortcuts">
                        <h3>{lang === 'fr' ? 'Mémo raccourcis essentiels' : 'Essential keyboard shortcuts'}</h3>
                        <dl className="help-shortcuts-grid">
                          {loc.quickShortcuts.map((sc, idx) => (
                            <div key={idx} className="help-shortcut-row">
                              <dt><kbd className="help-kbd">{sc.keys}</kbd></dt>
                              <dd>{renderHelpInline(sc.action)}</dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    ) : null}
                  </div>
                ) : null}

                {tab === 'calc' ? (
                  <div className="help-section-stack" id="panel-help-calc" role="tabpanel" aria-labelledby="tab-help-calc">
                    <section className="help-block help-example">
                      <h3>
                        {lang === 'fr' ? 'Exemple pas-à-pas : ' : 'Worked example: '}
                        {loc.workedExample.title}
                      </h3>
                      <ol className="help-example-steps">
                        {loc.workedExample.steps.map((step, idx) => (
                          <li key={idx}>{renderHelpInline(step)}</li>
                        ))}
                      </ol>
                    </section>
                    <section className="help-block">
                      <h3>{lang === 'fr' ? 'Formules clés' : 'Key formulas'}</h3>
                      <div className="help-formulas">
                        {loc.formulas.map((f, idx) => (
                          <pre key={idx} className="help-formula">{f}</pre>
                        ))}
                      </div>
                    </section>
                  </div>
                ) : null}

                {tab === 'glossary' ? (
                  <div className="help-section-stack" id="panel-help-glossary" role="tabpanel" aria-labelledby="tab-help-glossary">
                    <section className="help-block">
                      <h3>{lang === 'fr' ? 'Glossaire des termes à l’écran' : 'On-screen terms glossary'}</h3>
                      <dl className="help-glossary">
                        {loc.glossary.map((item, idx) => (
                          <div key={idx} className="help-glossary-item">
                            <dt>{item.term}</dt>
                            <dd>{renderHelpInline(item.def)}</dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  </div>
                ) : null}

                {tab === 'eng' ? (
                  <div className="help-section-stack" id="panel-help-eng" role="tabpanel" aria-labelledby="tab-help-eng">
                    <section className="help-block">
                      <h3>{lang === 'fr' ? 'Pourquoi ce choix méthodologique ?' : 'Why this methodological choice?'}</h3>
                      <p>{renderHelpInline(loc.whyThisWay)}</p>
                    </section>
                    <section className="help-block help-dataflow">
                      <h3>{lang === 'fr' ? 'Flux de données inter-modules' : 'Cross-module data flow'}</h3>
                      <p>{renderHelpInline(loc.dataFlow)}</p>
                    </section>
                    <section className="help-block">
                      <h3>{lang === 'fr' ? 'Limites du modèle' : 'Model limits'}</h3>
                      <ul className="help-list">
                        {loc.limits.map((lim, idx) => (
                          <li key={idx}>{renderHelpInline(lim)}</li>
                        ))}
                      </ul>
                    </section>
                    <section className="help-block">
                      <h3>{lang === 'fr' ? 'Bonnes pratiques' : 'Best practices'}</h3>
                      <ul className="help-list">
                        {loc.tips.map((tip, idx) => (
                          <li key={idx}>{renderHelpInline(tip)}</li>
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
            </dialog>,
            document.body,
          )
        : null}
    </>
  );
}
