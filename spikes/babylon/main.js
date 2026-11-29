import * as BABYLON from 'babylonjs';
import {createSpikeUi, createWorld, exposeMetrics} from '../shared/ui.js';

const [protocol, spec] = await Promise.all([
  fetch('/spikes/shared/protocol_result.json').then(response => response.json()),
  fetch('/spikes/shared/scene_spec.json').then(response => response.json())
]);
const ui = createSpikeUi('Babylon.js 8.0.0', protocol);
const metrics = exposeMetrics('babylon@8.0.0');
const engine = new BABYLON.Engine(ui.canvas, true, {preserveDrawingBuffer: true});
engine.setHardwareScalingLevel(1 / Math.min(devicePixelRatio, 1.5));
const scene = new BABYLON.Scene(engine);
scene.clearColor = new BABYLON.Color4(0.027, 0.075, 0.11, 1);
scene.fogMode = BABYLON.Scene.FOGMODE_EXP2;
scene.fogColor = new BABYLON.Color3(0.027, 0.075, 0.11);
scene.fogDensity = 0.025;
const camera = new BABYLON.UniversalCamera('player-camera', new BABYLON.Vector3(...spec.player_spawn), scene);
camera.minZ = 0.05; camera.maxZ = 100; camera.fov = 1.134;
const hemi = new BABYLON.HemisphericLight('hemi', new BABYLON.Vector3(0, 1, 0), scene);
hemi.intensity = 1.25; hemi.diffuse = new BABYLON.Color3(0.65, 0.9, 0.85);
const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-4, -10, -6), scene);
sun.intensity = 1.8;

function material(color, emissive = 0x000000) {
  const toColor = value => new BABYLON.Color3(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
  const result = new BABYLON.StandardMaterial('material', scene);
  result.diffuseColor = toColor(color); result.emissiveColor = toColor(emissive); result.specularColor = new BABYLON.Color3(0.15, 0.2, 0.2);
  return result;
}
function box(name, position, size, color, emissive = 0x000000) {
  const mesh = BABYLON.MeshBuilder.CreateBox(name, {width: size[0], height: size[1], depth: size[2]}, scene);
  mesh.position.set(...position); mesh.material = material(color, emissive); mesh.semanticKey = name;
  return mesh;
}
function label(text, position, color = '#a9ffe0') {
  const plane = BABYLON.MeshBuilder.CreatePlane(`label.${text}`, {width: 3.2, height: 0.6}, scene);
  plane.position.set(...position); plane.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
  const texture = new BABYLON.DynamicTexture('label-texture', {width: 512, height: 96}, scene, true);
  texture.hasAlpha = true;
  texture.drawText(text, null, 62, '28px Microsoft YaHei', color, 'rgba(4,18,25,.8)', true);
  const mat = new BABYLON.StandardMaterial('label-material', scene);
  mat.diffuseTexture = texture; mat.emissiveTexture = texture; mat.opacityTexture = texture; mat.disableLighting = true;
  plane.material = mat;
}

const floor = BABYLON.MeshBuilder.CreateGround('floor', {width: 30, height: 30}, scene);
floor.material = material(0x102832);
const grid = BABYLON.MeshBuilder.CreateGround('grid', {width: 30, height: 30, subdivisions: 30}, scene);
grid.position.y = 0.01; grid.material = material(0x16363e); grid.material.wireframe = true;

box('base.research', [-3, 1, -2], [3.4, 2, 2.8], 0x285563);
box('base.roof', [-3, 2.25, -2], [3.8, 0.25, 3.2], 0x407e83);
for (let i = 0; i < 3; i++) box(`base.window.${i}`, [-4.1 + i * 1.1, 1.25, -0.57], [0.7, 0.55, 0.04], 0x75e4cb, 0x1a7b70);
label('研究基地 / MY BASE', [-3, 3, -2]);

const device = box('device.protocol.out', [0, 0.8, 1], [1.3, 1.6, 1.1], 0x1c6e71, 0x063c3c);
const core = BABYLON.MeshBuilder.CreatePolyhedron('protocol-core', {type: 1, size: 0.34}, scene);
core.position.set(0, 1.85, 1); core.material = material(0x9affdd, 0x25e8b2);
const ring = BABYLON.MeshBuilder.CreateTorus('protocol-ring', {diameter: 1.3, thickness: 0.07, tessellation: 48}, scene);
ring.position.set(0, 1.85, 1); ring.material = material(0x60ffd1, 0x60ffd1);
label('真实 CTP 加工设备', [0, 2.9, 1]);

box('facility.remote.model', [4, 1.2, -2], [2.4, 2.4, 2.2], 0x61445f);
for (let i = 0; i < 4; i++) box(`remote.slot.${i}`, [3.35 + i * 0.45, 1.2, -0.88], [0.18, 1.4, 0.06], 0xf2a45d, 0x7b3818);
label('远端设施 · MODEL ONLY', [4, 3.3, -2], '#ffd19a');

const fog = BABYLON.MeshBuilder.CreateIcoSphere('knowledge.fog.reassembly', {radius: 1.25, subdivisions: 2}, scene);
fog.position.set(3, 1.3, 3); fog.material = material(0x825ba8, 0x3d1b6c); fog.material.wireframe = true; fog.material.alpha = 0.5;
label('知识迷雾：接收重组责任', [3, 3, 3], '#d8b5ff');

const npc = new BABYLON.TransformNode('research-companion', scene);
const npcBody = BABYLON.MeshBuilder.CreateCylinder('companion-body', {height: 1.15, diameter: 0.5, tessellation: 12}, scene);
npcBody.position.y = 0.75; npcBody.material = material(0xf2cf80); npcBody.parent = npc;
const npcHead = BABYLON.MeshBuilder.CreateSphere('companion-head', {diameter: 0.46, segments: 12}, scene);
npcHead.position.y = 1.55; npcHead.material = material(0xf4d8bd); npcHead.parent = npc;
label('研究伙伴 · 林博士', [-2, 2.2, 1], '#ffe0a3');

const player = new BABYLON.Vector3(...spec.player_spawn);
let yaw = Math.PI, pitch = -0.08, view = 'first', following = false, paused = false;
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
  yaw += event.movementX * 0.004;
  pitch = Math.max(-1.2, Math.min(1.2, pitch + event.movementY * 0.003));
});
ui.canvas.addEventListener('dblclick', event => {
  const picked = scene.pick(event.clientX, event.clientY);
  if (picked?.hit && picked.pickedMesh === device) ui.inspector.hidden = false;
});
addEventListener('resize', () => engine.resize());
window.__spikeTest = {
  setView(mode) { if (mode !== view) toggleView(); },
  inspect() { ui.inspector.hidden = false; },
  pause: togglePause,
  getPlayer: () => [player.x, player.y, player.z],
  getWorld: () => worldState,
  getView: () => view
};

