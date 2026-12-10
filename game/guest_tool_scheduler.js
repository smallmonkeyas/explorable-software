export const GUEST_TOOL_SCHEDULER_SCHEMA = 'ctp_world.guest-tool-scheduler.v1';
export const GUEST_TOOL_SCHEDULER_LIMITS = Object.freeze({
  tickMs: 50,
  maxRunning: 2,
  maxActive: 4,
  maxTasks: 32,
  maxEvents: 64,
  maxRetiredRequests: 32,
  terminalRetentionTicks: 2400,
  cancelAckDelayTicks: 2
});

const TERMINAL_STATUSES = new Set(['succeeded', 'cancelled']);
const ACTIVE_STATUSES = new Set(['queued', 'running', 'cancel_requested']);

function copy(value) {
  return structuredClone(value);
}

function validIdentity(value, maximum = 128) {
  return typeof value === 'string' && new RegExp(`^[A-Za-z0-9._:-]{3,${maximum}}$`).test(value);
}

function requireTick(tick) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError('scheduler tick must be a non-negative integer');
}

function safeTick(value, fallback = null) {
  return value === null || (Number.isSafeInteger(value) && value >= 0) ? value : fallback;
}

function canonicalize(value, depth = 0) {
  if (depth > 6) throw new TypeError('payload nesting is too deep');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('payload numbers must be finite');
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length > 32) throw new TypeError('payload arrays are bounded');
    return value.map(item => canonicalize(item, depth + 1));
  }
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new TypeError('payload must contain plain JSON values');
  }
  const keys = Object.keys(value).sort();
  if (keys.length > 32) throw new TypeError('payload objects are bounded');
  return Object.fromEntries(keys.map(key => [key, canonicalize(value[key], depth + 1)]));
}

function normalizePayload(payload) {
  const normalized = canonicalize(payload ?? {});
  const payloadJson = JSON.stringify(normalized);
  if (payloadJson.length > 2000) throw new TypeError('payload exceeds the model budget');
  return {payload: normalized, payloadJson};
}

function normalizeRequest(request = {}) {
  if (!validIdentity(request.requestId)) throw new TypeError('requestId must be a stable identity');
  if (!validIdentity(request.kind || 'archive_botanical_note', 64)) throw new TypeError('invalid task kind');
  if (!validIdentity(request.resourceId || 'linlan_archive_desk', 64)) throw new TypeError('invalid resource identity');
  const durationTicks = request.durationTicks ?? 12;
  if (!Number.isSafeInteger(durationTicks) || durationTicks < 1 || durationTicks > 240) {
    throw new RangeError('durationTicks must be an integer in [1, 240]');
  }
  const {payload, payloadJson} = normalizePayload(request.payload);
  return {
    requestId: request.requestId,
    kind: request.kind || 'archive_botanical_note',
    resourceId: request.resourceId || 'linlan_archive_desk',
    origin: request.origin === 'player' ? 'player' : 'linlan',
    durationTicks,
    payload,
    payloadJson
  };
}

function appendEvent(state, tick, type, details = {}, causalEventIds = []) {
  const event = {
    eventId: `scheduler-event-${String(state.nextEventSequence).padStart(5, '0')}`,
    sequence: state.nextEventSequence,
    tick,
    type,
    evidenceClass: 'simulation_model',
    causalEventIds: causalEventIds.filter(id => validIdentity(id)),
    ...copy(details)
  };
  state.nextEventSequence += 1;
  state.events.push(event);
  state.events = state.events.slice(-GUEST_TOOL_SCHEDULER_LIMITS.maxEvents);
  return event;
}

function findTask(state, requestId) {
  return state.tasks.find(task => task.requestId === requestId) || null;
}

function result(task) {
  return task ? copy(task) : null;
}

function pruneTerminal(state, tick) {
  const retained = [];
  for (const task of state.tasks) {
    const expired = TERMINAL_STATUSES.has(task.status) && tick - task.terminalTick > GUEST_TOOL_SCHEDULER_LIMITS.terminalRetentionTicks;
    if (!expired) {
      retained.push(task);
      continue;
    }
    state.retiredRequests.push({
      requestId: task.requestId,
      payloadJson: task.payloadJson,
      status: task.status,
      retiredTick: tick
    });
  }
  state.tasks = retained;
  state.retiredRequests = state.retiredRequests.slice(-GUEST_TOOL_SCHEDULER_LIMITS.maxRetiredRequests);
}

