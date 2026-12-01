export const ROVER_LIMITS = Object.freeze({
  events: 480,
  operations: 96,
  input_queue: 64,
  display_queue: 4,
  frame_ids_per_operation: 12
});

export const ROVER_SITES = Object.freeze([
  Object.freeze({id: 'moss_hollow', label: '光苔洼', x: 13, y: 18, radius: 2.2, sample_label: '光苔光谱与样本'}),
  Object.freeze({id: 'wind_tablet', label: '风蚀碑', x: 34, y: 8, radius: 2.4, sample_label: '碑文拓片与路线片段'})
]);

export const ROVER_OBSTACLES = Object.freeze([
  Object.freeze({id: 'rock_01', x: 18, y: 21, radius: 1.1}),
  Object.freeze({id: 'rock_02', x: 21, y: 15, radius: 1.25}),
  Object.freeze({id: 'rock_03', x: 25, y: 19, radius: 1.4}),
  Object.freeze({id: 'rock_04', x: 28, y: 12, radius: 1.05}),
  Object.freeze({id: 'rock_05', x: 31, y: 18, radius: 1.3}),
  Object.freeze({id: 'rock_06', x: 37, y: 13, radius: 1.15}),
  Object.freeze({id: 'rock_07', x: 9, y: 12, radius: 0.9})
]);

export const ROVER_MODEL_POLICY = Object.freeze({
  tick_ms: 50,
  main_connect_ticks: 3,
  channel_connect_ticks: 2,
  input_service_ticks: 2,
  display_delivery_ticks: 2,
  frame_interval_ticks: 2,
  scan_ticks: 30,
  forward_units_per_second: 5,
  reverse_units_per_second: 3,
  turn_radians_per_second: 1.9,
  note: 'All delays, capacities and movement values are explicit game-model policies, not measured CTP production timing.'
});

const CODES = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space']);
const TERMINAL_OPERATION_STATES = new Set(['completed', 'ready', 'disconnected', 'terminated', 'superseded']);
const KNOWLEDGE = {
  session: 'G05B-K-SESSION-001',
  input: 'G05B-K-INPUT-001',
  proxy: 'G05B-K-INPUT-QUEUE-001',
  guest: 'G05B-K-GUEST-INPUT-001',
  display: 'G05B-K-DISPLAY-001',
  business: 'G05B-K-BUSINESS-001'
};

function freshHeldControls() {
  return {KeyW: false, KeyS: false, KeyA: false, KeyD: false, Space: false};
}

export function createRoverState() {
  return {
    schema_version: 'ctp_world.rover.v1',
    execution_class: 'simulation_model',
    model_policy: {...ROVER_MODEL_POLICY},
    session: {
      session_id: null,
      state: 'disconnected',
      main_channel: 'idle',
      input_channel: 'idle',
      display_channel: 'idle'
    },
    connection: null,
    input_gestures: {},
    guest: {
      application: 'misty_valley_rover',
      revision: 0,
      rover: {x: 6, y: 23, heading: -0.62, speed: 0},
      held_controls: freshHeldControls(),
      control_operations: {},
      scan: {site_id: null, progress: 0},
      discoveries: [],
      blocked: false,
      dirty: false,
      force_frame: false,
      last_frame_tick: -1000,
      last_operation_id: null
    },
    client: {
      frame_id: null,
      frame_sequence: 0,
      frame_metadata: null,
      revision: 0,
      display_state: 'no_signal',
      findings: [],
      presented_frame_id: null,
      presented_findings: [],
      bitmap_resident: false
    },
    queues: {input: [], display: []},
    operations: [],
    events: [],
    next_event_sequence: 1,
    next_message_sequence: 1,
    next_frame_sequence: 1,
    goal: {id: 'first_field_finding', achieved: false, operation_id: null, site_id: null},
    metrics: {
      accepted_inputs: 0,
      consumed_inputs: 0,
      produced_frames: 0,
      delivered_frames: 0,
      presented_frames: 0,
      backpressure_skipped: 0
    },
    recovery: {restored: false, previous_frame_id: null}
  };
}

function operationFor(state, operationId) {
  return state.operations.find(operation => operation.operation_id === operationId) || null;
}

function protectedOperationIds(state) {
  const protectedIds = new Set([
    state.goal?.operation_id,
    state.connection?.operation_id,
    state.guest?.last_operation_id,
    state.client?.frame_metadata?.operation_id
  ]);
  for (const operationId of Object.values(state.guest?.control_operations || {})) protectedIds.add(operationId);
  for (const input of state.queues?.input || []) protectedIds.add(input.operation_id);
  for (const frame of state.queues?.display || []) protectedIds.add(frame.operation_id);
  if (state.client?.frame_id) {
    for (const operation of state.operations) {
      if (operation.frame_ids?.includes(state.client.frame_id)) protectedIds.add(operation.operation_id);
    }
  }
  protectedIds.delete(null);
  protectedIds.delete(undefined);
  return protectedIds;
}

