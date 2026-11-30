function i(a,e){const t=document.querySelector("#app");t.innerHTML=`
    <canvas id="world" tabindex="0" aria-label="可进入的三维研究基地"></canvas>
    <div class="hud">
      <div class="brand"><h1>CTP WORLD · 引擎对照实验</h1><p>${a} / 同一世界状态 / REAL C++ 证据</p></div>
      <div class="panel" id="inspector" hidden><h2>协议加工设备 · 现场检视</h2><span class="badge">REAL COMPONENT</span><pre id="protocol-details"></pre></div>
      <div class="stats" id="stats"></div>
      <div class="crosshair"></div>
      <div class="controls"><button id="view">V 切换俯视</button><button id="follow">F 跟随伙伴</button><button id="inspect">I 检视设备</button><button id="pause">暂停世界</button></div>
    </div>`;const s=t.querySelector("#inspector"),r=t.querySelector("#protocol-details");return r.textContent=[`请求: ${e.request_id}`,`组件: ${e.component}`,`输入: ${e.input.size} 字节 / type=${e.input.message_type}`,`Serial(u64字符串): ${e.message.serial}`,`分片: ${e.segment_count}`,...e.segments.map(n=>`#${n.index} Proxy body=${n.proxy_data_len} / frame=${n.frame_size}
${n.frame_hex}`),`验证: ${e.verification.scope}`].join(`

`),{canvas:t.querySelector("#world"),inspector:s,stats:t.querySelector("#stats"),toggleInspect(){s.hidden=!s.hidden},viewButton:t.querySelector("#view"),followButton:t.querySelector("#follow"),inspectButton:t.querySelector("#inspect"),pauseButton:t.querySelector("#pause")}}function o(a){const e=new Worker(new URL("/explorable-software/play/assets/world_worker-BN49RfBv.js",import.meta.url));let t=null;return e.onmessage=s=>{t=s.data,a(s.data)},{worker:e,get latest(){return t}}}function d(a){const e={engine:a,rendered_frames:0,world_ticks:0,last_frame_ms:null,average_frame_ms:null,frame_samples:[]};return window.__spikeMetrics=e,e}export{o as a,i as c,d as e};
