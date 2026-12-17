---
name: sop-ergo-governance
description: >-
  Modify TWI Standard Work (SOP/SWS) sheets, offscreen video frame capture &
  irreversible mosaic/face privacy blur, REBA/RULA 9-factor ergonomic posture
  scoring, document governance, T0-vs-T1 Study Diff (8 KPIs), or folder/Brave
  JSON backup exports. Activate on SOP, ergonomics, privacy blur, Study Diff, or
  Exports/Report tasks.
---

# TWI SOP/SWS, Privacy Blur, REBA/RULA Ergonomics & T0/T1 Study Diff

## 1. Exact File & Symbol Map
- **TWI Standard Work & Snapshots (`3. PDCA -> SOP`)**:
  - `src/components/phase2/StandardWorkSopView.tsx`: TWI Job Instruction editor (*Important Step / Key Point / Reason*), safety/quality badges, multi-clip observation frame picker, uploaded photo flow, blur/callout canvas editor, and `StudyGovernance` (`docCode`, `revision`, `author`, `approver`, A3 `printReport`).
  - `src/utils/videoSnapshot.ts`: `captureOperationSnapshot`, `readImageFileSnapshot`, `seekOffscreenVideoFrame` (with deterministic SVG blueprint fallback `drawSvgFallbackDiagram` whenever `document` is absent or `canvas.getContext('2d')` returns `null` in JSDOM).
  - `src/utils/privacyBlur.ts`: `applyPrivacyBlurToCanvas`, `blurSnapshotDataUrl` (irreversible pixelation mosaic before storing `dataUrl` in `project`, optional browser `FaceDetector`, drag-to-blur regions, numbered callouts).
- **REBA / RULA Ergonomics**:
  - `src/engine/ergonomics.ts`: `defaultErgoAssessment`, `computeReba` (score `1..15`, 5 risk bands), `computeRula` (score `1..7`), `rebaColor`, `computeYamazumiErgo` (time-weighted & peak posture exposure per Yamazumi bar).
  - UI surfaces: inline posture presets & 9-factor editor in `YamazumiView.tsx` (`#chk-yam-ergo`), `StandardWorkSopView.tsx`, `+ PDCA Ergo` card link (`source: 'ergo'`), and XLSX sheet 12 (`SMED & Ergonomics`).
- **Exports, Autosave & T0-vs-T1 Study Diff (`3. PDCA -> Exports`)**:
  - `src/engine/studyDiff.ts`: `compareStudies(base, target)` (8-KPI delta table + per-operation cycle/Muda/LRT diff).
  - `src/components/phase2/ExportsReportView.tsx`: JSON export/import, 12-sheet `.xlsx` export, A3 print report, T0-vs-T1 JSON comparator, `FolderAutosaver` status, Brave `#file-system-access-api` helper, and periodic JSON auto-backup selector.

## 2. Critical Invariants & Pitfalls
1. **100% Client-Side Irreversible Privacy**: Never store unblurred raw frames when blur regions are active — bake the mosaic directly into the rasterized `dataUrl` on canvas before committing to `StudyStore`.
2. **JSDOM Null-Canvas Resilience**: `src/test-setup.ts` stubs `HTMLCanvasElement.prototype.getContext` to return `null`. Any new Canvas helper in `videoSnapshot.ts` or `privacyBlur.ts` **must** degrade gracefully (returning the fallback SVG data URL or input data URL) without throwing when `ctx === null`.
3. **REBA/RULA Bounds**: Clamp all 9 posture factor indices safely in `sanitizeProject` and `ergonomics.ts` so corrupted JSON never indexes outside lookup tables (`Number.isFinite` enforced by `robustness.test.ts`).

## 3. Fast Targeted Iteration Commands
```bash
npx vitest run src/engine/__tests__/ergonomics_diff.test.ts src/export/__tests__/export_storage.test.ts --reporter=agent --silent=passed-only
npx vitest run src/components/__tests__/phase2-analyse.test.tsx src/components/__tests__/phase3-pdca-sim.test.tsx --reporter=agent --silent=passed-only
UC_FILTER=UC08,UC10 npm run test:e2e:scenarios
```
