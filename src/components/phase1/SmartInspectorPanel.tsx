import { memo, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { createPortal } from 'react-dom';
import { FloatingPopup, useDetachedWindow } from '../FloatingPopup';
import { useMedia, useStudy } from '../../state/StudyContext';
import {
  convertOperationKind, defaultFrequency, deleteOperation, getOperationKind,
  sortedOps, updateOperation, type OperationKind,
} from '../../state/actions';
import { analyze, getDeclaredMudaPresets, resolveObsMudaNote, type DeclaredMudaPreset } from '../../engine/statistics';
import { MudaEntryEditor } from './MudaEntryEditor';
import { CAT_COLOR, Check, NumField } from '../common';
import { Icon } from '../Icons';
import { MachineMaskPicker } from '../MachineMaskPicker';
import { parseBasicMost, timecode } from '../../engine/timeFormat';
import { wouldCreateCycle } from '../../engine/pert';
import { getOpMaskMachineIds, wouldCreateMachineMaskCycle } from '../../engine/topology';
import { computeReba, computeRula, defaultErgoAssessment } from '../../engine/ergonomics';
import { captureOperationSnapshot } from '../../utils/videoSnapshot';
import { mudaTagLabel, tr } from '../../utils/i18n';
import type { BatchMode, Category, ErgoAssessment, FrequencyMode, Location, MudaTag, Observation, Operation, Operator, Project, Station } from '../../types/domain';

export function DeclaredMudaPicker({
  project,
  targetObs,
  onToggle,
  id,
  label,
  lang = 'fr',
  precomputedPresets,
}: {
  project?: Project;
  targetObs: Observation[];
  onToggle: (preset: DeclaredMudaPreset) => void;
  id?: string;
  label?: string;
  lang?: 'fr' | 'en';
  precomputedPresets?: DeclaredMudaPreset[];
}) {
  const presets = useMemo(() => precomputedPresets ?? (project ? getDeclaredMudaPresets(project) : []), [precomputedPresets, project]);

  if (!presets.length) return null;
  return (
    <div
      className="row"
      id={id}
      style={{
        background: 'var(--panel-2)',
        padding: '4px 8px',
        borderRadius: 6,
        gap: 5,
        flexWrap: 'nowrap',
        overflowX: 'auto',
        scrollbarWidth: 'thin',
        alignItems: 'center',
      }}
    >
      <span className="small faint" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>{label ?? tr(lang, 'p1.feed.mudaLabel')}</span>
      {presets.map(pr => {
        const isLinked = targetObs.length > 0 && targetObs.every(
          o => o.mudaTagIds.includes(pr.mudaTagId)
            && resolveObsMudaNote(o, pr.mudaTagId).toLowerCase() === pr.note.trim().toLowerCase(),
        );
        return (
          <button
            key={pr.key}
            type="button"
            data-muda-preset={pr.key}
            aria-pressed={isLinked}
            className={`muda-chip ${isLinked ? 'on' : ''}`}
            style={{ minHeight: 24, flexShrink: 0 }}
            data-tip={pr.note ? `${pr.tagName}: ${pr.note} (${pr.count}× · ${lang === 'fr' ? 'moy.' : 'avg'} ${pr.meanDurationSec.toFixed(1)} s)` : `${pr.tagName} (${lang === 'fr' ? 'sans note' : 'no note'} · ${pr.count}×)`}
            onClick={() => onToggle(pr)}
          >
            <span className="dot" style={{ background: pr.color }} />
            <span>{isLinked ? '✓ ' : ''}{pr.note ? `${pr.tagName} · ${pr.note}` : pr.tagName}</span>
            {pr.count > 0 ? <span className="mono faint">×{pr.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

function shortcutRows(lang: 'fr' | 'en'): [string, string][] {
  if (lang === 'fr') {
    return [
      ['A – Z', 'Démarrer / arrêter l’opération visible #1–#26'],
      ['Entrée', 'Étape suivante (boucle 1 → N → 1)'],
      ['Maj+Entrée / Alt+S', 'Arrêter l’étape en cours (sans enchaîner)'],
      ['Alt+Maj+S', 'Arrêter tous les chronos actifs'],
      ['/', 'Aller à une opération (recherche)'],
      ['Alt+0 / Alt+1–9 / Alt+O', 'Auto (gamme) / forcer opérateur / cycler'],
      ['Espace', 'Lecture / pause'],
      ['← / →', 'Image précédente / suivante'],
      ['Maj + ← / →', 'Reculer / avancer de 5 s'],
      ['Alt+X', 'Scinder la barre (lié ou 2 prises séparées)'],
      ['Alt+M', 'Marquer la/les barre(s) en Muda'],
      ['Échap', 'Fermer fenêtre / annuler chrono'],
      ['Suppr', 'Supprimer la/les barre(s) (avec Annuler)'],
      ['Ctrl+Z / Ctrl+Y', 'Annuler / rétablir'],
    ];
  }
  return [
    ['A – Z', 'Start / stop visible op #1–#26'],
    ['Enter', 'Next step (loops 1 → N → 1)'],
    ['Shift+Enter / Alt+S', 'Stop current step (no chain)'],
    ['Alt+Shift+S', 'Stop all active captures'],
    ['/', 'Jump to any operation (search)'],
    ['Alt+0 / Alt+1–9 / Alt+O', 'Auto (routing) / override operator / cycle'],
    ['Space', 'Play / pause'],
    ['← / →', 'Previous / next frame'],
    ['Shift + ← / →', 'Back / forward 5 s'],
    ['Alt+X', 'Split bar (linked segments or 2 takes)'],
    ['Alt+M', 'Tag selected bar(s) as Muda'],
    ['Esc', 'Close pop-up / cancel capture'],
    ['Delete', 'Delete selected bar(s) (with Undo)'],
    ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
  ];
}

function MudaCausesBlock({
  o,
  mudaTags,
  id,
  lang = 'fr',
  onChangeNote,
  onChangeDur,
}: {
  o: Observation;
  mudaTags: MudaTag[];
  id?: string;
  lang?: 'fr' | 'en';
  onChangeNote: (obsId: string, tagId: string, note: string) => void;
  onChangeDur: (obsId: string, tagId: string, dur: number | undefined) => void;
}) {
  if (!o.mudaTagIds.length) return null;
  const dur = Math.max(0.05, o.endSec - o.startSec);
  return (
    <div className="col" id={id} data-muda-causes={o.id} style={{ background: 'var(--panel-2)', padding: 8, borderRadius: 6, gap: 6, marginTop: 6 }}>
      <span className="small muted">{tr(lang, 'p1.feed.mudaHint')}</span>
      {o.mudaTagIds.map(mid => {
        const tag = mudaTags.find(t => t.id === mid);
        const val = o.mudaDurations?.[mid];
        const tagNote = resolveObsMudaNote(o, mid);
        return (
          <div key={mid} className="row wrap small" style={{ gap: 6 }}>
            <span className="dot" style={{ background: tag?.color ?? 'var(--muda)' }} />
            <span style={{ fontWeight: 600, minWidth: 74 }}>{tag?.name ?? mid}</span>
            <input type="text" className="grow" style={{ minWidth: 110 }} placeholder={lang === 'fr' ? 'Note / cause liée…' : 'Note / linked cause…'}
              aria-label={`Muda note for ${tag?.name ?? mid}`} data-muda-note={mid}
              value={tagNote}
              onChange={e => onChangeNote(o.id, mid, e.target.value)} />
            <input type="number" min={0} max={+dur.toFixed(2)} step="0.1" style={{ width: 68 }} placeholder="auto"
              aria-label={`Muda duration for ${tag?.name ?? mid}`} data-muda-dur={mid}
              value={val ?? ''}
              onChange={e => onChangeDur(o.id, mid, e.target.value === '' ? undefined : Number(e.target.value))} />
            <span className="muted">s</span>
            <button type="button" className="btn sm ghost" title={lang === 'fr' ? 'Appliquer la durée complète' : 'Set to full observation duration'} onClick={() => onChangeDur(o.id, mid, +dur.toFixed(2))}>100%</button>
          </div>
        );
      })}
    </div>
  );
}

const LapCard = memo(function LapCard({
  o,
  op,
  opr,
  st,
  loc,
  operations,
  operators,
  stations,
  locations,
  machineOps,
  mudaTags,
  declaredPresets,
  deltaSec,
  openPickerSignal,
  isSel,
  isExpanded,
  obsPopupOpen,
  onToggleDetails,
  onSeekStart,
  onToggleExclude,
  onRemove,
  onAddMudaEntry,
  onUpdateMudaEntry,
  onRemoveMudaEntry,
  onAddCustomMudaType,
  onEditObs,
  onSetCycleQuality,
  onDockInspector,
  lang = 'fr',
}: {
  o: Observation;
  op: Operation | undefined;
  opr: Operator | undefined;
  st: Station | undefined;
  loc: Location | undefined;
  operations: Operation[];
  operators: Operator[];
  stations: Station[];
  locations: Location[];
  machineOps: Operation[];
  mudaTags: MudaTag[];
  declaredPresets: DeclaredMudaPreset[];
  deltaSec?: number;
  openPickerSignal?: number;
  isSel: boolean;
  isExpanded: boolean;
  obsPopupOpen: boolean;
  onToggleDetails: (id: string, currentlyExpanded: boolean) => void;
  onSeekStart: (sec: number) => void;
  onToggleExclude: (id: string, excluded: boolean) => void;
  onRemove: (id: string) => void;
  onAddMudaEntry: (obsId: string, entry: { tagId: string; note?: string; durationSec?: number }) => string | undefined;
  onUpdateMudaEntry: (obsId: string, entryId: string, patch: { tagId?: string; note?: string; durationSec?: number | null }) => void;
  onRemoveMudaEntry: (obsId: string, entryId: string) => void;
  onAddCustomMudaType: (name: string) => string | undefined;
  onEditObs: (obsId: string, patch: Partial<Observation>) => void;
  onSetCycleQuality: (obsId: string, status: 'ok' | 'rework' | 'scrap') => void;
  onDockInspector: () => void;
  lang?: 'fr' | 'en';
}) {
  const [editingField, setEditingField] = useState<'op' | 'opr' | 'st' | 'loc' | null>(null);
  const dur = Math.max(0, o.endSec - o.startSec);
  const inlineActive = isExpanded && !obsPopupOpen;
  const cardMachineOps = machineOps.filter(m => m.id !== o.operationId);
  const isSmed = !!(op && op.scope === 'off_cycle' && op.frequencyConfig?.mode === 'per_changeover');
  const isOffCycle = !!(op && op.scope === 'off_cycle' && !isSmed);

  return (
    <div
      data-live-lap={o.id}
      className={`card lap-card${isSel ? ' sel' : ''}${o.mudaTagIds.length ? ' has-muda' : ''}${o.qualityStatus === 'rework' ? ' quality-rework' : o.qualityStatus === 'scrap' ? ' quality-scrap' : ''}`}
      style={{ borderLeftColor: op ? CAT_COLOR[op.category] : 'var(--border-strong)', opacity: o.excluded ? 0.5 : 1 }}
    >
      {/* Line 1 (V1): [▶ XX.XX s] + inline-editable Operation title + [Details] + [⊘] + [✕] */}
      <div className="row" style={{ gap: 4, flexWrap: 'nowrap', alignItems: 'center' }}>
        <button type="button" className="lap-play-pill" title={lang === 'fr' ? 'Aller au début' : 'Go to start'} aria-label={lang === 'fr' ? 'Aller au début' : 'Go to start'} onClick={() => onSeekStart(o.startSec)}>
          ▶ {isSel ? '' : `${dur.toFixed(2)} s`}
        </button>
        {isSel ? (
          <NumField
            ariaLabel={lang === 'fr' ? 'Durée de la prise (s)' : 'Observation duration (s)'}
            value={+dur.toFixed(2)}
            min={0.05}
            width={68}
            onChange={v => onEditObs(o.id, { endSec: +(o.startSec + Math.max(0.05, v)).toFixed(3) })}
          />
        ) : null}
        <div className="grow" style={{ minWidth: 96, display: 'flex' }}>
          {editingField === 'op' ? (
            <select
              autoFocus
              id={inlineActive ? 'obs-operation' : undefined}
              aria-label={lang === 'fr' ? 'Opération' : 'Operation'}
              className="lap-meta-select grow"
              style={{ minWidth: 0 }}
              value={o.operationId}
              onBlur={() => setEditingField(null)}
              onChange={e => { onEditObs(o.id, { operationId: e.target.value }); setEditingField(null); }}
            >
              {operations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          ) : (
            <button
              type="button"
              data-inline-edit="op"
              className="lap-inline-btn grow"
              style={{ fontWeight: 700, justifyContent: 'flex-start' }}
              title={lang === 'fr' ? 'Cliquer pour changer l’opération' : 'Click to change operation'}
              onClick={() => setEditingField('op')}
            >
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{op?.name ?? o.operationId}</span>
              <span className="faint" aria-hidden="true">▾</span>
            </button>
          )}
        </div>
        <button
          type="button"
          className={`btn sm ${isExpanded ? 'primary' : 'ghost'}`}
          data-lap-details={o.id}
          aria-expanded={isExpanded}
          style={{ flexShrink: 0 }}
          title={lang === 'fr' ? 'Inspecter & ajuster les temps, Scinder, Lier' : 'Inspect & adjust timestamps, Split, Link'}
          onClick={() => onToggleDetails(o.id, isExpanded)}
        >
          {isExpanded ? `▴ ${tr(lang, 'p1.feed.details')}` : `▾ ${tr(lang, 'p1.feed.details')}`}
        </button>
        <button
          type="button"
          className="btn sm ghost"
          style={{ flexShrink: 0 }}
          title={lang === 'fr' ? 'Exclure / inclure dans les statistiques' : 'Exclude / include in stats'}
          aria-label={o.excluded ? (lang === 'fr' ? 'Inclure dans les stats' : 'Include in stats') : (lang === 'fr' ? 'Exclure des stats' : 'Exclude from stats')}
          onClick={() => onToggleExclude(o.id, !o.excluded)}
        >
          {o.excluded ? '↺' : '⊘'}
        </button>
        <button type="button" className="btn sm ghost danger" style={{ flexShrink: 0 }} aria-label={lang === 'fr' ? 'Supprimer la prise' : 'Delete lap'} onClick={() => onRemove(o.id)}>✕</button>
      </div>

      {/* Line 2 (V3): unified inline metadata pills + conditional Batch/Masked + timecode & takeCode */}
      <div className="row wrap small muted" style={{ gap: 4, marginTop: 4, alignItems: 'center' }}>
        {isSmed ? <span className="badge mono">SMED</span> : isOffCycle ? <span className="badge mono">OFF</span> : null}

        {editingField === 'opr' ? (
          <select
            autoFocus
            id={inlineActive ? 'obs-operator' : undefined}
            aria-label={lang === 'fr' ? 'Opérateur' : 'Operator'}
            className="lap-meta-select"
            value={o.operatorId}
            onBlur={() => setEditingField(null)}
            onChange={e => { onEditObs(o.id, { operatorId: e.target.value }); setEditingField(null); }}
          >
            {operators.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        ) : (
          <button type="button" data-inline-edit="opr" className="lap-inline-btn lap-meta-pill" title={lang === 'fr' ? 'Cliquer pour changer l’opérateur' : 'Click to change operator'} onClick={() => setEditingField('opr')}>
            <span>{opr?.name ?? '—'}</span><span className="faint" aria-hidden="true">▾</span>
          </button>
        )}

        {editingField === 'st' ? (
          <select
            autoFocus
            id={inlineActive ? 'obs-station' : undefined}
            aria-label={lang === 'fr' ? 'Station' : 'Station'}
            className="lap-meta-select"
            value={o.stationId ?? ''}
            onBlur={() => setEditingField(null)}
            onChange={e => { onEditObs(o.id, { stationId: e.target.value || undefined }); setEditingField(null); }}
          >
            <option value="">{lang === 'fr' ? '— aucune —' : '— none —'}</option>
            {stations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        ) : (
          <button type="button" data-inline-edit="st" className="lap-inline-btn lap-meta-pill" title={lang === 'fr' ? 'Cliquer pour changer la station' : 'Click to change station'} onClick={() => setEditingField('st')}>
            <span>{st?.code || st?.name || (lang === 'fr' ? '+ Poste' : '+ Station')}</span><span className="faint" aria-hidden="true">▾</span>
          </button>
        )}

        {editingField === 'loc' ? (
          <select
            autoFocus
            id={inlineActive ? 'obs-location' : undefined}
            aria-label={lang === 'fr' ? 'Emplacement' : 'Location'}
            className="lap-meta-select"
            value={o.locationId ?? ''}
            onBlur={() => setEditingField(null)}
            onChange={e => { onEditObs(o.id, { locationId: e.target.value || undefined }); setEditingField(null); }}
          >
            <option value="">{lang === 'fr' ? '— aucun —' : '— none —'}</option>
            {locations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        ) : (
          <button type="button" data-inline-edit="loc" className="lap-inline-btn lap-meta-pill" title={lang === 'fr' ? 'Cliquer pour changer la zone' : 'Click to change location'} onClick={() => setEditingField('loc')}>
            <span>{loc?.name || (lang === 'fr' ? '+ Zone' : '+ Location')}</span><span className="faint" aria-hidden="true">▾</span>
          </button>
        )}

        <select
          id={inlineActive ? 'obs-batchmode' : undefined}
          aria-label="Mode"
          className="lap-meta-select"
          value={o.batchMode}
          onChange={e => {
            const nextMode = e.target.value as BatchMode;
            onEditObs(o.id, { batchMode: nextMode, batchSize: nextMode === 'one_piece' ? 1 : Math.max(1, o.batchSize) });
          }}
        >
          <option value="one_piece">{lang === 'fr' ? 'Pièce à pièce' : 'One piece'}</option>
          <option value="batch">{lang === 'fr' ? 'Lot' : 'Batch'}</option>
          <option value="periodic">{lang === 'fr' ? 'Périodique' : 'Periodic'}</option>
        </select>

        {o.batchMode !== 'one_piece' ? (
          <span className="row" style={{ gap: 3, alignItems: 'center' }}>
            <span>×</span>
            <NumField id={inlineActive ? 'obs-batchsize' : undefined} ariaLabel="Batch size" int min={1} width={44} value={o.batchSize} onChange={v => onEditObs(o.id, { batchSize: v })} />
            <span className="mono">{(dur / Math.max(1, o.batchSize)).toFixed(1)}s/pc</span>
          </span>
        ) : null}

        <Check
          id={inlineActive ? 'chk-obs-masked-once' : undefined}
          checked={!!(o.maskedOnce || o.maskedByMachineOpId)}
          onChange={b => onEditObs(o.id, { maskedOnce: b || undefined, maskedByMachineOpId: b ? (o.maskedByMachineOpId ?? cardMachineOps[0]?.id) : undefined })}
          label={lang === 'fr' ? 'Masqué' : 'Masked'}
        />

        {(o.maskedOnce || o.maskedByMachineOpId) && cardMachineOps.length > 0 ? (
          <select
            aria-label={lang === 'fr' ? 'Opération machine masquante' : 'Masked machine operation'}
            className="lap-meta-select"
            style={{ maxWidth: 120 }}
            value={o.maskedByMachineOpId ?? ''}
            onChange={e => onEditObs(o.id, { maskedOnce: true, maskedByMachineOpId: e.target.value || undefined })}
          >
            <option value="">{lang === 'fr' ? 'Toute machine' : 'Any machine'}</option>
            {cardMachineOps.map(mp => <option key={mp.id} value={mp.id}>{mp.name}</option>)}
          </select>
        ) : null}

        <select
          id={inlineActive ? 'obs-quality' : undefined}
          aria-label={lang === 'fr' ? 'Qualité pièce' : 'Part quality'}
          className={`lap-meta-select ${o.qualityStatus === 'scrap' ? 'quality-scrap' : o.qualityStatus === 'rework' ? 'quality-rework' : ''}`}
          value={o.qualityStatus ?? 'ok'}
          onChange={e => {
            const v = e.target.value as 'ok' | 'rework' | 'scrap';
            onEditObs(o.id, { qualityStatus: v === 'ok' ? undefined : v });
          }}
        >
          <option value="ok">OK</option>
          <option value="rework">{lang === 'fr' ? '↺ Retouche' : '↺ Rework'}</option>
          <option value="scrap">{lang === 'fr' ? '✕ Rebut' : '✕ Scrap'}</option>
        </select>

        {o.qualityStatus && o.qualityStatus !== 'ok' && o.cycleIndex !== undefined ? (
          <button
            type="button"
            className="btn sm ghost"
            data-mark-cycle-quality={o.id}
            style={{ padding: '1px 6px', fontSize: '0.74rem', minHeight: 24 }}
            title={lang === 'fr'
              ? `Appliquer ce statut qualité à toutes les opérations du cycle #${o.cycleIndex + 1}`
              : `Apply this quality status to all operations in cycle #${o.cycleIndex + 1}`}
            onClick={() => onSetCycleQuality(o.id, o.qualityStatus!)}
          >
            Cycle #{o.cycleIndex + 1}
          </button>
        ) : null}

        <span className="spacer" />
        <span className="mono">{timecode(o.startSec)} → {timecode(o.endSec)}</span>
      </div>

      <MudaEntryEditor
        o={o}
        mudaTags={mudaTags}
        declaredPresets={declaredPresets}
        opCategory={op?.category}
        deltaSec={deltaSec}
        expanded={isExpanded && !obsPopupOpen}
        inlineActive={inlineActive}
        lang={lang}
        openPickerSignal={openPickerSignal}
        onRequestExpand={() => { if (!isExpanded) onToggleDetails(o.id, false); }}
        onAddEntry={onAddMudaEntry}
        onUpdateEntry={onUpdateMudaEntry}
        onRemoveEntry={onRemoveMudaEntry}
        onAddCustomType={onAddCustomMudaType}
      />
      {isExpanded ? (
        obsPopupOpen ? (
          <div className="col" style={{ gap: 6, marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <p className="muted small">{lang === 'fr' ? 'Édition dans la fenêtre flottante.' : 'Editing in the floating pop-up window.'}</p>
            <button type="button" className="btn sm" id="btn-dock-obs-inspector" onClick={onDockInspector}>↙ {lang === 'fr' ? 'Réancrer ici' : 'Dock inspector here'}</button>
          </div>
        ) : (
          <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)' }}>
            <ObservationInspector embedded />
          </div>
        )
      ) : null}
    </div>
  );
});

export function SmartInspectorPanel({ inDrawer = false }: { inDrawer?: boolean } = {}) {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'fr';
  const activeSource = project.videos.find(v => v.id === ui.activeVideoId);
  const [expandedId, setExpandedId] = useState<string | undefined>(ui.selectedObsId);
  const [mudaPickerTrigger, setMudaPickerTrigger] = useState<{ obsId: string; seq: number }>({ obsId: '', seq: 0 });

  useEffect(() => {
    if (ui.selectedObsId && ui.selectedObsIds.length <= 1) {
      setExpandedId(ui.selectedObsId);
    }
  }, [ui.selectedObsId, ui.selectedObsIds.length]);

  useEffect(() => {
    const onOpenPicker = (ev: Event) => {
      const obsId = (ev as CustomEvent<{ obsId?: string }>).detail?.obsId;
      if (!obsId) return;
      store.setUiFlag({ selectedObsId: obsId, obsPopupOpen: false });
      setExpandedId(obsId);
      setMudaPickerTrigger(cur => ({ obsId, seq: cur.seq + 1 }));
    };
    window.addEventListener('ticktakt:open-muda-picker', onOpenPicker);
    return () => window.removeEventListener('ticktakt:open-muda-picker', onOpenPicker);
  }, [store]);

  const obsCount = ui.selectedObsIds.length || (ui.selectedObsId ? 1 : 0);
  const allSessionObs = useMemo(
    () => project.observations.filter(o => activeSource && o.videoId === activeSource.id).slice().reverse(),
    [project.observations, activeSource],
  );
  const hasFeedFilter = ui.filterOperatorIds.length > 0 || ui.filterStationIds.length > 0;
  const sessionObs = useMemo(() => {
    if (!hasFeedFilter) return allSessionObs;
    const opSet = ui.filterOperatorIds.length > 0 ? new Set(ui.filterOperatorIds) : null;
    const stSet = ui.filterStationIds.length > 0 ? new Set(ui.filterStationIds) : null;
    return allSessionObs.filter(o => (!opSet || opSet.has(o.operatorId)) && (!stSet || (o.stationId && stSet.has(o.stationId))));
  }, [allSessionObs, hasFeedFilter, ui.filterOperatorIds, ui.filterStationIds]);
  const declaredPresets = useMemo(() => getDeclaredMudaPresets(project), [project]);
  const opLrtByOpId = useMemo(() => {
    const a = analyze(project);
    const m = new Map<string, number>();
    for (const [opId, st] of Object.entries(a.ops)) m.set(opId, st.lrt);
    return m;
  }, [project]);
  const sortedOperations = useMemo(() => sortedOps(project), [project]);
  const machineOps = useMemo(() => project.operations.filter(x => x.category === 'MACHINE'), [project.operations]);
  const opById = useMemo(() => new Map(project.operations.map(o => [o.id, o])), [project.operations]);
  const oprById = useMemo(() => new Map(project.operators.map(o => [o.id, o])), [project.operators]);
  const stById = useMemo(() => new Map(project.stations.map(s => [s.id, s])), [project.stations]);
  const locById = useMemo(() => new Map(project.locations.map(l => [l.id, l])), [project.locations]);

  const handleToggleDetails = useCallback((id: string, currentlyExpanded: boolean) => {
    if (currentlyExpanded) {
      setExpandedId(undefined);
    } else {
      store.setUiFlag({ selectedObsId: id, obsPopupOpen: false });
      setExpandedId(id);
    }
  }, [store]);
  const handleSeekStart = useCallback((sec: number) => store.media.seek(sec), [store]);
  const handleToggleExclude = useCallback((id: string, excluded: boolean) => store.editObs(id, { excluded }), [store]);
  const handleRemove = useCallback((id: string) => store.removeObs(id), [store]);
  const handleAddMudaEntry = useCallback((obsId: string, entry: { tagId: string; note?: string; durationSec?: number }) => store.addObsMudaEntry(obsId, entry), [store]);
  const handleUpdateMudaEntry = useCallback((obsId: string, entryId: string, patch: { tagId?: string; note?: string; durationSec?: number | null }) => store.updateObsMudaEntry(obsId, entryId, patch), [store]);
  const handleRemoveMudaEntry = useCallback((obsId: string, entryId: string) => store.removeObsMudaEntry(obsId, entryId), [store]);
  const handleAddCustomMudaType = useCallback((name: string) => store.addCustomMudaType(name), [store]);
  const handleEditObs = useCallback((obsId: string, patch: Partial<Observation>) => store.editObs(obsId, patch), [store]);
  const handleSetCycleQuality = useCallback((obsId: string, status: 'ok' | 'rework' | 'scrap') => store.setCycleQualityStatus(obsId, status), [store]);
  const handleDockInspector = useCallback(() => store.setUiFlag({ obsPopupOpen: false }), [store]);

  useEffect(() => {
    if (!ui.selectedObsId) return;
    const card = document.querySelector(`#live-laps-feed [data-live-lap="${ui.selectedObsId}"]`) as HTMLElement | null;
    if (card && typeof card.scrollIntoView === 'function') {
      card.scrollIntoView({ block: 'nearest' });
    }
  }, [ui.selectedObsId, ui.activeVideoId]);

  const isFloating = ui.feedPopout === 'floating' && !inDrawer;
  const isWindow = ui.feedPopout === 'window' && !inDrawer;
  const isPopout = isFloating || isWindow;
  const popoutHost = useDetachedWindow({
    active: isWindow,
    title: `Lap Feed · ${project.name}`,
    rootId: 'feed-popout-root',
    windowName: 'TickTaktFeedWindow',
    theme: ui.prefs.theme,
    width: 440,
    height: 640,
    onFallbackFloat: () => {
      store.toast('Popup window blocked by browser — opened floating popup instead');
      store.setUiFlag({ feedPopout: 'floating' });
    },
    onClose: () => store.setUiFlag({ feedPopout: 'docked' }),
  });
  const panelContent = (
    <div id="inspector" style={isPopout ? { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } : undefined}>
      <div className="row feed-header">
        <b className="grow small" id="lap-feed-header" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tr(lang, 'p1.feed.header')} ({hasFeedFilter ? `${sessionObs.length}/${allSessionObs.length}` : sessionObs.length})</b>
        {obsCount > 1 ? <span className="badge mono" style={{ flexShrink: 0 }}>{obsCount}</span> : null}
        {!inDrawer ? (
          isPopout ? (
            <button type="button" className="btn sm primary" id="btn-dock-feed-popup" style={{ flexShrink: 0 }} onClick={() => store.setUiFlag({ feedPopout: 'docked' })} title={lang === 'fr' ? 'Réancrer le panneau Prises' : 'Dock Feed'}>↙ {lang === 'fr' ? 'Réancrer' : 'Dock'}</button>
          ) : (
            <>
              <span
                className="btn sm ghost pane-chrome-icon"
                data-pane-drag="feed"
                draggable
                aria-label={lang === 'fr' ? 'Déplacer le panneau Prises' : 'Drag feed pane'}
                title={lang === 'fr' ? 'Glisser-déposer sur Vidéo ou Timeline pour échanger les emplacements' : 'Drag and drop onto Video or Timeline to swap panes'}
                style={{ cursor: 'grab', userSelect: 'none', flexShrink: 0 }}
                onDragStart={e => { e.dataTransfer.setData('text/ticktakt-pane', 'feed'); e.dataTransfer.effectAllowed = 'move'; }}
              >⋮⋮</span>
              <button type="button" className="btn sm ghost pane-chrome-icon" id="btn-float-feed" style={{ flexShrink: 0 }} aria-label="Float feed" onClick={() => store.setUiFlag({ feedPopout: 'floating' })} title={lang === 'fr' ? 'Détacher en fenêtre flottante' : 'Float Feed in popup'}>▣</button>
              <button type="button" className="btn sm ghost pane-chrome-icon" id="btn-detach-feed" style={{ flexShrink: 0 }} aria-label="Detach feed" onClick={() => store.setUiFlag({ feedPopout: 'window' })} title={lang === 'fr' ? 'Ouvrir dans une 2e fenêtre' : 'Open Feed in 2nd window'}>🗗</button>
            </>
          )
        ) : null}
      </div>
      <div style={{ padding: 12, flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10, overflow: 'auto' }}>
        {ui.selectedObsIds.length > 1 ? (
          ui.obsPopupOpen ? (
            <div className="card col" style={{ boxShadow: 'none', padding: 8, gap: 6 }}>
              <p className="muted small">{lang === 'fr' ? `Édition de ${obsCount} prises dans la fenêtre flottante.` : `Editing ${obsCount} observations in the floating pop-up window.`}</p>
              <button type="button" className="btn sm" id="btn-dock-obs-inspector" onClick={handleDockInspector}>↙ {lang === 'fr' ? 'Réancrer ici' : 'Dock inspector here'}</button>
            </div>
          ) : (
            <div className="card" style={{ boxShadow: 'none', padding: 10 }}>
              <BatchObservationInspector />
            </div>
          )
        ) : null}

        {hasFeedFilter ? (
          <div className="row wrap" id="lap-feed-filter-banner" style={{ gap: 6, padding: '5px 8px', borderRadius: 6, background: 'var(--panel-2)', border: '1px solid var(--border)', alignItems: 'center' }}>
            <span className="small muted">
              {lang === 'fr' ? 'Filtre actif' : 'Active filter'}: {sessionObs.length}/{allSessionObs.length} {lang === 'fr' ? 'prises' : 'takes'}
            </span>
            <span className="spacer" />
            <button type="button" className="btn sm ghost" id="btn-lap-feed-clear-filter" onClick={() => store.clearDisplayFilters()}>
              {lang === 'fr' ? 'Tout afficher' : 'Show all'}
            </button>
          </div>
        ) : null}

        <div className="col" style={{ gap: 8 }} id="live-laps-feed">
          {sessionObs.length === 0 ? (
            <div className="col" style={{ gap: 8, padding: 8 }}>
              <p className="muted small">
                {lang === 'fr' ? (
                  <>Aucune prise enregistrée dans <b>{activeSource?.name ?? 'cette source'}</b>. Appuyez sur <b>▶ Démarrer</b>, <b>Entrée</b> ou cliquez une piste.</>
                ) : (
                  <>No observations recorded in <b>{activeSource?.name ?? 'this source'}</b> yet. Press <b>▶ Start</b>, <b>Enter</b>, or click a timeline lane.</>
                )}
              </p>
              <p className="small faint">
                {lang === 'fr' ? (
                  <>Sélectionnez une barre dans la timeline ou cliquez <b>▾ {tr(lang, 'p1.feed.details')}</b> sur une prise pour ajuster les temps, scinder ou lier.</>
                ) : (
                  <>Select a bar in the timeline or click <b>▾ {tr(lang, 'p1.feed.details')}</b> on a lap card to edit timestamps, Split, Operator, Station, or Masked.</>
                )}
              </p>
            </div>
          ) : sessionObs.map(o => {
            const isSel = o.id === ui.selectedObsId || ui.selectedObsIds.includes(o.id);
            const isExpanded = expandedId === o.id && ui.selectedObsIds.length <= 1;
            const opLrt = opLrtByOpId.get(o.operationId);
            const obsDelta = opLrt !== undefined ? Math.max(0, (o.endSec - o.startSec) - opLrt * Math.max(1, o.batchSize)) : undefined;
            return (
              <LapCard
                key={o.id}
                o={o}
                op={opById.get(o.operationId)}
                opr={oprById.get(o.operatorId)}
                st={o.stationId ? stById.get(o.stationId) : undefined}
                loc={o.locationId ? locById.get(o.locationId) : undefined}
                operations={sortedOperations}
                operators={project.operators}
                stations={project.stations}
                locations={project.locations}
                machineOps={machineOps}
                mudaTags={project.mudaTags}
                declaredPresets={declaredPresets}
                deltaSec={obsDelta}
                openPickerSignal={mudaPickerTrigger.obsId === o.id ? mudaPickerTrigger.seq : 0}
                isSel={isSel}
                isExpanded={isExpanded}
                obsPopupOpen={ui.obsPopupOpen}
                lang={lang}
                onToggleDetails={handleToggleDetails}
                onSeekStart={handleSeekStart}
                onToggleExclude={handleToggleExclude}
                onRemove={handleRemove}
                onAddMudaEntry={handleAddMudaEntry}
                onUpdateMudaEntry={handleUpdateMudaEntry}
                onRemoveMudaEntry={handleRemoveMudaEntry}
                onAddCustomMudaType={handleAddCustomMudaType}
                onEditObs={handleEditObs}
                onSetCycleQuality={handleSetCycleQuality}
                onDockInspector={handleDockInspector}
              />
            );
          })}
        </div>
      </div>
    </div>
  );

  if (isFloating) {
    return createPortal(
      <FloatingPopup
        id="feed-float-popup"
        className="floating-popup-flush"
        title={`📋 ${tr(lang, 'p1.feed.header')} (${sessionObs.length})`}
        onClose={() => store.setUiFlag({ feedPopout: 'docked' })}
        defaultPos={{ x: 960, y: 120 }}
        defaultSize={{ w: 400, h: 540 }}
        minSize={{ w: 300, h: 320 }}
      >
        {panelContent}
      </FloatingPopup>,
      document.body,
    );
  }
  if (isWindow) {
    return popoutHost ? createPortal(panelContent, popoutHost) : null;
  }
  return panelContent;
}

export function ObservationInspector({ embedded = false }: { embedded?: boolean }) {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'fr';
  const m = useMedia();
  const [customMudaName, setCustomMudaName] = useState('');
  const [customMudaNote, setCustomMudaNote] = useState('');
  const [customMudaDur, setCustomMudaDur] = useState('');
  const trackRef = useRef<HTMLDivElement>(null);
  const miniDrag = useRef<{
    mode: 'start' | 'end' | 'move' | 'playhead';
    x0: number;
    width: number;
    span: number;
    s0: number;
    e0: number;
    p0: number;
  } | null>(null);

  const o = project.observations.find(x => x.id === ui.selectedObsId);
  if (!o) {
    const n = project.observations.filter(x => x.videoId === ui.activeVideoId).length;
    return (
      <div className="col">
        <p className="muted">{lang === 'fr' ? 'Sélectionnez une barre dans la timeline pour l’éditer (Ctrl/Maj+Clic ou lasso pour multi-sélection).' : 'Select a bar in the timeline to edit it in the pop-up inspector (Ctrl/Shift+Click or drag a lasso box to multi-select & drag across tracks).'}</p>
        <p className="small faint">{n} observation(s) {lang === 'fr' ? 'sur cette vidéo' : 'on this video'} · {project.observations.length} {lang === 'fr' ? 'dans l’étude.' : 'in the study.'}</p>
        <h4>{lang === 'fr' ? 'Raccourcis clavier' : 'Keyboard shortcuts'}</h4>
        <table className="t small"><tbody>
          {shortcutRows(lang).map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td>{v}</td></tr>)}
        </tbody></table>
      </div>
    );
  }

  const op = project.operations.find(x => x.id === o.operationId);
  const dur = Math.max(0.05, o.endSec - o.startSec);
  const machineOps = project.operations.filter(x => x.category === 'MACHINE' && x.id !== o.operationId);
  const peers = project.observations
    .filter(x => x.operationId === o.operationId && x.id !== o.id && (!o.segmentGroupId || x.segmentGroupId !== o.segmentGroupId))
    .sort((a, b) => a.startSec - b.startSec);

  const submitCustomMuda = () => {
    if (!customMudaName.trim()) return;
    const d = customMudaDur.trim() ? Number(customMudaDur) : undefined;
    store.applyDeclaredMuda([o.id], { tagName: customMudaName.trim(), note: customMudaNote.trim(), durationSec: d });
    setCustomMudaName(''); setCustomMudaNote(''); setCustomMudaDur('');
  };

  const playhead = m.time;
  const minW = Math.max(0, Math.min(o.startSec, playhead) - 10);
  const maxW = Math.max(o.endSec, playhead) + 10;
  const span = Math.max(10, maxW - minW);
  const barLeft = ((o.startSec - minW) / span) * 100;
  const barWidth = Math.max(4, ((o.endSec - o.startSec) / span) * 100);
  const phLeft = Math.max(0, Math.min(100, ((playhead - minW) / span) * 100));
  const pillAlignPct = Math.max(22, Math.min(78, phLeft));

  const isBefore = playhead < o.startSec - 0.05;
  const isAfter = playhead > o.endSec + 0.05;
  const isInside = !isBefore && !isAfter;
  const leftPart = Math.max(0, playhead - o.startSec);
  const rightPart = Math.max(0, o.endSec - playhead);
  const splitPct = ((playhead - o.startSec) / Math.max(0.05, o.endSec - o.startSec)) * 100;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => `${(minW + span * f).toFixed(0)}s`);

  const startMiniDrag = (e: RPE, mode: 'start' | 'end' | 'move' | 'playhead') => {
    e.stopPropagation();
    e.preventDefault();
    const rect = trackRef.current?.getBoundingClientRect();
    try { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); } catch { /* synthetic pointer */ }
    miniDrag.current = {
      mode,
      x0: e.clientX,
      width: rect?.width || 300,
      span,
      s0: o.startSec,
      e0: o.endSec,
      p0: playhead,
    };
  };

  const onMiniPointerMove = (e: RPE) => {
    const d = miniDrag.current;
    if (!d) return;
    const dt = ((e.clientX - d.x0) / d.width) * d.span;
    if (d.mode === 'start') {
      store.editObs(o.id, { startSec: +Math.max(0, Math.min(d.e0 - 0.05, d.s0 + dt)).toFixed(2) });
    } else if (d.mode === 'end') {
      store.editObs(o.id, { endSec: +Math.max(d.s0 + 0.05, d.e0 + dt).toFixed(2) });
    } else if (d.mode === 'move') {
      store.moveObs(o.id, +Math.max(0, d.s0 + dt).toFixed(2));
    } else if (d.mode === 'playhead') {
      store.media.seek(Math.max(0, +(d.p0 + dt).toFixed(2)));
    }
  };

  const onMiniPointerUp = () => {
    miniDrag.current = null;
  };

  const knobBadgeStyle = phLeft < 14 ? { left: 0 } : phLeft > 86 ? { right: 0 } : { left: '50%', transform: 'translateX(-50%)' };
  const pillJustify = phLeft < 34 ? 'flex-start' : phLeft > 66 ? 'flex-end' : 'center';

  return (
    <div className="col" id="obs-inspector">
      {!embedded ? (
        <div className="row wrap">
          <h3 className="grow">{op?.name ?? 'Operation'}</h3>
          <span className="mono">{dur.toFixed(2)} s</span>
          <button type="button" className="btn sm" onClick={() => store.media.seek(o.startSec)} title="Go to start">▶ Start</button>
        </div>
      ) : null}

      {/* 1. Mix M2 + M3 Time & Playhead Card */}
      <div className="obs-time-card" id="obs-time-card">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, alignItems: 'end' }}>
          <label className="field">{lang === 'fr' ? 'Début (s)' : 'Start (s)'}<NumField id="obs-start" value={+o.startSec.toFixed(2)} min={0} width={88} onChange={v => { if (v >= o.endSec) store.moveObs(o.id, v); else store.editObs(o.id, { startSec: v }); }} /></label>
          <label className="field">{lang === 'fr' ? 'Durée (s)' : 'Dur. (s)'}<NumField id="obs-dur" value={+dur.toFixed(2)} min={0.05} width={88} onChange={v => store.editObs(o.id, { endSec: +(o.startSec + Math.max(0.05, v)).toFixed(3) })} /></label>
          <label className="field">{lang === 'fr' ? 'Cycle n°' : 'Cycle #'}<NumField id="obs-cycle" int min={1} width={88} value={(o.cycleIndex ?? 0) + 1} onChange={v => store.editObs(o.id, { cycleIndex: Math.max(0, v - 1) })} /></label>
          <label className="field">{lang === 'fr' ? 'Fin (s)' : 'End (s)'}<NumField id="obs-end" value={+o.endSec.toFixed(2)} min={0} width={88} onChange={v => store.editObs(o.id, { endSec: Math.max(v, o.startSec + 0.05) })} /></label>
        </div>
        <div className="obs-link-row" id="obs-segment-link">
          <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
            <Icon name="link" size={12} /> {lang === 'fr' ? 'Lier' : 'Link'}
          </span>
          {o.segmentGroupId ? (() => {
            const group = project.observations.filter(x => x.operationId === o.operationId && x.segmentGroupId === o.segmentGroupId);
            const total = group.reduce((s, x) => s + Math.max(0, x.endSec - x.startSec), 0);
            return (
              <>
                <span className="badge good">{group.length} · {total.toFixed(1)}s</span>
                <button type="button" className="btn sm ghost" id="btn-unlink-seg" onClick={() => store.unlinkObservationSegment(o.id)}>
                  {lang === 'fr' ? 'Délier' : 'Unlink'}
                </button>
              </>
            );
          })() : null}
          {peers.length > 0 ? (
            <select id="sel-link-segment" className="grow" style={{ minWidth: 0 }} aria-label="Link segment" value="" onChange={e => { if (e.target.value) store.linkObservationSegments(o.id, e.target.value); }}>
              <option value="">{lang === 'fr' ? (o.segmentGroupId ? '+ Lier un autre…' : 'Lier avec…') : (o.segmentGroupId ? '+ Link another…' : 'Link with…')}</option>
              {peers.map(x => <option key={x.id} value={x.id}>{timecode(x.startSec)} → {timecode(x.endSec)} ({(x.endSec - x.startSec).toFixed(1)} s){x.cycleIndex !== undefined ? ` · #${x.cycleIndex + 1}` : ''}</option>)}
            </select>
          ) : !o.segmentGroupId ? (
            <span className="small faint">{lang === 'fr' ? '1 seule prise sur cette op.' : 'Only 1 take on this op.'}</span>
          ) : null}
        </div>

        <div style={{ paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <div
            ref={trackRef}
            id="obs-mini-track"
            className="obs-mini-track"
            onPointerMove={onMiniPointerMove}
            onPointerUp={onMiniPointerUp}
            onPointerCancel={onMiniPointerUp}
          >
            <div
              className="obs-mini-bar"
              style={{ left: `${barLeft.toFixed(2)}%`, width: `${barWidth.toFixed(2)}%` }}
              onPointerDown={e => startMiniDrag(e, 'move')}
            >
              <span className="obs-mini-handle l" title="Glisser pour ajuster Start" onPointerDown={e => startMiniDrag(e, 'start')} />
              {isInside ? (
                <>
                  <span className="obs-mini-half-l" style={{ width: `${splitPct.toFixed(2)}%` }}>{leftPart.toFixed(1)}s</span>
                  <span className="obs-mini-half-r" style={{ width: `${(100 - splitPct).toFixed(2)}%` }}>{rightPart.toFixed(1)}s</span>
                </>
              ) : (
                <span style={{ pointerEvents: 'none', padding: '0 8px' }}>{dur.toFixed(1)}s</span>
              )}
              <span className="obs-mini-handle r" title="Glisser pour ajuster End" onPointerDown={e => startMiniDrag(e, 'end')} />
            </div>
            <div
              className="obs-mini-playhead"
              style={{ left: `${phLeft.toFixed(2)}%` }}
              title="Glisser le curseur de lecture"
              onPointerDown={e => startMiniDrag(e, 'playhead')}
            >
              <span className="obs-mini-playhead-line" />
              <span className="obs-mini-knob-badge" style={knobBadgeStyle}>{playhead.toFixed(1)}s</span>
            </div>
          </div>
          <div className="obs-mini-ruler">
            {ticks.map((t, i) => <span key={i}>{t}</span>)}
          </div>
        </div>

        <div className="obs-mini-pill-wrap" style={{ justifyContent: 'space-between' }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: pillJustify }}>
            <div className="obs-mini-pill">
              {isInside ? (
                <>
                  <button type="button" id="btn-obs-split" className="btn sm primary" style={{ borderRadius: 999 }} data-tip="Split at playhead (Alt+X)" onClick={() => store.splitObs(o.id, playhead)}>
                    {lang === 'fr' ? 'Scinder' : 'Split'} ({leftPart.toFixed(1)}s | {rightPart.toFixed(1)}s)
                  </button>
                  <button type="button" className="btn sm ghost" style={{ borderRadius: 999 }} data-tip="Set start at playhead" onClick={() => store.editObs(o.id, { startSec: Math.min(playhead, o.endSec - 0.05) })}>
                    {lang === 'fr' ? 'Début' : 'Start'}
                  </button>
                  <button type="button" className="btn sm ghost" style={{ borderRadius: 999 }} data-tip="Set end at playhead" onClick={() => store.editObs(o.id, { endSec: Math.max(playhead, o.startSec + 0.05) })}>
                    {lang === 'fr' ? 'Fin' : 'End'}
                  </button>
                </>
              ) : isBefore ? (
                <>
                  <button type="button" className="btn sm primary" style={{ borderRadius: 999 }} data-tip="Set start at playhead" onClick={() => store.editObs(o.id, { startSec: Math.min(playhead, o.endSec - 0.05) })}>
                    {lang === 'fr' ? 'Étendre début' : 'Extend start'} (−{(o.startSec - playhead).toFixed(1)}s)
                  </button>
                  <button type="button" className="btn sm ghost" style={{ borderRadius: 999 }} data-tip="Move entire observation to playhead (keeps duration)" onClick={() => store.moveObs(o.id, playhead)}>
                    {lang === 'fr' ? 'Déplacer ici' : 'Move here'}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn sm primary" style={{ borderRadius: 999 }} data-tip="Set end at playhead" onClick={() => store.editObs(o.id, { endSec: Math.max(playhead, o.startSec + 0.05) })}>
                    {lang === 'fr' ? 'Étendre fin' : 'Extend end'} (+{(playhead - o.endSec).toFixed(1)}s)
                  </button>
                  <button type="button" className="btn sm ghost" style={{ borderRadius: 999 }} data-tip="Move entire observation to playhead (keeps duration)" onClick={() => store.moveObs(o.id, playhead)}>
                    {lang === 'fr' ? 'Déplacer ici' : 'Move here'}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="row" style={{ gap: 2, flexShrink: 0 }}>
            <button type="button" className="btn sm mono" title="Shift observation 1s earlier" onClick={() => store.moveObs(o.id, Math.max(0, o.startSec - 1))}>−1s</button>
            <button type="button" className="btn sm mono" title="Shift observation 1s later" onClick={() => store.moveObs(o.id, o.startSec + 1)}>+1s</button>
          </div>
        </div>
      </div>

      {!embedded ? (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 4 }}>
            <label className="field">Operation
              <select id="obs-operation" value={o.operationId} onChange={e => store.editObs(o.id, { operationId: e.target.value })}>
                {sortedOps(project).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="field">Station
              <select id="obs-station" value={o.stationId ?? ''} onChange={e => store.editObs(o.id, { stationId: e.target.value || undefined })}>
                <option value="">— none —</option>
                {project.stations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="field">Operator
              <select id="obs-operator" value={o.operatorId} onChange={e => store.editObs(o.id, { operatorId: e.target.value })}>
                {project.operators.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label className="field">Location
              <select id="obs-location" value={o.locationId ?? ''} onChange={e => store.editObs(o.id, { locationId: e.target.value || undefined })}>
                <option value="">— none —</option>
                {project.locations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(78px, 1fr) 52px auto auto', gap: 6, alignItems: 'end' }}>
            <label className="field">Mode
              <select id="obs-batchmode" style={{ width: '100%' }} value={o.batchMode} onChange={e => store.editObs(o.id, { batchMode: e.target.value as BatchMode, batchSize: e.target.value === 'one_piece' ? 1 : o.batchSize })}>
                <option value="one_piece">One piece</option><option value="batch">Batch</option><option value="periodic">Periodic</option>
              </select>
            </label>
            <label className="field">Batch<NumField id="obs-batchsize" int min={1} width={50} value={o.batchSize} onChange={v => store.editObs(o.id, { batchSize: v })} /></label>
            <span className="small muted" style={{ paddingBottom: 5, whiteSpace: 'nowrap' }}>{(dur / Math.max(1, o.batchSize)).toFixed(2)} s/pc</span>
            <div style={{ paddingBottom: 3 }}>
              <Check id="chk-obs-masked-once" checked={!!(o.maskedOnce || o.maskedByMachineOpId)}
                onChange={b => store.editObs(o.id, { maskedOnce: b || undefined, maskedByMachineOpId: b ? (o.maskedByMachineOpId ?? machineOps[0]?.id) : undefined })}
                label="Masked" />
            </div>
            <label className="field">Quality
              <select
                id="obs-quality"
                aria-label="Part quality"
                className={o.qualityStatus === 'scrap' ? 'quality-scrap' : o.qualityStatus === 'rework' ? 'quality-rework' : undefined}
                value={o.qualityStatus ?? 'ok'}
                onChange={e => {
                  const v = e.target.value as 'ok' | 'rework' | 'scrap';
                  store.editObs(o.id, { qualityStatus: v === 'ok' ? undefined : v });
                }}
              >
                <option value="ok">OK</option>
                <option value="rework">↺ Rework</option>
                <option value="scrap">{lang === 'fr' ? '✕ Rebut' : '✕ Scrap'}</option>
              </select>
            </label>
          </div>
          {(o.maskedOnce || o.maskedByMachineOpId) && machineOps.length ? (
            <select aria-label="Masked machine operation" style={{ maxWidth: 180 }} value={o.maskedByMachineOpId ?? ''} onChange={e => store.editObs(o.id, { maskedOnce: true, maskedByMachineOpId: e.target.value || undefined })}>
              <option value="">Any machine</option>
              {machineOps.map(mp => <option key={mp.id} value={mp.id}>{mp.name}</option>)}
            </select>
          ) : null}

          <h4>Muda / optimization</h4>
          <MudaEntryEditor
            o={o}
            mudaTags={project.mudaTags}
            declaredPresets={getDeclaredMudaPresets(project)}
            expanded
            inlineActive
            lang={lang}
            onAddEntry={(oid, entry) => store.addObsMudaEntry(oid, entry)}
            onUpdateEntry={(oid, eid, patch) => store.updateObsMudaEntry(oid, eid, patch)}
            onRemoveEntry={(oid, eid) => store.removeObsMudaEntry(oid, eid)}
            onAddCustomType={name => store.addCustomMudaType(name)}
          />
          <label className="field">Kaizen note<textarea id="obs-note" rows={2} value={o.kaizenNote} onChange={e => store.editObs(o.id, { kaizenNote: e.target.value })} placeholder="Observed problem / improvement idea" /></label>
          <div className="row">
            <Check checked={o.excluded} onChange={b => store.editObs(o.id, { excluded: b })} label="Exclude from statistics" />
            <span className="spacer" />
            <button className="btn sm danger" id="btn-delete-obs" onClick={() => store.removeObs(o.id)}><Icon name="trash" size={13} /> Delete</button>
          </div>
          <p className="small faint">{timecode(o.startSec)} → {timecode(o.endSec)} · cycle #{(o.cycleIndex ?? 0) + 1}</p>
        </>
      ) : null}
    </div>
  );
}

export function BatchObservationInspector() {
  const { project, ui, store } = useStudy();
  const [customMudaName, setCustomMudaName] = useState('');
  const [customMudaNote, setCustomMudaNote] = useState('');
  const ids = ui.selectedObsIds;
  const selected = project.observations.filter(x => ids.includes(x.id));
  const totalDur = selected.reduce((s, o) => s + Math.max(0, o.endSec - o.startSec), 0);
  const allMasked = selected.length > 0 && selected.every(o => !!o.maskedOnce);

  if (!selected.length) return null;
  return (
    <div className="col" id="batch-obs-inspector">
      <div className="row">
        <h3 className="grow">Batch edit · {selected.length} observations</h3>
        <span className="mono">{totalDur.toFixed(2)} s total</span>
      </div>
      <div className="row wrap">
        <button type="button" className="btn sm" onClick={() => store.batchShiftObs(ids, -1)}>← Shift -1s</button>
        <button type="button" className="btn sm" onClick={() => store.batchShiftObs(ids, 1)}>Shift +1s →</button>
      </div>
      <label className="field">Reassign all to Operation
        <select id="batch-obs-operation" value="" onChange={e => { if (e.target.value) store.batchEditObs(ids, { operationId: e.target.value }); }}>
          <option value="">— keep per observation —</option>
          {sortedOps(project).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <label className="field">Reassign all to Operator
        <select id="batch-obs-operator" value="" onChange={e => { if (e.target.value) store.batchEditObs(ids, { operatorId: e.target.value }); }}>
          <option value="">— keep per observation —</option>
          {project.operators.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <label className="field">Reassign all to Station
        <select id="batch-obs-station" value="" onChange={e => { if (e.target.value === '__none') store.batchEditObs(ids, { stationId: undefined }); else if (e.target.value) store.batchEditObs(ids, { stationId: e.target.value }); }}>
          <option value="">— keep per observation —</option>
          <option value="__none">Off-station / none</option>
          {project.stations.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      <Check checked={allMasked} onChange={b => store.batchEditObs(ids, { maskedOnce: b || undefined })} label="⚙ Mark all as masked behind machine (this time)" />
      <h4>Apply Muda tag to all {selected.length}</h4>
      <div className="row wrap" id="batch-obs-muda">
        {project.mudaTags.map(t => (
          <button key={t.id} type="button" className="chip" onClick={() => store.applyDeclaredMuda(ids, { mudaTagId: t.id })}>
            <span className="dot" style={{ background: t.color }} />+ {t.name}
          </button>
        ))}
      </div>
      <DeclaredMudaPicker
        project={project}
        targetObs={selected}
        onToggle={pr => store.toggleDeclaredMudaNote(ids, pr)}
        label={`♻ Mudas & notes déclarés (lier / délier sur ${selected.length} prises) :`}
      />
      <div className="row wrap" style={{ gap: 4 }}>
        <input type="text" placeholder="+ Custom Muda tag…" style={{ flex: 1, minWidth: 110 }} value={customMudaName} onChange={e => setCustomMudaName(e.target.value)} />
        <input type="text" placeholder="Cause note" style={{ flex: 1, minWidth: 90 }} value={customMudaNote} onChange={e => setCustomMudaNote(e.target.value)} />
        <button type="button" className="btn sm" onClick={() => {
          if (!customMudaName.trim()) return;
          store.applyDeclaredMuda(ids, { tagName: customMudaName.trim(), note: customMudaNote.trim() });
          setCustomMudaName(''); setCustomMudaNote('');
        }}>＋ Apply all</button>
      </div>
      <div className="row" style={{ marginTop: 6 }}>
        <button type="button" className="btn sm" onClick={() => store.setUiFlag({ obsPopupOpen: false, selectedObsIds: [], selectedObsId: undefined })}>Clear selection</button>
        <span className="spacer" />
        <button type="button" className="btn sm danger" id="btn-batch-delete-obs" onClick={() => store.batchDeleteObs(ids)}><Icon name="trash" size={13} /> Delete {selected.length}</button>
      </div>
    </div>
  );
}

export function OperationAdvancedFields({ op, hideBatchSize = false }: { op: Operation; hideBatchSize?: boolean }) {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const fr = lang === 'fr';
  const [showErgo, setShowErgo] = useState(false);
  const up = (patch: Partial<Operation>) => store.commit(p => updateOperation(p, op.id, patch), `op:${op.id}:${Object.keys(patch).join()}`);
  const f = op.frequencyConfig ?? defaultFrequency();
  const upF = (patch: Partial<typeof f>) => up({ frequencyConfig: { ...f, ...patch } });
  const most = parseBasicMost(op.mostCode ?? '');
  const reba = computeReba(op.ergo);
  const rula = computeRula(op.ergo);
  const upErgo = (patch: Partial<ErgoAssessment>) => up({ ergo: { ...(op.ergo ?? defaultErgoAssessment()), ...patch } });
  const kind = getOperationKind(op);
  const cyclicPreds = useMemo(
    () => sortedOps(project).filter(x => x.scope === 'cyclic' && x.id !== op.id),
    [project, op.id],
  );

  return (
    <div className="col" style={{ gap: 8 }}>
      <div className="row wrap">
        {!hideBatchSize ? (
          <NumField label={fr ? 'Taille lot (défaut)' : 'Default batch (Size)'} int min={1} value={op.defaultBatchSize} onChange={v => up({ defaultBatchSize: v })} />
        ) : null}
        <label className="field">{fr ? 'LRT manuel (s)' : 'Manual LRT (s)'}
          <input type="number" min={0} step="0.1" value={op.manualLrtOverrideSec ?? ''} placeholder="auto"
            onChange={e => up({ manualLrtOverrideSec: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })} />
        </label>
      </div>
      {op.category !== 'MACHINE' ? (
        <div className="row wrap">
          <label className="field">{fr ? 'Allure % (forçage)' : 'Rating % (override)'}
            <input type="number" min={50} max={200} style={{ width: 90 }} value={op.ratingPctOverride ?? ''} placeholder={`${project.methodology?.performanceRatingPct ?? 100}%`}
              onChange={e => up({ ratingPctOverride: e.target.value === '' ? undefined : Math.min(200, Math.max(50, Number(e.target.value) || 100)) })} />
          </label>
          <label className="field">{fr ? 'Majoration PFD %' : 'PFD % (override)'}
            <input type="number" min={0} max={100} style={{ width: 90 }} value={op.pfdPctOverride ?? ''} placeholder={`${project.methodology?.pfdAllowancePct ?? 0}%`}
              onChange={e => up({ pfdPctOverride: e.target.value === '' ? undefined : Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
          </label>
          {op.scope === 'cyclic' ? (
            <Check checked={!!op.fixedStation} onChange={b => up({ fixedStation: b || undefined })} label={fr ? 'Monument fixe (RPW)' : 'Fixed monument (RPW)'} />
          ) : null}
        </div>
      ) : op.scope === 'cyclic' ? (
        <Check checked={!!op.fixedStation} onChange={b => up({ fixedStation: b || undefined })} label={fr ? 'Monument fixe (RPW)' : 'Fixed monument (RPW)'} />
      ) : null}
      <div className="col" style={{ background: 'var(--panel-2)', padding: 6, borderRadius: 6, gap: 4 }}>
        <div className="row wrap">
          <label className="field grow">{fr ? 'Séquence Basic MOST (PMTS)' : 'Basic MOST sequence (PMTS)'}
            <input type="text" className="mono" value={op.mostCode ?? ''} placeholder={fr ? 'ex. A1 B0 G1 A1 B0 P3 A0' : 'e.g. A1 B0 G1 A1 B0 P3 A0'} onChange={e => up({ mostCode: e.target.value || undefined })} />
          </label>
          {most.valid ? (
            <button type="button" className="btn sm" style={{ alignSelf: 'flex-end' }}
              onClick={() => up({ manualLrtOverrideSec: +most.sec.toFixed(2) })}>
              {fr ? `Appliquer ${most.tmu} TMU (${most.sec.toFixed(2)} s)` : `Apply ${most.tmu} TMU (${most.sec.toFixed(2)} s)`}
            </button>
          ) : null}
        </div>
      </div>
      {op.scope === 'cyclic' && project.operations.some(x => x.id !== op.id && x.category === 'MACHINE') ? (() => {
        const ratioPct = op.maskedFrequencyRatio !== undefined ? Math.round(op.maskedFrequencyRatio * 100) : (op.maskedEveryK && op.maskedEveryK > 1 ? Math.round(100 / op.maskedEveryK) : 100);
        const maskIds = getOpMaskMachineIds(op);
        const availMachines = project.operations.filter(x => x.id !== op.id && x.scope === 'cyclic' && x.category === 'MACHINE' && !wouldCreateMachineMaskCycle(project.operations, op.id, x.id));
        const setMaskIds = (next: string[]) => up({
          maskedByMachineOpId: next[0],
          maskedByMachineOpIds: next.length > 1 ? next : undefined,
        });
        return (
          <div className="col" style={{ background: 'var(--panel-2)', padding: 8, borderRadius: 6, gap: 6 }}>
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="small">{op.category === 'MACHINE' ? (fr ? 'Parallèle pendant machine (//)' : 'Parallel during machine (//)') : (fr ? 'Masqué pendant machine' : 'Masked during machine op')}</span>
              <MachineMaskPicker
                opId={op.id}
                opName={op.name}
                isMachineOp={op.category === 'MACHINE'}
                lang={lang}
                selectedIds={maskIds}
                ratioPct={ratioPct}
                triggerAttr={{ 'data-op-masked': op.id }}
                options={availMachines.map(m => {
                  const st = m.defaultStationId ? project.stations.find(s => s.id === m.defaultStationId) : undefined;
                  return {
                    id: m.id,
                    code: m.code,
                    name: m.name,
                    stationLabel: st ? (st.code || st.name) : undefined,
                    stationColor: st?.color,
                    durationSec: m.manualLrtOverrideSec,
                  };
                })}
                onChangeIds={setMaskIds}
              />
            </div>
            {maskIds.length > 0 ? (
              <div className="row wrap">
                <label className="field">{fr ? 'Fréquence de masquage' : 'Masking frequency'}
                  <select aria-label={fr ? 'Préréglage fréquence de masquage' : 'Masking frequency preset'}
                    value={op.maskedEveryK && op.maskedEveryK > 1 ? `k:${op.maskedEveryK}` : (op.maskedFrequencyRatio === undefined || op.maskedFrequencyRatio >= 0.999 ? '1' : 'pct')}
                    onChange={e => {
                      const v = e.target.value;
                      if (v === '1') up({ maskedEveryK: 1, maskedFrequencyRatio: 1 });
                      else if (v.startsWith('k:')) {
                        const k = Number(v.slice(2)) || 2;
                        up({ maskedEveryK: k, maskedFrequencyRatio: +(1 / k).toFixed(4) });
                      }
                    }}>
                    <option value="1">{fr ? 'Chaque cycle (100%)' : 'Every cycle (100%)'}</option>
                    <option value="k:2">{fr ? '1 cycle sur 2 (50%)' : '1 in 2 cycles (50%)'}</option>
                    <option value="k:3">{fr ? '1 cycle sur 3 (33%)' : '1 in 3 cycles (33%)'}</option>
                    <option value="k:4">{fr ? '1 cycle sur 4 (25%)' : '1 in 4 cycles (25%)'}</option>
                    <option value="k:5">{fr ? '1 cycle sur 5 (20%)' : '1 in 5 cycles (20%)'}</option>
                    <option value="k:10">{fr ? '1 cycle sur 10 (10%)' : '1 in 10 cycles (10%)'}</option>
                    <option value="pct">{fr ? '% personnalisé' : 'Custom %'}</option>
                  </select>
                </label>
                <label className="field">{fr ? '1 cycle sur K' : '1 in K cycles'}
                  <input type="number" id="op-masked-every-k" min={1} max={100} style={{ width: 64 }}
                    value={op.maskedEveryK ?? ''} placeholder="1"
                    onChange={e => {
                      const k = Math.max(1, Math.round(Number(e.target.value) || 1));
                      up({ maskedEveryK: e.target.value === '' ? undefined : k, maskedFrequencyRatio: e.target.value === '' ? undefined : +(1 / k).toFixed(4) });
                    }} />
                </label>
                <label className="field">{fr ? 'Masqué (%)' : 'Masked (%)'}
                  <input type="number" id="op-masked-pct" min={0} max={100} style={{ width: 64 }}
                    value={ratioPct}
                    onChange={e => {
                      const pct = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                      up({ maskedEveryK: undefined, maskedFrequencyRatio: +(pct / 100).toFixed(4) });
                    }} />
                </label>
              </div>
            ) : null}
          </div>
        );
      })() : null}
      {op.scope === 'cyclic' ? (
        <div className="col" style={{ gap: 4 }}>
          <span className="small muted">{fr ? 'Prédécesseurs PERT (doivent finir avant)' : 'PERT Predecessors (must finish before this op)'}</span>
          <div className="row wrap" style={{ gap: 4 }}>
            {cyclicPreds.map(pred => {
              const on = (op.predecessorIds ?? []).includes(pred.id);
              const blocked = !on && wouldCreateCycle(project.operations, pred.id, op.id);
              const baseLabel = `${pred.code ? `${pred.code} — ` : ''}${pred.name}`;
              const tip = blocked
                ? `Boucle circulaire bloquée · ${baseLabel}`
                : `${baseLabel}${pred.kaizenNote.trim() ? ` · ${pred.kaizenNote.trim()}` : ''}`;
              return (
                <button key={pred.id} type="button" disabled={blocked} className={`chip ${on ? 'on' : ''}`}
                  data-tip={tip}
                  style={{ fontSize: 11, padding: '2px 6px', opacity: blocked ? 0.35 : 1 }}
                  onClick={() => {
                    const cur = op.predecessorIds ?? [];
                    if (!on && wouldCreateCycle(project.operations, pred.id, op.id)) return;
                    const next = on ? cur.filter(id => id !== pred.id) : [...cur, pred.id];
                    up({ predecessorIds: next.length ? next : undefined });
                  }}>
                  {pred.code || pred.name.slice(0, 14)}
                </button>
              );
            })}
          </div>
          <label className="field" style={{ marginTop: 6 }}>
            {fr ? 'Opération jumelle (homogénéité Welch)' : 'Same process / twin op (Welch homogeneity)'}
            <select
              value={op.sameProcessAsOpId ?? ''}
              onChange={e => up({ sameProcessAsOpId: e.target.value || undefined })}
            >
              <option value="">{fr ? '— Aucune —' : '— None —'}</option>
              {project.operations
                .filter(o => o.scope === 'cyclic' && o.id !== op.id)
                .map(o => {
                  const st = project.stations.find(s => s.id === o.defaultStationId);
                  return (
                    <option key={o.id} value={o.id}>
                      {o.code || o.id} · {st ? `${st.code} · ` : ''}{o.name}
                    </option>
                  );
                })}
            </select>
          </label>
        </div>
      ) : null}
      {op.scope === 'off_cycle' ? (
        <div className="col" style={{ background: 'var(--panel-2)', padding: 8, borderRadius: 6, gap: 6 }}>
          {kind !== 'smed' ? (
            <label className="field">{fr ? 'Fréquence' : 'Frequency'}<select value={f.mode === 'per_changeover' ? 'every_x_pieces' : f.mode} onChange={e => upF({ mode: e.target.value as FrequencyMode })}>
              <option value="every_x_pieces">{fr ? 'Toutes les X pièces' : 'Every X pieces'}</option><option value="per_time_interval">{fr ? 'Par intervalle de temps' : 'Per time interval'}</option></select></label>
          ) : null}
          <div className="row wrap">
            {f.mode !== 'per_time_interval' ? <NumField label={fr ? 'Toutes les X pièces' : 'Every X pieces'} min={1} value={f.piecesInterval} onChange={v => upF({ piecesInterval: v })} /> : <NumField label={fr ? 'Intervalle (s)' : 'Interval (s)'} min={1} value={f.timeIntervalSec} onChange={v => upF({ timeIntervalSec: v })} />}
            <label className="field">{fr ? 'Durée manuelle (s)' : 'Manual duration (s)'}<input type="number" min={0} value={f.manualDurationSec ?? ''} placeholder={fr ? 'depuis chrono' : 'from timer'} onChange={e => upF({ manualDurationSec: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })} /></label>
            <label className="field">{fr ? 'Poste d’origine trajet' : 'Trip origin station'}<select value={f.originStationId ?? ''} onChange={e => upF({ originStationId: e.target.value || undefined })}><option value="">auto</option>{project.stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          </div>
          {kind === 'smed' ? (
            <div className="row wrap">
              <label className="field">{fr ? 'Type SMED initial' : 'Baseline SMED type'}
                <select value={op.smedType ?? 'internal'} onChange={e => up({ smedType: e.target.value as 'internal' | 'external' })}>
                  <option value="internal">{fr ? 'Interne (IED · machine à l’arrêt)' : 'Internal (IED · stopped)'}</option>
                  <option value="external">{fr ? 'Externe (OED · machine en marche)' : 'External (OED · running)'}</option>
                </select>
              </label>
              <label className="field">{fr ? 'Équipage initial' : 'Baseline Crew'}
                <select value={op.smedCrewIndex ?? 1} onChange={e => up({ smedCrewIndex: Number(e.target.value) || 1 })}>
                  {[1, 2, 3, 4].map(c => <option key={c} value={c}>{fr ? `Équipe ${c}` : `Crew ${c}`}</option>)}
                </select>
              </label>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="row wrap">
        <button type="button" className="btn sm" onClick={() => setShowErgo(v => !v)}>
          <Icon name="ergo" size={13} /> {fr ? 'Ergonomie' : 'Ergonomics'} {reba.assessed ? `(REBA ${reba.finalScore} · RULA ${rula.finalScore})` : (fr ? '(Évaluer)' : '(Assess)')}
        </button>
        <button type="button" className="btn sm" onClick={async () => {
          const snap = await captureOperationSnapshot(project, ui.videoUrls, op, undefined, { maxWidth: 720, fallbackLabel: op.name, autoBlurFaces: true });
          if (snap) {
            up({ sop: { ...(op.sop ?? {}), snapshotDataUrl: snap.dataUrl, snapshotTimeSec: store.media.state.time, facesBlurred: snap.blurredCount > 0 } });
            store.toast(fr ? 'Image SOP enregistrée' : 'SOP snapshot saved');
          }
        }}><Icon name="camera" size={13} /> {fr ? 'Capturer image SOP' : 'Capture SOP Frame'}</button>
      </div>
      {showErgo ? (
        <div className="col" style={{ background: 'var(--panel-2)', padding: 8, borderRadius: 6, gap: 6 }}>
          <div className="row wrap">
            <span className="badge" style={{ background: reba.color, color: '#fff', borderColor: reba.color }}>REBA {reba.assessed ? reba.finalScore : '—'}</span>
            <span className="badge" style={{ background: rula.color, color: '#fff', borderColor: rula.color }}>RULA {rula.assessed ? rula.finalScore : '—'}</span>
            <span className="small muted grow">{reba.assessed ? reba.actionLabel : (fr ? 'Régler les scores posturaux ci-dessous' : 'Set posture scores below')}</span>
            {op.ergo ? <button type="button" className="btn sm ghost" onClick={() => up({ ergo: undefined })}>{fr ? 'Effacer' : 'Clear'}</button> : null}
          </div>
          <div className="row wrap">
            {([
              ['trunk', fr ? 'Tronc (1-5)' : 'Trunk (1-5)', 1, 5], ['neck', fr ? 'Cou (1-3)' : 'Neck (1-3)', 1, 3], ['legs', fr ? 'Jambes (1-4)' : 'Legs (1-4)', 1, 4], ['force', fr ? 'Charge/Effort (0-3)' : 'Load/Force (0-3)', 0, 3],
              ['upperArm', fr ? 'Bras (1-6)' : 'Upper Arm (1-6)', 1, 6], ['lowerArm', fr ? 'Avant-bras (1-2)' : 'Lower Arm (1-2)', 1, 2], ['wrist', fr ? 'Poignet (1-3)' : 'Wrist (1-3)', 1, 3],
              ['coupling', fr ? 'Prise (0-3)' : 'Coupling (0-3)', 0, 3], ['activity', fr ? 'Activité (0-3)' : 'Activity (0-3)', 0, 3],
            ] as const).map(([key, label, min, max]) => (
              <NumField key={key} label={label} int min={min} max={max} width={88}
                value={(op.ergo ?? defaultErgoAssessment())[key]}
                onChange={v => upErgo({ [key]: v })} />
            ))}
          </div>
        </div>
      ) : null}
      <label className="field">{fr ? 'Note Kaizen' : 'Kaizen note'}<textarea rows={2} value={op.kaizenNote} onChange={e => up({ kaizenNote: e.target.value })} /></label>
    </div>
  );
}

export function OperationEditor({ op }: { op: Operation }) {
  const { project, store } = useStudy();
  const up = (patch: Partial<Operation>) => store.commit(p => updateOperation(p, op.id, patch), `op:${op.id}:${Object.keys(patch).join()}`);
  const kind = getOperationKind(op);

  return (
    <div className="col" style={{ padding: 8, borderTop: '1px solid var(--border)' }}>
      <div className="row" style={{ gap: 6, alignItems: 'center' }}>
        <span className="badge mono">{op.code || '—'}</span>
        <label className="field grow">Name<input type="text" value={op.name} onChange={e => up({ name: e.target.value })} /></label>
      </div>
      <div className="row wrap">
        <label className="field">Type
          <select aria-label="Operation type" value={kind} onChange={e => store.commit(p => convertOperationKind(p, op.id, e.target.value as OperationKind), `op:${op.id}:kind`)}>
            <option value="cyclic">Cyclic (every piece)</option>
            <option value="off_cycle">Off-cycle (periodic)</option>
            <option value="smed">SMED (changeover)</option>
          </select>
        </label>
        {kind === 'smed' ? (
          <label className="field">SMED
            <select value={op.smedType ?? 'internal'} onChange={e => up({ smedType: e.target.value as 'internal' | 'external' })}>
              <option value="internal">Internal (IED)</option>
              <option value="external">External (OED)</option>
            </select>
          </label>
        ) : (
          <label className="field">Category<select value={op.category} onChange={e => up({ category: e.target.value as Category })}><option value="VA">VA</option><option value="NNVA">NNVA</option><option value="MUDA">Muda</option><option value="MACHINE">Machine</option></select></label>
        )}
      </div>
      <div className="row wrap">
        <label className="field">Default station<select value={op.defaultStationId ?? ''} onChange={e => up({ defaultStationId: e.target.value || undefined })}><option value="">—</option>{project.stations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="field">Default operator<select value={op.defaultOperatorId ?? ''} onChange={e => up({ defaultOperatorId: e.target.value || undefined })}><option value="">—</option>{project.operators.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="field">Default location<select value={op.defaultLocationId ?? ''} onChange={e => up({ defaultLocationId: e.target.value || undefined })}><option value="">—</option>{project.locations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </div>
      <div className="row wrap">
        <label className="field">Batch mode<select value={op.batchMode} onChange={e => up({ batchMode: e.target.value as BatchMode })}><option value="one_piece">One piece</option><option value="batch">Batch</option><option value="periodic">Periodic</option></select></label>
      </div>
      <OperationAdvancedFields op={op} />
      <div className="row"><span className="spacer" /><button className="btn sm danger" onClick={() => { if (confirm(`Delete "${op.name}" and its observations?`)) store.commit(p => deleteOperation(p, op.id)); }}>Delete operation</button></div>
    </div>
  );
}
