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
  AURORA_MAX_DRAFTS,
  AURORA_MAX_RESEARCH_RECORDS,
  AURORA_SHARED_SETTLE_TICKS,
  AURORA_SHARED_TOGETHER_TICKS,
  advanceAuroraState,
  createAuroraState,
  getAuroraActivities,
  installWatchfulArchiver,
  isAuroraProductionHeld,
  restoreAuroraState,
  runAuroraResearch,
  submitAuroraAction
} from '../game/aurora_model.js';
import {getGuestToolTask} from '../game/guest_tool_scheduler.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/aurora');
mkdirSync(output, {recursive: true});
const sourcePaths = ['game/guest_tool_model.js', 'game/guest_tool_scheduler.js', 'game/aurora_model.js', 'tools/test_aurora_model.mjs'];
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

function createInstalledState() {
  const state = createAuroraState();
  submitAuroraAction(state, 1, {type: 'listen_research', operationId: 'listen-archive-b2'});
  runAuroraResearch(state, 2, {experimentId: 'archive-study-b2', hypothesis: 'A new identity may duplicate the note.'});
  const installed = installWatchfulArchiver(state, 3, 'install-archiver-b2');
  assert.equal(installed.accepted, true);
  return {state, installed};
}

function advanceThrough(state, firstTick, lastTick) {
  for (let tick = firstTick; tick <= lastTick; tick += 1) advanceAuroraState(state, tick);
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

check('AURORA-MODEL-003', 'Lin Lan chooses activities from changing needs rather than a fixed round-robin', () => {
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
  const changes = state.events.filter(event => event.type === 'linlan_activity_changed' && event.autonomous === true);
  assert.ok(changes.length > 0);
  assert.ok(changes.every(event => typeof event.selectedNeed === 'string' && event.needScores));
  assert.ok(changes.some(event => event.to !== activities[(activities.findIndex(activity => activity.id === event.from) + 1) % activities.length].id));
  assert.ok(state.ownGoal.drafts.length <= AURORA_MAX_DRAFTS);
  assert.equal(state.ownGoal.draftCount, state.ownGoal.drafts.length);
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

check('AURORA-MODEL-006', 'installation submits work and only its completion event creates a bound journal page', () => {
  const {state, installed} = createInstalledState();
  assert.equal(state.creation.installed, true);
  assert.equal(state.journalPages.length, 0);
  assert.equal(installed.page, null);
  assert.equal(installed.requestId, 'archive-linlan-field-note-001');
  assert.equal(getGuestToolTask(state.scheduler, installed.requestId).status, 'queued');
  advanceThrough(state, 4, 15);
  assert.equal(state.journalPages.length, 0);
  assert.equal(getGuestToolTask(state.scheduler, installed.requestId).status, 'running');
  advanceAuroraState(state, 16);
  assert.equal(getGuestToolTask(state.scheduler, installed.requestId).status, 'succeeded');
  assert.equal(state.journalPages.length, 1);
  assert.equal(state.ownGoal.draftCount, 0);
  assert.equal(state.journalPages[0].sourceRequestId, installed.requestId);
  assert.equal(state.journalPages[0].sourceDraftId, 'linlan-field-note-001');
  assert.ok(state.journalPages[0].sourceSchedulerEventId);
  assert.equal(state.creation.sourceExperimentId, 'archive-study-b2');
  assert.equal(state.invitation.kind, 'journal_review');
  assert.equal(state.invitation.status, 'offered');
  assert.equal(installWatchfulArchiver(state, 17, 'install-archiver-repeat').reason, 'already_installed');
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
  advanceThrough(state, 4, 16);
  assert.equal(state.journalPages.length, 1);
  for (let index = 0; index < AURORA_MAX_RESEARCH_RECORDS + 1; index += 1) {
    runAuroraResearch(state, index + 17, {experimentId: `archive-study-later-${String(index).padStart(3, '0')}`});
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

check('AURORA-MODEL-008', 'shared tea requires settling, player choice and together time before one cited memory', () => {
  const state = createAuroraState();
  advanceThrough(state, 1, 30);
  const accepted = submitAuroraAction(state, 30, {type: 'accept_invitation', operationId: 'accept-invite-001'});
  assert.equal(accepted.accepted, true);
  assert.equal(state.invitation.status, 'settling');
  assert.equal(state.life.teaCount, 0);
  assert.equal(state.sharedMemories.length, 0);
  advanceThrough(state, 31, 30 + AURORA_SHARED_SETTLE_TICKS);
  assert.equal(state.invitation.status, 'awaiting_choice');
  const choice = submitAuroraAction(state, 34, {type: 'choose_shared_activity', value: 'chat', operationId: 'choose-tea-chat-001'});
  assert.equal(choice.accepted, true);
  assert.equal(state.invitation.status, 'together');
  assert.equal(state.sharedMemories.length, 0);
  advanceThrough(state, 35, 34 + AURORA_SHARED_TOGETHER_TICKS - 1);
  assert.equal(state.sharedMemories.length, 0);
  advanceAuroraState(state, 34 + AURORA_SHARED_TOGETHER_TICKS);
  assert.equal(state.invitation.status, 'completed');
  assert.equal(state.life.teaCount, 1);
  assert.equal(state.sharedMemories.length, 1);
  const memory = state.sharedMemories[0];
  assert.equal(memory.activityId, state.invitation.id);
  assert.equal(memory.choice, 'chat');
  assert.deepEqual(memory.sourceEventIds, [state.invitation.offeredEventId, accepted.eventId, choice.eventId]);
  const invitation = state.events.find(event => event.type === 'linlan_tea_invited');
  const response = state.events.find(event => event.event_id === accepted.eventId);
  assert.deepEqual(response.causal_event_ids, [invitation.event_id]);
  advanceAuroraState(state, 55);
  assert.equal(state.sharedMemories.length, 1);
  assert.equal(state.ownGoal.playerMayCompleteForHer, false);
});

check('AURORA-MODEL-009', 'player assistance reuses the draft request identity and adds no second task or page', () => {
  const {state, installed} = createInstalledState();
  const assisted = submitAuroraAction(state, 4, {type: 'assist_archiving', value: 'linlan-field-note-001', operationId: 'assist-draft-001'});
  assert.equal(assisted.accepted, true);
  assert.equal(assisted.deduplicated, true);
  assert.equal(assisted.newTaskCreated, false);
  assert.equal(state.scheduler.tasks.length, 1);
  assert.equal(getGuestToolTask(state.scheduler, installed.requestId).playerAssisted, true);
  advanceThrough(state, 4, 16);
  assert.equal(state.scheduler.tasks.length, 1);
  assert.equal(state.journalPages.length, 1);
  assert.equal(state.journalPages[0].sourceRequestId, installed.requestId);
  assert.equal(state.events.find(event => event.type === 'aurora_botanical_page_archived').playerAssisted, true);
});

check('AURORA-MODEL-010', 'running cancellation survives restore, creates no page and waits for stop confirmation', () => {
  const {state, installed} = createInstalledState();
  advanceAuroraState(state, 4);
  const cancelled = submitAuroraAction(state, 5, {type: 'cancel_archive', value: installed.requestId, operationId: 'cancel-draft-001'});
  assert.equal(cancelled.accepted, true);
  assert.equal(cancelled.taskStatus, 'cancel_requested');
  assert.equal(cancelled.resourceReleased, false);
  const restored = restoreAuroraState(structuredClone(state));
  assert.deepEqual(restored.recoveryWarnings, []);
  advanceAuroraState(restored, 6);
  assert.equal(getGuestToolTask(restored.scheduler, installed.requestId).status, 'cancel_requested');
  assert.equal(restored.ownGoal.drafts[0].status, 'cancel_requested');
  assert.equal(restored.journalPages.length, 0);
  advanceAuroraState(restored, 7);
  assert.equal(getGuestToolTask(restored.scheduler, installed.requestId).status, 'cancelled');
  assert.equal(restored.ownGoal.drafts[0].status, 'cancelled');
  assert.equal(restored.journalPages.length, 0);
  assert.equal(restored.creation.pendingReviewPageIds.length, 0);
  assert.ok(restored.events.some(event => event.type === 'aurora_archive_cancel_confirmed' && event.pageCreated === false));
});

check('AURORA-MODEL-011', 'later autonomous drafts reuse the same installed scheduler and archive more than once', () => {
  const {state} = createInstalledState();
  advanceThrough(state, 4, 16);
  submitAuroraAction(state, 16, {type: 'decline_invitation', operationId: 'decline-first-review'});
  advanceThrough(state, 17, 500);
  assert.ok(state.ownGoal.nextDraftSequence > 2);
  assert.ok(state.scheduler.tasks.length >= 2);
  assert.ok(state.journalPages.length >= 2);
  assert.equal(new Set(state.scheduler.tasks.map(task => task.requestId)).size, state.scheduler.tasks.length);
  assert.ok(state.scheduler.tasks.every(task => task.resourceId === 'linlan_archive_desk'));
  assert.ok(state.ownGoal.drafts.length <= AURORA_MAX_DRAFTS);
  const runningByResource = state.scheduler.tasks.filter(task => ['running', 'cancel_requested'].includes(task.status));
  assert.ok(runningByResource.length <= 1);
});

check('AURORA-MODEL-012', 'journal review memory persists player choice and source-page citations across restore', () => {
  const {state} = createInstalledState();
  advanceThrough(state, 4, 16);
  const page = state.journalPages[0];
  const accepted = submitAuroraAction(state, 16, {type: 'accept_invitation', operationId: 'accept-journal-review'});
  advanceThrough(state, 17, 20);
  const choice = submitAuroraAction(state, 20, {type: 'choose_shared_activity', value: 'quiet_company', operationId: 'choose-quiet-review'});
  const restored = restoreAuroraState(structuredClone(state));
  assert.deepEqual(restored.recoveryWarnings, []);
  assert.equal(restored.invitation.status, 'together');
  advanceThrough(restored, 21, 39);
  assert.equal(restored.sharedMemories.length, 0);
  advanceAuroraState(restored, 40);
  assert.equal(restored.invitation.status, 'completed');
  assert.equal(restored.sharedMemories.length, 1);
  const memory = restored.sharedMemories[0];
  assert.equal(memory.choice, 'quiet_company');
  assert.equal(memory.activityId, restored.invitation.id);
  assert.deepEqual(memory.sourcePageIds, [page.pageId]);
  assert.deepEqual(memory.sourceEventIds, [restored.invitation.offeredEventId, accepted.eventId, choice.eventId]);
  advanceAuroraState(restored, 41);
  assert.equal(restored.sharedMemories.length, 1);
  report.shared_memory = memory;
});

check('AURORA-MODEL-013', 'legacy immediate-page saves migrate without replaying the first archive task', () => {
  const {state} = createInstalledState();
  advanceThrough(state, 4, 16);
  const legacy = structuredClone(state);
  delete legacy.ownGoal.drafts;
  delete legacy.ownGoal.nextDraftSequence;
  delete legacy.scheduler;
  delete legacy.creation.pendingReviewPageIds;
  legacy.invitation = {status: 'accepted', offeredTick: 30, responseTick: 30, offeredEventId: null, nextOfferTick: 30};
  for (const page of legacy.journalPages) {
    delete page.sourceDraftId;
    delete page.sourceRequestId;
    delete page.sourceSchedulerEventId;
  }
  const restored = restoreAuroraState(legacy);
  assert.equal(restored.creation.installed, true);
  assert.equal(restored.journalPages.length, 1);
  assert.equal(restored.ownGoal.drafts.length, 0);
  assert.equal(restored.scheduler.tasks.length, 0);
  assert.equal(restored.invitation.status, 'completed');
  advanceAuroraState(restored, 17);
  assert.equal(restored.journalPages.length, 1);
  assert.equal(restored.scheduler.tasks.length, 0);
});

check('AURORA-MODEL-014', 'stale explicit assistance never falls back to another running draft', () => {
  const {state} = createInstalledState();
  const secondRequestId = 'archive-linlan-field-note-002';
  const thirdRequestId = 'archive-linlan-field-note-003';
  let observedTick = 3;
  for (let tick = 4; tick <= 600; tick += 1) {
    advanceAuroraState(state, tick);
    observedTick = tick;
    if (getGuestToolTask(state.scheduler, secondRequestId)?.status === 'succeeded' &&
      getGuestToolTask(state.scheduler, thirdRequestId)?.status === 'running') break;
  }
  assert.equal(getGuestToolTask(state.scheduler, secondRequestId)?.status, 'succeeded');
  assert.equal(getGuestToolTask(state.scheduler, thirdRequestId)?.status, 'running');
  assert.equal(state.ownGoal.drafts.some(draft => draft.noteId === 'linlan-field-note-002'), false);
  assert.equal(state.ownGoal.drafts.find(draft => draft.noteId === 'linlan-field-note-003')?.playerAssisted, false);
  const before = {
    tasks: structuredClone(state.scheduler.tasks),
    drafts: structuredClone(state.ownGoal.drafts),
    pages: structuredClone(state.journalPages),
    events: structuredClone(state.events),
    dialogue: state.npc.dialogue
  };
  const stale = submitAuroraAction(state, observedTick, {
    type: 'assist_archiving',
    value: 'linlan-field-note-002',
    operationId: 'stale-assist-draft-002'
  });
  report.stale_assistance = {
    observedTick,
    result: stale,
    thirdTask: structuredClone(getGuestToolTask(state.scheduler, thirdRequestId))
  };
  assert.deepEqual({
    accepted: stale.accepted,
    reason: stale.reason,
    thirdPlayerAssisted: getGuestToolTask(state.scheduler, thirdRequestId)?.playerAssisted,
    thirdRequestId: stale.requestId || null,
    thirdNoteId: stale.noteId || null
  }, {
    accepted: false,
    reason: 'unknown_archive_draft',
    thirdPlayerAssisted: false,
    thirdRequestId: null,
    thirdNoteId: null
  });
  assert.deepEqual({
    tasks: state.scheduler.tasks,
    drafts: state.ownGoal.drafts,
    pages: state.journalPages,
    events: state.events,
    dialogue: state.npc.dialogue
  }, before);
});

report.passed = report.checks.filter(item => item.passed).length;
report.total = report.checks.length;
report.result = report.passed === report.total && report.total > 0 ? 'passed' : 'failed';
writeFileSync(resolve(output, 'model.json'), JSON.stringify(report, null, 2) + '\n');
console.log(`Aurora model: ${report.passed}/${report.total}; report=reports/aurora/model.json`);
if (report.result !== 'passed') process.exitCode = 1;