function historyEventRoots(state) {
  const roots = [];
  for (const operation of state.operations) roots.push(operation.last_event_id, operation.consumed_event_id);
  for (const input of state.queues.input) roots.push(input.accepted_event_id, input.enqueued_event_id);
  for (const frame of state.queues.display) roots.push(frame.produced_event_id);
  for (const value of Object.values(state.connection || {})) {
    if (typeof value === 'string' && value.startsWith('rover-event-')) roots.push(value);
  }
  roots.push(state.client.frame_metadata?.produced_event_id, state.client.frame_metadata?.delivered_event_id);
  return roots.filter(Boolean);
}

function causalClosure(roots, byId) {
  const required = new Set();
  const missing = new Set();
  function requireAncestry(eventId) {
    if (!eventId || required.has(eventId)) return;
    const event = byId.get(eventId);
    if (!event) {
      missing.add(eventId);
      return;
    }
    required.add(eventId);
    for (const parent of event.causal_event_ids || []) requireAncestry(parent);
  }
  for (const root of roots) requireAncestry(root);
  return {required, missing};
}

function evictOldestTerminalOperation(state) {
  const protectedIds = protectedOperationIds(state);
  const index = state.operations.findIndex(operation =>
    TERMINAL_OPERATION_STATES.has(operation.status) && !protectedIds.has(operation.operation_id)
  );
  if (index < 0) return false;
  state.operations.splice(index, 1);
  return true;
}

function trimOperations(state) {
  while (state.operations.length > ROVER_LIMITS.operations) {
    if (!evictOldestTerminalOperation(state)) break;
  }
}

function recoverOperationAdmissionSlot(state) {
  // A rejected release emits no event, so event-driven trimming alone cannot
  // recover an exactly full history when the world otherwise becomes idle.
  if (state.operations.length >= ROVER_LIMITS.operations) {
    evictOldestTerminalOperation(state);
  }
}

function markTruncatedOperations(state, byId) {
  for (const operation of state.operations) {
    const {missing} = causalClosure([operation.last_event_id, operation.consumed_event_id], byId);
    if (!missing.size) continue;
    operation.history_truncated = true;
    operation.history_truncated_missing_events = missing.size;
  }
}

function trimHistory(state) {
  trimOperations(state);
  let byId = new Map(state.events.map(event => [event.event_id, event]));
  let {required} = causalClosure(historyEventRoots(state), byId);
  while (required.size > ROVER_LIMITS.events && evictOldestTerminalOperation(state)) {
    ({required} = causalClosure(historyEventRoots(state), byId));
  }
  const retained = new Set(required);
  for (let index = state.events.length - 1; index >= 0 && retained.size < ROVER_LIMITS.events; index -= 1) {
    retained.add(state.events[index].event_id);
  }
  state.events = state.events.filter(event => retained.has(event.event_id));
  if (state.events.length > ROVER_LIMITS.events) state.events = state.events.slice(-ROVER_LIMITS.events);
  byId = new Map(state.events.map(event => [event.event_id, event]));
  markTruncatedOperations(state, byId);
}

function record(state, tick, operationId, type, knowledgeId, summary, details = {}, emit) {
  const operation = operationFor(state, operationId);
  const {causal_event_ids: suppliedParents, ...rest} = details;
  const parents = Array.isArray(suppliedParents)
    ? suppliedParents
    : operation?.last_event_id ? [operation.last_event_id] : [];
  const causalEventIds = [...new Set(parents.filter(parent => typeof parent === 'string' && parent))];
  const event = {
    event_id: `rover-event-${state.next_event_sequence}`,
    sequence: state.next_event_sequence,
    operation_id: operationId || null,
    causal_event_ids: causalEventIds,
    causal_event_id: causalEventIds.at(-1) || null,
    tick,
    type,
    knowledge_id: knowledgeId,
    summary,
    evidence_class: 'simulation_model',
    business_object: 'misty_valley_rover',
    ...rest
  };
  state.next_event_sequence += 1;
  state.events.push(event);
  if (operation) operation.last_event_id = event.event_id;
  trimHistory(state);
  emit?.(event);
  return event;
}

function beginOperation(state, operationId, kind, tick, action = null) {
  const operation = {
    operation_id: operationId,
    kind,
    action,
    gesture_id: action?.gesture_id || null,
    status: 'accepted',
    created_tick: tick,
    guest_revision: null,
    delivered_revision: null,
    delivered_frame_id: null,
    consumed_event_id: null,
    last_event_id: null,
    terminal_reason: null,
    frame_ids: []
  };
  state.operations.push(operation);
  trimOperations(state);
  return operation;
}

function validIdentity(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._:-]{3,128}$/.test(value);
}

