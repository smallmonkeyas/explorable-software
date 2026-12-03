import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  appendInputResearchExecution,
  createInputResearchRecord,
  INPUT_RESEARCH_STORAGE_KEY,
  listCompletedWGestures,
  readInputResearchBook,
  saveInputResearchConclusion,
  writeInputResearchRecord
} from '../game/input_research_store.js';
import {runInputResearchExperiment} from '../game/input_research_model.js';
import {advanceRover, connectRover, createRoverState, presentRoverFrame, submitRoverInput} from '../game/rover_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b2');
const emitReport = process.env.G05B2_RESEARCH_NO_REPORT !== '1';
const report = {
  schema_version: 'ctp_world.g05b2-input-research-store-regression.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'executable_hypothesis_model_record_regression',
  production_ctp_execution_verified: false,
  x11_execution_verified: false,
  human_playtest: 'not_performed_automation_cannot_judge_product_experience',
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

function readyRover() {
  const state = createRoverState();
  const events = [];
  let tick = 0;
  assert.ok(connectRover(state, tick, 'research-store-connect', 'research-store-session', event => events.push(event)));
  while (!state.client.presented_frame_id && tick < 20) {
    tick += 1;
    advanceRover(state, tick, event => events.push(event), ({frame}) => ({renderer: 'metadata_only_test', payload_registered: true, frame_id: frame.frame_id}));
    for (const event of events.filter(item => item.tick === tick && item.type === 'display_frame_delivered' && !item.presentation_acknowledged)) {
      if (presentRoverFrame(state, tick, event.frame_id, presented => events.push(presented))) event.presentation_acknowledged = true;
    }
  }
  assert.equal(state.session.state, 'ready');
  assert.ok(state.client.presented_frame_id);
  state.tick = tick;
  return state;
}

function completedGesture(holdTicks = 4) {
  const state = readyRover();
  const base = state.tick;
  const gestureId = 'player-w-gesture-1';
  assert.ok(submitRoverInput(state, base, 'player-w-down', {code: 'KeyW', phase: 'down', gesture_id: gestureId}));
  for (let offset = 1; offset <= holdTicks; offset += 1) {
    state.tick = base + offset;
    advanceRover(state, state.tick, null, ({frame}) => ({renderer: 'metadata_only_test', payload_registered: true, frame_id: frame.frame_id}));
  }
  assert.ok(submitRoverInput(state, base + holdTicks, 'player-w-up', {code: 'KeyW', phase: 'up', gesture_id: gestureId}));
  for (let offset = holdTicks + 1; offset <= holdTicks + 2; offset += 1) {
    state.tick = base + offset;
    advanceRover(state, state.tick, null, ({frame}) => ({renderer: 'metadata_only_test', payload_registered: true, frame_id: frame.frame_id}));
  }
  return {state, wrapper: {tick: state.tick, rover: state}, gestureId, downTick: base, upTick: base + holdTicks};
}

function recordFixture(contextId = 'research-record-1') {
  const fixture = completedGesture();
  const record = createInputResearchRecord(fixture.wrapper, fixture.gestureId, {contextId, now: '2026-12-02T18:00:00.000Z'});
  return {...fixture, record};
}

function executedRecord(contextId = 'research-record-1') {
  const fixture = recordFixture(contextId);
  const experiment = runInputResearchExperiment({experimentId: 'experiment-initial', initialState: fixture.record.initialState, parameters: fixture.record.parameters});
  return {...fixture, experiment, record: appendInputResearchExecution(fixture.record, experiment, 'B never moves')};
}

class MemoryStorage {
  constructor() {this.values = new Map(); this.failWrites = false; this.failReads = false;}
  getItem(key) {
    if (this.failReads) throw new Error('storage read denied');
    return this.values.has(key) ? this.values.get(key) : null;
  }
  setItem(key, value) {
    if (this.failWrites) throw new Error('quota exceeded');
    this.values.set(key, String(value));
  }
}

check('G05B2-RESEARCH-STORE-001', 'only complete retained W down/up pairs become selectable player gestures', () => {
  const fixture = completedGesture(4);
  const gestures = listCompletedWGestures(fixture.wrapper);
  assert.equal(gestures.length, 1);
  assert.equal(gestures[0].gestureId, fixture.gestureId);
  assert.equal(gestures[0].holdDurationMs, 200);
  assert.equal(gestures[0].down.operationId, 'player-w-down');
  assert.equal(gestures[0].up.operationId, 'player-w-up');
  assert.ok(gestures[0].down.acceptedEventId && gestures[0].up.acceptedEventId);
  assert.equal(gestures[0].timingBasis, 'rover_model_created_tick_not_wall_clock_or_production_input_timestamp');
  assert.ok(submitRoverInput(fixture.state, fixture.state.tick + 1, 'incomplete-w-down', {code: 'KeyW', phase: 'down', gesture_id: 'incomplete-w-gesture'}));
  assert.equal(listCompletedWGestures(fixture.wrapper).length, 1);
  assert.throws(() => createInputResearchRecord(fixture.wrapper, 'incomplete-w-gesture'), /incomplete|retained/);
});

check('G05B2-RESEARCH-STORE-002', 'record clones the creation-time Rover pose and preserves the source world tick without mutating live state', () => {
  const fixture = completedGesture(4);
  const before = JSON.stringify(fixture.wrapper);
  const startingPose = {x: 6, y: 23, heading: -0.62};
  assert.notDeepEqual(fixture.state.guest.rover, startingPose);
  const record = createInputResearchRecord(fixture.wrapper, fixture.gestureId, {contextId: 'pose-record', now: '2026-12-02T18:01:00.000Z'});
  assert.equal(record.initialState.sourceWorldTick, fixture.state.tick);
  assert.deepEqual(record.initialState.rover, {...fixture.state.guest.rover, speed: 0});
  assert.equal(record.sourceGesture.holdDurationMs, 200);
  assert.equal(record.parameters.holdDurationMs, 200);
  assert.equal(record.initialStateBasis, 'rover_pose_cloned_when_research_record_was_created_not_reconstructed_key_down_pose');
  fixture.state.guest.rover.x += 10;
  assert.notEqual(record.initialState.rover.x, fixture.state.guest.rover.x);
  assert.notEqual(JSON.stringify(fixture.wrapper), before);
});

check('G05B2-RESEARCH-STORE-003', 'long retained gestures are preserved exactly and unsupported ranges fail instead of being truncated', () => {
  for (const [holdTicks, expectedDuration] of [[100, 5050], [599, 30000]]) {
    const fixture = completedGesture(0);
    const up = fixture.state.operations.find(item => item.operation_id === 'player-w-up');
    up.created_tick = fixture.downTick + holdTicks;
    fixture.state.tick = up.created_tick + 2;
    fixture.wrapper.tick = fixture.state.tick;
    const record = createInputResearchRecord(fixture.wrapper, fixture.gestureId, {contextId: `long-record-${holdTicks}`});
    assert.equal(record.sourceGesture.holdDurationMs, holdTicks * 50);
    assert.equal(record.parameters.holdDurationMs, holdTicks * 50);
    assert.equal(record.parameters.durationMs, expectedDuration);
  }
  const fixture = completedGesture(0);
  fixture.state.operations.find(item => item.operation_id === 'player-w-up').created_tick = fixture.downTick + 600;
  assert.throws(() => createInputResearchRecord(fixture.wrapper, fixture.gestureId), /durationMs|holdDurationMs/);
});

check('G05B2-RESEARCH-STORE-004', 'execution admission requires the same research question, player gesture and cloned initial state', () => {
  const fixture = recordFixture();
  const experiment = runInputResearchExperiment({experimentId: 'experiment-valid', initialState: fixture.record.initialState, parameters: fixture.record.parameters});
  const updated = appendInputResearchExecution(fixture.record, experiment, 'initial hypothesis');
  assert.equal(updated.executions.length, 1);
  assert.equal(updated.selectedExperimentId, 'experiment-valid');
  assert.equal(updated.hypothesis, 'initial hypothesis');
  assert.deepEqual(updated.parameters, experiment.parameters);
  const wrongGesture = structuredClone(experiment);
  wrongGesture.inputSequence[0].gestureId = 'another-player-gesture';
  assert.throws(() => appendInputResearchExecution(fixture.record, wrongGesture), /gesture/);
  const wrongPose = runInputResearchExperiment({experimentId: 'experiment-other-pose', initialState: {...fixture.record.initialState, rover: {...fixture.record.initialState.rover, x: fixture.record.initialState.rover.x + 1}}, parameters: fixture.record.parameters});
  assert.throws(() => appendInputResearchExecution(fixture.record, wrongPose), /initial Rover pose/);
  const wrongQuestion = {...experiment, researchQuestionId: 'OTHER-QUESTION'};
  assert.throws(() => appendInputResearchExecution(fixture.record, wrongQuestion), /research question/);
});

check('G05B2-RESEARCH-STORE-005', 'player conclusions bind to the selected experiment and never set personal cognition', () => {
  const fixture = recordFixture();
  assert.throws(() => saveInputResearchConclusion(fixture.record, 'too early'), /run or restore/);
  let record = fixture.record;
  for (const id of ['experiment-one', 'experiment-two']) {
    const experiment = runInputResearchExperiment({experimentId: id, initialState: record.initialState, parameters: record.parameters});
    record = appendInputResearchExecution(record, experiment);
  }
  record = saveInputResearchConclusion(record, 'Second result supports only this model condition.');
  record.selectedExperimentId = 'experiment-one';
  record = saveInputResearchConclusion(record, 'First result is reviewed separately.');
  assert.equal(record.conclusions['experiment-one'], 'First result is reviewed separately.');
  assert.equal(record.conclusions['experiment-two'], 'Second result supports only this model condition.');
  assert.deepEqual(record.personalCoverage, {state: 'not_assessed_by_player', assessedBy: null, aiMayNotSet: true});
});

check('G05B2-RESEARCH-STORE-006', 'storage roundtrip restores records and re-execution keeps the original snapshot tick without adding an execution by itself', () => {
  const fixture = executedRecord('roundtrip-record');
  const storage = new MemoryStorage();
  writeInputResearchRecord(fixture.record, storage);
  const restored = readInputResearchBook(storage);
  assert.equal(restored.records.length, 1);
  assert.deepEqual(restored.recoveryWarnings, []);
  const record = restored.records[0];
  assert.equal(record.executions.length, 1);
  assert.equal(record.selectedExperimentId, 'experiment-initial');
  assert.equal(record.initialState.sourceWorldTick, fixture.state.tick);
  assert.equal(record.conclusions && typeof record.conclusions, 'object');
  const replay = runInputResearchExperiment({experimentId: 'experiment-after-reload', initialState: record.initialState, parameters: record.parameters});
  assert.equal(replay.initialState.sourceWorldTick, fixture.state.tick);
  assert.equal(readInputResearchBook(storage).records[0].executions.length, 1);
  assert.equal(replay.x11Executed, false);
});

check('G05B2-RESEARCH-STORE-007', 'corrupt books and invalid records produce recovery warnings instead of valid-looking experiments', () => {
  const storage = new MemoryStorage();
  storage.setItem(INPUT_RESEARCH_STORAGE_KEY, '{not json');
  assert.deepEqual(readInputResearchBook(storage), {records: [], recoveryWarnings: ['discarded_invalid_research_book']});
  const valid = recordFixture('valid-record').record;
  const invalid = {...recordFixture('broken-record').record, sourceGesture: {...recordFixture('unused-record').record.sourceGesture, holdDurationMs: 125}};
  storage.setItem(INPUT_RESEARCH_STORAGE_KEY, JSON.stringify({schemaVersion: 'ctp_world.g05b2-input-research-book.v1', records: [invalid, valid]}));
  const recovered = readInputResearchBook(storage);
  assert.equal(recovered.records.length, 1);
  assert.equal(recovered.records[0].contextId, 'valid-record');
  assert.deepEqual(recovered.recoveryWarnings, ['discarded_invalid_record:broken-record']);
});

check('G05B2-RESEARCH-STORE-008', 'restoration filters foreign or differently initialized executions and never selects a dropped result', () => {
  const fixture = executedRecord('execution-filter-record');
  const storage = new MemoryStorage();
  writeInputResearchRecord(fixture.record, storage);
  const book = JSON.parse(storage.getItem(INPUT_RESEARCH_STORAGE_KEY));
  const foreign = structuredClone(fixture.experiment);
  foreign.experimentId = 'experiment-foreign';
  foreign.inputSequence[0].gestureId = 'foreign-gesture';
  const otherPose = structuredClone(fixture.experiment);
  otherPose.experimentId = 'experiment-other-pose';
  otherPose.initialState.rover.x += 1;
  book.records[0].executions.push(foreign, otherPose);
  book.records[0].selectedExperimentId = 'experiment-foreign';
  storage.setItem(INPUT_RESEARCH_STORAGE_KEY, JSON.stringify(book));
  const restored = readInputResearchBook(storage).records[0];
  assert.deepEqual(restored.executions.map(item => item.experimentId), ['experiment-initial']);
  assert.equal(restored.selectedExperimentId, 'experiment-initial');
});

check('G05B2-RESEARCH-STORE-009', 'record and execution histories retain only the latest eight actual entries', () => {
  let fixture = recordFixture('capped-executions');
  for (let index = 0; index < 10; index += 1) {
    const experiment = runInputResearchExperiment({experimentId: `experiment-${index}`, initialState: fixture.record.initialState, parameters: fixture.record.parameters});
    fixture.record = appendInputResearchExecution(fixture.record, experiment);
  }
  assert.equal(fixture.record.executions.length, 8);
  assert.deepEqual(fixture.record.executions.map(item => item.experimentId), Array.from({length: 8}, (_, index) => `experiment-${index + 2}`));
  const storage = new MemoryStorage();
  for (let index = 0; index < 10; index += 1) {
    const record = createInputResearchRecord(fixture.wrapper, fixture.gestureId, {contextId: `record-${index}`, now: `2026-12-02T18:10:${String(index).padStart(2, '0')}.000Z`});
    writeInputResearchRecord(record, storage);
  }
  const restored = readInputResearchBook(storage);
  assert.equal(restored.records.length, 8);
  assert.equal(restored.records[0].contextId, 'record-9');
  assert.equal(restored.records.at(-1).contextId, 'record-2');
});

check('G05B2-RESEARCH-STORE-010', 'storage denial and write failure remain explicit errors rather than successful persistence', () => {
  const fixture = recordFixture('storage-failure-record');
  const storage = new MemoryStorage();
  storage.failReads = true;
  assert.deepEqual(readInputResearchBook(storage), {records: [], recoveryWarnings: ['storage_unavailable']});
  storage.failReads = false;
  storage.failWrites = true;
  assert.throws(() => writeInputResearchRecord(fixture.record, storage), /quota exceeded/);
  assert.throws(() => writeInputResearchRecord(fixture.record, null), /storage_unavailable/);
});

const sourcePaths = ['game/input_research_model.js', 'game/input_research_store.js', 'game/rover_model.js', 'tools/test_g05b2_input_research_store.mjs'];
report.source_files = sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')}));
report.git_commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
report.git_worktree_dirty = Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim());
report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
report.result = report.summary.failed === 0 ? 'passed' : 'failed';
if (emitReport) {
  mkdirSync(output, {recursive: true});
  writeFileSync(resolve(output, 'input_research_store.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({result: report.result, summary: report.summary, failures: report.checks.filter(item => !item.passed), ...(emitReport ? {report: 'reports/g0.5b2/input_research_store.json'} : {})}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
