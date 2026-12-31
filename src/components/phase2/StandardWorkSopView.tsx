import { useMemo, useState, type ChangeEvent, type PointerEvent } from 'react';
import { useStudy } from '../../state/StudyContext';
import { useAnalysis, useFmt } from './shared';
import { Card, CAT_COLOR, Empty, Kpi, Seg, pageTitle } from '../common';
import { Icon } from '../Icons';
import { uid } from '../../data/defaults';
import { computeTakt } from '../../engine/capacity';
import { computeOpKaizen } from '../../engine/yamazumi';
import { computeSpaghetti } from '../../engine/spaghetti';
import { computeReba } from '../../engine/ergonomics';
import { primaryOperator, primaryStation } from '../../engine/statistics';
import { sortedOps, updateOperation } from '../../state/actions';
import { captureOperationSnapshot, readImageFileSnapshot } from '../../utils/videoSnapshot';
import { blurSnapshotDataUrl } from '../../utils/privacyBlur';
import { printReport } from '../../export/imageExport';
import type { Observation, Operation, OperationSopStep, SopAnnotation, StudyGovernance } from '../../types/domain';

const DEFAULT_GOVERNANCE: StudyGovernance = {
  status: 'draft',
  version: '1.0',
  author: '',
  reviewer: '',
  effectiveDate: '',
};

