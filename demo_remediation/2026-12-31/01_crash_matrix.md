# Matrice de Crash-Test des Démos Intégrées — Phase 1A (Lecture Seule)

- **Date d'audit** : `2026-12-31`
- **Périmètre** : `ALL_BUILTIN_DEMOS` (8 démos intégrées recensées dans `src/data/`).
  - Note : `AeroDrive_e-Axle_800V_Mulhouse` a été renommée en `demo-edrive-800v` (`buildDemoEDrive` / alias `buildDemoAeroDrive` dans `src/data/demoEDrive.ts`).
- **Script déterministe** : `demo_remediation/2026-12-31/audit_demos.ts` → `demo_remediation/2026-12-31/audit_raw_output.json`
- **Mode** : Lecture seule stricte (`0` modification sur `src/`, tests ou documentation).

---

## 1. Inventaire Exécutif (8 Démos Intégrées)

| Clé | ID Projet | Source | Stations / Ops / Obs / PDCA | FATAL | INCOHÉRENT | IRRÉALISTE | VARIABILITÉ_VOULUE |
|---|---|---|---|---:|---:|---:|---:|
| **Demo A** (E-Drive 800V) | `demo-edrive-800v` | `src/data/demoEDrive.ts` | 6 / 42 / 210 / 17 | **0** | 5 | 2 | 6 |
| **Demo B** (Line A) | `demo-line-a` | `src/data/demoProject.ts` | 4 / 14 / 155 / 0 | **0** | 3 | 0 | 3 |
| **Demo C** (EV-Pack 400V) | `demo-ev-pack-400v` | `src/data/demoEvPack.ts` | 3 / 19 / 63 / 11 | **0** | 2 | 1 | 2 |
| **Demo D** (Giga Atelier 1) | `demo-giga-d` | `src/data/demoGigafactory/demoD_cells.ts` | 11 / 51 / 382 / 4 | **45** | 5 | 5 | 2 |
| **Demo E** (Giga Atelier 2) | `demo-giga-e` | `src/data/demoGigafactory/demoE_modules.ts` | 12 / 55 / 414 / 4 | **4** | 10 | 3 | 1 |
| **Demo F** (Giga Atelier 3) | `demo-giga-f` | `src/data/demoGigafactory/demoF_stator.ts` | 11 / 54 / 404 / 4 | **36** | 6 | 5 | 1 |
| **Demo G** (Giga Atelier 4) | `demo-giga-g` | `src/data/demoGigafactory/demoG_pack.ts` | 11 / 56 / 416 / 4 | **15** | 10 | 5 | 1 |
| **Demo H** (Giga Atelier 5) | `demo-giga-h` | `src/data/demoGigafactory/demoH_reman.ts` | 10 / 53 / 402 / 3 | **13** | 10 | 3 | 1 |
| **TOTAL** | — | — | — | **113** | **51** | **24** | **17** |

> **Constat transversal positif** : `INV-01` (intégrité des IDs cœur), `INV-02` (présence des stations cycliques dans `layout.blocks`), `INV-05` (somme `flowShare = 1` sur `or_parallel`, 0 référence croisée sur branches `bis`, 0 gridlock DES), `INV-08` (Basic MOST : `ed-o14 = 150 TMU = 5.40s`, `e-op-11/g-op-11 = 120 TMU = 4.32s`, `f-op-02 = 110 TMU = 3.96s`, `h-op-22 = 160 TMU = 5.76s`), `INV-09` (somme `mixPct = 100%`) et idempotence de `sanitizeProject()` sont **100 % conformes** sur les 8 démos.

---

## 2. Conflits Métier à Arbitrer (`ESCALATE_CONFLICT`)

