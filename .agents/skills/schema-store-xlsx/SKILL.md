---
name: schema-store-xlsx
description: >-
  Extend the SCHEMA_VERSION = 1 domain model (src/types/domain.ts), update
  idempotent JSON sanitization (sanitizeProject), wire StudyStore Undo/Redo
  actions, IndexedDB / FolderAutosaver persistence, Study Diff, Matrix CSV/XLSX
  import, or the 12-sheet Excel workbook export. Activate whenever adding or
  changing persisted fields, store actions, or import/export formats.
---

# Schema Evolution (`SCHEMA_VERSION = 1`), Store Undo/Redo & 12-Sheet XLSX

## 1. Mandatory 5-Step Pipeline for Any Persisted Field
1. **`src/types/domain.ts`**: Keep `SCHEMA_VERSION = 1`. Every new property on `Project`, `Operation`, `Observation`, `PdcaAction`, `KaizenState`, or `WipBuffer` **must be optional (`?:`)** (or defaulted seamlessly) so legacy `.json` studies load with zero migration friction.
2. **`src/engine/sanitizer.ts` (`sanitizeProject`)**:
   - Repair missing/corrupted values idempotently (`sanitizeProject(sanitizeProject(x).project)` equals `sanitizeProject(x).project`).
   - Strip dangling foreign keys (`operationId`, `operatorId`, `stationId`, `videoId`, `predecessorIds` PERT cycles via `wouldCreateCycle`) and preserve immutable `takeSeq` / `takeCode` anchors.
   - Covered by `fast-check` corruption fuzzing in `src/engine/__tests__/robustness.test.ts`.
3. **`src/state/actions.ts` & `src/state/StudyStore.ts`**:
   - Put pure `Project -> Project` transformations in `src/state/actions.ts`.
   - In `StudyStore.ts`, wrap user-authored domain mutations in `withHistory` (200-state `Ctrl+Z` / `Ctrl+Y` Undo/Redo stack) and keep transient UI selection/playback flags in `state.ui` (no history push).
   - If deleting an entity (`deleteOperation`, `removeOperator`, `removeStation`, `deleteBuffer`), cascade-clean references in `kaizen`, `pdcaActions`, `buffers`, and `layout`.
4. **Persistence (`src/storage/persistence.ts`)**:
   - IndexedDB key-value store + debounced File System Access `FolderAutosaver` + Brave periodic JSON auto-backup. Never introduce network storage.
5. **Exports, Matrix Import & Study Diff**:
   - `src/export/excelExport.ts` (`buildStudyWorkbook` — 12 sheets; read [`references/xlsx-12-sheets-map.md`](./references/xlsx-12-sheets-map.md) if columns/sheets change).
   - `src/export/matrixImport.ts` (`parseMatrixFile`, `applyMatrixToProject`).
   - `src/engine/studyDiff.ts` (`compareStudies` — 8-KPI T0 vs T1 comparator).

## 2. Fast Targeted Iteration Commands
```bash
npx vitest run src/export/__tests__/export_storage.test.ts src/export/__tests__/matrixImport.test.ts --reporter=agent --silent=passed-only
npx vitest run src/engine/__tests__/robustness.test.ts src/engine/__tests__/ergonomics_diff.test.ts --reporter=agent --silent=passed-only
```
