import {advanceBusiness, connectBusiness, createBusinessState, disconnectBusiness, restoreBusinessState, submitBusinessInput} from './business_model.js';
import {ROVER_LIMITS, advanceRover, connectRover, createRoverState, disconnectRover, presentRoverFrame, restoreRoverState, submitRoverInput} from './rover_model.js';
import {createRoverFrameRenderer} from './rover_frame_renderer.js';
import {advanceAuroraState, createAuroraState, installWatchfulArchiver, isAuroraProductionHeld, restoreAuroraState, runAuroraResearch, submitAuroraAction} from './aurora_model.js';

const BUILDING_SPECS = {
  relay: {label: "中继塔", cost: 20, pads: [[-6, 3]], effect: "运输队列容量 +4，车辆容量 +1，运输时间 -0.4s"},
  capacitor: {label: "电容阵列", cost: 25, pads: [[-3, 5]], effect: "能量上限从 100 提高到 150"},
  archive: {label: "研究档案架", cost: 30, pads: [[-6, 0]], effect: "每次新的真实协议执行获得 2 点研究而非 1 点"}
};
const TRANSPORT_SPECS = {
  steady: {label: "稳定运输", production_interval_s: 2.4, travel_time_s: 2.0, vehicle_capacity: 2, queue_capacity: 6, stock_capacity: 8, yield_per_unit: 3, energy_regen_per_tick: 0.025},
  burst: {label: "批量运输", production_interval_s: 1.2, travel_time_s: 3.2, vehicle_capacity: 4, queue_capacity: 12, stock_capacity: 12, yield_per_unit: 4, energy_regen_per_tick: 0.01}
};
const WAYPOINTS = [
  {x: 0, z: 1, state: "observing_real_protocol_device"},
  {x: 4, z: -2, state: "checking_remote_model_facility"},
  {x: -4, z: -2, state: "reviewing_base_notes"},
  {x: 3, z: 3, state: "studying_knowledge_fog"}
];

function initialState() {
  return {
    schema_version: "ctp_world.save.v1",
    tick: 0,
    simulation_time_ms: 0,
    paused: false,
    player: {x: 0, y: 1.7, z: 6},
    resources: {energy: 100, max_energy: 100, materials: 40, research: 0},
    remote: {health: "MODEL_ONLY", mode: "steady", queue: 0, in_transit: 0, processed: 0, stock: 0, producer_progress_s: 0, transport_progress_s: 0, travel_time_s: 2, queue_capacity: 6, stock_capacity: 8, vehicle_capacity: 2, blocked: "none", production_holding: false, real_shipments: 0},
    npc: {x: -2, z: 2, state: "observing_remote_business", target: 0, wait_ticks: 0, follow: false, dialogue: "先连接远端观测站。客户端画面要等显示交付后才会改变；我可以陪你核对这条因果链。"},
    experience: "rover",
    aurora: createAuroraState(),
    selected_variant: "reference",
    mode: "business",
    business: createBusinessState(),
    rover: createRoverState(),
    buildings: [],
    protocol_objects: [],
    notices: []
  };
}

let state = initialState();
const pendingRequests = new Map();
let roverFrames = null;

function renderRoverFrame(input) {
  roverFrames ??= createRoverFrameRenderer({width: 640, height: 360});
  return roverFrames.render(input);
}

