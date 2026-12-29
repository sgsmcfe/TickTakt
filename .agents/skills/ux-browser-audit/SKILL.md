---
name: ux-browser-audit
description: 'Run realistic end-to-end UX & visual layout audits of TickTakt in the built-in browser subagent without cheating user workflows: real-time video/live timing, 1280x720 & 1440x900 Light/Dark visual inspection, toolbar overflow/density checks, and actionable defect reporting. Activate whenever auditing UI ergonomics, validating a visual redesign, or testing complex timing scenarios in the browser.'
---
# UX & Visual Browser Audit Protocol (`TickTakt`)

## 1. Golden Rule: Never Cheat the Real User Flow
- When testing **Phase 1 Video Timing** or **Live Stopwatch**, always execute the genuine Gemba workflow:
  1. Start playback (`Space` / Play) or Live Stopwatch,
  2. Capture operations in real time via lane clicks, `A–Z` hotkeys, or `Enter` (`#btn-next-step`),
  3. Stop/chain naturally — **never** type manual timestamps or durations to bypass timing friction.
- If any control is hard to find, clipped, ambiguous, or blocks real-time capture, log it as a **P0/P1 UX defect** rather than working around it.

## 2. Local Preview Setup
1. Build production assets: `npm run build`.
2. Start a persistent daemon preview server (`run_command` with `IsDaemon: true`):
   `npx vite preview --host 127.0.0.1 --port 4173 --strictPort`
3. Delegate interactive browser verification to the `browser` subagent (`Model: "flash"`).

## 3. Visual Inspection Matrix (Mandatory Before Sign-Off)
Inspect screenshots across all 4 checkpoints when validating UI/CSS changes:
1. **`1280×720` Light** — check top header bar, `#context-bar` wrapping/clipping, timeline lane alignment, and Inspector readability.
2. **`1440×900` Light** — verify desktop density, spacing, and popover positioning (`#ctx-capture-popover`, `#ctx-loop-popover`, `#ctx-filters-popover`).
3. **`1280×720` Dark** — verify contrast, pill legibility (`I`/`E` SMED badges, active Loop summary badge), and focus rings.
4. **Interactive states** — open popovers, active recording highlight, and `#obs-time-card` with permanent `#obs-segment-link`.

## 4. Automated Guardrails Complement
Always pair visual inspection with:
```bash
npm run test:e2e && npm run test:crash
```
Confirm `0` console/page errors and `0` WCAG contrast, ARIA, target-size, and overflow violations.
