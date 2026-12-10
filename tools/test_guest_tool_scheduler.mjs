import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  GUEST_TOOL_SCHEDULER_LIMITS,
  advanceGuestToolScheduler,
  createGuestToolSchedulerState,
  getGuestToolTask,
  receiveGuestToolLateCompletion,
  requestGuestToolCancellation,
  restoreGuestToolSchedulerState,
  submitGuestToolTask
} from '../game/guest_tool_scheduler.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/aurora');
mkdirSync(output, {recursive: true});
const sourcePaths = ['game/guest_tool_scheduler.js', 'tools/test_guest_tool_scheduler.mjs'];
const report = {
  schema_version: 'ctp_world.guest-tool-scheduler-model.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  checks: [],
  productionExecution: false,
  guestToolExecutorExecuted: false,
  realCtpInputChainExecuted: false,
  engineeringAcceptanceExecuted: false,
  human_playtest: 'not_performed'
};

function check(id, name, callback) {
  try {
    callback();
    report.checks.push({id, name, passed: true});
    console.log(`PASS ${id} ${name}`);
  } catch (error) {
    report.checks.push({id, name, passed: false, error: String(error.stack || error)});
    console.error(`FAIL ${id} ${name}`, error);
  }
}

function request(id, resourceId = 'linlan_archive_desk', payload = {noteId: `note-${id}`}, extra = {}) {
  return {requestId: id, resourceId, payload, durationTicks: 4, ...extra};
}

check('SCHED-001', 'same request identity merges canonical payloads and rejects conflicting work', () => {
  const state = createGuestToolSchedulerState();
  const first = submitGuestToolTask(state, 0, request('archive-note-001', 'linlan_archive_desk', {noteId: 'fern-001', sequence: 1}));
  const merged = submitGuestToolTask(state, 1, request('archive-note-001', 'linlan_archive_desk', {sequence: 1, noteId: 'fern-001'}, {origin: 'player'}));
  assert.equal(first.accepted, true);
  assert.equal(merged.accepted, true);
  assert.equal(merged.deduplicated, true);
  assert.equal(merged.task.playerAssisted, true);
  assert.equal(state.tasks.length, 1);
  assert.equal(state.events.filter(event => event.type === 'task_submitted').length, 1);
  const beforeConflict = JSON.stringify(merged.task);
  const conflict = submitGuestToolTask(state, 2, request('archive-note-001', 'linlan_archive_desk', {noteId: 'fern-002'}));
  assert.equal(conflict.accepted, false);
  assert.equal(conflict.reason, 'request_identity_conflict');
  assert.equal(JSON.stringify(conflict.task), beforeConflict);
  assert.equal(state.tasks.length, 1);
});

check('SCHED-002', 'independent resources run in parallel while one resource remains mutually exclusive', () => {
  const state = createGuestToolSchedulerState();
  submitGuestToolTask(state, 0, request('archive-note-001', 'linlan_archive_desk'));
  submitGuestToolTask(state, 0, request('archive-note-002', 'linlan_archive_desk'));
  submitGuestToolTask(state, 0, request('archive-note-003', 'greenhouse_note_desk'));
  advanceGuestToolScheduler(state, 0);
  assert.equal(getGuestToolTask(state, 'archive-note-001').status, 'running');
  assert.equal(getGuestToolTask(state, 'archive-note-002').status, 'queued');
  assert.equal(getGuestToolTask(state, 'archive-note-003').status, 'running');
  for (let tick = 1; tick <= 3; tick += 1) advanceGuestToolScheduler(state, tick);
  assert.equal(getGuestToolTask(state, 'archive-note-002').status, 'queued');
  const events = advanceGuestToolScheduler(state, 4);
  assert.equal(getGuestToolTask(state, 'archive-note-001').status, 'succeeded');
  assert.equal(getGuestToolTask(state, 'archive-note-002').startedTick, 4);
  assert.ok(events.some(event => event.type === 'task_succeeded' && event.requestId === 'archive-note-001'));
  assert.ok(events.some(event => event.type === 'task_started' && event.requestId === 'archive-note-002'));
});

check('SCHED-003', 'active capacity and global running capacity are bounded without creating rejected work', () => {
  const state = createGuestToolSchedulerState();
  for (let index = 0; index < GUEST_TOOL_SCHEDULER_LIMITS.maxActive; index += 1) {
    assert.equal(submitGuestToolTask(state, 0, request(`archive-capacity-${index}`, `desk-${index}`)).accepted, true);
  }
  const before = JSON.stringify(state.tasks);
  const rejected = submitGuestToolTask(state, 0, request('archive-capacity-overflow', 'desk-overflow'));
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.reason, 'queue_full');
  assert.equal(JSON.stringify(state.tasks), before);
  advanceGuestToolScheduler(state, 0);
  assert.equal(state.tasks.filter(task => task.status === 'running').length, GUEST_TOOL_SCHEDULER_LIMITS.maxRunning);
});

