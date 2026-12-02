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

const PROTOCOL_KNOWLEDGE_ID = 'G05B1-K-MESSAGE-BUFFER-001';
const PROTOCOL_HEADER_SOURCE_ID = 'G05B1-S-MESSAGE-PROTOCOL-LAYOUT-001';
const PROTOCOL_KEY_SOURCE_ID = 'G05B1-S-MESSAGE-KEY-LAYOUT-001';
const PROXY_FIELDS = ['cmd', 'id', 'data_len'];
const CTP_FIELDS = ['serial', 'type', 'size', 'sub_list', 'is_encrypted'];

function protocolError(errors, phase, code, message, details = {}) {
  errors.push({phase, code, message, ...details});
}

const PROTOCOL_SOURCES = Object.freeze({
  [PROTOCOL_HEADER_SOURCE_ID]: {sourceSymbol: 'CtpDataHeader / ProxyProtolHeader'},
  [PROTOCOL_KEY_SOURCE_ID]: {sourceSymbol: 'CtpMsgcKeyDown / CtpMsgcKeyUp'}
});

function protocolProvenance(sourceId) {
  const source = PROTOCOL_SOURCES[sourceId];
  if (!source) return null;
  return {
    knowledgeId: PROTOCOL_KNOWLEDGE_ID,
    sourceId,
    sourceSymbol: source.sourceSymbol,
    chain: 'native_ctp'
  };
}

function normalizeProtocolLayout(archive, layoutName, fieldNames, phase, errors) {
  const layout = archive?.layouts?.[layoutName];
  if (!layout || typeof layout !== 'object') {
    protocolError(errors, phase, 'missing_layout', `${layoutName} layout is required`, {layout: layoutName});
    return null;
  }
  if (!Number.isSafeInteger(layout.sizeof) || layout.sizeof <= 0) {
    protocolError(errors, phase, 'invalid_sizeof', `${layoutName}.sizeof must be a positive safe integer`, {layout: layoutName});
    return null;
  }
  const errorCount = errors.length;
  const entries = [];
  for (const name of fieldNames) {
    const offset = layout[`${name}_offset`];
    if (offset === undefined) {
      protocolError(errors, phase, 'missing_offset', `${layoutName}.${name}_offset is required`, {layout: layoutName, field: name});
      continue;
    }
    if (!Number.isSafeInteger(offset) || offset < 0) {
      protocolError(errors, phase, 'invalid_offset', `${layoutName}.${name}_offset must be a non-negative safe integer`, {layout: layoutName, field: name});
      continue;
    }
    if (offset >= layout.sizeof) {
      protocolError(errors, phase, 'field_out_of_bounds', `${layoutName}.${name} starts outside sizeof=${layout.sizeof}`, {layout: layoutName, field: name});
      continue;
    }
    const widths = [
      layout[`${name}_size`],
      layout[`${name}_width`],
      layout.widths?.[name],
      layout.fields?.[name]?.size,
      layout.fields?.[name]?.width
    ].filter(value => value !== undefined);
    if (new Set(widths.map(String)).size > 1) {
      protocolError(errors, phase, 'conflicting_width', `${layoutName}.${name} has conflicting width metadata`, {layout: layoutName, field: name});
      continue;
    }
    const declaredWidth = widths.length ? widths[0] : null;
    if (declaredWidth !== null && (!Number.isSafeInteger(declaredWidth) || declaredWidth <= 0)) {
      protocolError(errors, phase, 'invalid_width', `${layoutName}.${name} width must be a positive safe integer`, {layout: layoutName, field: name});
      continue;
    }
    entries.push({name, offset, declaredWidth});
  }
  entries.sort((a, b) => a.offset - b.offset);
  const fields = {};
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const next = entries[index + 1];
    const available = next ? next.offset - entry.offset : layout.sizeof - entry.offset;
    if (available <= 0) {
      protocolError(errors, phase, 'field_overlap', `${layoutName}.${entry.name} overlaps another field at offset ${entry.offset}`, {layout: layoutName, field: entry.name});
      continue;
    }
    if (entry.declaredWidth !== null && entry.declaredWidth > available) {
      protocolError(errors, phase, next ? 'field_overlap' : 'field_out_of_bounds',
        `${layoutName}.${entry.name} width ${entry.declaredWidth} exceeds available ${available}`,
        {layout: layoutName, field: entry.name});
      continue;
    }
    fields[entry.name] = {
      offset: entry.offset,
      size: entry.declaredWidth ?? available,
      widthSource: entry.declaredWidth === null ? 'sorted_offsets_and_sizeof' : 'layout_metadata'
    };
  }
  return errors.length === errorCount ? {sizeof: layout.sizeof, fields} : null;
}

