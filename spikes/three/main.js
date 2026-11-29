import * as THREE from 'three';
import {createSpikeUi, createWorld, exposeMetrics} from '../shared/ui.js';

const [protocol, spec] = await Promise.all([
  fetch('/spikes/shared/protocol_result.json').then(response => response.json()),
  fetch('/spikes/shared/scene_spec.json').then(response => response.json())
]);
const ui = createSpikeUi('Three.js 0.180.0', protocol);
const metrics = exposeMetrics('three@0.180.0');
const renderer = new THREE.WebGLRenderer({canvas: ui.canvas, antialias: true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07131c);
scene.fog = new THREE.FogExp2(0x07131c, 0.025);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.05, 100);
scene.add(new THREE.HemisphereLight(0x9adfcf, 0x16212b, 1.8));
const sun = new THREE.DirectionalLight(0xffedcf, 2.4);
sun.position.set(4, 10, 6);
sun.castShadow = true;
scene.add(sun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({color: 0x102832, roughness: 0.88, metalness: 0.1}));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor, new THREE.GridHelper(30, 30, 0x3c716c, 0x1c3c43));

function box(name, position, size, color, emissive = 0x000000) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial({color, emissive, emissiveIntensity: 0.7, roughness: 0.4}));
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}
function label(text, position, color = '#a9ffe0') {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 96;
  const context = canvas.getContext('2d');
  context.fillStyle = 'rgba(4,18,25,.8)'; context.fillRect(0, 0, 512, 96);
  context.strokeStyle = color; context.strokeRect(2, 2, 508, 92);
  context.fillStyle = color; context.font = '28px Microsoft YaHei'; context.textAlign = 'center'; context.fillText(text, 256, 59);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(canvas), transparent: true}));
  sprite.position.set(...position); sprite.scale.set(3.2, 0.6, 1); scene.add(sprite);
}

box('base.research', [-3, 1, -2], [3.4, 2, 2.8], 0x285563);
box('base.roof', [-3, 2.25, -2], [3.8, 0.25, 3.2], 0x407e83);
for (let i = 0; i < 3; i++) box(`base.window.${i}`, [-4.1 + i * 1.1, 1.25, -0.57], [0.7, 0.55, 0.04], 0x75e4cb, 0x1a7b70);
label('研究基地 / MY BASE', [-3, 3, -2]);

const device = box('device.protocol.out', [0, 0.8, 1], [1.3, 1.6, 1.1], 0x1c6e71, 0x063c3c);
device.userData.semanticKey = 'device.protocol.out';
const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.34), new THREE.MeshStandardMaterial({color: 0x9affdd, emissive: 0x25e8b2, emissiveIntensity: 2}));
core.position.set(0, 1.85, 1); scene.add(core);
const ring = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.035, 8, 48), new THREE.MeshBasicMaterial({color: 0x60ffd1}));
ring.position.set(0, 1.85, 1); ring.rotation.x = Math.PI / 2; scene.add(ring);
label('真实 CTP 加工设备', [0, 2.9, 1]);

box('facility.remote.model', [4, 1.2, -2], [2.4, 2.4, 2.2], 0x61445f);
for (let i = 0; i < 4; i++) box(`remote.slot.${i}`, [3.35 + i * 0.45, 1.2, -0.88], [0.18, 1.4, 0.06], 0xf2a45d, 0x7b3818);
label('远端设施 · MODEL ONLY', [4, 3.3, -2], '#ffd19a');

const fog = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 2), new THREE.MeshStandardMaterial({color: 0x825ba8, emissive: 0x3d1b6c, transparent: true, opacity: 0.32, wireframe: true}));
fog.position.set(3, 1.3, 3); scene.add(fog);
label('知识迷雾：接收重组责任', [3, 3, 3], '#d8b5ff');

const npc = new THREE.Group();
const npcBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.65, 4, 8), new THREE.MeshStandardMaterial({color: 0xf2cf80, roughness: 0.7}));
npcBody.position.y = 0.75; npc.add(npcBody);
const npcHead = new THREE.Mesh(new THREE.SphereGeometry(0.23, 16, 12), new THREE.MeshStandardMaterial({color: 0xf4d8bd}));
npcHead.position.y = 1.55; npc.add(npcHead); scene.add(npc);
label('研究伙伴 · 林博士', [-2, 2.2, 1], '#ffe0a3');

