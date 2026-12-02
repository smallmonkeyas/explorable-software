import archivedExperiment from './g05b_input_archive.json' with {type: 'json'};
import coverageRegistry from './g05b1_coverage.json' with {type: 'json'};

export const SOFTWARE_ENTITIES = [
  {
    id: 'client-input', name: 'ClientInput', zone: '客户端现场', eventType: 'client_input_accepted',
    knowledgeId: 'G05B1-K-CLIENT-INPUT-001', evidenceClass: 'simulation_model',
    summary: '这次真实浏览器 W 意图被 Rover 模型接受的身份与边界。它不是生产 InputModule 调用。'
  },
  {
    id: 'input-module', name: 'InputModule 参照', zone: '客户端现场',
    knowledgeId: 'G05B1-K-CLIENT-INPUT-001', evidenceClass: 'static_source_inspection',
    summary: '只读核对 HandleKeyboardEvent、普通键表与 KeyDown/Up 构造；本次 Rover 没有执行它。'
  },
  {
    id: 'input-message', name: 'InputMessage', zone: '消息舱', eventType: 'input_message_enqueued',
    knowledgeId: 'G05B1-K-MESSAGE-BUFFER-001', evidenceClass: 'simulation_model',
    summary: '跟随当前操作实际生成的 message_id；即使已经出队，也能从保留事件继续研究。'
  },
  {
    id: 'send-buffer', name: '发送缓冲与 Proxy 参照', zone: '消息舱',
    knowledgeId: 'G05B1-K-MESSAGE-BUFFER-001', evidenceClass: 'real_component',
    summary: '把模型动作与独立真实 C++ W 封包归档并排比较；serial 与 Proxy id 不属于本次 Rover 连接。'
  },
  {
    id: 'guest-input', name: 'Guest 输入处理', zone: 'Guest 现场', eventType: 'guest_input_consumed',
    knowledgeId: 'G05B1-K-GUEST-WORKER-001', evidenceClass: 'simulation_model',
    summary: '只有 Guest 模型消费消息后才改变探索车控制；客户端不会直接本地回显。'
  },
  {
    id: 'worker-bus', name: '工作线程与 ServiceBus', zone: 'Guest 现场',
    knowledgeId: 'G05B1-K-GUEST-WORKER-001', evidenceClass: 'static_source_inspection',
    summary: '沿真实 Guest 的 InputThreadFunction、HandleInputPacket 与跨进程 ServiceBus 继续阅读。'
  },
  {
    id: 'x11-boundary', name: 'X11 已知边界', zone: '系统边界',
    knowledgeId: 'G05B1-K-X11-INPUT-001', evidenceClass: 'unknown',
    summary: '静态可见普通 W 的 press/release 行为；真实 X Server 与焦点应用效果仍待验证。'
  }
];

export const SOFTWARE_SPACE_NODES = [
  {entityId: 'client-input', position: [-6, 0.85, 2], deck: 'live', scale: 'operation'},
  {entityId: 'input-module', position: [-6, 0.7, -3], deck: 'reference', scale: 'source'},
  {entityId: 'input-message', position: [-2, 1.0, 2], deck: 'live', scale: 'message'},
  {entityId: 'send-buffer', position: [-2, 0.7, -3], deck: 'archive', scale: 'protocol'},
  {entityId: 'guest-input', position: [3, 0.85, 2], deck: 'live', scale: 'operation'},
  {entityId: 'worker-bus', position: [3, 0.7, -3], deck: 'reference', scale: 'source'},
  {entityId: 'x11-boundary', position: [7, 0.7, -0.5], deck: 'boundary', scale: 'experiment'}
];

