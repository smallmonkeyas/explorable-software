import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import registry from './runtime_coverage.json' with {type: 'json'};
import {createGameUi} from './ui.js';
import {createBusinessUi} from './business_ui.js';
import {createRoverUi} from './rover_ui.js';
import {createSoftwareWorldUi} from './software_world_ui.js';
import {createSourceNavigator} from './source_ui.js';
import {createAuroraUi} from './aurora_ui.js';
import {createAuroraScene, AURORA_TRANSPORT_POSITION} from './aurora_scene.js';
import {createAuroraNavigator} from './aurora_navigation.js';

const requestedExperience = new URLSearchParams(location.search).get('experience');
let businessExperience = ['g04', 'rover', 'aurora'].includes(requestedExperience) ? requestedExperience : 'rover';

const ui = createGameUi(registry);
ui.setBusinessExperience(businessExperience);
ui.setStartupStatus('renderer');
window.__gameReady = false;
let startupFailed = false;
const canvas = ui.elements.world;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
} catch (error) {
  startupFailed = true;
  ui.showStartupFailure({stage: 'renderer', error, worldStarted: false});
  // Keep the original exception visible to browser diagnostics after showing
  // an actionable failure UI; none of the world/worker startup below may run.
  throw error;
}
const QUALITY_LEVELS = {
  performance: {label: '流畅', maxDpr: 1, maxPixels: 2100000},
  balanced: {label: '均衡', maxDpr: 1.5, maxPixels: 3600000},
  high: {label: '清晰', maxDpr: 2, maxPixels: 6200000}
};
let quality = localStorage.getItem('ctp-world-g03-quality') || 'balanced';
if (!QUALITY_LEVELS[quality]) quality = 'balanced';
let renderPixelRatio = 1;
function applyRenderQuality() {
  const profile = QUALITY_LEVELS[quality];
  const budgetRatio = Math.sqrt(profile.maxPixels / Math.max(1, innerWidth * innerHeight));
  renderPixelRatio = Math.min(devicePixelRatio || 1, profile.maxDpr, Math.max(0.75, budgetRatio));
  renderer.setPixelRatio(renderPixelRatio);
  renderer.setSize(innerWidth, innerHeight);
}
applyRenderQuality();
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07141b);
scene.fog = new THREE.Fog(0x07141b, 22, 58);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.05, 100);
scene.add(new THREE.HemisphereLight(0xc4e7e2, 0x17232a, 2.35));
const sun = new THREE.DirectionalLight(0xffe4bf, 3.1);
sun.position.set(5, 12, 7);
scene.add(sun);
const fillLight = new THREE.DirectionalLight(0x77b8d6, 1.25);
fillLight.position.set(-7, 5, 1);
scene.add(fillLight);
const worldLabels = [];
const labelWorldPosition = new THREE.Vector3();

function material(color, emissive = 0x000000, options = {}) {
  return new THREE.MeshStandardMaterial({color, emissive, emissiveIntensity: options.emissiveIntensity ?? 0.65, roughness: options.roughness ?? 0.55, metalness: options.metalness ?? 0.2, transparent: options.transparent ?? false, opacity: options.opacity ?? 1, wireframe: options.wireframe ?? false});
}
function box(name, position, size, color, emissive = 0x000000) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material(color, emissive));
  mesh.name = name;
  mesh.position.set(...position);
  scene.add(mesh);
  return mesh;
}
function label(text, position, color = '#b8ffe4', scale = 2.5, parent = scene) {
  const surface = document.createElement('canvas');
  surface.width = 1024; surface.height = 128;
  const context = surface.getContext('2d');
  context.fillStyle = 'rgba(5,18,24,.88)'; context.fillRect(0, 0, 1024, 128);
  context.strokeStyle = color; context.lineWidth = 3; context.strokeRect(3, 3, 1018, 122);
  context.fillStyle = color; context.font = '600 44px Microsoft YaHei'; context.textAlign = 'center'; context.textBaseline = 'middle';
  context.fillText(text, 512, 65, 940);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, depthTest: true, depthWrite: false}));
  sprite.position.set(...position); sprite.scale.set(scale, scale * 0.125, 1); parent.add(sprite);
  sprite.userData.worldLabel = true;
  sprite.userData.labelText = text;
  sprite.userData.baseScale = scale;
  worldLabels.push(sprite);
  return sprite;
}
function ring(position, radius, color, parent = scene) {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.025, 8, 64), new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.85}));
  mesh.position.set(...position); mesh.rotation.x = Math.PI / 2; parent.add(mesh);
  return mesh;
}
function part(parent, name, geometry, color, position, rotation = [0, 0, 0], emissive = 0x000000, options = {}) {
  const mesh = new THREE.Mesh(geometry, material(color, emissive, options));
  mesh.name = name;
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  parent.add(mesh);
  return mesh;
}
function pipe(parent, name, start, end, radius, color) {
  const from = new THREE.Vector3(...start);
  const to = new THREE.Vector3(...end);
  const direction = to.clone().sub(from);
  const mesh = part(parent, name, new THREE.CylinderGeometry(radius, radius, direction.length(), 12), color, from.clone().add(to).multiplyScalar(0.5).toArray());
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return mesh;
}

const floor = new THREE.Mesh(new THREE.PlaneGeometry(32, 32), material(0x102832, 0x000000, {roughness: 0.9}));
floor.rotation.x = -Math.PI / 2; scene.add(floor, new THREE.GridHelper(32, 32, 0x3b6964, 0x193b42));
for (const [x, z, width, depth] of [[0, -10, 24, 0.3], [0, 10, 24, 0.3], [-12, 0, 0.3, 20], [12, 0, 0.3, 20]]) {
  box('boundary', [x, 0.45, z], [width, 0.9, depth], 0x25464e);
}
// Paths make the small world readable without turning it into a dashboard.
box('path.device', [0, 0.015, 3.4], [1.3, 0.03, 5.2], 0x1b3f43);
box('path.cross', [0, 0.018, -0.6], [9.5, 0.035, 0.8], 0x213e43);

box('base.research', [-4, 1, -2.5], [3.5, 2, 2.8], 0x285563);
box('base.roof', [-4, 2.22, -2.5], [3.9, 0.25, 3.2], 0x407e83);
for (let i = 0; i < 3; i++) box(`base.window.${i}`, [-5.1 + i * 1.1, 1.25, -1.07], [0.65, 0.52, 0.04], 0x75e4cb, 0x1a7b70);
label('我的研究基地', [-4, 2.85, -2.5]);

const device = new THREE.Group();
device.name = 'device.protocol.out';
device.position.set(0, 0, 1);
device.userData.semanticKey = 'device.protocol.out';
device.userData.interaction = 'device';
scene.add(device);
const deviceBody = part(device, 'processor.armored_housing', new RoundedBoxGeometry(1.75, 1.7, 1.05, 3, 0.09), 0x25434a, [0, 1.12, -0.45]);
part(device, 'processor.front_panel', new RoundedBoxGeometry(1.46, 1.34, 0.08, 2, 0.035), 0x10252d, [0, 1.12, 0.105]);
part(device, 'machine.foundation', new RoundedBoxGeometry(2.75, 0.2, 3.65, 2, 0.05), 0x1c3037, [0, 0.1, 0.35]);
part(device, 'input.belt', new THREE.BoxGeometry(1.25, 0.12, 1.85), 0x111c22, [0, 0.58, 1.12]);
part(device, 'input.tray', new THREE.BoxGeometry(1.4, 0.08, 0.16), 0xc68b3f, [0, 0.65, 2.02]);
part(device, 'output.belt', new THREE.BoxGeometry(2.2, 0.12, 0.92), 0x111c22, [1.75, 0.58, -0.05]);
part(device, 'output.stop', new THREE.BoxGeometry(0.12, 0.3, 1.05), 0xc68b3f, [2.82, 0.71, -0.05]);
const conveyorSlats = [];
for (let index = 0; index < 9; index++) {
  const slat = part(device, `input.slat.${index}`, new THREE.BoxGeometry(1.15, 0.035, 0.075), 0x52636a, [0, 0.66, 0.35 + index * 0.2]);
  conveyorSlats.push(slat);
}
for (const x of [-0.72, 0.72]) {
  pipe(device, 'input.rail', [x, 0.73, 0.25], [x, 0.73, 2.05], 0.035, 0x9cabb0);
}
for (const z of [-0.52, 0.42]) {
  pipe(device, 'output.rail', [0.72, 0.73, z], [2.77, 0.73, z], 0.035, 0x9cabb0);
}
for (const x of [-1.08, 1.08]) {
  part(device, 'frame.upright', new RoundedBoxGeometry(0.14, 2.25, 0.18, 2, 0.025), 0x596b70, [x, 1.15, -0.45]);
}
part(device, 'frame.header', new RoundedBoxGeometry(2.35, 0.18, 0.25, 2, 0.025), 0x6e7e81, [0, 2.24, -0.45]);
const deviceCore = part(device, 'processor.drum', new THREE.CylinderGeometry(0.42, 0.42, 0.82, 32), 0x247e78, [0, 1.2, 0.22], [Math.PI / 2, 0, 0], 0x0c4e49, {emissiveIntensity: 1.1, roughness: 0.3, metalness: 0.65});
const deviceRing = part(device, 'processor.safety_ring', new THREE.TorusGeometry(0.55, 0.055, 10, 64), 0xd59a48, [0, 1.2, 0.66], [0, 0, 0]);
for (let index = 0; index < 8; index++) {
  const angle = index / 8 * Math.PI * 2;
  part(device, `processor.bolt.${index}`, new THREE.CylinderGeometry(0.035, 0.035, 0.055, 8), 0xbac8c8, [Math.cos(angle) * 0.55, 1.2 + Math.sin(angle) * 0.55, 0.69], [Math.PI / 2, 0, 0]);
}
const robotShoulder = new THREE.Group();
robotShoulder.position.set(-1.22, 1.45, 0.15);
device.add(robotShoulder);
part(robotShoulder, 'robot.joint', new THREE.SphereGeometry(0.16, 16, 12), 0xc78c3f, [0, 0, 0]);
part(robotShoulder, 'robot.upper_arm', new RoundedBoxGeometry(0.18, 0.78, 0.2, 2, 0.035), 0xd49b4f, [0.22, -0.3, 0.15], [0, 0, -0.55]);
const robotClaw = new THREE.Group();
robotClaw.position.set(0.43, -0.62, 0.15);
robotShoulder.add(robotClaw);
part(robotClaw, 'robot.wrist', new THREE.CylinderGeometry(0.1, 0.1, 0.22, 12), 0x73868a, [0, 0, 0]);
for (const x of [-0.11, 0.11]) part(robotClaw, 'robot.gripper', new THREE.BoxGeometry(0.055, 0.26, 0.08), 0xc4d0d0, [x, -0.18, 0]);
const deviceStatusLight = part(device, 'status.lamp', new THREE.SphereGeometry(0.095, 16, 12), 0x65e6b3, [0.82, 2.37, -0.45], [0, 0, 0], 0x36e2a1, {emissiveIntensity: 2});
pipe(device, 'status.stem', [0.82, 2.22, -0.45], [0.82, 2.31, -0.45], 0.035, 0x73868a);
const deviceLabel = label('协议加工台 · REAL C++', [0, 2.85, -0.35], '#a9ffe0', 2.35, device);
device.traverse(object => {if (object.isMesh) object.userData.interaction = 'device';});
const infeedParcel = new THREE.Group();
part(infeedParcel, 'input.local_payload', new RoundedBoxGeometry(0.48, 0.3, 0.42, 2, 0.04), 0xb2864b, [0, 0, 0]);
part(infeedParcel, 'input.local_payload_band', new THREE.BoxGeometry(0.5, 0.07, 0.44), 0x6ed4be, [0, 0.02, 0], [0, 0, 0], 0x215f56);
infeedParcel.position.set(0, 0.87, 1.9);
infeedParcel.visible = false;
device.add(infeedParcel);
const interactionHalo = ring([0, 0.045, 1.35], 1.75, 0x5ff0bd);
interactionHalo.material.opacity = 0.16;
let machineMode = 'idle';
let machineModeSince = performance.now();
let interactionPulseUntil = 0;
function setMachineMode(mode) {
  machineMode = mode;
  machineModeSince = performance.now();
  ui.setMachineStatus(mode);
}

const remote = box('facility.remote.model', [4, 1.2, -2], [2.4, 2.4, 2.2], 0x3d4a52);
remote.userData.semanticKey = 'facility.remote.model';
remote.userData.interaction = 'remote';
part(remote, 'remote.front_panel', new RoundedBoxGeometry(2.08, 1.95, 0.055, 2, 0.025), 0x1c2b33, [0, 0, 1.105]);
part(remote, 'remote.roof', new RoundedBoxGeometry(2.72, 0.18, 2.48, 2, 0.035), 0x69777b, [0, 1.3, 0]);
part(remote, 'remote.output_sill', new THREE.BoxGeometry(2.3, 0.16, 0.45), 0x9a7346, [0, -0.96, 1.25]);
for (const x of [-1.16, 1.16]) {
  part(remote, 'remote.corner_post', new THREE.BoxGeometry(0.11, 2.5, 0.12), 0x7b898b, [x, 0, 1.12]);
  pipe(remote, 'remote.side_pipe', [x, -0.85, -0.65], [x, 0.85, -0.65], 0.055, 0x829496);
}
for (let index = 0; index < 4; index++) part(remote, 'remote.roof_vent', new THREE.BoxGeometry(0.32, 0.16, 0.72), 0x263942, [-0.6 + index * 0.4, 1.45, -0.25]);
const remoteBeacon = part(remote, 'remote.model_beacon', new THREE.SphereGeometry(0.085, 12, 10), 0xe7a558, [0.9, 1.48, 0.65], [0, 0, 0], 0xc56a24, {emissiveIntensity: 1.5});
const remoteBars = [];
for (let i = 0; i < 5; i++) {
  const bar = box(`remote.stock.${i}`, [3.35 + i * 0.34, 1.2, -0.87], [0.16, 1.35, 0.05], 0xf2a45d, 0x7b3818);
  remoteBars.push(bar);
}
const remoteQueueBars = [];
for (let i = 0; i < 6; i++) {
  const bar = box(`remote.queue.${i}`, [3.15 + i * 0.34, 0.35, -0.82], [0.22, 0.22, 0.12], 0x68b7ca, 0x173e50);
  remoteQueueBars.push(bar);
}
const remoteVehicle = new THREE.Group();
part(remoteVehicle, 'transport.vehicle_body', new RoundedBoxGeometry(0.8, 0.32, 1.05, 2, 0.05), 0xb47a3e, [0, 0.42, 0]);
part(remoteVehicle, 'transport.vehicle_cargo', new RoundedBoxGeometry(0.66, 0.42, 0.65, 2, 0.04), 0x4b7d72, [0, 0.72, -0.08]);
for (const x of [-0.38, 0.38]) for (const z of [-0.32, 0.32]) part(remoteVehicle, 'transport.wheel', new THREE.CylinderGeometry(0.13, 0.13, 0.09, 12), 0x182228, [x, 0.25, z], [0, 0, Math.PI / 2]);
remoteVehicle.position.set(4, 0, -0.6);
scene.add(remoteVehicle);
const remoteLabel = label('MODEL 运输站', [4, 3.1, -2], '#ffd19a');

