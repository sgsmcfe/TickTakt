# Arbitrage Indépendant Phase 2B (T3) — TickTakt V3

- **Date** : `2026-12-31`
- **Destinataire** : Direction Produit & Qualité Terrain
- **Sources auditées** :
  - `demo_remediation/2026-12-31/phase2b/t1_engine_mutation.md` (Audit moteur, tests métamorphiques, mutation & versions de schéma)
  - `demo_remediation/2026-12-31/phase2b/t2_ux_onboarding.md` (Audit Playwright 4 profils × 3 démos & import dégradé)
  - `reference/golden_demos/manifest.json` (8 *Golden Demos* de référence, `schemaVersion = 1`)

---

## 1. Bilan Synthétique T1 + T2

La base de calcul et la stabilité technique de l'interface sont **solides**, mais **trois angles morts de vérification moteur** et **trois défauts de transparence/lisibilité UX** empêchent encore de certifier une sortie V3 sans réserve :

| Axe d'audit | Résultat mesuré | Ce que cela signifie pour le terrain |
|---|---|---|
| **Golden Demos (`Demo A` à `Demo H`)** | **`8/8 PASS`** (`0` écart > `1e-3` sur Takt, Goulot `T0/T1`, Lead Time, PCE, DES et économies PDCA) | Les 8 cas de référence figés sont 100 % reproductibles à l'identique. |
| **Tests métamorphiques (invariance)** | **`24/32 PASS`** (`8/8` décalage `+100 s`, `8/8` inversion d'ordre, `8/8` isolation `T0` vs `T1`) | L'ordre des relevés et l'heure de début n'altèrent jamais les résultats ; la simulation ne pollue jamais la mesure. Sur le test d'échelle `×2` (`0/8` strict), le goulot reste exact sur `8/8` et le PCE sur `7/8` (écart marginal `4,971 % → 4,973 %` sur `Demo A` dû à une durée MOST fixe à `5,4 s` et à une tolérance LRT fixe à `0,3 s`). |
| **Score de mutation moteur** | **`66,7 %` (`6/9` tués, `3` mutants survivants)** | `3` erreurs de calcul graves (`M07`, `M08`, `M09`) peuvent aujourd'hui passer inaperçues dans les tests automatisés. |
| **Migration `schemaVersion`** | **Gap identifié (`SCHEMA_VERSION = 1` unique)** | Aucune chaîne de migration typée (`V1 → V2 → V3`) n'existe encore ; tout fichier est ramené à `v1` à la volée, ce qui bloque une évolution propre vers V3. |
| **Stabilité technique UI (Playwright)** | **`0` erreur console, `0` erreur JS, `0` débordement horizontal** (`1280×720` & `1440×900`), **`0` `NaN`/`undefined`** | L'application est techniquement propre sur poste de travail et écran portable. |
| **Parité métier & Confiance (4 profils)** | **`9 PASS`, `2 ÉCHECS PARTIELS`, `1 ÉCHEC`** | `3` défauts UX/confiance identifiés : silence sur les fichiers réparés à l'import (`T3.4`), absence de repère `Brut → Simulé` par défaut en VSM/PDCA (`T3.1`, `T4.1`), et écran d'accueil trop dense (`22` boutons visibles, `welcomeVisible = false`). |

---

## 2. Top 3 `P0` (Bloquants V3)

### P0-1 — Combler les 3 angles morts de calcul (score de mutation `66,7 % → 100 %`)
- **Preuve chiffrée** : `3/9` mutants critiques survivent aux tests actuels :
  1. **`M07` (VSM — Efficacité de flux `pcePct`)** : un calcul erroné utilisant le temps de cycle brut au lieu de la vraie Valeur Ajoutée (`vaSec`) n'est pas détecté.
  2. **`M08` (VSM — Loi de Little)** : l'oubli de la part de branchement (`branchShare`) dans les flux parallèles passe inaperçu.
  3. **`M09` (Ergonomie REBA)** : une opération non évaluée peut renvoyer un score critique factice de `99` au lieu d'être signalée comme non évaluée.
- **Risque terrain** : présenter en comité A3 ou en audit ergonomie un PCE gonflé, un en-cours faux ou un poste faussement classé à haut risque REBA (`99`).
- **Critère de sortie mesurable** : **`9/9` (`100 %`)** de mutants tués sur la suite de mutation, tout en maintenant **`8/8 PASS`** (`0` écart > `1e-3`) sur les Golden Demos.

### P0-2 — Rendre visibles 100 % des anomalies réparées à l'import (bandeau « Santé du relevé »)
- **Preuve chiffrée** : Lors du test `T3.4` sur un fichier volontairement dégradé (`broken_demo.ticktakt.json`, **6 anomalies injectées** : horodatage incohérent, poste cassé, lien simulation cassé, encours > capacité max, code MOST invalide, version absente), aucun bandeau persistant n'apparaît (`hasHealthBanner = false`) et seule une notification éphémère annonce `"Imported with 1 repaired item(s)"` — masquant **5 anomalies sur 6**.
- **Risque terrain** : perte de confiance immédiate si un technicien ou un ingénieur flux travaille sur des données silencieusement tronquées ou réparées sans savoir lesquelles.
- **Critère de sortie mesurable** : présence d'un **bandeau persistant « Santé du relevé »** (`hasHealthBanner = true`) affichant le décompte exact (**`6/6`** anomalies sur le fichier de test) et le détail des réparations effectuées, validé par le test Playwright `T3.4`.

### P0-3 — Mettre en place la chaîne d'upcasters `schemaVersion` (`V1 → V2 → V3`)
- **Preuve chiffrée** : Aujourd'hui, `SCHEMA_VERSION = 1` est unique et le nettoyeur force toute version (`undefined`, `0`, `1`, `2`, `99`) vers `1` sans sas de migration ordonné ni contrôle d'exhaustivité.
- **Risque terrain** : impossibilité de faire évoluer le format de sauvegarde en V3 sans risquer de casser ou d'altérer silencieusement les études terrain existantes enregistrées en V1/V2.
- **Critère de sortie mesurable** : existence d'un routeur de migration séquentiel et pur (`V1 → V2 → V3`) vérifiant l'exhaustivité des versions, avec **`8/8`** Golden Demos V1 importées sans perte de KPI (`0` écart > `1e-3`).

---

## 3. Top 3 `P1` (Fort Impact Terrain / Qualité)

### P1-1 — Afficher systématiquement le couple `Brut → Simulé` dans Mini-VSM et PDCA (`T3.1` & `T4.1`)
- **Constat chiffré** : Sur `Demo A`, les deux seuls échecs partiels des parcours profils (`T3.1` Ingénieur flux et `T4.1` Décideur PDCA) viennent de l'absence d'affichage explicite `Brut → Simulé` par défaut (`brutSim = false`), par exemple pour l'override de stock tampon `ed-buf1` (`28 → 10`).
- **Valeur terrain** : évite toute confusion en réunion de décision entre la réalité mesurée sur ligne (`T0`) et l'objectif simulé (`T1`).

### P1-2 — Désencombrer le premier écran par profil (`22` entrées visibles, `welcomeVisible = false`)
- **Constat chiffré** : Aux résolutions `1280×720` et `1440×900`, l'écran d'accueil guidé est absent (`welcomeVisible = false`) et l'utilisateur fait face d'emblée à **`22` boutons de navigation**.
- **Valeur terrain** : réduit le temps de prise en main pour un opérateur ou un décideur occasionnel en proposant un aiguillage clair selon les 4 profils métier.

### P1-3 — Encadrer les invariants d'échelle `×2` sur constantes physiques (`24/32 PASS`)
- **Constat chiffré** : Sur le test d'échelle `×2`, `8/8` démos conservent le bon goulot (`bnSc = 2×bn0`) et `7/8` le même PCE (`pceSc = pce0`), les seuls écarts venant d'une durée MOST fixe (`5,4 s` sur `Demo A`) et d'une tolérance LRT fixe (`0,3 s`).
- **Valeur terrain** : formaliser cette distinction dans les tests évite de faux signaux d'alerte lors des validations automatisées tout en documentant le comportement des temps standards MOST.

---

## 4. 1 Seul Chantier Recommandé pour le Prochain Lot

### Chantier recommandé : **Lot « Zéro Angle Mort Calcul & Transparence Import » (P0-1 + P0-2)**

- **Périmètre exact et borné** :
  1. Ajouter les tests unitaires ciblés tuant les **3 mutants survivants** (`M07` VSM `vaSec`, `M08` VSM `branchShare`, `M09` REBA non évalué) pour faire passer le score de mutation de **`66,7 %` à `100 %` (`9/9`)**.
  2. Déployer le **bandeau persistant « Santé du relevé »** à l'import pour remonter **100 % des anomalies réparées (`6/6` sur `broken_demo.ticktakt.json`)** au lieu du toast partiel actuel.
- **Alignement avec les portes de release V3** :
  - Ce lot lève immédiatement les **2 risques critiques de crédibilité terrain** (un KPI faux non détecté par les tests, et une donnée corrompue réparée en silence).
  - Il reste court, vérifiable automatiquement (`9/9` mutation + `T3.4` Playwright vert + `8/8` Golden Demos inchangées) et prépare sereinement le chantier suivant dédié au format `schemaVersion` V3 (`P0-3`).
