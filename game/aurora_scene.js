import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {LINLAN_OUTFITS, PLAYER_APPEARANCE, resolveLinlanAppearance} from './aurora_characters.js';

export const AURORA_TRANSPORT_POSITION = Object.freeze({x: 4, z: 0});
export const AURORA_OBSTACLES = Object.freeze([
  {type: 'rect', x: -1.8, z: 1.8, halfX: 0.92, halfZ: 1.35},
  {type: 'circle', x: 2.1, z: -1.6, radius: 0.4},
  {type: 'rect', x: -1.9, z: -1.6, halfX: 1.0, halfZ: 0.55},
  {type: 'rect', x: -3.8, z: 2.7, halfX: 0.95, halfZ: 0.58},
  {type: 'circle', x: 0.25, z: 0.4, radius: 0.25},
  {type: 'rect', x: 3.75, z: -3.45, halfX: 1.0, halfZ: 0.38},
  {type: 'rect', x: 4, z: 0, halfX: 0.85, halfZ: 0.7},
  {type: 'rect', x: 7.25, z: -1.55, halfX: 1.18, halfZ: 0.64},
  {type: 'rect', x: 7.55, z: 3.25, halfX: 1.12, halfZ: 0.46},
  {type: 'rect', x: 7.3, z: -4.25, halfX: 2.4, halfZ: 0.1},
  {type: 'rect', x: 7.3, z: 4.75, halfX: 2.4, halfZ: 0.1}
].map(obstacle => Object.freeze(obstacle)));

function markInteractive(group, key) {
  group.userData.interaction = key;
  group.traverse(object => {
    if (object.isMesh || object.isSprite) object.userData.interaction = key;
  });
}

function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function canvasTexture(size, paint, repeat = null) {
  const surface = document.createElement('canvas');
  surface.width = size;
  surface.height = size;
  const context = surface.getContext('2d');
  paint(context, size);
  const texture = new THREE.CanvasTexture(surface);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  return texture;
}

function createAuroraTextures() {
  const wood = canvasTexture(512, (context, size) => {
    const random = seededRandom(41);
    context.fillStyle = '#927657';
    context.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 64) {
      context.fillStyle = y / 64 % 2 ? 'rgba(255,232,190,.055)' : 'rgba(40,22,12,.045)';
      context.fillRect(0, y, size, 63);
      context.strokeStyle = 'rgba(47,31,20,.28)';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(0, y + 1);
      context.lineTo(size, y + 1);
      context.stroke();
    }
    for (let index = 0; index < 90; index += 1) {
      const y = random() * size;
      const x = random() * size;
      context.strokeStyle = `rgba(53,35,22,${0.035 + random() * 0.07})`;
      context.lineWidth = 0.7 + random();
      context.beginPath();
      context.moveTo(x, y);
      context.bezierCurveTo(x + 35, y - 5, x + 85, y + 6, x + 150, y + random() * 3);
      context.stroke();
    }
    for (let index = 0; index < 10; index += 1) {
      const x = random() * size;
      const y = random() * size;
      context.strokeStyle = 'rgba(49,30,17,.13)';
      context.beginPath();
      context.ellipse(x, y, 13, 4, 0, 0, Math.PI * 2);
      context.stroke();
    }
  }, [2.5, 3.5]);
  const detailWood = wood.clone();
  detailWood.repeat.set(1, 1);
  detailWood.needsUpdate = true;
  const plaster = canvasTexture(256, (context, size) => {
    const random = seededRandom(73);
    context.fillStyle = '#b9b9a7';
    context.fillRect(0, 0, size, size);
    for (let index = 0; index < 1500; index += 1) {
      const light = random() > 0.48;
      context.fillStyle = light ? 'rgba(255,249,224,.055)' : 'rgba(49,61,50,.045)';
      const radius = 0.3 + random() * 1.2;
      context.fillRect(random() * size, random() * size, radius, radius);
    }
    context.strokeStyle = 'rgba(74,80,65,.045)';
    for (let y = 18; y < size; y += 37) {
      context.beginPath();
      context.moveTo(0, y);
      context.bezierCurveTo(size * 0.3, y + 3, size * 0.7, y - 2, size, y + 1);
      context.stroke();
    }
  }, [4, 2]);
  const forest = canvasTexture(256, (context, size) => {
    const random = seededRandom(109);
    context.fillStyle = '#344d3f';
    context.fillRect(0, 0, size, size);
    for (let index = 0; index < 1100; index += 1) {
      context.fillStyle = random() > 0.5 ? 'rgba(151,158,104,.08)' : 'rgba(7,34,27,.11)';
      const x = random() * size;
      const y = random() * size;
      context.fillRect(x, y, 0.8 + random() * 1.6, 1 + random() * 3);
    }
  }, [12, 12]);
  const rug = canvasTexture(512, (context, size) => {
    context.fillStyle = '#728778';
    context.fillRect(0, 0, size, size);
    context.strokeStyle = 'rgba(223,207,163,.46)';
    context.lineWidth = 7;
    context.strokeRect(22, 22, size - 44, size - 44);
    context.lineWidth = 2;
    context.strokeRect(35, 35, size - 70, size - 70);
    context.strokeStyle = 'rgba(36,68,57,.22)';
    for (let x = -size; x < size * 2; x += 54) {
      context.beginPath();
      context.moveTo(x, 0);
      context.lineTo(x + size, size);
      context.stroke();
    }
    context.fillStyle = 'rgba(232,216,173,.22)';
    for (const x of [128, 256, 384]) {
      for (const y of [128, 256, 384]) {
        context.save();
        context.translate(x, y);
        context.rotate(Math.PI / 4);
        context.fillRect(-11, -11, 22, 22);
        context.restore();
      }
    }
  });
  const moonView = canvasTexture(512, (context, size) => {
    const sky = context.createLinearGradient(0, 0, 0, size);
    sky.addColorStop(0, '#769b98');
    sky.addColorStop(0.55, '#b4c5ad');
    sky.addColorStop(1, '#d5c7a0');
    context.fillStyle = sky;
    context.fillRect(0, 0, size, size);
    context.fillStyle = 'rgba(255,229,169,.7)';
    context.beginPath();
    context.arc(350, 135, 46, 0, Math.PI * 2);
    context.fill();
    for (const [color, base, amplitude] of [['#688b80', 350, 90], ['#416a61', 420, 115], ['#2c554c', 485, 80]]) {
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(0, size);
      context.lineTo(0, base);
      for (let x = 0; x <= size; x += 32) context.lineTo(x, base - Math.sin(x * 0.018 + base) * amplitude * (0.35 + (x % 96) / 130));
      context.lineTo(size, size);
      context.closePath();
      context.fill();
    }
    context.strokeStyle = 'rgba(27,70,56,.68)';
    context.lineWidth = 6;
    for (const x of [55, 82, 430, 456]) {
      context.beginPath();
      context.moveTo(x, size);
      context.quadraticCurveTo(x - 15, 320, x + 4, 210);
      context.stroke();
    }
  });
  const water = canvasTexture(256, (context, size) => {
    const gradient = context.createLinearGradient(0, 0, size, size);
    gradient.addColorStop(0, '#5f9186');
    gradient.addColorStop(0.55, '#426f6c');
    gradient.addColorStop(1, '#799b84');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
    context.strokeStyle = 'rgba(224,230,190,.16)';
    context.lineWidth = 2;
    for (let y = 15; y < size; y += 29) {
      context.beginPath();
      for (let x = 0; x <= size; x += 12) {
        const py = y + Math.sin(x * 0.07 + y) * 3;
        if (x === 0) context.moveTo(x, py); else context.lineTo(x, py);
      }
      context.stroke();
    }
  }, [1.4, 1.4]);
  const shadow = canvasTexture(256, (context, size) => {
    const gradient = context.createRadialGradient(size / 2, size / 2, 5, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, 'rgba(6,15,12,.68)');
    gradient.addColorStop(0.45, 'rgba(6,15,12,.32)');
    gradient.addColorStop(1, 'rgba(6,15,12,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  });
  return {wood, detailWood, plaster, forest, rug, moonView, water, shadow};
}

function meshWithMaterial(parent, name, geometry, meshMaterial, position, rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, meshMaterial);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  parent.add(mesh);
  return mesh;
}

function createTravelerSprite(textureLoader) {
  const height = 2.04;
  const texture = textureLoader.load(PLAYER_APPEARANCE.url, loaded => {
    const image = loaded.image;
    if (!image?.width || !image?.height) return;
    sprite.userData.loaded = true;
    sprite.userData.imageSize = [image.width, image.height];
    sprite.userData.baseWidth = height * image.width / image.height;
    sprite.scale.x = sprite.userData.baseWidth;
  }, undefined, () => {
    sprite.userData.loadError = true;
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, alphaTest: 0.025, depthWrite: false}));
  sprite.scale.set(0.72, height, 1);
  sprite.position.y = height / 2 + 0.025;
  sprite.renderOrder = 4;
  Object.assign(sprite.userData, {
    characterId: PLAYER_APPEARANCE.characterId,
    outfitId: PLAYER_APPEARANCE.outfitId,
    assetId: PLAYER_APPEARANCE.assetId,
    loaded: false,
    loadError: false,
    baseHeight: height,
    baseWidth: 0.72,
    baseY: height / 2 + 0.025,
    imageSize: [0, 0]
  });
  return sprite;
}

