import type { GigaDemoMeta } from './shared';

export { buildDemoGigaD, DEMO_GIGA_D_ID } from './demoD_cells';
export { buildDemoGigaE, DEMO_GIGA_E_ID } from './demoE_modules';
export { buildDemoGigaF, DEMO_GIGA_F_ID } from './demoF_stator';
export { buildDemoGigaG, DEMO_GIGA_G_ID } from './demoG_pack';
export { buildDemoGigaH, DEMO_GIGA_H_ID } from './demoH_reman';
export type { GigaDemoMeta } from './shared';

export const GIGAFACTORY_DEMOS: GigaDemoMeta[] = [
  {
    variant: 'd',
    id: 'demo-giga-d',
    titleFr: 'Demo D · Atelier 1 — Cellules & Thermique',
    titleEn: 'Demo D · Workshop 1 — Cells & Thermal',
    t0SummaryFr: 'Four Batch 10 · Chaku-Chaku · CONWIP W=5',
    t0SummaryEn: 'Batch 10 Oven · Chaku-Chaku · CONWIP W=5',
    simSummaryFr: 'Cellule U + Water Spider · Finition ×2 · CONWIP W₀=13',
    simSummaryEn: 'Balanced U-Cell + WS · Finishing ×2 · CONWIP W₀=13',
  },
  {
    variant: 'e',
    id: 'demo-giga-e',
    titleFr: 'Demo E · Atelier 2 — Modules & Onduleur SiC',
    titleEn: 'Demo E · Workshop 2 — Modules & SiC Inverter',
    t0SummaryFr: 'Ligne BAS (max=2) · Ligne en T · Jumelles Welch',
    t0SummaryEn: 'Tight BAS (max=2) · T-Line · Welch Twin Lines',
    simSummaryFr: 'Cellules U Shojinka · Bancs masqués · CONWIP W=15',
    simSummaryEn: 'Shojinka U-Cells · Masked Test · CONWIP W=15',
  },
  {
    variant: 'f',
    id: 'demo-giga-f',
    titleFr: 'Demo F · Atelier 3 — Stator, Rotor & Carter',
    titleEn: 'Demo F · Workshop 3 — Stator, Rotor & Housing',
    t0SummaryFr: 'Ligne Y (ET) · Soudure ×3 · Baies fixes ×4',
    t0SummaryEn: 'Y-Line (AND) · Laser ×3 · Fixed Bays ×4',
    simSummaryFr: 'Mariage Bi-Face CPM · NVH OR · Kitting optimisé',
    simSummaryEn: 'Bi-Face CPM Marriage · Balanced OR · Kitting Buffers',
  },
  {
    variant: 'g',
    id: 'demo-giga-g',
    titleFr: 'Demo G · Atelier 4 — Pack Final Multi-Variantes',
    titleEn: 'Demo G · Workshop 4 — Multi-Variant Pack Final',
    t0SummaryFr: 'Ligne droite · Bi-Face · Mixed-Model + Retouche 14%',
    t0SummaryEn: 'Paced Line · Bi-Face · Mixed-Model + 14% Rework',
    simSummaryFr: 'CONWIP W=14 · Bucket Brigades (⇄) · Hélium ×2 (2%)',
    simSummaryEn: 'CONWIP W=14 · Bucket Brigades (⇄) · Helium ×2 (2%)',
  },
  {
    variant: 'h',
    id: 'demo-giga-h',
    titleFr: 'Demo H · Atelier 5 — Remanufacturing & Recyclage',
    titleEn: 'Demo H · Workshop 5 — Remanufacturing & Recycling',
    t0SummaryFr: 'Arbre DLBP (ET) · Rabbit Chase · Cellule L/U',
    t0SummaryEn: 'DLBP Tree (AND) · Rabbit Chase · Unbalanced L/U',
    simSummaryFr: 'Diag OR (70/30) · Bi-Face · Décharge HV masquée',
    simSummaryEn: 'OR Diag (70/30) · Bi-Face · Masked HV Discharge',
  },
];
