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

## 2. Critical Behavioral Invariants (Guarded by Tests)
1. **Independent Auto-Chain Defaults**:
   - **Video Timing** defaults to `ui.autoChain = false` and `ui.autoPause = true` (`#chk-autochain`, `#chk-autopause`).
   - **Live Stopwatch** defaults independently to `ui.liveAutoChain = true` and loops across all cyclic steps `1..N..1` (stops on `Shift+Enter` / `Alt+S`).
2. **Keyboard Shortcuts (`handleHotkey` in `Phase1Workspace.tsx`)**:
   - Never hijack typing inside `<input>`, `<textarea>`, `<select>`, or `[contenteditable]`.
   - `A–Z` maps strictly to the **first 26 visible operations** in current capture list (`#27+` remain unmapped); `Space` play/pause; `Enter` start/chain; `Shift+Enter` / `Alt+S` stop; `Alt+M` Muda; `/` Quick-Jump palette; `Ctrl+Z` / `Ctrl+Y` Undo/Redo.
3. **Operator Routing & Unified Filter**:
   - `Operator: Auto` follows each operation's assigned process operator; `Alt+0` returns to `Auto`, `Alt+1..9` / `Alt+O` sets manual Operator Override.
   - Unified Video/Live operator filter defaults to OFF and locks safely when `Auto` routing is active.
4. **Immutable Take Anchors (`takeSeq` / `takeCode`)**:
   - `#obs-take-code` is allocated once on capture (`V1-001`, collision-free across `>10` videos), never reused after deletion, and preserved intact across edits, time shifts, segment splits, and JSON sanitization.
5. **Grouped `(Muda + Note)` Reuse**:
   - `mudaNotes` stores per-tag notes on an observation (`#obs-reuse-mudas` 1-click presets in Inspector; `#table-muda-groups` aggregates frequency/mean/sum and upserts 1 unified `muda_note` PDCA card).

## 3. Fast Targeted Iteration Command
```bash
npx vitest run src/components/__tests__/phase1-capture.test.tsx --reporter=agent --silent=passed-only
```
