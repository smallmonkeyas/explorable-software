import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  ROVER_LIMITS,
  advanceRover,
  connectRover,
  createRoverState,
  presentRoverFrame,
  restoreRoverState,
  submitRoverInput
} from '../game/rover_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const phase = process.argv.find(argument => argument.startsWith('--phase='))?.slice('--phase='.length) || 'after';
if (!['before', 'after'].includes(phase)) throw new Error(`unsupported phase: ${phase}`);
const reportName = process.argv.find(argument => argument.startsWith('--report='))?.slice('--report='.length) || `model_risks_${phase}.json`;
if (!/^[a-z0-9_.-]+\.json$/i.test(reportName)) throw new Error(`unsupported report name: ${reportName}`);
const output = resolve(root, 'reports/g0.5b');
mkdirSync(output, {recursive: true});

const report = {
  schema_version: 'ctp_world.g05b-model-risks.v1',
  phase,
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  production_ctp_defect_claimed: false,
  checks: []
};

const checks = [
  ['G05B-MODEL-RISK-001', 'a full 64-message input queue retains five legal release slots', () => {
    const fixture = readyFixture();
    let maxQueueDepth = fixture.state.queues.input.length;
    const submitBurst = (operationId, code, phase, gestureId) => {
      const accepted = submitRoverInput(fixture.state, fixture.tick, operationId, keyAction(code, phase, gestureId), event => fixture.events.push(event));
      maxQueueDepth = Math.max(maxQueueDepth, fixture.state.queues.input.length);
      return accepted;
    };
    for (let index = 0; index < 27; index += 1) {
      assert.ok(submitBurst(`burst-pair-${index}-down`, 'KeyW', 'down', `gesture-burst-${index}`));
      assert.ok(submitBurst(`burst-pair-${index}-up`, 'KeyW', 'up', `gesture-burst-${index}`));
    }
    const codes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
    for (const code of codes) assert.ok(submitBurst(`burst-final-${code}-down`, code, 'down', `gesture-final-${code}`));
    assert.equal(fixture.state.queues.input.length, 59);
    const releases = codes.map(code => submitBurst(`burst-final-${code}-up`, code, 'up', `gesture-final-${code}`));
    assert.equal(fixture.state.queues.input.length, 64);
    assert.ok(releases.every(Boolean), `legal releases rejected at full queue: ${JSON.stringify(releases)}`);
    assert.ok(maxQueueDepth <= ROVER_LIMITS.input_queue);
    run(fixture, 2, false);
    assert.equal(fixture.state.queues.input.length, 0);
    assert.ok(Object.values(fixture.state.guest.held_controls).every(held => held === false), JSON.stringify(fixture.state.guest.held_controls));
    assert.deepEqual(fixture.state.input_gestures, {});

    const legacy = readyFixture();
    press(legacy, 'KeyW', 'gesture-legacy-seed');
    assert.ok(submit(legacy, 'KeyW', 'up', 'gesture-legacy-seed'));
    for (let index = 0; index < 31; index += 1) {
      const gesture = `gesture-legacy-pair-${index}`;
      if (submit(legacy, 'KeyW', 'down', gesture)) assert.ok(submit(legacy, 'KeyW', 'up', gesture));
    }
    const finalDown = submit(legacy, 'KeyW', 'down', 'gesture-legacy-final');
    const finalUp = finalDown ? submit(legacy, 'KeyW', 'up', 'gesture-legacy-final') : false;
    assert.ok(!finalDown || finalUp, 'an accepted down occupied the last slot and its matching up was rejected');
    run(legacy, 2, false);
    assert.ok(Object.values(legacy.state.guest.held_controls).every(held => held === false), JSON.stringify(legacy.state.guest.held_controls));
    assert.deepEqual(legacy.state.input_gestures, {});
    return {maxQueueDepth, releases, consumed: fixture.state.metrics.consumed_inputs, legacy: {finalDown, finalUp, queue: legacy.state.queues.input.length}};
  }],
  ['G05B-MODEL-RISK-002', '110 normally completed point taps respect both history bounds and root ancestry', () => {
    const fixture = readyFixture();
    for (let index = 0; index < 110; index += 1) tap(fixture, 'KeyA', `gesture-history-a-${index}`);
    run(fixture, 2);
    assert.ok(fixture.state.operations.length <= ROVER_LIMITS.operations, `operations=${fixture.state.operations.length}`);
    assert.ok(fixture.state.events.length <= ROVER_LIMITS.events, `events=${fixture.state.events.length}`);
    assertRootAncestry(fixture.state);
    assertNoLiveTruncation(fixture.state);
    return historySummary(fixture.state);
  }],
  ['G05B-MODEL-RISK-003', 'a held W operation survives point-tap history trimming and keeps continuous causality', () => {
    const fixture = readyFixture();
    press(fixture, 'KeyW', 'gesture-held-history-w');
    const operationId = 'input-gesture-held-history-w-down';
    for (let index = 0; index < 110; index += 1) tap(fixture, 'KeyA', `gesture-held-a-${index}`);
    assert.equal(fixture.state.guest.held_controls.KeyW, true);
    assert.equal(fixture.state.guest.control_operations.KeyW, operationId);
    const heldOperation = fixture.state.operations.find(operation => operation.operation_id === operationId);
    assert.ok(heldOperation, 'the active W control operation was trimmed');
    fixture.state.guest.rover.x = 6;
    fixture.state.guest.rover.y = 23;
    fixture.state.guest.rover.heading = -0.62;
    fixture.state.guest.rover.speed = 0;
    fixture.state.guest.blocked = false;
    const eventOffset = fixture.events.length;
    run(fixture, 1);
    const continuous = fixture.events.slice(eventOffset).find(event => event.type === 'guest_application_changed' && event.operation_id === operationId);
    assert.ok(continuous, 'no new continuous W event was emitted');
    assert.ok(continuous.causal_event_ids.length > 0, 'continuous W event lost all causal parents');
    assertRootAncestry(fixture.state);
    assert.ok(fixture.state.events.some(event => event.event_id === continuous.event_id), 'continuous event was unexpectedly trimmed');
    return {operationId, continuousEventId: continuous.event_id, parents: continuous.causal_event_ids, ...historySummary(fixture.state)};
  }],
  ['G05B-MODEL-RISK-004', 'two queued input batches never exceed operation capacity', () => {
    const fixture = readyFixture();
    queuePointPairs(fixture, 32, 'backlog-first');
    assert.ok(fixture.state.queues.input.length <= ROVER_LIMITS.input_queue);
    run(fixture, 2);
    const acceptedSecond = queuePointPairs(fixture, 32, 'backlog-second');
    assert.ok(fixture.state.operations.length <= ROVER_LIMITS.operations, `operations=${fixture.state.operations.length}`);
    assert.ok(fixture.state.queues.input.length <= ROVER_LIMITS.input_queue);
    run(fixture, 2, false);
    assert.ok(Object.values(fixture.state.guest.held_controls).every(held => held === false));
    assert.deepEqual(fixture.state.input_gestures, {});
    assert.ok(fixture.state.events.length <= ROVER_LIMITS.events);
    assertRootAncestry(fixture.state);
    return {acceptedSecond, ...historySummary(fixture.state)};
  }],
  ['G05B-MODEL-RISK-005', 'restoring a newly generated bounded save preserves root ancestry without truncation markers', () => {
    const fixture = readyFixture();
    for (let index = 0; index < 110; index += 1) tap(fixture, 'KeyA', `gesture-restore-a-${index}`);
    run(fixture, 2);
    const restored = restoreRoverState(JSON.parse(JSON.stringify(fixture.state)));
    assert.ok(restored.operations.length <= ROVER_LIMITS.operations);
    assert.ok(restored.events.length <= ROVER_LIMITS.events);
    assertRootAncestry(restored);
    assertNoLiveTruncation(restored);
    return historySummary(restored);
  }],
  ['G05B-MODEL-RISK-006', 'restoring an old save with a missing parent explicitly marks the affected operation', () => {
    const fixture = readyFixture();
    press(fixture, 'KeyW', 'gesture-legacy-broken');
    release(fixture, 'KeyW', 'gesture-legacy-broken');
    run(fixture, 2);
    const saved = JSON.parse(JSON.stringify(fixture.state));
    const operation = saved.operations.find(item => item.operation_id === 'input-gesture-legacy-broken-up');
    assert.ok(operation?.last_event_id);
    const byId = new Map(saved.events.map(event => [event.event_id, event]));
    const last = byId.get(operation.last_event_id);
    const missingParent = last?.causal_event_ids[0];
    assert.ok(missingParent);
    saved.events = saved.events.filter(event => event.event_id !== missingParent);
    const restored = restoreRoverState(saved);
    const affected = restored.operations.find(item => item.operation_id === operation.operation_id);
    assert.ok(affected, 'affected operation disappeared instead of being marked');
    assert.equal(affected.history_truncated, true);
    assert.ok(Number.isInteger(affected.history_truncated_missing_events) && affected.history_truncated_missing_events >= 1);
    const serialized = JSON.parse(JSON.stringify(restored));
    assert.equal(serialized.operations.find(item => item.operation_id === operation.operation_id).history_truncated, true);
    return {operationId: affected.operation_id, missingParent, markedMissing: affected.history_truncated_missing_events};
  }],
  ['G05B-MODEL-RISK-007', 'operation admission reserves capacity for at most five matching releases', () => {
    const downFixture = readyFixture();
    fillNonterminalOperations(downFixture.state, 91);
    const beforeDown = downFixture.state.operations.length;
    assert.equal(submitRoverInput(downFixture.state, downFixture.tick, 'capacity-down-rejected', keyAction('KeyA', 'down', 'gesture-capacity-down')), false);
    assert.equal(downFixture.state.operations.length, beforeDown);
    assert.equal(downFixture.state.input_gestures.KeyA, undefined);

    const releaseFixture = readyFixture();
    assert.ok(submitRoverInput(releaseFixture.state, releaseFixture.tick, 'capacity-release-down', keyAction('KeyW', 'down', 'gesture-capacity-release')));
    fillNonterminalOperations(releaseFixture.state, 91);
    assert.ok(submitRoverInput(releaseFixture.state, releaseFixture.tick, 'capacity-release-up', keyAction('KeyW', 'up', 'gesture-capacity-release')));
    assert.ok(releaseFixture.state.operations.length <= ROVER_LIMITS.operations);
    assert.equal(releaseFixture.state.input_gestures.KeyW, undefined);

    const fullFixture = readyFixture();
    assert.ok(submitRoverInput(fullFixture.state, fullFixture.tick, 'capacity-full-down', keyAction('KeyW', 'down', 'gesture-capacity-full')));
    fillNonterminalOperations(fullFixture.state, 96);
    assert.equal(submitRoverInput(fullFixture.state, fullFixture.tick, 'capacity-full-up', keyAction('KeyW', 'up', 'gesture-capacity-full')), false);
    assert.equal(fullFixture.state.operations.length, 96);
    assert.equal(fullFixture.state.input_gestures.KeyW, 'gesture-capacity-full');
    return {downLimit: 91, releaseLimit: 96};
  }],
  ['G05B-MODEL-RISK-008', 'stale unqueued Guest and unpresented delivered operations become explicitly superseded', () => {
    const guestFixture = readyFixture();
    submitRoverInput(guestFixture.state, guestFixture.tick, 'supersede-w-down', keyAction('KeyW', 'down', 'gesture-supersede-w'), event => guestFixture.events.push(event));
    submitRoverInput(guestFixture.state, guestFixture.tick, 'supersede-a-down', keyAction('KeyA', 'down', 'gesture-supersede-a'), event => guestFixture.events.push(event));
    submitRoverInput(guestFixture.state, guestFixture.tick, 'supersede-a-up', keyAction('KeyA', 'up', 'gesture-supersede-a'), event => guestFixture.events.push(event));
    run(guestFixture, 2, false);
    const staleGuest = guestFixture.state.operations.find(operation => operation.operation_id === 'supersede-a-down');
    assert.equal(staleGuest?.status, 'superseded');
    assert.equal(staleGuest?.terminal_reason, 'guest_revision_superseded');
    assert.ok(guestFixture.events.some(event => event.type === 'operation_superseded' && event.operation_id === staleGuest.operation_id));
    assert.equal(guestFixture.state.operations.find(operation => operation.operation_id === 'supersede-w-down')?.status === 'superseded', false, 'active W must not be superseded');

    const displayFixture = readyFixture();
    displayFixture.state.model_policy.display_delivery_ticks = 1;
    press(displayFixture, 'KeyA', 'gesture-supersede-display', false);
    release(displayFixture, 'KeyA', 'gesture-supersede-display', false);
    const staleDelivered = displayFixture.state.operations.find(operation => operation.operation_id === 'input-gesture-supersede-display-down');
    assert.equal(staleDelivered?.status, 'superseded');
    assert.equal(staleDelivered?.terminal_reason, 'display_frame_superseded');
    assert.ok(displayFixture.events.some(event => event.type === 'operation_superseded' && event.operation_id === staleDelivered.operation_id));
    return {guest: staleGuest.terminal_reason, display: staleDelivered.terminal_reason};
  }],
  ['G05B-MODEL-RISK-009', 'an idle full history autonomously reclaims a terminal slot so the same W release can proceed', () => {
    const fixture = readyFixture();
    press(fixture, 'KeyW', 'gesture-capacity-autonomous');
    fillTerminalOperations(fixture.state, 96);
    const before = {
      operations: fixture.state.operations.length,
      inputQueue: fixture.state.queues.input.length,
      gesture: fixture.state.input_gestures.KeyW
    };
    const rejected = !submitRoverInput(
      fixture.state,
      fixture.tick,
      'capacity-autonomous-first-up',
      keyAction('KeyW', 'up', 'gesture-capacity-autonomous')
    );
    assert.ok(rejected, 'the precondition requires a capacity-rejected release at exactly 96 operations');
    assert.equal(fixture.state.input_gestures.KeyW, 'gesture-capacity-autonomous');
    run(fixture, 2);
    const recovered = {
      operations: fixture.state.operations.length,
      inputQueue: fixture.state.queues.input.length,
      gesture: fixture.state.input_gestures.KeyW
    };
    assert.ok(recovered.operations < ROVER_LIMITS.operations,
      `idle ticks did not reclaim an operation slot: ${JSON.stringify(recovered)}`);
    assert.equal(recovered.gesture, 'gesture-capacity-autonomous');
    assert.ok(submitRoverInput(
      fixture.state,
      fixture.tick,
      'capacity-autonomous-retry-up',
      keyAction('KeyW', 'up', 'gesture-capacity-autonomous')
    ), 'the same gesture could not be released after autonomous capacity recovery');
    run(fixture, 2, false);
    assert.equal(fixture.state.guest.held_controls.KeyW, false);
    assert.equal(fixture.state.input_gestures.KeyW, undefined);
    assertRootAncestry(fixture.state);
    return {before, rejected, recovered, retriedWithGesture: 'gesture-capacity-autonomous'};
  }]
];

