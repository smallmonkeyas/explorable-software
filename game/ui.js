const MACHINE_STATES = {
  idle: ['待机', '输送带待命，装入货物后启动真实加工。'],
  receiving: ['接收任务', '正在检查货物与世界资源，尚未启动组件。'],
  executing: ['执行请求', '请求已授权，正在调用独立真实 C++ 进程。'],
  waiting: ['等待真实结果', '机械动作只表示请求进行中，不代表已经成功。'],
  succeeded: ['加工成功', '真实结果已提交，输出货物可以捕获和检视。'],
  failed: ['加工失败', '没有生成货物，也不会因为失败扣除能量。'],
  cancelled: ['已取消', '请求已取消；未提交真实结果，不生成货物。']
};

export function createGameUi(registry) {
  const app = document.querySelector('#app');
  app.innerHTML = `
    <canvas id="world" tabindex="0" aria-label="CTP World 远程观测与软件探索三维场景"></canvas>
    <div class="hud">
      <section class="startup-status" id="startup-status" data-phase="renderer" role="status" aria-live="polite">
        <span class="eyebrow">CTP WORLD · G0.6-B1.1</span>
        <h2 id="startup-title">正在准备世界</h2>
        <p id="startup-detail">正在初始化图形渲染，尚未恢复或修改存档。</p>
        <div class="startup-ledger"><span id="startup-render-state">渲染：初始化中</span><span id="startup-world-state">世界：尚未启动</span></div>
        <div class="actions startup-actions" id="startup-actions" hidden><button class="primary" id="startup-retry">重试启动</button><button id="startup-return">返回项目说明</button></div>
      </section>
      <header class="topbar">
        <div class="brand"><span class="brand-kicker">CTP WORLD / GENESIS</span><h1 id="brand-title">雾溪谷研究站 <b>07</b></h1><p id="mode-description">正在准备当前体验</p></div>
        <div class="top-actions">
          <label class="quality-control" for="quality">画质<select id="quality" aria-label="画质档位"><option value="performance">流畅 · 1×</option><option value="balanced">均衡 · 1.5×</option><option value="high">清晰 · 2×</option></select></label>
          <button class="return-business technical-only" id="return-business">← 返回远程观测</button>
          <div class="resources technical-only"><span class="chip">能量 <b id="energy">100</b></span><span class="chip">材料 <b id="materials">40</b></span><span class="chip">研究 <b id="research">0</b></span></div><span class="chip world-chip">TICK <b id="tick">0</b></span>
        </div>
      </header>
      <section class="mission technical-only">
        <span class="eyebrow">独立技术实验 · 不属于当前业务运行证据</span><h2>真实协议分片与运输模型</h2>
        <ol><li><kbd>WASD</kbd> 移动，按住鼠标左键观察</li><li>准星对准加工台，按 <kbd>E</kbd> 接管</li><li id="mission-cargo-step">成功后：走近光柱货物按 <kbd>E</kbd>，或俯视双击捕获</li></ol>
      </section>
      <aside class="drawer device-drawer" id="device-panel" hidden>
        <div class="panel-heading"><div><span class="eyebrow">REAL C++ WORKSTATION</span><h2>协议加工台</h2></div><button class="close" data-close="device-panel" aria-label="关闭加工台">×</button></div>
        <div class="machine-status" id="machine-status" data-mode="idle"><span class="status-dot"></span><div><b id="machine-state-label">待机</b><p id="machine-state-detail">输送带待命，装入货物后启动真实加工。</p></div></div>
        <div class="manifest-heading"><span>装货单</span><small>普通操作无需工程参数</small></div>
        <label for="preset">这票加工什么？</label>
        <select id="preset"><option value="custom">一封文本货物 · UTF-8</option><option value="14">14 字节 · 小型样本</option><option value="65516">65,516 字节 · 当前分片边界</option><option value="65517">65,517 字节 · 边界 +1</option><option value="200000">200,000 字节 · 重型货物</option></select>
        <label for="payload">货物内容</label><textarea id="payload" spellcheck="false">hello-real-ctp</textarea>
        <div class="cost-line"><span>真实加工成本</span><b>5 能量</b><small>仅成功扣除</small></div>
        <p class="hint" id="device-availability">将准星对准加工台后可执行。</p>
        <div class="actions primary-actions"><button class="primary" id="execute"><span>启动真实加工</span><kbd>REAL C++</kbd></button><button class="danger" id="cancel" disabled>取消请求</button></div>
        <details class="advanced" id="advanced-config"><summary>高级工程参数 <small>默认无需修改</small></summary>
          <div class="advanced-grid"><div><label for="message-type">Message type</label><input id="message-type" type="number" value="1001" min="1" max="65535"></div><div><label for="proxy-id">Proxy ID</label><input id="proxy-id" type="number" value="11" min="0" max="255"></div><div><label for="timeout">Timeout (ms)</label><input id="timeout" type="number" value="10000" min="100" max="10000" step="100"></div></div>
          <label for="variant">实验世界</label><select id="variant"><option value="reference">当前参考源码 · 65,535</option><option value="isolated_65534">隔离变体 · 65,534（非当前 CTP）</option></select>
          <button id="retry" disabled>重复上一请求 · 验证幂等</button>
        </details>
        <section class="result-section"><div class="manifest-heading"><span>本次实际结果</span><small>不是预演动画</small></div><div class="protocol-output" id="protocol-output"><div class="empty-result"><b>输出区为空</b><p>真实 C++ 成功返回后，才会在这里生成本次货物。</p></div></div></section>
      </aside>
      <aside class="drawer cargo-drawer" id="cargo-panel" hidden>
        <div class="panel-heading"><div><span class="eyebrow">CAPTURED REAL CARGO</span><h2>真实货物检视</h2></div><button class="close" data-close="cargo-panel" aria-label="关闭货物检视">×</button></div>
        <div id="cargo-capture-meta" class="capture-meta"></div>
        <div class="actions cargo-actions"><button class="primary" id="cargo-follow">跟随货物</button><button id="cargo-explode">拆解货物结构</button><button id="cargo-knowledge">关联知识</button></div>
        <p class="hint">拆解展示字段顺序、真实长度和偏移；分区宽度经过归一化以便观察，不代表字节比例。动画不表示 C++ 函数级内部轨迹。</p>
        <div id="cargo-content"></div>
      </aside>
      <aside class="drawer" id="workshop-panel" hidden>
        <div class="panel-heading"><div><span class="eyebrow">FABRICATION</span><h2>创造工作间</h2></div><button class="close" data-close="workshop-panel" aria-label="关闭工作间">×</button></div>
        <p class="hint">建设消耗材料并改变共享世界规则。需要靠近对应建造台。</p>
        <section class="transport-config"><div class="manifest-heading"><span>运输方案</span><small>MODEL ONLY · 非 CTP 性能约束</small></div>
          <button class="transport-mode" id="mode-steady"><b>稳定运输</b><span>2 单元/车 · 2.0s · 3 材料/单元</span><small>生产 2.4s/单元 · 队列 6 · 回能 0.50/秒</small></button>
          <button class="transport-mode" id="mode-burst"><b>批量运输</b><span>4 单元/车 · 3.2s · 4 材料/单元</span><small>生产 1.2s/单元 · 队列 12 · 回能 0.20/秒</small></button>
          <div class="transport-live" id="transport-live">正在读取运输状态…</div>
        </section>
        <div id="build-cards"></div>
        <details class="advanced"><summary>工程影响关联</summary><div class="technical-note">CCtpMsgOutBuffer.cpp::MAX_MSG_BUFFER_SEGMENT_SIZE<br>→ GEN-K-PROTO-FRAGMENT-001<br>→ v1/v2 真实执行结果<br><br>65,534 只存在于隔离副本；参考仓库保持只读。</div></details>
      </aside>
      <aside class="drawer" id="knowledge-panel" hidden>
        <div class="panel-heading"><div><span class="eyebrow">RESEARCH INDEX</span><h2>协议知识条目</h2></div><button class="close" data-close="knowledge-panel" aria-label="关闭知识条目">×</button></div>
        <p class="hint">工程知识 K / 世界实现 W / 个人认知 P 分离。个人认知始终由玩家评估。</p><div class="knowledge-list" id="knowledge-list"></div>
      </aside>
      <aside class="drawer" id="history-panel" hidden>
        <div class="panel-heading"><div><span class="eyebrow">CARGO LEDGER</span><h2>世界研究记录</h2></div><button class="close" data-close="history-panel" aria-label="关闭研究记录">×</button></div>
        <p class="hint">实时真实货物和历史恢复分别标记；完整字节在证据目录。</p><div class="world-log" id="world-log"></div>
      </aside>
      <div class="notice" id="notice" role="status"></div>
      <div class="npc technical-only"><span class="npc-avatar">林</span><div><b>林博士 <small>研究伙伴</small></b><span id="npc-dialogue">正在等待世界快照…</span></div></div>
      <div class="stats technical-only" id="stats"></div>
      <div class="crosshair" aria-hidden="true"><i></i><i></i><i></i><i></i><span></span></div>
      <div class="interaction-prompt" id="interaction-prompt"><span class="interaction-key" id="interaction-key">E</span><div><b id="interaction-name">寻找加工台</b><small id="interaction-action">靠近并将准星对准设施</small></div><span id="proximity" hidden></span></div>
      <div class="toolbar"><button id="open-business" class="business-only">云电脑终端</button><button id="view"><kbd>V</kbd> 俯视</button><button id="follow" class="technical-only"><kbd>F</kbd> 伙伴跟随</button><button id="data-follow" class="technical-only"><kbd>G</kbd> 跟随货物</button><button id="interact"><kbd>E</kbd> 交互</button><span class="toolbar-spacer"></span><button id="map" class="business-only" title="打开 Project Atlas 只读疆域"><kbd>M</kbd> 疆域</button><button id="history" class="technical-only">研究记录</button><button id="pause"><kbd>P</kbd> 暂停</button><button id="save">保存</button></div>
    </div>`;

  const elements = {};
  for (const id of ['world','energy','materials','research','tick','quality','proximity','device-panel','cargo-panel','workshop-panel','knowledge-panel','history-panel','preset','payload','message-type','proxy-id','timeout','variant','device-availability','execute','cancel','retry','protocol-output','build-cards','knowledge-list','world-log','notice','npc-dialogue','stats','view','follow','interact','map','history','pause','save','data-follow','machine-status','machine-state-label','machine-state-detail','interaction-prompt','interaction-name','interaction-action','interaction-key','cargo-capture-meta','cargo-content','cargo-follow','cargo-explode','cargo-knowledge','mode-steady','mode-burst','transport-live','mission-cargo-step','return-business','mode-description','open-business','brand-title','startup-status','startup-title','startup-detail','startup-render-state','startup-world-state','startup-actions','startup-retry','startup-return']) {
    elements[id] = document.getElementById(id);
  }
  let noticeTimer = null;
  let noticePriority = 0;
  let noticeExpiresAt = 0;
  let latestState = null;
  let onKnowledgeFocus = null;
  let deviceAvailable = false;
  let machineMode = 'idle';
  let viewMode = 'first';
  let experience = 'rover';
  let interactionSignature = '';
  const panels = ['device-panel','cargo-panel','workshop-panel','knowledge-panel','history-panel'];

  const builds = [
    {kind: 'relay', name: '中继塔', cost: 20, effect: '队列 +4 · 车辆 +1 · 运输时间 -0.4s'},
    {kind: 'capacitor', name: '电容阵列', cost: 25, effect: '能量上限 100 → 150'},
    {kind: 'archive', name: '研究档案架', cost: 30, effect: '新真实执行研究收益 1 → 2'}
  ];
  for (const build of builds) {
    const card = document.createElement('div');
    card.className = 'build-card';
    const title = document.createElement('b'); title.textContent = `${build.name} · ${build.cost} 材料`;
    const description = document.createElement('p'); description.textContent = build.effect;
    const button = document.createElement('button'); button.id = `build-${build.kind}`; button.textContent = `建设${build.name}`;
    card.append(title, description, button);
    elements['build-cards'].append(card);
  }

  for (const entry of registry.entries) {
    const button = document.createElement('button');
    button.className = 'knowledge-item';
    button.dataset.knowledgeId = entry.id;
    const title = document.createElement('span'); title.textContent = entry.title || entry.id;
    const detail = document.createElement('small');
    const world = entry.world_implementation_coverage;
    detail.textContent = `K: ${entry.engineering_coverage.state || 'registered'} / W: ${world.state || 'registered'} / P: ${entry.personal_coverage.state}`;
    button.append(title, detail);
    button.onclick = () => onKnowledgeFocus?.(entry.id);
    elements['knowledge-list'].append(button);
  }

  document.querySelectorAll('[data-close]').forEach(button => {
    button.onclick = () => { document.getElementById(button.dataset.close).hidden = true; elements.world.focus({preventScroll: true}); };
  });
  function openPanel(id) {
    for (const panel of panels) elements[panel].hidden = panel !== id;
  }
  function closePanels() {
    for (const panel of panels) elements[panel].hidden = true;
  }
  function togglePanel(id) {
    const shouldOpen = elements[id].hidden;
    closePanels();
    elements[id].hidden = !shouldOpen;
  }
  function openKnowledgeEntry(id) {
    openPanel('knowledge-panel');
    const button = [...elements['knowledge-list'].querySelectorAll('.knowledge-item')].find(item => item.dataset.knowledgeId === id);
    if (!button) return;
    elements['knowledge-list'].querySelectorAll('.knowledge-item').forEach(item => item.classList.remove('focused'));
    button.classList.add('focused');
    button.scrollIntoView({block: 'nearest', behavior: 'smooth'});
  }
  function notify(text, kind = 'info') {
    const priorities = {error: 4, real: 4, interaction: 4, research: 3, resource: 3, build: 3, manual_save: 3, hint: 2, info: 1, save: 1};
    const priority = priorities[kind] || 1;
    const now = performance.now();
    if (elements.notice.classList.contains('visible') && priority < noticePriority && now < noticeExpiresAt) return;
    const duration = priority >= 4 ? 6500 : priority === 3 ? 5000 : 3500;
    elements.notice.textContent = text;
    elements.notice.dataset.kind = kind;
    elements.notice.classList.add('visible');
    noticePriority = priority;
    noticeExpiresAt = now + duration;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      elements.notice.classList.remove('visible');
      noticePriority = 0;
      noticeExpiresAt = 0;
    }, duration);
  }
  function update(state, metrics, player) {
    latestState = state;
    const businessMode = state.mode !== 'technical_lab';
    document.body.dataset.mode = businessMode ? 'business' : 'technical_lab';
    const businessDescriptions = {
      rover: 'G0.5c-A · 从雾溪谷进入版本化 CTP 认知疆域',
      g04: 'G0.4 · 从一次云电脑操作理解真实软件',
      aurora: 'G0.6-B1.1 · Project Aurora · 先在这里生活，再决定想创造什么'
    };
    elements['mode-description'].textContent = businessMode
      ? businessDescriptions[experience]
      : '独立技术实验 · 与正常业务状态隔离';
    elements.energy.textContent = `${Math.floor(state.resources.energy)}/${state.resources.max_energy}`;
    elements.materials.textContent = Math.floor(state.resources.materials);
    elements.research.textContent = state.resources.research;
    elements.tick.textContent = state.tick;
    elements['npc-dialogue'].textContent = state.npc.dialogue;
    const qualityName = {performance: '流畅', balanced: '均衡', high: '清晰'}[metrics.quality] || '自定义';
    elements.stats.textContent = `${qualityName} ${metrics.pixel_ratio?.toFixed(2) || '1.00'}× · ${metrics.drawing_buffer?.width || 0}×${metrics.drawing_buffer?.height || 0} · ${metrics.webgl_renderer?.includes('SwiftShader') ? '软件渲染' : 'WebGL'}\n位置 ${player.x.toFixed(1)}, ${player.z.toFixed(1)} · 帧 ${metrics.average_frame_ms?.toFixed(1) || '--'}ms\n远端 ${state.remote.mode} · 队列 ${state.remote.queue}/${state.remote.queue_capacity} · 在途 ${state.remote.in_transit} · 库存 ${state.remote.stock}/${state.remote.stock_capacity} · 协议货物 ${state.protocol_objects.length}`;
    if (elements.variant.value !== state.selected_variant) elements.variant.value = state.selected_variant;
    elements.pause.innerHTML = state.paused ? '<kbd>P</kbd> 恢复' : '<kbd>P</kbd> 暂停';
    for (const mode of ['steady', 'burst']) {
      const button = elements[`mode-${mode}`];
      const active = state.remote.mode === mode;
      button.dataset.active = String(active);
      button.disabled = active;
      button.setAttribute('aria-pressed', String(active));
    }
    const blocked = {none: '运行正常', queue_full: '队列已满 · 生产背压', output_full: '交付区已满 · 等待回收'}[state.remote.blocked] || state.remote.blocked;
    const transportDetails = state.remote.mode === 'burst'
      ? {label: '批量运输', production: '1.2', regeneration: '0.20', yield: 4}
      : {label: '稳定运输', production: '2.4', regeneration: '0.50', yield: 3};
    elements['transport-live'].dataset.blocked = state.remote.blocked;
    elements['transport-live'].textContent = `${transportDetails.label} · ${blocked}\n待运 ${state.remote.queue}/${state.remote.queue_capacity} · 在途 ${state.remote.in_transit}/${state.remote.vehicle_capacity} · 库存 ${state.remote.stock}/${state.remote.stock_capacity}\n生产 ${transportDetails.production}s/单元 · 回能 ${transportDetails.regeneration}/秒 · 回收 ${transportDetails.yield} 材料/单元\n运输 ${Math.min(state.remote.travel_time_s, state.remote.transport_progress_s).toFixed(1)}/${state.remote.travel_time_s.toFixed(1)}s · 累计交付 ${state.remote.processed} · 真实货物 ${state.remote.real_shipments}`;
    for (const build of builds) {
      const button = document.getElementById(`build-${build.kind}`);
      const built = state.buildings.some(item => item.kind === build.kind);
      button.disabled = built;
      button.textContent = built ? `${build.name}已建成` : `建设${build.name}`;
    }
    elements['world-log'].replaceChildren();
    if (!state.protocol_objects.length) {
      elements['world-log'].textContent = '尚无真实协议货物。';
    } else {
      for (const object of [...state.protocol_objects].reverse()) {
        const row = document.createElement('div');
        row.textContent = `${object.presence === 'live_real_component' ? 'REAL LIVE' : 'HISTORY'} · ${object.request_id}\nserial=${object.serial} / ${object.input_size}B / ${object.segment_count}片 / ${object.variant}`;
        elements['world-log'].append(row);
      }
    }
  }
  function showCargo(response, object) {
    const result = response.result;
    if (!result) return;
    elements['cargo-capture-meta'].textContent = `请求 ${response.request_id}\n${object?.presence === 'historical_restored' ? '历史恢复 · 从原证据目录只读读取，本次未执行' : '本次实时执行 · 幂等恢复不重复计奖'}\n${result.execution_class} · ${response.source_variant}\nSerial ${result.message.serial} · 输入 ${result.input.size}B · ${result.segment_count} 片`;
    elements['cargo-content'].replaceChildren();
    elements['cargo-explode'].textContent = '拆解货物结构';
    for (const segment of result.segments) {
      const proxySize = segment.frame_size - segment.proxy_data_len;
      const ctpSize = segment.has_ctp_header ? segment.proxy_data_len - segment.payload_size : 0;
      const payloadStart = proxySize + ctpSize;
      const card = document.createElement('section'); card.className = 'segment-card cargo-structure';
      const heading = document.createElement('h4'); heading.textContent = `货物 #${segment.index} · ${segment.index === 0 ? '首片' : '后续片'} · ${segment.frame_size}B`;
      card.append(heading);
      const rows = [
        ['Proxy Header', `[0, ${proxySize}) · ${proxySize}B`, 'proxy'],
        ...(segment.has_ctp_header ? [['CTP Header', `[${proxySize}, ${payloadStart}) · ${ctpSize}B`, 'ctp']] : []),
        ['Payload', `帧内 [${payloadStart}, ${segment.frame_size}) · ${segment.payload_size}B`, 'payload'],
        ['应用负载偏移', `[${segment.payload_offset}, ${segment.payload_offset + segment.payload_size})`, 'offset']
      ];
      for (const [name, value, className] of rows) {
        const row = document.createElement('div'); row.className = `structure-row ${className}`;
        const label = document.createElement('span'); label.textContent = name;
        const data = document.createElement('code'); data.textContent = value;
        row.append(label, data); card.append(row);
      }
      if (!segment.has_ctp_header) {
        const note = document.createElement('p'); note.textContent = '本片没有重复 CTP Header；不能按首片结构解释。'; card.append(note);
      }
      const details = document.createElement('details'); details.className = 'hex-details';
      const summary = document.createElement('summary'); summary.textContent = '深入检查真实 HEX 与证据文件';
      const code = document.createElement('code');
      const hex = segment.frame_hex || '';
      code.textContent = hex.length > 256 ? `${hex.slice(0, 128)} … ${hex.slice(-128)}` : hex;
      const evidence = document.createElement('small'); evidence.textContent = segment.frame_file;
      details.append(summary, code, evidence); card.append(details);
      elements['cargo-content'].append(card);
    }
    const evidence = document.createElement('p'); evidence.className = 'evidence-line';
    evidence.textContent = `真实证据目录\n${response.evidence?.directory || object?.evidence_directory || '见原始响应'}`;
    elements['cargo-content'].append(evidence);
  }
  function showResponse(response) {
    elements['protocol-output'].replaceChildren();
    const summary = document.createElement('div');
    summary.className = `response-summary ${response.status}`;
    const title = document.createElement('b');
    const outcomeUnknown = response.process?.model === 'response_recovery_exhausted_outcome_unknown';
    title.textContent = outcomeUnknown ? '真实结果尚未取回 · 世界未收货' : response.status === 'succeeded' ? '真实货物已生成' : response.status === 'timeout' ? '真实请求超时' : response.status === 'cancelled' ? '请求已取消' : '本次未生成货物';
    const meta = document.createElement('span');
    meta.textContent = `${response.status}${response.idempotent_replay ? ' · 幂等重放，未重复执行' : ''} · exit ${response.process.exit_code ?? '--'} · ${response.process.duration_ms ?? '--'}ms`;
    summary.append(title, meta);
    elements['protocol-output'].append(summary);
    if (response.error) {
      const error = document.createElement('p'); error.className = 'response-error'; error.textContent = response.error; elements['protocol-output'].append(error);
    }
    if (response.result) {
      const result = response.result;
      const cards = document.createElement('div'); cards.className = 'cargo-metrics';
      for (const [label, value] of [['输入', `${result.input.size} B`], ['真实分片', `${result.segment_count}`], ['Serial', result.message.serial]]) {
        const card = document.createElement('div'); const small = document.createElement('small'); const strong = document.createElement('b');
        small.textContent = label; strong.textContent = value; card.append(small, strong); cards.append(card);
      }
      elements['protocol-output'].append(cards);
      for (const segment of result.segments) {
        const card = document.createElement('section'); card.className = 'segment-card';
        const heading = document.createElement('h4'); heading.textContent = `货物 #${segment.index} · ${segment.frame_size} B`;
        const structure = document.createElement('p'); structure.textContent = `${segment.index === 0 ? '首片：Proxy Header + CTP Header + Payload' : '后续片：Proxy Header + Payload（无重复 CTP Header）'}`;
        const offsets = document.createElement('small'); offsets.textContent = `Payload ${segment.payload_size}B · 偏移 ${segment.payload_offset} · Proxy body ${segment.proxy_data_len}B`;
        card.append(heading, structure, offsets);
        if (segment.frame_hex) {
          const details = document.createElement('details'); details.className = 'hex-details';
          const summary = document.createElement('summary'); summary.textContent = '深入检查原始字节与证据';
          const hex = segment.frame_hex;
          const visible = hex.length > 256 ? `${hex.slice(0, 128)} … ${hex.slice(-128)}` : hex;
          const code = document.createElement('code'); code.textContent = visible;
          const evidence = document.createElement('small'); evidence.textContent = segment.frame_file;
          details.append(summary, code, evidence); card.append(details);
        }
        elements['protocol-output'].append(card);
      }
      const provenance = document.createElement('p'); provenance.className = 'evidence-line';
      provenance.textContent = `${result.execution_class} · ${result.component}\n${response.evidence.directory}`;
      elements['protocol-output'].append(provenance);
    }
  }
  function refreshAvailability() {
    elements['device-availability'].textContent = deviceAvailable ? '设备已锁定：本次将调用真实 C++ 组件。' : '加工台未锁定：回到第一人称，靠近并将准星对准设备。';
  }
  const startupControlIds = ['quality','return-business','open-business','view','follow','data-follow','interact','map','history','pause','save'];
  function setStartupControlsEnabled(enabled) {
    for (const id of startupControlIds) {
      if (elements[id]) elements[id].disabled = !enabled;
    }
    for (const region of document.querySelectorAll('.hud > *:not(#startup-status)')) region.inert = !enabled;
    elements.world.tabIndex = enabled ? 0 : -1;
  }
  function setStartupStatus(phase) {
    const presentation = {
      renderer: ['正在初始化图形环境', '正在创建 WebGL 渲染器；此时尚未启动世界或恢复存档。', '渲染：初始化中', '世界：尚未启动'],
      resources: ['正在准备场景与人物', '图形环境已创建，正在准备当前场景与人物资源。', '渲染：已初始化', '世界：等待启动'],
      world: ['正在启动世界', '正在启动世界 Worker、恢复存档并等待首个快照。', '渲染：已初始化', '世界：初始化中'],
      first_snapshot: ['世界已响应，正在绘制首帧', '已收到世界快照；完成人物资源加载和首次成功绘制后才可正常操作。', '渲染：等待首帧', '世界：已响应'],
      ready: ['可以开始探索', '世界、人物资源与首帧渲染均已就绪。', '渲染：正常', '世界：运行中']
    }[phase] || ['正在准备世界', '请稍候。', '渲染：等待', '世界：等待'];
    const [title, detail, renderState, worldState] = presentation;
    elements['startup-title'].textContent = title;
    elements['startup-detail'].textContent = detail;
    elements['startup-render-state'].textContent = renderState;
    elements['startup-world-state'].textContent = worldState;
    elements['startup-status'].dataset.phase = phase;
    elements['startup-status'].hidden = phase === 'ready';
    elements['startup-actions'].hidden = true;
    document.body.dataset.startup = phase;
    window.__startupStatus = {phase, title, detail, renderState, worldState};
    setStartupControlsEnabled(phase === 'ready');
  }
  function showStartupFailure({stage = 'renderer', error = null, worldStarted = false} = {}) {
    const rendererFailure = stage === 'renderer';
    const resourceFailure = stage === 'resources';
    const title = rendererFailure ? '无法启动三维画面' : resourceFailure ? '人物资源未能加载' : '世界初始化未完成';
    const detail = rendererFailure
      ? '浏览器无法创建 WebGL 图形上下文。可能是浏览器设置、企业策略、显卡驱动或远程浏览环境禁用了 WebGL。世界尚未启动，存档没有被恢复或覆盖。'
      : resourceFailure
        ? '世界仍在运行，但人物图片没有成功加载。本次不会标记为可正常试玩；可以重试，或返回项目说明。'
        : '世界 Worker 未能在限定时间内提供有效快照。请重试；已有存档不会被本次失败主动清除。';
    elements['startup-title'].textContent = title;
    elements['startup-detail'].textContent = detail;
    elements['startup-render-state'].textContent = rendererFailure ? '渲染：不可用' : '渲染：已初始化';
    elements['startup-world-state'].textContent = worldStarted ? '世界：部分功能不可用' : '世界：未启动';
    elements['startup-status'].dataset.phase = 'failed';
    elements['startup-status'].hidden = false;
    elements['startup-actions'].hidden = false;
    document.body.dataset.startup = 'failed';
    window.__gameReady = false;
    window.__startupStatus = {
      phase: 'failed', stage, title, detail,
      renderState: rendererFailure ? 'unavailable' : 'initialized',
      worldState: worldStarted ? 'degraded' : 'not_started',
      error: error ? String(error.message || error) : null
    };
    setStartupControlsEnabled(false);
    elements['startup-retry'].onclick = () => location.reload();
    elements['startup-return'].onclick = () => {
      const destination = location.pathname.includes('/play/')
        ? new URL('../', location.href)
        : new URL('https://smallmonkeyas.github.io/explorable-software/');
      location.assign(destination.href);
    };
    elements['startup-retry'].focus({preventScroll: true});
  }
  setStartupControlsEnabled(false);
  return {
    elements,
    openPanel,
    openKnowledgeEntry,
    closePanels,
    togglePanel,
    notify,
    update,
    showCargo,
    showResponse,
    setStartupStatus,
    showStartupFailure,
    setBusinessExperience(value) {
      experience = ['g04', 'rover', 'aurora'].includes(value) ? value : 'rover';
      document.body.dataset.experience = experience;
      document.body.dataset.mode = 'business';
      const descriptions = {
        rover: 'G0.5c-A · 从雾溪谷进入版本化 CTP 认知疆域',
        g04: 'G0.4 · 从一次云电脑操作理解真实软件',
        aurora: 'G0.6-B1.1 · Project Aurora · 先在这里生活，再决定想创造什么'
      };
      elements['mode-description'].textContent = descriptions[experience];
      const titles = {
        rover: '雾溪谷研究站 <b>07</b>',
        g04: '远程观测研究室 <b>07</b>',
        aurora: '林间居所 <b>AURORA</b>'
      };
      elements['brand-title'].innerHTML = titles[experience];
      elements['return-business'].textContent = experience === 'rover' ? '← 返回雾溪谷研究站' : experience === 'aurora' ? '← 返回林间居所' : '← 返回远程观测';
      elements['open-business'].textContent = experience === 'aurora' ? '居所' : experience === 'rover' ? '云电脑终端' : '云电脑终端';
    },
    setBusy(busy, cancellable = false) {
      elements.execute.disabled = busy || !deviceAvailable;
      elements.cancel.disabled = !busy || !cancellable;
      elements.cancel.textContent = busy && !cancellable ? '预检中…' : '取消请求';
    },
    setDeviceAvailable(available) {
      if (deviceAvailable === available) return;
      deviceAvailable = available;
      refreshAvailability();
    },
    setMachineStatus(mode) {
      if (machineMode === mode) return;
      machineMode = mode;
      const [title, detail] = MACHINE_STATES[mode] || MACHINE_STATES.idle;
      elements['machine-status'].dataset.mode = mode;
      elements['machine-state-label'].textContent = title;
      elements['machine-state-detail'].textContent = detail;
    },
    setViewMode(mode) {
      if (viewMode === mode) return;
      viewMode = mode;
      interactionSignature = '';
    },
    setInteraction(target, busy) {
      const signature = `${viewMode}/${target?.name || ''}/${busy}`;
      if (signature === interactionSignature) return;
      interactionSignature = signature;
      const overhead = viewMode === 'overhead';
      elements['interaction-prompt'].dataset.view = viewMode;
      elements['interaction-prompt'].classList.toggle('targeted', Boolean(target));
      elements['interaction-key'].textContent = overhead ? '双击' : 'E';
      elements['interaction-name'].textContent = target ? target.name : overhead ? '俯视操作' : '寻找可交互设施';
      elements['interaction-action'].textContent = target
        ? `${busy ? '真实请求进行中' : target.action} · ${overhead ? '双击' : '按 E'}`
        : overhead ? '双击设施、货物或知识节点；动作仍受距离校验' : '靠近并将中央准星对准设备';
      elements.proximity.textContent = target ? `附近：${target.name}` : '';
    },
    pulseInteraction(target) {
      elements['interaction-prompt'].classList.remove('pulse');
      void elements['interaction-prompt'].offsetWidth;
      elements['interaction-prompt'].classList.add('pulse');
      if (target === 'device') {
        elements['machine-status'].classList.remove('acknowledged');
        void elements['machine-status'].offsetWidth;
        elements['machine-status'].classList.add('acknowledged');
      }
    },
    pulseResource(resource, amount) {
      const chip = elements[resource]?.closest('.chip');
      if (!chip) return;
      const color = amount >= 0 ? 'rgba(112, 239, 184, .85)' : 'rgba(239, 164, 104, .85)';
      chip.animate([
        {transform: 'scale(1)', borderColor: color},
        {transform: 'scale(1.08)', borderColor: color, offset: 0.45},
        {transform: 'scale(1)', borderColor: ''}
      ], {duration: 420, easing: 'ease-out'});
    },
    flyResource(resource, amount, start, end) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const particle = document.createElement('span');
      particle.className = `resource-fly ${resource}`;
      particle.textContent = `${{energy: '能量', materials: '材料', research: '研究'}[resource]} +${amount}`;
      particle.style.left = `${start.x}px`;
      particle.style.top = `${start.y}px`;
      document.querySelector('.hud').append(particle);
      const dx = end.x - start.x, dy = end.y - start.y;
      const animation = particle.animate([
        {transform: 'translate(-50%, -50%) scale(.72)', opacity: 0.25},
        {transform: `translate(calc(-50% + ${dx * 0.72}px), calc(-50% + ${dy * 0.72 - 30}px)) scale(1)`, opacity: 1, offset: 0.72},
        {transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.55)`, opacity: 0}
      ], {duration: 720, easing: 'cubic-bezier(.2,.7,.2,1)'});
      animation.onfinish = () => particle.remove();
    },
    markCargoCaptured() {
      elements['mission-cargo-step'].textContent = '✓ 第一票货物已捕获：可近景拆解、跟随或打开关联知识';
      elements['mission-cargo-step'].classList.add('complete');
    },
    setKnowledgeFocus(callback) { onKnowledgeFocus = callback; },
    get latestState() { return latestState; },
    get machineMode() { return machineMode; }
  };
}
