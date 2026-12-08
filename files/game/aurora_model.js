import {
  GUEST_TOOL_KNOWLEDGE_ID,
  GUEST_TOOL_MODEL_VERSION,
  GUEST_TOOL_QUESTION_ID,
  createGuestToolInitialState,
  normalizeGuestToolParameters,
  runGuestToolResearchExperiment,
  validateGuestToolExperiment
} from './guest_tool_model.js';

export const AURORA_SCHEMA_VERSION = 'ctp_world.aurora.v1';
export const AURORA_CREATION_ID = 'watchful_archiver';
export const AURORA_STOCK_HOLD_THRESHOLD = 4;
export const AURORA_MAX_RESEARCH_RECORDS = 8;
export const AURORA_MAX_EVENTS = 64;

const ACTIVITIES = Object.freeze([
  {id: 'reading', label: '读《河谷植物志》', x: -1.9, z: -0.55, durationTicks: 120},
  {id: 'tending', label: '照料她培育的蕨类', x: 2.1, z: -0.55, durationTicks: 100},
  {id: 'walking', label: '沿窗散步并整理野外笔记', x: 2.8, z: 2.2, durationTicks: 80},
  {id: 'tea', label: '给自己泡一壶茶', x: -1.8, z: 3.65, durationTicks: 100}
]);

function copy(value) {
  return structuredClone(value);
}

function boundedText(value, maximum = 4000) {
  return typeof value === 'string' ? value.slice(0, maximum) : '';
}

function safeInteger(value, fallback = 0, maximum = 1000000) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maximum ? value : fallback;
}

function validIdentity(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._:-]{3,128}$/.test(value);
}

export function createAuroraState() {
  return {
    schemaVersion: AURORA_SCHEMA_VERSION,
    resident: {
      id: 'linlan',
      name: '林澜',
      age: 32,
      profession: '系统研究员',
      temperament: '温和、专注，也需要不被打断的独处时间'
    },
    npc: {
      activityIndex: 0,
      activityElapsedTicks: 0,
      x: ACTIVITIES[0].x,
      z: ACTIVITIES[0].z,
      activityId: ACTIVITIES[0].id,
      activityLabel: ACTIVITIES[0].label,
      dialogue: '窗边的蕨类刚展开新叶。你可以随便坐坐，不必帮我解决什么。',
      quietUntilTick: 0
    },
    ownGoal: {
      id: 'linlan-botanical-field-guide',
      title: '完成一册属于自己的溪谷植物志',
      progress: 0.35,
      draftCount: 1,
      careSessions: 0,
      playerMayCompleteForHer: false
    },
    life: {
      teaCount: 0,
      plantCareCount: 0,
      restCount: 0,
      gardenVisits: 0,
      breezeMoments: 0,
      light: 'warm'
    },
    invitation: {
      status: 'not_offered',
      offeredTick: null,
      responseTick: null,
      offeredEventId: null,
      nextOfferTick: 30
    },
    sharedMemories: [],
    journalPages: [],
    research: {
      heard: false,
      questionId: GUEST_TOOL_QUESTION_ID,
      records: [],
      selectedExperimentId: null
    },
    creation: {
      id: AURORA_CREATION_ID,
      installed: false,
      installedTick: null,
      stockHoldThreshold: AURORA_STOCK_HOLD_THRESHOLD,
      sourceExperimentId: null
    },
    events: [],
    nextEventSequence: 1,
    recoveryWarnings: [],
    personalCoverage: {state: 'not_assessed_by_player', assessedBy: null, aiMayNotSet: true},
    productionExecution: false,
    guestToolExecutorExecuted: false,
    realCtpInputChainExecuted: false,
    v4Reviewed: true
  };
}