function keyAction(code, phase, gestureId) {
  return {code, phase, gesture_id: gestureId, reason: 'g05b_model_risk_test'};
}

function producer(payloads) {
  return ({frame}) => {
    payloads.set(frame.frame_id, {synthetic_test_payload: true, frame_id: frame.frame_id});
    return {renderer: 'metadata_only_test', payload_registered: true};
  };
}

function tickFixture(state, tick, events, payloads, autoPresent = true) {
  advanceRover(state, tick, event => events.push(event), producer(payloads));
  if (!autoPresent) return;
  const delivered = events.filter(event => event.tick === tick && event.type === 'display_frame_delivered' && !event.presentation_acknowledged);
  for (const event of delivered) {
    if (state.client.frame_id !== event.frame_id || state.client.presented_frame_id === event.frame_id) continue;
    if (presentRoverFrame(state, tick, event.frame_id, presented => events.push(presented))) event.presentation_acknowledged = true;
  }
}

function readyFixture() {
  const state = createRoverState();
  const events = [];
  const payloads = new Map();
  let tick = 0;
  assert.ok(connectRover(state, tick, 'connect-g05b-fixture', 'session-g05b-fixture', event => events.push(event)));
  while (!state.client.presented_frame_id && tick < 20) tickFixture(state, ++tick, events, payloads);
  assert.equal(state.session.state, 'ready');
  return {state, events, payloads, tick};
}