export const RESEARCH_TOPICS = [
  {
    id: 'x11-hold', code: '课题 A', title: '持续按键，还是立即 press/release？',
    knowledgeId: 'G05B1-K-X11-INPUT-001', status: '静态差异候选 · 未做桌面动态复现',
    question: 'Rover 用 down/up 维持持续控制；当前 X11 普通键实现是否在 KeyDown 内立即释放？',
    known: '普通 W 不在 HOLD_KEYS。静态代码显示 KeyDown 内 press+release+flush，原始 KeyUp 随后再次 release+flush。',
    unknown: '尚未在目标 Linux X Server 和焦点应用中采集事件，不宣称现网故障或已确认业务影响。',
    next: '在隔离 Linux 桌面记录同一 W 的 ServiceBus、XTEST、X Server 与焦点应用轨迹。'
  },
  {
    id: 'session-ready', code: '课题 B', title: 'Session 连接计数与 Rover 双通道就绪',
    knowledgeId: 'G05B1-K-SESSION-READINESS-001', status: '模型/源码策略差异 · 非生产缺陷结论',
    question: '“Input 与 Display 都 ready 才开放驾驶”是否是原生 CTP Session 的等价算法？',
    known: 'Rover 显式要求 Input/Display ready；原生 Session 的局部分支与连接计数处理方式不同。',
    unknown: '真实鉴权、Qt 时序、完整 Session 状态和部署策略未执行验证。',
    next: '在真实 SDK/Qt 环境采集 Proxy/Main/Input/Display 建链轨迹，再逐项比较，不改称游戏策略为生产算法。'
  },
  {
    id: 'vdi-ownership', code: '课题 C', title: 'QByteArray::constData() 的跨层所有权',
    knowledgeId: 'G05B1-K-VDI-OWNERSHIP-001', status: '静态风险候选 · 未复现',
    question: 'VDI 临时 QByteArray 的指针经 control_sdk 进入 GTK 后，末尾 free 是否符合接口所有权契约？',
    known: 'VDI 自身 free 已注释，GTK gtk_control_sdk 末尾仍 free((char*)jsonParam)。两条链与原生 CTP 分开登记。',
    unknown: '没有受控动态复现、内存检查器结果或实际部署动态库身份，不宣称部署已崩溃。',
    next: '先确认跨层所有权契约，再在隔离用例中验证；不得直接在生产环境触发。'
  }
];

function eventOf(events, type) {
  return events.find(event => event.type === type) || null;
}

export function operationEventClosure(allEvents, operationId) {
  const reachable = new Set();
  const selected = [];
  for (const event of allEvents || []) {
    const direct = event.operation_id === operationId;
    const causedBySelection = (event.causal_event_ids || []).some(id => reachable.has(id));
    if (!direct && !causedBySelection) continue;
    selected.push(event);
    reachable.add(event.event_id);
  }
  return selected;
}

function resolveOperationMessage(events, queueItem) {
  const candidates = new Set();
  if (typeof queueItem?.message_id === 'string') candidates.add(queueItem.message_id);
  for (const event of events) {
    if (['input_message_enqueued', 'guest_input_consumed'].includes(event.type) && typeof event.message_id === 'string') candidates.add(event.message_id);
  }
  return {
    messageId: candidates.size === 1 ? [...candidates][0] : null,
    messageIntegrity: candidates.size === 0 ? 'not_retained' : candidates.size === 1 ? 'resolved' : 'conflicted'
  };
}

export function buildMessageSpatialProjection(events, queueItem, messageId, messageIntegrity, activityStatus = 'active') {
  const nodeFor = entityId => SOFTWARE_SPACE_NODES.find(node => node.entityId === entityId) || null;
  const trailDefinitions = [
    ['client_input_accepted', 'client-input', 'accepted'],
    ['input_message_enqueued', 'input-message', 'enqueued'],
    ['guest_input_consumed', 'guest-input', 'consumed'],
    ['guest_application_changed', 'guest-input', 'applied']
  ];
  const trail = [];
  for (const [type, entityId, stage] of trailDefinitions) {
    const event = eventOf(events, type);
    const node = nodeFor(entityId);
    if (!event || !node) continue;
    trail.push({
      eventId: event.event_id,
      eventType: type,
      tick: event.tick,
      sequence: event.sequence,
      entityId,
      stage,
      position: [...node.position],
      causalEventIds: [...(event.causal_event_ids || [])]
    });
  }
  const accepted = eventOf(events, 'client_input_accepted');
  const enqueued = eventOf(events, 'input_message_enqueued');
  const consumed = eventOf(events, 'guest_input_consumed');
  const changed = eventOf(events, 'guest_application_changed');
  let entityId = accepted ? 'client-input' : null;
  let stage = accepted ? 'accepted' : 'not_observed';
  let basisEvent = accepted;
  let locationBasis = accepted ? 'client_input_accepted_event' : 'not_retained';
  if (enqueued) {
    entityId = 'input-message';
    stage = queueItem && !consumed ? 'queued' : 'recorded';
    basisEvent = enqueued;
    locationBasis = queueItem && !consumed ? 'current_input_queue_membership' : 'input_message_enqueued_event';
  }
  if (consumed) {
    entityId = 'guest-input';
    stage = changed ? 'applied' : 'consumed';
    basisEvent = changed || consumed;
    locationBasis = changed ? 'guest_application_changed_event' : 'guest_input_consumed_event';
  }
  const node = nodeFor(entityId);
  const resolved = messageIntegrity === 'resolved' && typeof messageId === 'string';
  const observationMode = activityStatus === 'evicted'
    ? 'evicted_snapshot'
    : queueItem && !consumed
      ? 'live_queue_observation'
      : trail.length
        ? 'retained_event_history'
        : 'no_retained_location';
  return {
    projectionClass: 'simulation_model',
    messageId: resolved ? messageId : null,
    visible: resolved && Boolean(node && basisEvent),
    observationMode,
    locationBasis,
    lifecycleStage: messageIntegrity === 'conflicted' ? 'conflicted' : stage,
    currentEntityId: resolved ? entityId : null,
    currentPosition: resolved && node ? [...node.position] : null,
    currentEventId: resolved ? basisEvent?.event_id || null : null,
    currentTick: resolved ? basisEvent?.tick ?? null : null,
    queueRemainingTicks: queueItem && !consumed ? queueItem.remaining_ticks : null,
    trail: resolved ? trail : [],
    retainedAfterConsumption: Boolean(consumed && trail.length),
    visualMotionPolicy: 'camera_and_message_interpolation_are_visual_only_and_never_advance_lifecycle',
    identityPolicy: messageIntegrity === 'conflicted'
      ? 'hidden_because_multiple_message_identities_conflict'
      : resolved ? 'exact_message_identity' : 'hidden_until_message_identity_is_retained'
  };
}

