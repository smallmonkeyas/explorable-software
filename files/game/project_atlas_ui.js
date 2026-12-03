const DIMENSION_ORDER = [
  'components', 'business_capabilities', 'protocol_messages',
  'process_thread_mechanisms', 'ipc_cross_process_relations', 'research_questions'
];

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

function list(items, className = '') {
  const result = element('ul', className);
  for (const item of items) result.append(element('li', '', item));
  return result;
}

function validDocument(value) {
  return value?.schema_version === 'ctp_world.project-atlas-public.v1'
    && value.phase === 'G0.5c-A'
    && Array.isArray(value.regions) && value.regions.length > 0
    && Array.isArray(value.dimensions) && value.dimensions.length === DIMENSION_ORDER.length
    && Array.isArray(value.relations)
    && value.scope?.whole_project === false
    && value.scope?.whole_project_percentage === null
    && typeof value.scope?.player_policy === 'string';
}

export function createProjectAtlasUi(callbacks = {}) {
  const overlay = element('section', 'project-atlas-overlay');
  overlay.id = 'project-atlas';
  overlay.hidden = true;
  overlay.dataset.open = 'false';
  overlay.dataset.state = 'idle';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'project-atlas-title');
  overlay.innerHTML = `
    <header class="project-atlas-header">
      <div><span class="eyebrow">PROJECT ATLAS · G0.5c-A · VERSIONED KNOWLEDGE FRONTIER</span><h2 id="project-atlas-title">CTP 认知疆域</h2><p id="project-atlas-scope">正在读取版本化登记…</p></div>
      <div class="project-atlas-header-actions"><span id="project-atlas-world-tick">同一 Rover 世界持续运行</span><button type="button" class="primary" id="project-atlas-return">返回雾溪谷 <kbd>Esc</kbd></button></div>
    </header>
    <section class="project-atlas-dimensions" id="project-atlas-dimensions" aria-label="六类独立登记分母"></section>
    <div class="project-atlas-layout">
      <section class="project-atlas-map-card" aria-labelledby="project-atlas-map-title">
        <div class="project-atlas-section-heading"><div><span class="eyebrow">ENGINEERING TERRITORY</span><h3 id="project-atlas-map-title">选择一片真实工程区域</h3></div><code id="project-atlas-revision">—</code></div>
        <p class="project-atlas-map-help">Tab 选择节点；方向键在区域间移动，Home/End 到首尾。连线是登记的静态关系，不是生产流量。</p>
        <div class="project-atlas-map" id="project-atlas-map"><svg id="project-atlas-relations" aria-hidden="true"></svg></div>
        <div class="project-atlas-legend"><span><i data-kind="known"></i>已有静态/模型证据</span><span><i data-kind="world"></i>当前 Input 模型可观察</span><span><i data-kind="unknown"></i>世界仍待研究</span></div>
      </section>
      <article class="project-atlas-detail" id="project-atlas-detail" aria-live="polite"></article>
    </div>
    <footer class="project-atlas-footer"><b>K / W / P 永不分混：</b><span id="project-atlas-personal">P 由玩家本人评估；本地图不记录、不推断、不代填个人认知。</span><span>区域可打开 ≠ 该区域已在世界中运行</span></footer>`;
  (callbacks.mount || document.body).append(overlay);

  const byId = id => overlay.querySelector(`#${id}`);
  let active = false;
  let data = null;
  let loadPromise = null;
  let loadToken = 0;
  let selectedRegionId = 'session-main';
  let previousFocus = null;
  const nodeButtons = new Map();

  function selectedRegion() {
    return data?.regions.find(region => region.id === selectedRegionId) || data?.regions[0] || null;
  }

  function detailSection(title, items, className = '') {
    const section = element('section', `project-atlas-evidence-section ${className}`.trim());
    section.append(element('h4', '', title), list(items));
    return section;
  }

  function renderDimensions() {
    const container = byId('project-atlas-dimensions');
    container.replaceChildren();
    for (const dimension of data.dimensions) {
      const card = element('article', 'project-atlas-dimension');
      card.dataset.dimension = dimension.id;
      card.append(
        element('span', '', dimension.label),
        element('b', '', String(dimension.registered_units)),
        element('small', '', '已登记单元 · 非全 CTP 总量')
      );
      card.title = `${dimension.unit_definition}\n${dimension.selection_scope}`;
      container.append(card);
    }
  }

  function renderRelations() {
    const svg = byId('project-atlas-relations');
    svg.replaceChildren();
    const regions = new Map(data.regions.map(region => [region.id, region]));
    for (const relation of data.relations) {
      const from = regions.get(relation.from);
      const to = regions.get(relation.to);
      if (!from || !to) continue;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      line.setAttribute('x1', `${from.map.x}%`);
      line.setAttribute('y1', `${from.map.y}%`);
      line.setAttribute('x2', `${to.map.x}%`);
      line.setAttribute('y2', `${to.map.y}%`);
      line.dataset.from = relation.from;
      line.dataset.to = relation.to;
      line.dataset.evidenceClass = relation.evidence_class;
      svg.append(line);
    }
  }

  function moveSelection(currentId, direction) {
    const ids = data?.regions.map(region => region.id) || [];
    if (!ids.length) return;
    const current = Math.max(0, ids.indexOf(currentId));
    const next = direction === 'home' ? 0 : direction === 'end' ? ids.length - 1 : (current + direction + ids.length) % ids.length;
    selectRegion(ids[next], true);
  }

  function renderNodes() {
    const map = byId('project-atlas-map');
    map.querySelectorAll('.project-atlas-node').forEach(node => node.remove());
    nodeButtons.clear();
    data.regions.forEach((region, index) => {
      const worldVisible = region.world_implementation_coverage.observable;
      const node = button('', () => selectRegion(region.id), 'project-atlas-node');
      node.id = `atlas-region-${region.id}`;
      node.dataset.regionId = region.id;
      node.dataset.worldObservable = String(worldVisible);
      node.style.left = `${region.map.x}%`;
      node.style.top = `${region.map.y}%`;
      node.setAttribute('aria-pressed', String(region.id === selectedRegionId));
      node.setAttribute('aria-label', `${region.title}。K ${region.engineering_coverage.state}；W ${region.world_implementation_coverage.state}`);
      node.append(
        element('span', 'project-atlas-node-index', `ZONE ${String(index + 1).padStart(2, '0')}`),
        element('b', '', region.title),
        element('small', '', worldVisible ? '当前模型可观察' : '知识区域 · 世界待研究')
      );
      node.addEventListener('keydown', event => {
        const directions = {ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'home', End: 'end'};
        if (!(event.key in directions)) return;
        event.preventDefault();
        moveSelection(region.id, directions[event.key]);
      });
      nodeButtons.set(region.id, node);
      map.append(node);
    });
  }

  function renderUnitGroups(region, dimensionLabels) {
    const container = element('section', 'project-atlas-units');
    container.append(element('h4', '', '本区域登记单元'));
    for (const dimensionId of DIMENSION_ORDER) {
      const units = region.units.filter(unit => unit.dimension === dimensionId);
      if (!units.length) continue;
      const group = element('details', 'project-atlas-unit-group');
      if (dimensionId === 'research_questions') group.open = true;
      const summary = element('summary', '', `${dimensionLabels.get(dimensionId)} · ${units.length}`);
      const unitList = element('ul');
      for (const unit of units) {
        const item = element('li');
        item.dataset.unitId = unit.id;
        item.append(element('b', '', unit.label), element('small', '', `${unit.status} · ${unit.evidence_class}`));
        unitList.append(item);
      }
      group.append(summary, unitList);
      container.append(group);
    }
    return container;
  }

  function renderDetail() {
    const detail = byId('project-atlas-detail');
    detail.replaceChildren();
    const region = selectedRegion();
    if (!region) return;
    selectedRegionId = region.id;
    detail.dataset.regionId = region.id;
    const heading = element('div', 'project-atlas-detail-heading');
    const title = element('div');
    title.append(element('span', 'eyebrow', region.id.toUpperCase()), element('h3', '', region.title), element('p', '', region.summary));
    heading.append(title, element('span', 'project-atlas-existence', region.existence.state));
    detail.append(heading);

    const existence = element('p', 'project-atlas-existence-reason', region.existence.summary);
    detail.append(existence);
    const accounts = element('div', 'project-atlas-accounts');
    const k = element('article');
    k.dataset.account = 'K';
    k.append(element('span', '', 'K · 工程知识'), element('b', '', region.engineering_coverage.state), element('small', '', region.engineering_coverage.evidence_class), element('p', '', region.engineering_coverage.summary));
    const w = element('article');
    w.dataset.account = 'W';
    const capabilities = ['observable', 'executable', 'experimentable', 'modifiable']
      .filter(key => region.world_implementation_coverage[key])
      .map(key => ({observable: '可观察', executable: '可执行', experimentable: '可实验', modifiable: '可修改'})[key]);
    w.append(element('span', '', 'W · 世界实现'), element('b', '', region.world_implementation_coverage.state), element('small', '', `${region.world_implementation_coverage.evidence_class} · ${capabilities.join(' / ') || '无运行能力'}`), element('p', '', region.world_implementation_coverage.summary));
    const p = element('article');
    p.dataset.account = 'P';
    p.append(element('span', '', 'P · 个人认知'), element('b', '', '由玩家本人评估'), element('small', '', 'AI 不代填'), element('p', '', data.scope.player_policy));
    accounts.append(k, w, p);
    detail.append(accounts);

    const evidenceGrid = element('div', 'project-atlas-evidence-grid');
    evidenceGrid.append(
      detailSection('已确认事实', region.confirmed_facts, 'confirmed'),
      detailSection('仍缺少的证据', region.unknowns, 'unknown'),
      detailSection('下一研究入口', region.next_research, 'next')
    );
    detail.append(evidenceGrid);
    detail.append(renderUnitGroups(region, new Map(data.dimensions.map(item => [item.id, item.label]))));

    const sources = element('section', 'project-atlas-sources');
    sources.append(element('h4', '', '沿用现有 Source Navigator'));
    if (region.knowledge_ids.length) {
      const actions = element('div');
      for (const knowledgeId of region.knowledge_ids) {
        const sourceButton = button(`查看 ${knowledgeId} 的脱敏知识与源码`, () => callbacks.onOpenSource?.(knowledgeId));
        sourceButton.dataset.knowledgeId = knowledgeId;
        actions.append(sourceButton);
      }
      sources.append(actions);
    } else {
      sources.append(element('p', '', '本区域尚无已审定的连续源码入口；保留未知，不跳转到名称相近的其他组件。'));
    }
    detail.append(sources);
  }

  function selectRegion(regionId, focus = false) {
    if (!data?.regions.some(region => region.id === regionId)) return false;
    selectedRegionId = regionId;
    overlay.dataset.selectedRegion = regionId;
    for (const [id, node] of nodeButtons) {
      node.dataset.active = String(id === regionId);
      node.setAttribute('aria-pressed', String(id === regionId));
    }
    renderDetail();
    if (focus) nodeButtons.get(regionId)?.focus({preventScroll: true});
    return true;
  }

  function renderLoaded() {
    overlay.dataset.state = 'ready';
    byId('project-atlas-scope').textContent = data.scope.statement;
    byId('project-atlas-revision').textContent = data.atlas_revision;
    byId('project-atlas-personal').textContent = data.scope.player_policy;
    renderDimensions();
    renderRelations();
    renderNodes();
    selectRegion(selectedRegionId);
  }

  function focusAfterLoad(loaded) {
    if (!active) return;
    const target = loaded
      ? byId('project-atlas-return')
      : byId('project-atlas-detail').querySelector('button');
    target?.focus({preventScroll: true});
  }

  function renderError(message) {
    overlay.dataset.state = 'error';
    const detail = byId('project-atlas-detail');
    detail.replaceChildren();
    detail.append(element('h3', '', 'Atlas 登记暂时无法读取'), element('p', 'project-atlas-load-error', message));
    detail.append(button('重试读取', () => {void load().then(focusAfterLoad);}, 'primary'));
  }

  async function load() {
    if (data) {
      if (active) renderLoaded();
      return true;
    }
    if (loadPromise) return loadPromise;
    const token = ++loadToken;
    overlay.dataset.state = 'loading';
    const detail = byId('project-atlas-detail');
    detail.replaceChildren(element('p', 'project-atlas-loading', '正在读取版本化疆域与六类独立分母；世界不会因此暂停。'));
    loadPromise = (async () => {
      try {
        const response = await fetch(new URL('./project_atlas.json', import.meta.url), {cache: 'no-store'});
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const candidate = await response.json();
        if (!validDocument(candidate)) throw new Error('Atlas schema、阶段或分母结构不符合公开 DTO');
        data = candidate;
        if (active && token === loadToken) renderLoaded();
        return true;
      } catch (error) {
        data = null;
        if (active && token === loadToken) renderError(`读取失败：${error.message}。未使用静态演示数据替代。`);
        return false;
      } finally {
        loadPromise = null;
      }
    })();
    return loadPromise;
  }

  function open(state) {
    if (!active) previousFocus = document.activeElement;
    active = true;
    overlay.hidden = false;
    overlay.dataset.open = 'true';
    update(state);
    void load().then(focusAfterLoad);
    return true;
  }

  function close() {
    if (!active) return;
    active = false;
    overlay.hidden = true;
    overlay.dataset.open = 'false';
    callbacks.onReturn?.();
    if (previousFocus?.isConnected) previousFocus.focus({preventScroll: true});
    previousFocus = null;
  }

  function update(state) {
    if (!active || !state) return;
    byId('project-atlas-world-tick').textContent = `tick ${state.tick} · ${state.paused ? '玩家已显式暂停' : 'Rover 世界持续运行'} · 地图只读`;
  }

  byId('project-atlas-return').addEventListener('click', close);
  document.addEventListener('keydown', event => {
    if (!active || event.key !== 'Escape' || callbacks.hasModalOverlay?.()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  }, true);

  return {
    open,
    close,
    update,
    isOpen: () => active,
    selectRegion,
    focus() {if (active) byId('project-atlas-return').focus({preventScroll: true});},
    getDebugState: () => ({
      open: active,
      state: overlay.dataset.state,
      selectedRegionId,
      atlasRevision: data?.atlas_revision || null,
      regionCount: data?.regions.length || 0,
      dimensions: Object.fromEntries((data?.dimensions || []).map(item => [item.id, item.registered_units])),
      personalAssessmentWritable: false,
      worldSchedulingOwned: false
    }),
    element: overlay
  };
}