function run(fixture, count, autoPresent = true) {
  for (let index = 0; index < count; index += 1) tickFixture(fixture.state, ++fixture.tick, fixture.events, fixture.payloads, autoPresent);
}

function submit(fixture, code, phase, gesture) {
  return submitRoverInput(fixture.state, fixture.tick, `input-${gesture}-${phase}`, keyAction(code, phase, gesture), event => fixture.events.push(event));
}

function press(fixture, code, gesture, autoPresent = true) {
  assert.ok(submit(fixture, code, 'down', gesture));
  run(fixture, 2, autoPresent);
}

function release(fixture, code, gesture, autoPresent = true) {
  assert.ok(submit(fixture, code, 'up', gesture));
  run(fixture, 2, autoPresent);
}

function tap(fixture, code, gesture) {
  press(fixture, code, gesture);
  release(fixture, code, gesture);
}

function queuePointPairs(fixture, count, stem) {
  let accepted = 0;
  for (let index = 0; index < count; index += 1) {
    const gesture = `gesture-${stem}-${index}`;
    if (submit(fixture, 'KeyW', 'down', gesture)) accepted += 1;
    if (submit(fixture, 'KeyW', 'up', gesture)) accepted += 1;
  }
  return accepted;
}

function fillNonterminalOperations(state, target) {
  while (state.operations.length < target) {
    const index = state.operations.length;
    state.operations.push({
      operation_id: `capacity-fixture-${index}`,
      kind: 'capacity_fixture',
      action: null,
      gesture_id: null,
      status: 'accepted',
      created_tick: 0,
      guest_revision: null,
      delivered_revision: null,
      delivered_frame_id: null,
      consumed_event_id: null,
      last_event_id: null,
      terminal_reason: null,
      frame_ids: []
    });
  }
}

