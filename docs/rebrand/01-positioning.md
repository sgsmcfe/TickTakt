# Phase 1 — Stratégie Marketing, Positionnement & Architecture de Marque : TickTakt

> **Marque cible :** **TickTakt** (`v2.0.0`, `SCHEMA_VERSION = 1`)  
> **Signature directrice :** *Précision · Rythme · Équilibre — By User, For User*  
> **Périmètre :** Positionnement concurrentiel, 4 personas industriels, règles de marque & licences, convention de fichiers et glossaire harmonisé FR/EN des 3 piliers & 16 vues.

---

## 1. Positionnement & Matrice Concurrentielle (6 Axes)

**TickTakt** occupe un espace laissé vacant par le marché : celui d'une **suite complète d'ingénierie industrielle de calibre atelier**, capable de couvrir la chaîne continue **`Mesure (Vidéo & Live) → Analyse (Statistique, Yamazumi, PERT, SMED, A*, VSM, Capacité) → PDCA (ROI consolidé, TWI SOP/SWS, Diff T0/T1)`**, tout en fonctionnant **à 100 % localement dans un simple navigateur de PC d'usine**.

| Axe de comparaison | **TickTakt** (`v2.0.0`) | **AVIX Suite** *(Solme AB)* | **Timer Pro Professional** *(ACSCO)* | **TiCon** *(MTM / TAKTIQ)* | **Excel + Chronomètre manuel** |
|---|---|---|---|---|---|
| **1. Souveraineté & Privacy (RGPD / CSE)** | **★★★★★ État de l'art** — 100 % client-side, 0 requête réseau sortante, 0 cloud, **floutage mosaïque irréversible 14×14 px local** avant tout export. | ★★★☆☆ Desktop local (Windows), mais écosystème éditeur fermé & licence serveur/poste ; anonymisation non systématique client-web. | ★★★☆☆ Client Windows local ; partage de rushs souvent manuel ou via modules additionnels. | ★★★☆☆ Desktop / Cloud / SAP-Teamcenter ; données hébergées selon contrat IT entreprise. | ★★★★☆ Local par défaut, mais aucune anonymisation vidéo intégrée ni traçabilité des prises. |
| **2. Déploiement « Work PC Ready »** | **★★★★★ Zéro installation** — Ouvre dans Chrome/Edge (`https://`, intranet IIS/SharePoint, ou 1 clic `start-ticktakt.bat`), fonctionne hors ligne après 1er chargement, autosave dossier local + IndexedDB + support Brave. | ★★☆☆☆ Installateur Windows lourd, droits admin IT requis, cycles de validation DSI de plusieurs mois. | ★★☆☆☆ Client Windows `.exe` lourd + dépendances Office/codecs, verrouillé sur poste unique. | ★☆☆☆☆ Déploiement IT lourd (ERP/PLM, licences flottantes, formation certifiante). | ★★★★★ Déjà présent sur tous les PC d'usine. |
| **3. Profondeur Lean & *Quick Kaizen*** | **★★★★★ 16 vues intégrées** — LRT + Student `N_req` + Tukey/Grubbs + Basic MOST `N=0` + Mixed-Model Yamazumi + RPW/PERT + temps masqué 1/K + Baton Zones + Shojinka + SMED Pit-Crew/EPEI + A\* Spaghetti + Mini-VSM Braglia + REBA/RULA + TWI SOP/SWS. | ★★★★★ Très profond en vidéo, Yamazumi, SMED, FMEA, Ergo et SOP — référence historique de la catégorie F1. | ★★★★☆ Solide en chrono vidéo, Yamazumi, SMED et SOP vidéo ; moins intégré sur PERT/VSM/A\* dans un seul flux. | ★★★★★ Référence mondiale en PMTS (MTM-1/UAS/MEK) et EAWS ; moins orienté *Quick Kaizen* rapide sur ligne. | ★☆☆☆☆ Formules fragiles, pas de vidéo synchronisée, pas de PERT/A\*/SMED Pit-Crew, erreur humaine élevée. |
| **4. Ergonomie, Vitesse Terrain & Design** | **★★★★★ Conçu sur la ligne** — Raccourcis 1 main `A–Z` / `Enter` / `Alt+0..9`, bascule Vidéo ↔ Live 0-vidéo, fenêtres détachables multi-écrans, thèmes Papier Crème / Deep Sumi vérifiés **0 violation WCAG 2.2 AA**, mode Projection, `⌘K`. | ★★★☆☆ Interface desktop Windows riche mais vieillissante et dense pour des ateliers rapides. | ★★☆☆☆ UI Windows historique datée, courbe d'apprentissage élevée. | ★★☆☆☆ Ergonomie ERP/expert nécessitant formation dédiée. | ★★☆☆☆ Saisie papier → ressaisie bureau chronophage (pertes de 2 à 4 h par chantier). |
| **5. Preuve ROI, PDCA & Traçabilité T0→T1** | **★★★★★ Single Source of Truth** — Hub Master PDCA évaluant tous les moteurs ensemble (**0 double comptage**), marge *leave-one-out*, Payback CapEx, Study Diff 8 KPIs `T0 → T1`, **Excel 12 feuilles réconcilié**. | ★★★☆☆ Exportations solides, mais consolidation financière multi-chantiers rarement unifiée sans double comptage. | ★★★☆☆ Rapports avant/après par module, consolidation ROI manuelle dans Excel. | ★★★☆☆ Chiffrage temps standard de référence ; pilotage *Quick Kaizen* PDCA hors périmètre natif. | ★★☆☆☆ Chiffrages ad hoc sujets au double comptage et non reliés aux mesures brutes. |
| **6. Modèle d'accès & TCO** | **★★★★★ 0 € pour usines, ingénieurs & consultants** — *Source-Available* (`PolyForm Shield 1.0.0`), code auditable, formules transparentes, licence commerciale uniquement en cas de revente / produit concurrent. | ★☆☆☆☆ Commercial fermé sur devis (plusieurs milliers d'€/poste/an + maintenance). | ★★☆☆☆ Commercial fermé sur devis + maintenance annuelle. | ★☆☆☆☆ Tarification entreprise élevée + certification MTM obligatoire. | ★★★★★ Inclus dans Microsoft 365 (mais coût caché massif en temps ingénieur). |