export function createGuestToolSchedulerState() {
  return {
    schemaVersion: GUEST_TOOL_SCHEDULER_SCHEMA,
    executionClass: 'deterministic_guest_tool_scheduler_model',
    productionExecution: false,
    guestToolExecutorExecuted: false,
    realCtpInputChainExecuted: false,
    tasks: [],
    retiredRequests: [],
    events: [],
    nextEventSequence: 1,
    recoveryWarnings: []
  };
}

export function getGuestToolTask(state, requestId) {
  return result(findTask(state, requestId));
}

export function submitGuestToolTask(state, tick, request = {}) {
  requireTick(tick);
  let normalized;
  try {
    normalized = normalizeRequest(request);
  } catch {
    return {accepted: false, deduplicated: false, reason: 'invalid_request', task: null};
  }
  pruneTerminal(state, tick);
  const existing = findTask(state, normalized.requestId);
  if (existing) {
    if (existing.kind !== normalized.kind || existing.resourceId !== normalized.resourceId || existing.payloadJson !== normalized.payloadJson) {
      return {accepted: false, deduplicated: false, reason: 'request_identity_conflict', task: result(existing)};
    }
    const newlyAssisted = ACTIVE_STATUSES.has(existing.status) && normalized.origin === 'player' && !existing.playerAssisted;
    if (newlyAssisted) existing.playerAssisted = true;
    const event = appendEvent(state, tick, 'request_deduplicated', {
      requestId: existing.requestId,
      status: existing.status,
      playerAssistanceRecorded: newlyAssisted,
      newTaskCreated: false
    }, [existing.submittedEventId]);
    return {accepted: true, deduplicated: true, reason: null, task: result(existing), eventId: event.eventId};
  }
  if (state.retiredRequests.some(item => item.requestId === normalized.requestId)) {
    return {accepted: false, deduplicated: false, reason: 'request_identity_expired', task: null};
  }
  const activeCount = state.tasks.filter(task => ACTIVE_STATUSES.has(task.status)).length;
  if (activeCount >= GUEST_TOOL_SCHEDULER_LIMITS.maxActive) {
    return {accepted: false, deduplicated: false, reason: 'queue_full', task: null};
  }
  if (state.tasks.length >= GUEST_TOOL_SCHEDULER_LIMITS.maxTasks) {
    return {accepted: false, deduplicated: false, reason: 'task_history_full', task: null};
  }
  const task = {
    requestId: normalized.requestId,
    kind: normalized.kind,
    resourceId: normalized.resourceId,
    origin: normalized.origin,
    playerAssisted: normalized.origin === 'player',
    durationTicks: normalized.durationTicks,
    payload: normalized.payload,
    payloadJson: normalized.payloadJson,
    status: 'queued',
    createdTick: tick,
    startedTick: null,
    completeTick: null,
    cancelRequestedTick: null,
    cancelAckTick: null,
    terminalTick: null,
    result: null,
    submittedEventId: null,
    terminalEventId: null
  };
  const event = appendEvent(state, tick, 'task_submitted', {
    requestId: task.requestId,
    kind: task.kind,
    resourceId: task.resourceId,
    origin: task.origin,
    durationTicks: task.durationTicks
  });
  task.submittedEventId = event.eventId;
  state.tasks.push(task);
  return {accepted: true, deduplicated: false, reason: null, task: result(task), eventId: event.eventId};
}

export function requestGuestToolCancellation(state, tick, requestId) {
  requireTick(tick);
  const task = findTask(state, requestId);
  if (!task) return {accepted: false, deduplicated: false, reason: 'unknown_request', task: null};
  if (TERMINAL_STATUSES.has(task.status)) {
    return {accepted: false, deduplicated: false, reason: 'already_terminal', task: result(task)};
  }
  if (task.status === 'cancel_requested') {
    return {accepted: true, deduplicated: true, reason: null, task: result(task)};
  }
  if (task.status === 'queued') {
    task.status = 'cancelled';
    task.cancelRequestedTick = tick;
    task.cancelAckTick = tick;
    task.terminalTick = tick;
    const event = appendEvent(state, tick, 'task_cancelled', {
      requestId,
      confirmation: 'not_started',
      resourceReleased: true
    }, [task.submittedEventId]);
    task.terminalEventId = event.eventId;
    return {accepted: true, deduplicated: false, reason: null, task: result(task), eventId: event.eventId};
  }
  task.status = 'cancel_requested';
  task.cancelRequestedTick = tick;
  task.cancelAckTick = tick + GUEST_TOOL_SCHEDULER_LIMITS.cancelAckDelayTicks;
  const event = appendEvent(state, tick, 'task_cancel_requested', {
    requestId,
    cancelAckTick: task.cancelAckTick,
    resourceReleased: false
  }, [task.submittedEventId]);
  return {accepted: true, deduplicated: false, reason: null, task: result(task), eventId: event.eventId};
}

