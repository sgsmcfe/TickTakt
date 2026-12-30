import { describe, expect, it, beforeEach } from 'vitest';
import {
  clearAllVideoZooms,
  clampZoomState,
  DBLCLICK_VIDEO_ZOOM,
  DEFAULT_VIDEO_ZOOM,
  getVideoZoom,
  isZoomed,
  MAX_VIDEO_ZOOM,
  panByPixels,
  panToMinimapPoint,
  resetVideoZoom,
  setVideoZoom,
  subscribeVideoZoom,
  toggleDoubleClickZoom,
  zoomAtPoint,
  zoomCssTransform,
  zoomToScreenRect,
} from '../videoZoom';

describe('videoZoom pure math & session store', () => {
  beforeEach(() => {
    clearAllVideoZooms();
  });

  it('clamps scale and pan bounds strictly within [1, 12] and [0, 1 - 1/scale]', () => {
    expect(clampZoomState({ scale: 0.5, panX: 0.5, panY: 0.5 })).toEqual(DEFAULT_VIDEO_ZOOM);
    expect(clampZoomState({ scale: 1.005, panX: 0.3, panY: 0.3 })).toEqual(DEFAULT_VIDEO_ZOOM);
    expect(clampZoomState({ scale: NaN, panX: Infinity, panY: -Infinity })).toEqual(DEFAULT_VIDEO_ZOOM);

    const c = clampZoomState({ scale: 4, panX: 0.9, panY: -0.2 });
    expect(c.scale).toBe(4);
    expect(c.panX).toBeCloseTo(0.75, 6);
    expect(c.panY).toBe(0);

    const z12 = clampZoomState({ scale: 12, panX: 0.5, panY: 0.5 });
    expect(z12.scale).toBe(12);
    expect(z12.panX).toBe(0.5);

    const max = clampZoomState({ scale: 99, panX: 0.5, panY: 0.5 });
    expect(max.scale).toBe(MAX_VIDEO_ZOOM);
    expect(max.scale).toBe(12);
    expect(max.panX).toBe(0.5);
  });

  it('anchors the unzoomed point under the cursor when zooming in/out', () => {
    const sx = 0.6;
    const sy = 0.4;
    const z1 = zoomAtPoint(DEFAULT_VIDEO_ZOOM, 3, sx, sy);
    // Unclamped check: u = panX + sx / scale should equal sx (= 0.6)
    expect(z1.scale).toBe(3);
    expect(z1.panX + sx / z1.scale).toBeCloseTo(sx, 6);
    expect(z1.panY + sy / z1.scale).toBeCloseTo(sy, 6);

    const z2 = zoomAtPoint(z1, 5, 0.3, 0.7);
    const uBefore = z1.panX + 0.3 / z1.scale;
    const vBefore = z1.panY + 0.7 / z1.scale;
    expect(z2.panX + 0.3 / z2.scale).toBeCloseTo(uBefore, 6);
    expect(z2.panY + 0.7 / z2.scale).toBeCloseTo(vBefore, 6);

    const zOut = zoomAtPoint(z2, 1.0, 0.5, 0.5);
    expect(zOut).toEqual(DEFAULT_VIDEO_ZOOM);
  });

  it('pans by pixel deltas and resets cleanly at 1x', () => {
    expect(panByPixels(DEFAULT_VIDEO_ZOOM, 50, 50, 640, 360)).toEqual(DEFAULT_VIDEO_ZOOM);

    const z = { scale: 2, panX: 0.25, panY: 0.25 };
    // Dragging right by +128px on a 640px wide 2x view moves panX left by 128/(640*2) = 0.1
    const moved = panByPixels(z, 128, -72, 640, 360);
    expect(moved.panX).toBeCloseTo(0.15, 6);
    expect(moved.panY).toBeCloseTo(0.35, 6);
  });

  it('zooms to a drawn screen rectangle, including compound zoom when already zoomed', () => {
    // 25% wide x 25% tall box centered at (0.5, 0.5) => 4x zoom
    const z1 = zoomToScreenRect(DEFAULT_VIDEO_ZOOM, 0.375, 0.375, 0.625, 0.625);
    expect(z1.scale).toBeCloseTo(4, 6);
    expect(z1.panX).toBeCloseTo(0.375, 6);
    expect(z1.panY).toBeCloseTo(0.375, 6);

    // Compound zoom: select inner 50% of the 4x view => 8x zoom
    const z2 = zoomToScreenRect(z1, 0.25, 0.25, 0.75, 0.75);
    expect(z2.scale).toBeCloseTo(8, 6);
    expect(z2.panX).toBeCloseTo(0.5 - 0.5 / 8, 6);
    expect(z2.panY).toBeCloseTo(0.5 - 0.5 / 8, 6);
  });

  it('supports minimap point centering, double-click toggle, and CSS transform', () => {
    const z = toggleDoubleClickZoom(DEFAULT_VIDEO_ZOOM, 0.5, 0.5);
    expect(z.scale).toBe(DBLCLICK_VIDEO_ZOOM);
    expect(isZoomed(z)).toBe(true);
    expect(zoomCssTransform(z)).toContain('scale(2.5000)');

    const panned = panToMinimapPoint(z, 0.9, 0.1);
    expect(panned.panX).toBeCloseTo(1 - 1 / DBLCLICK_VIDEO_ZOOM, 6);
    expect(panned.panY).toBe(0);

    expect(toggleDoubleClickZoom(panned, 0.2, 0.2)).toEqual(DEFAULT_VIDEO_ZOOM);
    expect(zoomCssTransform(DEFAULT_VIDEO_ZOOM)).toBeUndefined();
  });

  it('manages per-video session state and atomic multi-key sync', () => {
    let ticks = 0;
    const unsub = subscribeVideoZoom(() => { ticks += 1; });

    setVideoZoom('main:v1', { scale: 2.5, panX: 0.2, panY: 0.1 });
    expect(getVideoZoom('main:v1').scale).toBe(2.5);
    expect(getVideoZoom('main:v2')).toEqual(DEFAULT_VIDEO_ZOOM);
    expect(ticks).toBe(1);

    // Atomic sync across main + cmp
    setVideoZoom(['main:v1', 'cmp:v2'], prev => zoomAtPoint(prev, 4, 0.5, 0.5));
    expect(getVideoZoom('main:v1').scale).toBe(4);
    expect(getVideoZoom('cmp:v2')).toEqual(getVideoZoom('main:v1'));
    expect(ticks).toBe(2);

    resetVideoZoom(['main:v1', 'cmp:v2']);
    expect(getVideoZoom('main:v1')).toEqual(DEFAULT_VIDEO_ZOOM);
    expect(getVideoZoom('cmp:v2')).toEqual(DEFAULT_VIDEO_ZOOM);
    unsub();
  });

  it('Monte Carlo fuzz: 500 random & extreme inputs always yield finite bounded states', () => {
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const weird = (r: number) => (r < 0.05 ? NaN : r < 0.1 ? Infinity : r < 0.15 ? -Infinity : (r - 0.3) * 20);

    let state = DEFAULT_VIDEO_ZOOM;
    for (let i = 0; i < 500; i++) {
      const op = i % 5;
      if (op === 0) {
        state = zoomAtPoint(state, weird(rand()), weird(rand()), weird(rand()));
      } else if (op === 1) {
        state = panByPixels(state, weird(rand()) * 100, weird(rand()) * 100, weird(rand()) * 500, weird(rand()) * 500);
      } else if (op === 2) {
        state = zoomToScreenRect(state, rand(), rand(), rand(), rand());
      } else if (op === 3) {
        state = panToMinimapPoint(state, weird(rand()), weird(rand()));
      } else {
        state = clampZoomState({ scale: weird(rand()), panX: weird(rand()), panY: weird(rand()) });
      }
      expect(Number.isFinite(state.scale)).toBe(true);
      expect(Number.isFinite(state.panX)).toBe(true);
      expect(Number.isFinite(state.panY)).toBe(true);
      expect(state.scale).toBeGreaterThanOrEqual(1);
      expect(state.scale).toBeLessThanOrEqual(MAX_VIDEO_ZOOM);
      const maxPan = Math.max(0, 1 - 1 / state.scale) + 1e-9;
      expect(state.panX).toBeGreaterThanOrEqual(0);
      expect(state.panX).toBeLessThanOrEqual(maxPan);
      expect(state.panY).toBeGreaterThanOrEqual(0);
      expect(state.panY).toBeLessThanOrEqual(maxPan);
    }
  });
});