### Synthèse du fossé défensif (*Moat*) de TickTakt
1. **L'équation impossible des concurrents :** *Puissance AVIX/TiCon* **×** *Déploiement zéro-IT d'un fichier HTML* **×** *Confidentialité vidéo absolue (0 cloud + floutage 14×14 px irréversible)* **×** *0 € d'usage terrain*.
2. **L'authenticité « By User, For User » :** chaque détail (raccourcis `A–Z`, auto-pause vidéo vs auto-chain Live, relink batch multi-vidéos, formules auditées inline, zéro popup commerciale) crée une **confiance immédiate entre pairs ingénieurs** qu'un éditeur SaaS ne peut pas imiter.

---

## 2. Personas & Propositions de Valeur par Cible

### Persona 1 — L'Ingénieur Méthodes / Industrial Engineer *(Utilisateur cœur)*
- **Contexte & Douleurs :** Jongle entre des vidéos GoPro/smartphone, des classeurs Excel fragiles et des demandes d'équilibrage urgentes. N'a ni budget de 5 000 €/poste ni 6 mois pour faire approuver un logiciel par la DSI. Doit défendre ses temps standards devant la production et le CSE.
- **Ce que TickTakt lui apporte :**
  - Chronométrage rapide au clavier (`A–Z`, `Enter`, `Alt+0` routage auto) + bascule **Live Stopwatch 0-vidéo** directement sur la ligne.
  - Rigueur statistique inattaquable : **LRT**, **Student `N_req`**, détection d'aberrants **Tukey IQR + Grubbs**, **Basic MOST** (même à `N = 0`), **Allure & PFD** par opération, regroupement `(Muda + Note)` et relecture **PiP Grille 2×2**.
  - Moteurs d'équilibrage complets : **Mixed-Model Yamazumi**, **Auto-RPW sous contraintes PERT & Monuments `Fixed`**, **temps masqué 1/K**, **Baton Zones**, **Shojinka `1 → N`**, **SMED Pit-Crew/EPEI**, **Spaghetti A\*** et **REBA/RULA**.
- **Phrase déclencheur :** *« Chronométrez, équilibrez et prouvez vos standards sans jamais quitter le navigateur ni perdre une seconde en ressaisie Excel. »*

