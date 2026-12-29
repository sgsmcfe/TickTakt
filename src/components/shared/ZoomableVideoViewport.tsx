import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import {
  isZoomed,
  panByPixels,
  panToMinimapPoint,
  setVideoZoom,
  toggleDoubleClickZoom,
  useVideoZoom,
  zoomAtPoint,
  zoomCssTransform,
  zoomToScreenRect,
} from '../../utils/videoZoom';

export interface ZoomableVideoViewportProps {
  zoomKey: string;
  syncKeys?: string[];
  zoneMode?: boolean;
  onZoneModeDone?: () => void;
  compact?: boolean;
  id?: string;
  className?: string;
  children: ReactNode;
}

interface MarqueeBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function ZoomableVideoViewport({
  zoomKey,
  syncKeys,
  zoneMode = false,
  onZoneModeDone,
  compact = false,
  id,
  className = '',
  children,
}: ZoomableVideoViewportProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLDivElement>(null);
  const zoom = useVideoZoom(zoomKey);
  const zoomed = isZoomed(zoom);
  const transform = zoomCssTransform(zoom);

  const [panning, setPanning] = useState(false);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeBox | null>(null);

  const targetKeys = syncKeys && syncKeys.length > 0 ? syncKeys : [zoomKey];
  const targetKeysRef = useRef(targetKeys);
  targetKeysRef.current = targetKeys;
  const zoneModeRef = useRef(zoneMode);
  zoneModeRef.current = zoneMode;
  const onZoneDoneRef = useRef(onZoneModeDone);
  onZoneDoneRef.current = onZoneModeDone;

  const suppressNextClickRef = useRef(false);
  const dragRef = useRef<{
    mode: 'pan' | 'zone';
    pointerId: number;
    startClientX: number;
    startClientY: number;
    lastClientX: number;
    lastClientY: number;
    startNx: number;
    startNy: number;
    activePan: boolean;
  } | null>(null);
  const minimapDragIdRef = useRef<number | null>(null);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.pane-overlay-controls')) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      e.preventDefault();
      e.stopPropagation();
      const sx = clamp01((e.clientX - rect.left) / rect.width);
      const sy = clamp01((e.clientY - rect.top) / rect.height);
      const clampedDelta = Math.max(-220, Math.min(220, e.deltaY));
      const factor = Math.exp(-clampedDelta * (e.ctrlKey ? 0.007 : 0.0022));
      setVideoZoom(targetKeysRef.current, prev => zoomAtPoint(prev, prev.scale * factor, sx, sy));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('.video-zoom-minimap, .pane-overlay-controls')) return;
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const isZone = zoneModeRef.current || e.shiftKey;
    if (!isZone && !zoomed) return;

    const nx = clamp01((e.clientX - rect.left) / rect.width);
    const ny = clamp01((e.clientY - rect.top) / rect.height);
    if (isZone) {
      suppressNextClickRef.current = true;
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      setMarqueeRect({ left: nx, top: ny, width: 0, height: 0 });
      dragRef.current = {
        mode: 'zone',
        pointerId: e.pointerId,
        startClientX: e.clientX,
        startClientY: e.clientY,
        lastClientX: e.clientX,
        lastClientY: e.clientY,
        startNx: nx,
        startNy: ny,
        activePan: false,
      };
      return;
    }

    dragRef.current = {
      mode: 'pan',
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      startNx: nx,
      startNy: ny,
      activePan: false,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    if (d.mode === 'zone') {
      const nx = clamp01((e.clientX - rect.left) / rect.width);
      const ny = clamp01((e.clientY - rect.top) / rect.height);
      setMarqueeRect({
        left: Math.min(d.startNx, nx),
        top: Math.min(d.startNy, ny),
        width: Math.abs(nx - d.startNx),
        height: Math.abs(ny - d.startNy),
      });
      return;
    }

    if (!d.activePan) {
      if (Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) < 4) return;
      d.activePan = true;
      suppressNextClickRef.current = true;
      setPanning(true);
      el.setPointerCapture?.(e.pointerId);
    }

    const dx = e.clientX - d.lastClientX;
    const dy = e.clientY - d.lastClientY;
    d.lastClientX = e.clientX;
    d.lastClientY = e.clientY;
    setVideoZoom(targetKeysRef.current, prev => panByPixels(prev, dx, dy, rect.width, rect.height));
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    const el = viewportRef.current;
    if (el?.hasPointerCapture?.(e.pointerId)) {
      try { el.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }

    if (d.mode === 'zone') {
      setMarqueeRect(null);
      if (!cancelled && el) {
        const rect = el.getBoundingClientRect();
        const pxW = Math.abs(e.clientX - d.startClientX);
        const pxH = Math.abs(e.clientY - d.startClientY);
        if (rect.width > 0 && rect.height > 0 && pxW >= 8 && pxH >= 8) {
          const endNx = clamp01((e.clientX - rect.left) / rect.width);
          const endNy = clamp01((e.clientY - rect.top) / rect.height);
          setVideoZoom(targetKeysRef.current, prev => zoomToScreenRect(prev, d.startNx, d.startNy, endNx, endNy));
          onZoneDoneRef.current?.();
        }
      }
      return;
    }

    setPanning(false);
  };

  const handleClickCapture = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const handleDoubleClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('.video-zoom-minimap, .pane-overlay-controls')) return;
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = clamp01((e.clientX - rect.left) / rect.width);
    const sy = clamp01((e.clientY - rect.top) / rect.height);
    setVideoZoom(targetKeysRef.current, prev => toggleDoubleClickZoom(prev, sx, sy));
    if (zoneModeRef.current) onZoneDoneRef.current?.();
  };

  const updateMinimapAt = (clientX: number, clientY: number) => {
    const mm = minimapRef.current;
    if (!mm) return;
    const rect = mm.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const mx = clamp01((clientX - rect.left) / rect.width);
    const my = clamp01((clientY - rect.top) / rect.height);
    setVideoZoom(targetKeysRef.current, prev => panToMinimapPoint(prev, mx, my));
  };

  const handleMinimapPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    minimapDragIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateMinimapAt(e.clientX, e.clientY);
  };

  const handleMinimapPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (minimapDragIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateMinimapAt(e.clientX, e.clientY);
  };

  const handleMinimapPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (minimapDragIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    minimapDragIdRef.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    }
  };

  return (
    <div
      ref={viewportRef}
      id={id}
      className={`video-zoom-viewport ${zoneMode ? 'zone-armed' : ''} ${zoomed ? 'is-zoomed' : ''} ${panning ? 'is-panning' : ''} ${className}`.trim()}
      data-zoom-scale={zoom.scale.toFixed(2)}
      data-zoom-zone-active={zoneMode ? 'true' : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={e => finishDrag(e, false)}
      onPointerCancel={e => finishDrag(e, true)}
      onClickCapture={handleClickCapture}
      onDoubleClick={handleDoubleClick}
    >
      <div
        className="video-zoom-layer"
        style={transform ? { transform, transformOrigin: '0 0' } : undefined}
      >
        {children}
      </div>
      {marqueeRect ? (
        <div
          className="video-zoom-marquee"
          style={{
            left: `${marqueeRect.left * 100}%`,
            top: `${marqueeRect.top * 100}%`,
            width: `${marqueeRect.width * 100}%`,
            height: `${marqueeRect.height * 100}%`,
          }}
        />
      ) : null}
      {zoomed ? (
        <div
          ref={minimapRef}
          className={`video-zoom-minimap ${compact ? 'compact' : ''}`}
          data-testid="video-zoom-minimap"
          aria-hidden="true"
          onPointerDown={handleMinimapPointerDown}
          onPointerMove={handleMinimapPointerMove}
          onPointerUp={handleMinimapPointerUp}
          onClick={e => e.stopPropagation()}
          onDoubleClick={e => e.stopPropagation()}
        >
          <div
            className="video-zoom-minimap-rect"
            style={{
              left: `${zoom.panX * 100}%`,
              top: `${zoom.panY * 100}%`,
              width: `${(1 / zoom.scale) * 100}%`,
              height: `${(1 / zoom.scale) * 100}%`,
            }}
          />
          <span className="video-zoom-minimap-label">{zoom.scale.toFixed(1)}×</span>
        </div>
      ) : null}
    </div>
  );
}
