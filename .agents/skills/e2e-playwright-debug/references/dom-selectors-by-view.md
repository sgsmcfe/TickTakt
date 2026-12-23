# Contractual E2E DOM Selectors Mapped by Source File

Do **not** remove or rename these `#id` or `data-*` attributes when editing the corresponding component without updating `scripts/e2e-{verify,scenarios,hmi-crash-test}.mjs` and `src/components/__tests__/*.test.tsx`.

- **`src/App.tsx`**: `#btn-a3`, `#btn-mode-measured`, `#btn-mode-simulation`, `#pillar-analyse`, `#pillar-mesure`, `#pillar-pdca`, `#sim-banner`
- **`src/components/Sidebar.tsx` & `src/components/FileMenu.tsx`**: `#btn-collapse`, `#btn-load-demo-a`, `#btn-load-demo-b`, `#btn-load-demo-c`, `#btn-new-project`, `#btn-theme`, `#nav-`, `#nav-capacity`, `#nav-exports`, `#nav-gantt`, `#nav-layout`, `#nav-live`, `#nav-overview`, `#nav-pdca`, `#nav-pert`, `#nav-phase1`, `#nav-settings`, `#nav-smed`, `#nav-sop`, `#nav-spaghetti`, `#nav-variations`, `#nav-vsm`, `#nav-yamazumi`, `#unit-cmin`, `#unit-mmss`, `#unit-sec`, `#unit-tmu`
- **`src/components/__tests__/phase1-capture.test.tsx`**: `[data-layout]`, `[data-live-op]`, `[data-muda-dur]`, `[data-pip-take]`
- **`src/components/__tests__/phase2-analyse.test.tsx`**: `[data-preset]`
- **`src/components/__tests__/phase3-pdca-sim.test.tsx`**: `[data-buffer-pdca]`, `[data-corridor-pdca]`, `[data-ergo-preset]`, `[data-kaizen-pct]`, `[data-live-lap]`, `[data-muda-sim]`, `[data-pdca-card]`, `[data-scenario-row]`, `[data-smed-toggle]`, `[data-sop-capture]`, `[data-split-op]`, `[data-split-pdca]`
- **`src/components/phase1/LayoutEditorView.tsx`**: `#block-props`, `#btn-add-obstacle`, `#btn-delete-block`, `#btn-layout-add-location`, `#btn-layout-add-station`, `#btn-layout-auto`, `#btn-layout-open-spaghetti`, `#in-grid-cols`, `#in-grid-rows`, `#in-layout-new-loc`, `#in-layout-new-station`, `#layout-editor`, `#sel-block-access`, `#view-layout`
- **`src/components/phase1/LiveStopwatchWorkspace.tsx`**: `#btn-live-add-op`, `#btn-live-next`, `#btn-live-pause`, `#btn-live-stop`, `#btn-new-live-session`, `#btn-reset-live-clock`, `#chk-live-filter-op`, `#live-capture-scope`, `#live-laps-feed`, `#live-new-op-input`, `#live-op-grid`, `#live-stopwatch-stage`, `#live-timeline-wrap`, `#tab-live-laps`, `#tab-live-operations`, `#tab-live-setup`, `#timeline`, `#view-live`, `[data-live-lap]`, `[data-live-muda]`, `[data-live-op]`
- **`src/components/phase1/MultiTrackTimeline.tsx`**: `#chip-operator-auto`, `#chip-operator-op2`, `#chk-autochain`, `#chk-autopause`, `#chk-follow-playhead`, `#lane-`, `#lane-fetch`, `#rec-indicator`
- **`src/components/phase1/Phase1Workspace.tsx`**: `#btn-drawer`, `#btn-toggle-side`, `#capture-scope-switch`, `#cinema-drawer`, `#obs-popup`, `#op-editor-popup`, `#phase1`, `[data-layout]`
- **`src/components/phase1/QuickCaptureBar.tsx`**: `#btn-next-step`, `#btn-stop-step`, `#chk-filter-op`
- **`src/components/phase1/SmartInspectorPanel.tsx`**: `#btn-add-op`, `#btn-add-operator`, `#btn-add-smed-step`, `#btn-add-station`, `#btn-unlink-seg`, `#inspector`, `#new-op-name`, `#new-operator`, `#new-station`, `#obs-inspector`, `#obs-muda`, `#obs-note`, `#obs-segment-link`, `#sel-link-segment`, `#tab-operations`, `#tab-setup`, `[data-muda-dur]`
- **`src/components/phase1/SyntheticStage.tsx`**: `#synthetic-stage`
- **`src/components/phase1/VideoPlayerPanel.tsx`**: `#btn-live-stopwatch`, `#video-el`, `[data-testid]`
- **`src/components/phase2/CapacityTaktView.tsx`**: `#table-capacity`, `#view-capacity`, `[data-cap-pdca]`
- **`src/components/phase2/ExecutiveOverview.tsx`**: `#view-overview`
- **`src/components/phase2/ExportsReportView.tsx`**: `#btn-diff-sim`, `#btn-export-json`, `#btn-export-xlsx`, `#in-diff-file`, `#table-study-diff`, `#table-study-diff-kpis`, `#view-exports`, `[data-testid]`
- **`src/components/phase2/GanttView.tsx`**: `#chart-gantt-observed`, `#chart-gantt-swct`, `#kpi-gantt-wait`, `#sel-gantt-video`, `#view-gantt`
- **`src/components/phase2/MethodologySettingsView.tsx`**: `#btn-meth-reset`, `#card-meth-presets`, `#kpi-meth-basis`, `#kpi-meth-factor`, `#view-settings`, `[data-preset]`
- **`src/components/phase2/MiniVsmView.tsx`**: `#btn-vsm-sim-half`, `#btn-vsm-sim-reset`, `#chart-vsm`, `#kpi-lead`, `#table-buffers`, `#view-vsm`, `[data-buffer-pdca]`
- **`src/components/phase2/PdcaView.tsx`**: `#btn-pdca-new`, `#btn-pdca-open-diff`, `#in-cost-changeovers`, `#in-cost-downtime`, `#in-cost-labor`, `#kpi-pdca-roi-annual`, `#kpi-pdca-smed`, `#kpi-pdca-vsm`, `#roi-card`, `#sel-pdca-source-filter`, `#table-pdca-consolidation`, `#view-pdca`, `[data-pdca-card]`, `[data-pdca-gain]`, `[data-pdca-jump]`
- **`src/components/phase2/PertView.tsx`**: `#btn-pert-autochain`, `#btn-pert-pdca`, `#chart-pert`, `#kpi-pert-cp`, `#view-pert`
- **`src/components/phase2/SmedView.tsx`**: `#btn-apply-epei`, `#btn-load-smed-template`, `#btn-smed-open-pdca`, `#chart-smed-gantt`, `#kpi-smed-downtime`, `#kpi-smed-pdca`, `#table-smed`, `#view-smed`, `[data-smed-crew]`, `[data-smed-pct]`, `[data-smed-source]`, `[data-smed-toggle]`
- **`src/components/phase2/SpaghettiView.tsx`**: `#btn-edit-layout`, `#kpi-walk-piece`, `#spaghetti-sim-bar`, `#table-corridors`, `#view-spaghetti`, `[data-corridor-pdca]`
- **`src/components/phase2/StandardWorkSopView.tsx`**: `#sel-gov-status`, `#sop-steps-list`, `#sws-sheet`, `#view-sop`, `[data-sop-annot-mode]`, `[data-sop-blur]`, `[data-sop-capture]`, `[data-sop-pdca]`
- **`src/components/phase2/VariationsMudasView.tsx`**: `#chart-dispersion`, `#chart-pareto`, `#kpi-sample-adequacy`, `#kpi-spikes`, `#muda-groups-panel`, `#table-muda-sim`, `#table-opstats`, `#table-spikes`, `#view-variations`, `[data-exclude-outliers]`, `[data-muda-pdca]`, `[data-muda-sim]`, `[data-op-clips]`, `[data-op-pdca]`
- **`src/components/phase2/YamazumiView.tsx`**: `#btn-add-variant`, `#btn-autobalance-rpw`, `#btn-autobalance-shared`, `#btn-exit-scenario`, `#btn-gen-scenarios`, `#btn-water-spider`, `#btn-yam-open-pdca`, `#chart-yamazumi`, `#chk-eliminate-muda`, `#chk-yam-ergo`, `#in-max-ops`, `#kaizen-panel`, `#sel-variant-mode`, `#shared-stations-bar`, `#table-ergo-exposure`, `#table-ergo-ops`, `#table-kaizen-moves`, `#view-yamazumi`, `[data-ergo-edit]`, `[data-ergo-pdca]`, `[data-ergo-preset]`, `[data-fixed-op]`, `[data-kaizen-pct]`, `[data-parallel-pdca]`, `[data-parallel-station]`, `[data-scenario-row]`, `[data-shared-st]`, `[data-split-op]`, `[data-split-pdca]`
- **`src/components/phase2/charts.tsx`**: `[data-gantt-bar]`
- **`src/components/phase2/shared.tsx`**: `#btn-pip-grid`, `#pip-close`, `#pip-grid-stage`, `#pip-modal`, `#pip-muda`, `#pip-take-list`, `[data-pip-take]`
- **`src/components/shared/LayoutCanvas.tsx`**: `[data-block]`

- **Dynamic / Prefix-Generated IDs**: `#DIV`, `#REF`, `#VALUE`, `#btn-edit-op-`, `#chart-spaghetti`, `#chk-pdca-sim-`, `#view-`, `#view-phase1`
