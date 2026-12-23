# Phase 4 — Plan de Migration Technique Sans Casse : `TimeStudy v1.2.0` → `TickTakt v2.0.0`

> **Invariants bloquants (`AGENTS.md`) :**
> 1. **100 % Client-Side** — 0 requête réseau sortante (0 CDN police/icône).
> 2. **Rétrocompatibilité `SCHEMA_VERSION = 1`** — 0 perte de données sur `.timestudy.json` et `timestudy-db`.
> 3. **Moteurs purs (`src/engine/*.ts`)** — 0 import React/DOM, couverture Monte Carlo `Number.isFinite`.
> 4. **Isolation Mesuré vs Simulation** — `project.kaizen` ne mute jamais `project.observations`.
> 5. **TypeScript strict (`noUncheckedIndexedAccess: true`)** — 0 erreur `tsc --noEmit`.
> 6. **Licences intactes** — `PolyForm Shield 1.0.0` (`LICENSE`, `NOTICE`), `CC BY-NC-SA 4.0` (`docs/LICENSE`), opt-out TDM EU DSM Art. 4, copyright **Simon Guimas**.

---

## 1. Inventaire Exhaustif des Fichiers Impactés

### 1.1 Fichiers contenant des références `TimeStudy` / `timestudy` (audit `grep -rni`)
- **Racine & Config (8) :** `package.json`, `index.html`, `README.md`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `AGENTS.md`, `start-timestudy.bat` (+ `[NEW] start-ticktakt.bat`), `public/robots.txt`.
- **Code source `src/` (18) :**
  - `src/main.tsx` (`__ticktakt` + alias `__timestudy`, notice copyright)
  - `src/components/Icons.tsx` (`BrandMark` métronome exact)
  - `src/components/Sidebar.tsx` (logotype `TickTakt` sans sous-titre, liens GitHub, footer traduit)
  - `src/components/TopbarCommandPalette.tsx` (aria-label, `.ticktakt.json`, i18n)
  - `src/components/ModuleHelp.tsx` (`GITHUB_MEMOIR_BASE`)
  - `src/components/phase1/Phase1Workspace.tsx`, `VideoPlayerPanel.tsx`, `MultiTrackTimeline.tsx`, `SmartInspectorPanel.tsx` (`TickTakt*Window`, `text/ticktakt-pane` + fallback `text/timestudy-pane`)
  - `src/components/phase2/CompareView.tsx` (`.ticktakt.json` / `.timestudy.json`)
  - `src/storage/persistence.ts` (`ticktakt-db` + auto-migration `timestudy-db`, `.ticktakt.json`, `id: 'ticktakt'`)
  - `src/engine/sanitizer.ts` (message d'erreur brandé `TickTakt`)
  - `src/export/excelExport.ts` (`wb.Props`, ligne `TickTakt export`), `src/export/matrixImport.ts` (`TickTakt Matrix`, `ticktakt-matrix-template.xlsx`)
  - `src/state/StudyStore.ts` (3 démos, langue `en` défaut, welcome banner)
  - `src/data/moduleHelp.ts` (20 occurrences + synchro `npm run docs:sync`)
  - `src/export/__tests__/export_storage.test.ts`, `src/components/__tests__/phase1-capture.test.tsx`, `src/components/__tests__/phase2-analyse.test.tsx`.
- **Design, Vues 16 modules, Démos & Assets (22+) :**
  - `src/styles/tokens.css`, `src/styles/app.css`, `src/styles/print.css`
  - `src/utils/i18n.ts`, `src/App.tsx`, `src/components/FileMenu.tsx`, `src/components/SettingsDrawer.tsx`, `src/components/common.tsx`
  - Vues & graphiques corrigés (18 familles de bugs visuels) : `LayoutEditorView.tsx`, `OperationsSetupView.tsx`, `ExecutiveOverview.tsx`, `VariationsMudasView.tsx`, `GanttView.tsx`, `PertView.tsx`, `YamazumiView.tsx`, `SmedView.tsx`, `SpaghettiView.tsx`, `MiniVsmView.tsx`, `CapacityTaktView.tsx`, `PdcaView.tsx`, `StandardWorkSopView.tsx`, `CompareVisuals.tsx`, `MethodologySettingsView.tsx`, `charts.tsx`, `src/utils/videoSnapshot.ts`
  - Démos : `[NEW] src/data/demoAeroDrive.ts`, `src/data/demoProject.ts`, `src/data/demoEvPack.ts`
  - Assets : `[NEW] public/favicon.svg`, `[NEW] public/hero-ticktakt.svg`, `[NEW] public/og-ticktakt.svg`, `[NEW] public/og-ticktakt.png`, `[NEW] public/manifest.webmanifest`, `[NEW] docs/assets/*.png`.
- **Documentation, Scripts E2E & Skills (12+) :**
  - `docs/MEMOIRE_TECHNIQUE.md` (via `npm run docs:sync`), `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/BENCHMARK_ET_ROADMAP.md`, `docs/METHODOLOGIE_QUALITE_IHM_ET_TESTS.md`, `docs/LICENSE`
  - `scripts/e2e-verify.mjs`, `scripts/e2e-scenarios.mjs`, `scripts/e2e-hmi-crash-test.mjs` (+ benchmark stress `1 500+ obs`)
  - `.agents/skills/*/SKILL.md`, `.agents/skills/ship-pr/scripts/ship.sh`, `.agents/hooks/session-start-sync.sh`.

---

## 2. Découpage en 5 Lots Atomiques

### Lot 1 — Identité, Méta & Assets Visuels
- Vectoriser fidèlement le symbole métronome géométrique monochrome Bleu Encre (`#1746A2` / `#7EB6FF`, `1.5px`, 5 barres horizontales étagées, balancier incliné avec contrepoids trapézoïdal + arc pointillé, ligne Takt pointillée latérale, 2 pieds) dans `src/components/Icons.tsx` (`BrandMark`, `BrandWordmark`).
- Mettre à jour `index.html` (`<title>`, `<meta description>`, `og:title/description/image/type`, `twitter:card`, `theme-color: #efece4`, nouveau favicon SVG inline, maintien strict `tdm-reservation` & `noai, noimageai`).
- Créer `public/favicon.svg`, `public/manifest.webmanifest`, `public/hero-ticktakt.svg`, `public/og-ticktakt.svg` + rendu PNG haute netteté `public/og-ticktakt.png` (`1280×640`).
- Mettre à jour l'en-tête de `public/robots.txt` (`TickTakt — Copyright (C) 2026 Simon Guimas`, règles bots préservées).

### Lot 2 — Design System, CSS, Print A3 & Corrections Globales de Coque
- **`src/styles/tokens.css`** : harmoniser `--bg: #efece4`, `--sidebar: #e7e1d5`, `--panel: #ffffff`, `--panel-2: #f5f2eb`, Deep Sumi `#0e0d0b` / `#1c1a17` / `#7eb6ff`, `--font: "Inter", "IBM Plex Sans", ...` (0 CDN).
- **`src/styles/app.css`** :
  - Supprimer `.brand-sub`, styler le wordmark `Tick` (`400`) + **`Takt`** (`700`) en `var(--accent)`.
  - Relever tout texte `< 12px` (`.side-legal`, micro-labels) à `>= 0.857rem` (`12px`).
  - Fixer `.seg { display: inline-flex; width: fit-content; align-self: flex-start; }` (supprime les pistes vides sur Settings, Methodology, Capacity).
  - Fixer `.sidebar` (`overflow-x: hidden`), `#topbar-study-name` (`max-width: 240px; text-overflow: ellipsis`), `#btn-command-palette` (`min-width: 200px` sans rogner `Search…`), `.kpi-value` (`white-space: nowrap` pour 0 unité `s` orpheline), grille 4 colonnes sur Overview (8 KPIs en 2×4 équilibré).
- **`src/styles/print.css` + `src/App.tsx`** : ajouter le cartouche d'en-tête et pied de page `.print-only` pour l'impression **PDF A3 paysage** (logo TickTakt, nom d'étude, mode, date, gouvernance, mention légale).

### Lot 3 — UI, Harmonisation EN/FR des 16 Vues, 18 Corrections Visuelles & 3 Démos
- **Langue & Coque (`src/utils/i18n.ts`, `App.tsx`, `Sidebar.tsx`, `FileMenu.tsx`, `SettingsDrawer.tsx`, `TopbarCommandPalette.tsx`) :**
  - Passer `defaultPrefs().lang` à **`'en'`** (bascule `'fr'` en 1 clic).
  - Ajouter le **bandeau d'accueil 1er lancement uniquement** (`prefs.welcomeDismissed`, non bloquant) : *New Video Study · Live Stopwatch (0-video) · Explore AeroDrive 800V*.
  - Traduire 100 % des chaînes coque, `#sim-banner`, footer sidebar, `⌘K`, 6 onglets Paramètres, titres/sous-titres et `<Empty>` des 16 vues.
  - Renommer les thèmes en `Light (Paper Stone)` / `Dark (Deep Sumi)` (0 suffixe « A3 » dans les noms produit/thème).
  - Renommer `windowName` (`TickTaktVideoWindow`, `TickTaktTimelineWindow`, `TickTaktFeedWindow`) et accepter `text/ticktakt-pane` + fallback `text/timestudy-pane`.
- **Corrections des bugs SVG & tables captés sur les 16 vues :**
  1. `ChartFrame` (`common.tsx`) : sortir `↓ PNG` dans l'en-tête `.chart-head` hors du plot SVG → résout simultanément Pareto `100%`, PERT `#9/#12`, et `CompareVisuals` `Step 3`.
  2. `VariationsMudasView.tsx` : marge gauche Dispersion (+24 px, pastille / `#N` / `⚡` dégagés) ; colonnes compactes `#muda-groups-panel` et `Operation statistics` pour exposer `▶` et `+ PDCA`.
  3. `GanttView.tsx` : calcul propre `labelWidth` + `paddingRight >= 110px` en mode `All Operations` (`0 obs (untimed)` non coupé).
  4. `PertView.tsx` : réserver 58 px à droite dans chaque nœud pour la durée (plus de collision `#1 ...51.2 s`), styler `Clear links` en `.btn.sm`, table compacte exposant `+ PDCA`.
  5. `charts.tsx` (`Yamazumi`) : halo opaque `var(--panel)` + anti-collision vertical entre total de barre et ligne `Takt`.
  6. `MiniVsmView.tsx` : corriger le bug **double signe `+-2.9 pts`**, troncature propre avec `…`, `Multi-line` disponible en Simulation, table Buffers compacte exposant `+ PDCA` et `✕`.
  7. `CapacityTaktView.tsx` : badge pill `var(--panel)` pour `Demand` dans la marge droite (fini rouge-sur-vert) + anti-collision `1,184` ; compacter les 2 tables pour exposer `Future-state / week` et `+ PDCA`.
  8. `SpaghettiView.tsx` : `Top corridors` pleine largeur (ou `65%/35%`) exposant `+ PDCA` ; unité `m` ajoutée sur `cyclic 10.2 m` ; ellipse propre sur obstacles.
  9. `LayoutEditorView.tsx` : libellés humains pour `tool_board`, `supermarket`, `qc`, etc.
  10. `OperationsSetupView.tsx` : `min-width` propres sur `DESIGNATION`, `BATCH`, `MASKED`, `PCS`.
  11. `SmedView.tsx` : colonnes compactes exposant `-%`, `Measured`, `▶`, `✕` sans rogner la 5e ligne.
  12. `StandardWorkSopView.tsx` & `videoSnapshot.ts` : `+ PDCA` en `.btn.sm`, champs confortables, word-wrap SVG corrigé, mode SWS exposant `STATION`, `SYMBOLS`, `STD TIME`.
  13. `CompareView.tsx` & `CompareVisuals.tsx` : sélecteurs alignés sans `vs` orphelin, `↺ Reset` en `.btn.sm`, 8 lignes KPI visibles sans scroll, Mini-VSM Target multi-lignes lisible (`>= 10px`), scope explicitement affiché.
- **Catalogue des 3 Démos :**
  - `[NEW] src/data/demoAeroDrive.ts` (`DEMO_C_PROJECT_ID = 'demo-aerodrive-800v'`, 6 postes, 5 opérateurs, Baton Zone, `×2`, `Fixed`, 6 variantes, PERT multi-branches → VSM Braglia, ~180 obs / 12 cycles, batch `×4`, segments interrompus, `Basic MOST` `N=0`, masquage `1/3`, 3 outliers, 2 groupes `(Muda+Note)`, 24 tâches SMED Pit-Crew 3 équipes + EPEI, REBA ≥ 11/15, TWI SOP, 14 PDCA > 140 k€/an).
  - Refonte de `src/data/demoProject.ts` (`Demo Quick Kaizen · Hydraulic Valve Cell (Live)`, id `demo-line-a` préservé, session Live 0-vidéo + vidéo synthétique + 1 cause récurrente).
  - Conservation de `src/data/demoEvPack.ts` (`Demo Standard · EV-Pack Module 400V`, id `demo-ev-pack-400v`) en 3e démo dans `File ▾`.

### Lot 4 — Persistance Zéro Perte de Données, Exports & Lanceur Windows
- **`src/storage/persistence.ts` :**
  - Nouvelle base `IdbKV('ticktakt-db', 'kv')` avec méthode idempotente `migrateLegacyDb('timestudy-db')` exécutée dans `StudyStore.init()` : si `'ticktakt-db'` ne contient aucune clé et que `'timestudy-db'` existe, copie silencieuse de toutes les clés (`project:*`, `activeProjectId`, `prefs`, `autosaveDirHandle`) sans supprimer `'timestudy-db'`.
  - `projectFileName(p)` → `${safeFileName(p.name)}.ticktakt.json`.
  - `showDirectoryPicker({ mode: 'readwrite', id: 'ticktakt' })`.
  - Lecture transparente de `.ticktakt.json` et `.timestudy.json` partout (`FileMenu`, `CompareView`, `importProjectText`, `sanitizeProject`).
- **`src/export/excelExport.ts` & `matrixImport.ts` :** branding complet `TickTakt` (`wb.Props`, `TickTakt export`, `ticktakt-matrix-template.xlsx`, `TickTakt Matrix`), 12 onglets exacts préservés.
- **`src/main.tsx` :** expose `window.__ticktakt = store` et conserve `window.__timestudy = store` en alias.
- **`start-ticktakt.bat` (NEW) & `start-timestudy.bat` (wrapper)** : lanceur Windows principal `start-ticktakt.bat` pointant vers `https://sgsmcfe.github.io/TickTakt/`, et `start-timestudy.bat` qui affiche une note d'information et appelle `call "%~dp0start-ticktakt.bat"`.
- **Tests de migration (`src/export/__tests__/export_storage.test.ts` & `src/engine/__tests__/`) :** nouveaux tests unitaires vérifiant la migration `.timestudy.json` → `.ticktakt.json`, la migration KV `timestudy-db` → `ticktakt-db` et l'intégrité mathématique complète de `AeroDrive e-Axle 800V`.

### Lot 5 — Documentation, Licences, Assets Playwright, Skills & GitHub
- **Licences & Méta (`package.json`, `NOTICE`, `THIRD_PARTY_NOTICES.md`, `docs/LICENSE`) :** `name: "ticktakt"`, `version: "2.0.0"`, URLs `sgsmcfe/TickTakt`, droits **Simon Guimas**, `PolyForm Shield 1.0.0`, `CC BY-NC-SA 4.0` et opt-out TDM strictement préservés.
- **Aide contextuelle & Mémoire (`src/data/moduleHelp.ts` → `npm run docs:sync` → `docs/MEMOIRE_TECHNIQUE.md`) :** remplacement cohérent `TimeStudy` → `TickTakt`, `.timestudy.json` → `.ticktakt.json` (avec mention de compatibilité `.timestudy.json`).
- **Captures Playwright automatisées (`docs/assets/*.png`)** : génération automatique sur **AeroDrive e-Axle 800V** (Light & Dark) et intégration dans le nouveau `README.md` *Above-the-Fold*.
- **Documentation & Gouvernance :** mise à jour synchronisée de `README.md`, `docs/USER_GUIDE.md`, `docs/ARCHITECTURE.md`, `docs/BENCHMARK_ET_ROADMAP.md`, `docs/METHODOLOGIE_QUALITE_IHM_ET_TESTS.md`, `AGENTS.md` et `.agents/skills/*`.
- **Scripts E2E & Stress (`scripts/e2e-*.mjs`) :** mise à jour `.ticktakt.json` / titres, ajout du benchmark stress reproductible `1 500+ obs` (outliers, segments interrompus, off-cycle mixtes, `MOST N=0`) et tests de la démo **AeroDrive 800V**.
- **Livraison GitHub (`ship-pr`) & Renommage :** branche dédiée, PR + CI verte, merge sur `main`, puis `gh repo rename TickTakt` + MAJ `About`, `Homepage` (`https://sgsmcfe.github.io/TickTakt/`), `Topics` et vérification du workflow **Deploy to GitHub Pages**.

---

## 3. Phase 5 — Vérification & Definition of Done

1. `npm run typecheck` — **0 erreur** TypeScript strict (`noUncheckedIndexedAccess: true`).
2. `npm run test` — **100 % verts** (21+ suites, ~475+ tests incluant migration `.timestudy.json` / `timestudy-db` + validation complète `AeroDrive 800V`).
3. `npm run build` — bundle `dist/` propre sans avertissement critique.
4. `npm run test:e2e` — smoke test **16 vues**, 3 piliers, 3 démos, export Excel 12 feuilles, captures Light/Dark.
5. `npm run test:e2e:scenarios` — **10 Use Cases E2E**, `0` erreur console, `0` requête réseau externe.
6. `npm run test:crash` — **32 balayages WCAG 2.2 AA** Light + Dark (`0` violation), démos **EV-Pack** + **AeroDrive 800V**, stress **`1 500+ obs`**, Chaos Monkey.
7. **Audit résiduel final (`grep -rni "timestudy"`)** — seules les occurrences explicitement autorisées subsistent :
   - pont de migration IndexedDB (`timestudy-db`) dans `src/storage/persistence.ts` + son test,
   - support lecture `.timestudy.json` & alias `text/timestudy-pane` / `window.__timestudy`,
   - wrapper `start-timestudy.bat`,
   - mentions historiques de migration (`TimeStudy v1.2 → TickTakt v2.0`) dans `README.md` et `docs/rebrand/*`.