function appendEvent(state, tick, type, operationId, details = {}, causalEventIds = []) {
  const event = {
    event_id: `aurora-event-${String(state.nextEventSequence).padStart(5, '0')}`,
    tick,
    type,
    operation_id: operationId || null,
    evidence_class: 'simulation_model',
    causal_event_ids: causalEventIds.filter(validIdentity),
    ...copy(details)
  };
  state.nextEventSequence += 1;
  state.events.push(event);
  state.events = state.events.slice(-AURORA_MAX_EVENTS);
  return event;
}

function addMemory(state, tick, id, text) {
  state.sharedMemories.push({id, tick, text: boundedText(text, 500)});
  state.sharedMemories = state.sharedMemories.slice(-8);
}

function moveToward(npc, target) {
  const dx = target.x - npc.x;
  const dz = target.z - npc.z;
  const distance = Math.hypot(dx, dz);
  const step = 0.035;
  if (distance <= step) {
    npc.x = target.x;
    npc.z = target.z;
    return;
  }
  npc.x += dx / distance * step;
  npc.z += dz / distance * step;
}

export function advanceAuroraState(state, tick) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError('Aurora tick must be a non-negative integer');
  const npc = state.npc;
  const activity = ACTIVITIES[npc.activityIndex] || ACTIVITIES[0];
  npc.activityId = activity.id;
  npc.activityLabel = activity.label;
  moveToward(npc, activity);
  npc.activityElapsedTicks += 1;
  if (npc.activityElapsedTicks >= activity.durationTicks) {
    const completed = activity;
    npc.activityIndex = (npc.activityIndex + 1) % ACTIVITIES.length;
    npc.activityElapsedTicks = 0;
    const next = ACTIVITIES[npc.activityIndex];
    // Publish the whole activity identity atomically. A renderer must never see
    // the next index with the previous activity's clothing for one world tick.
    npc.activityId = next.id;
    npc.activityLabel = next.label;
    if (completed.id === 'tending') {
      state.ownGoal.careSessions += 1;
      state.ownGoal.progress = Math.min(1, state.ownGoal.progress + 0.02);
    }
    if (completed.id === 'walking') {
      state.ownGoal.draftCount += 1;
      appendEvent(state, tick, 'linlan_field_note_drafted', null, {
        owner: 'linlan',
        draftCount: state.ownGoal.draftCount,
        playerAssigned: false
      });
    }
    appendEvent(state, tick, 'linlan_activity_changed', null, {
      from: completed.id,
      to: next.id,
      autonomous: true
    });
  }
  if (state.invitation.status === 'not_offered' && tick >= state.invitation.nextOfferTick) {
    state.invitation.status = 'offered';
    state.invitation.offeredTick = tick;
    state.npc.dialogue = '我刚温了一壶茶。愿意陪我坐一会儿吗？如果你想自己走走，也很好。';
    const event = appendEvent(state, tick, 'linlan_tea_invited', null, {
      autonomous: true,
      acceptsDecline: true
    });
    state.invitation.offeredEventId = event.event_id;
  }
}

