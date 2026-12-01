import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5');
mkdirSync(resolve(output, 'videos'), {recursive: true});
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
const report = {
  schema_version: 'ctp_world.g05a-world-acceptance.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  url: process.env.GAME_URL || 'http://127.0.0.1:8765',
  checks: [],
  console_errors: [],
  screenshots: {},
  operations: {},
  video: null,
  production_ctp_video_verified: false,
  h264_verified: false,
  test_driver_note: 'Playwright may read Guest diagnostics for navigation assertions; Client rendering consumes only delivered ImageBitmap frames.',
  human_playtest: 'not_performed_automation_cannot_judge_fun'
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

function check(id, name, condition, details) {
  assert.ok(!report.checks.some(item => item.id === id), `duplicate check id ${id}`);
  report.checks.push({id, name, passed: Boolean(condition), ...(details === undefined ? {} : {details})});
  assert.ok(condition, `${id} ${name}: ${JSON.stringify(details)}`);
}
async function state() {return page.evaluate(() => window.__gameTest.getState());}
async function wait(predicate, argument = null, timeout = 15000) {await page.waitForFunction(predicate, argument, {timeout});}
async function screenshot(name) {
  await page.screenshot({path: resolve(output, `${name}.png`)});
  report.screenshots[name] = `reports/g0.5/${name}.png`;
}
async function pixelSignature() {return page.evaluate(() => window.__gameTest.getRoverPixelSignature());}
async function releasePhysicalKeys() {
  for (const key of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']) {
    try {await page.keyboard.up(key);} catch { /* already released */ }
  }
  await wait(() => Object.values(window.__gameTest.getState().rover.guest.held_controls).every(value => value === false));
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
      const timer = setTimeout(() => finish(new Error('Video did not reach ended within 60 seconds')), 60000);
      function finish(error) {
        if (settled) return;
        settled = true; clearTimeout(timer);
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
      media.addEventListener('error', () => finish(new Error(media.error?.message || 'Video decode error')));
      media.playbackRate = 4;
      media.play().catch(error => finish(error));
    }));
  } finally {await verificationContext.close();}
}

