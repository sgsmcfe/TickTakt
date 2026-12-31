# Audit T1 — Moteur, Tests Métamorphiques, Score de Mutation & Upcasters (`schemaVersion`)

- **Date** : `2026-12-31`
- **Périmètre** : 8 *Golden Demos* (`reference/golden_demos/*.ticktakt.json`), moteurs TypeScript (`src/engine/`).
- **Mode** : Lecture seule stricte sur `src/` et `reference/golden_demos/`.

---

## 1. Régression Déterministe sur les *Golden Demos* (`8/8 PASS`)

- Vérification SHA-256 + recalcul complet (`taktSec`, `topoBnT0/T1`, `vsmLeadT0`, `vsmPceT0/T1`, `desTputT0/T1`, `pdcaSavings`) : **`8/8 PASS` (`0` écart > `1e-3`)**.

## 2. Suite Métamorphique (`24/32 PASS` — 8 écarts structurels identifiés)

| Propriété métamorphique | Résultat (`8` démos) | Analyse |
|---|---|---|
| **Shift `+100 s`** | **`8/8 PASS`** | LRT, Moyenne, Yamazumi, VSM et DES 100 % invariants à la translation temporelle. |
| **Permutation (inversion `observations`)** | **`8/8 PASS`** | LRT, Yamazumi, VSM et ROI PDCA 100 % invariants à l'ordre des observations. |
| **Isolation Baseline (`T0` vs `T1`)** | **`8/8 PASS`** | Aucune mutation de `observations` ni `buffers` lors des calculs Simulation. |
| **Scale `×2` (temps & Takt)** | `0/8 PASS` strict (mais `bnSc = 2×bn0` exact sur `8/8` et `pceSc = pce0` exact sur `7/8`) | 1) Sur `Demo A`, `ed-o14` utilise `mostCode` (durée fixe `5.4 s` indépendante des horodatages, donc `pce` varie de `4.971%` à `4.973%`). 2) `lrt.toleranceSec` (`0.3 s`) n'étant pas multiplié par 2, l'ancrage LRT peut varier marginalement sur les démos à forte jitter. |

## 3. Tests de Mutation Réels (Sandbox `/tmp/ticktakt-mut`)

**Score de mutation mesuré : `6 / 9 = 66,7 %`** (`3` mutants survivants révélant des angles morts dans les tests unitaires existants) :

| Mutant | Module & Test ciblé | Statut |
|---|---|---|
| `M01` Takt inclut OEE en mode `calculated` | `capacity.ts` (`capacity.test.ts`) | **KILLED** |
| `M02` `netShiftMin` additionne les pauses | `capacity.ts` (`capacity.test.ts`) | **KILLED** |
| `M03` Capacité ignore `oeeFactor` | `capacity.ts` (`capacity.test.ts`) | **KILLED** |
| `M04` Basic MOST `1 index = 1 TMU` (au lieu de `10`) | `timeFormat.ts` (`statistics.test.ts`) | **KILLED** |
| `M06` VSM `waitSec = leadSec + processSec` | `vsm.ts` (`spaghetti_vsm.test.ts`) | **KILLED** |
| `M11` PDCA ignore économies SMED | `pdca.ts` (`pdca_engine.test.ts`) | **KILLED** |
| **`M07` VSM `pcePct` utilise `processSec` au lieu de `vaSec`** | `vsm.ts` (`spaghetti_vsm.test.ts`) | **SURVIVED** |
| **`M08` VSM ignore `branchShare` dans Loi de Little** | `vsm.ts` (`spaghetti_vsm.test.ts`) | **SURVIVED** |
| **`M09` REBA retourne `score=99` si non évalué (`!e`)** | `ergonomics.ts` (`ergonomics_diff.test.ts`) | **SURVIVED** |

## 4. Audit des Upcasters `schemaVersion` (Règle 7)

Test de `sanitizeProject()` sur `demo-line-a` avec différents `schemaVersion` :
- `schemaVersion = undefined` → `out = 1`, `warnings = []`
- `schemaVersion = 0` → `out = 1`, `warnings = []`
- `schemaVersion = 1` → `out = 1`, `warnings = []`
- `schemaVersion = 2` / `99` → `out = 1`, `warnings = ["Project was saved with a newer schema (v2/v99); unknown fields were ignored."]`

**Écart constaté vs Règle 7 (`V1 -> V2 -> V3`)** :
- Aujourd'hui, `SCHEMA_VERSION = 1` est unique et `sanitizeProject()` force `schemaVersion: SCHEMA_VERSION` à la volée sans chaîne d'upcasters purs typés (`upcastV1ToV2`, `upcastV2ToV3`) ni contrôle d'exhaustivité `satisfies never`.
- Pour **V3**, il faudra introduire un routeur d'upcasters purs chaînés avant `sanitizeProject()` afin de migrer proprement les anciennes sauvegardes `V1` / `V2` sans les réécrire en masse.
