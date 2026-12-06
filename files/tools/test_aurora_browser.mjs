import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, relative, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const publicStatic = process.env.PUBLIC_STATIC === '1' || process.argv.includes('--public');
const suffix = publicStatic ? '-public' : '';
const output = resolve(root, process.env.AURORA_OUTPUT_DIR || 'reports/aurora');
const workspacePath = path => relative(root, path).replace(/\\/g, '/');
mkdirSync(resolve(output, 'videos'), {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const baseUrl = (process.env.GAME_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
const auroraEntry = new URL(`${baseUrl}/`);
auroraEntry.searchParams.set('experience', 'aurora');
if (publicStatic) auroraEntry.searchParams.set('public', '1');
const defaultEntry = new URL(`${baseUrl}/`);
if (publicStatic) defaultEntry.searchParams.set('public', '1');
const auroraUrl = auroraEntry.href;
const sourcePaths = [
  'game/main.js',
  'game/aurora_ui.js',
  'game/aurora_scene.js',
  'game/aurora_model.js',
  'game/guest_tool_model.js',
  'game/world_worker.js',
  'game/source_ui.js',
  'tools/test_aurora_browser.mjs'
];
const report = {
  schema_version: 'ctp_world.aurora-browser.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'browser_simulation_model',
  public_static: publicStatic,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  url: auroraUrl,
  checks: [],
  scenario_errors: [],
  console_errors: [],
  internal_api_requests: [],
  source_content_requests: [],
  real_component_requests: [],
  screenshots: {},
  video: null,
  video_decode_verified: false,
  productionExecution: false,
  guestToolExecutorExecuted: false,
  realCtpInputChainExecuted: false,
  visibility_scope: 'DOM visibility, WebGL scene flags, viewport screenshots and decoded browser recording; not human sight or production CTP scanout',
  human_playtest: 'not_performed_automation_cannot_judge_belonging_character_appeal_or_long_term_attraction'
};
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const context = await browser.newContext({
  viewport: {width: 1440, height: 900},
  deviceScaleFactor: 1,
  recordVideo: {dir: resolve(output, 'videos'), size: {width: 1440, height: 900}}
});
const page = await context.newPage();
const video = page.video();
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);});
page.on('response', response => {
  if (response.status() >= 400) report.console_errors.push(`http ${response.status()}: ${response.url()}`);
});
page.on('request', request => {
  const url = new URL(request.url());
  if (/\/api(?:\/|$)/.test(url.pathname)) report.internal_api_requests.push(`${request.method()} ${url.pathname}`);
  if (url.pathname.endsWith('/api/sources/content')) report.source_content_requests.push(request.method());
  if (url.pathname.endsWith('/api/g05b-input/execute')) report.real_component_requests.push(request.method());
});