engine.runRenderLoop(() => {
  const deltaMs = Math.min(engine.getDeltaTime(), 100);
  const dt = deltaMs / 1000;
  const forward = new BABYLON.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const right = new BABYLON.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const movement = BABYLON.Vector3.Zero();
  if (keys.has('KeyW')) movement.addInPlace(forward);
  if (keys.has('KeyS')) movement.subtractInPlace(forward);
  if (keys.has('KeyD')) movement.addInPlace(right);
  if (keys.has('KeyA')) movement.subtractInPlace(right);
  if (movement.lengthSquared()) player.addInPlace(movement.normalize().scale(dt * 3.2));
  player.x = Math.max(-10, Math.min(10, player.x)); player.z = Math.max(-10, Math.min(10, player.z));
  if (following && worldState) {
    camera.position.set(worldState.npc.x - 3, 3.2, worldState.npc.z + 4);
    camera.setTarget(new BABYLON.Vector3(worldState.npc.x, 0.8, worldState.npc.z));
  } else if (view === 'overhead') {
    camera.position.set(player.x, 12, player.z + 4);
    camera.setTarget(new BABYLON.Vector3(player.x, 0, player.z));
  } else {
    camera.position.copyFrom(player);
    camera.rotation.set(pitch, yaw, 0);
  }
  core.rotation.y += dt; ring.rotation.z += dt * 0.5; fog.rotation.y -= dt * 0.12;
  if (worldState) ui.stats.textContent = `${metrics.engine}\n视角 ${following ? 'follow' : view}  位置 ${player.x.toFixed(2)}, ${player.z.toFixed(2)}\nTick ${worldState.tick} / 世界 ${(worldState.simulation_time_ms / 1000).toFixed(1)}s ${worldState.paused ? '已暂停' : '运行中'}\n伙伴 ${worldState.npc.state}\n远端 ${worldState.remote.health} / queue=${worldState.remote.queue}`;
  scene.render();
  metrics.rendered_frames += 1; metrics.last_frame_ms = deltaMs; metrics.frame_samples.push(deltaMs);
  if (metrics.frame_samples.length > 180) metrics.frame_samples.shift();
  metrics.average_frame_ms = metrics.frame_samples.reduce((a, b) => a + b, 0) / metrics.frame_samples.length;
});
