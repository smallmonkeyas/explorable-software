export const BUSINESS_LIMITS = Object.freeze({events: 160, operations: 32});

const MODEL_POLICY = Object.freeze({
  main_connect_ticks: 3,
  channel_connect_ticks: 2,
  input_service_ticks: 2,
  display_delivery_ticks: 3,
  note: 'Delays and one-display-delivery-per-input are explicit game-model policies, not measured CTP production timing.'
});

export function createBusinessState() {
  return {
    schema_version: 'ctp_world.business.v1',
    execution_class: 'simulation_model',
    model_policy: {...MODEL_POLICY},
    session: {
      session_id: null,
      state: 'disconnected',
      main_channel: 'idle',
      input_channel: 'idle',
      display_channel: 'idle'
    },
    connection: null,
    guest: {application: 'virtual_observation_station', angle_deg: 0, lamp_on: false, revision: 0},
    client: {angle_deg: 0, lamp_on: false, revision: 0, display_state: 'no_signal'},
    queues: {input: [], display: []},
    operations: [],
    events: [],
    next_event_sequence: 1,
    goal: {id: 'first_remote_observation', target_angle_deg: 45, achieved: false, operation_id: null}
  };
}

function clampAngle(value) {
  if (!Number.isFinite(value)) return null;
  return ((Math.round(value) % 360) + 360) % 360;
}

function operationFor(state, operationId) {
  return state.operations.find(operation => operation.operation_id === operationId) || null;
}

function trimOperations(state) {
  while (state.operations.length > BUSINESS_LIMITS.operations) {
    const index = state.operations.findIndex(operation => ['completed', 'ready', 'disconnected'].includes(operation.status));
    if (index < 0) break;
    state.operations.splice(index, 1);
  }
}

function record(state, tick, operationId, type, knowledgeId, summary, details, emit) {
  const operation = operationFor(state, operationId);
  const event = {
    event_id: `business-event-${state.next_event_sequence}`,
    sequence: state.next_event_sequence,
    operation_id: operationId,
    causal_event_id: operation?.last_event_id || null,
    tick,
    type,
    knowledge_id: knowledgeId,
    summary,
    evidence_class: 'simulation_model',
    business_object: 'virtual_observation_station',
    ...details
  };
  state.next_event_sequence += 1;
  state.events.push(event);
  state.events = state.events.slice(-BUSINESS_LIMITS.events);
  if (operation) operation.last_event_id = event.event_id;
  emit?.(event);
  return event;
}

function beginOperation(state, operationId, kind, tick, action = null) {
  let operation = operationFor(state, operationId);
  if (operation) return operation;
  operation = {
    operation_id: operationId,
    kind,
    action,
    status: 'accepted',
    created_tick: tick,
    guest_revision: null,
    delivered_revision: null,
    last_event_id: null
  };
  state.operations.push(operation);
  trimOperations(state);
  return operation;
}

export function connectBusiness(state, tick, operationId, sessionId, emit) {
  if (state.session.state !== 'disconnected' || !operationId || !sessionId || operationFor(state, operationId)) return false;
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
    main_remaining_ticks: MODEL_POLICY.main_connect_ticks,
    input_remaining_ticks: null,
    display_remaining_ticks: null
  };
  state.client.display_state = 'waiting_for_connection';
  record(state, tick, operationId, 'session_requested', 'G04-K-SESSION-001', '玩家请求连接远程研究站', {
    source: 'studio.cloud_terminal', target: 'client.session'
  }, emit);
  record(state, tick, operationId, 'main_channel_connecting', 'G04-K-SESSION-001', 'MainChannel 正在建立；输入与显示尚未就绪', {
    source: 'client.session', target: 'main_channel'
  }, emit);
  return true;
}

function queueDisplay(state, tick, operationId, reason, emit) {
  const delivery = {
    operation_id: operationId,
    revision: state.guest.revision,
    angle_deg: state.guest.angle_deg,
    lamp_on: state.guest.lamp_on,
    reason,
    remaining_ticks: MODEL_POLICY.display_delivery_ticks
  };
  state.queues.display.push(delivery);
  const operation = operationFor(state, operationId);
  if (operation) operation.status = 'display_pending';
  record(state, tick, operationId, 'display_frame_produced', 'G04-K-DISPLAY-001', `显示模型生成修订 ${delivery.revision}`, {
    source: 'guest.virtual_application', target: 'display_channel', revision: delivery.revision,
    angle_deg: delivery.angle_deg, lamp_on: delivery.lamp_on, reason
  }, emit);
}