### Persona 2 — Le Directeur d'Usine / Operations Director *(Sponsor & Décideur)*
- **Contexte & Douleurs :** Exige des chantiers Kaizen qui se traduisent en **capacité réelle** et en **euros vérifiés**, sans exposer les vidéos d'atelier sur des clouds tiers ni déclencher un blocage IT/RGPD/CSE.
- **Ce que TickTakt lui apporte :**
  - **Conformité IT & RGPD native :** 0 serveur, 0 fuite de données, floutage irréversible des opérateurs avant archivage ou impression A3.
  - **Preuve financière sans double comptage :** le **Master PDCA & ROI Hub** consolide heures gagnées/an, économies MO + arrêts SMED, CapEx et **Payback en mois** dans un registre unique.
  - **Pilotage capacitaire & réalisation :** extrapolation `1×8 → 5×8`, simulation `T0 → T1` (**Compare / Study Diff 8 KPIs**), et rapport **PDF A3 paysage** prêt pour le COMEX/Obeya.
- **Phrase déclencheur :** *« Zéro cloud, zéro ticket IT, et un bilan PDCA consolidé en €/an sans double comptage entre vos chantiers. »*

### Persona 3 — Le Consultant Lean / Animateur *Quick Kaizen* *(Multiplicateur d'adoption)*
- **Contexte & Douleurs :** Intervient sur des sites clients différents chaque semaine, souvent sur des réseaux invités ou des PC clients verrouillés, avec 3 à 5 jours pour mener un chantier *Quick Kaizen* du chrono au standard affiché au poste.
- **Ce que TickTakt lui apporte :**
  - **Prêt en 10 secondes sur n'importe quel site :** ouvre dans Edge/Chrome ou en local via `start-ticktakt.bat`, livrables **Excel 12 feuilles** et **fiches TWI SOP/SWS** prêts à remettre au client en fin de semaine.
  - **Usage gratuit légalement clarifié :** *PolyForm Shield 1.0.0* autorise explicitement les consultants à utiliser TickTakt gratuitement comme **outil de travail** chez leurs clients (sans revendre ni rebrander le logiciel).
  - **Animation d'atelier visuelle :** Mode Présentation plein écran, bascule Mesuré ↔ Simulation en direct devant l'équipe, export PNG 2× propre pour supports A3.
- **Phrase déclencheur :** *« Du chronométrage Live sur la ligne aux fiches TWI et au classeur Excel 12 feuilles — dans le même après-midi, chez n'importe quel client. »*

### Persona 4 — Le Praticien Pair-à-Pair (*« By User, For User »*) *(Ambassadeur & Contributeur GitHub)*
- **Contexte & Douleurs :** Méfiant envers les outils « boîte noire » remplis de marketing IA et de télémétrie cachée. Veut comprendre les formules, vérifier les cas limites, échanger entre usines sur des méthodes réelles.
- **Ce que TickTakt lui apporte :**
  - **Transparence totale :** 16 modales d'aide `(?)` avec formules explicites, exemples chiffrés, limites méthodologiques et sources académiques inline (synchronisées dans `docs/MEMOIRE_TECHNIQUE.md`).
  - **Qualité logicielle vérifiable :** code TypeScript strict, 15 moteurs purs testés par ~465 tests + 1 000 usines Monte Carlo, 0 appel réseau vérifié par Playwright.
  - **Format ouvert & pérenne :** fichiers `.ticktakt.json` lisibles, auto-réparés par `sanitizeProject()` (`SCHEMA_VERSION = 1`).
- **Phrase déclencheur :** *« Fait par un ingénieur de terrain, pour les praticiens du terrain — chaque formule est visible, chaque calcul est testable, vos données restent chez vous. »*

---

## 3. Architecture de Marque & Nomenclature

