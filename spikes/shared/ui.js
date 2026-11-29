export function createSpikeUi(engineName, protocol) {
  const app = document.querySelector('#app');
  app.innerHTML = `
    <canvas id="world" tabindex="0" aria-label="可进入的三维研究基地"></canvas>
    <div class="hud">
      <div class="brand"><h1>CTP WORLD · 引擎对照实验</h1><p>${engineName} / 同一世界状态 / REAL C++ 证据</p></div>
      <div class="panel" id="inspector" hidden><h2>协议加工设备 · 现场检视</h2><span class="badge">REAL COMPONENT</span><pre id="protocol-details"></pre></div>
      <div class="stats" id="stats"></div>
      <div class="crosshair"></div>
      <div class="controls"><button id="view">V 切换俯视</button><button id="follow">F 跟随伙伴</button><button id="inspect">I 检视设备</button><button id="pause">暂停世界</button></div>
    </div>`;
  const inspector = app.querySelector('#inspector');
  const details = app.querySelector('#protocol-details');
  details.textContent = [
    `请求: ${protocol.request_id}`,
    `组件: ${protocol.component}`,
    `输入: ${protocol.input.size} 字节 / type=${protocol.input.message_type}`,
    `Serial(u64字符串): ${protocol.message.serial}`,
    `分片: ${protocol.segment_count}`,
    ...protocol.segments.map(segment => `#${segment.index} Proxy body=${segment.proxy_data_len} / frame=${segment.frame_size}\n${segment.frame_hex}`),
    `验证: ${protocol.verification.scope}`
  ].join('\n\n');
  return {
    canvas: app.querySelector('#world'),
    inspector,
    stats: app.querySelector('#stats'),
    toggleInspect() { inspector.hidden = !inspector.hidden; },
    viewButton: app.querySelector('#view'),
    followButton: app.querySelector('#follow'),
    inspectButton: app.querySelector('#inspect'),
    pauseButton: app.querySelector('#pause')
  };
}

export function createWorld(onState) {
  const worker = new Worker(new URL('./world_worker.js', import.meta.url));
  let latest = null;
  worker.onmessage = event => { latest = event.data; onState(event.data); };
  return {worker, get latest() { return latest; }};
}

export function exposeMetrics(engineName) {
  const metrics = {engine: engineName, rendered_frames: 0, world_ticks: 0, last_frame_ms: null, average_frame_ms: null, frame_samples: []};
  window.__spikeMetrics = metrics;
  return metrics;
}
