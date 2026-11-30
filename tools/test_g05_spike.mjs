import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname, resolve, extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const spikeRoot = resolve(root, 'spikes/g05-remote-frame');
const output = resolve(root, 'reports/g0.5/spike');
mkdirSync(output, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
function bindEvidence(sourcePaths) {
  const snapshot = createHash('sha256');
  const files = sourcePaths.map(path => {
    const sha256 = createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex');
    snapshot.update(`${path}\0${sha256}\n`);
    return {path, sha256};
  });
  return {
    git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
    git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
    source_snapshot_sha256: snapshot.digest('hex'),
    source_files: files
  };
}
const mime = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8'};
const server = createServer((request, response) => {
  const name = new URL(request.url, 'http://127.0.0.1').pathname;
  const relative = name === '/' ? 'index.html' : name.slice(1);
  if (!['index.html', 'spike.js', 'worker.js'].includes(relative)) {response.writeHead(404); response.end('not found'); return;}
  response.writeHead(200, {'Content-Type': mime[extname(relative)] || 'application/octet-stream'});
  response.end(readFileSync(resolve(spikeRoot, relative)));
});
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const address = server.address();
const url = `http://127.0.0.1:${address.port}`;
const report = {
  schema_version: 'ctp_world.g05-remote-frame-spike.v1',
  generated_at: new Date().toISOString(), result: 'failed', execution_class: 'simulation_model',
  implementation: 'OffscreenCanvas in Worker -> bounded Display queue -> transferred ImageBitmap -> Client canvas',
  production_ctp_video_verified: false, h264_verified: false,
  checks: [], console_errors: [], human_playtest: 'not_performed_automation_cannot_judge_fun'
};
function check(id, condition, details) {
  report.checks.push({id, passed: Boolean(condition), ...(details === undefined ? {} : {details})});
  assert.ok(condition, `${id}: ${JSON.stringify(details)}`);
}
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const page = await browser.newPage({viewport: {width: 1024, height: 700}});
page.on('pageerror', error => report.console_errors.push(error.message));
page.on('console', message => {if (message.type() === 'error') report.console_errors.push(message.text());});
const state = () => page.evaluate(() => window.__spikeState);
try {
  await page.goto(url, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__spike?.getDeliveredCount() > 0, null, {timeout: 10000});
  const initial = await page.evaluate(() => ({frame: window.__spike.getClientFrame(), pixels: window.__spike.getPixelSignature()}));
  check('G05-SPIKE-001 Guest creates identified image frame', initial.frame?.frame_id === 'spike-session:frame:1' && initial.frame.width === 480 && initial.frame.height === 270, initial);
  const before = await state();
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(650);
  await page.waitForFunction(count => window.__spike.getDeliveredCount() > count + 2, await page.evaluate(() => window.__spike.getDeliveredCount()), {timeout: 10000});
  await page.keyboard.up('KeyW');
  const after = await state();
  const moved = await page.evaluate(() => ({frame: window.__spike.getClientFrame(), pixels: window.__spike.getPixelSignature()}));
  check('G05-SPIKE-002 W down produces continuous Guest movement', after.guest.x > before.guest.x + 5, {before: before.guest, after: after.guest});
  check('G05-SPIKE-003 delivered pixels change with Guest movement', moved.pixels !== initial.pixels && moved.frame.frame_id !== initial.frame.frame_id, {initial, moved});
  await page.waitForTimeout(350);
  const stopped = await state();
  await page.waitForTimeout(250);
  const stoppedLater = await state();
  check('G05-SPIKE-004 W up stops movement after queued release', stopped.guest.held === false && Math.abs(stoppedLater.guest.x - stopped.guest.x) < 0.001, {stopped: stopped.guest, later: stoppedLater.guest});
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(150);
  await page.keyboard.up('KeyW');
  const repeated = await state();
  check('G05-SPIKE-005 browser repeat keydown is suppressed', repeated.ignored_repeat >= 1 && repeated.accepted_key_down === 2, {accepted: repeated.accepted_key_down, ignored: repeated.ignored_repeat});
  await page.waitForTimeout(250);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(180);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForFunction(() => window.__spikeState.guest.held === false && window.__spikeState.input_queue.length === 0, null, {timeout: 5000});
  const blurred = await state();
  check('G05-SPIKE-006 blur injects key release and clears held input', blurred.released >= 2 && blurred.guest.held === false, {released: blurred.released, guest: blurred.guest});
  // Playwright tracks physical key state separately from the synthetic blur;
  // release it so the next navigation starts with a genuinely new keydown.
  await page.keyboard.up('KeyW');

  await page.goto(`${url}/?slow=1`, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__spike?.getDeliveredCount() > 0, null, {timeout: 10000});
  const slowBefore = await state();
  await page.keyboard.down('KeyW');
  await page.locator('#view').click();
  await page.waitForFunction(tick => window.__spikeState.tick > tick + 8 && window.__spikeState.guest.x > 90 && window.__spike.getDeliveredCount() > 1, slowBefore.tick, {timeout: 10000});
  const slowAfter = await state();
  const lag = await page.evaluate(() => ({client: window.__spike.getClientFrame(), guestRevision: window.__spikeState.revision, view: window.__spike.getView()}));
  check('G05-SPIKE-007 view switch does not freeze input Guest or Display', lag.view === 'software' && slowAfter.tick > slowBefore.tick && slowAfter.delivered > slowBefore.delivered, {before: {tick: slowBefore.tick, delivered: slowBefore.delivered}, after: {tick: slowAfter.tick, delivered: slowAfter.delivered}, view: lag.view});
  check('G05-SPIKE-008 Client presents delivered frame rather than live Guest revision', lag.client.revision < lag.guestRevision, lag);
  check('G05-SPIKE-009 Display capacity and backpressure are explicit', slowAfter.display_queue.length <= 4 && slowAfter.backpressure_skipped > 0, {depth: slowAfter.display_queue.length, skipped: slowAfter.backpressure_skipped});
  await page.keyboard.up('KeyW');
  await page.setViewportSize({width: 1024, height: 700});
  const box = await page.locator('#client').boundingBox();
  check('G05-SPIKE-010 compact viewport keeps remote image visible', box && box.width >= 700 && box.height >= 390, box);
  await page.screenshot({path: resolve(output, 'remote-frame-spike.png'), fullPage: true});
  check('G05-SPIKE-011 browser runtime has no errors', report.console_errors.length === 0, report.console_errors);
  report.result = 'passed';
} catch (error) {
  report.failure = String(error.stack || error);
  try {report.failure_state = await state(); report.failure_client = await page.evaluate(() => ({frame: window.__spike?.getClientFrame(), delivered: window.__spike?.getDeliveredCount()}));} catch { /* retain original failure */ }
  try {await page.screenshot({path: resolve(output, 'failed-spike.png'), fullPage: true});} catch { /* retain original failure */ }
} finally {
  report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
  Object.assign(report, bindEvidence([
    'spikes/g05-remote-frame/index.html',
    'spikes/g05-remote-frame/spike.js',
    'spikes/g05-remote-frame/worker.js',
    'tools/test_g05_spike.mjs'
  ]));
  report.generated_at = new Date().toISOString();
  writeFileSync(resolve(output, 'spike_acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}
console.log(JSON.stringify({result: report.result, summary: report.summary, failure: report.failure, report: 'reports/g0.5/spike/spike_acceptance.json'}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
