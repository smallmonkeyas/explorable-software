import {GUEST_TOOL_KNOWLEDGE_ID} from './guest_tool_model.js';

function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function createAuroraUi({
  onAction = () => {},
  onResearch = () => {},
  onInstall = () => {},
  onOpenSource = () => {},
  onCollect = () => {},
  onClose = () => {}
} = {}) {
  const root = element('aside', 'drawer aurora-panel');
  root.id = 'aurora-panel';
  root.hidden = true;
  root.setAttribute('aria-label', '林间居所');
  root.innerHTML = `
    <div class="panel-heading aurora-heading">
      <div><span class="eyebrow">PROJECT AURORA · A LIVING PLACE</span><h2>林间居所</h2><p>林澜，32 岁 · 系统研究员</p></div>
      <button class="close" id="aurora-close" aria-label="关闭居所面板">×</button>
    </div>
    <div class="aurora-tabs" role="tablist" aria-label="居所视图">
      <button id="aurora-tab-moment" data-tab="moment" role="tab">此刻</button>
      <button id="aurora-tab-research" data-tab="research" role="tab">一起研究</button>
      <button id="aurora-tab-shelf" data-tab="shelf" role="tab">书架</button>
    </div>
    <section id="aurora-view-moment" class="aurora-view" data-view="moment">
      <div class="aurora-presence"><span class="aurora-avatar">林</span><div><b id="aurora-activity">正在读《河谷植物志》</b><p id="aurora-dialogue"></p></div></div>
      <p class="aurora-own-goal" id="aurora-own-goal"></p>
      <div id="aurora-invitation" class="aurora-invitation" hidden>
        <b>林澜邀请你喝杯茶</b><p>可以接受，也可以拒绝。她的日程和你的自由都不受影响。</p>
        <div class="actions"><button class="primary" id="aurora-accept">一起坐坐</button><button id="aurora-decline">这次先不了</button></div>
      </div>
      <div class="aurora-life-grid">
        <button id="aurora-tea"><b>喝一杯茶</b><small>不需要先完成任务</small></button>
        <button id="aurora-plant"><b>照料窗边植物</b><small>帮一点忙，而不是接管她的目标</small></button>
        <button id="aurora-light"><b>调暗灯光</b><small>暖光 / 明亮 / 柔和暗光</small></button>
        <button id="aurora-rest"><b>在窗边休息</b><small>允许自己暂时没有产出</small></button>
      </div>
      <div class="actions aurora-social-actions"><button id="aurora-talk">和林澜聊聊</button><button id="aurora-listen">听她讲讲最近的烦恼</button></div>
      <p class="hint">三维场景中也可接近茶桌、植物、落地灯、躺椅与研究桌，按 E 互动。</p>
    </section>
    <section id="aurora-view-research" class="aurora-view" data-view="research" hidden>
      <div id="aurora-research-locked" class="aurora-empty"><h3>这里没有待办清单</h3><p>只有你想了解林澜的烦恼时，研究才会开始。</p><button id="aurora-research-opt-in">我愿意听听</button></div>
      <div id="aurora-research-content" hidden>
        <div class="aurora-question"><span class="eyebrow">VOLUNTARY ENGINEERING QUESTION</span><h3>迟到的应答，会让同一篇野外笔记归档两次吗？</h3><p>这是合成归档业务的非幂等追加，不是 V4.0 file.write 的接口语义；等待超时没有取消原请求。比较“换新请求 ID 重放”与“保留原请求身份，先查询并允许 UNKNOWN”。</p></div>
        <label class="aurora-hypothesis" for="aurora-hypothesis"><span>你的假设（会绑定到本次执行）</span><textarea id="aurora-hypothesis" rows="3" maxlength="1000">如果原请求之后仍会追加，那么超时后换新请求 ID 可能造成重复归档。</textarea></label>
        <div class="actions"><button class="primary" id="aurora-run">运行同一虚拟时间线</button><button id="aurora-source">查看模型与 V4.0 只读证据</button></div>
        <p class="aurora-boundary">可执行假设模型 · V4.0 五份文档已完整审阅，但工程验收未执行。不调用 Guest Tool Executor、生产 CTP、外部进程或真实系统。</p>
        <div id="aurora-research-empty" class="aurora-empty"><p>尚未运行。结论将由实际合成事件流计算，而不是预先写成一个 PASS。</p></div>
        <div id="aurora-results" hidden>
          <div class="aurora-comparison">
            <article><span>策略 A · 新 ID 重放</span><b id="aurora-a-effects">—</b><small id="aurora-a-requests">—</small></article>
            <article><span>策略 B · 原 ID 查询</span><b id="aurora-b-effects">—</b><small id="aurora-b-unknown">—</small></article>
          </div>
          <p class="aurora-finding" id="aurora-finding"></p>
          <details class="aurora-events"><summary>查看两条实际合成事件流</summary><div id="aurora-event-streams"></div></details>
          <section class="aurora-create"><span class="eyebrow">CREATE IN THE SAME WORLD</span><h3>守候归档器</h3><p>保留原请求身份，先查询，再决定是否继续等待。创造后：首篇植物志入架；既有运输库存达到 4 时保持生产进度，在途运输与回收仍继续。</p><button class="primary" id="aurora-install">创造并接入世界</button><small>只改变游戏业务状态，不修改现实工程。</small></section>
        </div>
        <p class="hint" id="aurora-record-count"></p>
      </div>
    </section>
    <section id="aurora-view-shelf" class="aurora-view" data-view="shelf" hidden>
      <div class="aurora-shelf-goal"><h3>林澜自己的植物志</h3><p id="aurora-shelf-progress"></p><small>玩家可以帮助，但不能替她宣称完成。</small></div>
      <div id="aurora-pages" class="aurora-pages"></div>
      <section class="aurora-transport"><h3>同一世界的运输业务</h3><p id="aurora-transport-state"></p><button id="aurora-collect">回收一次运输库存</button><small>回收会让库存下降；守候归档器随后允许生产恢复。</small></section>
    </section>
    <div class="aurora-memory"><span>共同经历</span><p id="aurora-memories">你们还没有共同经历。安静待着也算一种开始。</p></div>
  `;
  document.querySelector('.hud').append(root);
  const byId = id => root.querySelector(`#${id}`);
  let activeTab = 'moment';
  let active = false;
  let latestState = null;
  let resultSignature = '';
  let pageSignature = '';
  const tabs = [...root.querySelectorAll('[data-tab]')];

  function showTab(tab) {
    activeTab = ['moment', 'research', 'shelf'].includes(tab) ? tab : 'moment';
    for (const button of tabs) {
      const selected = button.dataset.tab === activeTab;
      button.setAttribute('aria-selected', String(selected));
      button.dataset.active = String(selected);
    }
    for (const view of root.querySelectorAll('.aurora-view')) view.hidden = view.dataset.view !== activeTab;
  }
  function open(tab = activeTab) {
    if (!active) return;
    root.hidden = false;
    showTab(tab);
  }
  function close() {
    if (root.hidden) return;
    root.hidden = true;
    onClose();
  }
  function renderEvents(experiment) {
    const streams = byId('aurora-event-streams');
    streams.replaceChildren();
    for (const [id, world] of Object.entries(experiment.worlds)) {
      const section = element('section');
      section.append(element('h4', '', `${id} · ${world.label}`));
      const list = element('ol');
      for (const event of world.events) {
        const item = element('li', '', `t${event.tick} ${event.type} · ${event.requestId || event.semanticKey || event.callerOutcome || ''}`);
        item.title = `event=${event.eventId}; parents=${event.causalEventIds.join(', ') || 'none'}`;
        list.append(item);
      }
      section.append(list);
      streams.append(section);
    }
  }
  function update(state, isActive) {
    active = isActive;
    latestState = state;
    root.hidden = !active || root.hidden;
    if (!state?.aurora) return;
    const aurora = state.aurora;
    byId('aurora-activity').textContent = `林澜正在${aurora.npc.activityLabel}`;
    byId('aurora-dialogue').textContent = aurora.npc.dialogue;
    byId('aurora-own-goal').textContent = `她自己的目标：${aurora.ownGoal.title} · 草稿 ${aurora.ownGoal.draftCount} 篇 · 自主养护 ${aurora.ownGoal.careSessions} 次`;
    byId('aurora-invitation').hidden = aurora.invitation.status !== 'offered';
    byId('aurora-light').querySelector('b').textContent = {warm: '调成明亮灯光', bright: '调成柔和暗光', dim: '调成温暖灯光'}[aurora.life.light];
    byId('aurora-research-locked').hidden = aurora.research.heard;
    byId('aurora-research-content').hidden = !aurora.research.heard;
    byId('aurora-record-count').textContent = `已保留 ${aurora.research.records.length}/8 次有界执行 · 当前选择 ${aurora.research.selectedExperimentId || '无'}`;
    const selected = aurora.research.records.find(record => record.experiment.experimentId === aurora.research.selectedExperimentId);
    byId('aurora-results').hidden = !selected;
    byId('aurora-research-empty').hidden = Boolean(selected);
    if (selected) {
      const experiment = selected.experiment;
      const signature = `${experiment.experimentId}/${aurora.research.records.length}`;
      if (signature !== resultSignature) {
        resultSignature = signature;
        byId('aurora-a-effects').textContent = `${experiment.worlds.A.metrics.appendSideEffects} 次追加`;
        byId('aurora-a-requests').textContent = `${experiment.worlds.A.metrics.requestSubmissions} 个请求 · ${experiment.worlds.A.metrics.duplicateSemanticKeyAppends} 次重复语义键`;
        byId('aurora-b-effects').textContent = `${experiment.worlds.B.metrics.appendSideEffects} 次追加`;
        byId('aurora-b-unknown').textContent = `${experiment.worlds.B.metrics.requestSubmissions} 个请求 · ${experiment.worlds.B.metrics.unknownOutcomes} 次 UNKNOWN`;
        byId('aurora-finding').textContent = experiment.comparison.naiveReplaySafetyClaimFalsified
          ? '这条时间线否定了“超时后换新 ID 重放是安全的”。它没有证明 V4.0 或真实 CTP 已正确实现。'
          : '这组参数没有形成完整反例；请检查实际事件流，不要改写成预期结论。';
        byId('aurora-finding').dataset.observed = String(experiment.comparison.naiveReplaySafetyClaimFalsified);
        renderEvents(experiment);
      }
      byId('aurora-install').disabled = aurora.creation.installed || !experiment.comparison.naiveReplaySafetyClaimFalsified;
      byId('aurora-install').textContent = aurora.creation.installed ? '守候归档器已接入世界' : '创造并接入世界';
    }
    byId('aurora-shelf-progress').textContent = `进度 ${(aurora.ownGoal.progress * 100).toFixed(1)}% · ${aurora.ownGoal.draftCount} 篇草稿；这些活动由林澜自己的日程推进。`;
    const nextPageSignature = JSON.stringify(aurora.journalPages.map(page => page.pageId));
    if (nextPageSignature !== pageSignature) {
      pageSignature = nextPageSignature;
      const pages = byId('aurora-pages');
      pages.replaceChildren();
      if (!aurora.journalPages.length) {
        const empty = element('div', 'aurora-empty', '书架暂时还空着。你可以继续生活，也可以自愿帮助她解决归档问题。');
        pages.append(empty);
      } else {
        for (const page of aurora.journalPages) {
          const article = element('article', 'aurora-page');
          article.dataset.pageId = page.pageId;
          article.append(element('span', 'eyebrow', 'ARCHIVED · ONE OBSERVED APPEND'), element('h3', '', page.title), element('p', '', page.content), element('small', '', `来源执行 ${page.sourceExperimentId} · tick ${page.archivedTick}`));
          pages.append(article);
        }
      }
    }
    const holding = state.remote.production_holding === true;
    byId('aurora-transport-state').textContent = `库存 ${state.remote.stock}/${state.remote.stock_capacity} · 队列 ${state.remote.queue} · 在途 ${state.remote.in_transit} · ${holding ? '守候归档器正在保持生产进度' : '生产按既有规则运行'}`;
    byId('aurora-transport-state').dataset.holding = String(holding);
    byId('aurora-collect').disabled = state.remote.stock <= 0;
    const memories = aurora.sharedMemories.slice(-3).reverse().map(memory => memory.text);
    byId('aurora-memories').textContent = memories.length ? memories.join('\n') : '你们还没有共同经历。安静待着也算一种开始。';
  }

  byId('aurora-close').onclick = close;
  for (const button of tabs) button.onclick = () => showTab(button.dataset.tab);
  byId('aurora-accept').onclick = () => onAction('accept_invitation');
  byId('aurora-decline').onclick = () => onAction('decline_invitation');
  byId('aurora-tea').onclick = () => onAction('drink_tea');
  byId('aurora-plant').onclick = () => onAction('care_plant');
  byId('aurora-light').onclick = () => {
    const current = latestState?.aurora.life.light || 'warm';
    onAction('set_light', {warm: 'bright', bright: 'dim', dim: 'warm'}[current]);
  };
  byId('aurora-rest').onclick = () => onAction('rest');
  byId('aurora-talk').onclick = () => onAction('talk');
  const listen = () => {onAction('listen_research'); showTab('research');};
  byId('aurora-listen').onclick = listen;
  byId('aurora-research-opt-in').onclick = listen;
  byId('aurora-run').onclick = () => onResearch(byId('aurora-hypothesis').value);
  byId('aurora-source').onclick = () => onOpenSource(GUEST_TOOL_KNOWLEDGE_ID);
  byId('aurora-install').onclick = () => onInstall();
  byId('aurora-collect').onclick = () => onCollect();

  return {
    element: root,
    open,
    close,
    showTab,
    update,
    isOpen: () => !root.hidden,
    focus: () => byId('aurora-close').focus({preventScroll: true}),
    getDebugState: () => ({
      open: !root.hidden,
      activeTab,
      selectedExperimentId: latestState?.aurora.research.selectedExperimentId || null,
      renderedEvents: byId('aurora-event-streams').querySelectorAll('li').length,
      renderedPages: byId('aurora-pages').querySelectorAll('[data-page-id]').length
    })
  };
}
