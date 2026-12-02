import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {advanceRover, connectRover, createRoverState, presentRoverFrame, submitRoverInput} from '../game/rover_model.js';
import archivedExperiment from '../game/g05b_input_archive.json' with {type: 'json'};
import {buildByteFields, buildMessageSpatialProjection, buildProtocolInspection, buildSoftwareExploration, SOFTWARE_SPACE_NODES} from '../game/software_world_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b2');
const emitReport = process.env.G05B2_MODEL_NO_REPORT !== '1';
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

function testHex(bytes) {
  return bytes.map(value => value.toString(16).padStart(2, '0')).join(' ');
}

function writeTestUnsigned(bytes, offset, size, value) {
  const parsed = BigInt(value);
  for (let index = 0; index < size; index += 1) {
    bytes[offset + index] = Number((parsed >> BigInt(index * 8)) & 0xffn);
  }
}

function syntheticProtocolArchive() {
  const archive = structuredClone(archivedExperiment);
  archive.capture_id = 'synthetic-non-default-layout';
  archive.evidence_class = 'simulation_model';
  archive.presentation = 'synthetic_layout_test_not_production_execution';
  archive.layouts = {
    ProxyProtolHeader: {sizeof: 5, cmd_offset: 0, id_offset: 1, data_len_offset: 2},
    CtpDataHeader: {sizeof: 20, serial_offset: 0, type_offset: 8, size_offset: 10, sub_list_offset: 14, is_encrypted_offset: 18},
    CtpMsgcKeyDown: {sizeof: 5, code_offset: 1},
    CtpMsgcKeyUp: {sizeof: 5, code_offset: 1}
  };
  for (const phase of ['down', 'up']) {
    const message = archive.messages[phase];
    const proxy = Array(5).fill(0);
    const application = Array(25).fill(0);
    const payload = Array(5).fill(0);
    writeTestUnsigned(proxy, 0, 1, 10);
    writeTestUnsigned(proxy, 1, 1, 7);
    writeTestUnsigned(proxy, 2, 3, 25);
    writeTestUnsigned(application, 0, 8, message.application.serial);
    writeTestUnsigned(application, 8, 2, message.application.type);
    writeTestUnsigned(application, 10, 4, 5);
    writeTestUnsigned(application, 14, 4, 0);
    writeTestUnsigned(application, 18, 2, 0);
    writeTestUnsigned(payload, 1, 4, phase === 'down' ? '0x11' : '0x91');
    application.splice(20, payload.length, ...payload);
    message.proxy.data_len = 25;
    message.proxy.frame_size = 30;
    message.proxy.ctp_size = 5;
    message.application.size = 5;
    message.application.data_size = 25;
    message.payload_hex = testHex(payload);
    message.application_hex = testHex(application);
    message.frame_hex = testHex([...proxy, ...application]);
  }
  return archive;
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

check('G05B2-SPACE-MODEL-007', 'protocol inspection derives widths and attaches exact native catalog provenance and down/up comparison', () => {
  const inspection = buildProtocolInspection(archivedExperiment, 'down');
  assert.equal(inspection.status, 'ready');
  assert.deepEqual(inspection.errors, []);
  assert.equal(inspection.fields.length, 9);
  assert.equal(inspection.layout.captureId, archivedExperiment.capture_id);
  assert.deepEqual(inspection.layout.names, {proxy: 'ProxyProtolHeader', ctp: 'CtpDataHeader', payload: 'CtpMsgcKeyDown'});
  assert.equal(inspection.layout.definitions.CtpDataHeader.fields.serial.size, 8);
  assert.equal(inspection.layout.definitions.CtpDataHeader.fields.serial.widthSource, 'sorted_offsets_and_sizeof');
  for (const field of inspection.fields) {
    assert.equal(field.knowledgeId, 'G05B1-K-MESSAGE-BUFFER-001');
    assert.equal(field.chain, 'native_ctp');
    assert.ok(field.sourceId);
    assert.equal(field.sourcePath, undefined);
    assert.ok(field.sourceSymbol);
  }
  const serial = inspection.fields.find(field => field.name === 'serial');
  assert.equal(serial.sourceId, 'G05B1-S-MESSAGE-PROTOCOL-LAYOUT-001');
  assert.match(serial.sourceSymbol, /CtpDataHeader/);
  const code = inspection.fields.find(field => field.section === 'Payload');
  assert.equal(code.sourceId, 'G05B1-S-MESSAGE-KEY-LAYOUT-001');
  assert.match(code.sourceSymbol, /CtpMsgcKeyDown/);
  assert.deepEqual(inspection.comparison.changedFields, ['CtpDataHeader.serial', 'CtpDataHeader.type', 'Payload.code']);
  assert.equal(inspection.comparison.down['CtpDataHeader.serial'].value, '1');
  assert.equal(inspection.comparison.up['CtpDataHeader.serial'].value, '2');
  assert.equal(inspection.comparison.down['Payload.code'].value, '0x11 · Set 1 make');
  assert.equal(inspection.comparison.up['Payload.code'].value, '0x91 · Set 1 break');
  assert.deepEqual(buildByteFields(archivedExperiment, 'down'), inspection.fields);
});

check('G05B2-SPACE-MODEL-008', 'non-default synthetic sizeof and offsets drive field widths and frame slices', () => {
  const archive = syntheticProtocolArchive();
  const inspection = buildProtocolInspection(archive, 'down');
  assert.equal(inspection.status, 'ready', JSON.stringify(inspection.errors));
  const dataLength = inspection.fields.find(field => field.name === 'data_len');
  assert.equal(dataLength.size, 3);
  assert.equal(dataLength.frame_offset, 2);
  assert.equal(dataLength.hex, '19 00 00');
  const encrypted = inspection.fields.find(field => field.name === 'is_encrypted');
  assert.equal(encrypted.size, 2);
  assert.equal(encrypted.frame_offset, 23);
  assert.equal(encrypted.hex, '00 00');
  const code = inspection.fields.find(field => field.section === 'Payload');
  assert.equal(code.section_offset, 1);
  assert.equal(code.size, 4);
  assert.equal(code.frame_offset, 26);
  assert.equal(code.hex, '11 00 00 00');
  assert.equal(inspection.layout.definitions.ProxyProtolHeader.fields.data_len.widthSource, 'sorted_offsets_and_sizeof');
  assert.equal(inspection.layout.definitions.CtpMsgcKeyDown.fields.code.size, 4);
});

check('G05B2-SPACE-MODEL-009', 'missing, overlapping, out-of-range, inconsistent and untruthful layouts are rejected without fallback', () => {
  const cases = [
    ['missing_layout', archive => { delete archive.layouts.ProxyProtolHeader; }],
    ['missing_offset', archive => { delete archive.layouts.CtpDataHeader.type_offset; }],
    ['field_overlap', archive => { archive.layouts.CtpDataHeader.type_offset = 0; }],
    ['field_out_of_bounds', archive => { archive.layouts.CtpDataHeader.is_encrypted_offset = archive.layouts.CtpDataHeader.sizeof; }],
    ['frame_size_mismatch', archive => { archive.layouts.ProxyProtolHeader.sizeof = 5; }],
    ['application_size_mismatch', archive => {
      const bytes = archive.messages.down.application_hex.split(' ');
      bytes.pop();
      archive.messages.down.application_hex = bytes.join(' ');
    }],
    ['field_hex_mismatch', archive => { archive.messages.down.frame_hex = archive.messages.down.frame_hex.replace(/^0a/, '0b'); }]
  ];
  for (const [code, mutate] of cases) {
    const archive = structuredClone(archivedExperiment);
    mutate(archive);
    const inspection = buildProtocolInspection(archive, 'down');
    assert.equal(inspection.status, 'layout_rejected', code);
    assert.ok(inspection.errors.some(error => error.code === code), `${code}: ${JSON.stringify(inspection.errors)}`);
    assert.deepEqual(inspection.fields, [], code);
    assert.deepEqual(buildByteFields(archive, 'down'), [], code);
    assert.equal(inspection.comparison.status, 'layout_rejected', code);
  }
});

check('G05B2-SPACE-MODEL-010', '64-bit serial values above JavaScript safe integer range remain exact decimal strings', () => {
  const archive = structuredClone(archivedExperiment);
  const serials = {down: '9007199254740993', up: '9007199254740994'};
  for (const phase of ['down', 'up']) {
    const message = archive.messages[phase];
    const serialBytes = Array.from({length: 8}, (_, index) => Number((BigInt(serials[phase]) >> BigInt(index * 8)) & 0xffn));
    const serialHex = testHex(serialBytes).split(' ');
    const application = message.application_hex.split(' ');
    const frame = message.frame_hex.split(' ');
    application.splice(0, 8, ...serialHex);
    frame.splice(archive.layouts.ProxyProtolHeader.sizeof, 8, ...serialHex);
    message.application.serial = serials[phase];
    message.proxy.ctp_serial = serials[phase];
    message.application_hex = application.join(' ');
    message.frame_hex = frame.join(' ');
    archive.fixtures[`serial_${phase}`] = serials[phase];
  }
  const inspection = buildProtocolInspection(archive, 'down');
  assert.equal(inspection.status, 'ready', JSON.stringify(inspection.errors));
  const serial = inspection.fields.find(field => field.name === 'serial');
  assert.equal(serial.value, '9007199254740993');
  assert.equal(serial.hex, '01 00 00 00 00 00 20 00');
  assert.equal(inspection.comparison.up['CtpDataHeader.serial'].value, '9007199254740994');
});

check('G05B2-SPACE-MODEL-011', 'software exploration exposes protocol status and model-only multi-operation capability matrix', () => {
  const down = {operation_id: 'protocol-down', kind: 'rover_input', gesture_id: 'protocol-gesture', action: {code: 'KeyW', phase: 'down'}};
  const up = {operation_id: 'protocol-up', kind: 'rover_input', gesture_id: 'protocol-gesture', action: {code: 'KeyW', phase: 'up'}};
  const state = {tick: 1, paused: false, rover: {
    operations: [down, up], events: [], queues: {input: []}, model_policy: {},
    guest: {revision: 9, held_controls: {KeyW: true, KeyA: true}, control_operations: {KeyW: 'protocol-down', KeyA: 'other-a'}},
    client: {frame_metadata: {operation_id: 'other-a'}}
  }};
  const exploration = buildSoftwareExploration(state, 'protocol-down', archivedExperiment);
  assert.equal(exploration.protocolInspection.status, 'ready');
  assert.deepEqual(exploration.byteFields, exploration.protocolInspection.fields);
  assert.equal(exploration.capabilities.productionExecution, false);
  assert.equal(exploration.capabilities.multiOperationCausality.sharedProductionCausality, false);
  assert.deepEqual(exploration.capabilities.multiOperationCausality.operations.map(item => item.operationId), ['protocol-down', 'protocol-up']);
  assert.deepEqual(exploration.capabilities.sharedModelCausality.activeControlOperations, ['protocol-down', 'other-a']);
  assert.equal(exploration.capabilities.sharedModelCausality.currentFrameOperationId, 'other-a');
  assert.equal(exploration.capabilities.sharedModelCausality.frameOperationIdIsExclusiveCause, false);
  assert.equal(exploration.capabilities.matrix.find(item => item.capability === 'comparable').status, 'available');
  assert.equal(exploration.capabilities.matrix.find(item => item.capability === 'executable').status, 'model_only');
  const invalidArchive = structuredClone(archivedExperiment);
  delete invalidArchive.layouts.CtpDataHeader.serial_offset;
  const rejected = buildSoftwareExploration(state, 'protocol-down', invalidArchive);
  assert.equal(rejected.protocolInspection.status, 'layout_rejected');
  assert.deepEqual(rejected.byteFields, []);
  assert.equal(rejected.capabilities.matrix.find(item => item.capability === 'comparable').status, 'blocked');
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
if (emitReport) {
  mkdirSync(output, {recursive: true});
  writeFileSync(resolve(output, 'space_model.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({result: report.result, summary: report.summary, failures: report.checks.filter(item => !item.passed), ...(emitReport ? {report: 'reports/g0.5b2/space_model.json'} : {})}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
