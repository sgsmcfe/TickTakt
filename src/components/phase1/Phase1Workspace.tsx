import { useEffect, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import type { StudyStore } from '../../state/StudyStore';
import { VideoPlayerPanel } from './VideoPlayerPanel';
import { ContextBar, MultiTrackTimeline } from './MultiTrackTimeline';
import { QuickCaptureBar } from './QuickCaptureBar';
import { BatchObservationInspector, ObservationInspector, SmartInspectorPanel } from './SmartInspectorPanel';
import { FloatingPopup } from '../FloatingPopup';
import { Seg } from '../common';
import { Icon } from '../Icons';
import { defaultPanePositions, type Prefs } from '../../storage/persistence';
import { opIndexFromKey, type CaptureScope } from '../../state/actions';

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
  const { project, ui, store } = useStudy();
  const layout = ui.prefs.layout;
  const pos = ui.prefs.panePositions ?? defaultPanePositions();
  const [ratio, setRatio] = useState(0.5);
  const [dragAxis, setDragAxis] = useState<'h' | 'v'>('v');
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (handleHotkey(store, e)) e.preventDefault(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [store]);

  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const v = dragAxis === 'v' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    setRatio(Math.min(0.85, Math.max(0.15, v)));
  };

  const videoDocked = ui.videoPopout === 'docked';
  const feedDocked = layout !== 'cinema' && !ui.sidePanelHidden && ui.feedPopout === 'docked';
  const obsCount = ui.selectedObsIds.length || (ui.selectedObsId ? 1 : 0);

  const activeSource = project.videos.find(v => v.id === ui.activeVideoId);
  const isLive = !!activeSource?.isLiveStopwatch;
  const firstVideo = project.videos.find(v => !v.isLiveStopwatch);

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

  const renderPane = (k: 'video' | 'timeline' | 'feed') => {
    if (k === 'video') return <div key="video" id="pane-video" className="p1-pane"><VideoPlayerPanel /></div>;
    if (k === 'timeline') return <div key="timeline" id="pane-timeline" className="p1-pane"><MultiTrackTimeline /></div>;
    return <div key="feed" id="pane-feed" className="p1-pane"><SmartInspectorPanel /></div>;
  };

  return (
    <div className="col" style={{ gap: 0, flex: 1, minHeight: 0 }}>
      <div className="row wrap" style={{ padding: '6px 10px', background: 'var(--panel)', borderBottom: '1px solid var(--border)' }}>
        <div className="seg" role="group" aria-label="Capture mode">
          <button type="button" id="btn-mode-video" className={!isLive ? 'on' : ''} onClick={() => {
            if (firstVideo) store.setActive({ activeVideoId: firstVideo.id });
            else store.toast('No video yet — click ＋ Video below to add one');
          }}><Icon name="video" size={13} /> Video Mode</button>
          <button type="button" id="btn-switch-live" className={isLive ? 'on' : ''} onClick={() => store.startLiveStopwatch()}><Icon name="stopwatch" size={13} /> Live Mode</button>
        </div>
        <div id="capture-scope-switch" className="row" style={{ gap: 6 }}>
          <span className="small muted">Focus</span>
          <Seg<CaptureScope>
            label="Capture focus"
            value={ui.captureScope}
            onChange={v => store.setUiFlag({ captureScope: v })}
            options={[
              { v: 'all', l: 'All' },
              { v: 'time_study', l: '⏱ Time Study' },
              { v: 'smed', l: '⚡ SMED' },
            ]}
          />
        </div>
        <span className="small muted">Layout</span>
        <Seg<Prefs['layout']> label="Workspace layout" value={layout} onChange={v => store.setPrefs({ layout: v })}
          options={[{ v: 'split_v', l: '⬒ Top / Bottom' }, { v: 'split_h', l: '◧ Left / Right' }, { v: 'cinema', l: '▣ Cinema' }]} />
        <button type="button" className={`btn sm ${ui.sidePanelHidden ? 'primary' : ''}`} id="btn-toggle-side"
          data-tip="Show / hide the Feed & Inspector panel to widen the Timeline"
          onClick={() => store.setUiFlag({ sidePanelHidden: !ui.sidePanelHidden })}>
          {ui.sidePanelHidden ? '◨ Show Feed' : '◨ Hide Feed'}
        </button>
        {!videoDocked ? (
          <button type="button" className="btn sm primary" id="btn-dock-video" onClick={() => store.setUiFlag({ videoPopout: 'docked' })} data-tip="Dock floating video back into workspace">
            ↙ Dock Video
          </button>
        ) : null}
        {ui.feedPopout === 'floating' && layout !== 'cinema' ? (
          <button type="button" className="btn sm primary" id="btn-dock-feed" onClick={() => store.setUiFlag({ feedPopout: 'docked' })} data-tip="Dock floating Feed back into workspace">
            ↙ Dock Feed
          </button>
        ) : null}
        <span className="spacer" />
        {layout === 'cinema' ? <button className="btn sm" id="btn-drawer" onClick={() => store.setUiFlag({ drawerOpen: !ui.drawerOpen })}>{ui.drawerOpen ? 'Close panel' : 'Open inspector'}</button> : null}
        <button className="btn sm" disabled={!ui.canUndo} onClick={() => store.undo()} data-tip="Undo (Ctrl+Z)">↶ Undo</button>
        <button className="btn sm" disabled={!ui.canRedo} onClick={() => store.redo()} data-tip="Redo (Ctrl+Y)">↷ Redo</button>
      </div>
      <ContextBar />
      <QuickCaptureBar />
      <div className={`p1 ${layout}`} id="phase1" data-layout={layout} ref={box} onPointerMove={onMove} onPointerUp={() => { dragging.current = false; }}>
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
              <div className="p1-band" style={hasLower ? { flex: `0 0 ${ratio * 100}%` } : { flex: 1 }}>
                {topBlocks.map(b => renderPane(b.key))}
              </div>
            ) : null}
            {topBlocks.length > 0 && hasLower ? (
              <div className="splitter h" role="separator" aria-label="Resize top and bottom panels"
                onPointerDown={e => { setDragAxis('h'); dragging.current = true; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
            ) : null}
            {hasLower ? (
              <div className="p1-mid">
                {leftBlocks.length > 0 ? (
                  <>
                    <div className="p1-col-side p1-col-left" style={(bottomBlocks.length || rightBlocks.length) ? { flex: `0 0 ${ratio * 100}%` } : { flex: 1 }}>
                      {leftBlocks.map(b => renderPane(b.key))}
                    </div>
                    {(bottomBlocks.length || rightBlocks.length) ? (
                      <div className="splitter v" role="separator" aria-label="Resize left and right panels"
                        onPointerDown={e => { setDragAxis('v'); dragging.current = true; try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ } }} />
                    ) : null}
                  </>
                ) : null}
                {bottomBlocks.length > 0 ? (
                  <div className="p1-center-band">
                    {bottomBlocks.map(b => renderPane(b.key))}
                  </div>
                ) : null}
                {rightBlocks.length > 0 ? (
                  <div className="p1-col-side p1-col-right" style={(leftBlocks.length || bottomBlocks.length) ? { flex: '0 0 360px' } : { flex: 1 }}>
                    {rightBlocks.map(b => renderPane(b.key))}
                  </div>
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
