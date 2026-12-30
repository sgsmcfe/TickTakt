import type { FlowGroup, LayoutBlock, Location, Operator, Project, StaffingScenario, Station, WipBuffer } from '../../types/domain';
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

export const DEMO_GIGA_E_ID = 'demo-giga-e';

/**
 * Demo E — Atelier 2 : Modules & Onduleur SiC
 * T0 : #2 Ligne asynchrone tamponnée (BAS serré max=2), #8 Ligne en T (OR + îlot test partagé), #9 Lignes jumelles PALBP (opérateur à cheval + dérive Welch +22%)
 * Sim : #4 Cellules U Shojinka (fin chevauchement + résorption dérive), #5 Bancs test masqués, #3 Boucle CONWIP W=15
 */
export function buildDemoGigaE(): Project {
  const stations: Station[] = [
    { id: 'e-st1', name: 'ST1 Empilage Cellules Module', code: 'ST1', color: '#0369a1', order: 1 },
    { id: 'e-st2', name: 'ST2 Compression & Cerclage', code: 'ST2', color: '#0284c7', order: 2 },
    { id: 'e-st3', name: 'ST3 Pose Busbars & NTC', code: 'ST3', color: '#0f766e', order: 3 },
    { id: 'e-st4', name: 'ST4 Soudure Laser Busbar', code: 'ST4', color: '#1746a2', order: 4 },
    { id: 'e-st5', name: 'ST5 Branche A · Carte BMS Maître', code: 'ST5', color: '#1d4ed8', order: 5 },
    { id: 'e-st6', name: 'ST6 Branche A · Connectique HV', code: 'ST6', color: '#4338ca', order: 6 },
    { id: 'e-st7', name: 'ST7 Branche B · Carte BMS Maître', code: 'ST7', color: '#6d28d9', order: 7 },
    { id: 'e-st8', name: 'ST8 Branche B · Connectique HV', code: 'ST8', color: '#7c3aed', order: 8 },
    { id: 'e-st9', name: 'ST9 Ligne Jumelle A · Onduleur SiC', code: 'ST9', color: '#b45309', order: 9 },
    { id: 'e-st10', name: 'ST10 Ligne Jumelle B · Onduleur SiC', code: 'ST10', color: '#d97706', order: 10 },
    { id: 'e-st11', name: 'ST11 Îlot Test Hipot Partagé', code: 'ST11', color: '#0d7f4d', order: 11 },
    { id: 'e-st12', name: 'ST12 Îlot Burn-In Thermique EOL', code: 'ST12', color: '#475569', order: 12 },
  ];

  const operators: Operator[] = [
    { id: 'e-op1', name: 'OP1 · Empilage', code: 'OP1', color: '#0369a1', role: 'line', defaultStationId: 'e-st1' },
    { id: 'e-op2', name: 'OP2 · Busbar/Laser', code: 'OP2', color: '#1746a2', role: 'line', defaultStationId: 'e-st3' },
    { id: 'e-op3', name: 'OP3 · Branche A', code: 'OP3', color: '#1d4ed8', role: 'line', defaultStationId: 'e-st5' },
    { id: 'e-op4', name: 'OP4 · Branche B', code: 'OP4', color: '#6d28d9', role: 'line', defaultStationId: 'e-st7' },
    { id: 'e-op5', name: 'OP5 · Cheval Jumelles A/B', code: 'OP5', color: '#b45309', role: 'line', defaultStationId: 'e-st9' },
    { id: 'e-op6', name: 'OP6 · Jumelle B Support', code: 'OP6', color: '#c81e1e', role: 'line', defaultStationId: 'e-st10' },
    { id: 'e-op7', name: 'OP7 · Îlot Test EOL', code: 'OP7', color: '#0d7f4d', role: 'line', defaultStationId: 'e-st11' },
    { id: 'e-ws1', name: 'WS1 · Water Spider Modules', code: 'WS1', color: '#0f766e', role: 'support' },
  ];

  const locations: Location[] = [
    { id: 'e-loc-rack', name: 'Rack Cartes BMS & SiC', code: 'RACK', kind: 'rack', isOffProcess: false, color: '#b45309' },
    { id: 'e-loc-buf', name: 'Tampon Inter-Îlots', code: 'BUF', kind: 'buffer', isOffProcess: false, color: '#0369a1' },
    { id: 'e-loc-qc', name: 'Zone Retouche Hipot', code: 'QC', kind: 'qc', isOffProcess: false, color: '#be185d' },
    { id: 'e-loc-tools', name: 'Outillage SMED Laser', code: 'TOOLS', kind: 'tool_board', isOffProcess: true, color: '#4d7c0f' },
    { id: 'e-loc-super', name: 'Supermarché Kitting', code: 'SUPER', kind: 'supermarket', isOffProcess: true, color: '#6d28d9' },
  ];

  const sopSvg = (title: string, sub: string, hl: string) => makeGigaSopSvg(title, sub, '#0369a1', hl);

  const specs: OpSpec[] = [
    // ST1-ST4 BAS tight buffered serial front-end
    { id: 'e-op-01', name: 'Empiler 12 cellules en berceau', category: 'VA', stationId: 'e-st1', operatorId: 'e-op1', locationId: 'e-loc-rack', durSec: 12.0 },
    { id: 'e-op-02', name: 'Poser plaques bout isolantes', category: 'VA', stationId: 'e-st1', operatorId: 'e-op1', durSec: 8.5 },
    { id: 'e-op-03', name: 'Attente blocage tampon ST1->ST2', category: 'MUDA', stationId: 'e-st1', operatorId: 'e-op1', durSec: 6.2, mudaTagIds: ['muda-waiting'], mudaNote: 'Tampon BAS max=2 saturé' },
    { id: 'e-op-04', name: 'Presser module 8 kN (Auto)', category: 'MACHINE', stationId: 'e-st2', operatorId: 'e-op1', durSec: 14.0 },
    { id: 'e-op-05', name: 'Cercler & clipser tirants (masqué)', category: 'VA', stationId: 'e-st2', operatorId: 'e-op1', durSec: 9.2, maskedByMachineOpId: 'e-op-04' },
    { id: 'e-op-06', name: 'Poser collecteur busbars & NTC', category: 'VA', stationId: 'e-st3', operatorId: 'e-op2', durSec: 14.2, sop: { keyPoints: 'NTC plaquée avec pâte thermique', reasons: 'Mesure T° fiable', safetyNotes: 'Bracelet ESD', qualityCheck: 'Résistance NTC 10 kΩ', snapshotDataUrl: sopSvg('ST3 Busbars & NTC', 'E-SOP-03', 'Positionnement NTC + Busbar'), facesBlurred: true } },
    { id: 'e-op-07', name: 'Brosser plots Al avant soudure', category: 'NNVA', stationId: 'e-st3', operatorId: 'e-op2', durSec: 6.5 },
    { id: 'e-op-08', name: 'Chargement gabarit laser ST4', category: 'VA', stationId: 'e-st4', operatorId: 'e-op2', durSec: 5.5 },
    { id: 'e-op-09', name: 'Soudure laser 24 points busbar (Auto)', category: 'MACHINE', stationId: 'e-st4', operatorId: 'e-op2', durSec: 18.0 },
    { id: 'e-op-10', name: 'Inspection visuelle cordons (masqué)', category: 'NNVA', stationId: 'e-st4', operatorId: 'e-op2', durSec: 6.8, maskedByMachineOpId: 'e-op-09' },
    // T-Line OR Branch A (ST5-ST6)
    { id: 'e-op-11', name: 'Visser carte BMS esclave (Br A)', category: 'VA', stationId: 'e-st5', operatorId: 'e-op3', durSec: 16.5, mostCode: 'A1 B0 G1 A1 B0 P3 F6 A0' },
    { id: 'e-op-12', name: 'Clipser faisceau nappe (Br A)', category: 'VA', stationId: 'e-st5', operatorId: 'e-op3', durSec: 11.2 },
    { id: 'e-op-13', name: 'Sertir connecteur HV+ (Br A)', category: 'VA', stationId: 'e-st6', operatorId: 'e-op3', durSec: 13.8 },
    { id: 'e-op-14', name: 'Test continuité harnais (Br A)', category: 'NNVA', stationId: 'e-st6', operatorId: 'e-op3', durSec: 9.0 },
    // T-Line OR Branch B (ST7-ST8) linked to Branch A via sameProcessAsOpId
    { id: 'e-op-15', name: 'Visser carte BMS esclave (Br B)', category: 'VA', stationId: 'e-st7', operatorId: 'e-op4', durSec: 17.0, sameProcessAsOpId: 'e-op-11' },
    { id: 'e-op-16', name: 'Clipser faisceau nappe (Br B)', category: 'VA', stationId: 'e-st7', operatorId: 'e-op4', durSec: 11.4, sameProcessAsOpId: 'e-op-12' },
    { id: 'e-op-17', name: 'Sertir connecteur HV+ (Br B)', category: 'VA', stationId: 'e-st8', operatorId: 'e-op4', durSec: 14.1, sameProcessAsOpId: 'e-op-13' },
    { id: 'e-op-18', name: 'Test continuité harnais (Br B)', category: 'NNVA', stationId: 'e-st8', operatorId: 'e-op4', durSec: 9.2, sameProcessAsOpId: 'e-op-14' },
    // Parallel Twin Lines (ST9 vs ST10) with straddling OP5 and +22% Welch drift on ST10!
    { id: 'e-op-19', name: 'Poser module IGBT SiC (Jumelle A)', category: 'VA', stationId: 'e-st9', operatorId: 'e-op5', durSec: 18.0, sop: { keyPoints: 'Couple croix 4.5 Nm sur SiC', reasons: 'Contact thermique plaque froide', safetyNotes: 'Couple étalonné', qualityCheck: 'Courbe couple OK', snapshotDataUrl: sopSvg('ST9 Onduleur SiC', 'E-SOP-09', 'Serrage en croix 4.5 Nm'), facesBlurred: true } },
    { id: 'e-op-20', name: 'Souder barres DC-Link (Jumelle A)', category: 'VA', stationId: 'e-st9', operatorId: 'e-op5', durSec: 14.5 },
    { id: 'e-op-21', name: 'Fermer capot CEM (Jumelle A)', category: 'VA', stationId: 'e-st9', operatorId: 'e-op5', durSec: 9.5 },
    { id: 'e-op-22', name: 'Poser module IGBT SiC (Jumelle B - Dérive)', category: 'VA', stationId: 'e-st10', operatorId: 'e-op5', durSec: 22.8, sameProcessAsOpId: 'e-op-19', mudaTagIds: ['muda-motion'], mudaNote: 'OP5 à cheval A/B + outil usé', spikeCycle: 5, spikeExtraSec: 5.5 },
    { id: 'e-op-23', name: 'Souder barres DC-Link (Jumelle B)', category: 'VA', stationId: 'e-st10', operatorId: 'e-op6', durSec: 18.2, sameProcessAsOpId: 'e-op-20' },
    { id: 'e-op-24', name: 'Fermer capot CEM (Jumelle B)', category: 'VA', stationId: 'e-st10', operatorId: 'e-op6', durSec: 10.2, sameProcessAsOpId: 'e-op-21' },
    { id: 'e-op-25', name: 'Déplacement inter-lignes OP5 A<->B', category: 'MUDA', stationId: 'e-st10', operatorId: 'e-op5', durSec: 7.4, mudaTagIds: ['muda-motion'], mudaNote: 'Opérateur à cheval sur 2 lignes' },
    // Shared EOL Test Island (ST11-ST12)
    { id: 'e-op-26', name: 'Brancher câbles HV Hipot ST11', category: 'NNVA', stationId: 'e-st11', operatorId: 'e-op7', durSec: 7.2, ergo: { neck: 2, trunk: 2, legs: 1, force: 2, upperArm: 2, lowerArm: 2, wrist: 2, coupling: 1, activity: 0 } },
    { id: 'e-op-27', name: 'Test diélectrique Hipot 3.5 kV (Auto)', category: 'MACHINE', stationId: 'e-st11', operatorId: 'e-op7', durSec: 16.0 },
    { id: 'e-op-28', name: 'Coller étiquette code-barres EOL', category: 'NNVA', stationId: 'e-st11', operatorId: 'e-op7', durSec: 5.4, kaizenNote: 'Masquer derrière cycle Hipot ST11' },
    { id: 'e-op-29', name: 'Débrancher & transférer vers Burn-In', category: 'NNVA', stationId: 'e-st11', operatorId: 'e-op7', durSec: 5.0 },
    { id: 'e-op-30', name: 'Enclencher tiroir Burn-In ST12', category: 'VA', stationId: 'e-st12', operatorId: 'e-op7', durSec: 4.8 },
    { id: 'e-op-31', name: 'Cycle Burn-In puissance & ICT (Auto)', category: 'MACHINE', stationId: 'e-st12', operatorId: 'e-op7', durSec: 21.0 },
    { id: 'e-op-32', name: 'Préparer plateau expédition (à masquer)', category: 'NNVA', stationId: 'e-st12', operatorId: 'e-op7', durSec: 6.2, kaizenNote: 'Masquer derrière Burn-In ST12' },
    { id: 'e-op-33', name: 'Scanner sortie & validation MES', category: 'NNVA', stationId: 'e-st12', operatorId: 'e-op7', durSec: 4.0 },
    { id: 'e-op-34', name: 'Contrôle couple borne HV (1/3)', category: 'NNVA', stationId: 'e-st12', operatorId: 'e-op7', locationId: 'e-loc-qc', durSec: 6.9, maskedByMachineOpId: 'e-op-31', maskedEveryK: 3, maskedFrequencyRatio: 0.33 },
    { id: 'e-op-35', name: 'Purger défaut mineur connecteur', category: 'MUDA', stationId: 'e-st11', operatorId: 'e-op7', locationId: 'e-loc-qc', durSec: 4.5, mudaTagIds: ['muda-defects'], mudaNote: 'Pin tordue branche B' },
    { id: 'e-op-36', name: 'Tri bac cartes BMS vides', category: 'NNVA', stationId: 'e-st5', operatorId: 'e-op3', locationId: 'e-loc-rack', durSec: 3.9 },
    { id: 'e-op-37', name: 'Vérifier niveau pâte thermique', category: 'NNVA', stationId: 'e-st9', operatorId: 'e-op5', durSec: 3.4 },
    { id: 'e-op-38', name: 'Cycle auto presse clippage capot', category: 'MACHINE', stationId: 'e-st10', operatorId: 'e-op6', durSec: 11.0 },
    // 8 Off-cycle periodic ops
    { id: 'e-off-01', name: 'Approvisionner plateaux BMS Branche A/B', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-op3', locationId: 'e-loc-super', originStationId: 'e-st5', durSec: 80, piecesInterval: 45, mudaTagIds: ['muda-transport'], mudaNote: 'À déléguer au Water Spider' },
    { id: 'e-off-02', name: 'Réappro cartouches pâte thermique SiC', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-op5', locationId: 'e-loc-super', originStationId: 'e-st9', durSec: 90, piecesInterval: 60 },
    { id: 'e-off-03', name: 'Évacuer bacs rebuts connecteurs', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-ws1', locationId: 'e-loc-qc', originStationId: 'e-st11', durSec: 55, piecesInterval: 80 },
    { id: 'e-off-04', name: 'Nettoyer buse laser busbar ST4', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-op2', locationId: 'e-loc-tools', originStationId: 'e-st4', durSec: 75, piecesInterval: 100 },
    { id: 'e-off-05', name: 'Vérifier calibration banc Hipot', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-op7', locationId: 'e-loc-qc', originStationId: 'e-st11', durSec: 130, piecesInterval: 200 },
    { id: 'e-off-06', name: 'Approvisionner tirettes & visserie M5', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-ws1', locationId: 'e-loc-rack', originStationId: 'e-st1', durSec: 65, piecesInterval: 50 },
    { id: 'e-off-07', name: 'Contrôle couple visseuse Jumelle B', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-op6', locationId: 'e-loc-qc', originStationId: 'e-st10', durSec: 85, piecesInterval: 120 },
    { id: 'e-off-08', name: 'Audit ESD & sécurité HV équipe', category: 'NNVA', scope: 'off_cycle', operatorId: 'e-ws1', locationId: 'e-loc-tools', originStationId: 'e-st12', durSec: 210, timeIntervalSec: 28800 },
    // 9 SMED steps
    { id: 'e-sm-01', name: 'Préparer gabarits module 400V->800V', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'e-ws1', locationId: 'e-loc-tools', originStationId: 'e-st1', durSec: 95 },
    { id: 'e-sm-02', name: 'Précharger firmware BMS banc EOL', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 2, operatorId: 'e-op7', originStationId: 'e-st11', durSec: 70 },
    { id: 'e-sm-03', name: 'Arrêter presse & dépressuriser ST2', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'e-op1', originStationId: 'e-st2', durSec: 45 },
    { id: 'e-sm-04', name: 'Changer mors compression ST2', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'e-op1', originStationId: 'e-st2', durSec: 110 },
    { id: 'e-sm-05', name: 'Changer masque soudure laser ST4', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'e-op2', originStationId: 'e-st4', durSec: 95 },
    { id: 'e-sm-06', name: 'Permuter posages onduleur ST9/ST10', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'e-op5', originStationId: 'e-st9', durSec: 125 },
    { id: 'e-sm-07', name: 'Changer faisceau adaptateur Hipot ST11', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'e-op7', originStationId: 'e-st11', durSec: 60 },
    { id: 'e-sm-08', name: 'Valider programme laser & vision', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'e-op2', originStationId: 'e-st4', durSec: 40 },
    { id: 'e-sm-09', name: 'Contrôle première pièce module 800V', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'e-op7', locationId: 'e-loc-qc', originStationId: 'e-st12', durSec: 80 },
  ];

  const operations = buildOperationsFromSpecs(specs);
  const { observations, nextTakeSeq } = generateDeterministicObservations(
    'ge',
    'ge-vid-main',
    'ge-live-smed',
    specs,
    205,
    10,
  );

  const flowGroups: FlowGroup[] = [
    {
      id: 'e-fg-or',
      name: 'Ligne en T — Branches BMS A / B (OU)',
      kind: 'or_parallel',
      branches: [
        { id: 'e-fb-a', name: 'Branche A (ST5-ST6)', stationIds: ['e-st5', 'e-st6'], flowShare: 0.25 },
        { id: 'e-fb-b', name: 'Branche B (ST7-ST8)', stationIds: ['e-st7', 'e-st8'], flowShare: 0.25 },
      ],
    },
    {
      id: 'e-fg-twin',
      name: 'Lignes Jumelles Onduleur SiC (PALBP)',
      kind: 'or_parallel',
      branches: [
        { id: 'e-fb-tw1', name: 'Jumelle A (ST9)', stationIds: ['e-st9'], flowShare: 0.25 },
        { id: 'e-fb-tw2', name: 'Jumelle B (ST10)', stationIds: ['e-st10'], flowShare: 0.25 },
      ],
    },
  ];

  const buffers: WipBuffer[] = [
    { id: 'e-buf1', name: 'Tampon BAS Empilage->Presse', afterOperationId: 'e-op-03', fromStationId: 'e-st1', toStationId: 'e-st2', wipMin: 1, wipAvg: 2, wipMax: 2, maxCapacity: 2, transferBatchSize: 1, note: 'BAS très serré causant blocage amont' },
    { id: 'e-buf2', name: 'Tampon Presse->Busbar', afterOperationId: 'e-op-05', fromStationId: 'e-st2', toStationId: 'e-st3', wipMin: 1, wipAvg: 2, wipMax: 2, maxCapacity: 2, transferBatchSize: 1, note: 'Capacité limitée à 2 modules' },
    { id: 'e-buf3', name: 'Tampon Laser->Branches T', afterOperationId: 'e-op-10', fromStationId: 'e-st4', toStationId: 'e-st5', wipMin: 1, wipAvg: 2, wipMax: 2, maxCapacity: 2, transferBatchSize: 1, note: 'Découplage avant split OR' },
    { id: 'e-buf4', name: 'Tampon Convergence T->Îlot', afterOperationId: 'e-op-18', fromStationId: 'e-st8', toStationId: 'e-st11', wipMin: 1, wipAvg: 3, wipMax: 4, maxCapacity: 4, transferBatchSize: 1, note: 'Convergence branches A/B vers Hipot' },
    { id: 'e-buf5', name: 'Tampon Jumelles->Îlot', afterOperationId: 'e-op-25', fromStationId: 'e-st10', toStationId: 'e-st11', wipMin: 1, wipAvg: 3, wipMax: 4, maxCapacity: 4, transferBatchSize: 1, note: 'Attente test partagé' },
    { id: 'e-buf6', name: 'Tampon Hipot->Burn-In', afterOperationId: 'e-op-29', fromStationId: 'e-st11', toStationId: 'e-st12', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 3, transferBatchSize: 1, note: 'Inter-bancs EOL' },
  ];

  const layoutBlocks: LayoutBlock[] = [
    mkBlock('eb-st1', 'station', 'e-st1', 'ST1 Empil.', 2, 4, 6, 4, 'bottom', '#0369a1'),
    mkBlock('eb-st2', 'station', 'e-st2', 'ST2 Presse', 10, 4, 6, 4, 'bottom', '#0284c7'),
    mkBlock('eb-st3', 'station', 'e-st3', 'ST3 Busbar', 18, 4, 6, 4, 'bottom', '#0f766e'),
    mkBlock('eb-st4', 'station', 'e-st4', 'ST4 Laser', 26, 4, 6, 4, 'bottom', '#1746a2'),
    mkBlock('eb-st5', 'station', 'e-st5', 'ST5 Br.A1', 36, 2, 6, 4, 'bottom', '#1d4ed8'),
    mkBlock('eb-st6', 'station', 'e-st6', 'ST6 Br.A2', 44, 2, 6, 4, 'bottom', '#4338ca'),
    mkBlock('eb-st7', 'station', 'e-st7', 'ST7 Br.B1', 36, 14, 6, 4, 'top', '#6d28d9'),
    mkBlock('eb-st8', 'station', 'e-st8', 'ST8 Br.B2', 44, 14, 6, 4, 'top', '#7c3aed'),
    mkBlock('eb-st9', 'station', 'e-st9', 'ST9 Jum.A', 14, 22, 6, 4, 'top', '#b45309'),
    mkBlock('eb-st10', 'station', 'e-st10', 'ST10 Jum.B', 30, 22, 6, 4, 'top', '#d97706'),
    mkBlock('eb-st11', 'station', 'e-st11', 'ST11 Hipot', 52, 8, 6, 4, 'left', '#0d7f4d'),
    mkBlock('eb-st12', 'station', 'e-st12', 'ST12 BurnIn', 52, 18, 6, 4, 'left', '#475569'),
    mkBlock('eb-obs1', 'obstacle', undefined, 'Mur Technique', 22, 12, 10, 4, 'center', '#57534e'),
    mkBlock('eb-rack', 'location', 'e-loc-rack', 'Rack', 2, 30, 5, 3, 'top', '#b45309'),
    mkBlock('eb-buf', 'location', 'e-loc-buf', 'Tampon', 10, 30, 5, 3, 'top', '#0369a1', 6),
    mkBlock('eb-qc', 'location', 'e-loc-qc', 'QC', 20, 30, 5, 3, 'top', '#be185d'),
    mkBlock('eb-tools', 'location', 'e-loc-tools', 'Tools', 30, 30, 5, 3, 'top', '#4d7c0f'),
    mkBlock('eb-super', 'location', 'e-loc-super', 'Supermarché', 42, 30, 6, 3, 'top', '#6d28d9'),
  ];

  const scenarios: StaffingScenario[] = [
    { id: 'e-sc-6', name: 'Shojinka 6 opérateurs', operatorCount: 6, taktSeconds: 38, moves: { 'e-op-22': 'e-op6', 'e-op-25': 'e-ws1' } },
    { id: 'e-sc-7', name: 'Shojinka 7 opérateurs (Nominal 33 s)', operatorCount: 7, taktSeconds: 33, moves: { 'e-op-22': 'e-op6', 'e-op-25': 'e-ws1', 'e-off-01': 'e-ws1' } },
    { id: 'e-sc-8', name: 'Shojinka 8 opérateurs (Pointe 29 s)', operatorCount: 8, taktSeconds: 29, moves: { 'e-op-22': 'e-op6' } },
  ];

  const pdca = [
    mkPdca({
      id: 'e-pdca-1',
      title: 'Supprimer opérateur à cheval & aligner Jumelle B (Test Welch)',
      phase: 'D',
      source: 'yamazumi',
      operationIds: ['e-op-22', 'e-op-25'],
      reductionMode: 'pct',
      reductionValue: 25,
      capexCost: 18000,
      sharedGroupId: YOKOTEN_GROUPS.POKA_TORQUE_VISION,
      originStudyName: 'Demo E · Atelier 2 — Modules',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'e-pdca-2',
      title: 'Masquer étiquetage & préparation derrière Hipot / Burn-In',
      phase: 'D',
      source: 'gantt',
      operationIds: ['e-op-28', 'e-op-32'],
      reductionMode: 'pct',
      reductionValue: 90,
      capexCost: 2400,
    }),
    mkPdca({
      id: 'e-pdca-3',
      title: 'Activer boucle CONWIP W=15 & élargir tampons BAS (2 -> 5)',
      phase: 'D',
      source: 'vsm',
      operationIds: ['e-op-03'],
      reductionMode: 'pct',
      reductionValue: 80,
      capexCost: 6800,
      vsmEffect: { bufferId: 'e-buf1', targetWipAvg: 3 },
      sharedGroupId: YOKOTEN_GROUPS.CONWIP_SUPERVISION,
      originStudyName: 'Demo E · Atelier 2 — Modules',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'e-pdca-4',
      title: 'Déléguer approvisionnement BMS au Water Spider',
      phase: 'P',
      source: 'spaghetti',
      operationIds: ['e-off-01'],
      reductionMode: 'pct',
      reductionValue: 80,
      capexCost: 9200,
      sharedGroupId: YOKOTEN_GROUPS.WS_MILKRUN,
      originStudyName: 'Demo E · Atelier 2 — Modules',
      sharedCapex: true,
    }),
  ];

  return mkGigaBaseProject({
    id: DEMO_GIGA_E_ID,
    name: 'Demo E · Atelier 2 — Modules & Onduleur SiC',
    description: 'T0 : Ligne BAS serrée (max=2), Ligne en T (OR + îlot partagé), Jumelles PALBP (opérateur à cheval + dérive Welch +22%). Sim : Cellules U Shojinka, Bancs masqués, CONWIP W=15.',
    taktSeconds: 33,
    customerDemand: 720,
    stations,
    operators,
    locations,
    operations,
    observations,
    buffers,
    flowGroups,
    videos: [
      { id: 'ge-vid-main', name: 'Atelier 2 — Modules & SiC (10 cycles)', durationSec: 1800, fileName: 'giga-atelier2-modules.mp4', isSyntheticDemo: true },
      { id: 'ge-live-smed', name: 'SMED Live 400V -> 800V', durationSec: 900, fileName: 'live-smed-e', isSyntheticDemo: true, isLiveStopwatch: true },
    ],
    layoutBlocks,
    nextTakeSeq,
    kaizen: {
      ...defaultKaizen(),
      active: true,
      moves: { 'e-op-22': 'e-op6', 'e-op-25': 'e-ws1', 'e-off-01': 'e-ws1', 'e-op-32': 'e-ws1' },
      maskedOverrides: {
        'e-op-28': { machineOpId: 'e-op-27', ratio: 1 },
        'e-op-32': { machineOpId: 'e-op-31', ratio: 1 },
      },
      simConwipPallets: 15,
      vsmBufferOverrides: {
        'e-buf1': { maxCapacity: 5, wipMax: 5, wipAvg: 3 },
        'e-buf2': { maxCapacity: 5, wipMax: 5, wipAvg: 3 },
      },
      targetTimes: { 'e-op-22': 18.0, 'e-op-35': 0.8 },
      reductionPct: { 'e-op-35': 80, 'e-op-28': 100, 'e-op-32': 100 },
      mudaReductionPct: { 'muda-waiting': 80, 'muda-motion': 75 },
      scenarios,
      activeScenarioId: 'e-sc-7',
      pdca,
    },
  });
}
