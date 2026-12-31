# Audit Externe Indépendant des 8 Démos TickTakt (`Demo A`..`Demo H`)

**Rôle :** Auditeur Externe Indépendant (lecture seule sur `src/`, script écrit *from scratch* dans `demo_remediation/2026-12-31/external_audit.ts`).  
**Méthode :** Construction programmatique des 8 démos, sérialisation boîte noire JSON (`JSON.parse(JSON.stringify(p))`), vérification de `sanitizeProject()` + idempotence, recalcul indépendant de `INV-01`..`INV-10` sur JSON brut, et exécution complète des moteurs Lean (`analyze`, `computeTakt`, `computeCapacity`, `computeYamazumi`, `resolveEffectiveTopology`, `computePert`, `computeVsm`, `computeSpaghetti`, `computeSmed`, `evaluatePdcaPortfolio`, `simulateLineDes`, `computeReba`) en T0 (Mesuré) et T1 (Simulation), avec contrôle récursif `Number.isFinite` sur 100 % des sorties.

---

## 1. Verdict Exécutif

> **VERDICT : NO-GO pour le gel Phase 2A (`reference/golden_demos/`) en l'état.**

**Synthèse :**
- **Stabilité & Moteurs (`0 FATAL`) :** `0` avertissement `sanitizeProject()`, idempotence `100 %` (`8/8`), `0` `NaN`/`Infinity` sur l'ensemble des sorties moteurs (`8/8`), `0` cycle PERT (`T0` et `T1`), `0` gridlock DES, et **isolation T0/T1 parfaite (`8/8`)**.
- **Points bloquants (`INCOHÉRENT`) empêchant le gel *golden* immédiat :**
  1. **`INV-03` FAIL sur Demo A (18 chevauchements non déclarés)** : `reload` (`NNVA`, `op2`) chevauche `leak` (`MACHINE`, `op2`) sur tous les cycles sans `maskedByMachineOpId: 'leak'`, plus un débordement inter-cycle de `0,31 s` (`obs-leak-3` vs `obs-position-4`).
  2. **`INV-03` FAIL sur Demo D (10 chevauchements simultanés)** et **Demo H (10 chevauchements simultanés)** : deux opérations manuelles distinctes masquées par la même machine sont affectées au **même opérateur au même `startSec` exact** (`d-op-16` & `d-op-17` sur `d-op2` à `34.60 s` ; `h-op-19` & `h-op-20` sur `h-op4` à `41.15 s`).
  3. **Demo B (`EV-Pack 400V`) — VSM T1 `PCE = 0,00 %`** : en état futur (`T1`), une boîte de tâche éliminée (`box-2`, `tot = 0 s`, `va = 0 s`) porte le buffer `buf1` (`3 857,14 s`) et capte seule le chemin critique VSM (`processSec = 0 s`, `vaSec = 0 s`, `pcePct = 0,00 %` contre `2,89 %` en T0).

---

## 2. Tableau Complet des KPI Recalculés (T0 Mesuré → T1 Simulation)