export function connectRover(state, tick, operationId, sessionId, emit) {
  if (state.session.state !== 'disconnected' || !validIdentity(operationId) || !validIdentity(sessionId) || operationFor(state, operationId)) return false;
  const operation = beginOperation(state, operationId, 'connect', tick);
  operation.status = 'connecting';
  state.session = {
    session_id: sessionId,
    state: 'connecting',
    main_channel: 'connecting',
    input_channel: 'waiting_for_main',
    display_channel: 'waiting_for_main'
  };
  state.connection = {
    operation_id: operationId,
    main_remaining_ticks: state.model_policy.main_connect_ticks,
    input_remaining_ticks: null,
    display_remaining_ticks: null,
    input_creating_event_id: null,
    display_creating_event_id: null,
    input_ready_event_id: null,
    display_ready_event_id: null
  };
  state.client.display_state = 'waiting_for_connection';
  state.client.bitmap_resident = false;
  record(state, tick, operationId, 'session_requested', KNOWLEDGE.session, '玩家请求启动云电脑并进入雾溪谷', {
    source: 'studio.cloud_terminal', target: 'client.session', session_id: sessionId
  }, emit);
  record(state, tick, operationId, 'main_channel_connecting', KNOWLEDGE.session, 'Main 正在建立；输入与显示尚未就绪', {
    source: 'client.session', target: 'main_channel'
  }, emit);
  return true;
}

function nearbySite(state) {
  const rover = state.guest.rover;
  return ROVER_SITES.find(site => Math.hypot(rover.x - site.x, rover.y - site.y) <= site.radius + 0.8) || null;
}

function queueFrame(state, tick, operationId, reason, emit, produceFrame, causalEventIds) {
  if (state.session.state !== 'ready') return null;
  if (state.queues.display.length >= Math.min(ROVER_LIMITS.display_queue, state.model_policy.display_queue_capacity || ROVER_LIMITS.display_queue)) {
    state.metrics.backpressure_skipped += 1;
    state.guest.last_frame_tick = tick;
    record(state, tick, operationId, 'display_frame_backpressure', KNOWLEDGE.display, 'Display 队列已满，本次应用图像生产被明确跳过', {
      source: 'guest.rover_application', target: 'display_channel',
      queue_depth: state.queues.display.length,
      capacity: ROVER_LIMITS.display_queue,
      reason,
      causal_event_ids: causalEventIds
    }, emit);
    return null;
  }
  const sequence = state.next_frame_sequence;
  const site = nearbySite(state);
  const frame = {
    frame_id: `${state.session.session_id}:frame:${sequence}`,
    sequence,
    revision: state.guest.revision,
    created_tick: tick,
    operation_id: operationId || null,
    width: 640,
    height: 360,
    format: 'ImageBitmap',
    pixel_format: 'RGBA8',
    encoding: 'uncompressed_model_image',
    production_ctp_video: false,
    h264: false,
    reason,
    remaining_ticks: state.model_policy.display_delivery_ticks,
    metadata: {
      nearby_site_id: site?.id || null,
      scan_progress: state.guest.scan.progress,
      findings: [...state.guest.discoveries],
      rover_revision: state.guest.revision
    }
  };
  const rendered = produceFrame?.({state, tick, frame}) || null;
  frame.payload_registered = rendered?.payload_registered === true;
  frame.renderer = rendered?.renderer || 'metadata_only_test';
  state.next_frame_sequence += 1;
  state.guest.last_frame_tick = tick;
  state.guest.dirty = false;
  state.guest.force_frame = false;
  state.metrics.produced_frames += 1;
  const operation = operationFor(state, operationId);
  if (operation) {
    if (!TERMINAL_OPERATION_STATES.has(operation.status) || operation.status === 'ready') operation.status = 'display_pending';
    operation.frame_ids.push(frame.frame_id);
    operation.frame_ids = operation.frame_ids.slice(-ROVER_LIMITS.frame_ids_per_operation);
  }
  const produced = record(state, tick, operationId, 'display_frame_produced', KNOWLEDGE.display, `Guest 已生成模型图像 ${frame.frame_id}`, {
    source: 'guest.rover_application', target: 'display_channel',
    frame_id: frame.frame_id,
    frame_sequence: sequence,
    revision: frame.revision,
    reason,
    queue_depth: state.queues.display.length + 1,
    payload_registered: frame.payload_registered,
    causal_event_ids: causalEventIds
  }, emit);
  frame.produced_event_id = produced.event_id;
  state.queues.display.push(frame);
  return frame;
}

function finishConnectionIfReady(state, tick, emit, produceFrame) {
  const connection = state.connection;
  if (!connection || state.session.input_channel !== 'ready' || state.session.display_channel !== 'ready') return;
  state.session.state = 'ready';
  const operationId = connection.operation_id;
  const operation = operationFor(state, operationId);
  if (operation) operation.status = 'ready';
  const ready = record(state, tick, operationId, 'rover_session_ready', KNOWLEDGE.session, '会话、Input 与 Display 均已就绪，可以驾驶探索车', {
    source: 'client.session', target: 'studio.cloud_terminal',
    causal_event_ids: [connection.input_ready_event_id, connection.display_ready_event_id]
  }, emit);
  state.connection = null;
  state.guest.dirty = true;
  state.guest.force_frame = true;
  state.guest.last_operation_id = operationId;
  queueFrame(state, tick, operationId, 'initial_guest_frame', emit, produceFrame, [ready.event_id]);
}

