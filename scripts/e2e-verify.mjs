import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 4173;
const URL = `http://127.0.0.1:${PORT}/`;
const SHOTS = path.resolve('e2e-shots');
fs.mkdirSync(SHOTS, { recursive: true });

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch { /* retry */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not start within ${timeoutMs}ms`);
}

async function verifyPngExport(page, frameSelector, expectedMinW, expectedMinH) {
  const [pngDl] = await Promise.all([
    page.waitForEvent('download'),
    page.locator(`${frameSelector} button[title="Download PNG"]`).first().click(),
  ]);
  const pngPath = await pngDl.path();
  const buf = fs.readFileSync(pngPath);
  if (buf.length < 5000) throw new Error(`PNG download for ${frameSelector} unexpectedly small (${buf.length} bytes)`);
  if (buf.toString('ascii', 1, 4) !== 'PNG') throw new Error(`Download for ${frameSelector} is not a PNG`);
  const pngW = buf.readUInt32BE(16);
  const pngH = buf.readUInt32BE(20);
  if (pngW < expectedMinW || pngH < expectedMinH) {
    throw new Error(`PNG dimensions too small for ${frameSelector}: ${pngW}x${pngH} (expected >= ${expectedMinW}x${expectedMinH})`);
  }
  return { pngW, pngH, bytes: buf.length };
}

const viteBin = path.resolve('node_modules/.bin/vite');
const server = spawn(viteBin, ['preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
  stdio: 'ignore',
});

const errors = [];
let browser;

try {
  await waitForServer(URL);
  browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();

  page.on('pageerror', err => errors.push(`PAGEERROR: ${err.message}`));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(`CONSOLE.ERROR: ${msg.text()}`); });

  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForSelector('#phase1');
  await page.waitForSelector('#synthetic-stage');
  await page.waitForFunction(() => window.__timestudy?.state?.ui?.loaded === true);
  // 0. Native Welcome dialog check & dismiss
  const welcomeOpen = await page.locator('#welcome-dialog[open]').count();
  if (welcomeOpen > 0) {
    await page.click('#tab-welcome-guide');
    await page.click('#tab-welcome-start');
    await page.check('#chk-welcome-dont-show');
    await page.click('#btn-welcome-continue');
  }

  // 1. Phase 1 screenshot & layouts
  await page.screenshot({ path: path.join(SHOTS, '01-phase1.png') });
  await page.click('#btn-layout-menu');
  await page.click('[data-layout-preset="left_v_tf"]');
  if ((await page.getAttribute('#phase1', 'data-layout')) !== 'split_h') throw new Error('Expected split_h layout');
  await page.click('#btn-layout-menu');
  await page.click('[data-layout-preset="cinema"]');
  await page.click('#btn-drawer');
  await page.waitForSelector('#cinema-drawer');
  await page.click('#btn-layout-menu');
  await page.click('[data-layout-preset="top_v_tf"]');

  // Record a quick observation via virtual clock & verify Video Timing defaults (Auto operator, disabled filter, A-Z hotkey)
  await page.click('#btn-ctx-options');
  const videoDefaults = await page.evaluate(() => ({
    chain: document.querySelector('#chk-autochain')?.checked,
    pause: document.querySelector('#chk-autopause')?.checked,
    opAuto: document.querySelector('#sel-ctx-operator')?.value === '',
    filterChecked: document.querySelector('#chk-filter-op')?.checked,
    filterDisabled: document.querySelector('#chk-filter-op')?.disabled,
    firstBadge: document.querySelector('#lane-ed-o1 .badge')?.textContent,
  }));
  if (videoDefaults.chain !== false || videoDefaults.pause !== true || !videoDefaults.opAuto || videoDefaults.filterChecked !== false || videoDefaults.filterDisabled !== true || videoDefaults.firstBadge !== 'A') {
    throw new Error(`Expected Video defaults (autoChain=false, autoPause=true, Auto op, filter disabled, badge A), got ${JSON.stringify(videoDefaults)}`);
  }
  await page.click('#btn-ctx-options');
  const obsBefore = await page.evaluate(() => window.__timestudy.state.project.observations.length);
  await page.evaluate(() => { window.__timestudy.media.play(); window.__timestudy.media.seek(12); });
  await page.keyboard.press('a');
  await page.waitForSelector('#rec-indicator');
  await page.evaluate(() => window.__timestudy.media.seek(17.2));
  await page.keyboard.press('a');
  const afterCap = await page.evaluate(() => {
    const s = window.__timestudy.state;
    const latest = s.project.observations[s.project.observations.length - 1];
    const firstOp = s.project.operations.find(o => o.id === latest?.operationId);
    return {
      obs: s.project.observations.length,
      open: Object.keys(s.ui.openCaptures),
      playing: window.__timestudy.media.state.playing,
      latestOpId: latest?.operatorId,
      expectedDefaultOpId: firstOp?.defaultOperatorId,
    };
  });
  if (afterCap.obs !== obsBefore + 1) throw new Error(`Expected observation count ${obsBefore + 1}, got ${afterCap.obs}`);
  if (afterCap.open.length !== 0) throw new Error(`Expected no Auto-Chain in Video mode by default, got ${JSON.stringify(afterCap.open)}`);
  if (afterCap.playing !== false) throw new Error('Expected Auto-Pause on Stop in Video mode by default');
  if (afterCap.expectedDefaultOpId && afterCap.latestOpId !== afterCap.expectedDefaultOpId) {
    throw new Error(`Expected Auto operator to use ${afterCap.expectedDefaultOpId}, got ${afterCap.latestOpId}`);
  }
  await page.evaluate(() => { window.__timestudy.cancelCaptures(); window.__timestudy.undo(); });

  // Verify Operator override dropdown unlocks Filter ops and dynamically re-indexes A, B..., then Auto resets & disables filter
  await page.selectOption('#sel-ctx-operator', 'ed-op2');
  const ovrDisabled = await page.isDisabled('#chk-filter-op');
  if (ovrDisabled) throw new Error('Expected #chk-filter-op enabled after selecting operator override ed-op2');
  await page.click('#chk-filter-op');
  const filteredFirstBadge = await page.evaluate(() => document.querySelector('#timeline .tl-label .badge')?.textContent);
  if (filteredFirstBadge !== 'A') throw new Error(`Expected filtered first lane badge A, got ${filteredFirstBadge}`);
  await page.selectOption('#sel-ctx-operator', '');
  const resetFilterState = await page.evaluate(() => ({
    checked: document.querySelector('#chk-filter-op')?.checked,
    disabled: document.querySelector('#chk-filter-op')?.disabled,
  }));
  if (resetFilterState.checked !== false || resetFilterState.disabled !== true) {
    throw new Error(`Expected Auto operator to clear and disable #chk-filter-op, got ${JSON.stringify(resetFilterState)}`);
  }

  // Verify Live Stopwatch button present & test Floating popup + panel toggle in Phase 1
  await page.waitForSelector('#btn-live-stopwatch');
  await page.locator('#timeline .tl-bar').first().click();
  await page.waitForSelector('#obs-inspector');
  if ((await page.locator('#obs-popup').count()) !== 0) {
    throw new Error('Expected #obs-popup to stay closed when right panel is visible');
  }
  await page.click('#btn-layout-menu');
  await page.click('#btn-toggle-side');
  await page.locator('#timeline .tl-bar').first().click();
  await page.waitForSelector('#obs-popup');
  await page.click('#obs-popup .floating-popup-close');
  await page.click('#btn-layout-menu');
  await page.click('#btn-toggle-side');

  // Verify sidebar collapse & expand (#btn-collapse stays inside 58px collapsed sidebar)
  await page.click('#btn-collapse');
  await page.waitForFunction(() => document.querySelector('.app')?.classList.contains('collapsed'));
  const colGeom = await page.evaluate(() => {
    const sb = document.querySelector('.sidebar')?.getBoundingClientRect();
    const btn = document.querySelector('#btn-collapse')?.getBoundingClientRect();
    return sb && btn ? { sbRight: sb.right, btnLeft: btn.left, btnRight: btn.right, btnW: btn.width } : null;
  });
  if (!colGeom || colGeom.btnW < 10 || colGeom.btnRight > colGeom.sbRight + 1) {
    throw new Error(`Collapsed #btn-collapse clipped outside sidebar: ${JSON.stringify(colGeom)}`);
  }
  await page.click('#btn-collapse');
  await page.waitForFunction(() => !document.querySelector('.app')?.classList.contains('collapsed'));

  // 2. Executive Overview
  await page.click('#nav-overview');
  await page.waitForSelector('#view-overview');
  await page.screenshot({ path: path.join(SHOTS, '02-overview.png') });

  // 3. Variations & Mudas + Sample Adequacy KPI + Grouped Causes + Multi-clip PiP
  await page.click('#nav-variations');
  await page.waitForSelector('#view-variations');
  await page.waitForSelector('#kpi-sample-adequacy');
  await page.waitForSelector('#muda-groups-panel');
  const opClipBtn = page.locator('#table-opstats [data-op-clips]').first();
  await opClipBtn.click();
  await page.waitForSelector('#pip-modal');
  await page.waitForSelector('#pip-take-list [data-pip-take]');
  if ((await page.locator('#btn-pip-grid').count()) > 0) {
    await page.click('#btn-pip-grid');
    await page.waitForSelector('#pip-grid-stage');
  }
  await page.click('#pip-close');
  const spikes0 = Number(await page.textContent('#kpi-spikes .v'));
  if (!(spikes0 > 0)) throw new Error('Expected unexplained spikes in demo');
  await page.locator('#table-spikes button:has-text("Watch")').first().click();
  await page.waitForSelector('#pip-modal');
  await page.screenshot({ path: path.join(SHOTS, '03-variations-pip.png') });
  await page.locator('#pip-muda button:has-text("Motion")').click();
  const spikes1 = Number(await page.textContent('#kpi-spikes .v'));
  if (spikes1 !== spikes0 - 1) throw new Error(`Expected spikes to drop from ${spikes0} to ${spikes0 - 1}, got ${spikes1}`);
  await page.click('#pip-close');

  // 4. Gantt & SWCT (incl. All Operations & Show untimed)
  await page.click('#nav-gantt');
  await page.waitForSelector('#view-gantt');
  await page.waitForSelector('#chart-gantt-observed');
  await page.waitForSelector('#chart-gantt-swct');
  await page.selectOption('#sel-gantt-video', '__all');
  await page.getByText('All Operations').click();
  await page.screenshot({ path: path.join(SHOTS, '04-gantt.png') });

  // 5. Yamazumi Future State + Water Spider + A3 + RPW + REBA + Mixed-Model Variants
  await page.click('#nav-yamazumi');
  await page.waitForSelector('#view-yamazumi');
  await page.getByText('Kaizen Future State').click();
  await page.waitForSelector('#kaizen-panel');
  await page.click('#btn-water-spider');
  await page.screenshot({ path: path.join(SHOTS, '05-yamazumi-future.png') });
  await page.click('#btn-add-variant');
  await page.waitForSelector('#sel-variant-mode');
  await page.click('#chk-yam-ergo');
  await page.waitForSelector('#table-ergo-exposure');
  await page.locator('[data-ergo-preset$=":heavy"]').first().click();
  await page.click('#btn-autobalance-rpw');
  const yamPng = await verifyPngExport(page, '#view-yamazumi .chart-frame', 1800, 840);
  if (yamPng.pngW !== 1800 || yamPng.pngH !== 840) throw new Error(`Expected Yamazumi PNG 1800x840, got ${yamPng.pngW}x${yamPng.pngH}`);
  await page.screenshot({ path: path.join(SHOTS, '14-yamazumi-mixed-ergo.png') });

  // 5b. Standard Work SOP & SWS (with operation snapshot capture)
  await page.click('#nav-sop');
  await page.waitForSelector('#view-sop');
  await page.waitForSelector('#sop-steps-list');
  await page.locator('[data-sop-capture]').first().click();
  await page.screenshot({ path: path.join(SHOTS, '12-sop.png') });

  // 5c. SMED Analysis (gains routed to PDCA; no local #roi-card)
  await page.click('#nav-smed');
  await page.waitForSelector('#view-smed');
  await page.click('#btn-load-smed-template');
  await page.waitForSelector('#table-smed');
  await page.waitForSelector('#kpi-smed-pdca');
  const smedLocalRoi = await page.locator('#view-smed #roi-card').count();
  if (smedLocalRoi !== 0) throw new Error('SMED should not render a local #roi-card; gains live in 3. PDCA');
  await page.locator('[data-smed-toggle]').first().click();
  await page.screenshot({ path: path.join(SHOTS, '13-smed-roi.png') });

  // 6. Shopfloor Layout (1. Mesure) -> Spaghetti Diagram (2. Analyse)
  await page.click('#nav-layout');
  await page.waitForSelector('#view-layout');
  await page.waitForSelector('#layout-editor');
  await page.click('#btn-add-obstacle');
  await page.click('#btn-layout-open-spaghetti');
  await page.waitForSelector('#view-spaghetti');
  await page.waitForSelector('#chart-spaghetti');
  await page.getByText('Straight line').click();
  await page.getByText('Aisle routing (A*)').click();
  await verifyPngExport(page, '#view-spaghetti .chart-frame', 1200, 600);
  await page.click('#btn-mode-measured');
  const walkMeasured = parseFloat((await page.textContent('#kpi-walk-piece .v')) ?? '0');
  await page.click('#btn-mode-simulation');
  await page.waitForSelector('#spaghetti-sim-bar');
  const walkSimBefore = parseFloat((await page.textContent('#kpi-walk-piece .v')) ?? '0');
  await page.locator('#table-corridors [data-corridor-pdca]').first().click();
  const walkSimAfter = parseFloat((await page.textContent('#kpi-walk-piece .v')) ?? '0');
  if (!(walkSimAfter < walkSimBefore)) throw new Error(`Expected Spaghetti simulation walking after PDCA (${walkSimAfter}) < before (${walkSimBefore})`);
  await page.click('#btn-mode-measured');
  const walkBack = parseFloat((await page.textContent('#kpi-walk-piece .v')) ?? '0');
  if (Math.abs(walkBack - walkMeasured) > 0.2) throw new Error(`Expected Spaghetti measured restore ${walkMeasured}, got ${walkBack}`);
  await page.screenshot({ path: path.join(SHOTS, '06-spaghetti.png') });

  // 7. Mini-VSM & WIP (+ Simulation WIP / 2 check & baseline protection)
  await page.click('#nav-vsm');
  await page.waitForSelector('#view-vsm');
  await page.waitForSelector('#chart-vsm');
  const leadBase = parseFloat((await page.textContent('#kpi-lead .v')) ?? '0');
  await page.click('#btn-vsm-sim-half');
  const leadSim = parseFloat((await page.textContent('#kpi-lead .v')) ?? '0');
  if (!(leadSim < leadBase)) throw new Error(`Expected VSM simulation lead (${leadSim}) < measured (${leadBase})`);
  await page.click('#btn-vsm-sim-reset');
  await page.click('#btn-mode-measured');
  const leadBack = parseFloat((await page.textContent('#kpi-lead .v')) ?? '0');
  if (Math.abs(leadBack - leadBase) > 0.2) throw new Error(`Expected VSM measured restore ${leadBase}, got ${leadBack}`);
  await page.screenshot({ path: path.join(SHOTS, '07-vsm.png') });

  // 8. Takt & Capacity
  await page.click('#nav-capacity');
  await page.waitForSelector('#view-capacity');
  const capRows = await page.locator('#table-capacity tbody tr').count();
  if (capRows !== 5) throw new Error(`Expected 5 shift regimes, got ${capRows}`);
  await page.screenshot({ path: path.join(SHOTS, '08-capacity.png') });

  // 8b. Master PDCA & ROI Hub (verify consolidated KPI + table + create action)
  await page.click('#nav-pdca');
  await page.waitForSelector('#view-pdca');
  await page.waitForSelector('#kpi-pdca-roi-annual');
  await page.waitForSelector('#table-pdca-consolidation');
  await page.click('#btn-pdca-new');
  await page.waitForSelector('[data-pdca-card]');

  // 8c. Methodology & Settings (apply BTE/ILO preset -> verify multiplier -> reset)
  await page.click('#nav-settings');
  await page.waitForSelector('#view-settings');
  await page.click('[data-preset="classic-bte"]');
  const multText = await page.locator('#kpi-meth-factor .v').textContent();
  if (!multText || !multText.includes('1.120')) throw new Error(`Expected ×1.120 multiplier, got ${multText}`);
  await page.click('#btn-meth-reset');
  await page.screenshot({ path: path.join(SHOTS, '10-settings.png') });

  // 8d. PERT & Precedence (auto-chain + verify chart + verify Gantt SWCT renders cleanly)
  await page.click('#nav-pert');
  await page.waitForSelector('#view-pert');
  await page.click('#btn-pert-autochain');
  await page.waitForSelector('#chart-pert');
  await page.screenshot({ path: path.join(SHOTS, '11-pert.png') });
  await page.click('#nav-gantt');
  await page.waitForSelector('#kpi-gantt-wait');

  // 9. Compare view (T0/T1) & topbar 12-sheet Excel .xlsx download
  await page.click('#nav-compare');
  await page.waitForSelector('#view-compare');
  await page.click('#btn-diff-sim');
  await page.waitForSelector('#table-study-diff-kpis');
  await page.click('#btn-topbar-file');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#btn-file-export-xlsx'),
  ]);
  const dlPath = await download.path();
  const stat = fs.statSync(dlPath);
  if (stat.size < 4000) throw new Error(`Downloaded xlsx unexpectedly small (${stat.size} bytes)`);

  // 9b. Navigation + Standalone Live Stopwatch + Restored Live Multi-Track Gantt
  await page.click('#nav-pdca');
  await page.waitForSelector('#view-pdca');
  await page.click('#btn-pdca-open-diff');
  await page.waitForSelector('#view-compare');
  await page.click('#nav-gantt');
  await page.waitForSelector('#view-gantt');
  await page.click('#nav-overview');
  await page.waitForSelector('#view-overview');
  await page.click('#nav-phase1');
  await page.click('#btn-live-stopwatch');
  await page.waitForSelector('#live-stopwatch-stage');
  await page.waitForSelector('#timeline');
  const liveFilterDisabled = await page.evaluate(() => document.querySelector('#chk-filter-op')?.disabled);
  if (liveFilterDisabled !== true) {
    throw new Error(`Expected unified operator filter disabled in Auto, got ${liveFilterDisabled}`);
  }
  const obsBeforeLive = await page.evaluate(() => window.__timestudy.state.project.observations.length);
  await page.click('#btn-next-step');
  await page.evaluate(() => window.__timestudy.media.tick(3.2));
  await page.click('#btn-stop-step');
  const obsAfterLive = await page.evaluate(() => window.__timestudy.state.project.observations.length);
  if (obsAfterLive !== obsBeforeLive + 1) throw new Error(`Expected Live observation count ${obsBeforeLive + 1}, got ${obsAfterLive}`);
  const liveBars = await page.locator('#timeline .tl-bar').count();
  if (liveBars < 1) throw new Error('Expected Live Multi-Track Gantt (#timeline) to render at least 1 .tl-bar');
  await page.screenshot({ path: path.join(SHOTS, '15-live-stopwatch.png') });
  await page.evaluate(() => { window.__timestudy.cancelCaptures(); window.__timestudy.undo(); });

  // 9c. Built-in Demo C (EV-Pack Module 400V) -> Master 3. PDCA ROI + Yamazumi PNG check, then back to Demo A
  await page.click('#btn-topbar-file');
  await page.click('#btn-load-demo-c');
  await page.waitForSelector('#phase1');
  await page.click('#nav-pdca');
  await page.waitForSelector('#view-pdca');
  const demoCRoi = await page.textContent('#kpi-pdca-roi-annual');
  if (!demoCRoi || !demoCRoi.includes('78,033')) throw new Error(`Expected Demo C ROI 78,033 EUR/yr, got ${demoCRoi}`);
  await page.screenshot({ path: path.join(SHOTS, '16-demo-c-ev-pack.png') });
  await page.click('#nav-yamazumi');
  await page.waitForSelector('#chart-yamazumi');
  const demoCPng = await verifyPngExport(page, '#view-yamazumi .chart-frame', 1800, 840);
  if (demoCPng.pngW !== 1800 || demoCPng.pngH !== 840) throw new Error(`Expected Demo C Yamazumi PNG 1800x840, got ${demoCPng.pngW}x${demoCPng.pngH}`);
  await page.click('#btn-topbar-file');
  await page.click('#btn-load-demo-a');
  await page.waitForSelector('#phase1');

  // 10. Dark mode + 1280x720 check across Mesure / Analyse / PDCA views
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.click('#btn-topbar-settings');
  await page.click('#btn-theme');
  await page.click('#btn-close-settings');
  for (const v of ['ops_setup', 'layout', 'overview', 'pert', 'sop', 'smed', 'settings', 'pdca']) {
    await page.click(`#nav-${v}`);
    await page.waitForSelector(`#view-${v}`);
  }
  await page.click('#nav-overview');
  await verifyPngExport(page, '#view-overview .chart-frame', 1800, 840);
  await page.screenshot({ path: path.join(SHOTS, '09-dark-overview.png') });

  if (errors.length) {
    throw new Error(`Browser errors detected:\n${errors.join('\n')}`);
  }
  console.log(`E2E PASSED: 16 views verified, 0 console/page errors, xlsx=${stat.size} bytes, screenshots in ${SHOTS}`);
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
