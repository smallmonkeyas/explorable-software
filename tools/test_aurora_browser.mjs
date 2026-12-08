import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, relative, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {createAuroraNavigator} from '../game/aurora_navigation.js';
import {AURORA_OBSTACLES} from '../game/aurora_scene.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const auroraNavigator = createAuroraNavigator({obstacles: AURORA_OBSTACLES});
const publicStatic = process.env.PUBLIC_STATIC === '1' || process.argv.includes('--public');
const suffix = publicStatic ? '-public' : '';
const output = resolve(root, process.env.AURORA_OUTPUT_DIR || 'reports/aurora');
const workspacePath = path => relative(root, path).replace(/\\/g, '/');
mkdirSync(resolve(output, 'videos'), {recursive: true});
const runtimeAssetPaths = [
  'assets/aurora/linlan-life.webp',
  'assets/aurora/linlan-research.webp',
  'assets/aurora/player-traveler.webp'
];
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
  'game/aurora_characters.js',
  'game/aurora_navigation.js',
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
  runtime_assets: runtimeAssetPaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex'), bytes: statSync(resolve(root, path)).size})),
  url: auroraUrl,
  checks: [],
  observations: {},
  scenario_errors: [],
  console_errors: [],
  expected_local_health_failures: [],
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
page.on('console', message => {
  if (message.type() !== 'error') return;
  const sourceUrl = message.location().url || '';
  if (!publicStatic && /\/api\/health$/.test(sourceUrl) && message.text().includes('Failed to load resource')) {
    report.expected_local_health_failures.push(message.text());
    return;
  }
  report.console_errors.push(`console: ${message.text()}`);
});
page.on('response', response => {
  const path = new URL(response.url()).pathname;
  if (!publicStatic && path === '/api/health' && response.status() === 500) {
    report.expected_local_health_failures.push(`http 500: ${path}`);
    return;
  }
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
function reportValue(value) {
  if (Array.isArray(value)) return value.map(reportValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, reportValue(child)]));
  }
  if (typeof value !== 'string') return value;
  try {
    const url = new URL(value);
    const workspacePrefix = `/@fs/${root.replace(/\\/g, '/')}/`;
    if (url.pathname.toLowerCase().startsWith(workspacePrefix.toLowerCase())) {
      return url.pathname.slice(workspacePrefix.length) + url.search + url.hash;
    }
  } catch { /* Not an absolute URL; preserve the original evidence value. */ }
  return value;
}
async function state() {return page.evaluate(() => window.__gameTest.getState());}
async function projection() {return page.evaluate(() => window.__gameTest.getAuroraProjection());}
async function navigation() {return page.evaluate(() => window.__gameTest.getAuroraNavigation());}
async function playerPosition() {return page.evaluate(() => window.__gameTest.getPlayer());}
async function wait(predicate, argument = null, timeout = 30000) {await page.waitForFunction(predicate, argument, {timeout});}
async function waitForValue(predicate, argument = null, timeout = 30000) {
  const handle = await page.waitForFunction(predicate, argument, {timeout});
  try {return await handle.jsonValue();} finally {await handle.dispose();}
}
async function clickAuroraGround(point, {waitForClear = false, observationKey = null} = {}) {
  const startedAt = Date.now();
  let initialInteraction = null;
  let currentInteraction = null;
  let probes = 0;
  let stableClearProbes = 0;
  let previousSample = null;
  let screen = null;
  const recentProbes = [];
  do {
    // Project again after every real animation interval: the third-person camera
    // keeps easing towards the player even when no new pointer input is sent.
    const sample = await page.evaluate(value => ({
      screen: window.__gameTest.getAuroraGroundScreenPosition(value),
      camera: window.__gameTest.getCameraState(),
      tick: window.__gameTest.getState().tick
    }), point);
    screen = sample.screen;
    const hit = await page.evaluate(({x, y}) => {
      const element = document.elementFromPoint(x, y);
      return {canvas: element === document.querySelector('#world'), tag: element?.tagName || null, id: element?.id || null};
    }, screen);
    assert.ok(Number.isFinite(screen.x) && Number.isFinite(screen.y) && screen.x >= 0 && screen.x < 1440 && screen.y >= 0 && screen.y < 900,
      `ground point is outside the viewport: ${JSON.stringify({point, screen})}`);
    assert.ok(hit.canvas, `ground point is covered by UI: ${JSON.stringify({point, screen, hit})}`);

    // Use the production hover path as a read-only probe. A moving resident may
    // legitimately cover the ground; require clear, stable consecutive frames
    // before sending the same real mouse input available to a player.
    await page.mouse.move(screen.x, screen.y);
    currentInteraction = await page.evaluate(() => window.__gameTest.getPointerInteraction());
    initialInteraction ??= currentInteraction;
    probes += 1;
    const stable = previousSample &&
      Math.hypot(screen.x - previousSample.screen.x, screen.y - previousSample.screen.y) < 0.25 &&
      Math.hypot(...sample.camera.position.map((value, index) => value - previousSample.camera.position[index])) < 0.001;
    stableClearProbes = !currentInteraction && stable ? stableClearProbes + 1 : 0;
    recentProbes.push({screen, cameraPosition: sample.camera.position, tick: sample.tick, interaction: currentInteraction, stableClearProbes});
    if (recentProbes.length > 8) recentProbes.shift();
    if (!waitForClear || stableClearProbes >= 2) break;
    assert.ok(Date.now() - startedAt < 30000,
      `ground point did not become clear with a stable camera: ${JSON.stringify({point, screen, currentInteraction, probes, recentProbes})}`);
    previousSample = sample;
    await page.waitForTimeout(50);
  } while (true);
  await page.mouse.click(screen.x, screen.y);
  if (observationKey) {
    report.observations[observationKey] = {
      point, screen, initialInteraction, finalInteraction: currentInteraction,
      probes, stableClearProbes, waitedMs: Date.now() - startedAt, recentProbes
    };
  }
  return screen;
}
async function waitForArrival(targetKey = null) {
  await wait(key => {
    const current = window.__gameTest.getAuroraNavigation();
    return current.status === 'arrived' && current.events.some(event => event.type === 'arrived' && (!key || event.targetKey === key));
  }, targetKey);
}
async function navigateFromPanel(selector, targetKey, predicate) {
  await page.locator(selector).click();
  await waitForArrival(targetKey);
  try {
    await wait(predicate);
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      player: window.__gameTest.getPlayer(),
      navigation: window.__gameTest.getAuroraNavigation(),
      life: window.__gameTest.getState().aurora.life,
      dialogue: window.__gameTest.getState().aurora.npc.dialogue
    }));
    throw new Error(`${selector} arrival did not produce its action: ${JSON.stringify(diagnostic)}`, {cause: error});
  }
}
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
  const startupStartedAt = Date.now();
  await page.goto(auroraUrl, {waitUntil: 'domcontentloaded'});
  const domContentLoadedMs = Date.now() - startupStartedAt;
  await wait(() => window.__gameReady === true);
  const gameReadyMs = Date.now() - startupStartedAt;
  await wait(() => window.__gameTest.getAuroraProjection().playerAssetLoaded === true);
  report.observations.startup = {
    domContentLoadedMs,
    gameReadyMs,
    playerAssetReadyMs: Date.now() - startupStartedAt,
    timeoutMs: 30000,
    resources: await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(item => /(?:world_worker|linlan-(?:life|research)|player-traveler)/.test(item.name))
      .map(item => ({name: item.name, duration_ms: item.duration, encodedBodySize: item.encodedBodySize, decodedBodySize: item.decodedBodySize})))
  };
  let current = await state();
  let view = await projection();
  check('AURORA-BROWSER-001', 'Aurora opens on a visible third-person living place with a compact welcome instead of a blocking drawer', current.experience === 'aurora' && current.mode === 'business' &&
    view.experience === 'aurora' && view.visible && !view.ui.open && view.ui.welcomeVisible && await page.locator('#aurora-panel').isHidden() &&
    await page.locator('#aurora-welcome').isVisible() && (await page.locator('#brand-title').textContent()).includes('林间居所') &&
    view.characterOutfit === 'new_chinese_life' && view.ui.portraitOutfit === 'new_chinese_life' &&
    (await page.evaluate(() => window.__gameTest.getCameraState())).view === 'third' &&
    await page.evaluate(() => document.querySelector('#aurora-welcome-portrait').complete && document.querySelector('#aurora-welcome-portrait').naturalWidth > 0), view);
  check('AURORA-BROWSER-002', 'other business presentations do not intrude into the initial Aurora home', await page.locator('#rover-panel').isHidden() &&
    await page.locator('#business-panel').isHidden() && await page.locator('.resources').isHidden() && await page.locator('.mission').isHidden());
  const playerAssetRequests = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(item => /player-traveler(?:-[A-Za-z0-9_-]+)?\.webp/.test(item.name))
    .map(item => ({name: item.name, encodedBodySize: item.encodedBodySize, decodedBodySize: item.decodedBodySize})));
  report.observations.playerArt = {
    assetId: view.playerAssetId,
    imageSize: view.playerImageSize,
    worldSize: view.playerWorldSize,
    footClearance: view.playerFootClearance,
    requests: playerAssetRequests
  };
  check('AURORA-BROWSER-B1-009', 'the formal visiting-researcher WebP loads once with the expected identity, world scale and grounded feet', view.playerCharacterId === 'player' &&
    view.playerOutfitId === 'visiting_researcher' && view.playerAssetId === 'player-traveler-v1-original-fictional-adult' &&
    view.playerAssetLoaded && !view.playerAssetLoadError && view.playerImageSize[0] === 524 && view.playerImageSize[1] === 1492 &&
    Math.abs(view.playerWorldSize[1] - 2.04) < 0.001 && view.playerWorldSize[0] > 0.65 && view.playerWorldSize[0] < 0.8 &&
    view.playerFootClearance > 0 && view.playerFootClearance < 0.05 && view.waterRippleCount === 3 &&
    playerAssetRequests.length === 1 && playerAssetRequests[0].encodedBodySize > 0 &&
    /\/player-traveler(?:-[A-Za-z0-9_-]+)?\.webp$/.test(new URL(playerAssetRequests[0].name).pathname), report.observations.playerArt);
  await screenshot('aurora-entry');

  const playerBeforeUi = await playerPosition();
  await page.locator('#aurora-welcome-dismiss').click();
  await page.waitForTimeout(180);
  const afterWelcomeUi = await navigation();
  check('AURORA-BROWSER-B1-001', 'welcome UI input stays isolated from the world canvas', afterWelcomeUi.gestures.taps === 0 &&
    JSON.stringify(await playerPosition()) === JSON.stringify(playerBeforeUi) && await page.locator('#aurora-welcome').isHidden());

  const tickBeforeGround = (await state()).tick;
  await clickAuroraGround({x: 3, z: 4.2});
  await wait(() => window.__gameTest.getAuroraNavigation().events.some(event => event.type === 'route_started'));
  await waitForArrival();
  const groundNavigation = await navigation();
  const groundPlayer = await playerPosition();
  check('AURORA-BROWSER-B1-002', 'a real canvas click follows a path frame by frame and reaches the projected destination', groundNavigation.gestures.taps === 1 &&
    groundNavigation.events.some(event => event.type === 'route_started' && event.pathPoints > 1) &&
    groundNavigation.events.some(event => event.type === 'arrived') && groundNavigation.destination &&
    Math.hypot(groundPlayer[0] - groundNavigation.destination.x, groundPlayer[2] - groundNavigation.destination.z) < 0.06 &&
    (await state()).tick > tickBeforeGround && !(await projection()).navigationMarkerVisible, {navigation: groundNavigation, player: groundPlayer});
  await screenshot('aurora-ground-arrived');

  await clickAuroraGround({x: 6, z: 1.6});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'moving');
  await clickAuroraGround({x: 0.2, z: 3.8});
  await wait(() => window.__gameTest.getAuroraNavigation().events.some(event => event.type === 'target_replaced'));
  await page.keyboard.press('Escape');
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'idle');
  const escapePlayer = await playerPosition();
  await page.waitForTimeout(220);
  const escapeNavigation = await navigation();
  check('AURORA-BROWSER-B1-003', 'a second click replaces the active destination and Escape stops actual movement', escapeNavigation.events.some(event => event.type === 'target_replaced') &&
    escapeNavigation.events.some(event => event.type === 'cancelled') && escapeNavigation.gestures.cancels >= 1 &&
    JSON.stringify(await playerPosition()) === JSON.stringify(escapePlayer), escapeNavigation);

  await clickAuroraGround({x: 5.8, z: 3.8});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'moving');
  const tapsBeforeRightClick = (await navigation()).gestures.taps;
  const rightClickPoint = await page.evaluate(() => window.__gameTest.getAuroraGroundScreenPosition({x: 5.8, z: 3.8}));
  await page.mouse.click(rightClickPoint.x, rightClickPoint.y, {button: 'right'});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'idle');
  const rightClickNavigation = await navigation();
  check('AURORA-BROWSER-B1-004', 'right click cancels a route without emitting a movement tap', rightClickNavigation.gestures.cancels >= 2 &&
    rightClickNavigation.gestures.taps === tapsBeforeRightClick && rightClickNavigation.events.filter(event => event.type === 'cancelled').length >= 2, rightClickNavigation.gestures);

  const beforeBlocked = await playerPosition();
  await clickAuroraGround({x: 7.3, z: 4.75});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'unreachable');
  const blockedNavigation = await navigation();
  check('AURORA-BROWSER-B1-005', 'clicking blocked rail ground reports unreachable without teleporting or truncating collision checks', blockedNavigation.failureReason === 'no_walkable_approach' &&
    blockedNavigation.events.some(event => event.type === 'unreachable') && JSON.stringify(await playerPosition()) === JSON.stringify(beforeBlocked), blockedNavigation);
  await screenshot('aurora-unreachable');

  const cameraBeforeDrag = await page.evaluate(() => window.__gameTest.getCameraState());
  const tapsBeforeDrag = (await navigation()).gestures.taps;
  const playerBeforeDrag = await playerPosition();
  await page.mouse.move(760, 400);
  await page.mouse.down();
  await page.mouse.move(870, 452, {steps: 8});
  await page.mouse.up();
  await wait(yaw => Math.abs(window.__gameTest.getCameraState().orbitYaw - yaw) > 0.2, cameraBeforeDrag.orbitYaw);
  const cameraAfterDrag = await page.evaluate(() => window.__gameTest.getCameraState());
  const dragNavigation = await navigation();
  const distanceBeforeWheel = cameraAfterDrag.distance;
  await page.mouse.wheel(0, -240);
  await wait(distance => window.__gameTest.getCameraState().distance < distance - 0.5, distanceBeforeWheel);
  const cameraAfterWheel = await page.evaluate(() => window.__gameTest.getCameraState());
  await page.keyboard.press('KeyV');
  await wait(() => {
    const camera = window.__gameTest.getCameraState();
    return camera.orbitYaw === 0 && camera.orbitPitch === 0.52 && camera.distance === 8.4;
  });
  check('AURORA-BROWSER-B1-006', 'drag orbits, wheel zooms, V resets, and neither gesture creates a fake tap or player motion', dragNavigation.gestures.drags >= 1 &&
    dragNavigation.gestures.taps === tapsBeforeDrag && Math.abs(cameraAfterDrag.orbitYaw - cameraBeforeDrag.orbitYaw) > 0.2 &&
    cameraAfterWheel.distance < distanceBeforeWheel && JSON.stringify(await playerPosition()) === JSON.stringify(playerBeforeDrag) &&
    (await page.evaluate(() => window.__gameTest.getCameraState())).view === 'third', {before: cameraBeforeDrag, afterDrag: cameraAfterDrag, afterWheel: cameraAfterWheel, gestures: dragNavigation.gestures});

  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  await navigateFromPanel('#aurora-tea', 'aurora_tea', () => window.__gameTest.getState().aurora.life.teaCount === 1);
  await navigateFromPanel('#aurora-plant', 'aurora_plant', () => window.__gameTest.getState().aurora.life.plantCareCount === 1);
  await navigateFromPanel('#aurora-light', 'aurora_light', () => window.__gameTest.getState().aurora.life.light === 'bright');
  await navigateFromPanel('#aurora-garden', 'aurora_garden', () => window.__gameTest.getState().aurora.life.gardenVisits === 1);
  await navigateFromPanel('#aurora-overlook', 'aurora_overlook', () => window.__gameTest.getState().aurora.life.breezeMoments === 1);
  await navigateFromPanel('#aurora-rest', 'aurora_rest', () => window.__gameTest.getState().aurora.life.restCount === 1);
  current = await state();
  check('AURORA-BROWSER-003', 'panel choices walk to each real facility before performing life activities without starting research', current.aurora.research.heard === false &&
    current.aurora.life.teaCount === 1 && current.aurora.life.plantCareCount === 1 && current.aurora.life.restCount === 1 &&
    current.aurora.life.gardenVisits === 1 && current.aurora.life.breezeMoments === 1 && current.aurora.life.light === 'bright' &&
    current.aurora.sharedMemories.length >= 5 && current.aurora.creation.installed === false &&
    (await navigation()).events.filter(event => event.type === 'arrived').length >= 7);
  await screenshot('aurora-life');

  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'offered');
  const researchActivityObservation = await waitForValue(() => {
    const snapshot = window.__gameTest.getState();
    const npc = snapshot.aurora.npc;
    if (!(npc.activityId === 'walking' && npc.activityIndex === 2 && npc.activityElapsedTicks < 15)) return false;
    const currentView = window.__gameTest.getAuroraProjection();
    if (!(currentView.characterOutfit === 'research_work' && currentView.researchOutfitVisible &&
      !currentView.lifeOutfitVisible && currentView.ui.portraitOutfit === 'research_work')) return false;
    return {tick: snapshot.tick, npc: structuredClone(npc), view: currentView};
  }, null, 40000);
  const researchActivityView = researchActivityObservation.view;
  report.observations.researchActivity = {
    tick: researchActivityObservation.tick,
    npc: researchActivityObservation.npc
  };
  await screenshot('aurora-field-notes');
  const replansBeforeInvitation = (await navigation()).replans;
  await page.locator('#aurora-accept').click();
  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'accepted');
  const dynamicNavigation = await navigation();
  check('AURORA-BROWSER-B1-007', 'approaching the autonomous moving Lin Lan replans instead of walking to a stale coordinate', dynamicNavigation.replans > replansBeforeInvitation &&
    dynamicNavigation.events.some(event => event.type === 'replanned' && event.targetKey === 'aurora_talk') &&
    dynamicNavigation.events.some(event => event.type === 'arrived' && event.targetKey === 'aurora_talk'), {before: replansBeforeInvitation, after: dynamicNavigation.replans, events: dynamicNavigation.events.filter(event => event.targetKey === 'aurora_talk')});
  await page.locator('#aurora-talk').click();
  await wait(() => window.__gameTest.getState().aurora.events.some(event => event.type === 'linlan_boundary_asserted'));
  current = await state();
  const acceptedEvent = current.aurora.events.find(event => event.type === 'aurora_accept_invitation');
  const offeredEvent = current.aurora.events.find(event => event.type === 'linlan_tea_invited');
  check('AURORA-BROWSER-004', 'autonomous invitation is acceptable and a quiet boundary is not punished', current.aurora.life.teaCount === 2 &&
    acceptedEvent?.causal_event_ids.includes(offeredEvent?.event_id) && current.aurora.events.some(event =>
      event.type === 'linlan_boundary_asserted' && event.playerPunished === false) && current.aurora.ownGoal.playerMayCompleteForHer === false);

  // The first conversation ends near her tea route, while the next field-note
  // activity starts beside the window. Walk to a legal point beside that later
  // route instead of waiting at the old approach for an impossible encounter.
  // This uses the same canvas input and navigator as a player; no coordinates
  // or autonomous activity state are written by the test.
  const fieldNoteStand = {x: 1, z: -1.3};
  assert.ok(auroraNavigator.isWalkable(fieldNoteStand), `field-note stand is blocked: ${JSON.stringify(fieldNoteStand)}`);
  await page.keyboard.press('KeyK');
  await wait(() => !window.__gameTest.getAuroraProjection().ui.open);
  const fieldNoteScreen = await clickAuroraGround(fieldNoteStand, {waitForClear: true, observationKey: 'fieldNoteGroundOcclusion'});
  const fieldNoteClick = await page.evaluate(() => ({
    tick: window.__gameTest.getState().tick,
    player: window.__gameTest.getPlayer(),
    npc: structuredClone(window.__gameTest.getState().aurora.npc),
    navigation: window.__gameTest.getAuroraNavigation(),
    pointerInteraction: window.__gameTest.getPointerInteraction(),
    ui: window.__gameTest.getAuroraProjection().ui
  }));
  report.observations.fieldNoteClick = {point: fieldNoteStand, screen: fieldNoteScreen, ...fieldNoteClick};
  assert.ok(fieldNoteClick.navigation.targetKey === null && fieldNoteClick.navigation.destination &&
    Math.hypot(fieldNoteClick.navigation.destination.x - fieldNoteStand.x,
      fieldNoteClick.navigation.destination.z - fieldNoteStand.z) < 0.06,
  `field-note ground click did not create the requested ground route: ${JSON.stringify(report.observations.fieldNoteClick)}`);
  try {
    await wait(point => {
      const currentNavigation = window.__gameTest.getAuroraNavigation();
      return currentNavigation.status === 'arrived' && currentNavigation.destination &&
        Math.hypot(currentNavigation.destination.x - point.x, currentNavigation.destination.z - point.z) < 0.06;
    }, fieldNoteStand);
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      tick: window.__gameTest.getState().tick,
      player: window.__gameTest.getPlayer(),
      npc: structuredClone(window.__gameTest.getState().aurora.npc),
      navigation: window.__gameTest.getAuroraNavigation(),
      pointerInteraction: window.__gameTest.getPointerInteraction(),
      ui: window.__gameTest.getAuroraProjection().ui
    }));
    report.observations.fieldNoteRouteFailure = diagnostic;
    throw new Error(`field-note ground route did not arrive: ${JSON.stringify(diagnostic)}`, {cause: error});
  }
  const fieldNoteStandPlayer = await playerPosition();
  assert.ok(Math.hypot(fieldNoteStandPlayer[0] - fieldNoteStand.x, fieldNoteStandPlayer[2] - fieldNoteStand.z) < 0.06,
    `real route did not reach field-note stand: ${JSON.stringify({fieldNoteStand, fieldNoteStandPlayer})}`);
  report.observations.fieldNoteStand = {point: fieldNoteStand, player: fieldNoteStandPlayer, walkable: true};
  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);

  // Her field-note activity lasts four seconds. Sample the state atomically when
  // she naturally walks within interaction range, then require a new arrival to
  // open the same research outfit in the world and in the character close-up.
  let researchReapproach;
  try {
    researchReapproach = await waitForValue(() => {
      const snapshot = window.__gameTest.getState();
      const npc = snapshot.aurora.npc;
      const player = window.__gameTest.getPlayer();
      const distance = Math.hypot(player[0] - npc.x, player[2] - npc.z);
      if (!(npc.activityId === 'walking' && npc.activityIndex === 2 && npc.activityElapsedTicks < 15 && distance <= 1.45)) return false;
      return {tick: snapshot.tick, player, npc: structuredClone(npc), distance};
    }, null, 40000);
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      tick: window.__gameTest.getState().tick,
      player: window.__gameTest.getPlayer(),
      npc: window.__gameTest.getState().aurora.npc,
      navigation: window.__gameTest.getAuroraNavigation()
    }));
    report.observations.fieldNoteWaitFailure = diagnostic;
    throw new Error(`field-note reapproach precondition was not reachable: ${JSON.stringify(diagnostic)}`, {cause: error});
  }
  report.observations.researchReapproach = researchReapproach;
  const priorTalkArrivals = (await navigation()).events.filter(event => event.type === 'arrived' && event.targetKey === 'aurora_talk').length;
  await page.locator('#aurora-talk').click();
  const researchEncounter = await waitForValue(count => {
    const currentNavigation = window.__gameTest.getAuroraNavigation();
    const arrivals = currentNavigation.events.filter(event => event.type === 'arrived' && event.targetKey === 'aurora_talk');
    if (arrivals.length <= count) return false;
    const currentView = window.__gameTest.getAuroraProjection();
    if (!(currentView.characterOutfit === 'research_work' && currentView.researchOutfitVisible &&
      !currentView.lifeOutfitVisible && currentView.ui.portraitOutfit === 'research_work' && currentView.ui.encounter)) return false;
    return {view: currentView, arrival: arrivals.at(-1)};
  }, priorTalkArrivals);
  const encounterView = researchEncounter.view;
  report.observations.researchEncounterArrival = researchEncounter.arrival;
  check('AURORA-BROWSER-B1-008', 'autonomous field-note activity selects research clothing and arrival opens the same character in close-up',
    researchActivityView.characterOutfit === 'research_work' && researchActivityView.researchOutfitVisible &&
    !researchActivityView.lifeOutfitVisible && researchActivityView.ui.portraitOutfit === 'research_work' &&
    encounterView.characterOutfit === 'research_work' && encounterView.researchOutfitVisible &&
    !encounterView.lifeOutfitVisible && encounterView.ui.portraitOutfit === 'research_work' &&
    encounterView.characterAssetId === 'linlan-research-v1-original-fictional-adult' &&
    /\/linlan-research(?:-[A-Za-z0-9_-]+)?\.webp$/.test(new URL(encounterView.ui.portraitAsset).pathname) &&
    encounterView.ui.encounter && encounterView.ui.open &&
    await page.locator('#aurora-portrait').isVisible() &&
    await page.evaluate(() => document.querySelector('#aurora-portrait').complete && document.querySelector('#aurora-portrait').naturalWidth > 0),
    {researchActivityView, encounterView});
  await screenshot('aurora-encounter');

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

  // The longer point-to-move journey may arrive here after the stock has
  // already filled and all deliveries have finished. Recover through the real
  // UI and walking route, then let natural production recreate the transient
  // holding + in-flight precondition. Never write remote state in this test.
  const transportPrecondition = await state();
  if (transportPrecondition.remote.stock >= 4 && transportPrecondition.remote.in_transit === 0) {
    await page.locator('#aurora-tab-shelf').click();
    await page.locator('#aurora-collect').click();
    await waitForArrival('aurora_remote');
    await wait(() => window.__gameTest.getState().remote.stock === 0);
    await page.locator('#aurora-tab-research').click();
  }
  // Start installation with enough of the same natural shipment remaining for
  // an atomic before/after observation. A stock + in-flight snapshot alone is
  // insufficient: a screenshot may otherwise cross the delivery boundary.
  await wait(() => {
    const currentState = window.__gameTest.getState();
    const remote = currentState.remote;
    const threshold = currentState.aurora.creation.stockHoldThreshold;
    return remote.stock >= threshold && remote.stock < remote.stock_capacity &&
      remote.in_transit > 0 && remote.transport_progress_s <= remote.travel_time_s - 1;
  }, null, 40000);
  await page.locator('#aurora-install').click();
  await wait(() => window.__gameTest.getState().aurora.creation.installed && window.__gameTest.getAuroraProjection().ui.activeTab === 'shelf');
  current = await state();
  view = await projection();
  check('AURORA-BROWSER-010', 'creation adds one page to both the panel and the Three.js shelf', current.aurora.journalPages.length === 1 &&
    current.aurora.creation.sourceExperimentId === current.aurora.research.selectedExperimentId && view.archiverVisible && view.archivedPageVisible &&
    view.ui.renderedPages === 1 && await page.locator('[data-page-id="linlan-field-guide-001"]').isVisible());

  const heldBeforeState = await waitForValue(() => {
    const currentState = window.__gameTest.getState();
    const remote = currentState.remote;
    if (!(currentState.aurora.creation.installed && remote.production_holding && remote.in_transit > 0 &&
      remote.transport_progress_s <= remote.travel_time_s - 0.25)) return false;
    return {tick: currentState.tick, remote: structuredClone(remote)};
  });
  const heldBefore = heldBeforeState.remote;
  let heldObservation;
  try {
    heldObservation = await waitForValue(before => {
      const currentState = window.__gameTest.getState();
      const remote = currentState.remote;
      if (!(currentState.tick >= before.tick + 3 && remote.production_holding && remote.stock === before.stock &&
        remote.in_transit === before.in_transit && remote.transport_progress_s > before.transport_progress_s)) return false;
      // Return the exact state that satisfied the predicate. A later read could
      // otherwise observe the next delivery after the 50 ms Worker tick.
      return {
        tick: currentState.tick,
        remote: structuredClone(remote),
        productionHolding: window.__gameTest.getAuroraProjection().productionHolding,
        transportHolding: document.querySelector('#aurora-transport-state').dataset.holding
      };
    }, {stock: heldBefore.stock, in_transit: heldBefore.in_transit, transport_progress_s: heldBefore.transport_progress_s, tick: heldBeforeState.tick});
  } catch (error) {
    const currentState = await page.evaluate(() => ({
      state: window.__gameTest.getState(),
      productionHolding: window.__gameTest.getAuroraProjection().productionHolding,
      transportHolding: document.querySelector('#aurora-transport-state')?.dataset.holding || null
    }));
    report.observations.holdingWaitFailure = {before: heldBeforeState, current: currentState};
    throw new Error(`holding feedback was not observed: ${JSON.stringify(report.observations.holdingWaitFailure)}`, {cause: error});
  }
  view = await projection();
  check('AURORA-BROWSER-011', 'holding freezes production while the same in-flight transport and world ticks continue', heldObservation.tick >= current.tick + 2 &&
    heldObservation.remote.production_holding && heldObservation.remote.producer_progress_s === heldBefore.producer_progress_s &&
    heldObservation.remote.transport_progress_s > heldBefore.transport_progress_s && heldObservation.productionHolding &&
    heldObservation.transportHolding === 'true', {before: heldBefore, observed: heldObservation, laterView: view.productionHolding});
  await screenshot('aurora-created');
  await screenshot('aurora-holding');

  // Collection now uses the same real point-to-move route as every other facility.
  // More stock may arrive while walking, so reconcile against the actual
  // collection feedback instead of the stale stock at button-click time.
  const beforeCollect = await state();
  await page.locator('#aurora-collect').click();
  let collection;
  try {
    collection = await waitForValue(previous => {
      const currentState = window.__gameTest.getState();
      const notice = document.querySelector('#notice');
      const match = notice?.dataset.kind === 'resource'
        ? notice.textContent.match(/居所运输台回收 (\d+) 单元库存，材料 \+(\d+)/) : null;
      if (!(currentState.remote.stock === 0 && currentState.resources.materials > previous.materials &&
        !currentState.remote.production_holding && match)) return false;
      return {
        state: structuredClone(currentState),
        delivered: Number(match[1]),
        materialGain: Number(match[2]),
        notice: notice.textContent
      };
    }, {materials: beforeCollect.resources.materials});
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      state: window.__gameTest.getState(),
      player: window.__gameTest.getPlayer(),
      navigation: window.__gameTest.getAuroraNavigation(),
      notice: {
        text: document.querySelector('#notice')?.textContent || '',
        kind: document.querySelector('#notice')?.dataset.kind || null,
        visible: document.querySelector('#notice')?.classList.contains('visible') || false
      }
    }));
    report.observations.collectionWaitFailure = diagnostic;
    throw new Error(`collection feedback was not observed: ${JSON.stringify(diagnostic)}`, {cause: error});
  }
  await waitForArrival('aurora_remote');
  const collected = collection.state;
  const player = await playerPosition();
  assert.ok(Math.hypot(player[0] - 4, player[2]) <= 1.66, `player did not reach Aurora transport: ${player}`);
  check('AURORA-BROWSER-012', 'point-to-move approach and panel collection reduce stock and grant model materials only after arrival', collected.remote.stock === 0 &&
    collection.materialGain === collected.resources.materials - beforeCollect.resources.materials &&
    collection.materialGain === collection.delivered * 3 && collection.delivered > 0 &&
    collected.remote.producer_progress_s >= beforeCollect.remote.producer_progress_s &&
    (await navigation()).events.some(event => event.type === 'arrived' && event.targetKey === 'aurora_remote'),
    {player, before: beforeCollect.remote, after: collected.remote, heldProgress: heldObservation.remote.producer_progress_s,
      delivered: collection.delivered, materialGain: collection.materialGain, notice: collection.notice});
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
  check('AURORA-BROWSER-014', 'reload restores research, creation and archived page while preserving the new non-blocking first screen', current.experience === 'aurora' &&
    current.aurora.research.selectedExperimentId === experimentId && current.aurora.research.records.length > 0 &&
    current.aurora.journalPages.length === 1 && current.aurora.recoveryWarnings.length === 0 && view.visible && view.archiverVisible &&
    view.archivedPageVisible && !view.ui.open && view.ui.welcomeVisible && view.ui.renderedPages === 1);
  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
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
  await wait(() => window.__gameTest.getState().mode === 'business' && window.__gameTest.getAuroraProjection().visible);
  if (!(await projection()).ui.open) await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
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
  writeFileSync(reportPath, JSON.stringify(reportValue(report), null, 2) + '\n');
  await browser.close();
}

console.log(`Aurora browser: ${report.passed}/${report.total}; result=${report.result}; report=${workspacePath(resolve(output, publicStatic ? 'browser_public.json' : 'browser.json'))}`);
assert.equal(report.result, 'passed', JSON.stringify({scenario_errors: report.scenario_errors, failed: report.checks.filter(item => !item.passed).map(item => item.id), console_errors: report.console_errors}));