export function submitAuroraAction(state, tick, action = {}) {
  const type = action.type;
  const operationId = validIdentity(action.operationId) ? action.operationId : null;
  const supported = ['talk', 'accept_invitation', 'decline_invitation', 'drink_tea', 'care_plant', 'set_light', 'rest', 'observe_garden', 'enjoy_breeze', 'listen_research'];
  if (!supported.includes(type)) return {accepted: false, reason: 'unknown_action'};
  if (type === 'talk' && tick < state.npc.quietUntilTick) {
    state.npc.dialogue = '我想先把这一页读完。茶给你留着，晚些时候再来，好吗？';
    appendEvent(state, tick, 'linlan_boundary_asserted', operationId, {
      boundary: 'quiet_reading',
      playerPunished: false
    });
    return {accepted: false, reason: 'respect_solitude'};
  }

  let details = {action: type};
  let causalEventIds = [];
  if (type === 'accept_invitation') {
    if (state.invitation.status !== 'offered') return {accepted: false, reason: 'no_open_invitation'};
    state.invitation.status = 'accepted';
    state.invitation.responseTick = tick;
    state.life.teaCount += 1;
    state.npc.quietUntilTick = tick + 40;
    state.npc.dialogue = '真好。先不谈工作——你闻到茶里的松木香了吗？';
    addMemory(state, tick, `tea-${tick}`, '林澜和你分享了带松木香的热茶。');
    causalEventIds = [state.invitation.offeredEventId];
    details = {...details, sharedTea: true};
  } else if (type === 'decline_invitation') {
    if (state.invitation.status !== 'offered') return {accepted: false, reason: 'no_open_invitation'};
    state.invitation.status = 'declined';
    state.invitation.responseTick = tick;
    state.npc.quietUntilTick = tick + 80;
    state.npc.dialogue = '好，我正好再读几页。你去看看院子吧，不用迁就我。';
    causalEventIds = [state.invitation.offeredEventId];
    details = {...details, invitationDeclinedWithoutPenalty: true};
  } else if (type === 'talk') {
    state.npc.quietUntilTick = tick + 40;
    state.npc.dialogue = state.research.heard
      ? '我还在等那篇笔记的最终应答。你去不去研究桌都可以，别把它当成欠我的任务。'
      : '我小时候总想给每种植物找一个固定的位置。现在更喜欢看它们自己怎么长。';
  } else if (type === 'drink_tea') {
    state.life.teaCount += 1;
    state.npc.dialogue = '慢一点就好。这里的茶不需要用完成什么来交换。';
    addMemory(state, tick, `quiet-tea-${tick}`, '你们在窗边安静喝了一次茶。');
  } else if (type === 'care_plant') {
    state.life.plantCareCount += 1;
    state.ownGoal.progress = Math.min(1, state.ownGoal.progress + 0.005);
    state.npc.dialogue = '谢谢。别浇太多，蕨根也需要空气。它的节奏不由我们的任务表决定。';
    addMemory(state, tick, `plant-${tick}`, '你帮林澜照料了一株正在展开的蕨类。');
  } else if (type === 'set_light') {
    if (!['warm', 'bright', 'dim'].includes(action.value)) return {accepted: false, reason: 'unknown_light'};
    state.life.light = action.value;
    details = {...details, value: action.value};
  } else if (type === 'rest') {
    state.life.restCount += 1;
    state.npc.dialogue = '嗯，我在这儿。你不必一直有所产出。';
    addMemory(state, tick, `rest-${tick}`, '你在居所里休息了一会儿，没有接受任何任务。');
  } else if (type === 'observe_garden') {
    state.life.gardenVisits += 1;
    const blossom = ['锈金色的花', '淡粉色的花', '刚展开的奶油色花苞'][(state.life.gardenVisits - 1) % 3];
    state.npc.dialogue = `你也看见那朵${blossom}了吗？我昨天路过时它还没有开。`;
    addMemory(state, tick, `garden-${tick}`, `你在小花园发现了${blossom}，没有急着把它变成资源。`);
    details = {...details, observation: blossom, harvested: false};
  } else if (type === 'enjoy_breeze') {
    state.life.breezeMoments += 1;
    state.npc.dialogue = '晚风从平台那边过来了。坐一会儿吧，今天不需要再证明什么。';
    addMemory(state, tick, `breeze-${tick}`, '你在晚风长椅上听了一会儿树叶声。');
    details = {...details, timedTaskStarted: false};
  } else if (type === 'listen_research') {
    state.research.heard = true;
    state.npc.dialogue = '如果你愿意，我想请你看看：野外笔记迟迟不回终态时，换新请求重放会不会把同一页归档两次？不愿意也没关系。';
    details = {...details, researchQuestionId: GUEST_TOOL_QUESTION_ID, voluntary: true};
  }
  const eventType = type === 'listen_research' ? 'linlan_archive_problem_shared' : `aurora_${type}`;
  const event = appendEvent(state, tick, eventType, operationId, details, causalEventIds);
  return {accepted: true, reason: null, eventId: event.event_id};
}

