import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  buildInputResearchSequence,
  createInputResearchInitialState,
  INPUT_RESEARCH_DEFAULTS,
  normalizeInputResearchParameters,
  runInputResearchExperiment
} from '../game/input_research_model.js';
import {advanceRover, connectRover, createRoverState, presentRoverFrame, submitRoverInput} from '../game/rover_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b2');
const emitReport = process.env.G05B2_RESEARCH_NO_REPORT !== '1';
const report = {
  schema_version: 'ctp_world.g05b2-input-research-model-regression.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'executable_hypothesis_model_regression',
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
  assert.ok(connectRover(state, tick, 'research-connect', 'research-session', event => events.push(event)));
  while (!state.client.presented_frame_id && tick < 20) {
    tick += 1;
    advanceRover(state, tick, event => events.push(event), ({frame}) => ({renderer: 'metadata_only_test', payload_registered: true, frame_id: frame.frame_id}));
    for (const event of events.filter(item => item.tick === tick && item.type === 'display_frame_delivered' && !item.presentation_acknowledged)) {
      if (presentRoverFrame(state, tick, event.frame_id, presented => events.push(presented))) event.presentation_acknowledged = true;
    }
  }
  state.tick = tick;
  return state;
}

function closePose(actual, expected, label) {
  for (const key of ['x', 'y', 'heading', 'speed']) assert.ok(Math.abs(actual[key] - expected[key]) < 1e-9, `${label}.${key}: ${actual[key]} != ${expected[key]}`);
}

check('G05B2-RESEARCH-MODEL-001', 'default experiment actually executes cloned worlds and computes a trajectory difference', () => {
  const experiment = runInputResearchExperiment({experimentId: 'default-difference'});
  assert.equal(experiment.result, 'completed');
  assert.deepEqual(experiment.worlds.A.trajectory.map(item => item.timeMs), experiment.worlds.B.trajectory.map(item => item.timeMs));
  assert.ok(experiment.worlds.A.metrics.pathLength > 0);
  assert.equal(experiment.worlds.B.metrics.pathLength, 0);
  assert.ok(experiment.comparison.maxPositionSeparation > 0);
  assert.equal(experiment.comparison.firstTrajectoryDivergenceMs, 100);
  assert.equal(experiment.comparison.comparisonClass, 'computed_from_actually_executed_model_samples');
  assert.deepEqual(experiment.inputSequence, buildInputResearchSequence(experiment.parameters));
  return {pathA: experiment.worlds.A.metrics.pathLength, pathB: experiment.worlds.B.metrics.pathLength, comparison: experiment.comparison};
});

check('G05B2-RESEARCH-MODEL-002', 'strategy B emits the statically derived immediate release and later extra release only as hypotheses', () => {
  const experiment = runInputResearchExperiment({parameters: {repeatEnabled: false}});
  const requests = experiment.worlds.B.injectionRequests;
  assert.equal(new Set(experiment.inputSequence.map(item => item.inputId)).size, experiment.inputSequence.length);
  assert.deepEqual(experiment.inputSequence.map(item => item.sequence), [1, 2]);
  assert.deepEqual(requests.map(item => item.type), ['XCB_KEY_PRESS', 'XCB_KEY_RELEASE', 'XCB_KEY_RELEASE']);
  assert.ok(requests.every(item => item.requestClass.includes('not_executed') && item.target === 'focus_and_grab_unspecified'));
  assert.equal(experiment.worlds.B.metrics.redundantReleaseCount, 1);
  assert.ok(experiment.worlds.B.applicationEvents.every(item => item.evidenceClass.includes('hypothetical')));
  assert.equal(experiment.x11Executed, false);
  assert.equal(experiment.realCtpInputChainExecuted, false);
});

check('G05B2-RESEARCH-MODEL-003', 'strategy A reproduces the unchanged real Rover movement and two-tick queue policy without browser repeats', () => {
  const state = readyRover();
  const base = state.tick;
  const initialState = {tick: base, rover: structuredClone(state)};
  const parameters = normalizeInputResearchParameters({repeatEnabled: false});
  const experiment = runInputResearchExperiment({initialState, parameters});
  const before = JSON.stringify(state);
  assert.ok(submitRoverInput(state, base, 'research-w-down', {code: 'KeyW', phase: 'down', gesture_id: 'research-w-gesture-1'}));
  for (let tick = 0; tick < parameters.durationMs / INPUT_RESEARCH_DEFAULTS.tickMs; tick += 1) {
    if (tick === 9) assert.ok(submitRoverInput(state, base + 9, 'research-w-up', {code: 'KeyW', phase: 'up', gesture_id: 'research-w-gesture-1'}));
    advanceRover(state, base + tick + 1, null, ({frame}) => ({renderer: 'metadata_only_test', payload_registered: true, frame_id: frame.frame_id}));
    closePose(state.guest.rover, experiment.worlds.A.trajectory[tick].rover, `tick-${tick + 1}`);
  }
  assert.equal(JSON.stringify(state) === before, false);
  closePose(state.guest.rover, experiment.worlds.A.finalState.rover, 'final');
  return {samplesCompared: experiment.worlds.A.trajectory.length, final: experiment.worlds.A.finalState.rover};
});

