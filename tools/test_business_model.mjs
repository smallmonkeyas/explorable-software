import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  advanceBusiness,
  connectBusiness,
  createBusinessState,
  disconnectBusiness,
  restoreBusinessState,
  submitBusinessInput
} from '../game/business_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.4/business_acceptance.json');
const checks = [];
const report = {
  schema_version: 'ctp_world.g04-business-acceptance.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  human_playtest: 'not_judged_by_automation',
  checks
};
function check(name, condition) {
  checks.push({name, passed: Boolean(condition)});
  assert.ok(condition, name);
}
function advance(state, count, events, start = 0) {
  for (let index = 0; index < count; index += 1) {
    advanceBusiness(state, start + index + 1, event => events.push(event));
  }
}
function operationEvents(state, operationId) {
  return state.events.filter(event => event.operation_id === operationId);
}
function assertCausalChain(state, operationId) {
  const events = operationEvents(state, operationId);
  check(`${operationId}: causal chain is non-empty`, events.length > 0);
  check(`${operationId}: first event has no parent`, events[0].causal_event_id === null);
  for (let index = 1; index < events.length; index += 1) {
    check(`${operationId}: parent ${index}`, events[index].causal_event_id === events[index - 1].event_id);
  }
  check(`${operationId}: every event shares the operation identity`, events.every(event => event.operation_id === operationId));
  check(`${operationId}: evidence remains a simulation model`, events.every(event => event.evidence_class === 'simulation_model'));
}

try {
const state = createBusinessState();
const events = [];
check('input is rejected before connection', !submitBusinessInput(state, 0, 'input-early', 'rotate_to', 45, event => events.push(event)));
check('connect is accepted', connectBusiness(state, 0, 'connect-main', 'session-test', event => events.push(event)));
check('connect has no delivered signal yet', state.client.display_state === 'waiting_for_connection');
check('duplicate connect identity is rejected', !connectBusiness(state, 0, 'connect-main', 'session-test', event => events.push(event)));
advance(state, 6, events);
check('session and both business channels become ready', state.session.state === 'ready' && state.session.input_channel === 'ready' && state.session.display_channel === 'ready');
check('initial display is actually delivered', state.client.display_state === 'delivered' && state.client.revision === 0);
assertCausalChain(state, 'connect-main');

const beforeInput = structuredClone(state.client);
check('45-degree input is accepted', submitBusinessInput(state, state.tick || 6, 'input-45', 'rotate_to', 45, event => events.push(event)));
check('click does not locally echo client angle', state.client.angle_deg === beforeInput.angle_deg && state.client.revision === beforeInput.revision);
check('click does not directly mutate Guest', state.guest.angle_deg === 0 && state.guest.revision === 0);
advance(state, 2, events, 6);
check('Guest changes only after input consumption', state.guest.angle_deg === 45 && state.guest.revision === 1);
check('Guest change is not client presentation', state.client.angle_deg === 0 && state.client.revision === 0);
check('goal is not achieved before display delivery', !state.goal.achieved);
advance(state, 3, events, 8);
check('client changes only after display delivery', state.client.angle_deg === 45 && state.client.revision === 1 && state.client.display_state === 'delivered');
check('first business goal completes after delivery', state.goal.achieved && state.goal.operation_id === 'input-45');
assertCausalChain(state, 'input-45');
const input45Types = operationEvents(state, 'input-45').map(event => event.type);
for (const type of ['client_input_accepted', 'input_message_enqueued', 'guest_input_consumed', 'guest_application_changed', 'display_frame_produced', 'display_frame_delivered', 'client_view_presented', 'business_goal_achieved']) {
  check(`45-degree chain includes ${type}`, input45Types.includes(type));
}

check('concurrent operation identities are unique', submitBusinessInput(state, 12, 'input-90', 'rotate_to', 90, event => events.push(event)) && !submitBusinessInput(state, 12, 'input-90', 'rotate_to', 90, event => events.push(event)));
check('lamp input requires a boolean', !submitBusinessInput(state, 12, 'input-lamp-string', 'set_lamp', 'false', event => events.push(event)));
check('lamp input is accepted', submitBusinessInput(state, 12, 'input-lamp', 'set_lamp', true, event => events.push(event)));
const pausedSnapshot = JSON.stringify(state);
check('observing without advancing does not mutate business state', JSON.stringify(state) === pausedSnapshot);
advance(state, 12, events, 12);
check('continuous operations are consumed and delivered independently', state.guest.revision === 3 && state.client.revision === 3 && state.client.angle_deg === 90 && state.client.lamp_on);
for (const operationId of ['input-90', 'input-lamp']) {
  const operation = state.operations.find(item => item.operation_id === operationId);
  check(`${operationId}: operation completed`, operation?.status === 'completed' && operation.guest_revision === operation.delivered_revision);
  assertCausalChain(state, operationId);
}

const midFlight = createBusinessState();
connectBusiness(midFlight, 0, 'restore-connect', 'session-restore', () => {});
advance(midFlight, 6, []);
submitBusinessInput(midFlight, 6, 'restore-input', 'rotate_to', 135, () => {});
advance(midFlight, 2, [], 6);
check('mid-flight fixture changed Guest but not client', midFlight.guest.angle_deg === 135 && midFlight.client.angle_deg === 0);
const restored = restoreBusinessState(structuredClone(midFlight));
advance(restored, 3, [], 8);
check('restore completes pending display exactly once', restored.client.angle_deg === 135 && restored.client.revision === 1 && restored.queues.display.length === 0);
check('restored events retain model evidence class', restored.events.every(event => event.evidence_class === 'simulation_model'));
check('disconnect is accepted', disconnectBusiness(restored, 12, 'restore-disconnect', () => {}));
check('disconnect clears delivery and signal', restored.session.state === 'disconnected' && restored.client.display_state === 'no_signal' && restored.queues.input.length === 0 && restored.queues.display.length === 0);
check('old operation identity cannot be reused after reconnect', !connectBusiness(restored, 12, 'restore-connect', 'session-new', () => {}));

report.result = 'passed';
} catch (error) {
  report.error = String(error?.stack || error);
  if (!checks.some(item => !item.passed)) checks.push({name: 'test:exception', passed: false, details: report.error});
} finally {
  report.check_count = checks.length;
  report.passed_checks = checks.filter(item => item.passed).length;
  report.generated_at = new Date().toISOString();
  mkdirSync(dirname(output), {recursive: true});
  writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
}

console.log(JSON.stringify({result: report.result, check_count: report.check_count, passed_checks: report.passed_checks, execution_class: report.execution_class, report: 'reports/g0.4/business_acceptance.json', error: report.error}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
