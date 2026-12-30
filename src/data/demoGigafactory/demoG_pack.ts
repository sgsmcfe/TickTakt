import type { LayoutBlock, Location, Operator, ProductVariant, Project, Station, WipBuffer } from '../../types/domain';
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

export const DEMO_GIGA_G_ID = 'demo-giga-g';

/**
 * Demo G — Atelier 4 : Ligne Finale Pack Multi-Variantes
 * T0 : #1 Ligne droite cadencée (tampons serrés max=1), #12 Postes Bi-Face (syncWait asymétrique), #14 Mixed-Model (3 variantes kWh) + retouche fuite Hélium 14%
 * Sim : #3 Palettes CONWIP W=14, #6 Bucket Brigades / Zones Baton partagées (⇄), #7 Double chambre fuite Hélium ×2 + baisse retouche 14%->2%
 */
export function buildDemoGigaG(): Project {
  const stations: Station[] = [
    { id: 'g-st1', name: 'ST1 Préparation Bac Inférieur Al', code: 'ST1', color: '#0369a1', order: 1 },
    { id: 'g-st2', name: 'ST2 Dépose Pâte Thermique (Auto)', code: 'ST2', color: '#0284c7', order: 2 },
    { id: 'g-st3', name: 'ST3 Insertion Modules G/D (Bi-Face)', code: 'ST3', color: '#1746a2', order: 3, workMode: 'multi_manned' },
    { id: 'g-st4', name: 'ST4 Fixation Traverses & Baton A', code: 'ST4', color: '#0f766e', order: 4, sharedOperatorIds: ['g-op2', 'g-op3'] },
    { id: 'g-st5', name: 'ST5 Busbars HV G/D (Bi-Face)', code: 'ST5', color: '#6d28d9', order: 5, workMode: 'multi_manned' },
    { id: 'g-st6', name: 'ST6 BDU & Faisceau CAN Baton B', code: 'ST6', color: '#7c3aed', order: 6, sharedOperatorIds: ['g-op4', 'g-op5'] },
    { id: 'g-st7', name: 'ST7 Circuit Refroidissement Glycol', code: 'ST7', color: '#b45309', order: 7 },
    { id: 'g-st8', name: 'ST8 Pose Couvercle & Joint', code: 'ST8', color: '#d97706', order: 8 },
    { id: 'g-st9', name: 'ST9 Chambre Test Fuite Hélium (14% Ret.)', code: 'ST9', color: '#c81e1e', order: 9, reworkRatePct: 14 },
    { id: 'g-st10', name: 'ST10 Test Électrique EOL & BMS Flash', code: 'ST10', color: '#0d7f4d', order: 10 },
    { id: 'g-st11', name: 'ST11 Calage & Expédition Pack', code: 'ST11', color: '#475569', order: 11 },
  ];

  const operators: Operator[] = [
    { id: 'g-op1', name: 'OP1 · Bac & Pâte', code: 'OP1', color: '#0369a1', role: 'line', defaultStationId: 'g-st1' },
    { id: 'g-op2', name: 'OP2 · Bi-Face Mod G', code: 'OP2', color: '#1746a2', role: 'line', defaultStationId: 'g-st3' },
    { id: 'g-op3', name: 'OP3 · Bi-Face Mod D', code: 'OP3', color: '#0f766e', role: 'line', defaultStationId: 'g-st3' },
    { id: 'g-op4', name: 'OP4 · Bi-Face HV G', code: 'OP4', color: '#6d28d9', role: 'line', defaultStationId: 'g-st5' },
    { id: 'g-op5', name: 'OP5 · Bi-Face HV D', code: 'OP5', color: '#7c3aed', role: 'line', defaultStationId: 'g-st5' },
    { id: 'g-op6', name: 'OP6 · Glycol & Capot', code: 'OP6', color: '#b45309', role: 'line', defaultStationId: 'g-st7' },
    { id: 'g-op7', name: 'OP7 · Fuite & EOL', code: 'OP7', color: '#c81e1e', role: 'line', defaultStationId: 'g-st9' },
    { id: 'g-ws1', name: 'WS1 · Water Spider Pack', code: 'WS1', color: '#475569', role: 'support' },
  ];

  const locations: Location[] = [
    { id: 'g-loc-rack', name: 'Rack Modules & BDU', code: 'RACK', kind: 'rack', isOffProcess: false, color: '#b45309' },
    { id: 'g-loc-buf', name: 'Zone Retouche Fuite', code: 'REWORK', kind: 'buffer', isOffProcess: false, color: '#c81e1e' },
    { id: 'g-loc-qc', name: 'Banc Qualification EOL', code: 'QC', kind: 'qc', isOffProcess: false, color: '#be185d' },
    { id: 'g-loc-tools', name: 'Chariot SMED Buse/Outils', code: 'TOOLS', kind: 'tool_board', isOffProcess: true, color: '#4d7c0f' },
    { id: 'g-loc-super', name: 'Supermarché Séquencé JIS', code: 'JIS', kind: 'supermarket', isOffProcess: true, color: '#6d28d9' },
  ];

  const sopSvg = (title: string, sub: string, hl: string) => makeGigaSopSvg(title, sub, '#c81e1e', hl);

  const specs: OpSpec[] = [
    // ST1-ST2
    { id: 'g-op-01', name: 'Charger bac Al sur luge transfert', category: 'NNVA', stationId: 'g-st1', operatorId: 'g-op1', locationId: 'g-loc-rack', durSec: 15.0 },
    { id: 'g-op-02', name: 'Poser tapis isolant fond de bac', category: 'VA', stationId: 'g-st1', operatorId: 'g-op1', durSec: 18.0 },
    { id: 'g-op-03', name: 'Scanner RFID bac & lancer robot pâte', category: 'NNVA', stationId: 'g-st2', operatorId: 'g-op1', durSec: 8.5 },
    { id: 'g-op-04', name: 'Dépose robotisée pâte Gap-Filler (Auto)', category: 'MACHINE', stationId: 'g-st2', operatorId: 'g-op1', durSec: 28.0 },
    { id: 'g-op-05', name: 'Contrôle vision épaisseur cordon (masqué)', category: 'NNVA', stationId: 'g-st2', operatorId: 'g-op1', durSec: 11.0, maskedByMachineOpId: 'g-op-04' },
    // ST3 Bi-Face Module Insertion (asymmetric Left vs Right)
    { id: 'g-op-06', name: 'Insérer rangée modules Gauche (Bi-Face)', category: 'VA', stationId: 'g-st3', operatorId: 'g-op2', durSec: 29.0, sop: { keyPoints: 'Descente palonnier équilibré 0°', reasons: 'Éviter écrasement Gap-Filler', safetyNotes: 'Gants isolants classe 0', qualityCheck: 'Hauteur assise +/- 0.5 mm', snapshotDataUrl: sopSvg('ST3 Insertion Bi-Face', 'G-SOP-03', 'Pose symétrique G/D'), facesBlurred: true } },
    { id: 'g-op-07', name: 'Insérer rangée modules Droite (Bi-Face)', category: 'VA', stationId: 'g-st3', operatorId: 'g-op3', durSec: 19.5 },
    { id: 'g-op-08', name: 'Serrer brides maintien Gauche (8 vis)', category: 'VA', stationId: 'g-st3', operatorId: 'g-op2', durSec: 22.0, predecessorIds: ['g-op-06'] },
    { id: 'g-op-09', name: 'Serrer brides maintien Droite (8 vis)', category: 'VA', stationId: 'g-st3', operatorId: 'g-op3', durSec: 15.0, predecessorIds: ['g-op-07'] },
    // ST4 Baton A
    { id: 'g-op-10', name: 'Poser traverses centrales renfort', category: 'VA', stationId: 'g-st4', operatorId: 'g-op3', durSec: 16.0 },
    { id: 'g-op-11', name: 'Couple visseuse servo traverses', category: 'VA', stationId: 'g-st4', operatorId: 'g-op3', durSec: 14.5, mostCode: 'A1 B0 G1 A1 B0 P3 F6 A0' },
    { id: 'g-op-12', name: 'Récupérer visserie manquante rack', category: 'MUDA', stationId: 'g-st4', operatorId: 'g-op2', locationId: 'g-loc-rack', durSec: 9.0, mudaTagIds: ['muda-motion'], mudaNote: 'Bacs visserie non présentés en bord de ligne' },
    // ST5 Bi-Face HV Busbars (asymmetric)
    { id: 'g-op-13', name: 'Serrer busbars HV côté Gauche', category: 'VA', stationId: 'g-st5', operatorId: 'g-op4', durSec: 28.0, ergo: { neck: 2, trunk: 3, legs: 2, force: 2, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 1, activity: 1 } },
    { id: 'g-op-14', name: 'Serrer busbars HV côté Droit', category: 'VA', stationId: 'g-st5', operatorId: 'g-op5', durSec: 18.0 },
    { id: 'g-op-15', name: 'Poser capots protection orange HV G', category: 'VA', stationId: 'g-st5', operatorId: 'g-op4', durSec: 12.0, predecessorIds: ['g-op-13'] },
    { id: 'g-op-16', name: 'Poser capots protection orange HV D', category: 'VA', stationId: 'g-st5', operatorId: 'g-op5', durSec: 11.0, predecessorIds: ['g-op-14'] },
    // ST6 Baton B
    { id: 'g-op-17', name: 'Installer boîtier BDU haute tension', category: 'VA', stationId: 'g-st6', operatorId: 'g-op4', durSec: 17.5 },
    { id: 'g-op-18', name: 'Raccorder faisceau CAN & nappes BMS', category: 'VA', stationId: 'g-st6', operatorId: 'g-op5', durSec: 19.0 },
    { id: 'g-op-19', name: 'Attente déblocage poste aval ST7', category: 'MUDA', stationId: 'g-st6', operatorId: 'g-op5', durSec: 8.5, mudaTagIds: ['muda-waiting'], mudaNote: 'Ligne cadencée sans tampon' },
    // ST7 Cooling & ST8 Cover
    { id: 'g-op-20', name: 'Clipser collecteurs glycol quick-lock', category: 'VA', stationId: 'g-st7', operatorId: 'g-op6', durSec: 16.5 },
    { id: 'g-op-21', name: 'Test pression circuit refroidissement (Auto)', category: 'MACHINE', stationId: 'g-st7', operatorId: 'g-op6', durSec: 20.0 },
    { id: 'g-op-22', name: 'Préparer joint couvercle (masqué 100%)', category: 'NNVA', stationId: 'g-st7', operatorId: 'g-op6', durSec: 12.0, maskedByMachineOpId: 'g-op-21' },
    { id: 'g-op-23', name: 'Déposer couvercle supérieur sur bac', category: 'VA', stationId: 'g-st8', operatorId: 'g-op6', durSec: 15.0 },
    { id: 'g-op-24', name: 'Vissage périphérique 28 vis (Robot)', category: 'MACHINE', stationId: 'g-st8', operatorId: 'g-op6', durSec: 26.0 },
    { id: 'g-op-25', name: 'Contrôle couple 1/4 vis critique (masqué)', category: 'NNVA', stationId: 'g-st8', operatorId: 'g-op6', locationId: 'g-loc-qc', durSec: 14.0, maskedByMachineOpId: 'g-op-24', maskedEveryK: 4, maskedFrequencyRatio: 0.25 },
    // ST9 Helium Leak Test (BottleNeck with 14% Rework -> x2 in Sim + rework dropped to 2%)
    { id: 'g-op-26', name: 'Brider pack en chambre fuite Hélium', category: 'NNVA', stationId: 'g-st9', operatorId: 'g-op7', durSec: 12.0 },
    { id: 'g-op-27', name: 'Cycle test fuite Hélium IP68 (Auto)', category: 'MACHINE', stationId: 'g-st9', operatorId: 'g-op7', durSec: 36.0 },
    { id: 'g-op-28', name: 'Retouche joint & re-test fuite (14%)', category: 'MUDA', stationId: 'g-st9', operatorId: 'g-op7', locationId: 'g-loc-buf', durSec: 19.0, mudaTagIds: ['muda-defects'], mudaNote: 'Pincement joint couvercle en angle', spikeCycle: 3, spikeExtraSec: 14.0 },
    { id: 'g-op-29', name: 'Coller valve compensation pression', category: 'VA', stationId: 'g-st9', operatorId: 'g-op7', durSec: 9.0, maskedByMachineOpId: 'g-op-27', maskedEveryK: 2, maskedFrequencyRatio: 0.5 },
    // ST10 EOL & ST11 Pack
    { id: 'g-op-30', name: 'Connecter banc EOL & flasher BMS', category: 'VA', stationId: 'g-st10', operatorId: 'g-op7', durSec: 14.0 },
    { id: 'g-op-31', name: 'Séquence test EOL charge/décharge (Auto)', category: 'MACHINE', stationId: 'g-st10', operatorId: 'g-op7', durSec: 22.0 },
    { id: 'g-op-32', name: 'Imprimer passeport batterie (masqué)', category: 'NNVA', stationId: 'g-st10', operatorId: 'g-op7', durSec: 8.5, maskedByMachineOpId: 'g-op-31' },
    { id: 'g-op-33', name: 'Poser bouchons HV & étiquette ADR', category: 'VA', stationId: 'g-st11', operatorId: 'g-op7', durSec: 12.5, sop: { keyPoints: 'Étiquette classe 9 ADR visible 2 faces', reasons: 'Conformité transport UN3480', safetyNotes: 'Vérifier 0 V bornier', qualityCheck: 'Scan ADR OK', snapshotDataUrl: sopSvg('ST11 ADR & Expédition', 'G-SOP-11', 'Bouchons HV + UN3480'), facesBlurred: true } },
    { id: 'g-op-34', name: 'Décharger pack sur palette expédition', category: 'NNVA', stationId: 'g-st11', operatorId: 'g-op7', durSec: 11.0 },
    { id: 'g-op-35', name: 'Nettoyer résidus pâte bord de bac', category: 'MUDA', stationId: 'g-st3', operatorId: 'g-op2', durSec: 6.5, mudaTagIds: ['muda-defects'], mudaNote: 'Débordement dépose pâte ST2' },
    { id: 'g-op-36', name: 'Contrôle serrage masse châssis', category: 'VA', stationId: 'g-st5', operatorId: 'g-op5', durSec: 8.0 },
    { id: 'g-op-37', name: 'Scan traçabilité modules JIS', category: 'NNVA', stationId: 'g-st3', operatorId: 'g-op3', durSec: 5.5 },
    { id: 'g-op-38', name: 'Vérifier étanchéité raccord glycol', category: 'NNVA', stationId: 'g-st7', operatorId: 'g-op6', durSec: 6.0 },
    // 8 Off-cycle periodic ops
    { id: 'g-off-01', name: 'Réappro visserie M6/M8 en ligne', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-op2', locationId: 'g-loc-super', originStationId: 'g-st4', durSec: 95, piecesInterval: 30, mudaTagIds: ['muda-transport'], mudaNote: 'À déléguer au Water Spider' },
    { id: 'g-off-02', name: 'Changer fût pâte Gap-Filler ST2', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-op1', locationId: 'g-loc-super', originStationId: 'g-st2', durSec: 180, piecesInterval: 45 },
    { id: 'g-off-03', name: 'Approvisionner couvercles & joints ST8', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-ws1', locationId: 'g-loc-rack', originStationId: 'g-st8', durSec: 85, piecesInterval: 25 },
    { id: 'g-off-04', name: 'Calibration détecteur Hélium ST9', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-op7', locationId: 'g-loc-qc', originStationId: 'g-st9', durSec: 160, piecesInterval: 100 },
    { id: 'g-off-05', name: 'Approvisionner palettes expédition ST11', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-ws1', locationId: 'g-loc-super', originStationId: 'g-st11', durSec: 75, piecesInterval: 20 },
    { id: 'g-off-06', name: 'Contrôle couple visseuses servo ST3/ST5', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-op4', locationId: 'g-loc-qc', originStationId: 'g-st5', durSec: 110, piecesInterval: 80 },
    { id: 'g-off-07', name: 'Évacuer emballages modules JIS', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-ws1', locationId: 'g-loc-rack', originStationId: 'g-st3', durSec: 70, piecesInterval: 30 },
    { id: 'g-off-08', name: 'Audit sécurité HV & consigne LOTO', category: 'NNVA', scope: 'off_cycle', operatorId: 'g-ws1', locationId: 'g-loc-tools', originStationId: 'g-st10', durSec: 240, timeIntervalSec: 28800 },
    // 10 SMED steps (changeover 60 kWh -> 110 kWh)
    { id: 'g-sm-01', name: 'Préparer chariot buses pâte 110 kWh', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'g-ws1', locationId: 'g-loc-tools', originStationId: 'g-st2', durSec: 95 },
    { id: 'g-sm-02', name: 'Précharger profils test EOL 110 kWh', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 2, operatorId: 'g-op7', originStationId: 'g-st10', durSec: 65 },
    { id: 'g-sm-03', name: 'Vider ligne & mettre en sécurité robot ST2', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'g-op1', originStationId: 'g-st2', durSec: 55 },
    { id: 'g-sm-04', name: 'Changer outillage indexation luge ST1/ST3', category: 'MUDA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'g-op2', originStationId: 'g-st3', durSec: 135, kaizenNote: 'Brides zéro-point' },
    { id: 'g-sm-05', name: 'Permuter buse robot Gap-Filler ST2', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'g-op1', originStationId: 'g-st2', durSec: 90 },
    { id: 'g-sm-06', name: 'Ajuster gabarit visseuse portique ST8', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'g-op6', originStationId: 'g-st8', durSec: 110 },
    { id: 'g-sm-07', name: 'Changer cloche étanchéité Hélium ST9', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'g-op7', originStationId: 'g-st9', durSec: 125 },
    { id: 'g-sm-08', name: 'Adapter faisceau puissance banc EOL ST10', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'g-op7', originStationId: 'g-st10', durSec: 70 },
    { id: 'g-sm-09', name: 'Charger recette variante 110 kWh MES', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'g-op3', originStationId: 'g-st4', durSec: 30 },
    { id: 'g-sm-10', name: 'Validation première pièce pack 110 kWh', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'g-op7', locationId: 'g-loc-qc', originStationId: 'g-st10', durSec: 115 },
  ];

  const operations = buildOperationsFromSpecs(specs);
  const { observations, nextTakeSeq } = generateDeterministicObservations(
    'gg',
    'gg-vid-main',
    'gg-live-smed',
    specs,
    407,
    10,
  );

  const variants: ProductVariant[] = [
    { id: 'v-60', name: 'Pack 60 kWh Standard (8 mod.)', code: '60K', mixPct: 50, opMultipliers: { 'g-op-06': 0.85, 'g-op-07': 0.85, 'g-op-13': 0.85 } },
    { id: 'v-85', name: 'Pack 85 kWh Long Range (12 mod.)', code: '85K', mixPct: 35, opMultipliers: { 'g-op-06': 1.0, 'g-op-07': 1.0, 'g-op-13': 1.0 } },
    { id: 'v-110', name: 'Pack 110 kWh Performance (16 mod.)', code: '110K', mixPct: 15, opMultipliers: { 'g-op-06': 1.3, 'g-op-07': 1.3, 'g-op-13': 1.25 } },
  ];

  const buffers: WipBuffer[] = [
    { id: 'g-buf1', name: 'Tampon Pâte -> Modules (Max 1)', afterOperationId: 'g-op-05', fromStationId: 'g-st2', toStationId: 'g-st3', wipMin: 0, wipAvg: 1, wipMax: 1, maxCapacity: 1, transferBatchSize: 1, note: 'Ligne cadencée sans tampon en T0' },
    { id: 'g-buf2', name: 'Tampon Modules -> Busbars (Max 1)', afterOperationId: 'g-op-12', fromStationId: 'g-st4', toStationId: 'g-st5', wipMin: 0, wipAvg: 1, wipMax: 1, maxCapacity: 1, transferBatchSize: 1, note: 'Transfert rigide en T0' },
    { id: 'g-buf3', name: 'Tampon BDU -> Glycol (Max 1)', afterOperationId: 'g-op-19', fromStationId: 'g-st6', toStationId: 'g-st7', wipMin: 0, wipAvg: 1, wipMax: 1, maxCapacity: 1, transferBatchSize: 1, note: 'Blocage fréquent ST6->ST7' },
    { id: 'g-buf4', name: 'Tampon Couvercle -> Fuite Hélium', afterOperationId: 'g-op-25', fromStationId: 'g-st8', toStationId: 'g-st9', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 3, transferBatchSize: 1, note: 'File devant chambre Hélium' },
    { id: 'g-buf5', name: 'Tampon Fuite -> EOL', afterOperationId: 'g-op-29', fromStationId: 'g-st9', toStationId: 'g-st10', wipMin: 1, wipAvg: 2, wipMax: 2, maxCapacity: 2, transferBatchSize: 1, note: 'Sortie test étanchéité' },
  ];

  const layoutBlocks: LayoutBlock[] = [
    mkBlock('gb-st1', 'station', 'g-st1', 'ST1 Bac', 2, 4, 6, 4, 'bottom', '#0369a1'),
    mkBlock('gb-st2', 'station', 'g-st2', 'ST2 Pâte', 10, 4, 6, 4, 'bottom', '#0284c7'),
    mkBlock('gb-st3', 'station', 'g-st3', 'ST3 BiFace', 18, 4, 6, 4, 'bottom', '#1746a2'),
    mkBlock('gb-st4', 'station', 'g-st4', 'ST4 BatonA', 26, 4, 6, 4, 'bottom', '#0f766e'),
    mkBlock('gb-st5', 'station', 'g-st5', 'ST5 HV G/D', 34, 4, 6, 4, 'bottom', '#6d28d9'),
    mkBlock('gb-st6', 'station', 'g-st6', 'ST6 BatonB', 42, 4, 6, 4, 'bottom', '#7c3aed'),
    mkBlock('gb-st7', 'station', 'g-st7', 'ST7 Glycol', 50, 4, 6, 4, 'bottom', '#b45309'),
    mkBlock('gb-st8', 'station', 'g-st8', 'ST8 Capot', 50, 20, 6, 4, 'top', '#d97706'),
    mkBlock('gb-st9', 'station', 'g-st9', 'ST9 Hélium', 38, 20, 6, 4, 'top', '#c81e1e'),
    mkBlock('gb-st10', 'station', 'g-st10', 'ST10 EOL', 26, 20, 6, 4, 'top', '#0d7f4d'),
    mkBlock('gb-st11', 'station', 'g-st11', 'ST11 Expéd.', 14, 20, 6, 4, 'top', '#475569'),
    mkBlock('gb-obs1', 'obstacle', undefined, 'Convoyeur Ligne Pack', 12, 12, 36, 3, 'center', '#57534e'),
    mkBlock('gb-rack', 'location', 'g-loc-rack', 'Rack', 2, 30, 5, 3, 'top', '#b45309'),
    mkBlock('gb-buf', 'location', 'g-loc-buf', 'Retouche', 12, 30, 5, 3, 'top', '#c81e1e', 4),
    mkBlock('gb-qc', 'location', 'g-loc-qc', 'QC EOL', 22, 30, 5, 3, 'top', '#be185d'),
    mkBlock('gb-tools', 'location', 'g-loc-tools', 'SMED', 32, 30, 5, 3, 'top', '#4d7c0f'),
    mkBlock('gb-super', 'location', 'g-loc-super', 'JIS', 44, 30, 6, 3, 'top', '#6d28d9'),
  ];

  const pdca = [
    mkPdca({
      id: 'g-pdca-1',
      title: 'Dédoubler chambre Hélium ST9 (×2) + Poka-Yoke joint (14% -> 2%)',
      phase: 'D',
      source: 'yamazumi',
      operationIds: ['g-op-28'],
      reductionMode: 'pct',
      reductionValue: 85,
      capexCost: 18000,
      sharedGroupId: YOKOTEN_GROUPS.POKA_TORQUE_VISION,
      originStudyName: 'Demo G · Atelier 4 — Pack Final',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'g-pdca-2',
      title: 'Boucle CONWIP W=14 palettes + tampons découplage 3 packs',
      phase: 'D',
      source: 'vsm',
      operationIds: ['g-op-19'],
      reductionMode: 'pct',
      reductionValue: 85,
      capexCost: 6800,
      vsmEffect: { bufferId: 'g-buf1', targetWipAvg: 2 },
      sharedGroupId: YOKOTEN_GROUPS.CONWIP_SUPERVISION,
      originStudyName: 'Demo G · Atelier 4 — Pack Final',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'g-pdca-3',
      title: 'Bucket Brigades (zones Baton ST4/ST6) + réappro Water Spider',
      phase: 'D',
      source: 'spaghetti',
      operationIds: ['g-op-12', 'g-off-01'],
      reductionMode: 'pct',
      reductionValue: 80,
      capexCost: 9200,
      sharedGroupId: YOKOTEN_GROUPS.WS_MILKRUN,
      originStudyName: 'Demo G · Atelier 4 — Pack Final',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'g-pdca-4',
      title: 'Brides zéro-point luge pack SMED 60->110 kWh',
      phase: 'P',
      source: 'smed',
      operationIds: ['g-sm-04'],
      reductionMode: 'pct',
      reductionValue: 65,
      capexCost: 14500,
      smedEffect: { kind: 'externalize' },
      sharedGroupId: YOKOTEN_GROUPS.SMED_ZERO_POINT,
      originStudyName: 'Demo G · Atelier 4 — Pack Final',
      sharedCapex: true,
    }),
  ];

  return mkGigaBaseProject({
    id: DEMO_GIGA_G_ID,
    name: 'Demo G · Atelier 4 — Ligne Finale Pack Multi-Variantes',
    description: 'T0 : Ligne droite cadencée (max=1), Postes Bi-Face, Mixed-Model 60/85/110 kWh + retouche fuite Hélium 14%. Sim : CONWIP W=14, Bucket Brigades (⇄), Hélium ×2 (2%).',
    taktSeconds: 66,
    customerDemand: 360,
    stations,
    operators,
    locations,
    operations,
    observations,
    buffers,
    variants,
    videos: [
      { id: 'gg-vid-main', name: 'Atelier 4 — Ligne Pack (10 cycles)', durationSec: 1800, fileName: 'giga-atelier4-pack.mp4', isSyntheticDemo: true },
      { id: 'gg-live-smed', name: 'SMED Live 60 -> 110 kWh', durationSec: 900, fileName: 'live-smed-g', isSyntheticDemo: true, isLiveStopwatch: true },
    ],
    layoutBlocks,
    nextTakeSeq,
    kaizen: {
      ...defaultKaizen(),
      active: true,
      stationParallel: { 'g-st9': 2 },
      simReworkRatePct: { 'g-st9': 2 },
      simConwipPallets: 14,
      moves: { 'g-op-10': 'g-op1', 'g-op-13': 'g-op5', 'g-op-12': 'g-ws1', 'g-off-01': 'g-ws1' },
      splits: {
        'g-op-06': { part1Name: 'Module G (1/2)', part2Name: 'Module G (2/2) Baton', targetBar: 'g-op3', secondPct: 25 },
      },
      vsmBufferOverrides: {
        'g-buf1': { maxCapacity: 3, wipMax: 3, wipAvg: 2 },
        'g-buf2': { maxCapacity: 3, wipMax: 3, wipAvg: 2 },
        'g-buf3': { maxCapacity: 3, wipMax: 3, wipAvg: 2 },
      },
      mudaReductionPct: { 'muda-waiting': 85, 'muda-defects': 80, 'muda-motion': 75 },
      pdca,
    },
  });
}