function advanceConnection(state, tick, emit, produceFrame) {
  const connection = state.connection;
  if (!connection) return;
  const operationId = connection.operation_id;
  if (connection.main_remaining_ticks > 0) {
    connection.main_remaining_ticks -= 1;
    if (connection.main_remaining_ticks === 0) {
      state.session.main_channel = 'ready';
      state.session.state = 'main_ready';
      const mainReady = record(state, tick, operationId, 'main_channel_ready', KNOWLEDGE.session, 'Main 已就绪；这不等于输入或显示已经交付', {
        source: 'main_channel', target: 'client.session'
      }, emit);
      for (const channel of ['input', 'display']) {
        state.session[`${channel}_channel`] = 'creating';
        connection[`${channel}_remaining_ticks`] = state.model_policy.channel_connect_ticks;
        const creating = record(state, tick, operationId, `${channel}_channel_creating`, channel === 'input' ? KNOWLEDGE.input : KNOWLEDGE.display, `${channel === 'input' ? 'Input' : 'Display'} 按显式模型依赖开始创建`, {
          source: 'client.session', target: `${channel}_channel`,
          model_policy: 'starts_after_main_ready', causal_event_ids: [mainReady.event_id]
        }, emit);
        connection[`${channel}_creating_event_id`] = creating.event_id;
      }
    }
  }
  for (const channel of ['input', 'display']) {
    const key = `${channel}_remaining_ticks`;
    if (connection[key] === null || connection[key] <= 0) continue;
    connection[key] -= 1;
    if (connection[key] === 0) {
      state.session[`${channel}_channel`] = 'ready';
      const ready = record(state, tick, operationId, `${channel}_channel_ready`, channel === 'input' ? KNOWLEDGE.input : KNOWLEDGE.display, `${channel === 'input' ? 'Input' : 'Display'} 已就绪`, {
        source: `${channel}_channel`, target: 'client.session',
        causal_event_ids: [connection[`${channel}_creating_event_id`]]
      }, emit);
      connection[`${channel}_ready_event_id`] = ready.event_id;
    }
  }
  finishConnectionIfReady(state, tick, emit, produceFrame);
}

export function submitRoverInput(state, tick, operationId, action, emit) {
  if (state.session.state !== 'ready' || state.session.input_channel !== 'ready' || state.session.display_channel !== 'ready') return false;
  if (!validIdentity(operationId) || operationFor(state, operationId) || !action || !CODES.has(action.code) || !['down', 'up'].includes(action.phase) || !validIdentity(action.gesture_id)) return false;
  const activeGesture = state.input_gestures[action.code];
  if (action.phase === 'down' && activeGesture) return false;
  if (action.phase === 'up' && activeGesture !== action.gesture_id) return false;
  const queueLimit = action.phase === 'down' ? ROVER_LIMITS.input_queue - CODES.size : ROVER_LIMITS.input_queue;
  const operationLimit = action.phase === 'down' ? ROVER_LIMITS.operations - CODES.size : ROVER_LIMITS.operations;
  if (state.queues.input.length >= queueLimit || state.operations.length >= operationLimit) return false;
  const normalized = {
    code: action.code,
    phase: action.phase,
    gesture_id: action.gesture_id,
    reason: typeof action.reason === 'string' ? action.reason.slice(0, 80) : null,
    source: 'studio.cloud_terminal'
  };
  if (normalized.phase === 'down') state.input_gestures[normalized.code] = normalized.gesture_id;
  else delete state.input_gestures[normalized.code];
  const operation = beginOperation(state, operationId, 'rover_input', tick, normalized);
  operation.status = 'input_queued';
  state.metrics.accepted_inputs += 1;
  const accepted = record(state, tick, operationId, 'client_input_accepted', KNOWLEDGE.input, `客户端接受 ${normalized.code} ${normalized.phase} 意图；Guest 与 Client 画面尚未改变`, {
    source: 'studio.cloud_terminal', target: 'input_channel',
    action: normalized, gesture_id: normalized.gesture_id
  }, emit);
  const input = {
    message_id: `input-message-${state.next_message_sequence}`,
    operation_id: operationId,
    action: normalized,
    remaining_ticks: state.model_policy.input_service_ticks,
    accepted_event_id: accepted.event_id,
    enqueued_event_id: null
  };
  state.next_message_sequence += 1;
  state.queues.input.push(input);
  const enqueued = record(state, tick, operationId, 'input_message_enqueued', KNOWLEDGE.proxy, '输入消息进入有界模型队列，等待 Guest 消费', {
    source: 'input_channel', target: 'guest.input_boundary',
    message_id: input.message_id, action: normalized,
    queue_depth: state.queues.input.length,
    causal_event_ids: [accepted.event_id]
  }, emit);
  input.enqueued_event_id = enqueued.event_id;
  return true;
}