check('G05B2-RESEARCH-MODEL-004', 'repeat switches and intervals change executed event streams instead of a prewritten comparison', () => {
  const without = runInputResearchExperiment({parameters: {repeatEnabled: false}});
  const withRepeats = runInputResearchExperiment({parameters: {repeatEnabled: true, repeatIntervalMs: 100}});
  assert.equal(without.inputSequence.length, 2);
  assert.equal(withRepeats.inputSequence.length, 6);
  assert.equal(without.worlds.B.metrics.pressCount, 1);
  assert.equal(withRepeats.worlds.B.metrics.pressCount, 5);
  assert.equal(withRepeats.worlds.A.metrics.pressCount, 1);
  assert.equal(withRepeats.worlds.A.metrics.repeatInputsConsumed, 4);
  assert.ok(Math.abs(without.worlds.A.finalState.rover.x - withRepeats.worlds.A.finalState.rover.x) < 1e-9);
});

check('G05B2-RESEARCH-MODEL-005', 'consumption policy is a real experimental variable with pending and delayed input effects', () => {
  const parameters = {durationMs: 500, holdDurationMs: 450, repeatEnabled: false};
  const delayed = runInputResearchExperiment({parameters: {...parameters, consumptionMode: 'fifo_delay'}});
  const immediate = runInputResearchExperiment({parameters: {...parameters, consumptionMode: 'immediate'}});
  assert.equal(delayed.worlds.A.pendingInputIds.length, 1);
  assert.equal(immediate.worlds.A.pendingInputIds.length, 0);
  assert.notEqual(delayed.worlds.A.applicationEvents[0].timeMs, immediate.worlds.A.applicationEvents[0].timeMs);
  assert.notDeepEqual(delayed.worlds.A.trajectory.map(item => item.rover), immediate.worlds.A.trajectory.map(item => item.rover));
  assert.ok(Math.abs(delayed.worlds.A.metrics.pathLength - immediate.worlds.A.metrics.pathLength) < 1e-9);
  assert.deepEqual(delayed.inputSequence, immediate.inputSequence);
  assert.ok(delayed.virtualTimeContract.serviceDelayRule.includes('inputServiceTicks'));
});

check('G05B2-RESEARCH-MODEL-006', 'latest-only and bounded queue policies record actual drops rather than hiding them', () => {
  const latest = runInputResearchExperiment({parameters: {consumptionMode: 'latest_only', consumePerTick: 1, inputServiceTicks: 8, repeatIntervalMs: 25}});
  assert.ok(latest.worlds.A.drops.some(item => item.reason === 'latest_only_coalesced'));
  assert.ok(latest.worlds.B.drops.some(item => item.reason === 'latest_only_coalesced'));
  const bounded = runInputResearchExperiment({parameters: {queueCapacity: 2, inputServiceTicks: 8, repeatIntervalMs: 10}});
  assert.ok(bounded.worlds.A.drops.some(item => item.reason === 'queue_capacity'));
  assert.equal(bounded.worlds.A.metrics.maxQueueDepth <= 2, true);
});

check('G05B2-RESEARCH-MODEL-007', 'zero-duration hold is an executed counterexample to a universal terminal-pose difference claim', () => {
  const experiment = runInputResearchExperiment({parameters: {holdDurationMs: 0, repeatEnabled: true}});
  assert.equal(experiment.comparison.finalPoseEqual, true);
  assert.equal(experiment.comparison.universalTerminalDifferenceClaimFalsified, true);
  assert.equal(experiment.worlds.A.metrics.pathLength, 0);
  assert.equal(experiment.worlds.B.metrics.pathLength, 0);
  assert.deepEqual(experiment.inputSequence.map(item => [item.inputId, item.phase, item.scheduledTimeMs]), [
    ['research-input-1', 'down', 0],
    ['research-input-2', 'up', 0]
  ]);
  assert.equal(experiment.worlds.B.metrics.releaseCount, 2);
  assert.equal(experiment.worlds.B.metrics.redundantReleaseCount, 1);
});