function fillTerminalOperations(state, target) {
  while (state.operations.length < target) {
    const index = state.operations.length;
    state.operations.push({
      operation_id: `capacity-terminal-fixture-${index}`,
      kind: 'capacity_fixture',
      action: null,
      gesture_id: null,
      status: 'completed',
      created_tick: 0,
      guest_revision: null,
      delivered_revision: null,
      delivered_frame_id: null,
      consumed_event_id: null,
      last_event_id: null,
      terminal_reason: null,
      frame_ids: []
    });
  }
}

function eventRoots(state) {
  const roots = [];
  for (const operation of state.operations) roots.push(operation.last_event_id, operation.consumed_event_id);
  for (const input of state.queues.input) roots.push(input.accepted_event_id, input.enqueued_event_id);
  for (const frame of state.queues.display) roots.push(frame.produced_event_id);
  for (const value of Object.values(state.connection || {})) {
    if (typeof value === 'string' && value.startsWith('rover-event-')) roots.push(value);
  }
  roots.push(state.client.frame_metadata?.produced_event_id, state.client.frame_metadata?.delivered_event_id);
  return roots.filter(Boolean);
}

function missingRootAncestors(state) {
  const byId = new Map(state.events.map(event => [event.event_id, event]));
  const missing = new Set();
  const visited = new Set();
  function visit(eventId) {
    if (!eventId || visited.has(eventId)) return;
    visited.add(eventId);
    const event = byId.get(eventId);
    if (!event) {
      missing.add(eventId);
      return;
    }
    for (const parent of event.causal_event_ids) visit(parent);
  }
  for (const root of eventRoots(state)) visit(root);
  return [...missing];
}

