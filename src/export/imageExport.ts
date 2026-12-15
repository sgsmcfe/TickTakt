import { safeFileName } from './excelExport';

const SVG_NS = 'http://www.w3.org/2000/svg';
const URL_PROP_SET = new Set(['fill', 'stroke', 'marker-start', 'marker-mid', 'marker-end']);
const INLINED_PROPS = [
  'fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-dasharray',
  'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-size', 'font-family', 'font-weight',
  'font-style', 'text-anchor', 'dominant-baseline', 'marker-start', 'marker-mid', 'marker-end',
] as const;

/** Normalize absolute document fragment URLs (e.g. url("https://...#id")) into local url(#id) references. */
export function normalizeSvgCssUrl(value: string): string {
  return value.replace(/url\(\s*(['"]?)[^)'"]*#([^)'"]+)\1\s*\)/g, 'url(#$2)');
}

function resolveSvgBackground(svg: SVGSVGElement, explicit?: string): string {
  if (explicit) return explicit;
  try {
    const bg = getComputedStyle(svg).backgroundColor?.trim();
    if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg;
    const panel = getComputedStyle(document.documentElement).getPropertyValue('--panel').trim();
    if (panel) return panel;
  } catch { /* jsdom / SSR fallback */ }
  return '#ffffff';
}

/** Serialize an SVG element to a standalone string (with explicit size + theme-aware background). */
export function svgToString(svg: SVGSVGElement, background?: string): { text: string; width: number; height: number; background: string } {
  const vb = svg.viewBox?.baseVal;
  let vx = 0; let vy = 0; let width = 0; let height = 0;
  if (vb && vb.width > 0 && vb.height > 0) {
    vx = vb.x; vy = vb.y; width = vb.width; height = vb.height;
  } else {
    const attrVb = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    if (attrVb && attrVb.length === 4 && attrVb.every(Number.isFinite) && attrVb[2]! > 0 && attrVb[3]! > 0) {
      [vx, vy, width, height] = attrVb as [number, number, number, number];
    } else {
      width = svg.clientWidth || svg.getBoundingClientRect?.().width || Number(svg.getAttribute('width')) || 800;
      height = svg.clientHeight || svg.getBoundingClientRect?.().height || Number(svg.getAttribute('height')) || 400;
    }
  }
  const bg = resolveSvgBackground(svg, background);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  clone.setAttribute('viewBox', `${vx} ${vy} ${width} ${height}`);
  clone.style.removeProperty('width');
  clone.style.removeProperty('height');
  clone.style.removeProperty('max-width');
  clone.style.removeProperty('max-height');

  // Resolve CSS variables & inherited styles into literal values so the exported PNG is self-contained.
  const walk = (src: Element, dst: Element) => {
    if (src !== svg && src instanceof SVGElement && dst instanceof SVGElement) {
      const c = getComputedStyle(src);
      for (const p of INLINED_PROPS) {
        const raw = c.getPropertyValue(p);
        if (!raw) continue;
        const val = URL_PROP_SET.has(p) ? normalizeSvgCssUrl(raw) : raw;
        dst.style.setProperty(p, val);
      }
    }
    const s = Array.from(src.children); const d = Array.from(dst.children);
    s.forEach((el, i) => { const t = d[i]; if (t) walk(el, t); });
  };
  try { walk(svg, clone); } catch { /* jsdom fallback */ }
  clone.querySelectorAll('.svg-no-export').forEach(el => el.remove());

  const bgRect = (clone.ownerDocument ?? document).createElementNS(SVG_NS, 'rect');
  bgRect.setAttribute('x', String(vx));
  bgRect.setAttribute('y', String(vy));
  bgRect.setAttribute('width', String(width));
  bgRect.setAttribute('height', String(height));
  bgRect.setAttribute('fill', bg);
  clone.insertBefore(bgRect, clone.firstChild);

  return { text: new XMLSerializer().serializeToString(clone), width, height, background: bg };
}

export async function svgToPngBlob(svg: SVGSVGElement, scale = 2, background?: string): Promise<Blob> {
  const { text, width, height, background: bg } = svgToString(svg, background);
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('SVG render failed')); img.src = url; });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('PNG encoding failed'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

export async function downloadSvgAsPng(svg: SVGSVGElement, name: string): Promise<void> {
  const blob = await svgToPngBlob(svg);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = `${safeFileName(name)}.png`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const printReport = () => window.print();

