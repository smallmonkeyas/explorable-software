import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import archivedExperiment from '../knowledge/g05b_input_experiment.json' with {type: 'json'};
import {advanceRover, connectRover, createRoverState, presentRoverFrame, submitRoverInput} from '../game/rover_model.js';
import {buildByteFields, buildSoftwareExploration, coverageFor, operationEventClosure} from '../game/software_world_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b1');
mkdirSync(output, {recursive: true});
const report = {
  schema_version: 'ctp_world.g05b1-software-model.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  production_ctp_execution_verified: false,
  human_playtest: 'not_performed_automation_cannot_judge_fun',
  checks: []
};

function check(id, name, run) {
  try {
    const details = run();
    report.checks.push({id, name, passed: true, ...(details === undefined ? {} : {details})});
  } catch (error) {
    report.checks.push({id, name, passed: false, error: String(error.stack || error)});
  }
}

function syntheticOperation(operationId = 'op-w', messageId = 'message-w') {
  const accepted = {event_id: 'accepted-w', sequence: 1, operation_id: operationId, type: 'client_input_accepted', causal_event_ids: []};
  const enqueued = {event_id: 'enqueued-w', sequence: 2, operation_id: operationId, type: 'input_message_enqueued', message_id: messageId, causal_event_ids: ['accepted-w']};
  const consumed = {event_id: 'consumed-w', sequence: 3, operation_id: operationId, type: 'guest_input_consumed', message_id: messageId, causal_event_ids: ['enqueued-w']};
  const changed = {event_id: 'changed-w', sequence: 4, operation_id: operationId, type: 'guest_application_changed', causal_event_ids: ['consumed-w']};
  return {
    operation: {operation_id: operationId, kind: 'rover_input', action: {code: 'KeyW', phase: 'down', gesture_id: 'gesture-w'}, gesture_id: 'gesture-w', status: 'guest_changed'},
    events: [accepted, enqueued, consumed, changed]
  };
}

function stateFrom(fixture, events, queue = []) {
  return {
    tick: 20,
    paused: false,
    rover: {
      operations: [fixture.operation],
      events,
      queues: {input: queue},
      model_policy: {input_queue_capacity: 64, operation_capacity: 96}
    }
  };
}

check('G05B1-MODEL-001', 'queue and accepted/enqueued/consumed events resolve one exact message', () => {
  const fixture = syntheticOperation();
  const queueItem = {operation_id: 'op-w', message_id: 'message-w', action: fixture.operation.action, remaining_ticks: 1};
  const exploration = buildSoftwareExploration(stateFrom(fixture, fixture.events, [queueItem]), 'op-w');
  assert.equal(exploration.messageId, 'message-w');
  assert.equal(exploration.messageIntegrity, 'resolved');
  assert.equal(exploration.entities.find(item => item.id === 'input-message').status, 'queued');
  assert.equal(exploration.queueItem, queueItem);
});

check('G05B1-MODEL-002', 'consumed message remains identifiable after queue removal', () => {
  const fixture = syntheticOperation();
  const exploration = buildSoftwareExploration(stateFrom(fixture, fixture.events), 'op-w');
  assert.equal(exploration.queueItem, null);
  assert.equal(exploration.messageId, 'message-w');
  assert.equal(exploration.entities.find(item => item.id === 'input-message').status, 'consumed');
});

check('G05B1-MODEL-003', 'causal projection includes downstream frame chain without unrelated operation events', () => {
  const fixture = syntheticOperation();
  const produced = {event_id: 'frame-w', sequence: 5, operation_id: 'op-w', type: 'display_frame_produced', causal_event_ids: ['changed-w']};
  const unrelated = {event_id: 'accepted-other', sequence: 6, operation_id: 'op-other', type: 'client_input_accepted', causal_event_ids: []};
  const delivered = {event_id: 'delivered-w', sequence: 7, operation_id: null, type: 'display_frame_delivered', causal_event_ids: ['frame-w']};
  const otherChanged = {event_id: 'changed-other', sequence: 8, operation_id: 'op-other', type: 'guest_application_changed', causal_event_ids: ['accepted-other']};
  const presented = {event_id: 'presented-w', sequence: 9, operation_id: null, type: 'client_view_presented', causal_event_ids: ['delivered-w']};
  const events = operationEventClosure([...fixture.events, produced, unrelated, delivered, otherChanged, presented], 'op-w');
  assert.deepEqual(events.map(event => event.event_id), ['accepted-w', 'enqueued-w', 'consumed-w', 'changed-w', 'frame-w', 'delivered-w', 'presented-w']);
  assert.ok(!events.some(event => event.event_id === 'accepted-other' || event.event_id === 'changed-other'));
});

check('G05B1-MODEL-004', 'conflicting message identities are exposed instead of silently choosing one', () => {
  const fixture = syntheticOperation();
  fixture.events[2] = {...fixture.events[2], message_id: 'different-message'};
  const exploration = buildSoftwareExploration(stateFrom(fixture, fixture.events), 'op-w');
  assert.equal(exploration.messageId, null);
  assert.equal(exploration.messageIntegrity, 'conflicted');
});

