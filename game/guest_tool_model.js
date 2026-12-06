export const GUEST_TOOL_QUESTION_ID = 'AURORA-RQ-GUEST-ARCHIVE-001';
export const GUEST_TOOL_KNOWLEDGE_ID = 'AURORA-K-GUEST-ARCHIVE-001';
export const GUEST_TOOL_MODEL_VERSION = 'aurora.guest-archive.v2';

export const GUEST_TOOL_DEFAULTS = Object.freeze({
  tickMs: 50,
  acceptTick: 1,
  callerTimeoutTick: 2,
  originalEffectTick: 3,
  replayEffectTick: 4,
  terminalDeliveryTick: 5,
  finalTick: 6,
  originalRequestId: 'field-notes-original',
  replayRequestId: 'field-notes-replay',
  semanticKey: 'linlan.field-notes.001',
  entryTitle: '溪边蕨类观察 · 第一篇'
});

function identity(value, name) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{3,128}$/.test(value)) {
    throw new TypeError(`${name} must be a stable model identity`);
  }
  return value;
}

function integer(parameters, name, minimum, maximum) {
  const value = parameters[name];
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${name} must be an integer in [${minimum}, ${maximum}]`);
  }
  return value;
}

export function normalizeGuestToolParameters(overrides = {}) {
  const parameters = {...GUEST_TOOL_DEFAULTS, ...overrides};
  integer(parameters, 'tickMs', 10, 1000);
  integer(parameters, 'acceptTick', 0, 100);
  integer(parameters, 'callerTimeoutTick', 1, 100);
  integer(parameters, 'originalEffectTick', 1, 100);
  integer(parameters, 'replayEffectTick', 1, 100);
  integer(parameters, 'terminalDeliveryTick', 1, 100);
  integer(parameters, 'finalTick', 1, 100);
  if (!(parameters.acceptTick < parameters.callerTimeoutTick &&
    parameters.callerTimeoutTick < parameters.originalEffectTick &&
    parameters.originalEffectTick < parameters.replayEffectTick &&
    parameters.replayEffectTick <= parameters.terminalDeliveryTick &&
    parameters.terminalDeliveryTick < parameters.finalTick)) {
    throw new RangeError('timeline must satisfy accept < timeout < original effect < replay effect <= terminal delivery < final');
  }
  identity(parameters.originalRequestId, 'originalRequestId');
  identity(parameters.replayRequestId, 'replayRequestId');
  identity(parameters.semanticKey, 'semanticKey');
  if (parameters.originalRequestId === parameters.replayRequestId) {
    throw new RangeError('the naive replay strategy requires a distinct new request identity');
  }
  if (typeof parameters.entryTitle !== 'string' || !parameters.entryTitle.trim() || parameters.entryTitle.length > 160) {
    throw new TypeError('entryTitle must be non-empty bounded text');
  }
  return parameters;
}

export function createGuestToolInitialState(value = {}) {
  const entries = value.archiveEntries ?? [];
  if (!Array.isArray(entries) || entries.length > 16) throw new TypeError('archiveEntries must be a bounded list');
  return {
    archiveEntries: entries.map((entry, index) => {
      if (!entry || typeof entry !== 'object') throw new TypeError('archive entries must be objects');
      return {
        entryId: identity(entry.entryId, `archiveEntries[${index}].entryId`),
        requestId: identity(entry.requestId, `archiveEntries[${index}].requestId`),
        semanticKey: identity(entry.semanticKey, `archiveEntries[${index}].semanticKey`),
        title: typeof entry.title === 'string' ? entry.title.slice(0, 160) : ''
      };
    }),
    isolation: 'cloned_archive_with_no_live_guest_tool_or_ctp_connection'
  };
}

function copy(value) {
  return structuredClone(value);
}

function createWorld(id, label, initialState) {
  return {
    id,
    label,
    archiveEntries: copy(initialState.archiveEntries),
    requests: new Map(),
    events: [],
    nextEvent: 1
  };
}

function emit(world, tick, parameters, type, details = {}, causalEventIds = []) {
  const event = {
    eventId: `${world.id}-${String(world.nextEvent).padStart(4, '0')}`,
    tick,
    timeMs: tick * parameters.tickMs,
    type,
    evidenceClass: 'simulation_model',
    causalEventIds: [...causalEventIds],
    ...copy(details)
  };
  world.nextEvent += 1;
  world.events.push(event);
  return event;
}

function submit(world, tick, parameters, requestId, cause, strategy) {
  const event = emit(world, tick, parameters, 'request_submitted', {
    requestId,
    strategy,
    operation: 'append_non_idempotent_botanical_note'
  }, cause ? [cause.eventId] : []);
  world.requests.set(requestId, {
    requestId,
    status: 'submitted',
    submittedTick: tick,
    submittedEventId: event.eventId,
    acceptedEventId: null,
    effectEventId: null,
    result: null
  });
  return event;
}

function accept(world, tick, parameters, requestId) {
  const request = world.requests.get(requestId);
  if (!request || request.status !== 'submitted') return null;
  request.status = 'accepted';
  const event = emit(world, tick, parameters, 'request_accepted', {
    requestId,
    executorStatus: 'accepted_not_terminal'
  }, [request.submittedEventId]);
  request.acceptedEventId = event.eventId;
  return event;
}

function appendOncePerRequest(world, tick, parameters, requestId) {
  const request = world.requests.get(requestId);
  if (!request || request.status !== 'accepted' || request.effectEventId) return null;
  const entry = {
    entryId: `${requestId}:entry`,
    requestId,
    semanticKey: parameters.semanticKey,
    title: parameters.entryTitle
  };
  world.archiveEntries.push(entry);
  request.status = 'succeeded';
  request.result = {entryId: entry.entryId};
  const event = emit(world, tick, parameters, 'archive_appended', {
    requestId,
    semanticKey: entry.semanticKey,
    entryId: entry.entryId,
    sideEffect: 'non_idempotent_append',
    archiveEntryCount: world.archiveEntries.length
  }, [request.acceptedEventId]);
  request.effectEventId = event.eventId;
  return event;
}

function queryOriginal(world, tick, parameters, cause) {
  const request = world.requests.get(parameters.originalRequestId);
  const terminal = request?.status === 'succeeded';
  return emit(world, tick, parameters, 'original_request_queried', {
    requestId: parameters.originalRequestId,
    executorStatus: request?.status || 'not_found',
    callerOutcome: terminal ? 'SUCCEEDED' : 'UNKNOWN',
    result: terminal ? copy(request.result) : null,
    newRequestSubmitted: false
  }, [cause.eventId]);
}

function deliverTerminal(world, tick, parameters, requestId) {
  const request = world.requests.get(requestId);
  if (!request?.effectEventId) return null;
  return emit(world, tick, parameters, 'late_terminal_response_delivered', {
    requestId,
    status: 'succeeded',
    result: copy(request.result),
    sideEffectAlreadyOccurred: true
  }, [request.effectEventId]);
}

function runWorld(id, label, initialState, parameters) {
  const world = createWorld(id, label, initialState);
  let timeoutEvent = null;
  for (let tick = 0; tick <= parameters.finalTick; tick += 1) {
    // Caller action, executor work and late response delivery are separate phases.
    if (tick === 0) submit(world, tick, parameters, parameters.originalRequestId, null, 'shared_original_request');
    if (tick === parameters.acceptTick) accept(world, tick, parameters, parameters.originalRequestId);
    if (tick === parameters.callerTimeoutTick) {
      timeoutEvent = emit(world, tick, parameters, 'caller_wait_deadline_reached', {
        requestId: parameters.originalRequestId,
        terminalResponseObserved: false
      }, [world.requests.get(parameters.originalRequestId).acceptedEventId]);
      if (id === 'A') {
        submit(world, tick, parameters, parameters.replayRequestId, timeoutEvent, 'new_request_id_replay');
      } else {
        queryOriginal(world, tick, parameters, timeoutEvent);
      }
    }
    if (id === 'A' && tick === parameters.originalEffectTick) {
      accept(world, tick, parameters, parameters.replayRequestId);
    }
    if (tick === parameters.originalEffectTick) appendOncePerRequest(world, tick, parameters, parameters.originalRequestId);
    if (tick === parameters.replayEffectTick) {
      if (id === 'A') appendOncePerRequest(world, tick, parameters, parameters.replayRequestId);
      else queryOriginal(world, tick, parameters, timeoutEvent);
    }
    if (tick === parameters.terminalDeliveryTick) {
      deliverTerminal(world, tick, parameters, parameters.originalRequestId);
      if (id === 'A') deliverTerminal(world, tick, parameters, parameters.replayRequestId);
    }
  }
  const appendEvents = world.events.filter(event => event.type === 'archive_appended');
  const submissions = world.events.filter(event => event.type === 'request_submitted');
  return {
    id,
    label,
    finalState: {
      archiveEntries: world.archiveEntries,
      requests: Object.fromEntries([...world.requests].map(([requestId, request]) => [requestId, {
        requestId,
        status: request.status,
        submittedTick: request.submittedTick,
        result: request.result
      }]))
    },
    metrics: {
      requestSubmissions: submissions.length,
      appendSideEffects: appendEvents.length,
      duplicateSemanticKeyAppends: appendEvents.length - new Set(appendEvents.map(event => event.semanticKey)).size,
      originalIdentityQueries: world.events.filter(event => event.type === 'original_request_queried').length,
      unknownOutcomes: world.events.filter(event => event.callerOutcome === 'UNKNOWN').length,
      lateTerminalResponses: world.events.filter(event => event.type === 'late_terminal_response_delivered').length
    },
    events: world.events
  };
}

function compareWorlds(left, right) {
  const duplicateObserved = left.metrics.duplicateSemanticKeyAppends > 0;
  const originalIdentityAvoidedReplay = right.metrics.requestSubmissions === 1 &&
    right.metrics.appendSideEffects === 1 && right.metrics.originalIdentityQueries >= 2;
  const unknownRepresented = right.metrics.unknownOutcomes > 0;
  return {
    comparisonClass: 'computed_from_executed_synthetic_event_streams',
    duplicateAppendObservedWithNewRequestId: duplicateObserved,
    originalIdentityQueryAvoidedSecondExecution: originalIdentityAvoidedReplay,
    unknownOutcomeExplicitlyRepresented: unknownRepresented,
    naiveReplaySafetyClaimFalsified: duplicateObserved && originalIdentityAvoidedReplay && unknownRepresented,
    appendSideEffectDifference: left.metrics.appendSideEffects - right.metrics.appendSideEffects,
    sharedSemanticKey: left.events.find(event => event.type === 'archive_appended')?.semanticKey ===
      right.events.find(event => event.type === 'archive_appended')?.semanticKey
  };
}

export function runGuestToolResearchExperiment(options = {}) {
  const parameters = normalizeGuestToolParameters(options.parameters);
  const initialState = createGuestToolInitialState(options.initialState);
  const initialJson = JSON.stringify(initialState);
  const left = runWorld('A', '策略 A · 超时后换新请求 ID 重放', initialState, parameters);
  const right = runWorld('B', '策略 B · 保留原请求身份，先查询并允许 UNKNOWN', initialState, parameters);
  if (JSON.stringify(initialState) !== initialJson) throw new Error('model mutated its initial state');
  const comparison = compareWorlds(left, right);
  return {
    schemaVersion: 'ctp_world.aurora-guest-archive-experiment.v1',
    modelVersion: GUEST_TOOL_MODEL_VERSION,
    researchQuestionId: GUEST_TOOL_QUESTION_ID,
    knowledgeId: GUEST_TOOL_KNOWLEDGE_ID,
    experimentId: identity(options.experimentId || 'guest-archive-unnumbered', 'experimentId'),
    result: 'completed',
    executionClass: 'executable_hypothesis_model',
    productionExecution: false,
    guestToolExecutorExecuted: false,
    realCtpInputChainExecuted: false,
    v4Reviewed: true,
    v4DocumentReview: {
      status: 'complete_static_review',
      identityClass: 'non_git_document_snapshot',
      registeredDocumentCount: 5,
      documentIdentitiesWithheldFromRuntime: true,
      engineeringAcceptanceExecuted: false,
      findings: [
        'V4.0 already specifies original-UUID query, deduplication, UNKNOWN, terminal immutability and no blind replay.',
        'V05 should additionally bind original UUID, delayed effect, late terminal delivery and exact side-effect counts in one executable acceptance chain.',
        'The synthetic append is a business rule above tool calls, not the V4.0 file.write interface.'
      ]
    },
    parameters,
    initialState,
    virtualTimeContract: {
      unit: 'integer_ticks',
      tickMs: parameters.tickMs,
      phasesPerTick: ['caller_action', 'executor_accept_or_non_idempotent_effect', 'late_terminal_delivery'],
      wallClockUsed: false,
      timeoutMeaning: 'caller stopped waiting; original request was not cancelled and its final outcome was not observed'
    },
    sharedBusinessRules: {
      operation: 'append_non_idempotent_botanical_note',
      semanticKey: parameters.semanticKey,
      originalRequestIdentity: parameters.originalRequestId,
      atMostOneEffectPerRequestIdentity: true,
      crossRequestSemanticDeduplication: false,
      note: 'Synthetic business-side append; not the V4.0 file.write interface, which does not support append. No cross-request semantic deduplication is assumed.'
    },
    evidencePartition: {
      staticSourceFacts: [
        'V4.0 design sections 5.3-5.5 and 6.1-6.6 already require original-UUID correlation, bounded deduplication, UNKNOWN and no blind replay.',
        'V4.0 interface section 5.4 explicitly states that file.write does not support append or segmented writes.',
        'V4.0 test V05 covers original-UUID query and UNKNOWN, but its stated pass condition does not require exact business side-effect counts in that same timeline.',
        'V4.0 V01-V14 and the special engineering tests remain unexecuted.'
      ],
      executableHypotheses: [
        'The original append can still execute after the caller wait deadline.',
        'The two strategies share initial archive state, virtual time, request payload and non-idempotent append rules.',
        'A new request identity has no deduplication relationship with the original request in this counterexample.'
      ],
      dynamicValidationRequired: [
        'Real Guest Tool Executor behavior under delayed non-idempotent business side effects and late terminal responses.',
        'One V05-level acceptance chain with exact side-effect counts, original-UUID queries, UNKNOWN and terminal immutability.',
        'Actual SDK, AG, Guest Tool Module and user_session integration on supported platforms.'
      ],
      designMotive: 'not_evidenced_by_this_model'
    },
    worlds: {A: left, B: right},
    comparison,
    engineeringFeedback: {
      risk: comparison.duplicateAppendObservedWithNewRequestId
        ? 'A caller-visible timeout is not proof that a non-idempotent side effect did not or will not occur.'
        : 'This parameter set did not exhibit the duplicate; inspect events rather than assuming the strategy is safe.',
      suggestedReview: 'Extend V05 with one controlled business-side effect probe: caller timeout, original-UUID query/UNKNOWN, delayed effect, late terminal delivery, exact effect count and no automatic replay.',
      realValidationCost: 'Requires separately authorized real-component tests with controlled delayed delivery and durable side-effect inspection.'
    },
    personalCoverage: {state: 'not_assessed_by_player', assessedBy: null, aiMayNotSet: true}
  };
}

export function validateGuestToolExperiment(experiment) {
  try {
    if (!experiment || experiment.result !== 'completed' || experiment.schemaVersion !== 'ctp_world.aurora-guest-archive-experiment.v1' ||
      experiment.modelVersion !== GUEST_TOOL_MODEL_VERSION || experiment.researchQuestionId !== GUEST_TOOL_QUESTION_ID ||
      experiment.productionExecution !== false || experiment.guestToolExecutorExecuted !== false || experiment.v4Reviewed !== true ||
      experiment.v4DocumentReview?.engineeringAcceptanceExecuted !== false) return false;
    const replay = runGuestToolResearchExperiment({
      experimentId: experiment.experimentId,
      parameters: experiment.parameters,
      initialState: experiment.initialState
    });
    return JSON.stringify(replay) === JSON.stringify(experiment);
  } catch {
    return false;
  }
}