box('workshop.floor', [-5, 0.12, 2.4], [5.5, 0.24, 5.4], 0x2f4448);
const workshop = new THREE.Group();
workshop.position.set(-5, 0, 2.4);
workshop.userData.interaction = 'workshop';
part(workshop, 'workshop.bench', new RoundedBoxGeometry(1.8, 0.18, 0.85, 2, 0.04), 0x48616a, [0, 0.9, 0]);
for (const x of [-0.72, 0.72]) part(workshop, 'workshop.leg', new THREE.BoxGeometry(0.12, 0.85, 0.12), 0x263c44, [x, 0.44, 0]);
part(workshop, 'workshop.terminal', new RoundedBoxGeometry(0.85, 0.58, 0.08, 2, 0.025), 0x173c4a, [0, 1.35, -0.15], [-0.18, 0, 0], 0x0c5d71, {emissiveIntensity: 1.1});
part(workshop, 'workshop.screen_line', new THREE.BoxGeometry(0.6, 0.045, 0.02), 0x76d8ef, [0, 1.38, -0.1], [-0.18, 0, 0], 0x3aa9c5);
workshop.traverse(object => {if (object.isMesh) object.userData.interaction = 'workshop';});
scene.add(workshop);
label('创造工作间', [-5, 2.6, 2.4], '#b5e4ff');
const buildPads = [
  {kind: 'relay', name: '中继塔', position: [-6, 0, 3]},
  {kind: 'capacitor', name: '电容阵列', position: [-3, 0, 5]},
  {kind: 'archive', name: '研究档案架', position: [-6, 0, 0]}
];
for (const pad of buildPads) {
  ring([pad.position[0], 0.16, pad.position[2]], 0.75, 0x75b9d1);
  label(pad.name, [pad.position[0], 0.75, pad.position[2]], '#b5e4ff', 1.45);
}

const knowledgeNodes = new Map();
const knowledgeCenter = new THREE.Vector3(4, 0, 4.5);
const fogMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.05, 3.05, 0.08, 6), material(0x244c55, 0x152f3d, {transparent: true, opacity: 0.42, roughness: 0.8}));
fogMesh.position.copy(knowledgeCenter).y = 0.06; scene.add(fogMesh);
ring([4, 0.13, 4.5], 2.65, 0x8869b0);
ring([4, 0.14, 4.5], 1.85, 0x4b9c96);
label('知识迷雾 · 实心可观察 / ? 待验证', [4, 4.15, 4.5], '#d8c5ef', 3.1);
registry.entries.forEach((entry, index) => {
  const x = 2.5 + (index % 3) * 1.5;
  const z = 3.1 + Math.floor(index / 3) * 1.35;
  const observable = entry.world_implementation_coverage?.observable === true;
  const geometry = observable ? new THREE.OctahedronGeometry(0.34, 0) : new THREE.IcosahedronGeometry(0.29, 1);
  const node = new THREE.Mesh(geometry, material(observable ? 0x61bca8 : 0x806a9b, observable ? 0x1f6e60 : 0x38244f, {emissiveIntensity: 0.9, transparent: !observable, opacity: observable ? 1 : 0.42}));
  node.position.set(x, 0.8 + (index % 2) * 0.4, z);
  node.userData.knowledgeId = entry.id;
  node.name = entry.id;
  if (!observable) label('?', [0, 0.63, 0], '#ead8ff', 0.62, node);
  scene.add(node);
  knowledgeNodes.set(entry.id, node);
});

const npc = new THREE.Group();
const npcBody = part(npc, 'researcher.coat', new RoundedBoxGeometry(0.52, 0.72, 0.34, 2, 0.08), 0xc6a45d, [0, 0.93, 0]);
part(npc, 'researcher.chest_panel', new THREE.BoxGeometry(0.28, 0.2, 0.025), 0x294a50, [0, 1.02, 0.185]);
part(npc, 'researcher.backpack', new RoundedBoxGeometry(0.38, 0.5, 0.18, 2, 0.04), 0x42555b, [0, 0.98, -0.24]);
for (const side of [-1, 1]) {
  part(npc, 'researcher.arm', new THREE.CapsuleGeometry(0.065, 0.42, 3, 8), 0xb89555, [side * 0.33, 0.92, 0], [0, 0, side * -0.16]);
  part(npc, 'researcher.leg', new THREE.CapsuleGeometry(0.085, 0.42, 3, 8), 0x34464d, [side * 0.13, 0.36, 0]);
  part(npc, 'researcher.boot', new RoundedBoxGeometry(0.18, 0.12, 0.3, 1, 0.025), 0x18272e, [side * 0.13, 0.08, 0.06]);
}
const npcHead = part(npc, 'researcher.head', new THREE.SphereGeometry(0.22, 20, 14), 0xd8b995, [0, 1.54, 0]);
part(npc, 'researcher.hair', new THREE.SphereGeometry(0.225, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), 0x2d3134, [0, 1.6, 0]);
part(npc, 'researcher.visor', new RoundedBoxGeometry(0.28, 0.075, 0.035, 1, 0.015), 0x77c7c1, [0, 1.57, 0.205], [0, 0, 0], 0x1d5656, {emissiveIntensity: 0.7});
const npcLabel = label('林博士', [0, 2.05, 0], '#ffe0a3', 1.15, npc);
npc.position.set(-2, 0, 2);
scene.add(npc);

// G0.4 keeps the old protocol world intact, but presents a separate business
// projection by default. Every business transform below comes from a Worker
// snapshot; clicking the terminal never changes these meshes directly.
const technicalSceneObjects = scene.children.filter(object => !object.isLight);
for (const object of technicalSceneObjects) object.visible = false;
const businessWorld = new THREE.Group();
businessWorld.name = 'business.remote_observation.world';
scene.add(businessWorld);
const businessFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(26, 22),
  material(0x102b33, 0x000000, {roughness: 0.92})
);
businessFloor.rotation.x = -Math.PI / 2;
businessWorld.add(businessFloor);
const businessGrid = new THREE.GridHelper(26, 26, 0x467b78, 0x1c4248);
businessWorld.add(businessGrid);
for (const [x, z, width, depth] of [[0, -8, 22, 0.25], [-10, 0, 0.25, 16], [10, 0, 0.25, 16]]) {
  const wall = part(businessWorld, 'studio.boundary', new THREE.BoxGeometry(width, 0.65, depth), 0x294c54, [x, 0.32, z]);
  wall.userData.businessDecoration = true;
}

const businessTerminal = new THREE.Group();
businessTerminal.name = 'business.cloud_client_terminal';
businessTerminal.position.set(-3, 0, 1.2);
businessTerminal.userData.interaction = 'business_terminal';
businessWorld.add(businessTerminal);
part(businessTerminal, 'terminal.desk', new RoundedBoxGeometry(3.3, 0.18, 1.5, 2, 0.05), 0x49636a, [0, 0.9, 0]);
for (const x of [-1.35, 1.35]) part(businessTerminal, 'terminal.leg', new THREE.BoxGeometry(0.16, 0.9, 1.1), 0x273e46, [x, 0.45, 0]);
part(businessTerminal, 'terminal.monitor_frame', new RoundedBoxGeometry(2.65, 1.55, 0.16, 2, 0.05), 0x172c35, [0, 1.85, -0.35]);
const terminalScreen = part(businessTerminal, 'terminal.monitor_screen', new RoundedBoxGeometry(2.4, 1.3, 0.035, 2, 0.02), 0x123f4b, [0, 1.85, -0.25], [0, 0, 0], 0x0c4f5c, {emissiveIntensity: 0.8});
const clientPivot = new THREE.Group();
clientPivot.name = 'client.delivered_observation_view';
clientPivot.position.set(0, 1.78, -0.17);
businessTerminal.add(clientPivot);
part(clientPivot, 'client.camera_body', new RoundedBoxGeometry(0.55, 0.34, 0.42, 2, 0.04), 0x69c8c2, [0, 0, 0]);
part(clientPivot, 'client.camera_lens', new THREE.CylinderGeometry(0.12, 0.12, 0.18, 20), 0x8ce7dc, [0, 0, -0.28], [Math.PI / 2, 0, 0], 0x2d8f87);
const clientLamp = part(businessTerminal, 'client.delivered_lamp', new THREE.SphereGeometry(0.08, 12, 8), 0x53656a, [1.05, 2.42, -0.18]);
label('工作室 · 客户端已交付画面', [-3, 3.05, 1.2], '#a9ffe5', 2.75, businessWorld);
label('只有 Display 交付才更新', [-3, 2.73, 1.2], '#81cfc7', 1.95, businessWorld);

const businessRemote = new THREE.Group();
businessRemote.name = 'business.virtual_observation_station';
businessRemote.position.set(0.5, 0, -2.2);
businessRemote.userData.interaction = 'business_remote';
businessWorld.add(businessRemote);
part(businessRemote, 'guest.foundation', new RoundedBoxGeometry(3.2, 0.25, 3.2, 2, 0.06), 0x263d46, [0, 0.13, 0]);
part(businessRemote, 'guest.pedestal', new THREE.CylinderGeometry(0.72, 0.92, 1.15, 24), 0x4c6269, [0, 0.82, 0]);
const guestPivot = new THREE.Group();
guestPivot.name = 'guest.observation_camera_actual_state';
guestPivot.position.set(0, 1.55, 0);
businessRemote.add(guestPivot);
part(guestPivot, 'guest.azimuth_ring', new THREE.TorusGeometry(0.68, 0.07, 10, 48), 0xd3a459, [0, -0.12, 0], [Math.PI / 2, 0, 0]);
part(guestPivot, 'guest.camera_body', new RoundedBoxGeometry(1.15, 0.65, 0.85, 3, 0.07), 0xb98747, [0, 0.25, 0]);
part(guestPivot, 'guest.camera_lens', new THREE.CylinderGeometry(0.25, 0.25, 0.35, 24), 0x263e48, [0, 0.25, -0.58], [Math.PI / 2, 0, 0], 0x153e4b);
const guestLamp = part(guestPivot, 'guest.actual_lamp', new THREE.SphereGeometry(0.11, 16, 10), 0x53656a, [0.43, 0.55, -0.25]);
label('远端虚拟观测站 · Guest 现场', [0.5, 2.95, -2.2], '#ffd19a', 2.75, businessWorld);
label('游戏业务模型 · 非 CTP 工业控制能力', [0.5, 2.62, -2.2], '#d8b98e', 2.25, businessWorld);
businessTerminal.traverse(object => { if (object.isMesh) object.userData.interaction = 'business_terminal'; });
businessRemote.traverse(object => { if (object.isMesh) object.userData.interaction = 'business_remote'; });
const legacyBusinessObjects = [clientPivot, clientLamp, businessRemote];

const businessChainNodes = new Map();
const businessChain = [
  ['client_input_accepted', '客户端操作'],
  ['guest_application_changed', 'Guest 变化'],
  ['display_frame_delivered', '显示交付'],
  ['client_view_presented', '客户端呈现']
];
businessChain.forEach(([eventType, text], index) => {
  const x = -3.3 + index * 2.2;
  const node = part(businessWorld, `business.chain.${eventType}`, new THREE.CylinderGeometry(0.19, 0.19, 0.12, 20), 0x4b5d62, [x, 0.11, 2.9]);
  businessChainNodes.set(eventType, node);
  const caption = label(text, [x, 0.58, 2.9], '#b8d9d5', 1.0, businessWorld);
  legacyBusinessObjects.push(node, caption);
  if (index < businessChain.length - 1) {
    const link = pipe(businessWorld, 'business.chain.link', [x + 0.28, 0.1, 2.9], [x + 1.92, 0.1, 2.9], 0.025, 0x4b7776);
    legacyBusinessObjects.push(link);
  }
});

// G0.5b turns the same studio into a place with persistent, useful outcomes.
// These meshes depend only on findings whose delivered Frame was visibly acknowledged.
const roverStudio = new THREE.Group();
roverStudio.name = 'rover.personal_field_station';
businessWorld.add(roverStudio);
const sampleRack = new THREE.Group();
sampleRack.position.set(4.2, 0, 1.4);
roverStudio.add(sampleRack);
part(sampleRack, 'samples.backboard', new RoundedBoxGeometry(3.2, 2.25, 0.16, 2, 0.04), 0x29434a, [0, 1.35, 0]);
for (const y of [0.55, 1.35]) part(sampleRack, 'samples.shelf', new RoundedBoxGeometry(3.35, 0.12, 0.72, 2, 0.025), 0x8b704c, [0, y, 0.25]);
label('我的样本架 · 等待谷地成果', [4.2, 3.05, 1.4], '#d8f3c4', 2.35, roverStudio);
const sampleMeshes = new Map();
for (const [index, site] of [
  {id: 'moss_hollow', label: '光苔光谱', color: 0x79e6a6, emissive: 0x2f9a68},
  {id: 'wind_tablet', label: '风蚀碑拓片', color: 0xd8b678, emissive: 0x80612e}
].entries()) {
  const x = -0.78 + index * 1.56;
  const pedestal = part(sampleRack, `samples.${site.id}.pedestal`, new RoundedBoxGeometry(1.15, 0.12, 0.58, 2, 0.025), 0x456069, [x, 0.68, 0.28]);
  const specimen = part(sampleRack, `samples.${site.id}.delivered`, site.id === 'moss_hollow' ? new THREE.IcosahedronGeometry(0.3, 1) : new RoundedBoxGeometry(0.5, 0.65, 0.12, 2, 0.03), site.color, [x, 1.12, 0.28], [0, 0, 0], site.emissive, {emissiveIntensity: 0.65});
  specimen.visible = false;
  sampleMeshes.set(site.id, specimen);
  label(site.label, [x, 0.42, 0.63], '#d5e9dc', 0.9, sampleRack);
  pedestal.userData.deliveredOnly = true;
}
const routeTable = new THREE.Group();
routeTable.position.set(4.2, 0, -2.3);
roverStudio.add(routeTable);
part(routeTable, 'map.table', new RoundedBoxGeometry(2.8, 0.16, 1.8, 2, 0.04), 0x466068, [0, 0.85, 0]);
for (const x of [-1.1, 1.1]) part(routeTable, 'map.leg', new THREE.BoxGeometry(0.13, 0.82, 0.13), 0x283f47, [x, 0.42, 0]);
const routeMapLight = part(routeTable, 'map.completed_route', new THREE.TorusGeometry(0.48, 0.035, 8, 48), 0x52686b, [0, 0.96, 0], [Math.PI / 2, 0, 0], 0x000000);
label('谷地地图 · 两处记录可补全旧路线', [4.2, 1.65, -2.3], '#b9dce5', 2.2, roverStudio);
function updateRoverWorld(rover) {
  if (!rover) return;
  const findings = Array.isArray(rover.client?.presented_findings) ? rover.client.presented_findings : [];
  for (const [siteId, mesh] of sampleMeshes) mesh.visible = findings.includes(siteId);
  const complete = findings.includes('moss_hollow') && findings.includes('wind_tablet');
  routeMapLight.material.color.setHex(complete ? 0x9be7b5 : 0x52686b);
  routeMapLight.material.emissive.setHex(complete ? 0x3a9d70 : 0x000000);
  routeMapLight.material.emissiveIntensity = complete ? 1.2 : 0.2;
}
let deliveredFrameTexture = null;
const auroraWorld = createAuroraScene({scene, material, part, label, ring});
const auroraNavigator = createAuroraNavigator({obstacles: auroraWorld.obstacles});
ui.setStartupStatus('resources');

