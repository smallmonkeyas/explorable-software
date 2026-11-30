const CHANNEL_LABELS = {
  disconnected: '未连接', connecting: '连接中', main_ready: '主通道就绪', ready: '就绪',
  idle: '未创建', waiting_for_main: '等待 Main', creating: '创建中'
};
const EVENT_LABELS = {
  session_requested: '发起远程连接',
  main_channel_connecting: 'MainChannel 建链中',
  main_channel_ready: 'MainChannel 就绪',
  input_channel_creating: '创建 InputChannel',
  display_channel_creating: '创建 DisplayChannel',
  input_channel_ready: 'InputChannel 就绪',
  display_channel_ready: 'DisplayChannel 就绪',
  business_session_ready: '远程会话可用',
  client_input_accepted: '客户端接受操作意图',
  input_message_enqueued: '输入消息进入队列',
  guest_input_consumed: 'Guest 消费输入',
  guest_application_changed: 'Guest 应用状态改变',
  display_frame_produced: '生成显示修订',
  display_frame_delivered: '显示交付到客户端',
  client_view_presented: '客户端呈现新画面',
  business_goal_achieved: '业务目标完成',
  session_disconnected: '会话已断开'
};
const KNOWLEDGE_FOR_CHANNEL = {
  main: 'G04-K-SESSION-001', input: 'G04-K-INPUT-001', display: 'G04-K-DISPLAY-001'
};

function observationView(kind) {
  const title = kind === 'client' ? '客户端 · 已交付画面' : 'Guest · 现场诊断';
  return `<section class="observation-card ${kind}" data-evidence="${kind === 'client' ? 'display_delivery' : 'guest_direct_read'}">
    <div class="observation-heading"><b>${title}</b><span id="${kind}-display-state">${kind === 'client' ? '无信号' : '模型直读'}</span></div>
    <div class="observation-screen" id="${kind}-screen">
      <div class="observation-grid"></div><div class="observation-object"><span class="observation-needle"></span><i></i></div>
      <div class="no-signal" id="${kind}-no-signal">等待显示交付</div>
      <span class="screen-model">SIMULATION MODEL</span>
    </div>
    <div class="observation-reading"><strong id="${kind}-angle">0°</strong><span>修订 <b id="${kind}-revision">0</b></span><span>补光灯 <b id="${kind}-lamp">关</b></span></div>
  </section>`;
}

