# AGENTS.md — Gouvernance & Invariants TickTakt

Règles bloquantes pour les comptes Antigravity opérant en équipe sur `sgsmcfe/TickTakt`.

## 1. Invariants d'Architecture
1. **100 % Client-Side** : 0 appel réseau sortant ; floutage irréversible côté client (`src/utils/privacyBlur.ts`) avant sérialisation.
2. **Rétrocompatibilité `SCHEMA_VERSION = 1`** : ajouts `src/types/domain.ts` optionnels et réparés de façon idempotente par `sanitizeProject()` (`src/engine/sanitizer.ts`).
3. **Moteurs purs (`src/engine/*.ts`)** : 0 import React/DOM ; couverture unitaire + fuzzing Monte Carlo `src/engine/__tests__/robustness.test.ts` (`Number.isFinite`).
4. **Isolation Mesuré vs Simulation** : `project.kaizen` / simulations ne mutent jamais `project.observations` ni la baseline mesurée.
5. **TypeScript strict** : `noUncheckedIndexedAccess: true` — 0 erreur `tsc --noEmit`.
6. **Licences** : code `PolyForm Shield 1.0.0` (`LICENSE`, `NOTICE`), docs `CC BY-NC-SA 4.0` (`docs/LICENSE`), MAJ `THIRD_PARTY_NOTICES.md` si dépendance runtime modifiée.

## 2. Économie de Tokens & 13 Skills (`.agents/skills/`)
- **Activer le skill dédié** (`lookup_skill`) : PR/CI (`ship-pr`), parallèle 2 comptes/refactor (`team-sharding-refactor`), Simulation/PDCA (`simulation-kaizen-pdca`), Yamazumi/PERT/SWCT (`yamazumi-pert-swct`), formules Lean (`lean-engine-formula`), aide modules & Mémoire (`module-help-docs`), schéma/XLSX (`schema-store-xlsx`), API store (`studystore-state-api`), Phase 1 (`phase1-capture-timeline`), SOP/REBA/Diff (`sop-ergo-governance`), UI/SVG/WCAG (`ui-kaizen-a3-wcag`), E2E/sélecteurs DOM (`e2e-playwright-debug`), audit UX navigateur (`ux-browser-audit`).
- **Lecture chirurgicale** : `rg -n` puis `view_file` borné (`StartLine`..`EndLine`). Ne jamais lire un gros fichier en entier ni coder en dur le nombre de tests dans les `.md`.

## 3. Documentation Ciblée par Impact (Zéro Churn)
Ne modifier que les sections réellement impactées (**0 doc touchée** pour un fix interne, CSS, test ou refactoring) :
- **Formule / seuil (`src/engine/`) ou module UI** → mettre à jour `src/data/moduleHelp.ts` (FR + EN, avec **réflexions méthodologiques avancées** et **sources citées inline** au fil du texte — jamais de bibliographie en fin de document), puis exécuter `npm run docs:sync` pour synchroniser `docs/MEMOIRE_TECHNIQUE.md` (100 % EN sur GitHub).
- **Parcours UI / raccourci** → `docs/USER_GUIDE.md` (+ `README.md` uniquement si capacité majeure, CLI ou feuille `.xlsx` modifiée).
- **Arborescence / tests** → `docs/ARCHITECTURE.md` (et `docs/METHODOLOGIE_QUALITE_IHM_ET_TESTS.md` si protocole QA modifié).

## 4. Validation Graduée & PR Multi-Comptes (`main` protégée)
- Exécuter `npm run verify:impact` (L0 docs / L1 `verify:quiet` / L2 `+ test:e2e` / L3 `+ scenarios + crash`).
- 0 push direct sur `main` : suivre `ship-pr` (branche dédiée + `.agents/skills/ship-pr/scripts/ship.sh`).