| Démo | Ops / Obs | Takt / Cible (s) | Yam Op Bn T0→T1 (s) | LBE T0→T1 (%) | HC T0→T1 | Yam St Bn T0→T1 (s) | Topo Bn T0→T1 (s) | PERT CP T0→T1 (s) | VSM Lead T0→T1 (s) | VSM PCE T0→T1 (%) | VSM WIP T0→T1 | Spag Walk T0→T1 (m/pc) | SMED Int T0→T1 (s) | PDCA Gain (€/an) / CapEx (€) / PB (m) | DES Tput T0→T1 (pc/h) | DES Little Err T0→T1 (%) | Max REBA |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **A** (`Line A`) | 14 / 155 | 25,00 / 21,25 | 27,69 → 27,69 | 83,4 → 83,4 | 3 → 3 | 35,03 → 35,03 | 35,03 → 35,03 | 78,61 → 78,61 | 500,66 → 500,66 | 10,08 → 10,08 | 17 → 17 | 0,00 → 0,00 | 0,0 → 0,0 | 0 / 0 / 0,0 | 101,43 → 101,43 | 2,59 → 2,59 | 0 |
| **B** (`EV-Pack 400V`) | 19 / 63 | 192,86 / 183,21 | 200,66 → 180,28 | 88,0 → 60,6 | 3 → 3 | 176,80 → 148,48 | 176,80 → 167,88 | 491,20 → 448,34 | 10 917,49 → 3 857,14 | 2,89 → **0,00** | 54 → 32 | 12,48 → 9,36 | 920,0 → 393,2 | 78 033 / **0** / 0,0 | 20,36 → 24,25 | 0,00 → 0,00 | 12 |
| **C** (`E-Drive 800V`) | 42 / 210 | 140,63 / 119,53 | 160,96 → 133,85 | 87,8 → 67,1 | 5 → 4 | 143,69 → 133,85 | 143,69 → 133,85 | 557,49 → 482,78 | 5 587,30 → 3 748,22 | 4,97 → 7,02 | 48 → 34 | 24,70 → 14,72 | 1 918,4 → 442,9 | 151 350 / 65 000 / 5,2 | 24,71 → 26,56 | 1,36 → 0,87 | 12 |
| **D** (`Giga Cells`) | 54 / 412 | 28,01 / 23,81 | 60,71 → 60,71 | 59,3 → 51,0 | 7 → 6 | 50,26 → 28,39 | 50,26 → 33,91 | 196,65 → 183,26 | 1 315,63 → 1 003,17 | 6,47 → 7,23 | 38 → 28 | 11,40 → 6,66 | 263,5 → 203,0 | 143 894 / 42 000 / 3,5 | 36,15 → 40,84 | 3,07 → 1,15 | 10 |
| **E** (`Giga Modules`) | 55 / 414 | 33,01 / 28,06 | 63,19 → 64,25 | 51,1 → 47,9 | 7 → 6 | 40,01 → 33,97 | 42,85 → 33,97 | 226,45 → 222,22 | 1 037,04 → 1 072,76 | 21,76 → 20,64 | 14 → 16 | 14,19 → 9,38 | 257,3 → 257,3 | 179 726 / 36 400 / 2,4 | 59,30 → 78,55 | 21,64 → 4,30 | 5 |
| **F** (`Giga Stator`) | 54 / 404 | 66,01 / 56,11 | 121,43 → 105,77 | 62,3 → 60,5 | 6 → 5 | 76,49 → 62,73 | 120,38 → 78,23 | 272,62 → 239,71 | 431,35 → 605,04 | 25,43 → 18,07 | 9 → 18 | 11,76 → 7,19 | 383,3 → 383,3 | 181 325 / 43 200 / 2,9 | 28,59 → 43,17 | 0,00 → 0,99 | 11 |
| **G** (`Giga Pack`) | 56 / 416 | 66,01 / 56,11 | 143,89 → 93,15 | 50,0 → 66,4 | 8 → 7 | 81,90 → 62,39 | 90,22 → 80,93 | 306,16 → 300,47 | 952,69 → 1 089,72 | 32,14 → 27,57 | 7 → 10 | 9,50 → 5,97 | 335,9 → 270,4 | 161 944 / 48 500 / 3,6 | 35,52 → 49,93 | 0,02 → 0,21 | 10 |
| **H** (`Giga Reman`) | 53 / 402 | 90,00 / 76,50 | 125,82 → 102,91 | 61,5 → 66,2 | 6 → 5 | 94,74 → 90,93 | 107,66 → 90,93 | 341,28 → 278,31 | 396,46 → 431,17 | 3,92 → 2,72 | 11 → 11 | 12,17 → 8,00 | 245,9 → 245,9 | 232 689 / 22 700 / 1,2 | 9,42 → 28,42 | 0,00 → 0,36 | 10 |

*(Note : dans l'audit, `Spag Walk` pour Demo A vaut `0,00 m/pc` car aucune observation n'utilise de `locationId` hors poste ; `PERT CP` et `Spag Walk` détaillés sont disponibles dans `external_audit_output.json`.)*

---

## 3. Matrice Complète `INV-01`..`INV-10`

