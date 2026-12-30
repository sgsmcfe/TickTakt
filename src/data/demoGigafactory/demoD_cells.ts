import type { LayoutBlock, Location, Operator, Project, StaffingScenario, Station, WipBuffer } from '../../types/domain';
import { defaultKaizen } from '../defaults';
import {
  YOKOTEN_GROUPS,
  buildOperationsFromSpecs,
  generateDeterministicObservations,
  makeGigaSopSvg,
  mkBlock,
  mkGigaBaseProject,
  mkPdca,
  type OpSpec,
} from './shared';

export const DEMO_GIGA_D_ID = 'demo-giga-d';

/**
 * Demo D — Atelier 1 : Cellules & Traitement Thermique
 * T0 : #15 Process-to-Discrete (four batch 10 pcs -> split), #5 Chaku-Chaku CNC/Laser (masqué 100% & 1/4), #3 Carrousel CONWIP sous-dimensionné (W=5)
 * Sim : #4 Cellule en U équilibrée + Water Spider, #7 Finition x2, #3 CONWIP ajusté à W0=13
 */
export function buildDemoGigaD(): Project {
  const stations: Station[] = [
    { id: 'd-st1', name: 'ST1 Four Séchage Vide (Batch×10)', code: 'ST1', color: '#0369a1', order: 1 },
    { id: 'd-st2', name: 'ST2 Dégazage & Refroid. (Batch×10)', code: 'ST2', color: '#0284c7', order: 2 },
    { id: 'd-st3', name: 'ST3 Dépileur & Pré-tri Cellules', code: 'ST3', color: '#0f766e', order: 3 },
    { id: 'd-st4', name: 'ST4 Laser Tabbing Chaku-Chaku', code: 'ST4', color: '#1746a2', order: 4 },
    { id: 'd-st5', name: 'ST5 Soudure Ultrasons Chaku-Chaku', code: 'ST5', color: '#1d4ed8', order: 5 },
    { id: 'd-st6', name: 'ST6 Nettoyage Plasma Chaku-Chaku', code: 'ST6', color: '#4338ca', order: 6 },
    { id: 'd-st7', name: 'ST7 Contrôle Vision & Jauge', code: 'ST7', color: '#6d28d9', order: 7 },
    { id: 'd-st8', name: 'ST8 Pliage & Isolation Film', code: 'ST8', color: '#b45309', order: 8 },
    { id: 'd-st9', name: 'ST9 Test OCV & Impédance IR', code: 'ST9', color: '#0d7f4d', order: 9 },
    { id: 'd-st10', name: 'ST10 Finition & Enrubannage (Goulot)', code: 'ST10', color: '#c81e1e', order: 10 },
    { id: 'd-st11', name: 'ST11 Mise en Plateau CONWIP', code: 'ST11', color: '#475569', order: 11 },
  ];

  const operators: Operator[] = [
    { id: 'd-op1', name: 'OP1 · Four & Dépileur', code: 'OP1', color: '#0369a1', role: 'line', defaultStationId: 'd-st1' },
    { id: 'd-op2', name: 'OP2 · Chaku Laser/US', code: 'OP2', color: '#1746a2', role: 'line', defaultStationId: 'd-st4' },
    { id: 'd-op3', name: 'OP3 · Plasma & Vision', code: 'OP3', color: '#6d28d9', role: 'line', defaultStationId: 'd-st6' },
    { id: 'd-op4', name: 'OP4 · Isolation & OCV', code: 'OP4', color: '#b45309', role: 'line', defaultStationId: 'd-st8' },
    { id: 'd-op5', name: 'OP5 · Finition A', code: 'OP5', color: '#c81e1e', role: 'line', defaultStationId: 'd-st10' },
    { id: 'd-op6', name: 'OP6 · Plateau CONWIP', code: 'OP6', color: '#0d7f4d', role: 'line', defaultStationId: 'd-st11' },
    { id: 'd-ws1', name: 'WS1 · Water Spider Cellules', code: 'WS1', color: '#0f766e', role: 'support' },
  ];

  const locations: Location[] = [
    { id: 'd-loc-rack', name: 'Rack Bobines & Plateaux', code: 'RACK', kind: 'rack', isOffProcess: false, color: '#b45309' },
    { id: 'd-loc-buf', name: 'Tampon Sortie Four', code: 'BUF-F', kind: 'buffer', isOffProcess: false, color: '#0369a1' },
    { id: 'd-loc-qc', name: 'Poste Métrologie', code: 'QC', kind: 'qc', isOffProcess: false, color: '#be185d' },
    { id: 'd-loc-tools', name: 'Servante SMED Zéro-Point', code: 'TOOLS', kind: 'tool_board', isOffProcess: true, color: '#4d7c0f' },
    { id: 'd-loc-super', name: 'Supermarché Amont', code: 'SUPER', kind: 'supermarket', isOffProcess: true, color: '#6d28d9' },
  ];

  const sopSvg = (title: string, sub: string, hl: string) => makeGigaSopSvg(title, sub, '#1746a2', hl);

  const specs: OpSpec[] = [
    // ST1 Vacuum Drying Oven (Batch 10)
    { id: 'd-op-01', name: 'Charger nacelle 10 cellules four', category: 'NNVA', stationId: 'd-st1', operatorId: 'd-op1', locationId: 'd-loc-rack', durSec: 65, batchMode: 'batch', batchSize: 10, mostCode: 'A3 B6 G3 A3 B0 P3 A0', ergo: { neck: 2, trunk: 3, legs: 2, force: 2, upperArm: 3, lowerArm: 2, wrist: 1, coupling: 1, activity: 1 } },
    { id: 'd-op-02', name: 'Cycle four vide thermique (10 pcs)', category: 'MACHINE', stationId: 'd-st1', operatorId: 'd-op1', durSec: 180, batchMode: 'batch', batchSize: 10 },
    { id: 'd-op-03', name: 'Décharger nacelle chaude & scan', category: 'NNVA', stationId: 'd-st1', operatorId: 'd-op1', durSec: 45, batchMode: 'batch', batchSize: 10, maskedByMachineOpId: 'd-op-02' },
    // ST2 Degassing & Cooling (Batch 10)
    { id: 'd-op-04', name: 'Transférer nacelle chambre dégazage', category: 'NNVA', stationId: 'd-st2', operatorId: 'd-op1', locationId: 'd-loc-buf', durSec: 40, batchMode: 'batch', batchSize: 10, mudaTagIds: ['muda-transport'], mudaNote: 'Chariot manuel loin du four', mudaShare: 0.4 },
    { id: 'd-op-05', name: 'Cycle dégazage N2 & refroid. (10 pcs)', category: 'MACHINE', stationId: 'd-st2', operatorId: 'd-op1', durSec: 160, batchMode: 'batch', batchSize: 10 },
    { id: 'd-op-06', name: 'Contrôle point de rosée lot', category: 'NNVA', stationId: 'd-st2', operatorId: 'd-op1', locationId: 'd-loc-qc', durSec: 30, batchMode: 'batch', batchSize: 10, maskedByMachineOpId: 'd-op-05', maskedEveryK: 2, maskedFrequencyRatio: 0.5 },
    // ST3 Depiler -> Discrete 1-piece
    { id: 'd-op-07', name: 'Dépiler cellule unitaire sur convoyeur', category: 'VA', stationId: 'd-st3', operatorId: 'd-op1', durSec: 5.5, predecessorIds: ['d-op-03'] },
    { id: 'd-op-08', name: 'Saisir fiche traçabilité lot', category: 'NNVA', stationId: 'd-st3', operatorId: 'd-op1', durSec: 4.8, mudaTagIds: ['muda-overprocessing'], mudaNote: 'Double saisie MES/papier' },
    { id: 'd-op-09', name: 'Aligner languettes pôle +/-', category: 'VA', stationId: 'd-st3', operatorId: 'd-op1', durSec: 4.2 },
    // ST4 Laser Tabbing (Chaku-Chaku)
    { id: 'd-op-10', name: 'Poser cellule sur posage laser', category: 'VA', stationId: 'd-st4', operatorId: 'd-op2', durSec: 5.2, sop: { keyPoints: 'Butée céramique à fond', reasons: 'Éviter défocalisation faisceau', safetyNotes: 'Capot classe 1 verrouillé', qualityCheck: 'Jeu < 0.1 mm', snapshotDataUrl: sopSvg('ST4 Posage Laser', 'D-SOP-04', 'Posage céramique 2 points'), facesBlurred: true } },
    { id: 'd-op-11', name: 'Découpe laser tabs (Auto)', category: 'MACHINE', stationId: 'd-st4', operatorId: 'd-op2', durSec: 16.0 },
    { id: 'd-op-12', name: 'Ébavurer & souffler tab (masqué)', category: 'NNVA', stationId: 'd-st4', operatorId: 'd-op2', durSec: 6.4, maskedByMachineOpId: 'd-op-11' },
    { id: 'd-op-13', name: 'Décharger cellule tabbée', category: 'VA', stationId: 'd-st4', operatorId: 'd-op2', durSec: 3.6 },
    // ST5 Ultrasonic Weld (Chaku-Chaku)
    { id: 'd-op-14', name: 'Engager busbar Cu sur sonotrode', category: 'VA', stationId: 'd-st5', operatorId: 'd-op2', durSec: 6.1, mostCode: 'A1 B0 G1 A1 B0 P3 A0' },
    { id: 'd-op-15', name: 'Soudure ultrasons 40 kHz (Auto)', category: 'MACHINE', stationId: 'd-st5', operatorId: 'd-op2', durSec: 15.0 },
    { id: 'd-op-16', name: 'Préparer prochain busbar (masqué 100%)', category: 'NNVA', stationId: 'd-st5', operatorId: 'd-op2', durSec: 5.5, maskedByMachineOpId: 'd-op-15' },
    { id: 'd-op-17', name: 'Test pelage périodique (1/4, masqué)', category: 'NNVA', stationId: 'd-st5', operatorId: 'd-op2', locationId: 'd-loc-qc', durSec: 8.0, maskedByMachineOpId: 'd-op-15', maskedEveryK: 4, maskedFrequencyRatio: 0.25 },
    // ST6 Plasma Clean (Chaku-Chaku)
    { id: 'd-op-18', name: 'Charger buse nettoyage plasma', category: 'VA', stationId: 'd-st6', operatorId: 'd-op3', durSec: 4.5 },
    { id: 'd-op-19', name: 'Traitement plasma atmosphérique (Auto)', category: 'MACHINE', stationId: 'd-st6', operatorId: 'd-op3', durSec: 14.5 },
    { id: 'd-op-20', name: 'Contrôler mouillabilité encre (1/4)', category: 'NNVA', stationId: 'd-st6', operatorId: 'd-op3', durSec: 7.2, maskedByMachineOpId: 'd-op-19', maskedEveryK: 4, maskedFrequencyRatio: 0.25 },
    { id: 'd-op-21', name: 'Retirer bavures isolant', category: 'MUDA', stationId: 'd-st6', operatorId: 'd-op3', durSec: 4.4, mudaTagIds: ['muda-defects'], mudaNote: 'Bavure coupe laser amont', mudaShare: 1.0, spikeCycle: 4, spikeExtraSec: 6.2 },
    // ST7 Vision Gauge
    { id: 'd-op-22', name: 'Déposer cellule banc vision 3D', category: 'VA', stationId: 'd-st7', operatorId: 'd-op3', durSec: 4.0 },
    { id: 'd-op-23', name: 'Scan vision géométrique 3D (Auto)', category: 'MACHINE', stationId: 'd-st7', operatorId: 'd-op3', durSec: 12.0 },
    { id: 'd-op-24', name: 'Valider alerte dérive cote (masqué)', category: 'NNVA', stationId: 'd-st7', operatorId: 'd-op3', durSec: 3.8, maskedByMachineOpId: 'd-op-23' },
    { id: 'd-op-25', name: 'Évacuer rebus vers bac rouge', category: 'MUDA', stationId: 'd-st7', operatorId: 'd-op3', locationId: 'd-loc-qc', durSec: 3.5, mudaTagIds: ['muda-motion'], mudaNote: 'Bac rebus hors zone atteinte' },
    // ST8 Folding & Insulation
    { id: 'd-op-26', name: 'Poser film diélectrique Kapton', category: 'VA', stationId: 'd-st8', operatorId: 'd-op4', durSec: 8.6, sop: { keyPoints: 'Recouvrement 3 mm uniforme', reasons: 'Tenue diélectrique 4 kV', safetyNotes: 'Gants ESD', qualityCheck: 'Aucune bulle bord', snapshotDataUrl: sopSvg('ST8 Film Kapton', 'D-SOP-08', 'Marouflage sans bulles'), facesBlurred: true } },
    { id: 'd-op-27', name: 'Plier languettes raccordement', category: 'VA', stationId: 'd-st8', operatorId: 'd-op4', durSec: 7.4, ergo: { neck: 2, trunk: 2, legs: 1, force: 2, upperArm: 3, lowerArm: 2, wrist: 3, coupling: 1, activity: 1 } },
    { id: 'd-op-28', name: 'Chercher rouleau Kapton secours', category: 'MUDA', stationId: 'd-st8', operatorId: 'd-op4', locationId: 'd-loc-rack', durSec: 5.2, mudaTagIds: ['muda-motion'], mudaNote: 'Déplacement rack film non alimenté', spikeCycle: 7, spikeExtraSec: 7.5 },
    // ST9 OCV & IR Test
    { id: 'd-op-29', name: 'Connecter pointes Kelvin OCV/IR', category: 'VA', stationId: 'd-st9', operatorId: 'd-op4', durSec: 5.8 },
    { id: 'd-op-30', name: 'Mesure OCV/IR 1 kHz (Auto)', category: 'MACHINE', stationId: 'd-st9', operatorId: 'd-op4', durSec: 9.5 },
    { id: 'd-op-31', name: 'Étiqueter grade capacité cellule', category: 'NNVA', stationId: 'd-st9', operatorId: 'd-op4', durSec: 4.9 },
    // ST10 Finishing Bottleneck (>28s Takt -> will be x2 in Sim!)
    { id: 'd-op-32', name: 'Appliquer manchon thermorétractable', category: 'VA', stationId: 'd-st10', operatorId: 'd-op5', durSec: 13.5, ergo: { neck: 3, trunk: 2, legs: 1, force: 2, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 1, activity: 0 }, sop: { keyPoints: 'Centrage manchon +/- 0.5 mm', reasons: 'Isolation bord cellule', safetyNotes: 'Pistolet air chaud 280°C', qualityCheck: 'Rétreint complet', snapshotDataUrl: sopSvg('ST10 Manchon', 'D-SOP-10', 'Centrage manchon thermique'), facesBlurred: true } },
    { id: 'd-op-33', name: 'Rétreint thermique & contrôle bord', category: 'VA', stationId: 'd-st10', operatorId: 'd-op5', durSec: 12.2 },
    { id: 'd-op-34', name: 'Ébavurer excès colle manchon', category: 'MUDA', stationId: 'd-st10', operatorId: 'd-op5', durSec: 6.5, mudaTagIds: ['muda-defects'], mudaNote: 'Température tunnel instable' },
    { id: 'd-op-35', name: 'Vérifier code QR fin de ligne', category: 'NNVA', stationId: 'd-st10', operatorId: 'd-op5', durSec: 4.4 },
    // ST11 CONWIP Tray
    { id: 'd-op-36', name: 'Insérer cellule dans plateau CONWIP', category: 'VA', stationId: 'd-st11', operatorId: 'd-op6', durSec: 6.8 },
    { id: 'd-op-37', name: 'Attente retour plateau vide carrousel', category: 'MUDA', stationId: 'd-st11', operatorId: 'd-op6', durSec: 5.9, mudaTagIds: ['muda-waiting'], mudaNote: 'Carrousel W=5 insuffisant' },
    { id: 'd-op-38', name: 'Scanner TAG RFID plateau plein', category: 'NNVA', stationId: 'd-st11', operatorId: 'd-op6', durSec: 4.2, sop: { keyPoints: 'Lecture RFID verte avant transfert', reasons: 'Boucle CONWIP Atelier 2', safetyNotes: 'Port EPI HV', qualityCheck: 'Lot complet 12 pcs', snapshotDataUrl: sopSvg('ST11 CONWIP RFID', 'D-SOP-11', 'Boucle CONWIP W0=13'), facesBlurred: true } },
    // 7 Off-cycle periodic ops
    { id: 'd-off-01', name: 'Réappro bobines film Kapton', category: 'NNVA', scope: 'off_cycle', operatorId: 'd-op4', locationId: 'd-loc-super', originStationId: 'd-st8', durSec: 95, piecesInterval: 60, mudaTagIds: ['muda-transport'], mudaNote: 'À déléguer au Water Spider' },
    { id: 'd-off-02', name: 'Nettoyage lentille tête laser', category: 'NNVA', scope: 'off_cycle', operatorId: 'd-op2', locationId: 'd-loc-tools', originStationId: 'd-st4', durSec: 70, piecesInterval: 80 },
    { id: 'd-off-03', name: 'Remplissage bac plateaux CONWIP', category: 'NNVA', scope: 'off_cycle', operatorId: 'd-op6', locationId: 'd-loc-super', originStationId: 'd-st11', durSec: 85, piecesInterval: 50, mudaTagIds: ['muda-transport'], mudaNote: 'À déléguer au Water Spider' },
    { id: 'd-off-04', name: 'Calibration pointes Kelvin OCV', category: 'NNVA', scope: 'off_cycle', operatorId: 'd-op4', locationId: 'd-loc-qc', originStationId: 'd-st9', durSec: 120, piecesInterval: 150 },
    { id: 'd-off-05', name: 'Purge condensats pompe vide', category: 'NNVA', scope: 'off_cycle', operatorId: 'd-op1', locationId: 'd-loc-buf', originStationId: 'd-st1', durSec: 110, piecesInterval: 120 },
    { id: 'd-off-06', name: 'Collecte bacs rebuts cellule', category: 'NNVA', scope: 'off_cycle', operatorId: 'd-ws1', locationId: 'd-loc-qc', originStationId: 'd-st7', durSec: 65, piecesInterval: 90 },
    { id: 'd-off-07', name: 'Audit 5S & ESD poste début équipe', category: 'NNVA', scope: 'off_cycle', operatorId: 'd-ws1', locationId: 'd-loc-tools', originStationId: 'd-st1', durSec: 240, timeIntervalSec: 28800 },
    // 9 SMED Pit-Crew steps
    { id: 'd-sm-01', name: 'Préparer chariot posages format B', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'd-ws1', locationId: 'd-loc-tools', originStationId: 'd-st4', durSec: 85 },
    { id: 'd-sm-02', name: 'Pré-chauffer buses tunnel ST10', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 2, operatorId: 'd-op5', originStationId: 'd-st10', durSec: 90 },
    { id: 'd-sm-03', name: 'Vider convoyeur & consigner laser', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'd-op2', originStationId: 'd-st4', durSec: 55 },
    { id: 'd-sm-04', name: 'Démonter mors posage laser (4 vis)', category: 'MUDA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'd-op2', originStationId: 'd-st4', durSec: 115, kaizenNote: 'Brides zéro-point hydrauliques' },
    { id: 'd-sm-05', name: 'Changer sonotrode ultrasons ST5', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'd-op3', originStationId: 'd-st5', durSec: 130 },
    { id: 'd-sm-06', name: 'Régler hauteur buse plasma ST6', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'd-op3', originStationId: 'd-st6', durSec: 75 },
    { id: 'd-sm-07', name: 'Charger recette vision 3D ST7', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'd-op3', originStationId: 'd-st7', durSec: 35 },
    { id: 'd-sm-08', name: 'Régler guides largeur film ST8', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'd-op4', originStationId: 'd-st8', durSec: 65 },
    { id: 'd-sm-09', name: 'Contrôle première pièce format B', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'd-op6', locationId: 'd-loc-qc', originStationId: 'd-st9', durSec: 70 },
  ];

  const operations = buildOperationsFromSpecs(specs);
  const { observations, nextTakeSeq } = generateDeterministicObservations(
    'gd',
    'gd-vid-main',
    'gd-live-smed',
    specs,
    104,
    10,
  );

  const buffers: WipBuffer[] = [
    { id: 'd-buf1', name: 'Tampon Sortie Four → Dépileur', afterOperationId: 'd-op-06', fromStationId: 'd-st2', toStationId: 'd-st3', wipMin: 10, wipAvg: 22, wipMax: 30, maxCapacity: 30, transferBatchSize: 10, locationId: 'd-loc-buf', note: 'Découplage Process Batch 10 -> Flux Unitaire' },
    { id: 'd-buf2', name: 'Stock Tampon Chaku Laser/US', afterOperationId: 'd-op-13', fromStationId: 'd-st4', toStationId: 'd-st5', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 3, transferBatchSize: 1, note: 'Tampon inter-machine Chaku-Chaku' },
    { id: 'd-buf3', name: 'Tampon Vision → Isolation', afterOperationId: 'd-op-25', fromStationId: 'd-st7', toStationId: 'd-st8', wipMin: 1, wipAvg: 3, wipMax: 4, maxCapacity: 4, transferBatchSize: 1, note: 'Accumulation devant pliage Kapton' },
    { id: 'd-buf4', name: 'File Attente Finition ST10', afterOperationId: 'd-op-31', fromStationId: 'd-st9', toStationId: 'd-st10', wipMin: 2, wipAvg: 6, wipMax: 8, maxCapacity: 8, transferBatchSize: 1, note: 'File devant goulot ST10' },
    { id: 'd-buf5', name: 'Buffer Sortie Plateaux CONWIP', afterOperationId: 'd-op-38', fromStationId: 'd-st11', toStationId: 'd-st11', wipMin: 2, wipAvg: 5, wipMax: 15, maxCapacity: 15, transferBatchSize: 1, note: 'Boucle CONWIP W=5 en T0 (sous-dimensionnée)' },
  ];

  // T0 linear layout (wide spread -> high Spaghetti)
  const layoutBlocks: LayoutBlock[] = [
    mkBlock('db-st1', 'station', 'd-st1', 'ST1 Four', 2, 4, 6, 4, 'bottom', '#0369a1'),
    mkBlock('db-st2', 'station', 'd-st2', 'ST2 Dégaz.', 10, 4, 6, 4, 'bottom', '#0284c7'),
    mkBlock('db-st3', 'station', 'd-st3', 'ST3 Dépil.', 18, 4, 6, 4, 'bottom', '#0f766e'),
    mkBlock('db-st4', 'station', 'd-st4', 'ST4 Laser', 26, 4, 6, 4, 'bottom', '#1746a2'),
    mkBlock('db-st5', 'station', 'd-st5', 'ST5 US', 34, 4, 6, 4, 'bottom', '#1d4ed8'),
    mkBlock('db-st6', 'station', 'd-st6', 'ST6 Plasma', 42, 4, 6, 4, 'bottom', '#4338ca'),
    mkBlock('db-st7', 'station', 'd-st7', 'ST7 Vision', 50, 4, 6, 4, 'bottom', '#6d28d9'),
    mkBlock('db-st8', 'station', 'd-st8', 'ST8 Kapton', 50, 22, 6, 4, 'top', '#b45309'),
    mkBlock('db-st9', 'station', 'd-st9', 'ST9 OCV/IR', 40, 22, 6, 4, 'top', '#0d7f4d'),
    mkBlock('db-st10', 'station', 'd-st10', 'ST10 Finition', 30, 22, 6, 4, 'top', '#c81e1e'),
    mkBlock('db-st11', 'station', 'd-st11', 'ST11 CONWIP', 20, 22, 6, 4, 'top', '#475569'),
    mkBlock('db-obs1', 'obstacle', undefined, 'Convoyeur Central', 14, 13, 32, 3, 'center', '#57534e'),
    mkBlock('db-rack', 'location', 'd-loc-rack', 'Rack', 2, 30, 5, 3, 'top', '#b45309'),
    mkBlock('db-buf', 'location', 'd-loc-buf', 'Tampon', 10, 30, 5, 3, 'top', '#0369a1', 30),
    mkBlock('db-qc', 'location', 'd-loc-qc', 'QC', 20, 30, 5, 3, 'top', '#be185d'),
    mkBlock('db-tools', 'location', 'd-loc-tools', 'SMED Tools', 30, 30, 5, 3, 'top', '#4d7c0f'),
    mkBlock('db-super', 'location', 'd-loc-super', 'Supermarché', 42, 30, 6, 3, 'top', '#6d28d9'),
  ];

  // Sim U-cell compact layout
  const simLayoutBlocks: LayoutBlock[] = [
    mkBlock('db-st1', 'station', 'd-st1', 'ST1 Four', 4, 4, 6, 4, 'bottom', '#0369a1'),
    mkBlock('db-st2', 'station', 'd-st2', 'ST2 Dégaz.', 12, 4, 6, 4, 'bottom', '#0284c7'),
    mkBlock('db-st3', 'station', 'd-st3', 'ST3 Dépil.', 20, 4, 6, 4, 'bottom', '#0f766e'),
    mkBlock('db-st4', 'station', 'd-st4', 'ST4 Laser', 28, 4, 6, 4, 'bottom', '#1746a2'),
    mkBlock('db-st5', 'station', 'd-st5', 'ST5 US', 36, 4, 6, 4, 'bottom', '#1d4ed8'),
    mkBlock('db-st6', 'station', 'd-st6', 'ST6 Plasma', 44, 10, 6, 4, 'left', '#4338ca'),
    mkBlock('db-st7', 'station', 'd-st7', 'ST7 Vision', 36, 16, 6, 4, 'top', '#6d28d9'),
    mkBlock('db-st8', 'station', 'd-st8', 'ST8 Kapton', 28, 16, 6, 4, 'top', '#b45309'),
    mkBlock('db-st9', 'station', 'd-st9', 'ST9 OCV/IR', 20, 16, 6, 4, 'top', '#0d7f4d'),
    mkBlock('db-st10', 'station', 'd-st10', 'ST10 Finition ×2', 12, 16, 6, 4, 'top', '#c81e1e'),
    mkBlock('db-st11', 'station', 'd-st11', 'ST11 CONWIP', 4, 16, 6, 4, 'top', '#475569'),
    mkBlock('db-obs1', 'obstacle', undefined, 'Îlot Central U', 16, 10, 22, 2, 'center', '#57534e'),
    mkBlock('db-rack', 'location', 'd-loc-rack', 'Rack U', 4, 24, 5, 3, 'top', '#b45309'),
    mkBlock('db-buf', 'location', 'd-loc-buf', 'Tampon', 12, 24, 5, 3, 'top', '#0369a1', 15),
    mkBlock('db-qc', 'location', 'd-loc-qc', 'QC U', 20, 24, 5, 3, 'top', '#be185d'),
    mkBlock('db-tools', 'location', 'd-loc-tools', 'SMED Tools', 28, 24, 5, 3, 'top', '#4d7c0f'),
    mkBlock('db-super', 'location', 'd-loc-super', 'Supermarché', 36, 24, 6, 3, 'top', '#6d28d9'),
  ];

  const scenarios: StaffingScenario[] = [
    { id: 'd-sc-5', name: 'Shojinka 5 opérateurs (Cadence réduite)', operatorCount: 5, taktSeconds: 34, moves: { 'd-off-01': 'd-ws1', 'd-off-03': 'd-ws1' } },
    { id: 'd-sc-6', name: 'Shojinka 6 opérateurs (Nominal 28 s)', operatorCount: 6, taktSeconds: 28, moves: { 'd-off-01': 'd-ws1', 'd-off-03': 'd-ws1', 'd-op-28': 'd-ws1' } },
    { id: 'd-sc-7', name: 'Shojinka 7 opérateurs (Pointe 24 s)', operatorCount: 7, taktSeconds: 24, moves: { 'd-off-01': 'd-ws1', 'd-off-03': 'd-ws1' } },
  ];

  const pdca = [
    mkPdca({
      id: 'd-pdca-1',
      title: 'Dédoubler poste Finition ST10 (×2) & stabiliser tunnel',
      phase: 'D',
      source: 'yamazumi',
      operationIds: ['d-op-32', 'd-op-34'],
      reductionMode: 'pct',
      reductionValue: 40,
      capexCost: 11500,
      simLink: { kind: 'station_parallel', refId: 'd-st10' },
    }),
    mkPdca({
      id: 'd-pdca-2',
      title: 'Ajuster boucle CONWIP à W0 = 13 palettes & réduire tampon four',
      phase: 'D',
      source: 'vsm',
      operationIds: ['d-op-37'],
      reductionMode: 'pct',
      reductionValue: 85,
      capexCost: 6800,
      vsmEffect: { bufferId: 'd-buf1', targetWipAvg: 12 },
      sharedGroupId: YOKOTEN_GROUPS.CONWIP_SUPERVISION,
      originStudyName: 'Demo D · Atelier 1 — Cellules',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'd-pdca-3',
      title: 'Externaliser approvisionnement Kapton & plateaux au Water Spider',
      phase: 'D',
      source: 'spaghetti',
      operationIds: ['d-op-28', 'd-off-01', 'd-off-03'],
      reductionMode: 'pct',
      reductionValue: 75,
      capexCost: 9200,
      sharedGroupId: YOKOTEN_GROUPS.WS_MILKRUN,
      originStudyName: 'Demo D · Atelier 1 — Cellules',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'd-pdca-4',
      title: 'Brides zéro-point hydrauliques SMED posages Laser ST4',
      phase: 'P',
      source: 'smed',
      operationIds: ['d-sm-04'],
      reductionMode: 'pct',
      reductionValue: 65,
      capexCost: 14500,
      smedEffect: { kind: 'externalize' },
      sharedGroupId: YOKOTEN_GROUPS.SMED_ZERO_POINT,
      originStudyName: 'Demo D · Atelier 1 — Cellules',
      sharedCapex: true,
    }),
  ];

  return mkGigaBaseProject({
    id: DEMO_GIGA_D_ID,
    name: 'Demo D · Atelier 1 — Cellules & Traitement Thermique',
    description: 'T0 : Process-to-Discrete (four batch 10), Chaku-Chaku masqué (100% & 1/4), CONWIP sous-dimensionné (W=5). Sim : Cellule en U + Water Spider, Finition ×2, CONWIP W0=13.',
    taktSeconds: 28,
    customerDemand: 720,
    stations,
    operators,
    locations,
    operations,
    observations,
    buffers,
    videos: [
      { id: 'gd-vid-main', name: 'Atelier 1 — Ligne Cellules (10 cycles)', durationSec: 1800, fileName: 'giga-atelier1-cells.mp4', isSyntheticDemo: true },
      { id: 'gd-live-smed', name: 'SMED Live Changement Format B', durationSec: 900, fileName: 'live-smed-d', isSyntheticDemo: true, isLiveStopwatch: true },
    ],
    layoutBlocks,
    nextTakeSeq,
    conwipPallets: 5,
    kaizen: {
      ...defaultKaizen(),
      active: true,
      moves: { 'd-op-28': 'd-ws1', 'd-off-01': 'd-ws1', 'd-off-03': 'd-ws1' },
      stationParallel: { 'd-st10': 2 },
      simConwipPallets: 13,
      vsmBufferOverrides: { 'd-buf1': { wipAvg: 12, maxCapacity: 18 } },
      layoutBlocks: simLayoutBlocks,
      mudaReductionPct: { 'muda-waiting': 80, 'muda-motion': 70 },
      scenarios,
      activeScenarioId: 'd-sc-6',
      pdca,
    },
  });
}