export function StandardWorkSopView() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const a = useAnalysis();
  const fmt = useFmt();
  const [docMode, setDocMode] = useState<'sop' | 'sws'>('sop');
  const [groupBy, setGroupBy] = useState<'station' | 'operator'>('station');
  const [filterId, setFilterId] = useState<string>('all');
  const [toolMode, setToolMode] = useState<{ opId: string; mode: 'blur' | 'callout' } | null>(null);
  const [blurDrag, setBlurDrag] = useState<{ opId: string; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [selectedTakeByOp, setSelectedTakeByOp] = useState<Record<string, string>>({});

  const sim = project.kaizen.active;
  const takt = computeTakt(project.takt);
  const spag = useMemo(() => computeSpaghetti(project, { route: 'astar', includeOffCycle: true, future: sim }, a), [project, sim, a]);

  const upSop = (opId: string, patch: Partial<OperationSopStep>) =>
    store.commit(p => updateOperation(p, opId, { sop: { ...(p.operations.find(x => x.id === opId)?.sop ?? {}), ...patch } }), `sop:${opId}:${Object.keys(patch).join()}`);

  const cyclicOps = useMemo(() => sortedOps(project).filter(o => o.scope === 'cyclic'), [project]);
  const filterOptions = groupBy === 'station'
    ? project.stations.map(s => ({ id: s.id, name: s.name }))
    : project.operators.map(o => ({ id: o.id, name: o.name }));

  const effectiveFilter = filterId !== 'all' && filterOptions.some(x => x.id === filterId) ? filterId : 'all';

  const steps = useMemo(() => {
    let cum = 0;
    return cyclicOps
      .filter(op => {
        if (effectiveFilter === 'all') return true;
        const ownerId = groupBy === 'station'
          ? (sim ? project.kaizen.moves[op.id] : undefined) || primaryStation(project, op)
          : (sim ? project.kaizen.moves[op.id] : undefined) || primaryOperator(project, op);
        return ownerId === effectiveFilter;
      })
      .map((op, idx) => {
        const prev = computeOpKaizen(project, op, 'lrt', a, sim);
        const dur = prev.afterSec;
        cum += dur;
        const stId = primaryStation(project, op);
        const opId = (sim ? project.kaizen.moves[op.id] : undefined) || primaryOperator(project, op);
        const station = project.stations.find(s => s.id === stId)?.name ?? '—';
        const operator = project.operators.find(o => o.id === opId)?.name ?? '—';
        const reba = computeReba(op.ergo);
        const lrtIds = new Set((a.ops[op.id]?.obs ?? []).filter(s => s.inLrtCluster).map(s => s.id));
        const opTakes = project.observations
          .filter(o => o.operationId === op.id && !o.excluded && o.endSec >= o.startSec)
          .sort((x, y) => Number(lrtIds.has(y.id)) - Number(lrtIds.has(x.id)) || (x.startSec - y.startSec));
        const pickedId = selectedTakeByOp[op.id];
        const obs = (pickedId ? opTakes.find(t => t.id === pickedId) : undefined) ?? opTakes[0];
        return { op, seq: idx + 1, dur, cum, station, operator, reba, obs, opTakes, lrtIds };
      });
  }, [cyclicOps, effectiveFilter, groupBy, sim, project, a, selectedTakeByOp]);

  const totalStepTime = steps.reduce((s, x) => s + x.dur, 0);
  const documentedCount = steps.filter(s => !!(s.op.sop?.keyPoints || s.op.sop?.snapshotDataUrl)).length;

  const captureForOp = async (op: Operation, label: string, obs?: Observation) => {
    const res = await captureOperationSnapshot(project, ui.videoUrls, op, obs, {
      maxWidth: 720,
      fallbackLabel: label,
      autoBlurFaces: true,
    });
    if (!res) { store.toast('Unable to capture frame in this browser'); return; }
    upSop(op.id, { snapshotDataUrl: res.dataUrl, snapshotTimeSec: obs?.startSec, facesBlurred: res.blurredCount > 0 });
    const srcLabel = res.source === 'video' ? 'video frame' : res.source === 'synthetic' ? 'stage preview' : 'shop-floor diagram';
    store.toast(res.blurredCount > 0 ? `SOP ${srcLabel} captured (${res.blurredCount} face(s) blurred)` : `SOP ${srcLabel} captured`);
  };

  const uploadForOp = async (opId: string, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const res = await readImageFileSnapshot(file, { maxWidth: 720, autoBlurFaces: true });
    if (!res) { store.toast('Unable to load selected image'); return; }
    upSop(opId, { snapshotDataUrl: res.dataUrl, snapshotTimeSec: undefined, facesBlurred: res.blurredCount > 0 });
    store.toast(res.blurredCount > 0 ? `Photo uploaded (${res.blurredCount} face(s) blurred)` : 'SOP photo uploaded');
  };

  const applyZoneBlur = async (opId: string, dataUrl?: string, region = { x: 0.34, y: 0.05, w: 0.32, h: 0.32 }) => {
    if (!dataUrl) return;
    const res = await blurSnapshotDataUrl(dataUrl, {
      autoDetectFaces: region.x === 0.34 && region.y === 0.05,
      regions: [region],
    });
    upSop(opId, { snapshotDataUrl: res.dataUrl, facesBlurred: true });
    store.toast('Privacy mosaic blur permanently applied');
  };

  const relPos = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / w)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / h)),
    };
  };

  const handleImagePointerDown = (opId: string, e: PointerEvent<HTMLDivElement>) => {
    if (toolMode?.opId !== opId) return;
    const p = relPos(e);
    if (toolMode.mode === 'blur') {
      setBlurDrag({ opId, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
    } else if (toolMode.mode === 'callout') {
      const op = project.operations.find(x => x.id === opId);
      const prev = op?.sop?.annotations ?? [];
      const next: SopAnnotation = {
        id: uid('ann'),
        kind: 'badge',
        x: +p.x.toFixed(3),
        y: +p.y.toFixed(3),
        text: '',
        color: '#ef4444',
      };
      upSop(opId, { annotations: [...prev, next] });
      store.toast(`Added callout #${prev.length + 1}`);
    }
  };

  const handleImagePointerMove = (opId: string, e: PointerEvent<HTMLDivElement>) => {
    if (!blurDrag || blurDrag.opId !== opId) return;
    const p = relPos(e);
    setBlurDrag(d => (d ? { ...d, x1: p.x, y1: p.y } : null));
  };

  const handleImagePointerUp = async (opId: string, dataUrl: string | undefined, e: PointerEvent<HTMLDivElement>) => {
    if (!blurDrag || blurDrag.opId !== opId) return;
    const p = relPos(e);
    const x = Math.min(blurDrag.x0, p.x);
    const y = Math.min(blurDrag.y0, p.y);
    const w = Math.abs(p.x - blurDrag.x0);
    const h = Math.abs(p.y - blurDrag.y0);
    setBlurDrag(null);
    if (w >= 0.03 && h >= 0.03 && dataUrl) {
      await applyZoneBlur(opId, dataUrl, { x, y, w, h });
      setToolMode(null);
    }
  };

  const updateAnnotationText = (opId: string, annId: string, text: string) => {
    const prev = project.operations.find(x => x.id === opId)?.sop?.annotations ?? [];
    upSop(opId, { annotations: prev.map(a => (a.id === annId ? { ...a, text } : a)) });
  };

  const removeAnnotation = (opId: string, annId: string) => {
    const prev = project.operations.find(x => x.id === opId)?.sop?.annotations ?? [];
    upSop(opId, { annotations: prev.filter(a => a.id !== annId) });
  };

  const gov: StudyGovernance = { ...DEFAULT_GOVERNANCE, ...project.governance };
  const upGov = (patch: Partial<StudyGovernance>) =>
    store.commit(p => ({ ...p, governance: { ...DEFAULT_GOVERNANCE, ...p.governance, ...patch } }), 'gov');
  const hasVideoSource = project.videos.some(v => !v.isLiveStopwatch && (Boolean(ui.videoUrls[v.id]) || Boolean(v.isSyntheticDemo)));

  return (
    <div id="view-sop">
      {pageTitle(
        'Standard Work & SOP Generator (TWI / SWS)',
        'Generate illustrated Work Element Sheets (SOP) and Standardized Work Sheets (SWS) straight from measured cycles',
        'sop',
      )}

      <div className="kpis">
        <Kpi label="Filtered cycle total" value={fmt(totalStepTime)} tone={takt.taktSec > 0 && totalStepTime > takt.taktSec ? 'bad' : 'good'} sub={`vs Takt ${fmt(takt.taktSec)}`} />
        <Kpi label="Steps documented" value={`${documentedCount} / ${steps.length}`} tone={documentedCount === steps.length && steps.length > 0 ? 'good' : 'warn'} />
        <Kpi label="Walking / piece" value={project.layout.unitSystem === 'imperial_1ft' ? `${(spag.totalPerPiece / 0.3048).toFixed(1)} ft` : `${spag.totalPerPiece.toFixed(1)} m`} sub={fmt(spag.walkSecPerPiece)} />
      </div>

      <Card title="Filter & Export" id="sop-governance" actions={
        <div className="row wrap no-print">
          <Seg<'sop' | 'sws'> label="Document type" value={docMode} onChange={setDocMode}
            options={[
              { v: 'sop', l: <span title={lang === 'fr' ? 'TWI SOP / WES : fiche opératoire illustrée étape par étape (ex. points clés, sécurité, contrôle qualité)' : 'TWI SOP / WES: step-by-step illustrated operator sheet (key points, safety, quality checks)'}><Icon name="sop" size={13} /> TWI SOP / WES</span> },
              { v: 'sws', l: <span title={lang === 'fr' ? 'SWS (Standardized Work Sheet) : plan de poste avec cheminement opérateur, stock en-cours (WIP) et points de contrôle' : 'SWS (Standardized Work Sheet): floor layout with walking path, standard WIP, and quality/safety checks'}><Icon name="map" size={13} /> {lang === 'fr' ? 'Fiche de Travail Standard (SWS)' : 'Standardized Work Sheet (SWS)'}</span> },
            ]} />
          <button type="button" className="btn sm primary" id="btn-print-sop" onClick={() => printReport()}><Icon name="printer" size={13} /> Print / Save PDF</button>
        </div>
      }>
        <div className="row wrap">
          <Seg<'station' | 'operator'> label="Group filter" value={groupBy} onChange={v => { setGroupBy(v); setFilterId('all'); }}
            options={[{ v: 'station', l: 'By Station' }, { v: 'operator', l: 'By Operator' }]} />
          <label className="field">Scope
            <select id="sel-sop-scope" value={effectiveFilter} onChange={e => setFilterId(e.target.value)}>
              <option value="all">All ({cyclicOps.length} steps)</option>
              {filterOptions.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        </div>
        <div className="row wrap" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <label className="field" style={{ flex: '1 1 150px' }}>Author
            <input id="in-sop-author" type="text" value={gov.author} placeholder="Process engineer" onChange={e => upGov({ author: e.target.value })} />
          </label>
          <label className="field" style={{ flex: '1 1 150px' }}>Reviewer
            <input id="in-sop-reviewer" type="text" value={gov.reviewer} placeholder="Team lead / EHS" onChange={e => upGov({ reviewer: e.target.value })} />
          </label>
          <label className="field" style={{ flex: '0 1 90px' }}>Version
            <input id="in-sop-version" type="text" value={gov.version} placeholder="1.0" onChange={e => upGov({ version: e.target.value })} />
          </label>
          <label className="field" style={{ flex: '0 1 130px' }}>Status
            <select id="sel-sop-status" value={gov.status} onChange={e => upGov({ status: e.target.value as StudyGovernance['status'] })}>
              <option value="draft">Draft</option>
              <option value="reviewed">Reviewed</option>
              <option value="approved">Approved</option>
            </select>
          </label>
          <label className="field" style={{ flex: '0 1 150px' }}>Effective Date
            <input id="in-sop-date" type="date" value={gov.effectiveDate} onChange={e => upGov({ effectiveDate: e.target.value })} />
          </label>
        </div>
      </Card>

      <div style={{ height: 14 }} />

      {!steps.length ? (
        <Card title="Standard Operating Procedure"><Empty>No cyclic operations found for this filter.</Empty></Card>
      ) : docMode === 'sop' ? (
        <div className="col" id="sop-steps-list">
          {steps.map(({ op, seq, dur, cum, station, operator, reba, obs, opTakes, lrtIds }) => {
            const twinSrc = op.sameProcessAsOpId ? project.operations.find(x => x.id === op.sameProcessAsOpId) : undefined;
            const hasOwnSop = !!(op.sop?.keyPoints || op.sop?.snapshotDataUrl || op.sop?.safetyNotes || op.sop?.qualityCheck || op.sop?.toolsAndParts);
            const inheritedSop = !hasOwnSop && twinSrc?.sop ? twinSrc.sop : undefined;
            const sop = inheritedSop ?? op.sop ?? {};
            const obsVideo = obs ? project.videos.find(v => v.id === obs.videoId) : undefined;
            const isObsLive = !obs || Boolean(obsVideo?.isLiveStopwatch) || obs.videoId.startsWith('live-');
            return (
              <Card key={op.id} id={`sop-card-${op.id}`} title={
                <div className="row wrap">
                  <span className="badge mono">#{seq}</span>
                  <span className={`badge ${op.category.toLowerCase()}`}>{op.category}</span>
                  <b>{op.name}</b>
                  <span className="small muted">· {station} · {operator}</span>
                  {twinSrc ? (
                    <span className="badge accent">
                      ⇄ {inheritedSop ? `SOP liée à ${twinSrc.code || twinSrc.name}` : `Liée à ${twinSrc.code || twinSrc.name}`}
                      <button
                        type="button"
                        className="btn sm ghost no-print"
                        style={{ minHeight: 20, padding: '0 4px', marginLeft: 4 }}
                        aria-label={`Detach twin SOP link from ${op.name}`}
                        onClick={() => store.commit(p => ({ ...p, operations: p.operations.map(x => (x.id === op.id ? { ...x, sameProcessAsOpId: undefined } : x)) }))}
                      >
                        Détacher
                      </button>
                    </span>
                  ) : null}
                </div>
              } actions={
                <div className="row wrap">
                  <span className="mono" style={{ fontWeight: 700 }}>{fmt(dur)}</span>
                  <span className="small muted">(Σ {fmt(cum)})</span>
                  {reba.assessed ? (
                    <button
                      type="button"
                      className="badge"
                      style={{ background: reba.color, color: '#fff', borderColor: reba.color, cursor: 'pointer' }}
                      title="Edit 9-factor REBA / RULA ergonomic posture score"
                      onClick={() => store.setUiFlag({ editingOpId: op.id })}
                    >
                      REBA {reba.finalScore}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn sm no-print"
                    data-sop-ergo={op.id}
                    title="Edit 9-factor REBA / RULA ergonomic posture score"
                    onClick={() => store.setUiFlag({ editingOpId: op.id })}
                  >
                    <Icon name="ergo" size={13} /> REBA/RULA
                  </button>
                  {sop.facesBlurred ? <span className="badge good"><Icon name="eyeOff" size={11} /> Privacy Blurred</span> : null}
                  {opTakes.length > 1 ? (
                    <select className="no-print" aria-label={`Reference take for ${op.name}`} style={{ fontSize: 11.5 }}
                      value={obs?.id ?? ''}
                      onChange={e => setSelectedTakeByOp(cur => ({ ...cur, [op.id]: e.target.value }))}>
                      {opTakes.map(tk => (
                        <option key={tk.id} value={tk.id}>
                          {tk.takeCode ?? tk.id} · {(tk.endSec - tk.startSec).toFixed(1)}s{lrtIds.has(tk.id) ? ' ★LRT' : ''}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {obs && !isObsLive ? (
                    <button type="button" className="btn sm no-print" data-sop-clips={op.id} onClick={() => store.openOpClips(op.id, { filter: 'lrt', initialObsId: obs.id })}>
                      ▶ Clip{opTakes.length > 1 ? `s (${opTakes.length})` : ''}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn sm no-print"
                    data-sop-capture={op.id}
                    disabled={!hasVideoSource}
                    title={hasVideoSource ? 'Capture frame from video or stage preview' : 'No video track loaded — upload a photo or attach a video to capture frames'}
                    onClick={() => void captureForOp(op, `${seq}. ${op.name}`, obs)}
                  >
                    <Icon name="camera" size={13} /> Capture frame
                  </button>
                  <label className="btn sm no-print" style={{ cursor: 'pointer' }}>
                    <Icon name="folder" size={13} /> Upload photo
                    <input type="file" accept="image/*" hidden data-sop-upload={op.id} onChange={e => void uploadForOp(op.id, e)} />
                  </label>
                  {sop.snapshotDataUrl ? (
                    <button type="button" className="btn sm no-print" data-sop-blur={op.id} onClick={() => void applyZoneBlur(op.id, sop.snapshotDataUrl)}><Icon name="eyeOff" size={13} /> Blur zone</button>
                  ) : null}
                  <button type="button" className="btn sm no-print" data-sop-pdca={op.id}
                    onClick={() => store.addPdcaAction({ title: `Standardize "${op.name}" SOP & Key Points`, source: 'sop', operationIds: [op.id], reductionMode: 'pct', reductionValue: 5 })}>+ PDCA</button>
                </div>
              }>
                <div className="row wrap" style={{ alignItems: 'flex-start', gap: 16 }}>
                  <div style={{ width: 268, flex: '0 0 auto' }}>
                    {sop.snapshotDataUrl ? (
                      <>
                        <div className="row wrap no-print" style={{ gap: 4, marginBottom: 6 }}>
                          <button type="button" className={`btn sm ${toolMode?.opId === op.id && toolMode.mode === 'blur' ? 'primary' : ''}`}
                            data-sop-blur-mode={op.id}
                            onClick={() => setToolMode(m => (m?.opId === op.id && m.mode === 'blur' ? null : { opId: op.id, mode: 'blur' }))}>
                            {toolMode?.opId === op.id && toolMode.mode === 'blur' ? '✔ Drag on photo…' : '▦ Drag Blur'}
                          </button>
                          <button type="button" className={`btn sm ${toolMode?.opId === op.id && toolMode.mode === 'callout' ? 'primary' : ''}`}
                            data-sop-annot-mode={op.id}
                            onClick={() => setToolMode(m => (m?.opId === op.id && m.mode === 'callout' ? null : { opId: op.id, mode: 'callout' }))}>
                            {toolMode?.opId === op.id && toolMode.mode === 'callout' ? '✔ Click photo…' : '+ Callout'}
                          </button>
                          <button type="button" className="btn sm ghost" title="Clear photo" onClick={() => upSop(op.id, { snapshotDataUrl: undefined, snapshotTimeSec: undefined, facesBlurred: false, annotations: [] })}>✕</button>
                        </div>
                        <div
                          onPointerDown={e => handleImagePointerDown(op.id, e)}
                          onPointerMove={e => handleImagePointerMove(op.id, e)}
                          onPointerUp={e => void handleImagePointerUp(op.id, sop.snapshotDataUrl, e)}
                          style={{
                            position: 'relative',
                            cursor: toolMode?.opId === op.id ? 'crosshair' : 'default',
                            userSelect: 'none',
                            borderRadius: 4,
                            overflow: 'hidden',
                            border: '1px solid var(--border)',
                          }}>
                          <img src={sop.snapshotDataUrl} alt={`SOP step ${op.name}`} draggable={false} style={{ width: '100%', display: 'block' }} />
                          {(sop.annotations ?? []).map((ann, idx) => (
                            <span key={ann.id}
                              title={ann.text || `Point #${idx + 1}`}
                              style={{
                                position: 'absolute',
                                left: `${ann.x * 100}%`,
                                top: `${ann.y * 100}%`,
                                transform: 'translate(-50%, -50%)',
                                background: ann.color || 'var(--muda)',
                                color: '#fff',
                                borderRadius: '999px',
                                minWidth: 20,
                                height: 20,
                                padding: '0 5px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 11,
                                fontWeight: 700,
                                border: '2px solid #fff',
                                boxShadow: '0 1px 4px rgba(0,0,0,0.45)',
                                pointerEvents: 'none',
                              }}>{idx + 1}</span>
                          ))}
                          {blurDrag && blurDrag.opId === op.id ? (
                            <div style={{
                              position: 'absolute',
                              left: `${Math.min(blurDrag.x0, blurDrag.x1) * 100}%`,
                              top: `${Math.min(blurDrag.y0, blurDrag.y1) * 100}%`,
                              width: `${Math.abs(blurDrag.x1 - blurDrag.x0) * 100}%`,
                              height: `${Math.abs(blurDrag.y1 - blurDrag.y0) * 100}%`,
                              border: '2px dashed var(--accent)',
                              background: 'rgba(29, 53, 87, 0.22)',
                              pointerEvents: 'none',
                            }} />
                          ) : null}
                        </div>
                        {(sop.annotations ?? []).length > 0 ? (
                          <div className="col" style={{ gap: 4, marginTop: 6 }}>
                            {(sop.annotations ?? []).map((ann, idx) => (
                              <div key={ann.id} className="row" style={{ gap: 4 }}>
                                <span className="badge" style={{ background: ann.color || 'var(--muda)', color: '#fff', borderColor: 'transparent' }}>{idx + 1}</span>
                                <input type="text" className="grow" style={{ fontSize: 12, padding: '2px 6px' }}
                                  aria-label={`Callout ${idx + 1} ${op.name}`}
                                  value={ann.text ?? ''} placeholder="Key check / torque cue..."
                                  onChange={e => updateAnnotationText(op.id, ann.id, e.target.value)} />
                                <button type="button" className="btn sm ghost no-print" aria-label={`Remove callout ${idx + 1}`}
                                  onClick={() => removeAnnotation(op.id, ann.id)}>✕</button>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <div style={{ width: '100%', aspectRatio: '16/9', borderRadius: 4, border: '1px dashed var(--border-strong)', display: 'grid', placeItems: 'center', color: 'var(--text-3)', fontSize: 12, padding: 10, textAlign: 'center' }}>
                        No photo yet — click <b>Capture frame</b> or <b>Upload photo</b>
                      </div>
                    )}
                    {sop.snapshotTimeSec !== undefined ? (
                      <div className="small faint" style={{ marginTop: 4 }}>Video timestamp: {sop.snapshotTimeSec.toFixed(1)} s</div>
                    ) : null}
                  </div>
                  <div className="grow" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
                    <label className="field">Key Points (TWI · How to do it)
                      <textarea rows={2} value={sop.keyPoints ?? ''} placeholder="Critical hand placement, torque order, visual cues…" onChange={e => upSop(op.id, { keyPoints: e.target.value })} />
                    </label>
                    <label className="field">Reasons (Why it matters)
                      <textarea rows={2} value={sop.reasons ?? ''} placeholder="Prevents cross-threading, guarantees seal integrity…" onChange={e => upSop(op.id, { reasons: e.target.value })} />
                    </label>
                    <label className="field"><span className="row" style={{ gap: 4 }}><Icon name="shield" size={12} /> Safety / PPE &amp; Ergonomics</span>
                      <input type="text" value={sop.safetyNotes ?? ''} placeholder="Gloves, safety glasses, keep back neutral" onChange={e => upSop(op.id, { safetyNotes: e.target.value })} />
                    </label>
                    <label className="field">◆ Quality Check / Poka-Yoke
                      <input type="text" value={sop.qualityCheck ?? ''} placeholder="Click confirmation / go-no-go gauge" onChange={e => upSop(op.id, { qualityCheck: e.target.value })} />
                    </label>
                    <label className="field"><span className="row" style={{ gap: 4 }}><Icon name="wrench" size={12} /> Tools &amp; Components</span>
                      <input type="text" value={sop.toolsAndParts ?? ''} placeholder="10 Nm torque wrench, 4× M6 bolts" onChange={e => upSop(op.id, { toolsAndParts: e.target.value })} />
                    </label>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card title="Standardized Work Sheet (SWS) — Floor Flow & Control Symbols" id="sws-sheet">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(380px, 100%), 1fr))', gap: 14, alignItems: 'start' }}>
            <div style={{ minWidth: 0 }}>
              <svg viewBox={`0 0 ${project.layout.gridCols * 14} ${project.layout.gridRows * 14}`} className="chart" style={{ border: '1px solid var(--border)', borderRadius: 4 }}>
                {project.layout.blocks.map(b => (
                  <g key={b.id}>
                    <rect x={b.x * 14} y={b.y * 14} width={b.width * 14} height={b.height * 14} rx={3}
                      fill={b.type === 'obstacle' ? 'var(--border-strong)' : b.color} fillOpacity={b.type === 'obstacle' ? 0.55 : 0.18}
                      stroke={b.color} strokeWidth={1.6} />
                    <text x={(b.x + b.width / 2) * 14} y={(b.y + b.height / 2) * 14 + 4} textAnchor="middle" style={{ fontWeight: 600, fontSize: 11 }}>{b.label}</text>
                  </g>
                ))}
                {spag.flows.map((f, idx) => {
                  const pts = f.points.map(p => `${p.x * 14},${p.y * 14}`).join(' ');
                  return <polyline key={idx} points={pts} fill="none" stroke={f.kind === 'offcycle' ? 'var(--offcycle)' : 'var(--accent)'}
                    strokeWidth={f.kind === 'offcycle' ? 1.5 : 2.2} strokeDasharray={f.kind === 'offcycle' ? '5 3' : undefined} opacity={0.85} />;
                })}
              </svg>
              <p className="small muted" style={{ marginTop: 6 }}>
                Total walk: <b>{spag.totalPerPiece.toFixed(1)} m/pc</b> ({fmt(spag.walkSecPerPiece)}) · Cycle: <b>{fmt(totalStepTime)}</b> vs Takt <b>{fmt(takt.taktSec)}</b>
              </p>
            </div>
            <div className="tablewrap" tabIndex={0} role="region" aria-label="Standardized Work Sheet sequence table" style={{ maxHeight: 460, minWidth: 0 }}>
              <table className="t" data-sticky-cols="2">
                <caption className="visually-hidden">Standardized Work Sheet steps, stations, control symbols, and standard times</caption>
                <thead><tr><th scope="col">#</th><th scope="col">Step</th><th scope="col">Station</th><th scope="col">Symbols</th><th scope="col" className="num">Std Time</th></tr></thead>
                <tbody>
                  {steps.map(({ op, seq, dur, station }) => (
                    <tr key={op.id}>
                      <td className="mono"><b>{seq}</b></td>
                      <td style={{ whiteSpace: 'normal' }}>{op.name}</td>
                      <td style={{ whiteSpace: 'normal' }}>{station}</td>
                      <td>
                        <span className="row wrap" style={{ gap: 4 }}>
                          <span className="badge" style={{ borderColor: CAT_COLOR[op.category] }}>{op.category}</span>
                          {op.sop?.safetyNotes ? <span className="badge good" title={op.sop.safetyNotes}><Icon name="shield" size={11} /> Safety</span> : null}
                          {op.sop?.qualityCheck ? <span className="badge warn" title={op.sop.qualityCheck}>◆ Quality</span> : null}
                        </span>
                      </td>
                      <td className="num mono">{fmt(dur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {project.buffers.length ? (
            <div className="row wrap" style={{ marginTop: 10 }}>
              <span className="small muted"><b>Standard WIP Buffers:</b></span>
              {project.buffers.map(b => (
                <span key={b.id} className="badge"><Icon name="box" size={11} /> {b.name}: avg {b.wipAvg} pcs (max {b.maxCapacity})</span>
              ))}
            </div>
          ) : null}
        </Card>
      )}
    </div>
  );
}
