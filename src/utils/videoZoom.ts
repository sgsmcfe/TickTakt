import { useSyncExternalStore } from 'react';

export const MIN_VIDEO_ZOOM = 1;
export const MAX_VIDEO_ZOOM = 12;
export const DBLCLICK_VIDEO_ZOOM = 2.5;
export const ZOOM_SNAP_EPS = 1.01;

export interface VideoZoomState {
  scale: number;
  panX: number;
  panY: number;
}

export const DEFAULT_VIDEO_ZOOM: VideoZoomState = { scale: 1, panX: 0, panY: 0 };

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

export function isZoomed(z: VideoZoomState): boolean {
  return Number.isFinite(z.scale) && z.scale > ZOOM_SNAP_EPS;
}

export function clampZoomState(z: Partial<VideoZoomState>): VideoZoomState {
  const rawScale = z.scale ?? MIN_VIDEO_ZOOM;
  if (!Number.isFinite(rawScale) || rawScale <= ZOOM_SNAP_EPS) {
    return DEFAULT_VIDEO_ZOOM;
  }
  const scale = clamp(rawScale, MIN_VIDEO_ZOOM, MAX_VIDEO_ZOOM);
  const maxPan = Math.max(0, 1 - 1 / scale);
  const panX = clamp(z.panX ?? 0, 0, maxPan);
  const panY = clamp(z.panY ?? 0, 0, maxPan);
  return { scale, panX, panY };
}

export function zoomAtPoint(
  prev: VideoZoomState,
  nextScaleRaw: number,
  sxRaw: number,
  syRaw: number,
): VideoZoomState {
  const cur = clampZoomState(prev);
  if (!Number.isFinite(nextScaleRaw) || nextScaleRaw <= ZOOM_SNAP_EPS) {
    return DEFAULT_VIDEO_ZOOM;
  }
  const nextScale = clamp(nextScaleRaw, MIN_VIDEO_ZOOM, MAX_VIDEO_ZOOM);
  const sx = clamp(sxRaw, 0, 1);
  const sy = clamp(syRaw, 0, 1);
  const u = cur.panX + sx / cur.scale;
  const v = cur.panY + sy / cur.scale;
  return clampZoomState({
    scale: nextScale,
    panX: u - sx / nextScale,
    panY: v - sy / nextScale,
  });
}

export function panByPixels(
  prev: VideoZoomState,
  dxPx: number,
  dyPx: number,
  viewW: number,
  viewH: number,
): VideoZoomState {
  const cur = clampZoomState(prev);
  if (!isZoomed(cur) || !Number.isFinite(viewW) || !Number.isFinite(viewH) || viewW <= 0 || viewH <= 0) {
    return cur;
  }
  const dx = Number.isFinite(dxPx) ? dxPx : 0;
  const dy = Number.isFinite(dyPx) ? dyPx : 0;
  return clampZoomState({
    scale: cur.scale,
    panX: cur.panX - dx / (viewW * cur.scale),
    panY: cur.panY - dy / (viewH * cur.scale),
  });
}

export function zoomToScreenRect(
  prev: VideoZoomState,
  sx0: number,
  sy0: number,
  sx1: number,
  sy1: number,
): VideoZoomState {
  const cur = clampZoomState(prev);
  const x0 = clamp(sx0, 0, 1);
  const y0 = clamp(sy0, 0, 1);
  const x1 = clamp(sx1, 0, 1);
  const y1 = clamp(sy1, 0, 1);
  const u0 = cur.panX + x0 / cur.scale;
  const u1 = cur.panX + x1 / cur.scale;
  const v0 = cur.panY + y0 / cur.scale;
  const v1 = cur.panY + y1 / cur.scale;
  const du = Math.abs(u1 - u0);
  const dv = Math.abs(v1 - v0);
  const span = Math.max(du, dv, 1 / MAX_VIDEO_ZOOM);
  const scale = clamp(1 / span, MIN_VIDEO_ZOOM, MAX_VIDEO_ZOOM);
  const cx = (u0 + u1) / 2;
  const cy = (v0 + v1) / 2;
  return clampZoomState({
    scale,
    panX: cx - 0.5 / scale,
    panY: cy - 0.5 / scale,
  });
}

export function panToMinimapPoint(
  prev: VideoZoomState,
  mxRaw: number,
  myRaw: number,
): VideoZoomState {
  const cur = clampZoomState(prev);
  if (!isZoomed(cur)) return DEFAULT_VIDEO_ZOOM;
  const mx = clamp(mxRaw, 0, 1);
  const my = clamp(myRaw, 0, 1);
  return clampZoomState({
    scale: cur.scale,
    panX: mx - 0.5 / cur.scale,
    panY: my - 0.5 / cur.scale,
  });
}

export function toggleDoubleClickZoom(
  prev: VideoZoomState,
  sxRaw: number,
  syRaw: number,
): VideoZoomState {
  const cur = clampZoomState(prev);
  if (isZoomed(cur)) return DEFAULT_VIDEO_ZOOM;
  const sx = clamp(sxRaw, 0, 1);
  const sy = clamp(syRaw, 0, 1);
  return clampZoomState({
    scale: DBLCLICK_VIDEO_ZOOM,
    panX: sx - 0.5 / DBLCLICK_VIDEO_ZOOM,
    panY: sy - 0.5 / DBLCLICK_VIDEO_ZOOM,
  });
}

export function zoomCssTransform(z: VideoZoomState): string | undefined {
  const cur = clampZoomState(z);
  if (!isZoomed(cur)) return undefined;
  const tx = (-cur.panX * cur.scale * 100).toFixed(4);
  const ty = (-cur.panY * cur.scale * 100).toFixed(4);
  return `translate(${tx}%, ${ty}%) scale(${cur.scale.toFixed(4)})`;
}

// ── In-memory session store (not persisted to .ticktakt.json) ───────────────

const zoomMap = new Map<string, VideoZoomState>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

export function subscribeVideoZoom(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getVideoZoom(key: string): VideoZoomState {
  return zoomMap.get(key) ?? DEFAULT_VIDEO_ZOOM;
}

function sameZoom(a: VideoZoomState, b: VideoZoomState): boolean {
  return Math.abs(a.scale - b.scale) < 1e-6 && Math.abs(a.panX - b.panX) < 1e-6 && Math.abs(a.panY - b.panY) < 1e-6;
}

export function setVideoZoom(
  keys: string | string[],
  next: VideoZoomState | ((prev: VideoZoomState) => VideoZoomState),
): void {
  const list = Array.isArray(keys) ? keys : [keys];
  if (list.length === 0) return;
  const primaryKey = list[0];
  if (!primaryKey) return;
  const prevPrimary = getVideoZoom(primaryKey);
  const computed = clampZoomState(typeof next === 'function' ? next(prevPrimary) : next);
  let changed = false;
  for (const k of list) {
    if (!k) continue;
    const prev = getVideoZoom(k);
    if (!sameZoom(prev, computed)) {
      if (!isZoomed(computed)) zoomMap.delete(k);
      else zoomMap.set(k, computed);
      changed = true;
    }
  }
  if (changed) emit();
}

export function resetVideoZoom(keys: string | string[]): void {
  setVideoZoom(keys, DEFAULT_VIDEO_ZOOM);
}

export function clearAllVideoZooms(): void {
  if (zoomMap.size === 0) return;
  zoomMap.clear();
  emit();
}

export function useVideoZoom(key: string): VideoZoomState {
  return useSyncExternalStore(
    subscribeVideoZoom,
    () => getVideoZoom(key),
    () => DEFAULT_VIDEO_ZOOM,
  );
}
