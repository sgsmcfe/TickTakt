# Phase 0 — Exploration Préliminaire & Audit Brut : TimeStudy → TickTakt

> **Date d'audit :** 2026-12-23 · **Périmètre :** Audit intégral 360° du dépôt `sgsmcfe/TimeStudy` (`v1.2.0`) en lecture seule  
> **Statut :** `STOP & CHECK` — Aucun fichier source (`src/`, `index.html`, `package.json`, `public/`, `scripts/`) n'a été modifié.

---

## 1. Lecture profonde de l'âme du logiciel

Au-delà de sa liste de 16 vues, l'audit du code source (`src/engine/`, `src/state/`, `src/utils/`, `src/export/`) révèle **un logiciel d'ingénierie industrielle d'une densité rare**, bâti sur une discipline mathématique et architecturale que l'on ne retrouve généralement que dans des suites desktop facturées entre 4 000 € et 100 000 €/poste/an — mais ici exécuté **à 100 % dans le navigateur, sans aucun serveur**.

### 1.1 Les 7 pépites techniques réellement uniques (vérifiées dans le code)

| # | Pépite technique | Preuve dans le code | Pourquoi c'est exceptionnel sur le marché |
|---|---|---|---|
| **1** | **Floutage mosaïque irréversible 14×14 px 100 % client-side** | `src/utils/privacyBlur.ts` (`applyPrivacyBlurToCanvas`, moyenne de blocs détruisant définitivement les pixels + `FaceDetector` local Chromium + zones manuelles normalisées) | Lève immédiatement le blocage numéro 1 des usines européennes (**accords CSE & RGPD Art. 25 sur la captation vidéo opérateurs**) : aucune image non floutée ne quitte le PC, jamais. |
| **2** | **Chronométrage unifié Vidéo & Live 0-vidéo + Gantt multi-pistes synchronisé + Panneaux détachables** | `src/components/phase1/Phase1Workspace.tsx`, `MultiTrackTimeline.tsx`, `VideoPlayerPanel.tsx`, `src/utils/mediaController.ts` (`isLiveStopwatch`) | Bascule sans couture entre vidéo locale, comparaison double vidéo, et chrono Live terrain 0-vidéo ; fenêtres détachables (`docked` / `floating` / `window` sur 2e écran) — quasi inexistant en web app. |
| **3** | **Hub Master PDCA & ROI financier à zéro double comptage** | `src/engine/pdca.ts` (`evaluatePdcaPortfolio` + évaluation marginale *leave-one-out* par carte) | Chaque amélioration (`Mudas`, `Yamazumi`, `PERT`, `SMED`, `Spaghetti`, `Mini-VSM`, `Ergo`, `Capacité`) réévalue l'ensemble des moteurs simultanément. Impossible de gonfler artificiellement un ROI en additionnant deux gains qui se recouvrent. |
| **4** | **Isolation absolue Mesuré vs Simulation + Ancrages de prises immuables** | `project.kaizen` vs `project.observations`, `src/engine/buffers.ts`, `src/engine/timeFormat.ts` (`takeSeq` / `<VideoPrefix>-T0001` non muté par trim/split/shift) | Garantie d'auditabilité industrielle : on peut tester 15 hypothèses Kaizen (y compris buffers virtuels, obstacles A\* déplacés, splits, temps masqués 1/K, causes `muda_note` groupées) sans jamais corrompre la mesure terrain T0. |
| **5** | **Moteurs purs déterministes à couverture industrielle rare** | `src/engine/*.ts` (15 moteurs purs sans React/DOM : LRT + fallback `Basic MOST` à `N=0`, Student `N_req`, Tukey/Grubbs, amortissement cyclique pièces, Yamazumi Mixed-Model + RPW/PERT + temps masqué régime permanent + 1/K, contraction PERT→VSM multi-flux Braglia 2006, A\* octile 8-directions, REBA/RULA) | Profondeur scientifique de niveau *AVIX* + *TiCon* réunis, avec transparence complète des formules et sources académiques inline dans les 16 modales d'aide `(?)` auto-synchronisées (`scripts/sync-module-docs.mjs`). |
| **6** | **6 couches de vérification automatisée** | 21 suites Vitest (~465 tests, dont métamorphiques `MR1`–`MR5` + **1 000 usines Monte Carlo** `fast-check`) + E2E 16 vues + 10 Use Cases + Crash-Test (32 balayages WCAG 2.2 AA, GOMS-KLM/Fitts, XSS/Fuzz, stress 1 500 obs, Chaos Monkey) | Niveau de fiabilité formelle supérieur à 95 % des logiciels SaaS B2B commerciaux. |
| **7** | **Work PC Ready jusqu'au détail navigateur** | `start-timestudy.bat`, `vite.config.ts` (`base: './'`), `src/storage/persistence.ts` (`FolderAutosaver` FSA + fallback IndexedDB + détection Brave + backup `.json` périodique) | Fonctionne sur PC d'usine verrouillé sans droits admin, en intranet IIS/SharePoint, sur clé USB ou hors ligne après premier chargement. |

