import { useEffect, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import type { StudyStore } from '../../state/StudyStore';
import { VideoPlayerPanel } from './VideoPlayerPanel';
import { ContextBar, MultiTrackTimeline } from './MultiTrackTimeline';
import { QuickCaptureBar } from './QuickCaptureBar';
import { BatchObservationInspector, ObservationInspector, SmartInspectorPanel } from './SmartInspectorPanel';
import { FloatingPopup } from '../FloatingPopup';
import { defaultPanePositions } from '../../storage/persistence';
import { opIndexFromKey } from '../../state/actions';

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'textarea' || tag === 'select' || (tag === 'input' && !['checkbox', 'radio', 'range', 'button'].includes((el as HTMLInputElement).type)) || el.isContentEditable;
};

/** Global Phase 1 & Live hotkeys. Exported for tests. */
export function handleHotkey(store: StudyStore, e: KeyboardEvent): boolean {
  if (isTyping(e.target)) return false;
  if (store.state.ui.jumpOpen) return false;
  const k = e.key;
  if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'Z')) { if (e.shiftKey) store.redo(); else store.undo(); return true; }
  if ((e.ctrlKey || e.metaKey) && (k === 'y' || k === 'Y')) { store.redo(); return true; }
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    if (k === '0' || e.code === 'Digit0' || e.code === 'Numpad0') { store.selectOperatorByIndex(-1); return true; }
    if (/^[1-9]$/.test(k)) { store.selectOperatorByIndex(Number(k) - 1); return true; }
    const dm = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (dm) { store.selectOperatorByIndex(Number(dm[1]) - 1); return true; }
    if (k === 'o' || k === 'O' || k === 'ø' || k === 'œ') { store.cycleOperator(); return true; }
    if (k === 's' || k === 'S' || k === 'ß' || k === 'ò') { store.stopActiveOperatorCapture(); return true; }
    if (k === 'm' || k === 'M' || k === 'µ') {
      const selIds = store.state.ui.selectedObsIds;
      const sel = store.state.ui.selectedObsId;
      if (selIds.length > 1) { store.applyDeclaredMuda(selIds, { mudaTagId: 'muda-motion' }); return true; }
      if (sel) { store.toggleMuda(sel, 'muda-motion'); return true; }
    }
    return false;
  }
  if (e.ctrlKey || e.metaKey) return false;
  if (k === ' ') { store.media.toggle(); return true; }
  if (k === 'Enter') {
    if (e.shiftKey) store.stopActiveOperatorCapture();
    else store.advanceOperatorStep();
    return true;
  }
  if (k === '/') { store.setUiFlag({ jumpOpen: true }); return true; }
  if (k === 'ArrowLeft') { if (e.shiftKey) store.media.skip(-5); else store.media.step(-1); return true; }
  if (k === 'ArrowRight') { if (e.shiftKey) store.media.skip(5); else store.media.step(1); return true; }
  const letterIdx = opIndexFromKey(k);
  if (letterIdx >= 0) { store.toggleByIndex(letterIdx); return true; }
  if (k === 'Escape') {
    if (store.state.ui.editingOpId) { store.setUiFlag({ editingOpId: undefined }); return true; }
    if (store.state.ui.obsPopupOpen) { store.setUiFlag({ obsPopupOpen: false }); return true; }
    store.cancelCaptures();
    return true;
  }
  const selIds = store.state.ui.selectedObsIds;
  const sel = store.state.ui.selectedObsId;
  if (k === 'Delete' || k === 'Backspace') {
    if (selIds.length > 1) { store.batchDeleteObs(selIds); return true; }
    if (sel) { store.removeObs(sel); return true; }
  }
  return false;
}

