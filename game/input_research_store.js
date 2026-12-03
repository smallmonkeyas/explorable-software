import {
  createInputResearchInitialState,
  INPUT_RESEARCH_DEFAULTS,
  normalizeInputResearchParameters,
  INPUT_RESEARCH_QUESTION_ID
} from './input_research_model.js';

export const INPUT_RESEARCH_STORAGE_KEY = 'ctp-world-g05b2-input-research-v1';
const SCHEMA_VERSION = 'ctp_world.g05b2-input-research-book.v1';
const MAX_RECORDS = 8;
const MAX_EXECUTIONS = 8;
const MAX_TEXT = 4000;

function text(value, fallback = '') {
  return typeof value === 'string' ? value.slice(0, MAX_TEXT) : fallback;
}

function identity(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._:-]{3,128}$/.test(value) ? value : null;
}

function copy(value) {
  return structuredClone(value);
}

export function listCompletedWGestures(state) {
  const gestures = new Map();
  for (const operation of state?.rover?.operations || []) {
    if (operation.kind !== 'rover_input' || operation.action?.code !== 'KeyW') continue;
    const gestureId = identity(operation.gesture_id || operation.action.gesture_id);
    if (!gestureId || !Number.isSafeInteger(operation.created_tick)) continue;
    const phase = operation.action.phase;
    if (!['down', 'up'].includes(phase)) continue;
    const current = gestures.get(gestureId) || {gestureId};
    current[phase] = {
      operationId: operation.operation_id,
      createdTick: operation.created_tick,
      acceptedEventId: state.rover.events?.find(event => event.operation_id === operation.operation_id && event.type === 'client_input_accepted')?.event_id || null
    };
    gestures.set(gestureId, current);
  }
  return [...gestures.values()].filter(item => item.down && item.up).map(item => ({
    ...item,
    holdDurationMs: Math.max(0, (item.up.createdTick - item.down.createdTick) * INPUT_RESEARCH_DEFAULTS.tickMs),
    timingBasis: 'rover_model_created_tick_not_wall_clock_or_production_input_timestamp'
  })).sort((a, b) => b.down.createdTick - a.down.createdTick);
}

export function createInputResearchRecord(state, gestureId, identities = {}) {
  const gesture = listCompletedWGestures(state).find(item => item.gestureId === gestureId);
  if (!gesture) throw new RangeError('selected W gesture is incomplete or no longer retained');
  const tickMs = INPUT_RESEARCH_DEFAULTS.tickMs;
  const holdDurationMs = gesture.holdDurationMs;
  const durationMs = Math.max(1000, Math.ceil((holdDurationMs + 1) / tickMs) * tickMs);
  const contextId = identity(identities.contextId) || `input-study-${crypto.randomUUID()}`;
  return {
    schemaVersion: SCHEMA_VERSION,
    contextId,
    researchQuestionId: INPUT_RESEARCH_QUESTION_ID,
    createdAt: typeof identities.now === 'string' ? identities.now : new Date().toISOString(),
    sourceGesture: copy(gesture),
    initialState: createInputResearchInitialState({tick: state.tick, rover: state.rover}),
    initialStateBasis: 'rover_pose_cloned_when_research_record_was_created_not_reconstructed_key_down_pose',
    parameters: normalizeInputResearchParameters({holdDurationMs, durationMs, repeatEnabled: false, gestureId}),
    hypothesis: '',
    conclusions: {},
    executions: [],
    selectedExperimentId: null,
    personalCoverage: {state: 'not_assessed_by_player', assessedBy: null, aiMayNotSet: true}
  };
}

export function appendInputResearchExecution(record, experiment, hypothesis = '') {
  if (experiment?.researchQuestionId !== record.researchQuestionId || !identity(experiment?.experimentId)) throw new TypeError('experiment does not belong to this research question');
  if (experiment.inputSequence?.[0]?.gestureId !== record.sourceGesture.gestureId) throw new RangeError('experiment is not bound to the selected player gesture');
  if (JSON.stringify(experiment.initialState) !== JSON.stringify(record.initialState)) throw new RangeError('experiment is not bound to the cloned initial Rover pose');
  return {
    ...record,
    parameters: copy(experiment.parameters),
    hypothesis: text(hypothesis),
    executions: [...record.executions, copy(experiment)].slice(-MAX_EXECUTIONS),
    selectedExperimentId: experiment.experimentId
  };
}

