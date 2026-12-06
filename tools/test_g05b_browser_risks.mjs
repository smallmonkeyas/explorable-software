import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b');
mkdirSync(output, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const sourcePaths = ['game/main.js', 'game/rover_ui.js', 'game/world_worker.js', 'game/rover_model.js', 'game/aurora_model.js', 'game/guest_tool_model.js', 'tools/test_g05_world.mjs', 'tools/test_g05b_browser_risks.mjs'];
const sourceFiles = sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')}));
const baselineModel = execFileSync('git', ['show', 'HEAD:game/rover_model.js'], {cwd: root});
const report = {
  schema_version: 'ctp_world.g05b-browser-risks.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  requested_baseline_head: 'e75e0b17586ae6c391df00d09941ffb17f308443',
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  source_files: sourceFiles,
  rover_model_changed_from_head: createHash('sha256').update(baselineModel).digest('hex') !== sourceFiles.find(file => file.path === 'game/rover_model.js').sha256,
  url: process.env.GAME_URL || 'http://127.0.0.1:8765',
  checks: [], scenario_errors: [], console_errors: [],
  visibility_scope: 'DOM hidden, layout bounds and viewport intersection only; not human sight or production CTP scanout',
  human_playtest: 'not_performed_automation_cannot_judge_fun'
};
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const context = await browser.newContext({viewport: {width: 1440, height: 900}});
await context.addInitScript(() => {
  let simulatedHidden = false;
  Object.defineProperty(document, 'hidden', {configurable: true, get: () => simulatedHidden});
  Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => simulatedHidden ? 'hidden' : 'visible'});
  window.__g05bSetDocumentHidden = value => {
    simulatedHidden = Boolean(value);
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const sent = [];
  const received = [];
  const heldPresented = [];
  let blockPresented = false;
  let latestWorker = null;
  const NativeWorker = window.Worker;
  window.__g05bWorker = {
    sent, received, heldPresented,
    setBlockPresented(value) {blockPresented = Boolean(value);},
    releasePresented() {
      const pending = heldPresented.splice(0);
      blockPresented = false;
      for (const message of pending) NativeWorker.prototype.postMessage.call(latestWorker, message);
      return pending.map(message => message.frame_id);
    }
  };
  window.Worker = class extends NativeWorker {
    constructor(...args) {
      super(...args);
      latestWorker = this;
      this.addEventListener('message', event => {
        const message = event.data;
        if (message?.type === 'rover_action') received.push({...message});
      });
    }
    postMessage(message, ...args) {
      if (message?.type === 'rover_presented' && blockPresented) {
        heldPresented.push({...message});
        return;
      }
      sent.push(message?.type === 'rover_input' ? {...message, action: {...message.action}} : {...message});
      super.postMessage(message, ...args);
    }
  };
  window.__g05bDiscoveryNotices = [];
  const collectNotice = () => {
    const notice = document.querySelector('#notice');
    if (notice?.dataset.kind === 'discovery' && notice.textContent && !window.__g05bDiscoveryNotices.includes(notice.textContent)) {
      window.__g05bDiscoveryNotices.push(notice.textContent);
    }
  };
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(collectNotice).observe(document, {subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-kind']});
  });
});

