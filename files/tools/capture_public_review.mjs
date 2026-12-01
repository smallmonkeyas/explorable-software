import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = resolve(root, 'reports/g0.5');
mkdirSync(outputDir, { recursive: true });
const baseURL = process.env.CTP_REVIEW_URL || 'http://127.0.0.1:8766/explorable-software/play/';
const reportPath = resolve(outputDir, 'public-expedition.json');
const videoTarget = resolve(outputDir, 'public-expedition.webm');
const internalApiRequests = [];
const publicSourcesResponses = [];
const consoleErrors = [];
const report = {
  schema: 'ctp_world.g05a-public-expedition.v1',
  generated_at: new Date().toISOString(),
  execution_class: 'simulation_model',
  human_playtest: 'not_performed_automation_cannot_judge_fun',
  mode: 'public_static',
  purpose: 'Public static Rover expedition and redacted knowledge evidence without internal source footage.',
  base_url: baseURL,
  result: 'failed',
  checks: [],
  operations: {},
  artifacts: {},
  internal_api_requests: internalApiRequests,
  public_sources_responses: publicSourcesResponses,
  console_errors: consoleErrors,
  production_ctp_video_verified: false,
  h264_verified: false
};
let browser;
let context;
let page;

function check(name, passed, detail = null) {
  report.checks.push({ name, passed: Boolean(passed), detail });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`);
  if (!passed) throw new Error(`${name}: ${JSON.stringify(detail)}`);
}
function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}
function publicArtifact(path, contentType) {
  return {
    path: `reports/g0.5/${path.split(/[\\/]/).at(-1)}`,
    sha256: sha256(path),
    size_bytes: String(statSync(path).size),
    content_type: contentType
  };
}
async function state() {
  return page.evaluate(() => window.__gameTest.getState());
}
async function wait(predicate, argument = null, timeout = 20000) {
  await page.waitForFunction(predicate, argument, { timeout });
}
const held = new Set();
async function driveKey(code, wanted) {
  if (wanted && !held.has(code)) {
    held.add(code);
    await page.keyboard.down(code);
  }
  if (!wanted && held.has(code)) {
    held.delete(code);
    await page.keyboard.up(code);
  }
}
async function stopDriving() {
  for (const code of [...held]) await driveKey(code, false);
  await wait(() => Object.values(window.__gameTest.getState().rover.guest.held_controls).every(value => value === false));
}
async function driveTo(x, y) {
  const deadline = Date.now() + 20000;
  let distance = Infinity;
  while (Date.now() < deadline) {
    const rover = await page.evaluate(() => window.__gameTest.getState().rover.guest.rover);
    const dx = x - rover.x;
    const dy = y - rover.y;
    distance = Math.hypot(dx, dy);
    if (distance <= 0.85) break;
    const desired = Math.atan2(dy, dx);
    const delta = Math.atan2(Math.sin(desired - rover.heading), Math.cos(desired - rover.heading));
    await driveKey('KeyA', delta < -0.09);
    await driveKey('KeyD', delta > 0.09);
    await driveKey('KeyW', Math.abs(delta) < 1.0);
    await page.waitForTimeout(80);
  }
  await stopDriving();
  if (distance > 0.85) throw new Error(`Public expedition failed to reach moss_hollow: ${distance}`);
}
async function scanMoss() {
  await driveKey('Space', true);
  await wait(() => window.__gameTest.getState().rover.client.presented_findings.includes('moss_hollow'));
  await driveKey('Space', false);
  return page.evaluate(() => {
    const events = window.__gameTest.getState().rover.events;
    const discovered = events.find(event => event.type === 'rover_finding_discovered' && event.site_id === 'moss_hollow');
    const produced = events.find(event => event.type === 'display_frame_produced' && event.tick >= discovered?.tick && event.causal_event_ids?.includes(discovered?.event_id));
    const delivered = events.find(event => event.type === 'display_frame_delivered' && event.frame_id === produced?.frame_id);
    const presented = events.find(event => event.type === 'rover_finding_presented' && event.site_id === 'moss_hollow' && event.frame_id === produced?.frame_id);
    if (!discovered || !produced || !delivered || !presented) return null;
    return {
      operation_id: discovered.operation_id,
      frame_id: produced.frame_id,
      discovered_tick: discovered.tick,
      produced_tick: produced.tick,
      delivered_tick: delivered.tick,
      presented_tick: presented.tick,
      ordered_before_delivery: discovered.tick <= produced.tick && produced.tick < delivered.tick && delivered.tick <= presented.tick
    };
  });
}
async function verifyVideoPlayback(videoPath) {
  const verificationContext = await browser.newContext();
  try {
    const verificationPage = await verificationContext.newPage();
    await verificationPage.goto(pathToFileURL(videoPath).href, { waitUntil: 'domcontentloaded' });
    await verificationPage.waitForSelector('video', { timeout: 10000 });
    return await verificationPage.evaluate(() => new Promise((resolvePlayback, rejectPlayback) => {
      const media = document.querySelector('video');
      let settled = false;
      const timer = setTimeout(() => finish(new Error('Video did not reach ended within 60 seconds')), 60000);
      function finish(error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {
          rejectPlayback(error);
          return;
        }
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
      media.addEventListener('error', () => finish(new Error(media.error?.message || 'Video decode error')));
      media.playbackRate = 4;
      media.play().catch(error => finish(error));
    }));
  } finally {
    await verificationContext.close();
  }
}

try {
  const parsed = new URL(baseURL);
  check('public_capture:static-url', /(?:^|\/)play\//.test(parsed.pathname) || parsed.searchParams.get('public') === '1', baseURL);
  const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
  browser = await chromium.launch({ executablePath: baseline.tools.edge.path, headless: true });
  context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    recordVideo: { dir: resolve(outputDir, 'videos'), size: { width: 1440, height: 900 } }
  });
  page = await context.newPage();
  page.setDefaultTimeout(30000);
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.includes('/api/')) internalApiRequests.push(request.url());
  });
  page.on('response', response => {
    if (new URL(response.url()).pathname.endsWith('/public-sources.json')) {
      publicSourcesResponses.push({ url: response.url(), status: response.status() });
    }
  });
  page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(`console: ${message.text()}`);
  });

  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await wait(() => window.__gameReady === true && Boolean(window.__gameTest?.getState()));
  check('game:default-rover', await page.evaluate(() => window.__gameTest.getBusinessExperience() === 'rover') && await page.locator('#rover-panel').isVisible() && (await page.locator('#brand-title').textContent()).includes('雾溪谷研究站'));
  check('game:honest-no-signal', (await state()).rover.session.state === 'disconnected' && await page.locator('#rover-no-signal').isVisible());
  const entryPath = resolve(outputDir, 'public-expedition-entry.png');
  await page.screenshot({ path: entryPath, fullPage: true });
  report.artifacts.entry_screenshot = publicArtifact(entryPath, 'image/png');

  await page.locator('#rover-connect').click();
  await wait(() => {
    const rover = window.__gameTest.getState().rover;
    return rover.session.state === 'ready' && rover.client.presented_frame_id && rover.client.bitmap_resident;
  });
  const first = await state();
  const firstFrame = await page.evaluate(() => window.__gameTest.getRoverFrame());
  check('frame:identified-delivered-image', firstFrame?.frame_id === first.rover.client.presented_frame_id && firstFrame.width === 640 && firstFrame.height === 360 && firstFrame.format === 'ImageBitmap' && firstFrame.h264 === false && firstFrame.production_ctp_video === false, firstFrame);
  check('frame:delivery-precedes-presentation', first.rover.events.some(event => event.type === 'display_frame_delivered' && event.frame_id === firstFrame.frame_id) && first.rover.events.some(event => event.type === 'client_view_presented' && event.frame_id === firstFrame.frame_id));
  report.operations.session_id = first.rover.session.session_id;

  await page.locator('#rover-display').click();
  await driveTo(13, 18);
  const findingChain = await scanMoss();
  check('finding:guest-frame-delivery-client-order', findingChain?.ordered_before_delivery === true, findingChain);
  check('finding:delivered-outcome-visible', await page.locator('#field-moss_hollow').getAttribute('data-found') === 'true' && await page.evaluate(() => window.__gameTest.getRoverProjection().sample_findings.includes('moss_hollow')));
  report.operations.first_finding = findingChain;
  const findingPath = resolve(outputDir, 'public-expedition-finding.png');
  await page.screenshot({ path: findingPath, fullPage: true });
  report.artifacts.finding_screenshot = publicArtifact(findingPath, 'image/png');

  const tickBeforeKnowledge = (await state()).tick;
  await page.evaluate(() => { document.querySelector('#rover-trace').open = true; });
  await page.locator('#rover-open-source').click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ state: 'visible' });
  await wait(() => document.querySelector('.source-navigator-overlay')?.dataset.publicStatic === 'true');
  const knowledgeText = await dialog.textContent();
  check('knowledge:public-static-redaction', knowledgeText.includes('公开静态说明') && knowledgeText.includes('内部源码未发布') && !knowledgeText.includes('absolute_path') && !knowledgeText.includes('vscode://') && !knowledgeText.includes('InputModule.cpp'));
  check('knowledge:no-local-source-controls', await dialog.locator('a[href^="vscode:"]').count() === 0 && await dialog.getByRole('button', { name: '复制路径' }).count() === 0);
  check('knowledge:static-file-loaded', publicSourcesResponses.length > 0 && publicSourcesResponses.every(response => response.status === 200), publicSourcesResponses);
  check('knowledge:no-internal-api', internalApiRequests.length === 0, internalApiRequests);
  check('knowledge:observation-does-not-pause', (await state()).tick > tickBeforeKnowledge && !(await state()).paused);
  const sourcePath = resolve(outputDir, 'public-static-source.png');
  await page.screenshot({ path: sourcePath, fullPage: true });
  report.artifacts.public_source_screenshot = publicArtifact(sourcePath, 'image/png');
  await page.keyboard.press('Escape');
  check('knowledge:close-preserves-session', await dialog.isHidden() && (await state()).rover.session.session_id === report.operations.session_id);
  check('browser:no-runtime-errors', consoleErrors.length === 0, consoleErrors);
} catch (error) {
  report.failure = String(error?.stack || error);
  if (!report.checks.some(item => !item.passed)) report.checks.push({ name: 'public_capture:exception', passed: false, detail: report.failure });
} finally {
  await stopDriving().catch(() => {});
  if (context) {
    try { await context.close(); } catch (error) {
      report.checks.push({ name: 'public_capture:context-close', passed: false, detail: String(error) });
    }
  }
  if (page?.video()) {
    try {
      await page.video().saveAs(videoTarget);
      report.artifacts.operation_video = publicArtifact(videoTarget, 'video/webm');
      const playback = await verifyVideoPlayback(videoTarget);
      report.artifacts.operation_video.playback = playback;
      report.checks.push({ name: 'public_capture:video-decodes', passed: playback.browser_reached_ended && !playback.media_error, detail: playback });
    } catch (error) {
      report.checks.push({ name: 'public_capture:video-decodes', passed: false, detail: String(error?.stack || error) });
    }
  } else {
    report.checks.push({ name: 'public_capture:video-recorded', passed: false, detail: null });
  }
  report.result = report.checks.length > 0 && report.checks.every(item => item.passed) ? 'passed' : 'failed';
  report.check_count = report.checks.length;
  report.passed_checks = report.checks.filter(item => item.passed).length;
  report.generated_at = new Date().toISOString();
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  if (browser) await browser.close();
}
console.log(JSON.stringify({ result: report.result, checks: report.check_count, passed: report.passed_checks, report: 'reports/g0.5/public-expedition.json', failure: report.failure || null }, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
