import {ROVER_OBSTACLES, ROVER_SITES} from './rover_model.js';

const TAU = Math.PI * 2;
function sites() { return Array.isArray(ROVER_SITES) ? ROVER_SITES : Object.values(ROVER_SITES); }
function hash(x, y) {
  let value = Math.imul(x + 31, 374761393) ^ Math.imul(y + 17, 668265263);
  value = Math.imul(value ^ value >>> 13, 1274126177);
  return ((value ^ value >>> 16) >>> 0) / 4294967295;
}

export function createRoverFrameRenderer({width = 640, height = 360} = {}) {
  if (typeof OffscreenCanvas === 'undefined') throw new Error('当前 Worker 不支持 OffscreenCanvas，无法生成模型图像');
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d', {alpha: false});
  if (!context) throw new Error('无法创建 Guest OffscreenCanvas 2D 上下文');
  const payloads = new Map();
  const scale = 27;

  function render({state, tick, frame}) {
    const rover = state.guest.rover;
    const camera = {
      x: Math.max(width / scale / 2, Math.min(44 - width / scale / 2, rover.x)),
      y: Math.max(height / scale / 2, Math.min(30 - height / scale / 2, rover.y))
    };
    const project = (x, y) => ({x: (x - camera.x) * scale + width / 2, y: (y - camera.y) * scale + height / 2});
    const visible = point => point.x > -100 && point.x < width + 100 && point.y > -100 && point.y < height + 100;

    const sky = context.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#173f42'); sky.addColorStop(1, '#0d2d32');
    context.fillStyle = sky; context.fillRect(0, 0, width, height);

    // Deterministic terrain patches: Guest pixels, not a Client reconstruction.
    const tile = 1.4;
    const minX = Math.max(0, Math.floor(camera.x - width / scale / 2) - 1);
    const maxX = Math.min(44, Math.ceil(camera.x + width / scale / 2) + 1);
    const minY = Math.max(0, Math.floor(camera.y - height / scale / 2) - 1);
    const maxY = Math.min(30, Math.ceil(camera.y + height / scale / 2) + 1);
    for (let x = minX; x < maxX; x += tile) for (let y = minY; y < maxY; y += tile) {
      const value = hash(Math.floor(x / tile), Math.floor(y / tile));
      const point = project(x, y);
      context.fillStyle = value > .66 ? 'rgba(109,142,104,.12)' : value < .24 ? 'rgba(5,36,43,.17)' : 'rgba(66,118,99,.07)';
      context.beginPath();
      context.ellipse(point.x, point.y, tile * scale * (.45 + value * .25), tile * scale * .32, value * TAU, 0, TAU);
      context.fill();
      if (value > .78) {
        context.strokeStyle = 'rgba(164,190,128,.28)'; context.lineWidth = 1;
        for (let blade = -1; blade <= 1; blade++) {
          context.beginPath(); context.moveTo(point.x + blade * 4, point.y); context.lineTo(point.x + blade * 5, point.y - 5 - value * 5); context.stroke();
        }
      }
    }

    // A shallow river is the long, readable route through the valley.
    const riverPoints = [[-2, 6], [7, 9], [13, 11], [19, 8], [27, 10], [34, 13], [46, 11]];
    context.lineCap = 'round'; context.lineJoin = 'round';
    context.strokeStyle = '#1b5860'; context.lineWidth = 2.5 * scale;
    context.beginPath();
    riverPoints.forEach(([x, y], index) => {const p = project(x, y); if (index === 0) context.moveTo(p.x, p.y); else context.lineTo(p.x, p.y);}); context.stroke();
    context.strokeStyle = 'rgba(111,200,192,.24)'; context.lineWidth = 1.6 * scale; context.stroke();
    context.strokeStyle = 'rgba(195,239,216,.35)'; context.lineWidth = 1;
    for (let index = 0; index < 13; index++) {
      const x = index * 3.5; const y = 9 + Math.sin(index * 1.7) * 1.3; const p = project(x, y);
      if (!visible(p)) continue;
      context.beginPath(); context.moveTo(p.x - 10, p.y); context.quadraticCurveTo(p.x, p.y - 3, p.x + 12, p.y); context.stroke();
    }

    // The old survey route is visible even before both findings; discoveries annotate it.
    const routes = [[[3, 24], [8, 20], [12, 17], [17, 18], [22, 20], [29, 14], [34, 8]], [[8, 20], [14, 23], [21, 24], [28, 20], [34, 8]]];
    routes.forEach((route, routeIndex) => {
      context.strokeStyle = routeIndex === 0 ? 'rgba(222,197,133,.52)' : 'rgba(177,202,166,.28)';
      context.lineWidth = routeIndex === 0 ? 4 : 3; context.setLineDash([8, 9]); context.beginPath();
      route.forEach(([x, y], index) => {const p = project(x, y); if (index === 0) context.moveTo(p.x, p.y); else context.lineTo(p.x, p.y);}); context.stroke();
    });
    context.setLineDash([]);

    for (const obstacle of ROVER_OBSTACLES) {
      const p = project(obstacle.x, obstacle.y); if (!visible(p)) continue;
      const radius = obstacle.radius * scale;
      context.fillStyle = 'rgba(1,15,19,.32)'; context.beginPath(); context.ellipse(p.x + 7, p.y + 9, radius, radius * .48, 0, 0, TAU); context.fill();
      context.fillStyle = '#536863'; context.strokeStyle = '#809081'; context.lineWidth = 2;
      context.beginPath();
      for (let index = 0; index < 7; index++) {
        const angle = index / 7 * TAU; const r = radius * (.72 + hash(index, Math.floor(obstacle.x)) * .25);
        const x = p.x + Math.cos(angle) * r; const y = p.y + Math.sin(angle) * r * .7;
        if (index === 0) context.moveTo(x, y); else context.lineTo(x, y);
      }
      context.closePath(); context.fill(); context.stroke();
      context.strokeStyle = 'rgba(209,218,179,.25)'; context.beginPath(); context.moveTo(p.x - radius * .4, p.y - radius * .25); context.lineTo(p.x + radius * .15, p.y - radius * .42); context.stroke();
    }

    for (const site of sites()) {
      const p = project(site.x, site.y); if (!visible(p)) continue;
      const found = state.guest.discoveries.includes(site.id);
      const pulse = 1 + Math.sin(tick * .12 + site.x) * .07;
      context.strokeStyle = site.id === 'moss_hollow' ? '#83f2ba' : '#efc87c';
      context.fillStyle = site.id === 'moss_hollow' ? 'rgba(83,211,150,.13)' : 'rgba(221,173,91,.12)';
      context.lineWidth = found ? 3 : 2; context.setLineDash(found ? [] : [5, 6]);
      context.beginPath(); context.arc(p.x, p.y, site.radius * scale * pulse, 0, TAU); context.fill(); context.stroke(); context.setLineDash([]);
      if (site.id === 'moss_hollow') {
        for (let index = 0; index < 14; index++) {
          const angle = index * 2.4; const distance = 8 + (index % 5) * 7;
          context.fillStyle = index % 3 ? '#69c994' : '#b2f2b6';
          context.beginPath(); context.arc(p.x + Math.cos(angle) * distance, p.y + Math.sin(angle) * distance * .55, 2 + index % 3, 0, TAU); context.fill();
        }
      } else {
        context.fillStyle = '#817760'; context.strokeStyle = '#d1b676'; context.lineWidth = 2;
        context.beginPath(); context.moveTo(p.x - 17, p.y + 18); context.lineTo(p.x - 12, p.y - 30); context.lineTo(p.x + 10, p.y - 36); context.lineTo(p.x + 19, p.y + 18); context.closePath(); context.fill(); context.stroke();
        context.strokeStyle = '#ead49c'; context.lineWidth = 1;
        for (let row = 0; row < 3; row++) {context.beginPath();context.moveTo(p.x - 6, p.y - 19 + row * 10);context.lineTo(p.x + 7 - row * 2, p.y - 19 + row * 10);context.stroke();}
      }
      context.font = '600 13px "Microsoft YaHei", sans-serif'; context.textAlign = 'center';
      context.fillStyle = 'rgba(4,19,22,.82)'; context.fillRect(p.x - 58, p.y - site.radius * scale - 29, 116, 22);
      context.fillStyle = found ? '#c8f5d9' : '#f0e4bf'; context.fillText(`${found ? '✓ ' : ''}${site.label}`, p.x, p.y - site.radius * scale - 13);
    }

    // Scan ring comes from the same Guest state as this frame.
    const scan = state.guest.scan;
    const roverPoint = project(rover.x, rover.y);
    if (scan.site_id) {
      context.strokeStyle = '#e9f6bd'; context.lineWidth = 4;
      context.beginPath(); context.arc(roverPoint.x, roverPoint.y, 43, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(.02, scan.progress)); context.stroke();
      context.fillStyle = '#f1f7d6'; context.font = '12px "Microsoft YaHei", sans-serif'; context.textAlign = 'center'; context.fillText(`调查 ${Math.floor(scan.progress * 100)}%`, roverPoint.x, roverPoint.y - 52);
    }

    context.save(); context.translate(roverPoint.x, roverPoint.y); context.rotate(rover.heading);
    context.fillStyle = 'rgba(0,8,12,.38)'; context.beginPath(); context.ellipse(4, 10, 28, 15, 0, 0, TAU); context.fill();
    context.fillStyle = '#18272c';
    for (const y of [-16, 12]) for (const x of [-17, 7]) context.fillRect(x, y, 11, 6);
    context.fillStyle = '#d4a354'; context.strokeStyle = '#ffe0a0'; context.lineWidth = 1.5;
    context.beginPath(); context.roundRect(-22, -14, 42, 28, 5); context.fill(); context.stroke();
    context.fillStyle = '#294b50'; context.beginPath(); context.roundRect(-12, -10, 22, 20, 3); context.fill();
    context.strokeStyle = '#8be5c4'; context.lineWidth = 3; context.beginPath(); context.moveTo(1, 0); context.lineTo(16, 0); context.stroke();
    context.fillStyle = '#8be5c4'; context.beginPath(); context.moveTo(29, 0); context.lineTo(16, -8); context.lineTo(16, 8); context.closePath(); context.fill();
    context.fillStyle = '#ecf9d8'; context.beginPath(); context.arc(-8, -4, 3, 0, TAU); context.fill();
    context.restore();

    // Minimal map and model identity are painted into the Guest image itself.
    const map = {x: width - 126, y: 35, w: 110, h: 75};
    context.fillStyle = 'rgba(4,19,24,.82)'; context.fillRect(map.x, map.y, map.w, map.h);
    context.strokeStyle = 'rgba(164,211,188,.45)'; context.strokeRect(map.x, map.y, map.w, map.h);
    for (const site of sites()) {
      context.fillStyle = state.guest.discoveries.includes(site.id) ? '#dcf4b0' : '#d0af69';
      context.beginPath(); context.arc(map.x + site.x / 44 * map.w, map.y + site.y / 30 * map.h, 3, 0, TAU); context.fill();
    }
    context.fillStyle = '#77f0c1'; context.beginPath(); context.arc(map.x + rover.x / 44 * map.w, map.y + rover.y / 30 * map.h, 3.5, 0, TAU); context.fill();
    context.textAlign = 'left'; context.font = '10px Consolas, monospace'; context.fillStyle = '#b9d7cc'; context.fillText('VALLEY FIELD MAP', map.x, map.y - 8);
    context.fillStyle = 'rgba(4,17,21,.78)'; context.fillRect(10, 10, 270, 20); context.fillStyle = '#b6d9cd'; context.fillText(`${frame.frame_id} · SIMULATION MODEL`, 16, 24);
    context.fillStyle = 'rgba(4,17,21,.78)'; context.fillRect(10, height - 31, 430, 21); context.fillStyle = '#d7e7d9'; context.font = '11px "Microsoft YaHei", sans-serif';
    context.fillText('W/S 前进后退  A/D 转向  Space 调查  Esc 离开终端', 17, height - 16);

    const bitmap = canvas.transferToImageBitmap();
    payloads.set(frame.frame_id, bitmap);
    return {renderer: 'OffscreenCanvas2D', pixel_format: 'RGBA8', payload_registered: true, width, height};
  }

  return {
    render,
    take(frameId) {const bitmap = payloads.get(frameId) || null; payloads.delete(frameId); return bitmap;},
    discard(frameId) {const bitmap = payloads.get(frameId); bitmap?.close(); return payloads.delete(frameId);},
    clear() {for (const bitmap of payloads.values()) bitmap.close(); payloads.clear();},
    get size() {return payloads.size;}
  };
}
