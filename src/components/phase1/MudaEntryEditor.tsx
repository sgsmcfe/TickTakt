import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveObsMudaEntries, type DeclaredMudaPreset } from '../../engine/statistics';
import type { Category, MudaEntry, MudaTag, Observation } from '../../types/domain';

function shortTagName(name: string): string {
  return name.trim();
}

export interface MudaEntryEditorProps {
  o: Observation;
  mudaTags: MudaTag[];
  declaredPresets: DeclaredMudaPreset[];
  /** Operation Lean category; when MUDA, new Muda entries default to 100% of observation duration. */
  opCategory?: Category;
  /** Reference excess duration (obsDur - opLrt) in seconds for smart auto-split preview; defaults to obsDur. */
  deltaSec?: number;
  /** True when rendered inside the expanded Details / Inspector; false renders compact collapsed badges + "+ Muda". */
  expanded: boolean;
  /** True when this card/inspector owns the primary DOM IDs (#obs-muda, #obs-reuse-mudas, #obs-muda-durations). */
  inlineActive?: boolean;
  /** Optional DOM ID prefix ('obs' | 'pip'); defaults to 'obs' when inlineActive is true. */
  idPrefix?: string;
  lang?: 'fr' | 'en';
  /** Triggered when user clicks "+ Muda" on a collapsed card. */
  onRequestExpand?: () => void;
  /** Incremented externally (e.g. Alt+M or "+ Muda") to open and focus the combobox. */
  openPickerSignal?: number;
  onAddEntry: (obsId: string, entry: { tagId: string; note?: string; durationSec?: number }) => string | undefined;
  onUpdateEntry: (obsId: string, entryId: string, patch: { tagId?: string; note?: string; durationSec?: number | null }) => void;
  onRemoveEntry: (obsId: string, entryId: string) => void;
  onAddCustomType: (name: string) => string | undefined;
}

