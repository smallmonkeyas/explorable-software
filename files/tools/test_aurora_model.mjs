import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  GUEST_TOOL_QUESTION_ID,
  createGuestToolInitialState,
  normalizeGuestToolParameters,
  runGuestToolResearchExperiment,
  validateGuestToolExperiment
} from '../game/guest_tool_model.js';
import {
  AURORA_MAX_RESEARCH_RECORDS,
  advanceAuroraState,
  createAuroraState,
  getAuroraActivities,
  installWatchfulArchiver,
  isAuroraProductionHeld,
  restoreAuroraState,
  runAuroraResearch,
  submitAuroraAction
} from '../game/aurora_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/aurora');
mkdirSync(output, {recursive: true});
const sourcePaths = ['game/guest_tool_model.js', 'game/aurora_model.js', 'tools/test_aurora_model.mjs'];
const report = {
  schema_version: 'ctp_world.aurora-model.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  checks: [],
  productionExecution: false,
  guestToolExecutorExecuted: false,
  realCtpInputChainExecuted: false,
  v4Reviewed: true,
  human_playtest: 'not_performed_automation_cannot_judge_belonging_or_character_appeal'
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

check('AURORA-MODEL-001', 'same synthetic timeline falsifies naive new-ID replay without executing Guest Tools', () => {
  const initialState = createGuestToolInitialState();
  const before = JSON.stringify(initialState);
  const experiment = runGuestToolResearchExperiment({experimentId: 'model-counterexample-001', initialState});
  assert.equal(experiment.researchQuestionId, GUEST_TOOL_QUESTION_ID);
  assert.equal(experiment.worlds.A.metrics.requestSubmissions, 2);
  assert.equal(experiment.worlds.A.metrics.appendSideEffects, 2);
  assert.equal(experiment.worlds.A.metrics.duplicateSemanticKeyAppends, 1);
  assert.equal(experiment.worlds.B.metrics.requestSubmissions, 1);
  assert.equal(experiment.worlds.B.metrics.appendSideEffects, 1);
  assert.equal(experiment.worlds.B.metrics.unknownOutcomes, 1);
  assert.equal(experiment.worlds.B.metrics.originalIdentityQueries, 2);
  assert.equal(experiment.worlds.A.metrics.lateTerminalResponses, 2);
  assert.equal(experiment.comparison.naiveReplaySafetyClaimFalsified, true);
  assert.equal(experiment.productionExecution, false);
  assert.equal(experiment.guestToolExecutorExecuted, false);
  assert.equal(experiment.v4Reviewed, true);
  assert.equal(experiment.realCtpInputChainExecuted, false);
  assert.equal(experiment.v4DocumentReview.engineeringAcceptanceExecuted, false);
  assert.equal(experiment.v4DocumentReview.documentIdentitiesWithheldFromRuntime, true);
  assert.equal('zipSha256' in experiment.v4DocumentReview, false);
  assert.equal('documents' in experiment.v4DocumentReview, false);
  assert.equal(experiment.sharedBusinessRules.operation, 'append_non_idempotent_botanical_note');
  assert.match(experiment.sharedBusinessRules.note, /not the V4\.0 file\.write interface/);
  assert.equal(JSON.stringify(initialState), before);
  report.counterexample = {
    experimentId: experiment.experimentId,
    comparison: experiment.comparison,
    events: Object.fromEntries(Object.entries(experiment.worlds).map(([id, world]) => [id, world.events]))
  };
});

check('AURORA-MODEL-002', 'experiment is deterministic and every causal parent precedes its child', () => {
  const options = {experimentId: 'model-counterexample-001', parameters: normalizeGuestToolParameters()};
  assert.deepEqual(runGuestToolResearchExperiment(options), runGuestToolResearchExperiment(options));
  const experiment = runGuestToolResearchExperiment(options);
  for (const world of Object.values(experiment.worlds)) {
    const seen = new Set();
    for (const event of world.events) {
      assert.equal(seen.has(event.eventId), false);
      for (const parent of event.causalEventIds) assert.equal(seen.has(parent), true, `${event.eventId} parent ${parent}`);
      seen.add(event.eventId);
    }
  }
  assert.equal(validateGuestToolExperiment(experiment), true);
  const tampered = structuredClone(experiment);
  tampered.worlds.A.metrics.appendSideEffects = 1;
  assert.equal(validateGuestToolExperiment(tampered), false);
  assert.throws(() => normalizeGuestToolParameters({originalEffectTick: 2}), /timeline/);
});

check('AURORA-MODEL-003', 'Lin Lan follows her own schedule and publishes each activity identity atomically', () => {
  const state = createAuroraState();
  const activities = getAuroraActivities();
  const drafts = state.ownGoal.draftCount;
  for (let tick = 1; tick <= 500; tick += 1) {
    advanceAuroraState(state, tick);
    const activity = activities[state.npc.activityIndex];
    assert.equal(state.npc.activityId, activity.id, `activity id drifted at tick ${tick}`);
    assert.equal(state.npc.activityLabel, activity.label, `activity label drifted at tick ${tick}`);
  }
  assert.ok(state.ownGoal.draftCount > drafts);
  assert.ok(state.ownGoal.careSessions > 0);
  assert.ok(state.events.some(event => event.type === 'linlan_field_note_drafted' && event.owner === 'linlan' && event.playerAssigned === false));
  assert.ok(state.events.some(event => event.type === 'linlan_activity_changed' && event.autonomous === true));
  assert.equal(state.ownGoal.playerMayCompleteForHer, false);
});

check('AURORA-MODEL-004', 'an autonomous invitation can be declined and quiet boundaries are respected without penalty', () => {
  const state = createAuroraState();
  for (let tick = 1; tick <= 30; tick += 1) advanceAuroraState(state, tick);
  assert.equal(state.invitation.status, 'offered');
  const declined = submitAuroraAction(state, 30, {type: 'decline_invitation', operationId: 'decline-invite-001'});
  assert.equal(declined.accepted, true);
  assert.equal(state.invitation.status, 'declined');
  const boundary = submitAuroraAction(state, 31, {type: 'talk', operationId: 'talk-after-decline-001'});
  assert.equal(boundary.accepted, false);
  assert.equal(boundary.reason, 'respect_solitude');
  assert.ok(state.events.some(event => event.type === 'linlan_boundary_asserted' && event.playerPunished === false));
});

check('AURORA-MODEL-005', 'life activities have independent value and survive restore without requiring research', () => {
  const state = createAuroraState();
  assert.equal(submitAuroraAction(state, 1, {type: 'drink_tea'}).accepted, true);
  assert.equal(submitAuroraAction(state, 2, {type: 'care_plant'}).accepted, true);
  assert.equal(submitAuroraAction(state, 3, {type: 'set_light', value: 'dim'}).accepted, true);
  assert.equal(submitAuroraAction(state, 4, {type: 'rest'}).accepted, true);
  const garden = submitAuroraAction(state, 5, {type: 'observe_garden'});
  const breeze = submitAuroraAction(state, 6, {type: 'enjoy_breeze'});
  assert.equal(garden.accepted, true);
  assert.equal(breeze.accepted, true);
  assert.equal(state.life.teaCount, 1);
  assert.equal(state.life.plantCareCount, 1);
  assert.equal(state.life.restCount, 1);
  assert.equal(state.life.gardenVisits, 1);
  assert.equal(state.life.breezeMoments, 1);
  assert.equal(state.life.light, 'dim');
  assert.equal(state.events.find(event => event.event_id === garden.eventId).harvested, false);
  assert.equal(state.events.find(event => event.event_id === breeze.eventId).timedTaskStarted, false);
  assert.equal(state.research.heard, false);
  assert.equal(state.creation.installed, false);
  const restored = restoreAuroraState(structuredClone(state));
  assert.equal(restored.life.gardenVisits, 1);
  assert.equal(restored.life.breezeMoments, 1);
  assert.equal(restored.sharedMemories.length, state.sharedMemories.length);
  assert.equal(restored.research.heard, false);
  assert.throws(() => runAuroraResearch(state, 7, {}), /not chosen/);
});

check('AURORA-MODEL-006', 'voluntary research creates one archived page and a real game policy exactly once', () => {
  const state = createAuroraState();
  assert.equal(submitAuroraAction(state, 1, {type: 'listen_research', operationId: 'listen-archive-001'}).accepted, true);
  const record = runAuroraResearch(state, 2, {experimentId: 'archive-study-001', hypothesis: 'A new UUID can append twice.'});
  assert.equal(record.experiment.comparison.naiveReplaySafetyClaimFalsified, true);
  const installed = installWatchfulArchiver(state, 3, 'install-archiver-001');
  assert.equal(installed.accepted, true);
  assert.equal(state.creation.installed, true);
  assert.equal(state.journalPages.length, 1);
  assert.equal(state.creation.sourceExperimentId, 'archive-study-001');
  assert.equal(installWatchfulArchiver(state, 4, 'install-archiver-002').reason, 'already_installed');
  assert.equal(state.journalPages.length, 1);
  assert.equal(isAuroraProductionHeld(state, {stock: 3}), false);
  assert.equal(isAuroraProductionHeld(state, {stock: 4}), true);
  assert.equal(isAuroraProductionHeld(state, {stock: 5}), true);
  report.created_page = state.journalPages[0];
});

check('AURORA-MODEL-007', 'bounded history preserves the creation source across later selections and restore rejects source tampering', () => {
  const state = createAuroraState();
  submitAuroraAction(state, 1, {type: 'listen_research'});
  runAuroraResearch(state, 2, {experimentId: 'archive-study-source'});
  assert.equal(installWatchfulArchiver(state, 3, 'install-archiver-restore').accepted, true);
  for (let index = 0; index < AURORA_MAX_RESEARCH_RECORDS + 1; index += 1) {
    runAuroraResearch(state, index + 4, {experimentId: `archive-study-later-${String(index).padStart(3, '0')}`});
  }
  assert.equal(state.research.records.length, AURORA_MAX_RESEARCH_RECORDS);
  assert.notEqual(state.research.selectedExperimentId, state.creation.sourceExperimentId);
  assert.ok(state.research.records.some(record => record.experiment.experimentId === 'archive-study-source'));
  const restored = restoreAuroraState(structuredClone(state));
  assert.equal(restored.creation.installed, true);
  assert.equal(restored.creation.sourceExperimentId, 'archive-study-source');
  assert.equal(restored.research.selectedExperimentId, state.research.selectedExperimentId);
  assert.equal(restored.journalPages.length, 1);
  assert.equal(restored.research.records.length, AURORA_MAX_RESEARCH_RECORDS);
  assert.equal(restored.personalCoverage.state, 'not_assessed_by_player');
  assert.deepEqual(restored.recoveryWarnings, []);

  const tampered = structuredClone(state);
  const source = tampered.research.records.find(record => record.experiment.experimentId === tampered.creation.sourceExperimentId);
  source.experiment.worlds.B.metrics.appendSideEffects = 2;
  const recovered = restoreAuroraState(tampered);
  assert.equal(recovered.creation.installed, false);
  assert.equal(recovered.journalPages.length, 0);
  assert.ok(recovered.recoveryWarnings.some(item => item.startsWith('discarded_invalid_research:archive-study-source')));
  assert.ok(recovered.recoveryWarnings.includes('discarded_unbound_watchful_archiver'));

  const forged = createAuroraState();
  forged.research.heard = true;
  forged.creation.installed = true;
  forged.creation.sourceExperimentId = 'archive-study-missing';
  const rejected = restoreAuroraState(forged);
  assert.equal(rejected.creation.installed, false);
  assert.equal(rejected.journalPages.length, 0);
  assert.ok(rejected.recoveryWarnings.includes('discarded_unbound_watchful_archiver'));
});

check('AURORA-MODEL-008', 'accepted invitation creates a shared memory but does not make the NPC player-owned', () => {
  const state = createAuroraState();
  for (let tick = 1; tick <= 30; tick += 1) advanceAuroraState(state, tick);
  const accepted = submitAuroraAction(state, 30, {type: 'accept_invitation', operationId: 'accept-invite-001'});
  assert.equal(accepted.accepted, true);
  assert.equal(state.invitation.status, 'accepted');
  assert.equal(state.life.teaCount, 1);
  assert.equal(state.sharedMemories.length, 1);
  const invitation = state.events.find(event => event.type === 'linlan_tea_invited');
  const response = state.events.find(event => event.event_id === accepted.eventId);
  assert.deepEqual(response.causal_event_ids, [invitation.event_id]);
  assert.equal(state.ownGoal.playerMayCompleteForHer, false);
});

report.passed = report.checks.filter(item => item.passed).length;
report.total = report.checks.length;
report.result = report.passed === report.total && report.total > 0 ? 'passed' : 'failed';
writeFileSync(resolve(output, 'model.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`Aurora model: ${report.passed}/${report.total}; report=reports/aurora/model.json`);
if (report.result !== 'passed') process.exitCode = 1;
