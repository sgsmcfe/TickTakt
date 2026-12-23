# Phase 2 — Design System, Identité Visuelle & Audit Exhaustif des 16 Vues : TickTakt

> **Marque :** **TickTakt** (`v2.0.0`) · **Base visuelle :** Papier Crème/Stone (`#EFECE4` / `#E7E1D5`), Cartes Blanches (`#FFFFFF`), Bleu Encre (`#1746A2`), Deep Sumi Dark (`#0E0D0B` / `#1C1A17` / `#7EB6FF`), Typographie `Inter` (`>= 12px`, 0 CDN), SVG `1.5px`.  
> **Source d'audit :** Inspection du code (`src/styles/`, `src/components/`) + balayage visuel live Chromium `1440×900` sur les **16 vues** (Clair & Sombre).

---

## 1. Charte Visuelle TickTakt

### 1.1 Tokens CSS Complets & Vérification WCAG 2.2 AA / AAA

| Rôle sémantique | Token CSS | Light (*Paper Stone*) | Ratio sur `#FFFFFF` / `--bg` | Dark (*Deep Sumi*) | Ratio sur `#1C1A17` | Conformité |
|---|---|---:|---:|---:|---:|:---:|
| **Fond canvas principal** | `--bg` | `#EFECE4` | — | `#0E0D0B` | — | Base |
| **Surface sidebar / secondaire** | `--sidebar` / `--panel-2` | `#E7E1D5` / `#F5F2EB` | — | `#151310` / `#26231E` | — | Base |
| **Surface cartes** | `--panel` | `#FFFFFF` | — | `#1C1A17` | — | Base |
| **Lignes zébrées tableaux** | `--zebra` | `#F9F7F2` | — | `#211F1B` | — | Base |
| **Bordures hairline / fortes** | `--border` / `--border-strong` | `#C2B9A9` / `#7D766B` | — | `#4F483E` / `#7A7266` | — | UI `>= 3:1` |
| **Texte primaire** | `--text` | `#141311` | **18.7:1** / 16.0:1 | `#F5F2EB` | **15.8:1** | AAA |
| **Texte secondaire** | `--text-2` | `#3A3630` | **11.9:1** / 10.2:1 | `#D6D0C4` | **11.5:1** | AAA |
| **Texte tertiaire / méta** | `--text-3` | `#555047` | **7.9:1** / 6.8:1 | `#B3AB9C` | **7.7:1** | AAA |
| **Primaire / Accent marque** | `--accent` / `--accent-text` | `#1746A2` | **8.7:1** / 7.5:1 | `#7EB6FF` | **8.3:1** | AAA |
| **Accent hover / contraste** | `--accent-hover` / `--accent-contrast` | `#103580` / `#FFFFFF` | **11.6:1** | `#9BC6FF` / `#0B1424` | **10.9:1** | AAA |
| **Accent surface douce** | `--accent-soft` | `#E3ECFB` | — | `#1B2D47` | — | AA |
| **VA (Valeur Ajoutée)** | `--va` / `--va-ink` sur `--va-soft` | `#0D7F4D` / `#094C2E` sur `#DCF5E7` | **8.9:1** | `#22B573` / `#8EF0BD` sur `#123526` | **9.4:1** | AAA |
| **NNVA (Non-VA nécessaire)** | `--nnva` / `--nnva-ink` sur `--nnva-soft` | `#E08200` / `#6B3800` sur `#FEF0D1` | **8.6:1** | `#F59E0B` / `#FFD97D` sur `#3B2809` | **9.5:1** | AAA |
| **Muda / Takt** | `--muda` / `--takt` / `--muda-ink` | `#CF221C` / `#C81E1E` / `#7F1414` | **9.1:1** | `#F04438` / `#FF5A52` / `#FFB4AE` | **9.2:1** | AAA |
| **Machine / Automatique** | `--machine` / `--machine-ink` | `#0369A1` / `#08446E` sur `#DFF0FC` | **8.8:1** | `#38A3F1` / `#9CD4FF` sur `#102D44` | **9.1:1** | AAA |
| **Off-Cycle / Logistique** | `--offcycle` / `--offcycle-ink` | `#6D28D9` / `#461B93` sur `#EDE6FE` | **9.3:1** | `#A78BFA` / `#D8C4FF` sur `#2C1E4A` | **9.0:1** | AAA |
| **État désactivé lisible** | `--disabled-bg` / `--disabled-text` | `#ECE8DF` / `#555047` | **6.6:1** | `#26231E` / `#B3AB9C` | **6.4:1** | AA+ |

