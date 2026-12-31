# Matrice Étendue 16 Modules & Graphes — Phase 1A-EXT → 1C-EXT

- **Date** : `2026-12-31`
- **Script déterministe** : `demo_remediation/2026-12-31/audit_all_modules_graphs.ts`
- **Trace Rouge (avant)** : `demo_remediation/2026-12-31/audit_modules_before_red.json` (`FATAL=0, INCOHÉRENT=5 réels + 2 whatIf`)
- **Trace Verte (après)** : `demo_remediation/2026-12-31/audit_modules_after_green.json` (**`FATAL=0, INCOHÉRENT=0, IRRÉALISTE=0`**)
- **Contre-vérification externe (`external_audit.ts`)** : **`ZERO_FAIL_IN_EXTERNAL_AUDIT`** (`INV-01..10` PASS `8/8`, `0 NaN/Infinity`, `0 gridlock`, `0 cycle PERT`).

---

## 1. Couverture des 16 Modules & Graphes (T0 Mesuré, T1 Simulation & Scénarios)

| Module / Graphe | Contrôles exécutés (8 démos × T0/T1) | Avant (Rouge) | Après (Vert) |
|---|---|---:|---:|
| **M01 · Capture & Timeline (`observedGantt`)** | Bornes vidéo, chevauchements stricts `(videoId, operatorId)` (y compris co-masquage même opérateur), `nextTakeSeq` | **3** (`Demo B`: 18, `Demo D`: 10, `Demo H`: 10) | **0 (PASS 8/8)** |
| **M02 · Shopfloor Layout** | Stations cycliques dans `layout.blocks`, bornes `[0..gridCols]×[0..gridRows]`, `refId` valides | 0 | **0 (PASS 8/8)** |
| **M03 · Executive Overview** | KPIs finis (`taktSec`, `totalLostSec`, `studyPieces`) | 0 | **0 (PASS 8/8)** |
| **M04 · Variations, Mudas, Pareto & Welch** | Tri décroissant Pareto, `cumPct ∈ [0,100]`, Pareto simulé, Welch `p ∈ [0,1]` | 0 | **0 (PASS 8/8)** |
| **M05 · Yamazumi, Mixed-Model & Shojinka** | `operator`/`station`, `lrt`/`mean`, T0/T1, variantes, scénarios, `balancePct ∈ [0,100]`, hauteurs `≥ 0` | 0 | **0 (PASS 8/8)** |
| **M06 · Gantt & SWCT** | `observedGantt` & `standardGantt`, `0 ≤ start ≤ end`, `cycleTimeSec > 0` | 0 | **0 (PASS 8/8)** |
| **M07 · PERT / CPM** | `hasCycle === false`, `ES ≤ EF`, `LS ≤ LF`, `slack ≥ 0`, chemin critique `> 0` | 0 | **0 (PASS 8/8)** |
| **M08 · Spaghetti A\*** | `astar` & `direct`, `perCycle ≥ 0`, `astar ≥ direct`, matrice inter-postes finie | 0 | **0 (PASS 8/8)** |
| **M09 · Mini-VSM & Loi de Little** | `unplaced === 0`, `0 < vaSec ≤ processSec ≤ leadSec`, `0 < pcePct ≤ 100`, `whatIf ≤ main` | **2** (`Demo C` T1 `PCE=0.00%` en `takt` & `bottleneck`) | **0 (PASS 8/8)** |
| **M10 · Capacity & Takt** | `valid === true`, `taktSec > 0`, régimes modulés finis et `≥ 0` | 0 | **0 (PASS 8/8)** |
| **M11 · SMED Pit-Crew & EPEI** | `simInternalSec ≤ baselineInternalSec`, barres `start ≤ end` | 0 | **0 (PASS 8/8)** |
| **M12 · DES Lite & Flow Studio** | `gridlockDetected === false`, `throughputPerHour > 0`, cohérence mathématique | 0 | **0 (PASS 8/8)** |
| **M13 · Master PDCA ROI Hub** | Économies/CapEx/Payback finis, `simLink` résolus | 0 | **0 (PASS 8/8)** |
| **M14 · TWI SOP & Ergonomie** | `REBA ∈ [1..15]`, `RULA ∈ [1..7]` | 0 | **0 (PASS 8/8)** |
| **M15 · Study Diff & Yokoten** | `compareStudies(T0, T1)` sur 8 démos + `comparePdcaPortfolios(D, G)` | 0 | **0 (PASS 8/8)** |
| **M16 · Géométrie SVG & Graphes** | `0 NaN`, `0 Infinity`, `0` dimension négative sur toutes les séries | 0 | **0 (PASS 8/8)** |

---

## 2. Détail des Corrections Complémentaires (Phase 1C-EXT)

1. **`src/engine/vsm.ts` (`M09 · Mini-VSM`, `Demo C` T1)** :
   - **Symptôme (Rouge)** : En T1 (`future: true`), une boîte éliminée à `0 s` (`box-2` portant `buf1`) restait isolée dans le graphe PERT et captait seule le chemin critique VSM (`vaSec = 0 s`, `processSec = 0 s`, `PCE = 0,00 %`).
   - **Correctif** : Ajout des arêtes implicites portées par les tampons (`pb.buffer.toStationId`) et raccordement séquentiel des boîtes isolées avant la réduction transitive.
   - **Preuve (Vert)** : `Demo C` VSM T1 passe à `leadSec = 6471.29 s`, `processSec = 299.86 s`, `vaSec = 199.64 s`, `PCE = 3.09 %`.
2. **`src/data/demoProject.ts` (`M01 · Capture`, `Demo B`)** :
   - **Symptôme (Rouge)** : `18` chevauchements non déclarés sur `op2` (`reload` pendant `leak` sans `maskedByMachineOpId`, plus débordement inter-cycle de `0,31 s`).
   - **Correctif** : Déclaration `maskedByMachineOpId: 'leak'` sur `reload` et sérialisation inter-cycle via `op2Cursor`.
3. **`src/data/demoGigafactory/shared.ts` (`M01 · Capture`, `Demos D & H`)** :
   - **Symptôme (Rouge)** : `10` chevauchements simultanés sur `d-op2` (`d-op-16`/`17`) et `h-op4` (`h-op-19`/`20`), deux tâches manuelles d'un même opérateur démarrant à la même seconde derrière la même machine.
   - **Correctif** : Curseur séquentiel `maskedOpCursor` par couple `(machineOpId, operatorId)` dans la fenêtre machine.
