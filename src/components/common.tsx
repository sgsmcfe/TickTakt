import { useEffect, useRef, useState, type ReactNode } from 'react';
import { downloadSvgAsPng } from '../export/imageExport';
import type { ViewId } from '../state/StudyStore';
import { Icon } from './Icons';
import { ModuleHelpButton } from './ModuleHelp';

export const CAT_COLOR: Record<string, string> = { VA: 'var(--va)', NNVA: 'var(--nnva)', MUDA: 'var(--muda)', MACHINE: 'var(--machine)', OFFCYCLE: 'var(--offcycle)' };
export const CAT_BAR_FG: Record<string, string> = { VA: 'var(--bar-fg-va)', NNVA: 'var(--bar-fg-nnva)', MUDA: 'var(--bar-fg-muda)', MACHINE: 'var(--bar-fg-machine)', OFFCYCLE: 'var(--bar-fg-offcycle)' };
export const CAT_LABEL: Record<string, string> = { VA: 'Value-Added', NNVA: 'Necessary NVA', MUDA: 'Muda (waste)', MACHINE: 'Machine', OFFCYCLE: 'Off-cycle' };

export function Kpi({ label, value, tone, sub, id, tip, guidedSub }: { label: string; value: ReactNode; tone?: 'good' | 'warn' | 'bad'; sub?: ReactNode; id?: string; tip?: string; guidedSub?: string }) {
  return (
    <div className={`kpi ${tone ?? ''}`} id={id} data-tip={tip} title={tip}>
      <div className="l">{label}</div><div className="v">{value}</div>{sub ? <div className="small muted">{sub}</div> : null}{guidedSub ? <div className="guided-only guided-sub">{guidedSub}</div> : null}
    </div>
  );
}

export function Card({ title, actions, children, id, flush }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; id?: string; flush?: boolean }) {
  return (
    <section className="card" id={id}>
      {title || actions ? <div className="card-head"><h2>{title}</h2><span className="spacer" />{actions}</div> : null}
      <div className={flush ? '' : 'body'}>{children}</div>
    </section>
  );
}

/** Hook for native <dialog> modal lifecycle with jsdom fallback, Escape/backdrop close, and focus restoration. */
export function useNativeDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!el.open) {
      if (typeof el.showModal === 'function') {
        try { el.showModal(); } catch { el.setAttribute('open', ''); }
      } else {
        el.setAttribute('open', '');
      }
    }
    const handleCancel = (e: Event) => {
      e.preventDefault();
      onCloseRef.current();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    const handleBackdrop = (e: MouseEvent) => {
      if (e.target === el) onCloseRef.current();
    };
    el.addEventListener('cancel', handleCancel);
    el.addEventListener('keydown', handleKey);
    window.addEventListener('keydown', handleKey);
    el.addEventListener('click', handleBackdrop);
    return () => {
      el.removeEventListener('cancel', handleCancel);
      el.removeEventListener('keydown', handleKey);
      window.removeEventListener('keydown', handleKey);
      el.removeEventListener('click', handleBackdrop);
      if (el.open) {
        if (typeof el.close === 'function') {
          try { el.close(); } catch { el.removeAttribute('open'); }
        } else {
          el.removeAttribute('open');
        }
      }
      if (openerRef.current && openerRef.current.isConnected) {
        try { openerRef.current.focus(); } catch { /* noop */ }
      }
    };
  }, [open]);

  return ref;
}

/** Wraps an SVG chart with a PNG export button. The SVG must be passed as children. */
export function ChartFrame({ name, children }: { name: string; children: ReactNode }) {
  const contentRef = useRef<HTMLDivElement>(null);
  return (
    <div className="chart-frame">
      <div className="tools no-print">
        <button type="button" className="btn sm" title="Download PNG" aria-label={`Download ${name} as PNG`} onClick={() => {
          const svg = contentRef.current?.querySelector('svg.chart') ?? contentRef.current?.querySelector('svg');
          if (svg) void downloadSvgAsPng(svg as SVGSVGElement, name);
        }}><Icon name="download" size={12} /> PNG</button>
      </div>
      <div className="chart-frame-body" ref={contentRef}>
        {children}
      </div>
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return <div className="legend">{items.map(i => <span key={i.label}><i style={{ background: i.color }} />{i.label}</span>)}</div>;
}

/** Number input that tolerates intermediate states (empty, "1.") while typing and only commits finite numbers. */
export function NumField({ value, onChange, min, max, step, label, ariaLabel, id, width, int }: {
  value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; label?: string; ariaLabel?: string; id?: string; width?: number; int?: boolean;
}) {
  const [txt, setTxt] = useState(String(Number.isFinite(value) ? value : 0));
  const [interacted, setInteracted] = useState(false);
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setTxt(String(Number.isFinite(value) ? value : 0)); }, [value]);
  const parsed = Number(txt);
  const invalid = interacted && (txt.trim() === '' || !Number.isFinite(parsed)
    || (min !== undefined && parsed < min)
    || (max !== undefined && parsed > max));
  const input = (
    <input id={id} type="number" value={txt} min={min} max={max} step={step ?? (int ? 1 : 'any')} style={width ? { width } : undefined}
      aria-label={ariaLabel}
      aria-invalid={invalid ? 'true' : undefined}
      onFocus={() => { focused.current = true; }}
      onBlur={() => { focused.current = false; setInteracted(true); setTxt(String(Number.isFinite(value) ? value : 0)); }}
      onChange={e => {
        setTxt(e.target.value);
        let n = Number(e.target.value);
        if (e.target.value.trim() === '' || !Number.isFinite(n)) return;
        if (int) n = Math.round(n);
        if (min !== undefined) n = Math.max(min, n);
        if (max !== undefined) n = Math.min(max, n);
        onChange(n);
      }} />
  );
  return label ? <label className="field">{label}{input}</label> : input;
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { v: T; l: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(o => <button key={o.v} type="button" className={o.v === value ? 'on' : ''} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.l}</button>)}
    </div>
  );
}

export function Check({ checked, onChange, label, id, disabled, title }: {
  checked: boolean; onChange: (b: boolean) => void; label: ReactNode; id?: string; disabled?: boolean; title?: string;
}) {
  return (
    <label className={`check${disabled ? ' disabled' : ''}`} title={title} data-tip={title}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <div className="empty">{children}</div>;

export function pageTitle(title: string, sub?: string, helpView?: ViewId, compact?: boolean) {
  return (
    <div className={`page-head${compact ? ' compact' : ''}`}>
      <div className="page-head-row">
        <h1 className="page-h1">{title}</h1>
        {helpView ? <ModuleHelpButton viewId={helpView} /> : null}
      </div>
      {sub ? <span className="muted small">{sub}</span> : null}
    </div>
  );
}
