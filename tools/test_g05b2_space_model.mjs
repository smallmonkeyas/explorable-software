import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {advanceRover, connectRover, createRoverState, presentRoverFrame, submitRoverInput} from '../game/rover_model.js';
import {buildMessageSpatialProjection, buildSoftwareExploration, SOFTWARE_SPACE_NODES} from '../game/software_world_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b2');
mkdirSync(output, {recursive: true});
const report = {
  schema_version: 'ctp_world.g05b2-space-model.v1',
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
function fixture() {
  return {
    queueItem: {operation_id: 'op-space', message_id: 'message-space', action: {code: 'KeyW', phase: 'down'}, remaining_ticks: 1},
    events: [
      {event_id: 'accepted-space', tick: 10, sequence: 1, operation_id: 'op-space', type: 'client_input_accepted', causal_event_ids: []},
      {event_id: 'enqueued-space', tick: 10, sequence: 2, operation_id: 'op-space', type: 'input_message_enqueued', message_id: 'message-space', causal_event_ids: ['accepted-space']},
      {event_id: 'consumed-space', tick: 12, sequence: 3, operation_id: 'op-space', type: 'guest_input_consumed', message_id: 'message-space', causal_event_ids: ['enqueued-space']},
      {event_id: 'changed-space', tick: 12, sequence: 4, operation_id: 'op-space', type: 'guest_application_changed', causal_event_ids: ['consumed-space']}
    ]
  };
}
function anchor(entityId) {
  return SOFTWARE_SPACE_NODES.find(node => node.entityId === entityId).position;
}

check('G05B2-SPACE-MODEL-001', 'live queue membership locates the exact message at the queue without inventing motion', () => {
  const {events, queueItem} = fixture();
  const projection = buildMessageSpatialProjection(events.slice(0, 2), queueItem, 'message-space', 'resolved');
  assert.equal(projection.visible, true);
  assert.equal(projection.observationMode, 'live_queue_observation');
  assert.equal(projection.locationBasis, 'current_input_queue_membership');
  assert.equal(projection.currentEntityId, 'input-message');
  assert.equal(projection.currentEventId, 'enqueued-space');
  assert.deepEqual(projection.currentPosition, anchor('input-message'));
  assert.deepEqual(projection.trail.map(item => item.eventId), ['accepted-space', 'enqueued-space']);
  assert.equal(projection.queueRemainingTicks, 1);
  assert.match(projection.visualMotionPolicy, /visual_only/);
});

check('G05B2-SPACE-MODEL-002', 'consumed message remains at Guest with only retained accepted/enqueued/consumed/applied events', () => {
  const {events} = fixture();
  const projection = buildMessageSpatialProjection(events, null, 'message-space', 'resolved');
  assert.equal(projection.currentEntityId, 'guest-input');
  assert.equal(projection.currentEventId, 'changed-space');
  assert.equal(projection.observationMode, 'retained_event_history');
  assert.equal(projection.locationBasis, 'guest_application_changed_event');
  assert.equal(projection.retainedAfterConsumption, true);
  assert.equal(projection.queueRemainingTicks, null);
  assert.deepEqual(projection.currentPosition, anchor('guest-input'));
  assert.deepEqual(projection.trail.map(item => item.eventId), ['accepted-space', 'enqueued-space', 'consumed-space', 'changed-space']);
  assert.equal(projection.trail.some(item => String(item.eventType).includes('frame')), false);
});

check('G05B2-SPACE-MODEL-003', 'conflicting identities hide the capsule and trail instead of selecting a location', () => {
  const {events, queueItem} = fixture();
  const projection = buildMessageSpatialProjection(events, queueItem, null, 'conflicted');
  assert.equal(projection.visible, false);
  assert.equal(projection.messageId, null);
  assert.equal(projection.currentPosition, null);
  assert.equal(projection.currentEntityId, null);
  assert.equal(projection.trail.length, 0);
  assert.equal(projection.identityPolicy, 'hidden_because_multiple_message_identities_conflict');
});

check('G05B2-SPACE-MODEL-004', 'accepted input without a retained message identity has no arbitrary spatial body', () => {
  const {events} = fixture();
  const projection = buildMessageSpatialProjection(events.slice(0, 1), null, null, 'not_retained');
  assert.equal(projection.visible, false);
  assert.equal(projection.currentPosition, null);
  assert.equal(projection.currentEventId, null);
  assert.equal(projection.trail.length, 0);
  assert.equal(projection.identityPolicy, 'hidden_until_message_identity_is_retained');
});

check('G05B2-SPACE-MODEL-005', 'evicted mode preserves the last snapshot location without relabelling it as live', () => {
  const {events} = fixture();
  const projection = buildMessageSpatialProjection(events, null, 'message-space', 'resolved', 'evicted');
  assert.equal(projection.observationMode, 'evicted_snapshot');
  assert.equal(projection.currentEntityId, 'guest-input');
  assert.deepEqual(projection.currentPosition, anchor('guest-input'));
  assert.equal(projection.currentEventId, 'changed-space');
});

check('G05B2-SPACE-MODEL-006', 'real Rover model preserves one spatial identity across queue removal and a separate up message', () => {
  const state = createReadyRover();
  const events = [];
  const payloads = new Map();
  let tick = state.tick;
  assert.ok(submitRoverInput(state, ++tick, 'space-w-down', {code: 'KeyW', phase: 'down', gesture_id: 'space-gesture'}, event => events.push(event)));
  const queued = buildSoftwareExploration({tick, paused: false, rover: state}, 'space-w-down');
  assert.equal(queued.space.message.observationMode, 'live_queue_observation');
  assert.equal(queued.space.message.currentEntityId, 'input-message');
  advance(state, ++tick, events, payloads);
  advance(state, ++tick, events, payloads);
  const consumed = buildSoftwareExploration({tick, paused: false, rover: state}, 'space-w-down');
  assert.equal(consumed.space.message.messageId, queued.space.message.messageId);
  assert.equal(consumed.space.message.currentEntityId, 'guest-input');
  assert.equal(consumed.space.message.observationMode, 'retained_event_history');
  assert.ok(consumed.space.message.trail.length >= 4);
  assert.ok(submitRoverInput(state, ++tick, 'space-w-up', {code: 'KeyW', phase: 'up', gesture_id: 'space-gesture'}, event => events.push(event)));
  const up = buildSoftwareExploration({tick, paused: false, rover: state}, 'space-w-up');
  assert.notEqual(up.space.message.messageId, consumed.space.message.messageId);
});

function createReadyRover() {
  const state = createRoverState();
  const events = [];
  const payloads = new Map();
  let tick = 0;
  assert.ok(connectRover(state, tick, 'connect-space', 'session-space', event => events.push(event)));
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

for (const sourcePath of ['game/rover_model.js', 'game/software_world_model.js', 'tools/test_g05b2_space_model.mjs']) {
  const sha256 = createHash('sha256').update(readFileSync(resolve(root, sourcePath))).digest('hex');
  (report.source_files ||= []).push({path: sourcePath, sha256});
}
report.git_commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
report.git_worktree_dirty = true;
report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
report.result = report.summary.failed === 0 ? 'passed' : 'failed';
writeFileSync(resolve(output, 'space_model.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({result: report.result, summary: report.summary, failures: report.checks.filter(item => !item.passed), report: 'reports/g0.5b2/space_model.json'}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