function finishConnectionIfReady(state, tick, emit) {
  const connection = state.connection;
  if (!connection || state.session.input_channel !== 'ready' || state.session.display_channel !== 'ready') return;
  state.session.state = 'ready';
  const operationId = connection.operation_id;
  state.connection = null;
  const operation = operationFor(state, operationId);
  if (operation) operation.status = 'ready';
  record(state, tick, operationId, 'business_session_ready', 'G04-K-SESSION-001', '会话及必要通道已就绪，可以操作远端观测设备', {
    source: 'client.session', target: 'studio.cloud_terminal'
  }, emit);
  queueDisplay(state, tick, operationId, 'initial_guest_state', emit);
}

export function submitBusinessInput(state, tick, operationId, action, value, emit) {
  if (state.session.state !== 'ready' || state.session.input_channel !== 'ready' || state.session.display_channel !== 'ready') return false;
  if (!operationId || operationFor(state, operationId)) return false;
  if (!['rotate_to', 'set_lamp'].includes(action)) return false;
  if (state.queues.input.length >= BUSINESS_LIMITS.operations || state.queues.display.length >= BUSINESS_LIMITS.operations) return false;
  if (action === 'rotate_to' && typeof value !== 'number') return false;
  if (action === 'set_lamp' && typeof value !== 'boolean') return false;
  const normalized = action === 'rotate_to' ? clampAngle(value) : value;
  if (normalized === null) return false;
  const operation = beginOperation(state, operationId, 'observation_input', tick, {type: action, value: normalized});
  operation.status = 'input_queued';
  record(state, tick, operationId, 'client_input_accepted', 'G04-K-INPUT-001', '客户端已接受操作意图；客户端画面尚未改变', {
    source: 'studio.cloud_terminal', target: 'input_channel', action, value: normalized
  }, emit);
  state.queues.input.push({operation_id: operationId, action, value: normalized, remaining_ticks: MODEL_POLICY.input_service_ticks});
  record(state, tick, operationId, 'input_message_enqueued', 'G04-K-PROXY-001', '输入消息进入模型队列，等待 Guest 消费', {
    source: 'input_channel', target: 'guest.input_boundary', action, value: normalized,
    queue_depth: state.queues.input.length
  }, emit);
  return true;
}

function advanceConnection(state, tick, emit) {
  const connection = state.connection;
  if (!connection) return;
  const operationId = connection.operation_id;
  if (connection.main_remaining_ticks > 0) {
    connection.main_remaining_ticks -= 1;
    if (connection.main_remaining_ticks === 0) {
      state.session.main_channel = 'ready';
      state.session.state = 'main_ready';
      record(state, tick, operationId, 'main_channel_ready', 'G04-K-SESSION-001', 'MainChannel 已就绪；这不等于输入或显示已经交付', {
        source: 'main_channel', target: 'client.session'
      }, emit);
      for (const channel of ['input', 'display']) {
        state.session[`${channel}_channel`] = 'connecting';
        connection[`${channel}_remaining_ticks`] = MODEL_POLICY.channel_connect_ticks;
        record(state, tick, operationId, `${channel}_channel_creating`, channel === 'input' ? 'G04-K-INPUT-001' : 'G04-K-DISPLAY-001', `${channel === 'input' ? 'InputChannel' : 'DisplayChannel'} 按模型依赖策略开始创建`, {
          source: 'client.session', target: `${channel}_channel`, model_policy: 'starts_after_main_ready'
        }, emit);
      }
    }
  }
  for (const channel of ['input', 'display']) {
    const key = `${channel}_remaining_ticks`;
    if (connection[key] === null || connection[key] <= 0) continue;
    connection[key] -= 1;
    if (connection[key] === 0) {
      state.session[`${channel}_channel`] = 'ready';
      record(state, tick, operationId, `${channel}_channel_ready`, channel === 'input' ? 'G04-K-INPUT-001' : 'G04-K-DISPLAY-001', `${channel === 'input' ? 'InputChannel' : 'DisplayChannel'} 已就绪`, {
        source: `${channel}_channel`, target: 'client.session'
      }, emit);
    }
  }
  finishConnectionIfReady(state, tick, emit);
}

function advanceInput(state, tick, emit) {
  const input = state.queues.input[0];
  if (!input) return;
  input.remaining_ticks -= 1;
  if (input.remaining_ticks > 0) return;
  state.queues.input.shift();
  const operationId = input.operation_id;
  record(state, tick, operationId, 'guest_input_consumed', 'G04-K-GUEST-INPUT-001', 'Guest 输入边界消费了这条模型消息', {
    source: 'guest.input_boundary', target: 'guest.virtual_application', action: input.action, value: input.value
  }, emit);
  if (input.action === 'rotate_to') state.guest.angle_deg = input.value;
  else state.guest.lamp_on = input.value;
  state.guest.revision += 1;
  const operation = operationFor(state, operationId);
  if (operation) {
    operation.status = 'guest_changed';
    operation.guest_revision = state.guest.revision;
  }
  record(state, tick, operationId, 'guest_application_changed', 'G04-K-GUEST-INPUT-001', `Guest 观测设备已变为 ${state.guest.angle_deg}°，补光灯 ${state.guest.lamp_on ? '开' : '关'}`, {
    source: 'guest.virtual_application', target: 'display_channel', revision: state.guest.revision,
    angle_deg: state.guest.angle_deg, lamp_on: state.guest.lamp_on
  }, emit);
  queueDisplay(state, tick, operationId, 'guest_application_changed', emit);
}

