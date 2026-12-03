import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b2');
const media = resolve(root, 'runtime/g05b2-input-research');
mkdirSync(output, {recursive: true});
mkdirSync(media, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const publicStatic = process.env.PUBLIC_STATIC === '1';
const suffix = publicStatic ? '-public' : '';
const storageKey = 'ctp-world-g05b2-input-research-v1';
const sourcePaths = [
  'game/main.js', 'game/rover_model.js', 'game/rover_ui.js', 'game/world_worker.js',
  'game/software_world_model.js', 'game/software_world_ui.js', 'game/source_ui.js',
  'game/input_research_model.js', 'game/input_research_store.js', 'game/input_research_ui.js',
  'game/styles.css', 'backend/server.py', 'knowledge/source_catalog.json',
  'tools/test_g05b2_input_research_browser.mjs'
];
const report = {
  schema_version: 'ctp_world.g05b2-input-research-browser.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'browser_operated_executable_hypothesis_model',
  public_static: publicStatic,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  url: process.env.GAME_URL || 'http://127.0.0.1:8765',
  checks: [],
  console_errors: [],
  internal_api_requests: [],
  source_content_requests: [],
  screenshots: [],
  video: null,
  production_ctp_execution_verified: false,
  x11_execution_verified: false,
  human_playtest: 'not_performed_automation_cannot_judge_product_experience'
};

function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}${details === undefined ? '' : ` ${JSON.stringify(details)}`}`);
}

function metrics(experiment) {
  return {
    experimentId: experiment?.experimentId,
    gestureId: experiment?.parameters?.gestureId,
    sourceWorldTick: experiment?.initialState?.sourceWorldTick,
    A: experiment?.worlds?.A?.metrics,
    B: experiment?.worlds?.B?.metrics,
    comparison: experiment?.comparison,
    productionExecution: experiment?.productionExecution,
    x11Executed: experiment?.x11Executed,
    realCtpInputChainExecuted: experiment?.realCtpInputChainExecuted
  };
}

function withoutExperimentId(experiment) {
  const copy = structuredClone(experiment);
  delete copy.experimentId;
  return copy;
}

async function capture(page, name) {
  const relative = `runtime/g05b2-input-research/${name}${suffix}.png`;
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
        try {resolveUrl(JSON.parse(line).url);} catch { /* Wait for the startup record. */ }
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
    recordVideo: {dir: media, size: {width: 1440, height: 900}}
  });
  await context.addInitScript(key => {
    const original = Storage.prototype.setItem;
    window.__failResearchWrites = false;
    Storage.prototype.setItem = function(name, value) {
      if (name === key && window.__failResearchWrites) {
        throw new DOMException('intentional research storage write denial', 'QuotaExceededError');
      }
      return original.call(this, name, value);
    };
  }, storageKey);
  page = await context.newPage();
  video = page.video();
  page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);
  });
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/api/')) report.internal_api_requests.push(`${request.method()} ${url.pathname}`);
    if (url.pathname === '/api/sources/content') report.source_content_requests.push(Object.fromEntries(url.searchParams));
  });

  async function readRecord(contextId) {
    return page.evaluate(({key, id}) => {
      const book = JSON.parse(localStorage.getItem(key) || 'null');
      return book?.records?.find(item => item.contextId === id) || null;
    }, {key: storageKey, id: contextId});
  }

  async function researchState() {
    return page.evaluate(() => window.__gameTest.getInputResearchState());
  }

  async function waitExecution(count) {
    await page.waitForFunction(expected => window.__gameTest.getInputResearchState()?.executionCount === expected, count);
  }

  async function setParameters(parameters) {
    for (const [name, value] of Object.entries(parameters)) {
      if (name === 'repeatEnabled') await page.locator('input[name="repeatEnabled"]').setChecked(value);
      else await page.locator(`[name="${name}"]`).fill(String(value));
    }
  }

  async function startAndCompleteW() {
    await page.waitForFunction(() => {
      const rover = window.__gameTest.getState().rover;
      return rover.session.state === 'disconnected' || (rover.session.state === 'ready' && rover.client.presented_frame_id);
    });
    const needsConnect = await page.evaluate(() => window.__gameTest.getState().rover.session.state === 'disconnected');
    if (needsConnect) await page.locator('#rover-connect').click();
    await page.waitForFunction(() => {
      const rover = window.__gameTest.getState().rover;
      return rover.session.state === 'ready' && rover.client.presented_frame_id;
    });
    await page.locator('#rover-display').click();
    const before = await page.evaluate(() => window.__gameTest.getState().rover.operations.map(item => item.operation_id));
    await page.keyboard.down('KeyW');
    await page.waitForFunction(ids => window.__gameTest.getState().rover.operations.some(item =>
      !ids.includes(item.operation_id) && item.action?.code === 'KeyW' && item.action?.phase === 'down'
    ), before);
    const down = await page.evaluate(ids => window.__gameTest.getState().rover.operations.find(item =>
      !ids.includes(item.operation_id) && item.action?.code === 'KeyW' && item.action?.phase === 'down'
    ), before);
    await page.waitForFunction(tick => window.__gameTest.getState().tick >= tick + 5, down.created_tick);
    await page.keyboard.up('KeyW');
    await page.waitForFunction(({ids, gestureId}) => window.__gameTest.getState().rover.operations.some(item =>
      !ids.includes(item.operation_id) && item.action?.code === 'KeyW' && item.action?.phase === 'up' && item.action?.gesture_id === gestureId
    ), {ids: before, gestureId: down.gesture_id});
    const completed = await page.evaluate(({ids, gestureId}) => {
      const state = window.__gameTest.getState();
      return {
        tick: state.tick,
        up: state.rover.operations.find(item => !ids.includes(item.operation_id) && item.action?.phase === 'up' && item.action?.gesture_id === gestureId),
        pose: {...state.rover.guest.rover}
      };
    }, {ids: before, gestureId: down.gesture_id});
    await page.waitForFunction(() => window.__gameTest.getState().rover.queues.input.length === 0 && window.__gameTest.getState().rover.guest.held_controls.KeyW !== true);
    await page.waitForFunction(id => {
      const entry = document.querySelector('#rover-enter-operation');
      return entry && !entry.hidden && entry.dataset.operationId === id;
    }, completed.up.operation_id);
    return {down, ...completed};
  }

  async function enterResearch(operationId) {
    await page.locator('#rover-enter-operation').click();
    await page.waitForFunction(id => window.__gameTest.isSoftwareWorldOpen() && window.__gameTest.getSoftwareExploration()?.operation?.operation_id === id, operationId);
    await page.locator('[data-software-view="input_research"]').click();
    await page.waitForFunction(() => window.__gameTest.getInputResearchState()?.contextId);
  }

  await page.goto(report.url, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__gameReady === true);
  const gesture = await startAndCompleteW();
  const holdDurationMs = (gesture.up.created_tick - gesture.down.created_tick) * 50;
  check('G05B2-RESEARCH-BROWSER-001', 'a real keyboard W down/up creates one retained gesture with Rover-tick timing', gesture.down.gesture_id === gesture.up.gesture_id && gesture.up.operation_id !== gesture.down.operation_id && holdDurationMs > 0, {downId: gesture.down.operation_id, upId: gesture.up.operation_id, gestureId: gesture.down.gesture_id, holdDurationMs, timingBasis: 'rover_model_created_tick'});
  await enterResearch(gesture.up.operation_id);
  const initialDebug = await researchState();
  const initialRecord = await readRecord(initialDebug.contextId);
  const tickAtRead = await page.evaluate(() => window.__gameTest.getState().tick);
  check('G05B2-RESEARCH-BROWSER-002', 'entry binds the actual gesture and clones the creation-time pose without claiming key-down-time reconstruction', initialDebug.gestureId === gesture.down.gesture_id && initialDebug.executionCount === 0 && initialRecord?.sourceGesture.down.operationId === gesture.down.operation_id && initialRecord?.sourceGesture.up.operationId === gesture.up.operation_id && initialRecord?.sourceGesture.holdDurationMs === holdDurationMs && initialRecord?.parameters.holdDurationMs === holdDurationMs && initialRecord?.initialState.sourceWorldTick >= gesture.tick && initialRecord?.initialState.sourceWorldTick <= tickAtRead && initialRecord?.initialState.rover.x === gesture.pose.x && initialRecord?.initialState.rover.y === gesture.pose.y && initialRecord?.initialState.rover.speed === 0, {debug: initialDebug, sourceWorldTick: initialRecord?.initialState.sourceWorldTick, initialPose: initialRecord?.initialState.rover, tickAtRead});

  const normalOperationIds = await page.evaluate(() => window.__gameTest.getState().rover.operations.map(item => item.operation_id));
  const hypothesis = '策略 B 在任何条件下都不会移动，且两个世界终态永远不同。';
  await page.locator('#input-research-hypothesis').fill(hypothesis);
  await page.locator('#input-research-discuss').click();
  const preRunDiscussion = await page.locator('#input-research-dialogue').textContent();
  check('G05B2-RESEARCH-BROWSER-003', 'the partner requires an actual execution before interpreting results and does not create an experiment', (await researchState()).executionCount === 0 && (await researchState()).discussionCount === 1 && preRunDiscussion.includes(hypothesis) && preRunDiscussion.includes('请先运行两个隔离世界'), {discussionCount: (await researchState()).discussionCount});

  await page.locator('#input-research-run').click();
  await waitExecution(1);
  const first = (await readRecord(initialDebug.contextId)).executions[0];
  check('G05B2-RESEARCH-BROWSER-004', 'the first actual model run computes divergent A/B trajectories while preserving production and X11 non-execution boundaries', first.worlds.A.metrics.pathLength > 0 && first.worlds.B.metrics.pathLength === 0 && first.worlds.A.metrics.activeMotionTicks > 0 && first.worlds.B.metrics.activeMotionTicks === 0 && first.comparison.comparisonClass === 'computed_from_actually_executed_model_samples' && !first.comparison.finalPoseEqual && first.productionExecution === false && first.x11Executed === false && first.realCtpInputChainExecuted === false, metrics(first));
  const firstUi = await page.evaluate(() => ({a: document.querySelector('#input-research-world-a').textContent, b: document.querySelector('#input-research-world-b').textContent, x11: document.querySelector('#input-research-lab').dataset.x11Executed, executionClass: document.querySelector('#input-research-lab').dataset.executionClass}));
  check('G05B2-RESEARCH-BROWSER-005', 'the visible result cards quote the actual computed metrics rather than a preset verdict', firstUi.a.includes(`路程=${first.worlds.A.metrics.pathLength.toFixed(3)}`) && firstUi.b.includes(`路程=${first.worlds.B.metrics.pathLength.toFixed(3)}`) && firstUi.b.includes(`release=${first.worlds.B.metrics.releaseCount}`) && firstUi.x11 === 'false' && firstUi.executionClass === 'executable_hypothesis_model', firstUi);

  const tickBeforeDiscussion = await page.evaluate(() => window.__gameTest.getState().tick);
  await page.locator('#input-research-discuss').click();
  await page.waitForFunction(tick => window.__gameTest.getState().tick > tick, tickBeforeDiscussion);
  const discussion = await page.locator('#input-research-dialogue').textContent();
  const afterDiscussion = await researchState();
  const operationsAfterResearch = await page.evaluate(() => window.__gameTest.getState().rover.operations.map(item => item.operation_id));
  check('G05B2-RESEARCH-BROWSER-006', 'partner discussion cites this run, adds no execution, and neither pauses nor writes into the normal Rover operation history', afterDiscussion.executionCount === 1 && afterDiscussion.discussionCount === 2 && discussion.includes(`A 路程=${first.worlds.A.metrics.pathLength.toFixed(3)}`) && discussion.includes(`B 路程=${first.worlds.B.metrics.pathLength.toFixed(3)}`) && discussion.includes('真实 X Server') && isDeepStrictEqual(operationsAfterResearch, normalOperationIds), {executionCount: afterDiscussion.executionCount, discussionCount: afterDiscussion.discussionCount, tickBeforeDiscussion, tickAfter: await page.evaluate(() => window.__gameTest.getState().tick), operationHistoryUnchanged: isDeepStrictEqual(operationsAfterResearch, normalOperationIds)});

  const firstConclusion = '当前手势支持 A 保持会移动、默认 B 不保持则不移动；不能外推真实 X11。';
  await page.locator('#input-research-conclusion').fill(firstConclusion);
  await page.locator('#input-research-save-conclusion').click();
  const conclusionRecord = await readRecord(initialDebug.contextId);
  check('G05B2-RESEARCH-BROWSER-007', 'a player conclusion is saved for the selected experiment without AI assessing personal cognition', conclusionRecord.conclusions[first.experimentId] === firstConclusion && conclusionRecord.personalCoverage.state === 'not_assessed_by_player' && conclusionRecord.personalCoverage.assessedBy === null && conclusionRecord.personalCoverage.aiMayNotSet === true && (await researchState()).personalCoverage === 'not_assessed_by_player', {experimentId: first.experimentId, personalCoverage: conclusionRecord.personalCoverage});

  await setParameters({holdDurationMs: 0, durationMs: 1000, repeatEnabled: true, pressImpulseMs: 0});
  await page.locator('#input-research-run').click();
  await waitExecution(2);
  const secondRecord = await readRecord(initialDebug.contextId);
  const zero = secondRecord.executions[1];
  check('G05B2-RESEARCH-BROWSER-008', 'a zero-duration real record run produces no repeat, two B releases and one redundant release from actual model state', zero.inputSequence.length === 2 && zero.worlds.A.metrics.pathLength === 0 && zero.worlds.B.metrics.pathLength === 0 && zero.worlds.B.metrics.releaseCount === 2 && zero.worlds.B.metrics.redundantReleaseCount === 1 && zero.comparison.finalPoseEqual && zero.comparison.universalTerminalDifferenceClaimFalsified, {inputSequence: zero.inputSequence, ...metrics(zero)});
  check('G05B2-RESEARCH-BROWSER-009', 'the UI exposes the computed terminal-equality counterexample without calling it X11 evidence', (await page.locator('#input-research-findings').textContent()).includes('反驳了“两个世界终态永远不同”') && (await page.locator('#input-research-lab').getAttribute('data-x11-executed')) === 'false', {findings: await page.locator('#input-research-findings').textContent()});

  await page.locator('#input-research-executions').selectOption(first.experimentId);
  await page.locator('#input-research-restore').click();
  const restored = await researchState();
  const restoredForm = await page.evaluate(() => ({hold: document.querySelector('[name="holdDurationMs"]').value, duration: document.querySelector('[name="durationMs"]').value, conclusion: document.querySelector('#input-research-conclusion').value, status: document.querySelector('#input-research-save-state').textContent}));
  check('G05B2-RESEARCH-BROWSER-010', 'reviewing and restoring an old result restores its conditions and conclusion without registering a new execution', restored.executionCount === 2 && restored.selectedExperimentId === first.experimentId && restoredForm.hold === String(first.parameters.holdDurationMs) && restoredForm.duration === String(first.parameters.durationMs) && restoredForm.conclusion === firstConclusion && restoredForm.status.includes('没有登记新实验') === false && restoredForm.status.includes('点击“再执行”'), {debug: restored, form: restoredForm});

  await page.locator('#input-research-rerun').click();
  await waitExecution(3);
  const replayedRecord = await readRecord(initialDebug.contextId);
  const replay = replayedRecord.executions[2];
  check('G05B2-RESEARCH-BROWSER-011', 'an explicit rerun with identical conditions reproduces every modeled field except its new experiment identity', replay.experimentId !== first.experimentId && isDeepStrictEqual(withoutExperimentId(replay), withoutExperimentId(first)), {firstExperimentId: first.experimentId, replayExperimentId: replay.experimentId, sourceWorldTick: replay.initialState.sourceWorldTick, comparison: replay.comparison});

  await setParameters({holdDurationMs: 0, durationMs: 1000, repeatEnabled: true, pressImpulseMs: 200});
  await page.locator('#input-research-run').click();
  await waitExecution(4);
  const impulseRecord = await readRecord(initialDebug.contextId);
  const impulse = impulseRecord.executions[3];
  check('G05B2-RESEARCH-BROWSER-012', 'an explicit 200ms press impulse creates a real model counterexample where B moves and both worlds share the same terminal pose', impulse.worlds.A.metrics.pathLength > 0 && impulse.worlds.B.metrics.pathLength > 0 && impulse.worlds.A.metrics.pathLength === impulse.worlds.B.metrics.pathLength && impulse.worlds.B.metrics.activeMotionTicks === 4 && impulse.worlds.B.metrics.redundantReleaseCount === 1 && impulse.comparison.finalPoseEqual && impulse.comparison.universalTerminalDifferenceClaimFalsified && impulse.parameters.pressImpulseMs === 200 && impulse.x11Executed === false, metrics(impulse));
  check('G05B2-RESEARCH-BROWSER-013', 'the impulse counterexample is visibly labeled as an assumption rather than real Rover or X11 behavior', (await page.locator('#input-research-findings').textContent()).includes('pressImpulseMs') && (await page.locator('#input-research-findings').textContent()).includes('不是已证实的 X11 或 Rover 行为'), {findings: await page.locator('#input-research-findings').textContent()});
  const impulseConclusion = 'pressImpulseMs=200ms 的显式假设反驳了 B 绝不移动；该反例只约束模型，不能外推真实 X11。';
  await page.locator('#input-research-conclusion').fill(impulseConclusion);
  await page.locator('#input-research-save-conclusion').click();
  await page.locator('#input-research-results').scrollIntoViewIfNeeded();
  await capture(page, 'research-results');

  const savedBeforeFailure = await readRecord(initialDebug.contextId);
  await page.evaluate(() => {window.__failResearchWrites = true;});
  await setParameters({pressImpulseMs: 250});
  await page.locator('#input-research-run').click();
  await waitExecution(5);
  const failedWriteDebug = await researchState();
  const storedDuringFailure = await readRecord(initialDebug.contextId);
  const failedWriteStatus = await page.locator('#input-research-save-state').textContent();
  const failedWriteResult = await page.locator('#input-research-world-b').textContent();
  check('G05B2-RESEARCH-BROWSER-014', 'injected storage denial leaves the new in-memory execution visible but explicitly unsaved and does not alter the persisted book', failedWriteDebug.executionCount === 5 && failedWriteDebug.storageError?.includes('intentional research storage write denial') && failedWriteStatus.includes('未保存') && failedWriteStatus.includes('当前内存结果仍可查看') && failedWriteResult.includes('路程=') && storedDuringFailure.executions.length === savedBeforeFailure.executions.length && !storedDuringFailure.executions.some(item => item.experimentId === failedWriteDebug.selectedExperimentId), {faultInjection: 'Storage.setItem QuotaExceededError for research key only', debug: failedWriteDebug, status: failedWriteStatus, persistedExecutionCount: storedDuringFailure.executions.length});
  await page.evaluate(() => {window.__failResearchWrites = false;});
  await page.locator('#input-research-conclusion').fill('故障注入期间仍保留内存结果；恢复写入后保存。');
  await page.locator('#input-research-save-conclusion').click();
  const recoveredWrite = await readRecord(initialDebug.contextId);
  check('G05B2-RESEARCH-BROWSER-015', 'removing the injected denial allows the existing in-memory result and player conclusion to be saved', recoveredWrite.executions.length === 5 && recoveredWrite.selectedExperimentId === failedWriteDebug.selectedExperimentId && recoveredWrite.conclusions[failedWriteDebug.selectedExperimentId] === '故障注入期间仍保留内存结果；恢复写入后保存。' && (await researchState()).storageError === null, {executionCount: recoveredWrite.executions.length, selectedExperimentId: recoveredWrite.selectedExperimentId});

  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.isSoftwareWorldOpen());
  const tickAfterClose = await page.evaluate(() => window.__gameTest.getState().tick);
  await page.waitForFunction(tick => window.__gameTest.getState().tick > tick, tickAfterClose);
  await page.locator('#rover-enter-operation').click();
  await page.waitForFunction(() => window.__gameTest.isSoftwareWorldOpen());
  await page.locator('[data-software-view="input_research"]').click();
  await page.waitForFunction(id => window.__gameTest.getInputResearchState()?.contextId === id, initialDebug.contextId);
  const reopened = await researchState();
  check('G05B2-RESEARCH-BROWSER-016', 'closing and reopening the same live operation restores the record without rerunning it, while the Rover world keeps advancing', reopened.executionCount === 5 && reopened.selectedExperimentId === failedWriteDebug.selectedExperimentId && (await page.locator('#input-research-conclusion').inputValue()) === '故障注入期间仍保留内存结果；恢复写入后保存。', {beforeCloseTick: tickAfterClose, afterReopenTick: await page.evaluate(() => window.__gameTest.getState().tick), debug: reopened});

  await page.locator('#input-research-source').click();
  await page.waitForFunction(() => !document.querySelector('.source-navigator-overlay').hidden && document.querySelector('#source-navigator-title').textContent.includes('G05B1-K-X11-INPUT-001'));
  if (publicStatic) {
    await page.waitForFunction(() => document.querySelector('.source-navigator-overlay').dataset.publicStatic === 'true' && document.querySelector('.source-navigator-status').textContent.includes('公开静态说明'));
    const publicSource = await page.evaluate(() => ({text: document.querySelector('.source-navigator-overlay').textContent, sourceButtons: document.querySelectorAll('.source-navigator-sources [data-source-id]').length}));
    check('G05B2-RESEARCH-BROWSER-017', 'public source drill-down retains the knowledge identity but withholds internal paths and source text', publicSource.text.includes('公开静态说明') && publicSource.text.includes('G05B1-K-X11-INPUT-001') && publicSource.sourceButtons === 0 && report.source_content_requests.length === 0, {publicStatic: true, sourceButtons: publicSource.sourceButtons, sourceContentRequests: report.source_content_requests.length});
  } else {
    await page.locator('.source-navigator-sources [data-source-id="G05B1-S-X11-SET1-MAP-001"]').click();
    await page.waitForFunction(() => document.querySelector('.source-navigator-viewer pre code')?.textContent.includes('0x11'));
    check('G05B2-RESEARCH-BROWSER-017', 'local source drill-down reads the registered Set 1 map by exact source identity without recording source text', report.source_content_requests.at(-1)?.knowledge_id === 'G05B1-K-X11-INPUT-001' && report.source_content_requests.at(-1)?.source_id === 'G05B1-S-X11-SET1-MAP-001', {request: report.source_content_requests.at(-1), rawSourceRecorded: false});
  }
  await page.locator('[aria-label="关闭源码导航"]').click();

  await page.setViewportSize({width: 700, height: 640});
  await page.locator('#input-research-results').scrollIntoViewIfNeeded();
  await page.waitForTimeout(180);
  const small = await page.evaluate(() => ({
    width: innerWidth,
    documentWidth: document.documentElement.scrollWidth,
    worldsColumns: getComputedStyle(document.querySelector('.input-research-worlds')).gridTemplateColumns,
    controlsColumns: getComputedStyle(document.querySelector('.input-research-controls')).gridTemplateColumns,
    footerVisible: document.querySelector('.software-world-footer').getBoundingClientRect().height > 0
  }));
  check('G05B2-RESEARCH-BROWSER-018', '700x640 layout stacks the research controls and worlds without global horizontal overflow and retains a valid footer', small.documentWidth <= 700 && !small.worldsColumns.includes(' ') && !small.controlsColumns.includes(' ') && small.footerVisible, small);
  await capture(page, 'research-small');
  await page.setViewportSize({width: 1440, height: 900});

  const persistedBeforeReload = await readRecord(initialDebug.contextId);
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__gameReady === true);
  const secondGesture = await startAndCompleteW();
  await enterResearch(secondGesture.up.operation_id);
  const newDebug = await researchState();
  await page.locator('#input-research-records').selectOption(initialDebug.contextId);
  await page.waitForFunction(id => window.__gameTest.getInputResearchState()?.contextId === id, initialDebug.contextId);
  const restoredAfterReload = await researchState();
  const restoredBookRecord = await readRecord(initialDebug.contextId);
  check('G05B2-RESEARCH-BROWSER-019', 'a full page reload restores the saved record, hypothesis, five executions and selected conclusion after a separate new real gesture', newDebug.contextId !== initialDebug.contextId && restoredAfterReload.executionCount === 5 && restoredAfterReload.sourceWorldTick === persistedBeforeReload.initialState.sourceWorldTick && restoredAfterReload.selectedExperimentId === persistedBeforeReload.selectedExperimentId && restoredBookRecord.hypothesis === hypothesis && restoredBookRecord.conclusions[first.experimentId] === firstConclusion && restoredBookRecord.conclusions[impulse.experimentId] === impulseConclusion && (await page.locator('#input-research-conclusion').inputValue()) === '故障注入期间仍保留内存结果；恢复写入后保存。', {originalContextId: initialDebug.contextId, newContextId: newDebug.contextId, restored: restoredAfterReload});
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.isSoftwareWorldOpen());
  check('G05B2-RESEARCH-BROWSER-020', 'Escape returns to a ready, running Rover after restoration', await page.evaluate(() => window.__gameTest.getState().rover.session.state === 'ready' && !window.__gameTest.isRoverDriving()));
  if (publicStatic) check('G05B2-RESEARCH-BROWSER-PUBLIC-NO-API', 'the complete public research path, source drill-down and reload never request an internal API', report.internal_api_requests.length === 0, report.internal_api_requests);
  check('G05B2-RESEARCH-BROWSER-CONSOLE', 'the complete research browser path has no unexpected console or page errors', report.console_errors.length === 0, report.console_errors);
} catch (error) {
  report.scenario_error = String(error.stack || error);
  console.error(error);
} finally {
  try {
    await context?.close();
    if (video) {
      const relative = `runtime/g05b2-input-research/input-research-browser${suffix}.webm`;
      await video.saveAs(resolve(root, relative));
      report.video = relative;
    }
  } catch (error) {
    report.video_error = String(error.stack || error);
    report.scenario_error = [report.scenario_error, report.video_error].filter(Boolean).join('\n');
  } finally {
    report.result = report.checks.length > 0 && report.checks.every(item => item.passed) && !report.scenario_error ? 'passed' : 'failed';
    report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
    const reportName = publicStatic ? 'input_research_browser_public.json' : 'input_research_browser.json';
    writeFileSync(resolve(output, reportName), JSON.stringify(report, null, 2) + '\n');
    await browser.close();
    localServer?.kill();
  }
}
if (report.result !== 'passed') process.exitCode = 1;
