import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b2');
const screenshots = resolve(root, 'runtime/g05b2-space');
mkdirSync(output, {recursive: true});
mkdirSync(screenshots, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const publicStatic = process.env.PUBLIC_STATIC === '1';
const suffix = publicStatic ? '-public' : '';
const sourcePaths = ['game/main.js', 'game/rover_ui.js', 'game/software_world_model.js', 'game/software_world_ui.js', 'game/styles.css', 'tools/test_g05b2_space_browser.mjs'];
const report = {
  schema_version: 'ctp_world.g05b2-space-browser.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  public_static: publicStatic,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  url: process.env.GAME_URL || 'http://127.0.0.1:8765',
  checks: [], console_errors: [], internal_api_requests: [], screenshots: [],
  human_playtest: 'not_performed_automation_cannot_judge_product_experience'
};
function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}${details === undefined ? '' : ` ${JSON.stringify(details)}`}`);
}
function distance(a, b) {
  return Math.hypot(...a.map((value, index) => value - b[index]));
}
async function capture(page, name) {
  const relative = `runtime/g05b2-space/${name}${suffix}.png`;
  await page.screenshot({path: resolve(root, relative), fullPage: false});
  report.screenshots.push(relative);
}
const localServer = process.env.GAME_URL ? null : spawn('python', ['backend/server.py', '--port', '0'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
if (localServer) {
  report.url = await new Promise((resolveUrl, reject) => {
    let stderr = '';
    localServer.stderr.on('data', chunk => {stderr += chunk;});
    localServer.once('error', reject);
    localServer.once('exit', code => reject(new Error(`local server exited ${code}: ${stderr}`)));
    localServer.stdout.on('data', chunk => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (!line.startsWith('{')) continue;
        try {resolveUrl(JSON.parse(line).url);} catch { /* wait for the startup record */ }
      }
    });
  });
}
const entryUrl = new URL(report.url);
if (publicStatic) entryUrl.searchParams.set('public', '1');
report.url = entryUrl.toString();
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);});
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith('/api/')) report.internal_api_requests.push(`${request.method()} ${pathname}`);
  });
  await page.goto(report.url, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__gameReady === true);
  await page.locator('#rover-connect').click();
  await page.waitForFunction(() => {const rover = window.__gameTest.getState().rover; return rover.session.state === 'ready' && rover.client.presented_frame_id;});
  await page.locator('#rover-display').click();
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__gameTest.getState().rover.operations.some(item => item.action?.code === 'KeyW' && item.action?.phase === 'down'));
  const downId = await page.evaluate(() => window.__gameTest.getState().rover.operations.filter(item => item.action?.code === 'KeyW' && item.action?.phase === 'down').at(-1).operation_id);
  await page.waitForFunction(id => document.querySelector('#rover-enter-operation')?.dataset.operationId === id && !document.querySelector('#rover-enter-operation').hidden, downId);
  const directEntry = await page.evaluate(() => ({traceOpen: document.querySelector('#rover-trace').open, rect: document.querySelector('#rover-enter-operation').getBoundingClientRect().toJSON(), operationId: document.querySelector('#rover-enter-operation').dataset.operationId}));
  check('G05B2-SPACE-ENTRY', 'actual W exposes a direct visible entry without opening the folded technical trace', directEntry.traceOpen === false && directEntry.operationId === downId && directEntry.rect.width > 0 && directEntry.rect.height > 0, directEntry);
  await capture(page, 'auto-00-rover-entry');
  await page.locator('#rover-enter-operation').click();
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => window.__gameTest.isSoftwareWorldOpen() && document.querySelector('#software-space-canvas'));
  await page.waitForFunction(() => window.__gameTest.getSoftwareSpatialState()?.renderCount > 3);
  await page.waitForFunction(() => window.__gameTest.getSoftwareExploration()?.counterpart?.messageIntegrity === 'resolved');
  const entered = await page.evaluate(() => ({exploration: window.__gameTest.getSoftwareExploration(), spatial: window.__gameTest.getSoftwareSpatialState(), driving: window.__gameTest.isRoverDriving()}));
  check('G05B2-SPACE-IDENTITY', 'direct entry opens the same down operation and retains a separate up message', entered.exploration.operation.operation_id === downId && entered.exploration.messageIntegrity === 'resolved' && entered.exploration.counterpart?.operation?.action?.phase === 'up' && entered.exploration.counterpart.messageId !== entered.exploration.messageId && !entered.driving, {downId, messageId: entered.exploration.messageId, upId: entered.exploration.counterpart?.operation?.operation_id, upMessageId: entered.exploration.counterpart?.messageId});
  check('G05B2-SPACE-WEBGL', 'Three.js creates a visible operation-bound scene with seven model/source/archive/boundary anchors', entered.spatial.active && entered.spatial.messageVisible && entered.spatial.renderCount > 3 && entered.exploration.space.nodes.length === 7 && entered.exploration.space.decks.length === 4 && entered.spatial.observationMode === 'retained_event_history', {spatial: entered.spatial, nodes: entered.exploration.space.nodes.length});
  check('G05B2-SPACE-TRAIL', 'consumed message shows only its retained operation trail at Guest', entered.spatial.currentEntityId === 'guest-input' && entered.spatial.locationBasis === 'guest_application_changed_event' && entered.spatial.trailEventIds.length === 4 && entered.exploration.space.message.trail.every(item => ['client_input_accepted', 'input_message_enqueued', 'guest_input_consumed', 'guest_application_changed'].includes(item.eventType)), {trailEventIds: entered.spatial.trailEventIds});
  await capture(page, 'auto-01-space-entry');
  const tickBefore = entered.exploration.worldTick;
  await page.waitForFunction(tick => window.__gameTest.getState().tick > tick && window.__gameTest.getSoftwareExploration().worldTick > tick, tickBefore);
  check('G05B2-SPACE-CONTINUOUS', 'observation does not own or pause the Rover Worker', true, {tickBefore, tickAfter: await page.evaluate(() => window.__gameTest.getSoftwareExploration().worldTick)});
  await page.waitForFunction(() => {const rover = window.__gameTest.getState().rover; return document.querySelector('#rover-panel').dataset.clientFrameId && document.querySelector('#rover-panel').dataset.clientFrameId !== rover.client.presented_frame_id;});
  const obscured = await page.evaluate(() => ({drawn: document.querySelector('#rover-panel').dataset.clientFrameId, presented: window.__gameTest.getState().rover.client.presented_frame_id, held: window.__gameTest.getState().rover.guest.held_controls.KeyW === true}));
  check('G05B2-SPACE-INPUT-RELEASE', 'entering exploration releases driving input and does not acknowledge an obscured frame as visible', obscured.drawn !== obscured.presented && !obscured.held, obscured);

  const beforeFollow = await page.evaluate(() => window.__gameTest.getSoftwareSpatialState());
  await page.locator('#software-scene-follow').click();
  await page.waitForFunction(() => {const state = window.__gameTest.getSoftwareSpatialState(); return state?.following && Math.hypot(state.cameraTarget[0] - 3, state.cameraTarget[1] - 1.4, state.cameraTarget[2] - 2) < 0.08;});
  const followed = await page.evaluate(() => window.__gameTest.getSoftwareSpatialState());
  check('G05B2-SPACE-FOLLOW', 'follow moves the real camera and continuously targets the exact message model position', followed.following && followed.messageId === entered.exploration.messageId && distance(beforeFollow.cameraPosition, followed.cameraPosition) > 2 && distance(followed.cameraTarget, [3, 1.4, 2]) < 0.08, {before: beforeFollow, after: followed});
  const followTick = await page.evaluate(() => window.__gameTest.getSoftwareExploration().worldTick);
  await page.waitForFunction(tick => window.__gameTest.getSoftwareExploration().worldTick > tick, followTick);
  const stillFollowed = await page.evaluate(() => window.__gameTest.getSoftwareSpatialState());
  check('G05B2-SPACE-FOLLOW-LOCK', 'camera remains locked after subsequent live Worker snapshots', stillFollowed.following && distance(stillFollowed.cameraTarget, [3, 1.4, 2]) < 0.08, {cameraTarget: stillFollowed.cameraTarget, tickBefore: followTick, tickAfter: await page.evaluate(() => window.__gameTest.getSoftwareExploration().worldTick)});
  await capture(page, 'auto-02-following');
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => !window.__gameTest.isSoftwareFollowingMessage());
  check('G05B2-SPACE-F-CANCEL', 'F releases follow without closing the software world', await page.evaluate(() => window.__gameTest.isSoftwareWorldOpen() && !window.__gameTest.getSoftwareSpatialState().following));
  await page.keyboard.press('KeyF');
  await page.waitForFunction(() => window.__gameTest.isSoftwareFollowingMessage());
  const canvasBox = await page.locator('#software-space-canvas').boundingBox();
  await page.mouse.move(canvasBox.x + canvasBox.width * 0.55, canvasBox.y + canvasBox.height * 0.58);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + canvasBox.width * 0.68, canvasBox.y + canvasBox.height * 0.66, {steps: 6});
  await page.mouse.up();
  check('G05B2-SPACE-DRAG-FREE', 'dragging the scene releases follow for free observation', await page.evaluate(() => !window.__gameTest.isSoftwareFollowingMessage() && !window.__gameTest.getSoftwareSpatialState().following));

  await page.locator('#software-camera-overview').click();
  await page.waitForFunction(() => {const state = window.__gameTest.getSoftwareSpatialState(); return Math.hypot(state.cameraTarget[0] + 1.2, state.cameraTarget[1] - 0.35, state.cameraTarget[2] - 0.8) < 0.08 && Math.hypot(state.cameraPosition[0] - 4.5, state.cameraPosition[1] - 6.4, state.cameraPosition[2] - 12.2) < 0.12;});
  const projected = await page.evaluate(() => window.__gameTest.getSoftwareSpatialState().entityScreenPositions['input-module']);
  check('G05B2-SPACE-PROJECTED-TARGET', 'static source anchor projects into the visible canvas for a real raycast click', projected?.inViewport === true, projected);
  const pointerTarget = await page.evaluate(({x, y}) => {
    const hit = document.elementFromPoint(x, y);
    globalThis.__g05b2PointerEvents = [];
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      document.addEventListener(type, event => {
        globalThis.__g05b2PointerEvents.push({type, target: event.target.id || event.target.className || event.target.tagName, x: event.clientX, y: event.clientY});
      }, {capture: true, once: true});
    }
    return {tag: hit?.tagName, id: hit?.id, className: hit?.className, canvasRect: document.querySelector('#software-space-canvas').getBoundingClientRect().toJSON()};
  }, projected);
  await page.mouse.click(projected.x, projected.y);
  await page.waitForTimeout(180);
  const raycastSelection = await page.evaluate(() => ({
    selected: window.__gameTest.getSoftwareEntity(),
    detail: document.querySelector('#software-entity-detail').textContent,
    pointerEvents: globalThis.__g05b2PointerEvents,
    projectedAfter: window.__gameTest.getSoftwareSpatialState().entityScreenPositions['input-module'],
    cameraAfter: window.__gameTest.getSoftwareSpatialState().cameraPosition,
    lastPointer: window.__gameTest.getSoftwareSpatialState().lastPointer
  }));
  await capture(page, 'auto-03-source-selected');
  check('G05B2-SPACE-RAYCAST', 'clicking the actual Three.js source entity selects its solid geometry even when a foreground label crosses the ray', raycastSelection.selected === 'input-module' && raycastSelection.detail.includes('本次是否执行') && raycastSelection.detail.includes('否') && raycastSelection.lastPointer?.selectedEntityId === 'input-module' && raycastSelection.lastPointer?.hits?.some(hit => hit.type === 'Mesh' && hit.entityId === 'input-module'), {pointerTarget, ...raycastSelection});
  await page.locator('[data-software-view="experiment"]').click();
  const stopped = await page.evaluate(() => window.__gameTest.getSoftwareSpatialState());
  await page.waitForTimeout(180);
  const stoppedAfter = await page.evaluate(() => window.__gameTest.getSoftwareSpatialState());
  check('G05B2-SPACE-RENDER-LIFECYCLE', 'leaving the spatial tab stops its renderer without stopping the world', stopped.active === false && stoppedAfter.renderCount === stopped.renderCount && await page.evaluate(() => window.__gameTest.getState().tick > 0), {renderCount: stopped.renderCount, after: stoppedAfter.renderCount});
  await page.locator('[data-software-view="explore"]').click();
  await page.waitForFunction(count => window.__gameTest.getSoftwareSpatialState().active && window.__gameTest.getSoftwareSpatialState().renderCount > count, stopped.renderCount);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.isSoftwareWorldOpen());
  await page.waitForFunction(frame => window.__gameTest.getState().rover.client.presented_frame_id === frame, obscured.drawn);
  check('G05B2-SPACE-RETURN', 'Escape returns to the same live Rover world and resumes visible presentation', await page.evaluate(() => window.__gameTest.getState().rover.session.state === 'ready'));
  if (publicStatic) check('G05B2-SPACE-NO-INTERNAL-API', 'public static spatial path never requests an internal API', report.internal_api_requests.length === 0, report.internal_api_requests);
  check('G05B2-SPACE-CONSOLE', 'complete spatial interaction path produces no browser errors', report.console_errors.length === 0, report.console_errors);
} catch (error) {
  report.scenario_error = String(error.stack || error);
  console.error(error);
} finally {
  report.result = report.checks.length > 0 && report.checks.every(item => item.passed) && !report.scenario_error ? 'passed' : 'failed';
  report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
  const reportName = publicStatic ? 'space_browser_public.json' : 'space_browser.json';
  writeFileSync(resolve(output, reportName), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  localServer?.kill();
}
if (report.result !== 'passed') process.exitCode = 1;