function consumeInput(state, tick, input, emit) {
  const {operation_id: operationId, action} = input;
  const operation = operationFor(state, operationId);
  const consumed = record(state, tick, operationId, 'guest_input_consumed', KNOWLEDGE.guest, `Guest 消费 ${action.code} ${action.phase}`, {
    source: 'guest.input_boundary', target: 'guest.rover_application',
    message_id: input.message_id, action, gesture_id: action.gesture_id,
    causal_event_ids: [input.enqueued_event_id]
  }, emit);
  if (operation) operation.consumed_event_id = consumed.event_id;
  state.guest.held_controls[action.code] = action.phase === 'down';
  if (action.phase === 'down') state.guest.control_operations[action.code] = operationId;
  else delete state.guest.control_operations[action.code];
  state.guest.revision += 1;
  state.guest.dirty = true;
  state.guest.force_frame = true;
  state.guest.last_operation_id = operationId;
  state.metrics.consumed_inputs += 1;
  if (operation) {
    operation.status = 'guest_changed';
    operation.guest_revision = state.guest.revision;
  }
  const changed = record(state, tick, operationId, 'guest_application_changed', KNOWLEDGE.guest, `Guest 按键状态已变为 ${action.code}=${action.phase === 'down'}`, {
    source: 'guest.rover_application', target: 'display_channel',
    revision: state.guest.revision, action,
    held_controls: {...state.guest.held_controls},
    causal_event_ids: [consumed.event_id]
  }, emit);
  supersedeStaleOperations(state, tick, emit);
  return changed.event_id;
}

function collisionAt(state, x, y) {
  if (x < 1 || x > 43 || y < 1 || y > 29) return true;
  return ROVER_OBSTACLES.some(obstacle => Math.hypot(x - obstacle.x, y - obstacle.y) < obstacle.radius + 0.55);
}

function activeControlOperations(state) {
  return [...new Set(Object.entries(state.guest.held_controls)
    .filter(([code, held]) => held && code !== 'Space')
    .map(([code]) => state.guest.control_operations[code])
    .filter(Boolean))];
}

function supersedeStaleOperations(state, tick, emit) {
  const protectedIds = protectedOperationIds(state);
  for (const candidate of [...state.operations]) {
    const operation = operationFor(state, candidate.operation_id);
    if (!operation || protectedIds.has(operation.operation_id)) continue;
    let reason = null;
    if (operation.status === 'guest_changed' && operation.guest_revision < state.guest.revision &&
        !state.queues.display.some(frame => frame.operation_id === operation.operation_id)) {
      reason = 'guest_revision_superseded';
    } else if (operation.status === 'delivered' && operation.delivered_frame_id &&
        operation.delivered_frame_id !== state.client.frame_id) {
      reason = 'display_frame_superseded';
    }
    if (!reason) continue;
    operation.status = 'superseded';
    operation.terminal_reason = reason;
    record(state, tick, operation.operation_id, 'operation_superseded', reason === 'guest_revision_superseded' ? KNOWLEDGE.guest : KNOWLEDGE.display,
      reason === 'guest_revision_superseded' ? '后续 Guest revision 已取代此操作，且它没有排队等待的 Display Frame' : '更新 Frame 已取代这个尚未呈现的 delivered Frame', {
        source: reason === 'guest_revision_superseded' ? 'guest.rover_application' : 'client.display_sink',
        target: 'studio.cloud_terminal', reason,
        guest_revision: operation.guest_revision,
        delivered_frame_id: operation.delivered_frame_id
      }, emit);
  }
}

