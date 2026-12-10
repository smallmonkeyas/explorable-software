import {
  GUEST_TOOL_KNOWLEDGE_ID,
  GUEST_TOOL_MODEL_VERSION,
  GUEST_TOOL_QUESTION_ID,
  createGuestToolInitialState,
  normalizeGuestToolParameters,
  runGuestToolResearchExperiment,
  validateGuestToolExperiment
} from './guest_tool_model.js';
import {
  advanceGuestToolScheduler,
  createGuestToolSchedulerState,
  getGuestToolTask,
  requestGuestToolCancellation,
  restoreGuestToolSchedulerState,
  submitGuestToolTask
} from './guest_tool_scheduler.js';

export const AURORA_SCHEMA_VERSION = 'ctp_world.aurora.v1';
export const AURORA_CREATION_ID = 'watchful_archiver';
export const AURORA_STOCK_HOLD_THRESHOLD = 4;
export const AURORA_MAX_RESEARCH_RECORDS = 8;
export const AURORA_MAX_EVENTS = 64;
export const AURORA_MAX_DRAFTS = 3;
export const AURORA_SHARED_SETTLE_TICKS = 4;
export const AURORA_SHARED_TOGETHER_TICKS = 20;

const ACTIVITIES = Object.freeze([
  {id: 'reading', label: '读《河谷植物志》', x: -1.9, z: -0.55, durationTicks: 120, need: 'solitude'},
  {id: 'tending', label: '照料她培育的蕨类', x: 2.1, z: -0.55, durationTicks: 100, need: 'plantCare'},
  {id: 'walking', label: '沿窗散步并整理野外笔记', x: 2.8, z: 2.2, durationTicks: 80, need: 'inspiration'},
  {id: 'tea', label: '给自己泡一壶茶', x: -1.8, z: 3.65, durationTicks: 100, need: 'rest'}
]);
const ACTIVE_INVITATION_STATUSES = new Set(['offered', 'settling', 'awaiting_choice', 'together']);
const SHARED_CHOICES = new Set(['discuss_page', 'chat', 'quiet_company']);

function copy(value) {
  return structuredClone(value);
}

function boundedText(value, maximum = 4000) {
  return typeof value === 'string' ? value.slice(0, maximum) : '';
}

function safeInteger(value, fallback = 0, maximum = 1000000) {
  return Number.isSafeInteger(value) && value >= 0 && value <= maximum ? value : fallback;
}

function optionalTick(value) {
  return value === null || (Number.isSafeInteger(value) && value >= 0) ? value : null;
}

function validIdentity(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._:-]{3,128}$/.test(value);
}

function clampNeed(value) {
  return Math.max(0, Math.min(100, value));
}

function draftIdentity(sequence) {
  return String(sequence).padStart(3, '0');
}

function makeDraft(sequence, tick, source = {}) {
  const suffix = draftIdentity(sequence);
  return {
    noteId: `linlan-field-note-${suffix}`,
    title: source.title || `溪谷野外观察 · 第${suffix}篇`,
    semanticKey: source.semanticKey || `linlan.field-notes.${suffix}`,
    content: source.content || '林澜沿窗散步时记下的叶形、水汽和光线。她还没有决定这一页最终该怎样讲述。',
    sourceExperimentId: validIdentity(source.sourceExperimentId) ? source.sourceExperimentId : null,
    sourceEventId: validIdentity(source.sourceEventId) ? source.sourceEventId : null,
    draftedTick: safeInteger(tick),
    requestId: null,
    status: 'unsubmitted',
    playerAssisted: false
  };
}

function syncDraftCount(state) {
  state.ownGoal.draftCount = state.ownGoal.drafts.length;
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
      quietUntilTick: 0,
      needs: {rest: 32, plantCare: 28, inspiration: 58, solitude: 44, companionship: 36}
    },
    ownGoal: {
      id: 'linlan-botanical-field-guide',
      title: '完成一册属于自己的溪谷植物志',
      progress: 0.35,
      draftCount: 1,
      drafts: [makeDraft(1, 0)],
      nextDraftSequence: 2,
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
      id: null,
      kind: null,
      status: 'not_offered',
      offeredTick: null,
      responseTick: null,
      readyTick: null,
      choiceTick: null,
      completeTick: null,
      choice: null,
      sourcePageId: null,
      sourceTaskId: null,
      offeredEventId: null,
      responseEventId: null,
      choiceEventId: null,
      memoryId: null,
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
      sourceExperimentId: null,
      pendingReviewPageIds: []
    },
    scheduler: createGuestToolSchedulerState(),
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