| ID | Démos impactées | Contradiction constatée | Options d'arbitrage |
|---|---|---|---|
| **ESC-01 (Takt vs OEE)** | `demo-line-a`, `demo-giga-d`, `demo-giga-e`, `demo-giga-f`, `demo-giga-g`, `demo-giga-h` | Le moteur `computeTakt()` en mode `calculated` calcule `Takt = netShiftSec / demandPerShift` (**sans OEE**), alors que `Demo E/F/G` fixent `taktSeconds = 33s / 66s / 66s` en `mode: 'direct'` qui correspond exactement à `(netShiftSec * oeePct) / demandPerShift` (`OEE = 88%`), et `Demo B/D/H` ont des valeurs `taktSeconds` (`25s`, `28s`, `90s`) ne correspondant ni à `net/dps` (`33.75s`, `37.50s`, `103.85s`) ni à `(net*OEE)/dps` (`28.69s`, `33.00s`, `91.38s`). | **Option A** : Aligner toutes les démos sur la formule Lean/ISO (`Takt = Temps net / Demande`, sans OEE ; l'OEE reste dans Capacity). **Option B** : Introduire un « Takt effectif avec OEE » explicite dans `TaktConfig`. |
| **ESC-02 (`simLink` SMED)** | `demo-edrive-800v` (`ed-pdca-smed-crew2`, `ed-pdca-smed-crew3`, `ed-pdca-smed-stream`) | `SmedView.tsx` crée des `simLink` avec `refId = opId`, alors que `Demo A` utilise des marqueurs symboliques `'crew2'`, `'crew3'`, `'streamline'`. | Conserver les marqueurs symboliques dans le contrat `PdcaSimLink` ou pointer vers l'`opId` pilote du lot SMED. |

---

## 3. Matrices Détaillées par Démo

### 3.1 Demo A — E-Drive 800V (`demo-edrive-800v`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-01` | `pdca:ed-pdca-smed-crew2`, `ed-pdca-smed-crew3`, `ed-pdca-smed-stream` | `simLink.kind='smed'` avec `refId='crew2'`, `'crew3'`, `'streamline'` (non résolus comme `opId`) | `INCOHÉRENT` | `ESCALATE_CONFLICT` (ESC-02) : valider convention `refId` SMED ou lier à un `opId` |
| `INV-04` | `project:demo-edrive-800v` | Builder brut sans `takeSeq`/`nextTakeSeq` (`0/210` obs ancrées avant `sanitizeProject`) | `INCOHÉRENT` | Pré-ancrer `takeSeq`/`takeCode`/`nextTakeSeq` dans le builder ou documenter l'ancrage à l'ouverture |
| `INV-04` | `description:demo-edrive-800v` | `description` annonce `3 recurring Muda+Note groups` et `~215 obs` vs `4` groupes réels et `210` obs | `INCOHÉRENT` | Aligner le texte descriptif sur `4` groupes et `210` obs |
| `INV-06` | `op:ed-o9`, `op:ed-o12` | `0/14` obs chevauchent leur machine cible (`ed-o8` et `ed-o11`, 14 obs chacune) sur la même vidéo | `IRRÉALISTE` | Aligner les horodatages de `ed-o9`/`ed-o12` dans la fenêtre machine `ed-o8`/`ed-o11` |
| `INV-09` | `buffer:ed-buf1` | Débordement T0 : `wipAvg=28`, `wipMax=38 > maxCapacity=20` \| **Brut → Simulé** : `28 → 10` (`ΔWIP=18`, gain exact `2531.25 s` = `42.19 min`) | `VARIABILITÉ_VOULUE` | Préserver (cas pédagogique T0 résorbé en T1) |
| `INV-10` | `demo-edrive-800v` | 2 `segmentGroupId`, `ed-o15 (batch x4)`, 1 prise exclue, 5 outliers Tukey/Grubbs, `ed-o14` Basic MOST `N=0` (`150 TMU = 5.40 s`) | `VARIABILITÉ_VOULUE` | Préserver intact |

### 3.2 Demo B — Assembly Line (`demo-line-a`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-03` | `vidOp:demo-video::op3` | `6` chevauchements non déclarés (ex. `obs-pack-3 [125.99..153.56]` vs `obs-inspect-4 [145.00..150.43]`) | `INCOHÉRENT` | Décaler les horodatages de `pack` par lot de 4 pour supprimer les chevauchements avec `inspect` |
| `INV-04` | `project:demo-line-a` | Builder brut sans `takeSeq`/`nextTakeSeq` (`0/155` obs ancrées avant `sanitizeProject`) | `INCOHÉRENT` | Pré-ancrer `takeSeq`/`takeCode`/`nextTakeSeq` |
| `INV-07` | `takt:demo-line-a` | `mode='direct'`, `taktSeconds=25s` vs `net/dps=33.75s` (sans OEE) et `28.69s` (OEE 85%) | `INCOHÉRENT` | `ESCALATE_CONFLICT` (ESC-01) |
| `INV-09` | `buffer:buf2` | `wipMax=14 > maxCapacity=12` (`wipAvg=6`) \| **Brut → Simulé** : `6 → non overridé` | `VARIABILITÉ_VOULUE` | Préserver (débordement pic pédagogique) |
| `INV-10` | `demo-line-a` | `pack (batch x4)`, 7 outliers Tukey/Grubbs | `VARIABILITÉ_VOULUE` | Préserver intact |

### 3.3 Demo C — EV-Pack Module 400V (`demo-ev-pack-400v`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-04` | `project:demo-ev-pack-400v` | Builder brut sans `takeSeq`/`nextTakeSeq` (`0/63` obs ancrées avant `sanitizeProject`) | `INCOHÉRENT` | Pré-ancrer `takeSeq`/`takeCode`/`nextTakeSeq` |
| `INV-05` | `MathConsistency:T1` | Alerte DES T1 : `DES_vs_Ana = 13.1%` (`anaTph=21.44/h` vs `desFinTph=24.25/h`, `Little=0.0%`) | `INCOHÉRENT` | Vérifier cohérence goulot analytique vs DES T1 (masquage/marche) |
| `INV-06` | `op:o8` | `0/5` obs chevauchent machine `o7` (`5` obs) sur `ev-vid1` | `IRRÉALISTE` | Recaler les horodatages de `o8` pendant `o7` |
| `INV-09` | `buffer:buf1` | Débordement T0 : `wipAvg=42`, `wipMax=60 > maxCapacity=20` \| **Brut → Simulé** : `42 → 20` via `ev-pdca-vsm` (`ΔWIP=22`, gain exact `4242.86 s` = `70.71 min`) | `VARIABILITÉ_VOULUE` | Préserver (cas pédagogique T0) |
| `INV-10` | `demo-ev-pack-400v` | 1 outlier Tukey/Grubbs | `VARIABILITÉ_VOULUE` | Préserver intact |

### 3.4 Demo D — Giga Atelier 1 : Cellules & Thermique (`demo-giga-d`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-03` | `obs:gd-obs-339` (+44 obs) | `45` observations dépassent `gd-vid-main.durationSec = 1800s` (jusqu'à `1864.21s`+) | `FATAL` | Étendre `gd-vid-main.durationSec` au-delà de `max(endSec)` ou compresser la timeline |
| `INV-03` | `vidOp:gd-vid-main::d-op1`, `d-op4` | `24` chevauchements non déclarés (`18` sur `d-op1`, `6` sur `d-op4`, ex. `gd-obs-77` vs `gd-obs-4`) | `INCOHÉRENT` | Sérialiser les horodatages par opérateur dans `shared.ts` |
| `INV-05` | `MathConsistency:T0`, `T1` | T0 : `Little=3.1%`, `DES_vs_Ana=8.9%` ; T1 : `DES_vs_Ana=25.0%` (`anaTph` vs `desFinTph`) | `INCOHÉRENT` | Calibrer buffers/temps DES pour passer sous les seuils |
| `INV-06` | `d-op-12`, `16`, `17`, `20`, `24` | `0/10` obs chevauchent leur machine cible (`d-op-11/15/19/23`) sur `gd-vid-main` | `IRRÉALISTE` | Aligner horodatages masqués dans la fenêtre machine |
| `INV-07` | `takt:demo-giga-d` | `mode='direct'`, `taktSeconds=28s` vs `37.50s` (sans OEE) et `33.00s` (OEE 88%) | `INCOHÉRENT` | `ESCALATE_CONFLICT` (ESC-01) |
| `INV-10` | `demo-giga-d` | `6` ops en lot (`d-op-01..06`, `batch x10`) + 5 outliers Tukey/Grubbs | `VARIABILITÉ_VOULUE` | Préserver intact |

### 3.5 Demo E — Giga Atelier 2 : Modules & Onduleur SiC (`demo-giga-e`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-03` | `obs:ge-obs-411..414` | `4` obs SMED (`925.18s..1106.45s`) dépassent `ge-live-smed.durationSec = 900s` | `FATAL` | Étendre `ge-live-smed.durationSec >= 1110s` |
| `INV-03` | `vidOp:ge-vid-main::e-op2,3,5,6,7`, `ge-live-smed::e-op7` | `52` chevauchements non déclarés sur 6 couples `(videoId, operatorId)` | `INCOHÉRENT` | Sérialiser les horodatages par opérateur |
| `INV-05` | `MathConsistency:T0`, `T1` | T0 : `Little=21.6%`, `DES_vs_Ana=29.4%` ; T1 : `Little=4.4%`, `DES_vs_Ana=25.9%` | `INCOHÉRENT` | Calibrer CONWIP/buffers et topologie DES |
| `INV-06` | `op:e-op-34` | `maskedEveryK=3` (`1/K=0.3333`) != `maskedFrequencyRatio=0.33` | `INCOHÉRENT` | Aligner `maskedFrequencyRatio = 1/3` (`0.333333`) |
| `INV-06` | `e-op-05`, `e-op-10`, `e-op-34` | `0/10` obs chevauchent machine cible sur `ge-vid-main` | `IRRÉALISTE` | Aligner horodatages masqués |
| `INV-07` | `takt:demo-giga-e` | `taktSeconds=33s` = `(27000 * 0.88) / 720` (avec OEE 88%) vs `37.50s` sans OEE | `INCOHÉRENT` | `ESCALATE_CONFLICT` (ESC-01) |
| `INV-09` | `e-buf1`, `e-buf2` | **Brut → Simulé** : `2 → 3` (`ΔWIP = -1`, gain `-33.0 s` / `-0.55 min`, ajout de découplage T1) | `VARIABILITÉ_VOULUE` | Afficher explicitement `Brut → Simulé` (`2 → 3`) |
| `INV-10` | `demo-giga-e` | 6 outliers Tukey/Grubbs | `VARIABILITÉ_VOULUE` | Préserver intact |

### 3.6 Demo F — Giga Atelier 3 : Stator, Rotor & Carter (`demo-giga-f`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-03` | `obs:gf-obs-324+` (36 obs) | `36` obs dépassent `gf-vid-main.durationSec = 1800s` (jusqu'à `1916.2s`+) | `FATAL` | Étendre `gf-vid-main.durationSec` |
| `INV-03` | `vidOp:gf-vid-main::f-op2,3,4,6`, `gf-live-smed::f-op4` | `26` chevauchements non déclarés sur 5 couples `(videoId, operatorId)` | `INCOHÉRENT` | Sérialiser les horodatages par opérateur |
| `INV-06` | `f-op-05`, `16`, `19`, `29`, `32` | `0/10` obs chevauchent leur machine cible | `IRRÉALISTE` | Aligner horodatages masqués |
| `INV-07` | `takt:demo-giga-f` | `taktSeconds=66s` = `(27000 * 0.88) / 360` (OEE 88%) vs `75.00s` sans OEE | `INCOHÉRENT` | `ESCALATE_CONFLICT` (ESC-01) |
| `INV-09` | `f-buf2`, `f-buf3`, `f-buf4` | **Brut → Simulé** : `1 → 4` (`ΔWIP = -3`, `-198.0 s` / `-3.30 min` par tampon) | `VARIABILITÉ_VOULUE` | Afficher explicitement `Brut → Simulé` (`1 → 4`) |
| `INV-10` | `demo-giga-f` | 5 outliers Tukey/Grubbs | `VARIABILITÉ_VOULUE` | Préserver intact |

### 3.7 Demo G — Giga Atelier 4 : Pack Final Multi-Variantes (`demo-giga-g`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-03` | `obs:gg-obs-373+` (15 obs) | `15` obs dépassent `gg-vid-main.durationSec = 1800s` (jusqu'à `1852.62s`+) | `FATAL` | Étendre `gg-vid-main.durationSec` |
| `INV-03` | `vidOp:gg-vid-main::g-op1..7` | Chevauchements non déclarés sur 7 couples `(videoId, operatorId)` | `INCOHÉRENT` | Sérialiser les horodatages par opérateur |
| `INV-05` | `MathConsistency:T0`, `T1` | T0 : `DES_vs_Ana=11.0%` ; T1 : `DES_vs_Ana=12.2%` | `INCOHÉRENT` | Calibrer DES vs goulot analytique |
| `INV-06` | `g-op-05`, `22`, `25`, `29`, `32` | `0/10` obs chevauchent leur machine cible | `IRRÉALISTE` | Aligner horodatages masqués |
| `INV-07` | `takt:demo-giga-g` | `taktSeconds=66s` = `(27000 * 0.88) / 360` (OEE 88%) vs `75.00s` sans OEE | `INCOHÉRENT` | `ESCALATE_CONFLICT` (ESC-01) |
| `INV-09` | `g-buf1`, `g-buf2`, `g-buf3` | **Brut → Simulé** : `1 → 2` (`ΔWIP = -1`, `-66.0 s` / `-1.10 min` par tampon) | `VARIABILITÉ_VOULUE` | Afficher explicitement `Brut → Simulé` (`1 → 2`) |
| `INV-10` | `demo-giga-g` | 10 outliers Tukey/Grubbs | `VARIABILITÉ_VOULUE` | Préserver intact |

### 3.8 Demo H — Giga Atelier 5 : Remanufacturing (`demo-giga-h`)
| Invariant | ID exact | Preuve chiffrée | Gravité | Action proposée |
|---|---|---|---|---|
| `INV-03` | `obs:gh-obs-361+` (13 obs) | `13` obs dépassent `gh-vid-main.durationSec = 1800s` (jusqu'à `1886.54s`+) | `FATAL` | Étendre `gh-vid-main.durationSec` |
| `INV-03` | `vidOp:gh-vid-main::h-op1..6`, `gh-live-smed::h-op6` | `83` chevauchements non déclarés sur 6 couples `(videoId, operatorId)` | `INCOHÉRENT` | Sérialiser les horodatages par opérateur |
| `INV-05` | `MathConsistency:T0`, `T1` | T0 : `DES_vs_Ana=71.9%` (`33.4/h` vs `9.4/h`) ; T1 : `DES_vs_Ana=31.7%` | `INCOHÉRENT` | Corriger divergence majeure DES vs analytique sur DLBP |
| `INV-06` | `op:h-op-33` | `maskedEveryK=3` (`1/K=0.3333`) != `maskedFrequencyRatio=0.33` | `INCOHÉRENT` | Aligner `maskedFrequencyRatio = 1/3` |
| `INV-06` | `h-op-19`, `20`, `33` | `0/10` obs chevauchent leur machine cible | `IRRÉALISTE` | Aligner horodatages masqués |
| `INV-07` | `takt:demo-giga-h` | `mode='direct'`, `taktSeconds=90s` vs `103.85s` (sans OEE) et `91.38s` (OEE 88%) | `INCOHÉRENT` | `ESCALATE_CONFLICT` (ESC-01) |
| `INV-10` | `demo-giga-h` | 3 outliers Tukey/Grubbs | `VARIABILITÉ_VOULUE` | Préserver intact |
