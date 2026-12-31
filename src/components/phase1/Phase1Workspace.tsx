import { useEffect, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import type { StudyStore } from '../../state/StudyStore';
import { VideoPlayerPanel } from './VideoPlayerPanel';
import { ContextBar, MultiTrackTimeline } from './MultiTrackTimeline';
import { BatchObservationInspector, ObservationInspector, SmartInspectorPanel } from './SmartInspectorPanel';
import { FloatingPopup } from '../FloatingPopup';
import { defaultPanePositions } from '../../storage/persistence';
import { opIndexFromKey } from '../../state/actions';
import { pageTitle, useNativeDialog } from '../common';
import { tr } from '../../utils/i18n';

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'textarea' || tag === 'select' || (tag === 'input' && !['checkbox', 'radio', 'range', 'button'].includes((el as HTMLInputElement).type)) || el.isContentEditable;
};

const isInteractiveInput = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' && ['checkbox', 'radio', 'range'].includes((el as HTMLInputElement).type);
};

const hasBlockingOverlay = () => {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector('dialog[open]')
    || document.querySelector('#pip-modal, #quick-take-popover, #ctx-capture-popover, #ctx-filters-popover, #ctx-loop-popover, #layout-menu-popover'),
  );
};

/** Global Phase 1 & Live hotkeys. Exported for tests. */
export function handleHotkey(store: StudyStore, e: KeyboardEvent): boolean {
  if (isTyping(e.target)) return false;
  if (store.state.ui.jumpOpen || store.state.ui.splitChoice || store.state.ui.pendingCaptureGuard) return false;
  if (hasBlockingOverlay()) return false;
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { if (e.shiftKey) store.redo(); else store.undo(); return true; }
  if ((e.ctrlKey || e.metaKey) && (k === 'y' || k === 'Y')) { store.redo(); return true; }
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    if (k === '0' || e.code === 'Digit0' || e.code === 'Numpad0') {
      store.selectOperatorByIndex(-1);
      store.setUiFlag({
        filterByOperator: false,
        filterByStation: false,
        filterOperatorIds: [],
        filterStationIds: [],
        filterCategories: [],
        filterStates: [],
        loopScope: 'cyclic',
        loopStationIds: [],
        loopOperatorIds: [],
        loopFollowFilters: false,
      });
      return true;
    }
    if (/^[1-9]$/.test(k)) { store.selectOperatorByIndex(Number(k) - 1); return true; }
    const dm = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (dm) { store.selectOperatorByIndex(Number(dm[1]) - 1); return true; }
    if (k === 'o' || k === 'O' || k === 'ø' || k === 'œ') { store.cycleOperator(); return true; }
    if (k === 's' || k === 'S' || k === 'ß' || k === 'ò') {
      if (e.shiftKey) store.stopAllCaptures();
      else store.stopActiveOperatorCapture();
      return true;
    }
    if (k === 'x' || k === 'X' || k === '≈') { store.splitSelectedAtPlayhead(); return true; }
    if (k === 'm' || k === 'M' || k === 'µ') {
      const selIds = store.state.ui.selectedObsIds;
      const sel = store.state.ui.selectedObsId;
      if (selIds.length > 1) { store.applyDeclaredMuda(selIds, { mudaTagId: 'muda-motion' }); return true; }
      if (sel) {
        window.dispatchEvent(new CustomEvent('ticktakt:open-muda-picker', { detail: { obsId: sel } }));
        return true;
      }
    }
    if (k === 'z' || k === 'Z' || k === 'Ω' || k === 'Â') {
      const activeSrc = store.state.project.videos.find(v => v.id === store.state.ui.activeVideoId);
      if (!activeSrc?.isLiveStopwatch && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('ticktakt:video-zoom-hotkey'));
        return true;
      }
    }
    return false;
  }
  if (e.ctrlKey || e.metaKey) return false;
  if (k === ' ') {
    if (isInteractiveInput(e.target)) return false;
    store.media.toggle();
    return true;
  }
  if (k === 'Enter') {
    if (isInteractiveInput(e.target)) return false;
    if (e.shiftKey) {
      if (e.target instanceof HTMLElement && e.target.id === 'btn-next-step') {
        e.target.blur();
      }
      store.stopActiveOperatorCapture();
      return true;
    }
    const btn = e.target instanceof HTMLElement ? e.target.closest('button, a, summary, [role="button"]') : null;
    if (btn && btn.id !== 'btn-next-step') return false;
    store.advanceOperatorStep();
    return true;
  }
  if (k === '/') { store.setUiFlag({ jumpOpen: true }); return true; }
  if (k === 'ArrowLeft') {
    if (isInteractiveInput(e.target)) return false;
    if (e.shiftKey) store.media.skip(-5); else store.media.step(-1);
    return true;
  }
  if (k === 'ArrowRight') {
    if (isInteractiveInput(e.target)) return false;
    if (e.shiftKey) store.media.skip(5); else store.media.step(1);
    return true;
  }
  const letterIdx = opIndexFromKey(k, e.shiftKey);
  if (letterIdx >= 0) { store.toggleByIndex(letterIdx); return true; }
  if (k === 'Escape') {
    if (typeof document !== 'undefined' && document.querySelector('[data-zoom-zone-active="true"]')) {
      window.dispatchEvent(new CustomEvent('ticktakt:video-zoom-escape'));
      return true;
    }
    if (store.state.ui.editingOpId) { store.setUiFlag({ editingOpId: undefined }); return true; }
    if (store.state.ui.obsPopupOpen) { store.setUiFlag({ obsPopupOpen: false }); return true; }
    store.cancelCaptures();
    return true;
  }
  const selIds = store.state.ui.selectedObsIds;
  const sel = store.state.ui.selectedObsId;
  const lang = store.state.ui.prefs.lang ?? 'en';
  if (k === 'Delete') {
    if (selIds.length > 1) {
      if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(lang === 'fr' ? `Supprimer ${selIds.length} prises sélectionnées ?` : `Delete ${selIds.length} selected takes?`)) {
        return true;
      }
      store.batchDeleteObs(selIds);
      store.toast(lang === 'fr' ? `${selIds.length} prises supprimées` : `Deleted ${selIds.length} takes`, { label: lang === 'fr' ? 'Annuler' : 'Undo', onClick: () => store.undo() });
      return true;
    }
    if (sel) {
      if (store.state.ui.prefs.confirmBeforeDelete && typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(lang === 'fr' ? 'Supprimer cette prise ?' : 'Delete this take?')) {
        return true;
      }
      store.removeObs(sel);
      store.toast(lang === 'fr' ? 'Prise supprimée' : 'Take deleted', { label: lang === 'fr' ? 'Annuler' : 'Undo', onClick: () => store.undo() });
      return true;
    }
  }
  return false;
}