function updateBusinessWorld(business) {
  if (!business) return;
  // Positive model angles turn the physical camera clockwise when seen above.
  guestPivot.rotation.y = -THREE.MathUtils.degToRad(business.guest.angle_deg);
  clientPivot.rotation.y = -THREE.MathUtils.degToRad(business.client.angle_deg);
  for (const [lamp, enabled] of [[guestLamp, business.guest.lamp_on], [clientLamp, business.client.lamp_on]]) {
    lamp.material.color.setHex(enabled ? 0xffd76b : 0x53656a);
    lamp.material.emissive.setHex(enabled ? 0xe3a92e : 0x000000);
    lamp.material.emissiveIntensity = enabled ? 2 : 0.4;
  }
  const latestOperation = business.operations[business.operations.length - 1];
  const completedTypes = new Set(
    business.events
      .filter(event => event.operation_id === latestOperation?.operation_id)
      .map(event => event.type)
  );
  for (const [type, node] of businessChainNodes) {
    const complete = completedTypes.has(type);
    node.material.color.setHex(complete ? 0x5ee1ad : 0x4b5d62);
    node.material.emissive.setHex(complete ? 0x1b7459 : 0x000000);
  }
}
let presentedWorldMode = null;
function applyWorldMode(mode) {
  const business = mode !== 'technical_lab';
  const legacy = business && businessExperience === 'g04';
  const aurora = business && businessExperience === 'aurora';
  const rover = business && !legacy && !aurora;
  businessWorld.visible = business && !aurora;
  roverStudio.visible = rover;
  auroraWorld.root.visible = aurora;
  for (const object of technicalSceneObjects) object.visible = !business;
  for (const object of legacyBusinessObjects) object.visible = legacy;
  // Each experience owns only presentation. The Worker continues every model.
  npc.visible = !business || rover;
  if (terminalScreen) {
    terminalScreen.material.map = rover ? deliveredFrameTexture : null;
    terminalScreen.material.color.setHex(rover && deliveredFrameTexture ? 0xffffff : 0x123f4b);
    terminalScreen.material.emissive.setHex(rover ? 0x000000 : 0x0c4f5c);
    terminalScreen.material.needsUpdate = true;
  }
  const presentationKey = `${mode}:${businessExperience}`;
  if (presentedWorldMode !== presentationKey) {
    if (!aurora) {
      auroraUi.close();
      cancelAuroraNavigation({silent: true});
      if (view === 'third') view = 'first';
    }
    if (rover) {
      ui.closePanels();
      businessUi.hide();
      roverUi.show();
    } else if (legacy) {
      roverUi.leave('legacy_view');
      roverUi.hide();
      ui.closePanels();
      businessUi.show();
    } else if (aurora) {
      roverUi.leave('aurora_view');
      roverUi.hide();
      businessUi.hide();
      closeProjectAtlas();
      if (softwareWorldUi.isOpen()) softwareWorldUi.close();
      ui.closePanels();
      if (view === 'first') view = 'third';
      syncCameraControls();
    } else {
      roverUi.leave('technical_view');
      roverUi.hide();
      businessUi.hide();
      sourceNavigator.close();
    }
    presentedWorldMode = presentationKey;
  }
  if (business) {
    capturedCargoId = null;
    explodedCargoId = null;
    dataFollowId = null;
    inspectionCargoId = null;
    followingCompanion = false;
    pointerInteractionTarget = null;
  }
}
function setBusinessExperience(value) {
  const next = ['g04', 'rover', 'aurora'].includes(value) ? value : 'rover';
  if (next === businessExperience) return;
  roverUi.leave('experience_change');
  businessExperience = next;
  ui.setBusinessExperience(next);
  worker.postMessage({type: 'set_experience', value: next});
  const url = new URL(location.href);
  if (next === 'rover') url.searchParams.delete('experience');
  else url.searchParams.set('experience', next);
  history.replaceState(null, '', url);
  if (latestState) {
    auroraUi.update(latestState, businessExperience === 'aurora' && latestState.mode === 'business');
    applyWorldMode(latestState.mode);
    roverUi.update(latestState, businessExperience === 'rover');
    businessUi.update(latestState, businessExperience === 'g04');
    auroraWorld.update(latestState, performance.now());
  }
}

const player = new THREE.Vector3(0, 1.7, 6);
let latestState = null;
let playerInitialized = false;
let yaw = 0, pitch = -0.08, view = businessExperience === 'aurora' ? 'third' : 'first';
let auroraOrbitYaw = 0;
let auroraOrbitPitch = 0.52;
let auroraCameraDistance = 8.4;
let auroraCameraReady = false;
const auroraMove = {
  status: 'idle', targetKey: null, intent: null, path: [], pathIndex: 0,
  destination: null, targetAnchor: null, lastReplanAt: 0, requestId: 0,
  failureReason: null, replans: 0
};
const auroraMoveEvents = [];
const auroraGestureMetrics = {taps: 0, drags: 0, pinches: 0, cancels: 0, lastGesture: null, lastPinchRatio: 1};
let followingCompanion = false;
let dataFollowId = null;
let inspectionCargoId = null;
let capturedCargoId = null;
let explodedCargoId = null;
let focusPoint = null;
let focusUntil = 0;
let busy = false;
let lastRequest = null;
let latestResponse = null;
let backendOnline = false;
const keys = new Set();
const constructedMeshes = new Map();
const protocolMeshes = new Map();
const protocolResponses = new Map();
const pendingPreparations = new Map();
const backendVariants = new Map();
const knowledgeBaseHeights = new Map([...knowledgeNodes].map(([id, node]) => [id, node.position.y]));
const metrics = {rendered_frames: 0, world_ticks: 0, average_frame_ms: null, frame_samples: [], webgl_renderer: 'unknown', last_interaction_feedback_ms: null, request_attempts: 0, recovered_responses: 0};

function createBuilding(building) {
  if (constructedMeshes.has(building.semantic_key)) return;
  const [x, , z] = building.position;
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  if (building.kind === 'relay') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.4, 2.6, 8), material(0x6c9dac, 0x173d4c)); tower.position.y = 1.3; group.add(tower);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.04, 6, 32), new THREE.MeshBasicMaterial({color: 0x83dcff})); halo.position.y = 2.4; halo.rotation.x = Math.PI / 2; group.add(halo);
  } else if (building.kind === 'capacitor') {
    for (let i = 0; i < 3; i++) {const cell = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.5, 12), material(0x4f8b86, 0x1a6057)); cell.position.set((i - 1) * 0.55, 0.75, 0); group.add(cell);}
  } else {
    const archive = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.6, 0.45), material(0x6f658e, 0x32264d)); archive.position.y = 0.8; group.add(archive);
    for (let i = 0; i < 4; i++) {const book = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.16, 0.5), material(0xb69cd4, 0x392953)); book.position.y = 0.35 + i * 0.32; group.add(book);}
  }
  label(building.label, [0, 2.9, 0], '#b5e4ff', 1.7, group);
  scene.add(group);
  constructedMeshes.set(building.semantic_key, group);
}

function segmentStructure(segment) {
  const proxyHeaderSize = segment.frame_size - segment.proxy_data_len;
  const ctpHeaderSize = segment.has_ctp_header ? segment.proxy_data_len - segment.payload_size : 0;
  return {
    proxy_header_size: proxyHeaderSize,
    ctp_header_size: ctpHeaderSize,
    payload_frame_offset: proxyHeaderSize + ctpHeaderSize,
    payload_offset: segment.payload_offset,
    payload_size: segment.payload_size,
    frame_size: segment.frame_size,
    has_ctp_header: segment.has_ctp_header
  };
}
function createCargoBreakdown(segment, parent) {
  const structure = segmentStructure(segment);
  const breakdown = new THREE.Group();
  breakdown.name = `cargo.breakdown.${segment.index}`;
  breakdown.position.set(0, 0.82, 0);
  const sections = [
    {key: 'proxy', label: `Proxy ${structure.proxy_header_size}B`, size: structure.proxy_header_size, color: 0xe4a14e},
    ...(structure.has_ctp_header ? [{key: 'ctp', label: `CTP ${structure.ctp_header_size}B`, size: structure.ctp_header_size, color: 0x55c9b0}] : []),
    {key: 'payload', label: `Payload ${structure.payload_size}B`, size: structure.payload_size, color: 0x62a9d6}
  ];
  const total = sections.reduce((sum, section) => sum + section.size, 0);
  let cursor = -0.65;
  for (const section of sections) {
    const width = Math.max(0.18, 1.3 * section.size / Math.max(1, total));
    const block = part(breakdown, `cargo.${section.key}`, new RoundedBoxGeometry(width, 0.28, 0.42, 1, 0.025), section.color, [cursor + width / 2, 0, 0], [0, 0, 0], section.color, {emissiveIntensity: 0.18, roughness: 0.5});
    block.userData.byteLength = section.size;
    label(section.label, [cursor + width / 2, 0.36, 0], '#eefcf7', Math.max(0.55, width), breakdown);
    cursor += width + 0.045;
  }
  breakdown.visible = false;
  parent.add(breakdown);
  return breakdown;
}
function createProtocolObject(object, response = null) {
  if (protocolMeshes.has(object.request_id)) return;
  const live = object.presence === 'live_real_component' && response;
  const group = new THREE.Group();
  group.name = object.semantic_key;
  group.userData.requestId = object.request_id;
  group.userData.interaction = 'cargo';
  group.userData.createdAt = performance.now();
  group.userData.live = Boolean(live);
  group.userData.captured = false;
  group.userData.exploded = false;
  group.userData.segmentCount = object.segment_count;
  const result = response?.result;
  object.segments.forEach((segment, index) => {
    const cargo = new THREE.Group();
    cargo.name = `cargo.segment.${index}`;
    cargo.position.set((index % 2) * 0.86, 0, Math.floor(index / 2) * 0.72);
    cargo.userData.requestId = object.request_id;
    cargo.userData.segmentIndex = index;
    cargo.userData.structure = segmentStructure(segment);
    const width = Math.min(0.82, 0.56 + Math.log10(Math.max(10, segment.frame_size)) * 0.045);
    const baseColor = live ? (object.variant === 'reference' ? 0x398b72 : 0xa87542) : 0x655d70;
    const body = part(cargo, 'cargo.shell', new RoundedBoxGeometry(width, 0.46, 0.58, 2, 0.045), baseColor, [0, 0, 0], [0, 0, 0], live ? 0x103d32 : 0x17131d, {wireframe: !live, transparent: !live, opacity: live ? 1 : 0.5, emissiveIntensity: 0.4});
    part(cargo, 'cargo.lid', new RoundedBoxGeometry(width + 0.035, 0.075, 0.62, 1, 0.02), live ? 0x91b8a9 : 0x746c7d, [0, 0.25, 0]);
    for (const x of [-width * 0.28, width * 0.28]) part(cargo, 'cargo.strap', new THREE.BoxGeometry(0.045, 0.5, 0.61), 0xd4a65d, [x, 0, 0]);
    part(cargo, 'cargo.segment_marker', new THREE.BoxGeometry(0.13, 0.18, 0.025), segment.has_ctp_header ? 0x75edbe : 0x6fb9df, [0, 0, 0.305], [0, 0, 0], segment.has_ctp_header ? 0x2b9a73 : 0x265d7b, {emissiveIntensity: 1.1});
    label(`#${segment.index} · ${segment.frame_size}B`, [0, 0.55, 0], live ? '#c8ffe6' : '#c3b7cd', 0.82, cargo);
    const breakdown = createCargoBreakdown(segment, cargo);
    cargo.userData.body = body;
    cargo.userData.breakdown = breakdown;
    cargo.traverse(child => {
      child.userData.requestId = object.request_id;
      child.userData.interaction = 'cargo';
      if (result?.segments[index]?.frame_hex) child.userData.frameHex = result.segments[index].frame_hex;
    });
    group.add(cargo);
  });
  const captureMarker = new THREE.Group();
  captureMarker.name = 'cargo.capture_marker';
  ring([0, -0.83, 0], 0.72, 0x68f0b8, captureMarker);
  part(captureMarker, 'cargo.capture_beacon', new THREE.CylinderGeometry(0.025, 0.13, 1.6, 12, 1, true), 0x63dcae, [0, 0.1, 0], [0, 0, 0], 0x3fbd8c, {transparent: true, opacity: 0.25, emissiveIntensity: 0.6});
  captureMarker.visible = Boolean(live);
  group.add(captureMarker);
  group.userData.captureMarker = captureMarker;
  group.position.set(live ? 0 : 3.2, live ? 1.2 : 0.88, live ? 1.22 : 1.1);
  scene.add(group);
  protocolMeshes.set(object.request_id, group);
  if (response) protocolResponses.set(object.request_id, response);
}

function disposeProtocolGroup(group) {
  const geometries = new Set();
  const materials = new Set();
  group.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.userData.worldLabel) {
      const labelIndex = worldLabels.indexOf(object);
      if (labelIndex >= 0) worldLabels.splice(labelIndex, 1);
    }
    const objectMaterials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    for (const item of objectMaterials) materials.add(item);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const item of materials) {
    item.map?.dispose();
    item.dispose();
  }
  scene.remove(group);
}
function reconcileProtocolCache() {
  const retained = new Set((latestState?.protocol_objects || []).map(object => object.request_id));
  for (const [requestId, group] of protocolMeshes) {
    if (retained.has(requestId)) continue;
    disposeProtocolGroup(group);
    protocolMeshes.delete(requestId);
    protocolResponses.delete(requestId);
    if (capturedCargoId === requestId) capturedCargoId = null;
    if (explodedCargoId === requestId) explodedCargoId = null;
    if (dataFollowId === requestId) dataFollowId = null;
    if (inspectionCargoId === requestId) inspectionCargoId = null;
  }
  for (const requestId of protocolResponses.keys()) {
    if (!retained.has(requestId)) protocolResponses.delete(requestId);
  }
}