function advanceGuest(state, tick, emit, produceFrame) {
  let applicationEventId = null;
  let applicationOperationId = state.guest.last_operation_id;
  const activeOperations = activeControlOperations(state);
  if (activeOperations.length) applicationOperationId = activeOperations.at(-1);
  const rover = state.guest.rover;
  const held = state.guest.held_controls;
  const dt = state.model_policy.tick_ms / 1000;
  const turn = (held.KeyA ? -1 : 0) + (held.KeyD ? 1 : 0);
  const desiredSpeed = (held.KeyW ? state.model_policy.forward_units_per_second : 0) - (held.KeyS ? state.model_policy.reverse_units_per_second : 0);
  const old = {...rover};
  const wasBlocked = state.guest.blocked;
  rover.heading += turn * state.model_policy.turn_radians_per_second * dt;
  rover.speed = desiredSpeed;
  if (desiredSpeed !== 0) {
    const dx = Math.cos(rover.heading) * desiredSpeed * dt;
    const dy = Math.sin(rover.heading) * desiredSpeed * dt;
    const targetX = rover.x + dx;
    const targetY = rover.y + dy;
    if (!collisionAt(state, targetX, targetY)) {
      rover.x = targetX; rover.y = targetY;
      state.guest.blocked = false;
    } else if (!collisionAt(state, targetX, rover.y)) {
      rover.x = targetX; state.guest.blocked = true;
    } else if (!collisionAt(state, rover.x, targetY)) {
      rover.y = targetY; state.guest.blocked = true;
    } else {
      rover.speed = 0; state.guest.blocked = true;
    }
  } else {
    state.guest.blocked = false;
  }
  const poseChanged = Math.abs(old.x - rover.x) > 1e-9 || Math.abs(old.y - rover.y) > 1e-9 || Math.abs(old.heading - rover.heading) > 1e-9 || old.speed !== rover.speed;
  const site = nearbySite(state);
  const previousScan = {...state.guest.scan};
  let discoveredSite = null;
  if (held.Space && site && !state.guest.discoveries.includes(site.id)) {
    if (state.guest.scan.site_id !== site.id) state.guest.scan = {site_id: site.id, progress: 0};
    state.guest.scan.progress = Math.min(1, state.guest.scan.progress + 1 / state.model_policy.scan_ticks);
    if (state.guest.scan.progress >= 1) {
      state.guest.discoveries.push(site.id);
      discoveredSite = site;
      state.guest.scan = {site_id: null, progress: 0};
    }
  } else if (state.guest.scan.site_id || state.guest.scan.progress) {
    state.guest.scan = {site_id: null, progress: 0};
  }
  const scanChanged = previousScan.site_id !== state.guest.scan.site_id || Math.abs(previousScan.progress - state.guest.scan.progress) > 1e-9;
  if (poseChanged || scanChanged) {
    state.guest.revision += 1;
    state.guest.dirty = true;
    if (held.Space && state.guest.control_operations.Space) applicationOperationId = state.guest.control_operations.Space;
    const operation = operationFor(state, applicationOperationId);
    if (operation) operation.guest_revision = state.guest.revision;
    const parents = [...new Set([...activeOperations, state.guest.control_operations.Space]
      .map(id => operationFor(state, id)?.consumed_event_id || operationFor(state, id)?.last_event_id)
      .filter(Boolean))];
    const changed = record(state, tick, applicationOperationId, 'guest_application_changed', KNOWLEDGE.guest, discoveredSite ? `Guest 已完成 ${discoveredSite.label} 调查` : 'Guest 探索车状态随持续输入推进', {
      source: 'guest.rover_application', target: 'display_channel',
      revision: state.guest.revision,
      rover: {...rover}, scan: {...state.guest.scan},
      nearby_site_id: site?.id || null,
      causal_event_ids: parents.length ? parents : undefined
    }, emit);
    applicationEventId = changed.event_id;
    supersedeStaleOperations(state, tick, emit);
  }
  if (state.guest.blocked && !wasBlocked && applicationOperationId) {
    record(state, tick, applicationOperationId, 'rover_motion_blocked', KNOWLEDGE.guest, '岩石或谷地边界阻止当前移动；没有随机损坏', {
      source: 'guest.rover_application', target: 'guest.rover_application',
      rover: {...rover}, causal_event_ids: applicationEventId ? [applicationEventId] : undefined
    }, emit);
  }
  if (discoveredSite) {
    applicationOperationId = state.guest.control_operations.Space || applicationOperationId;
    const discovery = record(state, tick, applicationOperationId, 'rover_finding_discovered', KNOWLEDGE.business, `Guest 形成成果：${discoveredSite.sample_label}`, {
      source: 'guest.rover_application', target: 'display_channel',
      site_id: discoveredSite.id, sample_label: discoveredSite.sample_label,
      causal_event_ids: applicationEventId ? [applicationEventId] : undefined
    }, emit);
    applicationEventId = discovery.event_id;
    state.guest.force_frame = true;
    state.guest.last_operation_id = applicationOperationId;
  }
  const due = tick - state.guest.last_frame_tick >= state.model_policy.frame_interval_ticks;
  if (state.guest.force_frame || (state.guest.dirty && due)) {
    const operationId = applicationOperationId || state.guest.last_operation_id;
    const operation = operationFor(state, operationId);
    const parents = applicationEventId ? [applicationEventId] : operation?.last_event_id ? [operation.last_event_id] : [];
    queueFrame(state, tick, operationId, discoveredSite ? 'finding_discovered' : state.guest.force_frame ? 'guest_control_changed' : 'continuous_guest_motion', emit, produceFrame, parents);
  }
}

function advanceInput(state, tick, emit) {
  const due = [];
  const waiting = [];
  for (const input of state.queues.input) {
    input.remaining_ticks -= 1;
    if (input.remaining_ticks <= 0) due.push(input);
    else waiting.push(input);
  }
  state.queues.input = waiting;
  for (const input of due) consumeInput(state, tick, input, emit);
}