function protocolHexBytes(value, label, phase, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    protocolError(errors, phase, 'missing_hex', `${label} must contain space-separated bytes`, {hexField: label});
    return [];
  }
  const tokens = value.trim().split(/\s+/);
  if (tokens.some(token => !/^[0-9a-fA-F]{2}$/.test(token))) {
    protocolError(errors, phase, 'invalid_hex', `${label} contains a non-byte token`, {hexField: label});
    return [];
  }
  return tokens.map(token => Number.parseInt(token, 16));
}

function parseProtocolUnsigned(value, decimalStringRequired = false) {
  if (decimalStringRequired && typeof value !== 'string') return null;
  if (typeof value === 'number' && (!Number.isSafeInteger(value) || value < 0)) return null;
  if (typeof value === 'string') {
    const pattern = decimalStringRequired ? /^\d+$/ : /^(?:\d+|0[xX][0-9a-fA-F]+)$/;
    if (!pattern.test(value)) return null;
  }
  if (!['number', 'string', 'bigint'].includes(typeof value)) return null;
  try {
    const parsed = BigInt(value);
    return parsed >= 0n ? parsed : null;
  } catch {
    return null;
  }
}

function protocolUnsignedBytes(value, size, decimalStringRequired = false) {
  const parsed = parseProtocolUnsigned(value, decimalStringRequired);
  if (parsed === null || parsed >= (1n << BigInt(size * 8))) return null;
  return Array.from({length: size}, (_, index) => Number((parsed >> BigInt(index * 8)) & 0xffn));
}

function expectProtocolSize(actual, expected, code, label, phase, errors) {
  if (actual === expected) return;
  protocolError(errors, phase, code, `${label} length/size mismatch: expected ${expected}, got ${actual}`, {expected, actual});
}

function expectProtocolUnsigned(actual, expected, code, label, phase, errors) {
  const parsed = parseProtocolUnsigned(actual);
  const expectedUnsigned = typeof expected === 'bigint' ? expected : BigInt(expected);
  if (parsed !== null && parsed === expectedUnsigned) return;
  protocolError(errors, phase, code, `${label} does not match ${expected}`, {expected: String(expected), actual: String(actual)});
}

function sameProtocolBytes(left, right) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function protocolLayoutIdentity(archive, phase, proxy, ctp, payload) {
  const definitions = {};
  for (const [name, layout] of [
    ['ProxyProtolHeader', proxy],
    ['CtpDataHeader', ctp],
    [phase === 'down' ? 'CtpMsgcKeyDown' : 'CtpMsgcKeyUp', payload]
  ]) {
    if (layout) definitions[name] = layout;
  }
  return {
    captureId: archive?.capture_id || null,
    schemaVersion: archive?.schema_version || null,
    byteOrder: archive?.evidence_flags?.byte_order || null,
    names: {
      proxy: 'ProxyProtolHeader',
      ctp: 'CtpDataHeader',
      payload: phase === 'down' ? 'CtpMsgcKeyDown' : 'CtpMsgcKeyUp'
    },
    definitions
  };
}

