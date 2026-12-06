import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/aurora');
mkdirSync(output, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const sourcePaths = [
  'game/world_worker.js',
  'game/aurora_model.js',
  'game/guest_tool_model.js',
  'game/business_model.js',
  'game/rover_model.js',
  'game/rover_frame_renderer.js',
  'tools/test_aurora_world.mjs'
];
const report = {
  schema_version: 'ctp_world.aurora-worker.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'browser_worker_simulation_model',
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  checks: [],
  scenario_errors: [],
  console_errors: [],
  observations: null,
  productionExecution: false,
  guestToolExecutorExecuted: false,
  realCtpInputChainExecuted: false,
  human_playtest: 'not_performed_automation_cannot_judge_belonging_or_character_appeal'
};

function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}`);
}

const server = createServer((request, response) => {
  const pathname = new URL(request.url, 'http://127.0.0.1').pathname;
  if (pathname === '/') {
    response.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
    response.end('<!doctype html><html><body>Aurora Worker contract</body></html>');
    return;
  }
  if (pathname === '/favicon.ico') {
    response.writeHead(204, {'Cache-Control': 'no-store'});
    response.end();
    return;
  }
  const match = /^\/game\/([A-Za-z0-9_]+)\.js$/.exec(pathname);
  if (!match) {
    response.writeHead(404, {'Content-Type': 'text/plain'});
    response.end('not found');
    return;
  }
  try {
    const body = readFileSync(resolve(root, 'game', `${match[1]}.js`));
    response.writeHead(200, {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store'});
    response.end(body);
  } catch {
    response.writeHead(404, {'Content-Type': 'text/plain'});
    response.end('not found');
  }
});
await new Promise((resolveListen, rejectListen) => {
  server.once('error', rejectListen);
  server.listen(0, '127.0.0.1', resolveListen);
});
const address = server.address();
const url = `http://127.0.0.1:${address.port}/`;
report.url = url;
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const context = await browser.newContext({viewport: {width: 1100, height: 720}});
const page = await context.newPage();
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);});

