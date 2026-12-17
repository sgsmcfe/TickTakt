## Résumé des modifications
<!-- Objectif concis et périmètre -->

## Validation (selon impact — `npm run verify:impact`)
- [ ] **Typage, Tests & Build** : `npm run verify:quiet` (`0` erreur TS/Vitest/Vite)
- [ ] **UI / Store / Export** *(si touché)* : `npm run test:e2e` (`0` erreur console/page)
- [ ] **Refonte multi-vues / CSS WCAG / Demo B** *(si touché)* : `npm run test:e2e:scenarios` & `npm run test:crash`
- [ ] **Invariants** : `SCHEMA_VERSION = 1` (`sanitizeProject`), isolation Mesuré vs Simulation, 100 % local

## Documentation (uniquement si impact fonctionnel/mathématique/architecture)
- [ ] Formules (`MEMOIRE_TECHNIQUE.md`, `FORMULAS_AND_LEAN_METHODOLOGY.md`) · UI (`USER_GUIDE.md`, `README.md`) · Archi (`ARCHITECTURE.md`) — ou *N/A (aucun impact doc)*