check('SCHED-004', 'a queued task can be cancelled immediately without acquiring a resource', () => {
  const state = createGuestToolSchedulerState();
  submitGuestToolTask(state, 0, request('archive-running-001'));
  submitGuestToolTask(state, 1, request('archive-queued-001'));
  advanceGuestToolScheduler(state, 1);
  const cancelled = requestGuestToolCancellation(state, 2, 'archive-queued-001');
  assert.equal(cancelled.accepted, true);
  assert.equal(cancelled.task.status, 'cancelled');
  assert.equal(cancelled.task.startedTick, null);
  assert.equal(cancelled.task.cancelAckTick, 2);
  assert.equal(state.events.find(event => event.eventId === cancelled.eventId).confirmation, 'not_started');
  advanceGuestToolScheduler(state, 3);
  assert.equal(getGuestToolTask(state, 'archive-queued-001').status, 'cancelled');
});

check('SCHED-005', 'running cancellation retains its resource until stop evidence and ignores late completion', () => {
  const state = createGuestToolSchedulerState();
  submitGuestToolTask(state, 0, request('archive-running-001', 'linlan_archive_desk', {noteId: 'fern-001'}, {durationTicks: 10}));
  submitGuestToolTask(state, 1, request('archive-following-001', 'linlan_archive_desk', {noteId: 'fern-002'}, {durationTicks: 6}));
  advanceGuestToolScheduler(state, 1);
  const requested = requestGuestToolCancellation(state, 2, 'archive-running-001');
  assert.equal(requested.task.status, 'cancel_requested');
  assert.equal(requested.task.cancelAckTick, 2 + GUEST_TOOL_SCHEDULER_LIMITS.cancelAckDelayTicks);
  assert.equal(requestGuestToolCancellation(state, 2, 'archive-running-001').deduplicated, true);
  advanceGuestToolScheduler(state, 3);
  assert.equal(getGuestToolTask(state, 'archive-running-001').status, 'cancel_requested');
  assert.equal(getGuestToolTask(state, 'archive-following-001').status, 'queued');
  const stopped = advanceGuestToolScheduler(state, 4);
  const cancelled = getGuestToolTask(state, 'archive-running-001');
  const following = getGuestToolTask(state, 'archive-following-001');
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.terminalTick, 4);
  assert.equal(following.startedTick, 4);
  assert.ok(following.startedTick >= cancelled.terminalTick);
  assert.ok(stopped.some(event => event.type === 'task_cancelled' && event.confirmation === 'executor_stop_acknowledged'));
  const terminalBefore = JSON.stringify(cancelled);
  const followingBefore = JSON.stringify(following);
  const late = receiveGuestToolLateCompletion(state, 5, 'archive-running-001', {status: 'succeeded', result: {output: 'duplicate'}});
  assert.equal(late.accepted, false);
  assert.equal(late.reason, 'terminal_immutable');
  assert.equal(JSON.stringify(getGuestToolTask(state, 'archive-running-001')), terminalBefore);
  assert.equal(JSON.stringify(getGuestToolTask(state, 'archive-following-001')), followingBefore);
  assert.equal(state.events.at(-1).type, 'late_completion_ignored');
  assert.equal(state.events.at(-1).resourceReleasedAgain, false);
  report.cancellation_trace = state.events.map(event => ({sequence: event.sequence, tick: event.tick, type: event.type, requestId: event.requestId}));
});

check('SCHED-006', 'success is committed once and repeated advancement cannot duplicate its result event', () => {
  const state = createGuestToolSchedulerState();
  submitGuestToolTask(state, 0, request('archive-note-success'));
  advanceGuestToolScheduler(state, 0);
  const events = advanceGuestToolScheduler(state, 4);
  assert.equal(events.filter(event => event.type === 'task_succeeded').length, 1);
  const task = getGuestToolTask(state, 'archive-note-success');
  const before = JSON.stringify(task);
  assert.equal(advanceGuestToolScheduler(state, 5).length, 0);
  assert.equal(state.events.filter(event => event.type === 'task_succeeded').length, 1);
  assert.equal(JSON.stringify(getGuestToolTask(state, 'archive-note-success')), before);
});