function advanceDisplay(state, tick, emit) {
  const frame = state.queues.display[0];
  if (!frame) return;
  frame.remaining_ticks -= 1;
  if (frame.remaining_ticks > 0) return;
  state.queues.display.shift();
  const operationId = frame.operation_id;
  const delivered = record(state, tick, operationId, 'display_frame_delivered', KNOWLEDGE.display, `${frame.frame_id} 已从 Display 交付到 Client`, {
    source: 'display_channel', target: 'client.display_sink',
    frame_id: frame.frame_id, frame_sequence: frame.sequence,
    revision: frame.revision, frame: {...frame, remaining_ticks: 0},
    causal_event_ids: [frame.produced_event_id]
  }, emit);
  state.client.frame_id = frame.frame_id;
  state.client.frame_sequence = frame.sequence;
  state.client.frame_metadata = {...frame, remaining_ticks: 0, delivered_event_id: delivered.event_id};
  state.client.revision = frame.revision;
  state.client.display_state = 'delivered';
  state.client.presented_frame_id = null;
  state.client.bitmap_resident = false;
  state.client.findings = [...new Set([...state.client.findings, ...(frame.metadata?.findings || [])])];
  state.metrics.delivered_frames += 1;
  state.recovery.restored = false;
  const operation = operationFor(state, operationId);
  if (operation) {
    operation.status = 'delivered';
    operation.delivered_revision = frame.revision;
    operation.delivered_frame_id = frame.frame_id;
  }
  supersedeStaleOperations(state, tick, emit);
}

export function presentRoverFrame(state, tick, frameId, emit) {
  if (state.session.state !== 'ready' || state.recovery.restored || state.client.frame_id !== frameId || state.client.presented_frame_id === frameId) return false;
  const metadata = state.client.frame_metadata;
  const operationId = metadata?.operation_id || null;
  state.client.presented_frame_id = frameId;
  state.client.bitmap_resident = true;
  state.client.display_state = 'presented';
  state.metrics.presented_frames += 1;
  const operation = operationFor(state, operationId);
  if (operation) operation.status = 'completed';
  const presented = record(state, tick, operationId, 'client_view_presented', KNOWLEDGE.display, `Client 已实际确认呈现 ${frameId}；没有用本地回显替代交付`, {
    source: 'client.display_sink', target: 'studio.cloud_terminal',
    frame_id: frameId, revision: state.client.revision,
    causal_event_ids: [metadata?.delivered_event_id]
  }, emit);
  for (const siteId of state.client.findings) {
    if (state.client.presented_findings.includes(siteId)) continue;
    state.client.presented_findings.push(siteId);
    record(state, tick, operationId, 'rover_finding_presented', KNOWLEDGE.business, `成果已随 ${frameId} 回到工作室：${siteId}`, {
      source: 'client.display_sink', target: 'studio.sample_rack',
      site_id: siteId, frame_id: frameId,
      causal_event_ids: [presented.event_id]
    }, emit);
    if (!state.goal.achieved) {
      state.goal.achieved = true;
      state.goal.operation_id = operationId;
      state.goal.site_id = siteId;
      record(state, tick, operationId, 'business_goal_achieved', KNOWLEDGE.business, '首个自主勘察成果已经交付并呈现在工作室', {
        source: 'studio.sample_rack', target: 'player.research_station',
        site_id: siteId, frame_id: frameId,
        causal_event_ids: [presented.event_id]
      }, emit);
    }
  }
  return true;
}

export function advanceRover(state, tick, emit, produceFrame) {
  advanceConnection(state, tick, emit, produceFrame);
  advanceInput(state, tick, emit);
  if (state.session.state === 'ready') advanceGuest(state, tick, emit, produceFrame);
  advanceDisplay(state, tick, emit);
  recoverOperationAdmissionSlot(state);
}

export function disconnectRover(state, tick, operationId, emit) {
  if (state.session.state === 'disconnected' || !validIdentity(operationId) || operationFor(state, operationId)) return false;
  const operation = beginOperation(state, operationId, 'disconnect', tick);
  operation.status = 'disconnected';
  const discardedFrameIds = state.queues.display.map(frame => frame.frame_id);
  const terminatedEventIds = [];
  for (const pending of state.operations) {
    if (pending === operation || TERMINAL_OPERATION_STATES.has(pending.status)) continue;
    pending.status = 'terminated';
    pending.terminal_reason = 'session_disconnected';
    const terminated = record(state, tick, pending.operation_id, 'operation_terminated', KNOWLEDGE.session, '会话断开，未完成操作已逐项终止', {
      source: 'client.session', target: 'studio.cloud_terminal',
      reason: 'session_disconnected'
    }, emit);
    terminatedEventIds.push(terminated.event_id);
  }
  state.session = {session_id: null, state: 'disconnected', main_channel: 'idle', input_channel: 'idle', display_channel: 'idle'};
  state.connection = null;
  state.queues.input = [];
  state.queues.display = [];
  state.input_gestures = {};
  state.guest.held_controls = freshHeldControls();
  state.guest.control_operations = {};
  state.guest.scan = {site_id: null, progress: 0};
  state.guest.rover.speed = 0;
  state.guest.dirty = false;
  state.guest.force_frame = false;
  state.client.display_state = 'no_signal';
  state.client.bitmap_resident = false;
  record(state, tick, operationId, 'session_disconnected', KNOWLEDGE.session, '模型会话已断开；已交付成果与历史事件保留', {
    source: 'studio.cloud_terminal', target: 'client.session',
    discarded_frame_ids: discardedFrameIds,
    causal_event_ids: terminatedEventIds
  }, emit);
  return true;
}

