import type { FlowGroup, LayoutBlock, Location, Operator, Project, Station, WipBuffer } from '../../types/domain';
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

export const DEMO_GIGA_F_ID = 'demo-giga-f';

/**
 * Demo F — Atelier 3 : Stator Hairpin, Rotor & Carter
 * T0 : #10 Ligne en Y convergente (AND Kitting Stator+Rotor+Carter), #7 Flow Shop Hybride (Soudure Hairpin x3), #13 Monument fixe (Imprégnation x4 + équipe mobile)
 * Sim : #12 Mariage Bi-Face multi-opérateurs (CPM), #8 Cellules Finition OR équilibrées (ST10/ST11), #2 Buffers supermarché kitting optimisés
 */
export function buildDemoGigaF(): Project {
  const stations: Station[] = [
    { id: 'f-st1', name: 'ST1 Insertion Hairpins Cu', code: 'ST1', color: '#0369a1', order: 1 },
    { id: 'f-st2', name: 'ST2 Soudure Laser Hairpin (×3)', code: 'ST2', color: '#1746a2', order: 2, parallelCount: 3 },
    { id: 'f-st3', name: 'ST3 Baies Imprégnation Vernis (×4 Fixe)', code: 'ST3', color: '#6d28d9', order: 3, parallelCount: 4 },
    { id: 'f-st4', name: 'ST4 Empilage Tôles & Aimants Rotor', code: 'ST4', color: '#0f766e', order: 4 },
    { id: 'f-st5', name: 'ST5 Équilibrage Dynamique Rotor', code: 'ST5', color: '#0284c7', order: 5 },
    { id: 'f-st6', name: 'ST6 Usinage Finition Carter Al', code: 'ST6', color: '#b45309', order: 6 },
    { id: 'f-st7', name: 'ST7 Lavage & Pose Joints Carter', code: 'ST7', color: '#d97706', order: 7 },
    { id: 'f-st8', name: 'ST8 Mariage E-Axle (Stator+Rotor+Carter)', code: 'ST8', color: '#c81e1e', order: 8 },
    { id: 'f-st9', name: 'ST9 Serrage Flasque & Résolveur', code: 'ST9', color: '#be185d', order: 9 },
    { id: 'f-st10', name: 'ST10 Banc NVH & Dyno A', code: 'ST10', color: '#0d7f4d', order: 10 },
    { id: 'f-st11', name: 'ST11 Banc NVH & Dyno B / Pack', code: 'ST11', color: '#475569', order: 11 },
  ];

  const operators: Operator[] = [
    { id: 'f-op1', name: 'OP1 · Hairpin Stator', code: 'OP1', color: '#1746a2', role: 'line', defaultStationId: 'f-st1' },
    { id: 'f-op2', name: 'OP2 · Équipe Mobile Baies', code: 'OP2', color: '#6d28d9', role: 'line', defaultStationId: 'f-st3' },
    { id: 'f-op3', name: 'OP3 · Rotor & Équilibrage', code: 'OP3', color: '#0f766e', role: 'line', defaultStationId: 'f-st4' },
    { id: 'f-op4', name: 'OP4 · Carter & Mariage G', code: 'OP4', color: '#b45309', role: 'line', defaultStationId: 'f-st6' },
    { id: 'f-op5', name: 'OP5 · Mariage D & Flasque', code: 'OP5', color: '#c81e1e', role: 'line', defaultStationId: 'f-st8' },
    { id: 'f-op6', name: 'OP6 · Bancs NVH EOL', code: 'OP6', color: '#0d7f4d', role: 'line', defaultStationId: 'f-st10' },
    { id: 'f-ws1', name: 'WS1 · Water Spider Kitting', code: 'WS1', color: '#475569', role: 'support' },
  ];

  const locations: Location[] = [
    { id: 'f-loc-rack', name: 'Rack Bobines & Aimants', code: 'RACK', kind: 'rack', isOffProcess: false, color: '#b45309' },
    { id: 'f-loc-buf', name: 'Supermarché Kitting Y', code: 'KIT-Y', kind: 'buffer', isOffProcess: false, color: '#0369a1' },
    { id: 'f-loc-qc', name: 'Métrologie NVH/CMM', code: 'QC', kind: 'qc', isOffProcess: false, color: '#be185d' },
    { id: 'f-loc-tools', name: 'Râtelier Brides SMED', code: 'TOOLS', kind: 'tool_board', isOffProcess: true, color: '#4d7c0f' },
    { id: 'f-loc-super', name: 'Magasin Carters Brut', code: 'SUPER', kind: 'supermarket', isOffProcess: true, color: '#6d28d9' },
  ];

  const sopSvg = (title: string, sub: string, hl: string) => makeGigaSopSvg(title, sub, '#b45309', hl);

  const specs: OpSpec[] = [
    // Branch 1: Stator (ST1-ST3)
    { id: 'f-op-01', name: 'Insérer papier isolant encoches', category: 'VA', stationId: 'f-st1', operatorId: 'f-op1', durSec: 18.0 },
    { id: 'f-op-02', name: 'Engager couronne 96 hairpins Cu', category: 'VA', stationId: 'f-st1', operatorId: 'f-op1', durSec: 22.0, mostCode: 'A1 B0 G3 A1 B0 P6 A0' },
    { id: 'f-op-03', name: 'Charger stator cellule soudure ×3', category: 'NNVA', stationId: 'f-st2', operatorId: 'f-op1', durSec: 12.0 },
    { id: 'f-op-04', name: 'Soudure laser 96 paires (Auto ×3)', category: 'MACHINE', stationId: 'f-st2', operatorId: 'f-op1', durSec: 96.0 },
    { id: 'f-op-05', name: 'Contrôle optique soudures (masqué)', category: 'NNVA', stationId: 'f-st2', operatorId: 'f-op1', durSec: 14.0, maskedByMachineOpId: 'f-op-04' },
    { id: 'f-op-06', name: 'Installer stator sur baie imprégnation', category: 'NNVA', stationId: 'f-st3', operatorId: 'f-op2', fixedStation: true, durSec: 19.0, ergo: { neck: 2, trunk: 3, legs: 2, force: 3, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 1, activity: 1 } },
    { id: 'f-op-07', name: 'Cycle vernis UV & cuisson (Auto ×4)', category: 'MACHINE', stationId: 'f-st3', operatorId: 'f-op2', fixedStation: true, durSec: 140.0 },
    { id: 'f-op-08', name: 'Déplacement inter-baies fixes (×4)', category: 'MUDA', stationId: 'f-st3', operatorId: 'f-op2', fixedStation: true, durSec: 11.5, maskedByMachineOpId: 'f-op-07', mudaTagIds: ['muda-motion'], mudaNote: 'Marche entre 4 baies fixes' },
    // Branch 2: Rotor (ST4-ST5)
    { id: 'f-op-09', name: 'Empiler paquet tôles rotor', category: 'VA', stationId: 'f-st4', operatorId: 'f-op3', locationId: 'f-loc-rack', durSec: 16.0 },
    { id: 'f-op-10', name: 'Insérer 16 aimants NdFeB en V', category: 'VA', stationId: 'f-st4', operatorId: 'f-op3', durSec: 21.0, sop: { keyPoints: 'Polarité N/S vérifiée capteur Hall', reasons: 'Couple électromagnétique', safetyNotes: 'Pince amagnétique obligatoire', qualityCheck: '100% aimants collés', snapshotDataUrl: sopSvg('ST4 Aimants NdFeB', 'F-SOP-04', 'Contrôle polarité Hall'), facesBlurred: true } },
    { id: 'f-op-11', name: 'Mesure balourd dynamique (Auto)', category: 'MACHINE', stationId: 'f-st5', operatorId: 'f-op3', durSec: 24.0 },
    { id: 'f-op-12', name: 'Meuler/ajouter masse équilibrage', category: 'VA', stationId: 'f-st5', operatorId: 'f-op3', durSec: 14.5 },
    { id: 'f-op-13', name: 'Déposer rotor sur chariot kitting Y', category: 'NNVA', stationId: 'f-st5', operatorId: 'f-op3', locationId: 'f-loc-buf', durSec: 7.5 },
    // Branch 3: Carter (ST6-ST7)
    { id: 'f-op-14', name: 'Brider carter Al sur centre CNC', category: 'NNVA', stationId: 'f-st6', operatorId: 'f-op4', durSec: 10.5 },
    { id: 'f-op-15', name: 'Usinage alésage stator/roulement (Auto)', category: 'MACHINE', stationId: 'f-st6', operatorId: 'f-op4', durSec: 38.0 },
    { id: 'f-op-16', name: 'Ébavurer faces carter (masqué)', category: 'NNVA', stationId: 'f-st6', operatorId: 'f-op4', durSec: 12.0, maskedByMachineOpId: 'f-op-15' },
    { id: 'f-op-17', name: 'Cycle lavage haute pression (Auto)', category: 'MACHINE', stationId: 'f-st7', operatorId: 'f-op4', durSec: 22.0 },
    { id: 'f-op-18', name: 'Poser 2 joints toriques étanchéité', category: 'VA', stationId: 'f-st7', operatorId: 'f-op4', durSec: 13.5 },
    { id: 'f-op-19', name: 'Contrôle alésage 1/4 (masqué)', category: 'NNVA', stationId: 'f-st7', operatorId: 'f-op4', locationId: 'f-loc-qc', durSec: 16.0, maskedByMachineOpId: 'f-op-17', maskedEveryK: 4, maskedFrequencyRatio: 0.25 },
    // ST8-ST9 Marriage (AND convergence -> overloaded serial in T0, Bi-Face CPM in Sim!)
    { id: 'f-op-20', name: 'Attente kitting Stator+Rotor+Carter', category: 'MUDA', stationId: 'f-st8', operatorId: 'f-op5', locationId: 'f-loc-buf', durSec: 14.0, predecessorIds: ['f-op-06', 'f-op-13', 'f-op-18'], mudaTagIds: ['muda-waiting'], mudaNote: 'Désynchronisation branches Y' },
    { id: 'f-op-21', name: 'Frettage thermique stator dans carter', category: 'VA', stationId: 'f-st8', operatorId: 'f-op5', durSec: 24.0, predecessorIds: ['f-op-20'], sop: { keyPoints: 'Carter chauffé 160°C, descente guidée', reasons: 'Serrage fretté sans rayure', safetyNotes: 'Gants thermiques 250°C', qualityCheck: 'Butée axiale 0.05 mm', snapshotDataUrl: sopSvg('ST8 Frettage Stator', 'F-SOP-08', 'Descente guidée 160°C'), facesBlurred: true } },
    { id: 'f-op-22', name: 'Emmancher rotor dans stator fretté', category: 'VA', stationId: 'f-st8', operatorId: 'f-op5', durSec: 22.5, predecessorIds: ['f-op-21'] },
    { id: 'f-op-23', name: 'Visser flasque côté Gauche (6 vis)', category: 'VA', stationId: 'f-st8', operatorId: 'f-op5', durSec: 18.0, predecessorIds: ['f-op-22'] },
    { id: 'f-op-24', name: 'Visser flasque côté Droit (6 vis)', category: 'VA', stationId: 'f-st9', operatorId: 'f-op5', durSec: 18.5, predecessorIds: ['f-op-22'] },
    { id: 'f-op-25', name: 'Caler capteur résolveur angulaire', category: 'VA', stationId: 'f-st9', operatorId: 'f-op5', durSec: 16.0, predecessorIds: ['f-op-23', 'f-op-24'] },
    { id: 'f-op-26', name: 'Retouche alignement clavette résolveur', category: 'MUDA', stationId: 'f-st9', operatorId: 'f-op5', durSec: 10.5, mudaTagIds: ['muda-defects'], mudaNote: 'Détrompeur flasque peu visible', spikeCycle: 6, spikeExtraSec: 12.0 },
    // ST10-ST11 NVH & Dyno (Serial in T0 -> OR split in Sim)
    { id: 'f-op-27', name: 'Accoupler arbre sur banc NVH A', category: 'NNVA', stationId: 'f-st10', operatorId: 'f-op6', durSec: 14.0 },
    { id: 'f-op-28', name: 'Balayage couple/vitesse NVH A (Auto)', category: 'MACHINE', stationId: 'f-st10', operatorId: 'f-op6', durSec: 32.0 },
    { id: 'f-op-29', name: 'Désaccoupler & graver QR E-Axle A', category: 'NNVA', stationId: 'f-st10', operatorId: 'f-op6', durSec: 11.5, maskedByMachineOpId: 'f-op-28', maskedEveryK: 2, maskedFrequencyRatio: 0.5 },
    { id: 'f-op-30', name: 'Accoupler arbre sur banc NVH B', category: 'NNVA', stationId: 'f-st11', operatorId: 'f-op6', durSec: 13.5, sameProcessAsOpId: 'f-op-27' },
    { id: 'f-op-31', name: 'Balayage couple/vitesse NVH B (Auto)', category: 'MACHINE', stationId: 'f-st11', operatorId: 'f-op6', durSec: 31.0 },
    { id: 'f-op-32', name: 'Désaccoupler & graver QR E-Axle B', category: 'NNVA', stationId: 'f-st11', operatorId: 'f-op6', durSec: 11.0, sameProcessAsOpId: 'f-op-29', maskedByMachineOpId: 'f-op-31', maskedEveryK: 2, maskedFrequencyRatio: 0.5 },
    { id: 'f-op-33', name: 'Poser bouchons transport étanches', category: 'VA', stationId: 'f-st11', operatorId: 'f-op6', durSec: 8.5 },
    { id: 'f-op-34', name: 'Scanner expédition palette E-Axle', category: 'NNVA', stationId: 'f-st11', operatorId: 'f-op6', durSec: 5.5 },
    { id: 'f-op-35', name: 'Vérifier planéité face joint carter', category: 'NNVA', stationId: 'f-st7', operatorId: 'f-op4', durSec: 7.2 },
    { id: 'f-op-36', name: 'Nettoyer gorges aimants rotor', category: 'NNVA', stationId: 'f-st4', operatorId: 'f-op3', durSec: 6.4 },
    { id: 'f-op-37', name: 'Contrôle isolement stator 2.5 kV', category: 'NNVA', stationId: 'f-st3', operatorId: 'f-op2', fixedStation: true, durSec: 9.8 },
    // 7 Off-cycle periodic ops
    { id: 'f-off-01', name: 'Alimenter bobines papier encoche ST1', category: 'NNVA', scope: 'off_cycle', operatorId: 'f-ws1', locationId: 'f-loc-rack', originStationId: 'f-st1', durSec: 80, piecesInterval: 50 },
    { id: 'f-off-02', name: 'Remplir réservoir vernis UV ST3', category: 'NNVA', scope: 'off_cycle', operatorId: 'f-op2', locationId: 'f-loc-super', originStationId: 'f-st3', durSec: 140, piecesInterval: 80 },
    { id: 'f-off-03', name: 'Contrôle CMM alésage carter ST6', category: 'NNVA', scope: 'off_cycle', operatorId: 'f-op4', locationId: 'f-loc-qc', originStationId: 'f-st6', durSec: 180, piecesInterval: 100 },
    { id: 'f-off-04', name: 'Changement plaquettes carbure CNC', category: 'NNVA', scope: 'off_cycle', operatorId: 'f-op4', locationId: 'f-loc-tools', originStationId: 'f-st6', durSec: 150, piecesInterval: 120 },
    { id: 'f-off-05', name: 'Approvisionner plateaux aimants ST4', category: 'NNVA', scope: 'off_cycle', operatorId: 'f-ws1', locationId: 'f-loc-rack', originStationId: 'f-st4', durSec: 70, piecesInterval: 40 },
    { id: 'f-off-06', name: 'Vidange copeaux convoyeur ST6', category: 'NNVA', scope: 'off_cycle', operatorId: 'f-ws1', locationId: 'f-loc-super', originStationId: 'f-st6', durSec: 95, piecesInterval: 90 },
    { id: 'f-off-07', name: 'Audit sécurité presse & frettage', category: 'NNVA', scope: 'off_cycle', operatorId: 'f-ws1', locationId: 'f-loc-tools', originStationId: 'f-st8', durSec: 220, timeIntervalSec: 28800 },
    // 10 SMED steps
    { id: 'f-sm-01', name: 'Préparer tourelle mors carter réf B', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'f-ws1', locationId: 'f-loc-tools', originStationId: 'f-st6', durSec: 110 },
    { id: 'f-sm-02', name: 'Préchauffer bobine induction frettage', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 2, operatorId: 'f-op5', originStationId: 'f-st8', durSec: 90 },
    { id: 'f-sm-03', name: 'Purger machine insertion hairpins', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'f-op1', originStationId: 'f-st1', durSec: 60 },
    { id: 'f-sm-04', name: 'Changer peigne guidage hairpins ST1', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'f-op1', originStationId: 'f-st1', durSec: 145 },
    { id: 'f-sm-05', name: 'Changer mors zéro-point CNC ST6', category: 'MUDA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'f-op4', originStationId: 'f-st6', durSec: 135, kaizenNote: 'Passer en serrage zéro-point' },
    { id: 'f-sm-06', name: 'Régler gabarit aimants rotor ST4', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'f-op3', originStationId: 'f-st4', durSec: 95 },
    { id: 'f-sm-07', name: 'Changer cloche frettage stator ST8', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'f-op5', originStationId: 'f-st8', durSec: 115 },
    { id: 'f-sm-08', name: 'Permuter accouplement banc NVH', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'f-op6', originStationId: 'f-st10', durSec: 80 },
    { id: 'f-sm-09', name: 'Charger programme CNC & laser réf B', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'f-op1', originStationId: 'f-st2', durSec: 35 },
    { id: 'f-sm-10', name: 'Contrôle métrologie première pièce', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'f-op4', locationId: 'f-loc-qc', originStationId: 'f-st6', durSec: 100 },
  ];

  const operations = buildOperationsFromSpecs(specs);
  const { observations, nextTakeSeq } = generateDeterministicObservations(
    'gf',
    'gf-vid-main',
    'gf-live-smed',
    specs,
    306,
    10,
  );

  const flowGroupsT0: FlowGroup[] = [
    {
      id: 'f-fg-and',
      name: 'Ligne en Y — Convergence Stator + Rotor + Carter (ET)',
      kind: 'and_assembly',
      branches: [
        { id: 'f-fb-stator', name: 'Branche Stator', stationIds: ['f-st1', 'f-st2', 'f-st3'], qtyPerUnit: 1 },
        { id: 'f-fb-rotor', name: 'Branche Rotor', stationIds: ['f-st4', 'f-st5'], qtyPerUnit: 1 },
        { id: 'f-fb-carter', name: 'Branche Carter', stationIds: ['f-st6', 'f-st7'], qtyPerUnit: 1 },
      ],
    },
  ];

  const simFlowGroups: FlowGroup[] = [
    ...flowGroupsT0,
    {
      id: 'f-fg-or-nvh',
      name: 'Finition NVH Équilibrée (OU ST10 / ST11)',
      kind: 'or_parallel',
      branches: [
        { id: 'f-fb-nvh-a', name: 'Banc NVH A', stationIds: ['f-st10'], flowShare: 0.5 },
        { id: 'f-fb-nvh-b', name: 'Banc NVH B', stationIds: ['f-st11'], flowShare: 0.5 },
      ],
    },
  ];

  const buffers: WipBuffer[] = [
    { id: 'f-buf1', name: 'Tampon Soudure->Imprégnation', afterOperationId: 'f-op-05', fromStationId: 'f-st2', toStationId: 'f-st3', wipMin: 1, wipAvg: 3, wipMax: 4, maxCapacity: 4, transferBatchSize: 1, note: 'Avant baies fixes' },
    { id: 'f-buf2', name: 'Kitting Stator -> Mariage', afterOperationId: 'f-op-08', fromStationId: 'f-st3', toStationId: 'f-st8', wipMin: 0, wipAvg: 1, wipMax: 2, maxCapacity: 2, transferBatchSize: 1, locationId: 'f-loc-buf', note: 'Supermarché kitting Stator insuffisant en T0' },
    { id: 'f-buf3', name: 'Kitting Rotor -> Mariage', afterOperationId: 'f-op-13', fromStationId: 'f-st5', toStationId: 'f-st8', wipMin: 0, wipAvg: 1, wipMax: 2, maxCapacity: 2, transferBatchSize: 1, locationId: 'f-loc-buf', note: 'Supermarché kitting Rotor' },
    { id: 'f-buf4', name: 'Kitting Carter -> Mariage', afterOperationId: 'f-op-19', fromStationId: 'f-st7', toStationId: 'f-st8', wipMin: 0, wipAvg: 1, wipMax: 2, maxCapacity: 2, transferBatchSize: 1, locationId: 'f-loc-buf', note: 'Supermarché kitting Carter' },
    { id: 'f-buf5', name: 'Tampon Mariage -> Bancs NVH', afterOperationId: 'f-op-26', fromStationId: 'f-st9', toStationId: 'f-st10', wipMin: 1, wipAvg: 3, wipMax: 4, maxCapacity: 4, transferBatchSize: 1, note: 'Sortie flasque' },
  ];

  const layoutBlocks: LayoutBlock[] = [
    mkBlock('fb-st1', 'station', 'f-st1', 'ST1 Hairpin', 2, 2, 6, 4, 'bottom', '#0369a1'),
    mkBlock('fb-st2', 'station', 'f-st2', 'ST2 Laser×3', 10, 2, 6, 4, 'bottom', '#1746a2'),
    mkBlock('fb-st3', 'station', 'f-st3', 'ST3 Baies×4', 18, 2, 6, 4, 'bottom', '#6d28d9'),
    mkBlock('fb-st4', 'station', 'f-st4', 'ST4 Rotor', 2, 12, 6, 4, 'bottom', '#0f766e'),
    mkBlock('fb-st5', 'station', 'f-st5', 'ST5 Équil.', 10, 12, 6, 4, 'bottom', '#0284c7'),
    mkBlock('fb-st6', 'station', 'f-st6', 'ST6 CNC', 2, 22, 6, 4, 'top', '#b45309'),
    mkBlock('fb-st7', 'station', 'f-st7', 'ST7 Lavage', 10, 22, 6, 4, 'top', '#d97706'),
    mkBlock('fb-st8', 'station', 'f-st8', 'ST8 Mariage', 28, 12, 6, 4, 'left', '#c81e1e'),
    mkBlock('fb-st9', 'station', 'f-st9', 'ST9 Flasque', 36, 12, 6, 4, 'bottom', '#be185d'),
    mkBlock('fb-st10', 'station', 'f-st10', 'ST10 NVH A', 46, 8, 6, 4, 'left', '#0d7f4d'),
    mkBlock('fb-st11', 'station', 'f-st11', 'ST11 NVH B', 46, 18, 6, 4, 'left', '#475569'),
    mkBlock('fb-obs1', 'obstacle', undefined, 'Portique Levage', 22, 8, 4, 12, 'center', '#57534e'),
    mkBlock('fb-rack', 'location', 'f-loc-rack', 'Rack', 2, 30, 5, 3, 'top', '#b45309'),
    mkBlock('fb-buf', 'location', 'f-loc-buf', 'Kitting Y', 20, 30, 5, 3, 'top', '#0369a1', 12),
    mkBlock('fb-qc', 'location', 'f-loc-qc', 'CMM/QC', 30, 30, 5, 3, 'top', '#be185d'),
    mkBlock('fb-tools', 'location', 'f-loc-tools', 'SMED', 40, 30, 5, 3, 'top', '#4d7c0f'),
    mkBlock('fb-super', 'location', 'f-loc-super', 'Magasin', 50, 30, 6, 3, 'top', '#6d28d9'),
  ];

  const pdca = [
    mkPdca({
      id: 'f-pdca-1',
      title: 'Passer ST8-ST9 en Bi-Face CPM (2 opérateurs simultanés G/D)',
      phase: 'D',
      source: 'pert',
      operationIds: ['f-op-23', 'f-op-24', 'f-op-25'],
      reductionMode: 'pct',
      reductionValue: 35,
      capexCost: 7500,
    }),
    mkPdca({
      id: 'f-pdca-2',
      title: 'Détrompeur optique résolveur (suppression retouche clavette)',
      phase: 'D',
      source: 'muda',
      operationIds: ['f-op-26'],
      reductionMode: 'pct',
      reductionValue: 85,
      capexCost: 18000,
      sharedGroupId: YOKOTEN_GROUPS.POKA_TORQUE_VISION,
      originStudyName: 'Demo F · Atelier 3 — Stator/Rotor',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'f-pdca-3',
      title: 'Dimensionner supermarchés kitting Y (4 pcs par branche)',
      phase: 'D',
      source: 'vsm',
      operationIds: ['f-op-20'],
      reductionMode: 'pct',
      reductionValue: 80,
      capexCost: 3200,
      vsmEffect: { bufferId: 'f-buf2', targetWipAvg: 4 },
    }),
    mkPdca({
      id: 'f-pdca-4',
      title: 'Brides zéro-point CNC Carter ST6 (SMED)',
      phase: 'P',
      source: 'smed',
      operationIds: ['f-sm-05'],
      reductionMode: 'pct',
      reductionValue: 65,
      capexCost: 14500,
      smedEffect: { kind: 'externalize' },
      sharedGroupId: YOKOTEN_GROUPS.SMED_ZERO_POINT,
      originStudyName: 'Demo F · Atelier 3 — Stator/Rotor',
      sharedCapex: true,
    }),
  ];

  return mkGigaBaseProject({
    id: DEMO_GIGA_F_ID,
    name: 'Demo F · Atelier 3 — Stator Hairpin, Rotor & Carter',
    description: 'T0 : Ligne en Y (AND Kitting Stator+Rotor+Carter), Flow Shop Hybride ×3, Baies fixes ×4. Sim : Mariage Bi-Face CPM, Finition OR équilibrée, Buffers Kitting optimisés.',
    taktSeconds: 66,
    customerDemand: 360,
    stations,
    operators,
    locations,
    operations,
    observations,
    buffers,
    flowGroups: flowGroupsT0,
    videos: [
      { id: 'gf-vid-main', name: 'Atelier 3 — Stator/Rotor/Carter (10 cycles)', durationSec: 1800, fileName: 'giga-atelier3-stator.mp4', isSyntheticDemo: true },
      { id: 'gf-live-smed', name: 'SMED Live Changement Réf B', durationSec: 900, fileName: 'live-smed-f', isSyntheticDemo: true, isLiveStopwatch: true },
    ],
    layoutBlocks,
    nextTakeSeq,
    kaizen: {
      ...defaultKaizen(),
      active: true,
      simWorkMode: { 'f-st8': 'multi_manned', 'f-st9': 'multi_manned' },
      moves: { 'f-op-21': 'f-op4', 'f-op-23': 'f-op4', 'f-op-24': 'f-op5' },
      simPredecessors: {
        'f-op-23': ['f-op-22'],
        'f-op-24': ['f-op-22'],
      },
      reductionPct: { 'f-op-20': 85, 'f-op-26': 85 },
      simFlowGroups,
      vsmBufferOverrides: {
        'f-buf2': { maxCapacity: 6, wipMax: 6, wipAvg: 4 },
        'f-buf3': { maxCapacity: 6, wipMax: 6, wipAvg: 4 },
        'f-buf4': { maxCapacity: 6, wipMax: 6, wipAvg: 4 },
      },
      mudaReductionPct: { 'muda-waiting': 80, 'muda-defects': 80 },
      pdca,
    },
  });
}
