# Mémoire Technique — TimeStudy

> **Référentiel complet des méthodologies de calcul, hypothèses industrielles, modèles mathématiques, architecture logicielle et protocole de validation.**
>
> Application en ligne : https://sgsmcfe.github.io/TimeStudy/  
> Dépôt source : https://github.com/sgsmcfe/TimeStudy

---

## Table des matières

1. [Objet, Périmètre & Architecture Logicielle](#1-objet-périmètre--architecture-logicielle)
2. [Modèle de Données, Unités & Résilience](#2-modèle-de-données-unités--résilience)
3. [Statistiques de Chronométrage, LRT & Pareto des Mudas](#3-statistiques-de-chronométrage-lrt--pareto-des-mudas)
4. [Temps de Référence, Jugement d'Allure & Majorations PFD](#4-temps-de-référence-jugement-dallure--majorations-pfd)
5. [Lots (Batch) & Amortissement des Tâches Hors-Cycle](#5-lots-batch--amortissement-des-tâches-hors-cycle)
6. [Yamazumi, Équilibrage de Ligne & Simulation Kaizen](#6-yamazumi-équilibrage-de-ligne--simulation-kaizen)
7. [Stations Partagées (« Baton Zones ») & Shojinka (`1 → N`)](#7-stations-partagées--baton-zones---shojinka-1--n)
8. [Diagramme PERT / CPM, Blocage & Levée par Buffer WIP](#8-diagramme-pert--cpm-blocage--levée-par-buffer-wip)
9. [Gantt Observé & Tableau de Combinaison de Travail Standard (SWCT)](#9-gantt-observé--tableau-de-combinaison-de-travail-standard-swct)
10. [Diagramme Spaghetti, Routage A* & Temps de Marche](#10-diagramme-spaghetti-routage-a--temps-de-marche)
11. [Mini-VSM, Encours (WIP) & Loi de Little](#11-mini-vsm-encours-wip--loi-de-little)
12. [Takt Time, TRS/OEE & Capacitaire Modulable par Shift](#12-takt-time-trsoee--capacitaire-modulable-par-shift)
13. [Taille d'Échantillon ILO/Student, Outliers & Basic MOST](#13-taille-déchantillon-ilostudent-outliers--basic-most)
14. [Atelier SMED 4 Étapes, Pit-Crew, Lot EPEI & Hub Master PDCA](#14-atelier-smed-4-étapes-pit-crew-lot-epei--hub-master-pdca)
15. [Yamazumi Mixed-Model & Auto-Équilibrage Sous Contraintes (RPW + PERT)](#15-yamazumi-mixed-model--auto-équilibrage-sous-contraintes-rpw--pert)
16. [Ergonomie REBA / RULA & Exposition Pondérée](#16-ergonomie-reba--rula--exposition-pondérée)
17. [Standard Work (SOP/SWS), Floutage Privacy & Comparateur T0/T1](#17-standard-work-sopsws-floutage-privacy--comparateur-t0t1)
18. [Hypothèses Fondamentales, Limites & Domaine de Validité](#18-hypothèses-fondamentales-limites--domaine-de-validité)
19. [Protocole de Validation, Simulations & Métriques de Fiabilité](#19-protocole-de-validation-simulations--métriques-de-fiabilité)

---

## 1. Objet, Périmètre & Architecture Logicielle

**TimeStudy** est un atelier d'ingénierie industrielle (Génie Industriel / Lean Manufacturing) **100 % côté client** fonctionnant directement dans un navigateur moderne (Chrome / Edge) sans serveur backend ni transfert réseau des vidéos ou données d'usine.

### 1.1 Principes d'architecture
- **Source de vérité unique** : les **16 vues** de l'atelier — organisées en **3 piliers Lean** (**1. Mesure · Gemba** [3] : *Operations*, *Shopfloor*, *Time Study (Video & Live)* ; **2. Analyse · Diagnostic** [10] : *Methodology*, *Executive Overview*, *Variations & Mudas*, *Gantt & SWCT*, *PERT*, *Yamazumi*, *SMED Analysis*, *Spaghetti Diagram*, *Mini-VSM*, *Takt & Capacité* ; **3. PDCA · Standard & ROI** [3] : *PDCA & Kaizen ROI*, *Standard Work & SOP*, *Compare*) plus le classeur Excel 12 feuilles — dérivent en temps réel d'un seul objet `Project` immuable géré par `StudyStore` (historique Undo/Redo jusqu'à 200 états).
- **Séparation stricte Mesuré vs Simulation** : en *2. Analyse* et *3. PDCA*, un basculeur global (`Measured` / `Simulation`) et un bandeau persistant garantissent que les scénarios simulés (`project.kaizen`) n'altèrent jamais les observations chronométrées et la géométrie de base (`project.observations`, `project.layout`).
- **Moteurs de calcul purs** : chaque moteur (`src/engine/*.ts`) est une fonction pure TypeScript sans dépendance DOM/React, intégralement testable en isolation.
- **Charte graphique « Kaizen A3 Haute Netteté » (WCAG AA/AAA, zéro dépendance CDN)** : interface technique inspirée des feuilles A3 Toyota (`src/styles/tokens.css`, `app.css`, `print.css`), cartes blanc pur (`#ffffff`) sur fond pierre chaude (`#e7e1d5`) avec accent bleu encre (`#1746a2`) + mode sombre Sumi profond (`#0e0d0b` / `#1c1a17` / `#7eb6ff`), typographie 100 % sans-serif haute lisibilité (`>= 12px` sur tous les libellés), palette Lean vive calibrée pour l'atelier et la vidéoprojection (VA/NNVA/Muda/Machine/Hors-cycle & REBA/RULA), tableaux zébrés, boutons désactivés lisibles en pointillés, bandeau KPI continu à filets fins et iconographie vectorielle SVG `1.5px` dédiée (`src/components/Icons.tsx`).

```mermaid
flowchart LR
  P1["1. Mesure · Vidéo / Chrono Live + Gantt / Layout / Setup"] --> Store["StudyStore (Project + Undo/Redo 200)"]
  Store --> San["sanitizer.ts (Intégrité & Réparation JSON)"]
  Store --> Stat["statistics.ts (LRT, N_req, IQR/Grubbs, Allure/PFD, MOST)"]
  Stat --> Yam["yamazumi.ts (Mixed-Model, RPW, Kaizen, Shojinka)"]
  Stat --> Pert["pert.ts (DAG, ES/EF/LS/LF, Chemin Critique, Buffers)"]
  Stat --> Smed["smed.ts (IED/OED, Pit-Crew, EPEI)"]
  Store --> Ergo["ergonomics.ts (REBA, RULA, Exposition Yamazumi)"]
  Yam --> Gantt["gantt.ts (SWCT + Blocage PERT + Masqué)"]
  Pert --> Gantt
  Yam --> Vsm["vsm.ts (Mini-VSM + Loi de Little + vsmEffect)"]
  Yam --> Cap["capacity.ts (Takt, 1×8..5×8, Modulation/Shift)"]
  Stat --> Spag["spaghetti.ts (Grille Layout + A* + Temps de marche)"]
  Yam --> Pdca["pdca.ts (Hub Master ROI Consolidé & Marginal)"]
  Smed --> Pdca
  Vsm --> Pdca
  Pdca --> Xls["excelExport.ts (Classeur 12 feuilles .xlsx)"]
  Store --> Diff["studyDiff.ts (Comparateur T0/T1 8 KPIs & SOP/Privacy)"]
```

---

## 2. Modèle de Données, Unités & Résilience

### 2.1 Unité interne et conversions d'affichage
- **Unité de calcul interne** : tous les temps sont stockés et calculés en **secondes flottantes IEEE-754** (`number`). Aucune perte d'arrondi n'intervient entre moteurs.
- **Conversions d'affichage** (`src/engine/timeFormat.ts`) :
  - Secondes : `t` s
  - Centiminutes (BTE) : $\text{cmin} = \frac{t}{0.6} = t \times \frac{100}{60}$ ($1\ \text{cmin} = 0.6\ \text{s}$)
  - TMU (MTM / MOST) : $\text{TMU} = \frac{t}{0.036}$ ($1\ \text{TMU} = 0.036\ \text{s},\ 100\,000\ \text{TMU} = 1\ \text{h}$) ; parseur Basic MOST (`10 × somme des indices`)
  - Horloge : `mm:ss.d`

### 2.2 Opérations interrompues / fragmentées (`segmentGroupId`)
Lorsqu'un opérateur commence une opération (ex. 20 s), effectue une autre tâche puis revient terminer la même opération (ex. 12 s), les segments liés par un même `segmentGroupId` sont automatiquement fusionnés par `collapseSegments` (`src/engine/statistics.ts`) en une seule occurrence logique avant calcul statistique :
- Durée brute logique : $D_{\text{logique}} = \sum_{k \in \text{groupe}} \max(0, t_{\text{fin},k} - t_{\text{début},k})$
- Durées explicites de Muda : sommées par tag et bornées par la durée de chaque segment.

### 2.3 Identifiants immuables de prise, d'ancrage vidéo (`takeSeq` / `takeCode`) & reconnexion multi-vidéos
- **Format déterministe et collision-zéro (`src/engine/timeFormat.ts`)** : chaque observation reçoit un compteur séquentiel strictement croissant `takeSeq >= 1` (dont le compteur `Project.nextTakeSeq` n'est jamais réutilisé ni décrémenté après suppression) et un code unique préfixé par la source vidéo :
  $$\text{takeCode} = \text{formatTakeCode}(\text{videoAnchorPrefix}(\text{vid}, \text{idx}),\; \text{takeSeq}) \quad (\text{ex. }\texttt{AssemblyLi\_12-T0014})$$
  La fonction `videoAnchorPrefix` conserve explicitement les suffixes numériques (`_11`, `_12`… ou `LIVE#`) afin d'éviter toute collision même au-delà de 10 vidéos dans une même étude.
- **Invariant d'immutabilité (`actions.ts`, `sanitizer.ts`)** : aucune modification d'horodatage (`updateObservation`, `shiftObservations`), fusion de lot ou division (`splitObservation`, où la partie amont conserve son `takeSeq`/`takeCode` d'origine et la partie aval alloue le suivant) ne peut altérer `takeSeq`, `takeCode`, `kaizenNote`, `mudaTagIds`, `mudaDurations` ou `mudaNotes`.
- **Reconnexion batch multi-vidéos (`relinkVideoFiles` / `#btn-relink-batch`)** : permet de sélectionner simultanément plusieurs fichiers vidéo locaux et de les réapparier automatiquement par `fileName` sur l'ensemble des actifs de l'étude.

### 2.4 Politique de résilience (`src/engine/sanitizer.ts`)
Tout fichier `.timestudy.json` importé ou relu depuis IndexedDB passe par `sanitizeProject` :
- Aucun `NaN`, `Infinity` ou valeur négative ne peut pénétrer les moteurs (`safe()`, `clamp()`).
- Les horodatages inversés (`endSec < startSec`) sont automatiquement permutés avec avertissement.
- Les ancrages manquants d'archives héritées sont complétés de façon déterministe et idempotente par `assignMissingTakeAnchors` sans toucher aux `takeSeq`/`takeCode` valides existants.
- Les références orphelines (station, opérateur, tag Muda, machine masquante, antécédent PERT inexistant ou auto-référent) sont nettoyées automatiquement.

---

## 3. Statistiques de Chronométrage, LRT & Pareto des Mudas

Implémentation : `src/engine/statistics.ts`.

### 3.1 Temps unitaire, comptage en pièces & amortissement automatique sur les pièces produites
Pour une observation valide (`!excluded`, $t_{\text{fin}} \ge t_{\text{début}}$) de taille de lot $B_i = \max(1, \text{round}(\text{batchSize}_i))$ :
$$u_i = \frac{t_{\text{fin},i} - t_{\text{début},i}}{B_i}$$
- **Comptage des mesures en nombre de pièces ($N_{\text{pcs}}$)** : après fusion des segments interrompus (`collapseSegments`), chaque opération cyclique comptabilise $N_{\text{pcs}} = \sum_i B_i$ pièces mesurées (`n = pieceCount`, conservé avec `obsCount`).
- **Amortissement cyclique optionnel sur les pièces de l'étude (`amortizeByStudyPieces === true`, désactivé par défaut)** : pour chaque vidéo/session $v$, le nombre de pièces produites est dérivé automatiquement des lots cycliques mesurés :
  $$P_v = \max_{\text{op cyclique}} \sum_{i \in (op, v)} B_i, \qquad P_{\text{étude}} = \sum_v P_v, \qquad P_{\text{ref}}(op) = \sum_{v \in \text{videos}(op)} P_v$$
  Par défaut (`false`, recommandé en *One-Piece Flow*), chaque opération cyclique conserve $r_{\text{occ}}(op) = 1$ (son temps unitaire est déjà divisé par le `batchSize` de chaque prise). Lorsque l'utilisateur active explicitement `methodology.amortizeByStudyPieces === true` et qu'aucune surcharge manuelle (`manualLrtOverrideSec` ou repli Basic MOST avec $n = 0$) n'est active, le ratio d'occurrence $r_{\text{occ}}(op) = N_{\text{pcs}}(op) / P_{\text{ref}}(op)$ pondère les temps rapportés par pièce (`unitSec`, `lrt`, `mean`, `median`, `min`, `max`, `std`, `meanExcess`), vérifiant $\bar{u}_{\text{amorti}} = \frac{\sum_i \text{rawSec}_i}{P_{\text{ref}}(op)}$. L'adéquation d'échantillon $N_{\text{req}}$ (Student/OIT), les tests d'aberrants et le Pareto des Mudas restent calculés sur les temps unitaires bruts d'exécution (`rawUnitSec`).

### 3.2 Lowest Repeatable Time (LRT) & Inspection Vidéo Multi-Clips (`inLrtCluster`)
Contrairement à la moyenne qui intègre les aléas et gaspillages, le **LRT** (méthode Toyota / Lean) identifie le **temps de travail répétable minimal atteignable**.

Soit la liste triée par ordre croissant des $n$ temps unitaires $u_{(1)} \le u_{(2)} \le \dots \le u_{(n)}$, et les paramètres `tolerancePct` ($p$), `toleranceSec` ($\delta_s$), `minRepeats` ($m \ge 1$) :
1. Pour chaque candidat $a = u_{(i)}$ ($i = 1 \dots n$), on calcule la tolérance adaptative :
   $$\tau(a) = \max\!\left(\delta_s,\ a \cdot \frac{p}{100}\right)$$
2. On compte le nombre d'échantillons dans la fenêtre $[a,\ a + \tau(a)]$ :
   $$c(a) = \left|\{\, j \ge i \mid u_{(j)} \le a + \tau(a) + \varepsilon \,\}\right|$$
3. Le **LRT** est le plus petit $a$ tel que $c(a) \ge m$ (`lowRepeatability = false`).
   Chaque observation vérifiant $a - \varepsilon \le u_i \le a + \tau(a) + \varepsilon$ (hors surcharge manuelle / MOST) reçoit l'indicateur **`inLrtCluster = true`**, permettant au lecteur PiP multi-clips (`#pip-modal` en mode **`Solo ↔ ⊞ Grille 2×2`** avec onglets **`★ Cluster LRT`**, **`Toutes`** et **`Mudas`**) de lire en boucle synchronisée jusqu'à 4 prises représentatives exactes $[t_{\text{début}}, t_{\text{fin}}]$ (contexte $\pm 1\text{ s}$ optionnel désactivé par défaut).
4. **Règle de repli (*fallback*)** si aucun cluster n'atteint $m$ répétitions (`lowRepeatability = true`) :
   $$\text{LRT} = \begin{cases} u_{(2)} & \text{si } n \ge 2 \\ u_{(1)} & \text{si } n = 1 \\ 0 & \text{si } n = 0 \end{cases}$$
5. **Surcharge manuelle & repli Basic MOST ($n = 0$)** : si `manualLrtOverrideSec` $\ge 0$ est défini sur l'opération, il prévaut sur le LRT calculé ; sinon, si $n = 0$ et qu'une séquence `mostCode` valide ($t_{\text{MOST}} > 0$) est renseignée, $\text{LRT} = t_{\text{MOST}}$ (`manualOverride = true`). Lorsque $n = 0$ et $\text{LRT} > 0$, la moyenne, la médiane, le min et le max héritent de cette base $\text{LRT}$ pour alimenter uniformément les 4 bases de référence (`lrt`, `mean`, `median`, `min`).

### 3.3 Dispersion, CV % & Pics inexpliqués
- **Moyenne** $\bar{u} = \frac{1}{n}\sum u_i$, **Médiane** (P50), **Écart-type échantillon** $s = \sqrt{\frac{1}{n-1}\sum (u_i - \bar{u})^2}$ ($0$ si $n < 2$).
- **Coefficient de Variation** :
  $$\text{CV}\% = \begin{cases} \frac{s}{\bar{u}} \times 100 & \text{si } \bar{u} > 0 \\ 0 & \text{sinon} \end{cases}$$
  Les opérations dont $\text{CV}\% > \text{cvWarningPct}$ (défaut `15 %`) sont signalées en alerte dans *Variations & Mudas*.
- **Excès moyen vs LRT** : $\overline{\Delta} = \frac{1}{n}\sum \max(0, u_i - \text{LRT})$.
- **Pic inexpliqué (*Unexplained Spike*)** : une observation est marquée inexpliquée si et seulement si elle n'a **aucun tag Muda** et :
  $$u_i > \text{LRT} \cdot \left(1 + \frac{\text{variationThresholdPct}}{100}\right) + \varepsilon \quad \text{et} \quad \Delta_i > \varepsilon$$

### 3.4 Attribution des pertes & Conservation du Pareto
Pour chaque observation $i$ d'excès $\Delta_i = \max(0, u_i - \text{LRT})$ :
- **Durée réelle de Muda explicite** (`mudaDurations[tagId]`) : si l'utilisateur saisit la durée réelle $d_{i,k}$ (ex. 3,5 s de recherche sur un cycle de 15 s, ou 100 % du cycle en rebut), la perte attribuée au tag $k$ vaut $\min(D_{\text{raw},i}, d_{i,k}) / B$.
- **Reste d'excès** : $\Delta_{\text{rem},i} = \max(0, \Delta_i - \sum_k d_{i,k}/B)$.
  - S'il existe des tags sans durée explicite, $\Delta_{\text{rem},i}$ est réparti équitablement entre eux.
  - Sinon, $\Delta_{\text{rem},i}$ est comptabilisé dans **Unexplained Variation**.
- **Invariant de conservation garanti** :
  $$\sum_{r \in \text{Pareto}} \text{lostSec}_r = \text{totalLostSec}$$

### 3.5 Regroupement `(Muda + Note)`, statistiques de fréquence et élimination PDCA unifiée (`MudaNoteGroup` & `muda_note`)
Implémentation : `resolveObsMudaNote`, `mudaNoteGroupKey`, `getDeclaredMudaPresets` (`src/engine/statistics.ts`), `computeOpKaizen` / `computeSimulatedPareto` (`src/engine/yamazumi.ts`) et `computeEliminatedSpikeSecPerPc` (`src/engine/pdca.ts`).
- **Isolation des notes par tag & clé canonique** : sur une prise multi-Mudas, chaque tag lit sa note dédiée `mudaNotes[tagId]` (repli sur `kaizenNote`). Le regroupement des causes déclarées (`#obs-reuse-mudas`, `#muda-groups-panel`) s'effectue strictement sur la clé **`tagId::note.trim().toLowerCase()`**, **sans jamais dupliquer par durée**, permettant de lier/délier en 1 clic n'importe quelle cause Muda déjà rencontrée.
- **Indicateurs statistiques agrégés (`MudaNoteGroup`)** : pour un couple `(Muda + Note)` apparu $k$ fois sur un périmètre de $P_{\text{ref}}$ pièces produites :
  $$\text{Total}_{\text{perdu}} = \sum_{j=1}^{k} d_j, \qquad \bar{d}_{\text{occ}} = \frac{\text{Total}_{\text{perdu}}}{k}, \qquad \text{Fréquence}\% = \frac{k}{\max(1, P_{\text{ref}})} \times 100, \qquad \text{Impact}_{\text{pc}} = \sum_{op} (\text{embedded}_{op} + \text{spike}_{op})$$
- **Action PDCA dynamique unifiée (`simLink.kind === 'muda_note'`)** : un seul clic sur **`+ PDCA (×k)`** génère une unique action liée qui déduit automatiquement (facteur $f \in [0, 1]$ en `%` ou `s/pc`) toutes les occurrences correspondantes simultanément dans le **Pareto simulé**, les métriques **Yamazumi (`lrt_var`, `mean`, `max` sans altérer le `LRT` d'une opération `VA` propre)**, le **SWCT**, la **Mini-VSM** et le **Hub ROI `3. PDCA`**. Toute nouvelle prise reliée ultérieurement au même `(Muda + Note)` met dynamiquement à jour les gains simulés et le ROI annuel.

---

## 4. Temps de Référence, Jugement d'Allure & Majorations PFD

Implémentation : `src/engine/statistics.ts` (`manualStandardFactor`, `standardizeManualSec`, `referenceBaseSec`), configurable dans **Methodology** (pilier `2. Analyse`, `project.methodology`).

### 4.1 Choix de la base de référence (`referenceBasis`)
Chaque opération cyclique dispose d'un temps brut de référence $T_{\text{ref}}$ choisi globalement parmi :
- `lrt` (défaut Lean/Toyota) : **Lowest Repeatable Time**
- `mean` (chronométrage classique BTE/ILO) : **Moyenne** $\bar{u}$
- `median` : **Médiane** (robuste aux valeurs aberrantes)
- `min` : **Minimum** observé

### 4.2 Temps Standard (Allure & Repos PFD)
Pour toute opération **manuelle** (`VA`, `NNVA`, `MUDA`, ou `off_cycle`) :
$$T_{\text{std}} = T_{\text{ref}} \times \left(\frac{\text{Rating}\%}{100}\right) \times \left(1 + \frac{\text{PFD}\%}{100}\right)$$
- **Hypothèse fondamentale (temps machine)** : pour toute opération de catégorie `MACHINE`, $T_{\text{std}} = T_{\text{ref}}$ — ni le jugement d'allure ni les majorations de fatigue opérateur ne s'appliquent à un cycle machine automatique.
- **Valeurs par défaut neutres** : $\text{Rating} = 100\%$ et $\text{PFD} = 0\%$ (multiplicateur $\times 1.000$), garantissant aucune distorsion implicite des temps mesurés.

### 4.3 Presets méthodologiques intégrés

| Preset | Base Réf. | Allure | PFD | Tol. LRT | Répét. min | Cycle Cible | Bandes Capacité | Alerte CV | Vitesse Marche |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Toyota / Lean LRT** | `LRT` | 100 % | 0 % | ±5 % / 0,3 s | 2 | 85 % Takt | ≤ 90 % / ≤ 100 % | 15 % | 1,20 m/s |
| **Classic Work Study (BTE / ILO)** | `Mean` | 100 % | +12 % | ±5 % / 0,5 s | 2 | 90 % Takt | ≤ 85 % / ≤ 95 % | 15 % | 1,25 m/s |
| **High-Volume / Strict** | `LRT` | 100 % | +5 % | ±3 % / 0,25 s | 3 | 80 % Takt | ≤ 85 % / ≤ 95 % | 10 % | 1,30 m/s |

---

## 5. Lots (Batch) & Amortissement des Tâches Hors-Cycle

Implémentation : `offCycleUnitSec` et `offCycleOccurrencesPerPiece` (`src/engine/statistics.ts`).

Pour une tâche hors-cycle de durée $D$ (`frequencyConfig.manualDurationSec` si $> 0$, sinon LRT des observations vidéo/live avec `minRepeats` plafonné à 2, surchargé par `manualLrtOverrideSec` si $\ge 0$, sinon repli Basic MOST `parseBasicMost(op.mostCode).sec` si $D \le 0$) :

| Mode de fréquence | Temps amorti par pièce ($s/\text{pc}$) | Occurrences par pièce |
| --- | --- | --- |
| `every_x_pieces` (toutes les $X$ pièces) | $D / \max(1, X)$ | $1 / \max(1, X)$ |
| `per_changeover` (lot de taille $X$) | $D / \max(1, X)$ | $1 / \max(1, X)$ |
| `per_time_interval` (toutes les $I$ secondes) | $(D \times \text{Takt}) / \max(1, I)$ | $\text{Takt} / \max(1, I)$ |

---

## 6. Yamazumi, Équilibrage de Ligne & Simulation Kaizen

Implémentation : `src/engine/yamazumi.ts`.

### 6.1 Indicateurs d'équilibrage
Soient $N$ barres actives (hors colonne support *Off-Station*) de charges $L_1, \dots, L_N$ et le goulot $B = \max_j L_j$ :
- **Line Balance Efficiency (LBE)** :
  $$\text{LBE}\% = \frac{\sum_{j=1}^{N} L_j}{N \times B} \times 100$$
- **Effectif théorique (*Headcount*)** :
  $$H_{\text{brut}} = \frac{\sum T_{\text{manuel}}}{\text{Takt}}, \qquad H = \lceil H_{\text{brut}} \rceil$$

### 6.2 Règle de réduction `%` strictement sur la partie Muda / NVA (`computeOpKaizen`)
Afin de respecter la discipline Lean (on n'écourte pas arbitrairement la Valeur Ajoutée pure par un simple pourcentage) :
- **Opération `VA`** : le pourcentage `reductionPct[op]` et le simulateur global `mudaReductionPct[tag]` s'appliquent **uniquement à la variation / Muda** (`afterVariation`). Le temps VA de base (`afterBase`) reste intact (seul un `targetTime` explicite ou une action PDCA directe liée à l'opération peut modifier la base VA, ex. outillage/montage).
- **Opération `NNVA`, `MUDA` ou `off_cycle`** : la réduction porte sur l'intégralité de la durée non-VA.
- **Opération `MACHINE`** : non affectée par la réduction Muda `%` (modifiable uniquement via temps cible explicite ou PDCA directe).

### 6.3 Découpage en 2 tâches nommées (`KaizenSplit`)
Une opération peut être scindée en 2 sous-tâches nommées (`part1Name`, `part2Name`) avec répartition $f_2 \in [1\%, 99\%]$ affectée à une barre cible et $f_1 = 1 - f_2$ conservée sur la barre d'origine.

### 6.4 Temps masqué sur temps machine (`maskedByMachineOpId`)
Une opération manuelle cyclique marquée comme exécutée en **temps masqué** pendant une opération `MACHINE` $M$ de durée $T_M$ sur le même poste :
- **Vue Station (Yamazumi & SWCT)** : la charge masquée $T_{\text{mask}}$ ne s'ajoute pas au cycle poste tant que $\sum T_{\text{mask}} \le T_M$. Le cycle poste vaut $\max(T_M, \sum T_{\text{mask}})$ ; seul l'éventuel dépassement $\max(0, \sum T_{\text{mask}} - T_M)$ s'ajoute au cycle station.
- **Vue Opérateur** : la tâche reste intégralement comptabilisée dans la charge manuelle de l'opérateur (l'opérateur travaille effectivement pendant le cycle machine).

### 6.5 Duplication de poste en parallèle (`stationParallel[stationId] = N`)
Dupliquer un poste en $N \in \{1, 2, 3, 4\}$ postes identiques travaillant en parallèle avec une configuration d'opérations liée divise le temps de cycle effectif par pièce par $N$ :
$$T_{\text{eff}} = \frac{T_{\text{op}}}{N}$$
Cette division est propagée de façon cohérente dans **Yamazumi**, **Shojinka (`1 → N`)**, **Gantt SWCT**, **PERT**, **Mini-VSM** et **Capacité**.

---

### 6.x Masquage machine en régime établi (2e pièce et suivantes)
Appliqué en vue Station **et** Opérateur (Actuel et Futur ; en vue Opérateur, seule la machine pilotée avec opérations masquées s'affiche automatiquement). Les opérations masquées placées avant la machine (pièce $n+1$) et après la machine (pièce $n$) partagent la même fenêtre machine $M$ :
- Pour chaque opération masquée $i$ de ratio $r_i = 1/K_i$ (ou surcharge Kaizen `maskedOverrides` en simulation) : $\text{parallelAsk}_i = \text{base}_i \cdot r_i$, part séquentielle $\text{seq}_i = \text{base}_i \cdot (1 - r_i)$.
- Superposition dans la fenêtre machine hachurée : $\text{maskedPart}_i = \min(\text{parallelAsk}_i, \max(0, M - \text{used}))$ ; tout dépassement $\text{overflow}_i = \text{parallelAsk}_i - \text{maskedPart}_i$ s'empile au-dessus de la machine.
- **Attente machine** : $\text{machineWait} = \max(0, M - \sum \text{parallelAsk}_i)$, affichée en gris dans la hauteur machine et incluse dans le temps de cycle.
- Temps de cycle de la barre : $\text{Total} = \text{nonMasqué} + \sum \text{seq}_i + \max(M, \sum \text{parallelAsk}_i) + \text{horsCycle} + \text{variation}$.
- Une observation `maskedOnce` est masquée ponctuellement (exclue du temps occupé opérateur dans le Gantt observé). Hypothèse : le masquage en simulation ne modifie jamais `project.observations`.


## 7. Stations Partagées (« Baton Zones ») & Shojinka (`1 → N`)

### 7.1 Stations partagées — « Baton Zones » (`Station.sharedOperatorIds`)
Une station configurée avec $\ge 2$ opérateurs éligibles constitue une **zone de relais (Baton Zone)** où la tâche est réalisée par l'opérateur éligible ayant le plus de temps disponible.
- **Algorithme `autoBalanceSharedZones`** (`src/engine/yamazumi.ts`) :
  1. Calcule la charge fixe de chaque opérateur sur les tâches non partagées.
  2. Parcourt les tâches des stations partagées dans **l'ordre topologique PERT**.
  3. Pour chaque tâche $op$, détermine le rang minimal autorisé $\text{minRank} = \max\{\text{rank}(\text{opérateur}(p))\}$ sur tous les antécédents $p$ **non découplés par un buffer WIP**.
  4. Affecte $op$ à l'opérateur éligible de rang $\ge \text{minRank}$ ayant la charge cumulée la plus faible.
  - **Propriété garantie** : aucune violation de précédence PERT n'est introduite par l'auto-équilibrage.

### 7.2 Scénarios modulables Shojinka (`generateStaffingScenarios`)
Pour chaque effectif $k = 1 \dots N_{\max}$, les opérations (triées en **ordre topologique PERT** et pondérées par leurs temps Kaizen Futurs divisés par `stationParallel`) sont partitionnées en $k$ blocs contigus minimisant le goulot maximal via **programmation dynamique exacte** ($O(k \cdot n^2)$) :
$$\text{dp}[g][i] = \min_{0 \le j < i} \max\!\Big(\text{dp}[g-1][j],\ \sum_{r=j}^{i-1} w_r\Big)$$
Le Takt cible de chaque scénario est initialisé à $\lceil B_k \times 10 \rceil / 10$ et reste librement éditable.

---

## 8. Diagramme PERT / CPM, Blocage & Levée par Buffer WIP

Implémentation : `src/engine/pert.ts`.

### 8.1 Graphe d'antériorité (DAG) & prévention de cycle
Chaque opération cyclique peut déclarer une liste `predecessorIds` ($A \to B$ signifiant « $B$ ne peut pas démarrer avant la fin de $A$ »). Avant tout ajout d'arête $A \to B$, un parcours en profondeur (`wouldCreateCycle`) vérifie que $B$ n'est pas déjà un ancêtre de $A$.

### 8.2 Calcul CPM (Passes Avant / Arrière)
Sur l'ordre topologique de Kahn (`topologicalSortOps`) :
- **Passe avant** (dates au plus tôt) :
  $$\text{ES}(v) = \max_{u \in \text{Pred}(v)} \text{EF}(u) \quad (0 \text{ si sans antécédent}), \qquad \text{EF}(v) = \text{ES}(v) + d(v)$$
- **Durée du projet (Chemin Critique)** : $D_{\text{CP}} = \max_v \text{EF}(v)$.
- **Passe arrière** (dates au plus tard) :
  $$\text{LF}(u) = \min_{v \in \text{Succ}(u)} \text{LS}(v) \quad (D_{\text{CP}} \text{ si sans successeur}), \qquad \text{LS}(u) = \text{LF}(u) - d(u)$$
- **Marge totale (*Slack*) & Criticité** :
  $$\text{Slack}(v) = \text{LS}(v) - \text{ES}(v), \qquad \text{Critique}(v) \iff \text{Slack}(v) \le 10^{-4}\ \text{s}$$

### 8.3 Levée automatique du blocage par Buffer WIP (`isDecoupledByBuffer`)
En **flux pièce-à-pièce strict**, $B$ doit attendre la fin de $A$. En revanche, si un **buffer WIP actif** (`effectiveWipAvg > 0`, résolu par `resolveEffectiveBuffers(project, future)` dans `src/engine/buffers.ts`) est placé immédiatement après $A$ (`afterOperationId === A`) ou entre la station de $A$ et celle de $B$ (`fromStationId === st(A)` et `toStationId === st(B)`), l'opérateur aval traite en régime établi la pièce $N-1$ stockée dans le buffer pendant que l'opérateur amont traite la pièce $N$ :
- Le blocage temps réel dans le **Gantt SWCT** est **levé** (badge `[WIP: Buffer]`).
- L'alerte de violation dans **Yamazumi** est **levée** sur ce lien.
- En **Mode Simulation (`future = true`)**, l'ajout d'un `simBuffer` ou une hausse de WIP lève le blocage ; inversement, la suppression virtuelle (`vsmBufferOverrides[id] = null`) ou un WIP simulé à `0` réactive le blocage PERT/SWCT sans jamais modifier `project.buffers`. De même, toute édition des liens de précédence en Simulation est isolée dans `kaizen.simPredecessors` (sans altérer `project.operations`, avec bouton `↺ Reset Sim PERT` et propagation vers `computePert`, `checkPrecedenceViolations` et `standardGantt`) et `computePert(..., { future: true })` intègre le multiplicateur pondéré des variantes Mixed-Model.
- Dans l'onglet **PERT**, l'utilisateur peut basculer instantanément entre la vue **Logical (1-piece)** (blocage strict) et **Buffered (lift WIP block)** (régime établi avec buffers).

---

## 9. Gantt Observé & Tableau de Combinaison de Travail Standard (SWCT)

Implémentation : `src/engine/gantt.ts`.
- **Gantt Observé (A)** : partitionnement glouton en sous-pistes (`packRows`) sans recouvrement, calcul du temps occupé fusionné (`mergedBusy`) et glisser-déposer temporel avec Undo/Redo.
- **SWCT Standard (B)** : pré-indexe les fenêtres `MACHINE` et les tâches masquées (pré- ou post-machine, modèle steady-state 2e pièce) en **Pass 1**, puis ordonnance les opérations en ordre topologique PERT en **Pass 2** (`computeOpKaizen`, `splits`, `moves` isolés par vue, `simSteps`, `variants`, parallélisme `×N`). Les tâches masquées s'enchaînent séquentiellement à l'intérieur de la fenêtre `MACHINE` (sans aucun chevauchement avec les tâches manuelles non masquées), et une barre d'attente ambre `⏳ Wait` de durée $\max(0, \text{predReady} - \text{clock})$ est insérée pour tout antécédent PERT non découplé par un buffer WIP actif (`isDecoupledByBuffer(..., future)`).

---

## 10. Diagramme Spaghetti, Routage A* & Temps de Marche

Implémentation : `src/engine/spaghetti.ts`.
- **Grille d'atelier** : cellules carrées de côté $c = 0.25\ \text{m}$ (métrique) ou $c = 0.3048\ \text{m}$ (impérial 1 ft).
- **Routage en allées (A\*)** : recherche du plus court chemin en **8-connexité** sur la grille (pas orthogonal $1$, diagonal $\sqrt{2}$, **interdiction stricte de couper un coin d'obstacle**) entre les cellules d'accès (`top / bottom / left / right / center`) avec heuristique octile admissible :
  $$h(p, g) = \max(|\Delta x|, |\Delta y|) + (\sqrt{2} - 1)\min(|\Delta x|, |\Delta y|)$$
  En cas d'isolement complet par des obstacles, bascule sur la ligne droite euclidienne avec incrément de l'indicateur `blockedPaths`.
- **Routage ligne droite** : distance euclidienne $d = c \cdot \sqrt{\Delta x^2 + \Delta y^2}$.
- **Trajets hors-cycle** : aller-retour (`origine → destination → origine`) pondéré par `occurrencesPerPiece`.
- **Conversion en temps de marche** (vitesse configurable `walkingSpeedMps`, défaut $1.2\ \text{m/s} \approx 4.32\ \text{km/h}$) :
  $$t_{\text{marche/pc}} = \frac{d_{\text{total/pc}}}{v_{\text{marche}}}, \qquad t_{\text{marche/shift}} = \frac{d_{\text{shift}}}{v_{\text{marche}}}$$
- **Mode Simulation (`future: true`)** : substitue `kaizen.layoutBlocks` aux blocs mesurés (sans modifier `project.layout.blocks`), applique les transferts Yamazumi / Water Spider / élimination Muda et déduit les cartes PDCA marche actives (ciblées par corridor `simLink.refId` ou globales, sans double comptage avec `layout-sim`), propagé dans Overview, SOP, Paramétrage, Diff T0/T1 et Excel.

---

## 11. Mini-VSM, Encours (WIP) & Loi de Little

Implémentation : `src/engine/vsm.ts` et `src/engine/buffers.ts`.
- **Boîtes processus** : regroupement séquentiel des opérations cycliques par couple `(station, opérateur)`, découpé dynamiquement à chaque emplacement `afterOperationId` d'un buffer actif. En mode Simulation, intègre les nouvelles étapes `kaizen.simSteps`, les `moves` / `splits` Yamazumi, `kaizen.simTaktSec` ou le Takt de scénario actif et l'absorption en régime établi des opérations masquées derrière une machine dans la même boîte ($\text{box.total} = \text{manuel} + \text{machine} - \text{masqué absorbé}$).
- **Isolation totale des buffers en Simulation (`resolveEffectiveBuffers`)** : `project.buffers` n'est jamais modifié en Simulation. Les modifications de nom, placement (`afterOperationId`), bornes `Min/Avg/Max`, capacité, lot de transfert ou suppression virtuelle (`null`, restaurable en 1 clic) sont isolées dans `kaizen.vsmBufferOverrides`, les surcharges de WIP rapide dans `kaizen.vsmWipOverrides`, les nouveaux buffers dans `kaizen.simBuffers` (créables depuis le tableau ou le bouton rapide `＋` inter-boîtes `.svg-no-export` exclu des exports PNG) et les réductions PDCA `vsmEffect` peuvent cibler tout buffer mesuré ou simulé :
  $$T_{\text{attente}} = \text{WIP}_{\text{eff}} \times P \qquad \big(P \in \{\text{Takt},\ \text{Bottleneck}\}\big)$$
- **Croisement PERT × Stations & branches convergentes** : lorsque des prédécesseurs PERT sont définis (`effectivePredecessors`), les dépendances sont contractées sur les boîtes VSM distinctes avec réduction transitive (les opérations parallèles internes à une même station restent dans la même boîte). Si des branches parallèles convergent vers une boîte d’assemblage (`hasBranches = true`), la VSM les affiche en couloirs horizontaux, rattache chaque buffer à sa branche (`afterBoxIndex → toBoxIndex`), et calcule le **Lead Time** et le **PCE** sur le **chemin critique** $\pi^*$ (tout en conservant le travail cumulé total `totalProcessSec` et le `Total WIP` global) :
  $$\text{Lead Time} = \max_{\text{chemin } \pi} \left(\sum_{b \in \pi} T_{\text{process}}(b) + \sum_{j \in \pi} T_{\text{attente}}(j)\right), \qquad \text{PCE}\% = \min\!\left(100,\ \frac{\sum_{b \in \pi^*} T_{\text{VA}}(b)}{\text{Lead Time}} \times 100\right)$$
- **Scénarios What-If interactifs & + PDCA WIP** : `applySimVsmHalfWip` ($\text{WIP} / 2$) et `applySimVsmOnePiece` ($\text{WIP} \le 1$) couvrent uniformément tous les buffers actifs (mesurés non supprimés + `simBuffers`) et les actions `+ PDCA` sont disponibles sur les buffers ajoutés, modifiés ou supprimés en Simulation.

---

## 12. Takt Time, TRS/OEE & Capacitaire Modulable par Shift

Implémentation : `src/engine/capacity.ts`.

### 12.1 Takt Time & Temps Net d'Ouverture
$$T_{\text{net/shift}} = \max(0,\ \text{shiftGrossMin} - \text{plannedBreaksMin}) \times 60$$
- Mode **calculé** : $\text{Takt} = \frac{T_{\text{net/shift}}}{\text{Demande par shift}}$ (avec conversion automatique depuis demande par shift, jour, semaine ou année selon le régime actif).
- **Cycle cible** : $T_{\text{cible}} = \text{Takt} \times \frac{\text{targetCyclePct}}{100}$.

### 12.2 Extrapolation multi-équipes (`1×8` à `5×8`)
Pour un cycle goulot $C > 0$ et un facteur $\text{OEE} = \text{clamp}(\text{oeePct}, 0, 100) / 100$ :
$$\text{Pcs/shift}_{\text{net}} = \frac{T_{\text{net/shift}}}{C} \times \text{OEE}, \qquad \text{Pcs/semaine}_{\text{net}} = \text{Pcs/shift}_{\text{net}} \times \text{shiftsPerWeek}$$
$$\text{Pcs/an}_{\text{net}} = \text{Pcs/semaine}_{\text{net}} \times \text{workingWeeksPerYear}, \qquad \text{Util.}\% = \frac{\text{Demande/semaine}}{\text{Pcs/semaine}_{\text{net}}} \times 100$$

### 12.3 Modulation par shift (`computeShiftModulatedCapacity`)
Pour un régime comportant $S$ shifts par jour (ex. Matin / Après-midi / Nuit en `3×8`), chaque shift $k \in \{1 \dots S\}$ peut exécuter un **scénario Yamazumi distinct** (effectif $H_k$, cycle goulot $C_k$) :
$$\text{Pcs/jour}_{\text{net}} = \sum_{k=1}^{S} \frac{T_{\text{net/shift}}}{C_k} \times \text{OEE}, \qquad \text{Ops/jour} = \sum_{k=1}^{S} H_k$$
$$\text{Pcs/semaine}_{\text{net}} = \text{Pcs/jour}_{\text{net}} \times \frac{\text{shiftsPerWeek}}{S}$$

### 12.4 Bandes de statut configurables
- **Meets demand** (vert) : $\text{Util.}\% \le \text{capacityMeetsPct}$ (défaut `90 %`)
- **Near limit** (ambre) : $\text{capacityMeetsPct} < \text{Util.}\% \le \text{capacityNearPct}$ (défaut `100 %`)
- **Over capacity** (rouge) : $\text{Util.}\% > \text{capacityNearPct}$
- **n/a** : lorsque $C \le 0$ ou $\text{Pcs/semaine}_{\text{net}} \le 0$ (affiché `—`).

---

## 13. Taille d'Échantillon ILO/Student, Outliers & Basic MOST

Implémentation : `src/engine/statistics.ts` et `src/engine/timeFormat.ts`.

### 13.1 Adéquation statistique de l'échantillon ($N_{\text{req}}$)
Pour une série d'observations valides de moyenne $\bar{x}$, d'écart-type échantillon $s$ ($n - 1$ degrés de liberté), un niveau de confiance configurable ($90\%, 95\%, 99\%$) et une erreur relative cible $e = \text{clamp}(\text{targetPrecisionPct}, 0.5, 50) / 100$ (défaut $\pm 5\%$) :
- Si $n < 2$ : $N_{\text{req}} = 5$, $\varepsilon_{\text{obtenu}} = 0\%$ et `sampleSufficient = false`.
- Si $n \ge 2$ et ($\bar{x} \le \varepsilon$ ou $s \le \varepsilon$) : temps constant $\implies N_{\text{req}} = 2$ et `sampleSufficient = true`.
- Sinon :
$$N_{\text{req}} = \text{clamp}\!\left(\left\lceil \left(\frac{t_{\alpha/2,\ n-1} \cdot s}{e \cdot \bar{x}}\right)^2 - 10^{-9} \right\rceil,\; 2,\; 10\,000\right), \qquad \varepsilon_{\text{obtenu}}\% = \frac{t_{\alpha/2,\ n-1} \cdot s}{\sqrt{n} \cdot \bar{x}} \times 100$$
Le statut `sampleSufficient` est vrai si $n \ge N_{\text{req}}$. L'indice $t_{\alpha/2,\ \nu}$ suit la table exacte de Student-t avec convergence vers $z_{\alpha/2}$ au-delà de $\nu = 30$.

### 13.2 Détection des observations aberrantes (Tukey IQR + Test de Grubbs)
Évaluée dès que $n \ge 4$ (`detectOutlierIndices`), une observation $x_i$ est signalée aberrante si elle vérifie au moins un des deux critères suivants :
- **Critère de Tukey** ($\text{IQR} = Q_3 - Q_1 > \varepsilon$) : $x_i < Q_1 - 1.5\cdot\text{IQR} - \varepsilon$ ou $x_i > Q_3 + 1.5\cdot\text{IQR} + \varepsilon$.
- **Critère bilatéral de Grubbs ($\alpha = 0.05$, $s > \varepsilon$)** : $|x_i - \bar{x}| / s > G_{\text{crit}}(n)$. L'utilisateur peut exclure en 1 clic les observations signalées dans *Variations & Mudas*.

### 13.3 Surcharges par opération, Chronomètre Live autonome & Basic MOST
- Chaque opération manuelle accepte des surcharges optionnelles `ratingPctOverride` et `pfdPctOverride` primant sur la méthodologie globale (toujours ignorées pour les opérations `MACHINE`).
- **Mode Chronomètre Gemba Live autonome (`#view-live`) & comportement de capture par défaut** : espace dédié totalement découplé des fichiers vidéo (`isLiveStopwatch = true`, `durationSec = 0`) permettant de créer des sessions Live sur un projet vierge (0 vidéo), d'ajouter des étapes à chaud et de chronométrer directement au poste pour alimenter Gantt, Yamazumi et Statistiques (et inversement de lancer le chrono Live sur une tâche SMED). Les réglages par défaut sont indépendants entre les deux modes : en **Étude Vidéo** (`#view-phase1`), `autoChain = false` (pas d'enchaînement automatique involontaire) et `autoPause = true` (*Auto-Pause on Stop* actif par défaut à l'arrêt de chaque mesure) ; en **Chronomètre Live** (`#view-live`), `liveAutoChain = true` reste actif par défaut sans pause automatique.
- **Temps prédéterminés Basic MOST** : le parseur `parseBasicMost(code)` décode la syntaxe standard (*General/Controlled/Tool Move* — symboles `A, B, G, M, X, I, P, T, W, K, F, S, U` suivis d'un indice, insensible aux espaces/casse, avec multiplicateurs `(…)*k` et `X2*k`), somme les indices pondérés et convertit automatiquement en TMU puis en secondes (fournissant aussi la référence `LRT = Moyenne = Médiane = Min` si $n = 0$) :
  $$\text{TMU} = 10 \times \sum_{k} (\text{indice}_k \cdot \text{mult}_k), \qquad t_{\text{sec}} = \text{TMU} \times 0.036$$

---

## 14. Atelier SMED 4 Étapes, Pit-Crew, Lot EPEI & Hub Master PDCA

Implémentation : `src/engine/smed.ts`, `src/engine/pdca.ts`, `src/components/phase2/SmedView.tsx` (*2. Analyse*) et `src/components/phase2/PdcaView.tsx` (*3. PDCA*).

### 14.1 Séparation Interne (IED) / Externe (OED) & Ordonnancement Pit-Crew
Sur les opérations de changement de série (`scope === 'off_cycle'` avec mode `'per_changeover'` ou `smedType` renseigné) — mesurées directement sous **Vidéo** ou **Chronomètre Live** (badge `Measured (n=…)`) ou estimées manuellement :
1. **État séquentiel initial** : somme des tâches exécutées séquentiellement par 1 régleur machine arrêtée, $T_{\text{seq}} = \sum_i d_i^{\text{avant}}$.
2. **Séparation IED / OED via cartes PDCA (`smedEffect`)** : la classification baseline (`op.smedType`, `op.smedCrewIndex`) reste intacte ; en Simulation, chaque action PDCA active portant `smedEffect` (`'externalize' | 'parallelize' | 'streamline'`) bascule la tâche en **Externe (`OED`)** hors arrêt ($T_{\text{ext}} = \sum_{i \in \text{OED}} d_i^{\text{après}}$) ou l'affecte aux voies **Internes (`IED`)** multi-équipes.
3. **Parallélisation Multi-Opérateurs (Pit-Crew $1 \dots K$)** : chaque tâche interne assignée à l'équipe `crewIndex` s'empile séquentiellement dans la voie de son équipe :
   $$T_{\text{IED}}^{\text{avant}} = \max_{k \in \{1 \dots K\}} \sum_{i \in \text{IED}_k^{\text{base}}} d_i^{\text{avant}}, \qquad T_{\text{IED}}^{\text{après}} = \max_{k \in \{1 \dots K\}} \sum_{i \in \text{IED}_k^{\text{futur}}} d_i^{\text{après}}, \qquad \Delta T_{\text{SMED}} = \max\!\left(0,\; T_{\text{seq}} - T_{\text{IED}}^{\text{après}}\right)$$
4. **Réduction de taille de lot (EPEI)** : à partir de la taille de lot initiale $Q_{\text{avant}}$ (`max(piecesInterval)`, défaut `100`), le lot recommandé évolue proportionnellement à l'arrêt machine restant :
   $$Q_{\text{après}} = \max\!\left(1,\; \text{round}\!\left(Q_{\text{avant}} \times \frac{T_{\text{IED}}^{\text{après}}}{T_{\text{seq}}}\right)\right)$$

### 14.2 Consolidation Centrale PDCA & Payback CapEx (`evaluatePdcaPortfolio` & `evaluatePdcaAction`)
Pour garantir **zéro double comptage** entre améliorations simultanées sur plusieurs modules (`muda`, `yamazumi`, `pert`, `smed`, `spaghetti`, `vsm`, `ergo`, `capacity`, `general`), le moteur `pdca.ts` évalue :
- **Impact marginal par carte (`evaluatePdcaAction`)** : différence exacte entre l'état du portefeuille *avec* l'action $a$ activée et *sans* l'action $a$ ($\Delta C_a$, $\Delta \text{BN}_a$, $\Delta \text{SMED}_a$, $\Delta \text{Lead}_a$, $\Delta \text{WIP}_a$, ROI annuel marginal et Payback individuel).
- **Portefeuille global consolidé (`evaluatePdcaPortfolio`)** : avec un coût horaire main-d'œuvre $C_{\text{MO}}$, un coût horaire d'arrêt machine $C_{\text{arrêt}}$, $F_{\text{SMED}}$ changements/semaine et $W$ semaines ouvrées/an :
  $$\text{Économies MO/an} = \frac{\max(0, M_{\text{avant}} - M_{\text{après}}) \times D_{\text{annuelle}}}{3600} \times C_{\text{MO}}, \qquad \text{Économies SMED/an} = \frac{\Delta T_{\text{SMED}} \times F_{\text{SMED}} \times W}{3600} \times C_{\text{arrêt}}$$
  $$\text{Économies}_{\text{totales}} = \text{Économies MO/an} + \text{Économies SMED/an}, \qquad \text{Bénéfice net An 1} = \text{Économies}_{\text{totales}} - \sum \text{CapEx}_{\text{PDCA actifs}}, \qquad \text{Payback (mois)} = \frac{\text{CapEx}}{\text{Économies}_{\text{totales}}} \times 12$$

---

## 15. Yamazumi Mixed-Model & Auto-Équilibrage Sous Contraintes (RPW + PERT)

Implémentation : `src/engine/yamazumi.ts`.

### 15.1 Analyse Mixed-Model multi-variantes
Soit $\{V_1, \dots, V_m\}$ les variantes de produits caractérisées par leur part de mix `mixPct` et leurs multiplicateurs par opération $\mu_{v,op} \ge 0$ (ex. $0$ = option absente, $1.4$ = +40 % de charge) :
- **Mode pondéré (`weighted`)** : $\bar{\mu}_{op} = \frac{\sum_v \text{mix}_v \cdot \mu_{v,op}}{\sum_v \text{mix}_v}$.
- **Mode pire cas (`peak`)** ou variante isolée : $\mu_{op} = \max_v \mu_{v,op}$ ou $\mu_{v^*,op}$.
- **Enveloppe Min–Max** : pour chaque barre Yamazumi, les moustaches tracent $\min_v T_{\text{barre}}(v)$ et $\max_v T_{\text{barre}}(v)$ afin de détecter immédiatement les pics d'engorgement cachés par la moyenne pondérée.

### 15.2 Auto-équilibrage Ranked Positional Weight (RPW) respectant PERT & Monuments
L'algorithme `autoBalanceRpw` résout l'équilibrage multi-opérateurs/stations sans briser ni le graphe d'antécédence ni les équipements fixes :
1. Calcule le **poids positionnel** de chaque tâche cyclique : $W_{\text{RPW}}(u) = d(u) + \sum_{v \in \text{successeurs}(u)} d(v)$.
2. Maintient l'ensemble des tâches prêtes (tri topologique de Kahn sur le DAG PERT) et dépile par $W_{\text{RPW}}$ décroissant.
3. Les tâches taguées `fixedStation` (monuments machines fixes) conservent impérativement leur poste/opérateur d'origine ; les délégations hors-cycle existantes vers un **Water Spider (`ws-*`)** ou une barre virtuelle sont préservées ; les autres tâches sont affectées au premier poste respectant la borne inférieure $\max_{p \in \text{pred}(u)} \text{poste}(p)$ et la borne supérieure des successeurs fixes, en privilégiant le premier poste sous Takt puis le poste le moins chargé.

---

## 16. Ergonomie REBA / RULA & Exposition Pondérée

Implémentation : `src/engine/ergonomics.ts`.
- **Scoring déterministe REBA (1..15)** selon Hignett & McAtamney (2000) à partir des scores posturaux Groupe A (tronc `1..5`, cou `1..3`, jambes `1..4` via table 3D `REBA_TABLE_A` + charge `0..3`) et Groupe B (bras `1..6`, avant-bras `1..2`, poignet `1..3` via table 3D `REBA_TABLE_B` + prise `0..3`), croisés dans `REBA_TABLE_C` puis majorés de l'activité (`0..3`). Seuils : `1` négligeable, `2–3` faible, `4–7` moyen, `8–10` élevé, `11–15` très élevé. Dans Yamazumi (`#table-ergo-ops`), des presets postures 1-clic et un éditeur 9 facteurs permettent le scoring interactif et le transfert `+ PDCA Ergo`.
- **Scoring déterministe RULA (1..7)** selon McAtamney & Corlett (1993) combinant les scores posturaux + activité + charge Groupe A (`1..8`) et Groupe B (`1..7`) via `RULA_TABLE_C`.
- **Exposition Yamazumi (`computeYamazumiErgo`)** : calcule pour chaque barre le **REBA moyen pondéré par la durée des tâches** $\frac{\sum d_i \cdot \text{REBA}_i}{\sum d_i}$, le pic maximal et la durée cumulée d'exposition critique ($\text{REBA} \ge 8$), et déclenche l'alerte `warning` dès que `peakReba >= 8` ou `timeWeightedReba >= 6`.

---

## 17. Standard Work (SOP/SWS), Floutage Privacy & Comparateur T0/T1

- **Fiches SOP TWI & Standardized Work Sheet (`StandardWorkSopView.tsx`, `videoSnapshot.ts`)** : capture opération-dépendante côté client (`captureOperationSnapshot` : seek vidéo hors-écran si un fichier vidéo est lié, scène active ou diagramme atelier généré sur canvas ; plus `readImageFileSnapshot` par upload photo, max `720 px`, encodage `WebP` 0,78 / repli `PNG`), pastilles d'annotation numérotées (`SopAnnotation`), édition des points clés (*How / Why / Safety / Quality / Tools*), gouvernance documentaire (`Draft` / `Reviewed` / `Approved`, version, auteur, relecteur, date d'effet) et vue plancher SWS combinant le circuit Spaghetti aux symboles de contrôle.
- **Floutage irréversible côté client (`privacyBlur.ts`)** : mosaïque par blocs $14 \times 14\ \text{px}$ (zone standard 1-clic ou rectangle interactif tracé à la souris sur la photo SOP) appliquée directement dans le canvas avant sérialisation — les pixels d'origine sont détruits localement avant toute sauvegarde JSON.
- **Comparateur T0 vs T1 (`studyDiff.ts`, `CompareView.tsx`)** : compare État Mesuré vs Simulation active, un JSON de simulation précédente ou deux études `.timestudy.json` (appariement par ID puis nom normalisé), avec basculeurs Mesuré / Simulation indépendants par côté et accès direct `#btn-pdca-open-diff` depuis l'onglet PDCA, sur **8 KPIs** (dont le temps d'arrêt SMED / changement de série), et calcule $\Delta$, $\Delta\%$ et **taux de réalisation Kaizen (%)** par opération et par KPI.

---

## 18. Hypothèses Fondamentales, Limites & Domaine de Validité

| Domaine | Hypothèse retenue | Limite / Précaution d'usage |
| --- | --- | --- |
| **Chronométrage** | Durées indépendantes et stationnaires au sein d'une étude ; 1 vidéo (ou session Chronomètre Live autonome) = repère temporel continu. | Les effets d'apprentissage sur très longues séries ne sont pas modélisés par courbe de Wright. |
| **Allure & PFD** | Allure & PFD globaux sur les tâches manuelles avec surcharge locale optionnelle par opération ; toujours exclus des temps `MACHINE`. | Pour les tâches à cycle machine mixte, scinder la part manuelle et la part automate. |
| **Temps masqué** | Une tâche manuelle masquée démarre au début du temps machine associé et absorbe jusqu'à $T_M$. | Ne modélise pas les micro-synchronisations internes au milieu d'un cycle automate. |
| **Postes parallèles (`×N`)** | $N$ postes identiques parfaitement symétriques (cadence divisée par $N$). | Ne modélise pas la perte d'équilibrage si les $N$ postes ont des machines de vitesses différentes. |
| **PERT, RPW & Buffers** | Un buffer de $\text{WIP}_{\text{avg}} > 0$ suffit à découpler le régime établi entre $A$ et $B$. | En phase de démarrage/vidange de ligne (*transient*), le flux reste soumis au PERT logique 1-pièce. |
| **SMED & EPEI** | Le temps machine utile gagné sur l'arrêt interne est converti linéairement en réduction de lot minimal ou heures de production. | La saturation commerciale du goulot et le coût de stockage des en-cours supplémentaires sont supposés exogènes. |
| **Ergonomie REBA/RULA** | Scores posturaux évalués par l'ingénieur sur la posture la plus contraignante ou représentative de l'opération. | Ne remplace pas une analyse biomécanique par capture de mouvement 3D sur postures transitoires complexes. |
| **Spaghetti A\*** | Déplacement 8-directions (heuristique octile, sans coupe d'angle sur obstacles ; repli ligne droite signalé si chemin bloqué) à vitesse constante `walkingSpeedMps`. | Les accélérations, virages et encombrements dynamiques entre opérateurs ne sont pas simulés. |
| **Confidentialité / Stockage** | 100 % navigateur (IndexedDB + File System Access API Chrome/Edge) + floutage irréversible local des vignettes SOP. | Les vidéos ne sont jamais dupliquées dans le JSON (seul le nom de fichier est référencé ; reconnexion unitaire ou par lot multi-vidéos en 1 clic). |

---

## 19. Protocole de Validation, Simulations & Métriques de Fiabilité

L'application est validée à chaque évolution via GitHub Actions (`CI` + `Deploy to GitHub Pages`) et une batterie à **6 niveaux** (voir aussi [`AGENTS.md`](../AGENTS.md), [`ARCHITECTURE.md`](ARCHITECTURE.md) et [`METHODOLOGIE_QUALITE_IHM_ET_TESTS.md`](METHODOLOGIE_QUALITE_IHM_ET_TESTS.md)) :

1. **Tests unitaires & composants (`vitest`)** :
   - Statistiques (comptage en pièces $N_{\text{pcs}} = \sum B_i$, amortissement cyclique, ancrages immuables `takeSeq`/`takeCode` sur >10 vidéos sans réutilisation après suppression, conservation lors des éditions/décalages/splits/sanitization, indicateur `inLrtCluster`, regroupement `(Muda + Note)` et isolation `mudaNotes`), LRT, repli Basic MOST / manuel quand $n=0$, Pareto, segments fragmentés, Allure/PFD global et par opération, adéquation ILO/Student ($N_{\text{req}}$), outliers IQR/Grubbs, unités TMU et parseur Basic MOST (`statistics.test.ts`).
   - Yamazumi, Kaizen Muda-only `%`, Splits, Masqué, Parallèle `×N`, Shojinka, Mixed-Model multi-variantes, auto-équilibrage RPW + PERT et préservation Water Spider (`yamazumi_gantt.test.ts`).
   - PERT/CPM, détection de cycles, blocage SWCT + levée par buffer WIP (y compris ajout/suppression isolés en Simulation), Baton Zones (`pert.test.ts`).
   - SMED 4 étapes, Pit-Crew multi-équipes, lot EPEI, simulation PDCA (`smedEffect` + action `muda_note` multi-opérations sur Pareto, Yamazumi, ROI dynamique & invariant Demo B `78 033 EUR/an`), ROI financier & Payback CapEx (`smed_roi.test.ts`, `pdca_engine.test.ts` incluant marginal vs portefeuille consolidé zéro double comptage).
   - Ergonomie REBA/RULA, exposition Yamazumi et comparateur T0 vs T1 à 8 KPIs (`ergonomics_diff.test.ts`).
   - Spaghetti A\*, Mini-VSM (`buffers.ts`, isolation `vsmBufferOverrides`/`simBuffers`, découpe dynamique des boîtes, `vsmEffect` PDCA) & Loi de Little, Takt & Capacitaire multi-shifts modulable (`spaghetti_vsm.test.ts`, `capacity.test.ts`).
   - Export Excel 12 feuilles (`Take Code`, `Linked Muda Causes`), Import matrice `.xlsx/.csv`, Autosave dossier et workflows React par pilier (`phase1-capture.test.tsx`, `phase2-analyse.test.tsx`, `phase3-pdca-sim.test.tsx` couvrant Chrono Live sans vidéo + Gantt multi-pistes, 3 piliers / 16 vues, SMED unifié sous Vidéo/Live → Hub Master `3. PDCA`, immuabilité `#obs-take-code`, réutilisation `#obs-reuse-mudas`, `#table-muda-groups` PDCA unique, lecteur PiP multi-clips Grille `2×2` depuis Yamazumi, SOP, REBA, chargement **Demo A / Demo B**) (`export_storage.test.ts`, `matrixImport.test.ts`).
2. **Tests Métamorphiques (`metamorphic.test.ts`), Monte Carlo & Stress (`robustness.test.ts`, `audit_simulations.test.ts`)** :
   - Relations métamorphiques (`MR1`–`MR5`) + **1 000 usines aléatoires (`robustness.test.ts`)** testant **tous les moteurs** (incluant `computeSimulatedPareto` et cartes PDCA `muda_note` avec `mudaNotes` multi-tags) : 0 crash, 0 `NaN`/`Infinity`, conservation exacte du Pareto, $\text{LBE} \in [0, 100\%]$, $\text{PCE} \in [0, 100\%]$, $\text{Slack} \ge 0$.
   - **Torture test JSON corrompu** : boucles PERT `A ↔ B`, valeurs négatives/`NaN`/`Infinity`, références fantômes.
3. **Validation Navigateur Réel E2E, 10 Use Cases & Crash-Test Industriel IHM (`e2e-verify.mjs`, `e2e-scenarios.mjs`, `e2e-hmi-crash-test.mjs`)** :
   - **Smoke E2E 16 vues** (`npm run test:e2e`) : 0 erreur console/page, vérification `#muda-groups-panel` + lecteur PiP `Grille 2×2` depuis `#table-opstats`, et export `.xlsx` 12 feuilles.
   - **Simulation Intégrale 10 Use Cases E2E** (`npm run test:e2e:scenarios`) : WebM réel, Live Stopwatch autonome (0 vidéo) + Live Gantt, Layout → Spaghetti A\*, SMED Vidéo+Live → Hub Master `3. PDCA`, Mixed-Model/RPW, PERT/VSM, REBA/SOP Privacy Blur, Capacité, Diff & persistance IndexedDB (`0` requête réseau externe).
   - **Crash-Test Industriel EV-Pack Module 400V (`npm run test:crash`)** : 19 opérations / 11 cartes PDCA sur 8 modules sources (`ROI = 78 033 EUR/an`, goulot `180,3 s < 192,9 s` Takt, SMED `-57 %`), **32 balayages WCAG 2.2 AA** Light/Dark (`0` violation contraste, ARIA, cible ou débordement), benchmark GOMS-KLM/Fitts, tests adversariaux XSS/Fuzz, stress `100 ops / 1 500 obs` (`max = 818 ms`) et Chaos Monkey `80` actions.
