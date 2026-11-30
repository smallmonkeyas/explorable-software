import assert from 'node:assert/strict';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.3');
mkdirSync(resolve(output, 'videos'), {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const gameUrl = new URL(process.env.GAME_URL || 'http://127.0.0.1:8765');
gameUrl.searchParams.set('experience', 'g04');
const report = {
  schema_version: 'ctp_world.g03-world-acceptance.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  url: gameUrl.href,
  entry_mode: 'explicit_historical_g04_then_technical_lab',
  checks: [], executions: [], console_errors: [], screenshots: {}, video: null,
  human_playtest: 'not_judged_by_automation'
};
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const context = await browser.newContext({
  viewport: {width: 1440, height: 900}, deviceScaleFactor: 1,
  recordVideo: {dir: resolve(output, 'videos'), size: {width: 1440, height: 900}}
});
const page = await context.newPage();
const video = page.video();
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);});
function check(name, condition, details) {
  report.checks.push({name, passed: Boolean(condition), ...(details === undefined ? {} : {details})});
  assert.ok(condition, `${name}: ${JSON.stringify(details)}`);
}
async function screenshot(name) {
  await page.screenshot({path: resolve(output, `${name}.png`)});
  report.screenshots[name] = `reports/g0.3/${name}.png`;
}
async function executePreset(preset) {
  await page.locator('#preset').selectOption(preset);
  await page.waitForFunction(() => !document.getElementById('execute').disabled, null, {timeout: 10000});
  await page.locator('#execute').click();
  const request = await page.evaluate(() => window.__gameTest.getPendingRequest());
  await page.waitForFunction(id => window.__gameTest.getLatestResponse()?.request_id === id && !window.__gameTest.isBusy(), request.request_id, {timeout: 15000});
  const response = await page.evaluate(() => window.__gameTest.getLatestResponse());
  report.executions.push({request_id: response.request_id, status: response.status, execution_class: response.result?.execution_class, input_size: response.result?.input.size, segment_count: response.result?.segment_count, serial: response.result?.message.serial, evidence_directory: response.evidence?.directory, executable_sha256: response.provenance?.executable_sha256});
  return response;
}
async function aimAt(x, y, z) {
  for (let iteration = 0; iteration < 4; iteration++) {
    const current = await page.evaluate(() => ({position: window.__gameTest.getPlayer(), look: window.__gameTest.getLook()}));
    const [px, py, pz] = current.position;
    const dx = x - px, dy = y - py, dz = z - pz;
    const desiredYaw = Math.atan2(dx, -dz);
    const desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
    let yawDelta = desiredYaw - current.look.yaw;
    yawDelta = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta));
    const pitchDelta = desiredPitch - current.look.pitch;
    if (Math.abs(yawDelta) < 0.01 && Math.abs(pitchDelta) < 0.01) return;
    const movementX = Math.max(-560, Math.min(560, -yawDelta / 0.004));
    const movementY = Math.max(-300, Math.min(300, -pitchDelta / 0.003));
    await page.mouse.move(720, 450);
    await page.mouse.down();
    await page.mouse.move(720 + movementX, 450 + movementY, {steps: 2});
    await page.mouse.up();
    await page.waitForTimeout(80);
  }
}
async function moveToTarget(x, z, expected) {
  if (await page.evaluate(() => window.__gameTest.getView() !== 'first')) await page.locator('#view').click();
  await aimAt(x, 1.1, z);
  for (let iteration = 0; iteration < 50; iteration++) {
    const current = await page.evaluate(() => ({position: window.__gameTest.getPlayer(), nearest: window.__gameTest.getNearest()}));
    if (expected ? current.nearest === expected : Math.hypot(current.position[0] - x, current.position[2] - z) < 1.5) return;
    if (Math.hypot(current.position[0] - x, current.position[2] - z) < 2.2) await aimAt(x, 1.1, z);
    await page.keyboard.down('w');
    await page.waitForTimeout(120);
    await page.keyboard.up('w');
  }
  throw new Error(`Could not target ${expected} at ${x},${z}`);
}
async function verifyVideoPlayback(videoPath) {
  const verificationContext = await browser.newContext();
  try {
    const verificationPage = await verificationContext.newPage();
    await verificationPage.goto(pathToFileURL(videoPath).href, {waitUntil: 'domcontentloaded'});
    await verificationPage.waitForSelector('video', {timeout: 10000});
    return await verificationPage.evaluate(() => new Promise((resolvePlayback, rejectPlayback) => {
      const media = document.querySelector('video');
      let presentedFrames = 0;
      let frameCallback = 0;
      let settled = false;
      const timer = setTimeout(() => finish(new Error('Browser playback did not reach ended within 120 seconds')), 120000);
      const finish = error => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (frameCallback && media.cancelVideoFrameCallback) media.cancelVideoFrameCallback(frameCallback);
        if (error) {
          rejectPlayback(error);
          return;
        }
        const quality = media.getVideoPlaybackQuality?.();
        resolvePlayback({
          browser_reached_ended: media.ended,
          duration_s: Number.isFinite(media.duration) ? media.duration : media.currentTime,
          current_time_s: media.currentTime,
          presented_frames: presentedFrames,
          total_video_frames: quality?.totalVideoFrames ?? null,
          dropped_video_frames: quality?.droppedVideoFrames ?? null,
          media_error: media.error?.message || null
        });
      };
      media.addEventListener('error', () => finish(new Error(media.error?.message || 'Browser media decode error')));
      media.addEventListener('ended', () => finish());
      if (media.requestVideoFrameCallback) {
        const onFrame = () => {
          presentedFrames += 1;
          if (!settled) frameCallback = media.requestVideoFrameCallback(onFrame);
        };
        frameCallback = media.requestVideoFrameCallback(onFrame);
      }
      const start = () => {
        media.muted = true;
        media.playbackRate = 8;
        media.play().catch(finish);
      };
      if (media.readyState >= 1) start();
      else media.addEventListener('loadedmetadata', start, {once: true});
    }));
  } finally {
    await verificationContext.close();
  }
}
try {
  await page.goto(report.url, {waitUntil: 'networkidle'});
  await page.waitForFunction(() => window.__gameReady && window.__gameTest.getState()?.tick > 5, null, {timeout: 15000});
  check('starts_without_real_cargo', await page.evaluate(() => window.__gameTest.getState().protocol_objects.length === 0));
  await page.locator('#enter-technical-lab').click();
  await page.waitForFunction(() => window.__gameTest.getState().mode === 'technical_lab');
  await page.evaluate(() => {
    window.__g03NoticeTexts = [];
    const notice = document.getElementById('notice');
    window.__g03NoticeObserver = new MutationObserver(() => {
      const text = notice.textContent;
      if (text && window.__g03NoticeTexts.at(-1) !== text) window.__g03NoticeTexts.push(text);
    });
    window.__g03NoticeObserver.observe(notice, {childList: true, characterData: true, subtree: true});
  });
  check('crosshair_and_distance_have_no_initial_target', await page.evaluate(() => window.__gameTest.getNearest() === null));
  await page.locator('#world').click({position: {x: 720, y: 450}});
  await page.keyboard.down('w');
  await page.waitForFunction(() => window.__gameTest.getNearest() === 'device', null, {timeout: 8000});
  await page.keyboard.up('w');
  await page.evaluate(() => {
    window.__g03Modes = [];
    const element = document.getElementById('machine-status');
    window.__g03ModeObserver = new MutationObserver(() => window.__g03Modes.push({mode: element.dataset.mode, at: performance.now()}));
    window.__g03ModeObserver.observe(element, {attributes: true, attributeFilter: ['data-mode']});
  });
  await page.keyboard.press('e');
  await page.waitForFunction(() => window.__gameTest.isPanelVisible('device-panel'), null, {polling: 10});
  const interactionMetrics = await page.evaluate(() => window.__gameTest.getMetrics());
  check('local_e_feedback_is_under_100ms', interactionMetrics.last_interaction_feedback_ms < 100, interactionMetrics);
  check('advanced_engineering_parameters_are_folded', await page.locator('#advanced-config').evaluate(element => !element.open));
  await page.locator('#payload').focus();
  await page.keyboard.press('p');
  check('typing_p_does_not_pause_world', await page.evaluate(() => !window.__gameTest.getState().paused));
  await page.keyboard.press('k');
  check('typing_k_does_not_open_knowledge_panel', await page.evaluate(() => !window.__gameTest.isPanelVisible('knowledge-panel')));
  await page.locator('#payload').fill('hello-real-ctp');
  await page.locator('#world').focus();

  const materialsBeforeRealExperiments = await page.evaluate(() => window.__gameTest.getState().resources.materials);
  const boundary = await executePreset('65516');
  check('real_65516_execution_has_one_segment', boundary.status === 'succeeded' && boundary.result.segment_count === 1);
  const response = await executePreset('65517');
  check('real_65517_execution_has_two_segments', response.status === 'succeeded' && response.result.segment_count === 2 && response.result.execution_class === 'real_component');
  check('segment_count_does_not_create_material_reward', await page.evaluate(expected => window.__gameTest.getState().resources.materials === expected, materialsBeforeRealExperiments));
  await page.waitForFunction(id => window.__gameTest.getState().protocol_objects.some(object => object.request_id === id), response.request_id);
  await page.waitForFunction(id => window.__gameTest.getCargoPresentation(id)?.marker_visible, response.request_id);
  check('new_real_cargo_has_visible_capture_beacon', await page.evaluate(id => window.__gameTest.getCargoPresentation(id)?.marker_visible, response.request_id));
  const modes = await page.evaluate(() => window.__g03Modes.map(item => item.mode));
  check('machine_states_follow_request_not_fake_completion', modes.includes('receiving') && modes.includes('waiting') && modes.includes('succeeded'), modes);
  const structure = await page.evaluate(id => window.__gameTest.getCargoStructure(id), response.request_id);
  const expected = response.result.segments.map(segment => {
    const proxy = segment.frame_size - segment.proxy_data_len;
    const ctp = segment.has_ctp_header ? segment.proxy_data_len - segment.payload_size : 0;
    return {segment_index: segment.index, proxy_header_size: proxy, ctp_header_size: ctp, payload_frame_offset: proxy + ctp, payload_offset: segment.payload_offset, payload_size: segment.payload_size, frame_size: segment.frame_size, has_ctp_header: segment.has_ctp_header};
  });
  check('cargo_structure_exactly_matches_real_result', JSON.stringify(structure) === JSON.stringify(expected), {structure, expected});
  check('continuation_has_no_repeated_ctp_header', structure[1].has_ctp_header === false && structure[1].ctp_header_size === 0 && structure[1].payload_offset === response.result.segments[0].payload_size, structure[1]);
  await page.waitForTimeout(3400);
  await page.locator('[data-close="device-panel"]').click();
  const cargoPosition = await page.evaluate(id => window.__gameTest.getCargoPresentation(id).position, response.request_id);
  const playerBeforeCargoApproach = await page.evaluate(() => window.__gameTest.getPlayer());
  const distantCargoRange = Math.hypot(playerBeforeCargoApproach[0] - cargoPosition[0], playerBeforeCargoApproach[2] - cargoPosition[2]);
  await page.locator('#view').click();
  await page.waitForTimeout(300);
  const distantCargoScreen = await page.evaluate(id => window.__gameTest.getProtocolObjectScreenPosition(id), response.request_id);
  await page.mouse.dblclick(distantCargoScreen.x, distantCargoScreen.y);
  await page.waitForFunction(() => document.getElementById('notice').textContent.includes('还需靠近'));
  check('distant_overhead_cargo_click_requires_approach_with_visible_feedback', distantCargoRange > 4.5 && await page.evaluate(() => !window.__gameTest.isPanelVisible('cargo-panel') && window.__gameTest.getCapturedCargo() === null) && (await page.locator('#notice').textContent()).includes('还需靠近'), {distantCargoRange});
  await moveToTarget(cargoPosition[0], cargoPosition[2], null);
  await page.locator('#view').click();
  await page.waitForTimeout(300);
  await screenshot('real-cargo-output-overhead');
  const screen = await page.evaluate(id => window.__gameTest.getProtocolObjectScreenPosition(id), response.request_id);
  await page.mouse.dblclick(screen.x, screen.y);
  await page.waitForFunction(() => window.__gameTest.isPanelVisible('cargo-panel'), null, {timeout: 5000});
  check('real_cargo_can_be_captured_from_scene', await page.evaluate(id => window.__gameTest.getCapturedCargo() === id, response.request_id));
  check('capture_beacon_disappears_after_capture', await page.evaluate(id => window.__gameTest.getCargoPresentation(id)?.captured && !window.__gameTest.getCargoPresentation(id)?.marker_visible, response.request_id));
  check('cargo_panel_has_two_real_segment_structures', await page.locator('#cargo-content .cargo-structure').count() === 2);
  await page.locator('#cargo-explode').click();
  check('cargo_can_be_exploded_into_real_sections', await page.evaluate(id => window.__gameTest.getCargoExploded() === id, response.request_id));
  await screenshot('real-cargo-exploded');
  await page.locator('#cargo-follow').click();
  check('captured_cargo_can_be_followed', await page.evaluate(id => window.__gameTest.getDataFollow() === id, response.request_id));
  await page.keyboard.press('g');
  check('cargo_follow_can_be_stopped', await page.evaluate(() => window.__gameTest.getDataFollow() === null));
  const knowledgeScreen = await page.evaluate(id => window.__gameTest.getProtocolObjectScreenPosition(id), response.request_id);
  await page.mouse.dblclick(knowledgeScreen.x, knowledgeScreen.y);
  await page.waitForFunction(() => window.__gameTest.isPanelVisible('cargo-panel'));
  await page.locator('#cargo-knowledge').click();
  check('scene_cargo_opens_linked_knowledge_entry', await page.evaluate(() => window.__gameTest.isPanelVisible('knowledge-panel') && document.querySelector('.knowledge-item.focused')?.dataset.knowledgeId === 'GEN-K-PROTO-FRAGMENT-001'));
  const personalStates = await page.locator('.knowledge-item small').allTextContents();
  check('knowledge_link_does_not_assess_personal_cognition', personalStates.every(text => text.includes('not_assessed_by_player')));
  await page.locator('[data-close="knowledge-panel"]').click();
  const npcTransform = await page.evaluate(() => window.__gameTest.getNpcTransform());
  check('research_partner_has_spatial_orientation', Number.isFinite(npcTransform.yaw) && npcTransform.position.some(value => Math.abs(value) > 0.01), npcTransform);
  check('steady_transport_delivers_without_random_failures', await page.evaluate(() => window.__gameTest.getState().remote.mode === 'steady' && window.__gameTest.getState().remote.processed > 0));
  await page.waitForFunction(() => window.__gameTest.getState().remote.queue !== window.__gameTest.getState().tick % 8, null, {timeout: 3000});
  const queueObservations = await page.evaluate(() => {
    const remote = window.__gameTest.getState().remote;
    const tick = window.__gameTest.getState().tick;
    return {queue: remote.queue, tick_modulo: tick % 8, in_transit: remote.in_transit, stock: remote.stock};
  });
  check('queue_is_physical_state_not_tick_modulo', queueObservations.queue !== queueObservations.tick_modulo, queueObservations);

  await moveToTarget(-5, 2.4, 'workshop');
  await page.locator('#pause').click();
  await page.waitForFunction(() => window.__gameTest.getState().paused);
  await page.locator('#interact').click();
  await page.locator('#view').click();
  await page.waitForTimeout(300);
  const workshopScreen = await page.evaluate(() => window.__gameTest.getFacilityScreenPosition('workshop'));
  await page.mouse.move(workshopScreen.x, workshopScreen.y);
  await page.waitForFunction(() => window.__gameTest.getPointerInteraction() === 'workshop');
  check('overhead_workshop_supports_pointer_hover', await page.evaluate(() => window.__gameTest.getPointerInteraction() === 'workshop'));
  const overheadLabels = await page.evaluate(() => window.__gameTest.getWorldLabelMetrics());
  check('overhead_facility_labels_scale_for_legibility', overheadLabels.some(item => item.text === '创造工作间' && item.view_scale > 1.5), overheadLabels.filter(item => item.text === '创造工作间'));
  await page.mouse.dblclick(workshopScreen.x, workshopScreen.y);
  check('overhead_workshop_double_click_opens_same_panel', await page.evaluate(() => window.__gameTest.isPanelVisible('workshop-panel')));
  await page.locator('[data-close="workshop-panel"]').click();
  await page.mouse.move(workshopScreen.x, workshopScreen.y);
  await page.waitForFunction(() => window.__gameTest.getPointerInteraction() === 'workshop');
  await page.keyboard.press('e');
  check('overhead_e_uses_hovered_facility_with_same_distance_rules', await page.evaluate(() => window.__gameTest.isPanelVisible('workshop-panel')));
  const beforeModeSwitch = await page.evaluate(() => window.__gameTest.getState().remote);
  await page.locator('#mode-burst').click();
  await page.waitForFunction(() => window.__gameTest.getState().remote.mode === 'burst');
  const afterModeSwitch = await page.evaluate(() => window.__gameTest.getState().remote);
  check('transport_switch_preserves_real_inventory', afterModeSwitch.queue === beforeModeSwitch.queue && afterModeSwitch.in_transit === beforeModeSwitch.in_transit && afterModeSwitch.stock === beforeModeSwitch.stock && afterModeSwitch.processed === beforeModeSwitch.processed, {beforeModeSwitch, afterModeSwitch});
  check('burst_mode_has_documented_capacity_and_travel_tradeoff', afterModeSwitch.vehicle_capacity === 4 && afterModeSwitch.queue_capacity === 12 && afterModeSwitch.travel_time_s === 3.2, afterModeSwitch);
  await page.waitForFunction(() => document.getElementById('transport-live').textContent.includes('回能 0.20/秒'));
  check('transport_energy_tradeoff_is_visible_to_player', (await page.locator('#transport-live').textContent()).includes('回能 0.20/秒') && (await page.locator('#mode-steady').textContent()).includes('回能 0.50/秒'));
  await page.locator('[data-close="workshop-panel"]').click();
  await page.locator('#pause').click();
  await page.waitForFunction(expected => window.__gameTest.getState().remote.processed > expected, beforeModeSwitch.processed, {timeout: 15000});
  check('burst_transport_produces_actual_new_delivery', await page.evaluate(expected => window.__gameTest.getState().remote.processed > expected, beforeModeSwitch.processed));

  const beforeRemoteMovement = await page.evaluate(() => window.__gameTest.getPlayer());
  await moveToTarget(4, -2, 'remote');
  const afterRemoteMovement = await page.evaluate(() => window.__gameTest.getPlayer());
  check('player_actually_moves_from_workshop_to_remote', Math.hypot(afterRemoteMovement[0] - beforeRemoteMovement[0], afterRemoteMovement[2] - beforeRemoteMovement[2]) > 1 && await page.evaluate(() => window.__gameTest.getNearest() === 'remote'), {beforeRemoteMovement, afterRemoteMovement});
  await page.locator('#pause').click();
  await page.waitForFunction(() => window.__gameTest.getState().paused);
  const beforeCollection = await page.evaluate(() => ({remote: window.__gameTest.getState().remote, materials: window.__gameTest.getState().resources.materials}));
  await page.locator('#interact').click();
  const afterCollection = await page.evaluate(() => ({remote: window.__gameTest.getState().remote, materials: window.__gameTest.getState().resources.materials}));
  check('material_yield_comes_from_actual_burst_delivery', afterCollection.materials - beforeCollection.materials === beforeCollection.remote.stock * 4 && afterCollection.remote.stock === 0, {beforeCollection, afterCollection});
  await page.locator('#pause').click();
  await page.waitForFunction(() => {
    const remote = window.__gameTest.getState().remote;
    return remote.stock === remote.stock_capacity && remote.queue > 0 && remote.blocked === 'output_full';
  }, null, {timeout: 50000});
  const backpressure = await page.evaluate(() => window.__gameTest.getState().remote);
  check('full_delivery_buffer_creates_real_backpressure', backpressure.stock === 12 && backpressure.queue > 0 && backpressure.blocked === 'output_full', backpressure);
  await screenshot('transport-backpressure');
  const beforeRunningCollection = await page.evaluate(() => ({materials: window.__gameTest.getState().resources.materials, paused: window.__gameTest.getState().paused}));
  await page.locator('#view').click();
  await page.waitForTimeout(300);
  const remoteScreen = await page.evaluate(() => window.__gameTest.getFacilityScreenPosition('remote'));
  await page.mouse.dblclick(remoteScreen.x, remoteScreen.y);
  await page.waitForFunction(expected => window.__gameTest.getState().resources.materials > expected, beforeRunningCollection.materials);
  const afterRunningCollection = await page.evaluate(() => ({materials: window.__gameTest.getState().resources.materials, remote: window.__gameTest.getState().remote, paused: window.__gameTest.getState().paused}));
  check('running_world_remote_collection_clears_delivery_and_pays', !beforeRunningCollection.paused && !afterRunningCollection.paused && afterRunningCollection.materials > beforeRunningCollection.materials && afterRunningCollection.remote.stock < afterRunningCollection.remote.stock_capacity, {beforeRunningCollection, afterRunningCollection});
  const observedNotices = await page.evaluate(() => window.__g03NoticeTexts);
  check('automatic_saves_never_overwrite_player_notices', observedNotices.every(text => !text.includes('世界已保存')), observedNotices);
  check('capture_and_backpressure_guidance_are_actually_present', observedNotices.some(text => text.includes('绿色光柱')) && observedNotices.some(text => text.includes('交付区已满')), observedNotices);
  check('no_browser_runtime_errors', report.console_errors.length === 0, report.console_errors);
  report.metrics = await page.evaluate(() => window.__gameTest.getMetrics());
  report.result = 'passed';
} catch (error) {
  report.checks.push({name: 'unexpected_g03_acceptance_error', passed: false, error: String(error)});
  try { await screenshot('failed-g03-world'); } catch {}
} finally {
  await context.close();
  if (video) {
    const videoPath = resolve(output, 'g03-complete-operation.webm');
    await video.saveAs(videoPath);
    report.video = {
      path: 'reports/g0.3/g03-complete-operation.webm',
      size_bytes: statSync(videoPath).size,
      sha256: createHash('sha256').update(readFileSync(videoPath)).digest('hex'),
      browser_decode: null
    };
    try {
      report.video.browser_decode = await verifyVideoPlayback(videoPath);
      const passed = report.video.browser_decode.browser_reached_ended && report.video.browser_decode.duration_s > 0 && report.video.browser_decode.total_video_frames > 0 && !report.video.browser_decode.media_error;
      report.checks.push({name: 'operation_video_decodes_and_reaches_end_in_browser', passed, details: report.video});
      if (!passed) report.result = 'failed';
    } catch (error) {
      report.video.browser_decode = {browser_reached_ended: false, error: String(error)};
      report.checks.push({name: 'operation_video_decodes_and_reaches_end_in_browser', passed: false, details: report.video});
      report.result = 'failed';
    }
  } else {
    report.checks.push({name: 'operation_video_decodes_and_reaches_end_in_browser', passed: false, error: 'No Playwright video was produced'});
    report.result = 'failed';
  }
  report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
  await browser.close();
  writeFileSync(resolve(output, 'world_acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({result: report.result, summary: report.summary, executions: report.executions, failed_checks: report.checks.filter(item => !item.passed), video: report.video, errors: report.console_errors}, null, 2));
}
if (report.result !== 'passed') process.exitCode = 1;