let projectAtlasUi = null;
let atlasOpening = false;
let atlasOpenToken = 0;
ui.setStartupStatus('world');
const worker = new Worker(new URL('./world_worker.js', import.meta.url), {type: 'module'});
function failWorldStartup(stage, error = null) {
  if (startupFailed || window.__gameReady) return;
  startupFailed = true;
  ui.showStartupFailure({stage, error, worldStarted: stage !== 'world'});
}
worker.onerror = event => {
  event.preventDefault();
  failWorldStartup('world', event.message || 'World Worker error');
};
worker.onmessageerror = event => failWorldStartup('world', event.data || 'World snapshot could not be deserialized');
const startupTimeout = setTimeout(() => {
  if (!window.__gameReady) failWorldStartup(playerInitialized ? 'resources' : 'world');
}, 30000);
worker.onmessage = event => {
  if (startupFailed) return;
  const message = event.data;
  if (message.type === 'ready') {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1')); } catch { saved = null; }
    worker.postMessage({type: 'init', saved, experience: businessExperience});
  }
  if (message.type === 'snapshot') {
    if (!playerInitialized) ui.setStartupStatus('first_snapshot');
    latestState = message.state;
    metrics.world_ticks = latestState.tick;
    auroraUi.update(latestState, businessExperience === 'aurora' && latestState.mode === 'business');
    applyWorldMode(latestState.mode);
    updateBusinessWorld(latestState.business);
    updateRoverWorld(latestState.rover);
    auroraWorld.update(latestState, performance.now());
    businessUi.update(latestState, businessExperience === 'g04');
    roverUi.update(latestState, businessExperience === 'rover');
    softwareWorldUi.update(latestState);
    projectAtlasUi?.update(latestState);
    if (roverUi.isDriving()) keys.clear();
    if (!playerInitialized) {
      player.set(latestState.player.x, latestState.player.y, latestState.player.z);
      if (isAuroraHome() && !auroraNavigator.isWalkable({x: player.x, z: player.z})) player.set(0, 1.7, 4.15);
      playerInitialized = true;
    }
    npc.userData.targetPosition = {x: latestState.npc.x, z: latestState.npc.z};
    npc.userData.behavior = latestState.npc.state;
    for (const building of latestState.buildings) {
      createBuilding(building);
      constructedMeshes.get(building.semantic_key).visible = latestState.mode === 'technical_lab';
    }
    for (const object of latestState.protocol_objects) createProtocolObject(object, protocolResponses.get(object.request_id) || null);
    reconcileProtocolCache();
    const stockBars = Math.ceil(latestState.remote.stock / Math.max(1, latestState.remote.stock_capacity) * remoteBars.length);
    const queueBars = Math.ceil(latestState.remote.queue / Math.max(1, latestState.remote.queue_capacity) * remoteQueueBars.length);
    remoteBars.forEach((bar, index) => {bar.visible = index < stockBars;});
    remoteQueueBars.forEach((bar, index) => {bar.visible = index < queueBars;});
    remoteVehicle.visible = latestState.remote.in_transit > 0;
    const transportProgress = Math.min(1, latestState.remote.transport_progress_s / Math.max(0.01, latestState.remote.travel_time_s));
    remoteVehicle.position.z = -0.65 + transportProgress * 1.45;
    const blocked = latestState.remote.blocked !== 'none';
    remoteBeacon.userData.blocked = blocked;
    remoteBeacon.material.color.setHex(blocked ? 0xff6f5f : 0xe7a558);
    remoteBeacon.material.emissive.setHex(blocked ? 0xb52d24 : 0xc56a24);
  }
  if (message.type === 'business_event') {
    metrics.last_business_event = message.event.type;
    metrics.last_business_operation_id = message.event.operation_id;
  }
  if (message.type === 'business_action') {
    businessUi.onAction(message);
    if (!message.accepted) ui.notify(`业务操作未接受：${message.reason || '状态未就绪'}`, 'error');
    else if (message.action === 'input') ui.notify('操作意图已进入业务链；客户端画面仍在等待远端显示交付。', 'interaction');
  }
  if (message.type === 'rover_frame') {
    if (roverUi.presentFrame(message.frame)) {
      if (deliveredFrameTexture) deliveredFrameTexture.needsUpdate = true;
      metrics.last_rover_frame_id = message.frame.frame_id;
      metrics.last_rover_frame_revision = message.frame.revision;
      metrics.rover_drawn_frames = (metrics.rover_drawn_frames || 0) + 1;
    }
  }
  if (message.type === 'rover_event') {
    metrics.last_rover_event = message.event.type;
    metrics.last_rover_operation_id = message.event.operation_id;
  }
  if (message.type === 'rover_action') {
    roverUi.onAction(message);
    if (!message.accepted) ui.notify(`探索车操作未接受：${message.reason || '状态未就绪'}`, 'error');
  }
  if (message.type === 'aurora_action_result') {
    metrics.last_aurora_operation_id = message.operation_id;
    if (message.accepted) {
      const labels = {
        drink_tea: '你在居所喝了一杯茶，没有附加任务。',
        care_plant: '你照料了窗边蕨类；林澜仍拥有自己的植物志目标。',
        set_light: '居所灯光已按世界状态切换。',
        rest: '你休息了一会儿，世界继续运转。',
        talk: '林澜回应了你；她也保留自己的节奏。',
        listen_research: '林澜分享了归档问题。是否研究仍由你决定。',
        accept_invitation: '你接受了邀请。先安顿下来，共同记忆要等相处完成后才会写入。',
        decline_invitation: '你拒绝了这次邀请，没有惩罚；林澜继续自己的生活。',
        choose_shared_activity: '你的相处选择已写入世界；这一阶段仍在继续。',
        assist_archiving: '已复用这篇草稿的原请求身份，没有创建第二个任务。',
        cancel_archive: '取消请求已提交；运行中的任务仍需等待停止确认。'
      };
      ui.notify(labels[message.action] || '居所操作已写入世界状态。', 'interaction');
    } else if (message.reason === 'respect_solitude') {
      ui.notify('林澜想先安静读完这一页。她没有迎合玩家，你也没有受到惩罚。', 'research');
    } else {
      ui.notify(`居所操作未接受：${message.reason || '状态未就绪'}`, 'error');
    }
  }
  if (message.type === 'aurora_research_result') {
    metrics.last_aurora_operation_id = message.operation_id;
    if (message.accepted) {
      metrics.last_aurora_experiment_id = message.experiment_id;
      ui.notify('双策略合成时间线已实际执行；结论来自事件与副作用计数，不是真实 Guest 工程验收。', 'research');
    } else ui.notify(`研究未执行：${message.reason || '模型状态未就绪'}`, 'error');
  }
  if (message.type === 'aurora_install_result') {
    metrics.last_aurora_operation_id = message.operation_id;
    if (message.accepted) auroraUi.showTab('shelf');
    else ui.notify(`守候归档器未安装：${message.reason || '需要有效的研究执行'}`, 'error');
  }
  if (message.type === 'companion_dialogue') ui.notify(message.text, 'research');
  if (message.type === 'protocol_committed') {
    protocolResponses.set(message.object.request_id, message.response);
    createProtocolObject(message.object, message.response);
  }
  if (message.type === 'resource_feedback') showResourceFeedback(message);
  if (message.type === 'notice') ui.notify(message.text, message.kind);
  if (message.type === 'protocol_prepared') {
    const pending = pendingPreparations.get(message.request_id);
    if (pending && pending.sourceVariant === message.source_variant) {
      clearTimeout(pending.timer);
      pendingPreparations.delete(message.request_id);
      pending.resolve(message);
    }
  }
  if (message.type === 'save') {
    localStorage.setItem('ctp-world-g0.2-save-v1', JSON.stringify(message.state));
    ui.elements.save.title = `最近自动保存：tick ${message.state.tick}`;
    if (message.manual) ui.notify(`世界已保存：tick ${message.state.tick}，${message.state.protocol_objects.length} 条研究记录。`, 'manual_save');
  }
};

const sourceNavigator = createSourceNavigator({
  onNotice: (text, kind = 'research') => ui.notify(text, kind),
  onClose({focusRestored}) {
    if (!focusRestored && projectAtlasUi?.isOpen()) projectAtlasUi.focus();
    else if (!focusRestored && softwareWorldUi.isOpen()) softwareWorldUi.focus();
    else if (!focusRestored && auroraUi.isOpen()) auroraUi.focus();
  }
});