function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}${details === undefined ? '' : ` ${JSON.stringify(details)}`}`);
}
async function scenario(name, run) {
  if (process.env.G05B_SCENARIO && process.env.G05B_SCENARIO !== name) return;
  try {await run();} catch (error) {
    report.scenario_errors.push({name, error: String(error.stack || error)});
    console.error(`SCENARIO ${name}: ${error.stack || error}`);
  }
}
async function wait(page, predicate, argument = null, timeout = 15000) {await page.waitForFunction(predicate, argument, {timeout});}
const state = page => page.evaluate(() => window.__gameTest.getState());
const metrics = page => page.evaluate(() => window.__gameTest.getMetrics());
const settle = (page, ms = 350) => page.waitForTimeout(ms);
const held = new Set();
async function driveKey(page, code, wanted) {
  if (wanted && !held.has(code)) {held.add(code); await page.keyboard.down(code);}
  if (!wanted && held.has(code)) {held.delete(code); await page.keyboard.up(code);}
}
async function stopDriving(page) {
  for (const code of [...held]) await driveKey(page, code, false);
  await wait(page, () => Object.values(window.__gameTest.getState().rover.guest.held_controls).every(value => value === false));
}
async function driveTo(page, x, y) {
  const deadline = Date.now() + 20000;
  let distance = Infinity;
  while (Date.now() < deadline) {
    const rover = await page.evaluate(() => window.__gameTest.getState().rover.guest.rover);
    const dx = x - rover.x; const dy = y - rover.y;
    distance = Math.hypot(dx, dy);
    if (distance <= 0.85) break;
    const desired = Math.atan2(dy, dx);
    const delta = Math.atan2(Math.sin(desired - rover.heading), Math.cos(desired - rover.heading));
    await driveKey(page, 'KeyA', delta < -0.09);
    await driveKey(page, 'KeyD', delta > 0.09);
    await driveKey(page, 'KeyW', Math.abs(delta) < 1.0);
    await page.waitForTimeout(80);
  }
  await stopDriving(page);
  if (distance > 0.85) throw new Error(`driveTo ${x},${y} failed: ${distance}`);
}

const page = await context.newPage();
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);});

await scenario('real game visibility, input and presented findings', async () => {
  await page.goto(report.url, {waitUntil: 'domcontentloaded'});
  await wait(page, () => window.__gameReady === true);
  await page.locator('#rover-connect').click();
  await wait(page, () => {const rover = window.__gameTest.getState().rover; return rover.session.state === 'ready' && rover.client.presented_frame_id;});
  await page.locator('#rover-display').click();

  async function visibilityCase(id, hide, restore) {
    if (!(await state(page)).paused) {
      await page.locator('#pause').click();
      await wait(page, () => window.__gameTest.getState().paused === true);
    }
    await page.locator('#rover-display').click();
    const before = await state(page);
    const beforeFrame = before.rover.client.frame_id;
    const beforeAcks = before.rover.metrics.presented_frames;
    const beforePresented = before.rover.client.presented_frame_id;
    await page.keyboard.down('KeyW');
    await wait(page, () => window.__gameTest.getState().rover.queues.input.some(input => input.action.code === 'KeyW' && input.action.phase === 'down'));
    await hide();
    await settle(page, 120);
    const hiddenAckBaseline = await page.evaluate(() => window.__g05bWorker.sent.filter(message => message.type === 'rover_presented').length);
    await page.evaluate(() => document.querySelector('#pause').click());
    await wait(page, frame => window.__gameTest.getState().rover.client.frame_id !== frame && document.querySelector('#rover-panel').dataset.clientFrameId === window.__gameTest.getState().rover.client.frame_id, beforeFrame);
    await settle(page);
    const hidden = await state(page);
    const drawnFrame = await page.locator('#rover-panel').getAttribute('data-client-frame-id');
    const hiddenAcks = await page.evaluate(() => window.__g05bWorker.sent.filter(message => message.type === 'rover_presented').length);
    check(`${id}-DRAW`, 'delivered Frame continues to actual canvas draw while not visibly presentable', drawnFrame && drawnFrame !== beforeFrame, {beforeFrame, drawnFrame});
    // A new delivery clears the model's previous presented_frame_id; the hidden frame must remain unacknowledged.
    check(`${id}-ACK`, 'visible presentation acknowledgement pauses while hidden', hidden.rover.metrics.presented_frames === beforeAcks && hidden.rover.client.presented_frame_id !== drawnFrame && hiddenAcks === hiddenAckBaseline, {beforeAcks, afterAcks: hidden.rover.metrics.presented_frames, beforePresented, afterPresented: hidden.rover.client.presented_frame_id, hiddenAckBaseline, hiddenAcks});
    const deliveredBeforeRestore = hidden.rover.metrics.delivered_frames;
    await restore();
    await wait(page, frame => window.__gameTest.getState().rover.client.presented_frame_id === frame, drawnFrame);
    const restored = await state(page);
    check(`${id}-RESUME`, 'return to visible business acks the same already drawn Frame without new delivery', restored.rover.client.frame_id === drawnFrame && restored.rover.metrics.delivered_frames === deliveredBeforeRestore, {drawnFrame, deliveredBeforeRestore, deliveredAfterRestore: restored.rover.metrics.delivered_frames});
    await page.keyboard.up('KeyW');
    await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyW === false);
  }

  await visibilityCase('G05B-VIS-TECH', async () => {
    await page.evaluate(() => window.__gameTest.setWorldMode('technical_lab'));
    await wait(page, () => window.__gameTest.getState().mode === 'technical_lab');
  }, async () => {
    await page.evaluate(() => window.__gameTest.setWorldMode('business'));
    await wait(page, () => window.__gameTest.getState().mode === 'business');
  });
  await visibilityCase('G05B-VIS-PANEL', async () => {
    await page.evaluate(() => window.__gameTest.setBusinessExperience('g04'));
    await wait(page, () => document.querySelector('#rover-panel').hidden);
  }, async () => {
    await page.evaluate(() => window.__gameTest.setBusinessExperience('rover'));
    await wait(page, () => !document.querySelector('#rover-panel').hidden);
  });
  await visibilityCase('G05B-VIS-DOC', async () => {
    await page.evaluate(() => window.__g05bSetDocumentHidden(true));
  }, async () => {
    await page.evaluate(() => window.__g05bSetDocumentHidden(false));
  });

  const beforeRepeat = (await state(page)).rover.operations.filter(operation => operation.action?.code === 'KeyW' && operation.action?.phase === 'down').length;
  await page.keyboard.down('KeyW');
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyW === true);
  await page.keyboard.down('KeyW');
  await settle(page, 120);
  const afterRepeat = (await state(page)).rover.operations.filter(operation => operation.action?.code === 'KeyW' && operation.action?.phase === 'down').length;
  check('G05B-INPUT-REPEAT', 'repeat keydown remains one accepted Guest gesture', afterRepeat === beforeRepeat + 1, {beforeRepeat, afterRepeat});
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyW === false);
  await page.keyboard.up('KeyW');
  check('G05B-INPUT-BLUR', 'blur releases the held Guest control', true);

  const pointerButton = page.locator('[data-drive-key="KeyD"]');
  await pointerButton.hover();
  await page.mouse.down();
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyD === true);
  await page.mouse.up();
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyD === false);
  await pointerButton.dispatchEvent('lostpointercapture', {pointerId: 1});
  const pointer = await page.evaluate(() => {
    const sent = window.__g05bWorker.sent.filter(message => message.type === 'rover_input' && message.action.code === 'KeyD');
    const lastDown = sent.findLast(message => message.action.phase === 'down');
    return {down: lastDown, upCount: sent.filter(message => message.action.phase === 'up' && message.action.gesture_id === lastDown?.action.gesture_id).length};
  });
  check('G05B-INPUT-POINTER', 'pointerup and lostpointercapture do not duplicate release', Boolean(pointer.down?.operation_id) && pointer.upCount === 1, pointer);
  const inputProtocol = await page.evaluate(() => {
    const sent = window.__g05bWorker.sent.filter(message => message.type === 'rover_input');
    const replies = window.__g05bWorker.received.filter(message => message.action === 'input');
    return {
      identities: sent.every(message => typeof message.operation_id === 'string' && message.operation_id.length > 8),
      correlated: sent.every(message => replies.some(reply => reply.operation_id === message.operation_id && reply.input_action?.code === message.action.code && reply.input_action?.phase === message.action.phase && reply.input_action?.gesture_id === message.action.gesture_id))
    };
  });
  check('G05B-INPUT-CORRELATION', 'main returns identities and Worker echoes input_action for exact correlation', inputProtocol.identities && inputProtocol.correlated, inputProtocol);

  await page.locator('#rover-display').click();
  await driveTo(page, 13, 18);
  await page.evaluate(() => window.__g05bWorker.setBlockPresented(true));
  const noticeCountBefore = await page.evaluate(() => window.__g05bDiscoveryNotices.length);
  await page.keyboard.down('Space');
  await wait(page, () => {const client = window.__gameTest.getState().rover.client; return client.findings.includes('moss_hollow') && !client.presented_findings.includes('moss_hollow');});
  await settle(page);
  const deliveredOnly = await page.evaluate(() => ({
    fieldFound: document.querySelector('#field-moss_hollow').dataset.found === 'true',
    journal: document.querySelector('#rover-journal').textContent,
    sampleCount: document.querySelector('#rover-sample-count').textContent,
    rack: window.__gameTest.getRoverProjection().sample_findings.includes('moss_hollow'),
    notices: window.__g05bDiscoveryNotices.length,
    frameId: window.__gameTest.getState().rover.client.frame_id
  }));
  check('G05B-FINDING-GATE', 'delivered-only finding does not notify, enter notes or reach sample rack', !deliveredOnly.fieldFound && !deliveredOnly.rack && deliveredOnly.notices === noticeCountBefore && deliveredOnly.journal.includes('等待'), deliveredOnly);
  await page.keyboard.up('Space');
  await wait(page, frame => window.__gameTest.getState().rover.client.frame_id !== frame && !window.__gameTest.getState().rover.guest.held_controls.Space, deliveredOnly.frameId);
  await settle(page);
  await page.evaluate(() => window.__g05bWorker.releasePresented());
  await wait(page, () => window.__gameTest.getState().rover.client.presented_findings.includes('moss_hollow'));
  await settle(page, 120);
  const presented = await page.evaluate(() => ({
    fieldFound: document.querySelector('#field-moss_hollow').dataset.found === 'true',
    fieldText: document.querySelector('#field-moss_hollow strong').textContent,
    rack: window.__gameTest.getRoverProjection().sample_findings.includes('moss_hollow'),
    notices: window.__g05bDiscoveryNotices.length,
    goal: window.__gameTest.getState().rover.goal.operation_id
  }));
  check('G05B-FINDING-PRESENTED', 'presented_findings releases notice, notes, map and physical sample rack', presented.fieldFound && presented.rack && presented.notices > noticeCountBefore && presented.fieldText.includes('已呈现') && presented.fieldText.includes('入架'), presented);

  await page.locator('#rover-display').click();
  await page.keyboard.down('KeyA');
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyA === true);
  const liveOperation = await page.evaluate(() => window.__gameTest.getState().rover.operations.filter(operation => operation.action?.code === 'KeyA' && operation.action?.phase === 'down').at(-1)?.operation_id);
  await settle(page, 120);
  check('G05B-TRACE-LIVE', 'live trace follows a new accepted operation after the first goal', await page.evaluate(() => window.__gameTest.getSelectedRoverOperation()) === liveOperation, {liveOperation, selected: await page.evaluate(() => window.__gameTest.getSelectedRoverOperation())});
  await page.keyboard.up('KeyA');
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyA === false);
  await page.locator('#rover-trace').evaluate(element => {element.open = true;});
  await page.locator(`#rover-operation-tabs [data-operation-id="${presented.goal}"]`).click();
  await page.keyboard.down('KeyD');
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyD === true);
  const pinnedNewOperation = await page.evaluate(() => window.__gameTest.getState().rover.operations.filter(operation => operation.action?.code === 'KeyD' && operation.action?.phase === 'down').at(-1)?.operation_id);
  check('G05B-TRACE-PINNED', 'pinned history operation is not stolen by new live operations', await page.evaluate(() => window.__gameTest.getSelectedRoverOperation()) === presented.goal, {goal: presented.goal, newOperation: pinnedNewOperation});
  const follow = page.locator('#rover-follow-live');
  check('G05B-TRACE-CONTROL', 'trace exposes explicit live/pinned state and a follow-live control', await follow.count() === 1 && await page.locator('#rover-panel').getAttribute('data-trace-mode') === 'pinned');
  if (await follow.count()) {
    await follow.click();
    check('G05B-TRACE-RESUME', 'follow-live resumes the newest accepted operation', await page.evaluate(() => window.__gameTest.getSelectedRoverOperation()) === pinnedNewOperation, {pinnedNewOperation, selected: await page.evaluate(() => window.__gameTest.getSelectedRoverOperation())});
  }
  await page.keyboard.up('KeyD');
  await wait(page, () => window.__gameTest.getState().rover.guest.held_controls.KeyD === false);
});