export function saveInputResearchConclusion(record, conclusion) {
  if (!record.selectedExperimentId) throw new RangeError('run or restore an experiment before writing its conclusion');
  return {
    ...record,
    conclusions: {...record.conclusions, [record.selectedExperimentId]: text(conclusion)}
  };
}

export function readInputResearchBook(storage) {
  const empty = {records: [], recoveryWarnings: []};
  let raw;
  try {raw = storage?.getItem(INPUT_RESEARCH_STORAGE_KEY);} catch {return {...empty, recoveryWarnings: ['storage_unavailable']};}
  if (!raw) return empty;
  try {
    const saved = JSON.parse(raw);
    if (saved?.schemaVersion !== SCHEMA_VERSION || !Array.isArray(saved.records)) throw new TypeError('unsupported research book');
    const records = [];
    const recoveryWarnings = [];
    for (const record of saved.records.slice(0, MAX_RECORDS)) {
      try {
        if (!identity(record.contextId) || record.researchQuestionId !== INPUT_RESEARCH_QUESTION_ID) throw new TypeError('invalid record identity');
        if (typeof record.createdAt !== 'string' || !Number.isFinite(Date.parse(record.createdAt))) throw new TypeError('invalid record creation time');
        const sourceGesture = record.sourceGesture;
        if (!identity(sourceGesture?.gestureId) || !record.initialState?.rover) throw new TypeError('missing source gesture or initial pose');
        const downTick = sourceGesture.down?.createdTick;
        const upTick = sourceGesture.up?.createdTick;
        if (!Number.isSafeInteger(downTick) || !Number.isSafeInteger(upTick) || upTick < downTick) throw new TypeError('invalid source gesture ticks');
        if (sourceGesture.holdDurationMs !== (upTick - downTick) * INPUT_RESEARCH_DEFAULTS.tickMs || sourceGesture.timingBasis !== 'rover_model_created_tick_not_wall_clock_or_production_input_timestamp') throw new TypeError('source gesture timing identity mismatch');
        if (!identity(sourceGesture.down?.operationId) || !identity(sourceGesture.up?.operationId)) throw new TypeError('invalid source operation identity');
        if (record.initialStateBasis !== 'rover_pose_cloned_when_research_record_was_created_not_reconstructed_key_down_pose') throw new TypeError('unknown initial state basis');
        const initialState = createInputResearchInitialState(record.initialState);
        if (initialState.sourceWorldTick !== null && (!Number.isSafeInteger(initialState.sourceWorldTick) || initialState.sourceWorldTick < 0)) throw new TypeError('invalid source world tick');
        const parameters = normalizeInputResearchParameters(record.parameters);
        if (parameters.gestureId !== sourceGesture.gestureId) throw new RangeError('record gesture mismatch');
        const executions = (Array.isArray(record.executions) ? record.executions : []).filter(experiment =>
          experiment?.researchQuestionId === INPUT_RESEARCH_QUESTION_ID && identity(experiment.experimentId) &&
          experiment.inputSequence?.[0]?.gestureId === parameters.gestureId && experiment.result === 'completed' &&
          JSON.stringify(experiment.initialState) === JSON.stringify(initialState)
        ).slice(-MAX_EXECUTIONS).map(copy);
        records.push({
          ...record,
          initialState,
          parameters,
          hypothesis: text(record.hypothesis),
          conclusions: Object.fromEntries(Object.entries(record.conclusions || {}).filter(([id, value]) => identity(id) && typeof value === 'string').map(([id, value]) => [id, text(value)])),
          executions,
          selectedExperimentId: executions.some(item => item.experimentId === record.selectedExperimentId) ? record.selectedExperimentId : executions.at(-1)?.experimentId || null,
          personalCoverage: {state: 'not_assessed_by_player', assessedBy: null, aiMayNotSet: true}
        });
      } catch {recoveryWarnings.push(`discarded_invalid_record:${String(record.contextId || 'unknown').slice(0, 128)}`);}
    }
    return {records, recoveryWarnings};
  } catch {return {...empty, recoveryWarnings: ['discarded_invalid_research_book']};}
}

export function writeInputResearchRecord(record, storage) {
  if (!storage?.setItem) throw new Error('storage_unavailable');
  const book = readInputResearchBook(storage);
  const records = [copy(record), ...book.records.filter(item => item.contextId !== record.contextId)].slice(0, MAX_RECORDS);
  storage.setItem(INPUT_RESEARCH_STORAGE_KEY, JSON.stringify({schemaVersion: SCHEMA_VERSION, records}));
  return records;
}