function inspectProtocolPhase(archive, phase) {
  const errors = [];
  const message = archive?.messages?.[phase];
  const keyLayoutName = phase === 'down' ? 'CtpMsgcKeyDown' : 'CtpMsgcKeyUp';
  if (!message) {
    protocolError(errors, phase, 'missing_message', `messages.${phase} is required`);
    return {phase, status: 'layout_rejected', errors, fields: [], layout: protocolLayoutIdentity(archive, phase, null, null, null)};
  }
  if (archive?.evidence_flags?.byte_order !== 'little_endian') {
    protocolError(errors, phase, 'unsupported_byte_order', 'Archive byte order must be explicitly little_endian');
  }
  const headerProvenance = protocolProvenance(PROTOCOL_HEADER_SOURCE_ID);
  const keyProvenance = protocolProvenance(PROTOCOL_KEY_SOURCE_ID);
  if (!headerProvenance) protocolError(errors, phase, 'source_metadata_missing', `${PROTOCOL_HEADER_SOURCE_ID} is missing from source_catalog`);
  if (!keyProvenance) protocolError(errors, phase, 'source_metadata_missing', `${PROTOCOL_KEY_SOURCE_ID} is missing from source_catalog`);

  const frameBytes = protocolHexBytes(message.frame_hex, 'frame_hex', phase, errors);
  const applicationBytes = protocolHexBytes(message.application_hex, 'application_hex', phase, errors);
  const payloadBytes = protocolHexBytes(message.payload_hex, 'payload_hex', phase, errors);
  const proxy = normalizeProtocolLayout(archive, 'ProxyProtolHeader', PROXY_FIELDS, phase, errors);
  const ctp = normalizeProtocolLayout(archive, 'CtpDataHeader', CTP_FIELDS, phase, errors);
  const payload = normalizeProtocolLayout(archive, keyLayoutName, ['code'], phase, errors);
  const layout = protocolLayoutIdentity(archive, phase, proxy, ctp, payload);
  const codeKind = phase === 'down' ? 'set1_make' : 'set1_break';
  const codeEntry = archive?.key_namespaces?.find(item => item.name === codeKind);
  if (!codeEntry) protocolError(errors, phase, 'missing_key_namespace', `key_namespaces.${codeKind} is required`);

  if (!errors.length) {
    expectProtocolSize(payloadBytes.length, payload.sizeof, 'payload_size_mismatch', 'payload_hex', phase, errors);
    expectProtocolSize(applicationBytes.length, ctp.sizeof + payload.sizeof, 'application_size_mismatch', 'application_hex', phase, errors);
    expectProtocolSize(frameBytes.length, proxy.sizeof + applicationBytes.length, 'frame_size_mismatch', 'frame_hex', phase, errors);
  }
  if (proxy && ctp && payload) {
    expectProtocolUnsigned(message.proxy?.frame_size, frameBytes.length, 'frame_metadata_mismatch', 'proxy.frame_size', phase, errors);
    expectProtocolUnsigned(message.proxy?.data_len, applicationBytes.length, 'application_length_mismatch', 'proxy.data_len', phase, errors);
    expectProtocolUnsigned(message.application?.data_size, applicationBytes.length, 'application_length_mismatch', 'application.data_size', phase, errors);
    expectProtocolUnsigned(message.application?.size, payloadBytes.length, 'payload_metadata_mismatch', 'application.size', phase, errors);
    expectProtocolUnsigned(message.proxy?.ctp_size, payloadBytes.length, 'payload_metadata_mismatch', 'proxy.ctp_size', phase, errors);
    expectProtocolUnsigned(message.proxy?.ctp_type, parseProtocolUnsigned(message.application?.type) ?? -1n, 'ctp_type_mismatch', 'proxy.ctp_type', phase, errors);
    if (typeof message.application?.serial !== 'string' || !/^\d+$/.test(message.application.serial)) {
      protocolError(errors, phase, 'invalid_serial', 'application.serial must remain a decimal string', {field: 'serial'});
    }
    if (message.proxy?.ctp_serial !== message.application?.serial) {
      protocolError(errors, phase, 'serial_mismatch', 'proxy.ctp_serial must exactly equal application.serial without numeric coercion', {field: 'serial'});
    }
    const applicationStart = proxy.sizeof;
    const payloadStart = ctp.sizeof;
    if (!sameProtocolBytes(frameBytes.slice(applicationStart, applicationStart + applicationBytes.length), applicationBytes)) {
      protocolError(errors, phase, 'application_hex_mismatch', 'frame_hex does not contain the declared application segment at ProxyProtolHeader.sizeof');
    }
    if (!sameProtocolBytes(applicationBytes.slice(payloadStart, payloadStart + payloadBytes.length), payloadBytes)) {
      protocolError(errors, phase, 'payload_hex_mismatch', 'application_hex does not contain payload_hex at CtpDataHeader.sizeof');
    }
  }

  const fields = [];
  if (!errors.length && headerProvenance && keyProvenance) {
    const definitions = [
      ...PROXY_FIELDS.map(name => ({section: 'ProxyProtolHeader', name, layout: proxy, base: 0, value: message.proxy?.[name], provenance: headerProvenance})),
      ...CTP_FIELDS.map(name => ({section: 'CtpDataHeader', name, layout: ctp, base: proxy.sizeof, value: message.application?.[name], provenance: headerProvenance})),
      {section: 'Payload', name: 'code', layout: payload, base: proxy.sizeof + ctp.sizeof, value: codeEntry.value,
        displayValue: `${codeEntry.value} · Set 1 ${phase === 'down' ? 'make' : 'break'}`, provenance: keyProvenance}
    ];
    for (const definition of definitions) {
      const spec = definition.layout.fields[definition.name];
      const frameOffset = definition.base + spec.offset;
      const actual = frameBytes.slice(frameOffset, frameOffset + spec.size);
      const expected = protocolUnsignedBytes(definition.value, spec.size, definition.name === 'serial');
      if (!expected) {
        protocolError(errors, phase, 'invalid_field_value', `${definition.section}.${definition.name} is not an unsigned integer fitting ${spec.size} bytes`, {field: definition.name});
        continue;
      }
      if (!sameProtocolBytes(actual, expected)) {
        protocolError(errors, phase, 'field_hex_mismatch', `${definition.section}.${definition.name} bytes do not match its declared value`, {field: definition.name});
      }
      fields.push({
        section: definition.section,
        name: definition.name,
        section_offset: spec.offset,
        size: spec.size,
        frame_offset: frameOffset,
        measured_offset: String(spec.offset),
        value: definition.displayValue || String(definition.value),
        hex: actual.map(value => value.toString(16).padStart(2, '0')).join(' '),
        ...definition.provenance
      });
    }
  }
  return {phase, status: errors.length ? 'layout_rejected' : 'ready', errors, fields: errors.length ? [] : fields, layout};
}

