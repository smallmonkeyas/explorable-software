import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/aurora');
mkdirSync(output, {recursive: true});
const sourcePaths = [
  'game/main.js',
  'game/aurora_ui.js',
  'game/aurora_scene.js',
  'game/aurora_model.js',
  'game/aurora_characters.js',
  'game/aurora_navigation.js',
  'game/guest_tool_scheduler.js',
  'game/world_worker.js',
  'tools/test_aurora_mobile.mjs'
];
const runtimeAssetPaths = [
  'assets/aurora/linlan-life.webp',
  'assets/aurora/linlan-research.webp',
  'assets/aurora/player-traveler.webp'
];
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const baseUrl = (process.env.GAME_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
const entry = new URL(`${baseUrl}/`);
entry.searchParams.set('experience', 'aurora');
const report = {
  schema_version: 'ctp_world.aurora-mobile-simulation.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'mobile_browser_simulation_not_real_device',
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  runtime_assets: runtimeAssetPaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex'), bytes: statSync(resolve(root, path)).size})),
  viewport: {width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true},
  checks: [],
  scenario_errors: [],
  console_errors: [],
  expected_local_health_failures: [],
  screenshots: {},
  asset_requests: [],
  performance: null,
  failure_diagnostics: null,
  productionExecution: false,
  guestToolExecutorExecuted: false,
  realCtpInputChainExecuted: false,
  real_phone_executed: false,
  human_playtest: 'not_performed_touch_simulation_cannot_judge_character_appeal_or_comfort'
};
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const context = await browser.newContext({
  viewport: {width: 390, height: 844},
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() !== 'error') return;
  const sourceUrl = message.location().url || '';
  if (/\/api\/health$/.test(sourceUrl) && message.text().includes('Failed to load resource')) {
    report.expected_local_health_failures.push(message.text());
    return;
  }
  report.console_errors.push(`console: ${message.text()}`);
});
page.on('response', response => {
  const path = new URL(response.url()).pathname;
  if (path === '/api/health' && response.status() === 500) {
    report.expected_local_health_failures.push(`http 500: ${path}`);
    return;
  }
  if (response.status() >= 400) report.console_errors.push(`http ${response.status()}: ${response.url()}`);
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
async function wait(predicate, argument = null, timeout = 30000) {await page.waitForFunction(predicate, argument, {timeout});}
async function navigation() {return page.evaluate(() => window.__gameTest.getAuroraNavigation());}
async function player() {return page.evaluate(() => window.__gameTest.getPlayer());}
async function camera() {return page.evaluate(() => window.__gameTest.getCameraState());}
async function screenshot(name) {
  const path = resolve(output, `${name}.png`);
  await page.screenshot({path});
  report.screenshots[name] = {
    path: relative(root, path).replace(/\\/g, '/'),
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    bytes: statSync(path).size
  };
}
async function visibleGround(candidates) {
  for (const point of candidates) {
    const screen = await page.evaluate(value => window.__gameTest.getAuroraGroundScreenPosition(value), point);
    if (!Number.isFinite(screen.x) || !Number.isFinite(screen.y) || screen.x < 8 || screen.x > 382 || screen.y < 70 || screen.y > 750) continue;
    const hit = await page.evaluate(({x, y}) => document.elementFromPoint(x, y) === document.querySelector('#world'), screen);
    if (hit) return {point, screen};
  }
  throw new Error(`no visible mobile ground candidate: ${JSON.stringify(candidates)}`);
}
async function touchSwipe(from, to, steps = 8) {
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: from.x, y: from.y, id: 1}]});
  for (let index = 1; index <= steps; index += 1) {
    const ratio = index / steps;
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: from.x + (to.x - from.x) * ratio, y: from.y + (to.y - from.y) * ratio, id: 1}]});
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}
async function touchPinch(center, startHalfDistance, endHalfDistance) {
  const point = (x, id) => ({x, y: center.y, id});
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [point(center.x - startHalfDistance, 1), point(center.x + startHalfDistance, 2)]});
  for (let index = 1; index <= 8; index += 1) {
    const half = startHalfDistance + (endHalfDistance - startHalfDistance) * index / 8;
    await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [point(center.x - half, 1), point(center.x + half, 2)]});
  }
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
}
async function layoutWithinViewport() {
  return page.evaluate(() => {
    const box = selector => {
      const element = document.querySelector(selector);
      if (!element || element.hidden) return null;
      const rect = element.getBoundingClientRect();
      return {left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom};
    };
    const panel = box('#aurora-panel');
    const portrait = box('.aurora-portrait-frame');
    const close = box('#aurora-close');
    const navigation = box('#aurora-navigation-status');
    const inside = (outer, inner) => !outer || !inner ||
      inner.left >= outer.left - 1 && inner.right <= outer.right + 1 &&
      inner.top >= outer.top - 1 && inner.bottom <= outer.bottom + 1;
    const overlaps = (a, b) => Boolean(a && b &&
      Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
      Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1);
    return {
      horizontalOverflow: document.documentElement.scrollWidth > innerWidth + 1,
      panelInside: !panel || panel.left >= -1 && panel.right <= innerWidth + 1 && panel.top >= -1 && panel.bottom <= innerHeight + 1,
      portraitInsidePanel: inside(panel, portrait),
      closeInsidePanel: inside(panel, close),
      navigationOverlapsPanel: overlaps(panel, navigation),
      boxes: {panel, portrait, close, navigation},
      canvas: {width: document.querySelector('#world').width, height: document.querySelector('#world').height},
      viewport: {width: innerWidth, height: innerHeight}
    };
  });
}
async function instrumentEncounter() {
  await page.evaluate(() => {
    const diagnostics = window.__auroraMobileDiagnostics = {events: [], encounterMutations: []};
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      document.addEventListener(type, event => {
        const target = event.target.closest?.('#open-business, #aurora-talk, #aurora-tab-moment, #aurora-close');
        if (!target) return;
        diagnostics.events.push({
          type, id: target.id, at_ms: performance.now(),
          client: {x: event.clientX, y: event.clientY},
          pointerType: event.pointerType || null
        });
      }, true);
    }
    const panel = document.querySelector('#aurora-panel');
    new MutationObserver(records => {
      for (const record of records) diagnostics.encounterMutations.push({
        at_ms: performance.now(), oldValue: record.oldValue,
        newValue: panel.dataset.encounter,
        activeTab: window.__gameTest.getAuroraProjection().ui.activeTab
      });
    }).observe(panel, {attributes: true, attributeFilter: ['data-encounter'], attributeOldValue: true});
  });
}
async function captureFailureDiagnostics() {
  return page.evaluate(() => {
    const rect = id => {
      const element = document.querySelector(id);
      if (!element) return null;
      const box = element.getBoundingClientRect();
      const center = {x: box.left + box.width / 2, y: box.top + box.height / 2};
      const hit = document.elementFromPoint(center.x, center.y);
      return {
        hidden: element.hidden, box: {left: box.left, top: box.top, right: box.right, bottom: box.bottom},
        center, hit: hit ? {tag: hit.tagName, id: hit.id, className: hit.className} : null,
        scroll: {top: element.scrollTop, height: element.scrollHeight, clientHeight: element.clientHeight}
      };
    };
    const state = window.__gameTest.getState();
    return {
      projection: window.__gameTest.getAuroraProjection(),
      navigation: window.__gameTest.getAuroraNavigation(),
      player: window.__gameTest.getPlayer(),
      npc: state?.aurora ? {tick: state.tick, ...state.aurora.npc} : null,
      diagnostics: window.__auroraMobileDiagnostics || null,
      elements: Object.fromEntries(['#aurora-panel', '#aurora-talk', '#aurora-welcome', '#aurora-navigation-status', '.toolbar', '#open-business'].map(id => [id, rect(id)]))
    };
  });
}