function notice(text, kind = "info") {
  postMessage({type: "notice", text, kind, tick: state.tick});
}
function snapshot() {
  return structuredClone(state);
}
function emit() {
  postMessage({type: "snapshot", state: snapshot()});
}
function emitBusinessEvent(event) {
  postMessage({type: "business_event", event});
}
function emitRoverEvent(event) {
  postMessage({type: "rover_event", event});
  if (event.type !== "display_frame_delivered") return;
  const bitmap = roverFrames?.take(event.frame_id) || null;
  if (!bitmap) {
    notice(`Frame ${event.frame_id} 缺少可交付位图；Client 不会伪造上屏。`, "error");
    return;
  }
  postMessage({
    type: "rover_frame",
    frame: {...event.frame, delivered_tick: event.tick, bitmap}
  }, [bitmap]);
}
function modelOperationId(prefix, supplied) {
  if (typeof supplied === "string" && /^[A-Za-z0-9._:-]{8,96}$/.test(supplied)) return supplied;
  return `${prefix}-${crypto.randomUUID()}`;
}
function hasBuilding(kind) {
  return state.buildings.some(building => building.kind === kind);
}
function transportSpec() {
  const base = TRANSPORT_SPECS[state.remote.mode] || TRANSPORT_SPECS.steady;
  const relay = hasBuilding("relay");
  return {
    ...base,
    vehicle_capacity: base.vehicle_capacity + (relay ? 1 : 0),
    queue_capacity: base.queue_capacity + (relay ? 4 : 0),
    travel_time_s: Math.max(0.8, base.travel_time_s - (relay ? 0.4 : 0))
  };
}
function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
function moveToward(actor, target, step) {
  const dx = target.x - actor.x;
  const dz = target.z - actor.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= step) {
    actor.x = target.x;
    actor.z = target.z;
    return true;
  }
  actor.x += dx / distance * step;
  actor.z += dz / distance * step;
  return false;
}

function advance() {
  if (!state.paused) {
    state.tick += 1;
    state.simulation_time_ms += 50;
    // Views never own scheduling. Both business models continue while the
    // player inspects source, enters the technical view or follows an object.
    advanceBusiness(state.business, state.tick, emitBusinessEvent);
    advanceRover(state.rover, state.tick, emitRoverEvent, renderRoverFrame);
    const previousInvitation = state.aurora.invitation.status;
    const previousPageCount = state.aurora.journalPages.length;
    advanceAuroraState(state.aurora, state.tick);
    if (state.experience === "aurora" && state.aurora.journalPages.length > previousPageCount) {
      notice("一篇草稿收到完成应答，新的植物志页面已经入架。林澜想邀请你一起翻看。", "build");
    }
    if (state.experience === "aurora" && previousInvitation !== "offered" && state.aurora.invitation.status === "offered") {
      notice(state.aurora.invitation.kind === "journal_review"
        ? "林澜邀请你一起翻看新页面。接受或拒绝都可以，世界不会因此停住。"
        : "林澜邀请你喝茶。接受或拒绝都可以，世界不会因此停住。", "interaction");
    }
    const resources = state.resources;
    const remote = state.remote;
    const spec = transportSpec();
    const previousBlocked = remote.blocked;
    resources.energy = Math.min(resources.max_energy, resources.energy + spec.energy_regen_per_tick);
    remote.queue_capacity = spec.queue_capacity;
    remote.stock_capacity = spec.stock_capacity;
    remote.vehicle_capacity = spec.vehicle_capacity;
    remote.travel_time_s = spec.travel_time_s;
    remote.blocked = "none";

    remote.production_holding = isAuroraProductionHeld(state.aurora, remote);
    if (!remote.production_holding) {
      remote.producer_progress_s += 0.05;
      if (remote.producer_progress_s >= spec.production_interval_s) {
        if (remote.queue < spec.queue_capacity) {
          remote.queue += 1;
          remote.producer_progress_s -= spec.production_interval_s;
        } else {
          remote.producer_progress_s = spec.production_interval_s;
          remote.blocked = "queue_full";
        }
      }
    }

    if (remote.in_transit > 0) {
      remote.transport_progress_s += 0.05;
      if (remote.transport_progress_s >= spec.travel_time_s) {
        remote.stock += remote.in_transit;
        remote.processed += remote.in_transit;
        remote.in_transit = 0;
        remote.transport_progress_s = 0;
      }
    }
    if (remote.in_transit === 0) {
      const outputAvailable = Math.max(0, spec.stock_capacity - remote.stock);
      const loaded = Math.min(spec.vehicle_capacity, remote.queue, outputAvailable);
      if (loaded > 0) {
        remote.queue -= loaded;
        remote.in_transit = loaded;
        remote.transport_progress_s = 0;
      } else if (remote.queue > 0 && outputAvailable === 0) {
        remote.blocked = "output_full";
      }
    }

    const npc = state.npc;
    if (remote.blocked !== "none" && remote.blocked !== previousBlocked) {
      notice(remote.blocked === "output_full"
        ? "交付区已满，运输出现背压：靠近 MODEL 运输站按 E 回收，或在俯视下双击。"
        : "待运队列已满，生产出现背压：检查车辆容量、运输方案和交付区库存。", "resource");
    }
    if (state.experience === "aurora" && state.mode === "business") {
      npc.follow = false;
      npc.x = state.aurora.npc.x;
      npc.z = state.aurora.npc.z;
      npc.state = `aurora_${state.aurora.npc.activityId}`;
      npc.dialogue = state.aurora.npc.dialogue;
    } else if (npc.follow) {
      const arrived = distance2D(npc, state.player) < 1.5;
      npc.state = arrived ? "observing_with_player" : "following_player";
      if (!arrived) moveToward(npc, state.player, 0.06);
    } else {
      const target = WAYPOINTS[npc.target];
      if (distance2D(npc, target) < 0.08) {
        npc.wait_ticks += 1;
        npc.state = target.state;
        if (npc.wait_ticks >= 40) {
          npc.target = (npc.target + 1) % WAYPOINTS.length;
          npc.wait_ticks = 0;
        }
      } else {
        npc.state = "walking_to_next_station";
        moveToward(npc, target, 0.04);
      }
    }
  }
  emit();
}