try {
  await page.goto(url, {waitUntil: 'domcontentloaded'});
  report.observations = await page.evaluate(async () => {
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
    const waitFor = async (predicate, label, timeout = 30000) => {
      const deadline = Date.now() + timeout;
      while (Date.now() < deadline) {
        const found = messages.findLast(predicate);
        if (found) return found;
        const workerError = messages.find(message => message.type === 'test_worker_error' || message.type === 'test_worker_message_error');
        if (workerError) throw new Error(`${label}: ${JSON.stringify(workerError)}`);
        await new Promise(resolveWait => setTimeout(resolveWait, 10));
      }
      throw new Error(`Worker contract timeout: ${label}; messages=${JSON.stringify(messages.slice(-10))}`);
    };
    const action = async (name, operationId, value = null) => {
      worker.postMessage({type: 'aurora_action', action: name, operation_id: operationId, value});
      return waitFor(message => message.type === 'aurora_action_result' && message.operation_id === operationId, `action ${name}`);
    };
    try {
      await waitFor(message => message.type === 'ready', 'ready');
      worker.postMessage({type: 'init', saved: null, experience: 'aurora'});
      const initial = await waitFor(message => message.type === 'snapshot' && message.state.experience === 'aurora', 'Aurora init');

      const tea = await action('drink_tea', 'worker-aurora-tea-001');
      const plant = await action('care_plant', 'worker-aurora-plant-001');
      const light = await action('set_light', 'worker-aurora-light-001', 'dim');
      const rest = await action('rest', 'worker-aurora-rest-001');
      const life = await waitFor(message => message.type === 'snapshot' && message.state.aurora.life.teaCount === 1 &&
        message.state.aurora.life.plantCareCount === 1 && message.state.aurora.life.restCount === 1 &&
        message.state.aurora.life.light === 'dim', 'independent life state');

      worker.postMessage({type: 'aurora_research', operation_id: 'worker-research-locked-001', experiment_id: 'archive-study-locked-001', hypothesis: 'must not run'});
      const lockedResearch = await waitFor(message => message.type === 'aurora_research_result' && message.operation_id === 'worker-research-locked-001', 'research opt-in gate');
      worker.postMessage({type: 'aurora_install', operation_id: 'worker-install-early-001'});
      const earlyInstall = await waitFor(message => message.type === 'aurora_install_result' && message.operation_id === 'worker-install-early-001', 'creation research gate');

      const offered = await waitFor(message => message.type === 'snapshot' && message.state.aurora.invitation.status === 'offered', 'autonomous invitation');
      const decline = await action('decline_invitation', 'worker-aurora-decline-001');
      const declined = await waitFor(message => message.type === 'snapshot' && message.state.aurora.invitation.status === 'declined', 'declined invitation state');
      const boundary = await action('talk', 'worker-aurora-boundary-001');

      const listen = await action('listen_research', 'worker-aurora-listen-001');
      await waitFor(message => message.type === 'snapshot' && message.state.aurora.research.heard, 'research opt in');
      worker.postMessage({
        type: 'aurora_research', operation_id: 'worker-research-valid-001', experiment_id: 'archive-study-worker-001',
        hypothesis: 'A new request identity can append the same semantic note twice.'
      });
      const researchResult = await waitFor(message => message.type === 'aurora_research_result' && message.operation_id === 'worker-research-valid-001', 'valid research execution');
      const researched = await waitFor(message => message.type === 'snapshot' &&
        message.state.aurora.research.selectedExperimentId === 'archive-study-worker-001', 'research record');
      const record = researched.state.aurora.research.records.find(item => item.experiment.experimentId === 'archive-study-worker-001');

      // Install only when the naturally running transport has both stock and an
      // in-flight shipment. No test-only state mutation or Worker backdoor used.
      const readyToInstall = await waitFor(message => message.type === 'snapshot' &&
        message.state.remote.stock >= 4 && message.state.remote.in_transit > 0, 'stock plus in-flight shipment');
      worker.postMessage({type: 'aurora_install', operation_id: 'worker-install-valid-001'});
      const installResult = await waitFor(message => message.type === 'aurora_install_result' && message.operation_id === 'worker-install-valid-001', 'install archiver');
      const installed = await waitFor(message => message.type === 'snapshot' && message.state.aurora.creation.installed &&
        message.state.aurora.journalPages.length === 1 && message.state.remote.production_holding, 'installed and held');
      worker.postMessage({type: 'aurora_install', operation_id: 'worker-install-repeat-001'});
      const repeatedInstall = await waitFor(message => message.type === 'aurora_install_result' && message.operation_id === 'worker-install-repeat-001', 'repeat install');

      worker.postMessage({type: 'save', manual: true});
      const savedMessage = await waitFor(message => message.type === 'save' && message.manual === true && message.state.aurora.creation.installed, 'manual save');
      worker.postMessage({type: 'init', saved: savedMessage.state, experience: 'aurora'});
      const restored = await waitFor(message => message.type === 'snapshot' && message.state.experience === 'aurora' &&
        message.state.aurora.creation.installed && message.state.aurora.research.selectedExperimentId === 'archive-study-worker-001' &&
        message.state.aurora.journalPages.length === 1, 'restored creation');
      const heldBefore = await waitFor(message => message.type === 'snapshot' && message.state.remote.production_holding &&
        message.state.remote.in_transit > 0 && message.state.tick > restored.state.tick, 'held with active transport');
      const heldLater = await waitFor(message => message.type === 'snapshot' && message.state.remote.production_holding &&
        message.state.remote.in_transit === heldBefore.state.remote.in_transit &&
        message.state.remote.transport_progress_s > heldBefore.state.remote.transport_progress_s &&
        message.state.tick >= heldBefore.state.tick + 3, 'transport advances while held');

      worker.postMessage({type: 'player_moved', position: [0, 1.7, 6]});
      const farNoticeIndex = messages.length;
      worker.postMessage({type: 'collect_remote'});
      const farNotice = await waitFor((message, index) => messages.indexOf(message) >= farNoticeIndex && message.type === 'notice' &&
        message.text.includes('需要靠近居所运输台'), 'distance-gated collection');
      const farState = await waitFor(message => message.type === 'snapshot' && message.state.tick >= farNotice.tick, 'state after far collection');

      const materialsBefore = farState.state.resources.materials;
      const stockBefore = farState.state.remote.stock;
      worker.postMessage({type: 'player_moved', position: [4, 1.7, 0]});
      worker.postMessage({type: 'collect_remote'});
      const collectedFeedback = await waitFor(message => message.type === 'resource_feedback' && message.origin === 'aurora_remote' &&
        message.delivered === stockBefore, 'Aurora collection feedback');
      const collected = await waitFor(message => message.type === 'snapshot' && message.state.remote.stock === 0 &&
        message.state.resources.materials === materialsBefore + collectedFeedback.amount && !message.state.remote.production_holding, 'collected stock');
      const resumed = await waitFor(message => message.type === 'snapshot' && !message.state.remote.production_holding &&
        message.state.remote.producer_progress_s > collected.state.remote.producer_progress_s &&
        message.state.tick >= collected.state.tick + 3, 'production resumed');

      worker.postMessage({type: 'set_mode', value: 'technical_lab'});
      const technical = await waitFor(message => message.type === 'snapshot' && message.state.mode === 'technical_lab', 'technical view');
      const technicalLater = await waitFor(message => message.type === 'snapshot' && message.state.mode === 'technical_lab' &&
        message.state.tick >= technical.state.tick + 5 &&
        message.state.aurora.npc.activityElapsedTicks !== technical.state.aurora.npc.activityElapsedTicks, 'Aurora ticks in technical view');

      // Rehydrate the saved non-empty stock, then prove legacy Rover business
      // collection remains blocked rather than reusing Aurora's permission.
      worker.postMessage({type: 'init', saved: savedMessage.state, experience: 'aurora'});
      await waitFor(message => message.type === 'snapshot' && message.state.experience === 'aurora' && message.state.remote.stock === savedMessage.state.remote.stock, 'fixture restored through public init');
      worker.postMessage({type: 'set_experience', value: 'rover'});
      await waitFor(message => message.type === 'snapshot' && message.state.experience === 'rover' && message.state.mode === 'business', 'Rover business mode');
      worker.postMessage({type: 'player_moved', position: [4, 1.7, 0]});
      worker.postMessage({type: 'collect_remote'});
      const roverBlocked = await waitFor(message => message.type === 'notice' && message.text.includes('该操作属于独立技术实验'), 'Rover collection gate');
      const roverState = await waitFor(message => message.type === 'snapshot' && message.state.tick >= roverBlocked.tick, 'Rover unchanged stock');

      return {
        initial: initial.state,
        lifeResults: [tea, plant, light, rest],
        life: life.state,
        lockedResearch,
        earlyInstall,
        offered: offered.state,
        decline,
        declined: declined.state,
        boundary,
        listen,
        researchResult,
        record,
        readyToInstall: readyToInstall.state,
        installResult,
        installed: installed.state,
        repeatedInstall,
        saved: savedMessage.state,
        restored: restored.state,
        heldBefore: heldBefore.state,
        heldLater: heldLater.state,
        farNotice,
        farState: farState.state,
        collectedFeedback,
        collected: collected.state,
        resumed: resumed.state,
        technical: technical.state,
        technicalLater: technicalLater.state,
        roverBlocked,
        roverState: roverState.state,
        workerErrors: messages.filter(message => message.type === 'test_worker_error' || message.type === 'test_worker_message_error')
      };
    } finally {
      worker.terminate();
    }
  });

  const o = report.observations;
  check('AURORA-WORLD-001', 'real Worker enters Aurora and life actions do not require research', o.initial.mode === 'business' && o.lifeResults.every(result => result.accepted) &&
    o.life.aurora.research.heard === false && o.life.aurora.life.teaCount === 1 && o.life.aurora.life.plantCareCount === 1 &&
    o.life.aurora.life.restCount === 1 && o.life.aurora.life.light === 'dim');
  check('AURORA-WORLD-002', 'research and creation remain voluntary and evidence-gated', o.lockedResearch.accepted === false && o.earlyInstall.accepted === false &&
    o.earlyInstall.reason === 'valid_research_execution_required', {lockedResearch: o.lockedResearch, earlyInstall: o.earlyInstall});
  check('AURORA-WORLD-003', 'autonomous invitation can be declined and Lin Lan keeps a quiet boundary', o.offered.aurora.invitation.offeredTick >= 30 && o.decline.accepted &&
    o.declined.aurora.invitation.status === 'declined' && o.boundary.accepted === false && o.boundary.reason === 'respect_solitude' &&
    o.declined.aurora.ownGoal.playerMayCompleteForHer === false);
  check('AURORA-WORLD-004', 'Worker executes and persists the deterministic two-strategy model', o.listen.accepted && o.researchResult.accepted &&
    o.record.experiment.worlds.A.metrics.appendSideEffects === 2 && o.record.experiment.worlds.B.metrics.appendSideEffects === 1 &&
    o.record.experiment.worlds.B.metrics.unknownOutcomes === 1 && o.record.experiment.comparison.naiveReplaySafetyClaimFalsified === true &&
    o.record.experiment.guestToolExecutorExecuted === false && o.record.experiment.v4DocumentReview.engineeringAcceptanceExecuted === false);
  check('AURORA-WORLD-005', 'creation changes game state exactly once and adds one journal page', o.installResult.accepted && o.installed.aurora.journalPages.length === 1 &&
    o.installed.aurora.creation.sourceExperimentId === 'archive-study-worker-001' && o.repeatedInstall.accepted === false &&
    o.repeatedInstall.reason === 'already_installed');
  check('AURORA-WORLD-006', 'save/init restores bound research, creation and journal page', o.restored.aurora.research.records.length === o.saved.aurora.research.records.length &&
    o.restored.aurora.creation.sourceExperimentId === o.saved.aurora.creation.sourceExperimentId &&
    o.restored.aurora.journalPages[0]?.pageId === 'linlan-field-guide-001' && o.restored.aurora.recoveryWarnings.length === 0);
  check('AURORA-WORLD-007', 'stock threshold freezes producer progress while in-flight transport advances', o.heldBefore.remote.stock >= 4 &&
    o.heldLater.remote.stock === o.heldBefore.remote.stock && o.heldLater.remote.in_transit === o.heldBefore.remote.in_transit &&
    o.heldLater.remote.producer_progress_s === o.heldBefore.remote.producer_progress_s &&
    o.heldLater.remote.transport_progress_s > o.heldBefore.remote.transport_progress_s,
    {before: o.heldBefore.remote, later: o.heldLater.remote});
  check('AURORA-WORLD-008', 'Aurora collection enforces distance without changing stock', o.farNotice.text.includes('需要靠近居所运输台') &&
    o.farState.remote.stock === o.heldLater.remote.stock && o.farState.resources.materials === o.heldLater.resources.materials);
  check('AURORA-WORLD-009', 'nearby collection uses Aurora origin, preserves producer progress and then resumes production', o.collectedFeedback.origin === 'aurora_remote' &&
    o.collectedFeedback.delivered === o.farState.remote.stock && o.collected.remote.stock === 0 &&
    o.collected.resources.materials === o.farState.resources.materials + o.collectedFeedback.amount &&
    o.collected.remote.producer_progress_s === o.heldLater.remote.producer_progress_s &&
    o.resumed.remote.producer_progress_s > o.collected.remote.producer_progress_s,
    {collected: o.collected.remote, resumed: o.resumed.remote, feedback: o.collectedFeedback});
  check('AURORA-WORLD-010', 'technical view does not pause the shared world or Aurora schedule', o.technicalLater.tick >= o.technical.tick + 5 &&
    o.technicalLater.aurora.npc.activityElapsedTicks !== o.technical.aurora.npc.activityElapsedTicks);
  check('AURORA-WORLD-011', 'default Rover business collection remains gated and cannot consume Aurora stock', o.roverBlocked.text.includes('该操作属于独立技术实验') &&
    o.roverState.experience === 'rover' && o.roverState.mode === 'business' && o.roverState.remote.stock === o.saved.remote.stock);
  check('AURORA-WORLD-012', 'real module Worker loaded without errors', o.workerErrors.length === 0 && report.console_errors.length === 0, report.console_errors);
} catch (error) {
  report.scenario_errors.push(String(error.stack || error));
  console.error(error);
} finally {
  report.passed = report.checks.filter(item => item.passed).length;
  report.total = report.checks.length;
  report.result = report.scenario_errors.length === 0 && report.console_errors.length === 0 && report.total > 0 && report.passed === report.total ? 'passed' : 'failed';
  report.generated_at = new Date().toISOString();
  writeFileSync(resolve(output, 'world.json'), JSON.stringify(report, null, 2) + '\n');
  await context.close();
  await browser.close();
  await new Promise(resolveClose => server.close(resolveClose));
}

console.log(`Aurora Worker: ${report.passed}/${report.total}; result=${report.result}; report=reports/aurora/world.json`);
assert.equal(report.result, 'passed', JSON.stringify({scenario_errors: report.scenario_errors, failed: report.checks.filter(item => !item.passed).map(item => item.id), console_errors: report.console_errors}));