### 3.1 Règles d'usage du nom **TickTakt**
- **Graphie officielle unique :** **`TickTakt`** (CamelCase, `T` majuscule sur `Tick` et `T` majuscule sur `Takt` ; jamais `Ticktakt`, `ticktakt` en prose, ni `Tick-Takt`).
- **Sans suffixe :** jamais de suffixe « A3 », « Pro », « Studio » ou « Suite » dans le nom de marque, le nom du dépôt ou le titre de l'application.
- **Logotype sans sous-titre :** dans l'interface (`Sidebar.tsx`), le favicon et les en-têtes, le logotype affiche uniquement le symbole métronome + `Tick`**`Takt`** (zéro sous-titre sous le nom).
- **Identifiants techniques :**
  - Dépôt GitHub : `sgsmcfe/TickTakt` (`https://github.com/sgsmcfe/TickTakt`)
  - GitHub Pages : `https://sgsmcfe.github.io/TickTakt/`
  - Package npm (`private: true`) : `"name": "ticktakt"`, `"version": "2.0.0"`
  - Base IndexedDB : `'ticktakt-db'` (avec auto-migration silencieuse en lecture seule depuis `'timestudy-db'`)
  - Lanceur Windows : `start-ticktakt.bat` (avec `start-timestudy.bat` maintenu comme pont transparent vers `start-ticktakt.bat`)

### 3.2 Clarification juridique simple (*PolyForm Shield 1.0.0* & *CC BY-NC-SA 4.0*)

Pour éliminer toute ambiguïté auprès de la communauté GitHub, des directions d'usine et des consultants, **TickTakt** distingue systématiquement le modèle **Source-Available** d'une licence OSI open-source, avec un tableau lisible en 5 secondes :

| Usage | Code source (`PolyForm Shield 1.0.0`) | Documentation `docs/` (`CC BY-NC-SA 4.0`) |
|---|---|---|
| **Usage personnel, étudiant ou recherche** | ✅ Gratuit & autorisé | ✅ Gratuit (avec attribution) |
| **Usage interne en usine / entreprise (toute taille, intranet IIS/SharePoint)** | ✅ Gratuit & autorisé | ✅ Usage interne non commercial |
| **Usage par un consultant Lean comme outil de travail chez ses clients** | ✅ Gratuit & autorisé *(livrer vos analyses, Excel, SOP, PDF)* | ⚠️ Hors vente directe de supports de formation / livrables dérivés de `docs/` |
| **Modifier le code ou forker pour un besoin interne non concurrent** | ✅ Gratuit & autorisé *(conserver `LICENSE` & `NOTICE`)* | ✅ Partage à l'identique non commercial |
| **Revendre, rebrander, héberger en SaaS ou bâtir un outil concurrent (gratuit ou payant)** | ❌ Interdit sans licence commerciale | ❌ Interdit sans licence commerciale |
| **Scraping / Entraînement IA (TDM EU DSM Art. 4)** | ❌ Droits expressément réservés (`NOTICE`, `robots.txt`, `tdm-reservation`) | ❌ Droits expressément réservés |

> **Mentions légales conservées intactes :**
> - `Required Notice: Copyright (C) 2026 Simon Guimas (https://github.com/sgsmcfe/TickTakt)`
> - `Licensor Line of Business: TickTakt — Lean Video & Live Time Study, Yamazumi, Spaghetti, SMED, SOP/SWS, Ergonomics & Industrial Engineering Software (https://sgsmcfe.github.io/TickTakt/)`

### 3.3 Convention des fichiers & Rétrocompatibilité (`SCHEMA_VERSION = 1`)
- **Nouvelle extension canonique d'écriture :** `<nom-etude>.ticktakt.json` (export manuel, *Save As*, et `FolderAutosaver`).
- **Rétrocompatibilité totale en lecture :** les sélecteurs de fichiers (`FileMenu`, `CompareView`, import JSON) acceptent **indifféremment `.ticktakt.json`, `.timestudy.json` et `.json`**, tous réparés de manière idempotente par `sanitizeProject()` (`SCHEMA_VERSION = 1`).
- **Template d'import matrice :** `ticktakt-matrix-template.xlsx` (onglet `TickTakt Matrix`), tout en continuant d'importer sans changement tout classeur `.xlsx` / `.csv` existant (y compris `timestudy-matrix-template.xlsx`).
- **Exports analytiques :** `<nom-etude>.xlsx` (12 feuilles exactes conservées), `<nom-graphique>.png` (2× DPI), impression **PDF A3 paysage** avec cartouche TickTakt.

---

## 4. Glossaire Harmonisé FR / EN — 3 Piliers & 16 Vues