| Invariant / Contrôle | Demo A | Demo B | Demo C | Demo D | Demo E | Demo F | Demo G | Demo H |
|---|---|---|---|---|---|---|---|---|
| `sanitizeProject()` warnings | **0** | **0** | **0** | **0** | **0** | **0** | **0** | **0** |
| Idempotence JSON (`s1 === s2`) | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| `Number.isFinite` (0 NaN/Inf) | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| **INV-01** Intégrité référentielle | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| **INV-02** Layout complet & bornes | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| **INV-03** Bornes vidéo & chevauchements | **FAIL (18)** | **PASS** (5 masq.) | **PASS** (28 masq.) | **FAIL (10)** | **PASS** (30 masq.) | **PASS** (60 masq.) | **PASS** (50 masq.) | **FAIL (10)** |
| **INV-04** Unicité `takeSeq/takeCode/IDs` | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| **INV-05** `flowGroups` & PERT DAG | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| **INV-06** Masquage machine (100 % overlap) | **PASS** (0 op) | **PASS** (1 op) | **PASS** (2 ops) | **PASS** (7 ops) | **PASS** (3 ops) | **PASS** (6 ops) | **PASS** (5 ops) | **PASS** (3 ops) |
| **INV-07** Takt, TargetCycle & Little (VSM) | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| **INV-08** Basic MOST (`10 TMU = 0.36s`) | **PASS** (0) | **PASS** (0) | **PASS** (1) | **PASS** (2) | **PASS** (1) | **PASS** (1) | **PASS** (1) | **PASS** (1) |
| **INV-09** Variants, Buffers & Isolation T0/T1 | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** | **PASS** |
| **INV-10** Variabilité voulue (inventaire) | 7 outl, 1 batchOp (3 obs) | 1 outl | 9 outl, 1 excl, 4 seg, 1 batchOp (3 obs), 1 MOST N=0 | 5 outl, 6 batchOps (60 obs) | 6 outl | 5 outl | 10 outl | 3 outl |

### Détails chiffrés `INV-03` (marges `max(endSec)` vs `video.durationSec`)
- **Demo A :** `demo-video` `536.85 / 560.00` (`Δ = 23.15 s`) — **18 chevauchements non déclarés**.
- **Demo B :** `ev-vid1` `3420.00 / 3600.00` (`Δ = 180.00 s`), `ev-live1` `340.00 / 350.00` (`Δ = 10.00 s`).
- **Demo C :** `ed-vid1` `8066.00 / 8083.00` (`Δ = 17.00 s`), `ed-vid2` `1119.90 / 1131.00` (`Δ = 11.10 s`), `ed-live1` `754.20 / 772.00` (`Δ = 17.80 s`).
- **Demo D :** `gd-vid-main` `6278.61 / 6299.00` (`Δ = 20.39 s`), `gd-live-smed` `1472.74 / 1493.00` (`Δ = 20.26 s`) — **10 chevauchements simultanés**.
- **Demo E :** `ge-vid-main` `2417.60 / 2438.00` (`Δ = 20.40 s`), `ge-live-smed` `1467.85 / 1488.00` (`Δ = 20.15 s`).
- **Demo F :** `gf-vid-main` `3631.44 / 3652.00` (`Δ = 20.56 s`), `gf-live-smed` `1959.15 / 1980.00` (`Δ = 20.85 s`).
- **Demo G :** `gg-vid-main` `3384.64 / 3405.00` (`Δ = 20.36 s`), `gg-live-smed` `1815.47 / 1836.00` (`Δ = 20.53 s`).
- **Demo H :** `gh-vid-main` `3369.89 / 3390.00` (`Δ = 20.11 s`), `gh-live-smed` `1474.01 / 1495.00` (`Δ = 20.99 s`) — **10 chevauchements simultanés**.

---

## 4. Anomalies, Écarts et Cas Limites Découverts

### `FATAL` (0)
Aucun crash, aucune exception, aucun `NaN`/`Infinity`, aucune erreur de sanitisation ou de mutation de baseline T0.

### `INCOHÉRENT` (3 anomalies bloquantes)
1. **Demo B (`EV-Pack 400V`) — VSM T1 `PCE = 0,00 %` (`vaSec = 0`, `processSec = 0`) :**
   - En simulation (`future: true`), l'opération éliminée `box-2` (`tot = 0 s`, `va = 0 s`) reste associée au buffer `buf1` (`wait = 3 857,14 s`) et capte seule le chemin critique VSM (`crit: true`), tandis que les boîtes productives (`box-0..1`, `box-3..7`, `totalVaSec = 302,04 s`) sortent du chemin critique (`crit: false`). Le KPI affiché `vsmT1.pcePct = 0 %` est méthodologiquement incohérent pour un état futur amélioré.