export function runAuroraResearch(state, tick, options = {}) {
  if (!state.research.heard) throw new RangeError('the player has not chosen to hear Lin Lan\'s research problem');
  const experimentId = validIdentity(options.experimentId) ? options.experimentId : `archive-study-${tick}-${state.research.records.length + 1}`;
  const parameters = normalizeGuestToolParameters(options.parameters);
  const initialState = createGuestToolInitialState(options.initialState);
  const experiment = runGuestToolResearchExperiment({experimentId, parameters, initialState});
  const record = {
    recordId: `record-${experimentId}`,
    createdTick: tick,
    researchQuestionId: GUEST_TOOL_QUESTION_ID,
    knowledgeId: GUEST_TOOL_KNOWLEDGE_ID,
    modelVersion: GUEST_TOOL_MODEL_VERSION,
    hypothesis: boundedText(options.hypothesis, 1000),
    parameters: copy(parameters),
    initialState: copy(initialState),
    experiment,
    researchEventId: null
  };
  const records = [...state.research.records, record];
  while (records.length > AURORA_MAX_RESEARCH_RECORDS) {
    const removable = records.findIndex(item =>
      item.experiment.experimentId !== state.creation.sourceExperimentId &&
      item.experiment.experimentId !== experimentId
    );
    if (removable < 0) break;
    records.splice(removable, 1);
  }
  state.research.records = records;
  state.research.selectedExperimentId = experimentId;
  const event = appendEvent(state, tick, 'aurora_research_execution_recorded', options.operationId || null, {
    experimentId,
    researchQuestionId: GUEST_TOOL_QUESTION_ID,
    modelVersion: GUEST_TOOL_MODEL_VERSION,
    naiveReplaySafetyClaimFalsified: experiment.comparison.naiveReplaySafetyClaimFalsified,
    appendSideEffectsA: experiment.worlds.A.metrics.appendSideEffects,
    appendSideEffectsB: experiment.worlds.B.metrics.appendSideEffects,
    productionExecution: false,
    guestToolExecutorExecuted: false,
    v4Reviewed: true
  });
  record.researchEventId = event.event_id;
  return record;
}

export function installWatchfulArchiver(state, tick, operationId = null) {
  if (state.creation.installed) return {accepted: false, reason: 'already_installed'};
  const selected = state.research.records.find(record => record.experiment.experimentId === state.research.selectedExperimentId);
  if (!selected || !validateGuestToolExperiment(selected.experiment)) return {accepted: false, reason: 'valid_research_execution_required'};
  if (!selected.experiment.comparison.naiveReplaySafetyClaimFalsified) return {accepted: false, reason: 'counterexample_not_observed'};
  state.creation.installed = true;
  state.creation.installedTick = tick;
  state.creation.sourceExperimentId = selected.experiment.experimentId;
  const page = {
    pageId: 'linlan-field-guide-001',
    title: selected.experiment.parameters.entryTitle,
    semanticKey: selected.experiment.parameters.semanticKey,
    content: '清晨的溪边，蕨叶背面还留着水汽。林澜记下它舒展的方向，也记下这一次等待没有被误写成第二次到来。',
    sourceExperimentId: selected.experiment.experimentId,
    archivedTick: tick
  };
  if (!state.journalPages.some(item => item.pageId === page.pageId)) state.journalPages.push(page);
  state.journalPages = state.journalPages.slice(-8);
  state.npc.dialogue = '它真的只归档了一次。第一篇已经放到书架上了——谢谢你陪我等到那个迟到的答案。';
  addMemory(state, tick, `archive-${selected.experiment.experimentId}`, '你们创造的守候归档器让第一篇植物志安全入架。');
  const event = appendEvent(state, tick, 'watchful_archiver_installed', operationId, {
    creationId: AURORA_CREATION_ID,
    sourceExperimentId: selected.experiment.experimentId,
    journalPageId: page.pageId,
    stockHoldThreshold: state.creation.stockHoldThreshold,
    realWorldSourceModified: false
  }, [selected.researchEventId]);
  return {accepted: true, reason: null, eventId: event.event_id, page: copy(page)};
}

