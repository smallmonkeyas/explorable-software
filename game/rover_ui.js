import {ROVER_LIMITS, ROVER_SITES} from './rover_model.js';

const SITE_LIST = Array.isArray(ROVER_SITES) ? ROVER_SITES : Object.values(ROVER_SITES);
const KEY_LABELS = {KeyW: 'W 前进', KeyS: 'S 后退', KeyA: 'A 左转', KeyD: 'D 右转', Space: 'Space 调查'};
const EVENT_LABELS = {
  session_requested: '发起连接', main_channel_connecting: 'Main 建链', main_channel_ready: 'Main 就绪',
  input_channel_creating: '创建 Input', display_channel_creating: '创建 Display', input_channel_ready: 'Input 就绪',
  display_channel_ready: 'Display 就绪', rover_session_ready: '会话就绪', client_input_accepted: '接受按键意图',
  input_message_enqueued: '输入消息排队', guest_input_consumed: 'Guest 消费输入', guest_application_changed: 'Guest 应用变化',
  display_frame_produced: 'Guest 生成图像', display_frame_backpressure: '显示生产受背压', display_frame_delivered: 'Frame 已交付',
  client_view_presented: 'Client 上屏', rover_finding_discovered: 'Guest 形成发现', rover_finding_presented: '发现已回到工作室',
  business_goal_achieved: '首个勘察成果完成', session_disconnected: '会话断开', operation_terminated: '未完成操作已终止'
};
function siteName(id) {return SITE_LIST.find(site => site.id === id)?.label || '继续观察谷地';}
function operationName(operation) {
  if (operation.kind === 'connect') return '连接云电脑';
  if (operation.kind === 'disconnect') return '断开连接';
  const action = operation.action || {};
  const code = action.code || action.value?.code;
  const phase = action.phase || action.value?.phase;
  return `${KEY_LABELS[code] || code || '操作'} · ${phase === 'up' ? '释放' : '按下'}`;
}

