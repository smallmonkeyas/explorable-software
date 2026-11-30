import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  ROVER_LIMITS,
  ROVER_SITES,
  advanceRover,
  connectRover,
  createRoverState,
  disconnectRover,
  presentRoverFrame,
  restoreRoverState,
  submitRoverInput
} from '../game/rover_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5');
mkdirSync(output, {recursive: true});
function bindEvidence(sourcePaths) {
  const snapshot = createHash('sha256');
  const files = sourcePaths.map(path => {
    const sha256 = createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex');
    snapshot.update(`${path}\0${sha256}\n`);
    return {path, sha256};
  });
  return {
    git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
    git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
    source_snapshot_sha256: snapshot.digest('hex'),
    source_files: files
  };
}
const report = {
  schema_version: 'ctp_world.g05-rover-model.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  production_ctp_video_verified: false,
  h264_verified: false,
  human_playtest: 'not_performed_automation_cannot_judge_fun',
  checks: []
};
const checks = [
  ['G05-MODEL-001', 'connection joins Input and Display with explicit multi-parent causality', () => {
    const fixture = readyFixture();
    const ready = fixture.events.find(event => event.type === 'rover_session_ready');
    const inputReady = fixture.events.find(event => event.type === 'input_channel_ready');
    const displayReady = fixture.events.find(event => event.type === 'display_channel_ready');
    assert.equal(ready.causal_event_ids.length, 2);
    assert.deepEqual(new Set(ready.causal_event_ids), new Set([inputReady.event_id, displayReady.event_id]));
    assert.equal(ready.evidence_class, 'simulation_model');
  }],
  ['G05-MODEL-002', 'initial Client image requires delivery and explicit presentation acknowledgement', () => {
    const state = createRoverState();
    const events = [];
    const payloads = new Map();
    let tick = 0;
    assert.ok(connectRover(state, tick, 'connect-initial', 'session-initial', event => events.push(event)));
    while (state.client.display_state !== 'delivered' && tick < 20) tickFixture(state, ++tick, events, payloads, false);
    const frameId = state.client.frame_id;
    assert.ok(frameId);
    assert.equal(state.client.bitmap_resident, false);
    assert.ok(!events.some(event => event.type === 'client_view_presented'));
    assert.ok(presentRoverFrame(state, tick, frameId, event => events.push(event)));
    assert.equal(state.client.presented_frame_id, frameId);
    assert.equal(state.client.bitmap_resident, true);
    assert.ok(events.some(event => event.type === 'client_view_presented' && event.frame_id === frameId));
  }],
  ['G05-MODEL-003', 'key acceptance causes neither local Client echo nor immediate Guest mutation', () => {
    const fixture = readyFixture();
    const before = structuredClone(fixture.state.guest);
    const clientFrame = fixture.state.client.frame_id;
    assert.ok(submitRoverInput(fixture.state, fixture.tick, 'input-no-echo', keyAction('KeyW', 'down', 'gesture-no-echo'), event => fixture.events.push(event)));
    assert.deepEqual(fixture.state.guest, before);
    assert.equal(fixture.state.client.frame_id, clientFrame);
    tickFixture(fixture.state, ++fixture.tick, fixture.events, fixture.payloads);
    assert.equal(fixture.state.guest.held_controls.KeyW, false);
    tickFixture(fixture.state, ++fixture.tick, fixture.events, fixture.payloads);
    assert.equal(fixture.state.guest.held_controls.KeyW, true);
  }],
  ['G05-MODEL-004', 'held W produces fixed-tick continuous motion and key up stops it', () => {
    const fixture = readyFixture();
    press(fixture, 'KeyW', 'gesture-move');
    const start = {...fixture.state.guest.rover};
    run(fixture, 6);
    const moved = {...fixture.state.guest.rover};
    assert.ok(Math.hypot(moved.x - start.x, moved.y - start.y) > 0.5);
    release(fixture, 'KeyW', 'gesture-move');
    const stopped = {...fixture.state.guest.rover};
    run(fixture, 5);
    assert.equal(fixture.state.guest.rover.x, stopped.x);
    assert.equal(fixture.state.guest.rover.y, stopped.y);
    assert.equal(fixture.state.guest.rover.speed, 0);
  }],
  ['G05-MODEL-005', 'duplicate down and unmatched up are rejected without corrupting gesture identity', () => {
    const fixture = readyFixture();
    const action = keyAction('KeyW', 'down', 'gesture-unique');
    assert.ok(submitRoverInput(fixture.state, fixture.tick, 'input-unique-down', action));
    assert.equal(submitRoverInput(fixture.state, fixture.tick, 'input-repeat-down', action), false);
    assert.equal(submitRoverInput(fixture.state, fixture.tick, 'input-wrong-up', keyAction('KeyW', 'up', 'gesture-wrong')), false);
    assert.equal(fixture.state.operations.length, 2);
    assert.ok(submitRoverInput(fixture.state, fixture.tick, 'input-unique-up', keyAction('KeyW', 'up', 'gesture-unique')));
  }],
  ['G05-MODEL-006', 'simultaneous steering and throttle remain independent model inputs', () => {
    const fixture = readyFixture();
    press(fixture, 'KeyW', 'gesture-w');
    press(fixture, 'KeyA', 'gesture-a');
    const heading = fixture.state.guest.rover.heading;
    const x = fixture.state.guest.rover.x;
    run(fixture, 4);
    assert.notEqual(fixture.state.guest.rover.heading, heading);
    assert.notEqual(fixture.state.guest.rover.x, x);
    release(fixture, 'KeyW', 'gesture-w');
    release(fixture, 'KeyA', 'gesture-a');
  }],
  ['G05-MODEL-007', 'Client revision can genuinely lag behind the independently advancing Guest', () => {
    const fixture = readyFixture();
    fixture.state.model_policy.display_delivery_ticks = 10;
    fixture.state.model_policy.frame_interval_ticks = 1;
    press(fixture, 'KeyW', 'gesture-lag');
    const originalClientFrame = fixture.state.client.frame_id;
    run(fixture, 4);
    assert.ok(fixture.state.guest.revision > fixture.state.client.revision);
    assert.equal(fixture.state.client.frame_id, originalClientFrame);
    assert.ok(fixture.state.queues.display.length > 0);
    release(fixture, 'KeyW', 'gesture-lag');
  }],
  ['G05-MODEL-008', 'Display queue enforces capacity and records backpressure instead of growing forever', () => {
    const fixture = readyFixture();
    fixture.state.model_policy.display_delivery_ticks = 12;
    fixture.state.model_policy.frame_interval_ticks = 1;
    press(fixture, 'KeyW', 'gesture-pressure');
    run(fixture, 30);
    assert.ok(fixture.state.queues.display.length <= ROVER_LIMITS.display_queue);
    assert.ok(fixture.state.metrics.backpressure_skipped > 0);
    assert.ok(fixture.events.some(event => event.type === 'display_frame_backpressure' && event.queue_depth === ROVER_LIMITS.display_queue));
    release(fixture, 'KeyW', 'gesture-pressure');
  }],
  ['G05-MODEL-009', 'Guest discovery does not enter Client findings before its Frame is delivered', () => {
    const fixture = readyFixture();
    placeAtSite(fixture.state, 'moss_hollow');
    submitRoverInput(fixture.state, fixture.tick, 'input-scan-first', keyAction('Space', 'down', 'gesture-scan-first'), event => fixture.events.push(event));
    let observedGuestOnly = false;
    for (let count = 0; count < 40 && !fixture.state.guest.discoveries.includes('moss_hollow'); count += 1) {
      tickFixture(fixture.state, ++fixture.tick, fixture.events, fixture.payloads, false);
      if (fixture.state.guest.discoveries.includes('moss_hollow') && !fixture.state.client.findings.includes('moss_hollow')) observedGuestOnly = true;
    }
    assert.ok(observedGuestOnly);
    while (!fixture.state.client.presented_findings.includes('moss_hollow') && fixture.tick < 60) tickFixture(fixture.state, ++fixture.tick, fixture.events, fixture.payloads);
    assert.ok(fixture.state.client.presented_findings.includes('moss_hollow'));
    assert.equal(fixture.state.goal.site_id, 'moss_hollow');
    assert.ok(fixture.events.some(event => event.type === 'business_goal_achieved'));
  }],
  ['G05-MODEL-010', 'both exploration sites can be completed in reverse order with persistent useful outcomes', () => {
    const fixture = readyFixture();
    scanSite(fixture, 'wind_tablet', 'wind-first');
    scanSite(fixture, 'moss_hollow', 'moss-second');
    assert.deepEqual(new Set(fixture.state.client.presented_findings), new Set(['wind_tablet', 'moss_hollow']));
    assert.equal(fixture.state.goal.site_id, 'wind_tablet');
    assert.ok(fixture.state.guest.discoveries.includes('wind_tablet'));
    assert.ok(fixture.state.guest.discoveries.includes('moss_hollow'));
  }],
  ['G05-MODEL-011', 'scan interruption releases progress without granting a discovery', () => {
    const fixture = readyFixture();
    placeAtSite(fixture.state, 'moss_hollow');
    press(fixture, 'Space', 'gesture-short-scan');
    run(fixture, 5);
    assert.ok(fixture.state.guest.scan.progress > 0);
    release(fixture, 'Space', 'gesture-short-scan');
    run(fixture, 1);
    assert.equal(fixture.state.guest.scan.progress, 0);
    assert.ok(!fixture.state.guest.discoveries.includes('moss_hollow'));
  }],
  ['G05-MODEL-012', 'disconnect clears held input and terminates every unfinished operation independently', () => {
    const fixture = readyFixture();
    submitRoverInput(fixture.state, fixture.tick, 'input-pending-disconnect', keyAction('KeyW', 'down', 'gesture-pending-disconnect'), event => fixture.events.push(event));
    const pendingId = 'input-pending-disconnect';
    assert.ok(disconnectRover(fixture.state, ++fixture.tick, 'disconnect-test', event => fixture.events.push(event)));
    const pending = fixture.state.operations.find(operation => operation.operation_id === pendingId);
    assert.equal(pending.status, 'terminated');
    assert.equal(pending.terminal_reason, 'session_disconnected');
    assert.equal(fixture.state.guest.held_controls.KeyW, false);
    assert.equal(fixture.state.queues.input.length, 0);
    assert.equal(fixture.state.queues.display.length, 0);
    assert.ok(fixture.events.some(event => event.type === 'operation_terminated' && event.operation_id === pendingId));
  }],
  ['G05-MODEL-013', 'restore clears transient input and bitmap residency, then generates a new Frame and accepts new input', () => {
    const fixture = readyFixture();
    press(fixture, 'KeyW', 'gesture-before-save');
    run(fixture, 3);
    const saved = JSON.parse(JSON.stringify(fixture.state));
    const oldFrame = saved.client.frame_id;
    const restored = restoreRoverState(saved);
    const events = [];
    const payloads = new Map();
    assert.ok(Object.values(restored.guest.held_controls).every(value => value === false));
    assert.equal(restored.queues.input.length, 0);
    assert.equal(restored.queues.display.length, 0);
    assert.equal(restored.client.bitmap_resident, false);
    assert.equal(restored.recovery.restored, true);
    assert.equal(presentRoverFrame(restored, fixture.tick, oldFrame), false);
    let tick = fixture.tick;
    while (restored.client.display_state !== 'delivered' && tick < fixture.tick + 10) tickFixture(restored, ++tick, events, payloads, false);
    assert.notEqual(restored.client.frame_id, oldFrame);
    assert.ok(presentRoverFrame(restored, tick, restored.client.frame_id, event => events.push(event)));
    assert.ok(submitRoverInput(restored, tick, 'input-after-restore', keyAction('KeyW', 'down', 'gesture-after-restore'), event => events.push(event)));
    assert.ok(!JSON.stringify(saved).includes('"bitmap":'));
  }],
  ['G05-MODEL-014', 'bounded history preserves the causal ancestry of every retained operation', () => {
    const fixture = readyFixture();
    press(fixture, 'KeyW', 'gesture-history-w');
    press(fixture, 'KeyA', 'gesture-history-a');
    run(fixture, 600);
    assert.ok(fixture.state.events.length <= ROVER_LIMITS.events);
    assert.ok(fixture.state.operations.length <= ROVER_LIMITS.operations);
    const byId = new Map(fixture.state.events.map(event => [event.event_id, event]));
    const visited = new Set();
    function assertAncestry(id) {
      if (!id || visited.has(id)) return;
      visited.add(id);
      const event = byId.get(id);
      assert.ok(event, `missing causal event ${id}`);
      for (const parent of event.causal_event_ids) assertAncestry(parent);
    }
    for (const operation of fixture.state.operations) assertAncestry(operation.last_event_id);
  }],
  ['G05-MODEL-015', 'malformed identities, unsupported keys and invalid phases are rejected', () => {
    const fixture = readyFixture();
    const count = fixture.state.operations.length;
    assert.equal(submitRoverInput(fixture.state, fixture.tick, '', keyAction('KeyW', 'down', 'gesture-invalid')), false);
    assert.equal(submitRoverInput(fixture.state, fixture.tick, 'input-invalid-code', keyAction('KeyX', 'down', 'gesture-invalid')), false);
    assert.equal(submitRoverInput(fixture.state, fixture.tick, 'input-invalid-phase', keyAction('KeyW', 'hold', 'gesture-invalid')), false);
    assert.equal(fixture.state.operations.length, count);
  }]
];