check('G05B1-MODEL-005', 'queue offers only still-retained W operations for this exploration', () => {
  const fixture = syntheticOperation();
  const other = {operation_id: 'op-a', kind: 'rover_input', action: {code: 'KeyA', phase: 'down', gesture_id: 'gesture-a'}, gesture_id: 'gesture-a', status: 'input_queued'};
  const state = stateFrom(fixture, fixture.events, [
    {operation_id: 'op-w', message_id: 'message-w', action: fixture.operation.action, remaining_ticks: 1},
    {operation_id: 'op-a', message_id: 'message-a', action: other.action, remaining_ticks: 1}
  ]);
  state.rover.operations.push(other);
  const exploration = buildSoftwareExploration(state, 'op-w');
  assert.deepEqual(exploration.queue.map(item => item.operation_id), ['op-w']);
  assert.equal(exploration.capacities.currentQueueDepth, 2);
  assert.equal(exploration.capacities.selectableWOperations, 1);
});

check('G05B1-MODEL-006', 'real Rover model preserves W identity and pairs the same gesture down/up', () => {
  const state = createReadyRover();
  const events = [];
  const payloads = new Map();
  let tick = state.tick;
  assert.ok(submitRoverInput(state, ++tick, 'actual-w-down', {code: 'KeyW', phase: 'down', gesture_id: 'actual-gesture'}, event => events.push(event)));
  const queued = buildSoftwareExploration({tick, paused: false, rover: state}, 'actual-w-down');
  assert.equal(queued.messageIntegrity, 'resolved');
  assert.equal(queued.operation.operation_id, 'actual-w-down');
  const actualMessage = queued.messageId;
  assert.ok(actualMessage);
  advance(state, ++tick, events, payloads);
  advance(state, ++tick, events, payloads);
  const consumed = buildSoftwareExploration({tick, paused: false, rover: state}, 'actual-w-down');
  assert.equal(consumed.queueItem, null);
  assert.equal(consumed.messageId, actualMessage);
  assert.ok(consumed.events.some(event => event.type === 'guest_input_consumed' && event.message_id === actualMessage));
  assert.ok(submitRoverInput(state, ++tick, 'actual-w-up', {code: 'KeyW', phase: 'up', gesture_id: 'actual-gesture'}, event => events.push(event)));
  const paired = buildSoftwareExploration({tick, paused: false, rover: state}, 'actual-w-up');
  assert.equal(paired.counterpart.operation.operation_id, 'actual-w-down');
  assert.equal(paired.counterpart.messageId, actualMessage);
  assert.ok(consumed.events.some(event => ['display_frame_produced', 'display_frame_delivered', 'client_view_presented'].includes(event.type)));
});

check('G05B1-MODEL-007', 'archived byte fields retain 64-bit serial as strings and expose exact offsets', () => {
  const fields = buildByteFields(archivedExperiment, 'down');
  const serial = fields.find(field => field.name === 'serial');
  const payload = fields.find(field => field.section === 'Payload');
  assert.equal(typeof archivedExperiment.messages.down.application.serial, 'string');
  assert.equal(serial.value, '1');
  assert.equal(serial.hex, '01 00 00 00 00 00 00 00');
  assert.equal(payload.hex, '11 00 00 00');
  assert.equal(payload.frame_offset, 23);
  assert.equal(fields.reduce((sum, field) => sum + field.size, 0), 27);
});

check('G05B1-MODEL-008', 'K/W/P query defaults to unregistered until knowledge is explicitly catalogued', () => {
  const coverage = coverageFor('G05B1-K-TEST-NOT-REGISTERED');
  assert.equal(coverage.knowledge, 'not_registered');
  assert.equal(coverage.world, 'not_registered');
  assert.equal(coverage.personal.ai_may_not_set, true);
});

function createReadyRover() {
  const state = createRoverState();
  const events = [];
  const payloads = new Map();
  let tick = 0;
  assert.ok(connectRover(state, tick, 'connect-software', 'session-software', event => events.push(event)));
  while (!state.client.presented_frame_id && tick < 20) advance(state, ++tick, events, payloads);
  assert.equal(state.session.state, 'ready');
  state.tick = tick;
  return state;
}

function advance(state, tick, events, payloads) {
  advanceRover(state, tick, event => events.push(event), ({frame}) => {
    payloads.set(frame.frame_id, {frame_id: frame.frame_id});
    return {renderer: 'metadata_only_test', payload_registered: true};
  });
  for (const event of events.filter(item => item.tick === tick && item.type === 'display_frame_delivered' && !item.presentation_acknowledged)) {
    if (presentRoverFrame(state, tick, event.frame_id, presented => events.push(presented))) event.presentation_acknowledged = true;
  }
  state.tick = tick;
}

for (const sourcePath of ['game/rover_model.js', 'game/software_world_model.js', 'knowledge/g05b_input_experiment.json', 'tools/test_g05b1_software_model.mjs']) {
  const sha256 = createHash('sha256').update(readFileSync(resolve(root, sourcePath))).digest('hex');
  (report.source_files ||= []).push({path: sourcePath, sha256});
}
report.git_commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
report.git_worktree_dirty = true;
report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
report.result = report.summary.failed === 0 ? 'passed' : 'failed';
writeFileSync(resolve(output, 'software_model.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({result: report.result, summary: report.summary, failures: report.checks.filter(item => !item.passed), report: 'reports/g0.5b1/software_model.json'}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