function entityStatus(id, events, queueItem) {
  if (id === 'client-input') return eventOf(events, 'client_input_accepted') ? 'accepted' : 'not_observed';
  if (id === 'input-message') return queueItem ? 'queued' : eventOf(events, 'guest_input_consumed') ? 'consumed' : eventOf(events, 'input_message_enqueued') ? 'recorded' : 'not_observed';
  if (id === 'guest-input') return eventOf(events, 'guest_application_changed') ? 'applied' : eventOf(events, 'guest_input_consumed') ? 'consumed' : 'waiting';
  if (id === 'send-buffer') return 'archived_comparison';
  if (id === 'x11-boundary') return 'known_boundary';
  return 'reference_only';
}

export function buildByteFields(archive, phase) {
  const message = archive?.messages?.[phase];
  if (!message) return [];
  const frameBytes = String(message.frame_hex || '').split(' ').filter(Boolean);
  const proxyLayout = archive.layouts?.ProxyProtolHeader || {};
  const ctpLayout = archive.layouts?.CtpDataHeader || {};
  const keyLayout = archive.layouts?.[phase === 'down' ? 'CtpMsgcKeyDown' : 'CtpMsgcKeyUp'] || {};
  const proxySize = Number(proxyLayout.sizeof || 4);
  const ctpSize = Number(ctpLayout.sizeof || 19);
  const definitions = [
    ['ProxyProtolHeader', 'cmd', 0, 1, 0, message.proxy.cmd, '0'],
    ['ProxyProtolHeader', 'id', 1, 1, 1, message.proxy.id, '1'],
    ['ProxyProtolHeader', 'data_len', 2, 2, 2, message.proxy.data_len, '2'],
    ['CtpDataHeader', 'serial', 0, 8, proxySize, message.application.serial, '0'],
    ['CtpDataHeader', 'type', 8, 2, proxySize + 8, message.application.type, '8'],
    ['CtpDataHeader', 'size', 10, 4, proxySize + 10, message.application.size, '10'],
    ['CtpDataHeader', 'sub_list', 14, 4, proxySize + 14, message.application.sub_list, '14'],
    ['CtpDataHeader', 'is_encrypted', 18, 1, proxySize + 18, message.application.is_encrypted, '18'],
    ['Payload', 'code', Number(keyLayout.code_offset || 0), 4, proxySize + ctpSize + Number(keyLayout.code_offset || 0), phase === 'down' ? '0x11 · Set 1 make' : '0x91 · Set 1 break', String(keyLayout.code_offset || 0)]
  ];
  return definitions.map(([section, name, sectionOffset, size, frameOffset, value, measuredOffset]) => ({
    section, name, section_offset: sectionOffset, size, frame_offset: frameOffset,
    measured_offset: measuredOffset, value: String(value), hex: frameBytes.slice(frameOffset, frameOffset + size).join(' ')
  }));
}