export function isAuroraProductionHeld(state, remote) {
  return state.creation.installed === true && Number.isFinite(remote?.stock) && remote.stock >= state.creation.stockHoldThreshold;
}

function restoreResearch(saved, warnings) {
  const records = [];
  for (const record of (Array.isArray(saved?.records) ? saved.records : []).slice(-AURORA_MAX_RESEARCH_RECORDS)) {
    try {
      if (!record || record.researchQuestionId !== GUEST_TOOL_QUESTION_ID || record.knowledgeId !== GUEST_TOOL_KNOWLEDGE_ID ||
        record.modelVersion !== GUEST_TOOL_MODEL_VERSION || !validIdentity(record.experiment?.experimentId) ||
        !Number.isSafeInteger(record.createdTick) || record.createdTick < 0) throw new TypeError('invalid record binding');
      const parameters = normalizeGuestToolParameters(record.parameters);
      const initialState = createGuestToolInitialState(record.initialState);
      if (JSON.stringify(parameters) !== JSON.stringify(record.experiment.parameters) ||
        JSON.stringify(initialState) !== JSON.stringify(record.experiment.initialState) ||
        !validateGuestToolExperiment(record.experiment)) throw new TypeError('experiment replay mismatch');
      records.push({
        recordId: `record-${record.experiment.experimentId}`,
        createdTick: record.createdTick,
        researchQuestionId: GUEST_TOOL_QUESTION_ID,
        knowledgeId: GUEST_TOOL_KNOWLEDGE_ID,
        modelVersion: GUEST_TOOL_MODEL_VERSION,
        hypothesis: boundedText(record.hypothesis, 1000),
        parameters,
        initialState,
        experiment: copy(record.experiment),
        researchEventId: validIdentity(record.researchEventId) ? record.researchEventId : null
      });
    } catch {
      warnings.push(`discarded_invalid_research:${boundedText(record?.experiment?.experimentId || 'unknown', 128)}`);
    }
  }
  const selected = records.some(record => record.experiment.experimentId === saved?.selectedExperimentId)
    ? saved.selectedExperimentId : records.at(-1)?.experiment.experimentId || null;
  return {records, selected};
}

