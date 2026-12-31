# Audit T2 — Parité Humain & Onboarding (4 Profils × 3 Démos + Playwright/DOM)

- **Date** : `2026-12-31`
- **Outil** : Playwright Chromium headless (`1280×720` et `1440×900`) sur build de production (`npx vite preview --port 4179`).
- **Preuve brute** : `demo_remediation/2026-12-31/phase2b/t2_raw.json`
- **Stabilité technique** : `0` erreur console, `0` erreur JS page, `0` débordement horizontal (`overflow=false` sur `1280×720`, `1440×900` et les 12 tâches), `0` `NaN`/`Infinity`/`undefined` dans le DOM.

---

## 1. Résultats par Profil (4 Profils × 3 Tâches Métier)

| Profil | Démo | Tâche métier (sans nommer d'onglet interne) | Verdict DOM |
|---|---|---|---|
| **P1 · Opérateur / Chef d'équipe** | `Demo B` (simple) | T1.1 Lancer/lire le chronométrage Live & raccourcis `A–Z` | **PASS** (`Live`, `A–Z`, `OP1` trouvés, `overflow=false`) |
| **P1 · Opérateur / Chef d'équipe** | `Demo B` (simple) | T1.2 Consulter une fiche poste TWI SOP & score REBA | **PASS** (`REBA`, opérations trouvés) |
| **P2 · Technicien méthodes** | `Demo A` (complexe) | T2.1 Analyser Pareto Mudas, Outliers Tukey/Grubbs & Basic MOST `N=0` | **PASS** (`Pareto`, `Outlier`, `MOST 5.4` trouvés) |
| **P2 · Technicien méthodes** | `Demo A` (complexe) | T2.2 Équilibrer la ligne (Yamazumi, Baton Zone, Water Spider, Sim) | **PASS** (`Yamazumi`, `Simulation`, `Baton`/`Water Spider` trouvés) |
| **P2 · Technicien méthodes** | `Demo A` (complexe) | T2.3 Optimiser le changement de série (SMED Pit-Crew 24 tâches) | **PASS** (`SMED`, `Crew`, `Internal` trouvés) |
| **P3 · Ingénieur flux / VSM** | `Demo A` (complexe) | T3.1 Lire le Mini-VSM & vérifier l'override `28 → 10` (`Brut -> Simulé`) | **ÉCHEC PARTIEL** (`UX-COMPRÉHENSION`: `brutSim=false`, `28 -> 10` absent du rendu par défaut) |
| **P3 · Ingénieur flux / VSM** | `Demo A` (complexe) | T3.2 Identifier le chemin critique PERT | **PASS** (`PERT`/`Critical` trouvés) |
| **P3 · Ingénieur flux / VSM** | `Demo A` (complexe) | T3.3 Mesurer les déplacements Spaghetti A\* | **PASS** (`Spaghetti`/`Walk`/`m/pc` trouvés) |
| **P4 · Décideur PDCA** | `Demo A` (complexe) | T4.1 Évaluer ROI PDCA (CapEx, Payback, `Brut -> Simulé`) | **ÉCHEC PARTIEL** (`UX-COMPRÉHENSION`: KPIs présents, mais `brutSim=false`) |
| **P4 · Décideur PDCA** | `Demo A` (complexe) | T4.2 Lire la synthèse exécutive (Takt vs Goulot) | **PASS** (`Takt`, `Bottleneck` trouvés) |
| **P4 · Décideur PDCA** | `Demo A` (complexe) | T4.3 Vérifier la capacité modulée (`2×8`, `3×8`, OEE) | **PASS** (`Capacity`, `2×8`/`3×8`, `OEE` trouvés) |
| **P3 · Import fichier cassé** | `broken_demo.ticktakt.json` | T3.4 Importer un relevé avec 6 anomalies (`endSec > duration`, `stationId` cassé, `simLink` cassé, `wipAvg > maxCapacity`, `mostCode` invalide, `schemaVersion` absent) | **ÉCHEC** (`DONNÉE-CASSE` / `UX-CONFIANCE`: `hasHealthBanner=false`, seul toast `"Imported with 1 repaired item(s)"`) |

---

## 2. Classification des Constats (`UX-COMPRÉHENSION`, `UX-CONFIANCE`, `DONNÉE-CASSE`)

1. **`DONNÉE-CASSE` + `UX-CONFIANCE` — Absence de bandeau « Santé du relevé » à l'import** :
   - Sur `broken_demo.ticktakt.json` (6 défauts injectés), `hasHealthBanner = false` et le toast n'annonce que `"Imported with 1 repaired item(s)"` (`mentionsSanitizeWarning = false`). Les 5 autres défauts (`endSec > durationSec`, `mostCode` invalide, `wipAvg > maxCapacity`, `simLink.refId` cassé, `schemaVersion` absent) ne sont pas signalés de manière persistante à l'utilisateur.
2. **`UX-COMPRÉHENSION` — Absence d'affichage systématique `Brut -> Simulé` sur overrides VSM/PDCA** :
   - Dans `Mini-VSM` (`T3.1b`) et `PDCA` (`T4.1b`) sur `Demo A`, les overrides `vsmBufferOverrides` (`ed-buf1`: `28 → 10`) et PDCA ne sont pas affichés en couple explicite `Brut → Simulé` dans le DOM par défaut.
3. **`UX-COMPRÉHENSION` — Accueil initial dense (`22` entrées de navigation, `welcomeVisible = false`)** :
   - Au premier chargement à `1280×720` et `1440×900`, `welcomeVisible = false` et la barre latérale expose immédiatement `22` boutons sans parcours guidé par profil.