function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}`);
}
async function state() {return page.evaluate(() => window.__gameTest.getState());}
async function projection() {return page.evaluate(() => window.__gameTest.getAuroraProjection());}
async function wait(predicate, argument = null, timeout = 30000) {await page.waitForFunction(predicate, argument, {timeout});}
async function screenshot(name) {
  const path = resolve(output, `${name}${suffix}.png`);
  await page.screenshot({path});
  report.screenshots[`${name}${suffix}`] = {
    path: workspacePath(path),
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    bytes: statSync(path).size
  };
}

async function verifyVideoPlayback(videoPath) {
  const verificationContext = await browser.newContext();
  try {
    const verificationPage = await verificationContext.newPage();
    await verificationPage.goto(pathToFileURL(videoPath).href, {waitUntil: 'domcontentloaded'});
    await verificationPage.waitForSelector('video', {timeout: 10000});
    return await verificationPage.evaluate(() => new Promise((resolvePlayback, rejectPlayback) => {
      const media = document.querySelector('video');
      let settled = false;
      const timer = setTimeout(() => finish(new Error('Aurora video did not reach ended within 60 seconds')), 60000);
      function finish(error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {rejectPlayback(error); return;}
        const quality = media.getVideoPlaybackQuality?.();
        resolvePlayback({
          browser_reached_ended: media.ended,
          duration_s: Number.isFinite(media.duration) ? media.duration : media.currentTime,
          presented_frames: quality?.totalVideoFrames ?? null,
          dropped_frames: quality?.droppedVideoFrames ?? null,
          media_error: media.error?.message || null
        });
      }
      media.addEventListener('ended', () => finish());
      media.addEventListener('error', () => finish(new Error(media.error?.message || 'Aurora video decode error')));
      media.playbackRate = 4;
      media.play().catch(error => finish(error));
    }));
  } finally {
    await verificationContext.close();
  }
}

try {
  await page.goto(auroraUrl, {waitUntil: 'domcontentloaded'});
  await wait(() => window.__gameReady === true);
  let current = await state();
  let view = await projection();
  check('AURORA-BROWSER-001', 'Aurora URL enters the visible living place and automatically opens its panel', current.experience === 'aurora' && current.mode === 'business' &&
    view.experience === 'aurora' && view.visible && view.ui.open && await page.locator('#aurora-panel').isVisible() &&
    (await page.locator('#brand-title').textContent()).includes('林间居所'), view);
  check('AURORA-BROWSER-002', 'other business presentations do not intrude into the initial Aurora home', await page.locator('#rover-panel').isHidden() &&
    await page.locator('#business-panel').isHidden() && await page.locator('.resources').isHidden() && await page.locator('.mission').isHidden());
  await screenshot('aurora-entry');

  await page.locator('#aurora-tea').click();
  await page.locator('#aurora-plant').click();
  await page.locator('#aurora-light').click();
  await page.locator('#aurora-rest').click();
  await wait(() => {
    const aurora = window.__gameTest.getState().aurora;
    return aurora.life.teaCount === 1 && aurora.life.plantCareCount === 1 && aurora.life.restCount === 1 && aurora.life.light === 'bright';
  });
  current = await state();
  check('AURORA-BROWSER-003', 'real panel buttons perform life activities without starting research', current.aurora.research.heard === false &&
    current.aurora.life.teaCount === 1 && current.aurora.life.plantCareCount === 1 && current.aurora.life.restCount === 1 &&
    current.aurora.sharedMemories.length >= 3 && current.aurora.creation.installed === false);
  await screenshot('aurora-life');

  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'offered');
  await page.locator('#aurora-accept').click();
  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'accepted');
  await page.locator('#aurora-talk').click();
  await wait(() => window.__gameTest.getState().aurora.events.some(event => event.type === 'linlan_boundary_asserted'));
  current = await state();
  const acceptedEvent = current.aurora.events.find(event => event.type === 'aurora_accept_invitation');
  const offeredEvent = current.aurora.events.find(event => event.type === 'linlan_tea_invited');
  check('AURORA-BROWSER-004', 'autonomous invitation is acceptable and a quiet boundary is not punished', current.aurora.life.teaCount === 2 &&
    acceptedEvent?.causal_event_ids.includes(offeredEvent?.event_id) && current.aurora.events.some(event =>
      event.type === 'linlan_boundary_asserted' && event.playerPunished === false) && current.aurora.ownGoal.playerMayCompleteForHer === false);

  await page.locator('#aurora-listen').click();
  await wait(() => window.__gameTest.getState().aurora.research.heard && window.__gameTest.getAuroraProjection().ui.activeTab === 'research');
  await page.locator('#aurora-hypothesis').fill('浏览器纵切片：原请求迟到且仍追加时，新请求 ID 会重复同一语义键。');
  await page.locator('#aurora-run').click();
  await wait(() => window.__gameTest.getState().aurora.research.selectedExperimentId && window.__gameTest.getAuroraProjection().ui.renderedEvents > 0);
  current = await state();
  const selected = current.aurora.research.records.find(record => record.experiment.experimentId === current.aurora.research.selectedExperimentId);
  view = await projection();
  check('AURORA-BROWSER-005', 'research UI renders metrics and event streams from the actual Worker record', selected?.experiment.worlds.A.metrics.appendSideEffects === 2 &&
    selected?.experiment.worlds.B.metrics.appendSideEffects === 1 && selected?.experiment.worlds.B.metrics.unknownOutcomes === 1 &&
    selected?.experiment.comparison.naiveReplaySafetyClaimFalsified === true && selected?.hypothesis.includes('浏览器纵切片') &&
    view.ui.renderedEvents === selected.experiment.worlds.A.events.length + selected.experiment.worlds.B.events.length &&
    (await page.locator('#aurora-a-effects').textContent()).startsWith('2') && (await page.locator('#aurora-b-effects').textContent()).startsWith('1'));
  check('AURORA-BROWSER-006', 'research UI keeps V4.0 document review separate from unexecuted engineering acceptance', selected?.experiment.v4Reviewed === true &&
    selected?.experiment.v4DocumentReview.status === 'complete_static_review' && selected?.experiment.v4DocumentReview.engineeringAcceptanceExecuted === false &&
    selected?.experiment.guestToolExecutorExecuted === false && (await page.locator('.aurora-boundary').textContent()).includes('工程验收未执行'));
  await screenshot('aurora-research');

  await page.locator('#aurora-source').click();
  await wait(() => window.__gameTest.isSourceOpen());
  await wait(() => !document.querySelector('.source-navigator-status')?.textContent.includes('正在读取'));
  const sourceStatus = await page.locator('.source-navigator-status').textContent();
  const sourceError = await page.locator('.source-navigator-overlay').getAttribute('data-local-evidence-error');
  const sourceButtons = page.locator('.source-navigator-sources [data-source-id]');
  const sourceCount = await sourceButtons.count();
  const sourceTitle = await page.locator('#source-navigator-title').textContent();
  const sourceEvidence = await page.locator('.source-navigator-evidence').textContent();
  check('AURORA-BROWSER-007', 'Source Navigator preserves Aurora evidence classes in local and public modes', sourceTitle.includes('AURORA-K-GUEST-ARCHIVE-001') &&
    sourceEvidence.includes('simulation_model') && sourceEvidence.includes('static_source_inspection') &&
    (publicStatic
      ? sourceStatus.includes('公开静态说明') && sourceCount === 0 && sourceError !== 'true'
      : sourceError === 'false' && sourceStatus.includes('已登记') && sourceCount > 0),
    {publicStatic, sourceStatus, sourceError, sourceCount});
  if (publicStatic) {
    check('AURORA-BROWSER-008', 'public Source Navigator withholds internal source locations and content', sourceCount === 0 &&
      report.source_content_requests.length === 0 && await page.locator('.source-navigator-viewer pre:visible').count() === 0,
      {sourceContentRequests: report.source_content_requests, sourceCount});
  } else if (sourceCount > 0) {
    await sourceButtons.first().click();
    await page.locator('.source-navigator-viewer pre').waitFor({state: 'visible', timeout: 10000});
    check('AURORA-BROWSER-008', 'registered source content passes current hash validation and is readable', (await page.locator('.source-navigator-viewer').textContent()).includes('SHA-256') &&
      (await page.locator('.source-navigator-viewer pre').textContent()).length > 40);
  } else {
    check('AURORA-BROWSER-008', 'registered source content passes current hash validation and is readable', false, {sourceStatus, sourceError});
  }
  await page.keyboard.press('Escape');
  await wait(() => !window.__gameTest.isSourceOpen());
  check('AURORA-BROWSER-009', 'Escape closes only Source Navigator and restores focus inside the Aurora panel', await page.locator('#aurora-panel').isVisible() &&
    await page.evaluate(() => document.querySelector('#aurora-panel').contains(document.activeElement)));

  // Let the existing transport reach a state where holding and in-flight motion
  // can be observed together. No direct state writes are used by this test.
  await wait(() => {
    const remote = window.__gameTest.getState().remote;
    return remote.stock >= 4 && remote.in_transit > 0;
  }, null, 40000);
  await page.locator('#aurora-install').click();
  await wait(() => window.__gameTest.getState().aurora.creation.installed && window.__gameTest.getAuroraProjection().ui.activeTab === 'shelf');
  current = await state();
  view = await projection();
  check('AURORA-BROWSER-010', 'creation adds one page to both the panel and the Three.js shelf', current.aurora.journalPages.length === 1 &&
    current.aurora.creation.sourceExperimentId === current.aurora.research.selectedExperimentId && view.archiverVisible && view.archivedPageVisible &&
    view.ui.renderedPages === 1 && await page.locator('[data-page-id="linlan-field-guide-001"]').isVisible());
  await screenshot('aurora-created');

  const heldBeforeState = await state();
  const heldBefore = heldBeforeState.remote;
  await wait(before => {
    const currentState = window.__gameTest.getState();
    const remote = currentState.remote;
    return currentState.tick >= before.tick + 3 && remote.production_holding && remote.stock === before.stock &&
      remote.in_transit === before.in_transit && remote.transport_progress_s > before.transport_progress_s;
  }, {stock: heldBefore.stock, in_transit: heldBefore.in_transit, transport_progress_s: heldBefore.transport_progress_s, tick: heldBeforeState.tick});
  const heldLaterState = await state();
  const heldLater = heldLaterState.remote;
  view = await projection();
  check('AURORA-BROWSER-011', 'holding freezes production while the same in-flight transport and world ticks continue', heldLaterState.tick >= current.tick + 2 &&
    heldLater.production_holding && heldLater.producer_progress_s === heldBefore.producer_progress_s &&
    heldLater.transport_progress_s > heldBefore.transport_progress_s && view.productionHolding &&
    (await page.locator('#aurora-transport-state').getAttribute('data-holding')) === 'true', {before: heldBefore, later: heldLater});
  await screenshot('aurora-holding');

  // Use actual movement keys to approach the transport bench; the UI collection
  // callback then sends that real player position before collect_remote.
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyD');
  await wait(() => {
    const [x, , z] = window.__gameTest.getPlayer();
    return x > 2.5 && z < 3.5;
  }, null, 10000);
  await page.keyboard.up('KeyW');
  await page.keyboard.up('KeyD');
  const player = await page.evaluate(() => window.__gameTest.getPlayer());
  assert.ok(Math.hypot(player[0] - 4, player[2]) < 4, `player did not reach Aurora transport: ${player}`);
  const beforeCollect = await state();
  await page.locator('#aurora-collect').click();
  await wait(previous => {
    const currentState = window.__gameTest.getState();
    return currentState.remote.stock === 0 && currentState.resources.materials > previous.materials && !currentState.remote.production_holding;
  }, {materials: beforeCollect.resources.materials});
  const collected = await state();
  check('AURORA-BROWSER-012', 'keyboard approach and panel collection reduce stock and grant model materials', collected.remote.stock === 0 &&
    collected.resources.materials === beforeCollect.resources.materials + beforeCollect.remote.stock * 3 &&
    collected.remote.producer_progress_s >= beforeCollect.remote.producer_progress_s, {player, before: beforeCollect.remote, after: collected.remote, heldProgress: heldLater.producer_progress_s});
  await wait(progress => window.__gameTest.getState().remote.producer_progress_s > progress, collected.remote.producer_progress_s);
  const resumed = await state();
  check('AURORA-BROWSER-013', 'production resumes from the preserved progress after collection', resumed.remote.producer_progress_s > collected.remote.producer_progress_s);

  await page.locator('#save').click();
  await wait(() => {
    try {return JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1'))?.aurora.creation.installed === true;} catch {return false;}
  });
  const experimentId = collected.aurora.research.selectedExperimentId;
  await page.reload({waitUntil: 'domcontentloaded'});
  await wait(() => window.__gameReady === true && window.__gameTest.getState().aurora.creation.installed);
  current = await state();
  view = await projection();
  check('AURORA-BROWSER-014', 'reload restores research, creation, archived page and visible Aurora presentation', current.experience === 'aurora' &&
    current.aurora.research.selectedExperimentId === experimentId && current.aurora.research.records.length > 0 &&
    current.aurora.journalPages.length === 1 && current.aurora.recoveryWarnings.length === 0 && view.visible && view.archiverVisible &&
    view.archivedPageVisible && view.ui.open && view.ui.renderedPages === 1);
  await page.locator('#aurora-tab-shelf').click();
  await screenshot('aurora-restored');

  const tickBeforeTechnical = current.tick;
  const activityBeforeTechnical = current.aurora.npc.activityElapsedTicks;
  await page.evaluate(() => window.__gameTest.setWorldMode('technical_lab'));
  await wait(tick => window.__gameTest.getState().mode === 'technical_lab' && window.__gameTest.getState().tick >= tick + 5, tickBeforeTechnical);
  current = await state();
  check('AURORA-BROWSER-015', 'technical observation hides the home without pausing Aurora or the shared Worker', current.mode === 'technical_lab' &&
    current.tick >= tickBeforeTechnical + 5 && current.aurora.npc.activityElapsedTicks !== activityBeforeTechnical &&
    !(await projection()).visible && await page.locator('#aurora-panel').isHidden());
  await page.evaluate(() => window.__gameTest.setWorldMode('business'));
  await wait(() => window.__gameTest.getState().mode === 'business' && window.__gameTest.getAuroraProjection().ui.open);
  await page.keyboard.press('KeyK');
  await wait(() => !window.__gameTest.getAuroraProjection().ui.open);
  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  check('AURORA-BROWSER-016', 'K and the shared business button close and reopen the Aurora panel', await page.locator('#aurora-panel').isVisible());

  await page.goto(defaultEntry.href, {waitUntil: 'domcontentloaded'});
  await wait(() => window.__gameReady === true);
  current = await state();
  view = await projection();
  check('AURORA-BROWSER-017', 'default entry remains Rover rather than inheriting the Aurora presentation', current.experience === 'rover' && current.mode === 'business' &&
    view.experience === 'rover' && !view.visible && !view.ui.open && await page.locator('#rover-panel').isVisible() &&
    await page.locator('#aurora-panel').isHidden() && (await page.locator('#brand-title').textContent()).includes('雾溪谷研究站'));
  await screenshot('aurora-rover-regression');
  check('AURORA-BROWSER-018', 'browser ran without JavaScript or HTTP errors', report.console_errors.length === 0, report.console_errors);
  if (publicStatic) {
    check('AURORA-BROWSER-PUBLIC-NO-API', 'the complete public Aurora path never requests internal APIs, source content or real components',
      report.internal_api_requests.length === 0 && report.source_content_requests.length === 0 && report.real_component_requests.length === 0,
      {internalApi: report.internal_api_requests, sourceContent: report.source_content_requests, realComponents: report.real_component_requests});
  }
} catch (error) {
  report.scenario_errors.push(String(error.stack || error));
  console.error(error);
  try {await page.screenshot({path: resolve(output, 'aurora-failure.png')});} catch { /* browser may already be closed */ }
} finally {
  await context.close();
  if (video) {
    const videoPath = resolve(output, `browser${suffix}.webm`);
    try {
      await video.saveAs(videoPath);
      const playback = await verifyVideoPlayback(videoPath);
      report.video = {
        path: workspacePath(videoPath),
        sha256: createHash('sha256').update(readFileSync(videoPath)).digest('hex'),
        bytes: statSync(videoPath).size,
        ...playback
      };
      report.video_decode_verified = playback.browser_reached_ended === true && playback.presented_frames > 0;
      check('AURORA-BROWSER-019', 'recorded browser video decodes and plays to ended', report.video_decode_verified, playback);
    } catch (error) {
      report.scenario_errors.push(`video: ${String(error.stack || error)}`);
    }
  }
  report.passed = report.checks.filter(item => item.passed).length;
  report.total = report.checks.length;
  report.result = report.scenario_errors.length === 0 && report.console_errors.length === 0 && report.total > 0 && report.passed === report.total ? 'passed' : 'failed';
  report.generated_at = new Date().toISOString();
  const reportPath = resolve(output, publicStatic ? 'browser_public.json' : 'browser.json');
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}

console.log(`Aurora browser: ${report.passed}/${report.total}; result=${report.result}; report=${workspacePath(resolve(output, publicStatic ? 'browser_public.json' : 'browser.json'))}`);
assert.equal(report.result, 'passed', JSON.stringify({scenario_errors: report.scenario_errors, failed: report.checks.filter(item => !item.passed).map(item => item.id), console_errors: report.console_errors}));
