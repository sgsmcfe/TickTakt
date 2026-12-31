# Contrôle de Réalisme & Variabilité — Phase 1C (`02_realism_check.md`)

- **Date** : `2026-12-31`
- **Source vérifiée** : `demo_remediation/2026-12-31/audit_after_green.json`

## 1. Contrôle de Réalisme Terrain (INV-01 à INV-09)
- **Bornes vidéo (`INV-03`)** : `100 %` des observations (2 448 observations cumulées sur 8 démos) respectent `0 <= startSec < endSec <= video.durationSec`.
- **Chevauchements opérateur (`INV-03`)** : `0` chevauchement non déclaré par couple `(videoId, operatorId)` sur les 8 démos.
- **Masquage (`INV-06`)** : `100 %` des opérations cycliques masquées (`Demo A` `ed-o9/ed-o12`, `Demo C` `o8`, `Démos D–H` 21 opérations) chevauchent réellement leur opération machine cible sur la même vidéo, et `maskedFrequencyRatio === 1 / maskedEveryK`.
- **Takt & OEE (`INV-07`)** : Les 8 démos utilisent `mode: 'calculated'` aligné sur `Takt = netShiftSec / demandPerShift` (sans OEE dans le Takt ; OEE 85–88 % utilisé dans le module Capacité).
- **Basic MOST (`INV-08`)** : `100 %` exacts (`1` unité = `10 TMU` = `0,36 s`).

## 2. Variabilité Intentionnelle Préservée (`INV-10` — `VARIABILITÉ_VOULUE`)
Aucun outlier, pic, segment interrompu ou lot n'a été lissé ou supprimé :
- **Demo A** : `ed-buf1` (`Brut 28 → Simulé 10`, cap `20`), `2` groupes `segmentGroupId`, `ed-o15 (batch x4)`, `1` prise exclue, `5` outliers Tukey/Grubbs, `ed-o14` Basic MOST `N=0` (`5.40 s`).
- **Demo B** : `buf2` (`wipMax=14 > cap=12`), `pack (batch x4)`, `7` outliers Tukey/Grubbs.
- **Demo C** : `buf1` (`Brut 42 → Simulé 20` via `ev-pdca-vsm`, cap `20`), `1` outlier.
- **Démos D–H** : `6` opérations `batch x10` (`Demo D`), `5 / 6 / 5 / 10 / 3` outliers Tukey/Grubbs (`D/E/F/G/H`), dérive Welch `+22 %` (`Demo E`), taux de retouche `14 %` (`Demo G`), et overrides de découplage VSM `Brut → Simulé` (`e-buf1/2: 2→3`, `f-buf2..4: 1→4`, `g-buf1..3: 1→2`).

## 3. Écarts `MathConsistency` Documentés (`INV-05` — 0 Gridlock)
Les alertes `DES_vs_Ana` restantes sur `C (T1: 13.1%)`, `D (T0: 8.9%, T1: 25.0%)`, `E (T0: 29.4%, T1: 25.9%)`, `G (T0: 11.0%, T1: 12.2%)` et `H (T0: 71.9%, T1: 31.6%)` sont **structurelles et documentées** (`0 gridlock`, `desSim > desT0` vérifié) : elles reflètent l'écart attendu entre le goulot analytique statique et la simulation DES à événements discrets en présence de lots (`batch x10`), boucles CONWIP serrées (`W=5`), marches inter-postes, retouches (`14%`) et arbres DLBP `AND-Split` (`Demo H`).