export function advanceGuestToolScheduler(state, tick) {
  requireTick(tick);
  const firstSequence = state.nextEventSequence;
  pruneTerminal(state, tick);

  // Completion and cancellation evidence are handled before new dispatch. A
  // cancellation request is not stop evidence and continues to own its resource.
  for (const task of state.tasks) {
    if (task.status === 'cancel_requested' && tick >= task.cancelAckTick) {
      task.status = 'cancelled';
      task.terminalTick = tick;
      task.result = null;
      const event = appendEvent(state, tick, 'task_cancelled', {
        requestId: task.requestId,
        confirmation: 'executor_stop_acknowledged',
        resourceReleased: true
      }, [task.submittedEventId]);
      task.terminalEventId = event.eventId;
    } else if (task.status === 'running' && tick >= task.completeTick) {
      task.status = 'succeeded';
      task.terminalTick = tick;
      task.result = {output: copy(task.payload)};
      const event = appendEvent(state, tick, 'task_succeeded', {
        requestId: task.requestId,
        kind: task.kind,
        resourceId: task.resourceId,
        origin: task.origin,
        playerAssisted: task.playerAssisted,
        result: copy(task.result),
        resourceReleased: true
      }, [task.submittedEventId]);
      task.terminalEventId = event.eventId;
    }
  }

  const runningCount = () => state.tasks.filter(task => ['running', 'cancel_requested'].includes(task.status)).length;
  const candidates = state.tasks.filter(task => task.status === 'queued')
    .sort((left, right) => left.createdTick - right.createdTick || left.requestId.localeCompare(right.requestId));
  for (const task of candidates) {
    if (runningCount() >= GUEST_TOOL_SCHEDULER_LIMITS.maxRunning) break;
    const conflict = state.tasks.some(other => other.requestId !== task.requestId && other.resourceId === task.resourceId &&
      ['running', 'cancel_requested'].includes(other.status));
    if (conflict) continue;
    task.status = 'running';
    task.startedTick = tick;
    task.completeTick = tick + task.durationTicks;
    appendEvent(state, tick, 'task_started', {
      requestId: task.requestId,
      resourceId: task.resourceId,
      completeTick: task.completeTick,
      resourceAcquired: true
    }, [task.submittedEventId]);
  }
  return state.events.filter(event => event.sequence >= firstSequence).map(copy);
}

export function receiveGuestToolLateCompletion(state, tick, requestId, completion = {}) {
  requireTick(tick);
  const task = findTask(state, requestId);
  if (!task || !TERMINAL_STATUSES.has(task.status)) {
    return {accepted: false, reason: 'terminal_not_submitted', task: result(task)};
  }
  const before = JSON.stringify(task);
  const event = appendEvent(state, tick, 'late_completion_ignored', {
    requestId,
    terminalStatus: task.status,
    receivedStatus: typeof completion.status === 'string' ? completion.status.slice(0, 32) : 'unknown',
    terminalUnchanged: true,
    resourceReleasedAgain: false
  }, [task.terminalEventId || task.submittedEventId]);
  if (JSON.stringify(task) !== before) throw new Error('late completion mutated a terminal task');
  return {accepted: false, reason: 'terminal_immutable', task: result(task), eventId: event.eventId};
}