2. **Demo A (`Line A`) — `INV-03` : 18 chevauchements non déclarés sur `demo-video::op2` :**
   - Toutes les observations `obs-reload-i` (`reload`, `NNVA`, ex. `[22.76-27.10]`) chevauchent `obs-leak-i` (`leak`, `MACHINE`, ex. `[22.56-32.58]`) sans que `reload.maskedByMachineOpId` ne soit renseigné à `'leak'`.
   - De plus, `obs-leak-3[135.34-145.31]` déborde de `0,31 s` sur `obs-position-4[145.00-151.09]` du cycle suivant.
3. **Demo D & Demo H — `INV-03` : 10 chevauchements simultanés par opérateur dans une même fenêtre machine :**
   - **Demo D :** `d-op-16` et `d-op-17` (toutes deux masquées par `d-op-15`) sont assignées au même opérateur `d-op2` au même `startSec` exact sur chacun des 10 cycles (ex. `gd-obs-16[34.60-40.24]` vs `gd-obs-17[34.60-42.56]`).
   - **Demo H :** `h-op-19` et `h-op-20` (toutes deux masquées par `h-op-18`) sont assignées au même opérateur `h-op4` au même `startSec` exact sur chacun des 10 cycles (ex. `gh-obs-19[41.15-55.05]` vs `gh-obs-20[41.15-51.94]`).
   - Un opérateur unique ne peut pas exécuter deux tâches manuelles simultanément ; elles doivent être séquencées à l'intérieur de la fenêtre machine.

### `IRRÉALISTE` / Points d'attention (3)
1. **Demo B (`EV-Pack 400V`) — CapEx PDCA nul (`0 €`) :** `totalAnnualSavings = 78 033 €/an` pour `totalCapex = 0 €` (`payback = 0,0 mois`), alors que les Demos C..H renseignent des CapEx réalistes (`22 700 €` à `65 000 €`).
2. **Demo E (`Giga Modules`) — `desLittleErrT0 = 21,64 %` et `yamOpBnT0→T1 : 63,19 → 64,25 s` :** en T0 DES, l'écart à la loi de Little atteint `21,64 %` (contre `< 3,1 %` sur toutes les autres démos) ; en T1 Yamazumi, l'effectif baisse (`7 → 6`) et le goulot poste baisse (`40,01 → 33,97 s`), mais le goulot opérateur augmente légèrement (`63,19 → 64,25 s`).
3. **Demo F, G, H — `VSM WIP T0 → T1` en hausse ou stable :** en VSM T1, `totalWip` augmente sur Demo E (`14 → 16`), Demo F (`9 → 18`) et Demo G (`7 → 10`), ce qui réduit le `PCE` VSM entre T0 et T1 (ex. Demo F `25,43 % → 18,07 %`, Demo G `32,14 % → 27,57 %`) malgré l'amélioration du débit DES.

### `VARIABILITÉ_VOULUE` (`INV-10`)
- Outliers statistiques présents sur les 8 démos (`1` à `10` observations par démo).
- Prise exclue (`1` en Demo C), prises segmentées (`4` en Demo C), opérations par lots (`batchOps = 1` en A et C, `6` en D), opération `MOST N=0` (`1` en Demo C).
- `0` débordement de buffer T0 (`wipAvg > wipMax`) et `0` défaut qualité (`rework`/`scrap`) recensés.

---

## 5. Recommandations avant Passage en Phase 2A (`GO`)

1. **Demo A :** déclarer `maskedByMachineOpId: 'leak'` sur `reload` (ou décaler les timestamps) et corriger le débordement de `0,31 s` sur `obs-leak-3`.
2. **Demo D & H :** séquencer `d-op-17` après `d-op-16` (et `h-op-20` après `h-op-19`) à l'intérieur de leur fenêtre machine respective afin d'éliminer les 10 chevauchements simultanés par opérateur.
3. **Demo B :** corriger l'attribution du chemin critique VSM T1 (`box-2` éliminée à `0 s` ne doit pas annuler `vsmT1.processSec` / `vsmT1.pcePct`) et, si souhaité pour la cohérence financière, doter les cartes PDCA d'un CapEx non nul.
