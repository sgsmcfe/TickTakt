import { useEffect, useMemo, useRef, useState } from 'react';
import { useMedia, useStudy } from '../../state/StudyContext';
import { captureOps, isSmedOp, opHotkeyLetter, sortedOps } from '../../state/actions';
import { CAT_COLOR, useNativeDialog } from '../common';
import { Icon } from '../Icons';
import { tr } from '../../utils/i18n';

/**
 * Rapid capture strip for 20-30+ operations:
 * - Single-key A–Z starts/stops visible operations #1..#26 dynamically
 * - Single-key Enter advances across operations in scope (1..N..1 by default, optional loopOperatorOnly mode)
 * - Next-step dropdown allows overriding the next step cleanly
 * - Shift+Enter or Alt+S stops without chaining
 * - / opens the instant-search Quick-Jump palette for out-of-sequence ops
 */
function readableFg(color: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  let r = 0, g = 0, b = 0;
  if (m) { const n = parseInt(m[1]!, 16); r = n >> 16; g = (n >> 8) & 255; b = n & 255; }
  else { const p = color.match(/\d+/g); if (!p || p.length < 3) return '#ffffff'; [r, g, b] = p.slice(0, 3).map(Number) as [number, number, number]; }
  const lin = (c: number) => { const v = c / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return (1.05 / (L + 0.05)) >= ((L + 0.05) / 0.05) ? '#ffffff' : '#0b0b0b';
}

export function CaptureControlsInline() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const m = useMedia();
  const cur = store.getActiveOperatorCapture();
  const nextOp = store.getNextOpForActiveOperator();
  const curOp = cur ? project.operations.find(o => o.id === cur.operationId) : undefined;
  const curOpr = cur ? project.operators.find(o => o.id === cur.operatorId) : undefined;
  const curSt = (cur?.stationId ?? curOp?.defaultStationId)
    ? project.stations.find(s => s.id === (cur?.stationId ?? curOp?.defaultStationId))
    : undefined;
  const nextSt = nextOp?.defaultStationId
    ? project.stations.find(s => s.id === nextOp.defaultStationId)
    : undefined;
  const elapsed = cur ? Math.max(0, m.time - cur.startSec) : 0;

  const visibleOps = useMemo(
    () => captureOps(
      project,
      ui.captureScope,
      ui.activeOperatorId,
      ui.filterByOperator && !!ui.activeOperatorId,
      ui.activeStationId,
      ui.filterByStation && !!ui.activeStationId,
      {
        operatorIds: ui.filterOperatorIds,
        stationIds: ui.filterStationIds,
        categories: ui.filterCategories,
        states: ui.filterStates,
        groupByStation: ui.tlGroupByStation,
      },
    ),
    [project, ui.captureScope, ui.activeOperatorId, ui.filterByOperator, ui.activeStationId, ui.filterByStation, ui.filterOperatorIds, ui.filterStationIds, ui.filterCategories, ui.filterStates, ui.tlGroupByStation],
  );
  const loopPool = store.getLoopPool();
  const hotkeyPool = store.hotkeyOps();
  const visibleLetterMap = useMemo(
    () => new Map(hotkeyPool.map((o, i) => [o.id, opHotkeyLetter(i)])),
    [hotkeyPool],
  );
  const curIdx = curOp ? loopPool.findIndex(o => o.id === curOp.id) : -1;
  const curLetter = curOp ? visibleLetterMap.get(curOp.id) : undefined;
  const stepPrefix = (opId: string, idx: number) => visibleLetterMap.get(opId) ?? (idx >= 0 ? `#${idx + 1}` : '');
  const nextIdx = nextOp ? loopPool.findIndex(o => o.id === nextOp.id) : -1;
  const nextPrefix = nextOp ? stepPrefix(nextOp.id, nextIdx) : '';

  const realVideos = project.videos.filter(v => !v.isLiveStopwatch);
  const liveSessions = project.videos.filter(v => v.isLiveStopwatch);
  const activeSource = project.videos.find(v => v.id === ui.activeVideoId) ?? realVideos[0] ?? liveSessions[0];
  const isLive = !!activeSource?.isLiveStopwatch;

  return (
    <>
      <div className="tl-island tl-island-capture">
        {cur && curOp ? (
          <span className="row small" id="active-step-pill" style={{ background: 'var(--muda-soft)', color: 'var(--muda-ink)', flexShrink: 0 }}
            data-tip={`Recording: ${curOp.name}${curSt ? ` @ ${curSt.code ? `${curSt.code} — ${curSt.name}` : curSt.name}` : ''}${curOpr ? ` (${curOpr.name})` : ''} · ${elapsed.toFixed(1)}s`}>
            <span className="rec-dot" />
            {curLetter ? <span className="badge mono">{curLetter}</span> : null}
            {curSt ? (
              <span className="tl-st-pill mono" data-active-station={curSt.id} style={{ background: curSt.color, color: readableFg(curSt.color) }}>
                {curSt.code?.trim() || curSt.name.trim().slice(0, 4)}
              </span>
            ) : null}
            {curOpr ? <span className="badge mono">{curOpr.code}</span> : null}
            {curIdx >= 0 ? <span className="badge mono">{curIdx + 1}/{loopPool.length}</span> : null}
            {isSmedOp(curOp) ? <span className="badge nnva">SMED</span> : null}
            {cur.qualityStatus === 'rework' ? <span className="badge quality-rework">↺ RW</span> : cur.qualityStatus === 'scrap' ? <span className="badge quality-scrap">✕ SCRAP</span> : null}
            <b className="qbar-step-name">{curOp.name}</b>
            <span className="mono">{elapsed.toFixed(1)}s</span>
          </span>
        ) : null}
        <button type="button" className="btn primary sm" id="btn-next-step" style={{ flexShrink: 0 }} disabled={visibleOps.length === 0 || !nextOp}
          onKeyDown={e => {
            if (e.key === 'Enter' && e.shiftKey) {
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
              store.stopActiveOperatorCapture();
            }
          }}
          onClick={e => {
            if (e.shiftKey) {
              e.preventDefault();
              store.stopActiveOperatorCapture();
              return;
            }
            store.advanceOperatorStep();
          }}
          data-tip={visibleOps.length === 0
            ? (lang === 'fr' ? 'Ajoutez d’abord au moins 1 opération dans Opérations & Gamme' : 'Add at least 1 operation first')
            : (lang === 'fr'
              ? `Arrêter l’étape en cours et démarrer la suivante : ${nextOp?.name ?? '—'}${nextSt ? ` @ ${nextSt.code ? `${nextSt.code} — ${nextSt.name}` : nextSt.name}` : ''} (Entrée)`
              : `Stop current step & start next: ${nextOp?.name ?? '—'}${nextSt ? ` @ ${nextSt.code ? `${nextSt.code} — ${nextSt.name}` : nextSt.name}` : ''} (Enter)`)}>
          {cur ? '→ ' : '▶ '}
          {nextSt ? (
            <span className="tl-st-pill mono" data-next-station={nextSt.id} style={{ background: nextSt.color, color: readableFg(nextSt.color) }}>
              {nextSt.code?.trim() || nextSt.name.trim().slice(0, 4)}
            </span>
          ) : null}
          <span className="qbar-step-name" style={{ maxWidth: 135, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-block' }}>{nextOp ? `${nextPrefix ? `${nextPrefix}. ` : ''}${nextOp.name}` : '—'}</span>
          <span className="kbd">{lang === 'fr' ? 'Entrée' : 'Enter'}</span>
        </button>
        <button
          type="button"
          className={`btn sm ${!m.playing && (cur || m.time > 0) ? 'primary' : ''}`}
          id="btn-tl-pause"
          aria-label={m.playing ? (lang === 'fr' ? 'Pause (Espace)' : 'Pause (Space)') : (lang === 'fr' ? 'Reprendre / Lecture (Espace)' : 'Resume / Play (Space)')}
          aria-pressed={!m.playing && (!!cur || m.time > 0)}
          disabled={!activeSource}
          style={{ flexShrink: 0, minWidth: 28, minHeight: 24, justifyContent: 'center' }}
          data-tip={m.playing ? (lang === 'fr' ? 'Mettre en pause la vidéo / le chrono (Espace)' : 'Pause video / stopwatch (Space)') : (lang === 'fr' ? 'Reprendre / Lire la vidéo ou le chrono (Espace)' : 'Resume / Play video or stopwatch (Space)')}
          onClick={e => {
            e.currentTarget.blur();
            if (isLive && !m.playing) {
              store.media.setRate(1);
              store.media.setLive(true);
            }
            store.media.toggle();
          }}
        >
          <Icon name="pause" size={13} />
        </button>
        <button type="button" className="btn sm" id="btn-stop-step" style={{ flexShrink: 0 }} disabled={!cur} onClick={e => { e.currentTarget.blur(); store.stopActiveOperatorCapture(); }}
          data-tip={lang === 'fr' ? 'Arrêter l’étape en cours sans enchaîner (Maj+Entrée ou Alt+S)' : 'Stop current step without chaining (Shift+Enter or Alt+S)'}>
          {tr(lang, 'p1.cap.stop')} <span className="kbd">⇧↵</span>
        </button>
        {Object.keys(ui.openCaptures).length > 1 ? (
          <button type="button" className="btn sm danger" id="btn-stop-all-steps" style={{ flexShrink: 0 }} onClick={e => { e.currentTarget.blur(); store.stopAllCaptures(); }}
            data-tip={lang === 'fr' ? 'Arrêter tous les chronos en cours à la tête de lecture (Alt+Maj+S)' : 'Stop all running timers at playhead (Alt+Shift+S)'}>
            {tr(lang, 'p1.cap.all')} ({Object.keys(ui.openCaptures).length})
          </button>
        ) : null}
      </div>
      <div className="tl-island tl-island-modes">
        <button
          type="button"
          className={`btn sm ${ui.captureParallel ? 'on' : 'ghost'}`}
          id="btn-capture-parallel"
          aria-pressed={ui.captureParallel}
          style={{ flexShrink: 0, gap: 4 }}
          onClick={e => { e.currentTarget.blur(); store.requestSingleMode(); }}
          data-tip={ui.captureParallel
            ? (lang === 'fr' ? 'Mode Parallèle : plusieurs chronos A–Z peuvent tourner en même temps (cliquer pour passer en mode Unique)' : 'Parallel mode: multiple A–Z timers can run simultaneously (click for exclusive lap-split)')
            : (lang === 'fr' ? 'Mode Unique : lancer une nouvelle touche A–Z arrête le chrono actif et démarre le nouveau (cliquer pour Parallèle)' : 'Single mode: pressing a new A–Z key closes the running manual timer and starts the new one (click for parallel)')}
        >
          <span style={{ opacity: ui.captureParallel ? 0.5 : 1, fontWeight: ui.captureParallel ? 400 : 700 }}>{tr(lang, 'p1.cap.single')}</span>
          <span style={{ opacity: 0.35 }}>|</span>
          <span style={{ opacity: ui.captureParallel ? 1 : 0.5, fontWeight: ui.captureParallel ? 700 : 400 }}>{tr(lang, 'p1.cap.parallel')}</span>
        </button>
        <button
          type="button"
          className={`btn sm ${ui.autoChain ? 'on' : 'ghost'}`}
          id="btn-autochain-quick"
          aria-pressed={ui.autoChain}
          style={{ flexShrink: 0 }}
          onClick={() => store.setUiFlag({ autoChain: !ui.autoChain })}
          data-tip={lang === 'fr' ? 'Enchaînement auto : arrêter une étape démarre automatiquement la suivante' : 'Auto-Chain: stopping a step automatically starts the next step in sequence'}
        >
          {ui.autoChain ? tr(lang, 'p1.cap.chainOn') : tr(lang, 'p1.cap.chainOff')}
        </button>
        <button
          type="button"
          className={`btn sm ${ui.autoPause ? 'on' : 'ghost'}`}
          id="btn-autopause-quick"
          aria-pressed={ui.autoPause}
          style={{ flexShrink: 0 }}
          onClick={() => store.setUiFlag({ autoPause: !ui.autoPause })}
          data-tip={isLive
            ? (lang === 'fr'
              ? 'Auto-Pause (Live) : met le chrono en pause à chaque ■ Stop. Désactivez pour enchaîner en continu.'
              : 'Auto-Pause (Live): pauses the stopwatch on every ■ Stop. Turn off for continuous multi-cycle timing.')
            : (lang === 'fr'
              ? 'Auto-Pause : met la vidéo en pause automatiquement à chaque arrêt de prise'
              : 'Auto-Pause: pause video playback automatically when a capture stops')}
        >
          {ui.autoPause ? tr(lang, 'p1.cap.autoPauseOn') : tr(lang, 'p1.cap.autoPauseOff')}
        </button>
        <button
          type="button"
          className={`btn sm ${ui.captureQuality === 'scrap' ? 'quality-scrap' : ui.captureQuality === 'rework' ? 'quality-rework' : 'ghost'}`}
          id="btn-capture-quality"
          aria-label={lang === 'fr' ? `Qualité pièce des prochains chronos : ${ui.captureQuality === 'scrap' ? 'Rebut' : ui.captureQuality === 'rework' ? 'Rework' : 'OK'}` : `Part quality for next takes: ${ui.captureQuality}`}
          style={{ flexShrink: 0 }}
          onClick={() => {
            const next = ui.captureQuality === 'ok' ? 'rework' : ui.captureQuality === 'rework' ? 'scrap' : 'ok';
            store.setUiFlag({ captureQuality: next });
          }}
          data-tip={lang === 'fr'
            ? 'Mode qualité pièce pour les prochains chronos (OK → ↺ Rework → ✕ Rebut)'
            : 'Part quality mode for upcoming takes (OK → ↺ Rework → ✕ Scrap)'}
        >
          {ui.captureQuality === 'scrap'
            ? (lang === 'fr' ? '✕ Rebut' : '✕ Scrap')
            : ui.captureQuality === 'rework'
              ? '↺ Rework'
              : 'OK'}
        </button>
      </div>
      {ui.captureScope === 'smed' ? <span className="badge nnva" style={{ flexShrink: 0 }}>⚡ SMED</span> : null}
      {ui.jumpOpen ? <QuickJumpPalette /> : null}
    </>
  );
}

export function QuickCaptureBar() {
  return (
    <div className="quick-bar" id="quick-capture-bar">
      <CaptureControlsInline />
    </div>
  );
}

export function QuickJumpPalette() {
  const { project, ui, store } = useStudy();
  const [query, setQuery] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useNativeDialog(true, () => store.setUiFlag({ jumpOpen: false }));

  useEffect(() => { inputRef.current?.focus(); }, []);

  const hotkeyPool = store.hotkeyOps();
  const visibleLetterMap = useMemo(
    () => new Map(hotkeyPool.map((o, i) => [o.id, opHotkeyLetter(i)])),
    [hotkeyPool],
  );

  const ops = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = sortedOps(project);
    if (!q) return all;
    return all.filter(o => {
      const st = project.stations.find(s => s.id === o.defaultStationId);
      const opr = project.operators.find(x => x.id === o.defaultOperatorId);
      return o.name.toLowerCase().includes(q) || o.code.toLowerCase().includes(q)
        || (st?.name.toLowerCase().includes(q) ?? false) || (st?.code.toLowerCase().includes(q) ?? false)
        || (opr?.name.toLowerCase().includes(q) ?? false);
    });
  }, [project, query]);

  const safeIdx = ops.length ? Math.min(idx, ops.length - 1) : 0;
  const pick = (opId: string) => {
    store.toggleCapture(opId);
    store.setUiFlag({ jumpOpen: false });
  };
  const createFromQuery = (startNow: boolean) => {
    if (!query.trim()) return;
    store.quickAddOperation(query.trim(), { startNow });
    store.setUiFlag({ jumpOpen: false });
  };

  return (
    <dialog ref={dialogRef} className="tt-dialog" id="jump-palette" aria-label="Jump to operation">
      <div className="jump-box card" style={{ border: 0 }}>
        <div className="row" style={{ padding: 10, borderBottom: '1px solid var(--border)' }}>
          <input ref={inputRef} id="jump-search" type="text" className="grow" placeholder={ui.captureScope === 'smed' ? 'Search or type a new SMED step…' : 'Search or type a new operation name…'}
            value={query} onChange={e => { setQuery(e.target.value); setIdx(0); }}
            onKeyDown={e => {
              if (e.key === 'Escape') { e.preventDefault(); store.setUiFlag({ jumpOpen: false }); }
              else if (e.key === 'ArrowDown') { e.preventDefault(); setIdx(i => Math.min(ops.length - 1, i + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx(i => Math.max(0, i - 1)); }
              else if (e.key === 'Enter') {
                e.preventDefault();
                if (ops[safeIdx]) pick(ops[safeIdx]!.id);
                else if (query.trim()) createFromQuery(true);
              }
            }} />
          <button type="button" className="btn sm ghost" onClick={() => store.setUiFlag({ jumpOpen: false })}>Esc</button>
        </div>
        <div className="jump-list">
          {ops.map((op, i) => {
            const st = project.stations.find(s => s.id === op.defaultStationId);
            const opr = project.operators.find(x => x.id === op.defaultOperatorId);
            const rec = !!ui.openCaptures[op.id];
            const letter = visibleLetterMap.get(op.id);
            const isSmed = isSmedOp(op);
            return (
              <button key={op.id} type="button" className={`jump-item ${i === safeIdx ? 'sel' : ''}`} data-jump-op={op.id}
                onMouseEnter={() => setIdx(i)} onClick={() => pick(op.id)}>
                {letter ? <span className="badge mono">{letter}</span> : null}
                <span className="dot" style={{ background: CAT_COLOR[op.scope === 'off_cycle' ? 'OFFCYCLE' : op.category] }} />
                <span className="mono small faint">{op.code}</span>
                <span className="grow" style={{ textAlign: 'left' }}>{op.name}</span>
                {op.inheritedFromPhase ? <span className="badge info" data-inherited-phase={op.inheritedFromPhase}>{(ui.prefs.lang ?? 'en') === 'fr' ? `Hérité ${op.inheritedFromPhase}` : `Inherited ${op.inheritedFromPhase}`}</span> : null}
                {rec ? <span className="badge bad">REC</span> : null}
                {isSmed ? <span className="badge nnva">SMED</span> : op.scope === 'off_cycle' ? <span className="badge">OFF</span> : null}
                {st ? <span className="badge">{st.code}</span> : null}
                {opr ? <span className="small muted">{opr.code}</span> : null}
              </button>
            );
          })}
          {query.trim() ? (
            <div className="row wrap" style={{ padding: '6px 10px', borderTop: ops.length ? '1px solid var(--border)' : undefined, marginTop: ops.length ? 4 : 0 }}>
              <button type="button" className="btn sm primary" id="btn-jump-create-start" onClick={() => createFromQuery(true)}>▶ Create &amp; start "{query.trim()}"</button>
              <button type="button" className="btn sm" id="btn-jump-create-only" onClick={() => createFromQuery(false)}>＋ Add only</button>
            </div>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
