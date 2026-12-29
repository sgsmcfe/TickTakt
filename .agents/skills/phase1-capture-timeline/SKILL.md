---
name: phase1-capture-timeline
description: >-
  Modify Pillar 1. Mesure capture and timeline views: Video Timing workspace,
  standalone 0-video Live Stopwatch + Live Multi-Track Gantt, A-Z hotkeys,
  Operator Auto vs Override routing, unified operator filter, immutable takeCode
  anchors, grouped (Muda + Note) reuse, detachable FloatingPopup windows, 2x2
  PiP LRT viewer, or Shopfloor Layout Editor. Activate on any Phase 1 task.
---

# Phase 1 (`1. Mesure`) — Video, Live Stopwatch, Hotkeys & Timeline

## 1. Exact Component & Helper Map
- **Video Timing**: `src/components/phase1/{Phase1Workspace,VideoPlayerPanel,QuickCaptureBar,SmartInspectorPanel,MultiTrackTimeline,SyntheticStage}.tsx`.
- **Standalone Live Stopwatch (0-video capable)**: `src/components/phase1/LiveStopwatchWorkspace.tsx` (includes synchronized Live Multi-Track Gantt & unified Time Study / SMED step capture).
- **Shopfloor Layout (`1. Mesure`)**: `src/components/phase1/LayoutEditorView.tsx` + `src/components/shared/LayoutCanvas.tsx`.
- **Detachable Popups & PiP**: `src/components/FloatingPopup.tsx` (video, inspector, operation editor, and multi-clip `Solo <-> Grid 2x2` PiP with `★ Cluster LRT` filter).
- **Capture & Routing Logic**: `src/state/actions.ts` (`captureOps`, `nextCaptureOp`, `allocateTakeAnchor`, `finishCapture`, `splitObservation`, `shiftObservations`) & `src/engine/timeFormat.ts` (`videoAnchorPrefix`, `formatTakeCode`, `assignMissingTakeAnchors`).

## 2. Critical Behavioral Invariants & Phase 1 UX Principles (Guarded by Tests)
1. **Unified Auto-Chain & Auto-Pause + Single vs Parallel Capture**:
   - `Auto-Pause` (`#btn-autopause-quick`) defaults to `true`, `Chain` (`#btn-autochain-quick`) defaults to `false` in Video Timing and is unified across Video/Live.
   - Single mode (exclusive lap-split) vs Parallel mode (`#btn-capture-parallel`, concurrent multi-step/machine timing). Switching video sources (`#sel-video`) or collapsing Parallel → Single with active captures must open `#active-capture-confirm-dialog`.
   - `#btn-sample-demo-ready` provides 1-click cold-start onboarding (demo video + 3 starter ops); `#btn-next-step` stays disabled when 0 operations exist.
2. **Strict Separation: Display Filters (`Filtres ▾`) vs Timing Sequence Loop (`🔁 Boucle ▾`)**:
   - Display `Filtres ▾` controls **what is visible** in the timeline for on-demand clicks and `A–Z` hotkeys (e.g., keeping off-cycle ops or multiple stations visible).
   - `#btn-ctx-loop` + `#ctx-loop-popover` controls **what `Enter` / `#btn-next-step` / Auto-Chain loops over** — **independent by default** (`loopFollowFilters: false`), defaulting to `loopScope: 'cyclic'` so `Enter` never accidentally loops into off-cycle or SMED ops.
   - Combinable popover options: 4 scopes (`[data-loop-scope]` = `cyclic` | `smed` | `cyclic_smed` | `all`), multi-select Operators (`[data-loop-op]`), multi-select Stations (`[data-loop-st]`), optional `#chk-loop-follow-filters`, and `#btn-ctx-loop-reset`.
   - Never add `videoLoop` playback auto-rewind in `VideoPlayerPanel.tsx` (Loop in Phase 1 means timing sequence only).
3. **Phase 1 Visual Density & Cleanliness Principles**:
   - Keep only `⌖ Suivre` (`#chk-follow-playhead`) in the timeline Zoom island.
   - Render SMED badges as ultra-compact 1-letter pills (`I` = Internal, `E` = External) — never verbose text labels on timeline lanes.
   - Keep critical actions permanent and integrated rather than conditionally hidden (e.g., `#obs-segment-link` always visible inside `#obs-time-card`).
   - Avoid Inspector clutter: no `takeCode` badge inside the side Lap Feed & Inspector (`#obs-take-code` lives in `#obs-popup`), and no redundant `!` keyboard-shortcut help button in Inspector.
4. **Keyboard Shortcuts & Safe Deletion (`handleHotkey` in `Phase1Workspace.tsx`)**:
   - Never hijack typing inside `<input>`, `<textarea>`, `<select>`, `[contenteditable]`, or when a blocking overlay (`#settings-drawer`, `#ctx-loop-popover`, dialogs) is open.
   - `A–Z` maps strictly to the **first 26 visible operations** (`#27+` unmapped); `Space` play/pause; `Enter` start/chain over `store.getLoopPool()`; `Shift+Enter` / `Alt+S` stop; `Alt+Shift+S` stop all open captures; `Alt+X` split at playhead (`1`/`Enter` = linked segments via `segmentGroupId`, `2` = 2 separate takes); `Delete` removes selected bars with `#toast` Undo (`Backspace` intentionally disabled); `Alt+M` Muda; `/` Quick-Jump; `Ctrl+Z` / `Ctrl+Y` Undo/Redo.
5. **Operator Routing, Immutable Take Anchors & Grouped Mudas**:
   - `Operator: Auto` (`Alt+0`) follows each op's `defaultOperatorId`; `Alt+1..9` / `Alt+O` sets manual override (`#sel-ctx-operator`).
   - `#obs-take-code` (`V1-001`) is allocated once, never reused, and preserved across edits/splits/shifts.
   - `mudaNotes` isolates per-tag root-cause notes (`#obs-reuse-mudas` 1-click chips, `#table-muda-groups` unified PDCA).

## 3. Fast Targeted Iteration Command
```bash
npx vitest run src/components/__tests__/phase1-capture.test.tsx --reporter=agent --silent=passed-only
```