function finite(value, fallback) {
  return Number.isFinite(Number(value)) ? Number(value) : fallback;
}

function validEvent(event) {
  return event && typeof event.event_id === 'string' && Number.isInteger(event.sequence) && Array.isArray(event.causal_event_ids);
}

export function restoreRoverState(saved) {
  const fresh = createRoverState();
  if (!saved || saved.schema_version !== fresh.schema_version) return fresh;
  const restored = {
    ...fresh,
    execution_class: 'simulation_model',
    model_policy: {...ROVER_MODEL_POLICY},
    session: {...fresh.session, ...(saved.session || {})},
    guest: {
      ...fresh.guest,
      ...(saved.guest || {}),
      rover: {...fresh.guest.rover, ...(saved.guest?.rover || {})},
      held_controls: freshHeldControls(),
      control_operations: {},
      scan: {site_id: null, progress: 0},
      discoveries: Array.isArray(saved.guest?.discoveries) ? saved.guest.discoveries.filter(id => ROVER_SITES.some(site => site.id === id)) : [],
      dirty: false,
      force_frame: false
    },
    client: {
      ...fresh.client,
      ...(saved.client || {}),
      findings: Array.isArray(saved.client?.findings) ? saved.client.findings.filter(id => ROVER_SITES.some(site => site.id === id)) : [],
      presented_findings: Array.isArray(saved.client?.presented_findings) ? saved.client.presented_findings.filter(id => ROVER_SITES.some(site => site.id === id)) : [],
      presented_frame_id: null,
      bitmap_resident: false
    },
    connection: null,
    input_gestures: {},
    queues: {input: [], display: []},
    operations: Array.isArray(saved.operations) ? saved.operations.slice(-ROVER_LIMITS.operations).map(operation => ({...operation, action: operation.action ? {...operation.action} : null, frame_ids: Array.isArray(operation.frame_ids) ? operation.frame_ids.slice(-ROVER_LIMITS.frame_ids_per_operation) : []})) : [],
    events: Array.isArray(saved.events) ? saved.events.filter(validEvent).slice(-ROVER_LIMITS.events).map(event => ({...event, evidence_class: 'simulation_model', causal_event_ids: [...event.causal_event_ids]})) : [],
    goal: {...fresh.goal, ...(saved.goal || {})},
    metrics: {...fresh.metrics, ...(saved.metrics || {})},
    recovery: {restored: true, previous_frame_id: saved.client?.frame_id || null}
  };
  const wasReady = restored.session.state === 'ready' && restored.session.session_id;
  if (!wasReady) restored.session = {...fresh.session};
  restored.client.display_state = wasReady ? 'restore_waiting_for_new_frame' : 'no_signal';
  restored.guest.rover.x = Math.max(1, Math.min(43, finite(restored.guest.rover.x, fresh.guest.rover.x)));
  restored.guest.rover.y = Math.max(1, Math.min(29, finite(restored.guest.rover.y, fresh.guest.rover.y)));
  restored.guest.rover.heading = finite(restored.guest.rover.heading, fresh.guest.rover.heading);
  restored.guest.rover.speed = 0;
  restored.guest.revision = Math.max(0, Math.floor(finite(restored.guest.revision, 0)));
  restored.client.revision = Math.max(0, Math.floor(finite(restored.client.revision, 0)));
  restored.guest.dirty = Boolean(wasReady);
  restored.guest.force_frame = Boolean(wasReady);
  restored.guest.last_frame_tick = -1000;
  restored.next_message_sequence = Math.max(1, Math.floor(finite(saved.next_message_sequence, 1)));
  restored.next_frame_sequence = Math.max(1, Math.floor(finite(saved.next_frame_sequence, 1)), Math.floor(finite(restored.client.frame_sequence, 0)) + 1);
  restored.next_event_sequence = Math.max(1, Math.floor(finite(saved.next_event_sequence, 1)), ...restored.events.map(event => event.sequence + 1));
  for (const operation of restored.operations) {
    if (!TERMINAL_OPERATION_STATES.has(operation.status)) {
      operation.status = 'terminated';
      operation.terminal_reason = 'restore_cleared_transient_input_and_bitmap';
    }
  }
  trimHistory(restored);
  return restored;
}
