const canvas = new OffscreenCanvas(480, 270);
const context = canvas.getContext('2d');
const state = {
  tick: 0, revision: 0, guest: {x: 70, y: 180, heading: 0, held: false},
  client_frame_id: null, view: 'studio', input_queue: [], display_queue: [],
  next_frame: 1, accepted_key_down: 0, ignored_repeat: 0, released: 0,
  produced: 0, delivered: 0, backpressure_skipped: 0, slow: false
};
const payloads = new Map();
let operationSequence = 1;
function snapshot() {
  return {...state, guest: {...state.guest}, input_queue: state.input_queue.map(item => ({...item})), display_queue: state.display_queue.map(({bitmap, ...item}) => item)};
}
function produce(operationId = null) {
  if (state.display_queue.length >= 4) {
    state.backpressure_skipped += 1;
    return;
  }
  const sequence = state.next_frame++;
  const frameId = `spike-session:frame:${sequence}`;
  context.fillStyle = '#143c42'; context.fillRect(0, 0, 480, 270);
  context.fillStyle = '#245c52';
  for (let index = 0; index < 12; index++) {
    context.beginPath(); context.arc(30 + index * 43, 50 + (index % 3) * 58, 15 + index % 4 * 3, 0, Math.PI * 2); context.fill();
  }
  context.strokeStyle = '#b5d6a0'; context.lineWidth = 3; context.setLineDash([8, 8]);
  context.beginPath(); context.moveTo(30, 220); context.lineTo(440, 40); context.stroke(); context.setLineDash([]);
  const rover = state.guest;
  context.save(); context.translate(rover.x, rover.y); context.rotate(rover.heading);
  context.fillStyle = '#efbd64'; context.fillRect(-18, -12, 36, 24);
  context.fillStyle = '#12262c'; context.fillRect(-15, -17, 10, 5); context.fillRect(5, -17, 10, 5); context.fillRect(-15, 12, 10, 5); context.fillRect(5, 12, 10, 5);
  context.fillStyle = '#8ce8d0'; context.beginPath(); context.moveTo(24, 0); context.lineTo(10, -7); context.lineTo(10, 7); context.closePath(); context.fill(); context.restore();
  context.fillStyle = '#e8f4ed'; context.font = '14px monospace'; context.fillText(`${frameId} · MODEL`, 12, 20);
  const frame = {frame_id: frameId, sequence, revision: state.revision, created_tick: state.tick, operation_id: operationId, width: 480, height: 270, format: 'ImageBitmap', remaining_ticks: state.slow ? 12 : 2};
  const bitmap = canvas.transferToImageBitmap();
  payloads.set(frameId, bitmap);
  state.display_queue.push({...frame, bitmap});
  state.produced += 1;
}
function advance() {
  state.tick += 1;
  const input = state.input_queue[0];
  if (input && --input.remaining_ticks <= 0) {
    state.input_queue.shift();
    state.guest.held = input.phase === 'down';
    if (input.phase === 'up') state.released += 1;
    state.revision += 1;
    produce(input.operation_id);
  }
  if (state.guest.held) {
    state.guest.x = Math.min(440, state.guest.x + Math.cos(state.guest.heading) * 3);
    state.guest.y = Math.max(35, Math.min(240, state.guest.y - Math.sin(state.guest.heading) * 3));
    state.revision += 1;
    if (state.tick % (state.slow ? 1 : 2) === 0) produce();
  }
  const delivery = state.display_queue[0];
  if (delivery && --delivery.remaining_ticks <= 0) {
    state.display_queue.shift();
    payloads.delete(delivery.frame_id);
    state.client_frame_id = delivery.frame_id;
    state.delivered += 1;
    const {bitmap, ...metadata} = delivery;
    postMessage({type: 'frame', frame: {...metadata, delivered_tick: state.tick, bitmap}}, [bitmap]);
  }
  postMessage({type: 'snapshot', state: snapshot()});
}
onmessage = event => {
  const message = event.data;
  if (message.type === 'init') {
    state.slow = message.slow === true;
    state.revision += 1; produce('spike-connect');
  }
  if (message.type === 'view') state.view = message.value === 'software' ? 'software' : 'studio';
  if (message.type === 'key') {
    if (message.phase === 'down' && (message.repeat || state.guest.held || state.input_queue.some(item => item.phase === 'down'))) {
      state.ignored_repeat += 1;
    } else {
      if (message.phase === 'down') state.accepted_key_down += 1;
      state.input_queue.push({message_id: `input-${operationSequence}`, operation_id: `spike-input-${operationSequence++}`, phase: message.phase, remaining_ticks: 2, reason: message.reason || null});
    }
  }
  postMessage({type: 'snapshot', state: snapshot()});
};
setInterval(advance, 50);