function keyAction(code, phase, gestureId) {
  return {code, phase, gesture_id: gestureId, reason: 'model_test'};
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
  assert.ok(connectRover(state, tick, 'connect-fixture', 'session-fixture', event => events.push(event)));
  while (!state.client.presented_frame_id && tick < 20) tickFixture(state, ++tick, events, payloads);
  assert.equal(state.session.state, 'ready');
  assert.ok(state.client.presented_frame_id);
  return {state, events, payloads, tick};
}

function run(fixture, count) {
  for (let index = 0; index < count; index += 1) tickFixture(fixture.state, ++fixture.tick, fixture.events, fixture.payloads);
}

function press(fixture, code, gesture) {
  assert.ok(submitRoverInput(fixture.state, fixture.tick, `input-${gesture}-down`, keyAction(code, 'down', gesture), event => fixture.events.push(event)));
  run(fixture, 2);
}

function release(fixture, code, gesture) {
  assert.ok(submitRoverInput(fixture.state, fixture.tick, `input-${gesture}-up`, keyAction(code, 'up', gesture), event => fixture.events.push(event)));
  run(fixture, 2);
}

function placeAtSite(state, siteId) {
  const site = ROVER_SITES.find(item => item.id === siteId);
  assert.ok(site);
  state.guest.rover.x = site.x;
  state.guest.rover.y = site.y;
  state.guest.rover.speed = 0;
}

function scanSite(fixture, siteId, stem) {
  placeAtSite(fixture.state, siteId);
  press(fixture, 'Space', `gesture-${stem}`);
  for (let count = 0; count < 45 && !fixture.state.client.presented_findings.includes(siteId); count += 1) run(fixture, 1);
  assert.ok(fixture.state.client.presented_findings.includes(siteId), `${siteId} was not presented`);
  release(fixture, 'Space', `gesture-${stem}`);
}

for (const [id, name, test] of checks) {
  try {
    test();
    report.checks.push({id, name, passed: true});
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
Object.assign(report, bindEvidence([
  'game/rover_model.js',
  'tools/test_rover_model.mjs'
]));
report.generated_at = new Date().toISOString();
writeFileSync(resolve(output, 'rover_model.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({result: report.result, summary: report.summary, failures: report.checks.filter(check => !check.passed), report: 'reports/g0.5/rover_model.json'}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
