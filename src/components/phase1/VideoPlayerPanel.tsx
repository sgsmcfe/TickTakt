import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FloatingPopup, useDetachedWindow } from '../FloatingPopup';
import { useMedia, useStudy } from '../../state/StudyContext';
import { RATES } from '../../utils/mediaController';
import { computeTakt } from '../../engine/capacity';
import { formatTime, timecode } from '../../engine/timeFormat';
import { supportsVideoFolderPicker } from '../../storage/videoRelink';
import { SyntheticStage } from './SyntheticStage';
import { ZoomableVideoViewport } from '../shared/ZoomableVideoViewport';
import { getVideoZoom, isZoomed, resetVideoZoom, setVideoZoom, useVideoZoom } from '../../utils/videoZoom';
import { Icon } from '../Icons';
import { tr } from '../../utils/i18n';

export function VideoPlayerPanel() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const fr = lang === 'fr';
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
  const folderRelinkRef = useRef<HTMLInputElement>(null);
  const synthetic = !!video?.isSyntheticDemo;

  const [comparing, setComparing] = useState(false);
  const [compareVideoId, setCompareVideoId] = useState('');
  const [compareOffsetSec, setCompareOffsetSec] = useState(0);
  const [pathDraft, setPathDraft] = useState('');
  const [zoneMode, setZoneMode] = useState(false);
  const [compareZoomSync, setCompareZoomSync] = useState(false);

  useEffect(() => {
    setPathDraft(video?.sourcePath ?? video?.fileName ?? '');
    setZoneMode(false);
  }, [video?.id, video?.sourcePath, video?.fileName, isLive]);

  const otherVideos = realVideos.filter(v => v.id !== video?.id);
  const cmpVideo = !isLive && comparing ? (otherVideos.find(v => v.id === compareVideoId) ?? otherVideos[0]) : undefined;
  const cmpUrl = cmpVideo ? ui.videoUrls[cmpVideo.id] : undefined;
  const cmpTime = Math.max(0, m.time + compareOffsetSec);

  const mainZoomKey = video ? `main:${video.id}` : 'main:none';
  const cmpZoomKey = cmpVideo ? `cmp:${cmpVideo.id}` : 'cmp:none';
  const mainZoom = useVideoZoom(mainZoomKey);
  const cmpZoom = useVideoZoom(cmpZoomKey);
  const canZoomMain = !isLive && !!video && (synthetic || !!url);
  const mainZoomed = isZoomed(mainZoom);
  const cmpZoomed = !isLive && comparing && !!cmpVideo && isZoomed(cmpZoom);
  const anyZoomed = mainZoomed || cmpZoomed;
  const compareSyncKeys = !isLive && comparing && cmpVideo && compareZoomSync ? [mainZoomKey, cmpZoomKey] : undefined;

  const toggleCompareZoomSync = () => {
    setCompareZoomSync(prev => {
      const next = !prev;
      if (next && cmpVideo) {
        const mz = getVideoZoom(mainZoomKey);
        const cz = getVideoZoom(cmpZoomKey);
        if (isZoomed(mz)) setVideoZoom(cmpZoomKey, mz);
        else if (isZoomed(cz)) setVideoZoom(mainZoomKey, cz);
      }
      return next;
    });
  };

  const resetAllZooms = () => {
    const keys = [mainZoomKey, ...(comparing && cmpVideo ? [cmpZoomKey] : [])];
    resetVideoZoom(keys);
    setZoneMode(false);
  };

  useEffect(() => {
    const onHotkey = () => {
      if (!canZoomMain) return;
      const mz = getVideoZoom(mainZoomKey);
      const cz = comparing && cmpVideo ? getVideoZoom(cmpZoomKey) : undefined;
      if (isZoomed(mz) || (cz && isZoomed(cz))) {
        resetVideoZoom([mainZoomKey, ...(comparing && cmpVideo ? [cmpZoomKey] : [])]);
        setZoneMode(false);
      } else {
        setZoneMode(z => !z);
      }
    };
    const onEsc = () => setZoneMode(false);
    window.addEventListener('ticktakt:video-zoom-hotkey', onHotkey);
    window.addEventListener('ticktakt:video-zoom-escape', onEsc);
    return () => {
      window.removeEventListener('ticktakt:video-zoom-hotkey', onHotkey);
      window.removeEventListener('ticktakt:video-zoom-escape', onEsc);
    };
  }, [canZoomMain, mainZoomKey, cmpZoomKey, comparing, cmpVideo]);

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
  const handleAddClick = () => {
    void store.pickAndAddVideo().then(handled => {
      if (!handled) addRef.current?.click();
    });
  };
  const handleRelinkClick = () => {
    void store.pickAndRelinkVideos(video?.id).then(handled => {
      if (!handled) relinkRef.current?.click();
    });
  };
  const handleRelinkFolderClick = () => {
    if (supportsVideoFolderPicker() && !navigator.webdriver) {
      void store.chooseVideoFolder();
    } else {
      folderRelinkRef.current?.click();
    }
  };
  const unlinkedCount = realVideos.filter(v => !v.isSyntheticDemo && !ui.videoUrls[v.id]).length;
  const pendingAutoCount = ui.videoRelink.pendingPermissionCount;

  const popoutHost = useDetachedWindow({
    active: ui.videoPopout === 'window',
    title: `${isLive ? 'Live' : 'Video'} · ${activeSource?.name ?? project.name}`,
    rootId: 'video-popout-root',
    windowName: 'TickTaktVideoWindow',
    theme: ui.prefs.theme,
    width: 780,
    height: 480,
    onFallbackFloat: () => {
      store.toast('Popup window blocked by browser — opened floating popup instead');
      store.setUiFlag({ videoPopout: 'floating' });
    },
    onClose: () => store.setUiFlag({ videoPopout: 'docked' }),
  });

  useEffect(() => {
    const win = popoutHost?.ownerDocument?.defaultView;
    if (!win || !canZoomMain) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'z' || e.key === 'Z' || e.key === 'Ω' || e.key === 'Â')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('ticktakt:video-zoom-hotkey'));
      } else if (e.key === 'Escape') {
        setZoneMode(false);
      }
    };
    win.addEventListener('keydown', onKey);
    return () => win.removeEventListener('keydown', onKey);
  }, [popoutHost, canZoomMain]);

  const curCap = store.getActiveOperatorCapture();
  const curCapOp = curCap ? project.operations.find(o => o.id === curCap.operationId) : undefined;
  const curCapOpr = curCap ? project.operators.find(o => o.id === curCap.operatorId) : undefined;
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
      <div className="stage" style={!isLive && comparing && cmpVideo ? { position: 'relative', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, padding: 6, ...(inPopout ? { flex: 1, minHeight: 220 } : {}) } : { position: 'relative', ...(inPopout ? { flex: 1, minHeight: 220 } : {}) }}>
        <div className="pane-overlay-controls">
          {inPopout ? (
            <button type="button" className="btn sm" id="btn-dock-video-popup" onClick={() => store.setUiFlag({ videoPopout: 'docked' })} data-tip="Return back into the main study layout">↙ Dock</button>
          ) : (
            <>
              <span
                className="btn sm"
                data-pane-drag="video"
                draggable
                title="Glisser-déposer sur Timeline ou Feed pour échanger les emplacements"
                style={{ cursor: 'grab', userSelect: 'none' }}
                onDragStart={e => { e.dataTransfer.setData('text/ticktakt-pane', 'video'); e.dataTransfer.effectAllowed = 'move'; }}
              >⋮⋮</span>
              <button type="button" className="btn sm" id="btn-float-video" onClick={() => store.setUiFlag({ videoPopout: 'floating' })} data-tip={fr ? 'Afficher dans une fenêtre flottante déplaçable' : 'Move into a floating draggable popup inside the workspace'}>▣ {fr ? 'Flottant' : 'Float'}</button>
              <button type="button" className="btn sm" id="btn-detach-video" onClick={() => store.setUiFlag({ videoPopout: 'window' })} data-tip={fr ? 'Ouvrir dans une 2e fenêtre séparée (double écran)' : 'Open in a separate 2nd window (great for dual monitors)'}>🗗 {fr ? 'Détacher' : 'Detach'}</button>
            </>
          )}
        </div>
        {isLive ? (
          <div className="live-stage" id="live-stopwatch-stage" style={{ width: '100%', height: '100%', justifyContent: 'center', paddingTop: 34 }}>
            <div className="row wrap" style={{ width: '100%', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <span className="badge" style={{ background: m.playing ? 'rgba(34,181,115,.22)' : 'rgba(194,186,176,.16)', color: m.playing ? '#8ef0bd' : 'var(--transport-text)', borderColor: m.playing ? 'var(--va)' : 'var(--transport-border)' }}>
                  <Icon name="stopwatch" size={12} /> {fr ? 'CHRONO GEMBA LIVE' : 'LIVE GEMBA STOPWATCH'} {ui.captureScope === 'smed' ? (fr ? '· MODE SMED' : '· SMED MODE') : ''} {m.playing ? (fr ? '· EN COURS' : '· RUNNING') : (fr ? '· EN PAUSE' : '· PAUSED')}
                </span>
                <div className="mono" id="live-clock-display" style={{ fontSize: 38, fontWeight: 700, letterSpacing: 1, marginTop: 2 }}>{timecode(m.time)}</div>
              </div>
              <div className="col" style={{ alignItems: 'flex-end', gap: 4 }}>
                <div className="row wrap" style={{ gap: 6, justifyContent: 'flex-end' }}>
                  <span className="badge" style={{ background: 'var(--transport-surface)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}>
                    {fr ? 'Opérateur :' : 'Operator:'} <b>{activeOp ? `${activeOp.name} (${fr ? 'forcé' : 'override'})` : (fr ? 'Auto (gamme)' : 'Auto (routing)')}</b>
                  </span>
                  <span className="badge" style={{ background: 'var(--transport-surface)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}>
                    {fr ? 'Prises :' : 'Laps:'} <b>{sessionObs.length}</b> · {fr ? 'Cycles :' : 'Cycles:'} <b>{completedCycles}</b>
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
                    <span style={{ color: '#ffb4ae' }}>{fr ? 'Enregistrement :' : 'Recording:'} <b>{curCapOp.name}</b>{curCapOpr ? ` · ${curCapOpr.code}` : ''}</span>
                    <span className="mono" style={{ fontSize: 17, fontWeight: 700, color: '#ffffff' }}>{elapsed.toFixed(1)} s</span>
                  </div>
                ) : (
                  <span className="small" style={{ color: 'var(--transport-muted)', marginTop: 4 }}>{fr ? 'Prêt — utilisez la barre de capture, A–Z ou Entrée' : 'Ready — use Timeline capture bar, A–Z, or Enter'}</span>
                )}
              </div>
            </div>
          </div>
        ) : !video ? (
          <div className="empty col" style={{ color: 'var(--transport-text)', gap: 10, maxWidth: 640, margin: '0 auto' }}>
            <b style={{ fontSize: 15 }}>{tr(lang, 'p1.empty.title')}</b>
            <div className="col" style={{ gap: 3, fontSize: 12, color: 'var(--transport-muted)', textAlign: 'left' }}>
              <span>{tr(lang, 'p1.empty.s1')}</span>
              <span>{tr(lang, 'p1.empty.s2')}</span>
              <span>{tr(lang, 'p1.empty.s3')}</span>
            </div>
            <div className="row wrap" style={{ justifyContent: 'center', gap: 8 }}>
              <button type="button" className="btn primary" id="btn-add-video-empty" onClick={handleAddClick}>{tr(lang, 'p1.empty.addVideo')}</button>
              <button
                type="button"
                className="btn"
                id="btn-live-stopwatch-empty"
                style={{ background: 'var(--transport-surface)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}
                onClick={() => store.startLiveStopwatch()}
              >
                <Icon name="stopwatch" size={14} /> {tr(lang, 'p1.empty.live')}
              </button>
              <button
                type="button"
                className="btn ghost"
                id="btn-sample-demo-video-empty"
                style={{ color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}
                onClick={() => store.addSampleDemoVideo()}
              >
                {tr(lang, 'p1.empty.sample')}
              </button>
              <button
                type="button"
                className="btn"
                id="btn-sample-demo-ready"
                style={{ background: 'var(--transport-surface)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}
                onClick={() => store.addSampleDemoWithStarterOps()}
              >
                ⚡ {tr(lang, 'p1.empty.sampleReady')}
              </button>
            </div>
            <p className="small" style={{ color: 'var(--transport-muted)', margin: 0 }}>{tr(lang, 'p1.empty.privacy')}</p>
          </div>
        ) : synthetic || url ? (
          <ZoomableVideoViewport
            id="video-zoom-stage"
            zoomKey={mainZoomKey}
            syncKeys={compareSyncKeys}
            zoneMode={zoneMode}
            onZoneModeDone={() => setZoneMode(false)}
          >
            {synthetic ? (
              <SyntheticStage project={project} time={m.time} videoId={video.id} />
            ) : (
              <video key={video.id} ref={vref} src={url} id="video-el" playsInline preload="auto" onClick={() => store.media.toggle()}
                onLoadedMetadata={e => store.setVideoDuration(video.id, e.currentTarget.duration)} />
            )}
          </ZoomableVideoViewport>
        ) : (
          <div className="empty" style={{ color: 'var(--transport-text)', gap: 8 }} id="relink-prompt">
            <p style={{ margin: 0 }}>
              {fr
                ? <>La vidéo <b>{video.fileName}</b> n&apos;est pas encore reliée dans cette session.</>
                : <>Video file <b>{video.fileName}</b> is not linked in this browser session.</>}
            </p>
            <div className="row wrap" style={{ justifyContent: 'center', gap: 6 }}>
              {pendingAutoCount > 0 ? (
                <button
                  type="button"
                  className="btn primary"
                  id="btn-auto-relink"
                  onClick={() => void store.autoRelinkVideos({ requestPermission: true })}
                  data-tip={fr ? 'Autoriser l’accès au dossier / fichier mémorisé et relier automatiquement' : 'Grant read permission on remembered folder/handles and auto-relink immediately'}
                >
                  <Icon name="link" size={14} /> {fr ? `Relier auto (${pendingAutoCount})` : `Auto-relink (${pendingAutoCount})`}
                </button>
              ) : null}
              <button
                type="button"
                className={pendingAutoCount > 0 ? 'btn' : 'btn primary'}
                id="btn-relink"
                onClick={handleRelinkClick}
              >
                <Icon name="link" size={14} /> {fr ? `Relier vidéo${unlinkedCount > 1 ? `s (${unlinkedCount})` : ''}` : `Relink Video${unlinkedCount > 1 ? `s (${unlinkedCount})` : ''}`}
              </button>
              <button
                type="button"
                className="btn"
                id="btn-relink-folder"
                onClick={handleRelinkFolderClick}
                data-tip={fr ? 'Choisir le dossier contenant les vidéos pour un relink automatique par chemin à chaque ouverture' : 'Pick the folder containing your videos for automatic path-based relinking on every open'}
              >
                <Icon name="folder" size={14} /> {fr ? 'Dossier vidéos' : 'Video Folder'}
              </button>
            </div>
            <div className="row" style={{ gap: 6, maxWidth: 460, width: '100%', justifyContent: 'center' }}>
              <input
                id="input-video-source-path"
                type="text"
                className="mono"
                style={{ flex: 1, minWidth: 180, fontSize: 11.5, padding: '4px 8px', background: 'rgba(255,255,255,.08)', color: 'var(--transport-text)', border: '1px solid var(--transport-border)', borderRadius: 4 }}
                value={pathDraft}
                aria-label={fr ? 'Chemin d’accès de la vidéo' : 'Video file path'}
                placeholder={fr ? 'ex. videos/LigneA/cycle1.mp4' : 'e.g. videos/LineA/cycle1.mp4'}
                onChange={e => setPathDraft(e.target.value)}
                onBlur={() => store.setVideoSourcePath(video.id, pathDraft)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    store.setVideoSourcePath(video.id, pathDraft);
                    void store.autoRelinkVideos({ requestPermission: true });
                  }
                }}
              />
              <button
                type="button"
                className="btn sm"
                id="btn-retry-path-relink"
                onClick={() => {
                  store.setVideoSourcePath(video.id, pathDraft, { silent: true });
                  void store.autoRelinkVideos({ requestPermission: true });
                }}
                data-tip={fr ? 'Enregistrer le chemin et tenter le relink automatique' : 'Save path and retry automatic relink'}
              >
                {fr ? 'Tester chemin' : 'Match path'}
              </button>
            </div>
            <p className="small" style={{ color: 'var(--transport-muted)', margin: 0 }}>
              {fr
                ? 'Choisissez un dossier vidéos ou des fichiers — le chemin d’accès est mémorisé pour un relink automatique à l’ouverture.'
                : 'Pick a video folder or files — paths and handles are remembered for automatic relinking on startup and file open.'}
            </p>
          </div>
        )}

        {!isLive && video ? (
          <div id="video-chrono-hud" style={{ position: 'absolute', top: 8, left: 8, zIndex: 2, display: 'flex', alignItems: 'center', gap: 6, background: 'rgba(22,21,18,.82)', color: '#fff', padding: '4px 9px', borderRadius: 6, border: '1px solid var(--transport-border)', pointerEvents: 'none' }}>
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
            <span className="badge" style={{ position: 'absolute', bottom: 6, left: 6, zIndex: 2, background: 'rgba(22,21,18,.88)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}>
              Compare: {cmpVideo.name} ({timecode(cmpTime)})
            </span>
            {cmpVideo.isSyntheticDemo || cmpUrl ? (
              <ZoomableVideoViewport
                id="compare-zoom-stage"
                zoomKey={cmpZoomKey}
                syncKeys={compareSyncKeys}
                zoneMode={zoneMode}
                onZoneModeDone={() => setZoneMode(false)}
              >
                {cmpVideo.isSyntheticDemo ? (
                  <SyntheticStage project={project} time={cmpTime} videoId={cmpVideo.id} />
                ) : (
                  <video key={cmpVideo.id} ref={cmpRef} src={cmpUrl} muted playsInline style={{ maxWidth: '100%', maxHeight: '100%' }} />
                )}
              </ZoomableVideoViewport>
            ) : (
              <span className="small" style={{ color: 'var(--transport-muted)', padding: 12, textAlign: 'center' }}>
                Relink "{cmpVideo.fileName}" to preview side-by-side.
              </span>
            )}
          </div>
        ) : null}
      </div>
      <div className="transport">
        <div className="transport-left">
          <select aria-label={fr ? 'Source de capture active' : 'Active capture source'} id="sel-video" value={activeSource?.id ?? ''} onChange={e => store.requestVideoSwitch(e.target.value)} data-tip={fr ? 'Changer de vidéo ou de session chrono Live' : 'Switch active video or live stopwatch session'}>
            {realVideos.length > 0 ? (
              <optgroup label={fr ? 'Vidéos' : 'Videos'}>
                {realVideos.map(v => <option key={v.id} value={v.id}>🎥 {v.name}</option>)}
              </optgroup>
            ) : null}
            {liveSessions.length > 0 ? (
              <optgroup label={fr ? 'Sessions Chrono Live' : 'Live Stopwatch Sessions'}>
                {liveSessions.map(v => <option key={v.id} value={v.id}>⏱ {v.name}</option>)}
              </optgroup>
            ) : null}
            {project.videos.length === 0 ? <option value="">{fr ? '(aucune source)' : '(no source)'}</option> : null}
          </select>
          <button className="btn sm" id="btn-add-video" onClick={handleAddClick} data-tip={fr ? 'Ajouter un fichier vidéo' : 'Add a video file'}>＋ {fr ? 'Vidéo' : 'Video'}</button>
          <button className="btn sm" id="btn-live-stopwatch" onClick={() => store.startLiveStopwatch(isLive ? (fr ? `Session Live ${liveSessions.length + 1}` : `Live Session ${liveSessions.length + 1}`) : undefined)} data-tip={isLive ? (fr ? 'Créer une nouvelle session Chrono Live' : 'Create a new Live Stopwatch session') : (fr ? 'Passer en mode Chrono Live (sans vidéo)' : 'Switch to Live Stopwatch mode (no video needed)')}>
            <Icon name="stopwatch" size={13} /> {isLive ? '＋ Live' : 'Live'}
          </button>
          {activeSource ? (
            <button type="button" className="btn sm ghost danger" id="btn-remove-video" aria-label={isLive ? (fr ? 'Supprimer la session live active' : 'Remove active live session') : (fr ? 'Supprimer la vidéo active' : 'Remove active video')} data-tip={isLive ? (fr ? 'Supprimer la session live active et ses prises' : 'Remove active live session and its laps') : (fr ? 'Supprimer la vidéo active et ses prises' : 'Remove active video and its observations')}
              onClick={() => { if (confirm(fr ? `Supprimer « ${activeSource.name} » et toutes ses prises ?` : `Remove "${activeSource.name}" and all its observations?`)) store.removeVideo(activeSource.id); }}>
              <Icon name="trash" size={13} />
            </button>
          ) : null}
          {!isLive && unlinkedCount > 0 && pendingAutoCount > 0 ? (
            <button type="button" className="btn sm primary" id="btn-auto-relink-bar" onClick={() => void store.autoRelinkVideos({ requestPermission: true })} data-tip={fr ? 'Relier automatiquement via les chemins / dossiers mémorisés' : 'Auto-relink using remembered paths and folders'}>
              <Icon name="link" size={13} /> {fr ? `Auto (${pendingAutoCount})` : `Auto (${pendingAutoCount})`}
            </button>
          ) : null}
          {!isLive && unlinkedCount > 0 ? (
            <button type="button" className="btn sm" id="btn-relink-batch" onClick={handleRelinkClick} data-tip={fr ? 'Sélectionner plusieurs vidéos pour les relier automatiquement' : 'Select multiple video files to relink matching filenames in one click'}>
              <Icon name="link" size={13} /> {fr ? `Relier (${unlinkedCount})` : `Relink (${unlinkedCount})`}
            </button>
          ) : null}
          {!isLive && otherVideos.length > 0 ? (
            <button className={`btn sm ${comparing ? 'on' : ''}`} id="btn-compare-video" onClick={() => setComparing(c => !c)} data-tip={fr ? 'Comparaison côte à côte synchronisée' : 'Side-by-side synchronized comparison'}>
              ⧉ {fr ? 'Comparer' : 'Compare'}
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
              <button
                type="button"
                className={`btn sm ${compareZoomSync ? 'on' : ''}`}
                id="btn-compare-zoom-sync"
                aria-pressed={compareZoomSync}
                onClick={toggleCompareZoomSync}
                data-tip={fr ? 'Synchroniser le zoom et le déplacement entre les 2 vidéos' : 'Synchronize zoom and pan across both videos'}
              >
                <Icon name="link" size={12} /> {fr ? 'Synchro' : 'Sync'}
              </button>
            </>
          ) : null}
        </div>
        {isLive ? (
          <>
            <div className="transport-center">
              <button type="button" className="btn sm" id="btn-reset-live-clock" onClick={resetLiveClock} data-tip={fr ? 'Remettre le chrono à 00:00.0 (prises conservées)' : 'Reset stopwatch clock to 00:00.0 (laps kept)'}>↺ {fr ? 'RAZ Chrono' : 'Reset Clock'}</button>
              <button className="btn transport-play-btn" id="btn-play" data-tip={fr ? 'Démarrer / Pause (Espace)' : 'Play / Pause Clock (Space)'} onClick={e => { e.currentTarget.blur(); if (!m.playing) { store.media.setRate(1); store.media.setLive(true); } store.media.toggle(); }}>
                {m.playing ? '❚❚ Pause' : (fr ? '▶ Reprendre' : '▶ Resume')}
              </button>
              <span className="mono transport-tc" id="timecode">{timecode(m.time)}</span>
            </div>
            <div className="transport-right">
              {inPopout ? (
                <>
                  <button type="button" className="btn sm primary" onClick={() => store.advanceOperatorStep()} data-tip={fr ? 'Enregistrer l’étape suivante (Entrée)' : 'Record next step (Enter)'}>
                    {curCapOp ? `⏭ ${curCapOp.code || curCapOp.name.slice(0, 12)}` : (fr ? '▶ Démarrer (Entrée)' : '▶ Start (Enter)')}
                  </button>
                  <button type="button" className="btn sm" disabled={!curCap} onClick={() => store.stopActiveOperatorCapture()} data-tip={fr ? 'Arrêter l’étape sans enchaîner (Maj+Entrée)' : 'Stop current step without chaining (Shift+Enter / Alt+S)'}>■ Stop</button>
                </>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <div className="transport-center">
              <button className="btn sm mono" data-tip={fr ? 'Reculer 5 s (Maj+←)' : 'Back 5 s (Shift+←)'} onClick={() => store.media.skip(-5)}>« 5s</button>
              <button className="btn sm" data-tip={fr ? 'Image précédente (←)' : 'Previous frame (←)'} onClick={() => store.media.step(-1)}>◀|</button>
              <button className="btn transport-play-btn" id="btn-play" data-tip={fr ? 'Lecture / Pause (Espace)' : 'Play / Pause (Space)'} onClick={e => { e.currentTarget.blur(); store.media.toggle(); }} disabled={!video}>{m.playing ? '❚❚ Pause' : (fr ? '▶ Lecture' : '▶ Play')}</button>
              <button className="btn sm" data-tip={fr ? 'Image suivante (→)' : 'Next frame (→)'} onClick={() => store.media.step(1)}>|▶</button>
              <button className="btn sm mono" data-tip={fr ? 'Avancer 5 s (Maj+→)' : 'Forward 5 s (Shift+→)'} onClick={() => store.media.skip(5)}>5s »</button>
              <span className="mono transport-tc" id="timecode">{timecode(m.time)} / {timecode(m.duration)}</span>
            </div>
            <div className="transport-right">
              {canZoomMain ? (
                <div className="video-zoom-controls">
                  <button
                    type="button"
                    className={`btn sm ${zoneMode ? 'on' : ''}`}
                    id="btn-video-zoom-zone"
                    aria-pressed={zoneMode}
                    aria-label={fr ? 'Tracer une zone de zoom (Alt+Z ou Maj+Glisser)' : 'Draw zoom region (Alt+Z or Shift+Drag)'}
                    data-tip={fr ? 'Tracer une zone de zoom (Alt+Z ou Maj+Glisser)' : 'Draw zoom region (Alt+Z or Shift+Drag)'}
                    onClick={() => setZoneMode(z => !z)}
                  >
                    <Icon name="search" size={12} /> Zone
                  </button>
                  <span
                    className={`video-zoom-badge mono ${anyZoomed ? 'on' : ''}`}
                    id="video-zoom-badge"
                    title={fr ? 'Niveau de zoom vidéo (molette ou double-clic)' : 'Video zoom level (wheel or double-click)'}
                  >
                    {comparing && !compareZoomSync && cmpZoomed
                      ? `${mainZoom.scale.toFixed(1)}×·${cmpZoom.scale.toFixed(1)}×`
                      : `${mainZoom.scale.toFixed(1)}×`}
                  </span>
                  <button
                    type="button"
                    className="btn sm mono"
                    id="btn-video-zoom-reset"
                    style={{ minWidth: 28 }}
                    disabled={!anyZoomed}
                    aria-label={fr ? 'Réinitialiser le zoom à 1× (Alt+Z)' : 'Reset zoom to 1× (Alt+Z)'}
                    data-tip={fr ? 'Réinitialiser le zoom à 1× (Alt+Z)' : 'Reset zoom to 1× (Alt+Z)'}
                    onClick={resetAllZooms}
                  >
                    1×
                  </button>
                </div>
              ) : null}
              <select aria-label={fr ? 'Vitesse de lecture' : 'Playback speed'} id="sel-rate" value={m.rate} onChange={e => store.media.setRate(Number(e.target.value))} data-tip={fr ? 'Vitesse de lecture' : 'Playback speed'}>
                {RATES.map(r => <option key={r} value={r}>{r}×</option>)}
              </select>
              {inPopout ? (
                <>
                  <button type="button" className="btn sm primary" onClick={() => store.advanceOperatorStep()} data-tip={fr ? 'Enregistrer l’étape suivante (Entrée)' : 'Record next step (Enter)'}>
                    {curCapOp ? `⏭ ${curCapOp.code || curCapOp.name.slice(0, 12)}` : (fr ? '▶ Démarrer (Entrée)' : '▶ Start (Enter)')}
                  </button>
                  <button type="button" className="btn sm" disabled={!curCap} onClick={() => store.stopActiveOperatorCapture()} data-tip={fr ? 'Arrêter l’étape sans enchaîner (Maj+Entrée)' : 'Stop current step without chaining (Shift+Enter / Alt+S)'}>■ Stop</button>
                </>
              ) : null}
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {!detached ? stageAndTransport(false) : null}

      {ui.videoPopout === 'floating' && createPortal(
        <FloatingPopup
          id="video-float-popup"
          className="floating-popup-flush"
          title={isLive ? `⏱ ${activeSource?.name ?? (fr ? 'Chrono Live' : 'Live Stopwatch')}` : `🎬 ${video?.name ?? (fr ? 'Lecteur vidéo' : 'Video Player')}`}
          onClose={() => store.setUiFlag({ videoPopout: 'docked' })}
          defaultPos={{ x: 270, y: 120 }}
          defaultSize={{ w: 680, h: 440 }}
          minSize={{ w: 380, h: 280 }}
        >
          {stageAndTransport(true)}
        </FloatingPopup>,
        document.body,
      )}

      {ui.videoPopout === 'window' && popoutHost ? createPortal(stageAndTransport(true), popoutHost) : null}

      <input ref={addRef} data-testid="input-add-video" type="file" accept="video/*" hidden onChange={e => { onAdd(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={relinkRef} type="file" accept="video/*" multiple hidden onChange={e => { onRelinkFiles(e.target.files); e.target.value = ''; }} />
      <input
        ref={folderRelinkRef}
        type="file"
        multiple
        hidden
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={e => { onRelinkFiles(e.target.files); e.target.value = ''; }}
      />
    </>
  );
}