### 1.2 Pépites sous-exploitées ou mal racontées aujourd'hui

1. **La lecture multi-clips PiP `Grille 2×2` + filtre `★ Cluster LRT`** (`src/components/phase2/shared.tsx`) : cliquer une barre Yamazumi ou un groupe `(Muda + Note)` pour comparer 4 prises côte à côte en lecture synchronisée est un *effet wahou* immédiat en atelier — aujourd'hui noyé au milieu d'un pavé de texte dans le `README.md`.
2. **Les causes `(Muda + Note)` groupées + élimination en 1 clic `muda_note` PDCA** (`#muda-groups-panel`) : transformer 8 micro-arrêts identiques en 1 action PDCA chiffrée qui recalcule automatiquement Pareto, Yamazumi, VSM et €/an est exactement l'essence du *Quick Kaizen* — mais le visiteur ne le découvre jamais dans les démos actuelles (0 groupe récurrent dans Demo B !).
3. **La contraction multi-flux PERT → Mini-VSM (Braglia et al., 2006)** et le **temps masqué en régime permanent (2e pièce+) + fréquence 1/K** : deux algorithmes de très haut niveau totalement invisibles parce que Demo B a un PERT linéaire trivial.
4. **Le cartouche d'impression PDF A3 paysage est absent** : `src/styles/print.css` définit `.print-only { display: block !important; }`, mais aucune vue ne rend encore d'en-tête/cartouche A3 ni de pied de page légal imprimable (`grep -rn "print-only" src/` = 0 résultat dans `.tsx`).
5. **L'export Excel 12 feuilles réconcilié** (`src/export/excelExport.ts`) : la promesse « 0 divergence KPI entre l'écran et le fichier Excel remis au contrôle de gestion » n'est pas mise en scène.

---

## 2. Lecture « By User, For User » (ADN Terrain)

Le code porte des empreintes digitales indubitables d'un **praticien qui a chronométré debout sur une ligne de production**, et non d'un product manager SaaS :

