---
trigger: always_on
description: Toujours mettre à jour la documentation (docs/*), le README.md et synchroniser le dépôt GitHub en mode travail d'équipe multi-comptes (branche dédiée + Pull Request + fusion après CI verte + vérification GitHub Pages) à chaque modification.
---

# Règle Permanente — Documentation, README & Synchronisation GitHub (Mode Équipe)

Chaque modification apportée à **TimeStudy** (`src/`, `scripts/`, workflows, gouvernance, schéma ou dépendances) est soumise à une **Definition of Done** stricte avant de considérer la tâche terminée :

## 1. Mise à jour systématique & exactitude documentaire (« Zéro divergence code ↔ doc »)
Toute modification de code, d'interface, de raccourci clavier, de formule mathématique, de feuille Excel ou d'architecture **doit** être reflétée immédiatement et de manière factuelle dans :
1. [`README.md`](../../README.md) : capacités organisées en 3 piliers (`Mesure / Analyse / PDCA` — 16 vues), raccourcis, classeur Excel (nombre et noms exacts des feuilles), commandes & compteurs de tests vérifiés, liens documentaires.
2. Les fichiers impactés dans [`docs/`](../../docs/) :
   - [`docs/MEMOIRE_TECHNIQUE.md`](../../docs/MEMOIRE_TECHNIQUE.md) : formules exactes (FR), cas limites, hypothèses de validité, diagramme d'architecture et protocoles de validation.
   - [`docs/FORMULAS_AND_LEAN_METHODOLOGY.md`](../../docs/FORMULAS_AND_LEAN_METHODOLOGY.md) : spécification mathématique EN alignée à 100 % sur `src/engine/*.ts`.
   - [`docs/USER_GUIDE.md`](../../docs/USER_GUIDE.md) : parcours utilisateur structuré (`Mesure / Analyse / PDCA`), Layout & Chrono Live (Gantt multi-pistes), SMED en Analyse, Hub ROI Master `3. PDCA` et Exports/Diff.
   - [`docs/ARCHITECTURE.md`](../../docs/ARCHITECTURE.md) : arborescence réelle de `src/`, stratégie de persistance/`sanitizer`, 6 couches de tests et compteurs exacts.
   - [`docs/BENCHMARK_ET_ROADMAP.md`](../../docs/BENCHMARK_ET_ROADMAP.md) : statut d'avancement des lots et couverture fonctionnelle.
   - [`docs/METHODOLOGIE_QUALITE_IHM_ET_TESTS.md`](../../docs/METHODOLOGIE_QUALITE_IHM_ET_TESTS.md) : méthodologie scientifique IHM/QA, matrice 10 Use Cases (158 étapes) et résultats Crash-Test EV-Pack 400V.
3. **Véracité & professionnalisme** : chaque équation, seuil numérique, règle de repli, nom de fichier, libellé d'onglet et compteur de tests mentionné dans la documentation doit être vérifié directement dans le code source et dans les sorties d'exécution réelles (aucun chiffre obsolète ou approximatif). Éviter tout `$` monétaire non échappé près d'expressions LaTeX (privilégier `EUR`, `USD` ou `\$`).

## 2. Validation technique multi-couches avant publication
Avant toute ouverture ou mise à jour de Pull Request sur GitHub (exécution séquentielle des suites Chromium) :
```bash
npm run verify:all          # tsc --noEmit (strict) + vitest run (14 suites / 182 tests) + vite build
npm run test:e2e            # smoke E2E 16 vues & export Excel 12 feuilles
npm run test:e2e:scenarios  # 10 Use Cases / 158 étapes / 158 captures écran
npm run test:crash          # Crash-Test EV-Pack 400V, 32 balayages WCAG 2.2 AA, GOMS-KLM, XSS/Fuzz, Stress 1500 obs & Chaos
```
Aucune erreur TypeScript, aucun échec Vitest, aucun écart WCAG 2.2 AA, aucun avertissement bloquant et 0 erreur console/page Chromium ne sont tolérés.

## 3. Synchronisation GitHub en Mode Travail d'Équipe (Multi-Comptes Antigravity)
Le dépôt `sgsmcfe/TimeStudy` étant utilisé simultanément par plusieurs comptes Antigravity / GitHub, la branche `main` est protégée :
- **Pré-synchronisation & coordination** : consulter les PR actives (`gh pr list -R sgsmcfe/TimeStudy --state open`), récupérer `origin/main` à jour (`git fetch origin`) et travailler exclusivement sur une **branche dédiée** (`git checkout -b <type>/<sujet-court> origin/main`). **Ne jamais pousser directement sur `main`** ni utiliser `--force` sur `main`.
- **Hygiène & licences** : stager uniquement les fichiers légitimes (`dist/`, `e2e-shots/`, `node_modules/` et fichiers temporaires restent ignorés). Respecter les licences (`LICENSE` / `NOTICE` `PolyForm Shield License 1.0.0` pour le code, `docs/LICENSE` `CC BY-NC-SA 4.0` pour la doc) et actualiser [`THIRD_PARTY_NOTICES.md`](../../THIRD_PARTY_NOTICES.md) lors de tout ajout/changement de dépendance runtime.
- **Pull Request & Fusion après CI verte** : pousser la branche dédiée vers `origin` (ou vers le fork attaché si le compte n'a pas l'accès `Write` direct), puis ouvrir une Pull Request vers `main` conforme à [`.github/PULL_REQUEST_TEMPLATE.md`](../../.github/PULL_REQUEST_TEMPLATE.md). Aucune approbation croisée n'est requise : dès que le check **CI (`verify`)** passe au vert (`gh pr checks <num> --watch`), fusionner la PR (`gh pr merge <num> --squash --delete-branch`).
- **Métadonnées & Post-fusion** : maintenir `package.json` et `index.html` à jour ; si le périmètre évolue et que le compte connecté dispose des permissions `admin`, synchroniser les métadonnées GitHub (`gh repo edit`), sinon le mentionner dans la PR. Après la fusion sur `main`, **vérifier jusqu'à complétion** le statut `success` des workflows **CI** et **Deploy to GitHub Pages** (`gh run list` / `gh run watch`).