async function openProjectAtlas() {
  if (businessExperience === 'aurora' && latestState?.mode === 'business') return false;
  if (atlasOpening || projectAtlasUi?.isOpen() || softwareWorldUi.isOpen() || sourceNavigator.isOpen()) return false;
  const token = ++atlasOpenToken;
  atlasOpening = true;
  roverUi.leave('atlas_observation');
  roverUi.setAtlasObservation(true);
  keys.clear();
  ui.closePanels();
  try {
    if (!projectAtlasUi) {
      const {createProjectAtlasUi} = await import('./project_atlas_ui.js');
      if (token !== atlasOpenToken) return false;
      projectAtlasUi = createProjectAtlasUi({
        onOpenSource: knowledgeId => sourceNavigator.open(knowledgeId),
        onReturn: () => roverUi.setAtlasObservation(false),
        hasModalOverlay: () => sourceNavigator.isOpen()
      });
    }
    if (token !== atlasOpenToken) return false;
    projectAtlasUi.open(latestState);
    return true;
  } catch (error) {
    if (token === atlasOpenToken) {
      roverUi.setAtlasObservation(false);
      ui.notify(`Atlas 模块加载失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
    return false;
  } finally {
    if (token === atlasOpenToken) atlasOpening = false;
  }
}

function closeProjectAtlas() {
  atlasOpenToken += 1;
  atlasOpening = false;
  projectAtlasUi?.close();
  roverUi.setAtlasObservation(false);
}

const businessUi = createBusinessUi({
  onConnect: () => worker.postMessage({
    type: 'business_connect',
    operation_id: `connect-${crypto.randomUUID()}`,
    session_id: `session-${crypto.randomUUID()}`
  }),
  onDisconnect: () => worker.postMessage({
    type: 'business_disconnect',
    operation_id: `disconnect-${crypto.randomUUID()}`
  }),
  onInput: (action, value) => worker.postMessage({
    type: 'business_input',
    operation_id: `input-${crypto.randomUUID()}`,
    action,
    value
  }),
  onOpenSource: knowledgeId => sourceNavigator.open(knowledgeId),
  onShowTechnical: () => worker.postMessage({type: 'set_mode', value: 'technical_lab'})
});
const roverUi = createRoverUi({
  onConnect() {
    worker.postMessage({type: 'rover_connect', operation_id: `rover-connect-${crypto.randomUUID()}`});
  },
  onInput(action) {
    const operationId = `rover-input-${crypto.randomUUID()}`;
    worker.postMessage({type: 'rover_input', operation_id: operationId, action});
    return operationId;
  },
  onFramePresented(frame) {
    metrics.rover_presented_frames = (metrics.rover_presented_frames || 0) + 1;
    worker.postMessage({type: 'rover_presented', frame_id: frame.frame_id, operation_id: frame.operation_id || null});
  },
  onDisconnect() {
    worker.postMessage({type: 'rover_disconnect', operation_id: `rover-disconnect-${crypto.randomUUID()}`});
  },
  onOpenSource(knowledgeId) {
    roverUi.leave('source_observation');
    sourceNavigator.open(knowledgeId);
  },
  onShowTechnical() {
    worker.postMessage({type: 'set_mode', value: 'technical_lab'});
  },
  onShowLegacy() {setBusinessExperience('g04');},
  onEnterSoftwareWorld(operationId) {softwareWorldUi.open(operationId);},
  onOpenAtlas() {void openProjectAtlas();},
  onCompanion() {worker.postMessage({type: 'rover_companion'});},
  onNotice(text, kind) {ui.notify(text, kind);}
});
const softwareWorldUi = createSoftwareWorldUi({
  getState: () => latestState,
  onEnter() {
    keys.clear();
    roverUi.leave('software_exploration');
    roverUi.setSoftwareExploration(true);
  },
  onReturn() {
    roverUi.setSoftwareExploration(false);
    roverUi.show();
  },
  onOpenSource(knowledgeId, sourceId = null) {sourceNavigator.open(knowledgeId, sourceId);},
  onNotice(text, kind) {ui.notify(text, kind);}
});
function sendAuroraAction(action, value = null) {
  if (!window.__gameReady) return;
  worker.postMessage({
    type: 'aurora_action',
    action,
    value,
    operation_id: `aurora-action-${crypto.randomUUID()}`
  });
}
function isAuroraHome() {
  return businessExperience === 'aurora' && latestState?.mode === 'business';
}
function recordAuroraMove(type, details = {}) {
  auroraMoveEvents.push({type, requestId: auroraMove.requestId, targetKey: auroraMove.targetKey, ...details});
  if (auroraMoveEvents.length > 80) auroraMoveEvents.shift();
}
function auroraRouteLength(path) {
  let length = 0;
  for (let index = 1; index < path.length; index += 1) {
    length += Math.hypot(path[index].x - path[index - 1].x, path[index].z - path[index - 1].z);
  }
  return length;
}
function cancelAuroraNavigation({silent = false} = {}) {
  const wasMoving = auroraMove.status === 'moving';
  auroraMove.requestId += 1;
  auroraMove.status = 'idle';
  auroraMove.targetKey = null;
  auroraMove.intent = null;
  auroraMove.path = [];
  auroraMove.pathIndex = 0;
  auroraMove.destination = null;
  auroraMove.targetAnchor = null;
  auroraMove.failureReason = null;
  auroraWorld.setNavigationFeedback(null, []);
  auroraUi.setNavigationStatus({status: 'idle'});
  if (wasMoving) {
    recordAuroraMove('cancelled');
    if (!silent) ui.notify('已停下。点击另一个地点可以继续探索。', 'interaction');
  }
}
function completeAuroraRoute() {
  const targetKey = auroraMove.targetKey;
  const intent = auroraMove.intent;
  const target = resolveInteraction(targetKey);
  if (target?.dynamic && Math.hypot(player.x - target.position.x, player.z - target.position.z) > target.range) {
    // A resident keeps living while the player walks. Reaching a stale approach
    // point is not an arrival and must not suppress the actual interaction.
    startAuroraRoute(null, targetKey, intent, {silent: true, replan: true});
    return;
  }
  auroraMove.status = 'arrived';
  auroraMove.path = [];
  auroraMove.pathIndex = 0;
  auroraWorld.setNavigationFeedback(null, []);
  auroraUi.setNavigationStatus({
    status: 'arrived',
    title: target ? `已到达 · ${target.name}` : '已到达目的地',
    detail: target ? target.action : '可以继续点击地面或人物'
  });
  recordAuroraMove('arrived', {destination: auroraMove.destination ? {...auroraMove.destination} : null});
  if (targetKey) {
    interactionPulseUntil = performance.now() + 240;
    ui.pulseInteraction(targetKey);
    scheduleInteractionTone(true);
    activateInteraction(targetKey, intent);
  }
  auroraMove.targetKey = null;
  auroraMove.intent = null;
  auroraMove.targetAnchor = null;
}
function startAuroraRoute(point, targetKey = null, intent = null, {silent = false, replan = false} = {}) {
  if (!window.__gameReady || !isAuroraHome() || !playerInitialized) return false;
  const target = resolveInteraction(targetKey);
  if (targetKey && !target) return false;
  auroraUi.hideWelcome();
  if (target) {
    const currentDistance = Math.hypot(player.x - target.position.x, player.z - target.position.z);
    if (currentDistance <= Math.min(target.range, 1.15)) {
      cancelAuroraNavigation({silent: true});
      auroraMove.targetKey = targetKey;
      auroraMove.intent = intent;
      auroraMove.destination = {x: player.x, z: player.z};
      completeAuroraRoute();
      return true;
    }
  }
  let selected = null;
  if (target) {
    const offsets = target.approachOffsets?.length ? target.approachOffsets : [[0, target.range * 0.7]];
    for (const [offsetX, offsetZ] of offsets) {
      const candidate = {x: target.position.x + offsetX, z: target.position.z + offsetZ};
      const result = auroraNavigator.plan({x: player.x, z: player.z}, candidate);
      if (result.status !== 'ok') continue;
      const length = auroraRouteLength(result.path);
      if (!selected || length < selected.length) selected = {...result, length};
    }
  } else {
    const result = auroraNavigator.plan({x: player.x, z: player.z}, point);
    if (result.status === 'ok') selected = {...result, length: auroraRouteLength(result.path)};
  }
  const replacing = auroraMove.status === 'moving';
  auroraMove.requestId += 1;
  auroraMove.status = selected ? 'moving' : 'unreachable';
  auroraMove.targetKey = selected ? targetKey : null;
  auroraMove.intent = selected ? intent : null;
  auroraMove.path = selected ? selected.path.map(item => ({x: item.x, z: item.z})) : [];
  auroraMove.pathIndex = auroraMove.path.length > 1 ? 1 : 0;
  auroraMove.destination = selected ? {...selected.destination} : null;
  auroraMove.targetAnchor = selected && target?.dynamic ? {x: target.position.x, z: target.position.z} : null;
  auroraMove.failureReason = selected ? null : 'no_walkable_approach';
  if (replan) auroraMove.replans += 1;
  if (!selected) {
    auroraWorld.setNavigationFeedback(null, []);
    auroraUi.setNavigationStatus({
      status: 'unreachable',
      title: target ? `暂时走不到${target.name}` : '那里无法到达',
      detail: '家具或栏杆挡住了所有可行走接近点，请换一个目标'
    });
    recordAuroraMove('unreachable', {reason: auroraMove.failureReason});
    if (!silent) ui.notify(target ? `没有找到通往${target.name}的可行走路径。` : '这个地点被家具或边界挡住了。', 'error');
    return false;
  }
  auroraWorld.setNavigationFeedback(auroraMove.destination, auroraMove.path);
  auroraUi.setNavigationStatus({
    status: 'moving',
    title: target ? `走向${target.name}` : '正在走过去',
    detail: target ? `到达后：${target.action}` : '点击新地点可替换目标 · 右键或 Escape 取消'
  });
  if (replacing && !replan) recordAuroraMove('target_replaced');
  recordAuroraMove(replan ? 'replanned' : 'route_started', {pathPoints: auroraMove.path.length, routeLength: selected.length});
  // Route progress is a hint, not a completed interaction. Its lower priority
  // lets the actual arrival feedback (for example, collected materials) replace it.
  if (!silent && target) ui.notify(`走向${target.name}，到达后${target.action}。`, 'hint');
  return true;
}
function advanceAuroraNavigation(dt, now) {
  if (!isAuroraHome()) return;
  if (auroraMove.status === 'moving' && auroraMove.targetKey && auroraMove.targetAnchor) {
    const target = resolveInteraction(auroraMove.targetKey);
    if (target && Math.hypot(target.position.x - auroraMove.targetAnchor.x, target.position.z - auroraMove.targetAnchor.z) > 0.85 && now - auroraMove.lastReplanAt > 450) {
      auroraMove.lastReplanAt = now;
      startAuroraRoute(null, auroraMove.targetKey, auroraMove.intent, {silent: true, replan: true});
    }
  }
  if (auroraMove.status !== 'moving') return;
  let remaining = dt * 2.8;
  while (remaining > 0 && auroraMove.pathIndex < auroraMove.path.length) {
    const waypoint = auroraMove.path[auroraMove.pathIndex];
    const dx = waypoint.x - player.x;
    const dz = waypoint.z - player.z;
    const distance = Math.hypot(dx, dz);
    if (distance <= remaining) {
      player.x = waypoint.x;
      player.z = waypoint.z;
      auroraMove.pathIndex += 1;
      remaining = Math.max(0, remaining - distance);
    } else {
      player.x += dx / distance * remaining;
      player.z += dz / distance * remaining;
      remaining = 0;
    }
  }
  if (auroraMove.pathIndex >= auroraMove.path.length) completeAuroraRoute();
}
const auroraUi = createAuroraUi({
  onAction: sendAuroraAction,
  onResearch(hypothesis) {
    worker.postMessage({
      type: 'aurora_research',
      operation_id: `aurora-research-${crypto.randomUUID()}`,
      experiment_id: `archive-study-${crypto.randomUUID()}`,
      hypothesis
    });
  },
  onInstall() {
    worker.postMessage({type: 'aurora_install', operation_id: `aurora-install-${crypto.randomUUID()}`});
  },
  onOpenSource(knowledgeId) {
    keys.clear();
    sourceNavigator.open(knowledgeId);
  },
  onCollect() {
    startAuroraRoute(null, 'aurora_remote');
  },
  onNavigate(target, intent = null, value = null) {
    startAuroraRoute(null, target, value === null ? intent : {type: intent, value});
  },
  onCancelMove() {
    auroraGestureMetrics.cancels += 1;
    cancelAuroraNavigation();
  },
  onClose() {keys.clear();}
});
deliveredFrameTexture = new THREE.CanvasTexture(roverUi.canvas);
deliveredFrameTexture.colorSpace = THREE.SRGBColorSpace;
deliveredFrameTexture.minFilter = THREE.LinearFilter;
deliveredFrameTexture.magFilter = THREE.LinearFilter;
if (ui.elements['return-business']) {
  ui.elements['return-business'].onclick = () => worker.postMessage({type: 'set_mode', value: 'business'});
}
ui.elements['open-business'].onclick = () => {
  if (businessExperience === 'rover') roverUi.show();
  else if (businessExperience === 'aurora') auroraUi.open('moment');
  else businessUi.show();
};

function showResourceFeedback(message) {
  if (!['energy', 'materials', 'research'].includes(message.resource) || !Number.isFinite(message.amount)) return;
  ui.pulseResource(message.resource, message.amount);
  if (message.amount <= 0) return;
  const origins = {
    device: [0, 2.2, 1],
    remote: [4, 2.5, -2],
    aurora_remote: [AURORA_TRANSPORT_POSITION.x, 1.7, AURORA_TRANSPORT_POSITION.z],
    workshop: [-5, 1.7, 2.4]
  };
  const projected = new THREE.Vector3(...(origins[message.origin] || origins.remote)).project(camera);
  const target = ui.elements[message.resource].closest('.chip')?.getBoundingClientRect();
  if (!target) return;
  ui.flyResource(message.resource, message.amount,
    {x: (projected.x + 1) * innerWidth / 2, y: (1 - projected.y) * innerHeight / 2},
    {x: target.left + target.width / 2, y: target.top + target.height / 2});
}

function stopCompanionFollow() {
  followingCompanion = false;
  worker.postMessage({type: 'companion_follow', value: false});
}
function syncCameraControls() {
  const aurora = isAuroraHome();
  ui.elements.view.textContent = aurora ? 'V 重置镜头' : view === 'first' ? 'V 俯视' : 'V 第一人称';
  ui.elements.interact.innerHTML = aurora ? '<kbd>E</kbd> 走近互动' : '<kbd>E</kbd> 交互';
  ui.elements['open-business'].textContent = aurora ? '居所手册' : businessExperience === 'rover' ? '云电脑终端' : '业务面板';
  ui.elements.follow.textContent = followingCompanion ? 'F 取消陪同' : 'F 伙伴跟随';
  ui.elements['data-follow'].textContent = dataFollowId ? 'G 停止跟随' : 'G 跟随货物';
  ui.setViewMode(view);
}
function toggleView() {
  if (isAuroraHome()) {
    auroraOrbitYaw = 0;
    auroraOrbitPitch = 0.52;
    auroraCameraDistance = 8.4;
    auroraCameraReady = false;
    view = 'third';
    ui.notify('镜头已回到旅行者身后。拖拽可环绕，滚轮或双指可缩放。', 'hint');
    syncCameraControls();
    return;
  }
  view = view === 'first' ? 'overhead' : 'first';
  dataFollowId = null;
  inspectionCargoId = null;
  pointerInteractionTarget = null;
  stopCompanionFollow();
  syncCameraControls();
}
function toggleCompanion() {
  followingCompanion = !followingCompanion;
  dataFollowId = null;
  inspectionCargoId = null;
  worker.postMessage({type: 'companion_follow', value: followingCompanion});
  syncCameraControls();
}
function togglePause() {
  if (!latestState) return;
  worker.postMessage({type: 'pause', value: !latestState.paused});
  ui.elements.pause.textContent = latestState.paused ? 'P 暂停' : 'P 恢复';
}
function toggleDataFollow() {
  if (dataFollowId) {
    dataFollowId = null;
  } else {
    const latest = [...(latestState?.protocol_objects || [])].reverse().find(object => object.presence === 'live_real_component');
    if (!latest) {
      ui.notify('先执行一次真实实验，再跟随本次协议数据。', 'hint');
      return;
    }
    dataFollowId = latest.request_id;
    stopCompanionFollow();
  }
  syncCameraControls();
}
const INTERACTIONS = {
  device: {object: device, position: new THREE.Vector3(0, 1.1, 1), range: 4.1, name: '协议加工台', action: '打开加工台'},
  remote: {object: remote, position: new THREE.Vector3(4, 1.2, -2), range: 4.0, name: '远端模型堆场', action: '回收模型产物'},
  workshop: {object: workshop, position: new THREE.Vector3(-5, 1.1, 2.4), range: 4.4, name: '创造工作间', action: '使用工作间'},
  business_terminal: {object: businessTerminal, position: new THREE.Vector3(-3, 1.1, 1.2), range: 10, name: '云电脑终端', action: '打开远程观测终端'},
  business_remote: {object: businessRemote, position: new THREE.Vector3(0.5, 1.1, -2.2), range: 10, name: '远端虚拟观测站', action: '核对 Guest 与显示交付'},
  ...auroraWorld.interactions
};
let interactionTarget = null;
let pointerInteractionTarget = null;
let outlinedTarget = null;
let lastUiUpdate = 0;
function interactionFromObject(object) {
  let current = object;
  while (current) {
    if (current.userData.interaction) return current;
    current = current.parent;
  }
  return null;
}
function worldVisible(object) {
  let current = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}
function resolveInteraction(key) {
  if (INTERACTIONS[key]) return INTERACTIONS[key];
  if (key?.startsWith('cargo:')) {
    const requestId = key.slice(6);
    const group = protocolMeshes.get(requestId);
    if (group) return {object: group, position: group.position, range: 4.5, name: `真实协议货物 · ${group.userData.segmentCount} 片`, action: '捕获并拆解'};
  }
  return null;
}
function nearestInteraction() {
  if (view !== 'first' || dataFollowId || followingCompanion || !playerInitialized) return null;
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects([device, remote, workshop, businessWorld, auroraWorld.root, ...protocolMeshes.values()], true);
  for (const hit of hits) {
    if (!worldVisible(hit.object)) continue;
    const anchor = interactionFromObject(hit.object);
    if (!anchor) continue;
    const kind = anchor.userData.interaction;
    const key = kind === 'cargo' ? `cargo:${anchor.userData.requestId}` : kind;
    const candidate = resolveInteraction(key);
    if (!candidate) continue;
    const distance = Math.hypot(player.x - candidate.position.x, player.z - candidate.position.z);
    if (distance <= candidate.range) return key;
  }
  return null;
}
let audioContext = null;
function playInteractionTone(success = true) {
  try {
    if (!audioContext) return;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(success ? 520 : 180, audioContext.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(success ? 760 : 130, audioContext.currentTime + 0.075);
    gain.gain.setValueAtTime(0.055, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.09);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(); oscillator.stop(audioContext.currentTime + 0.1);
  } catch { /* Audio is optional; visual feedback remains synchronous. */ }
}
function primeAudio() {
  try {
    audioContext ||= new AudioContext();
    if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
  } catch { audioContext = null; }
}
function scheduleInteractionTone(success) {
  if (audioContext) playInteractionTone(success);
  else if ('requestIdleCallback' in window) requestIdleCallback(() => {primeAudio(); playInteractionTone(success);}, {timeout: 800});
}
function setCargoExploded(requestId, exploded) {
  const group = protocolMeshes.get(requestId);
  if (!group) return;
  group.userData.exploded = exploded;
  for (const cargo of group.children) {
    if (!cargo.userData.breakdown) continue;
    cargo.userData.breakdown.visible = exploded;
    cargo.userData.body.material.transparent = exploded || !group.userData.live;
    cargo.userData.body.material.opacity = exploded ? 0.18 : group.userData.live ? 1 : 0.5;
    cargo.userData.body.material.needsUpdate = true;
  }
  explodedCargoId = exploded ? requestId : null;
  if (ui.elements['cargo-explode']) ui.elements['cargo-explode'].textContent = exploded ? '合拢货物外壳' : '拆解货物结构';
}
async function loadHistoricalCargo(requestId, group, object) {
  ui.openPanel('history-panel');
  ui.notify('正在按历史记录读取原证据；不会把历史货物标记为本次实时执行。', 'research');
  try {
    const reply = await fetch(`/api/protocol/evidence?directory=${encodeURIComponent(object.evidence_directory)}&variant=${encodeURIComponent(object.variant)}`, {cache: 'no-store', signal: AbortSignal.timeout(4000)});
    if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
    const response = await reply.json();
    if (response.request_id !== requestId || response.status !== 'succeeded' || response.result?.execution_class !== 'real_component' || !Array.isArray(response.result.segments) || response.result.segments.length !== object.segment_count) {
      throw new Error('历史证据身份或结构与保存记录不一致');
    }
    protocolResponses.set(requestId, response);
    latestResponse = response;
    group.userData.captured = true;
    group.userData.captureMarker.visible = false;
    capturedCargoId = requestId;
    inspectionCargoId = requestId;
    dataFollowId = null;
    view = 'overhead';
    pointerInteractionTarget = null;
    stopCompanionFollow();
    syncCameraControls();
    ui.markCargoCaptured();
    ui.showCargo(response, object);
    ui.openPanel('cargo-panel');
    ui.notify('已从原目录恢复只读证据；货物仍保持历史恢复身份，本次未重复执行组件。', 'research');
  } catch (error) {
    ui.notify(`历史证据当前不可读取：${error.message}。已保留历史记录，不声称本次有实时字节流。`, 'error');
  }
}
function captureCargo(requestId) {
  const response = protocolResponses.get(requestId);
  const group = protocolMeshes.get(requestId);
  const object = latestState.protocol_objects.find(item => item.request_id === requestId);
  if (!response || !group) {
    if (group && object) loadHistoricalCargo(requestId, group, object);
    else ui.notify('该货物已按世界历史上限归档出场景；完整证据目录仍由执行服务保存。', 'research');
    return;
  }
  if (explodedCargoId && explodedCargoId !== requestId) setCargoExploded(explodedCargoId, false);
  capturedCargoId = requestId;
  inspectionCargoId = requestId;
  dataFollowId = null;
  view = 'overhead';
  pointerInteractionTarget = null;
  group.userData.captured = true;
  group.userData.captureMarker.visible = false;
  stopCompanionFollow();
  syncCameraControls();
  ui.markCargoCaptured();
  latestResponse = response;
  group.userData.historicalEvidence = object?.presence === 'historical_restored';
  ui.showCargo(response, object);
  ui.openPanel('cargo-panel');
  ui.notify(`已捕获真实货物 ${requestId.slice(0, 8)}；运输位置已固定，可拆解或跟随。`, 'real');
}
function toggleCapturedCargoExplosion() {
  if (!capturedCargoId) return;
  const group = protocolMeshes.get(capturedCargoId);
  const exploded = !group?.userData.exploded;
  inspectionCargoId = capturedCargoId;
  dataFollowId = null;
  view = 'overhead';
  stopCompanionFollow();
  setCargoExploded(capturedCargoId, exploded);
  syncCameraControls();
  ui.notify(exploded ? '近景已展开 Proxy / CTP / Payload 分区；面板保留真实长度与偏移。' : '货物外壳已合拢，真实证据保持不变。', 'research');
}
function followCapturedCargo() {
  if (!capturedCargoId) return;
  dataFollowId = dataFollowId === capturedCargoId ? null : capturedCargoId;
  inspectionCargoId = dataFollowId ? null : capturedCargoId;
  if (dataFollowId) {
    stopCompanionFollow();
    ui.closePanels();
  }
  syncCameraControls();
}
function activateInteraction(target, intent = null) {
  const interaction = resolveInteraction(target);
  if (!interaction) return false;
  const distance = Math.hypot(player.x - interaction.position.x, player.z - interaction.position.z);
  if (distance > interaction.range) {
    ui.notify(`已选中${interaction.name}；还需靠近到 ${interaction.range.toFixed(1)} 米内，当前约 ${distance.toFixed(1)} 米。`, 'interaction');
    return false;
  }
  if (target === 'remote' || target === 'aurora_remote') worker.postMessage({type: 'player_moved', position: player.toArray()});
  if (target?.startsWith('aurora_') && target !== 'aurora_remote') worker.postMessage({type: 'player_moved', position: player.toArray()});
  if (target?.startsWith('cargo:')) captureCargo(target.slice(6));
  else if (target === 'device') ui.openPanel('device-panel');
  else if (target === 'remote' || target === 'aurora_remote') worker.postMessage({type: 'collect_remote'});
  else if (target === 'workshop') ui.openPanel('workshop-panel');
  else if (target === 'business_terminal') businessUi.show();
  else if (target === 'business_remote') {
    businessUi.show();
    ui.notify('左侧是客户端已交付画面，右侧是 Guest 现场直读；二者由显示交付关联。', 'research');
  }
  else if (target === 'aurora_tea') sendAuroraAction('drink_tea');
  else if (target === 'aurora_plant') sendAuroraAction('care_plant');
  else if (target === 'aurora_rest') sendAuroraAction('rest');
  else if (target === 'aurora_garden') sendAuroraAction('observe_garden');
  else if (target === 'aurora_overlook') sendAuroraAction('enjoy_breeze');
  else if (target === 'aurora_talk') {
    const requestedAction = typeof intent === 'string' ? intent : intent?.type;
    const action = ['accept_invitation', 'decline_invitation', 'listen_research', 'choose_shared_activity', 'assist_archiving', 'cancel_archive'].includes(requestedAction)
      ? requestedAction : 'talk';
    const value = intent && typeof intent === 'object' ? intent.value : null;
    sendAuroraAction(action, value);
    auroraUi.open(action === 'listen_research' ? 'research' : ['assist_archiving', 'cancel_archive'].includes(action) ? 'shelf' : 'moment', true);
  }
  else if (target === 'aurora_light') {
    const current = latestState?.aurora.life.light || 'warm';
    sendAuroraAction('set_light', {warm: 'bright', bright: 'dim', dim: 'warm'}[current]);
  }
  else if (target === 'aurora_research') auroraUi.open('research');
  else if (target === 'aurora_shelf') auroraUi.open('shelf');
  return true;
}
function interact() {
  const feedbackStarted = performance.now();
  ui.pulseInteraction(null);
  if (document.activeElement?.matches('input, textarea, select')) return;
  if (isAuroraHome()) {
    const nearby = Object.entries(auroraWorld.interactions)
      .map(([key, target]) => ({key, target, distance: Math.hypot(player.x - target.position.x, player.z - target.position.z)}))
      .filter(item => item.distance <= 2.2)
      .sort((a, b) => a.distance - b.distance)[0]?.key;
    const target = pointerInteractionTarget || nearby;
    if (target) startAuroraRoute(null, target);
    else ui.notify('点击地面移动；点击林澜或设施会自动走近。也可靠近后按 E。', 'hint');
    metrics.last_interaction_complete_ms = performance.now() - feedbackStarted;
    return;
  }
  const usePointer = view === 'overhead' && !dataFollowId && !inspectionCargoId && !followingCompanion;
  const target = usePointer ? pointerInteractionTarget : nearestInteraction();
  interactionPulseUntil = performance.now() + 240;
  ui.pulseInteraction(target);
  metrics.last_interaction_feedback_ms = performance.now() - feedbackStarted;
  const activated = activateInteraction(target);
  scheduleInteractionTone(activated);
  if (!target) ui.notify(usePointer ? '俯视下先将鼠标悬停在设施或货物上，再按 E 或双击；仍需满足距离要求。' : '准星没有对准可交互设施。靠近并将中央准星对准设备。', 'hint');
  metrics.last_interaction_complete_ms = performance.now() - feedbackStarted;
}
function patternHex(size) {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = i % 256;
  let output = '';
  const chunk = 8192;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    output += Array.from(bytes.subarray(offset, offset + chunk), value => value.toString(16).padStart(2, '0')).join('');
  }
  return output;
}
function textHex(text) {
  return Array.from(new TextEncoder().encode(text), value => value.toString(16).padStart(2, '0')).join('');
}
function currentPayloadHex() {
  const preset = ui.elements.preset.value;
  return preset === 'custom' ? textHex(ui.elements.payload.value) : patternHex(Number(preset));
}
function normalizeFailure(request, error) {
  return {
    schema_version: 'ctp_world.execution_response.v1',
    request_id: request.request_id,
    status: 'failed',
    source_variant: request.source_variant,
    idempotent_replay: false,
    error: String(error),
    result: null,
    process: {exit_code: null, duration_ms: null, model: 'local_request_failure'}
  };
}
async function fetchTerminalResponse(request) {
  const deadline = performance.now() + request.timeout_ms + 4000;
  let lastError = '组件响应尚未收到';
  let attempts = 0;
  while (performance.now() < deadline) {
    attempts += 1;
    metrics.request_attempts += 1;
    setMachineMode(attempts === 1 ? 'waiting' : 'executing');
    try {
      const reply = await fetch('/api/protocol/execute', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(request),
        signal: AbortSignal.timeout(Math.max(100, deadline - performance.now()))
      });
      const response = await reply.json();
      if (response.schema_version !== 'ctp_world.execution_response.v1' || response.request_id !== request.request_id || response.source_variant !== request.source_variant) {
        throw new Error('执行响应的身份、版本或实验世界不匹配');
      }
      if (['queued', 'running'].includes(response.status)) {
        lastError = '原请求仍在执行，正在读取同一请求的最终结果';
      } else {
        return {response, attempts};
      }
    } catch (error) {
      lastError = String(error);
    }
    const remaining = deadline - performance.now();
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, Math.min(150, remaining)));
  }
  const response = normalizeFailure(request, `真实结果恢复超时；原请求是否已完成需到证据目录核验，未把网络失败当作组件失败：${lastError}`);
  response.process.model = 'response_recovery_exhausted_outcome_unknown';
  return {response, attempts};
}
function beginInputFeed() {
  if (infeedParcel.visible) return;
  infeedParcel.position.set(0, 0.87, 1.9);
  infeedParcel.userData.startedAt = performance.now();
  infeedParcel.visible = true;
}
async function runRequest(request, isReplay) {
  busy = true;
  beginInputFeed();
  setMachineMode('executing');
  ui.setBusy(true, true);
  ui.elements['protocol-output'].textContent = `正在执行或恢复同一真实请求…\n请求 ${request.request_id}\n世界 ${request.source_variant}`;
  const {response, attempts} = await fetchTerminalResponse(request);
  latestResponse = response;
  if (response.status === 'succeeded') protocolResponses.set(request.request_id, response);
  if (response.idempotent_replay && !isReplay && response.status === 'succeeded') metrics.recovered_responses += 1;
  ui.showResponse(latestResponse);
  if (latestResponse.status !== 'succeeded') infeedParcel.visible = false;
  setMachineMode(latestResponse.status === 'succeeded' ? 'succeeded' : latestResponse.status === 'cancelled' ? 'cancelled' : 'failed');
  ui.elements.retry.disabled = false;
  // A replayed success still reaches the worker: it may be the first response this page actually received.
  // Worker identity checks make repeat submissions no-ops, so no extra reward or cargo can be produced.
  if (!isReplay || latestResponse.status === 'succeeded') worker.postMessage({type: 'protocol_result', response: latestResponse});
  busy = false;
  ui.setBusy(false);
  return attempts;
}
function prepareExecution(request, isRecovery = false) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingPreparations.delete(request.request_id);
      worker.postMessage({type: 'protocol_abort', request_id: request.request_id, source_variant: request.source_variant});
      reject(new Error('世界预检超时；未启动真实组件进程。'));
    }, 2000);
    pendingPreparations.set(request.request_id, {resolve, reject, timer, sourceVariant: request.source_variant});
    worker.postMessage({type: 'protocol_prepare', request_id: request.request_id, source_variant: request.source_variant, recovery: isRecovery});
  });
}
function notStartedFailure(request, error) {
  return {
    ...normalizeFailure(request, error),
    process: {exit_code: null, duration_ms: null, model: 'world_precheck_not_started'}
  };
}
async function executeNew() {
  if (busy) return;
  if (nearestInteraction() !== 'device') {
    ui.notify('请先靠近中央真实协议设备。', 'hint');
    return;
  }
  if (!backendOnline) {
    ui.notify('本地真实执行桥不可用；请启动 backend/server.py。', 'error');
    return;
  }
  if (!latestState || latestState.resources.energy < 5) {
    ui.notify('能量不足：真实实验需要 5 点能量。', 'hint');
    return;
  }
  let payloadHex;
  try { payloadHex = currentPayloadHex(); } catch (error) { ui.notify(String(error), 'error'); return; }
  const request = {
    request_id: crypto.randomUUID(),
    payload_hex: payloadHex,
    message_type: Number(ui.elements['message-type'].value),
    proxy_id: Number(ui.elements['proxy-id'].value),
    timeout_ms: Number(ui.elements.timeout.value),
    source_variant: ui.elements.variant.value
  };
  if (!payloadHex || payloadHex.length / 2 > 200000) {
    ui.notify('Payload 必须在 1 到 200,000 字节之间。', 'error');
    return;
  }
  lastRequest = request;
  interactionPulseUntil = performance.now() + 300;
  ui.pulseInteraction('device');
  playInteractionTone(true);
  beginInputFeed();
  setMachineMode('receiving');
  busy = true;
  ui.setBusy(true, false);
  ui.elements.retry.disabled = true;
  ui.elements['protocol-output'].textContent = `正在进行世界预检…\n请求 ${request.request_id}\n尚未启动真实组件进程。`;
  worker.postMessage({type: 'select_variant', value: request.source_variant});
  try {
    const prepared = await prepareExecution(request);
    if (!prepared.accepted) {
      latestResponse = notStartedFailure(request, prepared.error || '世界预检拒绝；未启动真实组件进程。');
      infeedParcel.visible = false;
      ui.showResponse(latestResponse);
      setMachineMode('failed');
      ui.notify(prepared.error || '世界预检拒绝；未启动真实组件进程。', 'error');
      return;
    }
    await runRequest(request, false);
  } catch (error) {
    latestResponse = notStartedFailure(request, error);
    infeedParcel.visible = false;
    ui.showResponse(latestResponse);
    setMachineMode('failed');
    ui.notify(String(error), 'error');
  } finally {
    busy = false;
    ui.setBusy(false);
  }
}
async function retryLastRequest() {
  if (!lastRequest || busy) return;
  const request = lastRequest;
  busy = true;
  beginInputFeed();
  setMachineMode('receiving');
  ui.setBusy(true, false);
  ui.elements.retry.disabled = true;
  try {
    const alreadyCommitted = latestState?.protocol_objects.some(object => object.request_id === request.request_id);
    if (!alreadyCommitted) {
      const prepared = await prepareExecution(request, true);
      if (!prepared.accepted) {
        latestResponse = notStartedFailure(request, prepared.error || '重试预检被拒绝；未重新读取或执行组件。');
        infeedParcel.visible = false;
        ui.showResponse(latestResponse);
        setMachineMode('failed');
        ui.notify(prepared.error || '重试预检被拒绝。', 'error');
        return;
      }
    }
    const recoveringUnknown = latestResponse?.request_id === request.request_id && latestResponse?.process?.model === 'response_recovery_exhausted_outcome_unknown';
    await runRequest(request, true);
    if (recoveringUnknown && latestResponse.status === 'succeeded') metrics.recovered_responses += 1;
  } catch (error) {
    latestResponse = notStartedFailure(request, error);
    infeedParcel.visible = false;
    ui.showResponse(latestResponse);
    setMachineMode('failed');
    ui.notify(String(error), 'error');
  } finally {
    busy = false;
    ui.setBusy(false);
  }
}
async function cancelRequest() {
  if (!lastRequest || !busy) return;
  await fetch('/api/protocol/cancel', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({request_id: lastRequest.request_id, source_variant: lastRequest.source_variant})}).catch(() => {});
}

ui.elements.execute.onclick = executeNew;
ui.elements.quality.value = quality;
ui.elements.quality.onchange = () => {
  quality = ui.elements.quality.value;
  localStorage.setItem('ctp-world-g03-quality', quality);
  applyRenderQuality();
  ui.notify(`画质已切换为${QUALITY_LEVELS[quality].label}：有效像素比 ${renderPixelRatio.toFixed(2)}。`, 'info');
};
ui.elements.retry.onclick = retryLastRequest;
ui.elements.cancel.onclick = cancelRequest;
ui.elements['cargo-follow'].onclick = followCapturedCargo;
ui.elements['cargo-explode'].onclick = toggleCapturedCargoExplosion;
ui.elements['cargo-knowledge'].onclick = () => {
  ui.openKnowledgeEntry('GEN-K-PROTO-FRAGMENT-001');
  ui.notify('已打开协议分片与证据关联条目；个人认知仍由玩家本人评估。', 'research');
};
ui.elements.preset.onchange = () => {ui.elements.payload.disabled = ui.elements.preset.value !== 'custom';};
ui.elements.variant.onchange = async () => {
  backendOnline = false;
  ui.elements.execute.disabled = true;
  worker.postMessage({type: 'select_variant', value: ui.elements.variant.value});
  await refreshBackendHealth();
};
ui.elements.view.onclick = toggleView;
ui.elements.follow.onclick = toggleCompanion;
ui.elements['data-follow'].onclick = toggleDataFollow;
ui.elements.interact.onclick = interact;
ui.elements.map.onclick = () => {void openProjectAtlas();};
ui.elements.history.onclick = () => ui.togglePanel('history-panel');
ui.elements.save.onclick = () => worker.postMessage({type: 'save', manual: true});
ui.elements.pause.onclick = togglePause;
for (const kind of ['relay', 'capacitor', 'archive']) document.getElementById(`build-${kind}`).onclick = () => {
  worker.postMessage({type: 'player_moved', position: player.toArray()});
  worker.postMessage({type: 'build', kind});
};
for (const mode of ['steady', 'burst']) ui.elements[`mode-${mode}`].onclick = () => {
  worker.postMessage({type: 'player_moved', position: player.toArray()});
  worker.postMessage({type: 'select_transport_mode', value: mode});
};
ui.setKnowledgeFocus(id => {
  const node = knowledgeNodes.get(id);
  if (node) {
    focusPoint = node.position.clone();
    focusUntil = performance.now() + 3000;
    ui.notify(`定位知识节点 ${id}；个人认知仍由玩家本人评估。`, 'research');
  }
});

addEventListener('keydown', event => {
  if (!window.__gameReady) return;
  if (atlasOpening && event.code === 'Escape') {
    event.preventDefault();
    closeProjectAtlas();
    return;
  }
  if (roverUi.isDriving() || softwareWorldUi.isOpen() || projectAtlasUi?.isOpen()) return;
  if (event.code === 'Escape') {
    const sourceWasOpen = sourceNavigator.isOpen();
    if (isAuroraHome()) {
      auroraGestureMetrics.cancels += 1;
      cancelAuroraNavigation({silent: sourceWasOpen});
    }
    closeProjectAtlas();
    sourceNavigator.close();
    ui.closePanels();
    if (!sourceWasOpen) auroraUi.close();
    document.activeElement?.blur();
    keys.clear();
    return;
  }
  if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target?.isContentEditable) return;
  const auroraHome = businessExperience === 'aurora' && latestState?.mode === 'business';
  keys.add(event.code);
  if (event.repeat) return;
  if (['KeyV', 'KeyF', 'KeyG', 'KeyE', 'KeyK', 'KeyM', 'KeyP', 'Space'].includes(event.code)) event.preventDefault();
  if (event.code === 'KeyM') {
    if (auroraHome) ui.notify('居所里可以直接生活、研究或创造；Atlas 仍可从其他业务体验进入。', 'hint');
    else void openProjectAtlas();
    return;
  }
  if (event.code === 'KeyV') toggleView();
  if (event.code === 'KeyF' && latestState?.mode === 'technical_lab') toggleCompanion();
  if (event.code === 'KeyG' && latestState?.mode === 'technical_lab') toggleDataFollow();
  if (event.code === 'KeyE') interact();
  if (event.code === 'KeyK') {
    if (latestState?.mode === 'technical_lab') ui.togglePanel('knowledge-panel');
    else if (businessExperience === 'rover') roverUi.toggleTrace();
    else if (auroraHome) {
      if (auroraUi.isOpen()) auroraUi.close();
      else auroraUi.open();
    } else businessUi.show();
  }
  if (event.code === 'KeyP') togglePause();
});
addEventListener('keyup', event => keys.delete(event.code));
addEventListener('blur', () => keys.clear());
document.addEventListener('visibilitychange', () => {if (document.hidden) keys.clear();});
canvas.addEventListener('pointerdown', primeAudio, {once: true});
const auroraPointers = new Map();
let auroraPinch = null;
function auroraPointerDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
function pickAuroraGround(event) {
  const rect = canvas.getBoundingClientRect();
  const mouse = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  raycaster.setFromCamera(mouse, camera);
  const point = new THREE.Vector3();
  return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point)
    ? {x: point.x, z: point.z} : null;
}
function handleAuroraTap(event) {
  auroraGestureMetrics.taps += 1;
  auroraGestureMetrics.lastGesture = 'tap';
  const picked = pickSceneInteraction(event);
  if (picked.key?.startsWith('aurora_')) {
    pointerInteractionTarget = picked.key;
    startAuroraRoute(null, picked.key);
    return;
  }
  const ground = pickAuroraGround(event);
  if (ground) {
    pointerInteractionTarget = null;
    startAuroraRoute(ground);
  }
}
canvas.addEventListener('pointerdown', event => {
  if (!window.__gameReady || !isAuroraHome()) return;
  if (event.button === 2) {
    event.preventDefault();
    auroraGestureMetrics.cancels += 1;
    cancelAuroraNavigation();
    return;
  }
  if (event.button !== 0) return;
  event.preventDefault();
  canvas.focus({preventScroll: true});
  try {canvas.setPointerCapture(event.pointerId);} catch { /* Synthetic test pointers may not support capture. */ }
  auroraPointers.set(event.pointerId, {
    x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
    startedAt: performance.now(), moved: false, pinched: false, pointerType: event.pointerType
  });
  if (auroraPointers.size === 2) {
    const [first, second] = [...auroraPointers.values()];
    for (const pointer of auroraPointers.values()) {pointer.pinched = true; pointer.moved = true;}
    auroraPinch = {
      startDistance: Math.max(1, auroraPointerDistance(first, second)),
      startCameraDistance: auroraCameraDistance
    };
    auroraGestureMetrics.pinches += 1;
    auroraGestureMetrics.lastGesture = 'pinch_start';
  }
});
canvas.addEventListener('pointermove', event => {
  if (!window.__gameReady) return;
  if (isAuroraHome()) {
    const pointer = auroraPointers.get(event.pointerId);
    if (!pointer) {
      if (event.pointerType === 'mouse' && event.buttons === 0) {
        const picked = pickSceneInteraction(event);
        pointerInteractionTarget = picked.key?.startsWith('aurora_') ? picked.key : null;
        canvas.style.cursor = pointerInteractionTarget ? 'pointer' : 'grab';
      }
      return;
    }
    event.preventDefault();
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (auroraPointers.size >= 2 && auroraPinch) {
      const [first, second] = [...auroraPointers.values()];
      const distance = Math.max(1, auroraPointerDistance(first, second));
      const ratio = distance / auroraPinch.startDistance;
      auroraCameraDistance = THREE.MathUtils.clamp(auroraPinch.startCameraDistance / ratio, 4.2, 12.5);
      auroraGestureMetrics.lastPinchRatio = ratio;
      auroraGestureMetrics.lastGesture = 'pinch';
      return;
    }
    if (pointer.pinched) return;
    if (!pointer.moved && Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) > 6) {
      pointer.moved = true;
      auroraGestureMetrics.drags += 1;
      auroraGestureMetrics.lastGesture = 'drag';
    }
    if (pointer.moved) {
      auroraOrbitYaw -= dx * 0.005;
      auroraOrbitPitch = THREE.MathUtils.clamp(auroraOrbitPitch + dy * 0.003, 0.22, 1.05);
      auroraCameraReady = true;
    }
    return;
  }
  if (event.buttons === 1) {
    yaw -= event.movementX * 0.004;
    pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.003, -1.15, 1.15);
    pointerInteractionTarget = null;
    return;
  }
  if (view !== 'overhead' || dataFollowId || inspectionCargoId || followingCompanion) {
    pointerInteractionTarget = null;
    return;
  }
  pointerInteractionTarget = pickSceneInteraction(event).key || null;
});
function finishAuroraPointer(event, cancelled = false) {
  const pointer = auroraPointers.get(event.pointerId);
  if (!pointer) return;
  const canTap = !cancelled && auroraPointers.size === 1 && !pointer.moved && !pointer.pinched && performance.now() - pointer.startedAt < 700;
  auroraPointers.delete(event.pointerId);
  try {canvas.releasePointerCapture(event.pointerId);} catch { /* Capture is optional. */ }
  if (auroraPointers.size < 2) auroraPinch = null;
  if (canTap) handleAuroraTap(event);
}
canvas.addEventListener('pointerup', event => finishAuroraPointer(event));
canvas.addEventListener('pointercancel', event => finishAuroraPointer(event, true));
canvas.addEventListener('pointerleave', () => {
  if (!auroraPointers.size) {
    pointerInteractionTarget = null;
    canvas.style.cursor = 'grab';
  }
});
canvas.addEventListener('wheel', event => {
  if (!window.__gameReady || !isAuroraHome()) return;
  event.preventDefault();
  auroraCameraDistance = THREE.MathUtils.clamp(auroraCameraDistance + event.deltaY * 0.008, 4.2, 12.5);
  auroraGestureMetrics.lastGesture = 'wheel';
}, {passive: false});
canvas.addEventListener('contextmenu', event => {
  if (!isAuroraHome()) return;
  event.preventDefault();
  cancelAuroraNavigation();
});
const raycaster = new THREE.Raycaster();
const targetOutline = new THREE.BoxHelper(device, 0x79f5c2);
targetOutline.visible = false;
targetOutline.material.depthTest = false;
targetOutline.material.transparent = true;
targetOutline.material.opacity = 0.72;
targetOutline.renderOrder = 20;
scene.add(targetOutline);
function knowledgeFromObject(object) {
  let current = object;
  while (current) {
    if (current.userData.knowledgeId) return current.userData.knowledgeId;
    current = current.parent;
  }
  return null;
}
function pickSceneInteraction(event) {
  const rect = canvas.getBoundingClientRect();
  const mouse = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
  raycaster.setFromCamera(mouse, camera);
  const hits = raycaster.intersectObjects([device, remote, workshop, businessWorld, auroraWorld.root, ...protocolMeshes.values(), ...knowledgeNodes.values()], true);
  for (const hit of hits) {
    if (!worldVisible(hit.object)) continue;
    const knowledgeId = knowledgeFromObject(hit.object);
    if (knowledgeId) return {knowledgeId};
    const anchor = interactionFromObject(hit.object);
    if (!anchor) continue;
    const kind = anchor.userData.interaction;
    const key = kind === 'cargo' ? `cargo:${anchor.userData.requestId}` : kind;
    const target = resolveInteraction(key);
    if (target) return {key, target};
  }
  return {};
}
canvas.addEventListener('dblclick', event => {
  if (isAuroraHome()) {
    event.preventDefault();
    return;
  }
  const picked = pickSceneInteraction(event);
  if (picked.knowledgeId) {
    ui.openKnowledgeEntry(picked.knowledgeId);
    return;
  }
  if (!picked.key || !picked.target) {
    ui.notify('双击加工台、运输站、工作间、货物或知识节点进行交互。', 'hint');
    return;
  }
  const distance = Math.hypot(player.x - picked.target.position.x, player.z - picked.target.position.z);
  if (distance > picked.target.range) {
    ui.notify(`已选中${picked.target.name}；还需靠近到 ${picked.target.range.toFixed(1)} 米内，当前约 ${distance.toFixed(1)} 米。`, 'interaction');
    return;
  }
  const feedbackStarted = performance.now();
  interactionPulseUntil = performance.now() + 240;
  ui.pulseInteraction(picked.key);
  metrics.last_interaction_feedback_ms = performance.now() - feedbackStarted;
  scheduleInteractionTone(true);
  activateInteraction(picked.key);
  metrics.last_interaction_complete_ms = performance.now() - feedbackStarted;
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  applyRenderQuality();
});

setInterval(() => {
  if (playerInitialized) worker.postMessage({type: 'player_moved', position: player.toArray()});
}, 100);
setInterval(() => {if (latestState) worker.postMessage({type: 'save'});}, 10000);
addEventListener('beforeunload', () => {
  if (latestState) localStorage.setItem('ctp-world-g0.2-save-v1', JSON.stringify({...latestState, player: {x: player.x, y: player.y, z: player.z}}));
});
const publicStaticDeployment = /(?:^|\/)play\//.test(location.pathname) || new URLSearchParams(location.search).get('public') === '1';
async function refreshBackendHealth() {
  if (publicStaticDeployment) {
    backendOnline = false;
    return false;
  }
  try {
    const reply = await fetch('/api/health', {cache: 'no-store', signal: AbortSignal.timeout(2000)});
    if (!reply.ok) throw new Error(`HTTP ${reply.status}`);
    const health = await reply.json();
    backendVariants.clear();
    for (const [name, variant] of Object.entries(health.variants || {})) backendVariants.set(name, variant);
    backendOnline = backendVariants.get(ui.elements.variant.value)?.real_bridge_available === true;
  } catch {
    backendOnline = false;
  }
  return backendOnline;
}
if (!publicStaticDeployment) {
  refreshBackendHealth();
  setInterval(refreshBackendHealth, 5000);
}

let previous = performance.now();
let metricsInitialized = false;
function frame(now) {
  const deltaMs = Math.min(now - previous, 100);
  previous = now;
  const dt = deltaMs / 1000;
  const auroraHome = isAuroraHome();
  const forward = auroraHome
    ? new THREE.Vector3(-Math.sin(auroraOrbitYaw), 0, -Math.cos(auroraOrbitYaw))
    : new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const right = auroraHome
    ? new THREE.Vector3(Math.cos(auroraOrbitYaw), 0, -Math.sin(auroraOrbitYaw))
    : new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const movement = new THREE.Vector3();
  if (!roverUi.isDriving() && !projectAtlasUi?.isOpen()) {
    if (keys.has('KeyW')) movement.add(forward);
    if (keys.has('KeyS')) movement.sub(forward);
    if (keys.has('KeyD')) movement.add(right);
    if (keys.has('KeyA')) movement.sub(right);
    if (movement.lengthSq()) {
      const step = dt * (auroraHome ? 2.5 : 3.2);
      movement.normalize();
      if (auroraHome) {
        cancelAuroraNavigation({silent: true});
        const nextX = player.x + movement.x * step;
        const nextZ = player.z + movement.z * step;
        if (auroraNavigator.isWalkable({x: nextX, z: player.z})) player.x = nextX;
        if (auroraNavigator.isWalkable({x: player.x, z: nextZ})) player.z = nextZ;
      } else {
        player.addScaledVector(movement, step);
      }
      focusUntil = 0;
    }
  } else {
    keys.clear();
  }
  if (auroraHome) {
    advanceAuroraNavigation(dt, now);
    auroraWorld.updatePlayer(player, auroraMove.status === 'moving', now);
  } else {
    player.x = THREE.MathUtils.clamp(player.x, -11, 11);
    player.z = THREE.MathUtils.clamp(player.z, -9, 9);
  }

  for (const [requestId, group] of protocolMeshes) {
    const live = group.userData.live;
    const elapsed = (now - group.userData.createdAt) / 1000;
    const objectIndex = latestState?.protocol_objects.findIndex(object => object.request_id === requestId) ?? -1;
    const column = Math.max(0, objectIndex) % 4;
    const row = Math.floor(Math.max(0, objectIndex) / 4);
    const parkingX = 3 + column * 1.9;
    const parkingZ = 0.55 + row * 1.65;
    if (live && !group.userData.captured) {
      if (elapsed < 0.45) {
        const progress = THREE.MathUtils.smoothstep(elapsed / 0.45, 0, 1);
        group.position.set(THREE.MathUtils.lerp(0, 0.72, progress), THREE.MathUtils.lerp(1.2, 1.0, progress), THREE.MathUtils.lerp(1.22, 0.95, progress));
      } else if (elapsed < 1.85) {
        const progress = THREE.MathUtils.smoothstep((elapsed - 0.45) / 1.4, 0, 1);
        group.position.set(THREE.MathUtils.lerp(0.72, 2.55, progress), THREE.MathUtils.lerp(1.0, 0.88, progress), 0.95);
      } else {
        const progress = THREE.MathUtils.smoothstep(Math.min(1, (elapsed - 1.85) / 3.2), 0, 1);
        group.position.set(THREE.MathUtils.lerp(2.55, parkingX, progress), 0.88, THREE.MathUtils.lerp(0.95, parkingZ, progress));
      }
    } else if (!live) {
      group.position.set(parkingX, 0.88, parkingZ);
    }
    const captureMarker = group.userData.captureMarker;
    captureMarker.visible = live && !group.userData.captured && objectIndex >= 0;
    if (captureMarker.visible) {
      const pulse = 1 + Math.sin(now * 0.006) * 0.08;
      captureMarker.scale.set(pulse, 1, pulse);
      captureMarker.children[0].material.opacity = elapsed < 10 ? 0.85 : 0.48;
    }
    group.visible = latestState?.mode === 'technical_lab' && objectIndex >= 0;
  }
  const npcTarget = npc.userData.targetPosition;
  if (npcTarget) {
    const moveX = npcTarget.x - npc.position.x;
    const moveZ = npcTarget.z - npc.position.z;
    const moving = Math.hypot(moveX, moveZ) > 0.002;
    const playerDistance = Math.hypot(player.x - npc.position.x, player.z - npc.position.z);
    const faceX = moving ? moveX : playerDistance < 4 ? player.x - npc.position.x : 0;
    const faceZ = moving ? moveZ : playerDistance < 4 ? player.z - npc.position.z : 1;
    const desiredNpcYaw = Math.atan2(faceX, faceZ);
    const yawDelta = Math.atan2(Math.sin(desiredNpcYaw - npc.rotation.y), Math.cos(desiredNpcYaw - npc.rotation.y));
    npc.rotation.y += yawDelta * Math.min(1, dt * 7);
    npc.position.set(npcTarget.x, 0, npcTarget.z);
    npcBody.rotation.z = moving ? Math.sin(now * 0.009) * 0.025 : THREE.MathUtils.lerp(npcBody.rotation.z, 0, Math.min(1, dt * 6));
  }
  const machineActive = ['receiving', 'executing', 'waiting'].includes(machineMode);
  if (infeedParcel.visible) {
    const inputProgress = THREE.MathUtils.smoothstep(Math.min(1, (now - infeedParcel.userData.startedAt) / 1250), 0, 1);
    infeedParcel.position.z = THREE.MathUtils.lerp(1.9, 0.22, inputProgress);
    infeedParcel.position.y = 0.87 + Math.sin(inputProgress * Math.PI) * 0.12;
    infeedParcel.rotation.y = Math.sin(now * 0.003) * 0.08;
    if (inputProgress >= 1 && !machineActive) infeedParcel.visible = false;
  }
  if (machineActive) {
    deviceCore.rotateY(dt * 3.8);
    deviceRing.rotation.z += dt * 1.6;
    robotShoulder.rotation.z = -0.12 + Math.sin(now * 0.006) * 0.22;
    robotClaw.rotation.y = Math.sin(now * 0.008) * 0.25;
    for (let index = 0; index < conveyorSlats.length; index++) {
      conveyorSlats[index].position.z = 0.35 + ((index * 0.2 + (now - machineModeSince) * 0.00045) % 1.8);
    }
  } else {
    robotShoulder.rotation.z = THREE.MathUtils.lerp(robotShoulder.rotation.z, 0, Math.min(1, dt * 5));
    robotClaw.rotation.y = THREE.MathUtils.lerp(robotClaw.rotation.y, 0, Math.min(1, dt * 5));
  }
  const modeColors = {idle: 0x65e6b3, receiving: 0xffc65c, executing: 0xffa64d, waiting: 0x62c8f2, succeeded: 0x65f0a9, failed: 0xff6e67, cancelled: 0xb6a6c9};
  const modeColor = modeColors[machineMode] || modeColors.idle;
  deviceStatusLight.material.color.setHex(modeColor);
  deviceStatusLight.material.emissive.setHex(modeColor);
  deviceRing.material.emissive.setHex(machineMode === 'failed' ? 0x6e1414 : 0x000000);
  const beaconPulse = remoteBeacon.userData.blocked ? 1 + Math.sin(now * 0.012) * 0.22 : 1;
  remoteBeacon.scale.setScalar(beaconPulse);
  remoteBeacon.material.emissiveIntensity = remoteBeacon.userData.blocked ? 2.4 : 1.5;
  const interactionPulse = now < interactionPulseUntil;
  interactionHalo.material.opacity = interactionPulse ? 0.9 : interactionTarget === 'device' ? 0.48 : 0.14;
  interactionHalo.scale.setScalar(interactionPulse ? 1.08 : 1);
  deviceLabel.visible = latestState?.mode === 'technical_lab' && camera.position.distanceTo(device.position) > 4.1;
  npcLabel.visible = (latestState?.mode === 'technical_lab' || (latestState?.mode === 'business' && businessExperience === 'rover')) && camera.position.distanceTo(npc.position) > 4.2;
  remoteLabel.visible = latestState?.mode === 'technical_lab' && camera.position.distanceTo(remote.position) > 4.6;
  fogMesh.rotation.y -= dt * 0.08;
  knowledgeNodes.forEach((node, id) => {
    node.rotation.y += dt * 0.25;
    node.position.y = knowledgeBaseHeights.get(id) + Math.sin(now * 0.001 + id.length) * 0.045;
  });
  syncCameraControls();

  if (auroraHome) {
    const horizontal = Math.cos(auroraOrbitPitch) * auroraCameraDistance;
    const desiredCamera = new THREE.Vector3(
      player.x + Math.sin(auroraOrbitYaw) * horizontal,
      1.05 + Math.sin(auroraOrbitPitch) * auroraCameraDistance,
      player.z + Math.cos(auroraOrbitYaw) * horizontal
    );
    camera.position.lerp(desiredCamera, auroraCameraReady ? 1 - Math.exp(-dt * 9) : 1);
    camera.lookAt(player.x, 1.05, player.z);
    auroraCameraReady = true;
  } else if (dataFollowId && protocolMeshes.has(dataFollowId)) {
    const target = protocolMeshes.get(dataFollowId).position;
    camera.position.set(target.x + 2.4, target.y + 1.6, target.z + 3.1);
    camera.lookAt(target);
  } else if (inspectionCargoId && protocolMeshes.has(inspectionCargoId)) {
    const target = protocolMeshes.get(inspectionCargoId).position;
    const segments = protocolMeshes.get(inspectionCargoId).userData.segmentCount;
    camera.position.set(target.x + 1.9, target.y + 2.0, target.z + 2.3 + Math.floor((segments - 1) / 2) * 0.25);
    camera.lookAt(target.x + 0.4, target.y + 0.35, target.z + 0.3);
  } else if (followingCompanion && latestState) {
    camera.position.set(latestState.npc.x - 2.8, 3, latestState.npc.z + 3.5);
    camera.lookAt(latestState.npc.x, 0.9, latestState.npc.z);
  } else if (focusPoint && now < focusUntil) {
    camera.position.set(focusPoint.x + 2, focusPoint.y + 2, focusPoint.z + 3);
    camera.lookAt(focusPoint);
  } else if (view === 'overhead') {
    camera.position.set(0, 20, 10);
    camera.lookAt(0, 0, 0.8);
  } else {
    camera.position.copy(player);
    camera.lookAt(player.x + Math.sin(yaw) * Math.cos(pitch), player.y + Math.sin(pitch), player.z - Math.cos(yaw) * Math.cos(pitch));
  }
  for (const worldLabel of worldLabels) {
    const base = worldLabel.userData.baseScale;
    let factor = 1;
    if (view === 'overhead' && !inspectionCargoId && !dataFollowId && base >= 1.1) {
      worldLabel.getWorldPosition(labelWorldPosition);
      factor = THREE.MathUtils.clamp(camera.position.distanceTo(labelWorldPosition) / 8, 1, 2.8);
    }
    worldLabel.scale.set(base * factor, base * 0.125 * factor, 1);
    worldLabel.userData.viewScale = factor;
  }
  const near = nearestInteraction();
  const presentedKey = auroraHome
    ? pointerInteractionTarget
    : view === 'overhead' && !dataFollowId && !inspectionCargoId && !followingCompanion ? pointerInteractionTarget : near;
  interactionTarget = near;
  const target = resolveInteraction(presentedKey);
  ui.setInteraction(target, busy);
  targetOutline.visible = Boolean(target);
  if (target) {
    if (outlinedTarget !== presentedKey) {
      targetOutline.setFromObject(target.object);
      targetOutline.material.color.setHex(presentedKey === 'device' ? 0x79f5c2 : presentedKey === 'remote' ? 0xffc272 : 0x8fdcff);
      outlinedTarget = presentedKey;
    }
  } else {
    outlinedTarget = null;
  }
  ui.setDeviceAvailable(near === 'device');
  ui.elements.execute.disabled = busy || near !== 'device' || !backendOnline;
  metrics.quality = quality;
  metrics.pixel_ratio = renderPixelRatio;
  metrics.drawing_buffer = {width: canvas.width, height: canvas.height};
  if (latestState && now - lastUiUpdate >= 100) {
    ui.update(latestState, metrics, player);
    lastUiUpdate = now;
  }

  renderer.render(scene, camera);
  if (!window.__gameReady && playerInitialized && !startupFailed) {
    const auroraPresentation = businessExperience === 'aurora' ? auroraWorld.getDebugState() : null;
    if (auroraPresentation?.playerAssetLoadError) {
      failWorldStartup('resources', new Error('Aurora player asset failed to load'));
    } else if (!auroraPresentation || auroraPresentation.playerAssetLoaded) {
      window.__gameReady = true;
      clearTimeout(startupTimeout);
      ui.setStartupStatus('ready');
    }
  }
  if (!metricsInitialized) {
    const gl = renderer.getContext();
    const extension = gl.getExtension('WEBGL_debug_renderer_info');
    metrics.webgl_renderer = extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : 'unavailable';
    metricsInitialized = true;
  }
  metrics.rendered_frames += 1;
  metrics.frame_samples.push(deltaMs);
  if (metrics.frame_samples.length > 240) metrics.frame_samples.shift();
  metrics.average_frame_ms = metrics.frame_samples.reduce((a, b) => a + b, 0) / metrics.frame_samples.length;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__gameTest = {
  getState: () => latestState,
  getPlayer: () => player.toArray(),
  getNpcTransform: () => ({position: npc.position.toArray(), yaw: npc.rotation.y, behavior: npc.userData.behavior}),
  getView: () => view,
  getLook: () => ({yaw, pitch}),
  getCameraState: () => ({
    position: camera.position.toArray(), view,
    orbitYaw: auroraOrbitYaw, orbitPitch: auroraOrbitPitch, distance: auroraCameraDistance
  }),
  getNearest: nearestInteraction,
  getProtocolObjectCount: () => protocolMeshes.size,
  getProtocolResponseCount: () => protocolResponses.size,
  getBackendVariantHealth: () => ({selected: ui.elements.variant.value, available: backendOnline, variants: Object.fromEntries(backendVariants)}),
  getConstructedCount: () => constructedMeshes.size,
  getLatestResponse: () => latestResponse,
  getPendingRequest: () => lastRequest,
  isBusy: () => busy,
  getDataFollow: () => dataFollowId,
  getCapturedCargo: () => capturedCargoId,
  getMachineMode: () => machineMode,
  getCargoExploded: () => explodedCargoId,
  getCargoStructure: requestId => {
    const group = protocolMeshes.get(requestId);
    return group ? group.children.filter(cargo => cargo.userData.structure).map(cargo => ({segment_index: cargo.userData.segmentIndex, ...cargo.userData.structure})) : null;
  },
  getProtocolObjectTransforms: () => [...protocolMeshes.entries()].map(([requestId, group]) => ({request_id: requestId, position: group.position.toArray(), visible: group.visible})),
  getProtocolObjectScreenPosition: requestId => {
    const group = protocolMeshes.get(requestId);
    if (!group) return null;
    const position = new THREE.Vector3();
    group.getWorldPosition(position);
    position.project(camera);
    return {x: (position.x + 1) * innerWidth / 2, y: (1 - position.y) * innerHeight / 2};
  },
  getFacilityScreenPosition: key => {
    const target = INTERACTIONS[key];
    if (!target) return null;
    const position = target.position.clone().project(camera);
    return {x: (position.x + 1) * innerWidth / 2, y: (1 - position.y) * innerHeight / 2};
  },
  getAuroraGroundScreenPosition: point => {
    const position = new THREE.Vector3(point.x, 0, point.z).project(camera);
    return {x: (position.x + 1) * innerWidth / 2, y: (1 - position.y) * innerHeight / 2};
  },
  getAuroraNavigation: () => ({
    status: auroraMove.status,
    targetKey: auroraMove.targetKey,
    intent: auroraMove.intent,
    destination: auroraMove.destination ? {...auroraMove.destination} : null,
    path: auroraMove.path.map(item => ({...item})),
    pathIndex: auroraMove.pathIndex,
    failureReason: auroraMove.failureReason,
    replans: auroraMove.replans,
    events: auroraMoveEvents.map(item => ({...item})),
    gestures: {...auroraGestureMetrics},
    activePointers: auroraPointers.size
  }),
  getPointerInteraction: () => pointerInteractionTarget,
  getWorldLabelMetrics: () => worldLabels.map(item => ({text: item.userData.labelText, base_scale: item.userData.baseScale, view_scale: item.userData.viewScale || 1, visible: worldVisible(item)})),
  getCargoPresentation: requestId => {
    const group = protocolMeshes.get(requestId);
    return group ? {position: group.position.toArray(), captured: group.userData.captured, marker_visible: group.userData.captureMarker.visible, input_visible: infeedParcel.visible} : null;
  },
  getMetrics: () => ({...metrics, frame_samples: undefined}),
  getBusinessProjection: () => ({
    world_visible: businessWorld.visible,
    technical_visible: technicalSceneObjects.some(object => object !== npc && object.visible),
    guest_angle_deg: -THREE.MathUtils.radToDeg(guestPivot.rotation.y),
    client_angle_deg: -THREE.MathUtils.radToDeg(clientPivot.rotation.y),
    guest_lamp_on: guestLamp.material.emissiveIntensity > 1,
    client_lamp_on: clientLamp.material.emissiveIntensity > 1
  }),
  getBusinessOperation: operationId => latestState?.business.operations.find(operation => operation.operation_id === operationId) || null,
  getBusinessEvents: operationId => (latestState?.business.events || []).filter(event => !operationId || event.operation_id === operationId),
  getBusinessExperience: () => businessExperience,
  setBusinessExperience,
  setWorldMode: value => worker.postMessage({type: 'set_mode', value}),
  getRoverFrame: () => roverUi.getPresentedFrame(),
  getRoverPixelSignature: () => roverUi.getPixelSignature(),
  isRoverDriving: () => roverUi.isDriving(),
  getProjectAtlasState: () => projectAtlasUi?.getDebugState() || {
    open: false, state: atlasOpening ? 'loading-module' : 'unloaded', regionCount: 0,
    personalAssessmentWritable: false, worldSchedulingOwned: false
  },
  openProjectAtlas,
  closeProjectAtlas,
  getSelectedRoverOperation: () => roverUi.getSelectedOperation(),
  getRoverEvents: operationId => (latestState?.rover.events || []).filter(event => !operationId || event.operation_id === operationId),
  isSoftwareWorldOpen: () => softwareWorldUi.isOpen(),
  getSoftwareExploration: () => softwareWorldUi.getExploration(),
  getSoftwareEntity: () => softwareWorldUi.getSelectedEntity(),
  getSoftwareField: () => softwareWorldUi.getSelectedField(),
  getSoftwareProtocolState: () => softwareWorldUi.getProtocolState(),
  getSoftwareView: () => softwareWorldUi.getView(),
  isSoftwareFollowingMessage: () => softwareWorldUi.isFollowingMessage(),
  getSoftwareSpatialState: () => softwareWorldUi.getSpatialState(),
  getInputResearchState: () => softwareWorldUi.getInputResearchState(),
  openSoftwareWorld: operationId => softwareWorldUi.open(operationId),
  closeSoftwareWorld: () => softwareWorldUi.close(),
  getRoverProjection: () => ({
    studio_visible: roverStudio.visible,
    sample_findings: [...sampleMeshes].filter(([, mesh]) => mesh.visible).map(([id]) => id),
    route_complete: routeMapLight.material.emissiveIntensity > 1,
    terminal_frame_id: roverUi.getPresentedFrame()?.frame_id || null,
    terminal_texture_revision: deliveredFrameTexture?.version || 0
  }),
  getAuroraProjection: () => ({
    ...auroraWorld.getDebugState(),
    ui: auroraUi.getDebugState(),
    transport_position: {...AURORA_TRANSPORT_POSITION},
    experience: businessExperience,
    mode: latestState?.mode || null
  }),
  openSource: knowledgeId => sourceNavigator.open(knowledgeId),
  isSourceOpen: () => sourceNavigator.isOpen(),
  isPanelVisible: id => !document.getElementById(id).hidden
};
