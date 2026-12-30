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

export const DEMO_GIGA_H_ID = 'demo-giga-h';

/**
 * Demo H — Atelier 5 : Remanufacturing & Recyclage Batterie
 * T0 : #11 Arbre de désassemblage divergent (DLBP AND-Split), #6 Rabbit Chase (opérateurs en boucle longue), #4 Cellule L/U déséquilibrée (118s > 90s)
 * Sim : #8 Double branche diagnostique conditionnelle OR (70% rapide / 30% profond + Welch), #12 Démantèlement Bi-Face, #5 Banc décharge HV masqué
 */
export function buildDemoGigaH(): Project {
  const stations: Station[] = [
    { id: 'h-st1', name: 'ST1 Banc Décharge HV Régénératif', code: 'ST1', color: '#0369a1', order: 1 },
    { id: 'h-st2', name: 'ST2 Ouverture Couvercle & Joints', code: 'ST2', color: '#1746a2', order: 2 },
    { id: 'h-st3', name: 'ST3 Mise en Sécurité & Déconnexion HV', code: 'ST3', color: '#0f766e', order: 3 },
    { id: 'h-st4', name: 'ST4 Extraction Modules (Flux 1)', code: 'ST4', color: '#6d28d9', order: 4 },
    { id: 'h-st5', name: 'ST5 Tri & Nettoyage Modules (Flux 1)', code: 'ST5', color: '#7c3aed', order: 5 },
    { id: 'h-st6', name: 'ST6 Démontage BMS & Harnais (Flux 2)', code: 'ST6', color: '#b45309', order: 6 },
    { id: 'h-st7', name: 'ST7 Test Carte BMS Reman (Flux 2)', code: 'ST7', color: '#d97706', order: 7 },
    { id: 'h-st8', name: 'ST8 Tri Bac Al & Cuivre (Flux 3)', code: 'ST8', color: '#475569', order: 8 },
    { id: 'h-st9', name: 'ST9 Diagnostic Rapide EIS / SOH', code: 'ST9', color: '#0d7f4d', order: 9 },
    { id: 'h-st10', name: 'ST10 Cyclage Profond & Reconditionnement', code: 'ST10', color: '#c81e1e', order: 10 },
  ];

  const operators: Operator[] = [
    { id: 'h-op1', name: 'OP1 · Rabbit Chase 1', code: 'OP1', color: '#0369a1', role: 'line', defaultStationId: 'h-st1' },
    { id: 'h-op2', name: 'OP2 · Rabbit Chase 2', code: 'OP2', color: '#1746a2', role: 'line', defaultStationId: 'h-st2' },
    { id: 'h-op3', name: 'OP3 · Modules Flux 1', code: 'OP3', color: '#6d28d9', role: 'line', defaultStationId: 'h-st4' },
    { id: 'h-op4', name: 'OP4 · BMS Flux 2', code: 'OP4', color: '#b45309', role: 'line', defaultStationId: 'h-st6' },
    { id: 'h-op5', name: 'OP5 · Tri Al/Cu Flux 3', code: 'OP5', color: '#475569', role: 'line', defaultStationId: 'h-st8' },
    { id: 'h-op6', name: 'OP6 · Cellule Diag L/U', code: 'OP6', color: '#c81e1e', role: 'line', defaultStationId: 'h-st9' },
    { id: 'h-ws1', name: 'WS1 · Water Spider Reman', code: 'WS1', color: '#0f766e', role: 'support' },
  ];

  const locations: Location[] = [
    { id: 'h-loc-rack', name: 'Zone Quarantaine Packs Entrants', code: 'QUAR', kind: 'rack', isOffProcess: false, color: '#b45309' },
    { id: 'h-loc-buf', name: 'Tampon Décharge HV', code: 'BUF-HV', kind: 'buffer', isOffProcess: false, color: '#0369a1' },
    { id: 'h-loc-qc', name: 'Banc SOH & Sécurité', code: 'QC', kind: 'qc', isOffProcess: false, color: '#be185d' },
    { id: 'h-loc-scrap', name: 'Bennes Recyclage Al/Cu', code: 'SCRAP', kind: 'scrap', isOffProcess: true, color: '#475569' },
    { id: 'h-loc-tools', name: 'Outillage Isolé 1000V', code: 'TOOLS', kind: 'tool_board', isOffProcess: true, color: '#4d7c0f' },
  ];

  const sopSvg = (title: string, sub: string, hl: string) => makeGigaSopSvg(title, sub, '#0d7f4d', hl);

  const specs: OpSpec[] = [
    // ST1 Automated HV Discharge
    { id: 'h-op-01', name: 'Connecter câbles décharge HV régénérative', category: 'NNVA', stationId: 'h-st1', operatorId: 'h-op1', locationId: 'h-loc-rack', durSec: 16.0, sop: { keyPoints: 'VAT 0V vérifiée avant raccord', reasons: 'Sécurité ARC-Flash', safetyNotes: 'Écran facial + gants 1000V', qualityCheck: 'Tension résiduelle < 30V', snapshotDataUrl: sopSvg('ST1 Décharge HV', 'H-SOP-01', 'VAT + Décharge régénérative'), facesBlurred: true } },
    { id: 'h-op-02', name: 'Cycle décharge HV & récupération réseau (Auto)', category: 'MACHINE', stationId: 'h-st1', operatorId: 'h-op1', durSec: 42.0 },
    { id: 'h-op-03', name: 'Exporter télémétrie BMS historique (à masquer)', category: 'NNVA', stationId: 'h-st1', operatorId: 'h-op1', durSec: 12.0, kaizenNote: 'Masquer derrière décharge HV ST1' },
    { id: 'h-op-04', name: 'Étiqueter état initial pack (à masquer)', category: 'NNVA', stationId: 'h-st1', operatorId: 'h-op1', durSec: 8.5, kaizenNote: 'Masquer derrière décharge HV ST1' },
    // ST2-ST3 Rabbit Chase -> Bi-Face in Sim
    { id: 'h-op-05', name: 'Dévisser 28 vis couvercle côté Gauche', category: 'VA', stationId: 'h-st2', operatorId: 'h-op1', durSec: 26.0, ergo: { neck: 2, trunk: 3, legs: 2, force: 2, upperArm: 3, lowerArm: 2, wrist: 2, coupling: 1, activity: 1 } },
    { id: 'h-op-06', name: 'Découper cordon colle & lever couvercle', category: 'VA', stationId: 'h-st2', operatorId: 'h-op2', durSec: 22.0 },
    { id: 'h-op-07', name: 'Marche Rabbit Chase OP1 ST1->ST3', category: 'MUDA', stationId: 'h-st2', operatorId: 'h-op1', durSec: 14.0, mudaTagIds: ['muda-motion'], mudaNote: 'Boucle Rabbit Chase longue en T0' },
    { id: 'h-op-08', name: 'Débrancher MSD & busbars HV Gauche', category: 'VA', stationId: 'h-st3', operatorId: 'h-op1', durSec: 20.0, predecessorIds: ['h-op-06'] },
    { id: 'h-op-09', name: 'Débrancher BDU & busbars HV Droit', category: 'VA', stationId: 'h-st3', operatorId: 'h-op2', durSec: 21.0, predecessorIds: ['h-op-06'] },
    { id: 'h-op-10', name: 'Contrôle VAT absence tension (Auto)', category: 'MACHINE', stationId: 'h-st3', operatorId: 'h-op2', durSec: 15.0 },
    // Stream 1: Modules (ST4-ST5)
    { id: 'h-op-11', name: 'Déposer brides modules & extraire palonnier', category: 'VA', stationId: 'h-st4', operatorId: 'h-op3', durSec: 24.0, predecessorIds: ['h-op-08', 'h-op-09'] },
    { id: 'h-op-12', name: 'Décoller résidus Gap-Filler sous modules', category: 'NNVA', stationId: 'h-st4', operatorId: 'h-op3', durSec: 18.0 },
    { id: 'h-op-13', name: 'Inspection gonflement & fuite électrolyte', category: 'NNVA', stationId: 'h-st5', operatorId: 'h-op3', locationId: 'h-loc-qc', durSec: 15.0 },
    { id: 'h-op-14', name: 'Brosser bornes Al pour seconde vie', category: 'VA', stationId: 'h-st5', operatorId: 'h-op3', durSec: 16.0 },
    { id: 'h-op-15', name: 'Scanner QR module pour traçabilité', category: 'NNVA', stationId: 'h-st5', operatorId: 'h-op3', durSec: 6.5 },
    // Stream 2: BMS & Electronics (ST6-ST7)
    { id: 'h-op-16', name: 'Déposer cartes BMS & nappes mesures', category: 'VA', stationId: 'h-st6', operatorId: 'h-op4', durSec: 20.0, predecessorIds: ['h-op-08', 'h-op-09'] },
    { id: 'h-op-17', name: 'Extraire contacteurs HV & fusibles pyro', category: 'VA', stationId: 'h-st6', operatorId: 'h-op4', durSec: 17.5 },
    { id: 'h-op-18', name: 'Test fonctionnel carte BMS sur banc (Auto)', category: 'MACHINE', stationId: 'h-st7', operatorId: 'h-op4', durSec: 28.0 },
    { id: 'h-op-19', name: 'Reprogrammer EEPROM BMS (masqué)', category: 'VA', stationId: 'h-st7', operatorId: 'h-op4', durSec: 14.0, maskedByMachineOpId: 'h-op-18' },
    { id: 'h-op-20', name: 'Trier faisceaux Cu recyclage vs réemploi', category: 'NNVA', stationId: 'h-st7', operatorId: 'h-op4', locationId: 'h-loc-scrap', durSec: 11.0, maskedByMachineOpId: 'h-op-18', maskedEveryK: 2, maskedFrequencyRatio: 0.5 },
    // Stream 3: Tray Al & Copper Sorting (ST8)
    { id: 'h-op-21', name: 'Démonter circuit glycol & visserie', category: 'VA', stationId: 'h-st8', operatorId: 'h-op5', durSec: 22.0, predecessorIds: ['h-op-08', 'h-op-09'] },
    { id: 'h-op-22', name: 'Séparer barres Cu / bac Al vers bennes', category: 'VA', stationId: 'h-st8', operatorId: 'h-op5', locationId: 'h-loc-scrap', durSec: 24.0, mostCode: 'A3 B6 G3 A3 B0 P1 A0' },
    { id: 'h-op-23', name: 'Compacter résidus joints & plastiques', category: 'NNVA', stationId: 'h-st8', operatorId: 'h-op5', locationId: 'h-loc-scrap', durSec: 14.0 },
    // ST9-ST10 Diagnostic L/U Cell (Overloaded > 90s in T0 -> OR 70/30 split in Sim)
    { id: 'h-op-24', name: 'Connecter module sur banc EIS rapide ST9', category: 'NNVA', stationId: 'h-st9', operatorId: 'h-op6', durSec: 14.0 },
    { id: 'h-op-25', name: 'Spectroscopie impédance EIS 15s (Auto)', category: 'MACHINE', stationId: 'h-st9', operatorId: 'h-op6', durSec: 20.0 },
    { id: 'h-op-26', name: 'Validation rapide SOH >= 82% (Grade A)', category: 'VA', stationId: 'h-st9', operatorId: 'h-op6', durSec: 12.0, sop: { keyPoints: 'EIS < 1.8 mΩ -> Grade A direct', reasons: 'Éviter cyclage inutile de 70% modules', safetyNotes: 'Câbles Kelvin verrouillés', qualityCheck: 'SOH >= 82%', snapshotDataUrl: sopSvg('ST9 Diagnostic EIS', 'H-SOP-09', 'Tri rapide 70% vs Profond 30%'), facesBlurred: true } },
    { id: 'h-op-27', name: 'Transférer module vers cyclage profond ST10', category: 'NNVA', stationId: 'h-st10', operatorId: 'h-op6', durSec: 15.0, sameProcessAsOpId: 'h-op-24' },
    { id: 'h-op-28', name: 'Cycle charge/décharge complet SOH (Auto)', category: 'MACHINE', stationId: 'h-st10', operatorId: 'h-op6', durSec: 45.0 },
    { id: 'h-op-29', name: 'Conditionner module 2nde vie ou broyage', category: 'VA', stationId: 'h-st10', operatorId: 'h-op6', durSec: 22.0, sameProcessAsOpId: 'h-op-26' },
    { id: 'h-op-30', name: 'Saisir fiche défauts cellule L/U', category: 'MUDA', stationId: 'h-st10', operatorId: 'h-op6', durSec: 14.0, mudaTagIds: ['muda-overprocessing'], mudaNote: '100% modules envoyés en test profond', spikeCycle: 4, spikeExtraSec: 15.0 },
    { id: 'h-op-31', name: 'Attente libération banc cyclage ST10', category: 'MUDA', stationId: 'h-st9', operatorId: 'h-op6', durSec: 18.0, mudaTagIds: ['muda-waiting'], mudaNote: 'Goulot cyclage 100% des modules' },
    { id: 'h-op-32', name: 'Nettoyer gorges étanchéité bac réemployable', category: 'VA', stationId: 'h-st8', operatorId: 'h-op5', durSec: 16.0 },
    { id: 'h-op-33', name: 'Contrôle isolement module 500V (1/3 masqué)', category: 'NNVA', stationId: 'h-st9', operatorId: 'h-op6', durSec: 15.0, maskedByMachineOpId: 'h-op-25', maskedEveryK: 3, maskedFrequencyRatio: 0.33 },
    { id: 'h-op-34', name: 'Emballer carte BMS validée ESD', category: 'VA', stationId: 'h-st7', operatorId: 'h-op4', durSec: 9.5 },
    { id: 'h-op-35', name: 'Peser lot cuivre pur récupéré', category: 'NNVA', stationId: 'h-st8', operatorId: 'h-op5', locationId: 'h-loc-scrap', durSec: 8.0 },
    { id: 'h-op-36', name: 'Vérifier température cellules post-extraction', category: 'NNVA', stationId: 'h-st4', operatorId: 'h-op3', durSec: 7.5 },
    { id: 'h-op-37', name: 'Déplacer bac vide vers zone lavage', category: 'NNVA', stationId: 'h-st8', operatorId: 'h-op5', durSec: 9.0 },
    // 7 Off-cycle periodic ops
    { id: 'h-off-01', name: 'Évacuer bennes Al/Cu pleines', category: 'NNVA', scope: 'off_cycle', operatorId: 'h-ws1', locationId: 'h-loc-scrap', originStationId: 'h-st8', durSec: 140, piecesInterval: 25 },
    { id: 'h-off-02', name: 'Contrôle caméra thermique quarantaine', category: 'NNVA', scope: 'off_cycle', operatorId: 'h-ws1', locationId: 'h-loc-rack', originStationId: 'h-st1', durSec: 95, piecesInterval: 15 },
    { id: 'h-off-03', name: 'Remplacer lames découpe colle ST2', category: 'NNVA', scope: 'off_cycle', operatorId: 'h-op2', locationId: 'h-loc-tools', originStationId: 'h-st2', durSec: 80, piecesInterval: 30 },
    { id: 'h-off-04', name: 'Calibration analyseur EIS ST9', category: 'NNVA', scope: 'off_cycle', operatorId: 'h-op6', locationId: 'h-loc-qc', originStationId: 'h-st9', durSec: 120, piecesInterval: 60 },
    { id: 'h-off-05', name: 'Approvisionner bacs ESD modules 2nde vie', category: 'NNVA', scope: 'off_cycle', operatorId: 'h-ws1', locationId: 'h-loc-buf', originStationId: 'h-st5', durSec: 75, piecesInterval: 20 },
    { id: 'h-off-06', name: 'Vider aspirateur poussières Gap-Filler', category: 'NNVA', scope: 'off_cycle', operatorId: 'h-op3', locationId: 'h-loc-scrap', originStationId: 'h-st4', durSec: 110, piecesInterval: 40 },
    { id: 'h-off-07', name: 'Audit sécurité EPI 1000V & extincteurs', category: 'NNVA', scope: 'off_cycle', operatorId: 'h-ws1', locationId: 'h-loc-tools', originStationId: 'h-st3', durSec: 210, timeIntervalSec: 28800 },
    // 9 SMED steps (changeover pack OEM A -> OEM B)
    { id: 'h-sm-01', name: 'Préparer harnais décharge HV OEM B', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'h-ws1', locationId: 'h-loc-tools', originStationId: 'h-st1', durSec: 85 },
    { id: 'h-sm-02', name: 'Précharger profil EIS modules OEM B', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 2, operatorId: 'h-op6', originStationId: 'h-st9', durSec: 60 },
    { id: 'h-sm-03', name: 'Mettre en sécurité banc décharge ST1', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'h-op1', originStationId: 'h-st1', durSec: 50 },
    { id: 'h-sm-04', name: 'Changer brides maintien pack ST2', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'h-op2', originStationId: 'h-st2', durSec: 115 },
    { id: 'h-sm-05', name: 'Changer ventouses palonnier modules ST4', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'h-op3', originStationId: 'h-st4', durSec: 130 },
    { id: 'h-sm-06', name: 'Permuter connecteur test BMS ST7', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'h-op4', originStationId: 'h-st7', durSec: 70 },
    { id: 'h-sm-07', name: 'Régler berceau diagnostic EIS ST9/ST10', category: 'VA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 1, operatorId: 'h-op6', originStationId: 'h-st9', durSec: 85 },
    { id: 'h-sm-08', name: 'Vérifier test isolement à vide', category: 'NNVA', scope: 'off_cycle', smedType: 'internal', smedCrewIndex: 2, operatorId: 'h-op1', originStationId: 'h-st1', durSec: 40 },
    { id: 'h-sm-09', name: 'Valider premier module OEM B recyclé', category: 'NNVA', scope: 'off_cycle', smedType: 'external', smedCrewIndex: 1, operatorId: 'h-op6', locationId: 'h-loc-qc', originStationId: 'h-st9', durSec: 90 },
  ];

  const operations = buildOperationsFromSpecs(specs);
  const { observations, nextTakeSeq } = generateDeterministicObservations(
    'gh',
    'gh-vid-main',
    'gh-live-smed',
    specs,
    508,
    10,
  );

  const flowGroupsT0: FlowGroup[] = [
    {
      id: 'h-fg-dlbp',
      name: 'Arbre Désassemblage Divergent (DLBP 3 Flux)',
      kind: 'and_assembly',
      branches: [
        { id: 'h-fb-mod', name: 'Flux 1 · Modules', stationIds: ['h-st4', 'h-st5'], qtyPerUnit: 1 },
        { id: 'h-fb-bms', name: 'Flux 2 · BMS', stationIds: ['h-st6', 'h-st7'], qtyPerUnit: 1 },
        { id: 'h-fb-tray', name: 'Flux 3 · Bac Al/Cu', stationIds: ['h-st8'], qtyPerUnit: 1 },
      ],
    },
  ];

  const simFlowGroups: FlowGroup[] = [
    ...flowGroupsT0,
    {
      id: 'h-fg-or-diag',
      name: 'Diagnostic Conditionnel EIS (70%) vs Profond (30%)',
      kind: 'or_parallel',
      branches: [
        { id: 'h-fb-eis', name: 'EIS Rapide (70%)', stationIds: ['h-st9'], flowShare: 0.7 },
        { id: 'h-fb-deep', name: 'Cyclage Profond (30%)', stationIds: ['h-st10'], flowShare: 0.3 },
      ],
    },
  ];

  const buffers: WipBuffer[] = [
    { id: 'h-buf1', name: 'Tampon Décharge HV -> Ouverture', afterOperationId: 'h-op-04', fromStationId: 'h-st1', toStationId: 'h-st2', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 3, transferBatchSize: 1, locationId: 'h-loc-buf', note: 'Sortie décharge sécurisée' },
    { id: 'h-buf2', name: 'Tampon Sécurité -> Split 3 Flux', afterOperationId: 'h-op-10', fromStationId: 'h-st3', toStationId: 'h-st4', wipMin: 1, wipAvg: 2, wipMax: 3, maxCapacity: 3, transferBatchSize: 1, note: 'Découplage DLBP' },
    { id: 'h-buf3', name: 'File Modules -> Diagnostic EIS', afterOperationId: 'h-op-15', fromStationId: 'h-st5', toStationId: 'h-st9', wipMin: 1, wipAvg: 4, wipMax: 6, maxCapacity: 6, transferBatchSize: 1, note: 'Accumulation avant diagnostic' },
    { id: 'h-buf4', name: 'Tampon EIS -> Cyclage Profond', afterOperationId: 'h-op-26', fromStationId: 'h-st9', toStationId: 'h-st10', wipMin: 1, wipAvg: 3, wipMax: 5, maxCapacity: 5, transferBatchSize: 1, note: 'File goulot ST10 en T0' },
  ];

  const layoutBlocks: LayoutBlock[] = [
    mkBlock('hb-st1', 'station', 'h-st1', 'ST1 Décharge', 2, 4, 6, 4, 'bottom', '#0369a1'),
    mkBlock('hb-st2', 'station', 'h-st2', 'ST2 Couverc.', 12, 4, 6, 4, 'bottom', '#1746a2'),
    mkBlock('hb-st3', 'station', 'h-st3', 'ST3 Sécu HV', 22, 4, 6, 4, 'bottom', '#0f766e'),
    mkBlock('hb-st4', 'station', 'h-st4', 'ST4 Mod.1', 34, 2, 6, 4, 'bottom', '#6d28d9'),
    mkBlock('hb-st5', 'station', 'h-st5', 'ST5 Mod.2', 42, 2, 6, 4, 'bottom', '#7c3aed'),
    mkBlock('hb-st6', 'station', 'h-st6', 'ST6 BMS.1', 34, 12, 6, 4, 'top', '#b45309'),
    mkBlock('hb-st7', 'station', 'h-st7', 'ST7 BMS.2', 42, 12, 6, 4, 'top', '#d97706'),
    mkBlock('hb-st8', 'station', 'h-st8', 'ST8 Tri Al/Cu', 34, 22, 6, 4, 'top', '#475569'),
    mkBlock('hb-st9', 'station', 'h-st9', 'ST9 EIS 70%', 52, 4, 6, 4, 'left', '#0d7f4d'),
    mkBlock('hb-st10', 'station', 'h-st10', 'ST10 Cycl.30%', 52, 16, 6, 4, 'left', '#c81e1e'),
    mkBlock('hb-obs1', 'obstacle', undefined, 'Mur Sécurité HV', 28, 10, 3, 14, 'center', '#57534e'),
    mkBlock('hb-rack', 'location', 'h-loc-rack', 'Quarantaine', 2, 30, 5, 3, 'top', '#b45309'),
    mkBlock('hb-buf', 'location', 'h-loc-buf', 'Tampon HV', 12, 30, 5, 3, 'top', '#0369a1', 6),
    mkBlock('hb-qc', 'location', 'h-loc-qc', 'Banc SOH', 22, 30, 5, 3, 'top', '#be185d'),
    mkBlock('hb-scrap', 'location', 'h-loc-scrap', 'Bennes Al/Cu', 34, 30, 6, 3, 'top', '#475569'),
    mkBlock('hb-tools', 'location', 'h-loc-tools', 'EPI 1000V', 46, 30, 5, 3, 'top', '#4d7c0f'),
  ];

  const simLayoutBlocks: LayoutBlock[] = [
    ...layoutBlocks.slice(0, 1),
    mkBlock('hb-st2', 'station', 'h-st2', 'ST2 BiFace', 10, 4, 6, 4, 'bottom', '#1746a2'),
    mkBlock('hb-st3', 'station', 'h-st3', 'ST3 BiFace', 18, 4, 6, 4, 'bottom', '#0f766e'),
    ...layoutBlocks.slice(3),
  ];

  const pdca = [
    mkPdca({
      id: 'h-pdca-1',
      title: 'Routage conditionnel EIS 70% / Cyclage Profond 30% (OR)',
      phase: 'D',
      source: 'yamazumi',
      operationIds: ['h-op-30', 'h-op-31'],
      reductionMode: 'pct',
      reductionValue: 85,
      capexCost: 18000,
      sharedGroupId: YOKOTEN_GROUPS.POKA_TORQUE_VISION,
      originStudyName: 'Demo H · Atelier 5 — Remanufacturing',
      sharedCapex: true,
    }),
    mkPdca({
      id: 'h-pdca-2',
      title: 'Passer ST2-ST3 en démantelement Bi-Face & stopper Rabbit Chase',
      phase: 'D',
      source: 'spaghetti',
      operationIds: ['h-op-07'],
      reductionMode: 'pct',
      reductionValue: 85,
      capexCost: 3500,
    }),
    mkPdca({
      id: 'h-pdca-3',
      title: 'Masquer export télémétrie & étiquetage derrière décharge HV ST1',
      phase: 'D',
      source: 'gantt',
      operationIds: ['h-op-03', 'h-op-04'],
      reductionMode: 'pct',
      reductionValue: 90,
      capexCost: 1200,
    }),
  ];

  return mkGigaBaseProject({
    id: DEMO_GIGA_H_ID,
    name: 'Demo H · Atelier 5 — Remanufacturing & Recyclage Batterie',
    description: 'T0 : Arbre DLBP AND-Split, Rabbit Chase boucle longue, Cellule L/U déséquilibrée (118s > 90s). Sim : Double branche OR (70/30), Démantèlement Bi-Face, Décharge HV masquée.',
    taktSeconds: 90,
    customerDemand: 260,
    stations,
    operators,
    locations,
    operations,
    observations,
    buffers,
    flowGroups: flowGroupsT0,
    videos: [
      { id: 'gh-vid-main', name: 'Atelier 5 — Remanufacturing (10 cycles)', durationSec: 1800, fileName: 'giga-atelier5-reman.mp4', isSyntheticDemo: true },
      { id: 'gh-live-smed', name: 'SMED Live OEM A -> OEM B', durationSec: 900, fileName: 'live-smed-h', isSyntheticDemo: true, isLiveStopwatch: true },
    ],
    layoutBlocks,
    nextTakeSeq,
    kaizen: {
      ...defaultKaizen(),
      active: true,
      simWorkMode: { 'h-st2': 'multi_manned', 'h-st3': 'multi_manned' },
      simFlowGroups,
      simRoutingShare: { 'h-op-27': 0.3, 'h-op-28': 0.3, 'h-op-29': 0.3 },
      maskedOverrides: {
        'h-op-03': { machineOpId: 'h-op-02', ratio: 1 },
        'h-op-04': { machineOpId: 'h-op-02', ratio: 1 },
      },
      moves: { 'h-op-06': 'h-op2', 'h-op-08': 'h-op1', 'h-op-09': 'h-op2' },
      layoutBlocks: simLayoutBlocks,
      mudaReductionPct: { 'muda-waiting': 80, 'muda-motion': 80, 'muda-overprocessing': 75 },
      pdca,
    },
  });
}