| Trace terrain détectée dans le code | Emplacement exact | Signification métier à raconter |
|---|---|---|
| **Raccourcis clavier à une main + support AZERTY/Mac** | `Phase1Workspace.tsx:26-52` (`A–Z` sur 26 ops visibles ré-indexées dynamiquement, `Enter` auto-chaînage, `Shift+Enter`/`Alt+S`, `Alt+0/1-9/O`, gestion explicite `ø/œ/ß/ò/µ` sur claviers Mac/FR, `/` Quick-Jump) | Pensé pour garder les yeux sur l'opérateur ou la vidéo sans quitter le clavier des doigts. |
| **Découplage `Auto-Chain` et `Auto-Pause` entre Vidéo et Live** | `StudyStore.ts` (`autoChain` OFF en vidéo / ON en Live ; `autoPause` ON en vidéo) | Un ingénieur sait qu'en vidéo on veut pauser après une prise pour inspecter/taguer un Muda, alors qu'en Live sur la ligne le temps réel ne s'arrête pas. |
| **Relink batch multi-vidéos par nom de fichier** | `StudyStore.ts` (`relinkVideoFiles`, `#btn-relink-batch`) | Résout le vrai problème quotidien d'un changement de PC ou de déplacement de dossier de rushs vidéo sur réseau d'usine. |
| **Tolérance PC d'usine verrouillé & navigateur Brave** | `start-timestudy.bat` (auto-détecte Node, redirige vers GitHub Pages si absent), `persistence.ts` (`BRAVE_FSA_FLAG_URL`, `requestPersistentStorage`, backup `.json` périodique) | Conçu pour les environnements IT industriels où l'installation d'un `.exe` prend 6 mois de tickets. |
| **Mode Projection / Contraste Atelier + Daltonisme Okabe-Ito** | `SettingsDrawer.tsx` (`fontScalePct 90–115%`, `colorblindPalette`, `reducedMotion` « PC d'atelier », `Presentation mode`) | Pensé pour les salles Obeya mal éclairées et les vidéoprojecteurs d'atelier délavés. |
| **Transparence mathématique totale & réflexions critiques** | `src/data/moduleHelp.ts` (16 modales FR/EN avec formules, exemples chiffrés et limites méthodologiques sourcées inline) | Zéro « boîte noire magique » : un ingénieur Méthodes peut défendre chaque chiffre devant un directeur d'usine ou un représentant du personnel. |

### Comment raconter cet ADN avec autorité (sans jamais sonner « projet amateur »)

- **À éviter absolument :** *« Petit outil perso fait le week-end »*, *« Alternative gratuite bricolée »*, *« Open-source hobby project »*.
- **Posture cible :** **« Conçu sur la ligne. Vérifié comme un logiciel critique. »** (*Built on the shop floor. Engineered like production software.*)
  - L'authenticité terrain explique **le pourquoi des choix ergonomiques** (zéro cloud, raccourcis 1 main, floutage local, formules transparentes).
  - La rigueur technique prouve **la maturité industrielle** (TypeScript strict, 15 moteurs purs sans dépendance, ~465 tests + 1 000 usines Monte Carlo, 0 violation WCAG 2.2 AA sur 32 balayages, 0 requête réseau sortante).

---

## 3. Audit « First 5 Seconds » (GitHub & Application)

### 3.1 Ce que voit un visiteur industriel sur GitHub (`sgsmcfe/TimeStudy`) en 5 secondes

| Signal actuel | Diagnostic brut | Impact sur l'adoption / les *stars* |
|---|---|---|
| **Nom `TimeStudy`** | Totalement générique ; zéro mémorisation, noyé parmi des centaines de dépôts étudiants/chronos. | Faible recherche organique, impossible à recommander oralement (*« tu utilises quel TimeStudy ? »*). |
| **About GitHub** (`"100% client-side Lean Time Study v1.2 (Kaizen A3): Video/Live + Live Gantt, Layout, Yamazumi, SMED..."`) | Soupe de 12 acronymes + jargon interne `(Kaizen A3)` incompréhensible hors contexte. | Charge cognitive immédiate ; ne dit pas le bénéfice métier (*Quick Kaizen*, zéro cloud, ROI prouvé). |
| **Absence totale de visuels au-dessus de la ligne de flottaison** | 0 bannière hero, 0 capture d'écran Light/Dark, 0 GIF « 60 secondes », 0 image Social Preview Open Graph. | Un ingénieur sur GitHub ou LinkedIn quitte en 3 secondes s'il ne *voit* pas l'interface. |
| **README désynchronisé du code réel** | Décrit encore un « topbar 3-Pillar Workspace Switcher », `#view-live`, `1. Mesure (4 vues) / 2. Analyse (9 vues)` alors que le code actuel a `1. Mesure (3 vues : layout, ops_setup, phase1) / 2. Analyse (10 vues dont settings) / 3. PDCA (3 vues)`, une Command Palette `⌘K`, un menu `Fichier ▾` et un tiroir `⚙ Paramètres`. | Crée un décalage entre la promesse documentée et l'interface réelle dès l'ouverture. |
| **Licence affichée `Other` sur GitHub** | GitHub ne reconnaît pas *PolyForm Shield 1.0.0* dans SPDX → affiche un badge neutre/inquiétant `Other` sans explication *above-the-fold*. | Un directeur d'usine ou un service IT doute : *« Ai-je le droit de l'utiliser gratuitement dans mon usine ? »* |
| **Traction actuelle** (`1 star · 0 fork`) | Sans proportion avec la richesse réelle du moteur (21 suites de tests, 16 vues, 12 feuilles Excel). | Preuve que le goulot n'est pas le produit, mais le **packaging, la narration et le premier contact**. |

### 3.2 Ce que voit un utilisateur à l'ouverture de l'application (`https://sgsmcfe.github.io/TimeStudy/`)

1. **Arrivée brutale sur `Phase1Workspace` (`Demo A · Assembly Line A`)** : l'utilisateur tombe immédiatement sur 3 panneaux denses (vidéo synthétique + timeline + feed) sans repère indiquant qu'il est dans une étude de démonstration, ni accès rapide vers la démo vitrine complète ou « Nouvelle étude ».
2. **Franglais involontaire visible dès la 1re seconde** :
   - Langue par défaut `lang: 'fr'` → la sidebar est en français (`1. Mesure · Gemba`, `Plan d'atelier`, `Synthèse Exécutive`),
   - **MAIS** dans la même capture d'écran : `Presentation mode` (`App.tsx:195`), `KAIZEN SIMULATION MODE` (`App.tsx:210`), `Autosaved · Browser` / `License` / `Source` (`Sidebar.tsx:35-84`), et **les 16 titres/sous-titres `pageTitle(...)` ainsi que la majorité des `<Empty>`** sont codés en dur en anglais — sauf quelques chaînes récentes en français (`VariationsMudasView.tsx:210`), créant un mélange FR/EN incohérent.
3. **Identité visuelle inaboutie par rapport à la cible TickTakt** :
   - La sidebar affiche un sous-titre `.brand-sub` (`Chronométrage Lean & Kaizen`) à `0.75rem` (`10.5px` — sous le seuil `12px` !) alors que l'exigence stricte est un **logotype épuré sans sous-titre**.
   - `.side-legal` est aussi à `0.75rem` (`10.5px`).
   - `BrandMark` (`src/components/Icons.tsx:79`) et le favicon `index.html` sont encore 3 barres Yamazumi verticales + ligne Takt rouge, **sans silhouette de métronome**.
   - `tokens.css` place `"IBM Plex Sans"` avant `"Inter"` (`--font: "IBM Plex Sans", "Inter", ...`), et utilise `--bg: #e7e1d5` sans harmonisation explicite avec `#EFECE4` (surfaces secondaires).

---

## 4. Challenge de 3 territoires de marque contrastés

| Critère | Territoire A — **Précision & Rythme (*TickTakt*)** | Territoire B — **Preuve & Performance (*ROI / Delta T0→T1*)** | Territoire C — **Atelier Souverain (*Zero-Cloud / Gemba*)** |
|---|---|---|---|
| **Idée centrale** | Le métronome du *Quick Kaizen* : capturer le temps réel (`Tick`), cadencer la ligne au rythme client (`Takt`). | De la seconde perdue au bilan financier consolidé sans double comptage (`T0 → T1`). | L'outil d'ingénierie industrielle qui reste à 100 % sur votre PC d'atelier — zéro cloud, zéro télémétrie, zéro blocage CSE. |
| **Métaphore & Ton** | Précision horlogère + sobriété éditoriale japonaise (*Papier Crème / Bleu Encre*). Distinctif, léger, mémorable. | Décisionnel, chiffré, COMEX / Direction industrielle (Payback, €/an, EPEI, capacitaire 1×8–5×8). | Manifeste anti-SaaS lourd, souveraineté des données vidéo, complicité d'ingénieur terrain (*By User, For User*). |
| **Force principale** | Crée une **vraie marque** mémorable et intemporelle, ancrée dans le vocabulaire Lean universel (`Takt` est identique en FR, EN, DE, JP). | Parle directement au sponsor budgétaire / directeur d'usine et justifie l'adoption officielle. | Différenciateur structurel **inattaquable** face à *AVIX*, *Timer Pro*, *TiCon* et aux startups Vision IA cloud. |
| **Risque si utilisé seul** | Peut sembler « simple chronomètre » si on ne montre pas vite la profondeur PDCA/Yamazumi/SMED. | Peut sonner « cabinet de conseil / BI froide » et perdre la complicité terrain *Quick Kaizen*. | Peut sonner « militant / anti-tech » ou « outil de niche paranoïaque » et masquer la richesse analytique. |
| **Verdict** | **SOCLE DE MARQUE (Nom, logo, design system, voix)** | **PREUVE DE VALEUR (Démo vitrine, Hub PDCA ROI, Study Diff T0→T1)** | **PREUVE DE CONFIANCE (Badge 100 % Local, floutage 14×14 px, Work PC Ready)** |

### Architecture de positionnement retenue (Synthèse A + C + B)
- **Identité (A) :** **TickTakt** — *Quick Kaizen · Cycle Time · Line Balancing* (le nom et le symbole métronome/Takt portent la singularité).
- **Promesse de valeur (B) :** *De la captation terrain au plan PDCA chiffré — en 3 piliers (Mesure · Analyse · PDCA).*
- **Preuve de confiance (C) :** *100 % local dans votre navigateur. Zéro cloud, zéro installation IT, floutage RGPD irréversible. Conçu par un ingénieur de terrain, pour les praticiens du terrain.*

---

## 5. Angles morts & risques identifiés

| Risque | Diagnostic factuel | Mesure de mitigation recommandée |
|---|---|---|
| **1. Collisions de nom, domaine & GitHub** | Vérification effectuée (`gh search repos "ticktakt"` + recherche web) : **0 dépôt GitHub** nommé `ticktakt` (seuls des jeux `ticktaktoe`), **0 logiciel Lean/industriel** nommé *TickTakt*, **0 site actif** détecté sur `ticktakt.io/.app/.com/.fr`. **Attention phonétique :** proximité sonore en anglais avec *TikTok* (Google corrige parfois `ticktakt` en `TikTok` tant que la marque n'a pas d'autorité SEO). | 1) Toujours écrire **TickTakt** en CamelCase (le `Takt` majuscule ancre immédiatement le Lean). 2) Associer systématiquement dans les titres SEO/GitHub : `TickTakt — Lean Time Study, Yamazumi & Quick Kaizen`. 3) Réserver rapidement le renommage GitHub `sgsmcfe/TickTakt` (GitHub redirige automatiquement `sgsmcfe/TimeStudy` → `sgsmcfe/TickTakt` tant qu'aucun nouveau repo `TimeStudy` n'est recréé) et, si souhaité plus tard, le domaine `ticktakt.app` ou `ticktakt.dev`. |
| **2. Perception de *PolyForm Shield 1.0.0* sur GitHub** | GitHub affiche `License: Other` (absent de SPDX). Une frange puriste (Hacker News / Reddit) sanctionne sévèrement tout projet qui se dit « open-source » sous licence *Source-Available*. | **Ne jamais utiliser l'étiquette « Open-Source » pour la licence.** Dire fièrement et clairement en 3 lignes *above-the-fold* : **« Source-Available (`PolyForm Shield 1.0.0`) — 100 % gratuit pour vos usines, ateliers, consultants et études internes. Seule la revente ou le repackaging en produit concurrent est interdit. »** En 2026 (ex. *pnpm/pnpr*, *Eustress*, *KSail*), cette transparence directe est respectée sur HN/Reddit. |
| **3. Rupture de données locales IndexedDB & fichiers `.timestudy.json`** | `IdbKV` ouvre actuellement la base `'timestudy-db'` (`src/storage/persistence.ts:23`). Un simple renommage vers `'ticktakt-db'` effacerait visuellement toutes les études stockées chez les utilisateurs existants ! De même, le changement de nom de dépôt GitHub change l'origine GitHub Pages *path* (même origine `https://sgsmcfe.github.io`, donc **même IndexedDB partagé**, bonne nouvelle !), mais `localStorage`/handle et anciens fichiers `.timestudy.json` doivent rester lisibles. | **Migration silencieuse et non destructive** dans `persistence.ts` : si `'ticktakt-db'` est vide au démarrage, copier automatiquement toutes les clés de `'timestudy-db'` vers `'ticktakt-db'` (sans supprimer `'timestudy-db'`). Écriture au nouveau format `.ticktakt.json`, lecture transparente de `.ticktakt.json` **et** `.timestudy.json` (y compris dans `FolderAutosaver` et `CompareView`). Garder `window.__timestudy` en alias de `window.__ticktakt` le temps de la transition. |
| **4. Déséquilibre bilingue FR/EN** | L'app démarre en `fr`, mais 80 % du contenu des vues est en `en`, la doc GitHub est hybride (`README`, `MEMOIRE_TECHNIQUE`, `USER_GUIDE`, `ARCHITECTURE` en EN ; `BENCHMARK`, `METHODOLOGIE` en FR). | **Règle claire :** 1) **GitHub & docs techniques publiques** : anglais par défaut pour la portée internationale, avec synthèse/docs méthodologiques FR assumées et clairement étiquetées `[FR]`. 2) **UI applicative** : supprimer le Franglais sur toute la coque, les titres/sous-titres des 16 vues, les états vides, la topbar et le bandeau Simulation via `src/utils/i18n.ts` (vrai basculement propre FR ↔ EN). |
| **5. Références résiduelles dans les 12 skills, hooks et tests** | 40 fichiers référencent `timestudy` (dont 96 occurrences dans `scripts/e2e-scenarios.mjs`, 20 dans `moduleHelp.ts`, 13 dans `e2e-hmi-crash-test.mjs`, 11 dans `e2e-verify.mjs`, 4 dans `start-timestudy.bat`). | Découpage strict en **5 lots atomiques** (Phase 4) + garde-fou final `grep -rni "timestudy"` ne laissant que les ponts de rétrocompatibilité explicites (`.timestudy.json`, `timestudy-db`, note historique `v1.2 → TickTakt`). |