function buildProtocolComparison(down, up) {
  if (down.status !== 'ready' || up.status !== 'ready') {
    return {status: 'layout_rejected', down: {}, up: {}, fields: [], changedFields: []};
  }
  const downByKey = new Map(down.fields.map(field => [`${field.section}.${field.name}`, field]));
  const upByKey = new Map(up.fields.map(field => [`${field.section}.${field.name}`, field]));
  const keys = [...new Set([...downByKey.keys(), ...upByKey.keys()])];
  const summary = field => field ? {value: field.value, hex: field.hex} : null;
  const detail = field => field ? {
    value: field.value, hex: field.hex, frame_offset: field.frame_offset,
    section_offset: field.section_offset, size: field.size
  } : null;
  const fields = keys.map(key => {
    const downField = downByKey.get(key) || null;
    const upField = upByKey.get(key) || null;
    const separator = key.indexOf('.');
    return {
      key,
      section: key.slice(0, separator),
      name: key.slice(separator + 1),
      down: detail(downField),
      up: detail(upField),
      changed: !downField || !upField || downField.value !== upField.value || downField.hex !== upField.hex,
      layoutChanged: !downField || !upField || downField.frame_offset !== upField.frame_offset ||
        downField.section_offset !== upField.section_offset || downField.size !== upField.size
    };
  });
  return {
    status: 'ready',
    down: Object.fromEntries(down.fields.map(field => [`${field.section}.${field.name}`, summary(field)])),
    up: Object.fromEntries(up.fields.map(field => [`${field.section}.${field.name}`, summary(field)])),
    fields,
    changedFields: fields.filter(field => field.changed).map(field => field.key)
  };
}