function advanceDisplay(state, tick, emit) {
  const display = state.queues.display[0];
  if (!display) return;
  display.remaining_ticks -= 1;
  if (display.remaining_ticks > 0) return;
  state.queues.display.shift();
  const operationId = display.operation_id;
  record(state, tick, operationId, 'display_frame_delivered', 'G04-K-DISPLAY-001', `显示修订 ${display.revision} 已交付客户端`, {
    source: 'display_channel', target: 'client.display_sink', revision: display.revision
  }, emit);
  state.client = {
    angle_deg: display.angle_deg,
    lamp_on: display.lamp_on,
    revision: display.revision,
    display_state: 'delivered'
  };
  const operation = operationFor(state, operationId);
  if (operation) {
    operation.status = 'completed';
    operation.delivered_revision = display.revision;
  }
  record(state, tick, operationId, 'client_view_presented', 'G04-K-DISPLAY-001', `客户端现在呈现 ${display.angle_deg}°；此前没有用本地回显伪造结果`, {
    source: 'client.display_sink', target: 'studio.cloud_terminal', revision: display.revision,
    angle_deg: display.angle_deg, lamp_on: display.lamp_on
  }, emit);
  if (operation?.kind === 'observation_input' && display.angle_deg === state.goal.target_angle_deg && !state.goal.achieved) {
    state.goal.achieved = true;
    state.goal.operation_id = operationId;
    record(state, tick, operationId, 'business_goal_achieved', 'G04-K-BUSINESS-001', '第一个业务目标完成：远端设备状态已通过显示交付回到客户端', {
      source: 'studio.cloud_terminal', target: 'player.research_station', revision: display.revision
    }, emit);
  }
  trimOperations(state);
}

export function advanceBusiness(state, tick, emit) {
  advanceConnection(state, tick, emit);
  advanceInput(state, tick, emit);
  advanceDisplay(state, tick, emit);
}

export function disconnectBusiness(state, tick, operationId, emit) {
  if (state.session.state === 'disconnected' || !operationId || operationFor(state, operationId)) return false;
  const operation = beginOperation(state, operationId, 'disconnect', tick);
  operation.status = 'disconnected';
  state.session = {session_id: null, state: 'disconnected', main_channel: 'idle', input_channel: 'idle', display_channel: 'idle'};
  state.connection = null;
  state.queues.input = [];
  state.queues.display = [];
  state.client.display_state = 'no_signal';
  record(state, tick, operationId, 'session_disconnected', 'G04-K-SESSION-001', '模型会话已断开；历史事件保留，客户端不再接收显示', {
    source: 'studio.cloud_terminal', target: 'client.session'
  }, emit);
  return true;
}

function validEvent(event) {
  return event && typeof event.event_id === 'string' && typeof event.operation_id === 'string' && Number.isInteger(event.sequence);
}

export function restoreBusinessState(saved) {
  const fresh = createBusinessState();
  if (!saved || saved.schema_version !== fresh.schema_version) return fresh;
  const restored = {
    ...fresh,
    ...saved,
    execution_class: 'simulation_model',
    model_policy: {...MODEL_POLICY},
    session: {...fresh.session, ...saved.session},
    guest: {...fresh.guest, ...saved.guest},
    client: {...fresh.client, ...saved.client},
    goal: {...fresh.goal, ...saved.goal},
    connection: saved.connection && typeof saved.connection === 'object' ? {...saved.connection} : null,
    queues: {
      input: Array.isArray(saved.queues?.input) ? saved.queues.input.slice(0, 32).map(item => ({...item})) : [],
      display: Array.isArray(saved.queues?.display) ? saved.queues.display.slice(0, 32).map(item => ({...item})) : []
    },
    operations: Array.isArray(saved.operations) ? saved.operations.slice(-BUSINESS_LIMITS.operations).map(item => ({...item})) : [],
    events: Array.isArray(saved.events) ? saved.events.filter(validEvent).slice(-BUSINESS_LIMITS.events).map(event => ({...event, evidence_class: 'simulation_model'})) : []
  };
  restored.guest.angle_deg = clampAngle(Number(restored.guest.angle_deg)) ?? 0;
  restored.client.angle_deg = clampAngle(Number(restored.client.angle_deg)) ?? 0;
  restored.next_event_sequence = Math.max(1, Math.floor(Number(saved.next_event_sequence) || 1));
  return restored;
}