function restore(saved) {
  if (!saved || saved.schema_version !== "ctp_world.save.v1") return;
  roverFrames?.clear();
  const fresh = initialState();
  state = {
    ...fresh,
    ...saved,
    mode: saved.mode === "technical_lab" ? "technical_lab" : "business",
    experience: "rover",
    player: {...fresh.player, ...saved.player},
    resources: {...fresh.resources, ...saved.resources},
    remote: {...fresh.remote, ...saved.remote, health: "MODEL_ONLY"},
    business: restoreBusinessState(saved.business),
    rover: restoreRoverState(saved.rover),
    aurora: restoreAuroraState(saved.aurora),
    npc: {...fresh.npc, ...saved.npc, follow: false},
    buildings: Array.isArray(saved.buildings) ? saved.buildings.slice(0, 3) : [],
    protocol_objects: Array.isArray(saved.protocol_objects) ? saved.protocol_objects.slice(-12).map(object => ({...object, presence: "historical_restored", live_real_component: false})) : [],
    notices: []
  };
  if (!TRANSPORT_SPECS[state.remote.mode]) state.remote.mode = "steady";
  for (const field of ["queue", "in_transit", "processed", "stock", "producer_progress_s", "transport_progress_s", "real_shipments"]) {
    if (!Number.isFinite(state.remote[field]) || state.remote[field] < 0) state.remote[field] = 0;
  }
  const spec = transportSpec();
  state.remote.real_shipments = Math.floor(state.remote.real_shipments);
  state.remote.queue = Math.min(spec.queue_capacity, Math.floor(state.remote.queue));
  state.remote.stock = Math.min(spec.stock_capacity, Math.floor(state.remote.stock));
  state.remote.in_transit = Math.min(spec.vehicle_capacity, Math.floor(state.remote.in_transit));
  state.remote.production_holding = isAuroraProductionHeld(state.aurora, state.remote);
  for (const warning of state.aurora.recoveryWarnings) notice(`Aurora 存档恢复：${warning}`, "hint");
  notice(state.mode === "business"
    ? "已恢复工作室、探索车位置与已交付成果；旧位图不保留，恢复后的图像必须由 Guest 重新生成。"
    : "已恢复独立技术实验存档；Rover 业务仍在自己的状态中持续推进，历史协议实体与实时执行分开显示。", "save");
}