try {
  await page.goto(entry.href, {waitUntil: 'domcontentloaded'});
  await wait(() => window.__gameReady === true);
  await wait(() => window.__gameTest.getAuroraProjection().playerAssetLoaded === true);
  const initial = await page.evaluate(() => window.__gameTest.getAuroraProjection());
  check('AURORA-MOBILE-001', 'mobile opens the original life-outfit character, formal player art and a non-blocking touch-first welcome', initial.characterOutfit === 'new_chinese_life' &&
    initial.playerAssetLoaded && !initial.playerAssetLoadError && initial.playerAssetId === 'player-traveler-v1-original-fictional-adult' &&
    initial.ui.welcomeVisible && !initial.ui.open && await page.locator('#aurora-welcome-portrait').isVisible() &&
    await page.locator('.aurora-welcome .touch-only').isVisible() && await page.locator('.aurora-welcome .desktop-only').isHidden(), initial);
  await screenshot('aurora-mobile-entry');

  const beforeUi = await player();
  await page.locator('#aurora-welcome-dismiss').tap();
  const afterUi = await navigation();
  check('AURORA-MOBILE-002', 'touching welcome UI does not move the world player', afterUi.gestures.taps === 0 &&
    JSON.stringify(await player()) === JSON.stringify(beforeUi) && await page.locator('#aurora-welcome').isHidden(), afterUi.gestures);

  const ground = await visibleGround([{x: 3, z: 4.2}, {x: 1.2, z: 3.6}, {x: 0.4, z: 2.8}, {x: 4.2, z: 3.4}]);
  await page.touchscreen.tap(ground.screen.x, ground.screen.y);
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'arrived');
  const arrivedNavigation = await navigation();
  const arrivedPlayer = await player();
  check('AURORA-MOBILE-003', 'one-finger ground tap follows a real path and reaches the destination', arrivedNavigation.gestures.taps === 1 &&
    arrivedNavigation.events.some(event => event.type === 'route_started') && arrivedNavigation.events.some(event => event.type === 'arrived') &&
    arrivedNavigation.destination && Math.hypot(arrivedPlayer[0] - arrivedNavigation.destination.x, arrivedPlayer[2] - arrivedNavigation.destination.z) < 0.06,
    {ground, navigation: arrivedNavigation, player: arrivedPlayer});
  await screenshot('aurora-mobile-arrived');

  const beforeSwipeCamera = await camera();
  const beforeSwipe = await navigation();
  const beforeSwipePlayer = await player();
  await touchSwipe({x: 175, y: 340}, {x: 275, y: 392});
  await wait(yaw => Math.abs(window.__gameTest.getCameraState().orbitYaw - yaw) > 0.2, beforeSwipeCamera.orbitYaw);
  const afterSwipe = await navigation();
  check('AURORA-MOBILE-004', 'one-finger swipe orbits without emitting a tap or moving the player', afterSwipe.gestures.drags >= 1 &&
    afterSwipe.gestures.taps === beforeSwipe.gestures.taps && JSON.stringify(await player()) === JSON.stringify(beforeSwipePlayer) &&
    Math.abs((await camera()).orbitYaw - beforeSwipeCamera.orbitYaw) > 0.2, {before: beforeSwipeCamera, after: await camera(), gestures: afterSwipe.gestures});

  const beforePinchCamera = await camera();
  const beforePinch = await navigation();
  const beforePinchPlayer = await player();
  await touchPinch({x: 195, y: 360}, 45, 105);
  await wait(distance => window.__gameTest.getCameraState().distance < distance - 0.5, beforePinchCamera.distance);
  const afterPinch = await navigation();
  check('AURORA-MOBILE-005', 'two-finger pinch zooms without a false tap or player movement', afterPinch.gestures.pinches >= 1 &&
    afterPinch.gestures.lastPinchRatio > 1.2 && afterPinch.gestures.taps === beforePinch.gestures.taps &&
    (await camera()).distance < beforePinchCamera.distance && JSON.stringify(await player()) === JSON.stringify(beforePinchPlayer),
    {before: beforePinchCamera, after: await camera(), gestures: afterPinch.gestures});

  await page.locator('#open-business').tap();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  await instrumentEncounter();
  await page.locator('#aurora-talk').tap();
  await wait(() => window.__gameTest.getAuroraProjection().ui.encounter && window.__gameTest.getAuroraNavigation().status === 'arrived');
  const encounter = await page.evaluate(() => window.__gameTest.getAuroraProjection());
  check('AURORA-MOBILE-006', 'touch approach opens the high-resolution close-up after arrival', encounter.ui.encounter && encounter.ui.open &&
    await page.locator('#aurora-portrait').isVisible() && await page.evaluate(() => document.querySelector('#aurora-portrait').complete && document.querySelector('#aurora-portrait').naturalWidth > 0), encounter);
  await screenshot('aurora-mobile-encounter');

  await page.setViewportSize({width: 844, height: 390});
  await page.waitForTimeout(250);
  const landscape = await layoutWithinViewport();
  check('AURORA-MOBILE-007', 'landscape keeps the close-up and canvas inside the viewport without horizontal overflow', !landscape.horizontalOverflow && landscape.panelInside &&
    landscape.portraitInsidePanel && landscape.closeInsidePanel && !landscape.navigationOverlapsPanel, landscape);
  await screenshot('aurora-mobile-landscape');

  await page.setViewportSize({width: 320, height: 568});
  await page.waitForTimeout(250);
  const small = await layoutWithinViewport();
  check('AURORA-MOBILE-008', 'small portrait viewport remains operable without horizontal overflow', !small.horizontalOverflow && small.panelInside &&
    small.portraitInsidePanel && small.closeInsidePanel && !small.navigationOverlapsPanel &&
    await page.locator('#aurora-close').isVisible(), small);
  await screenshot('aurora-mobile-small');

  report.asset_requests = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(item => /(?:linlan-(?:life|research)|player-traveler)(?:-[A-Za-z0-9_-]+)?\.webp/.test(item.name))
    .map(item => ({name: item.name, encodedBodySize: item.encodedBodySize, decodedBodySize: item.decodedBodySize, duration_ms: item.duration})));
  report.performance = await page.evaluate(() => window.__gameTest.getMetrics());
  check('AURORA-MOBILE-009', 'both contextual outfits and the formal player asset load once while mobile rendering continues to present frames', report.asset_requests.length === 3 &&
    ['linlan-life', 'linlan-research', 'player-traveler'].every(assetId => report.asset_requests.filter(item => new URL(item.name).pathname.includes(`/${assetId}`)).length === 1) &&
    report.asset_requests.every(item => item.encodedBodySize > 0) && report.performance.rendered_frames > 10 && report.performance.average_frame_ms < 100,
    {assets: report.asset_requests, performance: report.performance, realPhoneExecuted: report.real_phone_executed});
  check('AURORA-MOBILE-010', 'mobile simulation completed without JavaScript or unexpected HTTP errors', report.console_errors.length === 0, report.console_errors);
} catch (error) {
  report.scenario_errors.push(String(error.stack || error));
  console.error(error);
  try {report.failure_diagnostics = await captureFailureDiagnostics();} catch (diagnosticError) {
    report.failure_diagnostics = {error: String(diagnosticError.stack || diagnosticError)};
  }
  try {await screenshot('aurora-mobile-failure');} catch { /* browser may already be closed */ }
} finally {
  report.passed = report.checks.filter(item => item.passed).length;
  report.total = report.checks.length;
  report.result = report.scenario_errors.length === 0 && report.console_errors.length === 0 && report.total > 0 && report.passed === report.total ? 'passed' : 'failed';
  report.generated_at = new Date().toISOString();
  writeFileSync(resolve(output, 'mobile.json'), JSON.stringify(reportValue(report), null, 2) + '\n');
  await context.close();
  await browser.close();
}
console.log(`Aurora mobile simulation: ${report.passed}/${report.total}; result=${report.result}; report=reports/aurora/mobile.json`);
assert.equal(report.result, 'passed', JSON.stringify({scenario_errors: report.scenario_errors, failed: report.checks.filter(item => !item.passed).map(item => item.id), console_errors: report.console_errors}));