function addMemory(state, tick, id, text, references = {}) {
  state.sharedMemories.push({
    id,
    tick,
    text: boundedText(text, 500),
    activityId: validIdentity(references.activityId) ? references.activityId : null,
    choice: SHARED_CHOICES.has(references.choice) ? references.choice : null,
    sourcePageIds: (references.sourcePageIds || []).filter(validIdentity).slice(0, 4),
    sourceEventIds: (references.sourceEventIds || []).filter(validIdentity).slice(0, 8)
  });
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

function findDraft(state, noteId) {
  return state.ownGoal.drafts.find(draft => draft.noteId === noteId) || null;
}

function submitDraftForArchiving(state, tick, draft, origin = 'linlan') {
  if (!state.creation.installed) return {accepted: false, reason: 'archiver_not_installed'};
  const requestId = draft.requestId || `archive-${draft.noteId}`;
  const submitted = submitGuestToolTask(state.scheduler, tick, {
    requestId,
    kind: 'archive_botanical_note',
    resourceId: 'linlan_archive_desk',
    origin,
    durationTicks: 12,
    payload: {note: {
      noteId: draft.noteId,
      title: draft.title,
      semanticKey: draft.semanticKey,
      content: draft.content,
      sourceExperimentId: draft.sourceExperimentId,
      sourceEventId: draft.sourceEventId,
      draftedTick: draft.draftedTick
    }}
  });
  if (submitted.task) {
    draft.requestId = requestId;
    draft.status = submitted.task.status;
    draft.playerAssisted = submitted.task.playerAssisted;
  }
  if (submitted.accepted) {
    appendEvent(state, tick, 'aurora_archive_task_submitted', null, {
      requestId,
      noteId: draft.noteId,
      origin,
      deduplicated: submitted.deduplicated,
      newTaskCreated: !submitted.deduplicated,
      schedulerEventId: submitted.eventId,
      taskStatus: submitted.task.status
    }, [draft.sourceEventId]);
  }
  return {...submitted, requestId, noteId: draft.noteId};
}

function offerInvitation(state, tick, kind, sourcePageId = null, sourceTaskId = null, sourceEventId = null) {
  const id = `invitation-${kind}-${tick}-${sourcePageId || 'tea'}`;
  state.invitation = {
    id,
    kind,
    status: 'offered',
    offeredTick: tick,
    responseTick: null,
    readyTick: null,
    choiceTick: null,
    completeTick: null,
    choice: null,
    sourcePageId,
    sourceTaskId,
    offeredEventId: null,
    responseEventId: null,
    choiceEventId: null,
    memoryId: null,
    nextOfferTick: state.invitation.nextOfferTick
  };
  state.npc.dialogue = kind === 'journal_review'
    ? '新页面已经放上书架了。愿意和我一起翻看吗？你也可以继续自己的安排。'
    : '我刚温了一壶茶。愿意陪我坐一会儿吗？如果你想自己走走，也很好。';
  const event = appendEvent(state, tick, kind === 'journal_review' ? 'linlan_journal_review_invited' : 'linlan_tea_invited', null, {
    invitationId: id,
    kind,
    sourcePageId,
    sourceTaskId,
    autonomous: true,
    acceptsDecline: true
  }, [sourceEventId]);
  state.invitation.offeredEventId = event.event_id;
}

function completeSharedActivity(state, tick) {
  const invitation = state.invitation;
  const page = state.journalPages.find(item => item.pageId === invitation.sourcePageId);
  const memoryId = `shared-${invitation.id}`;
  const text = invitation.kind === 'journal_review'
    ? invitation.choice === 'discuss_page'
      ? `你和林澜一起翻看了《${page?.title || '新植物志'}》，谈论这页记录，也谈起等待终于有了结果。`
      : `你和林澜并肩翻完《${page?.title || '新植物志'}》；没有急着讨论，安静也成为了这次经历的一部分。`
    : invitation.choice === 'chat'
      ? '林澜和你分享了带松木香的热茶，也聊起她为什么不再急着给每种植物固定位置。'
      : '你和林澜在窗边安静喝了一次茶，没有谁需要找话题。';
  addMemory(state, tick, memoryId, text, {
    activityId: invitation.id,
    choice: invitation.choice,
    sourcePageIds: invitation.sourcePageId ? [invitation.sourcePageId] : [],
    sourceEventIds: [invitation.offeredEventId, invitation.responseEventId, invitation.choiceEventId]
  });
  invitation.status = 'completed';
  invitation.memoryId = memoryId;
  state.npc.quietUntilTick = tick + 30;
  state.npc.needs.companionship = clampNeed(state.npc.needs.companionship - 45);
  if (invitation.kind === 'tea') state.life.teaCount += 1;
  state.npc.dialogue = invitation.choice === 'quiet_company'
    ? '刚才那样就很好。你随时可以去做自己的事，不必急着告别。'
    : '我会记得这一次。不是因为你完成了什么，而是因为我们真的一起度过了这段时间。';
  appendEvent(state, tick, 'aurora_shared_activity_completed', null, {
    activityId: invitation.id,
    kind: invitation.kind,
    phase: 'completed',
    choice: invitation.choice,
    sourcePageId: invitation.sourcePageId,
    sourceTaskId: invitation.sourceTaskId,
    memoryId,
    memoryWrittenOnce: true
  }, [invitation.offeredEventId, invitation.responseEventId, invitation.choiceEventId]);
}

function advanceInvitation(state, tick) {
  const invitation = state.invitation;
  if (invitation.status === 'settling' && tick >= invitation.readyTick) {
    invitation.status = 'awaiting_choice';
    state.npc.dialogue = invitation.kind === 'journal_review'
      ? '我坐到书架边了。你想聊聊这页新记录，还是只一起安静看一会儿？'
      : '我坐下来了。想聊一会儿，还是只安静喝口茶？两种都可以。';
    appendEvent(state, tick, 'aurora_shared_activity_ready', null, {
      activityId: invitation.id,
      phase: 'awaiting_choice'
    }, [invitation.responseEventId]);
  } else if (invitation.status === 'together' && tick >= invitation.completeTick) {
    completeSharedActivity(state, tick);
  }
  if (ACTIVE_INVITATION_STATUSES.has(state.invitation.status)) return;
  if (state.creation.pendingReviewPageIds.length && tick >= state.npc.quietUntilTick) {
    const pageId = state.creation.pendingReviewPageIds.shift();
    const page = state.journalPages.find(item => item.pageId === pageId);
    if (page) offerInvitation(state, tick, 'journal_review', page.pageId, page.sourceRequestId, page.sourceSchedulerEventId);
    return;
  }
  if (state.invitation.status === 'not_offered' && tick >= state.invitation.nextOfferTick) {
    offerInvitation(state, tick, 'tea');
  }
}

function archiveCompletedNote(state, tick, schedulerEvent) {
  const note = schedulerEvent.result?.output?.note;
  const draft = note && findDraft(state, note.noteId);
  if (!draft || draft.requestId !== schedulerEvent.requestId ||
    note.sourceExperimentId !== state.creation.sourceExperimentId || draft.sourceExperimentId !== note.sourceExperimentId) {
    appendEvent(state, tick, 'aurora_archive_result_unbound', null, {
      requestId: schedulerEvent.requestId,
      noteId: validIdentity(note?.noteId) ? note.noteId : null,
      pageCreated: false
    }, [schedulerEvent.eventId]);
    return;
  }
  const pageId = draft.noteId.replace('linlan-field-note-', 'linlan-field-guide-');
  if (state.journalPages.some(page => page.pageId === pageId || page.semanticKey === draft.semanticKey)) {
    appendEvent(state, tick, 'aurora_duplicate_archive_ignored', null, {
      requestId: schedulerEvent.requestId,
      noteId: draft.noteId,
      pageCreated: false
    }, [schedulerEvent.eventId]);
    return;
  }
  const page = {
    pageId,
    title: draft.title,
    semanticKey: draft.semanticKey,
    content: draft.content,
    sourceExperimentId: draft.sourceExperimentId,
    sourceDraftId: draft.noteId,
    sourceRequestId: schedulerEvent.requestId,
    sourceSchedulerEventId: schedulerEvent.eventId,
    archivedTick: tick
  };
  state.journalPages.push(page);
  state.journalPages = state.journalPages.slice(-8);
  state.ownGoal.drafts = state.ownGoal.drafts.filter(item => item.noteId !== draft.noteId);
  syncDraftCount(state);
  state.ownGoal.progress = Math.min(1, state.ownGoal.progress + 0.05);
  state.creation.pendingReviewPageIds.push(page.pageId);
  state.creation.pendingReviewPageIds = [...new Set(state.creation.pendingReviewPageIds)].slice(-8);
  state.npc.dialogue = `《${page.title}》已经完成并入架了。不是安装标志，是这篇草稿真正等到了它的完成应答。`;
  appendEvent(state, tick, 'aurora_botanical_page_archived', null, {
    pageId: page.pageId,
    noteId: draft.noteId,
    requestId: schedulerEvent.requestId,
    schedulerEventId: schedulerEvent.eventId,
    sourceExperimentId: page.sourceExperimentId,
    playerAssisted: schedulerEvent.playerAssisted,
    pageCreated: true
  }, [schedulerEvent.eventId, draft.sourceEventId]);
  for (const pending of state.ownGoal.drafts.filter(item => item.status === 'unsubmitted')) {
    submitDraftForArchiving(state, tick, pending, 'linlan');
  }
}

function advanceScheduler(state, tick) {
  for (const event of advanceGuestToolScheduler(state.scheduler, tick)) {
    const noteId = event.result?.output?.note?.noteId || state.scheduler.tasks.find(task => task.requestId === event.requestId)?.payload?.note?.noteId;
    const draft = noteId ? findDraft(state, noteId) : null;
    if (draft) {
      draft.status = getGuestToolTask(state.scheduler, draft.requestId)?.status || draft.status;
      draft.playerAssisted = getGuestToolTask(state.scheduler, draft.requestId)?.playerAssisted === true;
    }
    if (event.type === 'task_started') {
      appendEvent(state, tick, 'aurora_archive_task_started', null, {
        requestId: event.requestId,
        noteId,
        resourceId: event.resourceId,
        resourceAcquired: true
      }, [event.eventId]);
    } else if (event.type === 'task_succeeded') {
      archiveCompletedNote(state, tick, event);
    } else if (event.type === 'task_cancelled') {
      state.npc.dialogue = '这次归档已经停下来了。没有生成的页面不必假装存在，草稿还在这里。';
      appendEvent(state, tick, 'aurora_archive_cancel_confirmed', null, {
        requestId: event.requestId,
        noteId,
        confirmation: event.confirmation,
        pageCreated: false
      }, [event.eventId]);
    }
  }
}

function chooseNextActivity(state, completedId) {
  const needs = state.npc.needs;
  const scores = {
    reading: needs.solitude + needs.inspiration * 0.25,
    tending: needs.plantCare * 1.15,
    walking: needs.inspiration * 1.1 + (state.ownGoal.drafts.length < AURORA_MAX_DRAFTS ? 18 : -120),
    tea: needs.rest * 1.1 + needs.companionship * 0.2
  };
  if (scores[completedId] !== undefined) scores[completedId] -= 12;
  const nextId = ACTIVITIES.map(activity => activity.id).sort((left, right) => scores[right] - scores[left] || left.localeCompare(right))[0];
  return {activity: ACTIVITIES.find(activity => activity.id === nextId), scores};
}

function advanceAutonomousActivity(state, tick) {
  const npc = state.npc;
  for (const key of ['rest', 'plantCare', 'inspiration', 'solitude', 'companionship']) {
    const drift = {rest: 0.08, plantCare: 0.05, inspiration: 0.06, solitude: 0.04, companionship: 0.03}[key];
    npc.needs[key] = clampNeed(npc.needs[key] + drift);
  }
  if (['settling', 'awaiting_choice', 'together'].includes(state.invitation.status)) return;
  const activity = ACTIVITIES[npc.activityIndex] || ACTIVITIES[0];
  npc.activityId = activity.id;
  npc.activityLabel = activity.label;
  moveToward(npc, activity);
  npc.activityElapsedTicks += 1;
  if (npc.activityElapsedTicks < activity.durationTicks) return;
  if (activity.id === 'tending') {
    state.ownGoal.careSessions += 1;
    state.ownGoal.progress = Math.min(1, state.ownGoal.progress + 0.02);
    npc.needs.plantCare = clampNeed(npc.needs.plantCare - 55);
  } else if (activity.id === 'walking') {
    npc.needs.inspiration = clampNeed(npc.needs.inspiration - 55);
    if (state.ownGoal.drafts.length < AURORA_MAX_DRAFTS) {
      const sequence = state.ownGoal.nextDraftSequence;
      state.ownGoal.nextDraftSequence += 1;
      const drafted = appendEvent(state, tick, 'linlan_field_note_drafted', null, {
        owner: 'linlan',
        noteId: `linlan-field-note-${draftIdentity(sequence)}`,
        playerAssigned: false,
        boundedDraftCount: state.ownGoal.drafts.length + 1
      });
      const draft = makeDraft(sequence, tick, {
        sourceExperimentId: state.creation.sourceExperimentId,
        sourceEventId: drafted.event_id,
        content: '林澜在窗边走动时补完了这段观察：叶尖朝着晚风，水汽比清晨更浅。她想保留这些不必急着得出结论的细节。'
      });
      state.ownGoal.drafts.push(draft);
      syncDraftCount(state);
      if (state.creation.installed) submitDraftForArchiving(state, tick, draft, 'linlan');
    }
  } else if (activity.id === 'reading') {
    npc.needs.solitude = clampNeed(npc.needs.solitude - 40);
    npc.needs.inspiration = clampNeed(npc.needs.inspiration - 20);
  } else if (activity.id === 'tea') {
    npc.needs.rest = clampNeed(npc.needs.rest - 50);
  }
  const {activity: next, scores} = chooseNextActivity(state, activity.id);
  npc.activityIndex = ACTIVITIES.findIndex(item => item.id === next.id);
  npc.activityElapsedTicks = 0;
  npc.activityId = next.id;
  npc.activityLabel = next.label;
  appendEvent(state, tick, 'linlan_activity_changed', null, {
    from: activity.id,
    to: next.id,
    selectedNeed: next.need,
    needScores: scores,
    autonomous: true
  });
}

export function advanceAuroraState(state, tick) {
  if (!Number.isSafeInteger(tick) || tick < 0) throw new RangeError('Aurora tick must be a non-negative integer');
  advanceScheduler(state, tick);
  advanceAutonomousActivity(state, tick);
  advanceInvitation(state, tick);
}

export function submitAuroraAction(state, tick, action = {}) {
  const type = action.type;
  const operationId = validIdentity(action.operationId) ? action.operationId : null;
  const supported = ['talk', 'accept_invitation', 'decline_invitation', 'choose_shared_activity', 'assist_archiving', 'cancel_archive', 'drink_tea', 'care_plant', 'set_light', 'rest', 'observe_garden', 'enjoy_breeze', 'listen_research'];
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
    state.invitation.status = 'settling';
    state.invitation.responseTick = tick;
    state.invitation.readyTick = tick + AURORA_SHARED_SETTLE_TICKS;
    state.npc.dialogue = '好，我把书签放好，再挪一把椅子。稍等我一下，不必现在就想好要聊什么。';
    causalEventIds = [state.invitation.offeredEventId];
    details = {...details, activityId: state.invitation.id, phase: 'settling', memoryWritten: false};
  } else if (type === 'decline_invitation') {
    if (!ACTIVE_INVITATION_STATUSES.has(state.invitation.status)) return {accepted: false, reason: 'no_open_invitation'};
    state.invitation.status = 'declined';
    state.invitation.responseTick = tick;
    state.npc.quietUntilTick = tick + 80;
    state.npc.dialogue = '好，我正好再读几页。你去看看院子吧，不用迁就我。';
    causalEventIds = [state.invitation.offeredEventId, state.invitation.responseEventId, state.invitation.choiceEventId];
    details = {...details, activityId: state.invitation.id, invitationDeclinedWithoutPenalty: true, memoryWritten: false};
  } else if (type === 'choose_shared_activity') {
    if (state.invitation.status !== 'awaiting_choice') return {accepted: false, reason: 'shared_activity_not_ready'};
    const allowed = state.invitation.kind === 'journal_review' ? ['discuss_page', 'quiet_company'] : ['chat', 'quiet_company'];
    if (!allowed.includes(action.value)) return {accepted: false, reason: 'unknown_shared_choice'};
    state.invitation.status = 'together';
    state.invitation.choice = action.value;
    state.invitation.choiceTick = tick;
    state.invitation.completeTick = tick + AURORA_SHARED_TOGETHER_TICKS;
    state.npc.dialogue = action.value === 'discuss_page'
      ? '我也想听听你看见的细节。不是检查它有没有用，只是聊聊这页为什么值得留下。'
      : action.value === 'chat' ? '那就聊一会儿吧。最近的烦恼也可以先放在一边。' : '嗯，那就不用找话题。我们在这里待一会儿。';
    causalEventIds = [state.invitation.offeredEventId, state.invitation.responseEventId];
    details = {...details, activityId: state.invitation.id, phase: 'together', choice: action.value, memoryWritten: false};
  } else if (type === 'assist_archiving') {
    const hasRequestedDraft = action.value !== null && action.value !== undefined;
    const draft = hasRequestedDraft
      ? findDraft(state, action.value)
      : state.ownGoal.drafts.find(item => ['unsubmitted', 'queued', 'running'].includes(item.status));
    if (!draft) return {accepted: false, reason: hasRequestedDraft ? 'unknown_archive_draft' : 'no_assistable_draft'};
    const assisted = submitDraftForArchiving(state, tick, draft, 'player');
    details = {...details, requestId: assisted.requestId, noteId: draft.noteId, deduplicated: assisted.deduplicated === true,
      newTaskCreated: assisted.accepted && !assisted.deduplicated, taskStatus: assisted.task?.status || draft.status};
    if (!assisted.accepted) {
      appendEvent(state, tick, 'aurora_archive_assistance_rejected', operationId, {...details, reason: assisted.reason});
      return {accepted: false, reason: assisted.reason, requestId: assisted.requestId};
    }
    state.npc.dialogue = '你还是用了这篇草稿原来的请求身份。谢谢，我们一起等它自己的终态，不另造一份任务。';
  } else if (type === 'cancel_archive') {
    const task = getGuestToolTask(state.scheduler, action.value);
    const noteId = task?.payload?.note?.noteId;
    if (!task || task.kind !== 'archive_botanical_note' || !findDraft(state, noteId)) return {accepted: false, reason: 'unknown_archive_request'};
    const cancelled = requestGuestToolCancellation(state.scheduler, tick, action.value);
    if (!cancelled.accepted) return {accepted: false, reason: cancelled.reason};
    const draft = findDraft(state, noteId);
    draft.status = cancelled.task.status;
    state.npc.dialogue = cancelled.task.status === 'cancel_requested'
      ? '好，我已经请它停下。但停止请求还不是停止证据，这张书桌暂时仍被这次执行占用。'
      : '这篇还没开始，已经直接撤下了，不会生成一页假成果。';
    details = {...details, requestId: action.value, noteId, taskStatus: cancelled.task.status,
      cancelRequestedTick: cancelled.task.cancelRequestedTick, cancelAckTick: cancelled.task.cancelAckTick,
      resourceReleased: cancelled.task.status === 'cancelled', deduplicated: cancelled.deduplicated};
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
  if (type === 'accept_invitation' || type === 'decline_invitation') state.invitation.responseEventId = event.event_id;
  if (type === 'choose_shared_activity') state.invitation.choiceEventId = event.event_id;
  return {accepted: true, reason: null, eventId: event.event_id, ...details};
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
  for (const draft of state.ownGoal.drafts) {
    draft.sourceExperimentId = selected.experiment.experimentId;
  }
  const first = findDraft(state, 'linlan-field-note-001');
  if (first) {
    first.title = selected.experiment.parameters.entryTitle;
    first.semanticKey = selected.experiment.parameters.semanticKey;
    first.content = '清晨的溪边，蕨叶背面还留着水汽。林澜记下它舒展的方向，也记下这一次等待没有被误写成第二次到来。';
  }
  state.npc.dialogue = '守候归档器已经接上书桌了。第一篇还只是待执行草稿，我们一起等它自己的完成事件。';
  const event = appendEvent(state, tick, 'watchful_archiver_installed', operationId, {
    creationId: AURORA_CREATION_ID,
    sourceExperimentId: selected.experiment.experimentId,
    pageCreatedImmediately: false,
    stockHoldThreshold: state.creation.stockHoldThreshold,
    realWorldSourceModified: false
  }, [selected.researchEventId]);
  const submissions = state.ownGoal.drafts.map(draft => submitDraftForArchiving(state, tick, draft, 'linlan'));
  const accepted = submissions.find(submission => submission.accepted);
  return {accepted: true, reason: null, eventId: event.event_id, page: null,
    requestId: accepted?.requestId || submissions[0]?.requestId || null,
    submissions: submissions.map(submission => ({requestId: submission.requestId, accepted: submission.accepted,
      deduplicated: submission.deduplicated, reason: submission.reason, status: submission.task?.status || null}))};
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

function restoreDraft(saved) {
  if (!validIdentity(saved?.noteId) || !validIdentity(saved.semanticKey) || typeof saved.title !== 'string' || !saved.title ||
    typeof saved.content !== 'string' || !['unsubmitted', 'queued', 'running', 'cancel_requested', 'cancelled'].includes(saved.status)) {
    throw new TypeError('invalid draft');
  }
  const requestId = saved.requestId === null ? null : saved.requestId;
  if (requestId !== null && (!validIdentity(requestId) || requestId !== `archive-${saved.noteId}`)) throw new TypeError('invalid draft request binding');
  if ((saved.status === 'unsubmitted') !== (requestId === null)) throw new TypeError('draft status and request identity disagree');
  return {
    noteId: saved.noteId,
    title: boundedText(saved.title, 160),
    semanticKey: saved.semanticKey,
    content: boundedText(saved.content),
    sourceExperimentId: validIdentity(saved.sourceExperimentId) ? saved.sourceExperimentId : null,
    sourceEventId: validIdentity(saved.sourceEventId) ? saved.sourceEventId : null,
    draftedTick: safeInteger(saved.draftedTick),
    requestId,
    status: saved.status,
    playerAssisted: saved.playerAssisted === true
  };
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
  for (const key of Object.keys(fresh.npc.needs)) {
    if (Number.isFinite(saved.npc?.needs?.[key])) fresh.npc.needs[key] = clampNeed(saved.npc.needs[key]);
  }
  const hasDraftCollection = Array.isArray(saved.ownGoal?.drafts);
  const restoredDrafts = [];
  if (hasDraftCollection) {
    const draftIdentities = new Set();
    for (const draft of saved.ownGoal.drafts.slice(-AURORA_MAX_DRAFTS)) {
      try {
        if (draftIdentities.has(draft?.noteId)) throw new TypeError('duplicate draft');
        const restored = restoreDraft(draft);
        draftIdentities.add(restored.noteId);
        restoredDrafts.push(restored);
      } catch {
        warnings.push(`discarded_invalid_draft:${boundedText(draft?.noteId || 'unknown', 128)}`);
      }
    }
  }
  fresh.ownGoal = {
    ...fresh.ownGoal,
    progress: Number.isFinite(saved.ownGoal?.progress) ? Math.max(0, Math.min(1, saved.ownGoal.progress)) : fresh.ownGoal.progress,
    drafts: hasDraftCollection ? restoredDrafts : fresh.ownGoal.drafts,
    nextDraftSequence: safeInteger(saved.ownGoal?.nextDraftSequence, fresh.ownGoal.nextDraftSequence),
    careSessions: safeInteger(saved.ownGoal?.careSessions)
  };
  syncDraftCount(fresh);
  for (const key of ['teaCount', 'plantCareCount', 'restCount', 'gardenVisits', 'breezeMoments']) fresh.life[key] = safeInteger(saved.life?.[key]);
  fresh.life.light = ['warm', 'bright', 'dim'].includes(saved.life?.light) ? saved.life.light : 'warm';
  const savedInvitationStatus = saved.invitation?.status;
  const invitationStatus = ['not_offered', 'offered', 'accepted', 'declined', 'settling', 'awaiting_choice', 'together', 'completed'].includes(savedInvitationStatus)
    ? savedInvitationStatus : 'not_offered';
  const migratedStatus = invitationStatus === 'accepted' ? 'completed' : invitationStatus;
  const sourcePageId = validIdentity(saved.invitation?.sourcePageId) ? saved.invitation.sourcePageId : null;
  fresh.invitation = {
    id: validIdentity(saved.invitation?.id) ? saved.invitation.id : migratedStatus === 'not_offered' ? null : `legacy-invitation-${safeInteger(saved.invitation?.offeredTick)}`,
    kind: ['tea', 'journal_review'].includes(saved.invitation?.kind) ? saved.invitation.kind : sourcePageId ? 'journal_review' : migratedStatus === 'not_offered' ? null : 'tea',
    status: migratedStatus,
    offeredTick: optionalTick(saved.invitation?.offeredTick),
    responseTick: optionalTick(saved.invitation?.responseTick),
    readyTick: optionalTick(saved.invitation?.readyTick),
    choiceTick: optionalTick(saved.invitation?.choiceTick),
    completeTick: optionalTick(saved.invitation?.completeTick),
    choice: SHARED_CHOICES.has(saved.invitation?.choice) ? saved.invitation.choice : null,
    sourcePageId,
    sourceTaskId: validIdentity(saved.invitation?.sourceTaskId) ? saved.invitation.sourceTaskId : null,
    offeredEventId: validIdentity(saved.invitation?.offeredEventId) ? saved.invitation.offeredEventId : null,
    responseEventId: validIdentity(saved.invitation?.responseEventId) ? saved.invitation.responseEventId : null,
    choiceEventId: validIdentity(saved.invitation?.choiceEventId) ? saved.invitation.choiceEventId : null,
    memoryId: validIdentity(saved.invitation?.memoryId) ? saved.invitation.memoryId : null,
    nextOfferTick: safeInteger(saved.invitation?.nextOfferTick, 30)
  };
  if (['settling', 'awaiting_choice'].includes(migratedStatus) && fresh.invitation.readyTick === null) {
    fresh.invitation.readyTick = (fresh.invitation.responseTick ?? fresh.invitation.offeredTick ?? 0) + AURORA_SHARED_SETTLE_TICKS;
  }
  if (migratedStatus === 'awaiting_choice') fresh.invitation.readyTick = fresh.invitation.responseTick ?? fresh.invitation.offeredTick ?? 0;
  if (migratedStatus === 'together' && (fresh.invitation.completeTick === null || !fresh.invitation.choice)) {
    fresh.invitation.status = 'awaiting_choice';
    fresh.invitation.completeTick = null;
    warnings.push('restored_shared_activity_to_choice');
  }
  fresh.sharedMemories = (Array.isArray(saved.sharedMemories) ? saved.sharedMemories : []).filter(memory =>
    validIdentity(memory?.id) && Number.isSafeInteger(memory.tick) && memory.tick >= 0 && typeof memory.text === 'string'
  ).slice(-8).map(memory => ({
    id: memory.id,
    tick: memory.tick,
    text: boundedText(memory.text, 500),
    activityId: validIdentity(memory.activityId) ? memory.activityId : null,
    choice: SHARED_CHOICES.has(memory.choice) ? memory.choice : null,
    sourcePageIds: (Array.isArray(memory.sourcePageIds) ? memory.sourcePageIds : []).filter(validIdentity).slice(0, 4),
    sourceEventIds: (Array.isArray(memory.sourceEventIds) ? memory.sourceEventIds : []).filter(validIdentity).slice(0, 8)
  }));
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
    sourceExperimentId: creationValid ? source.experiment.experimentId : null,
    pendingReviewPageIds: []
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
    sourceDraftId: validIdentity(page.sourceDraftId) ? page.sourceDraftId : null,
    sourceRequestId: validIdentity(page.sourceRequestId) ? page.sourceRequestId : null,
    sourceSchedulerEventId: validIdentity(page.sourceSchedulerEventId) ? page.sourceSchedulerEventId : null,
    archivedTick: safeInteger(page.archivedTick)
  })) : [];
  fresh.scheduler = creationValid ? restoreGuestToolSchedulerState(saved.scheduler) : createGuestToolSchedulerState();
  if (!hasDraftCollection && fresh.journalPages.length) fresh.ownGoal.drafts = [];
  fresh.ownGoal.drafts = fresh.ownGoal.drafts.filter(draft => {
    if (!creationValid) return true;
    if (draft.sourceExperimentId !== source.experiment.experimentId && draft.requestId !== null) {
      warnings.push(`discarded_unbound_draft:${draft.noteId}`);
      return false;
    }
    draft.sourceExperimentId = source.experiment.experimentId;
    if (fresh.journalPages.some(page => page.sourceDraftId === draft.noteId || page.semanticKey === draft.semanticKey)) return false;
    return true;
  });
  if (!creationValid) {
    for (const draft of fresh.ownGoal.drafts) {
      draft.sourceExperimentId = null;
      draft.requestId = null;
      draft.status = 'unsubmitted';
      draft.playerAssisted = false;
    }
  } else {
    for (const draft of [...fresh.ownGoal.drafts]) {
      if (!draft.requestId) continue;
      const task = getGuestToolTask(fresh.scheduler, draft.requestId);
      const note = task?.payload?.note;
      const bindingValid = task && note && note.noteId === draft.noteId && note.semanticKey === draft.semanticKey &&
        note.sourceExperimentId === source.experiment.experimentId;
      if (!bindingValid) {
        if (draft.status === 'cancelled' && !task) continue;
        warnings.push(`reset_unbound_draft_task:${draft.noteId}`);
        draft.requestId = null;
        draft.status = 'unsubmitted';
        draft.playerAssisted = false;
        continue;
      }
      if (task.status === 'succeeded') {
        fresh.ownGoal.drafts = fresh.ownGoal.drafts.filter(item => item.noteId !== draft.noteId);
        warnings.push(`discarded_succeeded_draft_without_page:${draft.noteId}`);
        continue;
      }
      draft.status = task.status;
      draft.playerAssisted = task.playerAssisted;
    }
  }
  syncDraftCount(fresh);
  const sequenceCandidates = [fresh.ownGoal.nextDraftSequence, 1];
  for (const identity of [...fresh.ownGoal.drafts.map(draft => draft.noteId), ...fresh.journalPages.map(page => page.sourceDraftId || page.pageId)]) {
    const sequence = Number(/(\d+)$/.exec(identity || '')?.[1]);
    if (Number.isSafeInteger(sequence)) sequenceCandidates.push(sequence + 1);
  }
  fresh.ownGoal.nextDraftSequence = Math.max(...sequenceCandidates);
  fresh.creation.pendingReviewPageIds = creationValid && Array.isArray(saved.creation?.pendingReviewPageIds)
    ? [...new Set(saved.creation.pendingReviewPageIds.filter(pageId => fresh.journalPages.some(page => page.pageId === pageId)))].slice(-8) : [];
  if (fresh.invitation.kind === 'journal_review' && !fresh.journalPages.some(page => page.pageId === fresh.invitation.sourcePageId)) {
    fresh.invitation.status = 'declined';
    fresh.invitation.sourcePageId = null;
    fresh.invitation.sourceTaskId = null;
    warnings.push('reset_unbound_journal_invitation');
  }
  fresh.creation.pendingReviewPageIds = fresh.creation.pendingReviewPageIds.filter(pageId => pageId !== fresh.invitation.sourcePageId);
  fresh.events = (Array.isArray(saved.events) ? saved.events : []).filter(event =>
    validIdentity(event?.event_id) && Number.isSafeInteger(event.tick) && typeof event.type === 'string' && event.evidence_class === 'simulation_model'
  ).slice(-AURORA_MAX_EVENTS).map(copy);
  fresh.nextEventSequence = Math.max(safeInteger(saved.nextEventSequence, 1), fresh.events.length + 1, 1);
  warnings.push(...fresh.scheduler.recoveryWarnings.map(warning => `scheduler:${warning}`));
  fresh.recoveryWarnings = warnings.slice(0, 16);
  return fresh;
}

export function getAuroraActivities() {
  return ACTIVITIES.map(activity => ({...activity}));
}
