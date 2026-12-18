import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FloatingPopup } from '../FloatingPopup';
import { useMedia, useStudy } from '../../state/StudyContext';
import { RATES } from '../../utils/mediaController';
import { captureOps, opHotkeyLetter } from '../../state/actions';
import { computeTakt } from '../../engine/capacity';
import { formatTime, timecode } from '../../engine/timeFormat';
import { SyntheticStage } from './SyntheticStage';
import { Icon } from '../Icons';

export function VideoPlayerPanel() {
  const { project, ui, store } = useStudy();
  const m = useMedia();
  const realVideos = project.videos.filter(v => !v.isLiveStopwatch);
  const liveSessions = project.videos.filter(v => v.isLiveStopwatch);
  const activeSource = project.videos.find(v => v.id === ui.activeVideoId) ?? realVideos[0] ?? liveSessions[0];
  const isLive = !!activeSource?.isLiveStopwatch;
  const video = isLive ? undefined : activeSource;
  const url = video ? ui.videoUrls[video.id] : undefined;
  const vref = useRef<HTMLVideoElement>(null);
  const cmpRef = useRef<HTMLVideoElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const relinkRef = useRef<HTMLInputElement>(null);
  const synthetic = !!video?.isSyntheticDemo;

  const [comparing, setComparing] = useState(false);
  const [compareVideoId, setCompareVideoId] = useState('');
  const [compareOffsetSec, setCompareOffsetSec] = useState(0);

  const otherVideos = realVideos.filter(v => v.id !== video?.id);
  const cmpVideo = !isLive && comparing ? (otherVideos.find(v => v.id === compareVideoId) ?? otherVideos[0]) : undefined;
  const cmpUrl = cmpVideo ? ui.videoUrls[cmpVideo.id] : undefined;
  const cmpTime = Math.max(0, m.time + compareOffsetSec);

  useEffect(() => {
    if (isLive) {
      store.media.attach(null);
      store.media.setRate(1);
      store.media.setLive(true);
      store.media.setDuration(0);
    } else if (url && !synthetic) {
      store.media.setLive(false);
      store.media.attach(vref.current);
    } else {
      store.media.attach(null);
      if (video) {
        store.media.setLive(false);
        store.media.setDuration(video.durationSec);
      }
    }
  }, [isLive, url, synthetic, video?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = cmpRef.current;
    if (isLive || !comparing || !el || !cmpUrl || cmpVideo?.isSyntheticDemo) return;
    if (Math.abs((el.currentTime || 0) - cmpTime) > 0.25) {
      try { el.currentTime = cmpTime; } catch { /* ignore */ }
    }
    el.playbackRate = m.rate;
    if (m.playing && el.paused) void el.play()?.catch(() => {});
    else if (!m.playing && !el.paused) el.pause();
  }, [isLive, comparing, cmpUrl, cmpVideo?.isSyntheticDemo, cmpTime, m.playing, m.rate]);

  const onAdd = (f: File | undefined) => {
    if (!f) return;
    store.media.attach(null);
    store.addVideo(f, 0);
  };
  const onRelinkFiles = (files: FileList | null) => {
    if (files?.length) store.relinkVideoFiles(files, video?.id);
  };
  const unlinkedCount = realVideos.filter(v => !v.isSyntheticDemo && !ui.videoUrls[v.id]).length;

  const popWinRef = useRef<Window | null>(null);
  const [popoutHost, setPopoutHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (ui.videoPopout !== 'window') {
      if (popWinRef.current && !popWinRef.current.closed) {
        try { popWinRef.current.close(); } catch { /* noop */ }
      }
      popWinRef.current = null;
      setPopoutHost(null);
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    const mountIntoWindow = (win: Window) => {
      if (cancelled) { try { win.close(); } catch { /* noop */ } return; }
      popWinRef.current = win;
      win.document.title = `${isLive ? 'Live' : 'Video'} · ${activeSource?.name ?? project.name}`;
      win.document.documentElement.dataset.theme = ui.prefs.theme;

      const head = win.document.head;
      document.querySelectorAll('style, link[rel="stylesheet"]').forEach(node => {
        head.appendChild(node.cloneNode(true));
      });
      win.document.body.style.margin = '0';
      win.document.body.style.height = '100vh';
      win.document.body.style.display = 'flex';
      win.document.body.style.flexDirection = 'column';
      win.document.body.style.overflow = 'hidden';

      const container = win.document.createElement('div');
      container.id = 'video-popout-root';
      container.style.flex = '1';
      container.style.display = 'flex';
      container.style.flexDirection = 'column';
      container.style.minHeight = '0';
      win.document.body.innerHTML = '';
      win.document.body.appendChild(container);
      setPopoutHost(container);

      const handleBeforeUnload = () => {
        popWinRef.current = null;
        setPopoutHost(null);
        store.setUiFlag({ videoPopout: 'docked' });
      };
      win.addEventListener('beforeunload', handleBeforeUnload);
      pollTimer = setInterval(() => {
        if (win.closed) {
          if (pollTimer) clearInterval(pollTimer);
          handleBeforeUnload();
        }
      }, 450);
    };

    const openWindow = async () => {
      try {
        const dpi = (window as unknown as { documentPictureInPicture?: { requestWindow: (o?: { width?: number; height?: number }) => Promise<Window> } }).documentPictureInPicture;
        if (dpi?.requestWindow) {
          const w = await dpi.requestWindow({ width: 780, height: 480 });
          mountIntoWindow(w);
          return;
        }
      } catch { /* fallback to window.open */ }

      const w = typeof window.open === 'function'
        ? window.open('', 'TimeStudyVideoWindow', 'popup=yes,width=780,height=480,resizable=yes')
        : null;
      if (w) {
        mountIntoWindow(w);
      } else {
        store.toast('Popup window blocked by browser — opened floating popup instead');
        store.setUiFlag({ videoPopout: 'floating' });
      }
    };

    void openWindow();
    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (popWinRef.current && !popWinRef.current.closed) {
        try { popWinRef.current.close(); } catch { /* noop */ }
      }
      popWinRef.current = null;
      setPopoutHost(null);
    };
  }, [ui.videoPopout]); // eslint-disable-line react-hooks/exhaustive-deps

  const curCap = store.getActiveOperatorCapture();
  const curCapOp = curCap ? project.operations.find(o => o.id === curCap.operationId) : undefined;
  const curCapOpr = curCap ? project.operators.find(o => o.id === curCap.operatorId) : undefined;
  const nextOp = store.getNextOpForActiveOperator();
  const ops = useMemo(
    () => captureOps(project, ui.captureScope, ui.activeOperatorId, ui.filterByOperator && !!ui.activeOperatorId, ui.activeStationId, ui.filterByStation && !!ui.activeStationId),
    [project, ui.captureScope, ui.activeOperatorId, ui.filterByOperator, ui.activeStationId, ui.filterByStation],
  );
  const nextIdx = nextOp ? ops.findIndex(o => o.id === nextOp.id) : -1;
  const nextLetter = nextIdx >= 0 ? opHotkeyLetter(nextIdx) : undefined;
  const activeOp = project.operators.find(o => o.id === ui.activeOperatorId);
  const takt = useMemo(() => computeTakt(project.takt), [project.takt]);
  const sessionObs = useMemo(
    () => project.observations.filter(o => activeSource && o.videoId === activeSource.id),
    [project.observations, activeSource],
  );
  const completedCycles = useMemo(() => {
    const s = new Set<number>();
    for (const o of sessionObs) if (o.cycleIndex !== undefined) s.add(o.cycleIndex);
    return s.size || (sessionObs.length > 0 ? 1 : 0);
  }, [sessionObs]);
  const elapsed = curCap ? Math.max(0, m.time - curCap.startSec) : 0;
  const detached = ui.videoPopout !== 'docked';

  const resetLiveClock = () => {
    store.cancelCaptures();
    store.media.pause();
    store.media.seek(0);
    store.toast('Stopwatch clock reset to 00:00.0 (recorded laps kept)');
  };

  const stageAndTransport = (inPopout: boolean) => (
    <div className="p1-video" id={inPopout ? 'video-panel-detached' : 'video-panel'} style={inPopout ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' } : undefined}>
      <div className="stage" style={!isLive && comparing && cmpVideo ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, padding: 6, ...(inPopout ? { flex: 1, minHeight: 220 } : {}) } : (inPopout ? { flex: 1, minHeight: 220 } : undefined)}>
        {isLive ? (
          <div className="live-stage" id="live-stopwatch-stage" style={{ width: '100%', height: '100%', justifyContent: 'center' }}>
            <div className="row wrap" style={{ width: '100%', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span className="badge" style={{ background: m.playing ? 'rgba(34,181,115,.22)' : 'rgba(194,186,176,.16)', color: m.playing ? '#8ef0bd' : 'var(--transport-text)', borderColor: m.playing ? 'var(--va)' : 'var(--transport-border)' }}>
                  <Icon name="stopwatch" size={12} /> LIVE GEMBA STOPWATCH {ui.captureScope === 'smed' ? '· SMED MODE' : ''} {m.playing ? '· RUNNING' : '· PAUSED'}
                </span>
                <div className="mono" id="live-clock-display" style={{ fontSize: 38, fontWeight: 700, letterSpacing: 1, marginTop: 2 }}>{timecode(m.time)}</div>
              </div>
              <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
                <div className="row wrap" style={{ gap: 6 }}>
                  <span className="badge" style={{ background: 'var(--transport-surface)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}>
                    Operator: <b>{activeOp ? `${activeOp.name} (override)` : 'Auto (routing)'}</b>
                  </span>
                  <span className="badge" style={{ background: 'var(--transport-surface)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}>
                    Laps: <b>{sessionObs.length}</b> · Cycles: <b>{completedCycles}</b>
                  </span>
                  {takt.taktSec > 0 ? (
                    <span className="badge" style={{ background: 'var(--transport-surface)', color: '#ffb4ae', borderColor: 'var(--transport-border)' }}>
                      Takt: <b>{formatTime(takt.taktSec, project.timeUnit, 1)}</b>
                    </span>
                  ) : null}
                </div>
                {curCapOp ? (
                  <div className="row" style={{ marginTop: 4, background: 'rgba(240,68,56,.22)', border: '1px solid rgba(255,115,106,.55)', padding: '4px 10px', borderRadius: 4 }}>
                    <span className="rec-dot" />
                    <span style={{ color: '#ffb4ae' }}>Recording: <b>{curCapOp.name}</b>{curCapOpr ? ` · ${curCapOpr.code}` : ''}</span>
                    <span className="mono" style={{ fontSize: 17, fontWeight: 700, color: '#ffffff' }}>{elapsed.toFixed(1)} s</span>
                  </div>
                ) : (
                  <span className="small" style={{ color: 'var(--transport-muted)', marginTop: 4 }}>Ready — press A–Z, Enter, click Start, or click any Timeline lane</span>
                )}
              </div>
            </div>

            <div className="row wrap" style={{ marginTop: 6 }}>
              <button type="button" className="btn primary" id="btn-live-next" onClick={() => store.advanceOperatorStep()}>
                {curCapOp
                  ? `→ Next: ${nextLetter ? `${nextLetter}. ` : ''}${nextOp?.name ?? 'Loop'} (Enter)`
                  : `▶ Start: ${nextLetter ? `${nextLetter}. ` : ''}${nextOp?.name ?? 'First Step'} (Enter)`}
              </button>
              <button type="button" className="btn" id="btn-live-stop" disabled={!curCap}
                title="Stop current step without chaining (Shift+Enter or Alt+S)"
                onClick={() => store.stopActiveOperatorCapture()}>
                ■ Stop Step (Shift+Enter)
              </button>
              <button type="button" className="btn" id="btn-live-pause" onClick={() => { if (!m.playing) { store.media.setRate(1); store.media.setLive(true); } store.media.toggle(); }}>
                {m.playing ? '❚❚ Pause Clock (Space)' : '▶ Resume Clock (Space)'}
              </button>
              <button type="button" className="btn" id="btn-live-jump" onClick={() => store.setUiFlag({ jumpOpen: true })}>
                <Icon name="search" size={13} /> Jump Op (/)
              </button>
            </div>
          </div>
        ) : !video ? (
          <div className="empty" style={{ color: 'var(--transport-text)' }}>
            <p>No video in this study yet.</p>
            <div className="row wrap" style={{ justifyContent: 'center' }}>
              <button className="btn primary" id="btn-add-video-empty" onClick={() => addRef.current?.click()}>＋ Add a video file</button>
              <button className="btn" id="btn-live-stopwatch-empty" onClick={() => store.startLiveStopwatch()}><Icon name="stopwatch" size={14} /> Open Live Stopwatch (No Video)</button>
            </div>
            <p className="small" style={{ color: 'var(--transport-muted)' }}>Videos stay on your computer — they are never uploaded.</p>
          </div>
        ) : synthetic ? (
          <SyntheticStage project={project} time={m.time} videoId={video.id} />
        ) : url ? (
          <video key={video.id} ref={vref} src={url} id="video-el" playsInline preload="auto" onClick={() => store.media.toggle()}
            onLoadedMetadata={e => store.setVideoDuration(video.id, e.currentTarget.duration)} />
        ) : (
          <div className="empty" style={{ color: 'var(--transport-text)' }} id="relink-prompt">
            <p>Video file <b>{video.fileName}</b> is not linked in this browser session.</p>
            <button className="btn primary" id="btn-relink" onClick={() => relinkRef.current?.click()}><Icon name="link" size={14} /> Relink Video{unlinkedCount > 1 ? `s (${unlinkedCount})` : ''}</button>
            <p className="small" style={{ color: 'var(--transport-muted)' }}>Select 1 or multiple MP4 files — filenames are matched automatically.</p>
          </div>
        )}

        {!isLive && video ? (
          <div id="video-chrono-hud" style={{ position: 'absolute', top: 8, right: 8, zIndex: 2, display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(22,21,18,.82)', color: '#fff', padding: '4px 9px', borderRadius: 6, border: '1px solid var(--transport-border)', pointerEvents: 'none' }}>
            {curCapOp ? (
              <>
                <span className="rec-dot" />
                <span className="small" style={{ color: '#ffb4ae' }}><b>{curCapOp.code || curCapOp.name}</b></span>
                <span className="mono" style={{ fontWeight: 700 }}>{elapsed.toFixed(1)}s</span>
                <span style={{ opacity: 0.45 }}>|</span>
              </>
            ) : null}
            <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>{timecode(m.time)}</span>
          </div>
        ) : null}

        {!isLive && comparing && cmpVideo ? (
          <div id="compare-stage" style={{ position: 'relative', width: '100%', height: '100%', display: 'grid', placeItems: 'center', border: '1px solid var(--transport-border)', borderRadius: 4, overflow: 'hidden', background: 'var(--stage-bg)' }}>
            <span className="badge" style={{ position: 'absolute', top: 6, left: 6, zIndex: 2, background: 'rgba(22,21,18,.88)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}>
              Compare: {cmpVideo.name} ({timecode(cmpTime)})
            </span>
            {cmpVideo.isSyntheticDemo ? (
              <SyntheticStage project={project} time={cmpTime} videoId={cmpVideo.id} />
            ) : cmpUrl ? (
              <video key={cmpVideo.id} ref={cmpRef} src={cmpUrl} muted playsInline style={{ maxWidth: '100%', maxHeight: '100%' }} />
            ) : (
              <span className="small" style={{ color: 'var(--transport-muted)', padding: 12, textAlign: 'center' }}>
                Relink "{cmpVideo.fileName}" to preview side-by-side.
              </span>
            )}
          </div>
        ) : null}
      </div>
      <div className="transport" style={{ flexWrap: 'wrap' }}>
        <select aria-label="Active capture source" id="sel-video" value={activeSource?.id ?? ''} onChange={e => store.setActive({ activeVideoId: e.target.value })} data-tip="Switch active video or live stopwatch session">
          {realVideos.length > 0 ? (
            <optgroup label="Videos">
              {realVideos.map(v => <option key={v.id} value={v.id}>🎥 {v.name}</option>)}
            </optgroup>
          ) : null}
          {liveSessions.length > 0 ? (
            <optgroup label="Live Stopwatch Sessions">
              {liveSessions.map(v => <option key={v.id} value={v.id}>⏱ {v.name}</option>)}
            </optgroup>
          ) : null}
          {project.videos.length === 0 ? <option value="">(no source)</option> : null}
        </select>
        <button className="btn sm" id="btn-add-video" onClick={() => addRef.current?.click()} data-tip="Add a video file">＋ Video</button>
        <button className="btn sm" id="btn-live-stopwatch" onClick={() => store.startLiveStopwatch(isLive ? `Live Session ${liveSessions.length + 1}` : undefined)} data-tip={isLive ? 'Create a new Live Stopwatch session' : 'Switch to Live Stopwatch mode (no video needed)'}>
          <Icon name="stopwatch" size={13} /> {isLive ? '＋ Live' : 'Live'}
        </button>
        {activeSource ? (
          <button type="button" className="btn sm ghost danger" id="btn-remove-video" aria-label={isLive ? 'Remove active live session' : 'Remove active video'} data-tip={isLive ? 'Remove active live session and its laps' : 'Remove active video and its observations'}
            onClick={() => { if (confirm(`Remove "${activeSource.name}" and all its observations?`)) store.removeVideo(activeSource.id); }}>
            <Icon name="trash" size={13} />
          </button>
        ) : null}
        {!isLive && unlinkedCount > 0 ? (
          <button type="button" className="btn sm" id="btn-relink-batch" onClick={() => relinkRef.current?.click()} data-tip="Select multiple video files to relink matching filenames in one click">
            <Icon name="link" size={13} /> Relink ({unlinkedCount})
          </button>
        ) : null}
        {!isLive && otherVideos.length > 0 ? (
          <button className={`btn sm ${comparing ? 'on' : ''}`} id="btn-compare-video" onClick={() => setComparing(c => !c)} data-tip="Side-by-side synchronized comparison">
            ⧉ Compare
          </button>
        ) : null}
        {!isLive && comparing && otherVideos.length > 0 ? (
          <>
            <select aria-label="Comparison video" value={cmpVideo?.id ?? ''} onChange={e => setCompareVideoId(e.target.value)}>
              {otherVideos.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <label className="row small" style={{ gap: 4 }}>Δt
              <input type="number" step="0.5" style={{ width: 58 }} aria-label="Comparison offset seconds" value={compareOffsetSec} onChange={e => setCompareOffsetSec(Number(e.target.value) || 0)} />s
            </label>
          </>
        ) : null}
        <span className="spacer" />
        {isLive ? (
          <>
            <button type="button" className="btn sm" id="btn-reset-live-clock" onClick={resetLiveClock} data-tip="Reset stopwatch clock to 00:00.0 (laps kept)">↺ Reset Clock</button>
            <button className="btn" id="btn-play" data-tip="Play / Pause Clock (Space)" onClick={() => { if (!m.playing) { store.media.setRate(1); store.media.setLive(true); } store.media.toggle(); }}>
              {m.playing ? '❚❚ Pause' : '▶ Resume'}
            </button>
            <span className="mono" id="timecode">{timecode(m.time)}</span>
          </>
        ) : (
          <>
            <button className="btn sm mono" data-tip="Back 5 s (Shift+←)" onClick={() => store.media.skip(-5)}>« 5s</button>
            <button className="btn sm" data-tip="Previous frame (←)" onClick={() => store.media.step(-1)}>◀|</button>
            <button className="btn" id="btn-play" data-tip="Play / Pause (Space)" onClick={() => store.media.toggle()} disabled={!video}>{m.playing ? '❚❚ Pause' : '▶ Play'}</button>
            <button className="btn sm" data-tip="Next frame (→)" onClick={() => store.media.step(1)}>|▶</button>
            <button className="btn sm mono" data-tip="Forward 5 s (Shift+→)" onClick={() => store.media.skip(5)}>5s »</button>
            <span className="mono" id="timecode">{timecode(m.time)} / {timecode(m.duration)}</span>
            <select aria-label="Playback speed" id="sel-rate" value={m.rate} onChange={e => store.media.setRate(Number(e.target.value))} data-tip="Playback speed">
              {RATES.map(r => <option key={r} value={r}>{r}×</option>)}
            </select>
          </>
        )}
        {inPopout ? (
          <>
            <button type="button" className="btn sm primary" onClick={() => store.advanceOperatorStep()} data-tip="Record next step (Enter)">
              {curCapOp ? `⏭ ${curCapOp.code || curCapOp.name.slice(0, 12)}` : '▶ Start (Enter)'}
            </button>
            <button type="button" className="btn sm" disabled={!curCap} onClick={() => store.stopActiveOperatorCapture()} data-tip="Stop current step without chaining (Shift+Enter / Alt+S)">■ Stop</button>
            <button type="button" className="btn sm" id="btn-dock-video" onClick={() => store.setUiFlag({ videoPopout: 'docked' })} data-tip="Return back into the main study layout">↙ Dock</button>
          </>
        ) : (
          <>
            <button type="button" className="btn sm" id="btn-float-video" onClick={() => store.setUiFlag({ videoPopout: 'floating' })} data-tip="Move into a floating draggable popup inside the workspace">▣ Float</button>
            <button type="button" className="btn sm" id="btn-detach-video" onClick={() => store.setUiFlag({ videoPopout: 'window' })} data-tip="Open in a separate 2nd window (great for dual monitors)">🗗 Detach</button>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {!detached ? stageAndTransport(false) : (
        <div className="p1-detached-bar" id="video-panel">
          <span className="row" style={{ gap: 6 }}>
            <span className="badge good">{ui.videoPopout === 'window' ? '🗗 2nd Window' : '▣ Floating'}</span>
            <b>{activeSource?.name ?? (isLive ? 'Live Stopwatch' : 'Video')}</b>
            <span className="mono faint">{isLive ? timecode(m.time) : `${timecode(m.time)} / ${timecode(m.duration)}`}</span>
          </span>
          <span className="row" style={{ gap: 6 }}>
            <button type="button" className="btn sm" onClick={() => store.media.toggle()} disabled={!activeSource}>{m.playing ? '❚❚ Pause' : '▶ Play'}</button>
            {ui.videoPopout !== 'floating' ? (
              <button type="button" className="btn sm" id="btn-float-video" onClick={() => store.setUiFlag({ videoPopout: 'floating' })} data-tip="Switch to in-page floating popup">▣ Float</button>
            ) : (
              <button type="button" className="btn sm" id="btn-detach-video" onClick={() => store.setUiFlag({ videoPopout: 'window' })} data-tip="Move into separate browser window">🗗 2nd Window</button>
            )}
            <button type="button" className="btn sm primary" id="btn-dock-video" onClick={() => store.setUiFlag({ videoPopout: 'docked' })} data-tip="Dock back into main layout">↙ Dock</button>
          </span>
        </div>
      )}

      {ui.videoPopout === 'floating' && createPortal(
        <FloatingPopup
          id="video-float-popup"
          title={isLive ? `⏱ ${activeSource?.name ?? 'Live Stopwatch'}` : `🎬 ${video?.name ?? 'Video Player'}`}
          onClose={() => store.setUiFlag({ videoPopout: 'docked' })}
          defaultPos={{ x: 48, y: 84 }}
          defaultSize={{ w: 620, h: 420 }}
          minSize={{ w: 380, h: 280 }}
        >
          {stageAndTransport(true)}
        </FloatingPopup>,
        document.body,
      )}

      {ui.videoPopout === 'window' && popoutHost ? createPortal(stageAndTransport(true), popoutHost) : null}

      <input ref={addRef} data-testid="input-add-video" type="file" accept="video/*" hidden onChange={e => { onAdd(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={relinkRef} type="file" accept="video/*" multiple hidden onChange={e => { onRelinkFiles(e.target.files); e.target.value = ''; }} />
    </>
  );
}