---

## 6. Démo vitrine — Pourquoi dépasser EV-Pack & Benchmark des 4 scénarios

### 6.1 Audit chirurgical des limites actuelles de `Demo B` (`src/data/demoEvPack.ts`)

`EV-Pack Module 400V` a été conçu comme un smoke test industriel de 1re génération, mais il laisse **plus de la moitié des algorithmes avancés de TickTakt totalement dormants** :

| Capacité moteur déjà codée dans `src/engine/` | Présence dans EV-Pack actuel | Conséquence en démo |
|---|---|---|
| **Mixed-Model haute variabilité (6–8 variantes)** | ❌ 2 variantes seulement (`60` / `82 kWh`) | Le graphique Mixed-Model paraît plat et anecdotique. |
| **PERT multi-branches convergent → VSM Braglia** | ❌ 1 chaîne linéaire triviale (`o1,o2→o3→o5→o7→o9→o10→o11→o12`) | La contraction PERT→VSM en couloirs convergents ne se déclenche jamais ! |
| **Tukey IQR + Grubbs outliers & Student `N_req`** | ⚠️ 5 cycles synthétiques (`±1.2s`), 1 seul pic (`o6`) | Pas assez d'observations pour voir de vrais *outliers* piégés ni la convergence `N / N_req`. |
| **Causes `(Muda + Note)` récurrentes & PDCA `muda_note`** | ❌ 0 groupe récurrent (`mudaNotes` inutilisé) | Le panneau `#muda-groups-panel` (pourtant majeur en Quick Kaizen) est vide ! |
| **Segments interrompus (`segmentGroupId`) & Batch (`×N`)** | ❌ 0 segment interrompu, 0 opération en lot (`batchSize = 1` partout) | Amortissement pièce et fusion de segments invisibles. |
| **Basic MOST à `N = 0` (sans chronométrage)** | ❌ 0 opération `mostSequence` | Impossible de montrer le couplage temps prédéterminé + chrono réel. |
| **Baton Zones, Postes parallèles (`×2`), Temps masqué 1/K** | ❌ 0 Baton Zone, 0 poste parallèle, 0 masquage périodique `1/K` | 3 fonctions différenciantes de Yamazumi restent cachées. |
| **SMED Pit-Crew riche (25–30 micro-opérations)** | ⚠️ 5 tâches macro seulement (`sm1`–`sm5`) | Le Gantt Pit-Crew (3–4 régleurs) et l'EPEI sont sous-exploités. |
| **Study Diff T0 vs T1** | ❌ Aucun snapshot T0/T1 comparatif embarqué | La vue `Comparer` s'ouvre vide tant qu'on n'importe pas un fichier externe. |