export function buildSoftwareExploration(state, operationId, archive = archivedExperiment) {
  const rover = state?.rover;
  const operation = rover?.operations?.find(item => item.operation_id === operationId);
  if (!operation || operation.kind !== 'rover_input' || operation.action?.code !== 'KeyW') return null;
  const events = operationEventClosure(rover.events || [], operationId);
  const queueItem = rover.queues?.input?.find(item => item.operation_id === operationId) || null;
  const {messageId, messageIntegrity} = resolveOperationMessage(events, queueItem);
  const counterpartOperation = rover.operations.find(item =>
    item.operation_id !== operationId && item.kind === 'rover_input' && item.action?.code === 'KeyW' &&
    item.gesture_id === operation.gesture_id && item.action?.phase !== operation.action?.phase
  ) || null;
  const counterpartEvents = counterpartOperation ? operationEventClosure(rover.events || [], counterpartOperation.operation_id) : [];
  const counterpartMessage = counterpartOperation ? resolveOperationMessage(counterpartEvents, rover.queues?.input?.find(item => item.operation_id === counterpartOperation.operation_id)) : null;
  const entities = SOFTWARE_ENTITIES.map(definition => ({
    ...definition,
    status: entityStatus(definition.id, events, queueItem),
    event: definition.eventType ? eventOf(events, definition.eventType) : null
  }));
  const selectableQueue = (rover.queues?.input || []).filter(item => {
    const queuedOperation = rover.operations.find(candidate => candidate.operation_id === item.operation_id);
    return queuedOperation?.kind === 'rover_input' && item.action?.code === 'KeyW';
  });
  const messageSpace = buildMessageSpatialProjection(events, queueItem, messageId, messageIntegrity);
  return {
    worldTick: state.tick,
    worldPaused: state.paused === true,
    operation,
    events,
    eventScope: 'direct_operation_or_reachable_causal_parent',
    messageId,
    messageIntegrity,
    queueItem,
    entities,
    space: {
      nodes: SOFTWARE_SPACE_NODES.map(node => {
        const entity = entities.find(item => item.id === node.entityId);
        return {...node, position: [...node.position], status: entity?.status || 'not_observed', evidenceClass: entity?.evidenceClass || 'unknown'};
      }),
      message: messageSpace,
      decks: [
        {id: 'live', label: '当前 Rover 模型 · 这次操作', evidenceClass: 'simulation_model'},
        {id: 'reference', label: '静态源码参照 · 本次未执行', evidenceClass: 'static_source_inspection'},
        {id: 'archive', label: '独立真实组件归档 · 非本次连接', evidenceClass: 'real_component'},
        {id: 'boundary', label: '研究边界 · 动态效果未知', evidenceClass: 'unknown'}
      ],
      visualOnly: ['camera_motion', 'selection_glow', 'spatial_grid']
    },
    counterpart: counterpartOperation ? {
      operation: counterpartOperation,
      messageId: counterpartMessage.messageId,
      messageIntegrity: counterpartMessage.messageIntegrity,
      events: counterpartEvents
    } : null,
    queue: selectableQueue.map(item => ({
      ...item,
      selected: item.operation_id === operationId,
      phase: item.action?.phase || null,
      code: item.action?.code || null
    })),
    capacities: {
      input: rover.model_policy?.input_queue_capacity || 64,
      operations: rover.model_policy?.operation_capacity || 96,
      currentQueueDepth: rover.queues?.input?.length || 0,
      selectableWOperations: selectableQueue.length,
      currentOperations: rover.operations.length
    },
    archive,
    byteFields: buildByteFields(archive, operation.action.phase),
    historyTruncated: operation.history_truncated === true
  };
}

export function coverageFor(knowledgeId) {
  const entry = coverageRegistry.records?.find(item => item.knowledge_id === knowledgeId);
  return {
    knowledge: entry?.engineering_coverage?.state || 'not_registered',
    world: entry?.world_implementation_coverage?.state || 'not_registered',
    personal: {state: 'not_assessed_by_player', assessed_by: null, evidence: null, ai_may_not_set: true},
    unknowns: entry?.unknowns || []
  };
}

export function isSoftwareExplorationOpenForOperation(exploration, operationId) {
  return exploration?.operation?.operation_id === operationId;
}