export function createRoverUi(callbacks) {
  const panel = document.createElement('aside');
  panel.id = 'rover-panel'; panel.className = 'rover-panel'; panel.dataset.driving = 'false'; panel.dataset.traceMode = 'live';
  panel.innerHTML = `
    <header class="rover-heading"><div><span class="eyebrow">YOUR FIELD STATION · G0.5b.2</span><h2>雾溪谷远程勘察</h2><p>从自己的工作室，去看看谷地里尚未记录的地方。</p></div><span class="model-badge">模型世界</span></header>
    <div class="rover-layout">
      <section class="rover-screen-column">
        <div class="rover-screen-shell">
          <canvas id="rover-display" width="640" height="360" tabindex="0" aria-label="客户端已交付的雾溪谷画面"></canvas>
          <div class="rover-no-signal" id="rover-no-signal"><span>REMOTE DISPLAY · NO SIGNAL</span><b>谷地还在等待你的到来</b><p>启动后，这里只显示 Guest 生成并交付的图像。</p><button class="primary" id="rover-connect">启动云电脑并上车</button></div>
          <div class="rover-connecting" id="rover-connecting" hidden><i></i><span>正在建立会话与显示通道…</span></div>
          <div class="rover-screen-status"><span id="rover-signal">无信号</span><code id="rover-frame-id">frame: —</code></div>
          <div class="rover-drive-prompt" id="rover-drive-prompt" hidden><kbd>W</kbd> 按住前进，松开停止；不用填写任何协议参数。</div>
          <button class="rover-enter-operation primary" id="rover-enter-operation" hidden><span>潜入这次 W 的软件空间</span><small>跟随你刚刚产生的真实模型消息 ↗</small></button>
        </div>
        <div class="rover-controls" aria-label="探索车操作">
          <button data-drive-key="KeyW">按住 W<br><small>前进</small></button><button data-drive-key="KeyA">A<br><small>左转</small></button><button data-drive-key="KeyD">D<br><small>右转</small></button><button data-drive-key="KeyS">S<br><small>后退</small></button><button class="scan-button" data-drive-key="Space">按住 Space<br><small>调查近处地点</small></button>
        </div>
        <div class="rover-action-row"><button id="rover-leave" disabled>离开终端 <kbd>Esc</kbd></button><button id="rover-disconnect" class="danger" hidden>断开</button><button id="rover-atlas" title="只读查看版本化 CTP 工程疆域；不会暂停世界">CTP 疆域</button><button id="rover-companion">和林博士聊聊</button><button id="rover-legacy" title="打开 G0.4 历史回归界面">历史：远程观测</button></div>
        <p class="rover-status" id="rover-action-status" role="status">你可以直接开始，不必先读研发文档。</p>
      </section>
      <section class="rover-field-notes">
        <div class="field-note-heading"><span class="eyebrow">FIELD NOTES</span><h3>今天想去哪里？</h3><p>没有指定路线，也不必一次完成。</p></div>
        ${SITE_LIST.map(site => `<article class="field-site" id="field-${site.id}" data-site="${site.id}"><div><span class="site-marker"></span><b>${site.label}</b></div><p>${site.id === 'moss_hollow' ? '河湾旁的微光苔群，适合记录一份光谱。' : '高处立着一块旧碑，也许留着早期勘察路线。'}</p><small>${site.sample_label || '可调查地点'}</small><strong>尚未记录</strong></article>`).join('')}
        <article class="field-discovery" id="field-route"><b>旧勘察路线</b><p>收集两处的记录，或许能拼出它。</p><strong>线索不完整</strong></article>
        <div class="field-delivered"><span>工作室样本架</span><b id="rover-sample-count">0 件已呈现并入架</b></div>
        <button id="rover-journal" class="journal-button">野外笔记：等待第一次发现</button>
      </section>
    </div>
    <details class="rover-trace" id="rover-trace"><summary><span>运行透视 · 追踪一次实际操作</span><small>观察不会暂停业务</small></summary>
      <div class="rover-trace-actions"><button id="rover-open-source">相关源码与证据</button><button id="rover-follow-live">跟随实时</button><button id="enter-software-world" class="primary">进入这次 W 的软件内部</button><button id="enter-protocol-lab">独立协议实验室</button></div>
      <p class="trace-boundary">当前链条是 simulation_model；真实 C++ 协议实验仍在隔离空间，二者不会互相冒充。</p>
      <div class="rover-operation-tabs" id="rover-operation-tabs"><span>连接后可选择实际操作。</span></div>
      <div class="rover-timeline" id="rover-timeline"><p>每次按键、Guest 变化和 Frame 交付都在这里留下记录。</p></div>
    </details>
    <footer class="rover-footer"><span id="rover-session-id">Session: —</span><span>模型延迟 ≠ CTP 实测 · 模型图像 ≠ H.264</span></footer>`;
  document.querySelector('.hud').append(panel);
  const byId = id => panel.querySelector(`#${id}`);
  const canvas = byId('rover-display');
  const context = canvas.getContext('2d');
  context.fillStyle = '#050d11'; context.fillRect(0, 0, canvas.width, canvas.height);
  let latestState = null;
  let latestDrawnFrame = null;
  let latestPresentedFrame = null;
  let driving = false;
  let driveRequested = false;
  let selectedOperationId = null;
  let traceSignature = '';
  let softwareExploration = false;
  let atlasObservation = false;
  const desiredKeys = new Set();
  const gestures = new Map();
  const pendingInputs = new Map();
  const presentedFindings = new Set();

  function setDriving(value) {
    driving = Boolean(value && latestState?.rover.session.state === 'ready');
    panel.dataset.driving = String(driving);
    byId('rover-leave').disabled = !driving;
    byId('rover-drive-prompt').hidden = !driving;
    canvas.classList.toggle('driving', driving);
    if (driving) canvas.focus({preventScroll: true});
    else if (document.activeElement === canvas) canvas.blur();
  }
  function postInput(code, phase, gesture, reason) {
    const action = {code, phase, gesture_id: gesture.id, reason, source: 'studio.cloud_terminal'};
    const operationId = callbacks.onInput(action);
    if (typeof operationId === 'string' && operationId) {
      pendingInputs.set(operationId, {code, phase, gestureId: gesture.id});
      if (phase === 'down') gesture.downOperationId = operationId;
      else gesture.upOperationId = operationId;
    }
    panel.dataset[code.toLowerCase()] = String(phase === 'down');
  }
  function sendKey(code, phase, reason = null) {
    if (!latestState || latestState.rover.session.state !== 'ready') return;
    if (phase === 'down') {
      if (desiredKeys.has(code) || gestures.has(code)) return;
      const gesture = {id: `gesture-${crypto.randomUUID()}`, downOperationId: null, upOperationId: null, upSent: false, upInFlight: false, retryableRelease: false};
      gestures.set(code, gesture); desiredKeys.add(code);
      postInput(code, 'down', gesture, reason);
      return;
    }
    desiredKeys.delete(code);
    const gesture = gestures.get(code);
    if (!gesture || gesture.upSent) return;
    gesture.upSent = true; gesture.upInFlight = true;
    postInput(code, 'up', gesture, reason);
  }
  function retryReleasedInputs(rover) {
    if (rover.session.state !== 'ready') return;
    const queueCapacity = rover.model_policy?.input_queue_capacity || ROVER_LIMITS.input_queue;
    const operationCapacity = rover.model_policy?.operation_capacity || ROVER_LIMITS.operations;
    for (const [code, gesture] of gestures) {
      if (!gesture.retryableRelease || gesture.upInFlight) continue;
      if (rover.queues.input.length >= queueCapacity || rover.operations.length >= operationCapacity) continue;
      if (rover.input_gestures?.[code] !== gesture.id) continue;
      gesture.retryableRelease = false; gesture.upInFlight = true;
      postInput(code, 'up', gesture, 'retry_release');
    }
  }
  function releaseAll(reason = 'client_focus_lost') {
    for (const code of [...new Set([...desiredKeys, ...gestures.keys()])]) sendKey(code, 'up', reason);
    desiredKeys.clear();
  }
  function leave(reason = 'leave_terminal') {
    releaseAll(reason);
    setDriving(false);
    driveRequested = false;
    canvas.blur();
  }
  function onKeyDown(event) {
    if (!driving) return;
    if (event.code === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation(); leave('leave_terminal'); return;
    }
    if (!(event.code in KEY_LABELS)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.repeat) sendKey(event.code, 'down');
  }
  function onKeyUp(event) {
    if (!driving || !(event.code in KEY_LABELS)) return;
    event.preventDefault(); event.stopImmediatePropagation(); sendKey(event.code, 'up');
  }
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('keyup', onKeyUp, true);
  addEventListener('blur', () => {if (driving) releaseAll('window_blur');});
  document.addEventListener('visibilitychange', () => {if (document.hidden && driving) releaseAll('document_hidden'); syncPresentation();});
  for (const button of panel.querySelectorAll('[data-drive-key]')) {
    const code = button.dataset.driveKey;
    button.addEventListener('pointerdown', event => {event.preventDefault(); button.setPointerCapture(event.pointerId); if (!driving) setDriving(true); sendKey(code, 'down', 'pointer');});
    const release = event => {event.preventDefault(); sendKey(code, 'up', 'pointer_release');};
    button.addEventListener('pointerup', release); button.addEventListener('pointercancel', release); button.addEventListener('lostpointercapture', release);
  }

  function syncPresentation() {
    if (!latestDrawnFrame || latestPresentedFrame?.frame_id === latestDrawnFrame.frame_id) return false;
    if (softwareExploration || atlasObservation || panel.hidden || document.hidden || document.visibilityState === 'hidden' || !canvas.isConnected) return false;
    if (typeof callbacks.onFramePresented !== 'function') return false;
    const rect = canvas.getBoundingClientRect();
    const style = getComputedStyle(canvas);
    const inViewport = rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.right > 0 && rect.top < innerHeight && rect.left < innerWidth;
    if (!inViewport || style.display === 'none' || style.visibility === 'hidden') return false;
    latestPresentedFrame = {...latestDrawnFrame};
    callbacks.onFramePresented({...latestPresentedFrame});
    return true;
  }
  function presentFrame(frame) {
    if (!frame?.bitmap || !frame.frame_id) return false;
    try {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(frame.bitmap, 0, 0, canvas.width, canvas.height);
    } finally {
      frame.bitmap.close();
    }
    latestDrawnFrame = {...frame, bitmap: null};
    panel.dataset.clientFrameId = frame.frame_id;
    byId('rover-frame-id').textContent = `${frame.frame_id} · tick ${frame.created_tick}`;
    byId('rover-signal').textContent = `已交付图像 · revision ${frame.revision}`;
    byId('rover-no-signal').hidden = true;
    if (driveRequested && latestState?.rover.session.state === 'ready') {driveRequested = false; setDriving(true);}
    syncPresentation();
    return true;
  }
  if (typeof IntersectionObserver === 'function') {
    const observer = new IntersectionObserver(syncPresentation); observer.observe(canvas);
  }
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(syncPresentation); observer.observe(canvas);
  }
  addEventListener('resize', syncPresentation);
  addEventListener('scroll', syncPresentation, true);

  function updateFindings(rover) {
    const findings = Array.isArray(rover.client.presented_findings) ? rover.client.presented_findings : [];
    for (const site of SITE_LIST) {
      const found = findings.includes(site.id);
      const card = byId(`field-${site.id}`); card.dataset.found = String(found);
      card.querySelector('strong').textContent = found ? '✓ 已呈现并入架' : '尚未记录';
      if (found && !presentedFindings.has(site.id)) {
        presentedFindings.add(site.id);
        callbacks.onNotice(`新成果已呈现并入架：${site.sample_label || site.label}。野外笔记与地图已更新。`, 'discovery');
      }
    }
    const complete = SITE_LIST.every(site => findings.includes(site.id));
    byId('field-route').dataset.found = String(complete);
    byId('field-route').querySelector('p').textContent = complete ? '两处记录拼出了沿河与穿岩两条路线，可以自由重走。' : '收集两处的记录，或许能拼出它。';
    byId('field-route').querySelector('strong').textContent = complete ? '✓ 谷地地图已补全' : '线索不完整';
    byId('rover-sample-count').textContent = `${findings.length} 件已呈现并入架`;
    byId('rover-journal').textContent = findings.length ? `野外笔记：${findings.map(siteName).join('、')}` : '野外笔记：等待第一次发现';
  }

  function selectOperation(operationId, mode = 'pinned') {
    selectedOperationId = operationId; panel.dataset.traceMode = mode; traceSignature = '';
  }
  function updateTrace(rover) {
    const allOperations = rover.operations || [];
    const operations = allOperations.slice(-10).reverse();
    const latestOperationId = allOperations.at(-1)?.operation_id || null;
    if (panel.dataset.traceMode !== 'pinned' && selectedOperationId !== latestOperationId) {
      selectedOperationId = latestOperationId; traceSignature = '';
    }
    if (!selectedOperationId || !allOperations.some(operation => operation.operation_id === selectedOperationId)) {
      selectedOperationId = latestOperationId; panel.dataset.traceMode = 'live'; traceSignature = '';
    }
    const selected = allOperations.find(operation => operation.operation_id === selectedOperationId);
    const events = rover.events.filter(event => event.operation_id === selectedOperationId);
    const enterSoftware = byId('enter-software-world');
    const canEnterSoftware = selected?.kind === 'rover_input' && selected.action?.code === 'KeyW';
    enterSoftware.disabled = !canEnterSoftware;
    enterSoftware.title = enterSoftware.disabled ? '先选择一次仍保留的 W down/up 操作' : `进入 ${selected.operation_id} 对应的软件内部`;
    const directEnter = byId('rover-enter-operation');
    directEnter.hidden = !canEnterSoftware;
    directEnter.dataset.operationId = canEnterSoftware ? selected.operation_id : '';
    directEnter.title = canEnterSoftware ? `${operationName(selected)} · ${selected.operation_id}` : '先完成一次 W 操作';
    const signature = `${panel.dataset.traceMode}|${selectedOperationId}|${operations.map(operation => `${operation.operation_id}:${operation.status}:${operation.history_truncated === true}`).join('|')}|${events.map(event => event.event_id).join('|')}`;
    if (signature === traceSignature) return;
    traceSignature = signature;
    const followLive = byId('rover-follow-live');
    followLive.textContent = panel.dataset.traceMode === 'live' ? '正在跟随实时' : '跟随实时';
    followLive.dataset.active = String(panel.dataset.traceMode === 'live');
    followLive.disabled = !allOperations.length;
    const tabs = byId('rover-operation-tabs'); tabs.replaceChildren();
    for (const operation of operations) {
      const truncated = operation.history_truncated === true;
      const button = document.createElement('button'); button.textContent = `${operationName(operation)} · ${operation.status}${truncated ? ' · 历史已截断' : ''}`;
      button.dataset.operationId = operation.operation_id; button.dataset.active = String(operation.operation_id === selectedOperationId);
      button.title = `${operation.operation_id}${truncated ? ' · 早期历史已截断，仅保留当前事件' : ''}`;
      button.onclick = () => selectOperation(operation.operation_id); tabs.append(button);
    }
    if (!operations.length) {const empty = document.createElement('span'); empty.textContent = '连接后可选择实际操作。'; tabs.append(empty);}
    const timeline = byId('rover-timeline'); timeline.replaceChildren();
    if (selected) {
      const identity = document.createElement('code'); identity.textContent = `${selected.operation_id} · gesture ${selected.gesture_id || '—'}`; timeline.append(identity);
      if (selected.history_truncated) {
        const warning = document.createElement('p'); warning.textContent = '该操作的早期历史已截断；当前仅显示保留事件。'; timeline.append(warning);
      }
    }
    for (const event of events.slice(-40)) {
      const row = document.createElement('article'); row.dataset.eventId = event.event_id; row.dataset.eventType = event.type;
      const marker = document.createElement('i'); const content = document.createElement('div');
      const title = document.createElement('b'); title.textContent = EVENT_LABELS[event.type] || event.type;
      const summary = document.createElement('p'); summary.textContent = event.summary;
      const route = document.createElement('small'); route.textContent = `tick ${event.tick} · ${event.source || 'model'} → ${event.target || 'model'}${event.frame_id ? ` · ${event.frame_id}` : ''}`;
      content.append(title, summary, route); row.append(marker, content); timeline.append(row);
    }
    if (!events.length) {const empty = document.createElement('p'); empty.textContent = '每次按键、Guest 变化和 Frame 交付都在这里留下记录。'; timeline.append(empty);}
  }

  function update(state, active = true) {
    latestState = state;
    panel.hidden = !active || state.mode !== 'business';
    if (state.rover.session.state === 'disconnected') {
      latestDrawnFrame = null; latestPresentedFrame = null;
      desiredKeys.clear(); gestures.clear(); pendingInputs.clear();
    }
    retryReleasedInputs(state.rover);
    syncPresentation();
    if (panel.hidden) return;
    const rover = state.rover;
    const connected = rover.session.state !== 'disconnected';
    const ready = rover.session.state === 'ready';
    byId('rover-connect').hidden = connected;
    byId('rover-connecting').hidden = rover.session.state !== 'connecting' && rover.session.state !== 'main_ready';
    byId('rover-disconnect').hidden = !connected;
    byId('rover-session-id').textContent = `Session: ${rover.session.session_id || '—'} · ${rover.session.state}`;
    if (!ready) {setDriving(false); if (!connected) {byId('rover-no-signal').hidden = false; byId('rover-signal').textContent = '无信号';}}
    if (!connected) {context.fillStyle = '#050d11'; context.fillRect(0, 0, canvas.width, canvas.height); byId('rover-frame-id').textContent = 'frame: —';}
    updateFindings(rover); updateTrace(rover);
    const nearby = latestDrawnFrame?.metadata?.nearby_site_id;
    const scanProgress = Number(latestDrawnFrame?.metadata?.scan_progress || 0);
    byId('rover-action-status').textContent = driving
      ? nearby ? `${siteName(nearby)}在调查范围内${scanProgress > 0 ? ` · ${Math.floor(scanProgress * 100)}%` : ' · 按住 Space 或下方调查键'}` : '自由驾驶中。你可以去任一地点，也可以只沿河谷看看。'
      : ready ? '点击画面或任一方向键继续驾驶；切换观察不会断开会话。' : connected ? '正在等待已交付的远程图像…' : '你可以直接开始，不必先读研发文档。';
    for (const button of panel.querySelectorAll('[data-drive-key]')) button.disabled = !ready;
  }

  byId('rover-connect').onclick = () => {driveRequested = true; callbacks.onConnect();};
  byId('rover-disconnect').onclick = () => {leave('disconnect'); callbacks.onDisconnect();};
  byId('rover-leave').onclick = () => leave('leave_terminal');
  byId('rover-legacy').onclick = () => {leave('legacy_view'); callbacks.onShowLegacy?.();};
  canvas.addEventListener('pointerdown', () => {if (latestState?.rover.session.state === 'ready') setDriving(true);});
  byId('rover-companion').onclick = () => callbacks.onCompanion?.();
  byId('rover-atlas').onclick = () => callbacks.onOpenAtlas?.();
  byId('rover-open-source').onclick = () => {
    const events = latestState?.rover.events || [];
    const event = [...events].reverse().find(item =>
      item.operation_id === selectedOperationId && typeof item.knowledge_id === 'string' && item.knowledge_id
    );
    if (event) callbacks.onOpenSource(event.knowledge_id);
    else callbacks.onNotice?.('当前操作尚无已登记的当前知识入口；请先选择一条 Rover 操作事件。', 'research');
  };
  function enterSelectedSoftwareWorld() {
    const selected = latestState?.rover.operations.find(operation => operation.operation_id === selectedOperationId);
    if (selected?.kind === 'rover_input' && selected.action?.code === 'KeyW') callbacks.onEnterSoftwareWorld?.(selectedOperationId);
    else callbacks.onNotice?.('先选择一次你实际执行的 W down/up，再进入对应的软件内部。', 'hint');
  }
  byId('enter-software-world').onclick = enterSelectedSoftwareWorld;
  byId('rover-enter-operation').onclick = enterSelectedSoftwareWorld;
  byId('enter-protocol-lab').onclick = () => {leave('view_change'); callbacks.onShowTechnical();};
  byId('rover-follow-live').onclick = () => {
    selectOperation(latestState?.rover.operations.at(-1)?.operation_id || null, 'live');
    if (latestState) updateTrace(latestState.rover);
  };
  byId('rover-journal').onclick = () => {
    const findings = latestState?.rover.client.presented_findings || [];
    callbacks.onNotice(findings.length ? `笔记已记录：${findings.map(siteName).join('、')}。这些成果已呈现并入架，谷地地图也已更新。` : '还没有已呈现成果。最近的微光苔群就在出发地东北方向。', 'research');
  };
  function onInputAction(message) {
    const pending = pendingInputs.get(message.operation_id);
    if (!pending) return;
    const action = message.input_action || pending;
    if (action.code !== pending.code || action.phase !== pending.phase || action.gesture_id !== pending.gestureId) return;
    const gesture = gestures.get(pending.code);
    pendingInputs.delete(message.operation_id);
    if (!gesture || gesture.id !== pending.gestureId) return;
    if (pending.phase === 'down') {
      if (!message.accepted) {
        desiredKeys.delete(pending.code); gestures.delete(pending.code);
        if (gesture.upOperationId) pendingInputs.delete(gesture.upOperationId);
        panel.dataset[pending.code.toLowerCase()] = 'false';
      }
      return;
    }
    gesture.upInFlight = false;
    if (message.accepted) {
      desiredKeys.delete(pending.code); gestures.delete(pending.code);
      if (gesture.downOperationId) pendingInputs.delete(gesture.downOperationId);
      panel.dataset[pending.code.toLowerCase()] = 'false';
    } else {
      gesture.retryableRelease = message.retryable === true;
    }
  }

  return {
    update, presentFrame, leave,
    toggleTrace() {byId('rover-trace').open = !byId('rover-trace').open;},
    show() {if (latestState?.mode === 'business') {panel.hidden = false; syncPresentation();}},
    hide() {panel.hidden = true;},
    onAction(message) {
      byId('rover-action-status').textContent = message.accepted ? `已接受 ${message.action || '操作'}：${message.operation_id}` : message.reason || '操作未接受';
      byId('rover-action-status').dataset.accepted = String(message.accepted);
      if (message.action === 'input') onInputAction(message);
      if (message.accepted && panel.dataset.traceMode !== 'pinned') selectOperation(message.operation_id, 'live');
      if (message.accepted && message.action === 'connect') driveRequested = true;
    },
    isDriving: () => driving,
    isSoftwareExplorationObscured: () => softwareExploration,
    setSoftwareExploration(value) {softwareExploration = Boolean(value); if (!softwareExploration) syncPresentation();},
    isAtlasObservationObscured: () => atlasObservation,
    setAtlasObservation(value) {atlasObservation = Boolean(value); if (!atlasObservation) syncPresentation();},
    releaseAll,
    getSelectedOperation: () => selectedOperationId,
    getPresentedFrame: () => latestPresentedFrame ? {...latestPresentedFrame} : null,
    getDrawnFrame: () => latestDrawnFrame ? {...latestDrawnFrame} : null,
    getPixelSignature: () => {
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let hash = 2166136261; for (let index = 0; index < pixels.length; index += 113) hash = Math.imul(hash ^ pixels[index], 16777619);
      return (hash >>> 0).toString(16);
    },
    get element() {return panel;},
    get canvas() {return canvas;}
  };
}