await scenario('isolated Rover UI contracts', async () => {
  const contract = await context.newPage();
  const contractUrl = `${report.url}/__g05b_ui_contract`;
  await contract.route(contractUrl, route => route.fulfill({contentType: 'text/html', body: '<!doctype html><html><head><link rel="stylesheet" href="/game/styles.css"></head><body><div id="app"><div class="hud"></div></div></body></html>'}));
  for (const modulePath of ['rover_ui.js', 'rover_model.js']) {
    await contract.route(`**/game/${modulePath}`, route => route.fulfill({contentType: 'text/javascript', body: readFileSync(resolve(root, 'game', modulePath), 'utf8')}));
  }
  await contract.goto(contractUrl, {waitUntil: 'domcontentloaded'});
  await contract.evaluate(async () => {
    const {createRoverUi} = await import('/game/rover_ui.js');
    const inputs = [];
    const notices = [];
    const presented = [];
    const sourceRequests = [];
    let sequence = 0;
    const rover = {session: {state: 'ready', session_id: 'contract-session'}, client: {findings: [], presented_findings: []}, operations: [], events: [], goal: {achieved: true, operation_id: 'goal-operation'}};
    const state = {mode: 'business', rover};
    const ui = createRoverUi({
      onInput(action) {const operationId = `contract-input-${++sequence}`; inputs.push({operationId, action: {...action}}); return operationId;},
      onNotice(text) {notices.push(text);}, onFramePresented(frame) {presented.push(frame.frame_id);},
      onConnect() {}, onDisconnect() {}, onOpenSource(id) {sourceRequests.push(id);}, onShowTechnical() {}
    });
    ui.update(state, true);
    ui.canvas.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, pointerId: 9}));
    window.__contract = {ui, state, rover, inputs, notices, presented, sourceRequests,
      accept(index, accepted = true, retryable = !accepted) {const input = inputs[index]; ui.onAction({accepted, action: 'input', operation_id: input.operationId, input_action: input.action, reason: accepted ? null : 'retryable', retryable});},
      key(code, phase, repeat = false) {document.dispatchEvent(new KeyboardEvent(`key${phase}`, {code, bubbles: true, repeat}));},
      async draw(frameId) {const source = document.createElement('canvas'); source.width = 640; source.height = 360; const bitmap = await createImageBitmap(source); return ui.presentFrame({frame_id: frameId, bitmap, created_tick: 1, revision: 1, metadata: {}});}
    };
  });
  await contract.evaluate(() => {window.__contract.key('KeyW', 'down'); window.__contract.accept(0); window.__contract.key('KeyW', 'up'); window.__contract.key('KeyW', 'down');});
  const pending = await contract.evaluate(() => ({inputs: window.__contract.inputs.map(input => ({operationId: input.operationId, action: input.action})), selected: window.__contract.ui.getSelectedOperation()}));
  check('G05B-GESTURE-PENDING', 'new down cannot replace a gesture whose up is not Worker-accepted', pending.inputs.length === 2 && pending.inputs[1].action.phase === 'up', pending);
  await contract.evaluate(() => {window.__contract.accept(1); window.__contract.key('KeyW', 'down');});
  const renewed = await contract.evaluate(() => window.__contract.inputs.map(input => ({operationId: input.operationId, action: input.action})));
  check('G05B-GESTURE-RENEW', 'accepted up releases identity and permits a fresh later gesture', pending.inputs.length === 2 && renewed.length === 3 && renewed[2].action.phase === 'down' && renewed[2].action.gesture_id !== renewed[0].action.gesture_id, renewed);
  await contract.evaluate(() => {window.__contract.accept(2); window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('blur'));});
  const blurred = await contract.evaluate(() => window.__contract.inputs.map(input => input.action));
  check('G05B-GESTURE-BLUR', 'blur clears desired input and sends only one pending release', blurred.length === 4 && blurred[3].phase === 'up', blurred);

  await contract.evaluate(() => {
    const c = window.__contract;
    c.accept(3); c.key('KeyW', 'down'); c.accept(4); c.key('KeyW', 'up');
    c.rover.input_gestures = {KeyW: c.inputs[4].action.gesture_id};
    c.rover.queues = {input: []};
    c.rover.model_policy = {input_queue_capacity: 64, operation_capacity: 96};
    c.rover.operations = Array.from({length: 96}, (_, index) => ({operation_id: `capacity-${index}`, kind: 'rover_input', action: {code: 'KeyA', phase: 'down'}, status: 'completed'}));
    c.accept(5, false, true);
    c.ui.update(c.state, true);
  });
  const capacityBlocked = await contract.evaluate(() => ({inputCount: window.__contract.inputs.length, actions: window.__contract.inputs.map(input => input.action)}));
  check('G05B-GESTURE-OP-CAPACITY', 'operation-full rejection keeps the release pending without exceeding capacity', capacityBlocked.inputCount === 6, capacityBlocked);
  await contract.evaluate(() => {
    const c = window.__contract;
    if (c.inputs.length > 6) c.accept(c.inputs.length - 1, false, true);
    c.rover.operations = c.rover.operations.slice(1);
    c.ui.update(c.state, true);
  });
  const capacityReleased = await contract.evaluate(() => ({inputCount: window.__contract.inputs.length, actions: window.__contract.inputs.map(input => input.action)}));
  check('G05B-GESTURE-OP-RETRY', 'capacity recovery retries the same gesture without replacing it', capacityReleased.inputCount === capacityBlocked.inputCount + 1 && capacityReleased.actions.at(-1).phase === 'up' && capacityReleased.actions.at(-1).gesture_id === capacityReleased.actions[4].gesture_id, capacityReleased);

  await contract.evaluate(async () => {await window.__contract.draw('contract-frame-1'); window.__contract.ui.hide(); await window.__contract.draw('contract-frame-2');});
  const hiddenFrame = await contract.evaluate(() => ({callbacks: window.__contract.presented.slice(), presented: window.__contract.ui.getPresentedFrame()?.frame_id, drawn: window.__contract.ui.getDrawnFrame?.()?.frame_id || null}));
  check('G05B-FRAME-GETTERS', 'drawn and visibly acked frames remain distinct while panel is hidden', hiddenFrame.callbacks.length === 1 && hiddenFrame.presented === 'contract-frame-1' && hiddenFrame.drawn === 'contract-frame-2', hiddenFrame);
  await contract.evaluate(() => window.__contract.ui.show());
  const shownFrame = await contract.evaluate(() => ({callbacks: window.__contract.presented.slice(), presented: window.__contract.ui.getPresentedFrame()?.frame_id}));
  check('G05B-FRAME-REACK', 'showing the panel acks the already drawn latest frame', shownFrame.callbacks.at(-1) === 'contract-frame-2' && shownFrame.presented === 'contract-frame-2', shownFrame);

  await contract.evaluate(() => {
    const c = window.__contract;
    c.rover.operations = [
      {operation_id: 'goal-operation', kind: 'rover_input', action: {code: 'Space', phase: 'down'}, status: 'completed', history_truncated: true},
      {operation_id: 'new-operation', kind: 'rover_input', action: {code: 'KeyW', phase: 'down'}, status: 'accepted'}
    ];
    c.rover.events = [{event_id: 'event-new-1', operation_id: 'new-operation', type: 'guest_application_changed', knowledge_id: 'G05B-K-GUEST-INPUT-001', summary: '长按运动新增事件', tick: 2, source: 'guest', target: 'display'}];
    c.ui.update(c.state, true);
  });
  const trace = await contract.evaluate(() => ({selected: window.__contract.ui.getSelectedOperation(), mode: document.querySelector('#rover-panel').dataset.traceMode, timeline: document.querySelector('#rover-timeline').textContent, tabs: document.querySelector('#rover-operation-tabs').textContent, softwareEntry: document.querySelector('#enter-software-world').textContent, experiment: document.querySelector('#enter-protocol-lab').textContent}));
  check('G05B-TRACE-EVENTS', 'selected long-hold operation receives new timeline events and truncation is explicit', trace.selected === 'new-operation' && trace.timeline.includes('长按运动新增事件') && trace.tabs.includes('历史') && trace.tabs.includes('截'), trace);
  check('G05B-LAB-LABEL', 'actual-operation exploration and independent experiment have separate controls', trace.softwareEntry.includes('这次 W 的软件内部') && trace.experiment.includes('独立协议实验室'), {softwareEntry: trace.softwareEntry, experiment: trace.experiment});
  await contract.locator('#rover-trace').evaluate(element => {element.open = true;});
  await contract.locator('#rover-open-source').click();
  const sourceRequest = await contract.evaluate(() => window.__contract.sourceRequests.at(-1));
  check('G05B-KNOWLEDGE-CURRENT', 'source action follows the selected Rover event instead of historical G0.4', sourceRequest === 'G05B-K-GUEST-INPUT-001', {sourceRequest});
  await contract.close();
});