export function createBusinessUi(callbacks) {
  const panel = document.createElement('aside');
  panel.id = 'business-panel';
  panel.className = 'business-panel';
  panel.innerHTML = `
    <div class="business-heading"><div><span class="eyebrow">YOUR REMOTE RESEARCH STATION</span><h2>云电脑终端</h2></div><span class="model-badge">业务模型</span></div>
    <section class="business-goal" id="business-goal">
      <span class="eyebrow">第一件事 · 远程观测</span><h3>让远端观测设备转到 45°</h3>
      <p>连接研究站，从客户端发出操作，并等到新画面真正交付回来。</p>
      <ol><li id="goal-connect">1. 建立远程会话</li><li id="goal-input">2. 发送 45° 旋转操作</li><li id="goal-display">3. 收到客户端显示反馈</li></ol>
    </section>
    <div class="connection-row"><button class="primary" id="business-connect">连接远端观测站</button><button id="business-disconnect" hidden>断开</button><span id="business-action-status" role="status">可以从这里开始，无需先读技术资料。</span></div>
    <div class="session-strip" aria-label="会话与通道状态">
      <button data-source="G04-K-SESSION-001"><small>Session</small><b id="session-state">未连接</b></button>
      <button data-source="G04-K-SESSION-001"><small>Main</small><b id="main-state">未创建</b></button>
      <button data-source="G04-K-INPUT-001"><small>Input</small><b id="input-state">未创建</b></button>
      <button data-source="G04-K-DISPLAY-001"><small>Display</small><b id="display-state">未创建</b></button>
    </div>
    <p class="session-identity" id="session-identity">尚未分配 Session ID</p>
    <div class="observation-comparison">${observationView('client')}${observationView('guest')}</div>
    <p class="evidence-caption"><b>为什么两边可能不同？</b> 左侧只由显示交付更新；右侧是 Guest 直读诊断。点击按钮不会直接改写左侧画面。</p>
    <section class="business-controls">
      <div class="control-label"><span>观测设备操作</span><small>操作意图 → Input → Guest → Display</small></div>
      <div class="angle-setting"><button id="angle-minus" aria-label="减少15度">−15°</button><label><input id="angle-target" type="range" min="0" max="355" step="15" value="45"><span>目标角度 <b id="angle-target-value">45°</b></span></label><button id="angle-plus" aria-label="增加15度">+15°</button></div>
      <div class="business-buttons"><button id="business-send-angle">发送角度操作</button><button class="primary" id="business-rotate-45">转到 45°</button><button id="business-lamp">打开补光灯</button></div>
      <p class="control-hint" id="business-control-hint">连接就绪后即可操作。等待期间也可打开事件和源码，不会暂停世界。</p>
    </section>
    <section class="operation-section">
      <div class="operation-heading"><div><span class="eyebrow">CAUSAL TRACE</span><h3>这次操作经过了哪里？</h3></div><button id="business-open-source">源码导航</button></div>
      <div class="operation-tabs" id="operation-tabs"><span>连接后，这里会出现可追踪的操作。</span></div>
      <div class="business-timeline" id="business-timeline"><div class="timeline-empty">没有预编排动画。每个节点都来自当前业务模型的实际状态变化。</div></div>
    </section>
    <div class="business-footer"><span>模型延迟不是 CTP 实测时序</span><button id="enter-technical-lab">独立协议实验 ↗</button></div>`;
  document.querySelector('.hud').append(panel);

  const byId = id => panel.querySelector(`#${id}`);
  const angleInput = byId('angle-target');
  let latestState = null;
  let selectedOperationId = null;
  let manuallySelectedOperation = false;
  let lastOperationSignature = '';
  let lastTimelineSignature = '';

  function setConnectionState(state) {
    const business = state.business;
    const session = business.session;
    for (const [key, value] of Object.entries({session: session.state, main: session.main_channel, input: session.input_channel, display: session.display_channel})) {
      const element = byId(`${key}-state`);
      element.textContent = CHANNEL_LABELS[value] || value;
      element.dataset.state = value;
    }
    byId('session-identity').textContent = session.session_id ? `Session ${session.session_id}` : '尚未分配 Session ID';
    const ready = session.state === 'ready';
    byId('business-connect').hidden = session.state !== 'disconnected';
    byId('business-disconnect').hidden = session.state === 'disconnected';
    byId('business-disconnect').textContent = session.state === 'connecting' || session.state === 'main_ready' ? '取消连接' : '断开';
    for (const id of ['business-send-angle', 'business-rotate-45', 'business-lamp']) byId(id).disabled = !ready;
    byId('business-control-hint').textContent = ready ? '发送后观察 Guest 与客户端的先后变化；不必等待也能继续发出下一项操作。' : '连接就绪后即可操作。等待期间也可打开事件和源码，不会暂停世界。';
    byId('goal-connect').classList.toggle('complete', ready || business.goal.achieved);
    byId('goal-connect').textContent = ready || business.goal.achieved ? '✓ 1. 远程会话已就绪' : session.state === 'disconnected' ? '1. 建立远程会话' : '1. 正在建立远程会话…';
    const sentTarget = business.operations.some(operation => operation.kind === 'observation_input' && operation.action?.type === 'rotate_to' && operation.action.value === 45);
    byId('goal-input').classList.toggle('complete', sentTarget);
    byId('goal-input').textContent = sentTarget ? '✓ 2. 已发送 45° 旋转操作' : '2. 发送 45° 旋转操作';
    byId('goal-display').classList.toggle('complete', business.goal.achieved);
    byId('goal-display').textContent = business.goal.achieved ? '✓ 3. 客户端已收到 45° 显示反馈' : '3. 收到客户端显示反馈';
    byId('business-goal').dataset.achieved = String(business.goal.achieved);
  }

  function setObservation(kind, reading, displayState) {
    byId(`${kind}-angle`).textContent = `${reading.angle_deg}°`;
    byId(`${kind}-revision`).textContent = reading.revision;
    byId(`${kind}-lamp`).textContent = reading.lamp_on ? '开' : '关';
    byId(`${kind}-screen`).style.setProperty('--observation-angle', `${reading.angle_deg}deg`);
    byId(`${kind}-screen`).dataset.lamp = String(reading.lamp_on);
    byId(`${kind}-screen`).dataset.signal = displayState;
    byId(`${kind}-display-state`).textContent = kind === 'guest' ? 'Guest 直读 · 非客户端画面' : displayState === 'delivered' ? '显示已交付' : displayState === 'waiting_for_connection' ? '等待连接' : '无信号';
  }

  function selectOperation(operationId, manual = true) {
    selectedOperationId = operationId;
    manuallySelectedOperation = manual;
    lastOperationSignature = '';
    lastTimelineSignature = '';
  }

  function updateOperations(business) {
    const operations = business.operations.slice(-8).reverse();
    if (!selectedOperationId || !business.operations.some(operation => operation.operation_id === selectedOperationId) || (!manuallySelectedOperation && operations[0])) {
      selectedOperationId = business.goal.operation_id || operations[0]?.operation_id || null;
    }
    const operationSignature = `${selectedOperationId}|${operations.map(operation => `${operation.operation_id}:${operation.status}`).join('|')}`;
    if (operationSignature !== lastOperationSignature) {
      lastOperationSignature = operationSignature;
      byId('operation-tabs').replaceChildren();
      if (!operations.length) {
        const empty = document.createElement('span'); empty.textContent = '连接后，这里会出现可追踪的操作。'; byId('operation-tabs').append(empty);
      }
      for (const operation of operations) {
        const button = document.createElement('button');
        button.dataset.operationId = operation.operation_id;
        button.dataset.active = String(operation.operation_id === selectedOperationId);
        button.textContent = `${operation.kind === 'connect' ? '连接' : operation.kind === 'disconnect' ? '断开' : operation.action?.type === 'set_lamp' ? `补光灯 ${operation.action.value ? '开' : '关'}` : `旋转 ${operation.action?.value ?? ''}°`} · ${operation.status}`;
        button.title = operation.operation_id;
        button.onclick = () => selectOperation(operation.operation_id);
        byId('operation-tabs').append(button);
      }
    }
    const selectedOperation = business.operations.find(operation => operation.operation_id === selectedOperationId);
    const events = business.events.filter(event => event.operation_id === selectedOperationId);
    const timelineSignature = `${selectedOperationId}|${selectedOperation?.status}|${events.map(event => `${event.event_id}:${event.tick}`).join('|')}`;
    if (timelineSignature === lastTimelineSignature) return;
    lastTimelineSignature = timelineSignature;
    byId('business-timeline').replaceChildren();
    if (!events.length) {
      const empty = document.createElement('div'); empty.className = 'timeline-empty'; empty.textContent = '选择一项操作后，可查看它实际经历的模型边界。'; byId('business-timeline').append(empty); return;
    }
    const identity = document.createElement('div'); identity.className = 'operation-identity'; identity.textContent = `operation_id: ${selectedOperationId}`; byId('business-timeline').append(identity);
    for (const event of events) {
      const row = document.createElement('article'); row.className = 'timeline-event'; row.dataset.eventId = event.event_id; row.dataset.eventType = event.type;
      const marker = document.createElement('span'); marker.className = 'timeline-marker';
      const content = document.createElement('div');
      const heading = document.createElement('b'); heading.textContent = EVENT_LABELS[event.type] || event.type;
      const summary = document.createElement('p'); summary.textContent = event.summary;
      const route = document.createElement('small'); route.textContent = `tick ${event.tick} · ${event.source || '未知来源'} → ${event.target || '未知目标'}`;
      content.append(heading, summary, route);
      const source = document.createElement('button'); source.textContent = '源码'; source.title = `打开 ${event.knowledge_id}`; source.onclick = () => callbacks.onOpenSource(event.knowledge_id);
      row.append(marker, content, source); byId('business-timeline').append(row);
    }
  }

  function update(state, active = true) {
    latestState = state;
    panel.hidden = !active || state.mode !== 'business';
    if (panel.hidden) return;
    setConnectionState(state);
    setObservation('client', state.business.client, state.business.client.display_state);
    setObservation('guest', state.business.guest, 'direct_read');
    byId('business-lamp').textContent = state.business.client.lamp_on ? '关闭补光灯' : '打开补光灯';
    updateOperations(state.business);
  }

  byId('business-connect').onclick = () => callbacks.onConnect();
  byId('business-disconnect').onclick = () => callbacks.onDisconnect();
  byId('business-send-angle').onclick = () => callbacks.onInput('rotate_to', Number(angleInput.value));
  byId('business-rotate-45').onclick = () => { angleInput.value = '45'; byId('angle-target-value').textContent = '45°'; callbacks.onInput('rotate_to', 45); };
  byId('business-lamp').onclick = () => { if (latestState) callbacks.onInput('set_lamp', !latestState.business.client.lamp_on); };
  byId('angle-minus').onclick = () => { angleInput.value = String(Math.max(0, Number(angleInput.value) - 15)); angleInput.dispatchEvent(new Event('input')); };
  byId('angle-plus').onclick = () => { angleInput.value = String(Math.min(355, Number(angleInput.value) + 15)); angleInput.dispatchEvent(new Event('input')); };
  angleInput.addEventListener('input', () => { byId('angle-target-value').textContent = `${angleInput.value}°`; });
  byId('business-open-source').onclick = () => {
    const operation = latestState?.business.operations.find(item => item.operation_id === selectedOperationId);
    const knowledgeId = operation?.kind === 'connect' || operation?.kind === 'disconnect' ? 'G04-K-SESSION-001' : operation?.action?.type === 'set_lamp' || operation?.kind === 'observation_input' ? 'G04-K-INPUT-001' : 'G04-K-BUSINESS-001';
    callbacks.onOpenSource(knowledgeId);
  };
  byId('enter-technical-lab').onclick = () => callbacks.onShowTechnical();
  panel.querySelectorAll('[data-source]').forEach(button => { button.onclick = () => callbacks.onOpenSource(button.dataset.source); });

  return {
    update,
    show() { if (latestState?.mode === 'business') panel.hidden = false; },
    hide() { panel.hidden = true; },
    onAction(message) {
      byId('business-action-status').textContent = message.accepted ? `已接受：${message.operation_id}` : message.reason || '操作未接受';
      byId('business-action-status').dataset.accepted = String(message.accepted);
      if (message.accepted) selectOperation(message.operation_id, false);
    },
    getSelectedOperation: () => selectedOperationId,
    get element() { return panel; }
  };
}