export function restoreAuroraState(saved) {
  const fresh = createAuroraState();
  if (!saved || saved.schemaVersion !== AURORA_SCHEMA_VERSION) {
    fresh.recoveryWarnings = saved ? ['unsupported_aurora_save'] : [];
    return fresh;
  }
  const warnings = [];
  const activityIndex = safeInteger(saved.npc?.activityIndex, 0, ACTIVITIES.length - 1);
  fresh.npc = {
    ...fresh.npc,
    activityIndex,
    activityElapsedTicks: safeInteger(saved.npc?.activityElapsedTicks, 0, ACTIVITIES[activityIndex].durationTicks - 1),
    x: Number.isFinite(saved.npc?.x) ? Math.max(-5, Math.min(5, saved.npc.x)) : ACTIVITIES[activityIndex].x,
    z: Number.isFinite(saved.npc?.z) ? Math.max(-5, Math.min(5, saved.npc.z)) : ACTIVITIES[activityIndex].z,
    activityId: ACTIVITIES[activityIndex].id,
    activityLabel: ACTIVITIES[activityIndex].label,
    dialogue: boundedText(saved.npc?.dialogue, 500) || fresh.npc.dialogue,
    quietUntilTick: safeInteger(saved.npc?.quietUntilTick)
  };
  fresh.ownGoal = {
    ...fresh.ownGoal,
    progress: Number.isFinite(saved.ownGoal?.progress) ? Math.max(0, Math.min(1, saved.ownGoal.progress)) : fresh.ownGoal.progress,
    draftCount: safeInteger(saved.ownGoal?.draftCount, fresh.ownGoal.draftCount),
    careSessions: safeInteger(saved.ownGoal?.careSessions)
  };
  for (const key of ['teaCount', 'plantCareCount', 'restCount', 'gardenVisits', 'breezeMoments']) fresh.life[key] = safeInteger(saved.life?.[key]);
  fresh.life.light = ['warm', 'bright', 'dim'].includes(saved.life?.light) ? saved.life.light : 'warm';
  const invitationStatus = ['not_offered', 'offered', 'accepted', 'declined'].includes(saved.invitation?.status) ? saved.invitation.status : 'not_offered';
  fresh.invitation = {
    status: invitationStatus,
    offeredTick: saved.invitation?.offeredTick === null || Number.isSafeInteger(saved.invitation?.offeredTick) ? saved.invitation.offeredTick : null,
    responseTick: saved.invitation?.responseTick === null || Number.isSafeInteger(saved.invitation?.responseTick) ? saved.invitation.responseTick : null,
    offeredEventId: validIdentity(saved.invitation?.offeredEventId) ? saved.invitation.offeredEventId : null,
    nextOfferTick: safeInteger(saved.invitation?.nextOfferTick, 30)
  };
  fresh.sharedMemories = (Array.isArray(saved.sharedMemories) ? saved.sharedMemories : []).filter(memory =>
    validIdentity(memory?.id) && Number.isSafeInteger(memory.tick) && typeof memory.text === 'string'
  ).slice(-8).map(memory => ({id: memory.id, tick: memory.tick, text: boundedText(memory.text, 500)}));
  const restoredResearch = restoreResearch(saved.research, warnings);
  fresh.research = {
    heard: saved.research?.heard === true || restoredResearch.records.length > 0,
    questionId: GUEST_TOOL_QUESTION_ID,
    records: restoredResearch.records,
    selectedExperimentId: restoredResearch.selected
  };
  const source = restoredResearch.records.find(record => record.experiment.experimentId === saved.creation?.sourceExperimentId);
  const creationValid = saved.creation?.installed === true && source &&
    source.experiment.comparison.naiveReplaySafetyClaimFalsified;
  if (saved.creation?.installed === true && !creationValid) warnings.push('discarded_unbound_watchful_archiver');
  fresh.creation = {
    ...fresh.creation,
    installed: Boolean(creationValid),
    installedTick: creationValid && Number.isSafeInteger(saved.creation.installedTick) ? saved.creation.installedTick : null,
    sourceExperimentId: creationValid ? source.experiment.experimentId : null
  };
  fresh.journalPages = creationValid ? (Array.isArray(saved.journalPages) ? saved.journalPages : []).filter(page =>
    validIdentity(page?.pageId) && validIdentity(page.semanticKey) && page.sourceExperimentId === source.experiment.experimentId &&
    typeof page.title === 'string' && typeof page.content === 'string'
  ).slice(-8).map(page => ({
    pageId: page.pageId,
    title: boundedText(page.title, 160),
    semanticKey: page.semanticKey,
    content: boundedText(page.content),
    sourceExperimentId: page.sourceExperimentId,
    archivedTick: safeInteger(page.archivedTick)
  })) : [];
  fresh.events = (Array.isArray(saved.events) ? saved.events : []).filter(event =>
    validIdentity(event?.event_id) && Number.isSafeInteger(event.tick) && typeof event.type === 'string' && event.evidence_class === 'simulation_model'
  ).slice(-AURORA_MAX_EVENTS).map(copy);
  fresh.nextEventSequence = Math.max(safeInteger(saved.nextEventSequence, 1), fresh.events.length + 1, 1);
  fresh.recoveryWarnings = warnings.slice(0, 16);
  return fresh;
}

export function getAuroraActivities() {
  return ACTIVITIES.map(activity => ({...activity}));
}
