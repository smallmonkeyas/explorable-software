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
const sourcePaths = [
  'game/main.js', 'game/rover_ui.js', 'game/software_world_model.js', 'game/software_world_ui.js',
  'game/source_ui.js', 'game/styles.css', 'backend/server.py', 'backend/g05b_input_service.py',
  'knowledge/source_catalog.json', 'tools/test_g05b2_space_browser.mjs'
];
const report = {
  schema_version: 'ctp_world.g05b2-space-browser.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  public_static: publicStatic,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  url: process.env.GAME_URL || 'http://127.0.0.1:8765',
  checks: [], console_errors: [], expected_fault_console_errors: [], expected_stale_fault_responses: 0, internal_api_requests: [], screenshots: [],
  real_component_requests: [], source_content_requests: [], video: null,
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
function labelCollisions(spatial) {
  const visible = (spatial?.labelLayout || []).filter(item => item.visible && item.rect);
  const collisions = [];
  for (let left = 0; left < visible.length; left += 1) {
    for (let right = left + 1; right < visible.length; right += 1) {
      const a = visible[left];
      const b = visible[right];
      if (a.rect.left < b.rect.right && a.rect.right > b.rect.left && a.rect.top < b.rect.bottom && a.rect.bottom > b.rect.top) collisions.push([a.entityId, b.entityId]);
    }
  }
  return collisions;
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
let context = null;
let page = null;
let video = null;
try {
  context = await browser.newContext({
    viewport: {width: 1440, height: 900},
    recordVideo: {dir: resolve(root, 'runtime/g05b2-space'), size: {width: 1440, height: 900}}
  });
  page = await context.newPage();
  video = page.video();
  page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const entry = `console: ${message.text()}`;
    if (entry === 'console: Failed to load resource: the server responded with a status of 409 (Conflict)' && report.expected_fault_console_errors.length < report.expected_stale_fault_responses) {
      report.expected_fault_console_errors.push({message: entry, reason: 'intentional_local_stale_model_fault_injection'});
    } else report.console_errors.push(entry);
  });
  page.on('request', request => {
    const url = new URL(request.url());
    const pathname = url.pathname;
    if (pathname.startsWith('/api/')) report.internal_api_requests.push(`${request.method()} ${pathname}`);
    if (pathname === '/api/g05b-input/execute') report.real_component_requests.push({method: request.method(), body: request.postDataJSON()});
    if (pathname === '/api/sources/content') report.source_content_requests.push(Object.fromEntries(url.searchParams));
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

  const evidence = await page.evaluate(() => [...document.querySelectorAll('#software-evidence-ledger [data-evidence]')].map(card => ({id: card.dataset.evidence, status: card.dataset.status, text: card.textContent})));
  check('G05B2-PROTOCOL-EVIDENCE-IDENTITY', 'A/B/C/D ledgers remain distinct and production CTP evidence stays uncollected', evidence.length === 4 && evidence.find(item => item.id === 'A')?.text.includes('simulation_model') && evidence.find(item => item.id === 'B')?.text.includes('real_component') && evidence.find(item => item.id === 'C')?.status === (publicStatic ? '公开版不开放' : '尚未执行') && evidence.find(item => item.id === 'D')?.status === '未采集', evidence);
  const initialProtocol = await page.evaluate(() => ({
    state: window.__gameTest.getSoftwareProtocolState(), field: window.__gameTest.getSoftwareField(),
    layoutStatus: document.querySelector('#software-layout-status').dataset.state,
    fields: [...document.querySelectorAll('#software-byte-fields [data-field-name]')].map(field => ({section: field.dataset.fieldSection, name: field.dataset.fieldName})),
    frameBytes: document.querySelector('#software-byte-total').textContent,
    layerBytes: [...document.querySelectorAll('[data-protocol-layer]')].map(layer => ({layer: layer.dataset.protocolLayer, bytes: layer.dataset.bytes}))
  }));
  check('G05B2-PROTOCOL-MEASURED-CARGO', 'nine fields and three cargo layers come from the measured 27-byte archive layout', initialProtocol.layoutStatus === 'ready' && initialProtocol.fields.length === 9 && initialProtocol.field?.section === 'Payload' && initialProtocol.field?.name === 'code' && initialProtocol.field?.hex === '11 00 00 00' && initialProtocol.field?.frame_offset === 23 && initialProtocol.field?.size === 4 && initialProtocol.frameBytes.includes('27 bytes') && JSON.stringify(initialProtocol.layerBytes.map(item => item.bytes)) === JSON.stringify(['4', '19', '4']) && initialProtocol.field.sourcePath === undefined, initialProtocol);

  await page.locator('#software-toggle-cargo').click();
  await page.waitForFunction(() => document.querySelector('#software-protocol-workbench').dataset.exploded === 'true');
  await page.waitForTimeout(320);
  await capture(page, 'auto-04-protocol-exploded');
  check('G05B2-PROTOCOL-EXPLODE', 'the player can spatially separate Proxy, CTP DataHeader and Payload without changing evidence', await page.evaluate(() => document.querySelector('#software-toggle-cargo').dataset.active === 'true' && document.querySelectorAll('[data-protocol-layer][data-active="true"]').length === 1));
  await page.locator('[data-protocol-layer="CtpDataHeader"]').click();
  await page.waitForFunction(() => window.__gameTest.getSoftwareField()?.name === 'serial');
  const serialField = await page.evaluate(() => ({field: window.__gameTest.getSoftwareField(), archivedSerial: window.__gameTest.getSoftwareExploration().archive.messages.down.application.serial, detail: document.querySelector('#software-field-detail').textContent}));
  check('G05B2-PROTOCOL-SERIAL', 'serial remains an eight-byte decimal string with its exact measured frame range', typeof serialField.archivedSerial === 'string' && serialField.archivedSerial === '1' && serialField.field.value === '1' && serialField.field.size === 8 && serialField.field.frame_offset === 4 && serialField.detail.includes('frame[4, 12)'), serialField);
  await page.locator('#software-byte-fields [data-field-section="CtpDataHeader"][data-field-name="type"]').click();
  const typeField = await page.evaluate(() => window.__gameTest.getSoftwareField());
  check('G05B2-PROTOCOL-FIELD-SELECT', 'selecting a field exposes its actual value, bytes, offset and source identity', typeField.value === '101' && typeField.hex === '65 00' && typeField.section_offset === 8 && typeField.frame_offset === 12 && typeField.sourceId === 'G05B1-S-MESSAGE-PROTOCOL-LAYOUT-001', typeField);

  const headerSourceId = 'G05B1-S-MESSAGE-PROTOCOL-LAYOUT-001';
  if (!publicStatic) {
    const staleRoute = /\/api\/sources\?.*knowledge_id=G05B1-K-MESSAGE-BUFFER-001/;
    const staleHandler = route => {
      report.expected_stale_fault_responses += 1;
      return route.fulfill({status: 409, contentType: 'application/json', body: JSON.stringify({error: 'stale_model', message: 'stale_model: browser fault injection; current model hash differs'})});
    };
    await page.route(staleRoute, staleHandler);
    await page.locator(`#software-field-detail [data-source-id="${headerSourceId}"]`).click();
    await page.waitForFunction(() => document.querySelector('.source-navigator-overlay')?.dataset.localEvidenceError === 'true');
    const staleState = await page.evaluate(() => ({title: document.querySelector('#source-navigator-title').textContent, text: document.querySelector('.source-navigator-overlay').textContent, publicStatic: document.querySelector('.source-navigator-overlay').dataset.publicStatic, status: document.querySelector('.source-navigator-status').dataset.state}));
    check('G05B2-SOURCE-STALE-SEPARATION', 'local stale_model is an explicit local evidence failure, never a silent public-static fallback', staleState.title.includes('本地证据失效') && staleState.text.includes('stale_model') && staleState.text.includes('不是公开静态说明') && staleState.publicStatic === 'false' && staleState.status === 'local_evidence_error' && !staleState.text.includes('公开静态说明 · 内部源码未发布'), {faultInjection: true, ...staleState});
    await page.unroute(staleRoute, staleHandler);
    await page.locator('#source-navigator-retry-local').click();
    await page.waitForFunction(() => document.querySelector('.source-navigator-viewer pre code')?.textContent.includes('CtpDataHeader'));
    const retryState = await page.evaluate(() => {
      const code = document.querySelector('.source-navigator-viewer pre code')?.textContent || '';
      return {
        overlay: document.querySelector('.source-navigator-overlay').dataset.localEvidenceError,
        statusState: document.querySelector('.source-navigator-status').dataset.state || null,
        sourceVerification: {
          expectedSymbolPresent: code.includes('CtpDataHeader'),
          renderedLineCount: code ? code.split(/\r?\n/).length : 0,
          rawSourceRecorded: false
        }
      };
    });
    check('G05B2-SOURCE-STALE-RETRY', 'retry reloads local evidence and clears the stale failure state without recording source text', retryState.overlay === 'false' && retryState.statusState !== 'local_evidence_error' && retryState.sourceVerification.expectedSymbolPresent && retryState.sourceVerification.renderedLineCount > 0 && report.source_content_requests.at(-1)?.source_id === headerSourceId, retryState);
    await page.locator('[aria-label="关闭源码导航"]').click();
  } else {
    await page.locator(`#software-field-detail [data-source-id="${headerSourceId}"]`).click();
    await page.waitForFunction(sourceId => document.querySelector('.source-navigator-overlay')?.dataset.publicStatic === 'true' && document.querySelector('.source-navigator-status').textContent.includes(sourceId), headerSourceId);
    const publicSource = await page.evaluate(() => ({text: document.querySelector('.source-navigator-overlay').textContent, status: document.querySelector('.source-navigator-status').textContent, sources: document.querySelectorAll('.source-navigator-sources [data-source-id]').length}));
    check('G05B2-SOURCE-PUBLIC-BOUNDARY', 'public field drill-down keeps the exact source identity but withholds paths and source text', publicSource.status.includes(headerSourceId) && publicSource.text.includes('公开静态说明') && publicSource.sources === 0 && !publicSource.text.includes('absolute_path:') && report.source_content_requests.length === 0, publicSource);
    await page.locator('[aria-label="关闭源码导航"]').click();
  }

  for (const sourceId of ['G05B1-S-CLIENT-SCANCODE-TABLE-001', 'G05B1-S-MESSAGE-CREATE-001', 'G05B1-S-MESSAGE-PROXY-SEND-001']) {
    await page.locator(`#software-source-chain [data-source-id="${sourceId}"]`).click();
    if (publicStatic) {
      await page.waitForFunction(id => document.querySelector('.source-navigator-overlay')?.dataset.publicStatic === 'true' && document.querySelector('.source-navigator-status').textContent.includes(id), sourceId);
    } else {
      await page.waitForFunction(() => document.querySelector('.source-navigator-viewer pre code')?.textContent.length > 20);
    }
    const sourceReached = publicStatic ? await page.locator('.source-navigator-status').textContent() : report.source_content_requests.at(-1)?.source_id;
    check(`G05B2-SOURCE-CHAIN-${sourceId}`, 'continuous source route opens the requested source_id rather than a generic catalog', sourceReached?.includes(sourceId), {sourceId, sourceReached});
    await page.locator('[aria-label="关闭源码导航"]').click();
  }

  await page.locator('[data-archive-phase="up"]').click();
  await page.waitForFunction(() => window.__gameTest.getSoftwareProtocolState().archivePhase === 'up');
  const upProtocol = await page.evaluate(() => ({field: window.__gameTest.getSoftwareField(), serial: window.__gameTest.getSoftwareExploration().archive.messages.up.application.serial, changed: [...document.querySelectorAll('.software-field-comparison [data-field-key]')].map(row => row.dataset.fieldKey)}));
  check('G05B2-PROTOCOL-DOWN-UP', 'down/up are separate cargo messages with different type, serial and Set 1 payload bytes', upProtocol.field.hex === '91 00 00 00' && upProtocol.field.value === '0x91 · Set 1 break' && upProtocol.serial === '2' && ['CtpDataHeader.serial', 'CtpDataHeader.type', 'Payload.code'].every(key => upProtocol.changed.includes(key)) && !upProtocol.changed.includes('ProxyProtolHeader.id'), upProtocol);
  await page.locator('[data-archive-phase="down"]').click();
  await page.locator('#software-run-model').click();
  await page.waitForFunction(() => window.__gameTest.getSoftwareProtocolState().modelExperiment?.evidenceClass === 'simulation_model');
  const modelOnly = await page.evaluate(() => ({state: window.__gameTest.getSoftwareProtocolState(), result: document.querySelector('#software-execution-result').dataset.state, text: document.querySelector('#software-execution-result').textContent, runWHidden: document.querySelector('#software-run-w').hidden, runWDisabled: document.querySelector('#software-run-w').disabled}));
  check('G05B2-PROTOCOL-MODEL-ONLY', 'model comparison is explicitly simulation_model and never creates C evidence', modelOnly.state.modelExperiment.executedRealComponent === false && modelOnly.result === 'model_only' && modelOnly.text.includes('未执行真实组件') && modelOnly.text.includes('不生成 C 类证据') && modelOnly.state.freshExperiment === null && (!publicStatic || (modelOnly.runWHidden && modelOnly.runWDisabled)), modelOnly);
  if (publicStatic) check('G05B2-PUBLIC-NO-REAL-W', 'public static model interaction never calls the local real-component endpoint', report.real_component_requests.length === 0, report.real_component_requests);

  let realResponse = null;
  if (!publicStatic) {
    await page.locator('#software-run-w').click();
    await page.waitForFunction(() => {const state = window.__gameTest.getSoftwareProtocolState(); return !state.runningW && (state.freshExperiment?.response || state.freshExperiment?.error);});
    realResponse = await page.evaluate(() => window.__gameTest.getSoftwareProtocolState().freshExperiment?.response || null);
    const realRequest = report.real_component_requests.at(-1);
    check('G05B2-REAL-W-REQUEST', 'the browser sends only request_id and the fixed W scenario to the loopback-only route', realRequest?.method === 'POST' && Object.keys(realRequest.body || {}).sort().join(',') === 'request_id,scenario' && realRequest.body.scenario === 'w_down_up_v1' && /^g05b2-[0-9a-f-]{36}$/.test(realRequest.body.request_id), realRequest);
    check('G05B2-REAL-W-EXECUTION', 'a fresh real harness process returns all checks, stable serial strings and declared non-execution boundaries', realResponse?.status === 'succeeded' && realResponse.result?.evidence_class === 'real_component' && realResponse.result?.checks?.passed === 38 && realResponse.result?.checks?.total === 38 && realResponse.process?.exit_code === 0 && realResponse.process?.arguments?.length === 0 && realResponse.process?.shell === false && typeof realResponse.result?.messages?.down?.application?.serial === 'string' && realResponse.result?.execution_boundaries?.input_module_executed === false && realResponse.result?.execution_boundaries?.network_send_executed === false && realResponse.result?.execution_boundaries?.current_rover_session === false, realResponse ? {requestId: realResponse.request_id, checks: realResponse.result?.checks, process: realResponse.process, boundaries: realResponse.result?.execution_boundaries} : await page.evaluate(() => window.__gameTest.getSoftwareProtocolState().freshExperiment));
    const comparison = await page.evaluate(() => ({state: document.querySelector('#software-execution-result').dataset.state, layoutChanged: document.querySelector('.fresh-archive-comparison')?.dataset.layoutChanged, rows: [...document.querySelectorAll('.fresh-field-row')].map(row => row.dataset.same), executable: document.querySelector('[data-capability="executable"]').dataset.status, experimental: document.querySelector('[data-capability="experimental"]').dataset.status, cStatus: document.querySelector('[data-evidence="C"]').dataset.status, dStatus: document.querySelector('[data-evidence="D"]').dataset.status}));
    check('G05B2-REAL-W-COMPARE-B', 'fresh C and archived B use the same measured layout and compare all nine fields without claiming D', comparison.state === 'succeeded' && comparison.layoutChanged === 'false' && comparison.rows.length === 9 && comparison.rows.every(value => value === 'true') && comparison.executable === 'executed_local' && comparison.experimental === 'real_component_comparison' && comparison.cStatus === '新执行已完成' && comparison.dStatus === '未采集', comparison);
    await page.locator('#software-execution-result').scrollIntoViewIfNeeded();
    await page.waitForTimeout(120);
    await capture(page, 'auto-05-real-w-comparison');

    const changedLayoutRoute = /\/api\/g05b-input\/execute$/;
    const changedLayoutHandler = route => {
      const requestBody = route.request().postDataJSON();
      const synthetic = JSON.parse(JSON.stringify(realResponse));
      synthetic.request_id = requestBody.request_id;
      synthetic.idempotent_replay = false;
      synthetic.result.layouts.CtpDataHeader.is_encrypted_offset = 17;
      return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(synthetic)});
    };
    await page.route(changedLayoutRoute, changedLayoutHandler);
    await page.locator('#software-run-w').click();
    await page.waitForFunction(previousId => {const state = window.__gameTest.getSoftwareProtocolState(); return !state.runningW && state.freshExperiment?.response?.request_id && state.freshExperiment.response.request_id !== previousId;}, realResponse.request_id);
    await page.unroute(changedLayoutRoute, changedLayoutHandler);
    const changedLayout = await page.evaluate(() => ({state: document.querySelector('#software-execution-result').dataset.state, text: document.querySelector('#software-execution-result').textContent, comparisonPresent: Boolean(document.querySelector('.fresh-archive-comparison')), experimental: document.querySelector('[data-capability="experimental"]').dataset.status}));
    check('G05B2-PROTOCOL-LAYOUT-CHANGE-REJECT', 'a self-consistent but different fresh layout is rejected for old-offset interpretation and is not shown as a valid C/B comparison', changedLayout.state === 'rejected' && changedLayout.text.includes('C 与 B 的实测布局不同') && changedLayout.text.includes('拒绝按旧字段偏移') && !changedLayout.comparisonPresent && changedLayout.experimental !== 'real_component_comparison', {faultInjection: 'synthetic_fresh_layout_not_real_component_evidence', ...changedLayout});
  } else {
    await page.locator('#software-execution-result').scrollIntoViewIfNeeded();
    await page.waitForTimeout(120);
    await capture(page, 'auto-05-public-model-comparison');
  }

  const identityBefore = await page.evaluate(() => ({short: document.querySelector('#software-operation-id').textContent, full: document.querySelector('#software-operation-id').title}));
  await page.locator('#software-toggle-ids').click();
  const identityAfter = await page.evaluate(() => ({shown: document.querySelector('#software-operation-id').textContent, active: document.querySelector('#software-toggle-ids').dataset.active}));
  check('G05B2-PROTOCOL-SHORT-IDS', 'long identities are short by default and fully available on demand', identityBefore.short.length < identityBefore.full.length && identityBefore.short.includes('…') && identityAfter.shown === identityBefore.full && identityAfter.active === 'true', {before: identityBefore, after: identityAfter});
  await page.locator('#software-toggle-ids').click();

  await page.setViewportSize({width: 700, height: 640});
  await page.locator('#software-protocol-workbench').scrollIntoViewIfNeeded();
  await page.waitForTimeout(160);
  const smallProtocol = await page.evaluate(() => ({width: innerWidth, documentWidth: document.documentElement.scrollWidth, workbenchColumns: getComputedStyle(document.querySelector('.protocol-workbench-grid')).gridTemplateColumns, sourceChain: getComputedStyle(document.querySelector('.software-source-chain')).display, cargoVisible: document.querySelector('#software-protocol-cargo').getBoundingClientRect().width > 0}));
  check('G05B2-PROTOCOL-SMALL-WINDOW', 'small windows stack the workbench and source route without global horizontal overflow', smallProtocol.width === 700 && smallProtocol.documentWidth <= 700 && !smallProtocol.workbenchColumns.includes(' ') && smallProtocol.sourceChain === 'grid' && smallProtocol.cargoVisible, smallProtocol);
  await capture(page, 'auto-06-protocol-small');
  await page.locator('#software-field-detail').scrollIntoViewIfNeeded();
  await page.waitForTimeout(120);
  await capture(page, 'auto-06b-protocol-fields-small');
  await page.setViewportSize({width: 1440, height: 900});
  await page.locator('[data-software-view="explore"]').click();
  await page.waitForFunction(count => window.__gameTest.getSoftwareSpatialState().active && window.__gameTest.getSoftwareSpatialState().renderCount > count, stopped.renderCount);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.isSoftwareWorldOpen());
  await page.waitForFunction(frame => window.__gameTest.getState().rover.client.presented_frame_id === frame, obscured.drawn);
  check('G05B2-SPACE-RETURN', 'Escape returns to the same live Rover world and resumes visible presentation', await page.evaluate(() => window.__gameTest.getState().rover.session.state === 'ready'));

  await page.locator('#rover-display').click();
  await page.evaluate(() => {
    const existing = new Set(window.__gameTest.getState().rover.operations.map(operation => operation.operation_id));
    const distance3 = (a, b) => Math.hypot(...a.map((value, index) => value - b[index]));
    const data = {samples: [], entered: false, followClicked: false, settledFrames: 0, done: false, entry: null, followAt: null};
    window.__g05b2Migration = data;
    let targetOperationId = null;
    let observer = null;
    let frameId = 0;
    function acquireOperation() {
      if (targetOperationId) return;
      const operation = window.__gameTest.getState().rover.operations.find(item => !existing.has(item.operation_id) && item.kind === 'rover_input' && item.action?.code === 'KeyW' && item.action?.phase === 'down');
      if (operation) targetOperationId = operation.operation_id;
    }
    function enterWhileQueued() {
      acquireOperation();
      if (!targetOperationId || data.entered) return;
      const direct = document.querySelector('#rover-enter-operation');
      if (!direct || direct.hidden || direct.dataset.operationId !== targetOperationId) return;
      data.entered = true;
      data.entry = {at: performance.now(), operationId: targetOperationId, visible: direct.getBoundingClientRect().width > 0};
      direct.click();
      const follow = document.querySelector('#software-scene-follow');
      if (follow && !follow.disabled) {
        follow.click();
        data.followClicked = true;
        data.followAt = performance.now();
      }
    }
    function sample() {
      if (data.done) return;
      acquireOperation();
      if (targetOperationId) {
        const rover = window.__gameTest.getState().rover;
        const queueItem = rover.queues.input.find(item => item.operation_id === targetOperationId) || null;
        const enqueued = rover.events.find(event => event.operation_id === targetOperationId && event.type === 'input_message_enqueued') || null;
        const open = window.__gameTest.isSoftwareWorldOpen();
        const exploration = open ? window.__gameTest.getSoftwareExploration() : null;
        const matching = exploration?.operation?.operation_id === targetOperationId;
        const spatial = matching ? window.__gameTest.getSoftwareSpatialState() : null;
        const message = matching ? exploration.space.message : null;
        const item = {
          at: performance.now(), operationId: targetOperationId, worldTick: window.__gameTest.getState().tick,
          messageId: matching ? exploration.messageId : queueItem?.message_id || enqueued?.message_id || null,
          inSoftwareWorld: matching, queueRemainingTicks: message?.queueRemainingTicks ?? queueItem?.remaining_ticks ?? null,
          observationMode: message?.observationMode || null, locationBasis: message?.locationBasis || null,
          currentEntityId: message?.currentEntityId || null, currentEventId: message?.currentEventId || null,
          currentTick: message?.currentTick ?? null, modelPosition: spatial?.modelPosition || null,
          targetPosition: spatial?.targetPosition || null, messagePosition: spatial?.messagePosition || null,
          following: spatial?.following === true, followUsesVisualCargo: spatial?.followUsesVisualCargo === true,
          cameraTarget: spatial?.cameraTarget || null, renderCount: spatial?.renderCount ?? null
        };
        data.samples.push(item);
        if (item.inSoftwareWorld && item.observationMode === 'retained_event_history' && item.messagePosition && distance3(item.messagePosition, [3, 1.4, 2]) < 0.025) data.settledFrames += 1;
        else data.settledFrames = 0;
      }
      frameId = requestAnimationFrame(sample);
    }
    data.stop = () => {data.done = true; cancelAnimationFrame(frameId); observer?.disconnect(); return {samples: data.samples, entered: data.entered, followClicked: data.followClicked, entry: data.entry, followAt: data.followAt, modelPolicy: window.__gameTest.getState().rover.model_policy};};
    observer = new MutationObserver(enterWhileQueued);
    observer.observe(document.querySelector('#rover-panel'), {attributes: true, subtree: true, attributeFilter: ['hidden', 'data-operation-id']});
    sample();
  });
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__g05b2Migration?.entered === true, null, {timeout: 5000});
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => window.__g05b2Migration?.settledFrames >= 8, null, {timeout: 10000});
  const migration = await page.evaluate(() => window.__g05b2Migration.stop());
  const inWorld = migration.samples.filter(item => item.inSoftwareWorld && item.messageId);
  const queueSamples = inWorld.filter(item => item.observationMode === 'live_queue_observation');
  const guestSamples = inWorld.filter(item => item.observationMode === 'retained_event_history' && item.currentEntityId === 'guest-input');
  const intermediateSamples = guestSamples.filter(item => item.messagePosition && distance(item.messagePosition, [-2, 1.55, 2]) > 0.12 && distance(item.messagePosition, [3, 1.4, 2]) > 0.12);
  const finalMigration = inWorld.at(-1);
  const messageIds = [...new Set(inWorld.map(item => item.messageId))];
  check('G05B2-SPACE-QUEUE-LIVE', 'the sampler enters while the exact message is still a live queue member', migration.entered && migration.entry?.visible && queueSamples.length > 0 && queueSamples.every(item => item.currentEntityId === 'input-message' && item.locationBasis === 'current_input_queue_membership' && distance(item.targetPosition, [-2, 1.55, 2]) < 0.001), {entry: migration.entry, queueSamples: queueSamples.slice(0, 6)});
  check('G05B2-SPACE-CARGO-MIGRATION', 'the actual Three.js cargo visits intermediate coordinates before reaching Guest under retained event history', messageIds.length === 1 && guestSamples.length > 0 && intermediateSamples.length > 0 && finalMigration?.locationBasis === 'guest_application_changed_event' && distance(finalMigration.messagePosition, [3, 1.4, 2]) < 0.025 && finalMigration.currentEntityId === 'guest-input', {messageIds, sampleCount: migration.samples.length, firstIntermediate: intermediateSamples[0], lastIntermediate: intermediateSamples.at(-1), final: finalMigration});
  const visualFollow = intermediateSamples.find(item => item.following && item.followUsesVisualCargo && item.cameraTarget && distance(item.cameraTarget, item.messagePosition) < distance(item.cameraTarget, item.targetPosition));
  check('G05B2-SPACE-VISUAL-FOLLOW', 'during migration the camera follows the interpolated visual cargo rather than jumping to the new model destination', migration.followClicked && Boolean(visualFollow), {followClicked: migration.followClicked, followAt: migration.followAt, evidence: visualFollow || intermediateSamples[0]});
  check('G05B2-SPACE-UNCHANGED-TIMING', 'dynamic evidence uses the unchanged 50ms Worker and two-tick input service policy', migration.modelPolicy.tick_ms === 50 && migration.modelPolicy.input_service_ticks === 2 && queueSamples[0] && guestSamples[0] && guestSamples[0].currentTick - queueSamples[0].currentTick <= 2, {modelPolicy: migration.modelPolicy, queueTick: queueSamples[0]?.currentTick, guestTick: guestSamples[0]?.currentTick, queueRemainingTicks: queueSamples.map(item => item.queueRemainingTicks)});
  const nearLabels = await page.evaluate(() => window.__gameTest.getSoftwareSpatialState());
  const nearCollisions = labelCollisions(nearLabels);
  check('G05B2-SPACE-LABEL-LAYOUT', 'near-follow labels use collision-free screen rectangles and preserve selected message feedback', nearCollisions.length === 0 && nearLabels.selectedEntityId === 'input-message' && nearLabels.following && nearLabels.labelLayout.some(item => item.entityId === 'input-message' && item.visible), {collisions: nearCollisions, labels: nearLabels.labelLayout});
  await capture(page, 'auto-07-cargo-near-follow');

  const standardHeight = await page.locator('#software-scene-viewport').evaluate(node => node.getBoundingClientRect().height);
  await page.locator('#software-toggle-inspector').click();
  await page.locator('#software-toggle-scene').click();
  await page.waitForTimeout(160);
  const expandedScene = await page.evaluate(() => ({inspectorCollapsed: document.querySelector('#software-world').dataset.inspectorCollapsed, inspectorDisplay: getComputedStyle(document.querySelector('.software-inspector')).display, large: document.querySelector('#software-world').dataset.sceneLarge, height: document.querySelector('#software-scene-viewport').getBoundingClientRect().height}));
  check('G05B2-SPACE-INSPECTOR-RESIZE', 'the player can collapse the inspector and enlarge the actual Three.js viewport', expandedScene.inspectorCollapsed === 'true' && expandedScene.inspectorDisplay === 'none' && expandedScene.large === 'true' && expandedScene.height > standardHeight, {standardHeight, ...expandedScene});
  await capture(page, 'auto-08-large-scene');
  await page.locator('#software-toggle-scene').click();
  await page.locator('#software-toggle-inspector').click();
  await page.setViewportSize({width: 700, height: 640});
  await page.locator('.software-scene-shell').scrollIntoViewIfNeeded();
  await page.waitForTimeout(180);
  const smallScene = await page.evaluate(() => ({width: innerWidth, documentWidth: document.documentElement.scrollWidth, canvas: document.querySelector('#software-space-canvas').getBoundingClientRect().toJSON(), controls: [...document.querySelectorAll('.software-scene-controls button')].map(button => button.getBoundingClientRect().toJSON()), spatial: window.__gameTest.getSoftwareSpatialState()}));
  const smallCollisions = labelCollisions(smallScene.spatial);
  check('G05B2-SPACE-SMALL-WINDOW', 'small spatial view keeps the canvas and wrapped controls usable without global overflow or label collisions', smallScene.documentWidth <= 700 && smallScene.canvas.width > 300 && smallScene.controls.every(rect => rect.width > 0 && rect.left >= 0 && rect.right <= 700) && smallCollisions.length === 0, {width: smallScene.width, documentWidth: smallScene.documentWidth, canvas: smallScene.canvas, collisions: smallCollisions, labels: smallScene.spatial.labelLayout});
  await capture(page, 'auto-09-space-small');
  await page.setViewportSize({width: 1440, height: 900});
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.isSoftwareWorldOpen());
  check('G05B2-SPACE-SECOND-RETURN', 'the dynamic migration path also returns to the same running Rover world', await page.evaluate(() => window.__gameTest.getState().rover.session.state === 'ready' && !window.__gameTest.isRoverDriving()));
  if (publicStatic) check('G05B2-SPACE-NO-INTERNAL-API', 'public static spatial and protocol paths never request an internal API', report.internal_api_requests.length === 0, report.internal_api_requests);
  check('G05B2-SPACE-CONSOLE', 'complete path has no unexpected browser errors; the injected stale 409 is accounted separately', report.console_errors.length === 0 && (publicStatic || report.expected_fault_console_errors.length === 1), {unexpected: report.console_errors, expectedFault: report.expected_fault_console_errors});
} catch (error) {
  report.scenario_error = String(error.stack || error);
  console.error(error);
} finally {
  try {
    await context?.close();
    if (video) {
      const relative = `runtime/g05b2-space/space-browser${suffix}.webm`;
      await video.saveAs(resolve(root, relative));
      report.video = relative;
    }
  } catch (error) {
    report.video_error = String(error.stack || error);
    report.scenario_error = [report.scenario_error, report.video_error].filter(Boolean).join('\n');
  } finally {
    report.result = report.checks.length > 0 && report.checks.every(item => item.passed) && !report.scenario_error ? 'passed' : 'failed';
    report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
    const reportName = publicStatic ? 'space_browser_public.json' : 'space_browser.json';
    writeFileSync(resolve(output, reportName), JSON.stringify(report, null, 2) + '\n');
    await browser.close();
    localServer?.kill();
  }
}
if (report.result !== 'passed') process.exitCode = 1;