Ce glossaire fait foi dans [`src/utils/i18n.ts`](../../src/utils/i18n.ts), [`src/state/StudyStore.ts`](../../src/state/StudyStore.ts), [`src/data/moduleHelp.ts`](../../src/data/moduleHelp.ts), `README.md` et toute la documentation `docs/` (langue par défaut **`EN`** au 1er lancement, bascule **`FR`** en 1 clic).

| Pilier (EN / FR) | `ViewId` | Nom officiel **EN** *(défaut)* | Nom officiel **FR** *(concis, 0 troncature sidebar)* | Rôle dans le flux |
|---|---|---|---|---|
| **1. Measure · Gemba**<br>*1. Mesure · Gemba* | `layout` | **Shopfloor Layout** | **Plan d'atelier** | Implantation 2D (grille `25 cm` / `1 ft`), postes, zones, obstacles A\* |
| *(3 vues)* | `ops_setup` | **Operations & Stations** | **Opérations & Postes** | Gamme, opérateurs, stations, batch, MOST, REBA, import matrice |
| | `phase1` | **Video & Live Timing** | **Chrono Vidéo & Live** | Capture vidéo (1 ou 2 vidéos), Chrono Live 0-vidéo, Gantt multi-pistes, fenêtres détachables |
| **2. Analyse · Diagnostic**<br>*2. Analyse · Diagnostic* | `settings` | **Methodology & Rules** | **Méthodologie & Règles** | Presets Toyota/BTE/Strict, LRT, Allure/PFD, Student, unités, coûts |
| *(10 vues)* | `overview` | **Executive Overview** | **Synthèse Exécutive** | Tableau de bord direction 2×2 (Mesuré vs Sim), KPIs clés, ROI PDCA |
| | `variations` | **Variations & Mudas** | **Variations & Mudas** | LRT, `N / N_req`, Tukey/Grubbs, Pareto Mudas, causes `(Muda + Note)` groupées, PiP `2×2` |
| | `gantt` | **Gantt & SWCT** | **Gantt & SWCT** | Gantt observé temps réel + SWCT standard (temps masqué, attente PERT/WIP) |
| | `pert` | **PERT & Precedence** | **PERT & Précédences** | DAG antériorités, chemin critique CPM, marges, levée par buffer WIP |
| | `yamazumi` | **Yamazumi & Balance** | **Yamazumi & Équilibre** | Équilibrage Opérateur/Poste, Mixed-Model, Auto-RPW, Baton Zones, `×N`, 1/K, Shojinka, REBA |
| | `smed` | **SMED Analysis** | **Analyse SMED** | Changement de série 4 étapes (IED/OED), Pit-Crew multi-équipes, EPEI |
| | `spaghetti` | **Spaghetti Diagram** | **Diagramme Spaghetti** | Routage A\* octile anti-obstacles, km/poste, simulation d'implantation |
| | `vsm` | **Mini-VSM & WIP** | **Mini-VSM & En-cours** | Boîtes multi-flux (contraction PERT Braglia), Loi de Little, PCE, buffers virtuels |
| | `capacity` | **Takt & Capacity** | **Takt & Capacité** | Calcul Takt, régimes `1×8` à `5×8`, modulation par équipe |
| **3. PDCA · Standard & ROI**<br>*3. PDCA · Standard & ROI* | `pdca` | **PDCA & Kaizen ROI** | **PDCA & ROI Kaizen** | Registre maître consolidé (0 double comptage), Payback CapEx, liens modules |
| *(3 vues)* | `sop` | **Standard Work & SOP** | **Standard Work & SOP** | Fiches TWI illustrées, floutage mosaïque 14×14 px irréversible, SWS imprimable |
| | `compare` | **Compare (T0 vs T1)** | **Comparer (T0 vs T1)** | Study Diff 8 KPIs (Mesuré vs Sim ou import `.ticktakt.json` / `.timestudy.json`) |

> **Note d'ergonomie sidebar :** le raccourcissement des 2 libellés français longs (`Chronométrage (Vidéo & Live)` → **`Chrono Vidéo & Live`**, `Méthodologie & Paramètres` → **`Méthodologie & Règles`**, `Yamazumi & Équilibrage` → **`Yamazumi & Équilibre`**) élimine d'emblée la scrollbar horizontale repérée dans l'audit visuel tout en gagnant en impact éditorial.
