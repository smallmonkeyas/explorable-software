function makeElement(tag, className = '', text = '') {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== '') element.textContent = text;
  return element;
}

function vscodeHref(source) {
  if (typeof source.absolute_path !== 'string' || !Number.isInteger(source.start_line) || source.start_line < 1) return null;
  const parts = source.absolute_path.split(/[\\/]/);
  if (parts.length < 3 || !/^[A-Za-z]:$/.test(parts[0]) || parts.slice(1).some(part => !part)) return null;
  const encodedPath = parts.map(part => encodeURIComponent(part)).join('/');
  return `vscode://file/${encodedPath}:${source.start_line}`;
}

async function responseJson(response) {
  let document;
  try {
    document = await response.json();
  } catch {
    throw new Error(`Source API 返回了非 JSON 响应（HTTP ${response.status}）`);
  }
  if (!response.ok) throw new Error(document?.message || document?.error || `HTTP ${response.status}`);
  return document;
}

export function createSourceNavigator({onNotice = () => {}, onClose = () => {}} = {}) {
  const overlay = makeElement('div', 'source-navigator-overlay');
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'source-navigator-title');
  overlay.setAttribute('aria-describedby', 'source-navigator-evidence-policy');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:1000;background:rgba(2,10,14,.78);color:#e7f3ef;font-family:system-ui,sans-serif;';

  const panel = makeElement('section', 'source-navigator-panel');
  panel.style.cssText = 'position:absolute;top:0;right:0;width:min(860px,100%);height:100vh;overflow:auto;background:#0d1c23;border-left:1px solid #39545a;padding:22px;box-sizing:border-box;box-shadow:-16px 0 50px rgba(0,0,0,.4);';
  const heading = makeElement('header');
  heading.style.cssText = 'display:flex;align-items:flex-start;justify-content:space-between;gap:16px;';
  const title = makeElement('h2', '', '源码导航');
  title.id = 'source-navigator-title';
  const closeButton = makeElement('button', '', '关闭');
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', '关闭源码导航');
  heading.append(title, closeButton);

  const status = makeElement('p', 'source-navigator-status', '选择知识条目后读取登记源码。');
  status.setAttribute('role', 'status');
  const business = makeElement('section', 'source-navigator-business');
  const evidencePolicy = makeElement('section', 'source-navigator-evidence');
  evidencePolicy.id = 'source-navigator-evidence-policy';
  const unknowns = makeElement('section', 'source-navigator-unknowns');
  const sourceList = makeElement('section', 'source-navigator-sources');
  const viewer = makeElement('section', 'source-navigator-viewer');
  panel.append(heading, status, business, evidencePolicy, unknowns, sourceList, viewer);
  overlay.append(panel);
  document.body.append(overlay);

  let sequence = 0;
  let contentSequence = 0;
  let previousFocus = null;

  function close() {
    if (overlay.hidden) return;
    sequence += 1;
    contentSequence += 1;
    overlay.hidden = true;
    const focusRestored = Boolean(previousFocus?.isConnected && typeof previousFocus.focus === 'function');
    if (focusRestored) previousFocus.focus({preventScroll: true});
    previousFocus = null;
    onClose({focusRestored});
  }

  closeButton.addEventListener('click', close);
  overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || overlay.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  }, true);

  function sectionWithTitle(titleText) {
    const section = makeElement('section');
    section.style.cssText = 'margin:16px 0;padding:14px;border:1px solid #2c4750;border-radius:8px;background:#10262e;';
    const headingElement = makeElement('h3', '', titleText);
    headingElement.style.marginTop = '0';
    section.append(headingElement);
    return section;
  }

  function renderEvidence(model, staticSource, modelBinding = null) {
    evidencePolicy.replaceChildren();
    const modelCard = sectionWithTitle('业务模型证据 · simulation_model');
    modelCard.append(makeElement('p', '', model?.summary || '游戏业务链是仿真模型，不是 CTP 生产运行。'));
    if (modelBinding?.binding_id) {
      modelCard.append(makeElement('p', '', `模型绑定 ${modelBinding.binding_id} 已在本地知识读取或公开构建时通过文件 SHA-256 与必要符号校验；漂移会返回 stale_model 或阻断公开构建。`));
      const bindings = makeElement('ul');
      for (const file of modelBinding.files || []) {
        bindings.append(makeElement('li', '', `${file.path} · SHA-256 ${file.sha256} · 符号 ${(file.symbols || []).join('、')}`));
      }
      modelCard.append(bindings);
    }
    const staticCard = sectionWithTitle('源码证据 · static_source_inspection');
    staticCard.append(makeElement('p', '', staticSource?.summary || '仅静态阅读登记源码，不证明运行关系。'));
    const distinction = makeElement('p', '', '区别：simulation_model 描述游戏内虚拟业务状态；static_source_inspection 只核对指定版本的文本。二者都不是本次真实 CTP 端到端运行轨迹。');
    distinction.style.cssText = 'padding:12px;border-left:3px solid #e2b86c;background:#28271f;color:#ffe4ad;';
    evidencePolicy.append(modelCard, staticCard, distinction);
  }

  function renderUnknowns(items) {
    unknowns.replaceChildren();
    const card = sectionWithTitle('尚未证明 / unknowns');
    const list = makeElement('ul');
    for (const item of Array.isArray(items) ? items : []) list.append(makeElement('li', '', item));
    card.append(list);
    unknowns.append(card);
  }

  async function copyPath(source) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('当前浏览器没有可用剪贴板接口');
      await navigator.clipboard.writeText(source.absolute_path);
      status.textContent = '已复制登记绝对路径。';
      onNotice('已复制登记源码路径。', 'research');
    } catch (error) {
      const message = `复制路径失败：${error?.message || error}。请手动选择下方路径文本。`;
      status.textContent = message;
      onNotice(message, 'error');
    }
  }

  async function selectSource(source, knowledgeToken) {
    const contentToken = ++contentSequence;
    viewer.replaceChildren(makeElement('p', '', '正在校验仓库路径、文件 SHA-256 并读取登记行范围…'));
    try {
      const query = `knowledge_id=${encodeURIComponent(source.knowledge_id)}&source_id=${encodeURIComponent(source.source_id)}`;
      const response = await fetch(`/api/sources/content?${query}`, {cache: 'no-store'});
      const content = await responseJson(response);
      if (knowledgeToken !== sequence || contentToken !== contentSequence) return;
      viewer.replaceChildren();
      const card = sectionWithTitle(`${content.symbol} · ${content.relative_path}:${content.start_line}-${content.end_line}`);
      card.append(makeElement('p', '', `证据类别：${content.evidence_class} · 只读 · SHA-256 ${content.sha256}`));
      const pre = makeElement('pre');
      pre.setAttribute('aria-label', `${content.symbol} 只读代码片段`);
      pre.style.cssText = 'overflow:auto;max-height:52vh;padding:14px;background:#071218;color:#d7eee7;border-radius:6px;line-height:1.5;tab-size:4;';
      const code = makeElement('code');
      const lines = String(content.content || '').split('\n');
      const width = String(content.end_line).length;
      code.textContent = lines.map((line, index) => `${String(content.start_line + index).padStart(width, ' ')} | ${line}`).join('\n');
      pre.append(code);
      card.append(pre);
      viewer.append(card);
      status.textContent = '片段已按当前文件哈希校验；若文件漂移，服务会返回 stale_source 而不是展示旧证据。';
      viewer.scrollIntoView({block: 'start', behavior: 'smooth'});
    } catch (error) {
      if (knowledgeToken !== sequence || contentToken !== contentSequence) return;
      const message = `源码读取失败：${error?.message || error}`;
      viewer.replaceChildren(makeElement('p', '', message));
      status.textContent = message;
      onNotice(message, 'error');
    }
  }

  function renderSources(document, knowledgeToken) {
    sourceList.replaceChildren();
    const card = sectionWithTitle('登记的源码位置');
    if (!Array.isArray(document.sources) || !document.sources.length) {
      card.append(makeElement('p', '', '此知识条目没有登记源码片段。'));
      sourceList.append(card);
      return;
    }
    for (const source of document.sources) {
      const item = makeElement('article');
      item.style.cssText = 'padding:12px 0;border-top:1px solid #2c4750;';
      const openSource = makeElement('button', '', `查看 ${source.symbol} · ${source.relative_path}:${source.start_line}-${source.end_line}`);
      openSource.type = 'button';
      openSource.dataset.sourceId = source.source_id;
      openSource.addEventListener('click', () => { void selectSource({...source, knowledge_id: document.knowledge_id}, knowledgeToken); });
      const metadata = makeElement('pre');
      metadata.style.whiteSpace = 'pre-wrap';
      metadata.textContent = [
        `repository: ${source.repository}`,
        `branch: ${source.branch}`,
        `commit: ${source.commit}`,
        `repo_root: ${source.repo_root}`,
        `absolute_path: ${source.absolute_path}`,
        `symbol: ${source.symbol}`,
        `lines: ${source.start_line}-${source.end_line}`,
        `sha256: ${source.sha256}`,
        source.summary || ''
      ].filter(Boolean).join('\n');
      const actions = makeElement('div');
      actions.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;';
      const copy = makeElement('button', '', '复制路径');
      copy.type = 'button';
      copy.addEventListener('click', () => { void copyPath(source); });
      actions.append(copy);
      const href = vscodeHref(source);
      if (href) {
        const ide = makeElement('a', '', '尝试在外部 VS Code 打开');
        ide.href = href;
        ide.setAttribute('aria-label', `在 VS Code 打开 ${source.symbol}，第 ${source.start_line} 行`);
        ide.addEventListener('click', () => onNotice('正在交给系统处理 VS Code 协议链接；是否可打开由系统决定，也可以使用复制路径。', 'research'));
        actions.append(ide);
      }
      const ideNote = makeElement('small', '', '外部 IDE 链接仅由服务端登记路径和起始行生成，不执行命令。目标 IDE 未安装或协议未注册时，由系统决定是否可打开，也可用复制路径。');
      item.append(openSource, metadata, actions, ideNote);
      card.append(item);
    }
    sourceList.append(card);
  }

  function renderKnowledge(document, knowledgeToken) {
    title.textContent = `${document.title} · ${document.knowledge_id}`;
    overlay.dataset.publicStatic = String(document.public_static === true);
    overlay.dataset.localEvidenceError = 'false';
    business.replaceChildren();
    const businessCard = sectionWithTitle('这条业务知识说明什么');
    businessCard.append(makeElement('p', '', document.business_summary));
    if (document.experience || document.status) {
      businessCard.append(makeElement('p', '', `适用体验：${document.experience || '未标注'} · 条目状态：${document.status || '未标注'}`));
    }
    business.append(businessCard);
    renderEvidence(document.model_evidence, document.source_evidence, document.model_binding);
    renderUnknowns(document.unknowns);
    if (document.public_static) {
      sourceList.replaceChildren();
      const publicCard = sectionWithTitle('公开静态说明 · 内部源码未发布');
      publicCard.append(makeElement('p', '', `公开版保留业务解释、模型证据、证据边界和未知项；${document.source_records_withheld || 0} 条内部源码登记已保留数量但不公开路径或原文。`));
      publicCard.append(makeElement('p', '', '真实组件执行、任意文件读取、复制内部路径和 IDE 启动只在本地授权环境提供；本页面没有调用这些能力。'));
      sourceList.append(publicCard);
      viewer.replaceChildren(makeElement('p', '', '这是公开静态降级，不是内部 Source Navigator 的运行证据。'));
      status.textContent = '公开静态说明已加载；未读取内部源码或本地 API。';
      return;
    }
    renderSources(document, knowledgeToken);
    viewer.replaceChildren(makeElement('p', '', '选择一个登记位置后读取只读代码片段。'));
    status.textContent = `已登记 ${document.sources?.length || 0} 个源码位置；静态源码与业务模型证据已分开。`;
  }

  async function readPublicKnowledge(knowledgeId) {
    const response = await fetch('public-sources.json', {cache: 'no-store'});
    if (!response.ok) throw new Error(`公开静态知识不可用（HTTP ${response.status}）`);
    const payload = await response.json();
    const record = payload.records?.find(item => item.knowledge_id === knowledgeId);
    if (!record) throw new Error(`公开静态知识没有登记 ${knowledgeId}`);
    return {...record, sources: [], public_static: true, release_id: payload.release_id || null};
  }

  function renderLocalEvidenceError(error) {
    overlay.dataset.publicStatic = 'false';
    overlay.dataset.localEvidenceError = 'true';
    title.textContent = '本地证据失效 · 不是公开静态说明';
    business.replaceChildren();
    evidencePolicy.replaceChildren();
    unknowns.replaceChildren();
    sourceList.replaceChildren();
    viewer.replaceChildren();
    const card = sectionWithTitle('本地 Source Navigator 已停止展示旧解释');
    card.style.borderColor = '#a65d55';
    card.append(makeElement('p', '', error?.message || String(error)));
    card.append(makeElement('p', '', '若是 stale_model / stale_source，表示登记哈希与当前文件或后端进程不一致；这不等于公开版主动隐藏源码，也不能继续沿用旧模型绑定。'));
    const retry = makeElement('button', '', '重试本地证据');
    retry.type = 'button';
    retry.id = 'source-navigator-retry-local';
    card.append(retry);
    sourceList.append(card);
    status.textContent = '本地证据读取失败；未加载公开替代说明。';
    status.dataset.state = 'local_evidence_error';
    return retry;
  }

  async function readKnowledge(knowledgeId) {
    const publicStatic = /(?:^|\/)play\//.test(location.pathname) || new URLSearchParams(location.search).get('public') === '1';
    if (publicStatic) return readPublicKnowledge(knowledgeId);
    const response = await fetch(`/api/sources?knowledge_id=${encodeURIComponent(knowledgeId)}`, {cache: 'no-store'});
    return await responseJson(response);
  }

  async function open(knowledgeId, sourceId = null) {
    const knowledgeToken = ++sequence;
    contentSequence += 1;
    if (overlay.hidden) previousFocus = document.activeElement;
    overlay.hidden = false;
    overlay.dataset.localEvidenceError = 'false';
    delete status.dataset.state;
    title.textContent = `源码导航 · ${knowledgeId}`;
    status.textContent = '正在读取服务端登记知识…';
    business.replaceChildren();
    evidencePolicy.replaceChildren();
    unknowns.replaceChildren();
    sourceList.replaceChildren();
    viewer.replaceChildren();
    closeButton.focus({preventScroll: true});
    try {
      const document = await readKnowledge(knowledgeId);
      if (knowledgeToken !== sequence) return;
      renderKnowledge(document, knowledgeToken);
      if (sourceId && !document.public_static) {
        const sourceButton = [...sourceList.querySelectorAll('[data-source-id]')].find(item => item.dataset.sourceId === sourceId);
        if (!sourceButton) throw new Error(`字段要求的精确源码位置 ${sourceId} 未登记；拒绝改开其他片段冒充。`);
        sourceButton.click();
        status.textContent = `已从字段定位 ${sourceId}；正在校验并读取对应源码。`;
      } else if (sourceId && document.public_static) {
        status.textContent = `公开版仅提供 ${sourceId} 对应的静态知识说明；内部源码位置与原文未发布。`;
      }
    } catch (error) {
      if (knowledgeToken !== sequence) return;
      const message = `知识登记读取失败：${error?.message || error}`;
      const retry = renderLocalEvidenceError(message);
      retry.addEventListener('click', () => { void open(knowledgeId, sourceId); });
      onNotice(message, 'error');
    }
  }

  return {open, close, element: overlay, isOpen: () => !overlay.hidden};
}
