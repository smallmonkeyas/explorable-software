const canvas = document.querySelector('#client');
const context = canvas.getContext('2d');
const worker = new Worker('./worker.js', {type: 'module'});
let clientFrame = null;
let view = 'studio';
let delivered = 0;
const accepted = [];
worker.onmessage = event => {
  const message = event.data;
  if (message.type === 'frame') {
    clientFrame?.bitmap?.close();
    clientFrame = message.frame;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(message.frame.bitmap, 0, 0, canvas.width, canvas.height);
    message.frame.bitmap.close();
    clientFrame = {...message.frame, bitmap: null};
    delivered += 1;
    document.querySelector('#signal').textContent = `已交付 ${delivered} 帧 · 当前视图 ${view}`;
    document.querySelector('#identity').textContent = `${message.frame.frame_id} / guest revision ${message.frame.revision}`;
  }
  if (message.type === 'snapshot') window.__spikeState = message.state;
};
document.querySelector('#view').onclick = () => {
  view = view === 'studio' ? 'software' : 'studio';
  worker.postMessage({type: 'view', value: view});
};
addEventListener('keydown', event => {
  if (event.code !== 'KeyW') return;
  event.preventDefault();
  worker.postMessage({type: 'key', code: 'KeyW', phase: 'down', repeat: event.repeat});
});
addEventListener('keyup', event => {
  if (event.code !== 'KeyW') return;
  event.preventDefault();
  worker.postMessage({type: 'key', code: 'KeyW', phase: 'up', repeat: false});
});
addEventListener('blur', () => worker.postMessage({type: 'key', code: 'KeyW', phase: 'up', repeat: false, reason: 'blur'}));
worker.postMessage({type: 'init', slow: new URLSearchParams(location.search).has('slow')});
window.__spike = {
  getClientFrame: () => clientFrame ? {...clientFrame} : null,
  getDeliveredCount: () => delivered,
  getView: () => view,
  getPixelSignature: () => {
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let hash = 2166136261;
    for (let index = 0; index < data.length; index += 97) hash = Math.imul(hash ^ data[index], 16777619);
    return (hash >>> 0).toString(16);
  }
};
