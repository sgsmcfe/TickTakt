import { useState } from 'react';
import { useStudy } from '../../state/StudyContext';
import { Card, Kpi, NumField, Seg, pageTitle } from '../common';
import { LayoutCanvas } from '../shared/LayoutCanvas';
import { Icon } from '../Icons';
import { isTaktConfigured } from '../../engine/capacity';
import { cellMeters } from '../../engine/spaghetti';
import {
  addLocation, addOperator, addStation, deleteBlock, deleteSimBlock,
  addSimLocation, addSimOperator, addSimStation,
  removeLocation, removeOperator, removeSimLocation, removeSimOperator, removeSimStation, removeStation,
  resetSimLayout, touch, updateSimLocation, updateSimOperator, updateSimStation, upsertBlock, upsertSimBlock,
} from '../../state/actions';
import { uid } from '../../data/defaults';
import type { AccessSide, LayoutBlock, LocationKind } from '../../types/domain';
import { tr } from '../../utils/i18n';

export function LayoutEditorView() {
  const { project, ui, store } = useStudy();
  const lang = ui.prefs.lang ?? 'en';
  const fr = lang === 'fr';
  const L = project.layout;
  const sim = project.kaizen.active;
  const taktOk = isTaktConfigured(project.takt);
  const [sel, setSel] = useState<string | null>(null);
  const [newStationName, setNewStationName] = useState('');
  const [newLocName, setNewLocName] = useState('');
  const [newOpName, setNewOpName] = useState('');
  const [newStSetupName, setNewStSetupName] = useState('');
  const [newLocSetupName, setNewLocSetupName] = useState('');
  const [newLocKind, setNewLocKind] = useState<LocationKind>('rack');
  const [expandedStOpts, setExpandedStOpts] = useState<Record<string, boolean>>({});

  const activeBlocks = sim && project.kaizen.layoutBlocks !== undefined ? project.kaizen.layoutBlocks : L.blocks;
  const simStations = project.kaizen.simStations ?? [];
  const simLocations = project.kaizen.simLocations ?? [];
  const simOperators = project.kaizen.simOperators ?? [];
  const allStations = sim ? [...project.stations, ...simStations] : project.stations;
  const allLocations = sim ? [...project.locations, ...simLocations] : project.locations;
  const allOperators = sim ? [...project.operators, ...simOperators] : project.operators;

  const cm = cellMeters(L);
  const unit = L.unitSystem === 'metric_25cm' ? 'm' : 'ft';
  const conv = (m: number) => (L.unitSystem === 'metric_25cm' ? m : m / 0.3048);
  const roomW = conv(L.gridCols * cm);
  const roomH = conv(L.gridRows * cm);

  const placed = new Set(activeBlocks.map(b => `${b.type}:${b.refId}`));
  const unplacedStations = allStations.filter(s => !placed.has(`station:${s.id}`));
  const unplacedLocations = allLocations.filter(l => !placed.has(`location:${l.id}`));
  const obstacleCount = activeBlocks.filter(b => b.type === 'obstacle').length;
  const selected = activeBlocks.find(b => b.id === sel);
  const hasSimDiff = project.kaizen.layoutBlocks !== undefined || simStations.length > 0 || simLocations.length > 0 || simOperators.length > 0;

  const commitBlock = (b: LayoutBlock, key?: string) =>
    store.commit(p => (sim ? upsertSimBlock(p, b) : upsertBlock(p, b)), key);

  const findFreeGridSpot = (w: number, h: number): { x: number; y: number } => {
    const maxX = Math.max(1, L.gridCols - w - 1);
    const maxY = Math.max(1, L.gridRows - h - 1);
    for (let y = 2; y <= maxY; y += 2) {
      for (let x = 2; x <= maxX; x += 2) {
        const collides = activeBlocks.some(b =>
          x < b.x + b.width + 1 && x + w + 1 > b.x && y < b.y + b.height + 1 && y + h + 1 > b.y,
        );
        if (!collides) return { x, y };
      }
    }
    return { x: 2, y: 2 };
  };

  const addBlock = (type: LayoutBlock['type'], refId?: string, label = 'Obstacle', color = '#94a3b8') => {
    const width = type === 'obstacle' ? 8 : 6;
    const height = type === 'obstacle' ? 2 : 4;
    const { x, y } = findFreeGridSpot(width, height);
    const b: LayoutBlock = {
      id: uid('blk'),
      type,
      refId,
      label,
      x,
      y,
      width,
      height,
      accessSide: 'bottom',
      color,
    };
    commitBlock(b);
    setSel(b.id);
  };

  const quickStation = () => {
    const nm = newStationName.trim();
    if (!nm) return;
    let stId = '';
    let stColor = '#0ea5e9';
    store.commit(p => {
      const r = sim ? addSimStation(p, nm) : addStation(p, nm);
      stId = r.item.id;
      stColor = r.item.color;
      return r.project;
    });
    setNewStationName('');
    if (stId) addBlock('station', stId, nm, stColor);
  };

  const quickLocation = () => {
    const nm = newLocName.trim();
    if (!nm) return;
    let locId = '';
    let locColor = '#7c3aed';
    store.commit(p => {
      const r = sim ? addSimLocation(p, nm, 'rack', false) : addLocation(p, nm, 'rack', false);
      locId = r.item.id;
      locColor = r.item.color;
      return r.project;
    });
    setNewLocName('');
    if (locId) addBlock('location', locId, nm, locColor);
  };

  const autoArrangeMissing = () => {
    const toPlace: LayoutBlock[] = [];
    let offset = activeBlocks.length;
    for (const s of unplacedStations) {
      const col = offset % 3;
      const row = Math.floor(offset / 3);
      toPlace.push({
        id: uid('blk'), type: 'station', refId: s.id, label: s.name,
        x: 2 + col * 8, y: 2 + row * 6, width: 6, height: 4, accessSide: 'bottom', color: s.color,
      });
      offset++;
    }
    for (const l of unplacedLocations) {
      const col = offset % 3;
      const row = Math.floor(offset / 3);
      toPlace.push({
        id: uid('blk'), type: 'location', refId: l.id, label: l.name,
        x: 2 + col * 8, y: 2 + row * 6, width: 5, height: 3, accessSide: 'bottom', color: l.color,
      });
      offset++;
    }
    if (!toPlace.length) { store.toast(fr ? 'Tous les postes et emplacements sont déjà placés' : 'All stations and locations are already placed'); return; }
    store.commit(p => toPlace.reduce((acc, b) => (sim ? upsertSimBlock(acc, b) : upsertBlock(acc, b)), p));
    store.toast(fr ? `${toPlace.length} bloc(s) placé(s) sur le plan` : `Placed ${toPlace.length} missing block(s) on the floorplan`);
  };

  return (
    <div id="view-layout">
      {pageTitle(
        fr ? `Plan d’atelier & Postes${sim ? ' (Simulation)' : ''}` : `Shopfloor${sim ? ' (Simulation)' : ''}`,
        sim
          ? (fr ? 'Simulation active — testez des opérateurs, postes, emplacements et modifications du plan sans altérer l’atelier mesuré' : 'Simulation active — test virtual operators, stations, locations & layout changes without altering your measured floorplan')
          : (fr ? 'Configurez vos opérateurs, postes, emplacements, côtés d’accès, obstacles et l’échelle du plan avant le chronométrage et le diagramme Spaghetti' : 'Configure operators, stations, racks, access sides, obstacles, and floorplan scale before timing & Spaghetti analysis'),
        'layout',
      )}
      <div className="kpis">
        <Kpi label={fr ? 'Dimensions du plan' : 'Floor dimensions'} value={`${roomW.toFixed(1)} × ${roomH.toFixed(1)} ${unit}`} sub={fr ? `${L.gridCols} × ${L.gridRows} cellules (${cm} m/cellule)` : `${L.gridCols} × ${L.gridRows} cells (${cm} m/cell)`} />
        <Kpi label={fr ? 'Postes placés' : 'Stations placed'} value={`${allStations.length - unplacedStations.length} / ${allStations.length}`} tone={unplacedStations.length ? 'warn' : 'good'} sub={sim && simStations.length ? (fr ? `dont ${simStations.length} Sim` : `incl. ${simStations.length} Sim`) : unplacedStations.length ? (fr ? `${unplacedStations.length} non placé(s)` : `${unplacedStations.length} unplaced`) : (fr ? 'Tous placés' : 'All mapped')} />
        <Kpi label={fr ? 'Emplacements placés' : 'Locations placed'} value={`${allLocations.length - unplacedLocations.length} / ${allLocations.length}`} tone={unplacedLocations.length ? 'warn' : 'good'} sub={sim && simLocations.length ? (fr ? `dont ${simLocations.length} Sim` : `incl. ${simLocations.length} Sim`) : unplacedLocations.length ? (fr ? `${unplacedLocations.length} non placé(s)` : `${unplacedLocations.length} unplaced`) : (fr ? 'Tous placés' : 'All mapped')} />
        <Kpi label={fr ? 'Obstacles / allées' : 'Obstacles / aisles'} value={obstacleCount} sub={fr ? 'Murs, convoyeurs, monuments' : 'Walls, conveyors, monuments'} />
      </div>

      <div className="shopfloor-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(315px, 375px) minmax(0, 1fr)', gap: 12, alignItems: 'start' }}>
        {/* Left compact panel: Operators, Stations, Locations */}
        <div className="col" style={{ gap: 10, minWidth: 0 }}>
          <Card title={fr ? `Opérateurs (${allOperators.length})` : `Operators (${allOperators.length})`} id="card-layout-operators">
            {(ui.prefs.guidedMode ?? true) ? (
              <div className="guided-only guided-sub" style={{ marginBottom: 4 }}>
                {fr ? 'Ligne = opérateur sur la gamme · Sup (WS) = approvisionneur hors-cycle · Attache = poste de départ.' : 'Line = cyclic operator · Sup (WS) = off-cycle water spider · Home = starting station.'}
              </div>
            ) : null}
            <div className="col" style={{ gap: 5 }}>
              {project.operators.map(o => (
                <div key={o.id} className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                  <input type="color" value={o.color} disabled={sim} aria-label={fr ? 'Couleur opérateur' : 'Operator color'} style={{ width: 22, height: 22, padding: 0, flexShrink: 0 }}
                    onChange={e => store.commit(p => touch({ ...p, operators: p.operators.map(x => (x.id === o.id ? { ...x, color: e.target.value } : x)) }), `oc:${o.id}`)} />
                  <input type="text" style={{ width: 68, padding: '2px 4px', fontSize: 11 }} className="mono" disabled={sim} value={o.code} aria-label={fr ? 'Code opérateur' : 'Operator code'}
                    onChange={e => store.commit(p => touch({ ...p, operators: p.operators.map(x => (x.id === o.id ? { ...x, code: e.target.value } : x)) }), `ocd:${o.id}`)} />
                  <input type="text" className="grow" style={{ minWidth: 0, padding: '2px 5px', fontSize: 12 }} disabled={sim} aria-label={fr ? 'Nom opérateur' : 'Operator name'} value={o.name}
                    onChange={e => store.commit(p => touch({ ...p, operators: p.operators.map(x => (x.id === o.id ? { ...x, name: e.target.value } : x)) }), `on:${o.id}`)} />
                  <select value={o.role} disabled={sim} style={{ fontSize: 11, padding: '2px 4px', width: 72, flexShrink: 0 }} aria-label={fr ? 'Rôle' : 'Role'}
                    title={fr ? 'Ligne = opérateur de ligne · Sup (WS) = Water Spider / approvisionneur hors-cycle' : 'Line = line operator · Sup (WS) = Water Spider / off-cycle support'}
                    onChange={e => store.commit(p => touch({ ...p, operators: p.operators.map(x => (x.id === o.id ? { ...x, role: e.target.value as 'line' | 'support' } : x)) }))}>
                    <option value="line">{fr ? 'Ligne' : 'Line'}</option>
                    <option value="support">Sup (WS)</option>
                  </select>
                  <select value={o.defaultStationId ?? ''} disabled={sim} style={{ fontSize: 11, padding: '2px 4px', width: 84, flexShrink: 0 }} aria-label={fr ? `Poste d’attache pour ${o.name}` : `Home station for ${o.name}`}
                    title={fr ? 'Poste d’attache (Home)' : 'Home station'}
                    onChange={e => store.commit(p => touch({ ...p, operators: p.operators.map(x => (x.id === o.id ? { ...x, defaultStationId: e.target.value || undefined } : x)) }))}>
                    <option value="">{fr ? 'Attache…' : 'Home…'}</option>
                    {project.stations.map(st => <option key={st.id} value={st.id}>{st.code || st.name}</option>)}
                  </select>
                  {sim ? (
                    <span className="badge" style={{ fontSize: 9 }}>Base</span>
                  ) : (
                    <button type="button" className="btn sm ghost" title={fr ? 'Supprimer' : 'Remove'} onClick={() => store.commit(p => removeOperator(p, o.id))}>✕</button>
                  )}
                </div>
              ))}
              {sim && simOperators.map(o => (
                <div key={o.id} className="row" style={{ gap: 4, flexWrap: 'nowrap' }} data-sim-operator={o.id}>
                  <input type="color" value={o.color} aria-label="Sim operator color" style={{ width: 22, height: 22, padding: 0, flexShrink: 0 }}
                    onChange={e => store.commit(p => updateSimOperator(p, o.id, { color: e.target.value }), `soc:${o.id}`)} />
                  <input type="text" style={{ width: 68, padding: '2px 4px', fontSize: 11 }} className="mono" value={o.code} aria-label="Sim operator code"
                    onChange={e => store.commit(p => updateSimOperator(p, o.id, { code: e.target.value }), `socd:${o.id}`)} />
                  <input type="text" className="grow" style={{ minWidth: 0, padding: '2px 5px', fontSize: 12 }} aria-label="Sim operator name" value={o.name}
                    onChange={e => store.commit(p => updateSimOperator(p, o.id, { name: e.target.value }), `son:${o.id}`)} />
                  <span className="badge warn" style={{ fontSize: 9 }}>Sim</span>
                  <button type="button" className="btn sm ghost" title={fr ? 'Supprimer opérateur sim' : 'Remove sim operator'} onClick={() => store.commit(p => removeSimOperator(p, o.id))}>✕</button>
                </div>
              ))}
              <div className="row" style={{ marginTop: 3, gap: 4 }}>
                <input type="text" id="new-operator" className="grow" style={{ minWidth: 0 }} placeholder={sim ? (fr ? 'Nouvel opérateur sim' : 'New sim operator') : (fr ? 'Nouvel opérateur' : 'New operator')} value={newOpName} onChange={e => setNewOpName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && newOpName.trim()) { store.commit(p => (sim ? addSimOperator(p, newOpName).project : addOperator(p, newOpName).project)); setNewOpName(''); } }} />
                <button type="button" className="btn sm" id="btn-add-operator" aria-label={fr ? 'Ajouter un opérateur' : 'Add operator'} onClick={() => { store.commit(p => (sim ? addSimOperator(p, newOpName).project : addOperator(p, newOpName).project)); setNewOpName(''); }}>＋</button>
              </div>
            </div>
          </Card>

          <Card title={fr ? `Postes (${allStations.length})` : `Stations (${allStations.length})`} id="card-layout-stations">
            <div className="col" style={{ gap: 5 }}>
              {project.stations.map(s => {
                const shared = s.sharedOperatorIds ?? [];
                const effPar = sim ? (project.kaizen.stationParallel?.[s.id] ?? s.parallelCount ?? 1) : (s.parallelCount ?? 1);
                const effMode = sim ? (project.kaizen.simWorkMode?.[s.id] ?? s.workMode ?? 'single') : (s.workMode ?? 'single');
                const effRework = sim ? (project.kaizen.simReworkRatePct?.[s.id] ?? s.reworkRatePct ?? 0) : (s.reworkRatePct ?? 0);
                const openOpts = !!expandedStOpts[s.id];
                return (
                  <div key={s.id} className="col" style={{ gap: 3, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>
                    <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                      <input type="color" value={s.color} disabled={sim} aria-label="Station color" style={{ width: 22, height: 22, padding: 0, flexShrink: 0 }}
                        onChange={e => store.commit(p => touch({ ...p, stations: p.stations.map(x => (x.id === s.id ? { ...x, color: e.target.value } : x)) }), `sc:${s.id}`)} />
                      <input type="text" style={{ width: 68, padding: '2px 4px', fontSize: 11 }} className="mono" disabled={sim} value={s.code} aria-label="Station code"
                        onChange={e => store.commit(p => touch({ ...p, stations: p.stations.map(x => (x.id === s.id ? { ...x, code: e.target.value } : x)) }), `scd:${s.id}`)} />
                      <input type="text" className="grow" style={{ minWidth: 0, padding: '2px 5px', fontSize: 12 }} disabled={sim} aria-label="Station name" value={s.name}
                        onChange={e => store.commit(p => touch({ ...p, stations: p.stations.map(x => (x.id === s.id ? { ...x, name: e.target.value } : x)) }), `sn:${s.id}`)} />
                      <button
                        type="button"
                        className={`btn sm ${openOpts ? 'primary' : 'ghost'}`}
                        aria-label={`Parallel and rework options for ${s.name}`}
                        title={(ui.prefs.lang ?? 'en') === 'fr' ? 'Poste ×N · Bi-Face · Retouche %' : 'Station ×N · Bi-Face · Rework %'}
                        style={{ minWidth: 24, minHeight: 24, padding: '0 5px', flexShrink: 0 }}
                        onClick={() => setExpandedStOpts(prev => ({ ...prev, [s.id]: !prev[s.id] }))}
                      >
                        ⚙
                      </button>
                      {!openOpts && effPar > 1 ? <span className="badge info mono" style={{ fontSize: 9.5 }}>×{effPar}</span> : null}
                      {!openOpts && effMode === 'multi_manned' ? <span className="badge accent" style={{ fontSize: 9.5 }}>Bi-Face</span> : null}
                      {!openOpts && effRework > 0 ? <span className="badge warn mono" style={{ fontSize: 9.5 }}>{fr ? 'RET' : 'RW'} {effRework}%</span> : null}
                      {sim ? <span className="badge" style={{ fontSize: 9 }}>Base</span> : <button type="button" className="btn sm ghost" title={fr ? 'Supprimer' : 'Remove'} onClick={() => store.commit(p => removeStation(p, s.id))}>✕</button>}
                    </div>
                    {openOpts ? (
                      <div className="row wrap" style={{ gap: 6, paddingLeft: 2, paddingTop: 2 }} data-station-lever1={s.id}>
                        <label className="row small" style={{ gap: 3 }}>
                          <span>×N</span>
                          <input
                            type="number"
                            min={1}
                            max={64}
                            aria-label={`Parallel count for ${s.name}`}
                            style={{ width: 46, padding: '1px 4px', fontSize: 11 }}
                            value={effPar}
                            onChange={e => {
                              const n = Math.max(1, Math.min(64, Math.floor(Number(e.target.value) || 1)));
                              if (sim) {
                                store.commit(p => ({ ...p, kaizen: { ...p.kaizen, stationParallel: { ...(p.kaizen.stationParallel ?? {}), [s.id]: n } } }), `spar:${s.id}`);
                              } else {
                                store.commit(p => touch({ ...p, stations: p.stations.map(x => (x.id === s.id ? { ...x, parallelCount: n > 1 ? n : undefined } : x)) }), `par:${s.id}`);
                              }
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className={`btn sm ${effMode === 'multi_manned' ? 'primary' : ''}`}
                          aria-pressed={effMode === 'multi_manned'}
                          aria-label={`Bi-Face multi-operator mode for ${s.name}`}
                          style={{ fontSize: 11, minHeight: 24, padding: '1px 6px' }}
                          onClick={() => {
                            const nextMode: 'single' | 'multi_manned' = effMode === 'multi_manned' ? 'single' : 'multi_manned';
                            if (sim) {
                              store.commit(p => ({ ...p, kaizen: { ...p.kaizen, simWorkMode: { ...(p.kaizen.simWorkMode ?? {}), [s.id]: nextMode } } }));
                            } else {
                              store.commit(p => touch({ ...p, stations: p.stations.map(x => (x.id === s.id ? { ...x, workMode: nextMode === 'multi_manned' ? 'multi_manned' : undefined } : x)) }));
                            }
                          }}
                        >
                          Bi-Face
                        </button>
                        <label className="row small" style={{ gap: 3 }}>
                          <span>{fr ? 'Retouche %' : 'Rework %'}</span>
                          <input
                            type="number"
                            min={0}
                            max={50}
                            step={1}
                            aria-label={`Rework percentage for ${s.name}`}
                            style={{ width: 48, padding: '1px 4px', fontSize: 11 }}
                            value={effRework}
                            onChange={e => {
                              const rw = Math.max(0, Math.min(50, Number(e.target.value) || 0));
                              if (sim) {
                                store.commit(p => ({ ...p, kaizen: { ...p.kaizen, simReworkRatePct: { ...(p.kaizen.simReworkRatePct ?? {}), [s.id]: rw } } }), `srw:${s.id}`);
                              } else {
                                store.commit(p => touch({ ...p, stations: p.stations.map(x => (x.id === s.id ? { ...x, reworkRatePct: rw > 0 ? rw : undefined } : x)) }), `rw:${s.id}`);
                              }
                            }}
                          />
                        </label>
                      </div>
                    ) : null}
                    {!sim && (project.operators.length <= 4 || openOpts || shared.length >= 2) ? (
                      <div className="row wrap" style={{ gap: 3, paddingLeft: 2 }}>
                        <span className="small faint" style={{ fontSize: 10 }} title={fr ? 'Zone de relais (Baton Zone) : opérateurs voisins pouvant s’entraider sur ce poste' : 'Shared Baton Zone: neighboring operators who can assist on this station'}>{shared.length >= 2 ? (fr ? '⇄ Zone relais :' : '⇄ Baton Zone:') : (fr ? 'Zone relais :' : 'Baton Zone:')}</span>
                        {project.operators.map(o => {
                          const on = shared.includes(o.id);
                          return (
                            <button key={o.id} type="button" className={`chip ${on ? 'on' : ''}`} style={{ fontSize: 10, padding: '0px 5px' }}
                              onClick={() => store.commit(p => touch({
                                ...p,
                                stations: p.stations.map(x => {
                                  if (x.id !== s.id) return x;
                                  const cur = x.sharedOperatorIds ?? [];
                                  const next = on ? cur.filter(id => id !== o.id) : [...cur, o.id];
                                  return { ...x, sharedOperatorIds: next.length ? next : undefined };
                                }),
                              }))}>
                              <span className="dot" style={{ background: o.color }} />{o.code || o.name}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              {sim && simStations.map(s => (
                <div key={s.id} className="row" style={{ gap: 4, flexWrap: 'nowrap' }} data-sim-station={s.id}>
                  <input type="color" value={s.color} aria-label="Sim station color" style={{ width: 22, height: 22, padding: 0, flexShrink: 0 }}
                    onChange={e => store.commit(p => updateSimStation(p, s.id, { color: e.target.value }), `ssc:${s.id}`)} />
                  <input type="text" style={{ width: 48, padding: '2px 4px', fontSize: 11 }} className="mono" value={s.code} aria-label="Sim station code"
                    onChange={e => store.commit(p => updateSimStation(p, s.id, { code: e.target.value }), `sscd:${s.id}`)} />
                  <input type="text" className="grow" style={{ minWidth: 0, padding: '2px 5px', fontSize: 12 }} aria-label="Sim station name" value={s.name}
                    onChange={e => store.commit(p => updateSimStation(p, s.id, { name: e.target.value }), `ssn:${s.id}`)} />
                  <span className="badge warn" style={{ fontSize: 9 }}>Sim</span>
                  <button type="button" className="btn sm ghost" title={fr ? 'Supprimer poste sim' : 'Remove sim station'} onClick={() => store.commit(p => removeSimStation(p, s.id))}>✕</button>
                </div>
              ))}
              <div className="row" style={{ marginTop: 3, gap: 4 }}>
                <input type="text" id="new-station" className="grow" style={{ minWidth: 0 }} placeholder={sim ? (fr ? 'Nouveau poste sim' : 'New sim station') : (fr ? 'Nouveau poste' : 'New station')} value={newStSetupName} onChange={e => setNewStSetupName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && newStSetupName.trim()) { store.commit(p => (sim ? addSimStation(p, newStSetupName).project : addStation(p, newStSetupName).project)); setNewStSetupName(''); } }} />
                <button type="button" className="btn sm" id="btn-add-station" aria-label={fr ? 'Ajouter un poste' : 'Add station'} onClick={() => { store.commit(p => (sim ? addSimStation(p, newStSetupName).project : addStation(p, newStSetupName).project)); setNewStSetupName(''); }}>＋</button>
              </div>
            </div>
          </Card>

          <Card title={fr ? `Emplacements (${allLocations.length})` : `Locations (${allLocations.length})`} id="card-layout-locations">
            <div className="col" style={{ gap: 5 }}>
              {project.locations.map(l => (
                <div key={l.id} className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                  <input type="text" style={{ width: 58, padding: '2px 4px', fontSize: 11 }} className="mono" disabled={sim} value={l.code} aria-label={fr ? 'Code emplacement' : 'Location code'}
                    onChange={e => store.commit(p => touch({ ...p, locations: p.locations.map(x => (x.id === l.id ? { ...x, code: e.target.value } : x)) }), `lcd:${l.id}`)} />
                  <input type="text" className="grow" style={{ minWidth: 0, padding: '2px 5px', fontSize: 12 }} disabled={sim} aria-label={fr ? 'Nom emplacement' : 'Location name'} value={l.name}
                    onChange={e => store.commit(p => touch({ ...p, locations: p.locations.map(x => (x.id === l.id ? { ...x, name: e.target.value } : x)) }), `ln:${l.id}`)} />
                  <label className="check small" title={fr ? 'Hors zone de production' : 'Outside process area'} style={{ fontSize: 10, gap: 2, flexShrink: 0 }}>
                    <input type="checkbox" disabled={sim} checked={l.isOffProcess} onChange={e => store.commit(p => touch({ ...p, locations: p.locations.map(x => (x.id === l.id ? { ...x, isOffProcess: e.target.checked } : x)) }))} />
                    {fr ? 'hors' : 'off'}
                  </label>
                  {sim ? <span className="badge" style={{ fontSize: 9 }}>Base</span> : <button type="button" className="btn sm ghost" title={fr ? 'Supprimer' : 'Remove'} onClick={() => store.commit(p => removeLocation(p, l.id))}>✕</button>}
                </div>
              ))}
              {sim && simLocations.map(l => (
                <div key={l.id} className="row" style={{ gap: 4, flexWrap: 'nowrap' }} data-sim-location={l.id}>
                  <input type="text" style={{ width: 58, padding: '2px 4px', fontSize: 11 }} className="mono" value={l.code} aria-label="Sim location code"
                    onChange={e => store.commit(p => updateSimLocation(p, l.id, { code: e.target.value }), `slcd:${l.id}`)} />
                  <input type="text" className="grow" style={{ minWidth: 0, padding: '2px 5px', fontSize: 12 }} aria-label="Sim location name" value={l.name}
                    onChange={e => store.commit(p => updateSimLocation(p, l.id, { name: e.target.value }), `sln:${l.id}`)} />
                  <span className="badge warn" style={{ fontSize: 9 }}>Sim</span>
                  <button type="button" className="btn sm ghost" title={fr ? 'Supprimer emplacement sim' : 'Remove sim location'} onClick={() => store.commit(p => removeSimLocation(p, l.id))}>✕</button>
                </div>
              ))}
              <div className="row" style={{ marginTop: 3, gap: 4 }}>
                <input type="text" id="new-location" className="grow" style={{ minWidth: 0 }} placeholder={sim ? (fr ? 'Nouvel emplacement sim' : 'New sim location') : (fr ? 'Nouvel emplacement' : 'New location')} value={newLocSetupName} onChange={e => setNewLocSetupName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && newLocSetupName.trim()) { store.commit(p => (sim ? addSimLocation(p, newLocSetupName, newLocKind, newLocKind === 'supermarket').project : addLocation(p, newLocSetupName, newLocKind, newLocKind === 'supermarket').project)); setNewLocSetupName(''); } }} />
                <select value={newLocKind} style={{ fontSize: 11, maxWidth: 82 }} aria-label={fr ? 'Type d’emplacement' : 'Location kind'} onChange={e => setNewLocKind(e.target.value as LocationKind)}>
                  {(['rack', 'tool_board', 'buffer', 'qc', 'scrap', 'supermarket', 'printer', 'other'] as const).map(k => <option key={k} value={k}>{tr(ui.prefs.lang, `loc.${k}`)}</option>)}
                </select>
                <button type="button" className="btn sm" id="btn-add-location" aria-label={fr ? 'Ajouter un emplacement' : 'Add location'} onClick={() => { store.commit(p => (sim ? addSimLocation(p, newLocSetupName, newLocKind, newLocKind === 'supermarket').project : addLocation(p, newLocSetupName, newLocKind, newLocKind === 'supermarket').project)); setNewLocSetupName(''); }}>＋</button>
              </div>
            </div>
          </Card>
        </div>

        {/* Right column: Interactive Floorplan */}
        <Card
          title={sim ? (fr ? 'Plan d’atelier (Simulation — base en filigrane)' : 'Floorplan (Simulation — baseline ghosted)') : (fr ? 'Palette du plan & Calibration de la grille' : 'Floorplan Palette & Grid Calibration')}
          id="layout-editor"
          actions={
            <div className="row wrap" style={{ gap: 6 }}>
              {sim && hasSimDiff ? (
                <button type="button" className="btn sm danger" id="btn-layout-reset-sim" onClick={() => { store.commit(resetSimLayout); setSel(null); }}>
                  <Icon name="flask" size={12} /> {fr ? 'Réinitialiser plan sim' : 'Reset layout sim'}
                </button>
              ) : null}
              {unplacedStations.length + unplacedLocations.length > 0 ? (
                <button type="button" className="btn sm" id="btn-layout-auto" onClick={autoArrangeMissing}>
                  ⚡ {fr ? 'Placer les manquants' : 'Place missing'} ({unplacedStations.length + unplacedLocations.length})
                </button>
              ) : null}
              <label className="row small" style={{ gap: 4, whiteSpace: 'nowrap' }}>
                <span style={!sim && !taktOk ? { color: 'var(--warn)', fontWeight: 700 } : undefined}>Takt (s)</span>
                <input
                  id="in-p1-takt-layout"
                  type="number"
                  min={0.5}
                  step="0.5"
                  placeholder={fr ? 'À saisir' : 'Required'}
                  style={{
                    width: 86,
                    ...(!sim && !taktOk ? { borderColor: 'var(--warn)', background: 'rgba(245, 158, 11, 0.12)' } : {}),
                  }}
                  aria-label={fr ? 'Temps Takt cible (secondes)' : 'Target Takt time (seconds)'}
                  value={sim ? (project.kaizen.simTaktSec ?? project.takt.taktSeconds) : (taktOk ? project.takt.taktSeconds : '')}
                  onChange={e => {
                    const n = Number(e.target.value);
                    if (!Number.isFinite(n) || n <= 0) return;
                    if (sim) {
                      store.commit(p => ({ ...p, kaizen: { ...p.kaizen, simTaktSec: n } }), 'p1:simtakt');
                    } else {
                      store.commit(p => ({ ...p, takt: { ...p.takt, mode: 'direct', taktSeconds: n, configured: true } }), 'p1:takt');
                    }
                  }}
                />
              </label>
              <button type="button" className="btn sm" id="btn-layout-open-ops" onClick={() => store.setView('ops_setup')}>
                {fr ? 'Opérations & Gamme →' : 'Operations & Steps →'}
              </button>
              <button type="button" className="btn sm primary" id="btn-layout-open-spaghetti" onClick={() => store.setView('spaghetti')}>
                {fr ? 'Diagramme Spaghetti →' : 'Spaghetti Diagram →'}
              </button>
            </div>
          }
        >
          <div className="col" style={{ gap: 8 }}>
            {(() => {
              let overlaps = 0;
              for (let i = 0; i < activeBlocks.length; i++) {
                const a = activeBlocks[i]!;
                for (let j = i + 1; j < activeBlocks.length; j++) {
                  const b = activeBlocks[j]!;
                  if (a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y) overlaps++;
                }
              }
              return overlaps > 0 ? (
                <div className="badge warn" id="layout-overlap-warn" style={{ alignSelf: 'flex-start' }}>
                  ⚠ {fr
                    ? `${overlaps} paire(s) de blocs se chevauchent — écartez-les pour dégager les allées A*`
                    : `${overlaps} overlapping block pair${overlaps > 1 ? 's' : ''} — drag blocks apart for clean A* aisles`}
                </div>
              ) : null;
            })()}
            <div className="row wrap" style={{ gap: 4 }}>
              <span className="small muted"><b>{fr ? 'Placer :' : 'Place:'}</b></span>
              {unplacedStations.map(s => (
                <button key={s.id} type="button" className="btn sm" data-place-station={s.id} onClick={() => addBlock('station', s.id, s.name, s.color)}>
                  ＋ {s.code || s.name}
                </button>
              ))}
              {unplacedLocations.map(l => (
                <button key={l.id} type="button" className="btn sm" data-place-location={l.id} onClick={() => addBlock('location', l.id, l.name, l.color)}>
                  ＋ {l.code || l.name}
                </button>
              ))}
              <button type="button" className="btn sm" id="btn-add-obstacle" onClick={() => addBlock('obstacle')}>＋ {fr ? 'Obstacle' : 'Obstacle'}</button>
            </div>

            <div className="row wrap" style={{ background: 'var(--panel-2)', padding: 6, borderRadius: 6, gap: 6 }}>
              <input type="text" id="in-layout-new-station" placeholder={sim ? (fr ? 'Poste sim…' : 'Sim station…') : (fr ? 'Nouveau poste…' : 'New station…')} value={newStationName}
                onChange={e => setNewStationName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') quickStation(); }} style={{ width: 120 }} />
              <button type="button" className="btn sm" id="btn-layout-add-station" onClick={quickStation}>{fr ? '＋ Placer poste' : '＋ Place St'}</button>
              <input type="text" id="in-layout-new-loc" placeholder={sim ? (fr ? 'Rack sim…' : 'Sim rack…') : (fr ? 'Nouveau rack…' : 'New rack…')} value={newLocName}
                onChange={e => setNewLocName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') quickLocation(); }} style={{ width: 115 }} />
              <button type="button" className="btn sm" id="btn-layout-add-location" onClick={quickLocation}>{fr ? '＋ Placer empl.' : '＋ Place Loc'}</button>
              <span className="spacer" />
              {!sim ? (
                <>
                  <Seg label={fr ? 'Unité grille' : 'Grid unit'} value={L.unitSystem}
                    onChange={v => store.commit(p => touch({ ...p, layout: { ...p.layout, unitSystem: v } }))}
                    options={[{ v: 'metric_25cm', l: '25 cm' }, { v: 'imperial_1ft', l: '1 ft' }]} />
                  <NumField id="in-grid-cols" label={fr ? 'Cols' : 'Cols'} int min={10} max={300} value={L.gridCols}
                    onChange={v => store.commit(p => touch({ ...p, layout: { ...p.layout, gridCols: v } }), 'cols')} width={58} />
                  <NumField id="in-grid-rows" label={fr ? 'Lignes' : 'Rows'} int min={10} max={300} value={L.gridRows}
                    onChange={v => store.commit(p => touch({ ...p, layout: { ...p.layout, gridRows: v } }), 'rows')} width={58} />
                  <label className="btn sm" title={fr ? 'Importer un plan d’atelier (image)' : 'Upload floorplan image'}>
                    🖼 {fr ? 'Plan' : 'Plan'}
                    <input type="file" accept="image/*" hidden onChange={e => {
                      const f = e.target.files?.[0]; if (!f) return;
                      const r = new FileReader();
                      r.onload = () => store.commit(p => touch({ ...p, layout: { ...p.layout, backgroundImage: { dataUrl: String(r.result), opacity: 0.4, scale: 1, offsetX: 0, offsetY: 0 } } }));
                      r.readAsDataURL(f);
                    }} />
                  </label>
                  {L.backgroundImage ? (
                    <>
                      <label className="field">{fr ? 'Opacité' : 'Opacity'}
                        <input type="range" min={0.05} max={1} step={0.05} value={L.backgroundImage.opacity}
                          onChange={e => store.commit(p => touch({ ...p, layout: { ...p.layout, backgroundImage: { ...p.layout.backgroundImage!, opacity: Number(e.target.value) } } }), 'bgop')} />
                      </label>
                      <button type="button" className="btn sm ghost" onClick={() => store.commit(p => touch({ ...p, layout: { ...p.layout, backgroundImage: undefined } }))}>{fr ? 'Retirer' : 'Remove'}</button>
                    </>
                  ) : null}
                </>
              ) : (
                <span className="badge warn">{fr ? 'Édition des blocs Simulation' : 'Editing Simulation blocks'}</span>
              )}
            </div>

            {selected ? (
              <div className="row wrap" id="block-props" style={{ background: 'var(--accent-soft)', padding: 6, borderRadius: 6, border: '1px solid var(--accent)', gap: 6 }}>
                <b className="small">{fr ? 'Sélection :' : 'Selected:'}</b>
                <input type="text" value={selected.label} aria-label={fr ? 'Libellé du bloc' : 'Block label'}
                  onChange={e => commitBlock({ ...selected, label: e.target.value }, `bl:${selected.id}`)} />
                <NumField label="X" int min={0} max={L.gridCols - 1} width={52} value={selected.x}
                  onChange={v => commitBlock({ ...selected, x: v }, `bx:${selected.id}`)} />
                <NumField label="Y" int min={0} max={L.gridRows - 1} width={52} value={selected.y}
                  onChange={v => commitBlock({ ...selected, y: v }, `by:${selected.id}`)} />
                <NumField label={fr ? 'L' : 'W'} int min={1} max={100} width={52} value={selected.width}
                  onChange={v => commitBlock({ ...selected, width: v }, `bw:${selected.id}`)} />
                <NumField label="H" int min={1} max={100} width={52} value={selected.height}
                  onChange={v => commitBlock({ ...selected, height: v }, `bh:${selected.id}`)} />
                {selected.type !== 'obstacle' ? (
                  <label className="field">{fr ? 'Accès' : 'Access'}
                    <select id="sel-block-access" aria-label={fr ? 'Côté d’accès' : 'Access side'} value={selected.accessSide}
                      onChange={e => commitBlock({ ...selected, accessSide: e.target.value as AccessSide })}>
                      {(['top', 'bottom', 'left', 'right', 'center'] as const).map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                ) : null}
                {selected.type === 'location' ? (
                  <NumField id="in-block-capacity" label={fr ? 'Cap. (pcs)' : 'Cap (pcs)'} ariaLabel={fr ? 'Capacité tampon (pièces)' : 'Buffer capacity (pieces)'} int min={0} max={9999} width={58} value={selected.capacity ?? 0}
                    onChange={v => commitBlock({ ...selected, capacity: v > 0 ? v : undefined }, `bc:${selected.id}`)} />
                ) : null}
                <button type="button" className="btn sm danger" id="btn-delete-block"
                  onClick={() => { store.commit(p => (sim ? deleteSimBlock(p, selected.id) : deleteBlock(p, selected.id))); setSel(null); }}>{fr ? 'Supprimer' : 'Delete'}</button>
              </div>
            ) : (
              <div className="small muted">{fr ? 'Glissez un bloc pour le déplacer, utilisez la poignée en bas à droite pour le redimensionner, ou cliquez pour régler son côté d’accès.' : 'Drag any block to move, drag bottom-right handle to resize, or click to set its access side.'}</div>
            )}

            <LayoutCanvas editable={true} simMode={sim} selectedId={sel} onSelect={setSel} svgId="chart-layout" frameName="shopfloor-layout" />
          </div>
        </Card>
      </div>
    </div>
  );
}
