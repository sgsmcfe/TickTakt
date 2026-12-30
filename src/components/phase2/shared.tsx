import { useEffect, useMemo, useRef, useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { analyze, getDeclaredMudaPresets, resolveObsMudaEntries, type Analysis } from '../../engine/statistics';
import type { Observation, Project } from '../../types/domain';
import type { PipClip, PipFilterMode } from '../../state/StudyStore';
import { formatTime, timecode } from '../../engine/timeFormat';
import { SyntheticStage } from '../phase1/SyntheticStage';
import { MudaEntryEditor } from '../phase1/MudaEntryEditor';
import { ZoomableVideoViewport } from '../shared/ZoomableVideoViewport';
import { getVideoZoom, isZoomed, resetVideoZoom, setVideoZoom, subscribeVideoZoom } from '../../utils/videoZoom';
import { Icon } from '../Icons';

const cache = new WeakMap<Project, Analysis>();
export function getAnalysis(p: Project): Analysis {
  let a = cache.get(p); if (!a) { a = analyze(p); cache.set(p, a); } return a;
}
export function useAnalysis(): Analysis {
  const { project } = useStudy();
  return useMemo(() => getAnalysis(project), [project]);
}
export function useFmt() {
  const { project } = useStudy();
  return (s: number, d = 1) => formatTime(s, project.timeUnit, d);
}
export const unitLabel = (u: Project['timeUnit']) => (u === 'cmin' ? 'cmin' : u === 'tmu' ? 'TMU' : u === 'mmss' ? 'mm:ss' : 's');

function PipClipStage({
  project,
  videoUrls,
  obs,
  fallbackClip,
  padContext,
  inLrtCluster,
  active,
  compact,
  onSelect,
  zoomKey,
  syncKeys,
  zoneMode,
  onZoneModeDone,
}: {
  project: Project;
  videoUrls: Record<string, string>;
  obs?: Observation;
  fallbackClip?: PipClip;
  padContext: boolean;
  inLrtCluster?: boolean;
  active?: boolean;
  compact?: boolean;
  onSelect?: () => void;
  zoomKey: string;
  syncKeys?: string[];
  zoneMode?: boolean;
  onZoneModeDone?: () => void;
}) {
  const videoId = obs?.videoId ?? fallbackClip?.videoId ?? '';
  const rawStart = obs ? obs.startSec : (fallbackClip?.startSec ?? 0);
  const rawEnd = obs ? obs.endSec : (fallbackClip?.endSec ?? 0);
  const video = project.videos.find(v => v.id === videoId);
  const url = video ? videoUrls[video.id] : undefined;
  const start = Math.max(0, rawStart - (padContext ? 1 : 0));
  const end = Math.max(start + 0.05, rawEnd + (padContext ? 1 : 0));
  const [t, setT] = useState(start);
  const vref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setT(start);
    if (!video || video.isLiveStopwatch) return;
    if (video.isSyntheticDemo || !url) {
      const id = setInterval(() => setT(x => (x + 0.1 > end ? start : x + 0.1)), 100);
      return () => clearInterval(id);
    }
    const v = vref.current;
    if (!v) return;
    let soughtInitial = false;
    const seekToStart = () => {
      try { v.currentTime = start; } catch { /* ignore */ }
      setT(start);
    };
    const onTime = () => {
      if (v.currentTime >= end - 0.02 || v.currentTime < start - 0.05) {
        seekToStart();
      } else {
        setT(v.currentTime);
      }
    };
    const onReady = () => {
      if (!soughtInitial) {
        soughtInitial = true;
        seekToStart();
      }
      void v.play().catch(() => {});
    };
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('loadedmetadata', onReady);
    v.addEventListener('canplay', onReady);
    if (v.readyState >= 1) onReady();
    // Tight interval loop check so crisp < 1 s clips never overrun into adjacent ops
    const guardId = setInterval(() => {
      if (!v.paused && v.currentTime >= end - 0.02) seekToStart();
    }, 65);
    return () => {
      clearInterval(guardId);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('loadedmetadata', onReady);
      v.removeEventListener('canplay', onReady);
    };
  }, [obs?.id, video?.id, url, video?.isSyntheticDemo, video?.isLiveStopwatch, start, end]);

  const badgeLabel = `${obs?.takeCode ?? obs?.id ?? 'Clip'} · ${video?.name ?? 'Video'} · ${timecode(rawStart)}→${timecode(rawEnd)} (${Math.max(0, rawEnd - rawStart).toFixed(1)}s)${inLrtCluster ? ' ★LRT' : ''}`;

  return (
    <div
      className={compact ? `pip-cell ${active ? 'active' : ''}` : undefined}
      data-pip-stage-cell={obs?.id ?? 'single'}
      onClick={onSelect}
      style={compact ? undefined : { position: 'relative', background: 'var(--stage-bg)', aspectRatio: '16/9', display: 'grid', placeItems: 'center' }}
    >
      {!video ? <span style={{ color: 'var(--transport-muted)' }}>Video removed</span>
        : video.isLiveStopwatch ? (
          <div style={{ color: 'var(--transport-text)', padding: compact ? 8 : 16, textAlign: 'center', display: 'grid', gap: 4 }}>
            <span className="badge" style={{ justifySelf: 'center', background: 'var(--transport-surface)', color: 'var(--transport-text)', borderColor: 'var(--transport-border)' }}><Icon name="stopwatch" size={11} /> Live</span>
            <b style={{ fontSize: compact ? 12 : 14 }}>{video.name}</b>
            <span className="small" style={{ color: 'var(--transport-muted)' }}>
              {(rawEnd - rawStart).toFixed(1)} s ({timecode(rawStart)} → {timecode(rawEnd)})
            </span>
          </div>
        )
        : video.isSyntheticDemo || url ? (
          <ZoomableVideoViewport
            zoomKey={zoomKey}
            syncKeys={syncKeys}
            zoneMode={zoneMode}
            onZoneModeDone={onZoneModeDone}
            compact={compact}
          >
            {video.isSyntheticDemo ? (
              <SyntheticStage project={project} time={t} videoId={video.id} />
            ) : (
              <video key={`${video.id}:${obs?.id ?? rawStart}`} ref={vref} src={url} muted playsInline preload="auto" style={{ width: '100%', height: '100%' }} />
            )}
          </ZoomableVideoViewport>
        ) : <span style={{ color: '#e5e5e5', padding: compact ? 8 : 12, textAlign: 'center', fontSize: compact ? 11 : 12.5 }}>Video "{video.fileName}" not linked — relink in Video Timing.</span>}
      <div className="pip-cell-badge" title={badgeLabel}>{badgeLabel}</div>
    </div>
  );
}

