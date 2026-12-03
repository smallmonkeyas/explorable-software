import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5c');
const runtime = resolve(root, 'runtime/g05c-atlas');
mkdirSync(output, {recursive: true});
mkdirSync(runtime, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const publicStatic = process.env.PUBLIC_STATIC === '1' || process.argv.includes('--public');
const suffix = publicStatic ? '-public' : '';
const expectedRegions = [
  'session-main', 'proxy-transport', 'input', 'display', 'audio', 'usb-devices',
  'clipboard', 'multi-display', 'guest-agent', 'user-session', 'execution-bus'
];
const expectedDimensions = {
  components: 14,
  business_capabilities: 10,
  protocol_messages: 8,
  process_thread_mechanisms: 4,
  ipc_cross_process_relations: 2,
  research_questions: 11
};
const sourcePaths = [
  'game/main.js', 'game/rover_ui.js', 'game/project_atlas_ui.js', 'game/project_atlas.json',
  'game/source_ui.js', 'game/styles.css', 'game/world_worker.js', 'backend/server.py',
  'tools/test_g05c_atlas_browser.mjs'
];
const report = {
  schema_version: 'ctp_world.g05c-atlas-browser.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'browser_operated_simulation_model_observation',
  public_static: publicStatic,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourcePaths.map(path => ({
    path,
    sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')
  })),
  url: process.env.GAME_URL || 'http://127.0.0.1:8765',
  checks: [],
  console_errors: [],
  expected_fault_console_errors: [],
  expected_fault_responses: 0,
  internal_api_requests: [],
  source_content_requests: [],
  real_component_requests: [],
  atlas_module_requests: [],
  atlas_data_requests: [],
  worker_urls: [],
  screenshots: [],
  video: null,
  video_decode_verified: false,
  production_ctp_execution_verified: false,
  x11_execution_verified: false,
  human_playtest: 'not_performed_automation_cannot_judge_product_experience'
};

function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}${details === undefined ? '' : ` ${JSON.stringify(details)}`}`);
}

const reportPath = resolve(output, publicStatic ? 'atlas_browser_public.json' : 'atlas_browser.json');
function writeReport() {
  report.result = report.checks.length === 16 && report.checks.every(item => item.passed) && !report.scenario_error ? 'passed' : 'failed';
  report.summary = {
    total: report.checks.length,
    passed: report.checks.filter(item => item.passed).length,
    failed: report.checks.filter(item => !item.passed).length
  };
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
}

async function capture(page, name) {
  const relative = publicStatic
    ? `reports/g0.5c/${name}-public.png`
    : `runtime/g05c-atlas/${name}.png`;
  await page.screenshot({path: resolve(root, relative), fullPage: false});
  report.screenshots.push(relative);
}

let localServer = null;
try {
  if (!process.env.GAME_URL) {
    for (const script of ['project_runtime_coverage.py', 'project_g05b1_coverage.py', 'project_atlas.py']) {
      execFileSync('python', [`tools/${script}`], {cwd: root, stdio: 'inherit'});
    }
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], {cwd: root, stdio: 'inherit'});
    execFileSync('python', ['tools/build_public_review.py', '--public-sources-output', 'dist/public-sources.json'], {
      cwd: root,
      stdio: 'inherit'
    });
    localServer = spawn(
      'python', ['backend/server.py', '--port', '0', '--static-root', 'dist'],
      {cwd: root, stdio: ['ignore', 'pipe', 'pipe']}
    );
    report.url = await new Promise((resolveUrl, reject) => {
      let stderr = '';
      localServer.stderr.on('data', chunk => {stderr += chunk;});
      localServer.once('error', reject);
      localServer.once('exit', code => reject(new Error(`local server exited ${code}: ${stderr}`)));
      localServer.stdout.on('data', chunk => {
        for (const line of String(chunk).split(/\r?\n/)) {
          if (!line.startsWith('{')) continue;
          try {resolveUrl(JSON.parse(line).url);} catch { /* Wait for the startup record. */ }
        }
      });
    });
  }
  const entryUrl = new URL(report.url);
  if (publicStatic) entryUrl.searchParams.set('public', '1');
  report.url = entryUrl.toString();
} catch (error) {
  report.failure_stage = 'preflight';
  report.scenario_error = String(error.stack || error);
  writeReport();
  console.error(error);
  localServer?.kill();
  process.exit(1);
}
let browser = null;
let context = null;
let page = null;
let video = null;

try {
  browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
  context = await browser.newContext({
    viewport: {width: 1440, height: 900},
    recordVideo: {dir: runtime, size: {width: 1440, height: 900}}
  });
  await context.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.__atlasWorkerUrls = [];
    window.Worker = class extends NativeWorker {
      constructor(url, options) {
        super(url, options);
        window.__atlasWorkerUrls.push(String(url));
      }
    };
  });
  page = await context.newPage();
  video = page.video();
  page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const entry = `console: ${message.text()}`;
    if (entry.includes('503') && report.expected_fault_console_errors.length < report.expected_fault_responses) {
      report.expected_fault_console_errors.push({message: entry, reason: 'intentional_first_atlas_projection_failure'});
    } else report.console_errors.push(entry);
  });
  page.on('request', request => {
    const url = new URL(request.url());
    const pathname = url.pathname;
    if (pathname.startsWith('/api/')) report.internal_api_requests.push(`${request.method()} ${pathname}`);
    if (pathname === '/api/sources/content') report.source_content_requests.push(Object.fromEntries(url.searchParams));
    if (pathname === '/api/g05b-input/execute') report.real_component_requests.push(request.method());
    const basename = pathname.split('/').at(-1) || '';
    if (/^project_atlas_ui(?:-[\w-]+)?\.js$/.test(basename)) report.atlas_module_requests.push(request.method());
    if (/^project_atlas(?:-[\w-]+)?\.json$/.test(basename)) report.atlas_data_requests.push(request.method());
  });

  const atlasDataRoute = /\/project_atlas(?:-[\w-]+)?\.json(?:\?|$)/;
  const failFirstAtlasRead = async route => {
    report.expected_fault_responses += 1;
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({error: 'intentional_atlas_read_failure'})
    });
  };
  await page.route(atlasDataRoute, failFirstAtlasRead);
  await page.goto(report.url, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__gameReady === true);
  await page.locator('#rover-connect').click();
  await page.waitForFunction(() => {
    const rover = window.__gameTest.getState().rover;
    return rover.session.state === 'ready' && rover.client.presented_frame_id;
  });
  await page.locator('#rover-display').click();
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__gameTest.getState().rover.operations.some(
    item => item.action?.code === 'KeyW' && item.action?.phase === 'down'
  ));
  const down = await page.evaluate(() => window.__gameTest.getState().rover.operations.find(
    item => item.action?.code === 'KeyW' && item.action?.phase === 'down'
  ));
  await page.locator('#rover-atlas').click();
  const presentationAtEntry = await page.evaluate(() => ({
    drawn: document.querySelector('#rover-panel').dataset.clientFrameId || null,
    presented: window.__gameTest.getState().rover.client.presented_frame_id,
    presentedCount: window.__gameTest.getState().rover.metrics.presented_frames
  }));
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => window.__gameTest.getProjectAtlasState().state === 'error');
  await page.unroute(atlasDataRoute, failFirstAtlasRead);
  await page.waitForFunction(gestureId => window.__gameTest.getState().rover.operations.some(
    item => item.action?.code === 'KeyW' && item.action?.phase === 'up'
      && item.action?.gesture_id === gestureId && item.action?.reason === 'atlas_observation'
  ), down.gesture_id);
  const entry = await page.evaluate(() => ({
    atlas: window.__gameTest.getProjectAtlasState(),
    driving: window.__gameTest.isRoverDriving(),
    operations: window.__gameTest.getState().rover.operations.map(item => ({
      id: item.operation_id,
      code: item.action?.code,
      phase: item.action?.phase,
      gestureId: item.action?.gesture_id,
      reason: item.action?.reason
    })),
    errorText: document.querySelector('#project-atlas-detail').textContent,
    nodes: document.querySelectorAll('.project-atlas-node').length
  }));
  check('G05C-ATLAS-001', 'the normal Rover button dynamically opens Atlas and releases the actual held W gesture', report.atlas_module_requests.length === 1 && report.atlas_data_requests.length === 1 && !entry.driving && entry.operations.some(item => item.phase === 'up' && item.gestureId === down.gesture_id && item.reason === 'atlas_observation'), {downId: down.operation_id, moduleRequests: report.atlas_module_requests.length, dataRequests: report.atlas_data_requests.length, ...entry});
  check('G05C-ATLAS-002', 'an intentional projection failure stays explicit and never falls back to static demo regions', entry.atlas.open && entry.atlas.state === 'error' && entry.atlas.regionCount === 0 && entry.nodes === 0 && entry.errorText.includes('读取失败') && entry.errorText.includes('未使用静态演示数据替代'), {state: entry.atlas, errorText: entry.errorText});

  await page.locator('#project-atlas-detail button.primary').click();
  await page.waitForFunction(() => window.__gameTest.getProjectAtlasState().state === 'ready');
  const loaded = await page.evaluate(() => ({
    atlas: window.__gameTest.getProjectAtlasState(),
    regionIds: [...document.querySelectorAll('.project-atlas-node')].map(node => node.dataset.regionId),
    relations: document.querySelectorAll('#project-atlas-relations line').length,
    dimensions: Object.fromEntries([...document.querySelectorAll('.project-atlas-dimension')].map(node => [node.dataset.dimension, Number(node.querySelector('b').textContent)])),
    revision: document.querySelector('#project-atlas-revision').textContent,
    scope: document.querySelector('#project-atlas-scope').textContent,
    policy: document.querySelector('#project-atlas-personal').textContent,
    focusInside: document.querySelector('#project-atlas').contains(document.activeElement),
    activeElement: document.activeElement?.id || null
  }));
  check('G05C-ATLAS-003', 'retry loads the exact public registry with eleven regions, twelve relations and six independent denominators', JSON.stringify(loaded.regionIds) === JSON.stringify(expectedRegions) && JSON.stringify(loaded.dimensions) === JSON.stringify(expectedDimensions) && loaded.relations === 12 && loaded.atlas.regionCount === 11 && loaded.revision === '2026.12.03-g05c-a.1' && loaded.scope.includes('不代表完整 CTP') && loaded.scope.includes('不生成全项目掌握百分比') && loaded.policy.includes('P 由玩家本人评估'), loaded);
  check('G05C-ATLAS-004', 'successful retry leaves keyboard focus inside the Atlas dialog', loaded.focusInside, {activeElement: loaded.activeElement});
  await capture(page, 'atlas-ready');

  const tickBefore = await page.evaluate(() => window.__gameTest.getState().tick);
  await page.waitForFunction(tick => window.__gameTest.getState().tick >= tick + 3, tickBefore);
  const continuing = await page.evaluate(() => ({
    tick: window.__gameTest.getState().tick,
    header: document.querySelector('#project-atlas-world-tick').textContent,
    workers: window.__atlasWorkerUrls.slice(),
    atlas: window.__gameTest.getProjectAtlasState()
  }));
  report.worker_urls = continuing.workers;
  check('G05C-ATLAS-005', 'Atlas consumes the sole continuing world Worker without owning scheduling or creating another Worker', continuing.tick >= tickBefore + 3 && continuing.header.includes('Rover 世界持续运行') && continuing.workers.length === 1 && continuing.workers[0].includes('world_worker') && !continuing.atlas.worldSchedulingOwned, {tickBefore, ...continuing});

  await page.waitForFunction(baseline => {
    const state = window.__gameTest.getState();
    const drawn = document.querySelector('#rover-panel').dataset.clientFrameId;
    return drawn && drawn !== baseline.drawn && state.rover.metrics.presented_frames === baseline.presentedCount;
  }, presentationAtEntry);
  const obscured = await page.evaluate(() => ({
    tick: window.__gameTest.getState().tick,
    drawn: document.querySelector('#rover-panel').dataset.clientFrameId,
    presented: window.__gameTest.getState().rover.client.presented_frame_id,
    presentedCount: window.__gameTest.getState().rover.metrics.presented_frames
  }));
  await page.waitForFunction(tick => window.__gameTest.getState().tick >= tick + 3, obscured.tick);
  const stillObscured = await page.evaluate(() => ({
    tick: window.__gameTest.getState().tick,
    drawn: document.querySelector('#rover-panel').dataset.clientFrameId,
    presented: window.__gameTest.getState().rover.client.presented_frame_id,
    presentedCount: window.__gameTest.getState().rover.metrics.presented_frames
  }));
  check('G05C-ATLAS-006', 'a newly delivered frame is drawn but never visibly acknowledged while Atlas obscures it across continuing ticks', stillObscured.presentedCount === presentationAtEntry.presentedCount && obscured.presentedCount === presentationAtEntry.presentedCount && obscured.drawn !== presentationAtEntry.drawn && stillObscured.drawn !== stillObscured.presented && stillObscured.presented === obscured.presented, {presentationAtEntry, first: obscured, later: stillObscured});

  await page.locator('#project-atlas-return').focus();
  await page.keyboard.press('Tab');
  const tabFocus = await page.evaluate(() => document.activeElement?.id);
  await page.keyboard.press('ArrowRight');
  const afterRight = await page.evaluate(() => window.__gameTest.getProjectAtlasState().selectedRegionId);
  await page.keyboard.press('End');
  const afterEnd = await page.evaluate(() => window.__gameTest.getProjectAtlasState().selectedRegionId);
  await page.keyboard.press('Home');
  const afterHome = await page.evaluate(() => ({
    selected: window.__gameTest.getProjectAtlasState().selectedRegionId,
    focus: document.activeElement?.id,
    detail: document.querySelector('#project-atlas-detail').dataset.regionId
  }));
  check('G05C-ATLAS-007', 'Tab, arrows, End and Home operate real region nodes and keep detail selection synchronized', tabFocus === 'atlas-region-session-main' && afterRight === 'proxy-transport' && afterEnd === 'execution-bus' && afterHome.selected === 'session-main' && afterHome.focus === 'atlas-region-session-main' && afterHome.detail === 'session-main', {tabFocus, afterRight, afterEnd, afterHome});

  const beforeShortcuts = await page.evaluate(() => ({
    player: window.__gameTest.getPlayer(),
    view: window.__gameTest.getView(),
    paused: window.__gameTest.getState().paused,
    operations: window.__gameTest.getState().rover.operations.map(item => item.operation_id),
    knowledgePanel: window.__gameTest.isPanelVisible('knowledge-panel'),
    selected: window.__gameTest.getProjectAtlasState().selectedRegionId
  }));
  for (const key of ['KeyW', 'KeyV', 'KeyF', 'KeyG', 'KeyE', 'KeyK', 'KeyM', 'KeyP', 'Space']) {
    await page.keyboard.press(key);
  }
  await page.waitForTimeout(180);
  const afterShortcuts = await page.evaluate(() => ({
    player: window.__gameTest.getPlayer(),
    view: window.__gameTest.getView(),
    paused: window.__gameTest.getState().paused,
    operations: window.__gameTest.getState().rover.operations.map(item => item.operation_id),
    knowledgePanel: window.__gameTest.isPanelVisible('knowledge-panel'),
    selected: window.__gameTest.getProjectAtlasState().selectedRegionId,
    atlasOpen: window.__gameTest.getProjectAtlasState().open,
    driving: window.__gameTest.isRoverDriving()
  }));
  check('G05C-ATLAS-008', 'main-world movement and hotkeys do not leak through the modal Atlas', afterShortcuts.atlasOpen && !afterShortcuts.driving && JSON.stringify(afterShortcuts.player) === JSON.stringify(beforeShortcuts.player) && afterShortcuts.view === beforeShortcuts.view && afterShortcuts.paused === beforeShortcuts.paused && JSON.stringify(afterShortcuts.operations) === JSON.stringify(beforeShortcuts.operations) && afterShortcuts.knowledgePanel === beforeShortcuts.knowledgePanel && afterShortcuts.selected === beforeShortcuts.selected, {before: beforeShortcuts, after: afterShortcuts});

  const accounts = await page.evaluate(() => ({
    atlas: window.__gameTest.getProjectAtlasState(),
    editableControls: document.querySelectorAll('#project-atlas input, #project-atlas textarea, #project-atlas select, #project-atlas [contenteditable="true"]').length,
    personalWriterExposed: typeof window.__gameTest.setPersonalCoverage !== 'undefined',
    pText: document.querySelector('#project-atlas-detail [data-account="P"]').textContent
  }));
  check('G05C-ATLAS-009', 'Atlas exposes no personal-ledger writer and never converts reading into a P assessment', !accounts.atlas.personalAssessmentWritable && !accounts.personalWriterExposed && accounts.editableControls === 0 && accounts.pText.includes('由玩家本人评估') && accounts.pText.includes('AI 不代填'), accounts);

  const knowledgeId = 'G05B1-K-SESSION-READINESS-001';
  await page.locator(`#project-atlas-detail [data-knowledge-id="${knowledgeId}"]`).click();
  await page.waitForFunction(id => window.__gameTest.isSourceOpen()
    && document.querySelector('#source-navigator-title').textContent.includes(id)
    && !document.querySelector('.source-navigator-status').textContent.includes('正在读取'), knowledgeId);
  const source = await page.evaluate(() => ({
    title: document.querySelector('#source-navigator-title').textContent,
    status: document.querySelector('.source-navigator-status').textContent,
    publicStatic: document.querySelector('.source-navigator-overlay').dataset.publicStatic,
    atlasOpen: window.__gameTest.getProjectAtlasState().open,
    sourceButtons: document.querySelectorAll('.source-navigator-sources [data-source-id]').length
  }));
  check('G05C-ATLAS-010', 'an Atlas region reuses Source Navigator while preserving local evidence versus public redaction', source.atlasOpen && source.title.includes(knowledgeId) && source.publicStatic === String(publicStatic) && (publicStatic ? source.status.includes('公开静态说明已加载') && source.sourceButtons === 0 && report.source_content_requests.length === 0 : source.status.includes('已登记') && source.publicStatic === 'false'), {publicStatic, sourceContentRequests: report.source_content_requests.length, ...source});
  await capture(page, 'atlas-source');

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.isSourceOpen() && window.__gameTest.getProjectAtlasState().open);
  const afterSourceEscape = await page.evaluate(() => ({
    activeKnowledgeId: document.activeElement?.dataset?.knowledgeId || null,
    activeElement: document.activeElement?.id || null,
    atlasOpen: window.__gameTest.getProjectAtlasState().open,
    sourceOpen: window.__gameTest.isSourceOpen()
  }));
  check('G05C-ATLAS-011', 'the first Escape closes only Source Navigator and restores focus to its Atlas source button', afterSourceEscape.atlasOpen && !afterSourceEscape.sourceOpen && afterSourceEscape.activeKnowledgeId === knowledgeId, afterSourceEscape);

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.getProjectAtlasState().open);
  await page.waitForFunction(frame => window.__gameTest.getState().rover.client.presented_frame_id === frame, obscured.drawn);
  const returned = await page.evaluate(() => ({
    ready: window.__gameTest.getState().rover.session.state === 'ready',
    driving: window.__gameTest.isRoverDriving(),
    focus: document.activeElement?.id,
    drawn: document.querySelector('#rover-panel').dataset.clientFrameId,
    presented: window.__gameTest.getState().rover.client.presented_frame_id,
    presentedCount: window.__gameTest.getState().rover.metrics.presented_frames
  }));
  check('G05C-ATLAS-012', 'the second Escape returns to the same Rover, restores its entry focus and acknowledges the already drawn obscured frame', returned.ready && !returned.driving && returned.focus === 'rover-atlas' && returned.presented === obscured.drawn && returned.drawn === returned.presented && returned.presentedCount === presentationAtEntry.presentedCount + 1, {presentationAtEntry, obscured, returned});

  const dataRequestsBeforeReopen = report.atlas_data_requests.length;
  await page.locator('#rover-atlas').click();
  await page.waitForFunction(() => window.__gameTest.getProjectAtlasState().state === 'ready');
  const reopened = await page.evaluate(() => ({
    atlas: window.__gameTest.getProjectAtlasState(),
    workers: window.__atlasWorkerUrls.slice(),
    selected: window.__gameTest.getProjectAtlasState().selectedRegionId
  }));
  check('G05C-ATLAS-013', 'closing and reopening reuses the loaded DTO and the same sole Worker without another registry fetch', reopened.atlas.open && reopened.selected === 'session-main' && report.atlas_data_requests.length === dataRequestsBeforeReopen && report.atlas_module_requests.length === 1 && reopened.workers.length === 1, {dataRequestsBeforeReopen, dataRequestsAfterReopen: report.atlas_data_requests.length, moduleRequests: report.atlas_module_requests.length, ...reopened});

  await page.setViewportSize({width: 700, height: 640});
  await page.waitForTimeout(180);
  const small = await page.evaluate(() => ({
    width: innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    overlay: document.querySelector('#project-atlas').getBoundingClientRect().toJSON(),
    returnRect: document.querySelector('#project-atlas-return').getBoundingClientRect().toJSON(),
    dimensionColumns: getComputedStyle(document.querySelector('#project-atlas-dimensions')).gridTemplateColumns,
    nodes: document.querySelectorAll('.project-atlas-node').length
  }));
  check('G05C-ATLAS-014', 'the 700x640 layout keeps the Atlas, return control and all regions available without global horizontal overflow', small.documentWidth <= 700 && small.overlay.width === 700 && small.returnRect.width > 0 && small.returnRect.left >= 0 && small.returnRect.right <= 700 && small.nodes === 11 && small.dimensionColumns.split(' ').length === 2, small);
  await capture(page, 'atlas-small');
  await page.setViewportSize({width: 1440, height: 900});
  await page.locator('#project-atlas-return').click();
  await page.waitForFunction(() => !window.__gameTest.getProjectAtlasState().open);

  const networkBoundary = publicStatic
    ? report.internal_api_requests.length === 0 && report.source_content_requests.length === 0 && report.real_component_requests.length === 0
    : report.internal_api_requests.every(item => item === 'GET /api/health' || item === 'GET /api/sources') && report.source_content_requests.length === 0 && report.real_component_requests.length === 0;
  check('G05C-ATLAS-015', 'the complete Atlas path respects its network boundary and never invokes real-component execution', networkBoundary, {publicStatic, internalApi: report.internal_api_requests, sourceContentRequests: report.source_content_requests, realComponentRequests: report.real_component_requests});
  check('G05C-ATLAS-016', 'no unexpected browser errors occur; the intentional first 503 is separately accounted', report.console_errors.length === 0 && report.expected_fault_console_errors.length === 1 && report.expected_fault_responses === 1, {unexpected: report.console_errors, expectedFault: report.expected_fault_console_errors, expectedFaultResponses: report.expected_fault_responses});
} catch (error) {
  report.failure_stage = 'browser_scenario';
  report.scenario_error = String(error.stack || error);
  console.error(error);
} finally {
  try {
    await context?.close();
    if (video) {
      const relative = publicStatic
        ? 'reports/g0.5c/atlas-browser-public.webm'
        : 'runtime/g05c-atlas/atlas-browser.webm';
      await video.saveAs(resolve(root, relative));
      report.video = relative;
    }
  } catch (error) {
    report.video_error = String(error.stack || error);
    report.scenario_error = [report.scenario_error, report.video_error].filter(Boolean).join('\n');
  } finally {
    writeReport();
    await browser?.close();
    localServer?.kill();
  }
}
if (report.result !== 'passed') process.exitCode = 1;