export function Phase1Workspace() {
  const { ui, store } = useStudy();
  const layout = ui.prefs.layout;
  const pos = ui.prefs.panePositions ?? defaultPanePositions();
  const [hRatio, setHRatio] = useState(0.46);
  const [leftW, setLeftW] = useState(350);
  const [rightW, setRightW] = useState(350);
  const [dropPane, setDropPane] = useState<'video' | 'timeline' | 'feed' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const dragTarget = useRef<'h' | 'left' | 'right' | null>(null);

  const videoDocked = ui.videoPopout === 'docked';
  const timelineDocked = ui.timelinePopout === 'docked';
  const feedDocked = layout !== 'cinema' && !ui.sidePanelHidden && ui.feedPopout === 'docked';
  const obsCount = ui.selectedObsIds.length || (ui.selectedObsId ? 1 : 0);

  const dockedEntries: { key: 'video' | 'timeline' | 'feed'; p: 'top' | 'bottom' | 'left' | 'right' }[] = [
    ...(videoDocked ? [{ key: 'video' as const, p: pos.video }] : []),
    ...(timelineDocked ? [{ key: 'timeline' as const, p: pos.timeline }] : []),
    ...(feedDocked ? [{ key: 'feed' as const, p: pos.feed }] : []),
  ];
  const topBlocks = dockedEntries.filter(x => x.p === 'top');
  const leftBlocks = dockedEntries.filter(x => x.p === 'left');
  const bottomBlocks = dockedEntries.filter(x => x.p === 'bottom');
  const rightBlocks = dockedEntries.filter(x => x.p === 'right');
  const hasLower = leftBlocks.length + bottomBlocks.length + rightBlocks.length > 0;
  const hasStack = topBlocks.length + bottomBlocks.length > 0;

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (handleHotkey(store, e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [store]);

  useEffect(() => {
    const w = box.current?.clientWidth || 1192;
    if (layout === 'cinema') {
      setHRatio(0.62);
      return;
    }
    if (layout === 'split_h') {
      setHRatio(0.56);
      setLeftW(pos.feed === 'left' ? 350 : Math.round(w * 0.42));
      setRightW(pos.feed === 'right' ? 350 : Math.round(w * 0.42));
      return;
    }
    const isCols3 = pos.video !== 'top' && pos.timeline !== 'top' && pos.feed !== 'top'
      && pos.video !== pos.timeline && pos.video !== pos.feed && pos.timeline !== pos.feed
      && ((pos.video === 'left' || pos.timeline === 'left' || pos.feed === 'left')
        && (pos.video === 'bottom' || pos.timeline === 'bottom' || pos.feed === 'bottom')
        && (pos.video === 'right' || pos.timeline === 'right' || pos.feed === 'right'));
    if (isCols3) {
      setLeftW(Math.max(280, Math.min(420, Math.round(w * 0.30))));
      setRightW(Math.max(260, Math.min(340, Math.round(w * 0.26))));
      return;
    }
    setHRatio(0.46);
    const leftKey = pos.video === 'left' ? 'video' : pos.timeline === 'left' ? 'timeline' : pos.feed === 'left' ? 'feed' : null;
    const rightKey = pos.video === 'right' ? 'video' : pos.timeline === 'right' ? 'timeline' : pos.feed === 'right' ? 'feed' : null;
    setLeftW(leftKey === 'feed' ? 350 : Math.round(w * 0.45));
    setRightW(rightKey === 'feed' ? 350 : Math.round(w * 0.45));
  }, [layout, pos.video, pos.timeline, pos.feed]);

  const onMove = (e: React.PointerEvent) => {
    if (!dragTarget.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    if (dragTarget.current === 'h') {
      const v = (e.clientY - r.top) / r.height;
      setHRatio(Math.min(0.82, Math.max(0.18, v)));
    } else if (dragTarget.current === 'left') {
      const maxLeft = Math.max(240, Math.round(r.width - (rightBlocks.length ? rightW + 260 : 280)));
      setLeftW(Math.min(maxLeft, Math.max(220, Math.round(e.clientX - r.left))));
    } else if (dragTarget.current === 'right') {
      const maxRight = Math.max(240, Math.round(r.width - (leftBlocks.length ? leftW + 260 : 280)));
      setRightW(Math.min(maxRight, Math.max(220, Math.round(r.right - e.clientX))));
    }
  };

  const renderPane = (k: 'video' | 'timeline' | 'feed') => (
    <div
      key={k}
      id={`pane-${k}`}
      className="p1-pane"
      style={dropPane === k ? { outline: '2px dashed var(--accent)', outlineOffset: -2 } : undefined}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('text/ticktakt-pane') || e.dataTransfer.types.includes('text/timestudy-pane')) {
          e.preventDefault();
          if (dropPane !== k) setDropPane(k);
        }
      }}
      onDragLeave={() => { if (dropPane === k) setDropPane(null); }}
      onDrop={e => {
        const from = (e.dataTransfer.getData('text/ticktakt-pane') || e.dataTransfer.getData('text/timestudy-pane')) as 'video' | 'timeline' | 'feed' | '';
        setDropPane(null);
        if (from === 'video' || from === 'timeline' || from === 'feed') {
          e.preventDefault();
          store.swapPanePositions(from, k);
        }
      }}
    >
      {k === 'video' ? <VideoPlayerPanel /> : k === 'timeline' ? <MultiTrackTimeline /> : <SmartInspectorPanel />}
    </div>
  );

  const lang = ui.prefs.lang ?? 'en';
  return (
    <div className="col" style={{ gap: 0, flex: 1, minHeight: 0 }}>
      {pageTitle(tr(lang, 'p1.title'), tr(lang, 'p1.subtitle'), 'phase1', true)}
      <ContextBar />
      <div className={`p1 ${layout}`} id="phase1" data-layout={layout} ref={box} onPointerMove={onMove} onPointerUp={() => { dragTarget.current = null; }}>
        {layout === 'cinema' ? (
          <>
            {videoDocked ? (
              <>
                <div style={{ flex: timelineDocked ? `0 0 ${hRatio * 100}%` : 1, display: 'flex', minHeight: 0, minWidth: 0 }}>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}><VideoPlayerPanel /></div>
                </div>
                {timelineDocked ? (
                  <div className="splitter h" role="separator" aria-label="Resize video and timeline"
                    onPointerDown={e => { dragTarget.current = 'h'; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
                ) : null}
              </>
            ) : null}
            {timelineDocked ? (
              <div className="p1-bottom" style={{ flex: 1, minHeight: 0 }}>
                <div className="p1-tl" style={{ overflow: 'hidden' }}><MultiTrackTimeline /></div>
              </div>
            ) : !videoDocked ? (
              <div className="empty" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                <p className="muted">All panes are currently detached.</p>
                <button type="button" className="btn primary" id="btn-dock-all-panes" onClick={() => store.setUiFlag({ videoPopout: 'docked', timelinePopout: 'docked', feedPopout: 'docked', sidePanelHidden: false })}>↙ Dock all panes</button>
              </div>
            ) : null}
            {ui.drawerOpen ? <div className="drawer" id="cinema-drawer"><SmartInspectorPanel inDrawer /></div> : null}
          </>
        ) : layout === 'split_h' ? (
          <>
            {leftBlocks.length > 0 ? (
              <>
                <div className="p1-col-side p1-col-left" style={(hasStack || rightBlocks.length) ? { flex: `0 0 ${leftW}px` } : { flex: 1 }}>
                  {leftBlocks.map(b => renderPane(b.key))}
                </div>
                {(hasStack || rightBlocks.length) ? (
                  <div className="splitter v" role="separator" aria-label="Resize left and center panels"
                    onPointerDown={e => { dragTarget.current = 'left'; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
                ) : null}
              </>
            ) : null}
            {hasStack ? (
              <div className="p1-stack">
                {topBlocks.length > 0 ? (
                  <div className="p1-band" style={bottomBlocks.length ? { flex: `0 0 ${hRatio * 100}%` } : { flex: 1 }}>
                    {topBlocks.map(b => renderPane(b.key))}
                  </div>
                ) : null}
                {topBlocks.length > 0 && bottomBlocks.length > 0 ? (
                  <div className="splitter h" role="separator" aria-label="Resize top and bottom panels"
                    onPointerDown={e => { dragTarget.current = 'h'; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
                ) : null}
                {bottomBlocks.length > 0 ? (
                  <div className="p1-center-band">
                    {bottomBlocks.map(b => renderPane(b.key))}
                  </div>
                ) : null}
              </div>
            ) : null}
            {rightBlocks.length > 0 ? (
              <>
                {hasStack ? (
                  <div className="splitter v" role="separator" aria-label="Resize center and right panels"
                    onPointerDown={e => { dragTarget.current = 'right'; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
                ) : null}
                <div className="p1-col-side p1-col-right" style={(hasStack || leftBlocks.length) ? { flex: `0 0 ${rightW}px` } : { flex: 1 }}>
                  {rightBlocks.map(b => renderPane(b.key))}
                </div>
              </>
            ) : null}
          </>
        ) : (
          <>
            {topBlocks.length > 0 ? (
              <div className="p1-band" style={hasLower ? { flex: `0 0 ${hRatio * 100}%` } : { flex: 1 }}>
                {topBlocks.map(b => renderPane(b.key))}
              </div>
            ) : null}
            {topBlocks.length > 0 && hasLower ? (
              <div className="splitter h" role="separator" aria-label="Resize top and bottom panels"
                onPointerDown={e => { dragTarget.current = 'h'; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
            ) : null}
            {hasLower ? (
              <div className="p1-mid">
                {leftBlocks.length > 0 ? (
                  <>
                    <div className="p1-col-side p1-col-left" style={(bottomBlocks.length || rightBlocks.length) ? { flex: `0 0 ${leftW}px` } : { flex: 1 }}>
                      {leftBlocks.map(b => renderPane(b.key))}
                    </div>
                    {(bottomBlocks.length || rightBlocks.length) ? (
                      <div className="splitter v" role="separator" aria-label="Resize left and right panels"
                        onPointerDown={e => { dragTarget.current = 'left'; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
                    ) : null}
                  </>
                ) : null}
                {bottomBlocks.length > 0 ? (
                  <div className="p1-center-band">
                    {bottomBlocks.map(b => renderPane(b.key))}
                  </div>
                ) : null}
                {rightBlocks.length > 0 ? (
                  <>
                    {bottomBlocks.length > 0 ? (
                      <div className="splitter v" role="separator" aria-label="Resize center and right panels"
                        onPointerDown={e => { dragTarget.current = 'right'; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
                    ) : null}
                    <div className="p1-col-side p1-col-right" style={(leftBlocks.length || bottomBlocks.length) ? { flex: `0 0 ${rightW}px` } : { flex: 1 }}>
                      {rightBlocks.map(b => renderPane(b.key))}
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        {layout !== 'cinema' && dockedEntries.length === 0 ? (
          <div className="empty" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
            <p className="muted">All panes are currently detached.</p>
            <button type="button" className="btn primary" id="btn-dock-all-panes" onClick={() => store.setUiFlag({ videoPopout: 'docked', timelinePopout: 'docked', feedPopout: 'docked', sidePanelHidden: false })}>↙ Dock all panes</button>
          </div>
        ) : null}
      </div>

      {!videoDocked ? <VideoPlayerPanel /> : null}
      {!timelineDocked ? <MultiTrackTimeline /> : null}
      {layout !== 'cinema' && ui.feedPopout !== 'docked' ? <SmartInspectorPanel /> : null}

      {ui.obsPopupOpen && obsCount > 0 ? (
        <FloatingPopup
          id="obs-popup"
          title={obsCount > 1 ? `⏱ Batch Edit (${obsCount} observations)` : '⏱ Observation Inspector'}
          onClose={() => store.setUiFlag({ obsPopupOpen: false })}
          defaultPos={{ x: 520, y: 120 }}
          defaultSize={{ w: 460, h: 520 }}
        >
          {ui.selectedObsIds.length > 1 ? <BatchObservationInspector /> : <ObservationInspector />}
        </FloatingPopup>
      ) : null}

      {ui.splitChoice ? <SplitChoiceDialog /> : null}
      {ui.pendingCaptureGuard ? <ActiveCaptureGuardDialog /> : null}
    </div>
  );
}

function SplitChoiceDialog() {
  const { ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const dialogRef = useNativeDialog(true, () => store.cancelSplitChoice());
  const fr = lang === 'fr';
  return (
    <dialog
      ref={dialogRef}
      id="split-choice-dialog"
      className="tt-dialog"
      aria-labelledby="split-choice-title"
      onKeyDown={e => {
        if (e.key === '1' || e.key === 'Enter') { e.preventDefault(); store.confirmSplitChoice(true); }
        else if (e.key === '2') { e.preventDefault(); store.confirmSplitChoice(false); }
      }}
    >
      <div className="card col" style={{ width: 'min(420px, 92vw)', padding: 14, gap: 10, border: 0 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <b id="split-choice-title">{fr ? 'Scinder la prise au curseur' : 'Split take at playhead'}</b>
          <button type="button" className="btn sm ghost" aria-label={fr ? 'Fermer' : 'Close'} onClick={() => store.cancelSplitChoice()}>✕</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {fr
            ? 'Choisissez comment traiter les deux moitiés (Entrée = lier par défaut) :'
            : 'Choose how to treat the two halves (Enter = link by default):'}
        </p>
        <div className="col" style={{ gap: 6 }}>
          <button type="button" id="btn-split-linked" className="btn primary" style={{ justifyContent: 'space-between' }} onClick={() => store.confirmSplitChoice(true)}>
            <span>{fr ? 'Cycle interrompu (lier les segments)' : 'Interrupted cycle (link segments)'}</span>
            <span className="kbd">1 / ↵</span>
          </button>
          <button type="button" id="btn-split-separate" className="btn" style={{ justifyContent: 'space-between' }} onClick={() => store.confirmSplitChoice(false)}>
            <span>{fr ? '2 prises séparées (indépendantes)' : '2 separate takes (unlinked)'}</span>
            <span className="kbd">2</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

function ActiveCaptureGuardDialog() {
  const { ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const fr = lang === 'fr';
  const dialogRef = useNativeDialog(true, () => store.resolveCaptureGuard('stay'));
  const count = Object.keys(ui.openCaptures).length;
  const isVideo = ui.pendingCaptureGuard?.kind === 'video';
  return (
    <dialog ref={dialogRef} id="active-capture-confirm-dialog" className="tt-dialog" aria-labelledby="capture-guard-title">
      <div className="card col" style={{ width: 'min(440px, 92vw)', padding: 14, gap: 10, border: 0 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <b id="capture-guard-title">{fr ? `Chronométrage en cours (${count})` : `Capture in progress (${count})`}</b>
          <button type="button" className="btn sm ghost" aria-label={fr ? 'Fermer' : 'Close'} onClick={() => store.resolveCaptureGuard('stay')}>✕</button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {isVideo
            ? (fr ? 'Des prises sont encore ouvertes avant de changer de source vidéo.' : 'You have open timer(s) running before switching video source.')
            : (fr ? 'Plusieurs chronos tournent en parallèle avant de repasser en mode Single.' : 'Multiple parallel timers are running before switching to Single mode.')}
        </p>
        <div className="row wrap" style={{ justifyContent: 'flex-end', gap: 6 }}>
          <button type="button" id="btn-guard-stay" className="btn sm ghost" onClick={() => store.resolveCaptureGuard('stay')}>
            {fr ? 'Rester ici' : 'Stay'}
          </button>
          <button type="button" id="btn-guard-discard" className="btn sm danger" onClick={() => store.resolveCaptureGuard('discard')}>
            {fr ? 'Annuler la prise' : 'Discard'}
          </button>
          <button type="button" id="btn-guard-save" className="btn sm primary" onClick={() => store.resolveCaptureGuard('save')}>
            {fr ? 'Enregistrer et continuer' : 'Save & continue'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