function assertRootAncestry(state) {
  assert.deepEqual(missingRootAncestors(state), []);
}

function assertNoLiveTruncation(state) {
  assert.deepEqual(state.operations.filter(operation => operation.history_truncated).map(operation => operation.operation_id), []);
}

function historySummary(state) {
  return {
    operations: state.operations.length,
    events: state.events.length,
    inputQueue: state.queues.input.length,
    displayQueue: state.queues.display.length,
    missingRootAncestors: missingRootAncestors(state)
  };
}

for (const [id, name, test] of checks) {
  try {
    const details = test();
    report.checks.push({id, name, passed: true, details});
  } catch (error) {
    report.checks.push({id, name, passed: false, error: String(error.stack || error)});
  }
}

report.summary = {
  total: report.checks.length,
  passed: report.checks.filter(check => check.passed).length,
  failed: report.checks.filter(check => !check.passed).length
};
report.result = report.summary.failed === 0 ? 'passed' : 'failed';
const sourceFiles = ['game/rover_model.js', 'tools/test_g05b_model_risks.mjs'].map(path => ({
  path,
  sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')
}));
Object.assign(report, {
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourceFiles
});
const reportPath = resolve(output, reportName);
writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({result: report.result, summary: report.summary, failures: report.checks.filter(check => !check.passed).map(check => ({id: check.id, error: check.error?.split('\n')[0]})), report: `reports/g0.5b/${reportName}`}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
