import {ROVER_MODEL_POLICY, ROVER_OBSTACLES} from './rover_model.js';

export const INPUT_RESEARCH_QUESTION_ID = 'G05B2-RQ-X11-W-001';
export const INPUT_RESEARCH_KNOWLEDGE_ID = 'G05B1-K-X11-INPUT-001';

export const INPUT_RESEARCH_DEFAULTS = Object.freeze({
  tickMs: ROVER_MODEL_POLICY.tick_ms,
  durationMs: 1000,
  holdDurationMs: 450,
  repeatEnabled: true,
  repeatIntervalMs: 100,
  consumptionMode: 'fifo_delay',
  inputServiceTicks: ROVER_MODEL_POLICY.input_service_ticks,
  consumePerTick: 16,
  queueCapacity: 64,
  pressImpulseMs: 0,
  gestureId: 'research-w-gesture-1'
});

const CONSUMPTION_MODES = new Set(['fifo_delay', 'latest_only', 'immediate']);
const EPSILON = 1e-9;

function integerParameter(parameters, name, minimum, maximum) {
  const value = parameters[name];
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${name} must be an integer in [${minimum}, ${maximum}]`);
  }
  return value;
}

export function normalizeInputResearchParameters(overrides = {}) {
  const parameters = {...INPUT_RESEARCH_DEFAULTS, ...overrides};
  integerParameter(parameters, 'tickMs', 10, 100);
  integerParameter(parameters, 'durationMs', 100, 30000);
  integerParameter(parameters, 'holdDurationMs', 0, 29999);
  integerParameter(parameters, 'repeatIntervalMs', 10, 1000);
  integerParameter(parameters, 'inputServiceTicks', 1, 8);
  integerParameter(parameters, 'consumePerTick', 1, 16);
  integerParameter(parameters, 'queueCapacity', 2, 64);
  integerParameter(parameters, 'pressImpulseMs', 0, 5000);
  if (parameters.durationMs % parameters.tickMs !== 0) throw new RangeError('durationMs must be an integer number of virtual ticks');
  if (parameters.holdDurationMs >= parameters.durationMs) throw new RangeError('holdDurationMs must be shorter than durationMs');
  if (typeof parameters.repeatEnabled !== 'boolean') throw new TypeError('repeatEnabled must be boolean');
  if (!CONSUMPTION_MODES.has(parameters.consumptionMode)) throw new RangeError('unsupported consumptionMode');
  if (typeof parameters.gestureId !== 'string' || !/^[A-Za-z0-9._:-]{3,128}$/.test(parameters.gestureId)) throw new TypeError('gestureId must be a valid model gesture identity');
  return parameters;
}

export function createInputResearchInitialState(roverState = null) {
  const source = roverState?.guest?.rover || roverState?.rover?.guest?.rover || roverState?.rover || {};
  const pose = {
    x: source.x ?? 6,
    y: source.y ?? 23,
    heading: source.heading ?? -0.62,
    speed: 0
  };
  if (!['x', 'y', 'heading'].every(name => Number.isFinite(pose[name]))) throw new TypeError('initial Rover pose must be finite');
  return {
    application: 'misty_valley_rover',
    rover: pose,
    heldKey: false,
    applicationRevision: 0,
    sourceWorldTick: roverState?.tick ?? roverState?.sourceWorldTick ?? roverState?.rover?.tick ?? null,
    isolation: 'same_cloned_pose_with_released_w_and_no_live_queue_or_display_ownership'
  };
}

export function buildInputResearchSequence(overrides = {}) {
  const parameters = normalizeInputResearchParameters(overrides);
  const events = [];
  let sequence = 1;
  const push = (scheduledTimeMs, phase, repeat) => {
    events.push({
      inputId: `research-input-${sequence}`,
      sequence,
      gestureId: parameters.gestureId,
      code: 'KeyW',
      phase,
      repeat,
      scheduledTimeMs
    });
    sequence += 1;
  };
  push(0, 'down', false);
  if (parameters.repeatEnabled && parameters.holdDurationMs > 0) {
    for (let timeMs = parameters.repeatIntervalMs; timeMs < parameters.holdDurationMs; timeMs += parameters.repeatIntervalMs) {
      push(timeMs, 'down', true);
    }
  }
  push(parameters.holdDurationMs, 'up', false);
  return events;
}

function collisionAt(x, y) {
  if (x < 1 || x > 43 || y < 1 || y > 29) return true;
  return ROVER_OBSTACLES.some(obstacle => Math.hypot(x - obstacle.x, y - obstacle.y) < obstacle.radius + 0.55);
}

function createWorld(id, label, initialState) {
  return {
    id,
    label,
    rover: {...initialState.rover},
    heldKey: initialState.heldKey,
    applicationRevision: initialState.applicationRevision,
    impulseUntilMs: 0,
    queue: [],
    nextInputIndex: 0,
    consumedInputs: 0,
    droppedInputs: 0,
    maxQueueDepth: 0,
    pressCount: 0,
    releaseCount: 0,
    redundantReleaseCount: 0,
    repeatInputsConsumed: 0,
    activeMotionTicks: 0,
    pathLength: 0,
    applicationEvents: [],
    strategyEvents: [],
    injectionRequests: [],
    drops: [],
    trajectory: []
  };
}

function applicationEvent(world, type, input, parameters) {
  const redundant = type === 'release' && !world.heldKey;
  if (type === 'press') {
    world.heldKey = true;
    world.pressCount += 1;
    if (parameters.pressImpulseMs > 0) {
      world.impulseUntilMs = Math.max(world.impulseUntilMs, input.consumedTimeMs + parameters.pressImpulseMs);
    }
  } else {
    world.heldKey = false;
    world.releaseCount += 1;
    if (redundant) world.redundantReleaseCount += 1;
  }
  world.applicationRevision += 1;
  world.applicationEvents.push({
    timeMs: input.consumedTimeMs,
    tick: input.consumedTick,
    inputId: input.inputId,
    type,
    redundant,
    evidenceClass: 'hypothetical_application_delivery_not_observed_x11_event'
  });
}

function injectionRequest(world, type, input) {
  world.injectionRequests.push({
    timeMs: input.consumedTimeMs,
    tick: input.consumedTick,
    inputId: input.inputId,
    type,
    requestClass: 'statically_derived_hypothetical_xcb_request_not_executed',
    target: 'focus_and_grab_unspecified'
  });
}

function consume(world, input, parameters) {
  world.consumedInputs += 1;
  if (input.repeat) world.repeatInputsConsumed += 1;
  if (world.id === 'hold_until_key_up') {
    if (input.phase === 'down') {
      if (input.repeat && world.heldKey) {
        world.strategyEvents.push({timeMs: input.consumedTimeMs, inputId: input.inputId, type: 'repeat_while_held_no_new_press'});
        return;
      }
      applicationEvent(world, 'press', input, parameters);
      world.strategyEvents.push({timeMs: input.consumedTimeMs, inputId: input.inputId, type: 'press_and_remain_held'});
    } else {
      applicationEvent(world, 'release', input, parameters);
      world.strategyEvents.push({timeMs: input.consumedTimeMs, inputId: input.inputId, type: 'release_on_original_key_up'});
    }
    return;
  }
  if (input.phase === 'down') {
    injectionRequest(world, 'XCB_KEY_PRESS', input);
    applicationEvent(world, 'press', input, parameters);
    injectionRequest(world, 'XCB_KEY_RELEASE', input);
    applicationEvent(world, 'release', input, parameters);
    world.strategyEvents.push({timeMs: input.consumedTimeMs, inputId: input.inputId, type: 'immediate_press_release_hypothesis'});
  } else {
    injectionRequest(world, 'XCB_KEY_RELEASE', input);
    applicationEvent(world, 'release', input, parameters);
    world.strategyEvents.push({timeMs: input.consumedTimeMs, inputId: input.inputId, type: 'original_key_up_requests_another_release'});
  }
}

function enqueueArrivals(world, sequence, tick, timeMs, parameters) {
  while (world.nextInputIndex < sequence.length && sequence[world.nextInputIndex].scheduledTimeMs <= timeMs) {
    const input = sequence[world.nextInputIndex];
    world.nextInputIndex += 1;
    if (world.queue.length >= parameters.queueCapacity) {
      world.droppedInputs += 1;
      world.drops.push({inputId: input.inputId, timeMs, reason: 'queue_capacity'});
      continue;
    }
    const delay = parameters.consumptionMode === 'immediate' ? 0 : parameters.inputServiceTicks - 1;
    world.queue.push({...input, arrivalTick: tick, enqueuedTimeMs: timeMs, readyTick: tick + delay});
    world.maxQueueDepth = Math.max(world.maxQueueDepth, world.queue.length);
  }
}

function consumeDue(world, tick, timeMs, parameters) {
  const due = world.queue.filter(input => input.readyTick <= tick);
  world.queue = world.queue.filter(input => input.readyTick > tick);
  let selected = due;
  if (parameters.consumptionMode === 'latest_only' && due.length > parameters.consumePerTick) {
    selected = due.slice(-parameters.consumePerTick);
    for (const input of due.slice(0, -parameters.consumePerTick)) {
      world.droppedInputs += 1;
      world.drops.push({inputId: input.inputId, timeMs, reason: 'latest_only_coalesced'});
    }
  } else if (due.length > parameters.consumePerTick) {
    selected = due.slice(0, parameters.consumePerTick);
    world.queue.unshift(...due.slice(parameters.consumePerTick));
  }
  for (const input of selected) consume(world, {...input, consumedTick: tick, consumedTimeMs: timeMs}, parameters);
}

function advanceApplication(world, timeMs, parameters) {
  const old = {...world.rover};
  const active = world.heldKey || timeMs < world.impulseUntilMs;
  const desiredSpeed = active ? ROVER_MODEL_POLICY.forward_units_per_second : 0;
  const dt = parameters.tickMs / 1000;
  world.rover.speed = desiredSpeed;
  let blocked = false;
  if (desiredSpeed !== 0) {
    const dx = Math.cos(world.rover.heading) * desiredSpeed * dt;
    const dy = Math.sin(world.rover.heading) * desiredSpeed * dt;
    const targetX = world.rover.x + dx;
    const targetY = world.rover.y + dy;
    if (!collisionAt(targetX, targetY)) {
      world.rover.x = targetX;
      world.rover.y = targetY;
    } else if (!collisionAt(targetX, world.rover.y)) {
      world.rover.x = targetX;
      blocked = true;
    } else if (!collisionAt(world.rover.x, targetY)) {
      world.rover.y = targetY;
      blocked = true;
    } else {
      world.rover.speed = 0;
      blocked = true;
    }
  }
  if (active) world.activeMotionTicks += 1;
  world.pathLength += Math.hypot(world.rover.x - old.x, world.rover.y - old.y);
  return {active, blocked};
}

function runWorld(id, label, initialState, sequence, parameters) {
  const world = createWorld(id, label, initialState);
  const totalTicks = parameters.durationMs / parameters.tickMs;
  for (let tick = 0; tick < totalTicks; tick += 1) {
    const timeMs = tick * parameters.tickMs;
    enqueueArrivals(world, sequence, tick, timeMs, parameters);
    consumeDue(world, tick, timeMs, parameters);
    const motion = advanceApplication(world, timeMs, parameters);
    world.trajectory.push({
      timeMs: timeMs + parameters.tickMs,
      tick: tick + 1,
      rover: {...world.rover},
      heldKey: world.heldKey,
      motionActive: motion.active,
      blocked: motion.blocked,
      queueDepth: world.queue.length,
      consumedInputs: world.consumedInputs,
      applicationRevision: world.applicationRevision
    });
  }
  return world;
}

function publicWorld(world) {
  return {
    id: world.id,
    label: world.label,
    finalState: {
      rover: {...world.rover},
      heldKey: world.heldKey,
      applicationRevision: world.applicationRevision,
      impulseUntilMs: world.impulseUntilMs
    },
    metrics: {
      consumedInputs: world.consumedInputs,
      droppedInputs: world.droppedInputs,
      pendingInputs: world.queue.length,
      maxQueueDepth: world.maxQueueDepth,
      pressCount: world.pressCount,
      releaseCount: world.releaseCount,
      redundantReleaseCount: world.redundantReleaseCount,
      repeatInputsConsumed: world.repeatInputsConsumed,
      activeMotionTicks: world.activeMotionTicks,
      pathLength: world.pathLength
    },
    pendingInputIds: world.queue.map(input => input.inputId),
    drops: world.drops,
    applicationEvents: world.applicationEvents,
    strategyEvents: world.strategyEvents,
    injectionRequests: world.injectionRequests,
    trajectory: world.trajectory
  };
}

function samePose(left, right) {
  return ['x', 'y', 'heading', 'speed'].every(name => Math.abs(left[name] - right[name]) <= EPSILON);
}

function compareWorlds(left, right) {
  let maxPositionSeparation = 0;
  let firstTrajectoryDivergenceMs = null;
  for (let index = 0; index < left.trajectory.length; index += 1) {
    const a = left.trajectory[index];
    const b = right.trajectory[index];
    const separation = Math.hypot(a.rover.x - b.rover.x, a.rover.y - b.rover.y);
    maxPositionSeparation = Math.max(maxPositionSeparation, separation);
    const diverged = separation > EPSILON || a.rover.speed !== b.rover.speed || a.heldKey !== b.heldKey || a.queueDepth !== b.queueDepth;
    if (diverged && firstTrajectoryDivergenceMs === null) firstTrajectoryDivergenceMs = a.timeMs;
  }
  return {
    comparisonClass: 'computed_from_actually_executed_model_samples',
    finalPoseEqual: samePose(left.finalState.rover, right.finalState.rover),
    finalPositionSeparation: Math.hypot(left.finalState.rover.x - right.finalState.rover.x, left.finalState.rover.y - right.finalState.rover.y),
    maxPositionSeparation,
    firstTrajectoryDivergenceMs,
    pathLengthDifference: left.metrics.pathLength - right.metrics.pathLength,
    activeMotionTickDifference: left.metrics.activeMotionTicks - right.metrics.activeMotionTicks,
    universalTerminalDifferenceClaimFalsified: samePose(left.finalState.rover, right.finalState.rover)
  };
}

export function runInputResearchExperiment(options = {}) {
  const parameters = normalizeInputResearchParameters(options.parameters);
  const initialState = createInputResearchInitialState(options.initialState);
  const sequence = buildInputResearchSequence(parameters);
  const initialJson = JSON.stringify(initialState);
  const left = publicWorld(runWorld('hold_until_key_up', '策略 A · KeyDown 保持到原始 KeyUp', initialState, sequence, parameters));
  const right = publicWorld(runWorld('immediate_press_release', '策略 B · 普通键瞬时 press/release 假设', initialState, sequence, parameters));
  if (JSON.stringify(initialState) !== initialJson) throw new Error('model mutated its initial state');
  return {
    schemaVersion: 'ctp_world.g05b2-input-research-experiment.v1',
    researchQuestionId: INPUT_RESEARCH_QUESTION_ID,
    knowledgeId: INPUT_RESEARCH_KNOWLEDGE_ID,
    experimentId: options.experimentId || 'input-research-unnumbered',
    result: 'completed',
    executionClass: 'executable_hypothesis_model',
    productionExecution: false,
    x11Executed: false,
    realCtpInputChainExecuted: false,
    parameters,
    initialState,
    inputSequence: sequence,
    virtualTimeContract: {
      unit: 'integer_milliseconds',
      tickMs: parameters.tickMs,
      phasesPerTick: ['enqueue_due_client_inputs', 'consume_ready_inputs_in_sequence_order', 'advance_application_one_fixed_tick', 'record_trajectory_sample'],
      arrivalRule: 'an input scheduled between ticks arrives at the first tick at or after its scheduled time',
      serviceDelayRule: 'fifo_delay/latest_only use max(0,inputServiceTicks-1) additional ticks because arrivals join the current service visit; immediate ignores inputServiceTicks',
      movementRule: 'the post-consumption key state drives one fixed Rover-style movement interval; pressImpulseMs is an explicit hypothetical application response and release does not cancel it',
      wallClockUsed: false
    },
    sharedApplicationRules: {
      forwardUnitsPerSecond: ROVER_MODEL_POLICY.forward_units_per_second,
      obstacleSet: 'ROVER_OBSTACLES',
      boundary: 'existing_rover_valley',
      normalRoverBusinessCodeModified: false
    },
    evidencePartition: {
      staticSourceFacts: [
        'Registered static source inspection reports ordinary W is not in HOLD_KEYS.',
        'Registered static source inspection reports KeyDown press+release+flush and original KeyUp release+flush for ordinary W.'
      ],
      executableHypotheses: [
        'Strategy B assumes every modeled request reaches one focused held-state application in request order.',
        'Both worlds use the same cloned initial pose, input sequence, queue policy, fixed virtual ticks and movement rules.'
      ],
      dynamicValidationRequired: [
        'Actual X Server merging/filtering, keyboard grabs, focus and application event delivery.',
        'Actual client repeat stream, deployed component versions, Guest queue timing and business outcome.'
      ],
      designMotive: 'not_evidenced_by_this_model'
    },
    worlds: {A: left, B: right},
    comparison: compareWorlds(left, right),
    personalCoverage: {state: 'not_assessed_by_player', assessedBy: null, aiMayNotSet: true}
  };
}