export function buildProtocolInspection(archive, phase) {
  if (!['down', 'up'].includes(phase)) {
    const errors = [];
    protocolError(errors, phase, 'invalid_phase', 'Protocol phase must be down or up');
    return {status: 'layout_rejected', phase, errors, fields: [], layout: null,
      comparison: {status: 'layout_rejected', down: {}, up: {}, fields: [], changedFields: []}};
  }
  const down = inspectProtocolPhase(archive, 'down');
  const up = inspectProtocolPhase(archive, 'up');
  const comparison = buildProtocolComparison(down, up);
  const selected = phase === 'down' ? down : up;
  const ready = down.status === 'ready' && up.status === 'ready';
  return {
    status: ready ? 'ready' : 'layout_rejected',
    phase,
    errors: [...down.errors, ...up.errors],
    fields: ready ? selected.fields : [],
    layout: selected.layout,
    comparison
  };
}

export function buildByteFields(archive, phase) {
  const inspection = buildProtocolInspection(archive, phase);
  return inspection.status === 'ready' ? inspection.fields : [];
}

function buildProtocolCapabilities(operation, counterpartOperation, inspection, rover) {
  const operations = [operation, ...(counterpartOperation ? [counterpartOperation] : [])].map(item => ({
    operationId: item.operation_id,
    phase: item.action?.phase || null,
    gestureId: item.gesture_id || item.action?.gesture_id || null
  }));
  const activeControlOperations = [...new Set(Object.entries(rover?.guest?.held_controls || {})
    .filter(([, held]) => held)
    .map(([code]) => rover?.guest?.control_operations?.[code])
    .filter(Boolean))];
  return {
    executionClass: 'simulation_model',
    productionExecution: false,
    multiOperationCausality: {
      operations,
      basis: counterpartOperation ? 'shared_gesture_id_in_rover_model' : 'counterpart_not_retained',
      sharedProductionCausality: false
    },
    sharedModelCausality: {
      policy: 'shared_guest_state_and_frames_are_not_exclusive_to_one_w_operation',
      guestRevision: rover?.guest?.revision ?? null,
      activeControlOperations,
      currentFrameOperationId: rover?.client?.frame_metadata?.operation_id || null,
      frameOperationIdIsExclusiveCause: false
    },
    matrix: [
      {capability: 'observable', status: 'available', scope: 'retained_rover_events_and_declared_archive'},
      {capability: 'comparable', status: inspection.status === 'ready' ? 'available' : 'blocked', scope: 'validated_archive_down_up_fields'},
      {capability: 'executable', status: 'model_only', scope: 'rover_javascript_state_machine'},
      {capability: 'experimental', status: 'model_only', scope: 'synthetic_layout_and_archive_validation'},
      {capability: 'creative', status: 'model_only', scope: 'player_composed_rover_operations'}
    ]
  };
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
  const protocolInspection = buildProtocolInspection(archive, operation.action.phase);
  const capabilities = buildProtocolCapabilities(operation, counterpartOperation, protocolInspection, rover);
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
    protocolInspection,
    capabilities,
    byteFields: protocolInspection.status === 'ready' ? protocolInspection.fields : [],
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
