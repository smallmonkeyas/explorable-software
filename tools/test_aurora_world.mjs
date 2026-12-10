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
  'game/aurora_navigation.js',
  'game/aurora_model.js',
  'game/guest_tool_model.js',
  'game/guest_tool_scheduler.js',
  'game/business_model.js',
  'game/rover_model.js',
  'game/rover_frame_renderer.js',
  'tools/test_aurora_world.mjs'
];
const report = {
  schema_version: 'ctp_world.aurora-worker.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'real_edge_worker_simulation_without_webgl',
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
const browserArgs = ['--disable-webgl', '--disable-webgl2'];
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true, args: browserArgs});
report.browser = {name: 'Microsoft Edge', executable: 'baseline.tools.edge.path', headless: true, args: browserArgs};
const context = await browser.newContext({viewport: {width: 1100, height: 720}});
const page = await context.newPage();
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);});

try {
  await page.goto(url, {waitUntil: 'domcontentloaded'});
  report.observations = await page.evaluate(async () => {
    const {createAuroraNavigator, AURORA_OBSTACLES, AURORA_INTERACTION_SPECS} = await import('/game/aurora_navigation.js');
    const navigator = createAuroraNavigator({obstacles: AURORA_OBSTACLES});
    const messages = [];
    const navigationRuns = [];
    const movementSteps = [];
    const player = {x: 0, z: 4.15};
    let latestState = null;
    const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
    const routeLength = path => path.slice(1).reduce((total, point, index) => total + distance(path[index], point), 0);
    const syncPlayer = position => {
      player.x = position.x;
      player.z = position.z;
      worker.postMessage({type: 'player_moved', position: [player.x, 1.7, player.z]});
    };
    const navigate = async (targetKey, requestedPoint = null) => {
      const spec = AURORA_INTERACTION_SPECS[targetKey] || null;
      if (targetKey && !spec) throw new Error(`Unknown interaction: ${targetKey}`);
      const run = {targetKey, requestedPoint, plans: [], replans: 0, stepStart: movementSteps.length};
      let previous = {x: player.x, z: player.z};
      for (let attempt = 0; attempt < 40; attempt += 1) {
        const targetPosition = spec?.dynamic
          ? {x: latestState.aurora.npc.x, z: latestState.aurora.npc.z}
          : spec ? {x: spec.position[0], z: spec.position[2]} : requestedPoint;
        if (!targetPosition) throw new Error('A ground destination or interaction target is required');
        if (spec && distance(player, targetPosition) <= Math.min(spec.range, 1.15)) {
          run.finalDistance = distance(player, targetPosition);
          run.steps = movementSteps.length - run.stepStart;
          navigationRuns.push(run);
          return run;
        }
        let selected = null;
        const candidates = spec
          ? spec.approachOffsets.map(([x, z]) => ({x: targetPosition.x + x, z: targetPosition.z + z}))
          : [requestedPoint];
        for (const candidate of candidates) {
          const result = navigator.plan(player, candidate);
          if (result.status !== 'ok') continue;
          const length = routeLength(result.path);
          if (!selected || length < selected.length) selected = {...result, length};
        }
        if (!selected) throw new Error(`No walkable route: ${targetKey || JSON.stringify(requestedPoint)}`);
        run.plans.push({
          path: selected.path.map(point => ({...point})), routeLength: selected.length,
          targetPosition: {...targetPosition}, nodesExpanded: selected.nodesExpanded
        });
        const anchor = {...targetPosition};
        const replanStarted = performance.now();
        let pathIndex = selected.path.length > 1 ? 1 : 0;
        let replan = false;
        let stepGuard = 0;
        while (pathIndex < selected.path.length) {
          if (++stepGuard > 1200) throw new Error(`Navigation step limit: ${targetKey}`);
          let remaining = 0.05 * 2.8;
          while (remaining > 0 && pathIndex < selected.path.length) {
            const waypoint = selected.path[pathIndex];
            const segmentDistance = distance(player, waypoint);
            if (segmentDistance <= remaining) {
              player.x = waypoint.x;
              player.z = waypoint.z;
              pathIndex += 1;
              remaining = Math.max(0, remaining - segmentDistance);
            } else {
              player.x += (waypoint.x - player.x) / segmentDistance * remaining;
              player.z += (waypoint.z - player.z) / segmentDistance * remaining;
              remaining = 0;
            }
          }
          const after = {x: player.x, z: player.z};
          movementSteps.push({
            targetKey, tick: latestState?.tick ?? null, before: {...previous}, after,
            distance: distance(previous, after), walkable: navigator.isWalkable(after),
            segmentWalkable: navigator.lineWalkable(previous, after)
          });
          previous = after;
          worker.postMessage({type: 'player_moved', position: [player.x, 1.7, player.z]});
          await new Promise(resolveWait => setTimeout(resolveWait, 50));
          if (spec?.dynamic) {
            const current = {x: latestState.aurora.npc.x, z: latestState.aurora.npc.z};
            if (distance(current, anchor) > 0.85 && performance.now() - replanStarted > 450) {
              replan = true;
              run.replans += 1;
              break;
            }
          }
        }
        if (replan) continue;
        const finalTarget = spec?.dynamic
          ? {x: latestState.aurora.npc.x, z: latestState.aurora.npc.z}
          : targetPosition;
        const finalDistance = distance(player, finalTarget);
        if (spec?.dynamic && finalDistance > spec.range) {
          run.replans += 1;
          continue;
        }
        if (spec && finalDistance > spec.range) throw new Error(`Interaction range not reached: ${targetKey}: ${finalDistance}`);
        run.finalDistance = finalDistance;
        run.steps = movementSteps.length - run.stepStart;
        run.finalPlayer = {x: player.x, z: player.z};
        navigationRuns.push(run);
        return run;
      }
      throw new Error(`Dynamic navigation did not converge: ${targetKey}`);
    };
    const worker = new Worker('/game/world_worker.js', {type: 'module'});
    worker.addEventListener('error', event => messages.push({type: 'test_worker_error', message: event.message, filename: event.filename, lineno: event.lineno}));
    worker.addEventListener('messageerror', event => messages.push({type: 'test_worker_message_error', message: String(event.data)}));
    worker.addEventListener('message', event => {
      const message = event.data;
      if (message?.type === 'snapshot') latestState = message.state;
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
      syncPlayer(navigator.isWalkable(initial.state.player) ? initial.state.player : {x: 0, z: 4.15});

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

      const listenNavigation = await navigate('aurora_talk');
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
        message.state.remote.stock >= 4 && message.state.remote.in_transit > 0 &&
        message.state.remote.transport_progress_s <= message.state.remote.travel_time_s - 1.2 && message.state.aurora.ownGoal.drafts.length >= 2,
      'stock, in-flight shipment and multiple natural drafts');
      worker.postMessage({type: 'aurora_install', operation_id: 'worker-install-valid-001'});
      const installResult = await waitFor(message => message.type === 'aurora_install_result' && message.operation_id === 'worker-install-valid-001', 'install archiver');
      const installed = await waitFor(message => message.type === 'snapshot' && message.state.aurora.creation.installed &&
        message.state.aurora.journalPages.length === 0 && message.state.aurora.scheduler.tasks.length >= 2 && message.state.remote.production_holding,
      'installed with queued work and no immediate page');
      const firstRequestId = 'archive-linlan-field-note-001';
      const secondRequestId = 'archive-linlan-field-note-002';
      await waitFor(message => message.type === 'snapshot' && message.state.aurora.scheduler.tasks.find(task => task.requestId === firstRequestId)?.status === 'running',
        'first draft running');
      const cancelRequested = await action('cancel_archive', 'worker-cancel-running-001', firstRequestId);
      const cancellationPending = await waitFor(message => message.type === 'snapshot' &&
        message.state.aurora.scheduler.tasks.find(task => task.requestId === firstRequestId)?.status === 'cancel_requested' &&
        message.state.aurora.scheduler.tasks.find(task => task.requestId === secondRequestId)?.status === 'queued',
      'cancellation retains desk before acknowledgement');
      const cancellationConfirmed = await waitFor(message => {
        if (message.type !== 'snapshot') return false;
        const first = message.state.aurora.scheduler.tasks.find(task => task.requestId === firstRequestId);
        const second = message.state.aurora.scheduler.tasks.find(task => task.requestId === secondRequestId);
        return first?.status === 'cancelled' && second?.status === 'running' && second.startedTick >= first.terminalTick;
      }, 'stop acknowledgement releases desk before following task starts');
      const assisted = await action('assist_archiving', 'worker-assist-second-001', 'linlan-field-note-002');
      const archived = await waitFor(message => message.type === 'snapshot' &&
        message.state.aurora.journalPages.some(page => page.sourceRequestId === secondRequestId) &&
        message.state.aurora.invitation.status === 'offered' && message.state.aurora.invitation.kind === 'journal_review',
      'completed second draft creates page and review invitation');
      worker.postMessage({type: 'aurora_install', operation_id: 'worker-install-repeat-001'});
      const repeatedInstall = await waitFor(message => message.type === 'aurora_install_result' && message.operation_id === 'worker-install-repeat-001', 'repeat install');

      worker.postMessage({type: 'save', manual: true});
      const savedMessage = await waitFor(message => message.type === 'save' && message.manual === true && message.state.aurora.creation.installed, 'manual save');
      worker.postMessage({type: 'init', saved: savedMessage.state, experience: 'aurora'});
      const restored = await waitFor(message => message.type === 'snapshot' && message.state.experience === 'aurora' &&
        message.state.aurora.creation.installed && message.state.aurora.research.selectedExperimentId === 'archive-study-worker-001' &&
        message.state.aurora.journalPages.length === 1, 'restored creation');
      syncPlayer(navigator.isWalkable(restored.state.player) ? restored.state.player : {x: 0, z: 4.15});
      const reviewNavigation = await navigate('aurora_talk');
      const reviewAccepted = await action('accept_invitation', 'worker-accept-review-001');
      const reviewSettling = await waitFor(message => message.type === 'snapshot' && message.state.aurora.invitation.status === 'settling' &&
        message.state.aurora.sharedMemories.every(memory => memory.activityId !== message.state.aurora.invitation.id), 'review settling without memory');
      const reviewReady = await waitFor(message => message.type === 'snapshot' && message.state.aurora.invitation.status === 'awaiting_choice', 'review choice ready');
      const reviewChoice = await action('choose_shared_activity', 'worker-choose-review-quiet-001', 'quiet_company');
      const reviewTogether = await waitFor(message => message.type === 'snapshot' && message.state.aurora.invitation.status === 'together' &&
        message.state.aurora.sharedMemories.every(memory => memory.activityId !== message.state.aurora.invitation.id), 'review together without early memory');
      const shared = await waitFor(message => message.type === 'snapshot' && message.state.aurora.invitation.status === 'completed' &&
        message.state.aurora.sharedMemories.some(memory => memory.activityId === message.state.aurora.invitation.id &&
          memory.choice === 'quiet_company' && memory.sourcePageIds.includes(message.state.aurora.invitation.sourcePageId)), 'completed cited shared memory');
      worker.postMessage({type: 'init', saved: savedMessage.state, experience: 'aurora'});
      const heldFixture = await waitFor(message => message.type === 'snapshot' && message.state.experience === 'aurora' &&
        message.state.remote.production_holding && message.state.remote.in_transit > 0, 'public restore of held transport fixture');
      syncPlayer(navigator.isWalkable(heldFixture.state.player) ? heldFixture.state.player : {x: 0, z: 4.15});
      const heldBefore = await waitFor(message => message.type === 'snapshot' && message.state.remote.production_holding &&
        message.state.remote.in_transit > 0 && message.state.remote.transport_progress_s <= message.state.remote.travel_time_s - 0.3 &&
        message.state.tick > restored.state.tick, 'held with active transport and observation margin');
      const heldLater = await waitFor(message => message.type === 'snapshot' && message.state.remote.production_holding &&
        message.state.remote.in_transit === heldBefore.state.remote.in_transit &&
        message.state.remote.transport_progress_s > heldBefore.state.remote.transport_progress_s &&
        message.state.tick >= heldBefore.state.tick + 3, 'transport advances while held');

      const farNavigation = await navigate(null, {x: 0, z: 4.15});
      const farBeforeCollection = structuredClone(latestState);
      const farNoticeIndex = messages.length;
      worker.postMessage({type: 'collect_remote'});
      const farNotice = await waitFor((message, index) => messages.indexOf(message) >= farNoticeIndex && message.type === 'notice' &&
        message.text.includes('需要靠近居所运输台'), 'distance-gated collection');
      const farState = await waitFor(message => message.type === 'snapshot' && message.state.tick >= farNotice.tick, 'state after far collection');

      const materialsBefore = farState.state.resources.materials;
      const collectionNavigation = await navigate('aurora_remote');
      const nearBeforeCollection = structuredClone(latestState);
      const stockBefore = nearBeforeCollection.remote.stock;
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
      const roverFixture = await waitFor(message => message.type === 'snapshot' && message.state.experience === 'aurora' && message.state.remote.stock === savedMessage.state.remote.stock, 'fixture restored through public init');
      syncPlayer(navigator.isWalkable(roverFixture.state.player) ? roverFixture.state.player : {x: 0, z: 4.15});
      worker.postMessage({type: 'set_experience', value: 'rover'});
      await waitFor(message => message.type === 'snapshot' && message.state.experience === 'rover' && message.state.mode === 'business', 'Rover business mode');
      const roverNavigation = await navigate('aurora_remote');
      const roverBeforeBlocked = structuredClone(latestState);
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
        listenNavigation,
        listen,
        researchResult,
        record,
        readyToInstall: readyToInstall.state,
        installResult,
        installed: installed.state,
        cancelRequested,
        cancellationPending: cancellationPending.state,
        cancellationConfirmed: cancellationConfirmed.state,
        assisted,
        archived: archived.state,
        repeatedInstall,
        saved: savedMessage.state,
        restored: restored.state,
        reviewNavigation,
        reviewAccepted,
        reviewSettling: reviewSettling.state,
        reviewReady: reviewReady.state,
        reviewChoice,
        reviewTogether: reviewTogether.state,
        shared: shared.state,
        heldBefore: heldBefore.state,
        heldLater: heldLater.state,
        farNotice,
        farBeforeCollection,
        farState: farState.state,
        nearBeforeCollection,
        collectedFeedback,
        collected: collected.state,
        resumed: resumed.state,
        technical: technical.state,
        technicalLater: technicalLater.state,
        roverBlocked,
        roverBeforeBlocked,
        roverState: roverState.state,
        roverNavigation,
        farNavigation,
        collectionNavigation,
        navigationRuns,
        movementAudit: {
          stepCount: movementSteps.length,
          maxStep: movementSteps.length ? Math.max(...movementSteps.map(step => step.distance)) : 0,
          maxAllowedStep: 0.1400001,
          allWalkable: movementSteps.every(step => step.walkable),
          allSegmentsWalkable: movementSteps.every(step => step.segmentWalkable),
          directCoordinateTeleport: false,
          positionSynchronization: 'initial_or_public_restore_sync_then_incremental_shared_pathfinding_only'
        },
        movementSteps,
        autonomousNpc: {
          initial: initial.state.aurora.npc,
          offered: offered.state.aurora.npc,
          technicalLater: technicalLater.state.aurora.npc
        },
        webglProbe: (() => {
          const canvas = document.createElement('canvas');
          return {webgl: Boolean(canvas.getContext('webgl')), webgl2: Boolean(canvas.getContext('webgl2'))};
        })(),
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
  check('AURORA-WORLD-005', 'creation submits bounded real model work without an installation-flag page', o.installResult.accepted && o.installResult.page === null &&
    o.installed.aurora.journalPages.length === 0 && o.installed.aurora.scheduler.tasks.length >= 2 &&
    o.installed.aurora.creation.sourceExperimentId === 'archive-study-worker-001' && o.repeatedInstall.accepted === false &&
    o.repeatedInstall.reason === 'already_installed');
  check('AURORA-WORLD-006', 'save/init restores bound research, creation, scheduler and completion-created journal page', o.restored.aurora.research.records.length === o.saved.aurora.research.records.length &&
    o.restored.aurora.creation.sourceExperimentId === o.saved.aurora.creation.sourceExperimentId &&
    o.restored.aurora.journalPages[0]?.pageId === o.archived.aurora.journalPages[0]?.pageId &&
    o.restored.aurora.journalPages[0]?.sourceRequestId === 'archive-linlan-field-note-002' &&
    o.restored.aurora.scheduler.schemaVersion === o.saved.aurora.scheduler.schemaVersion && o.restored.aurora.recoveryWarnings.length === 0);
  check('AURORA-WORLD-016', 'running cancellation retains the desk until confirmation and following work cannot start early', o.cancelRequested.accepted &&
    o.cancellationPending.aurora.scheduler.tasks.find(task => task.requestId === 'archive-linlan-field-note-001')?.status === 'cancel_requested' &&
    o.cancellationPending.aurora.scheduler.tasks.find(task => task.requestId === 'archive-linlan-field-note-002')?.status === 'queued' &&
    o.cancellationConfirmed.aurora.scheduler.tasks.find(task => task.requestId === 'archive-linlan-field-note-002')?.startedTick >=
      o.cancellationConfirmed.aurora.scheduler.tasks.find(task => task.requestId === 'archive-linlan-field-note-001')?.terminalTick &&
    !o.cancellationConfirmed.aurora.journalPages.some(page => page.sourceRequestId === 'archive-linlan-field-note-001'));
  check('AURORA-WORLD-017', 'assistance deduplicates work and journal review completes one cited shared memory', o.assisted.accepted && o.assisted.deduplicated &&
    o.assisted.newTaskCreated === false && o.archived.aurora.journalPages.some(page => page.sourceRequestId === 'archive-linlan-field-note-002') &&
    o.reviewSettling.aurora.sharedMemories.every(memory => memory.activityId !== o.reviewSettling.aurora.invitation.id) &&
    o.reviewTogether.aurora.sharedMemories.every(memory => memory.activityId !== o.reviewTogether.aurora.invitation.id) && o.reviewChoice.accepted &&
    o.shared.aurora.invitation.status === 'completed' && o.shared.aurora.sharedMemories.some(memory =>
      memory.activityId === o.shared.aurora.invitation.id && memory.choice === 'quiet_company' &&
      memory.sourcePageIds.includes(o.shared.aurora.invitation.sourcePageId) && memory.sourceEventIds.includes(o.reviewAccepted.eventId) &&
      memory.sourceEventIds.includes(o.reviewChoice.eventId)));
  check('AURORA-WORLD-007', 'stock threshold freezes producer progress while in-flight transport advances', o.heldBefore.remote.stock >= 4 &&
    o.heldLater.remote.stock === o.heldBefore.remote.stock && o.heldLater.remote.in_transit === o.heldBefore.remote.in_transit &&
    o.heldLater.remote.producer_progress_s === o.heldBefore.remote.producer_progress_s &&
    o.heldLater.remote.transport_progress_s > o.heldBefore.remote.transport_progress_s,
    {before: o.heldBefore.remote, later: o.heldLater.remote});
  check('AURORA-WORLD-008', 'Aurora collection enforces distance without changing stock', o.farNotice.text.includes('需要靠近居所运输台') &&
    o.farState.remote.stock === o.farBeforeCollection.remote.stock && o.farState.resources.materials === o.farBeforeCollection.resources.materials);
  check('AURORA-WORLD-009', 'nearby collection uses Aurora origin, preserves producer progress and then resumes production', o.collectedFeedback.origin === 'aurora_remote' &&
    o.collectedFeedback.delivered === o.nearBeforeCollection.remote.stock && o.collected.remote.stock === 0 &&
    o.collected.resources.materials === o.farState.resources.materials + o.collectedFeedback.amount &&
    o.collected.remote.producer_progress_s === o.nearBeforeCollection.remote.producer_progress_s &&
    o.resumed.remote.producer_progress_s > o.collected.remote.producer_progress_s,
    {collected: o.collected.remote, resumed: o.resumed.remote, feedback: o.collectedFeedback});
  check('AURORA-WORLD-010', 'technical view does not pause the shared world or Aurora schedule', o.technicalLater.tick >= o.technical.tick + 5 &&
    o.technicalLater.aurora.npc.activityElapsedTicks !== o.technical.aurora.npc.activityElapsedTicks);
  check('AURORA-WORLD-011', 'default Rover business collection remains gated and cannot consume Aurora stock', o.roverBlocked.text.includes('该操作属于独立技术实验') &&
    o.roverState.experience === 'rover' && o.roverState.mode === 'business' &&
    o.roverState.remote.stock >= o.roverBeforeBlocked.remote.stock && o.roverState.remote.stock > 0 &&
    o.roverState.resources.materials === o.roverBeforeBlocked.resources.materials);
  check('AURORA-WORLD-012', 'real module Worker loaded without errors', o.workerErrors.length === 0 && report.console_errors.length === 0, report.console_errors);
  check('AURORA-WORLD-013', 'Worker observation and Agent interaction run with WebGL actually disabled', !o.webglProbe.webgl && !o.webglProbe.webgl2, o.webglProbe);
  check('AURORA-WORLD-014', 'Agent follows shared walkable routes in bounded incremental steps without coordinate teleportation', o.navigationRuns.length >= 4 &&
    o.farNavigation.steps > 0 && o.collectionNavigation.steps > 0 && o.movementAudit.stepCount > 0 &&
    o.movementAudit.maxStep <= o.movementAudit.maxAllowedStep && o.movementAudit.allWalkable &&
    o.movementAudit.allSegmentsWalkable && !o.movementAudit.directCoordinateTeleport, o.movementAudit);
  check('AURORA-WORLD-015', 'structured snapshots expose autonomous NPC activity while the Agent operates', o.technicalLater.tick > o.initial.tick &&
    (o.autonomousNpc.initial.activityId !== o.autonomousNpc.technicalLater.activityId ||
      o.autonomousNpc.initial.x !== o.autonomousNpc.technicalLater.x || o.autonomousNpc.initial.z !== o.autonomousNpc.technicalLater.z), o.autonomousNpc);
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
