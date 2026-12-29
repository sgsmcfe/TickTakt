---
name: studystore-state-api
description: >-
  Wire React components to StudyStore (src/state/StudyStore.ts, 58 KB) or add
  store methods without reading all 1,201 lines: Undo/Redo commit coalescing vs
  volatile setUi, MediaController video/Blob lifecycle, Live sessions, PiP clips,
  observation editing, and PDCA actions. Activate whenever calling or extending
  store.* methods from UI views.
---

# `StudyStore` Public API & State Lifecycle Cheat-Sheet (`src/state/StudyStore.ts`)

Use this index instead of reading all `1,201` lines of `src/state/StudyStore.ts`. To inspect a specific method implementation, locate its exact line via `rg -n "  methodName\(" src/state/StudyStore.ts` and view a 25-line slice.

## 1. Two-Tier Mutation Rule (`commit` vs `setUi`)
- **Persisted + Undoable Domain State (`store.commit(fn, coalesceKey?)`)**:
  - Pushes current `project` onto the 200-step `past` stack (`undo()` / `redo()`), clears `future`, syncs dependent UI selections (`applyProjectToUi()`), and triggers debounced IndexedDB + `FolderAutosaver` persistence (`persistSoon()`).
  - Pass a stable `coalesceKey` (e.g. `` `obs:${id}:note` ``) on rapid text/slider inputs so keystrokes coalesce into a single Undo step.
- **Ephemeral UI State (`setUiFlag`, `setActive`, `setView`, `setPip`, `selectObservation`)**:
  - Updates `state.ui` and notifies `useStudySnapshot(store)` subscribers **without** polluting Undo/Redo history or rewriting IndexedDB project blobs.

## 2. Grouped Catalogue of Public `StudyStore` Methods
- **Lifecycle, Projects & Built-In Demos (`L171–L275`)**:
  - `init()`, `flushSave()`, `dispose()`, `sanitizeCheck(x)`
  - `newProject(name)`, `openProject(id)`, `deleteProject(id)`, `loadProjectObject(p, { keepUrls? })`, `importText(json)`, `rename(name)`
  - `loadDemo(variant: 'a' | 'b')`, `loadDemoB()` (EV-Pack 400V)
- **Navigation, Preferences & Volatile UI**:
  - `setView(view)` (updates `view` + active `pillar` via `viewPillar`), `setPrefs(patch)` (`theme`, `sidebarCollapsed`, `autoBackupMin`), `setUnit(unit)`
  - `setUiFlag(patch: Partial<Pick<UiState, ...>>)` — **takes a single patch object** (never `(key, value)`). Common keys: `autoChain`, `autoPause`, `captureParallel`, `loopScope` (`'cyclic' | 'smed' | 'cyclic_smed' | 'all'`), `loopFollowFilters`, `loopOperatorIds`, `loopStationIds`, `filterStationIds` (`string[]`), `filterByOperator`, `selectedObsId`, `a3`.
  - `setActive({ activeOperatorId, activeStationId, activeLocationId, activeVideoId })` — **mandatory** for changing active selections (do not pass via `setUiFlag`). `selectOperatorByIndex(idx)`, `cycleOperator()` (`Alt+O`), `toast(msg)`, `setSimulationMode(active)`.
  - `getLoopPool(): Operation[]`, `resetLoopConfig()`, `getNextOpForActiveOperator(): Operation | undefined`.
- **Selection & Multi-Clip PiP Viewer**:
  - `selectObservation(id, mode: 'replace'|'toggle'|'range', orderedIds?, openPopup?)`, `selectObservations(ids, openPopup?)`
  - `setPip(pip)`, `openOpClips(operationId, { filter?: 'all'|'lrt', initialObsId? })` (powers `Solo <-> Grid 2x2`), `openObsClips(obsIds, title?, initialObsId?)`, `openObservationInTimeline(obsId?, fallback?)`
- **Videos, Batch Relink & Live Stopwatch Sessions**:
  - `addVideo(file, durationSec)`, `attachVideoFile(videoId, file)`, `relinkVideoFiles(files, fallbackVideoId?)` (revokes stale `blob:` URLs safely), `setVideoDuration(id, d)`, `removeVideo(id)`
  - Synthetic `VideoAsset` in tests via `store.commit` requires `{ id, name, fileName, durationSec, isSyntheticDemo: true }`.
  - `createNewLiveSession(name?)`, `ensureLiveSession(name?)`, `startLiveStopwatch(name?)` (0-video standalone), `timeSmedStep(opId, mode: 'live'|'video')`
- **Capture, Operator Routing & Quick-Add (Test Pitfalls)**:
  - `resolveOperatorId(op?)` (`Auto` process routing vs manual override), `visibleOps()`, `toggleCapture(opId, at?)`, `stopCapture(opId, at?, { forceChain? })`, `advanceOperatorStep(at?)`, `stopActiveOperatorCapture(at?)`, `cancelCaptures()`, `toggleByIndex(i)`, `toggleNth(n)`
  - `quickAddOperation(name, { startNow?, at? })` and `quickAddSmedOperation(name, opts)` return `Operation | undefined`.
  - `quickAddOperator(name)`, `quickAddStation(name)`, `quickAddLocation(name)` return **`void`** (and auto-select `active*Id`) — read created IDs from `store.state.project.stations` / `operators`. `bulkAddOperations(rawText, opts)`.
- **Observations, Segments, Matrix & Grouped Mudas (`L832–L1084`)**:
  - `editObs(id, patch)`, `batchEditObs(ids, patch)`, `batchShiftObs(ids, deltaSec)`, `batchDeleteObs(ids)`, `moveObs(id, newStartSec)`, `removeObs(id)`
  - `splitObs(id, at)`, `linkObservationSegments(idA, idB)`, `unlinkObservationSegment(id)`, `importMatrix(data, opts)`
  - `toggleMuda(obsId, mudaId)`, `setMudaDuration(obsId, mudaId, sec)`, `setMudaNote(obsId, mudaId, note)`, `applyDeclaredMuda(...)`, `toggleDeclaredMudaNote(obsIds, preset)`
- **PDCA & Kaizen Overrides (`L1085–L1195`)**:
  - `upsertMudaNotePdca(group, pct?, { openPdca? })`, `addPdcaAction(partial, { openPdca? })`, `updatePdcaAction(id, patch)`, `deletePdcaAction(id)`, `mergePdcaActions(ids, customTitle?)`, `setKaizenMaskedOverride(opId, ov)`
