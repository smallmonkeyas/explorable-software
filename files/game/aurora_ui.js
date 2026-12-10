import {GUEST_TOOL_KNOWLEDGE_ID} from './guest_tool_model.js';
import {LINLAN_OUTFITS, resolveLinlanAppearance} from './aurora_characters.js';

const LINLAN_DEFAULT_URL = LINLAN_OUTFITS.new_chinese_life.url;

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
  onNavigate = () => {},
  onCancelMove = () => {},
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
      <div class="aurora-presence">
        <div class="aurora-portrait-frame"><img id="aurora-portrait" src="${LINLAN_DEFAULT_URL}" alt="原创虚构成年女性系统研究员林澜" draggable="false"></div>
        <div><span class="eyebrow">LIN LAN · HERE ON HER OWN TERMS</span><b id="aurora-activity">正在读《河谷植物志》</b><small class="aurora-outfit" id="aurora-outfit">新中式生活装 · 由她的日程选择</small><p id="aurora-dialogue"></p></div>
      </div>
      <p class="aurora-own-goal" id="aurora-own-goal"></p>
      <div id="aurora-invitation" class="aurora-invitation" hidden>
        <b id="aurora-invitation-title">林澜邀请你喝杯茶</b><p id="aurora-invitation-copy">可以接受，也可以拒绝。她的日程和你的自由都不受影响。</p>
        <div class="actions" id="aurora-invitation-response"><button class="primary" id="aurora-accept">走到她身边，一起坐坐</button><button id="aurora-decline">走过去告诉她，这次先不了</button></div>
        <div class="actions" id="aurora-shared-choices" hidden><button class="primary" id="aurora-choose-page">聊聊这页新记录</button><button class="primary" id="aurora-choose-chat">随意聊一会儿</button><button id="aurora-choose-quiet">安静相处</button></div>
        <p id="aurora-shared-progress" class="aurora-shared-progress" hidden></p>
      </div>
      <div class="aurora-life-grid">
        <button id="aurora-tea"><b>喝一杯茶</b><small>走到茶桌旁，不需要先完成任务</small></button>
        <button id="aurora-plant"><b>照料窗边植物</b><small>走到蕨类旁，帮一点忙</small></button>
        <button id="aurora-light"><b>调暗灯光</b><small>走到落地灯旁切换暖光</small></button>
        <button id="aurora-rest"><b>在窗边休息</b><small>走到躺椅旁，允许自己没有产出</small></button>
        <button id="aurora-garden"><b>看看小花园</b><small>沿木平台走过去，看看新开了什么</small></button>
        <button id="aurora-overlook"><b>去晚风长椅</b><small>到屋外坐一会儿，没有任务计时</small></button>
      </div>
      <div class="actions aurora-social-actions"><button id="aurora-talk">走到林澜身边聊聊</button><button id="aurora-listen">走近她，听听最近的烦恼</button></div>
      <p class="hint">直接点击三维场景中的地面、人物或设施也可以移动与互动。点击新目标会替换旧目标。</p>
    </section>
    <section id="aurora-view-research" class="aurora-view" data-view="research" hidden>
      <div id="aurora-research-locked" class="aurora-empty"><h3>这里没有待办清单</h3><p>只有你想了解林澜的烦恼时，研究才会开始。</p><button id="aurora-research-opt-in">走到她身边，我愿意听听</button></div>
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
          <section class="aurora-create"><span class="eyebrow">CREATE IN THE SAME WORLD</span><h3>守候归档器</h3><p>保留原请求身份，先查询，再决定是否继续等待。创造后：草稿进入同一书桌的真实模型任务队列，只有完成事件才能生成植物志页面；既有运输库存达到 4 时保持生产进度。</p><button class="primary" id="aurora-install">创造并接入世界</button><small>只改变游戏业务状态，不修改现实工程。</small></section>
        </div>
        <p class="hint" id="aurora-record-count"></p>
      </div>
    </section>
    <section id="aurora-view-shelf" class="aurora-view" data-view="shelf" hidden>
      <div class="aurora-shelf-goal"><h3>林澜自己的植物志</h3><p id="aurora-shelf-progress"></p><small>玩家可以帮助，但不能替她宣称完成。</small></div>
      <section class="aurora-drafts"><h3>草稿与书桌任务</h3><p>协助会复用原请求身份；取消等待期间，书桌仍被原任务占用。</p><div id="aurora-drafts"></div></section>
      <div id="aurora-pages" class="aurora-pages"></div>
      <section class="aurora-transport"><h3>同一世界的运输业务</h3><p id="aurora-transport-state"></p><button id="aurora-collect">走到运输台并回收一次库存</button><small>到达后才会回收；守候归档器随后允许生产恢复。</small></section>
    </section>
    <div class="aurora-memory"><span>共同经历</span><p id="aurora-memories">你们还没有共同经历。安静待着也算一种开始。</p></div>
  `;
  const welcome = element('section', 'aurora-welcome');
  welcome.id = 'aurora-welcome';
  welcome.hidden = true;
  welcome.setAttribute('aria-label', '欢迎来到林间居所');
  welcome.innerHTML = `
    <button class="aurora-welcome-dismiss" id="aurora-welcome-dismiss" aria-label="收起迎宾卡">×</button>
    <img id="aurora-welcome-portrait" src="${LINLAN_DEFAULT_URL}" alt="原创虚构角色林澜的新中式生活装全身立绘" draggable="false">
    <div class="aurora-welcome-copy">
      <span class="eyebrow">EVENING AT THE FOREST HOME</span>
      <h2>先随意走走，不必完成任务</h2>
      <p id="aurora-welcome-dialogue">窗边的蕨类刚展开新叶。林澜在这里过自己的生活。</p>
      <div class="aurora-welcome-actions"><button class="primary" id="aurora-welcome-talk">去找林澜</button><button id="aurora-welcome-garden">去花园看看</button></div>
      <button class="aurora-welcome-note" id="aurora-welcome-invitation" hidden>林澜刚温好茶了 · 走过去回应她</button>
      <small><span class="desktop-only">单击移动 · 拖拽环绕 · 滚轮缩放 · 右键取消</span><span class="touch-only">轻触移动 · 滑动环绕 · 双指缩放</span></small>
    </div>`;
  const navigation = element('section', 'aurora-navigation-status');
  navigation.id = 'aurora-navigation-status';
  navigation.hidden = true;
  navigation.setAttribute('role', 'status');
  navigation.innerHTML = `<span class="aurora-navigation-dot"></span><div><b id="aurora-navigation-title">准备出发</b><small id="aurora-navigation-detail">点击地面选择目的地</small></div><button id="aurora-cancel-move">取消移动</button>`;
  document.querySelector('.hud').append(welcome, root, navigation);
  const byId = id => document.getElementById(id);
  let activeTab = 'moment';
  let active = false;
  let welcomeDismissed = false;
  let latestState = null;
  let resultSignature = '';
  let pageSignature = '';
  let draftSignature = '';
  let navigationState = {status: 'idle', title: '', detail: ''};
  const tabs = [...root.querySelectorAll('[data-tab]')];

  function showTab(tab) {
    activeTab = ['moment', 'research', 'shelf'].includes(tab) ? tab : 'moment';
    if (activeTab !== 'moment') root.dataset.encounter = 'false';
    for (const button of tabs) {
      const selected = button.dataset.tab === activeTab;
      button.setAttribute('aria-selected', String(selected));
      button.dataset.active = String(selected);
    }
    for (const view of root.querySelectorAll('.aurora-view')) view.hidden = view.dataset.view !== activeTab;
  }
  function open(tab = activeTab, encounter = false) {
    if (!active) return;
    root.hidden = false;
    root.dataset.encounter = String(encounter && tab === 'moment');
    welcome.hidden = true;
    showTab(tab);
    if (encounter && tab === 'moment') root.scrollTop = 0;
  }
  function close() {
    if (!root.hidden) root.hidden = true;
    if (active) welcome.hidden = welcomeDismissed;
    onClose();
  }
  function setNavigationStatus(next = {}) {
    navigationState = {status: 'idle', title: '', detail: '', ...next};
    navigation.hidden = !active || navigationState.status === 'idle';
    navigation.dataset.status = navigationState.status;
    byId('aurora-navigation-title').textContent = navigationState.title || '自由探索';
    byId('aurora-navigation-detail').textContent = navigationState.detail || '';
    byId('aurora-cancel-move').hidden = navigationState.status !== 'moving';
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
    const wasActive = active;
    active = isActive;
    latestState = state;
    if (!active) {
      root.hidden = true;
      welcome.hidden = true;
      navigation.hidden = true;
    } else if (!wasActive) {
      welcome.hidden = welcomeDismissed || !root.hidden;
      if (navigationState.status !== 'idle') navigation.hidden = false;
    }
    if (!state?.aurora) return;
    const aurora = state.aurora;
    const invitationVisible = ['offered', 'settling', 'awaiting_choice', 'together'].includes(aurora.invitation.status);
    const warmExpression = invitationVisible || /真好|谢谢|它真的|松木香|一起度过/.test(aurora.npc.dialogue);
    const appearance = resolveLinlanAppearance(aurora.npc.activityId);
    if (byId('aurora-portrait').getAttribute('src') !== appearance.url) byId('aurora-portrait').src = appearance.url;
    if (byId('aurora-welcome-portrait').getAttribute('src') !== appearance.url) byId('aurora-welcome-portrait').src = appearance.url;
    byId('aurora-portrait').dataset.expression = warmExpression ? 'warm' : 'neutral';
    byId('aurora-welcome-portrait').dataset.expression = warmExpression ? 'warm' : 'neutral';
    byId('aurora-portrait').dataset.outfit = appearance.outfitId;
    byId('aurora-welcome-portrait').dataset.outfit = appearance.outfitId;
    byId('aurora-outfit').textContent = `${appearance.outfitLabel} · 由她的日程选择`;
    byId('aurora-activity').textContent = `林澜正在${aurora.npc.activityLabel}`;
    byId('aurora-dialogue').textContent = aurora.npc.dialogue;
    byId('aurora-welcome-dialogue').textContent = aurora.npc.dialogue;
    byId('aurora-own-goal').textContent = `她自己的目标：${aurora.ownGoal.title} · 草稿 ${aurora.ownGoal.draftCount} 篇 · 自主养护 ${aurora.ownGoal.careSessions} 次`;
    const journalInvitation = aurora.invitation.kind === 'journal_review';
    byId('aurora-invitation').hidden = !invitationVisible;
    byId('aurora-invitation-title').textContent = journalInvitation ? '林澜邀请你一起翻看新页面' : '林澜邀请你喝杯茶';
    byId('aurora-invitation-copy').textContent = journalInvitation
      ? '先走到她身边。接受后会安顿下来，再由你选择讨论页面或安静相处。'
      : '可以接受，也可以拒绝。接受后先安顿，再决定聊天还是安静待着。';
    byId('aurora-accept').textContent = journalInvitation ? '走到书架边，一起翻看' : '走到她身边，一起坐坐';
    byId('aurora-invitation-response').hidden = aurora.invitation.status !== 'offered';
    byId('aurora-shared-choices').hidden = aurora.invitation.status !== 'awaiting_choice';
    byId('aurora-choose-page').hidden = !journalInvitation;
    byId('aurora-choose-chat').hidden = journalInvitation;
    const progressVisible = ['settling', 'together'].includes(aurora.invitation.status);
    byId('aurora-shared-progress').hidden = !progressVisible;
    byId('aurora-shared-progress').textContent = aurora.invitation.status === 'settling'
      ? `正在安顿 · 还需 ${Math.max(0, aurora.invitation.readyTick - state.tick)} 个世界 tick；尚未写入共同记忆`
      : `正在相处 · 选择 ${aurora.invitation.choice} · 还需 ${Math.max(0, aurora.invitation.completeTick - state.tick)} 个世界 tick`;
    byId('aurora-welcome-invitation').hidden = aurora.invitation.status !== 'offered';
    byId('aurora-welcome-invitation').textContent = journalInvitation ? '新植物志页面入架了 · 走过去一起翻看' : '林澜刚温好茶了 · 走过去回应她';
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
    const nextDraftSignature = JSON.stringify({installed: aurora.creation.installed, drafts: aurora.ownGoal.drafts});
    if (nextDraftSignature !== draftSignature) {
      draftSignature = nextDraftSignature;
      const drafts = byId('aurora-drafts');
      drafts.replaceChildren();
      if (!aurora.ownGoal.drafts.length) {
        drafts.append(element('div', 'aurora-empty', '当前没有等待整理的草稿。林澜会按自己的需要继续生活和记录。'));
      }
      const statusLabels = {
        unsubmitted: '尚未提交归档', queued: '排队等待书桌', running: '书桌执行中',
        cancel_requested: '已请求取消 · 等待停止确认 · 仍占用书桌', cancelled: '已确认取消 · 未生成页面'
      };
      for (const draft of aurora.ownGoal.drafts) {
        const article = element('article', 'aurora-draft');
        article.dataset.noteId = draft.noteId;
        article.dataset.status = draft.status;
        article.append(element('span', 'eyebrow', draft.status.toUpperCase()), element('h4', '', draft.title),
          element('p', '', statusLabels[draft.status] || draft.status),
          element('small', '', `${draft.noteId}${draft.requestId ? ` · ${draft.requestId}` : ''}${draft.playerAssisted ? ' · 玩家已协助' : ''}`));
        if (aurora.creation.installed && !['cancel_requested', 'cancelled'].includes(draft.status)) {
          const actions = element('div', 'actions');
          const assist = element('button', 'primary', '走到她身边，协助这篇归档');
          assist.dataset.assistNote = draft.noteId;
          assist.onclick = () => onNavigate('aurora_talk', 'assist_archiving', draft.noteId);
          const cancel = element('button', '', '请求取消这次归档');
          cancel.dataset.cancelRequest = draft.requestId;
          cancel.onclick = () => onNavigate('aurora_talk', 'cancel_archive', draft.requestId);
          actions.append(assist, cancel);
          article.append(actions);
        } else if (draft.status === 'cancel_requested') {
          article.append(element('small', 'aurora-cancel-pending', '停止证据尚未到达，不能启动同书桌的冲突任务。'));
        }
        drafts.append(article);
      }
    }
    const nextPageSignature = JSON.stringify(aurora.journalPages.map(page => page.pageId));
    if (nextPageSignature !== pageSignature) {
      pageSignature = nextPageSignature;
      const pages = byId('aurora-pages');
      pages.replaceChildren();
      if (!aurora.journalPages.length) {
        pages.append(element('div', 'aurora-empty', '书架暂时还空着。你可以继续生活，也可以自愿帮助她解决归档问题。'));
      } else {
        for (const page of aurora.journalPages) {
          const article = element('article', 'aurora-page');
          article.dataset.pageId = page.pageId;
          article.append(element('span', 'eyebrow', 'ARCHIVED · COMPLETION EVENT CONSUMED'), element('h3', '', page.title), element('p', '', page.content),
            element('small', '', `来源执行 ${page.sourceExperimentId} · 草稿 ${page.sourceDraftId || 'legacy'} · 请求 ${page.sourceRequestId || 'legacy'} · 完成事件 ${page.sourceSchedulerEventId || 'legacy'} · tick ${page.archivedTick}`));
          pages.append(article);
        }
      }
    }
    const holding = state.remote.production_holding === true;
    byId('aurora-transport-state').textContent = `库存 ${state.remote.stock}/${state.remote.stock_capacity} · 队列 ${state.remote.queue} · 在途 ${state.remote.in_transit} · ${holding ? '守候归档器正在保持生产进度' : '生产按既有规则运行'}`;
    byId('aurora-transport-state').dataset.holding = String(holding);
    byId('aurora-collect').disabled = state.remote.stock <= 0;
    const memories = aurora.sharedMemories.slice(-3).reverse().map(memory => {
      const citations = [];
      if (memory.activityId) citations.push(`活动 ${memory.activityId}`);
      if (memory.choice) citations.push(`选择 ${memory.choice}`);
      if (memory.sourcePageIds?.length) citations.push(`页面 ${memory.sourcePageIds.join(', ')}`);
      return `${memory.text}${citations.length ? `\n[${citations.join(' · ')}]` : ''}`;
    });
    byId('aurora-memories').textContent = memories.length ? memories.join('\n') : '你们还没有共同经历。安静待着也算一种开始。';
  }

  byId('aurora-close').onclick = close;
  byId('aurora-welcome-dismiss').onclick = () => {welcomeDismissed = true; welcome.hidden = true;};
  byId('aurora-welcome-talk').onclick = () => onNavigate('aurora_talk');
  byId('aurora-welcome-garden').onclick = () => onNavigate('aurora_garden');
  byId('aurora-welcome-invitation').onclick = () => onNavigate('aurora_talk');
  byId('aurora-cancel-move').onclick = onCancelMove;
  for (const button of tabs) button.onclick = () => showTab(button.dataset.tab);
  byId('aurora-accept').onclick = () => onNavigate('aurora_talk', 'accept_invitation');
  byId('aurora-decline').onclick = () => onNavigate('aurora_talk', 'decline_invitation');
  byId('aurora-choose-page').onclick = () => onNavigate('aurora_talk', 'choose_shared_activity', 'discuss_page');
  byId('aurora-choose-chat').onclick = () => onNavigate('aurora_talk', 'choose_shared_activity', 'chat');
  byId('aurora-choose-quiet').onclick = () => onNavigate('aurora_talk', 'choose_shared_activity', 'quiet_company');
  byId('aurora-tea').onclick = () => onNavigate('aurora_tea');
  byId('aurora-plant').onclick = () => onNavigate('aurora_plant');
  byId('aurora-light').onclick = () => onNavigate('aurora_light');
  byId('aurora-rest').onclick = () => onNavigate('aurora_rest');
  byId('aurora-garden').onclick = () => onNavigate('aurora_garden');
  byId('aurora-overlook').onclick = () => onNavigate('aurora_overlook');
  byId('aurora-talk').onclick = () => onNavigate('aurora_talk');
  const listen = () => onNavigate('aurora_talk', 'listen_research');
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
    setNavigationStatus,
    hideWelcome: () => {welcome.hidden = true;},
    isOpen: () => !root.hidden,
    focus: () => byId('aurora-close').focus({preventScroll: true}),
    getDebugState: () => ({
      open: !root.hidden,
      activeTab,
      welcomeVisible: !welcome.hidden,
      encounter: root.dataset.encounter === 'true',
      portraitExpression: byId('aurora-portrait').dataset.expression || 'neutral',
      portraitOutfit: byId('aurora-portrait').dataset.outfit || 'new_chinese_life',
      portraitAsset: byId('aurora-portrait').getAttribute('src'),
      navigationVisible: !navigation.hidden,
      navigation: {...navigationState},
      selectedExperimentId: latestState?.aurora.research.selectedExperimentId || null,
      renderedEvents: byId('aurora-event-streams').querySelectorAll('li').length,
      renderedPages: byId('aurora-pages').querySelectorAll('[data-page-id]').length,
      renderedDrafts: byId('aurora-drafts').querySelectorAll('[data-note-id]').length,
      invitationStatus: latestState?.aurora.invitation.status || null,
      invitationChoice: latestState?.aurora.invitation.choice || null,
      sharedChoicesVisible: !byId('aurora-shared-choices').hidden,
      taskStatuses: latestState?.aurora.scheduler.tasks.map(task => ({requestId: task.requestId, status: task.status})) || []
    })
  };
}
