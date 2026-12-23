---
name: module-help-docs
description: >-
  Author, audit, or extend TimeStudy's 16-module contextual (?) help system
  (src/data/moduleHelp.ts, src/components/ModuleHelp.tsx), step-by-step usage
  workflows (howToUse), bilingual FR/EN modal tabs, and automatic English sync
  into docs/MEMOIRE_TECHNIQUE.md via npm run docs:sync. Activate whenever adding
  a new view, changing UI workflows/controls, updating formulas/reflections, or
  modifying the (?) help modal.
---

# Contextual Module Help (?) & Unified Technical Memoir Sync

## 1. Architecture & Non-Negotiable Invariants
1. **Single Source of Truth (`src/data/moduleHelp.ts`)**: Every `ViewId` (`16` total across Pillars 1–3) must have a complete `ModuleHelpEntry` with `anchor: 'mod-<viewId>'`, `pillar: 1 | 2 | 3`, and full `fr` + `en` `ModuleHelpLocale` objects.
2. **Required `ModuleHelpLocale` Fields**:
   - `title`: Module title matching the UI header.
   - `howToUse`: 4–5 concrete, numbered operational steps explaining **how to use the module properly** in sequence (exact controls, prerequisites, `Sim` mode behavior, and common pitfalls).
   - `why` & `whyThisWay`: Methodological rationale, trade-offs, and **advanced industrial engineering reflections**.
   - `dataFlow`: Exact upstream inputs and downstream consumers across the 3 pillars.
   - `formulas`: Unicode mathematical formulas (zero external KaTeX dependency in modal).
   - `workedExample`: Concrete industrial step-by-step example (prefer non-trivial edge cases).
   - `glossary`, `limits`, `tips`: Clear term definitions, honest model boundaries, and practical Gemba tips.
3. **Inline Citations Only (Zero End Bibliography)**: Cite academic/industrial references **inline at the exact point of use** (e.g., `(Ohno, 1988)`, `(Niebel & Freivalds, Methods, Standards, and Work Design)`, `(Hignett & McAtamney, 2000)`). Never add a bibliography section at the end of `MEMOIRE_TECHNIQUE.md` or inside `moduleHelp.ts`.
4. **English-Only GitHub Memoir (`docs/MEMOIRE_TECHNIQUE.md`)**: `scripts/sync-module-docs.mjs` extracts `MODULE_HELP[viewId].en` and writes the `<!-- MODULE_HELP_START --> ... <!-- MODULE_HELP_END -->` block. `docs/FORMULAS_AND_LEAN_METHODOLOGY.md` remains a lightweight redirect bridge.
5. **UI & Accessibility Contract (`src/components/ModuleHelp.tsx`)**:
   - Triggered exclusively via `#btn-help-<viewId>` inside `.page-head` (`.no-print`, `min-width: 26px; min-height: 26px`, explicit `aria-label`, active in Presentation Mode).
   - Renders `#module-help-modal` via `createPortal(..., document.body)` with `role="dialog"`, `aria-modal="true"`, 3 tabs (`#tab-help-method`, `#tab-help-calc`, `#tab-help-glossary`), Escape/backdrop close, and footer link to `https://github.com/sgsmcfe/TimeStudy/blob/main/docs/MEMOIRE_TECHNIQUE.md#mod-<viewId>`.

## 2. Surgical Editing Workflow (Token-Saving)
1. **Never read all of `src/data/moduleHelp.ts` at once** (~1,250 lines). Locate the target module with:
   ```bash
   rg -n "^  <viewId>: \{" src/data/moduleHelp.ts
   ```
   Then view only the bounded 65–80 line slice for that module.
2. When adding a new `ViewId` to `src/state/StudyStore.ts`:
   - Add its `ModuleHelpEntry` in `src/data/moduleHelp.ts`.
   - Pass `<viewId>` to `pageTitle(..., ..., '<viewId>')` in the view component.
   - Add `'<viewId>'` to `MODULE_ORDER` in `scripts/sync-module-docs.mjs`.
3. When modifying UI controls, modes, or workflows in any existing view, update that module's `howToUse` array (both `fr` and `en`) so the in-app guide never goes stale.

## 3. Mandatory Sync & Verification Commands
Always run after editing `src/data/moduleHelp.ts` or `src/components/ModuleHelp.tsx`:
```bash
npm run docs:sync
node scripts/sync-module-docs.mjs --check
npx vitest run src/components/__tests__/module-help.test.tsx --reporter=agent --silent=passed-only
```