export function Phase1Workspace() {
  const { ui, store } = useStudy();
  const layout = ui.prefs.layout;
  const pos = ui.prefs.panePositions ?? defaultPanePositions();
  const [hRatio, setHRatio] = useState(0.48);
  const [vRatio, setVRatio] = useState(0.48);
  const [rightW, setRightW] = useState(360);
  const [dropPane, setDropPane] = useState<'video' | 'timeline' | 'feed' | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const dragTarget = useRef<'h' | 'left' | 'right' | null>(null);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (handleHotkey(store, e)) e.preventDefault(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [store]);

  const onMove = (e: React.PointerEvent) => {
    if (!dragTarget.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    if (dragTarget.current === 'h') {
      const v = (e.clientY - r.top) / r.height;
      setHRatio(Math.min(0.85, Math.max(0.15, v)));
    } else if (dragTarget.current === 'left') {
      const v = (e.clientX - r.left) / r.width;
      setVRatio(Math.min(0.8, Math.max(0.15, v)));
    } else if (dragTarget.current === 'right') {
      const w = r.right - e.clientX;
      setRightW(Math.min(720, Math.max(240, Math.round(w))));
    }
  };

  const videoDocked = ui.videoPopout === 'docked';
  const feedDocked = layout !== 'cinema' && !ui.sidePanelHidden && ui.feedPopout === 'docked';
  const obsCount = ui.selectedObsIds.length || (ui.selectedObsId ? 1 : 0);

  const dockedEntries: { key: 'video' | 'timeline' | 'feed'; p: 'top' | 'bottom' | 'left' | 'right' }[] = [
    ...(videoDocked ? [{ key: 'video' as const, p: pos.video }] : []),
    { key: 'timeline' as const, p: pos.timeline },
    ...(feedDocked ? [{ key: 'feed' as const, p: pos.feed }] : []),
  ];
  const topBlocks = dockedEntries.filter(x => x.p === 'top');
  const leftBlocks = dockedEntries.filter(x => x.p === 'left');
  const bottomBlocks = dockedEntries.filter(x => x.p === 'bottom');
  const rightBlocks = dockedEntries.filter(x => x.p === 'right');
  const hasLower = leftBlocks.length + bottomBlocks.length + rightBlocks.length > 0;

  const renderPane = (k: 'video' | 'timeline' | 'feed') => (
    <div
      key={k}
      id={`pane-${k}`}
      className="p1-pane"
      style={dropPane === k ? { outline: '2px dashed var(--accent)', outlineOffset: -2 } : undefined}
      onDragOver={e => {
        if (e.dataTransfer.types.includes('text/timestudy-pane')) {
          e.preventDefault();
          if (dropPane !== k) setDropPane(k);
        }
      }}
      onDragLeave={() => { if (dropPane === k) setDropPane(null); }}
      onDrop={e => {
        const from = e.dataTransfer.getData('text/timestudy-pane') as 'video' | 'timeline' | 'feed' | '';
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

  return (
    <div className="col" style={{ gap: 0, flex: 1, minHeight: 0 }}>
      <ContextBar />
      <QuickCaptureBar />
      <div className={`p1 ${layout}`} id="phase1" data-layout={layout} ref={box} onPointerMove={onMove} onPointerUp={() => { dragTarget.current = null; }}>
        {layout === 'cinema' ? (
          <>
            {videoDocked ? (
              <div style={{ flex: 1, display: 'flex', minHeight: 0, minWidth: 0 }}>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}><VideoPlayerPanel /></div>
              </div>
            ) : null}
            <div className="p1-bottom" style={videoDocked ? { flex: '0 0 34%' } : { flex: 1, minHeight: 0 }}>
              <div className="p1-tl" style={{ overflow: 'hidden' }}><MultiTrackTimeline /></div>
            </div>
            {ui.drawerOpen ? <div className="drawer" id="cinema-drawer"><SmartInspectorPanel inDrawer /></div> : null}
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
                    <div className="p1-col-side p1-col-left" style={(bottomBlocks.length || rightBlocks.length) ? { flex: `0 0 ${vRatio * 100}%` } : { flex: 1 }}>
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
                    {(leftBlocks.length || bottomBlocks.length) ? (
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
      </div>

      {!videoDocked ? <VideoPlayerPanel /> : null}
      {layout !== 'cinema' && ui.feedPopout === 'floating' ? <SmartInspectorPanel /> : null}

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
    </div>
  );
}