function restoreTask(saved) {
  const normalized = normalizeRequest(saved);
  if (!['queued', 'running', 'cancel_requested', 'succeeded', 'cancelled'].includes(saved.status)) throw new TypeError('invalid task status');
  const task = {
    requestId: normalized.requestId,
    kind: normalized.kind,
    resourceId: normalized.resourceId,
    origin: normalized.origin,
    playerAssisted: saved.playerAssisted === true || normalized.origin === 'player',
    durationTicks: normalized.durationTicks,
    payload: normalized.payload,
    payloadJson: normalized.payloadJson,
    status: saved.status,
    createdTick: safeTick(saved.createdTick),
    startedTick: safeTick(saved.startedTick),
    completeTick: safeTick(saved.completeTick),
    cancelRequestedTick: safeTick(saved.cancelRequestedTick),
    cancelAckTick: safeTick(saved.cancelAckTick),
    terminalTick: safeTick(saved.terminalTick),
    result: null,
    submittedEventId: validIdentity(saved.submittedEventId) ? saved.submittedEventId : null,
    terminalEventId: validIdentity(saved.terminalEventId) ? saved.terminalEventId : null
  };
  if (task.createdTick === null) throw new TypeError('missing createdTick');
  if (['running', 'cancel_requested'].includes(task.status) &&
    (task.startedTick === null || task.completeTick === null || task.completeTick < task.startedTick)) throw new TypeError('invalid running timing');
  if (task.status === 'cancel_requested' &&
    (task.cancelRequestedTick === null || task.cancelAckTick === null || task.cancelAckTick < task.cancelRequestedTick)) throw new TypeError('invalid cancellation timing');
  if (TERMINAL_STATUSES.has(task.status)) {
    if (task.terminalTick === null) throw new TypeError('terminal task has no terminalTick');
    if (task.status === 'cancelled' && saved.result !== null) throw new TypeError('cancelled task cannot have a success result');
    if (task.status === 'succeeded') {
      const output = canonicalize(saved.result?.output);
      if (JSON.stringify(output) !== task.payloadJson) throw new TypeError('success result does not match the immutable payload');
      task.result = {output};
    }
  } else if (saved.result !== null) throw new TypeError('active task cannot have a terminal result');
  return task;
}

export function restoreGuestToolSchedulerState(saved) {
  const fresh = createGuestToolSchedulerState();
  if (!saved || saved.schemaVersion !== GUEST_TOOL_SCHEDULER_SCHEMA) {
    fresh.recoveryWarnings = saved ? ['unsupported_scheduler_save'] : [];
    return fresh;
  }
  const warnings = [];
  const identities = new Set();
  for (const savedTask of (Array.isArray(saved.tasks) ? saved.tasks : []).slice(-GUEST_TOOL_SCHEDULER_LIMITS.maxTasks)) {
    try {
      if (identities.has(savedTask?.requestId)) throw new TypeError('duplicate request identity');
      const task = restoreTask(savedTask);
      identities.add(task.requestId);
      fresh.tasks.push(task);
    } catch {
      warnings.push(`discarded_invalid_task:${typeof savedTask?.requestId === 'string' ? savedTask.requestId.slice(0, 128) : 'unknown'}`);
    }
  }
  fresh.retiredRequests = (Array.isArray(saved.retiredRequests) ? saved.retiredRequests : []).filter(item =>
    validIdentity(item?.requestId) && typeof item.payloadJson === 'string' && TERMINAL_STATUSES.has(item.status) && Number.isSafeInteger(item.retiredTick)
  ).slice(-GUEST_TOOL_SCHEDULER_LIMITS.maxRetiredRequests).map(item => ({
    requestId: item.requestId,
    payloadJson: item.payloadJson,
    status: item.status,
    retiredTick: item.retiredTick
  }));
  let previousSequence = 0;
  const restoredEvents = [];
  for (const event of (Array.isArray(saved.events) ? saved.events : []).slice(-GUEST_TOOL_SCHEDULER_LIMITS.maxEvents)) {
    const expectedId = Number.isSafeInteger(event?.sequence) && event.sequence > 0
      ? `scheduler-event-${String(event.sequence).padStart(5, '0')}` : null;
    if (!validIdentity(event?.eventId) || event.eventId !== expectedId || event.sequence <= previousSequence ||
      !Number.isSafeInteger(event.tick) || event.tick < 0 || typeof event.type !== 'string' || event.evidenceClass !== 'simulation_model') {
      warnings.push('discarded_invalid_or_nonmonotonic_event_tail');
      break;
    }
    restoredEvents.push(copy(event));
    previousSequence = event.sequence;
  }
  fresh.events = restoredEvents;
  fresh.nextEventSequence = Math.max(1, Number.isSafeInteger(saved.nextEventSequence) ? saved.nextEventSequence : 1, previousSequence + 1);
  fresh.recoveryWarnings = warnings.slice(0, 16);
  return fresh;
}
