# Rapport de Correction des Démos Intégrées — Phase 1C (`DIFF_REPORT.md`)

- **Date** : `2026-12-31`
- **Trace Rouge (avant)** : `demo_remediation/2026-12-31/audit_before_red.json`
- **Trace Verte (après)** : `demo_remediation/2026-12-31/audit_after_green.json`
- **Critère GO** : `0 FATAL` sur les 8 démos, `0 IRRÉALISTE`, `0 INCOHÉRENT` non documenté, `100 % VARIABILITÉ_VOULUE` préservée.

---

## 1. Synthèse Rouge → Vert (8 Démos)

| Démo | Avant (Rouge) | Après (Vert) |
|---|---|---|
| **Demo A** (`demo-edrive-800v`) | `FATAL=0, INCOHÉRENT=7, IRRÉALISTE=2, VAR=6` | **`FATAL=0, INCOHÉRENT=0, IRRÉALISTE=0, VAR=6`** |
| **Demo B** (`demo-line-a`) | `FATAL=0, INCOHÉRENT=3, IRRÉALISTE=0, VAR=3` | **`FATAL=0, INCOHÉRENT=0, IRRÉALISTE=0, VAR=3`** |
| **Demo C** (`demo-ev-pack-400v`) | `FATAL=0, INCOHÉRENT=2, IRRÉALISTE=1, VAR=2` | **`FATAL=0, INCOHÉRENT=1 (DES T1 doc.), IRRÉALISTE=0, VAR=2`** |
| **Demo D** (`demo-giga-d`) | `FATAL=45, INCOHÉRENT=5, IRRÉALISTE=5, VAR=2` | **`FATAL=0, INCOHÉRENT=2 (DES doc.), IRRÉALISTE=0, VAR=2`** |
| **Demo E** (`demo-giga-e`) | `FATAL=4, INCOHÉRENT=10, IRRÉALISTE=3, VAR=1` | **`FATAL=0, INCOHÉRENT=2 (DES doc.), IRRÉALISTE=0, VAR=1`** |
| **Demo F** (`demo-giga-f`) | `FATAL=36, INCOHÉRENT=6, IRRÉALISTE=5, VAR=1` | **`FATAL=0, INCOHÉRENT=0, IRRÉALISTE=0, VAR=1`** |
| **Demo G** (`demo-giga-g`) | `FATAL=15, INCOHÉRENT=10, IRRÉALISTE=5, VAR=1` | **`FATAL=0, INCOHÉRENT=2 (DES doc.), IRRÉALISTE=0, VAR=1`** |
| **Demo H** (`demo-giga-h`) | `FATAL=13, INCOHÉRENT=10, IRRÉALISTE=3, VAR=1` | **`FATAL=0, INCOHÉRENT=2 (DES doc.), IRRÉALISTE=0, VAR=1`** |

---

## 2. Journal des Modifications (`Avant → Après → Justification métier`)

| Démo / Fichier | Avant (Rouge) | Après (Vert) | Justification métier |
|---|---|---|---|
| **Demo A** (`src/data/demoEDrive.ts`) | `ed-o9` et `ed-o12` : `0/14` obs chevauchent leur machine cible (`ed-o8`, `ed-o11`) | Horodatages placés dans la fenêtre machine `[start+1.0, start+1.0+dur]` | Une opération déclarée masquée (`maskedByMachineOpId`) doit réellement s'exécuter en temps masqué pendant le cycle machine. |
| **Demo A** (`src/data/demoEDrive.ts`) | `ed-pdca-smed-crew2/crew3/stream` : `simLink.refId` = `'crew2'/'crew3'/'streamline'` | `refId` = `'ed-sm2'`, `'ed-sm14'`, `'ed-sm10'` (+ `meta`) | Aligne les liens `simLink` SMED sur le contrat `SmedView` (`refId = opId`). |
| **Demo A** (`src/data/demoEDrive.ts`) | `nextTakeSeq` absent du builder brut ; description `~215 obs` et `3` groupes | `assignMissingTakeAnchors()` pré-appliqué (`nextTakeSeq=211`) ; description `210 obs` et `4` groupes | Garantit des ancres `takeSeq`/`takeCode` déterministes dès la construction et des comptages exacts. |
| **Demo B** (`src/data/demoProject.ts`) | `6` chevauchements `op3` (`pack` vs `inspect`), `takt` `mode:'direct'` `25s` vs `12000/sem` (`33.75s`), `nextTakeSeq` absent | Curseur `op3Cursor` sérialisé, `video.durationSec` dimensionnée, `mode:'calculated'` `16200/sem` (= `25.00 s` exact), `assignMissingTakeAnchors()` | Supprime les doubles saisies opérateur et aligne le Takt sur la formule Lean/ISO (`Temps net / Demande`, sans OEE). |
| **Demo C** (`src/data/demoEvPack.ts`) | `o8` : `0/5` obs chevauchent `o7` ; `nextTakeSeq` absent | `o8` placé dans la fenêtre `o7` ; `assignMissingTakeAnchors()` pré-appliqué | Cohérence terrain du temps masqué sur la soudeuse laser `o7` et ancres déterministes. |
| **Démos D–H** (`src/data/demoGigafactory/shared.ts`) | `113 FATAL` (`endSec > durationSec`) et `200+` chevauchements opérateur sur `main` et `smed` ; `0/10` chevauchement machine sur 21 ops masquées | Curseurs par opérateur `opCursor`, placement des ops masquées dans `cycleMachineWindow`, périodiques après cycliques, SMED séquentiel (`st += 20`), `durationSec` dimensionné dynamiquement (`maxEnd + 20s`) | Zéro dépassement vidéo, zéro chevauchement non déclaré, respect strict de la durée brute des observations (aucun lissage). |
| **Démos D–H** (`src/data/demoGigafactory/shared.ts`) | `takt` en `mode:'direct'` avec OEE intégré (`E/F/G`) ou écart (`D/H`) | `mode:'calculated'` avec `customerDemand = Math.round(27000 / taktSeconds)` (`OEE=88%` conservé pour Capacity) | Résolution `ESC-01` : alignement homogène sur la formule standard `Takt = Temps net / Demande`. |
| **Démos E & H** (`demoE_modules.ts`, `demoH_reman.ts`) | `e-op-34` et `h-op-33` : `maskedEveryK=3` vs `maskedFrequencyRatio=0.33` | `maskedFrequencyRatio: 1 / 3` | Élimine l'écart d'arrondi (`0.33` vs `0.333333`). |
| **Moteur VSM** (`src/engine/vsm.ts`) | `Demo C` T1 : boîte `box-2` (`0 s`) isolée captant le chemin critique (`PCE = 0,00 %`) | Arêtes tampons `toStationId` + raccordement séquentiel des boîtes isolées | Empêche une opération éliminée (`0 s`) portant un tampon d'annuler `vaSec` et `processSec` (`PCE = 3,09 %`). |
| **Demo B** (`src/data/demoProject.ts`) | `18` chevauchements `op2` (`reload` vs `leak` + `0,31 s` inter-cycle) | `maskedByMachineOpId: 'leak'` sur `reload` + `op2Cursor` | Supprime les chevauchements opérateur non déclarés sur `st2`. |
| **Démos D & H** (`src/data/demoGigafactory/shared.ts`) | `10` chevauchements simultanés (`d-op-16/17`, `h-op-19/20`) | Curseur `maskedOpCursor` par `(machineOpId, operatorId)` | Sérialise les tâches manuelles co-masquées d'un même opérateur dans la fenêtre machine. |