const player = new THREE.Vector3(...spec.player_spawn);
let yaw = 0, pitch = -0.08, view = 'first', following = false, paused = false;
let worldState = null;
const keys = new Set();
const world = createWorld(state => {
  worldState = state;
  npc.position.set(state.npc.x, 0, state.npc.z);
  metrics.world_ticks = state.tick;
});
function toggleView() { view = view === 'first' ? 'overhead' : 'first'; ui.viewButton.textContent = view === 'first' ? 'V 切换俯视' : 'V 返回第一人称'; }
function toggleFollow() { following = !following; ui.followButton.textContent = following ? 'F 取消跟随' : 'F 跟随伙伴'; }
function togglePause() { paused = !paused; world.worker.postMessage({type: 'pause', value: paused}); ui.pauseButton.textContent = paused ? '恢复世界' : '暂停世界'; }
ui.viewButton.onclick = toggleView; ui.followButton.onclick = toggleFollow; ui.inspectButton.onclick = ui.toggleInspect; ui.pauseButton.onclick = togglePause;
addEventListener('keydown', event => {
  keys.add(event.code);
  if (event.code === 'KeyV') toggleView();
  if (event.code === 'KeyF') toggleFollow();
  if (event.code === 'KeyI') ui.toggleInspect();
});
addEventListener('keyup', event => keys.delete(event.code));
ui.canvas.addEventListener('pointermove', event => {
  if (event.buttons !== 1) return;
  yaw -= event.movementX * 0.004;
  pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.003, -1.2, 1.2);
});
const raycaster = new THREE.Raycaster();
ui.canvas.addEventListener('dblclick', event => {
  const mouse = new THREE.Vector2(event.clientX / innerWidth * 2 - 1, -(event.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(mouse, camera);
  if (raycaster.intersectObject(device).length) ui.inspector.hidden = false;
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});
window.__spikeTest = {
  setView(mode) { if (mode !== view) toggleView(); },
  inspect() { ui.inspector.hidden = false; },
  pause: togglePause,
  getPlayer: () => player.toArray(),
  getWorld: () => worldState,
  getView: () => view
};

let previous = performance.now();
function frame(now) {
  const deltaMs = Math.min(now - previous, 100); previous = now;
  const dt = deltaMs / 1000;
  const forward = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const movement = new THREE.Vector3();
  if (keys.has('KeyW')) movement.add(forward);
  if (keys.has('KeyS')) movement.sub(forward);
  if (keys.has('KeyD')) movement.add(right);
  if (keys.has('KeyA')) movement.sub(right);
  if (movement.lengthSq()) player.addScaledVector(movement.normalize(), dt * 3.2);
  player.x = THREE.MathUtils.clamp(player.x, -10, 10); player.z = THREE.MathUtils.clamp(player.z, -10, 10);
  if (following && worldState) {
    camera.position.set(worldState.npc.x - 3, 3.2, worldState.npc.z + 4);
    camera.lookAt(worldState.npc.x, 0.8, worldState.npc.z);
  } else if (view === 'overhead') {
    camera.position.set(player.x, 12, player.z + 4);
    camera.lookAt(player.x, 0, player.z);
  } else {
    camera.position.copy(player);
    camera.lookAt(player.x + Math.sin(yaw) * Math.cos(pitch), player.y + Math.sin(pitch), player.z - Math.cos(yaw) * Math.cos(pitch));
  }
  core.rotation.y += dt; ring.rotation.z += dt * 0.5; fog.rotation.y -= dt * 0.12;
  if (worldState) ui.stats.textContent = `${metrics.engine}\n视角 ${following ? 'follow' : view}  位置 ${player.x.toFixed(2)}, ${player.z.toFixed(2)}\nTick ${worldState.tick} / 世界 ${(worldState.simulation_time_ms / 1000).toFixed(1)}s ${worldState.paused ? '已暂停' : '运行中'}\n伙伴 ${worldState.npc.state}\n远端 ${worldState.remote.health} / queue=${worldState.remote.queue}`;
  renderer.render(scene, camera);
  metrics.rendered_frames += 1; metrics.last_frame_ms = deltaMs; metrics.frame_samples.push(deltaMs);
  if (metrics.frame_samples.length > 180) metrics.frame_samples.shift();
  metrics.average_frame_ms = metrics.frame_samples.reduce((a, b) => a + b, 0) / metrics.frame_samples.length;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