export function MudaEntryEditor({
  o,
  mudaTags,
  declaredPresets,
  opCategory,
  deltaSec,
  expanded,
  inlineActive = false,
  idPrefix,
  lang = 'fr',
  onRequestExpand,
  openPickerSignal = 0,
  onAddEntry,
  onUpdateEntry,
  onRemoveEntry,
  onAddCustomType,
}: MudaEntryEditorProps) {
  const prefix = idPrefix ?? (inlineActive ? 'obs' : undefined);
  const entries = useMemo(() => resolveObsMudaEntries(o), [o]);
  const obsDur = Math.max(0.05, o.endSec - o.startSec);
  const refDelta = deltaSec !== undefined && Number.isFinite(deltaSec) ? Math.max(0, deltaSec) : obsDur;

  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingTypeEntryId, setEditingTypeEntryId] = useState<string | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const lastSignal = useRef(openPickerSignal);

  useEffect(() => {
    if (openPickerSignal > lastSignal.current) {
      lastSignal.current = openPickerSignal;
      setPickerOpen(true);
      setTimeout(() => searchRef.current?.focus(), 0);
    }
  }, [openPickerSignal]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [pickerOpen]);

  const tagById = useMemo(() => new Map(mudaTags.map(t => [t.id, t])), [mudaTags]);
  const getTag = (id: string) => tagById.get(id) ?? { id, name: id, color: 'var(--muda)' };

  const calc = useMemo(() => {
    let explicitSum = 0;
    let autoCount = 0;
    for (const e of entries) {
      if (typeof e.durationSec === 'number' && Number.isFinite(e.durationSec) && e.durationSec >= 0) {
        explicitSum += Math.min(obsDur, e.durationSec);
      } else {
        autoCount += 1;
      }
    }
    const remaining = Math.max(0, refDelta - explicitSum);
    const autoEach = autoCount > 0 ? remaining / autoCount : 0;
    return { explicitSum, autoCount, remaining, autoEach };
  }, [entries, obsDur, refDelta]);

  const trimmedQuery = query.trim();
  const normQuery = trimmedQuery.toLowerCase();

  const filteredPresets = useMemo(() => {
    if (!normQuery) return declaredPresets;
    return declaredPresets.filter(pr =>
      pr.tagName.toLowerCase().includes(normQuery)
      || pr.note.toLowerCase().includes(normQuery),
    );
  }, [declaredPresets, normQuery]);

  const exactTypeMatch = useMemo(
    () => mudaTags.some(t => t.name.trim().toLowerCase() === normQuery),
    [mudaTags, normQuery],
  );

  const countByTag = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) m.set(e.tagId, (m.get(e.tagId) ?? 0) + 1);
    return m;
  }, [entries]);

  const smartDefaultDur: number | undefined = useMemo(() => {
    if (entries.length > 0) return undefined;
    if (opCategory === 'MUDA' && obsDur > 0) return +obsDur.toFixed(2);
    if (typeof deltaSec === 'number' && Number.isFinite(deltaSec) && deltaSec > 0.05 && obsDur > 0) {
      return +Math.min(obsDur, deltaSec).toFixed(2);
    }
    return undefined;
  }, [entries.length, opCategory, obsDur, deltaSec]);

  const handlePickPreset = (pr: DeclaredMudaPreset) => {
    onAddEntry(o.id, { tagId: pr.mudaTagId, note: pr.note, ...(smartDefaultDur !== undefined ? { durationSec: smartDefaultDur } : {}) });
    setPickerOpen(false);
    setQuery('');
  };

  const handlePickType = (tagId: string) => {
    const newId = onAddEntry(o.id, { tagId, note: trimmedQuery || undefined, ...(smartDefaultDur !== undefined ? { durationSec: smartDefaultDur } : {}) });
    setPickerOpen(false);
    setQuery('');
    if (!trimmedQuery && newId) {
      setEditingRowId(newId);
      setEditingTypeEntryId(null);
    }
  };

  const handleCreateCustomType = () => {
    if (!trimmedQuery) return;
    const tagId = onAddCustomType(trimmedQuery);
    if (!tagId) return;
    const newId = onAddEntry(o.id, { tagId, ...(smartDefaultDur !== undefined ? { durationSec: smartDefaultDur } : {}) });
    setPickerOpen(false);
    setQuery('');
    if (newId) {
      setEditingRowId(newId);
      setEditingTypeEntryId(null);
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setPickerOpen(false);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!trimmedQuery) return;
      // 1. Exact preset match -> add immediately
      const exactPreset = filteredPresets.find(
        pr => pr.note.trim().toLowerCase() === normQuery
          || `${pr.tagName} · ${pr.note}`.toLowerCase() === normQuery,
      );
      if (exactPreset) {
        handlePickPreset(exactPreset);
        return;
      }
      // 2. Exact type match -> add bare occurrence and open note editor
      const exactTag = mudaTags.find(t => t.name.trim().toLowerCase() === normQuery);
      if (exactTag) {
        const newId = onAddEntry(o.id, { tagId: exactTag.id });
        setPickerOpen(false);
        setQuery('');
        if (newId) setEditingRowId(newId);
        return;
      }
      // 3. Note-first entry: create occurrence with typed text as cause note and open inline type categorizer!
      const defaultTagId = mudaTags[0]?.id;
      if (!defaultTagId) return;
      const newId = onAddEntry(o.id, { tagId: defaultTagId, note: trimmedQuery });
      setPickerOpen(false);
      setQuery('');
      if (newId) {
        setEditingRowId(newId);
        setEditingTypeEntryId(newId);
      }
    }
  };

  // Collapsed ultra-compact badge strip
  if (!expanded) {
    return (
      <div className="muda-a2-collapsed" data-muda-collapsed={o.id}>
        {entries.map((e: MudaEntry) => {
          const t = getTag(e.tagId);
          const isAuto = !(typeof e.durationSec === 'number' && Number.isFinite(e.durationSec));
          const durLabel = isAuto ? `~${calc.autoEach.toFixed(1)}s` : `${e.durationSec!.toFixed(1)}s`;
          const txt = (e.note ?? '').trim() ? `${shortTagName(t.name)} · ${e.note!.trim()}` : shortTagName(t.name);
          return (
            <span key={e.id} className="muda-a2-badge" title={`${t.name}${e.note ? ` — ${e.note}` : ''} (${durLabel})`}>
              <span className="dot" style={{ background: t.color }} />
              <span className="muda-a2-badge-txt">{txt}</span>
              <span className="muda-a2-badge-dur">{durLabel}</span>
              <button
                type="button"
                aria-label={`${lang === 'fr' ? 'Retirer' : 'Remove'} ${t.name}`}
                onClick={() => onRemoveEntry(o.id, e.id)}
              >
                ✕
              </button>
            </span>
          );
        })}
        <button
          type="button"
          className="btn sm"
          data-muda-quick-add={o.id}
          style={{ padding: '1px 6px', fontSize: '0.74rem', minHeight: 24 }}
          onClick={() => {
            onRequestExpand?.();
            setPickerOpen(true);
            setTimeout(() => searchRef.current?.focus(), 20);
          }}
        >
          + Muda
        </button>
      </div>
    );
  }

  return (
    <div className="muda-a2-section" ref={wrapRef}>
      {/* Summary bar */}
      {entries.length > 0 ? (
        <div className="muda-a2-summary">
          <span>
            <b>{entries.length}</b> Muda{entries.length > 1 ? 's' : ''} · Σ <b>{calc.explicitSum.toFixed(1)}s</b>
          </span>
          <span>
            {calc.autoCount > 0
              ? `Auto: ~${calc.autoEach.toFixed(1)}s ×${calc.autoCount}`
              : `${lang === 'fr' ? 'Reste Δ' : 'Rem Δ'}: ${calc.remaining.toFixed(1)}s`}
          </span>
        </div>
      ) : null}

      {/* 1-line compact occurrence list (click any row to edit inline) */}
      <div className="col" id={prefix ? `${prefix}-muda-durations` : undefined} data-muda-causes={o.id} style={{ gap: 4 }}>
        {entries.map((e: MudaEntry) => {
          const t = getTag(e.tagId);
          const isAuto = !(typeof e.durationSec === 'number' && Number.isFinite(e.durationSec));
          const isEditing = editingRowId === e.id;

          if (isEditing) {
            return (
              <div key={e.id} className="muda-a2-row editing" data-muda-entry={e.id} data-muda-tag={e.tagId}>
                <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                  {editingTypeEntryId === e.id ? (
                    <select
                      autoFocus
                      aria-label={lang === 'fr' ? 'Catégorie de Muda' : 'Muda category'}
                      className="lap-meta-select"
                      style={{ maxWidth: 118 }}
                      value={e.tagId}
                      onBlur={() => setEditingTypeEntryId(null)}
                      onChange={ev => {
                        onUpdateEntry(o.id, e.id, { tagId: ev.target.value });
                        setEditingTypeEntryId(null);
                      }}
                    >
                      {mudaTags.map(mt => <option key={mt.id} value={mt.id}>{mt.name}</option>)}
                    </select>
                  ) : (
                    <button
                      type="button"
                      className="muda-a2-type-btn"
                      data-muda-change-type={e.id}
                      title={lang === 'fr' ? 'Cliquer pour changer le type de Muda' : 'Click to change Muda category'}
                      onClick={() => setEditingTypeEntryId(e.id)}
                    >
                      <span className="dot" style={{ background: t.color }} />
                      <span>{shortTagName(t.name)}</span>
                      <span className="faint" aria-hidden="true">▾</span>
                    </button>
                  )}
                  <input
                    type="text"
                    autoFocus={editingTypeEntryId !== e.id}
                    className="grow"
                    style={{ minWidth: 0 }}
                    placeholder={lang === 'fr' ? 'Cause / note liée…' : 'Cause / linked note…'}
                    aria-label={`Muda note for ${t.name}`}
                    data-muda-note={e.tagId}
                    value={e.note ?? ''}
                    onKeyDown={ev => { if (ev.key === 'Escape' || ev.key === 'Enter') { ev.preventDefault(); setEditingRowId(null); } }}
                    onChange={ev => onUpdateEntry(o.id, e.id, { note: ev.target.value })}
                  />
                  <button
                    type="button"
                    className="btn sm ghost danger"
                    aria-label={`${lang === 'fr' ? 'Supprimer' : 'Remove'} ${t.name}`}
                    style={{ padding: '1px 4px', minHeight: 24 }}
                    onClick={() => {
                      onRemoveEntry(o.id, e.id);
                      setEditingRowId(null);
                    }}
                  >
                    ✕
                  </button>
                </div>
                <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    type="number"
                    min={0}
                    max={+obsDur.toFixed(2)}
                    step="0.1"
                    style={{ width: 68 }}
                    placeholder={lang === 'fr' ? 'saisir s' : 'enter s'}
                    aria-label={`Muda duration for ${t.name}`}
                    data-muda-dur={e.tagId}
                    value={isAuto ? '' : e.durationSec}
                    onChange={ev => onUpdateEntry(o.id, e.id, { durationSec: ev.target.value === '' ? null : Number(ev.target.value) })}
                  />
                  <span className="small muted">s</span>
                  {isAuto ? (
                    <span className="muda-a2-auto" title={lang === 'fr' ? 'Aucun LRT inférieur : saisissez la durée du gaspillage ou cliquez 100%' : 'No lower LRT yet: enter waste duration or click 100%'}>
                      {calc.autoEach > 0.05 ? `~${calc.autoEach.toFixed(1)}s` : (lang === 'fr' ? 'Saisir durée ou 100%' : 'Enter dur. or 100%')}
                    </span>
                  ) : null}
                  <span className="spacer" />
                  <button
                    type="button"
                    className="btn sm ghost"
                    style={{ padding: '1px 4px', fontSize: '0.72rem', minHeight: 24 }}
                    title={lang === 'fr' ? 'Appliquer la durée complète' : 'Set to full observation duration'}
                    onClick={() => onUpdateEntry(o.id, e.id, { durationSec: +obsDur.toFixed(2) })}
                  >
                    100%
                  </button>
                  <button
                    type="button"
                    className="btn sm ghost"
                    data-muda-dup-type={e.tagId}
                    style={{ padding: '1px 5px', fontSize: '0.72rem', minHeight: 24 }}
                    title={lang === 'fr' ? `Ajouter une 2e occurrence de ${t.name}` : `Add another ${t.name}`}
                    onClick={() => {
                      const nid = onAddEntry(o.id, { tagId: e.tagId });
                      if (nid) setEditingRowId(nid);
                    }}
                  >
                    ＋ {shortTagName(t.name)}
                  </button>
                  <button
                    type="button"
                    className="btn sm primary"
                    style={{ padding: '1px 6px', fontSize: '0.72rem', minHeight: 24 }}
                    onClick={() => { setEditingRowId(null); setEditingTypeEntryId(null); }}
                  >
                    OK
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div
              key={e.id}
              className="muda-a2-oneline"
              data-muda-entry={e.id}
              data-muda-tag={e.tagId}
            >
              <button
                type="button"
                className="muda-a2-oneline-main"
                aria-label={`${lang === 'fr' ? 'Éditer' : 'Edit'} ${t.name}${e.note ? ` — ${e.note}` : ''}`}
                onClick={() => { setEditingRowId(e.id); setEditingTypeEntryId(null); }}
              >
                <span className="dot" style={{ background: t.color }} />
                <b className="muda-a2-oneline-type">{shortTagName(t.name)}</b>
                <span className={`muda-a2-oneline-note ${(e.note ?? '').trim() ? '' : 'faint'}`}>
                  {(e.note ?? '').trim() || (lang === 'fr' ? 'ajouter une cause…' : 'add cause…')}
                </span>
                {isAuto
                  ? <span className="muda-a2-auto">~{calc.autoEach.toFixed(1)}s</span>
                  : <span className="muda-a2-dur">{e.durationSec!.toFixed(1)}s</span>}
              </button>
              <button
                type="button"
                className="btn sm ghost danger"
                aria-label={`${lang === 'fr' ? 'Supprimer' : 'Remove'} ${t.name}`}
                style={{ padding: '0 4px', minHeight: 24, minWidth: 24 }}
                onClick={() => onRemoveEntry(o.id, e.id)}
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      {/* Permanent Note-First Combobox (disabled while editing a specific Muda row so Enter confirms instead of creating a 2nd Muda) */}
      <div className="muda-a2-combo" style={editingRowId !== null ? { opacity: 0.55 } : undefined}>
        <input
          ref={searchRef}
          type="text"
          id={prefix ? `${prefix}-muda-search` : undefined}
          className="muda-a2-combo-input"
          disabled={editingRowId !== null}
          aria-label={lang === 'fr' ? 'Saisir une cause ou rechercher un Muda' : 'Type a cause or search Muda'}
          placeholder={editingRowId !== null
            ? (lang === 'fr' ? 'Saisissez la cause dans la ligne ci-dessus (Entrée / OK)…' : 'Edit cause in the row above (Enter / OK)…')
            : (lang === 'fr' ? '＋ Saisir une cause / chercher un Muda…' : '＋ Type a cause / search Muda…')}
          value={query}
          onFocus={() => setPickerOpen(true)}
          onChange={e => { setQuery(e.target.value); setPickerOpen(true); }}
          onKeyDown={handleSearchKeyDown}
        />
        {pickerOpen ? (
          <button
            type="button"
            className="muda-a2-combo-close"
            aria-label={lang === 'fr' ? 'Fermer le sélecteur Muda' : 'Close Muda picker'}
            onClick={() => { setPickerOpen(false); setQuery(''); }}
          >
            ✕
          </button>
        ) : null}

        {pickerOpen ? (
          <div className="muda-a2-dropdown">
            {filteredPresets.length > 0 ? (
              <div className="col" style={{ gap: 3 }} id={prefix ? `${prefix}-reuse-mudas` : undefined}>
                <span className="muda-a2-group-title">
                  {lang === 'fr' ? '♻ Causes déjà déclarées (clic = ajoute)' : '♻ Declared causes (click = add)'}
                </span>
                <div className="muda-a2-preset-list">
                  {filteredPresets.map(pr => (
                    <button
                      key={pr.key}
                      type="button"
                      className="muda-a2-preset-item"
                      data-muda-preset={pr.key}
                      onClick={() => handlePickPreset(pr)}
                    >
                      <span className="dot" style={{ background: pr.color }} />
                      <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <b>{shortTagName(pr.tagName)}</b>{pr.note ? ` · ${pr.note}` : ''}
                      </span>
                      {pr.count > 0 ? <span className="mono faint">×{pr.count}</span> : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="col" style={{ gap: 4 }}>
              <span className="muda-a2-group-title">
                {trimmedQuery
                  ? (lang === 'fr' ? `Catégoriser « ${trimmedQuery} » comme :` : `Categorize "${trimmedQuery}" as:`)
                  : (lang === 'fr' ? 'Types de Muda (clic = ajoute)' : 'Muda categories (click = add)')}
              </span>
              <div className="row wrap" id={prefix ? `${prefix}-muda` : undefined} style={{ gap: 4 }}>
                {mudaTags.map(t => {
                  const cnt = countByTag.get(t.id) ?? 0;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      data-muda-pick-type={t.id}
                      data-live-muda={`${o.id}:${t.id}`}
                      className={`chip ${cnt > 0 ? 'on' : ''}`}
                      style={{ fontSize: '0.75rem', padding: '2px 7px', minHeight: 24, gap: 4 }}
                      onClick={() => handlePickType(t.id)}
                    >
                      <span className="dot" style={{ background: t.color }} />
                      <span>{shortTagName(t.name)}</span>
                      {cnt > 0 ? <span className="mono" style={{ fontSize: '0.68rem', fontWeight: 700 }}>×{cnt}</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>

            {trimmedQuery && !exactTypeMatch ? (
              <div style={{ paddingTop: 4, borderTop: '1px dashed var(--border)' }}>
                <button
                  type="button"
                  id={prefix === 'obs' ? 'btn-create-custom-muda-type' : prefix ? `btn-${prefix}-create-custom-muda-type` : undefined}
                  className="btn sm ghost"
                  style={{ width: '100%', justifyContent: 'flex-start', fontSize: '0.74rem' }}
                  onClick={handleCreateCustomType}
                >
                  {lang === 'fr'
                    ? `+ Créer « ${trimmedQuery} » comme nouveau type de Muda`
                    : `+ Create "${trimmedQuery}" as a new Muda category`}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