### 6.2 Comparaison des 4 scénarios de démonstration exigeants

| Scénario candidat | Ce qu'il stresse le mieux | Vues brillamment démontrées | Limite si choisi seul |
|---|---|---|---|
| **S1 — Ligne Mixte Haute Variabilité & Contraintes Croisées** *(6–8 variantes, PERT convergent, Baton Zones, parallélisme ×2, masquage 1/K, REBA critique, MOST `N=0`, segments interrompus, causes Muda groupées)* | Yamazumi, PERT/CPM, SWCT, Variations/Student/Tukey/Grubbs, REBA/SOP, Mini-VSM multi-flux, PDCA ROI | **13 / 16 vues** (le cœur de l'ingénierie industrielle) | SMED reste secondaire si on n'y ajoute pas une vraie gamme de changement de série. |
| **S2 — SMED Pit-Crew Ultra-Court (25–30 micro-opérations + EPEI)** | SMED 4 étapes, Gantt Pit-Crew 3–4 équipes, conversion IED→OED, EPEI, ROI arrêt machine | **SMED + PDCA + Capacité** | Trop focalisé changement de série pour servir d'unique vitrine équilibrage/flux. |
| **S3 — Flux Tendu Multi-Îlots & Déplacements Critiques (Live 0-vidéo + A\* + Water Spider + WIP + T0/T1)** | Live Stopwatch + Live Gantt 0-vidéo, Shopfloor Layout multi-obstacles, Spaghetti A\*, Buffers WIP/VSM, Study Diff T0→T1 | **Live + Layout + Spaghetti + VSM + Compare** | Moins riche en variabilité statistique vidéo/Mixed-Model. |
| **S4 — Benchmark de Stress Reproductible (1 500+ obs, outliers piégés, interruptions, off-cycle mixtes, MOST `N=0`)** | Performance client-side (`< 800 ms`), robustesse statistique, amortissement pièces, zéro lag DOM | **Variations + Gantt + Crash-Test perf** | Trop lourd (1 500 obs) comme *premier contact* visuel dans la timeline pour un visiteur découvrant l'app. |

### 6.3 Recommandation architecturale : Duo de Démos Vitrine + Benchmark Stress dédié

Pour couvrir **100 % des 16 vues** sans sacrifier la lisibilité au premier clic :

1. **Démo Vitrine Principale (remplace/surclasse Demo B — `Demo Pro · AeroDrive e-Axle 800V`)** — **Fusion calibrée de S1 + S2 + S3** :
   - **Ligne d'assemblage électromécanique multi-îlots (6 postes dont 1 poste parallèle `×2` et 1 monument `Fixed` + 2 zones logistiques + 2 obstacles A\* dont 1 allée contournable)**, **5 opérateurs** (dont 1 **Baton Zone** partagée `OP2↔OP3` et 1 **Water Spider** sur tournée hors-cycle).
   - **6 variantes Mixed-Model** (`Base 400V`, `Perf 800V`, `AWD Dual`, `Export Cold`, `Heavy Duty`, `Prototype Fleet`) avec mix pondéré réaliste et enveloppes min–max marquées.
   - **PERT multi-branches convergent** (sous-assemblage Stator + sous-assemblage Onduleur → mariage Carter → Test EoL) déclenchant la **contraction multi-flux VSM (Braglia)** + **3 buffers WIP** (dont 1 saturé `wipMax > maxCapacity`).
   - **Statistique riche (~180 observations sur 12 cycles)** : 1 opération en **lot `×4`**, 2 cycles avec **segments interrompus (`segmentGroupId`)**, 1 opération **`Basic MOST` à `N = 0`**, **1 opération masquée en régime permanent + 1 opération périodique masquée `1/3`**, **3 outliers Tukey/Grubbs piégés**, et **2 causes `(Muda + Note)` récurrentes** (`6` et `4` occurrences) alimentant `#muda-groups-panel` et 1 carte PDCA `muda_note`.
   - **Module SMED Pit-Crew poussé intégré** : **24 micro-opérations SMED** (mix chronométrées Vidéo + Live + Estimées) sur changement de référence `400V → 800V`, réparties en 3 équipes Pit-Crew, réduisant le temps d'arrêt de ~28 min à `< 9 min` et divisant le lot **EPEI** par 3.
   - **Ergonomie & TWI SOP** : 2 postes en zone rouge **REBA ≥ 11/15** + fiches TWI complètes prêtes à imprimer A3.
   - **Portefeuille PDCA Master (14 cartes sur les 9 sources)** avec ROI consolidé **> 140 k€/an** sans double comptage + mode **Measured vs Simulation** immédiat dans `Comparer (T0 vs T1)`.

2. **Démo Secondaire Rapide (refonte de Demo A — `Demo Quick Kaizen · Cellule Hydraulique Live`)** — **Orientée S3 / Prise en main 60 secondes** :
   - **Scénario 100 % Live Stopwatch 0-vidéo + flux multi-îlots** (4 postes en U, 3 opérateurs, 1 obstacle central, 12 cycles rapides, 10 opérations cycliques + 2 hors-cycle + 1 cause Muda récurrente) — idéale pour montrer le *Quick Kaizen* de terrain sans vidéo en moins de 60 secondes.

3. **Benchmark de Stress Reproductible (S4 — `1 500+ obs`)** :
   - Intégré comme **générateur déterministe dédié dans `scripts/e2e-hmi-crash-test.mjs`** (et testable via `npm run test:crash`), avec `1 500+` observations, outliers piégés, segments interrompus, off-cycle mixtes et `Basic MOST` à `N = 0` — servant de preuve chiffrée publique dans le README et la doc qualité, sans alourdir l'ouverture initiale des démos utilisateurs.

---

## 7. Verdict argumenté & Top 5 des changements à plus fort impact

### Verdict
1. **Nom validé sans réserve : `TickTakt`** — distinctif, zéro collision GitHub/Lean, prononçable internationalement, ancré dans le vocabulaire TPS (`Takt`), **sans suffixe « A3 »** et **logotype épuré sans sous-titre**.
2. **Identité visuelle verrouillée :** Bleu Encre (`#1746A2`), Papier Crème/Stone (`#EFECE4` / `#E7E1D5`), Deep Sumi (`#0E0D0B` / `#1C1A17` / `#7EB6FF`), police **`Inter`** (700 titres, `>= 12px` strict partout, zéro CDN), icônes SVG `1.5px` et nouveau symbole **métronome géométrique à barres horizontales (Yamazumi / Takt)**.
3. **Architecture de marque retenue :** *TickTakt* (Précision & Rythme) + preuve *100 % Local / Zero-Cloud / By User, For User* + preuve *ROI PDCA sans double comptage*.

### Top 5 des changements à plus fort impact

| Rang | Changement | Pourquoi c'est décisif |
|---|---|---|
| **#1** | **Refonte complète de l'identité & du « First 5 Seconds » GitHub + App** *(Nom `TickTakt`, symbole métronome/Takt, logotype sans sous-titre, bannière hero + OG 1280×640 + captures Light/Dark + GIF 60s + encart clair `100 % Local` & `PolyForm Shield`)* | Multiplie immédiatement la compréhension, la crédibilité industrielle et le taux de conversion visiteur → essai / *star* GitHub. |
| **#2** | **Démo Vitrine Industrielle « AeroDrive e-Axle 800V » (S1+S2+S3) + Démo Quick Kaizen Live (Demo A) + Stress 1 500+ obs** | Rend enfin visibles les 7 pépites algorithmiques aujourd'hui dormantes (6 variantes, PERT→VSM Braglia, 24 tâches SMED Pit-Crew, Baton Zone, `×2`, `1/K`, MOST `N=0`, groupes `(Muda+Note)`, `REBA 11+`). |
| **#3** | **Éradication complète du Franglais + Polish UI/Microcopy des 16 vues + Cartouche Print A3** | Passe d'un ressenti « outil interne en cours de traduction » à un logiciel de calibre industriel irréprochable en FR comme en EN, y compris sur les impressions PDF A3 et l'Excel 12 feuilles brandé TickTakt. |
| **#4** | **Migration technique zéro casse (`timestudy-db` → `ticktakt-db`, `.timestudy.json` ↔ `.ticktakt.json`, `start-ticktakt.bat`)** | Garantit 0 perte de données pour les études existantes, 0 régression sur les ~465 tests + 10 Use Cases + 32 balayages WCAG 2.2 AA, et conformité stricte `SCHEMA_VERSION = 1`. |
| **#5** | **Recalage intégral de la documentation & du narratif « By User, For User »** | Aligne `README.md`, `docs/*`, `moduleHelp.ts` (sync `MEMOIRE_TECHNIQUE.md`), `AGENTS.md`, `NOTICE` et le playbook de lancement (LinkedIn FR/EN, Reddit, Show HN) sur la réalité exacte du code (`3` + `10` + `3` = `16` vues). |

---

## 8. Décisions Verrouillées (`/grill-me`) & Synthèse de l'Audit Visuel Live (16 vues)

Suite à l'atelier de cadrage `/grill-me`, à la référence logo fournie et au balayage visuel automatisé dans Chromium (`1440×900`, modes Clair & Sombre, **16 vues** + menus/tiroirs), les décisions suivantes sont **verrouillées** pour les Phases 1 à 5 :

| Axe | Décision verrouillée |
|---|---|
| **Positionnement & Signature** | **Précision · Rythme · Équilibre — *By User, For User*** (avec preuves 100 % Local / Zero-Cloud et ROI PDCA sans double comptage). |
| **Identité & Logotype exact** | **TickTakt** (sans suffixe « A3 », **sans sous-titre**) : wordmark `Tick` (`Inter 400`) + **`Takt`** (`Inter 700`), **100 % monochrome Bleu Encre (`#1746A2`)** en Light (`#7EB6FF` en Dark Deep Sumi) — zéro rouge dans le logo. Symbole métronome géométrique (`1.5px`) à pyramide fine, capuchon apex, axe central, **5 barres horizontales étagées** (dégagées autour du balancier), pivot circulaire sur ligne de base prolongée en pointillés Takt de chaque côté, balancier incliné à droite avec contrepoids trapézoïdal + arc d'oscillation pointillé, 2 pieds trapézoïdaux sur ligne de sol. |
| **Versionning** | **`TickTakt v2.0.0`** (conservation stricte de `SCHEMA_VERSION = 1` rétrocompatible). |
| **Langue par défaut & i18n** | **Anglais (`EN`) par défaut** au 1er lancement (portée internationale GitHub Pages), avec bascule **`FR` en 1 clic** et éradication complète du Franglais sur la coque, les 16 vues, les menus et l'impression A3. |
| **Premier contact (First 5 Seconds)** | **Bandeau / accueil rapide au 1er lancement uniquement** (mémorisé en `prefs`, zéro pop-up commerciale récurrente) proposant 3 entrées directes : *Nouvelle étude Vidéo · Chrono Live (0-vidéo) · Explorer AeroDrive 800V*. |
| **Catalogue de démos (3 + Stress)** | 1) **Demo Pro · AeroDrive e-Axle 800V** (vitrine complète), 2) **Demo Quick Kaizen · Cellule Hydraulique Live** (0-vidéo rapide), 3) **Demo Standard · EV-Pack Module 400V** (conservée en 3e démo dans `Fichier ▾`) + **Benchmark Stress `1 500+ obs`** dans `scripts/e2e-hmi-crash-test.mjs`. |
| **Packaging GitHub & Renommage** | Pack complet dans le repo (Hero banner quadrillé + logo exact, Social Preview OG `1280×640`, favicon SVG, captures Playwright Light/Dark sur AeroDrive 800V, playbook Markdown `03-launch-playbook.md`), livraison en PR (`ship-pr`) puis renommage `sgsmcfe/TimeStudy` → `sgsmcfe/TickTakt` + MAJ About/Topics/Homepage en fin de Lot 5. |
| **Chasse aux défauts visuels** | **18 familles de défauts visuels/ergonomiques** repérées en live sur les 16 vues (scrollbar horizontale sidebar, `⌘K` tronqué, pistes `.seg` asymétriques, grille 8 KPIs asymétrique sur Overview, collisions SVG sur Pareto `↓ PNG`, Dispersion `#1..#16`, Gantt `All Operations`, Yamazumi `Takt`, PERT `↓ PNG`/durées, Capacité rouge-sur-vert, double signe `+-2.9 pts` sur Mini-VSM Sim, `CompareVisuals` illisible à 8 boîtes, tables cachant `+ PDCA`, `snake_case` dans Layout) → intégrées intégralement dans le plan de correction (Lots 2 & 3, détaillées dans `02-design-system.md` et `04-migration-plan.md`). |

