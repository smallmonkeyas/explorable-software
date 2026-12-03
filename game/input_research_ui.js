import {normalizeInputResearchParameters, runInputResearchExperiment} from './input_research_model.js';
import {
  appendInputResearchExecution,
  createInputResearchRecord,
  listCompletedWGestures,
  readInputResearchBook,
  saveInputResearchConclusion,
  writeInputResearchRecord
} from './input_research_store.js';

function node(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function button(text, className = '') {
  const element = node('button', className, text);
  element.type = 'button';
  return element;
}

function short(value) {
  const text = String(value || '—');
  return text.length > 28 ? `${text.slice(0, 15)}…${text.slice(-8)}` : text;
}

function fixed(value, digits = 3) {
  return Number.isFinite(value) ? value.toFixed(digits) : '—';
}

export function createInputResearchUi({container, getState, onOpenSource, onNotice = () => {}, storage = globalThis.localStorage}) {
  container.innerHTML = `
    <div class="input-research-heading"><div><span class="eyebrow">YOUR QUESTION · TWO EXECUTABLE WORLDS</span><h3>W 按住时，两个输入世界会发生什么？</h3><p>策略 B 来自静态源码的假设，不是 X11 运行。你可以提出错误假设、改变条件并用实际模型结果反驳它。</p></div><button id="input-research-source">与林博士核对真实源码</button></div>
    <section class="input-research-boundary"><b>G05B2-RQ-X11-W-001</b><span>同一克隆位姿 · 同一输入序列 · 整数虚拟时间 · 不接管 Rover Worker</span><code>x11Executed=false · realCtpInputChainExecuted=false</code></section>
    <section class="input-research-selection">
      <label>刚完成的 W 手势<select id="input-research-gesture"></select></label>
      <button id="input-research-new">从当前 Rover 位姿创建研究记录</button>
      <label>已保存的研究<select id="input-research-records"></select></label>
      <span id="input-research-gesture-detail"></span>
    </section>
    <section class="input-research-hypothesis"><label for="input-research-hypothesis">我的假设（允许被实验推翻）</label><textarea id="input-research-hypothesis" rows="2" maxlength="4000" placeholder="例如：只要策略 B 不保持按下，它就绝不可能移动。"></textarea><small id="input-research-snapshot">尚未创建研究记录</small></section>
    <section class="input-research-partner"><div><span class="eyebrow">RESEARCH PARTNER · EVIDENCE BEFORE ANSWERS</span><h3>与林博士讨论机制，而不是领取标准答案</h3><div id="input-research-dialogue" class="input-research-dialogue" aria-live="polite"><p><b>林博士</b>先写下可被反驳的假设。执行后，我会只引用本次实际轨迹，并把静态源码、模型假设和真实 X11 未知项分开。</p></div></div><button id="input-research-discuss">让林博士针对当前假设与结果提问</button></section>
    <form id="input-research-controls" class="input-research-controls">
      <label>手势持续 <span><input name="holdDurationMs" type="number" min="0" max="29999" step="1" required> ms</span></label>
      <label>模拟时长 <span><input name="durationMs" type="number" min="100" max="30000" step="1" required> ms</span></label>
      <label>固定 tick <span><input name="tickMs" type="number" min="10" max="100" step="1" required> ms</span></label>
      <label>重复间隔 <span><input name="repeatIntervalMs" type="number" min="10" max="1000" step="1" required> ms</span></label>
      <label class="input-research-check"><input name="repeatEnabled" type="checkbox"> 加入重复 down 假设</label>
      <label>消费方式<select name="consumptionMode"><option value="fifo_delay">FIFO · 服务延迟</option><option value="latest_only">仅消费最新</option><option value="immediate">立即消费</option></select></label>
      <label>输入服务 tick<input name="inputServiceTicks" type="number" min="1" max="8" step="1" required></label>
      <label>每 tick 消费<input name="consumePerTick" type="number" min="1" max="16" step="1" required></label>
      <label>队列容量<input name="queueCapacity" type="number" min="2" max="64" step="1" required></label>
      <label>press 后假设运动 <span><input name="pressImpulseMs" type="number" min="0" max="5000" step="1" required> ms</span></label>
      <button id="input-research-run" class="primary" type="submit">实际执行两个隔离世界</button>
    </form>
    <p id="input-research-error" class="input-research-error" role="alert" hidden></p>
    <section id="input-research-empty" class="input-research-empty"><h3>先完成一次 W down/up，再进入这里</h3><p>也可以选择已保存的研究。单纯切换归档或恢复旧结果不会登记成新实验。</p></section>
    <section id="input-research-results" class="input-research-results" hidden>
      <div class="input-research-history"><label>实验历史（选择 ≠ 执行）<select id="input-research-executions"></select></label><button id="input-research-restore">恢复这次条件</button><button id="input-research-rerun">用当前条件再执行</button><span id="input-research-save-state" role="status"></span></div>
      <div id="input-research-comparison" class="input-research-comparison"></div>
      <div class="input-research-worlds"><section><h4>A · KeyDown 保持到原始 KeyUp</h4><div id="input-research-world-a"></div></section><section><h4>B · 瞬时 press/release 假设</h4><div id="input-research-world-b"></div></section></div>
      <section class="input-research-trajectory"><div class="software-section-heading"><h3>真实执行样本：位置与按键状态</h3><small>每条轨迹来自当前模型的逐 tick 数组</small></div><svg id="input-research-plot" viewBox="0 0 680 210" role="img" aria-label="两个世界的 Rover 位置轨迹"></svg><div id="input-research-motion-strip" class="input-research-motion-strip"></div></section>
      <details class="input-research-events"><summary>下钻应用事件与未执行的 XCB 请求</summary><div><section><h4>A 应用事件</h4><ol id="input-research-events-a"></ol></section><section><h4>B 假设应用事件 / XCB 请求</h4><ol id="input-research-events-b"></ol><ul id="input-research-requests-b"></ul></section></div></details>
      <section class="input-research-counterexamples"><h3>反例与未知边界</h3><div id="input-research-findings"></div><ul id="input-research-unknowns"></ul></section>
      <section class="input-research-conclusion"><label for="input-research-conclusion">我的结论（绑定当前选中的实验）</label><textarea id="input-research-conclusion" rows="3" maxlength="4000" placeholder="记录结果支持或反驳了什么，以及仍不能推出什么。"></textarea><button id="input-research-save-conclusion">保存我的结论</button><small>保存结论或完成实验都不会自动认定你已经掌握知识。</small></section>
    </section>`;

  const byId = id => container.querySelector(`#${id}`);
  const form = byId('input-research-controls');
  let record = null;
  let records = [];
  let storageError = null;
  let discussionCount = 0;

  function status(message, error = false) {
    byId('input-research-save-state').textContent = message;
    byId('input-research-save-state').dataset.state = error ? 'error' : 'saved';
    if (error) onNotice(message, 'error');
  }

  function persist(message = '研究记录已保存到本机') {
    try {
      records = writeInputResearchRecord(record, storage);
      storageError = null;
      status(message);
      renderRecordOptions();
      return true;
    } catch (error) {
      storageError = error?.message || String(error);
      status(`未保存：${storageError}。当前内存结果仍可查看；关闭页面前请自行复制重要假设与结论。`, true);
      return false;
    }
  }

  function selectedExperiment() {
    return record?.executions.find(item => item.experimentId === record.selectedExperimentId) || null;
  }

  function parametersFromForm() {
    const data = new FormData(form);
    const parameters = {gestureId: record.sourceGesture.gestureId, repeatEnabled: data.get('repeatEnabled') === 'on'};
    for (const name of ['holdDurationMs', 'durationMs', 'tickMs', 'repeatIntervalMs', 'inputServiceTicks', 'consumePerTick', 'queueCapacity', 'pressImpulseMs']) parameters[name] = Number(data.get(name));
    parameters.consumptionMode = data.get('consumptionMode');
    return normalizeInputResearchParameters(parameters);
  }

  function fillParameters(parameters) {
    for (const [name, value] of Object.entries(parameters)) {
      const control = form.elements.namedItem(name);
      if (!control) continue;
      if (control.type === 'checkbox') control.checked = value === true;
      else control.value = String(value);
    }
  }

  function renderRecordOptions() {
    const select = byId('input-research-records');
    select.replaceChildren();
    select.append(node('option', '', '选择已保存研究…'));
    if (record && !records.some(item => item.contextId === record.contextId)) select.append(node('option', '', '当前研究 · 未保存'));
    for (const item of records) {
      const option = node('option', '', `${short(item.sourceGesture.gestureId)} · ${item.executions.length} 次执行 · ${item.createdAt.slice(0, 10)}`);
      option.value = item.contextId;
      option.selected = item.contextId === record?.contextId;
      select.append(option);
    }
  }

  function renderGestureOptions() {
    const select = byId('input-research-gesture');
    const previous = select.value || record?.sourceGesture.gestureId;
    select.replaceChildren();
    const gestures = listCompletedWGestures(getState());
    if (!gestures.length) select.append(node('option', '', '尚未保留完整 W down/up'));
    for (const gesture of gestures) {
      const option = node('option', '', `${short(gesture.gestureId)} · tick ${gesture.down.createdTick}→${gesture.up.createdTick} · ${gesture.holdDurationMs}ms`);
      option.value = gesture.gestureId;
      option.selected = gesture.gestureId === previous;
      select.append(option);
    }
    byId('input-research-new').disabled = !select.value;
    const gesture = gestures.find(item => item.gestureId === select.value);
    byId('input-research-gesture-detail').textContent = gesture
      ? `实际操作：${short(gesture.down.operationId)} / ${short(gesture.up.operationId)} · 时长来自 Rover tick，不是生产时间测量`
      : '已保存研究不受当前 Rover 历史裁剪影响';
  }

  function renderWorld(world, target) {
    target.replaceChildren();
    if (!world) return;
    const pose = world.finalState.rover;
    const facts = [
      ['终点', `x=${fixed(pose.x)} · y=${fixed(pose.y)} · speed=${fixed(pose.speed, 1)}`],
      ['应用状态', `heldKey=${world.finalState.heldKey} · revision=${world.finalState.applicationRevision}`],
      ['轨迹', `路程=${fixed(world.metrics.pathLength)} · 活动 tick=${world.metrics.activeMotionTicks}`],
      ['队列', `消费=${world.metrics.consumedInputs} · 待处理=${world.metrics.pendingInputs} · 丢弃=${world.metrics.droppedInputs} · 峰值=${world.metrics.maxQueueDepth}`],
      ['按键事件', `press=${world.metrics.pressCount} · release=${world.metrics.releaseCount} · 冗余 release=${world.metrics.redundantReleaseCount}`]
    ];
    const list = node('dl', 'input-research-facts');
    for (const [label, value] of facts) list.append(node('dt', '', label), node('dd', '', value));
    target.append(list);
  }

  function renderPlot(experiment) {
    const svg = byId('input-research-plot');
    svg.replaceChildren();
    const trajectories = ['A', 'B'].map(id => experiment.worlds[id].trajectory);
    const points = trajectories.flat().map(item => item.rover);
    const minX = Math.min(...points.map(item => item.x));
    const maxX = Math.max(...points.map(item => item.x));
    const minY = Math.min(...points.map(item => item.y));
    const maxY = Math.max(...points.map(item => item.y));
    const scale = Math.min(570 / Math.max(0.3, maxX - minX), 145 / Math.max(0.3, maxY - minY));
    const origin = {x: 55, y: 175};
    const project = pose => [origin.x + (pose.x - minX) * scale, origin.y - (pose.y - minY) * scale];
    for (const [id, color] of [['A', '#76e1ae'], ['B', '#e4ae68']]) {
      const path = experiment.worlds[id].trajectory.map((item, index) => {
        const [x, y] = project(item.rover);
        return `${index ? 'L' : 'M'}${fixed(x, 2)},${fixed(y, 2)}`;
      }).join(' ');
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('d', path);
      line.setAttribute('fill', 'none');
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', id === 'A' ? '4' : '3');
      if (id === 'B') line.setAttribute('stroke-dasharray', '8 5');
      line.dataset.world = id;
      svg.append(line);
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', String(55 + (id === 'A' ? 0 : 100)));
      label.setAttribute('y', '25');
      label.setAttribute('fill', color);
      label.textContent = `${id} · ${fixed(experiment.worlds[id].metrics.pathLength)} units`;
      svg.append(label);
    }
    const axis = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    axis.setAttribute('x', '55'); axis.setAttribute('y', '202'); axis.setAttribute('fill', '#88aaa3');
    axis.textContent = `x ${fixed(minX)}…${fixed(maxX)} · y ${fixed(minY)}…${fixed(maxY)} · 非等比例轴，用于观察实际样本`;
    svg.append(axis);
    const strip = byId('input-research-motion-strip');
    strip.replaceChildren();
    for (const [index, a] of experiment.worlds.A.trajectory.entries()) {
      const b = experiment.worlds.B.trajectory[index];
      const sample = node('span', '', `${a.timeMs}\n${a.motionActive ? 'A动' : 'A止'} / ${b.motionActive ? 'B动' : 'B止'}`);
      sample.dataset.diverged = String(a.motionActive !== b.motionActive || Math.hypot(a.rover.x - b.rover.x, a.rover.y - b.rover.y) > 1e-9);
      sample.title = `tick=${a.tick} · A held=${a.heldKey}, B held=${b.heldKey}`;
      strip.append(sample);
    }
  }

  function renderEvents(experiment) {
    const a = byId('input-research-events-a');
    const b = byId('input-research-events-b');
    const requests = byId('input-research-requests-b');
    a.replaceChildren(); b.replaceChildren(); requests.replaceChildren();
    for (const event of experiment.worlds.A.applicationEvents) a.append(node('li', '', `${event.timeMs}ms · ${event.type}${event.redundant ? ' · 冗余' : ''} · ${event.inputId}`));
    for (const event of experiment.worlds.B.applicationEvents) b.append(node('li', '', `${event.timeMs}ms · ${event.type}${event.redundant ? ' · 冗余' : ''} · ${event.inputId} · 假设交付`));
    for (const request of experiment.worlds.B.injectionRequests) requests.append(node('li', '', `${request.timeMs}ms · ${request.type} · 未执行 · focus/grab 未指定`));
  }

  function renderExperiment() {
    const experiment = selectedExperiment();
    byId('input-research-results').hidden = !experiment;
    byId('input-research-empty').hidden = Boolean(experiment);
    if (!experiment) return;
    const select = byId('input-research-executions');
    select.replaceChildren();
    for (const item of [...record.executions].reverse()) {
      const option = node('option', '', `${item.experimentId} · A ${fixed(item.worlds.A.metrics.pathLength)} / B ${fixed(item.worlds.B.metrics.pathLength)}`);
      option.value = item.experimentId;
      option.selected = item.experimentId === experiment.experimentId;
      select.append(option);
    }
    const comparison = byId('input-research-comparison');
    comparison.replaceChildren();
    const metrics = [
      ['最大位置分离', fixed(experiment.comparison.maxPositionSeparation)],
      ['首次轨迹分歧', experiment.comparison.firstTrajectoryDivergenceMs === null ? '无' : `${experiment.comparison.firstTrajectoryDivergenceMs}ms`],
      ['终态位姿', experiment.comparison.finalPoseEqual ? '相同' : '不同'],
      ['活动 tick 差', String(experiment.comparison.activeMotionTickDifference)]
    ];
    for (const [label, value] of metrics) {
      const card = node('article', '', '');
      card.append(node('span', '', label), node('b', '', value));
      comparison.append(card);
    }
    renderWorld(experiment.worlds.A, byId('input-research-world-a'));
    renderWorld(experiment.worlds.B, byId('input-research-world-b'));
    renderPlot(experiment);
    renderEvents(experiment);
    const findings = byId('input-research-findings');
    findings.replaceChildren();
    if (experiment.comparison.universalTerminalDifferenceClaimFalsified) findings.append(node('p', 'input-research-counterexample', '本次实际执行反驳了“两个世界终态永远不同”：在当前条件下终态相同。'));
    if (experiment.parameters.pressImpulseMs > 0 && experiment.worlds.B.metrics.pathLength > 0) findings.append(node('p', 'input-research-counterexample', '显式 pressImpulseMs 应用假设使 B 也发生运动；它不是已证实的 X11 或 Rover 行为。'));
    if (experiment.worlds.A.drops.length || experiment.worlds.B.drops.length) findings.append(node('p', '', `实际记录队列丢弃：A=${experiment.worlds.A.drops.length} · B=${experiment.worlds.B.drops.length}。`));
    if (!findings.children.length) findings.append(node('p', '', '当前条件未触发上述反例；这不证明反例不存在，可以继续改变条件。'));
    const unknowns = byId('input-research-unknowns');
    unknowns.replaceChildren(...experiment.evidencePartition.dynamicValidationRequired.map(item => node('li', '', item)));
    byId('input-research-conclusion').value = record.conclusions[experiment.experimentId] || '';
    container.dataset.experimentId = experiment.experimentId;
    container.dataset.executionClass = experiment.executionClass;
    container.dataset.x11Executed = String(experiment.x11Executed);
  }

  function render() {
    renderGestureOptions();
    renderRecordOptions();
    if (!record) {
      byId('input-research-results').hidden = true;
      byId('input-research-empty').hidden = false;
      return;
    }
    byId('input-research-hypothesis').value = record.hypothesis;
    fillParameters(record.parameters);
    byId('input-research-snapshot').textContent = `克隆位姿：x=${fixed(record.initialState.rover.x)}, y=${fixed(record.initialState.rover.y)}, heading=${fixed(record.initialState.rover.heading)} · 来自创建研究时 tick ${record.initialState.sourceWorldTick}，不是按下时历史位姿`;
    container.dataset.contextId = record.contextId;
    container.dataset.gestureId = record.sourceGesture.gestureId;
    container.dataset.storageState = storageError ? 'unsaved' : 'saved';
    renderExperiment();
  }

  function loadRecord(next) {
    record = structuredClone(next);
    render();
  }

  function createRecord() {
    const gestureId = byId('input-research-gesture').value;
    try {
      loadRecord(createInputResearchRecord(getState(), gestureId));
      persist('已从当前 Rover 位姿创建并保存研究记录');
    } catch (error) {showError(error);}
  }

  function showError(error) {
    const target = byId('input-research-error');
    target.hidden = false;
    target.textContent = error?.message || String(error);
  }

  function run() {
    byId('input-research-error').hidden = true;
    if (!record) {showError(new Error('请先选择实际手势并创建研究记录。'));return null;}
    try {
      const parameters = parametersFromForm();
      record.parameters = parameters;
      record.hypothesis = byId('input-research-hypothesis').value;
      const experiment = runInputResearchExperiment({
        experimentId: `experiment-${crypto.randomUUID()}`,
        initialState: record.initialState,
        parameters
      });
      record = appendInputResearchExecution(record, experiment, record.hypothesis);
      persist('两个世界已实际执行；本次结果已保存');
      render();
      return experiment;
    } catch (error) {showError(error);return null;}
  }

  function discuss() {
    discussionCount += 1;
    const dialogue = byId('input-research-dialogue');
    const hypothesis = byId('input-research-hypothesis').value.trim();
    dialogue.replaceChildren();
    const player = node('p', 'input-research-player-message');
    player.append(node('b', '', '我的当前假设'), document.createTextNode(hypothesis || '我还没有写出明确假设。'));
    dialogue.append(player);
    const partner = node('p', 'input-research-partner-message');
    const experiment = selectedExperiment();
    if (!record) {
      partner.append(node('b', '', '林博士'), document.createTextNode('先选择一个完整的实际 W 手势。我们要保留它来自哪次操作，以及实验克隆位姿并不是历史按下时刻位姿。'));
    } else if (!experiment) {
      partner.append(node('b', '', '林博士'), document.createTextNode('假设已经可以被执行检验了。请先运行两个隔离世界；我不会在结果出现前替你宣布哪条策略在现实 X11 中正确。'));
    } else {
      const a = experiment.worlds.A.metrics;
      const b = experiment.worlds.B.metrics;
      const observation = `本次实际模型样本：A 路程=${fixed(a.pathLength)}、活动 tick=${a.activeMotionTicks}；B 路程=${fixed(b.pathLength)}、活动 tick=${b.activeMotionTicks}；终态位姿${experiment.comparison.finalPoseEqual ? '相同' : '不同'}。`;
      const question = '请指出你的假设中哪一部分被这些样本支持或反驳。若要把结论推广到真实 X Server 与焦点应用，还缺哪一种动态证据？';
      partner.append(node('b', '', '林博士'), document.createTextNode(`${observation}${question}`));
    }
    dialogue.append(partner);
  }

  byId('input-research-new').addEventListener('click', createRecord);
  byId('input-research-gesture').addEventListener('change', renderGestureOptions);
  byId('input-research-records').addEventListener('change', event => {
    const saved = records.find(item => item.contextId === event.target.value);
    if (saved) loadRecord(saved);
  });
  byId('input-research-executions').addEventListener('change', event => {
    record.selectedExperimentId = event.target.value;
    renderExperiment();
    status('已回顾旧结果；没有登记新实验');
  });
  byId('input-research-restore').addEventListener('click', () => {
    const experiment = selectedExperiment();
    if (!experiment) return;
    fillParameters(experiment.parameters);
    record.parameters = {...experiment.parameters};
    status('已恢复这次参数；点击“再执行”才会产生新实验');
  });
  byId('input-research-rerun').addEventListener('click', run);
  byId('input-research-discuss').addEventListener('click', discuss);
  form.addEventListener('submit', event => {event.preventDefault();run();});
  byId('input-research-save-conclusion').addEventListener('click', () => {
    try {
      record = saveInputResearchConclusion(record, byId('input-research-conclusion').value);
      persist('本人结论已保存；个人认知仍保持未由 AI 评估');
      renderExperiment();
    } catch (error) {showError(error);}
  });
  byId('input-research-source').addEventListener('click', () => {
    onOpenSource?.('G05B1-K-X11-INPUT-001');
    onNotice('林博士：先区分静态请求、假设交付与真实 X Server 事件；任何反例都只约束当前模型。', 'research');
  });

  function open(operationId = null) {
    const operation = getState()?.rover?.operations?.find(item => item.operation_id === operationId);
    const gestureId = operation?.gesture_id || operation?.action?.gesture_id || record?.sourceGesture.gestureId;
    const saved = records.find(item => item.sourceGesture.gestureId === gestureId);
    if (saved) loadRecord(saved);
    else if (gestureId) {
      try {loadRecord(createInputResearchRecord(getState(), gestureId));persist('已保存这次实际手势与当前克隆位姿');} catch (error) {showError(error);}
    } else render();
  }

  function refresh() {
    if (record && records.some(item => item.contextId === record.contextId)) renderGestureOptions();
    else render();
  }

  function reload() {
    const book = readInputResearchBook(storage);
    records = book.records;
    if (book.recoveryWarnings.length) onNotice(`研究存档恢复了 ${records.length} 条；${book.recoveryWarnings.join('、')}`, 'error');
    render();
  }

  reload();
  return {
    open,
    refresh,
    reload,
    run,
    getRecord: () => structuredClone(record),
    getDebugState: () => ({contextId: record?.contextId || null, gestureId: record?.sourceGesture.gestureId || null, sourceWorldTick: record?.initialState.sourceWorldTick ?? null, selectedExperimentId: record?.selectedExperimentId || null, executionCount: record?.executions.length || 0, discussionCount, personalCoverage: record?.personalCoverage.state || 'not_assessed_by_player', x11Executed: false, storageError})
  };
}