> **Précision de contraste sur fond `#EFECE4` :** toutes les cartes `.card`, `.kpi` et tableaux restent en `#FFFFFF` (Light) / `#1C1A17` (Dark) avec une bordure hairline `1px solid var(--border)` et une ombre subtile (`--shadow`), assurant un découpage net des modules sur le papier crème `#EFECE4` et la sidebar `#E7E1D5`.

### 1.2 Règles Typographiques (100 % Sans-Serif Technique, Zéro CDN)
- **Famille principale :** `--font: "Inter", "IBM Plex Sans", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, sans-serif;` (aucun appel réseau Google Fonts / CDN — respect strict de l'invariant 0 requête sortante).
- **Chiffres tabulaires & temps :** `--mono: "JetBrains Mono", "IBM Plex Mono", "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace;` avec `font-variant-numeric: tabular-nums` obligatoire sur tous les temps, pourcentages, compteurs et montants financiers.
- **Échelle stricte `>= 12px` (racine `14px` à `100%`) :**
  - Titres de vue (`h2`) : `1.428rem` (`20px`), `font-weight: 700`, `letter-spacing: -0.02em`, `line-height: 1.25`.
  - Titres de cartes (`h3`) : `1.071rem` (`15px`), `font-weight: 700`, `letter-spacing: -0.01em`.
  - Sections / en-têtes tableaux (`h4`, `th`) : `0.857rem` (`12px`), `font-weight: 700`, `text-transform: uppercase`, `letter-spacing: 0.05em`.
  - Corps & cellules tableaux : `0.929rem–1rem` (`13–14px`), `line-height: 1.45`.
  - **Plancher absolu `12px` (`0.857rem`) :** relèvement de toutes les classes qui descendaient à `0.75rem` (`10.5px`) — notamment `.side-legal`, les badges compacts, les étiquettes d'axes SVG et le pied de page Print A3.
  - **Zéro unité orpheline :** les valeurs numériques + unités (`500.7 s`, `180.3 s`, `1 400/wk`) utilisent un espace insécable `\u00A0` ou `white-space: nowrap` pour ne jamais renvoyer `s` seul à la ligne.

### 1.3 Identité du Logo **TickTakt** (Fidèle à la Référence Fournie)

Le logo **TickTakt** est **100 % monochrome Bleu Encre (`#1746A2`)** en mode clair (et `#7EB6FF` en mode sombre Deep Sumi), **sans rouge** et **sans sous-titre**.

1. **Symbole (Métronome géométrique à barres Yamazumi/Takt) :**
   - **Corps :** pyramide trapézoïdale/triangulaire fine (`strokeWidth="1.5"` en icône UI `24–32px`, proportionné en `viewBox="0 0 64 64"` pour la version Hero/OG/Print), capuchon horizontal près de l'apex, ligne de séparation horizontale basse et **2 pieds trapézoïdaux** posés sur une ligne de sol terminée par deux tirets.
   - **Cadence interne :** axe vertical central + **5 barres horizontales pleines étagées** (plus larges en bas, plus courtes vers le haut — écho visuel des barres Yamazumi/Takt), **dégagées proprement** autour de la tige du balancier.
   - **Balancier & oscillation :** pivot circulaire centré sur la ligne de base (centre évidé), tige inclinée à droite (~30°), **contrepoids trapézoïdal** sur le tiers supérieur avec pointe dépassante, et **arc d'oscillation pointillé** discret à droite du sommet.
   - **Ligne Takt latérale :** 2 courts segments horizontaux en pointillés (`---`) prolongés symétriquement à gauche et à droite au niveau du pivot.
2. **Wordmark (sans sous-titre) :**
   - **`Tick`** en `Inter 400` (`font-weight: 400`) + **`Takt`** en `Inter 700` (`font-weight: 700`), `letter-spacing: -0.025em`, même couleur `var(--accent)` (`#1746A2` en Light / `#7EB6FF` en Dark).
   - **Interdiction absolue :** aucun sous-titre sous le logotype dans la sidebar, le header ou le favicon ; aucun suffixe « A3 ».
3. **Déclinaisons techniques :**
   - **Icône complète (`BrandMark`, `24–32px` dans sidebar & Print A3) :** version haute fidélité simplifiée optiquement (`viewBox="0 0 32 32"`, `stroke-width: 1.5`) pour rester nette à `24px`.
   - **Favicon (`public/favicon.svg` & data-URI `index.html`) :** symbole centré sur carré arrondi `#EFECE4` avec bordure subtile `#C2B9A9` et métronome `#1746A2`.
   - **Variantes couleur :** Light (`#1746A2` sur `#EFECE4` / `#FFFFFF`), Dark (`#7EB6FF` sur `#0E0D0B` / `#1C1A17`), Monochrome impression N&B (`#141311`).
   - **Zone de protection :** marge minimale égale à `0.5×` la hauteur du `T` majuscule autour du bloc marque.

---

## 2. Cartographie Exhaustive des 16 Vues — Audit Visuel Live, Corrections & Microcopy

### 2.0 Coque Globale (Sidebar, Topbar, Menus, Tiroir Paramètres, Bandeau 1er Lancement)

| Zone | Défauts captés dans l'audit live (1440×900) | Correction précise (Lots 2 & 3) |
|---|---|---|
| **Sidebar** | Scrollbar horizontale persistante (`Chronométrage (Vidéo & Live)` et `Méthodologie & Paramètres` coupés) ; sous-titre `.brand-sub` à `10.5px` ; pied `Choose autosave folder` / `License` / `Source` en EN même en FR. | Supprimer `.brand-sub` ; afficher `BrandMark` + `Tick`**`Takt`** (`18px`) ; raccourcir les libellés longs FR (`Chrono Vidéo & Live`, `Méthodologie & Règles`, `Yamazumi & Équilibre`) ; `overflow-x: hidden` + `text-overflow: ellipsis` ; traduire 100 % du footer (`i18n.ts`) ; relever `.side-legal` à `12px`. |
| **Topbar** | Nom d'étude coupé des deux côtés ; `#btn-command-palette` rogne `Rechercher…` en `Q R` / `F` ; `Presentation mode` codé en dur en EN. | `max-width: 240px; overflow: hidden; text-overflow: ellipsis` sur `#topbar-study-name` ; `min-width: 190px` et troncature sur le badge de vue dans `#btn-command-palette` pour laisser `Search…` / `Rechercher…` toujours lisible ; traduire `Presentation` / `Présentation`. |
| **Composant `.seg` (global)** | Piste grise vide à droite dans Settings Drawer, Methodology (`[LRT\|Mean\|Median\|Min]`) et Capacity (`[Enter takt\|Calculate]`). | Fixer `.seg { display: inline-flex; width: fit-content; align-self: flex-start; }` et supprimer l'étirement flex sur le dernier enfant. |
| **Bandeau `#sim-banner`** | `Fixed Sim Takt (s)` passe sur 2 lignes ; mélange EN (`KAIZEN SIMULATION MODE`) + FR (`Revenir en Mesuré`). | Traduire 100 % via `i18n.ts` (`MODE SIMULATION KAIZEN` / `KAIZEN SIMULATION MODE`) ; `white-space: nowrap` sur le label Takt fixe. |
| **Menu `Fichier ▾` & `⌘K`** | Franglais (`Demo A` vs `Démo A`, actions FR + tags EN dans `⌘K`). | Uniformiser 100 % FR/EN via `i18n.ts` ; ajouter les **3 démos** (`AeroDrive e-Axle 800V`, `Quick Kaizen Live`, `EV-Pack 400V`) ; afficher `.ticktakt.json` (et mentionner compatibilité `.timestudy.json` sur l'import). |
| **Settings Drawer** | Onglet `Backup & Storage` majoritairement en EN en mode FR ; libellé `Clair (Papier A3)` contenant « A3 ». | Traduire intégralement les 6 onglets ; renommer le thème en **`Light (Paper Stone)` / `Clair (Papier Stone)`** et **`Dark (Deep Sumi)` / `Sombre (Deep Sumi)`** (suppression du suffixe « A3 » hors format papier d'impression). |
| **Accueil 1er lancement (NEW)** | Ouverture brute sur Demo A sans repère d'orientation. | Bandeau non bloquant au 1er lancement uniquement (`prefs.welcomeDismissed`), ton complice *By User, For User* : *« 100% local in your browser — no cloud, no account. Pick a starting point: »* avec 3 boutons directs (**New Video Study** · **Live Stopwatch (0-video)** · **Explore AeroDrive 800V**) + bouton `✕` discret. |

---

### 2.1 Pilier 1 — `1. Measure · Gemba` / `1. Mesure · Gemba` (3 vues)

| # | Vue (`ViewId`) | Défauts visuels / microcopy repérés | Ajustements UI, microcopy & empty states cibles |
|---|---|---|---|
| **1** | **Shopfloor Layout** (`layout`) | 100 % EN en mode FR ; `<select>` de type de zone affiche des clés `snake_case` brutes (`tool_board`, `supermarket`, `qc`) ; étiquettes blocs tronquées (`Magasin Busbar`). | Traduire titre, sous-titre, boutons et libellés humains des types de zones (`Tool Board / Panneau outils`, `Supermarket / Supermarché`, `QC Table / Table contrôle`, etc.) ; augmenter légèrement la largeur d'étiquette SVG avec `ellipsis` propre ; empty state direct : *« Place your first station or upload a floorplan — TickTakt routes operator walking via A\* automatically. »* |
| **2** | **Operations & Stations** (`ops_setup`) | `<select>` `BATCH` coupé (`1-pie`, `Perio`), `MASKED` coupé (`OP07 · Sc`), placeholder `PCS` coupé (`0 / >(`), `DESIGNATION` trop étroit (~125 px) ; `+ Avancé` FR dans UI EN ; aide cite `OP1` vs `OP01`. | Donner des `min-width` propres aux colonnes (`DESIGNATION >= 220px`, `BATCH >= 104px`, `MASKED >= 130px`, `PCS >= 76px`) ; traduire 100 % des colonnes/boutons (`+ Advanced` / `+ Avancé`) ; aligner l'aide sur `OP01, OFF1, SM1`. |
| **3** | **Video & Live Timing** (`phase1`) | Mélange EN (`Lap Feed & Inspector`, `Float`, `Detach`) + FR (`⊞ Disposition ▾`, `▾ Détails`, `⊘ Excl.`) ; labels de piste timeline tronqués tôt. | Harmoniser 100 % FR/EN des barres d'outils, boutons `Float/Detach/Dock`, cartes Lap Feed et mode Live 0-vidéo ; empty state vidéo direct et utile : *« Drop a local shopfloor video (stays 100% on your PC) — or launch Live Stopwatch with zero video. »* |

---

### 2.2 Pilier 2 — `2. Analyse · Diagnostic` (10 vues)

| # | Vue (`ViewId`) | Défauts visuels / microcopy repérés | Ajustements UI, microcopy & empty states cibles |
|---|---|---|---|
| **4** | **Methodology & Rules** (`settings`) | `.seg` `[LRT\|Mean\|Median\|Min]` étiré avec piste vide ; `Near limit ≤ (%)` orphelin en carte 3 ; `LRT (Lowest Repeatable)` sur 2 lignes ; `61.2` / `s` coupé ; `95% IC` FR en UI EN. | Fix global `.seg` ; grille 2 colonnes équilibrée dans la carte 3 ; `white-space: nowrap` sur les valeurs+unités (`61.2 s`) ; `95% CI` (EN) / `IC 95 %` (FR) ; libellés de presets traduits. |
| **5** | **Executive Overview** (`overview`) | 8 KPIs sur grille 7 colonnes → 8e carte orpheline ; Pareto `↓ PNG` couvre `100%` ; ligne Takt coupe le total `23.4 s` ; écart de périmètre Bottleneck vs Yamazumi non expliqué. | Grille KPI `repeat(4, minmax(0, 1fr))` (2 rangées parfaites de 4 sur desktop, `2×4` sur tablette) ; badge discret de périmètre (`Cyclic LRT` vs `All incl. Off-cycle`) ; hérite des corrections SVG Pareto & Yamazumi. |
| **6** | **Variations & Mudas** (`variations`) | **Pareto :** `↓ PNG` chevauche `100%`, axes X tronqués ; **Dispersion :** points couleur chevauchent `#1..#16` et `⚡` coupé à gauche ; **Tables :** `#muda-groups-panel` et `Operation statistics` cachent `▶ Prises` et `+ PDCA` hors écran ; bloc `#muda-groups-panel` en FR au milieu d'une vue EN. | Décaler les boutons `↓ PNG` dans l'en-tête `.chart-frame` (hors zone SVG `plot`) ; augmenter `marginLeft` Dispersion (+24 px) et espacer pastille / `#N` / `⚡` ; compacter les colonnes secondaires de `#muda-groups-panel` et `Operation statistics` pour garder `▶` et `+ PDCA` visibles à `1440px` ; traduire 100 % FR/EN. |
| **7** | **Gantt & SWCT** (`gantt`) | En mode `All Operations`, le SVG `A · Observed Gantt` rogne les premières lettres à gauche (`oudage Laser...`) et `0 obs (untimed` à droite ; titre Carte A sur 2 lignes. | Calcul dynamique de `labelWidth` (`clamp(160..240px)`) avec troncature contrôlée + `title` tooltip complet ; `paddingRight >= 110px` pour `0 obs (untimed)` ; traduction FR/EN complète. |
| **8** | **PERT & Precedence** (`pert`) | Titre de nœud collé à la durée (`#1 Chargement M...51.2 s`, `0px`) ; `↓ PNG` chevauche les nœuds `#9`/`#12` ; table déborde et cache `+ PDCA` ; `Clear links` sans bordure. | Réserver une largeur dédiée à la durée à droite dans chaque nœud SVG (`titleWidth = nodeW - 58px`) ; placer `↓ PNG` dans la barre d'en-tête au-dessus du SVG ; styler `Clear links` en `.btn.sm` cohérent ; ajuster largeurs de colonnes table pour afficher `Status` + `▶` + `+ PDCA` sans débordement à `1440px`. |
| **9** | **Yamazumi & Balance** (`yamazumi`) | Ligne rouge pointillée `Takt` traverse le label total (`23.4 s`) quand la barre est proche du Takt. | Ajouter un halo/pill opaque (`fill: var(--panel)`) derrière les totaux de barres et décaler verticalement le label (`-10px` si distance à `yTakt < 14px`) + badge Takt à droite hors barres ; traduire en-têtes/empty states. |
| **10** | **SMED Analysis** (`smed`) | Table 4 étapes déborde horizontalement (cache `-%`, `Measured`, `▶`, `✕`) et verticalement (cache la 5e ligne) ; inputs trop étroits ; KPI `MACHINE DOWNTIME` wrap irrégulier. | Revoir la répartition des colonnes table SMED (flex/pourcentages compacts + suppression de `max-height` trop bas sur `.tablewrap` pour montrer toutes les lignes ou scroll propre avec `thead sticky`) ; `white-space: nowrap` sur les valeurs KPI ; traduire FR/EN. |
| **11** | **Spaghetti Diagram** (`spaghetti`) | `Top corridors` en demi-largeur (50%) cache `WALK / PC` et tous les boutons `+ PDCA (−5.9s)` ; sous-texte KPI `cyclic 10.2` sans unité `m` ; étiquette obstacle coupée sans ellipse. | Passer `Top corridors` en **pleine largeur** au-dessus ou en ratio `65% / 35%` avec `Per operator` pour rendre `+ PDCA` visible sans scroll ; ajouter l'unité `m` (`cyclic 10.2 m`) ; troncature SVG propre avec `…` + `title`. |
| **12** | **Mini-VSM & WIP** (`vsm`) | **Bug double signe** `Measured 2.9% (+-2.9 pts)` en Simulation ; titres boîtes coupés sans ellipse (`ST1 Pré-assemblag`) ; table `Buffers / WIP` cache `+ PDCA` et `✕` ; wrap `s)` ; Franglais (`Multi-lignes` dans vue EN). | Corriger le formateur de delta signé (`delta >= 0 ? '+' : ''` sans préfixer un `+` devant un négatif !) ; troncature propre avec `…` sur 2 lignes dans les boîtes VSM ; rendre `Multi-line / Single-line` disponible aussi en Simulation ; ajuster les colonnes de la table Buffers pour garder `+ PDCA` et `✕` visibles ; traduire 100 % FR/EN. |
| **13** | **Takt & Capacity** (`capacity`) | Ligne `Demand 1,400/wk` barre le label `1,184` (2×8) et texte rouge sur barre verte 5×8 (contraste faible) ; `.seg` piste vide ; tables `Shift-Modulated` et `1×8..5×8` cachent `+ PDCA` et `Future-state / week`. | Ajouter un cartouche pill (`fill: var(--panel); stroke: var(--takt)`) pour le label `Demand` placé dans la marge droite (jamais sur une barre verte) et décaler les labels de barre si collision avec `yDemand` ; compacter les cellules des 2 tables pour exposer `Future-state / week` et `+ PDCA` à `1440px` ; harmoniser hauteur des cartes top. |

---

### 2.3 Pilier 3 — `3. PDCA · Standard & ROI` (3 vues)

| # | Vue (`ViewId`) | Défauts visuels / microcopy repérés | Ajustements UI, microcopy & empty states cibles |
|---|---|---|---|
| **14** | **PDCA & Kaizen ROI** (`pdca`) | Bascule brutale EN → FR → EN au milieu de la page (carte 4 `#muda-groups-panel` en FR) ; unité `s` orpheline sur `VSM LEAD TIME / WIP`. | Traduire 100 % de la vue et de la carte causes liées via `i18n.ts` ; `white-space: nowrap` sur les paires `valeur s` ; empty state direct : *« No PDCA actions yet — trigger `+ PDCA` from any diagnostic view to measure consolidated ROI with zero double counting. »* |
| **15** | **Standard Work & SOP** (`sop`) | `+ PDCA` sans bordure ; inputs ligne unique coupent les textes longs ; diagramme synthétique coupe `Key points:` à droite ; mode **SWS** cache `SYMBOLS` et `STD TIME` hors écran. | Styler `+ PDCA` en `.btn.sm` ; passer `Safety`, `Quality Check` et `Tools` en champs multi-lignes auto-ajustables ou largeur étendue ; corriger le `word-wrap` SVG dans `videoSnapshot.ts` ; en mode **SWS**, placer le schéma et le tableau en empilement propre (ou `45% / 55%`) pour afficher `Station`, `Symbols` et `Std Time` sans troncature. |
| **16** | **Compare (T0 vs T1)** (`compare`) | `Base (left)` / `Target (right)` cassent avec `vs` orphelin ; 8e ligne KPI coupée ; `↺ Reset` non stylé ; `CompareVisuals` : `↓ PNG` chevauche `Step 3`, Mini-VSM Target à 8 boîtes devient illisible (`4–5px`), obstacle Spaghetti tronqué sans ellipse ; divergence KPI Bottleneck (`180.3 s` vs `217.6 s`) à expliciter. | Aligner les sélecteurs Base `vs` Target sur une grille flex propre sans `vs` orphelin ; agrandir `max-height` KPI table pour montrer les **8 KPIs** sans scroll ; styler `↺ Reset` en `.btn.sm` ; dans `CompareVisuals`, sortir `↓ PNG` en header, passer le Mini-VSM Target en mode multi-lignes / `viewBox` scrollable min `fontSize >= 10px` (jamais `4px` !), et afficher explicitement le périmètre (`Cyclic` vs `Incl. Off-cycle`) dans l'en-tête Yamazumi. |

---

## 3. Spécification des 3 Démos + Benchmark Stress & Branding des Livrables

### 3.1 Catalogue des 3 Démos intégrées (menu `File ▾` / `Fichier ▾`)

1. **Démo Vitrine Principale (NEW) — `Demo Pro · AeroDrive e-Axle 800V`** (`src/data/demoAeroDrive.ts`, id: `demo-aerodrive-800v`)
   - **Usine :** *Atelier Transmission Électrique — Mulhouse (2×8, Takt 145.0 s, 52 000 pcs/an, 46 EUR/h MO, 340 EUR/h arrêt SMED)*.
   - **Ressources :** **6 postes** (`ST1 Pré-ass. Stator`, `ST2 Pré-ass. Onduleur` [branche parallèle PERT], `ST3 Mariage Carter` [`Fixed` monument + presse], `ST4 Test & Équilibrage` [`parallelCount: 2` poste parallèle ×2], `ST5 Étanchéité & Flash HV`, `ST6 Conditionnement Lot ×4`), **5 opérateurs** (`OP1`–`OP4` + `OP5` avec **Baton Zone** `BZ-1` partagée `OP3↔OP4` et candidat **Water Spider**), **3 zones logistiques** (`Rack Stators`, `Supermarché Onduleurs`, `Zone Emballages`), **2 obstacles A\*** (allée centrale + armoire test).
   - **Couverture exhaustive des 16 vues & moteurs :**
     - **6 variantes Mixed-Model** (`Base 400V 30%`, `Perf 800V 25%`, `AWD Dual 18%`, `Export Cold 12%`, `Heavy Duty 10%`, `Fleet Spec 5%`).
     - **PERT multi-branches convergent** (`ST1` Stator + `ST2` Onduleur → fusion `ST3` Mariage → `ST4` → `ST5` → `ST6`) déclenchant la **contraction VSM multi-flux (Braglia 2006)** et **3 buffers WIP** (dont 1 saturé `wipMax = 38 > maxCapacity = 20`).
     - **~180 observations sur 12 cycles** incluant : 1 opération en **lot `batchSize = 4`**, 2 cycles à **segments interrompus (`segmentGroupId`)**, 1 opération **`Basic MOST` à `N = 0`** (`A1 B0 G1 A1 B0 P3 A0`), 1 opération **masquée en régime permanent** + 1 opération **masquée périodique `1/3`** (`maskedFrequencyRatio = 1/3`), **3 outliers Tukey/Grubbs piégés**, et **2 groupes de causes `(Muda + Note)` récurrentes** (`6×` *« Connecteur HV bloqué »* + `4×` *« Douille couple absente »*) peuplant `#muda-groups-panel`.
     - **Atelier SMED Pit-Crew complet : 24 micro-opérations** (mix Vidéo + Live + Estimées) sur changement de référence `400V → 800V`, réparties sur **3 équipes Pit-Crew**, réduisant l'arrêt de ~1 680 s (28 min) à ~510 s (< 9 min) et divisant le lot **EPEI** par 3.
     - **Ergonomie & SOP :** 2 opérations critiques **REBA ≥ 11/15** + fiches **TWI SOP** complètes prêtes à imprimer.
     - **Portefeuille PDCA Master :** **14 cartes PDCA** couvrant toutes les sources (`Mudas`, `muda_note`, `Yamazumi`, `PERT`, `SMED`, `Spaghetti`, `Mini-VSM`, `Ergonomics`, `Capacity`) pour un ROI consolidé **> 140 000 EUR/an** sans double comptage.
2. **Démo Secondaire (Refonte Demo A) — `Demo Quick Kaizen · Hydraulic Valve Cell (Live)`** (`src/data/demoProject.ts`, id conservé `demo-line-a` pour 100 % rétrocompatibilité tests !)
   - **Orientation :** *Quick Kaizen* rapide en **mode Live Stopwatch 0-vidéo** (session Live + vidéo synthétique disponible), 4 postes en U, 3 opérateurs, 1 obstacle central, 15 cycles, 1 cause `(Muda + Note)` récurrente, batch `×4`, 3 buffers WIP — prise en main et *Aha! Moment* en 60 secondes.
3. **Démo Standard (Conservée en 3e entrée) — `Demo Standard · EV-Pack Module 400V`** (`src/data/demoEvPack.ts`, id conservé `demo-ev-pack-400v`)
   - Reste accessible dans `File ▾ → Demos` et conserve 100 % des scénarios/tests existants.
4. **Benchmark Stress Reproductible (`1 500+ obs`)** (`scripts/e2e-hmi-crash-test.mjs`)
   - Générateur déterministe `100 opérations / 1 560 observations` incluant outliers piégés, segments interrompus, off-cycle mixtes et `Basic MOST` à `N = 0`, vérifiant `< 1 000 ms` de latence maximale et `0` `NaN`/`Infinity`.

### 3.2 Branding de Tous les Livrables Générés par l'Application
- **Classeur Excel 12 feuilles (`src/export/excelExport.ts`) :**
  - Les **12 onglets exacts** (`SHEET_NAMES`) sont conservés pour 0 casse script/E2E.
  - `wb.Props` : `Title: "TickTakt — <study>"`, `Author: "<author> / TickTakt"`, `Company: "TickTakt — https://github.com/sgsmcfe/TickTakt"`, `Keywords: "TickTakt, Quick Kaizen, Simon Guimas, PolyForm Shield 1.0.0"`, `Comments: "Generated by TickTakt v2.0.0 (Copyright © 2026 Simon Guimas · https://sgsmcfe.github.io/TickTakt/) — PolyForm Shield License 1.0.0"`.
  - Ligne 1 de `Summary & KPIs` : `['TickTakt export', project.name]`.
  - Template matrice (`matrixImport.ts`) : `ticktakt-matrix-template.xlsx` (onglet `TickTakt Matrix`).
- **Exports PNG 2× (`src/export/imageExport.ts`) :** fond thématique résolu (`#FFFFFF` Light / `#1C1A17` Dark), zéro chevauchement d'outil `.svg-no-export`, nom de fichier `ticktakt-<vue>-<etude>.png`.
- **Impression PDF A3 Paysage (`src/styles/print.css` + `src/App.tsx`) :**
  - Ajout d'un **cartouche d'en-tête `.print-only`** en haut de page : symbole métronome + `Tick`**`Takt`** (`#1746A2`), nom d'étude, vue active, mode (`Measured` / `Simulation`), date d'impression, usine/auteur (`governance`).
  - Ajout d'un **pied de page légal `.print-only`** : `Generated locally by TickTakt v2.0.0 · 100% Client-Side · PolyForm Shield 1.0.0 · © 2026 Simon Guimas`.
- **Fiches TWI SOP / SWS :** cartouche documentaire (`Rev.`, `Status`, `Author`, `Approved by`, `TickTakt Standard Work`) proprement aligné à l'impression A3.

### 3.3 Pack d'Assets Visuels GitHub (Commités dans le dépôt)
- `public/favicon.svg` : Métronome géométrique exact (`#1746A2` sur `#EFECE4`).
- `public/hero-ticktakt.svg` : Bannière Hero `1280×420` sur papier crème `#EFECE4` avec quadrillage technique subtil, logo métronome + `Tick`**`Takt`** sans sous-titre, accroche *Precision · Rhythm · Balance — Built by a shop-floor engineer, for shop-floor practitioners*, pilules *100% Local · 0 Cloud · 16 Views · 12-Sheet Excel*.
- `public/og-ticktakt.png` (+ source `public/og-ticktakt.svg`) : Social Preview Open Graph **`1280×640`** (référencé dans `index.html` `og:image` & `twitter:image` et prêt pour les paramètres GitHub Social Preview).
- `docs/assets/` : Captures Playwright automatisées haute netteté sur **AeroDrive e-Axle 800V** en **Light & Dark** (`overview-light.png`, `yamazumi-light.png`, `yamazumi-dark.png`, `pdca-roi-light.png`, `smed-pitcrew-light.png`, `phase1-live-gantt.png`) + diagramme Mermaid du workflow `1. Measure → 2. Analyse → 3. PDCA` directement dans le `README.md`.