onmessage = event => {
  const message = event.data;
  if (message.type === "init") {
    restore(message.saved);
    state.experience = ["g04", "rover", "aurora"].includes(message.experience) ? message.experience : "rover";
    emit();
  }
  if (message.type === "set_experience") {
    state.experience = ["g04", "rover", "aurora"].includes(message.value) ? message.value : "rover";
    emit();
  }
  if (message.type === "pause") {
    state.paused = Boolean(message.value);
    emit();
  }
  if (message.type === "save") {
    postMessage({type: "save", state: snapshot(), manual: message.manual === true});
  }
  if (message.type === "player_moved") {
    state.player = {x: message.position[0], y: message.position[1], z: message.position[2]};
  }
  if (message.type === "set_mode") {
    const mode = message.value === "technical_lab" ? "technical_lab" : "business";
    if (state.mode !== mode) {
      state.mode = mode;
      notice(mode === "business" ? "已返回工作室；Rover 会话、输入和显示在观察期间持续运行。" : "已进入独立技术实验视图；正常业务不会暂停，协议结果也不会写入 Rover。", "research");
      emit();
    }
  }
  const auroraBusinessCollection = message.type === "collect_remote" && state.experience === "aurora" && state.mode === "business";
  const technicalOperation = ["select_variant", "select_transport_mode", "protocol_prepare", "protocol_abort", "protocol_result", "build"].includes(message.type) ||
    (message.type === "collect_remote" && !auroraBusinessCollection);
  if (technicalOperation && state.mode !== "technical_lab") {
    if (message.type === "protocol_prepare") postMessage({type: "protocol_prepared", request_id: message.request_id, source_variant: message.source_variant, accepted: false, error: "请先进入独立技术实验；当前远程观测业务不会触发协议加工或经营收益。"});
    else notice("该操作属于独立技术实验，当前业务世界不会执行。", "hint");
    return;
  }
  if (message.type === "aurora_action") {
    const operationId = modelOperationId("aurora-action", message.operation_id);
    const result = submitAuroraAction(state.aurora, state.tick, {type: message.action, value: message.value, operationId});
    postMessage({type: "aurora_action_result", action: message.action, operation_id: operationId, ...result});
    if (result.accepted || result.reason === "respect_solitude") emit();
  }
  if (message.type === "aurora_research") {
    const operationId = modelOperationId("aurora-research", message.operation_id);
    const experimentId = modelOperationId("archive-study", message.experiment_id);
    try {
      const record = runAuroraResearch(state.aurora, state.tick, {experimentId, hypothesis: message.hypothesis, operationId});
      postMessage({type: "aurora_research_result", operation_id: operationId, accepted: true, experiment_id: experimentId, comparison: record.experiment.comparison});
      emit();
    } catch (error) {
      postMessage({type: "aurora_research_result", operation_id: operationId, accepted: false, reason: String(error.message || error)});
    }
  }
  if (message.type === "aurora_install") {
    const operationId = modelOperationId("aurora-install", message.operation_id);
    const result = installWatchfulArchiver(state.aurora, state.tick, operationId);
    state.remote.production_holding = isAuroraProductionHeld(state.aurora, state.remote);
    postMessage({type: "aurora_install_result", operation_id: operationId, ...result});
    if (result.accepted) {
      notice("守候归档器已接入居所与既有运输：草稿任务已提交，页面要等待完成事件；库存达到阈值时保持生产进度。", "build");
      emit();
    }
  }
  if (message.type === "business_connect") {
    const operationId = modelOperationId("connect", message.operation_id);
    const sessionId = `session-${crypto.randomUUID()}`;
    const accepted = connectBusiness(state.business, state.tick, operationId, sessionId, emitBusinessEvent);
    postMessage({type: "business_action", action: "connect", operation_id: operationId, accepted, reason: accepted ? null : "会话已连接或操作身份无效"});
    if (accepted) emit();
  }
  if (message.type === "business_input") {
    const operationId = modelOperationId("input", message.operation_id);
    const accepted = submitBusinessInput(state.business, state.tick, operationId, message.action, message.value, emitBusinessEvent);
    postMessage({type: "business_action", action: "input", operation_id: operationId, accepted, reason: accepted ? null : "会话未就绪、队列已满、操作重复或输入值无效"});
    if (accepted) emit();
  }
  if (message.type === "business_disconnect") {
    const operationId = modelOperationId("disconnect", message.operation_id);
    const accepted = disconnectBusiness(state.business, state.tick, operationId, emitBusinessEvent);
    postMessage({type: "business_action", action: "disconnect", operation_id: operationId, accepted, reason: accepted ? null : "会话已断开或操作身份无效"});
    if (accepted) emit();
  }
  if (message.type === "rover_connect") {
    const operationId = modelOperationId("rover-connect", message.operation_id);
    const sessionId = `rover-session-${crypto.randomUUID()}`;
    const accepted = connectRover(state.rover, state.tick, operationId, sessionId, emitRoverEvent);
    postMessage({type: "rover_action", action: "connect", operation_id: operationId, accepted, reason: accepted ? null : "会话已连接或操作身份无效"});
    if (accepted) emit();
  }
  if (message.type === "rover_input") {
    const operationId = modelOperationId("rover-input", message.operation_id);
    const accepted = submitRoverInput(state.rover, state.tick, operationId, message.action, emitRoverEvent);
    const action = message.action;
    const queueFull = state.rover.queues.input.length >= (state.rover.model_policy.input_queue_capacity || ROVER_LIMITS.input_queue);
    const operationFull = state.rover.operations.length >= (state.rover.model_policy.operation_capacity || ROVER_LIMITS.operations);
    const gestureMismatch = action?.phase === "up" && state.rover.input_gestures[action.code] !== action.gesture_id;
    const retryReason = accepted || action?.phase !== "up" ? null : gestureMismatch ? "gesture_mismatch" : queueFull ? "input_queue_full" : operationFull ? "operation_capacity_full" : "not_retryable";
    postMessage({
      type: "rover_action", action: "input", input_action: action, operation_id: operationId, accepted,
      retryable: !accepted && ["input_queue_full", "operation_capacity_full"].includes(retryReason), retry_reason: retryReason,
      reason: accepted ? null : "会话未就绪、重复按键、手势不匹配、输入或操作容量已满、操作身份无效"
    });
    if (accepted) emit();
  }
  if (message.type === "rover_disconnect") {
    const operationId = modelOperationId("rover-disconnect", message.operation_id);
    const accepted = disconnectRover(state.rover, state.tick, operationId, emitRoverEvent);
    if (accepted) roverFrames?.clear();
    postMessage({type: "rover_action", action: "disconnect", operation_id: operationId, accepted, reason: accepted ? null : "会话已断开或操作身份无效"});
    if (accepted) emit();
  }
  if (message.type === "rover_presented") {
    const accepted = presentRoverFrame(state.rover, state.tick, message.frame_id, emitRoverEvent);
    if (accepted) emit();
  }
  if (message.type === "rover_companion") {
    const rover = state.rover;
    const findings = rover.client.presented_findings || [];
    const text = rover.session.state !== "ready"
      ? "先启动云电脑。你只能依据已经交付的图像驾驶；如果证据不足，我会直说。"
      : findings.length === 0
        ? "不用按固定路线。光苔洼较近，风蚀碑更远；你也可以先沿河随意看看。W/S 移动，A/D 转向。"
        : findings.length === 1
          ? `这份${findings[0] === "moss_hollow" ? "光苔光谱" : "碑文拓片"}已经入架。另一处记录会补全旧路线，但是否现在出发由你决定。`
          : "两处记录已拼出旧勘察路线。你可以重走路线，或选择一次真实按键，继续追踪它的软件生命周期。";
    state.npc.dialogue = text;
    postMessage({type: "companion_dialogue", text});
    emit();
  }
  if (message.type === "select_variant") {
    if (["reference", "isolated_65534"].includes(message.value)) {
      state.selected_variant = message.value;
      notice(message.value === "reference" ? "已选择当前参考世界：65,535。" : "已选择隔离变体：65,534；它不是当前生产 CTP。", "research");
      emit();
    }
  }
  if (message.type === "select_transport_mode") {
    if (!TRANSPORT_SPECS[message.value]) {
      notice("未知运输方案。", "error");
    } else if (distance2D(state.player, {x: -5, z: 2.4}) > 4.5 && distance2D(state.player, {x: 4, z: -2}) > 4.5) {
      notice("需要靠近运输站或创造工作间才能切换方案。", "hint");
    } else if (state.remote.mode !== message.value) {
      state.remote.mode = message.value;
      const spec = transportSpec();
      state.remote.vehicle_capacity = spec.vehicle_capacity;
      state.remote.queue_capacity = spec.queue_capacity;
      state.remote.stock_capacity = spec.stock_capacity;
      state.remote.travel_time_s = spec.travel_time_s;
      state.remote.producer_progress_s = Math.min(state.remote.producer_progress_s, spec.production_interval_s);
      state.remote.transport_progress_s = Math.min(state.remote.transport_progress_s, spec.travel_time_s);
      state.npc.dialogue = message.value === "burst"
        ? "批量运输提高产出与单车装载，但运输更慢、能量恢复更少；队列和库存是真实模型状态。"
        : "稳定运输恢复更快的能量周转，车辆小、路程短；收益来自实际交付，不来自分片数量。";
      notice(`已切换为${spec.label}。现有队列、在途货物与库存保持不变。`, "resource");
      emit();
    }
  }
  if (message.type === "companion_follow") {
    state.npc.follow = Boolean(message.value);
    state.npc.dialogue = state.npc.follow ? "我跟着你。遇到协议边界时，我们核对真实输出，不猜。" : "我继续在基地、远端设施和知识迷雾之间巡查。";
    emit();
  }
  if (message.type === "protocol_prepare") {
    const requestId = message.request_id;
    let error = null;
    const pending = pendingRequests.get(requestId);
    const recoveryOfSamePending = message.recovery === true && pending?.source_variant === message.source_variant;
    if (!["reference", "isolated_65534"].includes(message.source_variant)) error = "未知实验世界。";
    else if (state.protocol_objects.some(object => object.request_id === requestId)) error = "该请求已经在世界历史中，不能作为新请求授权。";
    else if (pending && !recoveryOfSamePending) error = "该请求正在执行；只有同 ID、同变体的恢复重试可以复用授权。";
    else if (state.resources.energy < 5) error = "能量不足：真实实验需要 5 点能量；未启动组件进程。";
    if (error) {
      postMessage({type: "protocol_prepared", request_id: requestId, source_variant: message.source_variant, accepted: false, error});
    } else {
      pendingRequests.set(requestId, {source_variant: message.source_variant});
      state.npc.dialogue = "世界预检通过。只有真实成功的结果才会扣除能量并生成协议实体。";
      postMessage({type: "protocol_prepared", request_id: requestId, source_variant: message.source_variant, accepted: true});
      emit();
    }
  }
  if (message.type === "protocol_abort") {
    const pending = pendingRequests.get(message.request_id);
    if (pending && pending.source_variant === message.source_variant) {
      pendingRequests.delete(message.request_id);
      notice(`已撤销未执行请求 ${message.request_id} 的世界授权；未启动或提交组件结果。`, "hint");
    }
  }
  if (message.type === "protocol_result") {
    const response = message.response;
    const requestId = response.request_id;
    if (state.protocol_objects.some(object => object.request_id === requestId)) return;
    const pending = pendingRequests.get(requestId);
    if (!pending || pending.source_variant !== response.source_variant) {
      notice(`忽略未授权或世界不匹配的结果：${requestId}`, "error");
      return;
    }
    pendingRequests.delete(requestId);
    if (response.status !== "succeeded" || response.result?.execution_class !== "real_component") {
      notice(`请求 ${requestId} 未生成实体：${response.status}；未扣除能量。`, "error");
      return;
    }
    state.resources.energy -= 5;
    const result = response.result;
    const object = {
      semantic_key: `protocol.execution.${requestId}`,
      request_id: requestId,
      serial: String(result.message.serial),
      serial_encoding: "decimal_u64_string",
      variant: response.source_variant,
      source_implementation: result.source_implementation,
      execution_class: "real_component",
      presence: "live_real_component",
      live_real_component: true,
      created_tick: state.tick,
      input_size: result.input.size,
      segment_count: result.segment_count,
      segments: result.segments.map(segment => ({
        index: segment.index,
        frame_size: segment.frame_size,
        proxy_data_len: segment.proxy_data_len,
        payload_size: segment.payload_size,
        payload_offset: segment.payload_offset,
        has_ctp_header: segment.has_ctp_header,
        frame_file: segment.frame_file
      })),
      evidence_directory: response.evidence.directory,
      verification_scope: result.verification.scope
    };
    state.protocol_objects.push(object);
    state.protocol_objects = state.protocol_objects.slice(-12);
    state.remote.real_shipments += 1;
    state.resources.research += hasBuilding("archive") ? 2 : 1;
    state.npc.dialogue = result.segment_count > 1
      ? `本次真实输出有 ${result.segment_count} 片。后续片只有 Proxy 头；生产重组责任仍是研究问题。`
      : "本次真实输出只有一片。先别推广结论，再试边界 +1 或另一个隔离世界。";
    postMessage({type: "protocol_committed", object, response});
    postMessage({type: "resource_feedback", resource: "energy", amount: -5, origin: "device"});
    postMessage({type: "resource_feedback", resource: "research", amount: hasBuilding("archive") ? 2 : 1, origin: "device"});
    notice(`真实货物已生成（${result.segment_count} 个分片）：正从加工台右侧输出带离港。靠近绿色光柱按 E，或按 V 后双击捕获。研究 +${hasBuilding("archive") ? 2 : 1}，能量 -5；材料需通过实际运输回收。`, "real");
    emit();
  }
  if (message.type === "collect_remote") {
    const auroraBusiness = state.experience === "aurora" && state.mode === "business";
    const facilityPosition = auroraBusiness ? {x: 4, z: 0} : {x: 4, z: -2};
    if (distance2D(state.player, facilityPosition) > 4) {
      notice(auroraBusiness ? "需要靠近居所运输台才能回收库存。" : "需要靠近远端 MODEL 设施才能回收材料。", "hint");
    } else if (state.remote.stock <= 0) {
      notice(auroraBusiness ? "运输台暂时没有可回收库存；世界仍会继续运转。" : "远端设施暂时没有可回收产物；它会随世界 tick 持续运行。", "hint");
    } else {
      const spec = transportSpec();
      const amount = state.remote.stock * spec.yield_per_unit;
      const delivered = state.remote.stock;
      state.resources.materials += amount;
      state.remote.stock = 0;
      state.remote.production_holding = isAuroraProductionHeld(state.aurora, state.remote);
      state.npc.dialogue = auroraBusiness
        ? "库存已经回收。守候归档器不再保持生产进度，既有生产规则会从原进度继续。"
        : "这些是 Main/Input/Display 简化模型产物，不代表真实业务联调。";
      postMessage({type: "resource_feedback", resource: "materials", amount, delivered, origin: auroraBusiness ? "aurora_remote" : "remote"});
      notice(auroraBusiness
        ? `居所运输台回收 ${delivered} 单元库存，材料 +${amount}；生产保持已解除。`
        : `完成 ${delivered} 单元 MODEL 交付，材料 +${amount}；当前方案 ${spec.label}。`, "resource");
      emit();
    }
  }
  if (message.type === "build") {
    const spec = BUILDING_SPECS[message.kind];
    const pad = spec?.pads[0];
    if (!spec || !pad) {
      notice("未知建设蓝图。", "error");
    } else if (hasBuilding(message.kind)) {
      notice("该设施已经建成。", "hint");
    } else if (distance2D(state.player, {x: pad[0], z: pad[1]}) > 4) {
      notice(`靠近工作间的${spec.label}建造台后再建设。`, "hint");
    } else if (state.resources.materials < spec.cost) {
      notice(`材料不足：${spec.label}需要 ${spec.cost}。`, "hint");
    } else {
      state.resources.materials -= spec.cost;
      if (message.kind === "capacitor") {
        state.resources.max_energy = 150;
        state.resources.energy = Math.min(150, state.resources.energy + 50);
      }
      state.buildings.push({semantic_key: `workshop.${message.kind}`, kind: message.kind, label: spec.label, position: [pad[0], 0, pad[1]], effect: spec.effect, created_tick: state.tick});
      state.npc.dialogue = `${spec.label}已接入同一世界状态：${spec.effect}。`;
      postMessage({type: "resource_feedback", resource: "materials", amount: -spec.cost, origin: "workshop"});
      notice(`${spec.label}建设完成。${spec.effect}`, "build");
      emit();
    }
  }
};

setInterval(advance, 50);
postMessage({type: "ready"});
