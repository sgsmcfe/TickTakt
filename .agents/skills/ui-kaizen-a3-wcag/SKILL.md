---
name: ui-kaizen-a3-wcag
description: >-
  Style components under the Kaizen A3 Light/Dark/Print design system, modify
  SVG charts or 2x PNG export (ChartFrame / svgToString), apply client-side SOP
  privacy blur, or fix WCAG 2.2 AA contrast, ARIA, target-size, Fitts/GOMS-KLM,
  and responsive layout issues. Activate on CSS, SVG chart, SOP photo, or
  accessibility/UX tasks.
---

# Kaizen A3 Design System, SVG->PNG Export & WCAG 2.2 AA Compliance

## 1. Style & Export File Map
- **Design Tokens & Themes**: `src/styles/tokens.css` (Light & Dark high-contrast semantic tokens), `src/styles/app.css` (layout, components, `1280x720` responsive rules, 58px collapsed sidebar), `src/styles/print.css` (A3 / TWI SOP print layout).
- **Charts & 2x PNG Export**: `src/components/common.tsx` (`ChartFrame`), `src/components/phase2/charts.tsx`, `src/export/imageExport.ts` (`normalizeSvgCssUrl`, `svgToString`, `downloadSvgAsPng`).
- **SOP Snapshots & Privacy**: `src/utils/videoSnapshot.ts`, `src/utils/privacyBlur.ts` (irreversible client-side mosaic blur + numbered callouts), `src/components/phase2/StandardWorkSopView.tsx`.

## 2. Hard WCAG 2.2 AA & Ergonomic Gates (`npm run test:crash` — 32 Sweeps)
Every one of the **16 views** is audited automatically in **both Light and Dark themes**:
1. **Contrast (SC 1.4.3)**: `>= 4.5:1` for normal text and `>= 3.0:1` for large text (`>= 24px` or `>= 18.66px` bold). Always use semantic CSS variables from `tokens.css` rather than raw hex colors that break in Dark mode.
2. **Accessible Names (SC 4.1.2)**: 100% of `<button>`, `<input>`, `<select>`, `<textarea>`, and ARIA interactive roles inside `<main>` **must** have a non-empty accessible name (`aria-label`, `<label>`, or visible text — critical for icon-only buttons!).
3. **Target Sizes (SC 2.5.8 & Gemba Touch)**:
   - All interactive controls (`button`, tabs, `input[type="range"]`, checkboxes): minimum **`24x24 px`**.
   - Live Stopwatch touch operation cards (`[data-live-op]`): minimum **`44 px`** height.
4. **Focus & No Overflow (SC 2.4.7)**: Keep `2px solid var(--accent)` focus rings visible and ensure **0 horizontal overflow** at `1280x720` and `1440x900` (including collapsed 58px sidebar expand button visibility).
5. **Bare `<NumField>` ARIA Pitfall**: Whenever `<NumField>` is rendered without a `label` prop, it **must** pass `ariaLabel="..."`, otherwise `npm run test:crash` fails with `ARIA missing names`.
6. **Sticky Table Column Pitfall**: Avoid `data-sticky-cols="1"` on wide multi-column tables with long unwrapped titles (e.g. `#table-compare-pdca`); use `whiteSpace: 'normal'` + `maxWidth` on title cells so sticky badges never overlap scrolled text at `1280px`/`1440px`.

## 3. SVG Chart -> 2x PNG Export Pitfalls
- `ChartFrame` must serialize the **chart SVG** (not the download button's own `<svg>` icon!).
- Strip interactive-only overlay nodes marked for exclusion (e.g., `[data-vsm-quick-buf]` quick-insert buttons on Mini-VSM) before rasterizing.
- Always pass SVG fill/marker URLs (`url(#hatch-machine)`, `url(#pert-arr-crit)`) through `normalizeSvgCssUrl` so GitHub Pages `<base>` / subpath URLs don't break standalone SVG rendering.

## 4. Fast Targeted Iteration Commands
```bash
npx vitest run src/components/__tests__/phase2-analyse.test.tsx --reporter=agent --silent=passed-only
# When styles, tokens, ChartFrame, or ARIA controls change:
npm run test:e2e
npm run test:crash
```
