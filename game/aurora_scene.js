import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

export const AURORA_TRANSPORT_POSITION = Object.freeze({x: 4, z: 0});

function markInteractive(group, key) {
  group.userData.interaction = key;
  group.traverse(object => {
    if (object.isMesh) object.userData.interaction = key;
  });
}

export function createAuroraScene({scene, material, part, label, ring}) {
  const root = new THREE.Group();
  root.name = 'aurora.living_place';
  root.visible = false;
  scene.add(root);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 11), material(0x5a4635, 0x000000, {roughness: 0.94, metalness: 0}));
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.4), material(0x6f8171, 0x000000, {roughness: 1, metalness: 0}));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(-1.1, 0.012, 1.5);
  root.add(rug);
  part(root, 'aurora.back_wall', new RoundedBoxGeometry(11.6, 3.4, 0.18, 2, 0.035), 0x839184, [0, 1.7, -4.65]);
  part(root, 'aurora.side_wall', new RoundedBoxGeometry(0.18, 3.4, 8.8, 2, 0.035), 0x74877c, [-5.65, 1.7, -0.3]);
  part(root, 'aurora.beam', new THREE.BoxGeometry(11.8, 0.18, 0.24), 0x4a3b30, [0, 3.35, -4.55]);
  for (const x of [-3.6, -1.2, 1.2, 3.6]) {
    part(root, 'aurora.window_frame', new THREE.BoxGeometry(1.85, 1.65, 0.08), 0x3f514c, [x, 2.05, -4.5]);
    part(root, 'aurora.window_glass', new THREE.PlaneGeometry(1.62, 1.42), 0x91c8c0, [x, 2.05, -4.45], [0, 0, 0], 0x396f6c, {transparent: true, opacity: 0.42, roughness: 0.2, metalness: 0});
    part(root, 'aurora.window_mullion', new THREE.BoxGeometry(0.055, 1.48, 0.07), 0xd0c4a9, [x, 2.05, -4.39]);
  }
  label('林间居所 · 不必先有产出', [0, 3.95, -4.35], '#ffe0ac', 3.1, root);

  const tea = new THREE.Group();
  tea.position.set(-1.8, 0, 1.8);
  root.add(tea);
  part(tea, 'aurora.tea_table', new THREE.CylinderGeometry(0.85, 0.78, 0.12, 32), 0x795c42, [0, 0.66, 0]);
  part(tea, 'aurora.tea_table_leg', new THREE.CylinderGeometry(0.13, 0.2, 0.65, 16), 0x4f3d31, [0, 0.32, 0]);
  part(tea, 'aurora.teapot', new THREE.SphereGeometry(0.16, 20, 14), 0xb9c8b4, [-0.16, 0.83, 0]);
  part(tea, 'aurora.teapot_lid', new THREE.CylinderGeometry(0.1, 0.12, 0.04, 16), 0x6f8875, [-0.16, 0.97, 0]);
  for (const x of [0.22, 0.47]) part(tea, 'aurora.tea_cup', new THREE.CylinderGeometry(0.065, 0.05, 0.1, 16), 0xd7cfb5, [x, 0.79, 0.12]);
  for (const z of [-1.05, 1.05]) {
    part(tea, 'aurora.tea_chair_seat', new RoundedBoxGeometry(0.7, 0.12, 0.65, 2, 0.04), 0x6b7c6c, [0, 0.43, z]);
    part(tea, 'aurora.tea_chair_back', new RoundedBoxGeometry(0.7, 0.78, 0.1, 2, 0.035), 0x53685b, [0, 0.78, z + Math.sign(z) * 0.28]);
  }
  markInteractive(tea, 'aurora_tea');
  label('茶桌 · 坐下来也很好', [-1.8, 1.55, 1.8], '#ffe1ad', 1.45, root);

  const plant = new THREE.Group();
  plant.position.set(2.1, 0, -1.6);
  root.add(plant);
  part(plant, 'aurora.plant_pot', new THREE.CylinderGeometry(0.31, 0.23, 0.48, 20), 0x9a6c4b, [0, 0.24, 0]);
  for (let index = 0; index < 9; index += 1) {
    const angle = index / 9 * Math.PI * 2;
    const leaf = part(plant, 'aurora.fern_leaf', new THREE.CapsuleGeometry(0.055, 0.55 + (index % 3) * 0.1, 3, 8), 0x4f8b65,
      [Math.cos(angle) * 0.24, 0.72 + (index % 2) * 0.12, Math.sin(angle) * 0.24], [Math.sin(angle) * 0.5, 0, Math.cos(angle) * 0.5]);
    leaf.rotation.y = -angle;
  }
  markInteractive(plant, 'aurora_plant');
  label('窗边蕨类 · 她自己的目标', [2.1, 1.65, -1.6], '#bde8bd', 1.5, root);

  const research = new THREE.Group();
  research.position.set(-1.9, 0, -1.6);
  root.add(research);
  part(research, 'aurora.research_desk', new RoundedBoxGeometry(1.8, 0.14, 0.85, 2, 0.04), 0x6b543f, [0, 0.82, 0]);
  for (const x of [-0.72, 0.72]) part(research, 'aurora.research_desk_leg', new THREE.BoxGeometry(0.12, 0.8, 0.12), 0x493c32, [x, 0.4, 0]);
  part(research, 'aurora.field_notes', new RoundedBoxGeometry(0.65, 0.055, 0.48, 1, 0.015), 0xd6cba8, [-0.28, 0.92, 0.03], [0, 0.2, 0]);
  part(research, 'aurora.note_lines', new THREE.BoxGeometry(0.42, 0.012, 0.025), 0x6f826e, [-0.28, 0.955, 0.02]);
  const archiver = new THREE.Group();
  archiver.position.set(0.5, 0.94, -0.05);
  research.add(archiver);
  part(archiver, 'aurora.watchful_archiver', new RoundedBoxGeometry(0.38, 0.42, 0.32, 2, 0.04), 0x467b70, [0, 0.2, 0], [0, 0, 0], 0x173f37, {emissiveIntensity: 0.8});
  part(archiver, 'aurora.archiver_status', new THREE.SphereGeometry(0.045, 12, 8), 0xf0c977, [0, 0.29, 0.17], [0, 0, 0], 0xb47b24, {emissiveIntensity: 1.5});
  archiver.visible = false;
  markInteractive(research, 'aurora_research');
  label('研究桌 · 自愿了解，再创造', [-1.9, 1.65, -1.6], '#c6e4da', 1.55, root);

  const rest = new THREE.Group();
  rest.position.set(-3.8, 0, 2.7);
  root.add(rest);
  part(rest, 'aurora.daybed', new RoundedBoxGeometry(1.65, 0.35, 0.85, 3, 0.1), 0x819482, [0, 0.36, 0]);
  part(rest, 'aurora.daybed_pillow', new RoundedBoxGeometry(0.48, 0.18, 0.62, 3, 0.08), 0xd4c6a8, [-0.48, 0.62, 0]);
  markInteractive(rest, 'aurora_rest');

  const lamp = new THREE.Group();
  lamp.position.set(0.25, 0, 0.4);
  root.add(lamp);
  part(lamp, 'aurora.lamp_stem', new THREE.CylinderGeometry(0.035, 0.055, 1.65, 12), 0x625446, [0, 0.84, 0]);
  part(lamp, 'aurora.lamp_shade', new THREE.ConeGeometry(0.35, 0.45, 24, 1, true), 0xe0bd7e, [0, 1.72, 0], [0, 0, 0], 0x7b4c20, {emissiveIntensity: 0.7});
  const lampLight = new THREE.PointLight(0xffc77d, 18, 9, 2);
  lampLight.position.set(0, 1.58, 0);
  lamp.add(lampLight);
  markInteractive(lamp, 'aurora_light');

  const shelf = new THREE.Group();
  shelf.position.set(3.75, 0, -3.45);
  root.add(shelf);
  part(shelf, 'aurora.bookshelf', new RoundedBoxGeometry(1.75, 2.25, 0.42, 2, 0.04), 0x5e4938, [0, 1.13, 0]);
  for (const y of [0.42, 0.96, 1.5, 2.04]) part(shelf, 'aurora.shelf_board', new THREE.BoxGeometry(1.65, 0.08, 0.5), 0x8a6c4d, [0, y, 0.03]);
  for (let index = 0; index < 12; index += 1) {
    part(shelf, 'aurora.book', new THREE.BoxGeometry(0.1, 0.35 + (index % 3) * 0.04, 0.28), [0x718a79, 0x9a7658, 0x607b82][index % 3],
      [-0.66 + (index % 6) * 0.23, 0.66 + Math.floor(index / 6) * 1.08, 0.29]);
  }
  const archivedPage = new THREE.Group();
  archivedPage.position.set(0, 1.22, 0.36);
  shelf.add(archivedPage);
  part(archivedPage, 'aurora.archived_botanical_page', new RoundedBoxGeometry(0.78, 0.5, 0.045, 2, 0.02), 0xe2d7b4, [0, 0, 0], [0, 0, 0], 0x5b4b2d, {emissiveIntensity: 0.2});
  part(archivedPage, 'aurora.page_leaf', new THREE.CapsuleGeometry(0.045, 0.23, 3, 8), 0x568263, [-0.18, 0, 0.035], [0, 0, -0.5]);
  archivedPage.visible = false;
  markInteractive(shelf, 'aurora_shelf');
  label('植物志书架 · 创造会留下痕迹', [3.75, 2.75, -3.35], '#ffe0a5', 1.5, root);

  const transport = new THREE.Group();
  transport.position.set(AURORA_TRANSPORT_POSITION.x, 0, AURORA_TRANSPORT_POSITION.z);
  root.add(transport);
  part(transport, 'aurora.transport_bench', new RoundedBoxGeometry(1.45, 0.82, 1.1, 2, 0.05), 0x4d6562, [0, 0.42, 0]);
  part(transport, 'aurora.transport_panel', new RoundedBoxGeometry(1.15, 0.46, 0.06, 2, 0.025), 0x203b3c, [0, 0.55, 0.57]);
  const holdingLamp = part(transport, 'aurora.holding_lamp', new THREE.SphereGeometry(0.065, 12, 8), 0x7ec7a4, [0.45, 0.62, 0.62], [0, 0, 0], 0x3a9b70, {emissiveIntensity: 1.3});
  const stockBars = [];
  for (let index = 0; index < 8; index += 1) {
    const bar = part(transport, 'aurora.transport_stock', new RoundedBoxGeometry(0.12, 0.36, 0.24, 1, 0.02), 0xd1a563, [-0.48 + index * 0.14, 1.03, 0]);
    stockBars.push(bar);
  }
  const vehicle = new THREE.Group();
  transport.add(vehicle);
  part(vehicle, 'aurora.transport_cart', new RoundedBoxGeometry(0.5, 0.22, 0.68, 2, 0.04), 0x8f744e, [0, 0.25, 0]);
  part(vehicle, 'aurora.transport_cart_load', new RoundedBoxGeometry(0.38, 0.28, 0.44, 2, 0.035), 0x6e927d, [0, 0.48, 0]);
  vehicle.position.set(0, 0, 1.1);
  markInteractive(transport, 'aurora_remote');
  label('居所运输台 · 同一世界业务', [4, 1.75, 0], '#d6e9bd', 1.45, root);

  const npc = new THREE.Group();
  npc.name = 'aurora.linlan';
  root.add(npc);
  const body = part(npc, 'aurora.linlan_body', new RoundedBoxGeometry(0.5, 0.78, 0.32, 3, 0.09), 0x8d6f55, [0, 0.94, 0]);
  part(npc, 'aurora.linlan_collar', new THREE.BoxGeometry(0.25, 0.12, 0.025), 0xd7c6a6, [0, 1.21, 0.17]);
  for (const side of [-1, 1]) {
    part(npc, 'aurora.linlan_arm', new THREE.CapsuleGeometry(0.06, 0.43, 3, 8), 0x8d6f55, [side * 0.32, 0.94, 0], [0, 0, side * -0.12]);
    part(npc, 'aurora.linlan_leg', new THREE.CapsuleGeometry(0.08, 0.43, 3, 8), 0x3d514d, [side * 0.12, 0.35, 0]);
  }
  part(npc, 'aurora.linlan_head', new THREE.SphereGeometry(0.215, 24, 16), 0xd1ad8c, [0, 1.55, 0]);
  part(npc, 'aurora.linlan_hair', new THREE.SphereGeometry(0.225, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), 0x302f2c, [0, 1.62, -0.015]);
  part(npc, 'aurora.linlan_hair_back', new RoundedBoxGeometry(0.3, 0.4, 0.14, 3, 0.06), 0x302f2c, [0, 1.45, -0.16]);
  part(npc, 'aurora.linlan_notebook', new RoundedBoxGeometry(0.28, 0.36, 0.045, 2, 0.015), 0xc9bb96, [0.27, 0.88, 0.2], [0.2, 0, -0.15]);
  const npcLabel = label('林澜 · 32 岁 · 系统研究员', [0, 2.05, 0], '#ffe0ac', 1.35, npc);
  markInteractive(npc, 'aurora_talk');

  const interactions = {
    aurora_tea: {object: tea, position: new THREE.Vector3(-1.8, 0.8, 1.8), range: 3.0, name: '茶桌', action: '喝一杯茶'},
    aurora_plant: {object: plant, position: new THREE.Vector3(2.1, 0.8, -1.6), range: 3.0, name: '窗边蕨类', action: '照料植物'},
    aurora_research: {object: research, position: new THREE.Vector3(-1.9, 0.9, -1.6), range: 3.1, name: '研究桌', action: '查看研究'},
    aurora_rest: {object: rest, position: new THREE.Vector3(-3.8, 0.5, 2.7), range: 3.0, name: '窗边躺椅', action: '休息一会儿'},
    aurora_light: {object: lamp, position: new THREE.Vector3(0.25, 1.2, 0.4), range: 2.8, name: '落地灯', action: '切换灯光'},
    aurora_shelf: {object: shelf, position: new THREE.Vector3(3.75, 1.1, -3.45), range: 3.2, name: '植物志书架', action: '查看书架'},
    aurora_remote: {object: transport, position: new THREE.Vector3(4, 0.8, 0), range: 4.0, name: '居所运输台', action: '回收运输库存'},
    aurora_talk: {object: npc, position: new THREE.Vector3(-1.9, 1, -1.6), range: 3.0, name: '林澜', action: '和她聊聊'}
  };

  function update(state, now = 0) {
    if (!state?.aurora) return;
    const aurora = state.aurora;
    npc.position.set(aurora.npc.x, 0, aurora.npc.z);
    interactions.aurora_talk.position.set(aurora.npc.x, 1, aurora.npc.z);
    body.rotation.z = Math.sin(now * 0.002) * 0.012;
    npcLabel.visible = cameraDistanceHint(npc) > 3.8;
    const lightProfile = {
      warm: {color: 0xffc77d, intensity: 18, shade: 0xe0bd7e},
      bright: {color: 0xe4f2dd, intensity: 28, shade: 0xe0d9b9},
      dim: {color: 0xe69a62, intensity: 7, shade: 0x9d7758}
    }[aurora.life.light] || {color: 0xffc77d, intensity: 18, shade: 0xe0bd7e};
    lampLight.color.setHex(lightProfile.color);
    lampLight.intensity = lightProfile.intensity;
    lamp.children[1].material.color.setHex(lightProfile.shade);
    archiver.visible = aurora.creation.installed;
    archivedPage.visible = aurora.journalPages.length > 0;
    holdingLamp.material.color.setHex(state.remote.production_holding ? 0xf0bd68 : 0x7ec7a4);
    holdingLamp.material.emissive.setHex(state.remote.production_holding ? 0xb06b20 : 0x3a9b70);
    const stockCount = Math.ceil(state.remote.stock / Math.max(1, state.remote.stock_capacity) * stockBars.length);
    stockBars.forEach((bar, index) => {bar.visible = index < stockCount;});
    vehicle.visible = state.remote.in_transit > 0;
    const progress = Math.min(1, state.remote.transport_progress_s / Math.max(0.01, state.remote.travel_time_s));
    vehicle.position.z = 1.1 - progress * 1.8;
  }
  function cameraDistanceHint(object) {
    // Labels use a stable local threshold; the renderer still owns actual visibility.
    return object.visible ? 4 : 0;
  }

  return {
    root,
    interactions,
    update,
    getDebugState: () => ({
      visible: root.visible,
      npcPosition: npc.position.toArray(),
      archiverVisible: archiver.visible,
      archivedPageVisible: archivedPage.visible,
      transportStockVisible: stockBars.filter(bar => bar.visible).length,
      transportVehicleVisible: vehicle.visible,
      productionHolding: holdingLamp.material.color.getHex() === 0xf0bd68
    })
  };
}