export function createAuroraScene({scene, material, part, label, ring}) {
  const root = new THREE.Group();
  root.name = 'aurora.living_place';
  root.visible = false;
  scene.add(root);
  const textures = createAuroraTextures();
  const plasterMaterial = new THREE.MeshLambertMaterial({map: textures.plaster, color: 0xf4f0df});
  const floorMaterial = new THREE.MeshLambertMaterial({map: textures.wood, color: 0xe4d4b8});
  const forestMaterial = new THREE.MeshLambertMaterial({map: textures.forest, color: 0xb6c1a3});
  const rugMaterial = new THREE.MeshLambertMaterial({map: textures.rug, color: 0xdce2c9});
  const deckMaterial = new THREE.MeshLambertMaterial({map: textures.detailWood, color: 0xd3bb96});
  function contactShadow(parent, position, scale, opacity = 0.34) {
    const shadow = meshWithMaterial(parent, 'aurora.contact_shadow', new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({map: textures.shadow, transparent: true, opacity, depthWrite: false}),
      position, [-Math.PI / 2, 0, 0]);
    shadow.scale.set(scale[0], scale[1], 1);
    shadow.renderOrder = 1;
    return shadow;
  }
  function woodPart(parent, name, geometry, color, position, rotation = [0, 0, 0]) {
    const item = part(parent, name, geometry, color, position, rotation, 0x000000, {roughness: 0.86, metalness: 0.01});
    item.material.map = textures.detailWood;
    return item;
  }
  const spatialLabels = [];
  const labelWorldPosition = new THREE.Vector3();
  function homeLabel(text, position, color, scale, parent = root) {
    const item = label(text, position, color, scale, parent);
    item.material.opacity = 0.78;
    spatialLabels.push(item);
    return item;
  }

  // The follow camera can sit beyond the room and deck. A continuous forest
  // floor keeps that foreground grounded instead of exposing an empty void.
  meshWithMaterial(root, 'aurora.forest_ground', new THREE.PlaneGeometry(42, 42), forestMaterial,
    [2, -0.065, 0], [-Math.PI / 2, 0, 0]);
  const floor = meshWithMaterial(root, 'aurora.living_floor', new THREE.PlaneGeometry(16, 11), floorMaterial,
    [2, 0, 0], [-Math.PI / 2, 0, 0]);
  const rug = meshWithMaterial(root, 'aurora.woven_rug', new THREE.PlaneGeometry(4.6, 3.4), rugMaterial,
    [-1.1, 0.018, 1.5], [-Math.PI / 2, 0, 0]);
  meshWithMaterial(root, 'aurora.back_wall', new RoundedBoxGeometry(11.6, 3.4, 0.18, 2, 0.035), plasterMaterial, [0, 1.7, -4.65]);
  meshWithMaterial(root, 'aurora.side_wall', new RoundedBoxGeometry(0.18, 3.4, 8.8, 2, 0.035), plasterMaterial, [-5.65, 1.7, -0.3]);
  woodPart(root, 'aurora.beam', new THREE.BoxGeometry(11.8, 0.18, 0.24), 0x8f7960, [0, 3.35, -4.55]);
  woodPart(root, 'aurora.back_wainscot', new THREE.BoxGeometry(11.35, 0.72, 0.08), 0xb09a79, [0, 0.38, -4.51]);
  woodPart(root, 'aurora.side_wainscot', new THREE.BoxGeometry(0.08, 0.72, 8.55), 0xa99170, [-5.51, 0.38, -0.3]);
  for (const x of [-5.48, -2.35, 2.35, 5.48]) {
    woodPart(root, 'aurora.wall_post', new RoundedBoxGeometry(0.12, 3.35, 0.12, 1, 0.02), 0x89745c, [x, 1.68, -4.46]);
  }
  for (const z of [-3.8, -2.9, -2.0, -1.1, -0.2, 0.7, 1.6, 2.5, 3.4]) {
    woodPart(root, 'aurora.side_lattice', new THREE.BoxGeometry(0.055, 1.85, 0.055), 0xb3a07f, [-5.5, 1.85, z]);
  }
  for (const y of [0.94, 2.77]) {
    woodPart(root, 'aurora.side_lattice_rail', new THREE.BoxGeometry(0.075, 0.09, 8.55), 0x9b8465, [-5.48, y, -0.3]);
  }
  for (const x of [-3.6, 3.6]) {
    part(root, 'aurora.window_frame', new RoundedBoxGeometry(2.25, 1.7, 0.08, 2, 0.04), 0x3f514c, [x, 2.05, -4.5]);
    part(root, 'aurora.window_glass', new THREE.PlaneGeometry(2.02, 1.47), 0x91c8c0, [x, 2.05, -4.45], [0, 0, 0], 0x396f6c, {transparent: true, opacity: 0.3, roughness: 0.28, metalness: 0});
    for (const offset of [-0.55, 0, 0.55]) part(root, 'aurora.window_lattice', new THREE.BoxGeometry(0.045, 1.48, 0.07), 0xd0c4a9, [x + offset, 2.05, -4.39]);
    part(root, 'aurora.window_sill', new RoundedBoxGeometry(2.36, 0.1, 0.32, 2, 0.025), 0x9a805e, [x, 1.23, -4.35]);
  }
  part(root, 'aurora.moon_window_rim', new THREE.TorusGeometry(1.27, 0.085, 10, 64), 0x514437, [0, 2.0, -4.38]);
  meshWithMaterial(root, 'aurora.moon_window_view', new THREE.CircleGeometry(1.19, 64),
    new THREE.MeshBasicMaterial({map: textures.moonView, color: 0xdde4cf, transparent: true, opacity: 0.94}),
    [0, 2.0, -4.47]);
  part(root, 'aurora.moon_window_inner_rim', new THREE.TorusGeometry(1.12, 0.018, 8, 64), 0xb7a780, [0, 2.0, -4.35]);
  part(root, 'aurora.moon_window_lattice_vertical', new THREE.BoxGeometry(0.055, 2.34, 0.06), 0xc8b894, [0, 2.0, -4.3]);
  part(root, 'aurora.moon_window_lattice_horizontal', new THREE.BoxGeometry(2.34, 0.055, 0.06), 0xc8b894, [0, 2.0, -4.3]);
  homeLabel('林间居所 · 今天也可以只是生活', [0, 3.95, -4.35], '#ffe0ac', 3.1, root);
  for (let index = 0; index < 8; index += 1) {
    const stone = part(root, 'aurora.entry_stepping_stone', new THREE.DodecahedronGeometry(0.27 + (index % 2) * 0.035, 0),
      index % 2 ? 0x687569 : 0x748070, [0.25 + Math.sin(index * 1.3) * 0.3, -0.035, 5.7 + index * 0.43]);
    stone.scale.set(1.3, 0.1, 0.82);
    stone.rotation.y = index * 0.7;
  }
  const grassRandom = seededRandom(211);
  const foregroundGrass = new THREE.InstancedMesh(new THREE.ConeGeometry(0.065, 0.46, 5),
    new THREE.MeshStandardMaterial({color: 0x587352, roughness: 1, metalness: 0}), 64);
  const grassDummy = new THREE.Object3D();
  for (let index = 0; index < 64; index += 1) {
    let x = -3.8 + grassRandom() * 9.2;
    if (Math.abs(x - 0.25) < 0.8) x += x > 0.25 ? 0.9 : -0.9;
    const scale = 0.65 + grassRandom() * 0.75;
    grassDummy.position.set(x, 0.12 + scale * 0.06, 5.65 + grassRandom() * 3.4);
    grassDummy.rotation.set((grassRandom() - 0.5) * 0.16, grassRandom() * Math.PI * 2, (grassRandom() - 0.5) * 0.28);
    grassDummy.scale.set(scale, scale, scale);
    grassDummy.updateMatrix();
    foregroundGrass.setMatrixAt(index, grassDummy.matrix);
  }
  foregroundGrass.instanceMatrix.needsUpdate = true;
  foregroundGrass.name = 'aurora.foreground_grass';
  root.add(foregroundGrass);

  // The room opens onto a real walkable deck and garden rather than a painted
  // backdrop. These objects share the same collision inventory below.
  const deck = new THREE.Group();
  root.add(deck);
  const deckPlanks = new THREE.InstancedMesh(new RoundedBoxGeometry(0.31, 0.09, 9.7, 1, 0.018), deckMaterial, 14);
  const deckDummy = new THREE.Object3D();
  for (let index = 0; index < 14; index += 1) {
    deckDummy.position.set(5.25 + index * 0.32, 0.015, 0.25);
    deckDummy.updateMatrix();
    deckPlanks.setMatrixAt(index, deckDummy.matrix);
  }
  deckPlanks.instanceMatrix.needsUpdate = true;
  deckPlanks.name = 'aurora.deck_planks';
  deck.add(deckPlanks);
  for (const z of [-4.25, 4.75]) {
    part(deck, 'aurora.deck_rail', new RoundedBoxGeometry(4.6, 0.1, 0.12, 2, 0.025), 0x6e5a42, [7.3, 0.85, z]);
    for (const x of [5.15, 6.55, 7.95, 9.35]) part(deck, 'aurora.deck_post', new RoundedBoxGeometry(0.12, 1.0, 0.12, 2, 0.025), 0x5d4e3d, [x, 0.45, z]);
  }
  const stringLightMaterial = new THREE.MeshBasicMaterial({color: 0xffd99a});
  for (let index = 0; index < 9; index += 1) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), stringLightMaterial);
    bulb.position.set(5.3 + index * 0.48, 2.5 - Math.sin(index / 8 * Math.PI) * 0.25, -4.05);
    deck.add(bulb);
  }
  for (const x of [5.6, 7.3, 9.0]) {
    part(deck, 'aurora.paper_lantern', new THREE.CylinderGeometry(0.17, 0.17, 0.38, 16), 0xe6c99a, [x, 2.05, -4.0], [0, 0, 0], 0x9c622d, {roughness: 0.86, emissiveIntensity: 0.75});
    part(deck, 'aurora.lantern_cap', new THREE.CylinderGeometry(0.12, 0.12, 0.045, 12), 0x584738, [x, 2.27, -4.0]);
    part(deck, 'aurora.lantern_tassel', new THREE.CylinderGeometry(0.012, 0.012, 0.25, 6), 0x9b5d45, [x, 1.73, -4.0]);
  }
  const gardenLight = new THREE.PointLight(0xffc979, 8, 8, 2);
  gardenLight.position.set(7, 2.2, -2.5);
  deck.add(gardenLight);
  const treeData = [[-4.8, -5.8, 1.2], [-1.8, -6.4, 1.5], [2.2, -6.1, 1.1], [6.4, -6.3, 1.45], [10.2, -3.4, 1.3], [10.4, 3.7, 1.5]];
  const branchData = [[-0.3, 1.95, 0.06, -0.55], [0.32, 2.1, -0.08, 0.6]];
  const crownClusters = [
    [0, 2.95, 0, 0.76], [-0.55, 2.55, 0.18, 0.62], [0.52, 2.66, -0.14, 0.66],
    [-0.2, 3.35, -0.12, 0.55], [0.5, 3.12, 0.26, 0.48], [-0.58, 3.0, -0.28, 0.44]
  ];
  const crownColors = [0x365d49, 0x4b7054, 0x294e40];
  const treeTrunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.24, 2.5, 9),
    new THREE.MeshStandardMaterial({color: 0x564738, roughness: 0.95, metalness: 0}), treeData.length);
  const treeBranches = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.075, 1.0, 7),
    new THREE.MeshStandardMaterial({color: 0x5d4b3a, roughness: 0.95, metalness: 0}), treeData.length * branchData.length);
  const treeCrowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.96, metalness: 0}), treeData.length * crownClusters.length);
  const treeShadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({map: textures.shadow, transparent: true, opacity: 0.42, depthWrite: false}), treeData.length);
  const treeDummy = new THREE.Object3D();
  const instanceColor = new THREE.Color();
  for (const [treeIndex, [x, z, scale]] of treeData.entries()) {
    treeDummy.position.set(x, 1.25 * scale, z);
    treeDummy.rotation.set(0, 0, 0);
    treeDummy.scale.setScalar(scale);
    treeDummy.updateMatrix();
    treeTrunks.setMatrixAt(treeIndex, treeDummy.matrix);
    treeDummy.position.set(x, -0.045, z);
    treeDummy.rotation.set(-Math.PI / 2, 0, 0);
    treeDummy.scale.set(1.05 * scale, 0.78 * scale, 1);
    treeDummy.updateMatrix();
    treeShadows.setMatrixAt(treeIndex, treeDummy.matrix);
    for (const [branchIndex, [dx, dy, dz, tilt]] of branchData.entries()) {
      treeDummy.position.set(x + dx * scale, dy * scale, z + dz * scale);
      treeDummy.rotation.set(0, 0, tilt);
      treeDummy.scale.setScalar(scale);
      treeDummy.updateMatrix();
      treeBranches.setMatrixAt(treeIndex * branchData.length + branchIndex, treeDummy.matrix);
    }
    for (const [clusterIndex, [dx, dy, dz, radius]] of crownClusters.entries()) {
      const instanceIndex = treeIndex * crownClusters.length + clusterIndex;
      treeDummy.position.set(x + dx * scale, dy * scale, z + dz * scale);
      treeDummy.rotation.set(0, clusterIndex * 0.7, 0);
      treeDummy.scale.set(radius * scale, radius * scale * (0.78 + (clusterIndex % 2) * 0.09), radius * scale);
      treeDummy.updateMatrix();
      treeCrowns.setMatrixAt(instanceIndex, treeDummy.matrix);
      treeCrowns.setColorAt(instanceIndex, instanceColor.setHex(crownColors[(treeIndex + clusterIndex) % crownColors.length]));
    }
  }
  for (const [name, mesh] of [['tree_trunks', treeTrunks], ['tree_branches', treeBranches], ['tree_crown_clusters', treeCrowns], ['tree_shadows', treeShadows]]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.name = `aurora.${name}`;
    root.add(mesh);
  }
  treeCrowns.instanceColor.needsUpdate = true;
  treeShadows.renderOrder = 1;
  const bambooStems = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.022, 0.035, 1, 7),
    new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.95, metalness: 0}), 9);
  const bambooLeaves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 6, 4),
    new THREE.MeshStandardMaterial({color: 0x597b50, roughness: 0.95, metalness: 0}), 36);
  const bambooDummy = new THREE.Object3D();
  for (let index = 0; index < 9; index += 1) {
    const x = -5.15 + index * 0.21;
    const z = -5.02 - (index % 3) * 0.13;
    const height = 3.0 + (index % 4) * 0.18;
    bambooDummy.position.set(x, height / 2, z);
    bambooDummy.rotation.set(0, 0, (index % 3 - 1) * 0.025);
    bambooDummy.scale.set(1, height, 1);
    bambooDummy.updateMatrix();
    bambooStems.setMatrixAt(index, bambooDummy.matrix);
    bambooStems.setColorAt(index, instanceColor.setHex(index % 2 ? 0x6e8253 : 0x7f8d59));
    for (let leafIndex = 0; leafIndex < 4; leafIndex += 1) {
      const angle = index * 1.7 + leafIndex * Math.PI * 0.5;
      bambooDummy.position.set(x + Math.cos(angle) * 0.17, 2.25 + leafIndex * 0.36 + (index % 2) * 0.1, z + Math.sin(angle) * 0.17);
      bambooDummy.rotation.set(0, angle, (leafIndex % 2 ? 1 : -1) * 0.85);
      bambooDummy.scale.set(0.5, 1.7, 0.18);
      bambooDummy.updateMatrix();
      bambooLeaves.setMatrixAt(index * 4 + leafIndex, bambooDummy.matrix);
    }
  }
  bambooStems.instanceMatrix.needsUpdate = true;
  bambooStems.instanceColor.needsUpdate = true;
  bambooStems.name = 'aurora.bamboo_stems';
  bambooLeaves.instanceMatrix.needsUpdate = true;
  bambooLeaves.name = 'aurora.bamboo_leaves';
  root.add(bambooStems, bambooLeaves);

  const pond = meshWithMaterial(root, 'aurora.garden_pond', new THREE.CircleGeometry(1, 64),
    new THREE.MeshStandardMaterial({map: textures.water, color: 0xa9c4af, transparent: true, opacity: 0.9, roughness: 0.18, metalness: 0.12}),
    [11.2, -0.025, 0.65], [-Math.PI / 2, 0, 0]);
  pond.scale.set(1.55, 1.05, 1);
  const waterRipples = [];
  for (let index = 0; index < 3; index += 1) {
    const ripple = meshWithMaterial(root, 'aurora.pond_ripple', new THREE.RingGeometry(0.22, 0.235, 64),
      new THREE.MeshBasicMaterial({color: 0xd6e0bd, transparent: true, opacity: 0.18, depthWrite: false}),
      [11.2 + (index - 1) * 0.18, 0.008 + index * 0.002, 0.65], [-Math.PI / 2, 0, 0]);
    ripple.userData.phase = index / 3;
    ripple.renderOrder = 2;
    waterRipples.push(ripple);
  }
  const pondStones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 0.9, metalness: 0}), 18);
  const stoneDummy = new THREE.Object3D();
  for (let index = 0; index < 18; index += 1) {
    const angle = index / 18 * Math.PI * 2;
    const radius = 0.18 + (index % 3) * 0.035;
    stoneDummy.position.set(11.2 + Math.cos(angle) * 1.66, 0.09, 0.65 + Math.sin(angle) * 1.12);
    stoneDummy.rotation.set(0, angle, 0);
    stoneDummy.scale.set(radius, radius * 0.55, radius);
    stoneDummy.updateMatrix();
    pondStones.setMatrixAt(index, stoneDummy.matrix);
    pondStones.setColorAt(index, instanceColor.setHex(index % 2 ? 0x788076 : 0x68746d));
  }
  pondStones.instanceMatrix.needsUpdate = true;
  pondStones.instanceColor.needsUpdate = true;
  pondStones.name = 'aurora.pond_stones';
  root.add(pondStones);
  for (const [x, z] of [[10.8, 0.4], [11.55, 0.85]]) {
    part(root, 'aurora.pond_lily', new THREE.CircleGeometry(0.18, 20), 0x668e6c,
      [x, 0.005, z], [-Math.PI / 2, 0, 0], 0x1d3c2b, {roughness: 0.9});
  }

  const lotusPetalGeometry = new THREE.SphereGeometry(0.065, 8, 6);
  const lotusPetalMaterial = new THREE.MeshStandardMaterial({color: 0xe6b6ad, roughness: 0.88, metalness: 0});
  const lotusPetals = new THREE.InstancedMesh(lotusPetalGeometry, lotusPetalMaterial, 10);
  const lotusHearts = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6),
    new THREE.MeshStandardMaterial({color: 0xd8bb69, roughness: 0.88, metalness: 0}), 2);
  const lotusDummy = new THREE.Object3D();
  for (const [flowerIndex, [x, z]] of [[10.8, 0.4], [11.55, 0.85]].entries()) {
    for (let petal = 0; petal < 5; petal += 1) {
      const angle = petal / 5 * Math.PI * 2;
      lotusDummy.position.set(x + Math.cos(angle) * 0.055, 0.055, z + Math.sin(angle) * 0.055);
      lotusDummy.rotation.set(0, -angle, 0);
      lotusDummy.scale.set(0.8, 0.35, 1.35);
      lotusDummy.updateMatrix();
      lotusPetals.setMatrixAt(flowerIndex * 5 + petal, lotusDummy.matrix);
    }
    lotusDummy.position.set(x, 0.075, z);
    lotusDummy.rotation.set(0, 0, 0);
    lotusDummy.scale.set(1, 1, 1);
    lotusDummy.updateMatrix();
    lotusHearts.setMatrixAt(flowerIndex, lotusDummy.matrix);
  }
  lotusPetals.instanceMatrix.needsUpdate = true;
  lotusPetals.name = 'aurora.lotus_petals';
  lotusHearts.instanceMatrix.needsUpdate = true;
  lotusHearts.name = 'aurora.lotus_hearts';
  root.add(lotusPetals, lotusHearts);

  const tea = new THREE.Group();
  tea.position.set(-1.8, 0, 1.8);
  root.add(tea);
  contactShadow(root, [-1.8, 0.024, 1.8], [1.12, 1.42], 0.3);
  woodPart(tea, 'aurora.tea_table', new THREE.CylinderGeometry(0.85, 0.78, 0.12, 32), 0xd0b38a, [0, 0.66, 0]);
  woodPart(tea, 'aurora.tea_table_leg', new THREE.CylinderGeometry(0.13, 0.2, 0.65, 16), 0x9b8062, [0, 0.32, 0]);
  part(tea, 'aurora.teapot', new THREE.SphereGeometry(0.16, 20, 14), 0xb9c8b4, [-0.16, 0.83, 0]);
  part(tea, 'aurora.teapot_lid', new THREE.CylinderGeometry(0.1, 0.12, 0.04, 16), 0x6f8875, [-0.16, 0.97, 0]);
  for (const x of [0.22, 0.47]) part(tea, 'aurora.tea_cup', new THREE.CylinderGeometry(0.065, 0.05, 0.1, 16), 0xd7cfb5, [x, 0.79, 0.12]);
  for (const z of [-1.05, 1.05]) {
    part(tea, 'aurora.tea_chair_seat', new RoundedBoxGeometry(0.7, 0.12, 0.65, 2, 0.04), 0x6b7c6c, [0, 0.43, z]);
    part(tea, 'aurora.tea_chair_back', new RoundedBoxGeometry(0.7, 0.78, 0.1, 2, 0.035), 0x53685b, [0, 0.78, z + Math.sign(z) * 0.28]);
  }
  markInteractive(tea, 'aurora_tea');
  homeLabel('茶桌 · 坐下来也很好', [-1.8, 1.55, 1.8], '#ffe1ad', 1.45, root);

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
  homeLabel('窗边蕨类 · 她自己的目标', [2.1, 1.65, -1.6], '#bde8bd', 1.5, root);

  const research = new THREE.Group();
  research.position.set(-1.9, 0, -1.6);
  root.add(research);
  contactShadow(root, [-1.9, 0.022, -1.6], [1.12, 0.66], 0.26);
  woodPart(research, 'aurora.research_desk', new RoundedBoxGeometry(1.8, 0.14, 0.85, 2, 0.04), 0xc1a17c, [0, 0.82, 0]);
  for (const x of [-0.72, 0.72]) woodPart(research, 'aurora.research_desk_leg', new THREE.BoxGeometry(0.12, 0.8, 0.12), 0x8e7357, [x, 0.4, 0]);
  part(research, 'aurora.field_notes', new RoundedBoxGeometry(0.65, 0.055, 0.48, 1, 0.015), 0xd6cba8, [-0.28, 0.92, 0.03], [0, 0.2, 0]);
  part(research, 'aurora.note_lines', new THREE.BoxGeometry(0.42, 0.012, 0.025), 0x6f826e, [-0.28, 0.955, 0.02]);
  const archiver = new THREE.Group();
  archiver.position.set(0.5, 0.94, -0.05);
  research.add(archiver);
  part(archiver, 'aurora.watchful_archiver', new RoundedBoxGeometry(0.38, 0.42, 0.32, 2, 0.04), 0x467b70, [0, 0.2, 0], [0, 0, 0], 0x173f37, {emissiveIntensity: 0.8});
  part(archiver, 'aurora.archiver_status', new THREE.SphereGeometry(0.045, 12, 8), 0xf0c977, [0, 0.29, 0.17], [0, 0, 0], 0xb47b24, {emissiveIntensity: 1.5});
  archiver.visible = false;
  markInteractive(research, 'aurora_research');
  homeLabel('研究桌 · 自愿了解，再创造', [-1.9, 1.65, -1.6], '#c6e4da', 1.55, root);

  const rest = new THREE.Group();
  rest.position.set(-3.8, 0, 2.7);
  root.add(rest);
  contactShadow(root, [-3.8, 0.024, 2.7], [1.0, 0.62], 0.28);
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
  contactShadow(root, [3.75, 0.022, -3.45], [1.02, 0.42], 0.3);
  woodPart(shelf, 'aurora.bookshelf', new RoundedBoxGeometry(1.75, 2.25, 0.42, 2, 0.04), 0xa28562, [0, 1.13, 0]);
  for (const y of [0.42, 0.96, 1.5, 2.04]) woodPart(shelf, 'aurora.shelf_board', new THREE.BoxGeometry(1.65, 0.08, 0.5), 0xc0a17a, [0, y, 0.03]);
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
  homeLabel('植物志书架 · 创造会留下痕迹', [3.75, 2.75, -3.35], '#ffe0a5', 1.5, root);

  const garden = new THREE.Group();
  garden.position.set(7.25, 0, -1.55);
  root.add(garden);
  contactShadow(root, [7.25, 0.022, -1.55], [1.28, 0.72], 0.27);
  woodPart(garden, 'aurora.garden_bed', new RoundedBoxGeometry(2.25, 0.38, 1.15, 3, 0.08), 0xa38561, [0, 0.2, 0]);
  part(garden, 'aurora.garden_soil', new RoundedBoxGeometry(2.02, 0.08, 0.94, 2, 0.025), 0x342f28, [0, 0.42, 0]);
  for (let index = 0; index < 11; index += 1) {
    const x = -0.88 + (index % 6) * 0.34;
    const z = -0.27 + Math.floor(index / 6) * 0.5;
    part(garden, 'aurora.garden_stem', new THREE.CylinderGeometry(0.018, 0.025, 0.38 + (index % 3) * 0.08, 7), 0x568367, [x, 0.65, z]);
    const blossom = part(garden, 'aurora.garden_blossom', new THREE.OctahedronGeometry(0.105 + (index % 2) * 0.025, 0), [0xd8a56f, 0xc98d8b, 0xe1c487][index % 3], [x, 0.88 + (index % 3) * 0.08, z]);
    blossom.rotation.y = index * 0.7;
  }
  markInteractive(garden, 'aurora_garden');
  homeLabel('小花园 · 看看今天新开了什么', [7.25, 1.65, -1.55], '#f0d6a1', 1.55, root);

  const overlook = new THREE.Group();
  overlook.position.set(7.55, 0, 3.25);
  root.add(overlook);
  contactShadow(root, [7.55, 0.022, 3.25], [1.18, 0.52], 0.28);
  woodPart(overlook, 'aurora.overlook_seat', new RoundedBoxGeometry(2.1, 0.14, 0.65, 3, 0.05), 0xbea27b, [0, 0.55, 0]);
  part(overlook, 'aurora.overlook_back', new RoundedBoxGeometry(2.1, 0.72, 0.12, 3, 0.04), 0x65745c, [0, 0.9, 0.28], [-0.12, 0, 0]);
  for (const x of [-0.78, 0.78]) part(overlook, 'aurora.overlook_leg', new RoundedBoxGeometry(0.12, 0.55, 0.5, 2, 0.025), 0x514638, [x, 0.28, 0]);
  markInteractive(overlook, 'aurora_overlook');
  homeLabel('晚风长椅 · 没有任务计时', [7.55, 1.65, 3.25], '#dce6bd', 1.5, root);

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
  homeLabel('居所运输台 · 同一世界业务', [4, 1.75, 0], '#d6e9bd', 1.45, root);

  const npc = new THREE.Group();
  npc.name = 'aurora.linlan';
  npc.position.set(-1.9, 0, -0.55);
  root.add(npc);
  const textureLoader = new THREE.TextureLoader();
  // These are same-origin assets shared with the dialogue <img>. Leaving the
  // default CORS mode on only one consumer creates a separate cache partition
  // and downloads each portrait twice on mobile.
  textureLoader.crossOrigin = undefined;
  const outfitSprites = new Map();
  for (const outfit of Object.values(LINLAN_OUTFITS)) {
    const texture = textureLoader.load(outfit.url, loaded => {
      const image = loaded.image;
      if (image?.width && image?.height) {
        const sprite = outfitSprites.get(outfit.id);
        sprite.userData.baseWidth = 2.18 * image.width / image.height;
        sprite.scale.x = sprite.userData.baseWidth;
      }
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, alphaTest: 0.035, depthWrite: false}));
    sprite.scale.set(1, 2.18, 1);
    sprite.position.set(0, 1.11, 0);
    sprite.renderOrder = 4;
    sprite.visible = outfit.id === 'new_chinese_life';
    npc.add(sprite);
    outfitSprites.set(outfit.id, sprite);
  }
  const npcShadow = contactShadow(npc, [0, 0.022, 0], [0.52, 0.34], 0.42);
  const npcLabel = homeLabel('林澜 · 32 岁 · 系统研究员', [0, 2.43, 0], '#ffe0ac', 1.35, npc);
  markInteractive(npc, 'aurora_talk');

  const player = new THREE.Group();
  player.name = 'aurora.player_traveler';
  player.position.set(0, 0, 4.15);
  root.add(player);
  const playerSprite = createTravelerSprite(textureLoader);
  player.add(playerSprite);
  const playerShadow = contactShadow(player, [0, 0.022, 0], [0.46, 0.31], 0.4);

  const destinationMarker = ring([0, 0.055, 0], 0.34, 0xf3cc83, root);
  destinationMarker.visible = false;
  destinationMarker.material.depthTest = false;
  destinationMarker.renderOrder = 12;
  const pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({color: 0xe6c27d, transparent: true, opacity: 0.48, depthTest: false}));
  pathLine.renderOrder = 11;
  pathLine.visible = false;
  root.add(pathLine);

  const interactions = {
    aurora_tea: {object: tea, position: new THREE.Vector3(-1.8, 0.8, 1.8), range: 1.65, name: '茶桌', action: '坐下来喝茶', approachOffsets: [[0, 1.65], [1.55, 0], [-1.55, 0]]},
    aurora_plant: {object: plant, position: new THREE.Vector3(2.1, 0.8, -1.6), range: 1.45, name: '窗边蕨类', action: '照料植物', approachOffsets: [[0, 1.25], [-1.15, 0.55], [1.15, 0.55]]},
    aurora_research: {object: research, position: new THREE.Vector3(-1.9, 0.9, -1.6), range: 1.65, name: '研究桌', action: '查看研究', approachOffsets: [[0, 1.45], [1.55, 0.55], [-1.55, 0.55]]},
    aurora_rest: {object: rest, position: new THREE.Vector3(-3.8, 0.5, 2.7), range: 1.55, name: '窗边躺椅', action: '休息一会儿', approachOffsets: [[1.45, 0], [0, -1.3], [0, 1.3]]},
    aurora_light: {object: lamp, position: new THREE.Vector3(0.25, 1.2, 0.4), range: 1.25, name: '落地灯', action: '切换灯光', approachOffsets: [[0.95, 0], [-0.95, 0], [0, 0.95]]},
    aurora_shelf: {object: shelf, position: new THREE.Vector3(3.75, 1.1, -3.45), range: 1.6, name: '植物志书架', action: '查看书架', approachOffsets: [[0, 1.35], [-1.35, 0.7], [1.25, 0.75]]},
    aurora_remote: {object: transport, position: new THREE.Vector3(4, 0.8, 0), range: 1.65, name: '居所运输台', action: '回收运输库存', approachOffsets: [[0, 1.5], [-1.45, 0], [0, -1.5]]},
    aurora_talk: {object: npc, position: new THREE.Vector3(-1.9, 1, -0.55), range: 1.5, name: '林澜', action: '和她聊聊', dynamic: true, approachOffsets: [[0, 1.25], [1.15, 0.45], [-1.15, 0.45], [0, -1.25]]},
    aurora_garden: {object: garden, position: new THREE.Vector3(7.25, 0.8, -1.55), range: 1.65, name: '小花园', action: '看看新开的花', approachOffsets: [[0, 1.45], [-1.5, 0], [1.5, 0]]},
    aurora_overlook: {object: overlook, position: new THREE.Vector3(7.55, 0.8, 3.25), range: 1.6, name: '晚风长椅', action: '坐下来吹吹风', approachOffsets: [[0, -1.35], [-1.5, -0.55], [1.45, -0.55]]}
  };
  const obstacles = AURORA_OBSTACLES;

  function update(state, now = 0) {
    if (!state?.aurora) return;
    const aurora = state.aurora;
    npc.position.set(aurora.npc.x, 0, aurora.npc.z);
    interactions.aurora_talk.position.set(aurora.npc.x, 1, aurora.npc.z);
    const appearance = resolveLinlanAppearance(aurora.npc.activityId);
    const breathing = 1 + Math.sin(now * 0.0018) * 0.006;
    for (const [outfitId, sprite] of outfitSprites) {
      sprite.visible = outfitId === appearance.outfitId;
      sprite.scale.y = 2.18 * breathing;
    }
    npc.userData.outfitId = appearance.outfitId;
    npc.userData.assetId = appearance.assetId;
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
    textures.water.offset.x = (now * 0.000008) % 1;
    textures.water.offset.y = (now * 0.000004) % 1;
    for (const ripple of waterRipples) {
      const cycle = (now * 0.00022 + ripple.userData.phase) % 1;
      const spread = 0.65 + cycle * 2.25;
      ripple.scale.set(spread * 1.48, spread, 1);
      ripple.material.opacity = (1 - cycle) * 0.2;
    }
    if (destinationMarker.visible) {
      const pulse = 1 + Math.sin(now * 0.007) * 0.12;
      destinationMarker.scale.setScalar(pulse);
      destinationMarker.material.opacity = 0.65 + Math.sin(now * 0.007) * 0.18;
    }
  }
  function updatePlayer(position, moving, now = 0) {
    player.position.set(position.x, 0, position.z);
    for (const item of spatialLabels) {
      item.getWorldPosition(labelWorldPosition);
      item.visible = Math.hypot(labelWorldPosition.x - position.x, labelWorldPosition.z - position.z) < 3.4;
    }
    const playerBaseY = playerSprite.userData.baseY;
    playerSprite.position.y = playerBaseY + (moving ? Math.abs(Math.sin(now * 0.009)) * 0.035 : Math.sin(now * 0.0018) * 0.006);
    playerSprite.material.rotation = moving ? Math.sin(now * 0.009) * 0.016 : 0;
    playerShadow.material.opacity = moving ? 0.32 : 0.4;
  }
  function setNavigationFeedback(point, path = []) {
    destinationMarker.visible = Boolean(point);
    pathLine.visible = Boolean(point) && path.length > 1;
    if (point) destinationMarker.position.set(point.x, 0.055, point.z);
    pathLine.geometry.dispose();
    pathLine.geometry = new THREE.BufferGeometry().setFromPoints(path.map(item => new THREE.Vector3(item.x, 0.065, item.z)));
  }

  return {
    root,
    interactions,
    obstacles,
    player,
    update,
    updatePlayer,
    setNavigationFeedback,
    getDebugState: () => ({
      visible: root.visible,
      npcPosition: npc.position.toArray(),
      playerPosition: player.position.toArray(),
      characterArt: 'original_2d_billboards_and_dialogue_portrait',
      characterOutfit: npc.userData.outfitId || 'new_chinese_life',
      characterAssetId: npc.userData.assetId || 'linlan-life-v1-original-fictional-adult',
      playerCharacterId: playerSprite.userData.characterId,
      playerOutfitId: playerSprite.userData.outfitId,
      playerAssetId: playerSprite.userData.assetId,
      playerAssetLoaded: playerSprite.userData.loaded,
      playerAssetLoadError: playerSprite.userData.loadError,
      playerImageSize: [...playerSprite.userData.imageSize],
      playerWorldSize: [playerSprite.scale.x, playerSprite.scale.y],
      playerFootClearance: playerSprite.position.y - playerSprite.scale.y / 2,
      waterRippleCount: waterRipples.length,
      lifeOutfitVisible: outfitSprites.get('new_chinese_life').visible,
      researchOutfitVisible: outfitSprites.get('research_work').visible,
      navigationMarkerVisible: destinationMarker.visible,
      navigationPathPoints: pathLine.visible ? pathLine.geometry.attributes.position.count : 0,
      archiverVisible: archiver.visible,
      archivedPageVisible: archivedPage.visible,
      transportStockVisible: stockBars.filter(bar => bar.visible).length,
      transportVehicleVisible: vehicle.visible,
      productionHolding: holdingLamp.material.color.getHex() === 0xf0bd68
    })
  };
}
