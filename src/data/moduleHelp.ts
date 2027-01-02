import type { ViewId } from '../state/StudyStore';

export interface ModuleHelpLocale {
  title: string;
  why: string;
  whyThisWay: string;
  dataFlow: string;
  howToUse: string[];
  quickShortcuts?: { keys: string; action: string }[];
  formulas: string[];
  workedExample: { title: string; steps: string[] };
  glossary: { term: string; def: string }[];
  limits: string[];
  tips: string[];
}

export interface ModuleHelpEntry {
  anchor: string;
  pillar: 1 | 2 | 3;
  fr: ModuleHelpLocale;
  en: ModuleHelpLocale;
}

export const MODULE_HELP: Record<ViewId, ModuleHelpEntry> = {
  layout: {
    anchor: 'mod-layout',
    pillar: 1,
    fr: {
      title: 'Plan d’atelier (Shopfloor Layout)',
      why: 'En génie industriel, les déplacements opérateurs et les manutentions représentent souvent 15 à 30 % du temps non-valeur ajoutée (Muda de Transport & Mouvement). Modéliser la géométrie réelle de l’atelier dès la phase Mesure évite de sous-estimer les temps de marche dans l’équilibrage et le Standard Work (Ohno, 1988 ; Niebel & Freivalds, Methods, Standards, and Work Design).',
      whyThisWay: 'TickTakt discrétise l’atelier sur une grille métrique (0,25 m/cellule) ou impériale (1 ft/cellule) avec des points d’accès orientés (haut/bas/gauche/droite/centre) et des obstacles physiques (convoyeurs, bâtis). Ce choix permet un calcul déterministe de plus court chemin contournant les obstacles plutôt qu’une distance à vol d’oiseau irréaliste (Hart, Nilsson & Raphael, 1968).',
      dataFlow: 'Alimente : Diagramme Spaghetti (distances A* et temps de marche), Standard Work Sheet / SWS (mini-plan du poste) et PDCA (actions de réimplantation).',
      howToUse: [
        "Définissez d’abord la taille de la pièce, l’unité (mètre 0,25 m/cell ou pied 1 ft/cell) et le Takt (s) cible dans la barre d’en-tête du plan.",
        "Créez vos Postes (Stations), Opérateurs (Ligne ou Sup (WS)) et Emplacements logistiques (racks, bacs, tampons), puis cliquez sur « ⚡ Placer les manquants » pour positionner automatiquement les éléments manquants.",
        "Glissez-déposez et redimensionnez chaque bloc à sa position réelle, puis orientez son Point d’accès (Top / Bottom / Left / Right / Center) du côté exact de prise ou dépose.",
        "Ajoutez des Obstacles (convoyeurs, piliers, armoires, barrières) pour forcer le pathfinder A* à contourner les vrais blocages plutôt qu’en ligne droite.",
        "Activez le mode Sim (en haut à droite) pour tester une réimplantation virtuelle sans modifier votre plan mesuré d’origine.",
      ],
      formulas: [
        'Distance grille = |x2 − x1| + (√2 − 1)·min(|Δx|, |Δy|)  [heuristique octile A*]',
        'Distance (m) = nombre de cellules × taille cellule  (0,25 m métrique · 0,3048 m impérial)',
        'Temps de marche (s) = Distance (m) / Vitesse de marche  (1,2 m/s par défaut, réglable dans Méthodologie)',
      ],
      workedExample: {
        title: 'Contournement d’un convoyeur entre Poste 1 et Rack Kitting',
        steps: [
          'Grille 0,25 m/cellule : Poste 1 accès droite en (4, 8), Rack Kitting accès gauche en (16, 8) -> distance directe = 12 cellules = 3,0 m.',
          'Un convoyeur bloque la ligne y = 8 entre x = 8 et x = 12 : l’algorithme A* contourne par y = 5, parcourant 22,4 cellules = 5,60 m.',
          'À 1,2 m/s, un aller-retour fréquent (1 fois/cycle) pèse (2 × 5,60) / 1,2 = 9,33 s/pièce.',
        ],
      },
      glossary: [
        { term: 'Takt (s)', def: 'Rythme cible imposé par le client : 1 pièce doit sortir toutes les X secondes maximum (ex. 25 s = 144 pièces/heure).' },
        { term: 'Ligne vs Sup (WS)', def: 'Ligne = opérateur affecté aux étapes de fabrication ; Sup (WS = Water Spider) = approvisionneur / support hors-cycle.' },
        { term: 'Attache (Home)', def: 'Poste de départ habituel de l’opérateur en début de cycle (utilisé pour le calcul des déplacements Spaghetti).' },
        { term: 'Zone relais (Baton Zone)', def: 'Poste partagé où deux opérateurs voisins peuvent s’entraider pour absorber les variations (équilibrage dynamique).' },
        { term: 'Point d’accès', def: 'Côté exact du poste ou du rack où l’opérateur se tient pour prendre ou déposer la pièce.' },
        { term: 'Obstacle', def: 'Zone infranchissable (machine, barrière, convoyeur) qui force le chemin A* à contourner.' },
        { term: 'Cellule (0,25 m)', def: 'Pas élémentaire de la grille garantissant une précision de ±12,5 cm sur les trajets.' },
      ],
      limits: [
        'Vitesse de marche supposée constante (1,2 m/s par défaut, configurable dans Méthodologie & Règles) sans accélération ni encombrement dynamique entre opérateurs.',
        'Les déplacements verticaux (escaliers/mezzanines) ne sont pas modélisés en 2D.',
      ],
      tips: [
        'Placez toujours les points d’accès du côté réel de prise/dépose avant de lancer le Diagramme Spaghetti.',
        'Utilisez « ⚡ Placer les manquants » pour positionner automatiquement les nouveaux postes ou emplacements.',
      ],
    },
    en: {
      title: 'Shopfloor Layout',
      why: 'In industrial engineering, operator walking and material handling frequently account for 15–30% of non-value-added time (Transport & Motion Muda). Capturing physical floor geometry during Pillar 1 Measurement prevents underestimating walking waste in line balancing and Standard Work (Ohno, 1988; Niebel & Freivalds, Methods, Standards, and Work Design).',
      whyThisWay: 'TickTakt discretizes the shop floor onto a metric (0.25 m/cell) or imperial (1 ft/cell) grid with oriented access sides (top/bottom/left/right/center) and physical obstacles (conveyors, guarding). This enables deterministic obstacle-avoiding shortest paths instead of unrealistic straight-line Euclidean distances (Hart, Nilsson & Raphael, 1968).',
      dataFlow: 'Feeds: Spaghetti Diagram (A* distances & walking seconds), Standard Work Sheet / SWS (station route map), and PDCA (relayout actions).',
      howToUse: [
        "Set the room dimensions, grid unit (metric 0.25 m/cell or imperial 1 ft/cell), and target Takt (s) in the floorplan header bar first.",
        "Create your Stations, Operators (Line or Sup (WS)), and material Locations (racks, bins, buffers), then click \"⚡ Place missing\" to auto-place unpositioned items onto the grid.",
        "Drag and resize each block to its actual floor footprint and set its Access side (Top / Bottom / Left / Right / Center) to the exact side where the operator picks or places parts.",
        "Draw Obstacles (conveyors, pillars, cabinets, fences) so the A* pathfinder computes realistic detours instead of straight-line shortcuts.",
        "Toggle Sim mode (top-right) whenever you want to test a virtual relayout without altering your measured baseline floorplan.",
      ],
      formulas: [
        'Grid distance = |x2 − x1| + (√2 − 1)·min(|Δx|, |Δy|)  [octile A* heuristic]',
        'Distance (m) = cell count × cell size  (0.25 m metric · 0.3048 m imperial)',
        'Walking time (s) = Distance (m) / Walking speed  (1.2 m/s default, configurable in Methodology)',
      ],
      workedExample: {
        title: 'Conveyor detour between Station 1 and Kitting Rack',
        steps: [
          'Grid 0.25 m/cell: Station 1 right access at (4, 8), Kitting Rack left access at (16, 8) -> straight-line = 12 cells = 3.0 m.',
          'A conveyor blocks row y = 8 from x = 8 to x = 12: A* routes around y = 5, measuring 22.4 cells = 5.60 m.',
          'At 1.2 m/s, one round-trip per piece costs (2 × 5.60) / 1.2 = 9.33 s/piece.',
        ],
      },
      glossary: [
        { term: 'Takt (s)', def: 'Target customer pace: 1 finished part must leave the line every X seconds at most (e.g. 25 s = 144 pcs/hour).' },
        { term: 'Line vs Sup (WS)', def: 'Line = cyclic assembly operator; Sup (WS = Water Spider) = off-cycle material handler / support.' },
        { term: 'Home station', def: 'Operator’s starting station at the beginning of a cycle (used for Spaghetti travel calculation).' },
        { term: 'Baton Zone', def: 'Shared boundary station where neighboring operators can assist each other dynamically.' },
        { term: 'Access side', def: 'Exact edge of a station or rack where the operator stands to pick or place parts.' },
        { term: 'Obstacle', def: 'Impassable zone (machine, guarding, conveyor) forcing A* to route around.' },
        { term: 'Grid cell (0.25 m)', def: 'Elementary spatial unit providing ±12.5 cm routing resolution.' },
      ],
      limits: [
        'Assumes constant walking speed (1.2 m/s default, configurable in Methodology & Rules) without acceleration/deceleration or aisle congestion.',
        'Multi-floor vertical travel (stairs/mezzanines) is not modeled in 2D.',
      ],
      tips: [
        'Always orient access sides toward the actual pick/place aisle before inspecting the Spaghetti Diagram.',
        'Use "⚡ Place missing" to auto-place newly added stations or racks.',
      ],
    },
  },

  ops_setup: {
    anchor: 'mod-ops_setup',
    pillar: 1,
    fr: {
      title: 'Opérations & Postes (Line Setup)',
      why: 'Un chronométrage fiable exige une décomposition claire en éléments de travail mesurables, rattachés à un poste, un opérateur nominal, une catégorie Lean (VA / NNVA / Muda / Machine) et une fréquence d’occurrence (Kanawaty / BTE-ILO, Introduction to Work Study, 1992).',
      whyThisWay: 'Séparer les tâches cycliques, hors-cycle (périodiques par X pièces, par intervalle de temps ou par changement de série SMED), le mode lot (`batchSize`) et le temps prédéterminé Basic MOST permet à tous les moteurs aval (Variations, Yamazumi, PERT, VSM) de partager une source de vérité unique sans ressaisie.',
      dataFlow: 'Alimente : Chronométrage (raccourcis A–Z et routage Auto), Variations & Mudas, Yamazumi, PERT, Gantt SWCT, SMED et Mini-VSM.',
      howToUse: [
        "Parcours recommandé (« Ma première ligne ») : créez d’abord vos Postes et Opérateurs, puis ajoutez vos Opérations (ou importez en masse via Import Matrix .csv/.xlsx), et enfin importez vos prises CSV avant d’ouvrir Yamazumi. Si les prises ont été importées avant l’affectation des postes/opérateurs, cliquez sur « ↺ Réaffecter les prises » dans la carte Import Matrix.",
        "Choisissez le type d’opération avant d’ajouter : Cyclique / Hors-cycle pour le cycle produit ou ⚡＋ Étape SMED pour un changement de série.",
        "Renseignez pour chaque ligne la Catégorie Lean (VA, NNVA, MUDA, MACH), le poste par défaut, l’opérateur par défaut et le raccourci clavier (A–Z).",
        "Configurez le Lot (Batch) avec précision : 1-piece (temps unitaire), Batch ÷ B (divisé par la taille du lot B), ou Periodic 1/F (exécuté toutes les F pièces).",
        "Dépliez l’édition avancée pour saisir un code Basic MOST (repli si 0 prise), cocher Poste fixe, lier des Prédécesseurs PERT, lier un Processus jumeau (pour partager la SOP et le test de Welch sans jamais mélanger les échantillons) ou ajuster l’allure/PFD.",
        "Utilisez « ⑂ Flux parallèle / Cloner » pour dupliquer une branche en 1 clic, déclarer un routage OU (÷ débit) ou Kitting ET (synchronisation d’assemblage), ou plafonner les palettes CONWIP (Spearman et al., 1990).",
        "Passez en mode Sim pour ajouter des opérations virtuelles (Sim Steps) sans modifier votre catalogue mesuré, ou cliquez sur « Passer en réel » pour les transférer en 1 clic vers la Phase 1 (avec durée de repli provisoire tant que n = 0).",
      ],
      formulas: [
        'Temps MOST (s) = TMU total × 0,036   (1 TMU = 0,00001 h = 0,036 s — Maynard / Zandin, 2002)',
        'Temps hors-cycle amorti = Temps de base / Fréquence en pièces   (ou × cadence / intervalle en secondes)',
        'Temps unitaire lot = Temps brut mesuré / Taille du lot (B)',
        'Temps effectif = Temps de base × (Part du flux / (1 − Taux de retouche / 100))   [Becker & Scholl, 2006]',
      ],
      workedExample: {
        title: 'Repli Basic MOST et opération hors-cycle amortie',
        steps: [
          'Opération « Préparer bac » avec N = 0 prise vidéo et formule Basic MOST « A1 B0 G1 A1 B0 P3 A0 » -> somme des indices = 6 -> 6 × 10 = 60 TMU.',
          'Conversion temps standard : 60 × 0,036 = 2,16 s utilisés automatiquement comme LRT de référence.',
          'Si cette tâche est hors-cycle toutes les 10 pièces, sa charge amortie dans Yamazumi et SWCT vaut 2,16 / 10 = 0,216 s/pièce.',
        ],
      },
      glossary: [
        { term: 'VA (Valeur Ajoutée)', def: 'Geste qui transforme physiquement le produit ou apporte directement ce que le client paie (visser, souder, assembler).' },
        { term: 'NNVA (Non-Valeur Ajoutée Nécessaire)', def: 'Geste indispensable dans le processus actuel mais sans transformation (prendre un outil, scanner un code, contrôler).' },
        { term: 'MUDA (Gaspillage)', def: 'Tâche purement improductive à éliminer en priorité (attente, marche inutile, reprise de défaut).' },
        { term: 'MACH (Temps Machine)', def: 'Temps automatique d’un équipement pendant lequel l’opérateur n’agit pas manuellement et peut faire autre chose.' },
        { term: 'Masqué (MASKED)', def: 'Travail manuel réalisé en temps masqué pendant qu’une machine tourne : sa durée ne rallonge pas le cycle total.' },
        { term: 'IED / OED (SMED)', def: 'IED = étape interne faite machine arrêtée ; OED = étape externe faite pendant que la machine produit.' },
        { term: 'Cyclic vs Off-cycle', def: 'Cyclique (CYC) = exécutée sur la pièce ; Hors-cycle (OFF) = ravitaillement, contrôle périodique ou changement de série.' },
        { term: 'Basic MOST', def: 'Méthode prédéterminée Maynard (General Move A B G A B P A) convertissant des indices de mouvement en secondes (1 TMU = 0,036 s).' },
        { term: 'Monument (Fixed)', def: 'Équipement lourd inamovible que l’auto-équilibrage RPW ne déplace jamais vers un autre poste.' },
      ],
      limits: [
        'En mode lot, toutes les pièces du lot sont supposées partager uniformément la durée mesurée.',
        'L’équivalence 1 TMU = 0,036 s correspond à l’allure standard 100 % MOST sans majoration PFD additionnelle.',
      ],
      tips: [
        'Utilisez « 📋 Liste » ou l’import matrice CSV/XLSX pour créer rapidement une gamme de 20+ opérations.',
        'Déclarez les prédécesseurs PERT et le masquage machine dans les détails de l’opération pour alimenter directement PERT, SWCT et Yamazumi.',
      ],
    },
    en: {
      title: 'Operations & Stations (Line Setup)',
      why: 'Reliable time study requires breaking work down into measurable work elements linked to a station, nominal operator, Lean category (VA / NNVA / Muda / Machine), and occurrence frequency (Kanawaty / BTE-ILO, Introduction to Work Study, 1992).',
      whyThisWay: 'Separating cyclic work, off-cycle work (every X pieces, time interval, or SMED changeover), batch mode, and Basic MOST predetermined time gives every downstream engine (Variations, Yamazumi, PERT, VSM) a single source of truth.',
      dataFlow: 'Feeds: Time Study (A–Z hotkeys & Auto routing), Variations & Mudas, Yamazumi, PERT, SWCT Gantt, SMED, and Mini-VSM.',
      howToUse: [
        "Recommended setup order (\"My first line\"): create Stations and Operators first, then define Operations (or bulk-load via Import Matrix .csv/.xlsx), and finally import CSV takes before opening Yamazumi. If takes were imported before assigning stations/operators, click \"↺ Reassign takes\" in the Matrix Import card.",
        "Pick the operation kind before adding: Cyclic / Off-cycle for product work or ⚡＋ SMED Step for changeover tasks.",
        "Assign each row its Lean Category (VA, NNVA, MUDA, MACH), default Station, and default Operator.",
        "Set Batch Mode accurately: 1-piece (per-unit time), Batch ÷ B (divided by batch size B), or Periodic 1/F (executed once every F pieces).",
        "Open advanced settings to enter a Basic MOST code (used as fallback when n = 0 observations), lock Fixed Station, link PERT Predecessors, link a Twin Process (to share SOP & Welch homogeneity check without pooling samples), or override Rating/PFD.",
        "Use \"⑂ Parallel Flow / Clone\" to clone a branch in 1 click, configure OR routing (÷ throughput) or AND kitting (assembly synchronization), or cap closed-loop CONWIP pallets (Spearman et al., 1990).",
        "Switch to Sim mode to add virtual Kaizen operations (Sim Steps) without modifying your measured baseline catalog, or click \"Promote to real\" for a 1-click handover to Phase 1 (using a temporary fallback duration while n = 0).",
      ],
      formulas: [
        'MOST time (s) = total TMU × 0.036   (1 TMU = 0.00001 h = 0.036 s — Maynard / Zandin, 2002)',
        'Amortized off-cycle time = Base time / Every X pieces   (or × pace / interval seconds)',
        'Unit batch time = Raw measured time / Batch size (B)',
        'Effective time = Base time × (Flow share / (1 − Rework rate / 100))   [Becker & Scholl, 2006]',
      ],
      workedExample: {
        title: 'Basic MOST fallback & amortized off-cycle task',
        steps: [
          'Operation "Prep bin" has N = 0 timed takes and Basic MOST sequence "A1 B0 G1 A1 B0 P3 A0" -> index sum = 6 -> 6 × 10 = 60 TMU.',
          'Time conversion: 60 × 0.036 = 2.16 s automatically supplies the baseline LRT.',
          'If flagged off-cycle every 10 pieces, its amortized load in Yamazumi & SWCT is 2.16 / 10 = 0.216 s/piece.',
        ],
      },
      glossary: [
        { term: 'VA (Value-Added)', def: 'Work that physically transforms the product or directly delivers what the customer pays for.' },
        { term: 'NNVA (Necessary NVA)', def: 'Required by the current process without transforming the part (reaching for a tool, scanning, inspecting).' },
        { term: 'MUDA (Waste)', def: 'Purely non-productive time to eliminate first (waiting, excess motion, rework).' },
        { term: 'MACH (Machine Time)', def: 'Automated equipment cycle during which the operator is free to do masked manual work.' },
        { term: 'Masked (MASKED)', def: 'Manual task performed during a machine’s automatic run: it does not extend the total cycle time.' },
        { term: 'IED / OED (SMED)', def: 'IED = Internal step done while machine is stopped; OED = External step done while machine runs.' },
        { term: 'Cyclic vs Off-cycle', def: 'Cyclic (CYC) = repeated per part/batch; Off-cycle (OFF) = water spider, periodic QC, or SMED changeover.' },
        { term: 'Basic MOST', def: 'Maynard Operation Sequence Technique converting General Move indices (A B G A B P A) into seconds (1 TMU = 0.036 s).' },
        { term: 'Monument (Fixed)', def: 'Heavy immovable equipment that RPW auto-balancing keeps anchored to its station.' },
      ],
      limits: [
        'In batch mode, total measured duration is divided uniformly across `batchSize` pieces.',
        '1 TMU = 0.036 s represents 100% normal pace before any PFD allowance.',
      ],
      tips: [
        'Use Bulk paste or CSV/XLSX matrix import to scaffold 20+ operations in seconds.',
        'Configure PERT predecessors and machine masking under "+ Avancé" to drive PERT, SWCT, and Yamazumi.',
      ],
    },
  },

  phase1: {
    anchor: 'mod-phase1',
    pillar: 1,
    fr: {
      title: 'Chrono Vidéo & Live',
      why: 'Chronométrer directement sur vidéo (multi-angles ou avant/après) ou en direct sur le terrain révèle la variabilité réelle cycle par cycle et relie chaque temps perdu à une preuve visuelle incontestable (Ohno, 1988 ; Niebel & Freivalds, Methods, Standards, and Work Design).',
      whyThisWay: 'Chaque prise reçoit une référence unique immuable (ex. `Vid1-T0014`) conservée après recalage, découpe ou fusion de segments interrompus. Les déclarations multi-occurrences (`mudaEntries`) permettent de saisir **plusieurs causes du même type de Muda** sur une seule prise (ex. 2 attentes distinctes) via le sélecteur unifié « note d’abord » (`Alt+M`), avec partage intelligent du reste `Δ vs LRT` entre les occurrences en mode `auto`.',
      dataFlow: 'Lit : Opérations & Gamme, Opérateurs, Postes et Zones. Alimente : Variations & Mudas, Gantt & SWCT, Yamazumi, Analyse SMED, Standard Work & SOP (captures photo par prise) et lecteur multi-clips PiP.',
      howToUse: [
        '**Charger votre vidéo (ou démarrer sans vidéo)** — Sur un écran vide, cliquez sur **＋ Ajouter une vidéo** pour ouvrir un fichier local (MP4, WebM, MOV — il reste 100 % sur votre ordinateur, sans aucun envoi réseau). Vous pouvez aussi cliquer sur **⚡ Vidéo démo + 3 étapes prêtes** pour vous entraîner immédiatement, ou sur **Chrono Live (0 vidéo)** pour mesurer en direct sur le terrain. Sous le lecteur, **＋ Video** et **Live** ajoutent d’autres caméras ou sessions, **⧉ Compare** synchronise 2 vidéos côte à côte (avec décalage `Δt`), et à la réouverture d’une étude sauvegardée, cliquez sur **Relier vidéo** ou **Dossier vidéos** pour rattacher vos fichiers locaux.',
        '**Préparer vos opérations (les pistes de la timeline)** — Chaque ligne de la timeline est une opération (ou étape SMED repérée par une pastille **I** = Interne ou **E** = Externe, et **O** = Hors-cycle) associée à une touche clavier (`A`–`Z` pour les 26 premières lignes visibles). Une bordure gauche colorée et une pilule station compacte (code poste, nom complet au survol) identifient immédiatement le poste de chaque opération, notamment sur les lignes en T ou doubles postes ; activez **Par station** dans la barre de la timeline pour regrouper les pistes sous des bandeaux repliables par poste (avec réattribution dynamique `A`–`Z`, bouton d’isolement rapide et dépliage automatique dès qu’un chrono démarre), tandis qu’un tag `@ST` n’apparaît sur une barre que lorsqu’une prise a été affectée à un autre poste que celui par défaut. Pour ajouter une étape ou saisir une durée connue sans chronométrer, utilisez **Opérations & Gamme** (ou appuyez sur `/` pour créer et lancer une étape à la volée). Cliquez sur l’icône **✎** à droite du nom d’une piste pour régler sa catégorie (VA / NNVA / NVA / Machine), son opérateur par défaut, le mode lot ou le SMED.',
        '**Régler le bandeau du haut (Affectation, Filtres et Boucle)** — Trois menus distincts pilotent votre session : (1) **Prochains chronos affectés à : Auto ▾** attribue chaque future prise à l’opérateur et au poste par défaut de l’opération, ou vous permet de forcer un autre opérateur (`Alt+1` à `Alt+9`, retour en Auto avec `Alt+0`) ; (2) **Filtres ▾** choisit uniquement quelles pistes afficher dans la timeline (par opérateur, station, périmètre *Étude temps* / *SMED*, catégorie ou état) ; (3) **🔁 Boucle ▾** définit indépendamment l’ordre des opérations enchaînées par `Entrée` (*Cyclique* par défaut, *SMED seul*, *Cyclique+SMED* ou *Toutes*, combinable par station/opérateur ou synchronisable via **Suivre les filtres actifs**).',
        '**Lancer la lecture et choisir votre mode de capture** — Appuyez sur `Espace` (ou cliquez sur **▶ Play**), réglez la vitesse (`0.25×` à `4×`) à droite du lecteur, et calez précisément le début du geste avec `←` / `→` (image par image) ou `Maj+←` / `Maj+→` (± 5 s). Pour inspecter un détail fin (vissage, micro-geste, afficheur), utilisez le **Zoom vidéo (1×–12×)** : molette directe centrée sur le curseur, glisser pour déplacer (Pan), double-clic (`2.5×` / `1×`), bouton **Zone** (`Alt+Z` ou `Maj+Glisser`) pour cadrer un rectangle, minimap interactive en bas à droite et bouton **1×** pour réinitialiser (mémorisé en session par vidéo, avec option **Synchro** en mode Compare et PiP Grille 2×2). Dans la barre de la timeline, réglez vos modes : **Single** (défaut : lancer une étape clôt automatiquement la précédente) ou **Parallèle** (chronométrer plusieurs tâches ou machines simultanément), **Chaîne** (enchaîne automatiquement l’étape suivante de la boucle à l’arrêt), **Auto-Pause** (met la vidéo en pause dès qu’une prise s’arrête — actif par défaut, coupez-le pour chronométrer en flux continu) et **⌖ Suivre** dans l’îlot Zoom pour faire défiler la timeline avec la tête de lecture.',
        '**Chronométrer en temps réel (clavier ou clics)** — Trois façons équivalentes : (1) cliquez sur le bouton bleu **▶ [Prochaine étape]** ou appuyez sur `Entrée` à chaque fin de geste pour parcourir toute la **Boucle** cycle après cycle ; (2) cliquez sur le nom d’une piste à gauche (ou appuyez sur sa touche `A`–`Z`) pour démarrer/arrêter n’importe quelle opération visible ; (3) tapez `/` pour rechercher et lancer (ou créer) une étape hors séquence. Cliquez sur **■ Stop** (`Maj+Entrée` ou `Alt+S`) pour arrêter sans enchaîner, utilisez `Alt+Maj+S` pour clore tous les chronos parallèles d’un coup, ou saisissez une durée manuelle connue depuis le tiroir latéral d’**Opérations & Gamme**. Une boîte de confirmation protège vos chronos ouverts si vous changez de vidéo ou repassez de Parallèle à Single.',
        '**Ajuster vos barres et gérer les cycles interrompus (Scinder / Lier)** — Sur la timeline, glissez le bord gauche ou droit d’une barre pour ajuster son début ou sa fin, ou glissez la barre sur une autre piste pour changer son opération. Sélectionnez plusieurs barres (`Ctrl+Clic`, `Maj+Clic` ou lasso) pour les déplacer ou éditer ensemble. Si une tâche est interrompue en plein milieu, placez le curseur à la coupure, sélectionnez la barre et tapez `Alt+X` : choisissez **1 / Entrée** (**Cycle interrompu — lier les segments**) pour que les morceaux comptent comme **1 seul cycle**, ou **2** (**2 prises séparées**) pour deux mesures distinctes. Vous pouvez aussi lier ou délier des prises à tout moment via **▾ Détails → Lier**. Pour supprimer une barre, appuyez sur `Suppr` (un bandeau **Annuler** s’affiche, ou `Ctrl+Z` ; `Retour arrière` est volontairement neutralisé).',
        '**Qualifier chaque prise dans Flux & Inspecteur** — Chaque prise apparaît aussitôt dans le panneau **Flux & Inspecteur** (les plus récentes en haut) : cliquez sur **▶ XX.XX s** pour revenir à son début vidéo, cliquez sur l’opération, l’opérateur, la station ou la zone pour les corriger en 1 clic, passez en **Lot** ou **Périodique** si plusieurs pièces sont traitées ensemble, cochez **Masked** si la tâche a lieu en temps masqué pendant un cycle machine, ou basculez la qualité pièce (**OK** / **↺ Rework** / **✕ Rebut**) soit en mode actif dans la barre de capture, soit par prise avec bouton 1-clic **Cycle #N** (Ohno, 1988). Cliquez sur une pastille **Muda** (ou sur **♻ Mudas & notes déclarés** pour réutiliser en 1 clic une cause déjà documentée) puis saisissez la cause et sa durée optionnelle. Dépliez **▾ Détails** pour ajuster `Start`, `Dur.`, `Cycle #`, `End`, utiliser la mini-barre ou **Lier**, et cliquez sur **⊘** pour exclure une prise anormale des statistiques sans la perdre.',
        '**Adapter la mise en page à votre écran** — Cliquez sur **⊞ Disposition ▾** (en haut à droite du bandeau) pour choisir parmi 6 dispositions (Vidéo en haut, à gauche, à droite, 3 colonnes ou mode **Cinéma**) ou masquer/afficher le panneau Prises. Glissez les poignées **⋮⋮** d’un panneau sur un autre pour inverser leurs emplacements, ou cliquez sur **▣ Float** / **🗗 Detach** pour sortir la vidéo, la timeline ou l’inspecteur sur un **second écran**.',
      ],
      quickShortcuts: [
        { keys: 'Espace', action: 'Lecture / Pause de la vidéo ou du chrono Live' },
        { keys: 'Entrée', action: 'Démarrer ou enchaîner l’étape suivante de la **Boucle**' },
        { keys: 'A – Z', action: 'Démarrer / arrêter l’opération visible `#1` à `#26`' },
        { keys: 'Maj+Entrée / Alt+S', action: 'Arrêter l’étape en cours sans enchaîner' },
        { keys: 'Alt+Maj+S', action: 'Arrêter tous les chronos parallèles ouverts' },
        { keys: '← / →', action: 'Reculer / avancer d’une image (`Maj` = ± 5 s)' },
        { keys: 'Alt+Z', action: 'Activer le tracé **Zone** de zoom vidéo (ou réinitialiser à `1×`)' },
        { keys: 'Alt+0 / Alt+1–9', action: 'Affectation opérateur **Auto** ou forcée (`Alt+O` cycle)' },
        { keys: '/', action: 'Recherche rapide pour lancer ou créer une opération' },
        { keys: 'Alt+X', action: 'Scinder la prise sélectionnée au curseur (lié ou 2 prises)' },
        { keys: 'Alt+M', action: 'Marquer la ou les prises sélectionnées en Muda' },
        { keys: 'Suppr / Ctrl+Z', action: 'Supprimer la sélection (avec Annuler) / Annuler (`Ctrl+Y` rétablir)' },
        { keys: 'Échap', action: 'Fermer un menu / quitter Zone / annuler un chrono ouvert' },
      ],
      formulas: [
        'durée_brute = max(0, endSec - startSec)',
        'temps_unitaire = durée_brute / max(1, batchSize)',
        'Segments liés : somme des durées brutes des fragments liés avant division par batchSize',
      ],
      workedExample: {
        title: 'Cycle interrompu (Scinder & Lier) et double Muda isolé',
        steps: [
          'Un assemblage de 18,0 s est interrompu entre 6,0 s et 9,0 s par une attente chariot : placez le curseur à 6,0 s puis appuyez sur `Alt+X` et choisissez **1 / Entrée (Cycle interrompu — lier les segments)**.',
          'Recalez le début du second morceau à 9,0 s (en glissant son bord gauche sur la timeline) : le moteur additionne automatiquement les deux fragments actifs (6,0 + 9,0 = 15,0 s) comme **1 seule prise logique**.',
          'Dans **Flux & Inspecteur**, cochez **Transport** (« Attente chariot ») puis **Motion** (« Outil loin ») : chaque tag conserve sa propre note et apparaît séparément dans le Pareto des Mudas.',
        ],
      },
      glossary: [
        { term: 'Boucle vs Filtres', def: '**Filtres ▾** décide quelles pistes sont affichées à l’écran (et accessibles par `A`–`Z`). **🔁 Boucle ▾** décide uniquement quelles opérations s’enchaînent avec `Entrée` — indépendant par défaut sur *Cyclique* afin d’éviter de tomber sur une tâche hors-cycle.' },
        { term: 'Single vs Parallèle', def: 'En **Single**, démarrer une opération clôt automatiquement la précédente (idéal pour un opérateur unique). En **Parallèle**, plusieurs chronos tournent en même temps (ex. temps machine + geste opérateur, ou 2 opérateurs).' },
        { term: 'Chaîne (Auto-Chain)', def: 'Lorsqu’il est activé, arrêter une opération lance immédiatement l’opération suivante de la **Boucle** sans temps mort.' },
        { term: 'Auto-Pause', def: 'Met automatiquement la vidéo en pause dès qu’un chrono s’arrête pour vous laisser le temps de qualifier la prise. Désactivez-le pour chronométrer un cycle fluide sans coupure.' },
        { term: 'Segments liés (Cycle interrompu)', def: 'Relie plusieurs fragments d’une même opération (via `Alt+X` choix `1` ou **▾ Détails → Lier**) afin qu’ils soient sommés comme 1 seul cycle dans les statistiques.' },
        { term: 'Temps masqué (Masked)', def: 'Indique que cette prise précise a été exécutée pendant le temps automatique d’une machine (temps masqué pris en compte dans le Yamazumi).' },
        { term: 'Ancre de prise (takeCode)', def: 'Identifiant immuable unique (ex. `Vid1-T0003`) attribué une fois pour toutes et conservé dans les exports Excel, les SOP et le lecteur PiP, même après suppression d’autres prises.' },
      ],
      limits: [
        'Les fichiers vidéo restent 100 % locaux et ne sont jamais intégrés dans le fichier `.ticktakt.json` ; utilisez **Relier vidéo** ou **Dossier vidéos** lors de la réouverture sur un autre poste ou une nouvelle session.',
        'La précision du chronométrage vidéo dépend du pas d’image du navigateur (~16 à 33 ms selon la cadence d’images de la vidéo).',
        'Les raccourcis lettre `A`–`Z` couvrent les 26 premières pistes visibles ; au-delà, utilisez **Filtres ▾** ou la recherche rapide `/`.',
      ],
      tips: [
        'Pour un premier chronométrage rapide : laissez **Prochains chronos affectés à : Auto**, vérifiez votre **🔁 Boucle** sur *Cyclique*, lancez la vidéo avec `Espace` et tapez simplement `Entrée` à chaque changement d’étape.',
        'Coupez **Auto-Pause** dès que vos opérations sont prêtes afin de chronométrer plusieurs cycles complets d’affilée, puis repassez sur les barres longues dans **Flux & Inspecteur** pour taguer les Mudas.',
        'Cliquez sur **♻ Mudas & notes déclarés** dans une carte de prise pour réutiliser en 1 clic une cause déjà saisie : toutes les occurrences seront regroupées automatiquement dans **Variations & Mudas** pour créer une action PDCA unique.',
      ],
    },
    en: {
      title: 'Video & Live Timing',
      why: 'Timing directly from shop-floor video (multi-angle or before/after) or live on the Gemba reveals true cycle-by-cycle variation and ties every lost second to verifiable visual evidence (Ohno, 1988; Niebel & Freivalds, Methods, Standards, and Work Design).',
      whyThisWay: 'Every recorded take receives an immutable reference ID (e.g., `Vid1-T0014`) preserved across trims, splits, and linked interrupted segments. Multi-occurrence `mudaEntries` allow logging **multiple causes of the same Muda type** on a single take (e.g., two distinct Waiting causes) via the unified note-first picker (`Alt+M`), with smart splitting of remaining `Δ vs LRT` across `auto`-duration entries.',
      dataFlow: 'Reads: Operations & Steps, Operators, Stations, and Locations. Feeds: Variations & Mudas, Gantt & SWCT, Yamazumi, SMED Analysis, Standard Work & SOP (per-take frame snapshots), and Multi-Clip PiP viewer.',
      howToUse: [
        '**Load your video (or start with zero video)** — On an empty stage, click **＋ Add a video file** to open a local recording (MP4, WebM, MOV — it stays 100% on your computer and is never uploaded). You can also click **⚡ Demo video + 3 starter steps** to practice right away, or **Open Live Stopwatch (No Video)** to time live on the shop floor. Anytime below the player, **＋ Video** and **Live** add extra angles or live sessions, **⧉ Compare** plays two local videos side by side in sync (with a `Δt` offset), and when reopening a saved study, click **Relink Video** or **Video Folder** to reconnect your local files.',
        '**Prepare your operations (the timeline lanes)** — Each row in the timeline is an operation (or SMED step marked with a compact **I** = Internal or **E** = External pill, and **O** = Off-cycle) mapped to a hotkey (`A`–`Z` for the first 26 visible rows). A station-colored left border and compact station pill (short code, full station name on hover) identify each operation’s station at a glance—essential on T-lines or dual stations; toggle **By station** in the timeline toolbar to group lanes under collapsible station headers (with dynamic `A`–`Z` hotkey remapping, quick station isolate filter, and automatic unfold on capture start), while an `@ST` tag appears on a bar only when a take was recorded on a different station than the operation’s default. To add steps or enter a known manual duration, use **Operations & Steps** (or press `/` to search/create and start a step on the fly). Click the **✎** icon on the right of any lane label to edit its Lean category (VA / NNVA / NVA / Machine), default operator, batch size, or SMED type.',
        '**Set the top context bar (Assignment, Filters, and Loop)** — Three separate menus control your session: (1) **Next takes assigned to: Auto ▾** assigns each upcoming take to the operation’s default operator and station, or lets you force a specific operator (`Alt+1`–`Alt+9`, back to Auto with `Alt+0`); (2) **Filters ▾** controls only which lanes are shown in the timeline (by operator, station, *Time study* / *SMED* scope, category, or measurement status); (3) **🔁 Loop ▾** independently defines the sequence cycled by `Enter` (*Cyclic* by default, *SMED only*, *Cyclic+SMED*, or *All ops*, combinable by station/operator or synced via **Follow active display filters**).',
        '**Play the video and pick your capture mode** — Press `Space` (or click **▶ Play**), adjust playback speed (`0.25×`–`4×`) on the right of the player, and nudge to the exact motion boundary with `←` / `→` (frame by frame) or `Shift+←` / `Shift+→` (± 5 s). To inspect fine hand/tool details, use **Video Zoom (1×–12×)**: mouse-wheel centered on the cursor, drag to pan, double-click (`2.5×` / `1×`), **Zone** (`Alt+Z` or `Shift+Drag`) to frame a rectangle, interactive bottom-right minimap, and **1×** reset (remembered per video in session memory, with optional **Sync** in Compare & PiP 2×2 Grid). In the timeline bar, pick your modes: **Single** (default: starting a step closes the running one) or **Parallel** (time overlapping manual/machine tasks simultaneously), **Chain** (automatically starts the next loop step when one stops), **Auto-Pause** (pauses playback whenever a take stops — ON by default; turn it OFF for continuous timing), and **⌖ Follow** in the Zoom island so the timeline scrolls with the playhead.',
        '**Time operations in real time (keyboard or clicks)** — Three equivalent ways: (1) click the blue **▶ [Next step]** button or press `Enter` at each motion boundary to walk through your **Loop** cycle after cycle; (2) click any lane label on the left (or press its `A`–`Z` hotkey) to start/stop any visible operation on demand; (3) press `/` to search and start (or create) an out-of-sequence step. Click **■ Stop** (`Shift+Enter` or `Alt+S`) to stop without chaining, press `Alt+Shift+S` to stop all open parallel timers at once, or enter a known manual duration from the **Operations & Steps** side drawer. A confirmation prompt protects open captures if you switch videos or return from Parallel to Single.',
        '**Trim bars and handle interrupted cycles (Split / Link)** — On the timeline, drag a bar’s left or right edge to fine-tune start/end, or drag the bar onto another lane to reassign its operation. Select multiple bars (`Ctrl+Click`, `Shift+Click`, or drag a lasso) to move or batch-edit them together. If an operator is interrupted mid-step, place the playhead at the break, select the bar, and press `Alt+X`: choose **1 / Enter** (**Interrupted cycle — link segments**) so the fragments count as **1 logical cycle**, or **2** (**2 separate takes**) for independent takes. You can also link or unlink existing takes anytime under **▾ Details → Link**. Press `Delete` to remove selected bars (an inline **Undo** toast appears, or press `Ctrl+Z`; `Backspace` is intentionally disabled).',
        '**Qualify each take in Lap Feed & Inspector** — Every recorded take appears immediately in **Lap Feed & Inspector** (newest on top): click **▶ XX.XX s** to jump to its start in the video, click the operation, operator, station, or location pill to change it in 1 click, switch to **Batch** or **Periodic** when a take covers multiple pieces, tick **Masked** when executed during automatic machine time, or set part quality (**OK** / **↺ Rework** / **✕ Scrap**) either via the active capture toggle or per take with the 1-click **Cycle #N** button (Ohno, 1988). Click any **Muda** chip (or **♻ Declared Mudas & notes** to reuse an existing cause in 1 click) and enter the note and optional duration. Expand **▾ Details** for exact `Start`, `Dur.`, `Cycle #`, `End`, the mini adjustment bar, or **Link**, and click **⊘** to exclude an anomalous take from statistics without deleting it.',
        '**Adapt the layout to your screen** — Click **⊞ Layout ▾** (top right of the context bar) to switch between 6 presets (Video top, left, right, 3 columns, or **Cinema** mode) or hide/show the Feed panel. Drag any pane’s **⋮⋮** handle onto another pane to swap positions, or click **▣ Float** / **🗗 Detach** to pop the video, timeline, or inspector out onto a **second monitor**.',
      ],
      quickShortcuts: [
        { keys: 'Space', action: 'Play / Pause the video or Live stopwatch' },
        { keys: 'Enter', action: 'Start or chain the next step in the **Loop**' },
        { keys: 'A – Z', action: 'Start / stop visible operation `#1`–`#26`' },
        { keys: 'Shift+Enter / Alt+S', action: 'Stop the current step without chaining' },
        { keys: 'Alt+Shift+S', action: 'Stop all open parallel timers at once' },
        { keys: '← / →', action: 'Step backward / forward 1 frame (`Shift` = ± 5 s)' },
        { keys: 'Alt+Z', action: 'Arm video zoom **Zone** marquee (or reset to `1×`)' },
        { keys: 'Alt+0 / Alt+1–9', action: '**Auto** operator routing or manual override (`Alt+O` cycles)' },
        { keys: '/', action: 'Quick-Jump search to start or create any operation' },
        { keys: 'Alt+X', action: 'Split selected bar at playhead (linked segments or 2 takes)' },
        { keys: 'Alt+M', action: 'Tag selected bar(s) as Muda' },
        { keys: 'Delete / Ctrl+Z', action: 'Delete selected bar(s) (with Undo) / Undo (`Ctrl+Y` Redo)' },
        { keys: 'Esc', action: 'Close popover / exit Zone / cancel open capture' },
      ],
      formulas: [
        'raw_duration = max(0, endSec - startSec)',
        'unit_time = raw_duration / max(1, batchSize)',
        'Linked segments: sums raw durations of linked fragments before dividing by batchSize',
      ],
      workedExample: {
        title: 'Interrupted cycle (Split & Link) and isolated multi-Muda notes',
        steps: [
          'An 18.0 s assembly step is interrupted between 6.0 s and 9.0 s by a cart wait: move the playhead to 6.0 s, press `Alt+X`, and choose **1 / Enter (Interrupted cycle — link segments)**.',
          'Drag the second fragment’s left edge to 9.0 s on the timeline: the engine sums both active fragments (6.0 + 9.0 = 15.0 s) as **1 logical cycle**.',
          'In **Lap Feed & Inspector**, tag **Transport** ("Cart wait") then **Motion** ("Tool far"): each tag keeps its own note and aggregates separately in the Muda Pareto.',
        ],
      },
      glossary: [
        { term: 'Loop vs Filters', def: '**Filters ▾** controls which lanes are visible on screen (and mapped to `A`–`Z`). **🔁 Loop ▾** independently controls which operations `Enter` cycles through — defaulting to *Cyclic* so `Enter` never lands on off-cycle steps.' },
        { term: 'Single vs Parallel', def: 'In **Single** mode, starting an operation closes the running one automatically (ideal for a single operator). In **Parallel** mode, multiple timers run concurrently (e.g., machine cycle + operator task, or 2 operators).' },
        { term: 'Chain (Auto-Chain)', def: 'When enabled, stopping an operation immediately starts the next operation in the **Loop** with zero dead time.' },
        { term: 'Auto-Pause', def: 'Automatically pauses the video whenever a capture stops so you can qualify the take. Turn it OFF for uninterrupted multi-cycle timing.' },
        { term: 'Linked segments (Interrupted cycle)', def: 'Links multiple fragments of the same operation (via `Alt+X` option `1` or **▾ Details → Link**) so statistics sum them as 1 single cycle.' },
        { term: 'Masked time (Masked)', def: 'Flags a specific observation as performed during automatic machine time (counted as masked internal work in Yamazumi).' },
        { term: 'Take anchor (takeCode)', def: 'Immutable unique take ID (e.g., `Vid1-T0003`) assigned once and preserved across Excel exports, SOP snapshots, and Multi-Clip PiP, even if other takes are deleted.' },
      ],
      limits: [
        'Video binaries stay 100% local and are never embedded in `.ticktakt.json`; use **Relink Video** or **Video Folder** when reopening a study in a new session or on another machine.',
        'Video timestamp resolution depends on browser frame step (~16–33 ms depending on recording frame rate).',
        '`A`–`Z` hotkeys map to the first 26 visible lanes; beyond 26 visible ops, narrow with **Filters ▾** or use Quick-Jump `/`.',
      ],
      tips: [
        'Fastest way to start: leave **Next takes assigned to: Auto**, keep **🔁 Loop** on *Cyclic*, press `Space` to play, and simply tap `Enter` at each step transition.',
        'Turn **Auto-Pause** OFF once your operations are set up to time several full cycles smoothly, then review the longer bars in **Lap Feed & Inspector** to tag Mudas.',
        'Click **♻ Declared Mudas & notes** on a lap card to reuse an existing cause in 1 click: all occurrences automatically group together in **Variations & Mudas** for a single unified PDCA action.',
      ],
    },
  },

  settings: {
    anchor: 'mod-settings',
    pillar: 2,
    fr: {
      title: 'Méthodologie & Paramètres',
      why: 'Selon le contexte industriel (ligne Toyota à flux tiré, usine BTE/ILO à temps alloué, ou grande série stricte), les règles de temps de référence, d’allure, de majoration PFD et de précision statistique changent radicalement les résultats (Kanawaty / BTE-ILO, 1992 ; Liker, The Toyota Way, 2004).',
      whyThisWay: 'Centraliser la base de temps (`LRT / Mean / Median / Min`), l’allure (`rating%`), le PFD (`%`), la table de Student (`N_req`) et les coûts horaires dans un moteur unique garantit la cohérence mathématique entre les 16 vues et le classeur Excel.',
      dataFlow: 'Pilote : tous les moteurs d’Analyse (Variations, Yamazumi, Gantt SWCT, PERT, Mini-VSM, Spaghetti, Capacitaire) et le Hub financier PDCA.',
      howToUse: [
        "Choisissez d’abord un Preset méthodologique adapté à votre standard usine (ex. Lean LRT Standard, ISO/ILO Mean, Conservative 95%) ou personnalisez chaque paramètre.",
        "Sélectionnez la Base de référence (LRT, Mean, Min, Max ou LRT + Variation) qui alimentera Yamazumi, Gantt SWCT, PERT et Mini-VSM.",
        "Réglez les bornes LRT (tolérance en % et en s, répétitions minimales minRepeats), le filtre Outliers (Tukey IQR ou Grubbs) et les seuils d’échantillonnage (confiance %, erreur ±%).",
        "Paramétrez les coefficients d’Allure (Rating %) et de Majoration (PFD %), puis vérifiez immédiatement l’impact chiffré en bas de page avant de passer au Pilier 2.",
        "Ajustez dans la carte 8 les seuils d’homogénéité **Welch** (`α`, dérive min `%`) et l’exclusion du Muda `Waiting` en **DES Lite** (évite le double-comptage de l’EPT — Hopp & Spearman, 2008).",
      ],
      formulas: [
        'facteur_manuel = (performanceRatingPct / 100) × (1 + pfdAllowancePct / 100)',
        'temps_standard_manuel = temps_base × facteur_manuel   (toujours 1,0 sur MACHINE)',
        'LRT = min { t_i : #{ t_j ∈ [t_i, t_i + max(tolSec, t_i·tolPct/100)] } ≥ minRepeats }',
      ],
      workedExample: {
        title: 'Impact du passage Toyota LRT vs Classique BTE/ILO (+12 % PFD)',
        steps: [
          'Une opération manuelle a un LRT brut de 20,0 s et une moyenne de 22,5 s ; une opération machine dure 18,0 s.',
          'Sous préréglage Toyota LRT (100 % allure, 0 % PFD) : Manuel = 20,0 s, Machine = 18,0 s.',
          'Sous préréglage BTE/ILO (Moyenne + 12 % PFD) : Manuel = 22,5 × 1,12 = 25,2 s ; Machine reste à 18,0 s (le PFD ne s’applique jamais à un automate).',
        ],
      },
      glossary: [
        { term: 'LRT (Lowest Repeatable Time)', def: 'Plus petit temps unitaire réellement répétable (au moins `minRepeats` prises dans la fenêtre de tolérance).' },
        { term: 'PFD Allowance', def: 'Majoration Besoins Personnels, Fatigue et Délais inévitables appliquée uniquement aux tâches manuelles.' },
        { term: 'Amortize by study pieces', def: 'Pondère les opérations cycliques partielles par N_pcs(op) / P_ref(vidéo) (OFF par défaut en One-Piece Flow).' },
      ],
      limits: [
        'Pour les opérations mixtes (humain + machine), il faut séparer la part manuelle et la part machine afin d’éviter d’appliquer le PFD au cycle automate.',
      ],
      tips: [
        'Testez les 3 préréglages en 1 clic pour comparer immédiatement l’impact en direct sur votre étude active.',
        'Laissez « Amortize partial cyclic » décoché en One-Piece Flow pur pour éviter toute division non voulue par le nombre de pièces.',
      ],
    },
    en: {
      title: 'Methodology & Parameters',
      why: 'Depending on the industrial context (Toyota pull flow, classic BTE/ILO work study with allowances, or strict high-volume lines), reference-time rules, rating, PFD allowances, and statistical precision directly govern every KPI (Kanawaty / BTE-ILO, 1992; Liker, The Toyota Way, 2004).',
      whyThisWay: 'Centralizing reference basis (`LRT / Mean / Median / Min`), performance rating, PFD allowance, Student sample targets (`N_req`), and labor costing in one engine ensures 100% mathematical consistency across all 16 views and the Excel workbook.',
      dataFlow: 'Governs: all Analysis engines (Variations, Yamazumi, SWCT Gantt, PERT, Mini-VSM, Spaghetti, Capacity) and the PDCA ROI Hub.',
      howToUse: [
        "Pick a Methodology Preset matching your plant standard (e.g., Lean LRT Standard, ISO/ILO Mean, Conservative 95%) or customize individual parameters.",
        "Choose the Reference Basis (LRT, Mean, Min, Max, or LRT + Variation) that drives Yamazumi, SWCT Gantt, PERT, and Mini-VSM.",
        "Tune the LRT bounds (tolerance %, tolerance s, minRepeats), Outlier filter (Tukey IQR or Grubbs), and Sample Adequacy (confidence %, error margin ±%).",
        "Configure Performance Rating (%) and PFD Allowance (%) defaults, then review the live KPI impact summary at the bottom before moving to Pillar 2.",
        "Tune **Welch** twin-station drift thresholds (`α`, min drift `%`) and **DES Lite** `Waiting` Muda exclusion in Card 8 (prevents Effective Process Time double-counting — Hopp & Spearman, 2008).",
      ],
      formulas: [
        'manual_factor = (performanceRatingPct / 100) × (1 + pfdAllowancePct / 100)',
        'manual_standard_time = base_time × manual_factor   (always 1.0 on MACHINE)',
        'LRT = min { t_i : #{ t_j ∈ [t_i, t_i + max(tolSec, t_i·tolPct/100)] } ≥ minRepeats }',
      ],
      workedExample: {
        title: 'Toyota LRT vs Classic BTE/ILO (+12% PFD) impact',
        steps: [
          'A manual task has raw LRT = 20.0 s and Mean = 22.5 s; a machine task runs 18.0 s.',
          'Under Toyota LRT (100% rating, 0% PFD): Manual = 20.0 s, Machine = 18.0 s.',
          'Under BTE/ILO (Mean + 12% PFD): Manual = 22.5 × 1.12 = 25.2 s; Machine remains 18.0 s (PFD never scales automated machine time).',
        ],
      },
      glossary: [
        { term: 'LRT (Lowest Repeatable Time)', def: 'Lowest unit time demonstrably repeatable (`≥ minRepeats` observations within tolerance).' },
        { term: 'PFD Allowance', def: 'Personal, Fatigue, and Delay allowance applied strictly to manual categories.' },
        { term: 'Amortize by study pieces', def: 'Weights partial-occurrence cyclic ops by N_pcs(op) / P_ref(video) (OFF by default in One-Piece Flow).' },
      ],
      limits: [
        'Mixed human-machine tasks should be split into separate manual and `MACHINE` operations so PFD is not applied to automated run time.',
      ],
      tips: [
        'Use the 3 one-click presets to preview live sensitivity on your study.',
        'Keep "Amortize partial cyclic" OFF in pure One-Piece Flow unless you intentionally measure partial-frequency cyclic ops.',
      ],
    },
  },

  overview: {
    anchor: 'mod-overview',
    pillar: 2,
    fr: {
      title: 'Synthèse Exécutive (Executive Overview)',
      why: 'Les décideurs et comités Kaizen ont besoin d’une vue A3 consolidée confrontant l’état mesuré et l’état simulé (Takt, Goulot, Équilibrage LBE, Effectif théorique, Pertes vs LRT et ROI annuel PDCA) avant de valider les investissements (Rother & Shook, 1999 ; Liker, 2004).',
      whyThisWay: 'La vue affiche une matrice 2×2 stricte **Mesuré vs Simulation** calculée en direct depuis les mêmes moteurs purs que chaque vue détaillée : il est impossible d’avoir un écart entre la synthèse et les modules spécialisés.',
      dataFlow: 'Agrège : Statistics (LRT & Mudas), Yamazumi (Goulot & LBE), Capacity (Takt & Effectif), Mini-VSM (Lead Time) et PDCA (ROI annuel).',
      howToUse: [
        "Contrôlez d’abord le bandeau d’alerte PERT en haut de page : s’il signale des violations de précédence, corrigez-les avant de présenter les indicateurs.",
        "Lisez les 4 KPI directeurs : Takt Time, Goulot vs Takt, Équilibrage LBE (%) et Lead Time VSM / PCE (%).",
        "Basculez l’interrupteur Sim en haut à droite pour comparer instantanément l’état mesuré (T0) et l’état futur Kaizen (T1).",
        "Utilisez Print / PDF A3 ou Presentation mode dans la barre supérieure pour animer vos revues de direction ou comités Gemba.",
      ],
      formulas: [
        'Effectif théorique = Contenu travail total / Takt',
        'LBE (%) = (Somme des barres / (Nb barres × Goulot)) × 100',
        'Temps perdu vs LRT = Σ max(0, Temps unitaire mesuré − LRT de l’opération)',
      ],
      workedExample: {
        title: 'Lecture rapide A3 d’une ligne à 3 opérateurs',
        steps: [
          'Takt = 30,0 s, Contenu total = 75,0 s -> Effectif théorique = 75 / 30 = 2,5 -> 3 opérateurs nécessaires.',
          'Goulot mesuré = 34,0 s (> Takt : retard client !), LBE = 75 / (3 × 34) = 73,5 %.',
          'En Simulation Kaizen, l’élimination des Mudas ramène le goulot à 27,0 s (< Takt) et fait passer LBE à 86,4 % avec ROI PDCA consolidé.',
        ],
      },
      glossary: [
        { term: 'Goulot (Bottleneck)', def: 'Opérateur ou poste le plus lent de la ligne : il détermine la cadence réelle maximale de production.' },
        { term: 'LBE (Line Balance Efficiency)', def: 'Ratio du temps total sur le temps goulot multiplié par le nombre d’opérateurs/postes (100 % = équilibrage parfait).' },
        { term: 'LRT (Lowest Repeatable Time)', def: 'Meilleur temps nominal répétable observé sur le terrain pour chaque opération.' },
        { term: 'PCE (Process Cycle Efficiency)', def: 'Part du temps à Valeur Ajoutée (VA) divisée par le délai total de traversée (Lead Time).' },
        { term: 'Temps perdu vs LRT', def: 'Somme des écarts de variabilité au-dessus du temps répétable nominal (LRT).' },
      ],
      limits: [
        'L’effectif théorique suppose un équilibrage parfait sans contrainte de précédence PERT ni de monument fixe.',
      ],
      tips: [
        'Passez en Mode Présentation depuis la barre du haut pour projeter cette synthèse en revue A3 sans menus latéraux.',
      ],
    },
    en: {
      title: 'Executive Overview',
      why: 'Decision-makers and Kaizen steering teams need a consolidated A3 cockpit comparing Measured vs. Simulation (Takt, Bottleneck, Line Balance Efficiency, Theoretical Headcount, Lost Time vs. LRT, and Annual PDCA ROI) before approving investments (Rother & Shook, 1999; Liker, 2004).',
      whyThisWay: 'The 2×2 **Measured vs Simulation** matrix calls the exact same pure engines as every detailed module, guaranteeing zero discrepancy between executive KPIs and specialist views.',
      dataFlow: 'Aggregates: Statistics (LRT & Mudas), Yamazumi (Bottleneck & LBE), Capacity (Takt & Headcount), Mini-VSM (Lead Time), and PDCA (Annual ROI).',
      howToUse: [
        "Check the PERT alert banner at the top first: if any precedence violations are flagged, resolve them before presenting metrics.",
        "Review the 4 executive KPIs: Takt Time, Bottleneck vs. Takt, Line Balance Efficiency (LBE %), and VSM Lead Time / PCE (%).",
        "Toggle Sim (top-right) to contrast the Measured Baseline (T0) against the Kaizen Future State (T1) live.",
        "Use Print / PDF A3 or Presentation mode in the top bar to present the executive summary directly in Gemba or steering reviews.",
      ],
      formulas: [
        'Theoretical headcount = Total work content / Takt',
        'LBE (%) = (Sum of bar loads / (Bar count × Bottleneck)) × 100',
        'Lost time vs LRT = Σ max(0, Measured unit time − Operation LRT)',
      ],
      workedExample: {
        title: 'Quick A3 health check of a 3-operator line',
        steps: [
          'Takt = 30.0 s, Total content = 75.0 s -> Theoretical headcount = 75 / 30 = 2.5 -> 3 operators required.',
          'Measured bottleneck = 34.0 s (> Takt: capacity deficit!), LBE = 75 / (3 × 34) = 73.5%.',
          'In Kaizen Simulation, eliminating Mudas cuts bottleneck to 27.0 s (< Takt) and lifts LBE to 86.4% with live PDCA ROI.',
        ],
      },
      glossary: [
        { term: 'Bottleneck', def: 'Slowest operator or station on the line: sets the actual maximum output pace.' },
        { term: 'LBE (Line Balance Efficiency)', def: 'Ratio of total work content to (number of stations/operators × bottleneck time).' },
        { term: 'LRT (Lowest Repeatable Time)', def: 'Best repeatable nominal time observed on the shop floor for each operation.' },
        { term: 'PCE (Process Cycle Efficiency)', def: 'Value-Added (VA) time divided by total end-to-end Lead Time.' },
        { term: 'Lost Time vs LRT', def: 'Cumulative variability excess above each operation’s Lowest Repeatable Time.' },
      ],
      limits: [
        'Theoretical headcount ignores PERT precedence constraints and fixed monument equipment.',
      ],
      tips: [
        'Click "Presentation mode" in the topbar to project this A3 summary full-screen during shop-floor reviews.',
      ],
    },
  },

  variations: {
    anchor: 'mod-variations',
    pillar: 2,
    fr: {
      title: 'Variations & Mudas',
      why: 'En Lean, la moyenne masque l’instabilité (Mura) et les dérives ponctuelles (Muda). Identifier le temps nominal répétable (LRT), quantifier si l’échantillon est statistiquement suffisant (`N_req`), isoler les valeurs aberrantes et regrouper les causes récurrentes permet d’attaquer les vrais gisements de productivité (Ohno, 1988 ; Kanawaty / BTE-ILO, 1992).',
      whyThisWay: 'TickTakt combine le **LRT** (meilleur temps répétable dans une tolérance), le test de **Student `N_req`** (Gosset/Student, 1908) calculé en pièces (`Σ batchSize`), et une double détection d’aberrants **Tukey IQR** (Tukey, 1977) + **Grubbs bilatéral α=0,05** (Grubbs, 1969). Les causes `(Muda + Note)` sont regroupées sans jamais dupliquer par durée et alimentent un `+ PDCA (×k)` unique.',
      dataFlow: 'Lit : Observations brutes & Mudas. Alimente : Lecteur PiP Multi-Clips 2×2, Pareto simulé, PDCA (`muda_note`), et LRT de référence pour Yamazumi / SWCT / PERT / VSM.',
      howToUse: [
        "Utilisez le tableau unifié « Variation Analysis & Operation Statistics » : les colonnes `#`, clef `🔧` (paramètres / REBA / RULA), `Code` et `Opération` restent fixes pendant le défilement horizontal.",
        "Filtrez en direct par recherche, Scope (Cycliques / SMED), Catégorie, Opérateur, Poste, Spikes seuls ou Outliers seuls, et masquez/affichez les colonnes optionnelles via `Columns ▾`.",
        "Ajustez l’échelle X de la colonne Dispersion (`Global`, `Capped` hors SMED — calée sur la valeur max réelle + 2 % de marge — ou `Per row % vs LRT`) et zoomez la piste (100 %–400 %) pour inspecter les cycles courts sans écrasement.",
        "Basculez `Kaizen notes from video` entre `Grouped` (par défaut, regroupe les notes identiques sur plusieurs prises avec badge `×N` et temps perdu cumulé/moyen) et `Per take` (l’export Excel reste inchangé).",
        "Activez le mode Simulation dans la barre supérieure pour visualiser le Pareto simulé et le temps perdu restant après activation des cartes PDCA (`muda_note`).",
        "Lorsque des opérations jumelles sont liées par un Processus jumeau, inspectez la carte **Homogénéité inter-postes jumeaux (Welch)** pour détecter toute dérive inter-postes sans jamais mélanger les échantillons (Welch, 1947) et créer un `+ PDCA` sur le poste le plus lent.",
        "Lorsque des prises sont marquées **Rework** ou **Rebut**, le LRT reste calculé uniquement sur les pièces **OK** (Ohno, 1988) ; les pertes Qualité apparaissent dans le KPI **FTY %**, le Pareto et le panneau **Quality Losses — Rework & Scrap**, avec bouton 1-clic pour reporter le taux mesuré vers la Topologie / Capacité (Becker & Scholl, 2006).",
      ],
      formulas: [
        'N_req = ceil( (t_(α/2, n-1) · s / (ε · x̄))² )   [Student-t bilatéral, ε = targetPrecisionPct / 100]',
        'Outlier Tukey : x < Q1 - 1,5·IQR  ou  x > Q3 + 1,5·IQR',
        'Outlier Grubbs : |x_i - x̄| / s > G_crit(n, α=0,05)',
        'CV% = (s / x̄) × 100',
        't_Welch = (x̄_1 - x̄_2) / √(s_1²/n_1 + s_2²/n_2)   [Welch, 1947 — sans pooling des variances]',
        'FTY % = (pièces OK / pièces totales) × 100   [LRT calculé uniquement sur les prises OK]',
      ],
      workedExample: {
        title: 'Détection d’outlier et calcul d’adéquation d’échantillon Student',
        steps: [
          'Prises unitaires sur « Visser capot » (n = 6) : [10,1 ; 10,2 ; 10,0 ; 10,3 ; 10,2 ; 19,8 s] -> x̄ = 11,77 s, s = 3,94 s, IQR = 0,20 s.',
          'Tukey : Q3 + 1,5×0,20 = 10,58 s < 19,8 s (et Grubbs confirme) -> 19,8 s est signalé Outlier. Le LRT reste ancré sur 10,0 s.',
          'Après exclusion de l’outlier (n = 5, x̄ = 10,16 s, s = 0,114 s), à 95 % ±5 % (t = 2,776) : N_req = ceil((2,776 × 0,114 / (0,05 × 10,16))²) = 1 -> échantillon suffisant !',
        ],
      },
      glossary: [
        { term: 'Cluster LRT', def: 'Ensemble des prises comprises dans la fenêtre [anchor, anchor + tolérance] qui prouvent la répétabilité du LRT.' },
        { term: 'N (pcs) / N_req', def: 'Nombre de pièces observées (`Σ batchSize`) comparé au minimum statistique requis par Student/OIT.' },
        { term: 'Unexplained Spike', def: 'Prise dépassant le seuil de variation sans aucun tag Muda associé : à diagnostiquer en vidéo PiP.' },
      ],
      limits: [
        'Le test de Student suppose des durées approximativement normales et indépendantes ; sur séries fortement asymétriques, le LRT reste plus robuste que la moyenne.',
      ],
      tips: [
        'Cliquez sur `▶ (count)` sur une opération ou sur une cause `(Muda + Note)` pour ouvrir la Grille 2×2 en boucle sur ces prises exactes.',
        'Excluez les valeurs aberrantes accidentelles (panne exceptionnelle) avant de figer le standard, puis lancez `+ PDCA (×k)` sur la cause racine dominante.',
      ],
    },
    en: {
      title: 'Variations & Mudas',
      why: 'In Lean, averages hide instability (Mura) and sporadic spikes (Muda). Identifying the Lowest Repeatable Time (LRT), checking statistical sample adequacy (`N_req`), isolating outliers, and grouping recurring `(Muda + Note)` causes pinpoints true productivity losses (Ohno, 1988; Kanawaty / BTE-ILO, 1992).',
      whyThisWay: 'TickTakt pairs **LRT** with **Student-t `N_req`** (Gosset/Student, 1908) counted in pieces (`Σ batchSize`), and dual outlier detection via **Tukey IQR** (Tukey, 1977) + **two-sided Grubbs α=0.05** (Grubbs, 1969). `(Muda + Note)` groups deduplicate causes across takes and trigger a single unified `+ PDCA (×k)`.',
      dataFlow: 'Reads: Raw observations & Mudas. Feeds: 2×2 Multi-Clip PiP Viewer, Simulated Pareto, PDCA (`muda_note`), and baseline LRT for Yamazumi / SWCT / PERT / VSM.',
      howToUse: [
        "Use the unified Variation Analysis & Operation Statistics table: `#`, wrench (`REBA/RULA` & settings), `Code`, and `Operation` stay frozen during horizontal scrolling.",
        "Filter live by search, Scope (Cyclic / SMED), Category, Operator, Station, Spikes only, or Outliers only, and customize visible columns via `Columns ▾`.",
        "Switch the inline Dispersion X scale (`Global`, `Capped excl. SMED` — pinned to actual max + 2% margin — or `Per row % vs LRT`) and zoom the track (100%–400%) to inspect short cyclic ops clearly.",
        "Toggle `Kaizen notes from video` between `Grouped` (default, deduplicates identical notes across takes with `×N` badge and total/avg lost time) and `Per take` (Excel export remains unchanged).",
        "Toggle Simulation mode in the top bar to preview the Simulated Muda Pareto and remaining lost time after PDCA (`muda_note`) reductions.",
        "When twin operations are linked via a Twin Process, inspect the **Twin-Station Homogeneity (Welch)** panel to detect inter-station drift without pooling samples (Welch, 1947) and launch `+ PDCA` on the slowest station.",
        "When takes are tagged **Rework** or **Scrap**, LRT remains computed strictly on **OK** parts (Ohno, 1988); quality losses surface in **FTY %**, the Pareto chart, and **Quality Losses — Rework & Scrap** with a 1-click push to Topology / Capacity (Becker & Scholl, 2006).",
      ],
      formulas: [
        'N_req = ceil( (t_(α/2, n-1) · s / (ε · x̄))² )   [two-sided Student-t, ε = targetPrecisionPct / 100]',
        'Tukey Outlier: x < Q1 - 1.5·IQR  or  x > Q3 + 1.5·IQR',
        'Grubbs Outlier: |x_i - x̄| / s > G_crit(n, α=0.05)',
        'CV% = (s / x̄) × 100',
        't_Welch = (x̄_1 - x̄_2) / √(s_1²/n_1 + s_2²/n_2)   [Welch, 1947 — unpooled variances]',
        'FTY % = (OK pieces / total pieces) × 100   [LRT computed strictly on OK takes]',
      ],
      workedExample: {
        title: 'Outlier detection & Student sample adequacy calculation',
        steps: [
          'Unit times for "Torque cover" (n = 6): [10.1, 10.2, 10.0, 10.3, 10.2, 19.8 s] -> x̄ = 11.77 s, s = 3.94 s, IQR = 0.20 s.',
          'Tukey: Q3 + 1.5×0.20 = 10.58 s < 19.8 s (confirmed by Grubbs) -> 19.8 s is flagged Outlier, while LRT stays anchored at 10.0 s.',
          'After excluding the outlier (n = 5, x̄ = 10.16 s, s = 0.114 s), at 95% ±5% (t = 2.776): N_req = ceil((2.776 × 0.114 / (0.05 × 10.16))²) = 1 -> sample sufficient!',
        ],
      },
      glossary: [
        { term: 'LRT Cluster', def: 'Takes inside [anchor, anchor + tolerance] proving repeatability of the LRT.' },
        { term: 'N (pcs) / N_req', def: 'Observed piece count (`Σ batchSize`) vs Student/ILO required sample size.' },
        { term: 'Unexplained Spike', def: 'Take exceeding the variation threshold with zero Muda tags attached — inspect via PiP.' },
      ],
      limits: [
        'Student’s formula assumes approximately normal, independent durations; on skewed cycles, LRT remains more robust than the arithmetic mean.',
      ],
      tips: [
        'Click `▶ (count)` on any operation or `(Muda + Note)` row to loop up to 4 clips in the 2×2 PiP grid.',
        'Exclude accidental outliers before locking standards, then trigger `+ PDCA (×k)` on the top root cause.',
      ],
    },
  },

  gantt: {
    anchor: 'mod-gantt',
    pillar: 2,
    fr: {
      title: 'Gantt Observé & SWCT (Standard Work Combination Table)',
      why: 'La table de combinaison du travail standardisé (SWCT — Toyota Production System) superpose le travail manuel, le temps machine et le temps de marche/attente face à la ligne de Takt Time pour révéler les attentes bloquantes invisibles en simple somme (Liker, 2004 ; Ohno, 1988).',
      whyThisWay: 'La vue distingue strictement **A · Gantt Observé** (chronologie réelle mesurée sur le terrain) et **B · Cycle Standard SWCT** (séquence reconstruite selon l’ordre topologique PERT). En SWCT, une opération manuelle masquée se cascade sur les fenêtres machine sélectionnées, et une machine parallèle démarre en même temps que sa machine hôte (Ohno, 1988). Les précédences PERT inter-opérateurs insèrent des barres d’attente ocres `Wait` si l’amont n’est pas terminé — sauf si un buffer WIP actif découple le flux.',
      dataFlow: 'Lit : Observations (A), LRT / Kaizen + PERT + Buffers + Off-cycle (B). Clique sur une barre pour inspecter ses prises vidéo dans `#pip-modal`.',
      howToUse: [
        "La vue A — Gantt observé démarre sur « All videos & sessions » pour afficher l’ensemble des prises ; filtrez par vidéo ou regroupement (Operator / Station / Operations / Op@St) si besoin.",
        "Dans la vue B — SWCT, basculez entre « 1st cycle (start) » (ligne vide : attentes PERT inter-pistes actives, tâches manuelles non masquées) et « 2nd+ cycle (steady) » (pipeline parallèle avec temps masqué machine actif).",
        "Repérez les segments Wait (attente devant un prédécesseur bloquant) et comparez le cycle standard le plus long au Takt.",
        "Activez le mode Simulation dans la barre supérieure pour comparer en direct les mouvements, splits et buffers WIP face à l’état mesuré.",
        "Dans la vue **C · Man-Machine & DES** (`#card-des-man-machine`), inspectez les interférences opérateur/machine (`P_MI`), trajets A*, blocage/famine et la vérification de la Loi de Little en régime établi ; le mode **Bootstrap 30× (IC 95 %)** n’est activé que si `N ≥ 8` prises par opération (Law, 2015).",
      ],
      formulas: [
        'start(op) = max( dispo_ressource(op),  max_{p ∈ pred_non_découplés} end(p) )',
        'wait_blocage = max(0, start(op) - dispo_ressource(op))',
        'start_masqué = start(machine) + offset_masqué   (superposé sur la fenêtre machine)',
      ],
      workedExample: {
        title: 'Attente bloquante PERT levée par un buffer WIP',
        steps: [
          'Op1 (Opérateur 1, 0→12 s) précède Op2 (Opérateur 2, 8 s). Sans buffer, Op2 ne peut démarrer qu’à t = 12 s -> barre `Wait` ocre de 12 s devant Op2.',
          'Si un buffer WIP de 3 pièces est actif entre Op1 et Op2, la dépendance est découplée en régime établi : Op2 démarre à t = 0 s sans attente bloquante.',
          'En Simulation, modifier un buffer ou déplacer une tâche dans Yamazumi met immédiatement à jour le SWCT.',
        ],
      },
      glossary: [
        { term: 'SWCT', def: 'Standard Work Combination Table : diagramme temps-ressource montrant l’interaction Homme / Machine / Takt.' },
        { term: 'Wait (ocre)', def: 'Temps d’attente forcé d’un opérateur ou poste bloqué par un prédécesseur PERT amont.' },
        { term: 'Masqué (hachuré)', def: 'Travail manuel exécuté pendant le cycle automatique d’une machine.' },
      ],
      limits: [
        'Le découplage par buffer suppose le régime établi (en démarrage ou vidange de ligne, le flux reste soumis au PERT logique 1-pièce).',
      ],
      tips: [
        'Comparez les vues « By Operator », « By Station » et « Operator @ Station » dans le Gantt Observé pour repérer les chevauchements.',
        'Cliquez sur n’importe quelle barre SWCT pour rejouer le cluster LRT réel correspondant.',
      ],
    },
    en: {
      title: 'Observed Gantt & Standard Work Combination Table (SWCT)',
      why: 'The Toyota Standard Work Combination Table (SWCT) overlays manual work, automated machine time, and blocking waits against the Takt Time line to expose synchronization losses invisible in simple totals (Liker, 2004; Ohno, 1988).',
      whyThisWay: 'The view strictly separates **A · Observed Gantt** (real shop-floor timestamps) from **B · Standard Cycle SWCT** (rebuilt in PERT topological order). Masked manual tasks cascade across selected machine windows (`maskedByMachineOpIds`), parallel machines (`MACHINE // MACHINE`) start alongside their host machine (Ohno, 1988), and cross-operator PERT precedences insert ochre `Wait` bars unless decoupled by an active WIP buffer (`wipAvg > 0`).',
      dataFlow: 'Reads: Observations (A), LRT / Kaizen + PERT + Buffers + Off-cycle (B). Click any bar to inspect its video clips in `#pip-modal`.',
      howToUse: [
        "View A — Observed Gantt opens on \"All videos & sessions\" by default so every take is visible; narrow by video or grouping (Operator / Station / Operations / Op@St) as needed.",
        "In View B — SWCT, toggle between \"1st cycle (start)\" (cold-start empty line: inter-lane PERT waits active, no machine masking) and \"2nd+ cycle (steady)\" (parallel pipeline with active machine masking packed on separate sub-rows).",
        "Spot ochre Wait segments caused by blocking predecessors and compare the Longest Standard Cycle against Takt.",
        "Enable Simulation mode in the top bar to preview moves, splits, and decoupling WIP buffers against the measured baseline.",
        "In **C · Man-Machine & DES** (`#card-des-man-machine`), inspect steady-state operator/machine interference (`P_MI`), A* walk segments, blocking/starvation, and Little’s Law self-check; **Bootstrap 30× (95% CI)** activates only when `N ≥ 8` takes per operation (Law, 2015).",
      ],
      formulas: [
        'start(op) = max( resource_ready(op),  max_{p ∈ coupled_preds} end(p) )',
        'blocking_wait = max(0, start(op) - resource_ready(op))',
        'masked_start = machine_start + masked_offset   (superimposed inside machine window)',
      ],
      workedExample: {
        title: 'PERT blocking wait removed by a decoupling WIP buffer',
        steps: [
          'Op1 (Operator 1, 0→12 s) precedes Op2 (Operator 2, 8 s). Without a buffer, Op2 waits until t = 12 s -> ochre 12 s `Wait` bar.',
          'Adding a 3-piece WIP buffer between Op1 and Op2 decouples steady-state execution: Op2 starts at t = 0 s with 0 s wait.',
          'In Simulation Mode, editing buffers or Yamazumi moves immediately updates the SWCT.',
        ],
      },
      glossary: [
        { term: 'SWCT', def: 'Standard Work Combination Table showing human-machine-Takt synchronization.' },
        { term: 'Wait (ochre)', def: 'Forced idle time waiting for an upstream PERT predecessor to finish.' },
        { term: 'Masked (dashed)', def: 'Manual work performed while an automated machine cycle is running.' },
      ],
      limits: [
        'Buffer decoupling models steady-state flow; during line start-up/drainage, 1-piece PERT precedence still governs.',
      ],
      tips: [
        'Switch Observed Gantt grouping between Operator, Station, and Operator @ Station to spot resource overlaps.',
        'Click any SWCT bar to inspect its real LRT video cluster.',
      ],
    },
  },

  pert: {
    anchor: 'mod-pert',
    pillar: 2,
    fr: {
      title: 'PERT & Précédences (CPM)',
      why: 'On ne peut pas réaffecter librement les tâches entre opérateurs sans respecter les contraintes physiques d’assemblage (ex. poser le joint avant de visser le couvercle). Le graphe PERT/CPM identifie l’ordre légal et le chemin critique de gamme (Kelley & Walker, 1959, Critical-Path Planning and Scheduling).',
      whyThisWay: 'TickTakt calcule les dates au plus tôt (`ES/EF`), au plus tard (`LS/LF`) et la marge (`Slack = LS - ES`) avec détection anti-cycle et support des zones de passage partagé (**Shared Baton Zones ⇄**). Le mode **Logical (1-piece)** vs **Buffered** montre en direct quelles arêtes critiques sont découplées par un buffer WIP, et le mode Simulation isole les tests de gamme dans `kaizen.simPredecessors`.',
      dataFlow: 'Lit : Opérations & Buffers (Mesuré ou Sim). Contraint : Auto-équilibrage RPW (Yamazumi), ordre SWCT (Gantt) et branches convergentes (Mini-VSM).',
      howToUse: [
        "Lisez le graphe de gauche à droite : les nœuds en surbrillance rouge forment le Chemin Critique (marge nulle) qui fixe le temps de cycle théorique minimal.",
        "Pour créer une contrainte (A doit précéder B), glissez depuis le connecteur (●) de A vers B ; l’application bloque automatiquement toute boucle cyclique.",
        "Cliquez sur une flèche existante pour la supprimer, ou éditez les prédécesseurs directement dans le tableau numéroté sous le graphe.",
        "Cochez « Contention opérateur (RCPSP) » pour sérialiser les opérations partageant un même opérateur sur des branches parallèles (ex. îlot central B/B bis).",
        "Activez Sim pour tester une mise en parallèle sans modifier les précédences mesurées, puis vérifiez l’impact dans Yamazumi et Gantt SWCT.",
      ],
      formulas: [
        'ES(v) = max_{u ∈ pred_actifs(v)} EF(u),   EF(u) = ES(u) + dur(u)',
        'LF(u) = min_{v ∈ succ_actifs(u)} LS(v),   LS(u) = LF(u) - dur(u)',
        'Slack(u) = LS(u) - ES(u)   (Critique si Slack ≤ 0,0001 s)',
      ],
      workedExample: {
        title: 'Convergence à 2 branches et levée du chemin critique par buffer',
        steps: [
          'Branche A (Op1 = 15 s) et Branche B (Op2 = 8 s) convergent vers Op3 (10 s) : ES(Op3) = max(15, 8) = 15 s, durée projet = 25 s.',
          'Marge de Op2 = 15 - 8 = 7,0 s (non critique) ; Op1 et Op3 ont Slack = 0 s (chemin critique).',
          'Si un buffer WIP découple Op1→Op3 en mode Buffered, ES(Op3) passe à 8 s (guidé par Op2), réduisant le blocage en ligne.',
        ],
      },
      glossary: [
        { term: 'Slack (Marge)', def: 'Retard tolérable sur une opération sans allonger la durée totale du chemin critique.' },
        { term: 'Shared Baton Zone ⇄', def: 'Zone où deux opérateurs éligibles peuvent exécuter la tâche selon le routage choisi.' },
        { term: 'simPredecessors', def: 'Précédences virtuelles en Simulation permettant de tester une gamme parallèle sans toucher au Mesuré.' },
      ],
      limits: [
        'Le PERT calcule le chemin logique de gamme, indépendamment de la disponibilité simultanée d’un même opérateur sur deux branches (voir SWCT).',
      ],
      tips: [
        'Activez le mode Simulation avant de supprimer une dépendance pour comparer les deltas `Measured → Sim` et créer un `+ PDCA`.',
        'Utilisez la vue « PERT & Précédences » pour vérifier qu’il n’y a aucune inversion amont/aval avant de lancer RPW dans Yamazumi.',
      ],
    },
    en: {
      title: 'PERT & Precedence Network (CPM)',
      why: 'Work elements cannot be freely rebalanced across operators without honoring physical assembly order (e.g., seat gasket before torquing cover). PERT/CPM computes legal sequencing and the process critical path (Kelley & Walker, 1959, Critical-Path Planning and Scheduling).',
      whyThisWay: 'TickTakt computes Early Start/Finish (`ES/EF`), Late Start/Finish (`LS/LF`), and `Slack = LS - ES` with cycle prevention and **Shared Baton Zones (⇄)**. Toggling **Logical (1-piece)** vs **Buffered** reveals which critical edges are decoupled by WIP buffers, while Simulation isolates edits in `kaizen.simPredecessors`.',
      dataFlow: 'Reads: Operations & Buffers (Measured or Sim). Constrains: Yamazumi RPW auto-balance, SWCT Gantt order, and Mini-VSM converging branches.',
      howToUse: [
        "Read the network left-to-right: red-highlighted nodes form the Critical Path (Slack = 0), setting the minimum theoretical cycle time.",
        "To add a precedence constraint (A must finish before B), drag from A connector (●) onto B; cyclic loops are automatically prevented.",
        "Click any arrow to remove a link, or edit predecessors directly in the numbered table below the diagram.",
        "Check \"Contention opérateur (RCPSP)\" to serialize operations sharing the same operator across parallel branches (e.g., central island B/B bis).",
        "Toggle Sim to test parallelizing tasks without altering measured precedence, then check the ripple effect in Yamazumi and SWCT Gantt.",
      ],
      formulas: [
        'ES(v) = max_{u ∈ active_preds(v)} EF(u),   EF(u) = ES(u) + dur(u)',
        'LF(u) = min_{v ∈ active_succs(u)} LS(v),   LS(u) = LF(u) - dur(u)',
        'Slack(u) = LS(u) - ES(u)   (Critical when Slack ≤ 0.0001 s)',
      ],
      workedExample: {
        title: 'Two-branch merge & WIP buffer decoupling',
        steps: [
          'Branch A (Op1 = 15 s) and Branch B (Op2 = 8 s) merge into Op3 (10 s): ES(Op3) = max(15, 8) = 15 s, total = 25 s.',
          'Op2 Slack = 15 - 8 = 7.0 s (non-critical); Op1 and Op3 have Slack = 0 s (critical path).',
          'Decoupling Op1→Op3 with a WIP buffer in Buffered mode drops ES(Op3) to 8 s, relieving downstream blocking.',
        ],
      },
      glossary: [
        { term: 'Slack', def: 'Maximum delay an operation can absorb without delaying the critical path.' },
        { term: 'Shared Baton Zone ⇄', def: 'Handoff zone where ≥2 operators are eligible to execute an operation.' },
        { term: 'simPredecessors', def: 'Simulation-only precedence overrides leaving measured routing intact.' },
      ],
      limits: [
        'PERT evaluates logical precedence only, not operator resource contention across parallel branches (inspect SWCT for operator conflicts).',
      ],
      tips: [
        'Switch to Simulation Mode before rewiring precedences to inspect `Measured → Sim` deltas and spawn `+ PDCA`.',
        'Verify there are zero precedence violations here before running RPW auto-balance in Yamazumi.',
      ],
    },
  },

  yamazumi: {
    anchor: 'mod-yamazumi',
    pillar: 2,
    fr: {
      title: 'Yamazumi & Équilibrage (Line Balance)',
      why: 'Le diagramme Yamazumi empile le contenu de travail (VA, NNVA, Muda, Machine, Hors-cycle) par opérateur ou par poste face au Takt Time pour détecter instantanément les goulots, la surcharge (Muri) et les déséquilibres (Mura) (Liker, 2004 ; Rother & Shook, 1999).',
      whyThisWay: 'En régime établi (2e pièce+), le travail manuel masqué se cascade dans l’ordre sur les fenêtres machine cochées (M1 puis M2 avant tout dépassement), et une opération machine peut tourner en parallèle d’une autre machine (`max(M1, M2)` en temps physique réel, sans doubler la capacité de masquage) (Ohno, 1988 ; Monden, 2011) : s’il reste du temps machine libre, il apparaît en **Attente machine** ; seul l’excédent manuel s’empile au-dessus. En métrique **LRT + Variation**, la variation issue des opérations masquées (au prorata du taux de masquage) est retirée de la pile du haut, regroupée en hachuré à l’intérieur de la fenêtre machine (en consommant d’abord l’attente machine), et seul son éventuel surplus déborde juste au-dessus du bloc Machine. L’auto-équilibrage utilise **Ranked Positional Weight (RPW)** (Helgeson & Birnie, 1961) en respectant les précédences PERT, les monuments fixes et les délégations **Water Spider** existantes.',
      dataFlow: 'Lit : Statistics, PERT, REBA, Variants & Kaizen moves/splits/parallel. Alimente : PDCA (actions d’équilibrage & ergo), Capacitaire (scénarios Shojinka 1→N) et Mini-VSM.',
      howToUse: [
        "Choisissez le regroupement (By Operator / By Station), le régime (« 1st cycle » sans masquage machine ou « 2nd+ steady » en régime établi) et la métrique (LRT, LRT + Variation, Mean, Max). Une barre ou bordure rouge signale un dépassement du Takt Time (souvent dû aux affectations par défaut non nettoyées).",
        "Sur les lignes à branches parallèles OU, basculez entre `Base pièce` (charge pondérée face au Takt ligne) et `Cycle branche` (temps local face au Takt en escalier). Les postes Bi-Face affichent des barres côte à côte par opérateur avec attente de synchronisation CPM : répartissez leurs opérations entre 2 opérateurs (via « ⇄ Répartir 2 op. » dans Studio Flux ou par glisser-déposer).",
        "Activez le mode Simulation en haut de l’écran (isolé de la baseline mesurée) pour glisser-déposer des opérations, éditer les réductions NVA/Muda dans le tableau Kaizen, dupliquer un poste en parallèle (`×N`, synchronisé avec Studio Flux) ou lancer Auto-Balance RPW / Shared Baton Zones.",
        "Cochez « REBA Ergonomics » pour colorer les barres selon le score postural (Hignett & McAtamney, 2000), utiliser les préréglages 1-clic ou le réglage fin 9 facteurs dans le tableau d’exposition ergonomique, et créer une carte `+ PDCA Ergo` si pic ≥ 8 ou moyenne pondérée ≥ 6.",
        "Affectez les tâches périodiques/logistiques au Water Spider, puis explorez les Scénarios Shojinka (1→N) en précisant le plancher « Min ops » avant de confirmer la génération automatique.",
      ],
      formulas: [
        'RPW(op) = dur(op) + Σ_{s ∈ descendants_PERT(op)} dur(s)',
        'Temps_effectif_poste_parallèle = dur / nb_postes_parallèles   (1..12)',
        'Attente_machine = max(0, Temps_machine - Σ temps_masqués)',
        'LBE (%) = (Σ charges_barres / (Nb_barres · Goulot)) × 100',
      ],
      workedExample: {
        title: 'Temps masqué en régime établi + poste parallèle ×2',
        steps: [
          'Poste S1 possède une presse Machine (20 s) et deux tâches manuelles masquées OpA (8 s) et OpB (7 s).',
          'En régime établi, OpA + OpB = 15 s s’exécutent pendant la presse de 20 s -> Attente machine = 20 - 15 = 5 s -> hauteur totale de S1 = 20 s (au lieu de 35 s !).',
          'Si un poste goulot manuel de 36 s (> Takt 25 s) est doublé (`×2`), sa charge effective par pièce devient 36 / 2 = 18 s (< Takt).',
        ],
      },
      glossary: [
        { term: 'LRT (Lowest Repeatable Time)', def: 'Meilleur temps opératoire répétable observé (sans aléas ni Mudas), servant de référence cible de stabilité.' },
        { term: 'Baton Zone (Zone de relais)', def: 'Zone frontière partagée entre deux opérateurs adjacents pour absorber la variabilité sans déséquilibrer la ligne.' },
        { term: 'RPW (Ranked Positional Weight)', def: 'Heuristique d’équilibrage priorisant les tâches ayant le plus grand poids aval dans le PERT.' },
        { term: 'Shojinka (1→N)', def: 'Scénarios de flexibilité d’effectif générés automatiquement pour adapter la ligne de 1 à N opérateurs selon la demande.' },
        { term: 'Water Spider', def: 'Opérateur support (hors-cycle) absorbant les tâches logistiques/approvisionnement pour libérer les opérateurs ligne.' },
      ],
      limits: [
        'Les postes parallèles `×N` supposent N machines/postes symétriques de cadence identique.',
        'Le masquage en régime établi modélise la 2e pièce+ (sans les micro-synchronisations internes au milieu d’un cycle automate).',
      ],
      tips: [
        'Cliquez sur n’importe quel segment coloré dans le graphique pour rejouer ses clips vidéo LRT en PiP.',
        'Cochez « REBA Ergonomics » pour colorer les barres selon le risque postural et cibler les postes pénibles.',
      ],
    },
    en: {
      title: 'Yamazumi & Line Balance',
      why: 'A Yamazumi chart stacks work content (VA, NNVA, Muda, Machine, Off-cycle) by operator or station against Takt Time to expose bottlenecks, overburden (Muri), and unevenness (Mura) at a glance (Liker, 2004; Rother & Shook, 1999).',
      whyThisWay: 'In steady state (2nd piece onwards), masked manual tasks cascade in order across selected machine windows (M1 then M2 before overflowing), and a machine operation can run in parallel inside another machine (`max(M1, M2)` physical clock, without doubling manual masking capacity) (Ohno, 1988; Monden, 2011): remaining machine time displays as machine wait, and only manual excess stacks above. In **LRT + Variation** mode, variation from masked operations (proportional to masking ratio) is removed from the top-of-bar stack, grouped inside the machine window (absorbing idle machine wait first), and any surplus overflows as a hatched variation block right above that machine block. Auto-balancing uses **Ranked Positional Weight (RPW)** (Helgeson & Birnie, 1961) honoring PERT precedences, fixed monuments, and existing **Water Spider** delegations.',
      dataFlow: 'Reads: Statistics, PERT, REBA, Variants & Kaizen moves/splits/parallel. Feeds: PDCA (balancing & ergo cards), Capacity (1→N Shojinka scenarios), and Mini-VSM.',
      howToUse: [
        "Select grouping (By Operator / By Station), cycle regime (\"1st cycle\" cold-start without masking vs \"2nd+ steady\" with active masking), and metric (LRT, LRT + Variation, Mean, Max). A red bar or red border flags a Takt Time overrun (often caused by unassigned default stations/operators).",
        "On OR-parallel lines, switch between piece-weighted load vs line Takt and local branch cycle vs stepped Takt. Multi-manned Bi-Face stations render side-by-side operator bars with CPM sync wait: distribute their operations across 2 operators (via \"⇄ Split 2 ops\" in Flow Studio or drag-and-drop).",
        "Enable Simulation mode in the header (strictly isolated from measured baseline) to drag-and-drop operations, edit NVA/Muda reductions in the Kaizen table, duplicate a parallel station (`×N`, synchronized with Flow Studio), or run RPW Auto-Balance / Shared Baton Zones.",
        "Check \"REBA Ergonomics\" to color bars by posture risk (Hignett & McAtamney, 2000), apply 1-click presets or 9-factor fine-tuning in the Ergonomic Exposure table, and launch `+ PDCA Ergo` whenever peak REBA ≥ 8 or time-weighted REBA ≥ 6.",
        "Route periodic/logistics tasks to a Water Spider, then generate Shojinka (1→N) staffing scenarios after setting the \"Min ops\" floor and confirming.",
      ],
      formulas: [
        'RPW(op) = dur(op) + Σ_{s ∈ PERT_descendants(op)} dur(s)',
        'Parallel_station_time = dur / parallel_stations   (1..12)',
        'Machine_wait = max(0, Machine_time - Σ masked_manual_times)',
        'LBE (%) = (Σ bar_loads / (N_bars · Bottleneck)) × 100',
      ],
      workedExample: {
        title: 'Steady-state machine masking + ×2 parallel station',
        steps: [
          'Station S1 has a 20 s Machine press and two masked manual tasks OpA (8 s) and OpB (7 s).',
          'In steady state, 8 + 7 = 15 s run inside the 20 s press -> Machine Wait = 20 - 15 = 5 s -> total S1 height = 20 s (instead of 35 s!).',
          'Doubling a 36 s manual bottleneck (`×2` against 25 s Takt) halves its effective cycle time to 36 / 2 = 18 s (< Takt).',
        ],
      },
      glossary: [
        { term: 'LRT (Lowest Repeatable Time)', def: 'Best repeatable observed operating time (free of disruptions/Mudas), used as the target stability reference.' },
        { term: 'Baton Zone', def: 'Shared handoff zone between adjacent operators to absorb cycle variation without stalling the line.' },
        { term: 'RPW (Ranked Positional Weight)', def: 'Line-balancing heuristic prioritizing tasks with highest cumulative downstream PERT duration.' },
        { term: 'Shojinka (1→N)', def: 'Flexible staffing scenarios generated from 1 to N operators to flex capacity with demand.' },
        { term: 'Water Spider', def: 'Support operator absorbing off-cycle kitting/handling tasks to keep line operators on value-added flow.' },
      ],
      limits: [
        'Parallel `×N` stations assume N identical symmetric workstations.',
        'Steady-state masking models 2nd piece+ flow without mid-cycle sub-synchronization stops.',
      ],
      tips: [
        'Click any stacked operation segment in the chart to open its real LRT video takes in `#pip-modal`.',
        'Toggle "REBA Ergonomics" to recolor Yamazumi bars by ergonomic risk and spawn `+ PDCA Ergo`.',
      ],
    },
  },

  smed: {
    anchor: 'mod-smed',
    pillar: 2,
    fr: {
      title: 'Analyse SMED (Single-Minute Exchange of Die)',
      why: 'Réduire les temps de changement de série permet de produire des lots plus petits (baisse des stocks et du Lead Time) tout en libérant des heures machines utiles (Shingo, A Revolution in Manufacturing: The SMED System, 1985).',
      whyThisWay: 'TickTakt unifie les tâches SMED mesurées en Vidéo/Live (`Measured (n=…)`) et les estimations. Chaque étape est classée **IED** (Interne : machine arrêtée) vs **OED** (Externe : préparable machine en marche) et affectée à des équipiers parallèles (**Pit-Crew 1..4**), puis le gain réel d’arrêt machine alimente `3. PDCA` et le lot économique **EPEI**.',
      dataFlow: 'Lit : Opérations SMED & prises Vidéo/Live. Alimente : PDCA (`smedEffect` et ROI financier sur heures gagnées) et Capacitaire.',
      howToUse: [
        "Vérifiez que vos étapes de changement de série sont mesurées (via Focus = SMED en Vidéo ou Live) et classées en IED (Interne, machine arrêtée) vs OED (Externe, machine en marche).",
        "Appliquez les leviers SMED 4 étapes en simulation : convertissez les tâches IED préparables en OED (Stage 2) et réduisez la durée des tâches internes restantes (Stage 3 : bridage rapide).",
        "Testez le parallélisme Pit-Crew (1..K opérateurs) pour exécuter plusieurs tâches internes simultanément et réduire l’arrêt machine.",
        "Ajustez le seuil EPEI (changements/semaine ou taille de lot cible), puis cliquez sur « Create PDCA » pour envoyer les heures machine gagnées vers le Hub ROI.",
      ],
      formulas: [
        'SMED_after = max_{crew ∈ 1..4} Σ_{op ∈ IED_crew} dur_after(op)',
        'Gain_arrêt = SMED_before - SMED_after',
        'EPEI (jours) = (N_réf × SMED_after_h) / heures_disponibles_jour',
      ],
      workedExample: {
        title: 'Externalisation IED→OED + Pit-Crew à 2 équipiers',
        steps: [
          'État initial (100 % IED séquentiel) : Préparer outils (4 min) + Démontage (6 min) + Montage (8 min) + Réglage (6 min) = 24 min d’arrêt.',
          'Étape 1 (IED→OED) : « Préparer outils » (4 min) passe en externe -> reste 20 min d’arrêt.',
          'Étape 2 (Pit-Crew ×2) : Équipier 1 fait Démontage+Réglage (12 min), Équipier 2 fait Montage en parallèle (8 min) -> arrêt = max(12, 8) = 12 min (-50 %).',
        ],
      },
      glossary: [
        { term: 'IED (Internal Exchange)', def: 'Tâche nécessitant impérativement l’arrêt de la machine.' },
        { term: 'OED (External Exchange)', def: 'Tâche préparée ou rangée pendant que la machine produit (0 s d’arrêt).' },
        { term: 'EPEI (Every Part Every Interval)', def: 'Intervalle minimal de répétition de toutes les références produit selon le temps de changement disponible.' },
      ],
      limits: [
        'L’outil convertit linéairement le temps d’arrêt gagné en capacité disponible ou réduction de lot, sans modéliser les coûts de stockage supplémentaires.',
      ],
      tips: [
        'Chronométrez vos changements de série directement sous `1. Mesure` avec le Focus `SMED` pour inspecter chaque geste en vidéo.',
        'Repère chiffré : externaliser les préparations IED→OED et passer en Pit-Crew permet couramment de réduire un changement de série de 540,0 s à 283,5 s (-48 %), alimentant directement le ROI PDCA.',
        'Cliquez sur « + PDCA » pour consolider automatiquement les heures économisées dans le Hub ROI `3. PDCA`.',
      ],
    },
    en: {
      title: 'SMED Changeover Analysis',
      why: 'Cutting machine changeover time shrinks minimum batch sizes (slashing WIP and Lead Time) while unlocking productive machine capacity (Shingo, A Revolution in Manufacturing: The SMED System, 1985).',
      whyThisWay: 'TickTakt unifies Video/Live measured SMED steps (`Measured (n=…)`) with estimates. Steps are classified **IED** (Internal: machine stopped) vs **OED** (External: while running) and assigned to parallel **Pit-Crew 1..4** lanes; actual downtime reduction feeds `3. PDCA` and **EPEI** batching.',
      dataFlow: 'Reads: SMED operations & Video/Live observations. Feeds: PDCA (`smedEffect` & financial ROI) and Capacity.',
      howToUse: [
        "Ensure changeover steps are timed (via Focus = SMED in Video or Live) and classified as IED (Internal, machine stopped) vs. OED (External, machine running).",
        "Apply 4-Stage SMED levers in simulation: convert preparable IED tasks into OED (Stage 2) and streamline remaining internal steps (Stage 3: quick-release fixtures).",
        "Test Pit-Crew parallelism (1..K operators) to run simultaneous internal tasks and see the resulting machine downtime reduction.",
        "Tune the EPEI target (changeovers/week or lot size) and click \"Create PDCA\" to feed recovered machine hours directly into the ROI Hub.",
      ],
      formulas: [
        'SMED_after = max_{crew ∈ 1..4} Σ_{op ∈ IED_crew} dur_after(op)',
        'Downtime_saved = SMED_before - SMED_after',
        'EPEI (days) = (N_SKUs × SMED_after_h) / available_hours_per_day',
      ],
      workedExample: {
        title: 'IED→OED externalization + 2-person Pit-Crew',
        steps: [
          'Initial (sequential IED): Fetch tools (4 min) + Unload (6 min) + Load (8 min) + Adjust (6 min) = 24 min downtime.',
          'Step 1 (IED→OED): "Fetch tools" (4 min) moves to External -> 20 min downtime left.',
          'Step 2 (Pit-Crew ×2): Crew 1 runs Unload+Adjust (12 min), Crew 2 runs Load in parallel (8 min) -> downtime = max(12, 8) = 12 min (-50%).',
        ],
      },
      glossary: [
        { term: 'IED (Internal Exchange)', def: 'Changeover task that can only be performed while the machine is stopped.' },
        { term: 'OED (External Exchange)', def: 'Task prepared or completed while the machine is running (0 downtime).' },
        { term: 'EPEI (Every Part Every Interval)', def: 'Minimum interval to run every SKU given available changeover capacity.' },
      ],
      limits: [
        'Downtime savings convert linearly into production hours or smaller EPEI lots without modeling warehouse holding costs.',
      ],
      tips: [
        'Time real changeovers under `1. Measure` with Focus = `SMED` so every step has clickable video evidence.',
        'Benchmark: externalizing prep steps (IED→OED) plus Pit-Crew parallelism typically cuts changeovers from 540.0 s to 283.5 s (-48%), feeding directly into PDCA ROI.',
        'Trigger `+ PDCA` to roll up SMED annual savings into the `3. PDCA` ROI hub.',
      ],
    },
  },

  spaghetti: {
    anchor: 'mod-spaghetti',
    pillar: 2,
    fr: {
      title: 'Diagramme Spaghetti & Flux',
      why: 'Visualiser les flux physiques cumulés met immédiatement en évidence les croisements, retours en arrière et déplacements répétitifs (Muda de Transport et Mouvement) qui passent inaperçus sur un tableau de temps (Ohno, 1988 ; Rother & Shook, 1999).',
      whyThisWay: 'Les trajets sont calculés automatiquement depuis les séquences d’opérations et les fréquences hors-cycle sur la géométrie réelle du **Plan d’atelier** grâce au plus court chemin **A\* octile** (Hart, Nilsson & Raphael, 1968). En mode Simulation, vous pouvez déplacer ou redimensionner les blocs (`kaizen.layoutBlocks`) face au fantôme mesuré et tester des réductions de couloirs via `+ PDCA`.',
      dataFlow: 'Lit : Plan d’atelier (blocs & obstacles), Opérations (séquence & fréquence) et Sim Layout / PDCA. Alimente : PDCA (`walking`) et SWS (carte du poste).',
      howToUse: [
        "Assurez-vous que tous les postes et emplacements utilisés par les opérations sont placés sur le Plan d’atelier avec des points d’accès et obstacles exacts.",
        "Consultez la distance totale (m ou ft), les secondes de marche par cycle et le tableau des Corridors les plus chargés.",
        "Activez le mode Sim pour déplacer ou redimensionner les blocs directement sur la carte et observer en temps réel le recalcul des trajets A*.",
        "Synchronisez les transferts issus de Yamazumi ou du Water Spider, puis cliquez sur « Create PDCA » sur un corridor critique pour chiffrer les secondes de marche économisées.",
      ],
      formulas: [
        'f(n) = g(n) + h(n)   où  h(n) = |Δx| + (√2 - 1)·min(|Δx|, |Δy|)  [A* octile admissible]',
        'd_total/pièce = Σ_{couloirs} freq_par_pièce × d_A*(couloir)',
        't_marche/pièce (s) = Distance totale/pièce / Vitesse de marche (1,2 m/s par défaut)',
      ],
      workedExample: {
        title: 'Impact d’un rapprochement de rack en Simulation',
        steps: [
          'Un opérateur parcourt un couloir S1 ↔ Rack A de 8,4 m une fois toutes les 2 pièces -> 8,4 × 0,5 = 4,2 m/pièce (soit 3,5 s à 1,2 m/s).',
          'En Simulation, rapprocher Rack A à 2,4 m de S1 réduit le couloir à 2,4 × 0,5 = 1,2 m/pièce (1,0 s).',
          'Sur 100 000 pièces/an, ce simple rapprochement économise 300 km de marche et 69,4 h/an.',
        ],
      },
      glossary: [
        { term: 'Heuristique octile A*', def: 'Algorithme de plus court chemin autorisant les déplacements orthogonaux (coût 1) et diagonaux (coût √2) sans couper les coins d’obstacles.' },
        { term: 'Aggregated vs Classic', def: 'Aggregated regroupe les trajets identiques en couloirs pondérés ; Classic trace chaque fil individuellement.' },
      ],
      limits: [
        'Si un bloc est complètement encerclé par des obstacles, l’algorithme bascule en ligne droite avec un avertissement visible.',
      ],
      tips: [
        'Comparez « A* » vs « Straight line » pour mesurer le coût réel des obstacles dans votre atelier.',
        'Activez le mode Simulation pour déplacer les racks à la souris et créer un `+ PDCA` sur le couloir réduit.',
      ],
    },
    en: {
      title: 'Spaghetti Diagram & Flow',
      why: 'Visualizing cumulative physical travel immediately exposes backtracking, crossings, and repetitive walking (Transport & Motion Muda) that remain hidden in tabular time studies (Ohno, 1988; Rother & Shook, 1999).',
      whyThisWay: 'Trips are derived automatically from operation sequences and off-cycle frequencies on the **Shopfloor Layout** using **octile A\*** shortest-path routing around obstacles (Hart, Nilsson & Raphael, 1968). In Simulation Mode, you can drag/resize blocks (`kaizen.layoutBlocks`) against faint measured ghosts and push corridor savings to `+ PDCA`.',
      dataFlow: 'Reads: Shopfloor Layout (blocks & obstacles), Operations (sequence & frequency), and Sim Layout / PDCA. Feeds: PDCA (`walking`) and SWS.',
      howToUse: [
        "Verify that every station and location referenced by operations is placed on the Shopfloor Layout with accurate access sides and obstacles.",
        "Review total walking distance (m or ft), walking seconds per cycle, and the Top Congested Corridors table.",
        "Toggle Sim mode to drag or resize blocks directly on the map and watch A* walking paths recalculate live.",
        "Sync operator moves from Yamazumi or Water Spider, then click \"Create PDCA\" on a heavy corridor to quantify walking seconds saved.",
      ],
      formulas: [
        'f(n) = g(n) + h(n)   where  h(n) = |Δx| + (√2 - 1)·min(|Δx|, |Δy|)  [admissible octile A*]',
        'd_total/piece = Σ_{corridors} freq_per_piece × d_A*(corridor)',
        't_walk/piece (s) = Total distance/piece / Walking speed (1.2 m/s default)',
      ],
      workedExample: {
        title: 'Simulating moving a kitting rack closer',
        steps: [
          'An operator walks corridor S1 ↔ Rack A (8.4 m) once every 2 pieces -> 8.4 × 0.5 = 4.2 m/piece (3.5 s at 1.2 m/s).',
          'In Simulation, dragging Rack A to 2.4 m cuts the corridor to 2.4 × 0.5 = 1.2 m/piece (1.0 s).',
          'At 100,000 parts/year, that single relayout saves 300 km of walking and 69.4 h/year.',
        ],
      },
      glossary: [
        { term: 'Octile A*', def: 'Shortest-path search on an 8-direction grid (cost 1 orthogonal, √2 diagonal) with corner-cutting prevented around obstacles.' },
        { term: 'Aggregated vs Classic', def: 'Aggregated merges repeated trips into weighted corridors; Classic draws individual paths.' },
      ],
      limits: [
        'If a block is completely walled off by obstacles, routing falls back to straight-line distance with a warning indicator.',
      ],
      tips: [
        'Compare "A*" vs "Straight line" to quantify the walking penalty imposed by physical obstacles.',
        'Switch to Simulation Mode to drag blocks and spawn a `+ PDCA` card on any reduced corridor.',
      ],
    },
  },

  vsm: {
    anchor: 'mod-vsm',
    pillar: 2,
    fr: {
      title: 'Mini-VSM & En-cours (Loi de Little)',
      why: 'La Value Stream Mapping (Rother & Shook, Learning to See, 1999) révèle que 80 à 95 % du délai client (Lead Time) ne vient pas des temps de transformation, mais des stocks tampons (WIP) entre les postes.',
      whyThisWay: 'Les opérations continues par couple `(Station, Opérateur)` forment des boîtes processus découpées uniquement aux buffers actifs. Lorsque le PERT définit des branches parallèles qui convergent vers un assemblage, TickTakt contracte le PERT sur les boîtes (méthode VSM multi-flux de Braglia et al., 2006) : les branches s’affichent en couloirs convergents et le Lead Time / PCE est calculé sur le **chemin critique** (`max` des branches) via la **Loi de Little** (Little, 1961), pour que le PCE reste strictement `≤ 100 %`.',
      dataFlow: 'Lit : Statistics/Kaizen (boîtes), PERT (branches convergentes), Buffers (`resolveEffectiveBuffers`) et Takt/Bottleneck. Alimente : PDCA (`vsmEffect`), PERT (découplage) et SWCT (attente).',
      howToUse: [
        "Inspectez le flux généré automatiquement depuis vos opérations chronométrées et le graphe PERT (les branches parallèles convergentes s’affichent automatiquement, avec badges `⑂ OU (÷)`, `⑂ ET (+ Kitting)` et `🔄 CONWIP`).",
        "Cliquez entre deux boîtes pour insérer ou éditer un Buffer WIP (nombre de pièces en attente) : le Lead Time (Loi de Little pondérée par la part de flux `α_b`) et le PCE (%) se mettent à jour instantanément.",
        "Repérez les tampons en dépassement (bordure rouge) et vérifiez quel buffer découple les postes dans le PERT.",
        "Activez Sim pour réduire les WIP ou fusionner des étapes, puis cliquez sur « Create PDCA » (vsmEffect) pour valoriser la réduction de Lead Time.",
        "Cochez `DES & CONWIP` (`#chk-vsm-des`) pour afficher les jauges dynamiques (`% Blocage`, `% Famine`, `% Kitting`) et la courbe débit **CONWIP $\\text{TH}(W)$** face au WIP critique `W₀` (Spearman et al., 1990).",
      ],
      formulas: [
        'waitSec_j = max( WIP_eff_j × (P / α_b), (B_transfer − 1) × (P / α_b) )   (Loi de Little pondérée + formation de lot : Hopp & Spearman, 2008)',
        'LeadTime = max_{chemin π} ( Σ_{b ∈ π} b.total + Σ_{j ∈ π} waitSec_j )   (inclut masquage multi-machines, Bi-Face CPM, ×N T0 et retouche 1/(1−r))',
        'PCE (%) = min(100, (VA_chemin_critique / LeadTime) × 100)',
        'DES Lite 15/15 : blocs topologiques séquentiels (OU / Jumelles // / ET Kitting / ET Désassemblage and_split à conservation stricte des packs), batching four B jetons et boucle retouche déficitaire r (Little Δ < 3 %)',
      ],
      workedExample: {
        title: 'Convergence de 2 lignes (S1 principale + S3 sous-ensemble → S2 assemblage)',
        steps: [
          'Branche 1 (S1 = 15 s, 0 stock) et Branche 2 (S3 = 10 s + buffer WIP = 4 pièces à Takt 10 s => attente 40 s, total branche = 50 s) convergent vers S2 (20 s).',
          'Chemin critique = Branche 2 -> S2 : Lead Time = max(15, 50) + 20 = 70 s (et non 15 + 50 + 20 = 85 s !).',
          'Travail cumulé total = 45 s, VA critique = 30 s -> PCE = 30 / 70 = 42,9 %. Réduire le buffer S3→S2 à 1 pièce (One-Piece Flow) abaisse le Lead Time à 40 s.',
        ],
      },
      glossary: [
        { term: 'Loi de Little', def: 'Le temps de séjour moyen dans un stock vaut l’en-cours moyen divisé par le débit de sortie (WIP × Pace).' },
        { term: 'PCE (Process Cycle Efficiency)', def: 'Part du temps à valeur ajoutée réelle sur le Lead Time total du chemin critique.' },
        { term: 'Sim Buffer', def: 'Buffer virtuel ajouté, modifié ou supprimé uniquement en Simulation sans altérer la base mesurée.' },
      ],
      limits: [
        'Les boîtes parallèles sont basées sur les dépendances PERT contractées au niveau station ; si aucun prédécesseur PERT n’est saisi, le flux suit `sequenceOrder`.',
      ],
      tips: [
        'En Simulation, cliquez sur le bouton `+` entre deux boîtes pour insérer un Sim Buffer et voir l’effet immédiat sur le Lead Time.',
        'Utilisez « WIP ÷ 2 » et « One-Piece Flow » pour chiffrer le potentiel de réduction des stocks avant de lancer un `+ PDCA`.',
      ],
    },
    en: {
      title: 'Mini-VSM & WIP (Little’s Law)',
      why: 'Value Stream Mapping (Rother & Shook, Learning to See, 1999) exposes that 80–95% of customer Lead Time comes not from processing work, but from inventory queues (WIP) waiting between stations.',
      whyThisWay: 'Consecutive `(Station, Operator)` operations form continuous-flow boxes cut only at active buffers. When PERT defines feeder branches merging into an assembly station, TickTakt contracts PERT onto VSM boxes (complex multi-flow VSM approach, Braglia et al., 2006): branches render in swimlanes and Lead Time / PCE follow the **critical path** (`max` across branches) via **Little’s Law** (Little, 1961), keeping `PCE ≤ 100%`.',
      dataFlow: 'Reads: Statistics/Kaizen (boxes), PERT (converging branches), Buffers (`resolveEffectiveBuffers`), and Takt/Bottleneck. Feeds: PDCA (`vsmEffect`), PERT (decoupling), and SWCT.',
      howToUse: [
        "Inspect the auto-generated value stream from your timed operations and PERT graph (converging parallel branches render automatically with `⑂ OU (÷)`, `⑂ ET (+ Kitting)`, and `🔄 CONWIP` badges).",
        "Click between process boxes to add or edit a WIP Buffer (piece count): Lead Time (branch-weighted Little’s Law via `α_b`) and PCE (%) update immediately.",
        "Spot overflowing buffers (red border) and check which buffers decouple stations in PERT.",
        "Toggle Sim to trim WIP or merge steps, then click \"Create PDCA\" (vsmEffect) to capture Lead Time and working-capital gains.",
        "Check `DES & CONWIP` (`#chk-vsm-des`) to inspect dynamic buffer gauges (`% Blocking`, `% Starvation`, `% Kitting`) and the **CONWIP $\\text{TH}(W)$** curve against critical WIP `W₀` (Spearman et al., 1990).",
      ],
      formulas: [
        'waitSec_j = max( WIP_eff_j × (P / α_b), (B_transfer − 1) × (P / α_b) )   (Branch-weighted Little’s Law + batch formation floor: Hopp & Spearman, 2008)',
        'LeadTime = max_{path π} ( Σ_{b ∈ π} b.total + Σ_{j ∈ π} waitSec_j )   (incorporating multi-machine masking, Bi-Face CPM, T0 ×N, and 1/(1−r) rework)',
        'PCE (%) = min(100, (VA_critical_path / LeadTime) × 100)',
        'DES Lite 15/15: sequential topological blocks (OR / Twin // / AND Kitting / DLBP and_split with strict pack conservation), real batching B tokens, and deterministic deficit rework loop r (Little Δ < 3%)',
      ],
      workedExample: {
        title: 'Two converging streams (Main S1 + Sub-Assy S3 → Merge S2)',
        steps: [
          'Branch 1 (S1 = 15 s, 0 WIP) and Branch 2 (S3 = 10 s + 4-pc WIP at 10 s Takt => 40 s wait, branch = 50 s) merge at S2 (20 s).',
          'Critical path = Branch 2 -> S2: Lead Time = max(15, 50) + 20 = 70 s (not 15 + 50 + 20 = 85 s!).',
          'Total cumulative work = 45 s, Critical VA = 30 s -> PCE = 30 / 70 = 42.9%. Cutting S3→S2 WIP to 1 pc drops Lead Time to 40 s.',
        ],
      },
      glossary: [
        { term: 'Little’s Law', def: 'Average queue wait time equals average WIP divided by throughput rate (WIP × Pace).' },
        { term: 'PCE (Process Cycle Efficiency)', def: 'Percentage of critical-path Lead Time spent on genuine Value-Added work.' },
        { term: 'Sim Buffer', def: 'Simulation-only buffer added, edited, or removed without altering measured `project.buffers`.' },
      ],
      limits: [
        'Branching relies on contracted PERT precedences; when no PERT predecessors are defined, flow follows linear `sequenceOrder`.',
      ],
      tips: [
        'In Simulation Mode, click the inter-box `+` button to insert a Sim Buffer without touching measured data.',
        'Test "WIP ÷ 2" and "One-Piece Flow" to quantify inventory reduction before creating `+ PDCA` cards.',
      ],
    },
  },

  capacity: {
    anchor: 'mod-capacity',
    pillar: 2,
    fr: {
      title: 'Takt & Capacité Multi-Shifts',
      why: 'Une ligne bien équilibrée à 95 % de LBE peut tout de même manquer la demande client si son temps net d’ouverture, son TRS/OEE ou son régime de shifts (`1×8` à `5×8`) ne couvrent pas le volume hebdomadaire (Liker, 2004 ; Rother & Shook, 1999).',
      whyThisWay: 'Le module relie directement le temps d’ouverture net (`gross - breaks`), le TRS/OEE et le goulot issu de Yamazumi (ou des scénarios Shojinka modulés shift par shift via `computeShiftModulatedCapacity`) pour tester sans risque le passage de `1×8` à `2×8` ou `3×8` et vérifier le taux d’utilisation.',
      dataFlow: 'Lit : Paramètres Takt/OEE, Goulot Yamazumi & Scénarios Shojinka. Alimente : PDCA (actions capacitaires), Mini-VSM (`Pace = takt`) et Synthèse Exécutive.',
      howToUse: [
        "Saisissez la Demande client (pièces/jour ou semaine), le Temps d’ouverture net par équipe et l’OEE / TRS (%) cible pour calculer le Takt Time réel.",
        "Comparez le Goulot effectif universel (qui intègre postes parallèles `×N`, Bi-Face, branches OU/ET, retouche et plafond CONWIP — Spearman et al., 1990) au Takt et au Temps de cycle cible (ex. 90–95 % du Takt pour absorber les aléas).",
        "Explorez la matrice des régimes 1×8 à 5×8 et associez un Scénario Shojinka à chaque poste pour évaluer la capacité hebdomadaire et la saturation.",
        "En mode Sim, testez un Sim Takt personnalisé ou activez des cartes PDCA capacitaires pour valider la montée en cadence.",
      ],
      formulas: [
        'netShiftSec = 60 × max(0, shiftGrossMin - plannedBreaksMin)',
        'Takt (s) = netShiftSec / (demandPerWeek / shiftsPerWeek)',
        'weeklyNet = Σ_{k=1..S} (netShiftSec / Bottleneck_k) × (OEE / 100)',
        'Utilisation (%) = (demandPerWeek / weeklyNet) × 100',
      ],
      workedExample: {
        title: 'Ligne 2×8 à 85 % d’OEE avec modulation Shojinka par shift',
        steps: [
          'Shift de 450 min net = 27 000 s. Demande = 8 000 pcs/semaine en 10 shifts (2×8 sur 5 j) -> Takt = 27 000 / 800 = 33,75 s.',
          'Avec goulot 30 s et OEE 85 % : capacité/shift = (27 000 / 30) × 0,85 = 765 pcs -> 7 650 pcs/semaine (< 8 000 : déficit !).',
          'Passer le goulot à 27 s en Simulation ou ajouter un 11e shift porte la capacité à 8 500 pcs/semaine (Utilisation = 94,1 %).',
        ],
      },
      glossary: [
        { term: 'Takt Time', def: 'Rythme de la demande client : temps disponible par pièce demandée (ce n’est pas un temps mesuré).' },
        { term: 'OEE / TRS', def: 'Taux de Rendement Synthétique (Disponibilité × Performance × Qualité) réduisant la capacité nette théorique.' },
        { term: 'Shift-Modulated', def: 'Permet d’assigner un scénario d’effectif Shojinka différent à chaque équipe (ex. Matin 4 op., Nuit 2 op.).' },
      ],
      limits: [
        'Les pertes de changement de série hors OEE doivent être vérifiées dans le module SMED si elles ne sont pas déjà intégrées dans l’OEE saisi.',
      ],
      tips: [
        'Utilisez la modulation par shift pour dimensionner une équipe réduite sur le shift de nuit sans sous-équilibrer le shift de jour.',
      ],
    },
    en: {
      title: 'Takt & Multi-Shift Capacity',
      why: 'Even a balanced 95% LBE line will miss customer demand if net available shift time, OEE, or shift schedule (`1×8` to `5×8`) cannot absorb weekly volume (Liker, 2004; Rother & Shook, 1999).',
      whyThisWay: 'This module links net shift time (`gross - breaks`), OEE, and the Yamazumi bottleneck (or per-shift Shojinka scenarios via `computeShiftModulatedCapacity`) to test `1×8` through `5×8` regimes and utilization thresholds.',
      dataFlow: 'Reads: Takt/OEE settings, Yamazumi Bottleneck & Shojinka scenarios. Feeds: PDCA (capacity actions), Mini-VSM (`Pace = takt`), and Executive Overview.',
      howToUse: [
        "Enter Customer Demand (units/day or week), Net Available Time per shift, and target OEE (%) to compute true Takt Time.",
        "Compare the universal effective Bottleneck (incorporating `×N` parallel stations, Bi-Face, OR/AND branches, rework, and CONWIP ceiling — Spearman et al., 1990) against both Takt and Target Cycle Time (e.g., 90–95% of Takt as a safety buffer).",
        "Inspect the 1×8 to 5×8 Shift Matrix and assign a Shojinka Staffing Scenario per shift to evaluate weekly capacity and utilization.",
        "In Sim mode, test a custom Sim Takt or enable capacity PDCA cards to validate volume ramp-up readiness.",
      ],
      formulas: [
        'netShiftSec = 60 × max(0, shiftGrossMin - plannedBreaksMin)',
        'Takt (s) = netShiftSec / (demandPerWeek / shiftsPerWeek)',
        'weeklyNet = Σ_{k=1..S} (netShiftSec / Bottleneck_k) × (OEE / 100)',
        'Utilization (%) = (demandPerWeek / weeklyNet) × 100',
      ],
      workedExample: {
        title: '2×8 shift line at 85% OEE with Shojinka modulation',
        steps: [
          'Net shift = 450 min = 27,000 s. Demand = 8,000 pcs/week over 10 shifts (2×8 × 5 d) -> Takt = 27,000 / 800 = 33.75 s.',
          'At 30 s bottleneck & 85% OEE: output/shift = (27,000 / 30) × 0.85 = 765 pcs -> 7,650 pcs/week (< 8,000: deficit!).',
          'Cutting bottleneck to 27 s in Simulation raises weekly output to 8,500 pcs/week (Utilization = 94.1%).',
        ],
      },
      glossary: [
        { term: 'Takt Time', def: 'Customer demand pace: net available production time divided by customer demand.' },
        { term: 'OEE', def: 'Overall Equipment Effectiveness (Availability × Performance × Quality) scaling theoretical output.' },
        { term: 'Shift-Modulated', def: 'Assigns distinct Shojinka staffing scenarios across daily shifts (e.g., Day 4 ops, Night 2 ops).' },
      ],
      limits: [
        'Changeover losses not already accounted for inside `OEE%` should be validated separately in the SMED view.',
      ],
      tips: [
        'Use per-shift scenario modulation to right-size reduced night shifts without compromising day-shift flow.',
      ],
    },
  },

  pdca: {
    anchor: 'mod-pdca',
    pillar: 3,
    fr: {
      title: 'PDCA & Hub ROI Kaizen Consolidé',
      why: 'Multiplier les chantiers Kaizen sans gouvernance financière centrale conduit au double comptage des gains (additionner un gain Muda + un gain d’équilibrage + un gain SMED sur le même goulot) et fausse les décisions d’investissement CapEx (Liker, 2004 ; Rother & Shook, 1999).',
      whyThisWay: 'TickTakt utilise un registre maître unique (`evaluatePdcaPortfolio`) qui réévalue dynamiquement la ligne complète pour le portefeuille actif, garantissant **zéro double comptage** : les économies annuelles dépendent du gain réel de temps goulot / heures main-d’œuvre / heures SMED, tandis que l’effet marginal d’une carte est mesuré par différence avec/sans cette carte.',
      dataFlow: 'Reçoit les actions de : Mudas (`muda_note`), Yamazumi, PERT, SMED (`smedEffect`), Spaghetti (`walking`), Mini-VSM (`vsmEffect`), Ergonomie, Capacité et **Import Yokoten** (depuis une ligne sœur). Alimente : Synthèse Exécutive, Compare T0/T1 & Multi-lignes, et Export Excel.',
      howToUse: [
        "Retrouvez ici toutes les actions Kaizen créées depuis Mudas, Yamazumi, SMED, Spaghetti, VSM, PERT, Ergonomie et Capacité, ajoutez une carte manuelle (+ New PDCA) ou importez des actions d'une ligne sœur via « Import PDCA (Yokoten)… » (déploiement horizontal Toyota / Yokoten, Liker, 2004).",
        "Renseignez pour chaque carte le CAPEX, le statut P / D / C / A, le responsable et l’échéance (sur une action Yokoten, cochez « Shared CapEx (1×) » si l'investissement est mutualisé entre lignes).",
        "Cochez « Include in Sim » sur les actions candidates et activez Sim en haut à droite pour voir l’impact consolidé sur le Goulot, les heures économisées/an, le ROI (%) et le Payback (mois).",
        "Passez les actions déployées au statut A (Act / Standardized) et exportez le portefeuille vers Excel (.xlsx).",
      ],
      formulas: [
        'Gain_portefeuille = KPI(baseline) - KPI(Simulation avec toutes cartes Sim☑ actives)',
        'Effet_marginal(carte c) = KPI(Sim sans c) - KPI(Sim avec c)',
        'Payback (mois) = (CapEx_total / Économies_annuelles) × 12',
      ],
      workedExample: {
        title: 'Pourquoi 2 gains de 10 s ne font pas forcément 20 s de capacité',
        steps: [
          'Carte 1 réduit Op1 (sur Poste 1 goulot, 35 s → 25 s) et Carte 2 réduit Op2 (sur Poste 2, 28 s → 18 s).',
          'Évaluées séparément, elles semblent sauver du goulot ; ensemble, une fois Poste 1 passé à 25 s, le gain réel de cadence ligne est borné par le nouveau goulot (25 s), pas par la somme des deux.',
          'Le Hub PDCA recalcule le Yamazumi & SMED consolidés pour afficher le ROI annuel exact et le Payback CapEx sans surestimation.',
        ],
      },
      glossary: [
        { term: 'Sim ☑', def: 'Active ou désactive virtuellement la carte dans le portefeuille simulé sans modifier la base mesurée.' },
        { term: 'Effet marginal', def: 'Contribution réelle d’une carte isolée au sein du portefeuille actif.' },
        { term: 'Payback (mois)', def: 'Nombre de mois nécessaires pour amortir le CapEx total par les économies annuelles.' },
      ],
      limits: [
        'Les économies financières supposent que les heures gagnées (main-d’œuvre ou machine) sont effectivement réallouables ou vendables.',
      ],
      tips: [
        'Cochez/décochez `Sim ☑` pour trier les chantiers par Payback et prioriser les actions à CapEx nul.',
        'Fusionnez les cartes redondantes avec le bouton « Merge » et cliquez sur `↗ Open module` pour revenir à la source.',
      ],
    },
    en: {
      title: 'PDCA & Consolidated Kaizen ROI Hub',
      why: 'Running isolated Kaizen sheets often leads to double-counting savings (adding a Muda saving + balancing gain + SMED gain on the same bottleneck) and distorts CapEx payback decisions (Liker, 2004; Rother & Shook, 1999).',
      whyThisWay: 'TickTakt runs a single consolidated master ledger (`evaluatePdcaPortfolio`) that re-evaluates the full plant engines with all active `Sim ☑` cards simultaneously—guaranteeing **zero double counting**—while computing each card’s marginal contribution by leave-one-out delta.',
      dataFlow: 'Receives cards from: Mudas (`muda_note`), Yamazumi, PERT, SMED (`smedEffect`), Spaghetti (`walking`), Mini-VSM (`vsmEffect`), Ergonomics, Capacity, and **Yokoten Import** (sister lines). Feeds: Executive Overview, Compare T0/T1 & Multi-Line, and Excel.',
      howToUse: [
        "Review every Kaizen card originating from Mudas, Yamazumi, SMED, Spaghetti, VSM, PERT, Ergonomics, and Capacity, add a custom card (+ New PDCA), or copy actions from a sister line via \"Import PDCA (Yokoten)…\" (Toyota horizontal deployment / Yokoten, Liker, 2004).",
        "Fill in CAPEX, P / D / C / A status, owner, and due date for each action (for Yokoten cards, keep \"Shared CapEx (1×)\" checked when an investment serves both lines).",
        "Check \"Include in Sim\" on candidate actions and toggle Sim (top-right) to inspect consolidated impact on Bottleneck, annual hours saved, ROI (%), and Payback (months).",
        "Promote verified actions to A (Act / Standardized) once deployed on the shopfloor and export the portfolio to Excel (.xlsx).",
      ],
      formulas: [
        'Portfolio_gain = KPI(baseline) - KPI(Simulation with all active Sim☑ cards)',
        'Marginal_effect(card c) = KPI(Sim without c) - KPI(Sim with c)',
        'Payback (months) = (Total_CapEx / Annual_savings) × 12',
      ],
      workedExample: {
        title: 'Why two 10 s savings do not blindly sum to 20 s of line capacity',
        steps: [
          'Card 1 trims Station 1 (bottleneck 35 s → 25 s) and Card 2 trims Station 2 (28 s → 18 s).',
          'Evaluated jointly, line cadence is governed by the new bottleneck (25 s), not the naive sum of reductions.',
          'The PDCA Hub re-runs Yamazumi, SMED, and VSM holistically so Annual Savings and CapEx Payback never double-count.',
        ],
      },
      glossary: [
        { term: 'Sim ☑', def: 'Virtually enables or disables an action card inside the live simulation portfolio.' },
        { term: 'Marginal effect', def: 'True incremental impact of one card measured by toggling it inside the active portfolio.' },
        { term: 'Payback (months)', def: 'Months required for cumulative annual savings to recover total CapEx.' },
      ],
      limits: [
        'Monetary savings assume freed labor or machine hours can be redeployed or converted into sellable output.',
      ],
      tips: [
        'Toggle `Sim ☑` to compare alternative action portfolios and prioritize zero-CapEx quick wins.',
        'Merge duplicate cards and use `↗ Open module` to jump straight back to any action’s source view.',
      ],
    },
  },

  sop: {
    anchor: 'mod-sop',
    pillar: 3,
    fr: {
      title: 'Standard Work & SOP (TWI / SWS / REBA)',
      why: 'Sans standardisation visuelle au poste (Standard Work & TWI Job Instruction), toute amélioration Kaizen finit par dériver. Documenter les points clés, les raisons (« Why »), la sécurité, la posture ergonomique et le cheminement SWS ancre durablement le nouveau standard (Liker, 2004 ; Hignett & McAtamney, 2000).',
      whyThisWay: 'Les photos capturées depuis une prise vidéo précise (`takeCode`) ou importées localement peuvent être **floutées irréversiblement en mosaïque 14×14 px** côté navigateur avant toute sauvegarde JSON (protection vie privée RGPD), annotées par pastilles numérotées et enrichies du scoring postural **REBA (1..15)** (Hignett & McAtamney, 2000) ou **RULA (1..7)** (McAtamney & Corlett, 1993).',
      dataFlow: 'Lit : Opérations, Prises Vidéo (`takeCode`), Plan d’atelier (route A* pour SWS) et REBA/RULA. Alimente : PDCA (`ergo`), Impression PDF A3 et Classeur Excel.',
      howToUse: [
        "Choisissez le format souhaité : SOP (Work Element Sheet) pour les étapes clés et photos, ou SWS (Standardized Work Sheet) combinant séquence, trajet A* et temps de cycle.",
        "Capturez une image depuis la vidéo sur une prise donnée (Capture frame) : le floutage mosaïque irréversible côté client protège automatiquement les visages avant toute sauvegarde.",
        "Complétez le Scoring Ergonomique REBA (1–15) / RULA (1–7) sur 9 facteurs posturaux : un score élevé (REBA >= 8 ou RULA >= 5) permet de créer en 1 clic une carte PDCA Ergonomie.",
        "Renseignez la barre de gouvernance documentaire dans `#sop-governance` (Auteur `#in-sop-author`, Réviseur `#in-sop-reviewer`, Version `#in-sop-version`, Statut `Draft / Reviewed / Approved` `#sel-sop-status`, Date d’application `#in-sop-date`) et cliquez sur Print / PDF A3 pour afficher la fiche au poste.",
      ],
      formulas: [
        'REBA (1..15) = Table_C( Table_A(Tronc, Cou, Jambes) + Charge,  Table_B(Bras, Avant-bras, Poignet) + Prise ) + Activité',
        'Seuils REBA : 1 négligeable · 2–3 faible · 4–7 moyen · 8–10 élevé · 11–15 très élevé (action immédiate)',
      ],
      workedExample: {
        title: 'Capture de prise vidéo, floutage irréversible et scoring REBA',
        steps: [
          'Sélectionnez `Vid1-T0004` sur l’opération « Serrer bride » -> cliquez « Capture frame » : la vignette est extraite hors écran.',
          'Tracez un rectangle « Drag Blur » sur le visage de l’opérateur : les pixels sont remplacés irréversiblement par une mosaïque 14×14 px avant stockage.',
          'Si le poste exige une flexion du tronc >20° (+3) avec charge 8 kg (+1) et poignet fléchi, le score REBA atteint 8 (Risque élevé) -> créez `+ PDCA Ergo`.',
        ],
      },
      glossary: [
        { term: 'TWI Job Instruction', def: 'Méthode structurant chaque étape en : Ce qu’on fait / Points clés (Comment) / Raisons (Pourquoi).' },
        { term: 'SWS (Standardized Work Sheet)', def: 'Feuille imprimable combinant la séquence standard, le temps de cycle, le stock en-cours et le trajet A* sur plan.' },
        { term: 'Mosaïque 14×14 px', def: 'Floutage destructif côté client rendant impossible la récupération des pixels originaux.' },
      ],
      limits: [
        'Le scoring REBA/RULA repose sur l’évaluation de la posture la plus contraignante par l’ingénieur (ne remplace pas une capture 3D biomécanique).',
      ],
      tips: [
        'Floutez systématiquement les visages avant d’exporter le `.ticktakt.json` ou d’imprimer le dossier A3.',
        'Basculez sur l’onglet « Standardized Work Sheet (SWS) » pour imprimer la fiche poste complète.',
      ],
    },
    en: {
      title: 'Standard Work & SOP (TWI / SWS / REBA)',
      why: 'Without visual standardization at the workstation (Standard Work & TWI Job Instruction), Kaizen gains gradually erode. Capturing Key Points, Reasons (Why), Safety, ergonomic posture, and the SWS floor route locks in the new standard (Liker, 2004; Hignett & McAtamney, 2000).',
      whyThisWay: 'Snapshots captured from any specific `takeCode` video frame or uploaded locally support **client-side irreversible 14×14 px mosaic privacy blur** before JSON serialization, numbered callout pins, and deterministic **REBA (1..15)** (Hignett & McAtamney, 2000) / **RULA (1..7)** (McAtamney & Corlett, 1993) posture scoring.',
      dataFlow: 'Reads: Operations, Video Takes (`takeCode`), Shopfloor Layout (A* route for SWS), and REBA/RULA. Feeds: PDCA (`ergo`), A3 PDF Print, and Excel.',
      howToUse: [
        "Pick your document template: SOP (Work Element Sheet) for step-by-step key points and photos, or SWS (Standardized Work Sheet) combining sequence, A* shopfloor route, and cycle metrics.",
        "Grab a frame from any video take (Capture frame): irreversible client-side mosaic privacy blur is applied on an offscreen canvas before any image is stored.",
        "Click the step's \"REBA/RULA\" button (or the REBA score badge) to open the 9-factor posture editor (REBA 1–15 / RULA 1–7); high-risk scores (REBA >= 8 or RULA >= 5) link to Ergonomics PDCA cards from Yamazumi.",
        "Fill in the Document Governance bar in `#sop-governance` (Author `#in-sop-author`, Reviewer `#in-sop-reviewer`, Version `#in-sop-version`, Status `Draft / Reviewed / Approved` `#sel-sop-status`, Effective Date `#in-sop-date`) and click Print / PDF A3 to generate shopfloor-ready standard work sheets.",
      ],
      formulas: [
        'REBA (1..15) = Table_C( Table_A(Trunk, Neck, Legs) + Load,  Table_B(UpperArm, LowerArm, Wrist) + Coupling ) + Activity',
        'REBA risk bands: 1 negligible · 2–3 low · 4–7 medium · 8–10 high · 11–15 very high (immediate action)',
      ],
      workedExample: {
        title: 'Per-take frame capture, irreversible blur & REBA scoring',
        steps: [
          'Select `Vid1-T0004` on "Tighten bracket" -> click "Capture frame": the video frame is extracted offscreen.',
          'Drag a "Drag Blur" rectangle over the operator’s face: pixels are irreversibly replaced by a 14×14 px mosaic before saving.',
          'If the task requires >20° trunk flexion (+3) with an 8 kg load (+1) and bent wrist, REBA reaches 8 (High risk) -> spawn `+ PDCA Ergo`.',
        ],
      },
      glossary: [
        { term: 'TWI Job Instruction', def: 'Standardized breakdown into Major Step / Key Points (How) / Reasons (Why).' },
        { term: 'SWS (Standardized Work Sheet)', def: 'Printable sheet combining step sequence, cycle time, standard WIP, and A* station route.' },
        { term: '14×14 px Mosaic', def: 'Destructive client-side pixelation preventing reconstruction of original facial pixels.' },
      ],
      limits: [
        'REBA/RULA scores reflect the engineer’s posture rating on representative or peak strain postures rather than 3D motion capture.',
      ],
      tips: [
        'Always blur faces before sharing `.ticktakt.json` files or printing A3 PDFs.',
        'Switch to the "Standardized Work Sheet (SWS)" tab to print a complete operator workstation sheet.',
      ],
    },
  },

  compare: {
    anchor: 'mod-compare',
    pillar: 3,
    fr: {
      title: 'Comparer (T0 vs T1 / Réalisation)',
      why: 'Boucler la boucle PDCA (« Check / Act ») exige de comparer objectivement une étude mesurée après chantier (T1) contre l’état initial (T0) ou contre la simulation promise pour mesurer le taux de réalisation réel (Liker, 2004 ; Rother & Shook, 1999).',
      whyThisWay: 'Le comparateur aligne les deux études sur 8 KPIs normalisés, opération par opération (`id` ou `name`, y compris les opérations propres à la ligne cible), affiche en parallèle **Yamazumi** (à échelle verticale Y commune pour comparer visuellement les goulots même avec des Takt Times distincts), **Mini-VSM** et **Spaghetti**, puis consolide les actions **PDCA / Yokoten** (gains cumulés et CapEx dédupliqué).',
      dataFlow: 'Lit : Étude active (Mesuré ou Sim) + Étude locale sœur (sélecteur direct) ou Fichier `.ticktakt.json` importé.',
      howToUse: [
        "En mode Simulation, utilisez « ✓ Valider en T1 » dans `#sim-banner` pour archiver `T0` de façon immuable dans `project.archives`, matérialiser la nouvelle topologie, marquer les opérations inchangées `Hérité T0` (purgées automatiquement avec Undo dès la 1ère prise T1) et basculer les cartes PDCA liées en `Check`.",
        "Sélectionnez une **Archive embarquée** (`#sel-compare-archive`) pour comparer `T0 vs T1` en 1 clic sans export JSON, consulter l’archive en **Aperçu lecture seule**, ou restaurer `T0`.",
        "Pour démarrer une ligne sœur, utilisez « Fichier → Dupliquer sans chronos (modèle)… » puis chronométrez la Ligne 2, ou comparez via le sélecteur d'étude locale / import `.ticktakt.json`.",
        "Cochez ou décochez librement les blocs à afficher (KPIs, Operations, Yamazumi, Mini-VSM, Spaghetti, PDCA / Yokoten) ainsi que les options (Δ ≠ 0 only, Off-cycle, Machine).",
        "Dans le tableau « Consolidated PDCA & Shared Actions (Yokoten) », déployez en 1 clic une action entre Ligne 1 et Ligne 2 (→/←), liez deux actions existantes et choisissez « Shared 1× » pour éviter de compter deux fois un CapEx mutualisé.",
      ],
      formulas: [
        'Δ KPI = KPI(T1) - KPI(T0)   (négatif = réduction de temps/coût ; positif sur LBE = amélioration)',
        'Δ% = ((KPI(T1) - KPI(T0)) / KPI(T0)) × 100',
        'Réalisation (%) = (Gain_réel_T0_T1 / Gain_cible_Simulation) × 100',
      ],
      workedExample: {
        title: 'Contrôle de réalisation T0 vs T1 après chantier Kaizen',
        steps: [
          'En T0 (avant chantier), Goulot = 36,0 s, Arrêt SMED = 24,0 min, Marche = 18,0 m/pièce.',
          'Après chantier (T1 mesuré sur le terrain), Goulot = 28,0 s (-22,2 %), SMED = 13,0 min (-45,8 %), Marche = 7,2 m/pièce (-60,0 %).',
          'Si la Simulation visait 27,0 s de goulot (gain attendu 9,0 s), le taux de réalisation réel vaut (36 - 28) / 9 = 88,9 %.',
        ],
      },
      glossary: [
        { term: 'T0 vs T1', def: 'Comparaison chronologique entre deux relevés terrain réels (Avant / Après déploiement Kaizen).' },
        { term: '8 KPIs normalisés', def: 'Cycle total, VA, Muda, Goulot, LBE%, Lead Time VSM, Distance marche et Temps SMED.' },
      ],
      limits: [
        'Pour l’appariement par opération entre deux fichiers distincts, conservez les mêmes codes (`op.code`) ou noms d’opérations.',
      ],
      tips: [
        'Archivez toujours un `.ticktakt.json` T0 avant de modifier physiquement la ligne.',
        'Cliquez sur « Compare Measured vs Active Simulation » pour vérifier instantanément le potentiel de votre scénario Kaizen.',
      ],
    },
    en: {
      title: 'Compare (T0 vs T1 / Realization)',
      why: 'Closing the PDCA loop ("Check / Act") requires objectively comparing a post-Kaizen measured study (T1) against the initial baseline (T0) or the target simulation to verify real-world realization % (Liker, 2004; Rother & Shook, 1999).',
      whyThisWay: 'The comparator aligns both studies across 8 normalized KPIs, per-operation deltas (`id` or `name`, including target-only operations), side-by-side **Yamazumi** (sharing a common Y-axis scale with independent Takt lines), **Mini-VSM**, and **Spaghetti** charts, plus a consolidated **PDCA / Yokoten** ledger with combined ROI and deduplicated CapEx.',
      dataFlow: 'Reads: Active study (Measured or Sim) + Local sister study (direct selector) or Imported `.ticktakt.json` snapshot.',
      howToUse: [
        "In Simulation mode, click \"✓ Valider en T1\" in `#sim-banner` to archive `T0` immutably in `project.archives`, materialize the simulated topology, mark unchanged operations `Hérité T0` (auto-purged with Undo on the 1st new T1 take), and move linked PDCA cards to `Check`.",
        "Pick an **Embedded Archive** (`#sel-compare-archive`) to compare `T0 vs T1` in 1 click without JSON export, inspect it in **Read-only Archive Preview**, or restore `T0`.",
        "To start a sister line, use \"File → Duplicate as template (0 obs)…\" then capture Line 2 observations, or compare via Local Study Selector / `.ticktakt.json` import.",
        "Toggle Display blocks (KPIs, Operations, Yamazumi, Mini-VSM, Spaghetti, PDCA / Yokoten) and Options (Δ ≠ 0 only, Off-cycle, Machine) — your filter state is persisted.",
        "In \"Consolidated PDCA & Shared Actions (Yokoten)\", deploy actions bidirectionally (→/←), manually link existing actions, and toggle \"Shared 1×\" to avoid double-counting shared CapEx.",
      ],
      formulas: [
        'Δ KPI = KPI(T1) - KPI(T0)   (negative = time/distance reduction; positive on LBE = improvement)',
        'Δ% = ((KPI(T1) - KPI(T0)) / KPI(T0)) × 100',
        'Realization (%) = (Actual_gain_T0_T1 / Target_Simulation_gain) × 100',
      ],
      workedExample: {
        title: 'Checking T0 vs T1 realization after a Kaizen event',
        steps: [
          'At T0 (before Kaizen): Bottleneck = 36.0 s, SMED = 24.0 min, Walk = 18.0 m/piece.',
          'At T1 (measured on shop floor): Bottleneck = 28.0 s (-22.2%), SMED = 13.0 min (-45.8%), Walk = 7.2 m/piece (-60.0%).',
          'If Simulation targeted a 27.0 s bottleneck (9.0 s expected gain), actual realization is (36 - 28) / 9 = 88.9%.',
        ],
      },
      glossary: [
        { term: 'T0 vs T1', def: 'Before/After comparison between two genuine shop-floor studies.' },
        { term: '8 Normalized KPIs', def: 'Total Cycle, VA, Muda, Bottleneck, LBE%, VSM Lead Time, Walk Distance, and SMED Setup.' },
      ],
      limits: [
        'Per-operation matching across separate files relies on consistent `op.code` or operation names.',
      ],
      tips: [
        'Always archive a T0 `.ticktakt.json` snapshot before physically changing the line.',
        'Click "Compare Measured vs Active Simulation" anytime to audit your Kaizen scenario deltas.',
      ],
    },
  },
  studio: {
    anchor: 'mod-studio',
    pillar: 3,
    fr: {
      title: 'Studio Flux & Scénarios (Multi-Leviers)',
      why: 'Comparer plusieurs alternatives d’aménagement (Quick-Win bas CapEx vs refonte de topologie U-Cell / CONWIP / Bi-Face) sans écraser les essais précédents est indispensable pour arbitrer rationnellement un chantier Kaizen (Hopp & Spearman, 2008 ; Monden, 2011).',
      whyThisWay: 'Le Studio regroupe tous les leviers de simulation (topologie de flux, boucle CONWIP, masquage machine, réaffectations, éliminations, temps cibles, opérateurs/stations virtuels et Takt simulé) dans des scénarios nommés évalués en parallèle par la même source de vérité mathématique (Yamazumi, Topologie, DES Lite et PDCA) avec contrôle de cohérence inter-moteurs en temps réel.',
      dataFlow: 'Lit : Étude mesurée T0 et Scénarios de simulation. Écrit : uniquement dans la couche Simulation (zéro mutation des prises mesurées T0).',
      howToUse: [
        'Créez ou dupliquez un scénario (ex. Scénario A « Quick-Win » vs Scénario B « Cible 15/15 ») et basculez d’un clic pour mettre à jour instantanément Yamazumi, Mini-VSM, DES, SWCT et PDCA.',
        'Parcours « Y / OU / Bi-Face / CONWIP » : (1) utilisez les presets 1-clic (Kitting ET, Routage OU, Lignes jumelles PALBP, Désassemblage 1→N) ou réglez `Parallèle ×N` (synchronisé avec « Duplicate station » dans Yamazumi) ; (2) cochez « Bi-Face » sur un poste multi-opérateurs puis cliquez « ⇄ Répartir 2 op. » pour équilibrer les opérations entre 2 opérateurs ; (3) activez une boucle CONWIP (palettes W) pour plafonner l’en-cours.',
        'Vérifiez le schéma SVG de flux en direct et la pastille « Cohérence Math » (Loi de Little, écart Yamazumi/VSM/DES, absence de gridlock). Sous CONWIP W = 14 avec Kitting ET et OU, un écart Δ ~10 % entre débit DES et goulot analytique est normal (blocage, famine et synchronisation finie).',
        'Ouvrez le tiroir latéral « Studio ⑂ » depuis la bannière Simulation dans n’importe quelle vue (Yamazumi, VSM, PERT) pour ajuster un scénario sans quitter votre graphique.',
        'Activez ou mettez en pause individuellement chaque carte PDCA pour tester son impact sur le ROI du scénario actif.',
      ],
      formulas: [
        'TH_DES ≈ min(1 / CT_goulot_eff, W / T_0)   et   |WIP_DES − TH_DES × LT_DES| / WIP_DES ≤ 5 % (Loi de Little, Little, 1961)',
        'Eff_op = (∑ CT_eff / (N_op × CT_goulot)) × 100 %   (LBE Yamazumi)',
        'Payback = CapEx_scénario / (Gain_MO_SMED / 12) mois   (Hopp & Spearman, 2008)',
      ],
      workedExample: {
        title: 'Arbitrage Scénario A (Quick-Win) vs Scénario B (Refonte Topologie + CONWIP)',
        steps: [
          'Scénario A (Quick-Win) : élimine 2 mudas et masque 1 tâche manuelle sur le goulot (CapEx 4 k€, goulot 42 s → 35 s, payback 1,2 mois).',
          'Scénario B (Cible) : ajoute un routage OU ×2 + Bi-Face (réparti en 2 opérateurs via « ⇄ Répartir 2 op. ») + boucle CONWIP W = 14 (goulot analytique 24 s, écart DES ~10 % dû aux tampons finis et à la synchronisation).',
          'Le tableau comparateur côte à côte affiche Goulot, LBE, Débit DES, Lead Time, WIP, CapEx et Gains annuels pour décider en comité.',
        ],
      },
      glossary: [
        { term: 'Scénario de Simulation', def: 'Instantané nommé et réversible de tous les leviers Kaizen (topologie, CONWIP, réaffectations, masquage, cibles, Takt).' },
        { term: 'Cohérence Math', def: 'Contrôle automatique croisant Yamazumi, Mini-VSM et DES Lite (Loi de Little, divergence débit, absence de gridlock).' },
      ],
      limits: [
        'La bascule de scénario ne modifie jamais les observations terrain T0 ; pour figer un scénario comme nouvelle baseline, utilisez « Valider en T1 ».',
      ],
      tips: [
        'Nommez explicitement vos scénarios (« A · Quick-Win 0 CapEx », « B · Cible U-Cell + CONWIP ») avant de présenter l’étude en revue de direction.',
      ],
    },
    en: {
      title: 'Flow & Scenario Studio (Multi-Lever)',
      why: 'Comparing competing redesign options (low-CapEx Quick-Win vs full U-Cell / CONWIP / Bi-Face topology shift) without overwriting prior experiments is essential for disciplined Kaizen trade-offs (Hopp & Spearman, 2008; Monden, 2011).',
      whyThisWay: 'The Studio bundles every simulation lever (flow topology, CONWIP loop, machine masking, reassignments, eliminations, target times, virtual stations/operators, and simulated Takt) into named scenarios evaluated side by side through a single mathematical source of truth (Yamazumi, Topology, DES Lite, and PDCA) with live cross-engine consistency checks.',
      dataFlow: 'Reads: T0 measured study and Simulation scenarios. Writes: strictly to the Simulation layer (never mutates T0 measured observations).',
      howToUse: [
        'Create or duplicate named scenarios (e.g. Scenario A "Quick-Win" vs Scenario B "Target 15/15") and switch in 1 click to update Yamazumi, Mini-VSM, DES, SWCT, and PDCA simultaneously.',
        'Guided "Y / OR / Bi-Face / CONWIP" workflow: (1) apply 1-click Flow Presets (AND Kitting, OR Routing, Twin PALBP Lines, 1→N Disassembly Split) or set `Parallel ×N` (synchronized with "Duplicate station" in Yamazumi); (2) enable "Bi-Face" on a multi-manned station and click "⇄ Split 2 ops" to balance work across 2 operators; (3) enable a CONWIP loop (W pallets) to cap WIP.',
        'Inspect the live SVG flow preview and the "Math Consistency" badge (Little’s Law error, Yamazumi/VSM/DES alignment, zero gridlock). Under CONWIP W = 14 with AND Kitting and OR branching, a Δ ~10% gap between DES throughput and analytical bottleneck is expected due to finite-buffer blocking, starvation, and synchronization.',
        'Open the side drawer via "Studio ⑂" in the Simulation banner from any view (Yamazumi, VSM, PERT) to tweak scenarios without leaving your chart.',
        'Toggle individual PDCA cards on/off to test their contribution to the active scenario ROI.',
      ],
      formulas: [
        'TH_DES ≈ min(1 / CT_bottleneck_eff, W / T_0)   and   |WIP_DES − TH_DES × LT_DES| / WIP_DES ≤ 5% (Little’s Law, Little, 1961)',
        'LBE = (∑ CT_eff / (N_op × CT_bottleneck)) × 100%',
        'Payback = Scenario_CapEx / (Annual_Labor_SMED_Savings / 12) months   (Hopp & Spearman, 2008)',
      ],
      workedExample: {
        title: 'Comparing Scenario A (Quick-Win) vs Scenario B (Topology Redesign + CONWIP)',
        steps: [
          'Scenario A (Quick-Win): eliminates 2 Mudas and masks 1 manual task on the bottleneck (CapEx 4 k€, bottleneck 42 s → 35 s, 1.2 mo payback).',
          'Scenario B (Target): introduces ×2 OR routing + Bi-Face (balanced via "⇄ Split 2 ops") + CONWIP W = 14 loop (24 s analytical bottleneck, ~10% DES gap from finite buffers & synchronization).',
          'The side-by-side comparator displays Bottleneck, LBE, DES Throughput, Lead Time, WIP, CapEx, and Annual Savings for management sign-off.',
        ],
      },
      glossary: [
        { term: 'Simulation Scenario', def: 'Named, reversible snapshot of all Kaizen simulation levers (topology, CONWIP, reassignments, masking, targets, Takt).' },
        { term: 'Math Consistency', def: 'Automated cross-engine audit checking Yamazumi, Mini-VSM, and DES Lite agreement (Little’s Law, throughput delta, zero gridlock).' },
      ],
      limits: [
        'Switching scenarios never alters T0 measured observations; use "Promote to T1" to lock a validated redesign as the new baseline.',
      ],
      tips: [
        'Give scenarios explicit names ("A · Quick-Win 0 CapEx", "B · Target U-Cell + CONWIP") before presenting in steering reviews.',
      ],
    },
  },
};