await scenario('real Worker operation-capacity recovery', async () => {
  const workerPage = await context.newPage();
  workerPage.on('pageerror', error => report.console_errors.push(`worker pageerror: ${error.message}`));
  workerPage.on('console', message => {if (message.type() === 'error') report.console_errors.push(`worker console: ${message.text()}`);});
  const workerUrl = `${report.url}/__g05b_worker_contract`;
  const fixtureHandler = `
const __g05bProductionOnMessage = onmessage;
onmessage = event => {
  if (event.data?.type !== "__g05b_fill_terminal_operations") {
    __g05bProductionOnMessage(event);
    return;
  }
  const target = Math.min(96, Math.max(state.rover.operations.length, event.data.target));
  while (state.rover.operations.length < target) {
    const index = state.rover.operations.length;
    state.rover.operations.push({
      operation_id: "worker-capacity-terminal-" + index,
      kind: "capacity_fixture", action: null, gesture_id: null,
      status: "completed", created_tick: state.tick,
      guest_revision: null, delivered_revision: null, delivered_frame_id: null,
      consumed_event_id: null, last_event_id: null, terminal_reason: null, frame_ids: []
    });
  }
  emit();
};
`;
  // This contract deliberately exercises the current unbundled Worker source.
  // Production pages use Vite's hashed Worker asset, so route.fetch() would
  // turn this explicit source contract into an unrelated static-server 404.
  for (const modulePath of ['world_worker.js', 'business_model.js', 'rover_model.js', 'rover_frame_renderer.js', 'aurora_model.js', 'guest_tool_model.js']) {
    await workerPage.route(`**/game/${modulePath}`, route => route.fulfill({
      contentType: 'text/javascript',
      body: `${readFileSync(resolve(root, 'game', modulePath), 'utf8')}${modulePath === 'world_worker.js' ? `\n${fixtureHandler}` : ''}`
    }));
  }
  await workerPage.route(workerUrl, route => route.fulfill({contentType: 'text/html', body: '<!doctype html><html><body>Worker capacity contract</body></html>'}));
  await workerPage.goto(workerUrl, {waitUntil: 'domcontentloaded'});
  try {
    const result = await workerPage.evaluate(async () => {
      const messages = [];
      const worker = new Worker('/game/world_worker.js', {type: 'module'});
      worker.addEventListener('error', event => messages.push({type: 'test_worker_error', message: event.message, filename: event.filename, lineno: event.lineno}));
      worker.addEventListener('messageerror', event => messages.push({type: 'test_worker_message_error', message: String(event.data)}));
      worker.addEventListener('message', event => {
        const message = event.data;
        messages.push(message?.type === 'rover_frame' ? {...message, frame: {...message.frame, bitmap: undefined}} : message);
        if (message?.type === 'rover_frame') {
          message.frame.bitmap?.close();
          worker.postMessage({type: 'rover_presented', frame_id: message.frame.frame_id});
        }
      });
      const waitFor = async (predicate, label) => {
        const deadline = Date.now() + 12000;
        while (Date.now() < deadline) {
          const found = messages.find(predicate);
          if (found) return found;
          await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error(`Worker contract timeout: ${label}; messages=${JSON.stringify(messages.slice(-8))}`);
      };
      const action = (operationId, phase) => ({
        type: 'rover_input', operation_id: operationId,
        action: {code: 'KeyW', phase, gesture_id: 'gesture-worker-capacity', reason: 'g05b_worker_capacity'}
      });
      try {
        await waitFor(message => message?.type === 'ready', 'ready');
        worker.postMessage({type: 'init', saved: null});
        worker.postMessage({type: 'rover_connect', operation_id: 'rover-connect-worker-capacity'});
        await waitFor(message => message?.type === 'snapshot' && message.state.rover.session.state === 'ready', 'session ready');
        worker.postMessage({type: 'pause', value: true});
        await waitFor(message => message?.type === 'snapshot' && message.state.paused === true, 'paused');
        worker.postMessage(action('rover-input-worker-capacity-down', 'down'));
        const down = await waitFor(message => message?.type === 'rover_action' && message.operation_id === 'rover-input-worker-capacity-down', 'down');
        if (!down.accepted) throw new Error(`Worker rejected fixture down: ${JSON.stringify(down)}`);
        worker.postMessage({type: '__g05b_fill_terminal_operations', target: 96});
        const full = await waitFor(message => message?.type === 'snapshot' && message.state.rover.operations.length === 96, '96 operations');
        worker.postMessage(action('rover-input-worker-capacity-first-up', 'up'));
        const rejected = await waitFor(message => message?.type === 'rover_action' && message.operation_id === 'rover-input-worker-capacity-first-up', 'capacity rejection');
        worker.postMessage({type: 'pause', value: false});
        const recovered = await waitFor(message => message?.type === 'snapshot' && message.state.tick > full.state.tick && message.state.rover.operations.length < 96, 'autonomous recovery');
        worker.postMessage(action('rover-input-worker-capacity-retry-up', 'up'));
        const retried = await waitFor(message => message?.type === 'rover_action' && message.operation_id === 'rover-input-worker-capacity-retry-up', 'same-gesture retry');
        const released = await waitFor(message => message?.type === 'snapshot' && !message.state.rover.input_gestures.KeyW && message.state.rover.guest.held_controls.KeyW === false, 'Guest release');
        return {
          fullOperations: full.state.rover.operations.length,
          rejected,
          recoveredOperations: recovered.state.rover.operations.length,
          retried,
          released: {
            gesture: released.state.rover.input_gestures.KeyW || null,
            held: released.state.rover.guest.held_controls.KeyW
          }
        };
      } finally {
        worker.terminate();
      }
    });
    check('G05B-WORKER-OP-CAPACITY', 'real Worker classifies an exactly full legal release as retryable operation capacity', result.fullOperations === 96 && result.rejected.accepted === false && result.rejected.retryable === true && result.rejected.retry_reason === 'operation_capacity_full' && result.rejected.input_action?.gesture_id === 'gesture-worker-capacity', result.rejected);
    check('G05B-WORKER-OP-RECOVERY', 'real Worker tick autonomously frees a slot and accepts the same gesture retry', result.recoveredOperations < 96 && result.retried.accepted === true && result.retried.input_action?.gesture_id === result.rejected.input_action?.gesture_id && result.retried.operation_id !== result.rejected.operation_id, {recoveredOperations: result.recoveredOperations, rejected: result.rejected.operation_id, retried: result.retried});
    check('G05B-WORKER-OP-RELEASE', 'retried release reaches the Guest and clears the original gesture', result.released.gesture === null && result.released.held === false, result.released);
  } finally {
    await workerPage.close();
  }
});

report.check_count = report.checks.length;
report.passed_checks = report.checks.filter(item => item.passed).length;
report.failed_checks = report.checks.filter(item => !item.passed).map(item => item.id);
report.result = report.failed_checks.length === 0 && report.scenario_errors.length === 0 && report.console_errors.length === 0 ? 'passed' : 'failed';
report.generated_at = new Date().toISOString();
const reportName = process.env.G05B_REPORT || 'browser_risks_after.json';
writeFileSync(resolve(output, reportName), JSON.stringify(report, null, 2) + '\n');
await context.close();
await browser.close();
console.log(JSON.stringify({result: report.result, check_count: report.check_count, passed_checks: report.passed_checks, failed_checks: report.failed_checks, scenario_errors: report.scenario_errors, console_errors: report.console_errors, report: `reports/g0.5b/${reportName}`}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