check('SCHED-007', 'save restore preserves pending cancellation and rejects forged success bindings', () => {
  const state = createGuestToolSchedulerState();
  submitGuestToolTask(state, 0, request('archive-running-restore', 'linlan_archive_desk', {noteId: 'fern-restore'}, {durationTicks: 10}));
  submitGuestToolTask(state, 1, request('archive-following-restore', 'linlan_archive_desk', {noteId: 'fern-following'}));
  advanceGuestToolScheduler(state, 1);
  requestGuestToolCancellation(state, 2, 'archive-running-restore');
  const restored = restoreGuestToolSchedulerState(structuredClone(state));
  assert.deepEqual(restored.recoveryWarnings, []);
  advanceGuestToolScheduler(restored, 3);
  assert.equal(getGuestToolTask(restored, 'archive-following-restore').status, 'queued');
  advanceGuestToolScheduler(restored, 4);
  assert.equal(getGuestToolTask(restored, 'archive-running-restore').status, 'cancelled');
  assert.equal(getGuestToolTask(restored, 'archive-following-restore').startedTick, 4);

  const forged = structuredClone(state);
  forged.tasks[0].status = 'succeeded';
  forged.tasks[0].terminalTick = 3;
  forged.tasks[0].result = {output: {noteId: 'forged-result'}};
  const recovered = restoreGuestToolSchedulerState(forged);
  assert.equal(getGuestToolTask(recovered, 'archive-running-restore'), null);
  assert.ok(recovered.recoveryWarnings.some(warning => warning.startsWith('discarded_invalid_task:archive-running-restore')));
});

check('SCHED-008', 'event identities remain monotonic beyond five digits and after restore', () => {
  const state = createGuestToolSchedulerState();
  state.nextEventSequence = 100000;
  submitGuestToolTask(state, 0, request('archive-large-sequence'));
  const events = advanceGuestToolScheduler(state, 0);
  assert.deepEqual(events.map(event => event.sequence), [100001]);
  assert.equal(events[0].eventId, 'scheduler-event-100001');
  const restored = restoreGuestToolSchedulerState({...structuredClone(state), nextEventSequence: 1});
  assert.equal(restored.nextEventSequence, 100002);
  const submitted = submitGuestToolTask(restored, 1, request('archive-after-restore'));
  assert.equal(submitted.eventId, 'scheduler-event-100002');
  assert.equal(restoreGuestToolSchedulerState(structuredClone(restored)).nextEventSequence, 100003);
});

check('SCHED-009', 'invalid payloads and ticks cannot create scheduler accounting', () => {
  const state = createGuestToolSchedulerState();
  assert.equal(submitGuestToolTask(state, 0, request('bad-payload', 'desk', {nested: {value: Number.NaN}})).reason, 'invalid_request');
  assert.equal(submitGuestToolTask(state, 0, request('x')).reason, 'invalid_request');
  assert.equal(submitGuestToolTask(state, 0, request('bad-duration', 'desk', {}, {durationTicks: 0})).reason, 'invalid_request');
  assert.equal(state.tasks.length, 0);
  assert.throws(() => advanceGuestToolScheduler(state, -1), /tick/);
  assert.throws(() => requestGuestToolCancellation(state, 1.5, 'missing'), /tick/);
  assert.equal(requestGuestToolCancellation(state, 0, 'missing').reason, 'unknown_request');
});

check('SCHED-010', 'terminal deduplication does not rewrite assistance metadata after completion', () => {
  const state = createGuestToolSchedulerState();
  submitGuestToolTask(state, 0, request('archive-terminal-assist'));
  advanceGuestToolScheduler(state, 0);
  advanceGuestToolScheduler(state, 4);
  const before = JSON.stringify(getGuestToolTask(state, 'archive-terminal-assist'));
  const duplicate = submitGuestToolTask(state, 5, request('archive-terminal-assist', 'linlan_archive_desk', {noteId: 'note-archive-terminal-assist'}, {origin: 'player'}));
  assert.equal(duplicate.accepted, true);
  assert.equal(duplicate.deduplicated, true);
  assert.equal(duplicate.task.status, 'succeeded');
  assert.equal(JSON.stringify(getGuestToolTask(state, 'archive-terminal-assist')), before);
});

report.passed = report.checks.filter(item => item.passed).length;
report.total = report.checks.length;
report.result = report.passed === report.total && report.total > 0 ? 'passed' : 'failed';
writeFileSync(resolve(output, 'scheduler.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`Guest Tool scheduler model: ${report.passed}/${report.total}; report=reports/aurora/scheduler.json`);
if (report.result !== 'passed') process.exitCode = 1;
