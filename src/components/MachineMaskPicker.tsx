import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface MachineMaskOption {
  id: string;
  code: string;
  name: string;
  stationLabel?: string;
  stationColor?: string;
  durationSec?: number;
}

export interface MachineMaskPickerProps {
  opId: string;
  opName: string;
  isMachineOp?: boolean;
  options: MachineMaskOption[];
  selectedIds: string[];
  ratioPct?: number;
  everyK?: number;
  lang?: 'fr' | 'en';
  triggerAttr?: Record<string, string>;
  freqAttr?: Record<string, string>;
  onChangeIds: (nextIds: string[]) => void;
  onChangeEveryK?: (everyK: number) => void;
}

export function MachineMaskPicker({
  opId,
  opName,
  isMachineOp = false,
  options,
  selectedIds,
  ratioPct = 100,
  everyK,
  lang = 'en',
  triggerAttr,
  freqAttr,
  onChangeIds,
  onChangeEveryK,
}: MachineMaskPickerProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; flipUp: boolean }>({ top: 0, left: 0, flipUp: false });

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    const popW = 276;
    const popH = Math.min(340, 110 + options.length * 30);
    const flipUp = r.bottom + popH > window.innerHeight - 12 && r.top > popH + 12;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, r.left));
    const top = flipUp ? Math.max(8, r.top - 4) : Math.min(window.innerHeight - 8, r.bottom + 4);
    setPos({ top, left, flipUp });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (triggerRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const optById = new Map(options.map(o => [o.id, o]));
  const selectedOpts = selectedIds.map(id => optById.get(id)).filter((x): x is MachineMaskOption => !!x);
  const summaryCodes = selectedOpts.map(o => o.code?.trim() || o.name.trim().slice(0, 6));
  const summaryText = selectedOpts.length === 0
    ? '—'
    : `${isMachineOp ? '// ' : ''}${summaryCodes.join(', ')}`;
  const fullTip = selectedOpts.length === 0
    ? (lang === 'fr' ? 'Séquentiel (aucun masquage) — cliquer pour cocher des machines' : 'Sequential (not masked) — click to select machines')
    : `${isMachineOp ? '// ' : 'Masked: '}${selectedOpts.map(o => `${o.code ? `${o.code} · ` : ''}${o.name}${o.stationLabel ? ` [${o.stationLabel}]` : ''}`).join(' + ')}${ratioPct < 100 ? ` (${ratioPct}%)` : ''}`;

  const toggleOption = (id: string) => {
    if (isMachineOp) {
      onChangeIds(selectedIds.includes(id) ? [] : [id]);
      return;
    }
    const next = selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id];
    onChangeIds(next);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`btn sm mmp-trigger ${selectedOpts.length > 0 ? 'has-mask' : 'ghost'}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${isMachineOp ? 'Parallel during machine' : 'Masked during machine op'} ${opName}`}
        data-tip={fullTip}
        onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
        {...triggerAttr}
      >
        <span className="mmp-trigger-text mono">{summaryText}</span>
        {selectedOpts.length > 0 && ratioPct < 100 ? (
          <span className="badge mono small" style={{ flexShrink: 0 }}>{ratioPct}%</span>
        ) : null}
        <span className="mmp-caret" aria-hidden="true">▾</span>
      </button>
      {open ? createPortal(
        <div
          ref={popRef}
          role="dialog"
          aria-label={`${isMachineOp ? 'Parallel machines' : 'Masked machines'} — ${opName}`}
          className="mmp-popover"
          data-mask-popover={opId}
          style={{
            position: 'fixed',
            left: pos.left,
            top: pos.top,
            transform: pos.flipUp ? 'translateY(-100%)' : undefined,
            zIndex: 9999,
          }}
          onClick={e => e.stopPropagation()}
        >
          <div className="mmp-hdr">
            <b>{isMachineOp
              ? (lang === 'fr' ? 'En parallèle de (//)' : 'Parallel during (//)')
              : (lang === 'fr' ? 'Masqué pendant (cascade)' : 'Masked during (cascade)')}</b>
            <span className="small faint" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opName}</span>
          </div>
          <div className="mmp-list">
            {options.length === 0 ? (
              <div className="small faint" style={{ padding: '6px 4px' }}>
                {lang === 'fr' ? 'Aucune autre machine disponible.' : 'No other machine operations available.'}
              </div>
            ) : options.map(opt => {
              const checked = selectedIds.includes(opt.id);
              const orderIdx = selectedIds.indexOf(opt.id);
              return (
                <label key={opt.id} className={`mmp-option ${checked ? 'on' : ''}`}>
                  <input
                    type="checkbox"
                    data-mask-option={opt.id}
                    checked={checked}
                    onChange={() => toggleOption(opt.id)}
                  />
                  {!isMachineOp && checked && selectedIds.length > 1 ? (
                    <span className="badge mono mmp-order">{orderIdx + 1}</span>
                  ) : null}
                  {opt.stationLabel ? (
                    <span
                      className="mmp-st-tag mono"
                      style={opt.stationColor ? { borderLeft: `3px solid ${opt.stationColor}` } : undefined}
                    >
                      {opt.stationLabel}
                    </span>
                  ) : null}
                  <span className="mmp-opt-name">{opt.code ? `${opt.code} · ${opt.name}` : opt.name}</span>
                  {opt.durationSec !== undefined && opt.durationSec > 0 ? (
                    <span className="small faint mono" style={{ flexShrink: 0 }}>{opt.durationSec.toFixed(1)}s</span>
                  ) : null}
                </label>
              );
            })}
          </div>
          {onChangeEveryK && selectedIds.length > 0 ? (
            <div className="mmp-freq-row">
              <span className="small muted">{lang === 'fr' ? 'Fréquence' : 'Frequency'}</span>
              <select
                aria-label={`Sim masking freq ${opName}`}
                value={String(everyK ?? 1)}
                style={{ fontSize: 12, padding: '2px 6px' }}
                onChange={e => onChangeEveryK(Math.max(1, Number(e.target.value) || 1))}
                {...freqAttr}
              >
                <option value="1">1/1 (100%)</option>
                <option value="2">1/2 (50%)</option>
                <option value="3">1/3 (33%)</option>
                <option value="4">1/4 (25%)</option>
                <option value="5">1/5 (20%)</option>
                <option value="10">1/10 (10%)</option>
              </select>
            </div>
          ) : null}
          <div className="mmp-footer">
            <button
              type="button"
              className="btn sm ghost"
              data-mask-clear={opId}
              disabled={selectedIds.length === 0}
              onClick={() => onChangeIds([])}
            >
              {lang === 'fr' ? 'Séquentiel (aucune)' : 'Sequential (none)'}
            </button>
            <button
              type="button"
              className="btn sm primary"
              data-mask-done={opId}
              onClick={() => setOpen(false)}
            >
              OK
            </button>
          </div>
        </div>,
        document.body,
      ) : null}
    </>
  );
}