const held = new Set();
async function driveKey(code, wanted) {
  if (wanted && !held.has(code)) {held.add(code); await page.keyboard.down(code);}
  if (!wanted && held.has(code)) {held.delete(code); await page.keyboard.up(code);}
}
async function stopDriving() {
  for (const code of [...held]) await driveKey(code, false);
  await wait(() => Object.values(window.__gameTest.getState().rover.guest.held_controls).every(value => value === false));
}
async function driveTo(x, y, name) {
  const deadline = Date.now() + 20000;
  let distance = Infinity;
  while (Date.now() < deadline) {
    const rover = await page.evaluate(() => window.__gameTest.getState().rover.guest.rover);
    const dx = x - rover.x; const dy = y - rover.y;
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
  assert.ok(distance <= 0.85, `${name}: failed to reach target, distance=${distance}`);
  return distance;
}
async function scanSite(siteId) {
  await driveKey('Space', true);
  await wait(id => window.__gameTest.getState().rover.client.presented_findings.includes(id), siteId, 20000);
  await driveKey('Space', false);
  // A Guest-only snapshot can last for exactly one 50ms tick. Assert the
  // persisted causal events instead of depending on a racing DOM timer.
  return page.evaluate(id => {
    const events = window.__gameTest.getState().rover.events;
    const discovered = events.find(event => event.type === 'rover_finding_discovered' && event.site_id === id);
    const produced = events.find(event => event.type === 'display_frame_produced' && event.tick >= discovered?.tick && event.frame_id && event.causal_event_ids?.includes(discovered?.event_id));
    const delivered = events.find(event => event.type === 'display_frame_delivered' && event.frame_id === produced?.frame_id);
    const presented = events.find(event => event.type === 'rover_finding_presented' && event.site_id === id && event.frame_id === produced?.frame_id);
    if (!discovered || !produced || !delivered || !presented) return null;
    return {
      site_id: id,
      frame_id: produced.frame_id,
      discovered_tick: discovered.tick,
      produced_tick: produced.tick,
      delivered_tick: delivered.tick,
      presented_tick: presented.tick,
      ordered_before_delivery: discovered.tick <= produced.tick && produced.tick < delivered.tick && delivered.tick <= presented.tick
    };
  }, siteId);
}

try {
  await page.goto(report.url, {waitUntil: 'domcontentloaded'});
  await wait(() => window.__gameReady === true);
  let current = await state();
  check('G05-WORLD-001', 'default entry is the Rover field station rather than the historical angle demo', current.mode === 'business' && await page.evaluate(() => window.__gameTest.getBusinessExperience() === 'rover') && await page.locator('#rover-panel').isVisible() && await page.locator('#business-panel').isHidden() && (await page.locator('#brand-title').textContent()).includes('雾溪谷研究站'));
  check('G05-WORLD-002', 'first view has an honest no-signal Client and no prefabricated remote image', current.rover.session.state === 'disconnected' && await page.locator('#rover-no-signal').isVisible() && await page.evaluate(() => window.__gameTest.getRoverFrame() === null));
  check('G05-WORLD-003', 'old protocol world and economy stay outside the default exploration experience', await page.evaluate(() => window.__gameTest.getBusinessProjection().world_visible && !window.__gameTest.getBusinessProjection().technical_visible) && await page.locator('.resources').isHidden() && await page.locator('.mission').isHidden());
  check('G05-WORLD-004', 'personal studio and empty delivered-only sample rack are projected', await page.evaluate(() => {const projection = window.__gameTest.getRoverProjection(); return projection.studio_visible && projection.sample_findings.length === 0 && !projection.route_complete;}));
  await screenshot('g05a-entry');

  await page.locator('#rover-connect').click();
  await wait(() => {const rover = window.__gameTest.getState().rover; return rover.session.state === 'ready' && rover.client.presented_frame_id && rover.client.bitmap_resident;});
  current = await state();
  const initialFrame = await page.evaluate(() => window.__gameTest.getRoverFrame());
  check('G05-WORLD-005', 'Guest creates and Client actually presents an identified 640x360 ImageBitmap frame', initialFrame?.frame_id === current.rover.client.presented_frame_id && initialFrame.width === 640 && initialFrame.height === 360 && initialFrame.format === 'ImageBitmap' && initialFrame.payload_registered === true, initialFrame);
  check('G05-WORLD-006', 'model image is explicitly not H264 or a production CTP video chain', current.rover.execution_class === 'simulation_model' && initialFrame.h264 === false && initialFrame.production_ctp_video === false && current.rover.events.every(event => event.evidence_class === 'simulation_model'));
  check('G05-WORLD-007', 'Client presentation acknowledgement follows actual delivery', current.rover.events.some(event => event.type === 'display_frame_delivered' && event.frame_id === initialFrame.frame_id) && current.rover.events.some(event => event.type === 'client_view_presented' && event.frame_id === initialFrame.frame_id));
  const readyEvent = current.rover.events.find(event => event.type === 'rover_session_ready');
  check('G05-WORLD-008', 'session readiness retains both channel parents', readyEvent?.causal_event_ids.length === 2, readyEvent?.causal_event_ids);
  const initialPixels = await pixelSignature();
  await screenshot('g05a-first-frame');

  await page.locator('#rover-display').click();
  await page.locator('#pause').click();
  await wait(() => window.__gameTest.getState().paused === true);
  const pausedBefore = await state();
  await page.keyboard.down('KeyW');
  await wait(() => window.__gameTest.getState().rover.operations.some(operation => operation.action?.code === 'KeyW' && operation.action?.phase === 'down'));
  const accepted = await state();
  const downOperation = accepted.rover.operations.filter(operation => operation.action?.code === 'KeyW' && operation.action?.phase === 'down').at(-1);
  check('G05-WORLD-009', 'W acceptance while paused changes neither Guest pose nor Client pixels', accepted.rover.guest.revision === pausedBefore.rover.guest.revision && accepted.rover.guest.rover.x === pausedBefore.rover.guest.rover.x && accepted.rover.client.frame_id === pausedBefore.rover.client.frame_id && await pixelSignature() === initialPixels);
  await page.locator('#pause').click();
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === true);
  await page.evaluate(value => {window.__g05InitialPixels = value;}, initialPixels);
  await wait(() => window.__gameTest.getRoverPixelSignature() !== window.__g05InitialPixels);
  const moving = await state();
  check('G05-WORLD-010', 'Guest consumes W and delivered Client pixels change from real remote movement', moving.rover.guest.rover.x !== pausedBefore.rover.guest.rover.x && await pixelSignature() !== initialPixels);
  await page.waitForTimeout(450);
  const movingLater = await state();
  check('G05-WORLD-011', 'held W produces continuous fixed-tick motion rather than a single animation step', Math.hypot(movingLater.rover.guest.rover.x - moving.rover.guest.rover.x, movingLater.rover.guest.rover.y - moving.rover.guest.rover.y) > 0.25);
  await page.keyboard.up('KeyW');
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === false);
  const stopped = (await state()).rover.guest.rover;
  await page.waitForTimeout(220);
  const stoppedLater = (await state()).rover.guest.rover;
  check('G05-WORLD-012', 'queued W release stops Guest movement without a stuck key', stoppedLater.x === stopped.x && stoppedLater.y === stopped.y && stoppedLater.speed === 0);
  report.operations.first_key_down = downOperation.operation_id;

  const repeatBefore = (await state()).rover.operations.filter(operation => operation.action?.code === 'KeyW' && operation.action?.phase === 'down').length;
  await page.keyboard.down('KeyW');
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === true);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(100);
  const repeatAfter = (await state()).rover.operations.filter(operation => operation.action?.code === 'KeyW' && operation.action?.phase === 'down').length;
  check('G05-WORLD-013', 'browser repeat keydown does not inject a second Guest gesture', repeatAfter === repeatBefore + 1, {repeatBefore, repeatAfter});
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === false);
  await page.keyboard.up('KeyW');
  check('G05-WORLD-014', 'window blur releases the held Guest input', true);

  await page.locator('#pause').click();
  await wait(() => window.__gameTest.getState().paused === true);
  await page.keyboard.down('KeyW');
  await wait(() => window.__gameTest.getState().rover.queues.input.some(input => input.action.code === 'KeyW'));
  const viewDownOperationId = (await state()).rover.queues.input.find(input => input.action.code === 'KeyW' && input.action.phase === 'down').operation_id;
  const sessionBeforeView = (await state()).rover.session.session_id;
  await page.evaluate(() => window.__gameTest.setWorldMode('technical_lab'));
  await wait(() => window.__gameTest.getState().mode === 'technical_lab');
  const presentedBeforeView = await page.evaluate(() => window.__gameTest.getMetrics().rover_presented_frames || 0);
  const drawnBeforeView = await page.evaluate(() => window.__gameTest.getMetrics().rover_drawn_frames || 0);
  const deliveredBeforeView = (await state()).rover.metrics.delivered_frames;
  await page.locator('#pause').click();
  await wait(id => window.__gameTest.getState().rover.operations.find(operation => operation.operation_id === id)?.consumed_event_id, viewDownOperationId);
  await wait(before => (window.__gameTest.getMetrics().rover_drawn_frames || 0) > before, drawnBeforeView);
  await page.locator('#pause').click();
  await wait(() => window.__gameTest.getState().paused === true);
  await wait(() => document.querySelector('#rover-panel').dataset.clientFrameId === window.__gameTest.getState().rover.client.frame_id);
  current = await state();
  const hiddenViewMetrics = await page.evaluate(() => ({drawn: window.__gameTest.getMetrics().rover_drawn_frames || 0, presented: window.__gameTest.getMetrics().rover_presented_frames || 0}));
  const hiddenViewFrameId = current.rover.client.frame_id;
  const viewDownOperation = current.rover.operations.find(operation => operation.operation_id === viewDownOperationId);
  const hiddenViewDrawn = current.mode === 'technical_lab' && Boolean(viewDownOperation?.consumed_event_id) && hiddenViewFrameId !== initialFrame.frame_id && hiddenViewMetrics.drawn > drawnBeforeView && current.rover.metrics.delivered_frames > deliveredBeforeView && current.rover.events.some(event => event.type === 'guest_input_consumed' && event.operation_id === viewDownOperationId);
  const hiddenViewAckPaused = hiddenViewMetrics.presented === presentedBeforeView && current.rover.client.presented_frame_id !== hiddenViewFrameId;
  await page.locator('#return-business').click();
  await wait(frame => window.__gameTest.getState().mode === 'business' && window.__gameTest.getState().rover.client.presented_frame_id === frame, hiddenViewFrameId);
  const restoredView = await state();
  const restoredPresented = await page.evaluate(() => window.__gameTest.getMetrics().rover_presented_frames || 0);
  check('G05-WORLD-015', 'technical view keeps delivery and drawing alive, pauses visible ack, then resumes the same drawn Frame', hiddenViewDrawn && hiddenViewAckPaused && restoredView.rover.client.presented_frame_id === hiddenViewFrameId && restoredView.rover.metrics.delivered_frames === current.rover.metrics.delivered_frames && restoredPresented === presentedBeforeView + 1, {operation: viewDownOperation, hidden_frame_id: hiddenViewFrameId, hidden_presented_frame_id: current.rover.client.presented_frame_id, restored_presented_frame_id: restoredView.rover.client.presented_frame_id, hidden_metrics: hiddenViewMetrics, restored_presented: restoredPresented});
  await page.locator('#pause').click();
  await wait(() => window.__gameTest.getState().paused === false);
  await page.keyboard.up('KeyW');
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === false);
  check('G05-WORLD-016', 'returning to the studio preserves the same session without reconnection', (await state()).rover.session.session_id === sessionBeforeView && await page.locator('#rover-panel').isVisible());

  await page.evaluate(() => {document.querySelector('#rover-trace').open = true;});
  await wait(() => {
    const rover = window.__gameTest.getState().rover;
    const selected = window.__gameTest.getSelectedRoverOperation();
    return rover.events.some(event => event.operation_id === selected && event.knowledge_id === 'G05B-K-DISPLAY-001');
  });
  const tickBeforeSource = (await state()).tick;
  await page.locator('#rover-open-source').click();
  const sourceDialog = page.getByRole('dialog');
  await sourceDialog.waitFor({state: 'visible'});
  await wait(() => document.querySelector('[role="dialog"]')?.textContent.includes('DisplayModule.cpp'));
  await sourceDialog.locator('[data-source-id="G05B-S-DISPLAY-CLIENT-CALLBACK-001"]').click();
  await wait(() => document.querySelector('[role="dialog"]')?.textContent.includes('CDisplayModule::OnCtpChannelCallbackEX'));
  await page.waitForTimeout(250);
  const sourceText = await sourceDialog.textContent();
  check('G05-WORLD-017', 'source observation follows the selected operation, reads pinned current evidence and does not pause the world', (await state()).tick > tickBeforeSource && sourceText.includes('G05B-K-DISPLAY-001') && sourceText.includes('game/rover_model.js') && sourceText.includes('static_source_inspection') && sourceText.includes('CDisplayModule::OnCtpChannelCallbackEX') && (await state()).mode === 'business');
  await page.keyboard.press('Escape');
  check('G05-WORLD-018', 'closing source preserves the Rover session and default experience', (await state()).rover.session.session_id === sessionBeforeView && await sourceDialog.isHidden() && await page.locator('#rover-panel').isVisible());

  await page.locator('#rover-display').click();
  await driveTo(13, 18, 'moss_hollow');
  const mossGuestOnly = await scanSite('moss_hollow');
  current = await state();
  check('G05-WORLD-019', 'player can drive to the first site and the persisted discovery Frame is delivered before presentation', mossGuestOnly?.ordered_before_delivery === true && current.rover.client.presented_findings.includes('moss_hollow'), mossGuestOnly);
  check('G05-WORLD-020', 'moss result reaches field notes and the physical sample rack', await page.locator('#field-moss_hollow').getAttribute('data-found') === 'true' && await page.evaluate(() => window.__gameTest.getRoverProjection().sample_findings.includes('moss_hollow')));
  report.operations.first_finding = current.rover.goal.operation_id;
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.Space === false);
  const liveTraceState = await state();
  const liveTraceOperation = liveTraceState.rover.operations.at(-1)?.operation_id;
  await wait(id => window.__gameTest.getSelectedRoverOperation() === id, liveTraceOperation);
  const liveFollowsLatest = await page.locator('#rover-panel').getAttribute('data-trace-mode') === 'live';
  await page.locator(`#rover-operation-tabs [data-operation-id="${current.rover.goal.operation_id}"]`).click();
  const pinnedToGoal = await page.evaluate(() => window.__gameTest.getSelectedRoverOperation() === window.__gameTest.getState().rover.goal.operation_id && document.querySelector('#rover-panel').dataset.traceMode === 'pinned');
  await page.locator('#rover-display').click();
  await page.keyboard.down('KeyA');
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyA === true);
  const pinnedNewOperation = await page.evaluate(() => window.__gameTest.getState().rover.operations.filter(operation => operation.action?.code === 'KeyA' && operation.action?.phase === 'down').at(-1)?.operation_id);
  const newOperationDidNotSteal = await page.evaluate(() => window.__gameTest.getSelectedRoverOperation() === window.__gameTest.getState().rover.goal.operation_id);
  await page.locator('#rover-follow-live').click();
  await wait(id => window.__gameTest.getSelectedRoverOperation() === id, pinnedNewOperation);
  const resumedLive = await page.locator('#rover-panel').getAttribute('data-trace-mode') === 'live';
  check('G05-WORLD-021', 'live follows new accepted operations, pinned history stays fixed, and follow-live resumes the newest operation', liveFollowsLatest && pinnedToGoal && newOperationDidNotSteal && resumedLive, {liveTraceOperation, goal: current.rover.goal.operation_id, pinnedNewOperation, liveFollowsLatest, pinnedToGoal, newOperationDidNotSteal, resumedLive});
  await page.keyboard.up('KeyA');
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyA === false);
  await screenshot('g05a-moss-delivered');

  await driveTo(24, 10, 'mid_valley');
  await driveTo(34, 8, 'wind_tablet');
  const windGuestOnly = await scanSite('wind_tablet');
  current = await state();
  check('G05-WORLD-022', 'the second non-forced site is reachable and its discovery follows the same delivered Frame chain', windGuestOnly?.ordered_before_delivery === true && current.rover.client.presented_findings.includes('wind_tablet'), windGuestOnly);
  check('G05-WORLD-023', 'two delivered findings have the useful world outcome of completing the old route', await page.locator('#field-route').getAttribute('data-found') === 'true' && await page.evaluate(() => window.__gameTest.getRoverProjection().route_complete && window.__gameTest.getRoverProjection().sample_findings.length === 2));
  await screenshot('g05a-route-complete');

  await stopDriving();
  await page.locator('#rover-leave').click();
  await page.locator('#pause').click();
  await wait(() => window.__gameTest.getState().paused === true);
  await page.locator('#save').click();
  await wait(() => {try {const saved = JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1')); return saved?.paused && saved.rover?.client?.presented_findings?.length === 2;} catch {return false;}});
  const savedState = await state();
  const oldFrame = savedState.rover.client.frame_id;
  await page.reload({waitUntil: 'domcontentloaded'});
  await wait(() => window.__gameReady === true);
  current = await state();
  check('G05-WORLD-024', 'paused save reload restores findings but clears held input and old bitmap residency', current.paused && current.rover.client.display_state === 'restore_waiting_for_new_frame' && !current.rover.client.bitmap_resident && Object.values(current.rover.guest.held_controls).every(value => !value) && current.rover.client.findings.length === 2);
  check('G05-WORLD-025', 'saved world contains Frame metadata but no serialized bitmap payload', await page.evaluate(() => {const raw = localStorage.getItem('ctp-world-g0.2-save-v1'); return raw.includes('frame_metadata') && !raw.includes('"bitmap":');}));
  await page.locator('#pause').click();
  await wait(old => {const rover = window.__gameTest.getState().rover; return rover.client.presented_frame_id && rover.client.frame_id !== old;}, oldFrame);
  current = await state();
  check('G05-WORLD-026', 'Guest generates a fresh post-restore Frame and the sample rack keeps delivered outcomes', current.rover.client.frame_id !== oldFrame && await page.evaluate(() => window.__gameTest.getRoverProjection().sample_findings.length === 2));
  const positionAfterRestore = {...current.rover.guest.rover};
  await page.locator('#rover-display').click();
  await page.keyboard.down('KeyW');
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === true);
  await page.waitForTimeout(220);
  await page.keyboard.up('KeyW');
  await wait(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === false);
  current = await state();
  check('G05-WORLD-027', 'new driving input works after reload and new Frame presentation', Math.hypot(current.rover.guest.rover.x - positionAfterRestore.x, current.rover.guest.rover.y - positionAfterRestore.y) > 0.05);

  await page.locator('#rover-disconnect').click();
  await wait(() => window.__gameTest.getState().rover.session.state === 'disconnected');
  current = await state();
  check('G05-WORLD-028', 'disconnect clears all held controls and retains already delivered findings', Object.values(current.rover.guest.held_controls).every(value => !value) && current.rover.client.findings.length === 2 && current.rover.queues.input.length === 0 && current.rover.queues.display.length === 0);
  await page.locator('#rover-connect').click();
  await wait(() => window.__gameTest.getState().rover.client.bitmap_resident === true);
  check('G05-WORLD-029', 'a fresh session can reconnect without losing research outcomes', (await state()).rover.client.findings.length === 2 && (await state()).rover.session.session_id !== sessionBeforeView);

  await page.setViewportSize({width: 1024, height: 700});
  await page.waitForTimeout(250);
  const compact = await page.locator('#rover-display').boundingBox();
  check('G05-WORLD-030', '1024x700 keeps the remote image and controls usable', await page.locator('#rover-display').isVisible() && compact.width >= 400 && compact.height >= 220 && await page.locator('[data-drive-key="Space"]').isVisible(), compact);
  await screenshot('g05a-compact');
  const metrics = await page.evaluate(() => window.__gameTest.getMetrics());
  check('G05-WORLD-031', 'browser render loop remains active and records bounded frame timing', metrics.rendered_frames > 0 && metrics.average_frame_ms < 100, {rendered_frames: metrics.rendered_frames, average_frame_ms: metrics.average_frame_ms, pixel_ratio: metrics.pixel_ratio});
  check('G05-WORLD-032', 'browser runtime has no errors', report.console_errors.length === 0, report.console_errors);
  report.final_state = {
    tick: (await state()).tick,
    session_id: (await state()).rover.session.session_id,
    findings: (await state()).rover.client.findings,
    frame_id: (await state()).rover.client.frame_id,
    rendered_frames: metrics.rendered_frames,
    average_frame_ms: metrics.average_frame_ms
  };
  report.result = 'passed';
} catch (error) {
  report.failure = String(error.stack || error);
  try {report.failure_state = await state();} catch { /* preserve original failure */ }
  try {await screenshot('failed-g05a-world');} catch { /* preserve original failure */ }
} finally {
  await releasePhysicalKeys().catch(() => {});
  await context.close();
  try {
    const videoPath = resolve(output, 'g05a-first-expedition.webm');
    await video.saveAs(videoPath);
    report.video = {
      path: 'reports/g0.5/g05a-first-expedition.webm', bytes: statSync(videoPath).size,
      sha256: createHash('sha256').update(readFileSync(videoPath)).digest('hex'), browser_decode_verified: false
    };
    const playback = await verifyVideoPlayback(videoPath);
    Object.assign(report.video, playback);
    report.video.browser_decode_verified = playback.browser_reached_ended && !playback.media_error;
    report.checks.push({id: 'G05-WORLD-033', name: 'operation video decodes and reaches ended in browser', passed: report.video.browser_decode_verified, details: playback});
    if (!report.video.browser_decode_verified) report.result = 'failed';
  } catch (error) {
    report.video_error = String(error);
    report.checks.push({id: 'G05-WORLD-033', name: 'operation video decodes and reaches ended in browser', passed: false, details: report.video_error});
    report.result = 'failed';
  }
  report.check_count = report.checks.length;
  report.passed_checks = report.checks.filter(item => item.passed).length;
  Object.assign(report, bindEvidence([
    'index.html',
    'game/business_ui.js',
    'game/main.js',
    'game/rover_frame_renderer.js',
    'game/rover_model.js',
    'game/rover_ui.js',
    'game/source_ui.js',
    'game/styles.css',
    'game/ui.js',
    'game/world_worker.js',
    'tools/test_g05_world.mjs'
  ]));
  report.generated_at = new Date().toISOString();
  writeFileSync(resolve(output, 'world_acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}

console.log(JSON.stringify({result: report.result, check_count: report.check_count, passed_checks: report.passed_checks, execution_class: report.execution_class, human_playtest: report.human_playtest, failure: report.failure, report: 'reports/g0.5/world_acceptance.json'}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