check('G05B2-RESEARCH-MODEL-008', 'an explicit press-impulse application hypothesis falsifies the claim that strategy B can never move', () => {
  const experiment = runInputResearchExperiment({parameters: {pressImpulseMs: 120, repeatEnabled: true}});
  assert.ok(experiment.worlds.B.metrics.pathLength > 0);
  assert.ok(experiment.worlds.B.metrics.activeMotionTicks > 0);
  assert.ok(experiment.virtualTimeContract.movementRule.includes('pressImpulseMs'));
  assert.equal(experiment.evidencePartition.designMotive, 'not_evidenced_by_this_model');
});

check('G05B2-RESEARCH-MODEL-009', 'parameter validation rejects ambiguous time, queue and repeat contracts before execution', () => {
  const invalid = [
    {durationMs: 105},
    {holdDurationMs: 1000},
    {repeatEnabled: 'yes'},
    {repeatIntervalMs: 0},
    {consumptionMode: 'magic'},
    {queueCapacity: 1},
    {pressImpulseMs: -1}
  ];
  for (const overrides of invalid) assert.throws(() => normalizeInputResearchParameters(overrides));
  assert.equal(normalizeInputResearchParameters({durationMs: 30000, holdDurationMs: 29999}).durationMs, 30000);
  assert.throws(() => normalizeInputResearchParameters({durationMs: 30050, holdDurationMs: 29999}));
  assert.throws(() => normalizeInputResearchParameters({durationMs: 30000, holdDurationMs: 30000}));
  assert.equal(INPUT_RESEARCH_DEFAULTS.tickMs, 50);
});

check('G05B2-RESEARCH-MODEL-010', 'experiments do not mutate the source Rover snapshot or take ownership of its live queues', () => {
  const state = readyRover();
  const wrapper = {tick: state.tick, rover: state};
  const before = JSON.stringify(wrapper);
  const initial = createInputResearchInitialState(wrapper);
  const experiment = runInputResearchExperiment({initialState: wrapper});
  const replay = runInputResearchExperiment({initialState: initial});
  assert.equal(initial.sourceWorldTick, state.tick);
  assert.equal(replay.initialState.sourceWorldTick, state.tick);
  assert.deepEqual(replay.initialState, initial);
  assert.equal(JSON.stringify(wrapper), before);
  assert.deepEqual(experiment.initialState, initial);
  assert.equal(experiment.initialState.isolation, 'same_cloned_pose_with_released_w_and_no_live_queue_or_display_ownership');
  assert.equal(experiment.sharedApplicationRules.normalRoverBusinessCodeModified, false);
});

check('G05B2-RESEARCH-MODEL-011', 'identical conditions reproduce byte-identical experiment JSON and different conditions produce new results', () => {
  const state = readyRover();
  const options = {initialState: {tick: state.tick, rover: state}, experimentId: 'repeatable', parameters: {repeatIntervalMs: 125}};
  const first = runInputResearchExperiment(options);
  const second = runInputResearchExperiment(options);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
  const changed = runInputResearchExperiment({...options, experimentId: 'changed', parameters: {repeatIntervalMs: 150}});
  assert.notEqual(JSON.stringify(first.worlds), JSON.stringify(changed.worlds));
});

check('G05B2-RESEARCH-MODEL-012', 'knowledge, dynamic unknowns and player cognition remain separate', () => {
  const experiment = runInputResearchExperiment();
  assert.equal(experiment.researchQuestionId, 'G05B2-RQ-X11-W-001');
  assert.equal(experiment.knowledgeId, 'G05B1-K-X11-INPUT-001');
  assert.ok(experiment.evidencePartition.staticSourceFacts.length >= 2);
  assert.ok(experiment.evidencePartition.dynamicValidationRequired.length >= 2);
  assert.deepEqual(experiment.personalCoverage, {state: 'not_assessed_by_player', assessedBy: null, aiMayNotSet: true});
});

const sourcePaths = ['game/input_research_model.js', 'game/rover_model.js', 'tools/test_g05b2_input_research_model.mjs'];
report.source_files = sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')}));
report.git_commit = execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim();
report.git_worktree_dirty = Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim());
report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
report.result = report.summary.failed === 0 ? 'passed' : 'failed';
if (emitReport) {
  mkdirSync(output, {recursive: true});
  writeFileSync(resolve(output, 'input_research_model.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify({result: report.result, summary: report.summary, failures: report.checks.filter(item => !item.passed), ...(emitReport ? {report: 'reports/g0.5b2/input_research_model.json'} : {})}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
