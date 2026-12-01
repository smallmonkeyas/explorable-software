import {buildSoftwareExploration, coverageFor, RESEARCH_TOPICS} from './software_world_model.js';

const STATUS_LABELS = {
  accepted: '已接受', queued: '正在队列', consumed: '已消费', recorded: '留有消息记录', applied: 'Guest 已变化',
  waiting: '等待消费', reference_only: '仅源码参照', archived_comparison: '真实组件归档', known_boundary: '已知边界',
  not_observed: '未观察', evicted: '已退出活动历史'
};
const EVENT_ENTITIES = {
  client_input_accepted: 'client-input', input_message_enqueued: 'input-message',
  guest_input_consumed: 'guest-input', guest_application_changed: 'guest-input',
  display_frame_produced: 'guest-input', display_frame_delivered: 'guest-input', client_view_presented: 'client-input'
};
const EVIDENCE_LABELS = {
  simulation_model: '当前模型事实', static_source_inspection: '静态源码参照',
  real_component: '真实组件归档', unknown: '未知边界'
};

function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function button(text, onClick, className = '') {
  const node = element('button', className, text);
  node.type = 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

export function createSoftwareWorldUi(callbacks = {}) {
  const overlay = element('section', 'software-world-overlay');
  overlay.id = 'software-world';
  overlay.hidden = true;
  overlay.dataset.open = 'false';
  overlay.dataset.view = 'explore';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'software-world-title');
  overlay.innerHTML = `
    <header class="software-world-header">
      <div><span class="eyebrow">INSIDE YOUR ACTUAL OPERATION · G0.5b.1</span><h2 id="software-world-title">穿越一次 W 键</h2><p id="software-world-subtitle">从你自己完成的操作进入，不是通用协议演示。</p></div>
      <div class="software-world-live"><span class="live-pulse"></span><b>Rover 世界持续运行</b><code id="software-world-tick">tick —</code></div>
      <button id="software-world-return" class="primary">返回 Rover 世界 <kbd>Esc</kbd></button>
    </header>
    <section class="software-identity-strip" aria-label="当前研究对象身份">
      <div><span>operation_id</span><code id="software-operation-id">—</code></div>
      <div><span>gesture_id</span><code id="software-gesture-id">—</code></div>
      <div><span>message_id</span><code id="software-message-id">—</code></div>
      <div><span>消息一致性</span><code id="software-message-integrity">—</code></div>
      <button id="software-counterpart">查看同手势的另一半</button>
    </section>
    <nav class="software-view-tabs" aria-label="探索层次">
      <button data-software-view="explore" data-active="true">① 实体与因果</button>
      <button data-software-view="experiment">② 字段与真实组件</button>
      <button data-software-view="research">③ 研究课题与版本对照</button>
    </nav>
    <div class="software-world-content">
      <section id="software-view-explore" class="software-view" data-view-panel="explore">
        <div class="software-explore-grid">
          <section class="software-space-card">
            <div class="software-section-heading"><div><span class="eyebrow">LIVING CUTAWAY</span><h3>这次操作的软件内部</h3></div><small>可自由选择，不必按顺序</small></div>
            <div id="software-entity-space" class="software-entity-space" aria-label="可选择的软件实体"></div>
            <section class="software-queue"><div class="software-section-heading"><h3>当前输入队列</h3><span id="software-queue-capacity">—</span></div><div id="software-queue-items"></div></section>
          </section>
          <aside class="software-inspector">
            <div id="software-entity-detail"></div>
            <div class="software-inspector-actions"><button id="software-follow-message">跟随这次 InputMessage</button><button id="software-entity-source">查看对应函数与结构</button><button id="software-entity-experiment">比较真实 W 封包</button></div>
            <section class="software-coverage" id="software-coverage"></section>
            <section class="software-causality"><div class="software-section-heading"><h3>同次操作的因果记录</h3><small>点击事件定位实体</small></div><div id="software-event-list"></div></section>
          </aside>
        </div>
      </section>
      <section id="software-view-experiment" class="software-view" data-view-panel="experiment" hidden>
        <div class="software-experiment-heading"><div><span class="eyebrow">REAL C++ · ARCHIVED COMPARISON</span><h3>当前模型动作 × 真实 W 组件归档</h3><p>左右两侧不是同一次生产调用。右侧字节来自独立真实组件进程，不能写成当前 Rover 已发送。</p></div><div id="software-archive-identity"></div></div>
        <div class="software-model-vs-real"><section><span class="eyebrow">当前选择 · simulation_model</span><div id="software-model-message"></div></section><section><span class="eyebrow">独立实验 · real_component</span><div id="software-real-message"></div></section></div>
        <section class="software-byte-bench"><div class="software-section-heading"><div><h3>可拆解的 Proxy 帧</h3><p>选择字段，查看实测偏移、真实字节和命名空间。</p></div><span id="software-byte-total"></span></div><div id="software-byte-fields" class="software-byte-fields"></div><div id="software-field-detail" class="software-field-detail"></div></section>
        <div class="software-experiment-bottom"><section><h3>同一次真实实验的 down / up</h3><div id="software-payload-compare"></div></section><section><h3>W 的键码命名空间</h3><div id="software-key-namespaces"></div><small>数值相同不代表命名空间可互换。</small></section></div>
        <section class="software-limitations"><h3>这份证据没有证明什么</h3><ul id="software-experiment-limitations"></ul></section>
      </section>
      <section id="software-view-research" class="software-view" data-view-panel="research" hidden>
        <div class="software-section-heading"><div><span class="eyebrow">OPEN RESEARCH · NOT CONFIRMED PRODUCTION INCIDENTS</span><h3>带着证据继续研究</h3></div><small>静态风险 ≠ 现网已确认故障</small></div>
        <div id="software-research-topics" class="software-research-topics"></div>
        <section class="software-version-compare"><div class="software-section-heading"><div><h3>两条实现链独立对照</h3><p>它们可以比较设计与键码，但不能拼成同一次生产端到端调用。</p></div></div><div class="software-version-columns"><article><span class="eyebrow">原生 CTP / Guest</span><h4>InputModule → CTP Buffer → Channel / Transport</h4><p>Guest Input 队列与工作线程 → ServiceBus → user_session → X11。</p><button id="software-native-source">查看原生链源码</button></article><article><span class="eyebrow">VDI / GTK</span><h4>WebSocket JSON → control_sdk → gtk_control_sdk</h4><p>GTK RedKey / Set 1 → SPICE InputsChannel / SpiceMsgOut；不是原生 CTP 链的后段。</p><button id="software-vdi-source">查看 VDI/GTK 源码</button></article></div></section>
      </section>
    </div>
    <footer class="software-world-footer"><span id="software-world-status" role="status">观察不拥有调度权；只释放驾驶意图，不暂停 Guest 或 Display。</span><span>个人认知由你本人标记 · 无全工程虚假百分比</span></footer>`;
  document.body.append(overlay);
  const byId = id => overlay.querySelector(`#${id}`);
  let active = false;
  let operationId = null;
  let exploration = null;
  let selectedEntityId = 'client-input';
  let selectedFieldIndex = 8;
  let renderSignature = '';
  let previousFocus = null;

  function selfAssessment(knowledgeId) {
    try {return JSON.parse(localStorage.getItem(`ctp-world-g05b1-p-${knowledgeId}`) || 'null');} catch {return null;}
  }

  function renderCoverage(knowledgeId) {
    const coverage = coverageFor(knowledgeId);
    const saved = selfAssessment(knowledgeId);
    const container = byId('software-coverage');
    container.replaceChildren();
    container.append(element('h3', '', 'K / W / P 分开记录'));
    const grid = element('div', 'software-kwp-grid');
    grid.append(
      element('div', '', `K · 工程知识\n${coverage.knowledge}`),
      element('div', '', `W · 游戏实现\n${coverage.world}`),
      element('div', '', `P · 本人认知\n${saved?.state === 'observed' ? '本人已观察' : saved?.state === 'can_explain' ? '本人标记能复述边界' : '尚未由本人评估'}`)
    );
    container.append(grid);
    const note = element('small', '', 'P 只由你本人主动标记；AI 不代填，也不把点击次数当成理解度。');
    container.append(note);
    const actions = element('div', 'software-self-assessment');
    for (const [state, label] of [['observed', '我已观察'], ['can_explain', '我能复述边界']]) {
      const control = button(label, () => {
        try {localStorage.setItem(`ctp-world-g05b1-p-${knowledgeId}`, JSON.stringify({state, assessed_by: 'player'}));} catch { /* Storage may be unavailable; the world remains usable. */ }
        renderSignature = '';
        render();
      });
      control.dataset.selfAssessment = state;
      control.dataset.active = String(saved?.state === state);
      actions.append(control);
    }
    container.append(actions);
  }

  function renderEntityDetail() {
    if (!exploration) return;
    const entity = exploration.entities.find(item => item.id === selectedEntityId) || exploration.entities[0];
    selectedEntityId = entity.id;
    overlay.dataset.selectedEntity = entity.id;
    const detail = byId('software-entity-detail');
    detail.replaceChildren();
    const heading = element('div', 'software-entity-title');
    const title = element('div');
    title.append(element('span', 'eyebrow', entity.zone), element('h3', '', entity.name));
    heading.append(title, element('span', `software-status status-${entity.status}`, STATUS_LABELS[entity.status] || entity.status));
    detail.append(heading, element('p', 'software-entity-summary', entity.summary));
    const evidence = element('p', `software-evidence evidence-${entity.evidenceClass}`, `${EVIDENCE_LABELS[entity.evidenceClass]} · ${entity.evidenceClass}`);
    detail.append(evidence);
    const facts = element('dl', 'software-fact-list');
    const addFact = (name, value) => {
      facts.append(element('dt', '', name), element('dd', '', value ?? '—'));
    };
    addFact('operation_id', exploration.operation.operation_id);
    if (entity.id === 'client-input') {
      addFact('浏览器动作', `${exploration.operation.action.code} ${exploration.operation.action.phase}`);
      addFact('接受事件', entity.event?.event_id);
      addFact('模型 tick', entity.event?.tick);
    } else if (entity.id === 'input-module') {
      addFact('实际函数', 'InputModule::HandleKeyboardEvent');
      addFact('静态 W 映射', 'CTPKBD_W=17 → Set 1 make 0x11 / break 0x91');
      addFact('本次是否执行', '否；没有生产 InputModule 轨迹');
    } else if (entity.id === 'input-message') {
      addFact('message_id', exploration.messageId);
      addFact('队列状态', exploration.queueItem ? `remaining_ticks=${exploration.queueItem.remaining_ticks}` : '已出队或仅保留事件');
      addFact('入队事件', entity.event?.event_id);
    } else if (entity.id === 'send-buffer') {
      addFact('真实组件函数', 'CCtpMsgOutBuffer::CreateCtpMsgOutBuffer / AddProxyHeader');
      addFact('归档 capture_id', exploration.archive.capture_id);
      addFact('不属于当前连接', 'serial=1/2 · Proxy id=7 是实验夹具');
    } else if (entity.id === 'guest-input') {
      addFact('消费事件', exploration.events.find(event => event.type === 'guest_input_consumed')?.event_id);
      addFact('应用变化', exploration.events.find(event => event.type === 'guest_application_changed')?.summary || '尚未观察');
    } else if (entity.id === 'worker-bus') {
      addFact('线程边界', 'InputThreadFunction 出队后在锁外 HandleInputPacket');
      addFact('跨进程边界', 'InputHandler → ServiceBus → ctp-usr-svc');
      addFact('本次是否执行', '否；只读真实源码参照');
    } else {
      addFact('静态映射', 'Set 1 0x11 → X11 keycode 25');
      addFact('普通 W 行为', 'KeyDown 内立即 press+release+flush；KeyUp 再 release+flush');
      addFact('真实桌面效果', 'unknown · 未动态验证');
    }
    detail.append(facts);
    byId('software-entity-source').dataset.knowledgeId = entity.knowledgeId;
    renderCoverage(entity.knowledgeId);
  }

  function renderEvents() {
    const list = byId('software-event-list');
    list.replaceChildren();
    for (const event of exploration.events) {
      const row = button('', () => {
        const entityId = EVENT_ENTITIES[event.type];
        if (entityId) {selectedEntityId = entityId; renderSignature = ''; render();}
      }, 'software-event-row');
      row.dataset.eventId = event.event_id;
      row.dataset.eventType = event.type;
      const top = element('div');
      top.append(element('b', '', event.type), element('code', '', `tick ${event.tick}`));
      row.append(top, element('p', '', event.summary));
      const parents = (event.causal_event_ids || []).join(' ← ');
      row.append(element('small', '', `${event.event_id}${parents ? ` ← ${parents}` : ''}`));
      list.append(row);
    }
    if (!exploration.events.length) list.append(element('p', '', '当前历史窗口没有保留这次操作的事件。'));
  }

  function renderExplore() {
    const space = byId('software-entity-space');
    space.replaceChildren();
    for (const item of exploration.entities) {
      const node = button('', () => {selectedEntityId = item.id; selectedFieldIndex = 8; renderSignature = ''; render();}, `software-entity entity-${item.id}`);
      node.dataset.entityId = item.id;
      node.dataset.status = item.status;
      node.dataset.active = String(item.id === selectedEntityId);
      node.append(element('span', 'entity-zone', item.zone), element('b', '', item.name), element('small', '', STATUS_LABELS[item.status] || item.status));
      const evidence = element('i', `evidence-dot evidence-${item.evidenceClass}`);
      evidence.title = EVIDENCE_LABELS[item.evidenceClass];
      node.append(evidence);
      space.append(node);
    }
    byId('software-queue-capacity').textContent = `队列 ${exploration.capacities.currentQueueDepth} / ${exploration.capacities.input} · 可探索 W ${exploration.queue.length} · 历史 ${exploration.capacities.currentOperations}/${exploration.capacities.operations}`;
    const queue = byId('software-queue-items');
    queue.replaceChildren();
    for (const item of exploration.queue) {
      const control = button('', () => open(item.operation_id), 'software-queue-item');
      control.dataset.messageId = item.message_id;
      control.dataset.operationId = item.operation_id;
      control.dataset.active = String(item.selected);
      control.append(element('code', '', item.message_id), element('span', '', `${item.code} ${item.phase}`), element('small', '', item.selected ? '当前研究对象' : '选择这次实际操作'));
      queue.append(control);
    }
    if (!exploration.queue.length) queue.append(element('p', '', '当前队列为空。已消费消息仍可通过同次操作事件研究。'));
    renderEntityDetail();
    renderEvents();
  }

  function renderExperiment() {
    const {archive, operation, byteFields} = exploration;
    byId('software-archive-identity').replaceChildren(
      element('code', '', archive.capture_id),
      element('span', '', `${archive.checks.passed}/${archive.checks.total} · 退出码 ${archive.process.exit_code}`),
      element('small', '', archive.captured_at)
    );
    const model = byId('software-model-message');
    model.replaceChildren();
    model.append(element('h4', '', `${operation.action.code} ${operation.action.phase}`));
    for (const text of [`message_id: ${exploration.messageId || '—'}`, `gesture_id: ${operation.gesture_id}`, `operation 状态: ${operation.status}`, '此侧不含生产 CTP 字节或生产 serial。']) model.append(element('p', '', text));
    const archived = archive.messages[operation.action.phase];
    const real = byId('software-real-message');
    real.replaceChildren();
    real.append(element('h4', '', `真实组件归档 · ${operation.action.phase}`));
    for (const text of [`CTP type=${archived.application.type} · serial=${archived.application.serial} · body=${archived.application.size}B`, `应用消息 ${archived.application.data_size}B · Proxy 帧 ${archived.proxy.frame_size}B`, `Proxy id=${archived.proxy.id}（夹具） · data_len=${archived.proxy.data_len}`, ' serial 为十进制字符串，不经 JavaScript Number 转换。']) real.append(element('p', '', text));
    const fields = byId('software-byte-fields');
    fields.replaceChildren();
    byteFields.forEach((field, index) => {
      const control = button('', () => {selectedFieldIndex = index; renderSignature = ''; render();}, `software-byte-field field-${field.section.toLowerCase()}`);
      control.dataset.fieldName = field.name;
      control.dataset.active = String(index === selectedFieldIndex);
      control.style.setProperty('--field-bytes', String(field.size));
      control.append(element('span', '', `${field.section}.${field.name}`), element('code', '', field.hex), element('small', '', `${field.size}B · frame+${field.frame_offset}`));
      fields.append(control);
    });
    const selected = byteFields[selectedFieldIndex] || byteFields.at(-1);
    selectedFieldIndex = byteFields.indexOf(selected);
    const fieldDetail = byId('software-field-detail');
    fieldDetail.replaceChildren();
    if (selected) {
      fieldDetail.append(element('b', '', `${selected.section}.${selected.name} = ${selected.value}`));
      fieldDetail.append(element('code', '', selected.hex));
      fieldDetail.append(element('p', '', `实测结构内 offset=${selected.measured_offset}；应用/Proxy 分层展示 frame offset=${selected.frame_offset}；长度 ${selected.size}B。`));
    }
    byId('software-byte-total').textContent = `${archived.proxy.frame_size} bytes · little-endian 归档`;
    const payloads = byId('software-payload-compare');
    payloads.replaceChildren();
    for (const phase of ['down', 'up']) {
      const card = element('article', 'software-payload-card');
      card.dataset.phase = phase;
      card.append(element('b', '', phase), element('code', '', archive.messages[phase].payload_hex), element('small', '', `type ${archive.messages[phase].application.type} · serial ${archive.messages[phase].application.serial}`));
      payloads.append(card);
    }
    const namespaces = byId('software-key-namespaces');
    namespaces.replaceChildren();
    for (const item of archive.key_namespaces) {
      const row = element('div');
      row.append(element('span', '', item.name), element('code', '', String(item.value)), element('small', '', item.evidence_class));
      namespaces.append(row);
    }
    const limitations = byId('software-experiment-limitations');
    limitations.replaceChildren();
    for (const item of archive.limitations) limitations.append(element('li', '', item));
  }

  function renderResearch() {
    const topics = byId('software-research-topics');
    topics.replaceChildren();
    for (const topic of RESEARCH_TOPICS) {
      const card = element('article', 'software-research-card');
      card.dataset.researchId = topic.id;
      card.append(element('span', 'eyebrow', topic.code), element('h3', '', topic.title), element('b', '', topic.status), element('p', '', topic.question));
      const facts = element('dl');
      for (const [label, value] of [['已有证据', topic.known], ['尚未证明', topic.unknown], ['最小下一步', topic.next]]) {
        facts.append(element('dt', '', label), element('dd', '', value));
      }
      card.append(facts, button('打开该课题的独立源码证据', () => callbacks.onOpenSource?.(topic.knowledgeId)));
      topics.append(card);
    }
  }

  function render() {
    if (!active || !exploration) return;
    byId('software-world-tick').textContent = `tick ${exploration.worldTick}${exploration.worldPaused ? ' · 玩家已显式暂停' : ' · advancing'}`;
    byId('software-operation-id').textContent = exploration.operation.operation_id;
    byId('software-gesture-id').textContent = exploration.operation.gesture_id || '—';
    byId('software-message-id').textContent = exploration.messageId || '—';
    byId('software-message-integrity').textContent = exploration.messageIntegrity === 'resolved' ? '唯一匹配' : exploration.messageIntegrity === 'conflicted' ? '冲突：拒绝合并' : '尚未保留';
    byId('software-message-integrity').dataset.state = exploration.messageIntegrity;
    byId('software-world-subtitle').textContent = exploration.messageIntegrity === 'conflicted'
      ? '检测到同一操作的消息身份冲突；已拒绝选择，不能用任意一条冒充这次 W。'
      : '从你自己完成的操作进入，不是通用协议演示。';
    overlay.dataset.messageIntegrity = exploration.messageIntegrity;
    overlay.dataset.operationId = exploration.operation.operation_id;
    overlay.dataset.messageId = exploration.messageId || '';
    overlay.dataset.phase = exploration.operation.action.phase;
    const counterpart = byId('software-counterpart');
    counterpart.disabled = !exploration.counterpart;
    counterpart.textContent = exploration.counterpart ? `对照同手势 ${exploration.counterpart.operation.action.phase}` : '同手势另一半尚未保留';
    const view = overlay.dataset.view;
    const liveExploreState = view === 'explore' ? [
      exploration.messageId, exploration.messageIntegrity, exploration.operation.status,
      exploration.events.map(event => `${event.event_id}:${event.type}`).join(','),
      exploration.queue.map(item => `${item.operation_id}:${item.message_id}:${item.remaining_ticks}`).join(','),
      exploration.capacities.currentQueueDepth, exploration.capacities.currentOperations,
      exploration.entities.map(item => item.status).join(','), exploration.activityStatus || ''
    ] : [];
    const signature = [
      exploration.operation.operation_id, exploration.operation.action.phase,
      exploration.archive.capture_id, ...liveExploreState,
      selectedEntityId, selectedFieldIndex, view
    ].join('|');
    if (signature === renderSignature) return;
    renderSignature = signature;
    renderExplore();
    renderExperiment();
    renderResearch();
    byId('software-world-status').textContent = exploration.activityStatus === 'evicted'
      ? '该操作已退出活动历史；当前显示最后一次保留快照。Rover 世界仍在继续。'
      : exploration.historyTruncated ? '该操作早期历史已截断；只展示仍保留的因果证据。' : '观察不拥有调度权；只释放驾驶意图，不暂停 Guest 或 Display。';
  }

  function setView(view) {
    if (!['explore', 'experiment', 'research'].includes(view)) return;
    overlay.dataset.view = view;
    for (const tab of overlay.querySelectorAll('[data-software-view]')) tab.dataset.active = String(tab.dataset.softwareView === view);
    for (const panel of overlay.querySelectorAll('[data-view-panel]')) panel.hidden = panel.dataset.viewPanel !== view;
    renderSignature = '';
    render();
  }

  function open(nextOperationId) {
    const next = buildSoftwareExploration(callbacks.getState?.(), nextOperationId);
    if (!next) {
      callbacks.onNotice?.('请选择一个仍保留的 Rover W down/up 操作；连接、其他按键或已裁掉的操作不能冒充本次 W。', 'error');
      return false;
    }
    if (!active) previousFocus = document.activeElement;
    active = true;
    operationId = nextOperationId;
    exploration = next;
    selectedEntityId = 'client-input';
    selectedFieldIndex = 8;
    overlay.hidden = false;
    overlay.dataset.open = 'true';
    setView('explore');
    callbacks.onEnter?.(nextOperationId);
    byId('software-world-return').focus({preventScroll: true});
    render();
    return true;
  }

  function close() {
    if (!active) return;
    active = false;
    overlay.hidden = true;
    overlay.dataset.open = 'false';
    callbacks.onReturn?.(operationId);
    if (previousFocus?.isConnected) previousFocus.focus({preventScroll: true});
    previousFocus = null;
  }

  function update(state) {
    if (!active) return;
    const next = buildSoftwareExploration(state, operationId);
    if (next) exploration = next;
    else if (exploration) exploration = {...exploration, worldTick: state.tick, worldPaused: state.paused === true, activityStatus: 'evicted', queue: (state.rover?.queues?.input || []).filter(item => item.action?.code === 'KeyW').map(item => ({...item, selected: false, phase: item.action?.phase, code: item.action?.code})), capacities: {...exploration.capacities, currentQueueDepth: state.rover?.queues?.input?.length || 0, currentOperations: state.rover?.operations?.length || 0}};
    render();
  }

  byId('software-world-return').addEventListener('click', close);
  byId('software-counterpart').addEventListener('click', () => {if (exploration?.counterpart) open(exploration.counterpart.operation.operation_id);});
  byId('software-follow-message').addEventListener('click', () => {selectedEntityId = 'input-message'; renderSignature = ''; render();});
  byId('software-entity-source').addEventListener('click', () => {
    const entity = exploration?.entities.find(item => item.id === selectedEntityId);
    if (entity) callbacks.onOpenSource?.(entity.knowledgeId);
  });
  byId('software-entity-experiment').addEventListener('click', () => setView('experiment'));
  byId('software-native-source').addEventListener('click', () => callbacks.onOpenSource?.('G05B1-K-CLIENT-INPUT-001'));
  byId('software-vdi-source').addEventListener('click', () => callbacks.onOpenSource?.('G05B1-K-VDI-OWNERSHIP-001'));
  for (const tab of overlay.querySelectorAll('[data-software-view]')) tab.addEventListener('click', () => setView(tab.dataset.softwareView));
  document.addEventListener('keydown', event => {
    if (!active || event.code !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  }, true);

  return {
    open, close, update, setView,
    isOpen: () => active,
    getExploration: () => exploration,
    getSelectedEntity: () => selectedEntityId,
    getSelectedField: () => exploration?.byteFields?.[selectedFieldIndex] || null,
    getView: () => overlay.dataset.view,
    focus() {if (active) byId('software-world-return').focus({preventScroll: true});},
    element: overlay
  };
}