/** Floating multi-clip Picture-in-Picture player with Solo / 2x2 Grid, LRT cluster filter, unique take anchors & Muda+Note reuse. */
export function PipVideoModal() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const a = useAnalysis();
  const pip = ui.pip;
  const [viewMode, setViewMode] = useState<'solo' | 'grid'>('solo');
  const [gridPage, setGridPage] = useState(0);
  const [padContext, setPadContext] = useState(false);
  const [currentVideoOnly, setCurrentVideoOnly] = useState(false);
  const [pipZoneMode, setPipZoneMode] = useState(false);
  const [pipZoomSync, setPipZoomSync] = useState(false);
  const [pipMudaSignal, setPipMudaSignal] = useState(0);
  const [, setZoomTick] = useState(0);

  useEffect(() => subscribeVideoZoom(() => setZoomTick(t => t + 1)), []);
  const declaredPresets = useMemo(() => getDeclaredMudaPresets(project), [project]);

  const vidOrder = useMemo(() => new Map(project.videos.map((v, i) => [v.id, i])), [project.videos]);
  const statMap = useMemo(() => {
    const m = new Map<string, { inLrtCluster: boolean; unexplained: boolean; delta: number; takeCode: string }>();
    for (const opStat of Object.values(a.ops)) {
      for (const s of opStat.obs) m.set(s.id, { inLrtCluster: s.inLrtCluster, unexplained: s.unexplained, delta: s.delta, takeCode: s.takeCode });
    }
    return m;
  }, [a.ops]);

  const anchorObs = useMemo(
    () => (pip?.obsId ? project.observations.find(o => o.id === pip.obsId) : undefined),
    [pip?.obsId, project.observations],
  );
  const anchorVideoId = anchorObs?.videoId ?? pip?.videoId ?? ui.activeVideoId;
  const anchorOpId = anchorObs?.operationId ?? pip?.operationId;
  const anchorDur = anchorObs
    ? Math.max(0, anchorObs.endSec - anchorObs.startSec)
    : Math.max(0, (pip?.endSec ?? 0) - (pip?.startSec ?? 0));
  const nearbyTolSec = Math.max(2, anchorDur * 0.2);
  const currentVideoId = ui.activeVideoId || anchorVideoId;
  const currentVideoName = project.videos.find(v => v.id === currentVideoId)?.name ?? 'Vidéo courante';

  const nearbyTakes = useMemo(() => {
    if (!pip || !anchorOpId) return [];
    return project.observations
      .filter(o => {
        if (o.excluded || o.endSec < o.startSec || o.operationId !== anchorOpId) return false;
        const dur = Math.max(0, o.endSec - o.startSec);
        return Math.abs(dur - anchorDur) <= nearbyTolSec;
      })
      .sort((x, y) => {
        const dx = Math.abs(Math.max(0, x.endSec - x.startSec) - anchorDur);
        const dy = Math.abs(Math.max(0, y.endSec - y.startSec) - anchorDur);
        return (dx - dy) || ((vidOrder.get(x.videoId) ?? 999) - (vidOrder.get(y.videoId) ?? 999)) || (x.startSec - y.startSec);
      });
  }, [pip, project.observations, anchorOpId, anchorDur, nearbyTolSec, vidOrder]);

  const opContext = useMemo(() => {
    if (!pip?.operationId) return undefined;
    const allOpObs = project.observations
      .filter(o => o.operationId === pip.operationId && !o.excluded && o.endSec >= o.startSec)
      .sort((x, y) => ((vidOrder.get(x.videoId) ?? 999) - (vidOrder.get(y.videoId) ?? 999)) || (x.startSec - y.startSec));
    const lrtTakes = allOpObs.filter(o => statMap.get(o.id)?.inLrtCluster);
    const mudaTakes = allOpObs.filter(o => o.mudaTagIds.length > 0 || statMap.get(o.id)?.unexplained);
    let filter: PipFilterMode = pip.filter ?? (lrtTakes.length ? 'lrt' : 'all');
    if (filter === 'lrt' && lrtTakes.length === 0) filter = 'all';
    if (filter === 'muda' && mudaTakes.length === 0) filter = 'all';
    const takes = filter === 'nearby'
      ? nearbyTakes
      : filter === 'lrt'
        ? lrtTakes
        : filter === 'muda'
          ? mudaTakes
          : allOpObs;
    return { allOpObs, lrtTakes, mudaTakes, filter, takes };
  }, [pip?.operationId, pip?.filter, project.observations, statMap, vidOrder, nearbyTakes]);

  const visibleTakes = useMemo<Observation[]>(() => {
    if (!pip) return [];
    let base: Observation[];
    if (pip.filter === 'nearby') {
      base = nearbyTakes;
    } else if (opContext) {
      base = opContext.takes;
    } else if (pip.obsIds?.length) {
      base = pip.obsIds
        .map(id => project.observations.find(o => o.id === id))
        .filter((o): o is Observation => !!o && !o.excluded);
    } else if (pip.obsId) {
      const single = project.observations.find(o => o.id === pip.obsId);
      base = single ? [single] : [];
    } else {
      base = [];
    }
    if (currentVideoOnly && currentVideoId) {
      return base.filter(o => o.videoId === currentVideoId);
    }
    return base;
  }, [pip, opContext, nearbyTakes, project.observations, currentVideoOnly, currentVideoId]);

  useEffect(() => {
    setGridPage(0);
    if (visibleTakes.length <= 1) setViewMode('solo');
  }, [pip?.operationId, pip?.obsIds?.length, pip?.filter, visibleTakes.length]);

  const pipKeyRef = useRef({ active: false, canZoom: false, anyZoomed: false, resetKeys: [] as string[], hasActiveObs: false });

  useEffect(() => {
    if (!pip) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      const cur = pipKeyRef.current;
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'z' || e.key === 'Z' || e.key === 'Ω' || e.key === 'Â')) {
        if (!cur.canZoom) return;
        e.preventDefault();
        e.stopPropagation();
        if (cur.anyZoomed) {
          resetVideoZoom(cur.resetKeys);
          setPipZoneMode(false);
        } else {
          setPipZoneMode(z => !z);
        }
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'm' || e.key === 'M' || e.key === 'µ')) {
        if (!cur.hasActiveObs) return;
        e.preventDefault();
        e.stopPropagation();
        setPipMudaSignal(s => s + 1);
      } else if (e.key === 'Escape' && pipZoneMode) {
        e.preventDefault();
        e.stopPropagation();
        setPipZoneMode(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pip, pipZoneMode]);

  if (!pip) return null;

  const activeObs = (pip.obsId ? visibleTakes.find(o => o.id === pip.obsId) : undefined)
    ?? visibleTakes[0]
    ?? (pip.obsId ? project.observations.find(o => o.id === pip.obsId) : undefined);
  const activeVideo = project.videos.find(v => v.id === (activeObs?.videoId ?? pip.videoId));
  const op = activeObs ? project.operations.find(o => o.id === activeObs.operationId)
    : (pip.operationId ? project.operations.find(o => o.id === pip.operationId) : undefined);
  const siblingOpCount = activeObs
    ? project.observations.filter(o => o.operationId === activeObs.operationId && !o.excluded).length
    : 0;
  const activeStat = activeObs ? statMap.get(activeObs.id) : undefined;
  const activeOpLrt = activeObs ? a.ops[activeObs.operationId]?.lrt : undefined;
  const activeObsDelta = activeObs && activeOpLrt !== undefined
    ? Math.max(0, (activeObs.endSec - activeObs.startSec) - activeOpLrt * Math.max(1, activeObs.batchSize))
    : undefined;
  const multi = visibleTakes.length > 1;
  const effectiveGrid = multi && viewMode === 'grid';
  const totalPages = Math.max(1, Math.ceil(visibleTakes.length / 4));
  const safePage = Math.min(gridPage, totalPages - 1);
  const gridSlices = visibleTakes.slice(safePage * 4, safePage * 4 + 4);

  const soloZoomKey = `pip:${activeVideo?.id ?? 'none'}`;
  const gridZoomKeys = gridSlices.map(t => `pip-cell:${t.id}`);
  const activeZoomKey = effectiveGrid && activeObs ? `pip-cell:${activeObs.id}` : soloZoomKey;
  const activeZoom = getVideoZoom(activeZoomKey);
  const pipResetKeys = effectiveGrid ? gridZoomKeys : [soloZoomKey];
  const anyPipZoomed = effectiveGrid
    ? gridZoomKeys.some(k => isZoomed(getVideoZoom(k)))
    : isZoomed(activeZoom);
  const canPipZoom = !activeVideo?.isLiveStopwatch;
  pipKeyRef.current = { active: true, canZoom: canPipZoom, anyZoomed: anyPipZoomed, resetKeys: pipResetKeys, hasActiveObs: !!activeObs };

  const togglePipZoomSync = () => {
    setPipZoomSync(prev => {
      const next = !prev;
      if (next && effectiveGrid && gridZoomKeys.length > 0) {
        const seed = isZoomed(activeZoom)
          ? activeZoom
          : (gridZoomKeys.map(k => getVideoZoom(k)).find(z => isZoomed(z)) ?? activeZoom);
        if (isZoomed(seed)) setVideoZoom(gridZoomKeys, seed);
      }
      return next;
    });
  };

  const resetPipZoom = () => {
    resetVideoZoom(pipResetKeys);
    setPipZoneMode(false);
  };

  const selectTake = (take: Observation) => {
    store.setPip({
      ...pip,
      obsId: take.id,
      videoId: take.videoId,
      startSec: take.startSec,
      endSec: take.endSec,
    });
  };
  const setFilter = (f: PipFilterMode) => {
    if (opContext) {
      const nextList = f === 'nearby'
        ? nearbyTakes
        : f === 'lrt'
          ? opContext.lrtTakes
          : f === 'muda'
            ? opContext.mudaTakes
            : opContext.allOpObs;
      const nextFirst = nextList[0] ?? opContext.allOpObs[0];
      if (!nextFirst) return;
      store.setPip({
        ...pip,
        filter: f,
        obsId: nextFirst.id,
        videoId: nextFirst.videoId,
        startSec: nextFirst.startSec,
        endSec: nextFirst.endSec,
      });
      return;
    }
    store.setPip({
      ...pip,
      filter: f === 'nearby' ? (pip.filter === 'nearby' ? 'all' : 'nearby') : f,
    });
  };

  return (
    <div className={`pip ${effectiveGrid ? 'pip-grid' : ''}`} id="pip-modal" role="dialog" aria-label="Video clip viewer">
      <header className="wrap">
        <b className="grow small" style={{ minWidth: 140 }}>
          {pip.title ? pip.title : `${op?.name ?? 'Clip'} · ${timecode(activeObs?.startSec ?? pip.startSec)} → ${timecode(activeObs?.endSec ?? pip.endSec)}`}
        </b>
        {activeObs ? (
          <span className="badge mono" id="pip-take-code" title="Identifiant unique immuable de prise">{activeObs.takeCode ?? activeStat?.takeCode ?? activeObs.id}</span>
        ) : null}
        {multi ? (
          <>
            <button type="button" id="btn-pip-solo" className={`chip ${!effectiveGrid ? 'on' : ''}`} style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setViewMode('solo')}>Solo</button>
            <button type="button" id="btn-pip-grid" className={`chip ${effectiveGrid ? 'on' : ''}`} style={{ padding: '2px 7px', fontSize: 11 }}
              onClick={() => setViewMode('grid')}>⊞ Grille 2×2 ({Math.min(4, visibleTakes.length)})</button>
          </>
        ) : null}
        {!pip.operationId && !pip.obsIds && activeObs && siblingOpCount > 1 ? (
          <button type="button" className="btn sm" id="btn-pip-expand-op" onClick={() => store.openOpClips(activeObs.operationId, { filter: 'all', initialObsId: activeObs.id })}>
            Toutes ({siblingOpCount})
          </button>
        ) : null}
        {canPipZoom ? (
          <div className="video-zoom-controls">
            <button
              type="button"
              id="btn-pip-zoom-zone"
              className={`btn sm ${pipZoneMode ? 'on' : ''}`}
              aria-pressed={pipZoneMode}
              aria-label="Tracer une zone de zoom (Alt+Z)"
              onClick={() => setPipZoneMode(z => !z)}
            >
              <Icon name="search" size={12} /> Zone
            </button>
            <span className={`video-zoom-badge mono ${anyPipZoomed ? 'on' : ''}`} id="pip-zoom-badge">
              {activeZoom.scale.toFixed(1)}×
            </span>
            <button
              type="button"
              id="btn-pip-zoom-reset"
              className="btn sm mono"
              style={{ minWidth: 28 }}
              disabled={!anyPipZoomed}
              aria-label="Réinitialiser le zoom à 1×"
              onClick={resetPipZoom}
            >
              1×
            </button>
            {effectiveGrid ? (
              <button
                type="button"
                id="btn-pip-zoom-sync"
                className={`btn sm ${pipZoomSync ? 'on' : ''}`}
                aria-pressed={pipZoomSync}
                title="Synchroniser le zoom et le déplacement sur la grille 2×2"
                onClick={togglePipZoomSync}
              >
                <Icon name="link" size={12} /> Synchro
              </button>
            ) : null}
          </div>
        ) : null}
        <label className="check small" title="Ajouter ±1s de contexte avant/après la prise">
          <input type="checkbox" id="chk-pip-context" checked={padContext} onChange={e => setPadContext(e.target.checked)} />+1s
        </label>
        <button className="btn sm" id="pip-open-timeline" title={activeVideo?.isLiveStopwatch ? 'Open in Live Stopwatch' : 'Open in Video Timing'}
          onClick={() => store.openObservationInTimeline(activeObs?.id, { videoId: activeObs?.videoId ?? pip.videoId, startSec: activeObs?.startSec ?? pip.startSec })}>
          {activeVideo?.isLiveStopwatch ? 'Open in Live' : 'Open in timeline'}
        </button>
        <button type="button" className="btn sm" id="pip-close" aria-label="Close clip" style={{ flexShrink: 0 }} onClick={() => store.setPip(null)}>✕ Fermer</button>
      </header>

      <div className="pip-body">
        {effectiveGrid ? (
          <div className="pip-stage-grid" id="pip-grid-stage">
            {gridSlices.map(take => (
              <PipClipStage
                key={take.id}
                project={project}
                videoUrls={ui.videoUrls}
                obs={take}
                padContext={padContext}
                inLrtCluster={statMap.get(take.id)?.inLrtCluster}
                active={take.id === activeObs?.id}
                compact
                onSelect={() => selectTake(take)}
                zoomKey={`pip-cell:${take.id}`}
                syncKeys={pipZoomSync ? gridZoomKeys : undefined}
                zoneMode={pipZoneMode}
                onZoneModeDone={() => setPipZoneMode(false)}
              />
            ))}
          </div>
        ) : (
          <PipClipStage
            project={project}
            videoUrls={ui.videoUrls}
            obs={activeObs}
            fallbackClip={pip}
            padContext={padContext}
            inLrtCluster={activeStat?.inLrtCluster}
            zoomKey={soloZoomKey}
            zoneMode={pipZoneMode}
            onZoneModeDone={() => setPipZoneMode(false)}
          />
        )}

        {(opContext || multi || nearbyTakes.length > 0 || project.videos.length > 1) ? (
          <div className="col" style={{ padding: '7px 8px', borderBottom: '1px solid var(--border)', gap: 5 }}>
            <div className="row wrap" style={{ gap: 4 }}>
              {opContext ? (
                <>
                  <button type="button" data-pip-filter="lrt" className={`chip ${opContext.filter === 'lrt' ? 'on' : ''}`}
                    disabled={opContext.lrtTakes.length === 0}
                    onClick={() => setFilter('lrt')}>★ Cluster LRT ({opContext.lrtTakes.length})</button>
                  <button type="button" data-pip-filter="all" className={`chip ${opContext.filter === 'all' ? 'on' : ''}`}
                    onClick={() => setFilter('all')}>Toutes ({opContext.allOpObs.length})</button>
                  <button type="button" data-pip-filter="muda" className={`chip ${opContext.filter === 'muda' ? 'on' : ''}`}
                    disabled={opContext.mudaTakes.length === 0}
                    onClick={() => setFilter('muda')}>Mudas ({opContext.mudaTakes.length})</button>
                </>
              ) : null}
              <button type="button" data-pip-filter="nearby" className={`chip ${pip.filter === 'nearby' ? 'on' : ''}`}
                disabled={nearbyTakes.length === 0}
                title={`Prises de la même opération avec une durée proche (±${nearbyTolSec.toFixed(1)} s)`}
                onClick={() => setFilter('nearby')}>📍 Variations proches ({nearbyTakes.length})</button>
              <button type="button" id="btn-pip-current-video" className={`chip ${currentVideoOnly ? 'on' : ''}`}
                title={`Filtrer sur la vidéo courante (${currentVideoName})`}
                onClick={() => setCurrentVideoOnly(v => !v)}>🎬 Vidéo courante</button>
              <span className="spacer" />
              {effectiveGrid && totalPages > 1 ? (
                <span className="row small" style={{ gap: 4 }}>
                  <button type="button" className="btn sm ghost" aria-label="Previous clip page" disabled={safePage <= 0} onClick={() => setGridPage(p => Math.max(0, p - 1))}>◀</button>
                  <span className="mono">{safePage + 1}/{totalPages}</span>
                  <button type="button" className="btn sm ghost" aria-label="Next clip page" disabled={safePage >= totalPages - 1} onClick={() => setGridPage(p => Math.min(totalPages - 1, p + 1))}>▶</button>
                </span>
              ) : null}
            </div>

            <div className="pip-take-list" id="pip-take-list">
              {visibleTakes.map((take, idx) => {
                const st = statMap.get(take.id);
                const takeOp = project.operations.find(o => o.id === take.operationId);
                const vName = project.videos.find(v => v.id === take.videoId)?.name ?? take.videoId;
                const dur = Math.max(0, take.endSec - take.startSec);
                const isSel = take.id === activeObs?.id;
                const entryNotes = resolveObsMudaEntries(take).map(e => (e.note ?? '').trim()).filter(Boolean).join(' · ');
                const noteTxt = entryNotes || take.kaizenNote;
                return (
                  <button key={take.id} type="button" data-pip-take={take.id} className={`pip-take-row ${isSel ? 'on' : ''}`}
                    onClick={() => selectTake(take)}>
                    <span className="mono" style={{ fontWeight: 700 }}>{take.takeCode ?? `#${idx + 1}`}</span>
                    {pip.filter === 'nearby' && takeOp ? <span className="badge mono" title={takeOp.name}>{takeOp.code ?? takeOp.name}</span> : null}
                    <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 110 }}>{vName}</span>
                    <span className="mono">{dur.toFixed(1)}s</span>
                    {st?.inLrtCluster ? <span className="badge good">★LRT</span> : st && st.delta > 0.05 ? <span className="badge warn">+{st.delta.toFixed(1)}s</span> : null}
                    {noteTxt ? <span className="faint" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{noteTxt}</span> : <span className="spacer" />}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {activeObs ? (
          <div style={{ padding: 8, gap: 6 }} className="col">
            <div className="row wrap" style={{ gap: 4 }}>
              <span className="small muted grow">
                {lang === 'fr' ? 'Déclaration Muda' : 'Muda declaration'} ({(activeObs.endSec - activeObs.startSec).toFixed(1)} s)
              </span>
              <select
                id="pip-quality"
                aria-label="PiP part quality"
                className={`lap-meta-select ${activeObs.qualityStatus === 'scrap' ? 'quality-scrap' : activeObs.qualityStatus === 'rework' ? 'quality-rework' : ''}`}
                value={activeObs.qualityStatus ?? 'ok'}
                onChange={e => {
                  const v = e.target.value as 'ok' | 'rework' | 'scrap';
                  store.editObs(activeObs.id, { qualityStatus: v === 'ok' ? undefined : v });
                }}
              >
                <option value="ok">OK</option>
                <option value="rework">↺ Rework</option>
                <option value="scrap">{lang === 'fr' ? '✕ Rebut' : '✕ Scrap'}</option>
              </select>
              {activeObs.qualityStatus && activeObs.qualityStatus !== 'ok' && activeObs.cycleIndex !== undefined ? (
                <button
                  type="button"
                  className="btn sm ghost"
                  data-pip-mark-cycle-quality={activeObs.id}
                  style={{ padding: '1px 6px', fontSize: '0.72rem', minHeight: 24 }}
                  onClick={() => store.setCycleQualityStatus(activeObs.id, activeObs.qualityStatus!)}
                >
                  Cycle #{activeObs.cycleIndex + 1}
                </button>
              ) : null}
              {activeStat?.inLrtCluster ? <span className="badge good">★ Cluster LRT</span> : null}
            </div>
            <MudaEntryEditor
              key={activeObs.id}
              o={activeObs}
              mudaTags={project.mudaTags}
              declaredPresets={declaredPresets}
              deltaSec={activeObsDelta}
              expanded
              idPrefix="pip"
              lang={lang}
              openPickerSignal={pipMudaSignal}
              onAddEntry={(oid, entry) => store.addObsMudaEntry(oid, entry)}
              onUpdateEntry={(oid, eid, patch) => store.updateObsMudaEntry(oid, eid, patch)}
              onRemoveEntry={(oid, eid) => store.removeObsMudaEntry(oid, eid)}
              onAddCustomType={name => store.addCustomMudaType(name)}
            />
            <input
              type="text"
              aria-label="PiP Kaizen note"
              placeholder={lang === 'fr' ? 'Note Kaizen / idée d’amélioration…' : 'Kaizen note / improvement idea…'}
              value={activeObs.kaizenNote}
              onChange={e => store.editObs(activeObs.id, { kaizenNote: e.target.value })}
            />
          </div>
        ) : null}
      </div>
      <div className="row" style={{ padding: '6px 8px', borderTop: '1px solid var(--border)', justifyContent: 'flex-end', background: 'var(--panel)' }}>
        <button type="button" className="btn sm" id="pip-close-footer" onClick={() => store.setPip(null)}>✕ Fermer la miniature</button>
      </div>
    </div>
  );
}
