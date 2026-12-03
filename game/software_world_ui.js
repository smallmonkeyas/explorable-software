import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {buildSoftwareExploration, buildProtocolInspection, coverageFor, RESEARCH_TOPICS} from './software_world_model.js';

const STATUS_LABELS = {
  accepted: '已接受', queued: '正在队列', consumed: '已消费', recorded: '留有消息记录', applied: 'Guest 已变化',
  waiting: '等待消费', reference_only: '仅源码参照', archived_comparison: '真实组件归档', known_boundary: '已知边界',
  not_observed: '未观察', evicted: '已退出活动历史'
};
const EVENT_ENTITIES = {
  client_input_accepted: 'client-input', input_message_enqueued: 'input-message',
  guest_input_consumed: 'guest-input', guest_application_changed: 'guest-input',
  display_frame_produced: 'guest-input', display_frame_delivered: 'guest-input', client_view_presented: 'client-input'
};
const EVIDENCE_LABELS = {
  simulation_model: '当前模型事实', static_source_inspection: '静态源码参照',
  real_component: '真实组件归档', unknown: '未知边界'
};

function element(tag, className = '', text = '') {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== '') node.textContent = text;
  return node;
}

function shortId(value, head = 12, tail = 6) {
  const text = String(value || '—');
  return text.length <= head + tail + 1 ? text : `${text.slice(0, head)}…${text.slice(-tail)}`;
}

function isPublicStaticDeployment() {
  return /(?:^|\/)play\//.test(location.pathname) || new URLSearchParams(location.search).get('public') === '1';
}

const FIELD_SOURCE_CHAIN = {
  ProxyProtolHeader: {
    structure: 'G05B1-S-MESSAGE-PROTOCOL-LAYOUT-001',
    write: 'G05B1-S-MESSAGE-PROXY-SERIAL-001'
  },
  CtpDataHeader: {
    structure: 'G05B1-S-MESSAGE-PROTOCOL-LAYOUT-001',
    write: 'G05B1-S-MESSAGE-CREATE-001'
  },
  Payload: {
    structure: 'G05B1-S-MESSAGE-KEY-LAYOUT-001',
    write: 'G05B1-S-MESSAGE-CREATE-001'
  }
};

const CAPABILITY_LABELS = [
  ['observable', '可观察', '当前 operation / queue / event'],
  ['comparable', '可比较', '真实归档 down/up 与字段差异'],
  ['executable', '可执行', '仅本地固定 W 真实组件入口'],
  ['experimental', '可实验', '新执行 × 历史归档；公开版为模型对照'],
  ['creative', '可创造', '本批不虚构协议改写或生产发送能力']
];

function button(text, onClick, className = '') {
  const node = element('button', className, text);
  node.type = 'button';
  if (onClick) node.addEventListener('click', onClick);
  return node;
}

const SPACE_COLORS = {
  simulation_model: 0x62d9a5,
  static_source_inspection: 0x67a9d2,
  real_component: 0xd6a654,
  unknown: 0xae8ac7
};

function textSprite(text, color = '#dcece6') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 144;
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = 'rgba(4, 17, 22, .82)';
  context.beginPath();
  context.roundRect(5, 5, 502, 134, 18);
  context.fill();
  context.strokeStyle = 'rgba(133, 190, 179, .35)';
  context.lineWidth = 2;
  context.stroke();
  const lines = String(text).split('\n').slice(0, 2);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  lines.forEach((line, index) => {
    context.font = index === 0 ? '600 29px "Microsoft YaHei", sans-serif' : '22px Consolas, "Microsoft YaHei", sans-serif';
    context.fillStyle = index === 0 ? color : '#8faea7';
    context.fillText(line, 256, lines.length === 1 ? 72 : index === 0 ? 49 : 101, 470);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: texture, transparent: true, depthTest: false, depthWrite: false}));
  sprite.scale.set(3.3, 0.93, 1);
  sprite.renderOrder = 20;
  sprite.userData.labelText = String(text);
  sprite.userData.labelAspect = canvas.width / canvas.height;
  return sprite;
}

function disposeObject(object) {
  object.traverse(child => {
    child.geometry?.dispose();
    const materials = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    for (const material of materials) {
      material.map?.dispose();
      material.dispose();
    }
  });
  object.removeFromParent();
}

class SoftwareSpaceScene {
  constructor(container, exploration, callbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.exploration = exploration;
    this.nodeGroups = new Map();
    this.deckLabels = [];
    this.labelLayout = [];
    this.following = false;
    this.focusTarget = null;
    this.focusCamera = null;
    this.messageOperationId = null;
    this.trailSignature = '';
    this.renderCount = 0;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x06151b);
    this.scene.fog = new THREE.FogExp2(0x06151b, 0.025);
    this.camera = new THREE.PerspectiveCamera(43, 1, 0.1, 100);
    this.camera.position.set(4.5, 6.4, 12.2);
    this.renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance'});
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.domElement.id = 'software-space-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('role', 'application');
    this.renderer.domElement.setAttribute('aria-label', '这次 W 操作的三维软件剖面。拖拽旋转，滚轮缩放，点击实体查看详情。');
    container.append(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 32;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.target.set(-1.2, 0.35, 0.8);
    this.controls.addEventListener('start', () => {
      this.focusTarget = null;
      this.focusCamera = null;
      if (this.following) this.callbacks.onFreeObserve?.();
    });
    this.scene.add(new THREE.HemisphereLight(0xa5e8dc, 0x102028, 1.55));
    const key = new THREE.DirectionalLight(0xe4fff4, 2.4);
    key.position.set(-4, 12, 8);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x668fc4, 1.1);
    rim.position.set(9, 5, -8);
    this.scene.add(rim);
    const grid = new THREE.GridHelper(25, 25, 0x28535a, 0x16343b);
    grid.position.y = -0.31;
    this.scene.add(grid);
    this.buildDecks();
    this.buildNodes(exploration);
    this.buildMessage();
    this.trailGroup = new THREE.Group();
    this.trailGroup.name = 'retained-event-trail';
    this.scene.add(this.trailGroup);
    this.selectionRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.94, 0.035, 8, 48),
      new THREE.MeshBasicMaterial({color: 0xe0fff1, transparent: true, opacity: 0.8, depthTest: false})
    );
    this.selectionRing.rotation.x = Math.PI / 2;
    this.selectionRing.renderOrder = 12;
    this.scene.add(this.selectionRing);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.renderer.domElement.addEventListener('pointerdown', event => {this.pointerDown = [event.clientX, event.clientY];});
    this.renderer.domElement.addEventListener('pointerup', event => {
      if (!this.pointerDown || Math.hypot(event.clientX - this.pointerDown[0], event.clientY - this.pointerDown[1]) > 5) return;
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects([...this.nodeGroups.values(), this.messageGroup], true);
      this.lastPointerDebug = {
        pointer: this.pointer.toArray(),
        hits: hits.slice(0, 12).map(hit => {
          let ancestor = hit.object;
          let entityId = null;
          while (ancestor && !entityId) {
            entityId = ancestor.userData.entityId || null;
            ancestor = ancestor.parent;
          }
          return {type: hit.object.type, name: hit.object.name, entityId, distance: hit.distance};
        })
      };
      const selectableHits = hits.map(hit => {
        let object = hit.object;
        let visible = true;
        let entityId = null;
        while (object) {
          visible = visible && object.visible;
          if (!entityId && object.userData.entityId) entityId = object.userData.entityId;
          object = object.parent;
        }
        return {hit, entityId, visible};
      }).filter(item => item.visible && item.entityId);
      const selectedHit = selectableHits.find(item => !item.hit.object.isSprite) || selectableHits[0];
      this.lastPointerDebug.selectedEntityId = selectedHit?.entityId || null;
      if (selectedHit) this.callbacks.onSelect?.(selectedHit.entityId);
    });
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.sync(exploration, 'client-input', false);
  }

  addDeck(id, center, size, color, label) {
    const group = new THREE.Group();
    group.name = `deck-${id}`;
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(...size),
      new THREE.MeshStandardMaterial({color, transparent: true, opacity: id === 'live' ? 0.28 : 0.18, roughness: 0.75, metalness: 0.2})
    );
    floor.position.set(...center);
    group.add(floor);
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(floor.geometry),
      new THREE.LineBasicMaterial({color, transparent: true, opacity: 0.65})
    );
    edges.position.copy(floor.position);
    group.add(edges);
    const caption = textSprite(label, `#${new THREE.Color(color).getHexString()}`);
    caption.position.set(center[0], 0.05, center[2] - size[2] / 2 + 0.18);
    caption.scale.set(4.1, 0.72, 1);
    caption.userData.deckId = id;
    this.deckLabels.push(caption);
    group.add(caption);
    this.scene.add(group);
  }

  buildDecks() {
    this.addDeck('client', [-6, -0.18, 2], [3.7, 0.25, 3.7], 0x397c6b, 'CLIENT · 当前操作');
    this.addDeck('queue', [-2, -0.18, 2], [3.4, 0.25, 3.7], 0x397c6b, 'MESSAGE · 有界队列');
    this.addDeck('guest', [3, -0.18, 2], [3.8, 0.25, 3.7], 0x397c6b, 'GUEST · 消费后改变');
    this.addDeck('source-client', [-6, -0.22, -3], [3.7, 0.18, 3.1], 0x426f91, '静态源码 · 未执行');
    this.addDeck('archive', [-2, -0.22, -3], [3.4, 0.18, 3.1], 0x9a743c, '独立归档 · 非本连接');
    this.addDeck('source-guest', [3, -0.22, -3], [3.8, 0.18, 3.1], 0x426f91, '静态源码 · 未执行');
    this.addDeck('boundary', [7, -0.22, -0.5], [2.8, 0.18, 6.8], 0x725886, 'X11 · 未知边界');
  }

  buildNodes(exploration) {
    for (const node of exploration.space.nodes) {
      const entity = exploration.entities.find(item => item.id === node.entityId);
      const color = SPACE_COLORS[node.evidenceClass] || SPACE_COLORS.unknown;
      const group = new THREE.Group();
      group.name = `entity-${node.entityId}`;
      group.userData.entityId = node.entityId;
      group.position.set(...node.position);
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.76, 0.93, 0.34, 8),
        new THREE.MeshStandardMaterial({color: 0x16343b, roughness: 0.5, metalness: 0.65})
      );
      base.position.y = -0.58;
      group.add(base);
      let core;
      if (node.entityId === 'input-message') {
        core = new THREE.Mesh(
          new THREE.TorusGeometry(0.72, 0.11, 8, 32),
          new THREE.MeshStandardMaterial({color, emissive: color, emissiveIntensity: 0.5, roughness: 0.35})
        );
        core.rotation.x = Math.PI / 2;
        core.position.y = -0.32;
      } else {
        const geometry = node.entityId === 'x11-boundary'
          ? new THREE.OctahedronGeometry(0.72, 0)
          : node.evidenceClass === 'real_component'
            ? new THREE.BoxGeometry(1.4, 0.75, 1.05)
            : new THREE.BoxGeometry(1.15, 0.9, 0.95);
        core = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
          color, emissive: color, emissiveIntensity: node.evidenceClass === 'simulation_model' ? 0.45 : 0.16,
          transparent: node.evidenceClass !== 'simulation_model', opacity: node.evidenceClass === 'simulation_model' ? 1 : 0.62,
          roughness: 0.45, metalness: 0.25, wireframe: node.evidenceClass === 'unknown'
        }));
        if (node.evidenceClass === 'real_component') {
          const inner = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.42, 0.72), new THREE.MeshBasicMaterial({color: 0xffd584, wireframe: true}));
          group.add(inner);
        }
      }
      core.userData.entityId = node.entityId;
      group.add(core);
      const addPart = (geometry, partColor, position, options = {}) => {
        const part = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
          color: partColor, roughness: options.roughness ?? 0.48, metalness: options.metalness ?? 0.32,
          transparent: options.transparent === true, opacity: options.opacity ?? 1,
          emissive: options.emissive || 0x000000, emissiveIntensity: options.emissiveIntensity || 0
        }));
        part.position.set(...position);
        if (options.rotation) part.rotation.set(...options.rotation);
        group.add(part);
        return part;
      };
      if (node.entityId === 'send-buffer') {
        core.material.opacity = 0.16;
        addPart(new THREE.BoxGeometry(2.25, 0.16, 1.5), 0x5e513a, [0, -0.42, 0]);
        addPart(new THREE.BoxGeometry(0.13, 1.45, 0.13), 0x8f805c, [-0.95, 0.15, -0.42]);
        addPart(new THREE.BoxGeometry(0.13, 1.45, 0.13), 0x8f805c, [0.95, 0.15, -0.42]);
        addPart(new THREE.BoxGeometry(2.03, 0.13, 0.18), 0xbda366, [0, 0.85, -0.42]);
        const proxySize = Number(exploration.archive.layouts?.ProxyProtolHeader?.sizeof);
        const ctpSize = Number(exploration.archive.layouts?.CtpDataHeader?.sizeof);
        const payloadSize = Number(exploration.archive.layouts?.CtpMsgcKeyDown?.sizeof);
        const layers = [
          ['proxy', proxySize, 0xd6a654], ['ctp', ctpSize, 0x62d9a5], ['payload', payloadSize, 0x67a9d2]
        ];
        layers.forEach(([name, size, layerColor], index) => {
          if (!Number.isFinite(size) || size <= 0) return;
          const layer = addPart(new THREE.BoxGeometry(size * 0.055, 0.1, 0.68), layerColor, [-0.58 + index * 0.58, 0.12 + index * 0.18, 0.12], {transparent: true, opacity: 0.78});
          layer.userData.protocolLayer = name;
          layer.userData.byteLength = size;
        });
      } else if (['input-module', 'worker-bus'].includes(node.entityId)) {
        for (let slot = 0; slot < 3; slot += 1) {
          addPart(new THREE.BoxGeometry(0.82, 0.08, 0.04), 0x92c8d6, [0, -0.2 + slot * 0.26, 0.5], {emissive: 0x315e70, emissiveIntensity: 0.25});
        }
        addPart(new THREE.BoxGeometry(1.45, 0.12, 1.15), 0x29424d, [0, -0.52, 0]);
      } else if (['client-input', 'guest-input'].includes(node.entityId)) {
        addPart(new THREE.BoxGeometry(1.35, 0.12, 0.85), 0x365a56, [0, -0.4, 0]);
        addPart(new THREE.BoxGeometry(0.96, 0.54, 0.07), 0x8ad8b8, [0, 0.08, 0.48], {rotation: [-0.18, 0, 0], emissive: 0x2d725c, emissiveIntensity: 0.3});
      }
      group.userData.core = core;
      const label = textSprite(`${entity?.name || node.entityId}\n${STATUS_LABELS[node.status] || node.status}`, `#${new THREE.Color(color).getHexString()}`);
      label.position.set(0, 1.45, 0);
      group.add(label);
      group.userData.label = label;
      this.nodeGroups.set(node.entityId, group);
      this.scene.add(group);
    }
  }

  buildMessage() {
    this.messageGroup = new THREE.Group();
    this.messageGroup.name = 'actual-input-message';
    this.messageGroup.userData.entityId = 'input-message';
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.58, 0.7),
      new THREE.MeshStandardMaterial({color: 0x648f78, emissive: 0x214d3b, emissiveIntensity: 0.45, roughness: 0.52, metalness: 0.28})
    );
    body.userData.entityId = 'input-message';
    this.messageGroup.add(body);
    const waybill = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.3, 0.018),
      new THREE.MeshStandardMaterial({color: 0xe7e1bd, roughness: 0.82, metalness: 0})
    );
    waybill.position.set(0, 0.02, 0.36);
    waybill.userData.entityId = 'input-message';
    this.messageGroup.add(waybill);
    for (const x of [-0.31, 0.31]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.73), new THREE.MeshStandardMaterial({color: 0xd3ab62, roughness: 0.55, metalness: 0.25}));
      strap.position.x = x;
      strap.userData.entityId = 'input-message';
      this.messageGroup.add(strap);
    }
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 0.7, 0.82),
      new THREE.MeshBasicMaterial({color: 0x9effcf, wireframe: true, transparent: true, opacity: 0.28})
    );
    shell.userData.entityId = 'input-message';
    this.messageGroup.add(shell);
    this.messageGroup.position.y = 0.55;
    this.scene.add(this.messageGroup);
  }

  replaceLabel(group, text, color) {
    const previous = group.userData.label;
    if (previous) disposeObject(previous);
    const label = textSprite(text, color);
    label.position.set(0, group === this.messageGroup ? 1.05 : 1.45, 0);
    group.add(label);
    group.userData.label = label;
  }

  rebuildTrail(message) {
    const signature = `${message.messageId}|${message.trail.map(item => `${item.eventId}:${item.entityId}:${item.tick}`).join(',')}`;
    if (signature === this.trailSignature) return;
    this.trailSignature = signature;
    while (this.trailGroup.children.length) disposeObject(this.trailGroup.children[0]);
    if (!message.visible || !message.trail.length) return;
    const points = message.trail.map((item, index) => new THREE.Vector3(item.position[0], item.position[1] + 0.55 + index * 0.04, item.position[2]));
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({color: 0x7ce7b5, transparent: true, opacity: 0.7})
    );
    line.name = 'actual-retained-events-only';
    this.trailGroup.add(line);
    message.trail.forEach((item, index) => {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(index === message.trail.length - 1 ? 0.16 : 0.11, 12, 8),
        new THREE.MeshBasicMaterial({color: index === message.trail.length - 1 ? 0xe4fff0 : 0x6dbb9c})
      );
      marker.position.copy(points[index]);
      marker.userData.entityId = item.entityId;
      this.trailGroup.add(marker);
    });
  }

  sync(exploration, selectedEntityId, following) {
    this.exploration = exploration;
    this.selectedEntityId = selectedEntityId;
    this.following = following;
    const message = exploration.space.message;
    for (const node of exploration.space.nodes) {
      const group = this.nodeGroups.get(node.entityId);
      if (!group) continue;
      if (group.userData.status !== node.status) {
        group.userData.status = node.status;
        const entity = exploration.entities.find(item => item.id === node.entityId);
        const color = SPACE_COLORS[node.evidenceClass] || SPACE_COLORS.unknown;
        this.replaceLabel(group, `${entity?.name || node.entityId}\n${STATUS_LABELS[node.status] || node.status}`, `#${new THREE.Color(color).getHexString()}`);
      }
    }
    this.messageGroup.visible = message.visible;
    this.messageGroup.userData.messageId = message.messageId;
    if (message.visible) {
      const next = new THREE.Vector3(...message.currentPosition);
      next.y += 0.55;
      if (this.messageOperationId !== exploration.operation.operation_id) {
        this.messageGroup.position.copy(next);
        this.messageOperationId = exploration.operation.operation_id;
      }
      this.messageTarget = next;
      const messageLabel = `${exploration.operation.action.code} ${exploration.operation.action.phase} · 业务货物\n${shortId(message.messageId)}`;
      if (this.messageGroup.userData.labelText !== messageLabel) {
        this.messageGroup.userData.labelText = messageLabel;
        this.replaceLabel(this.messageGroup, messageLabel, '#a8f6ce');
      }
    }
    this.rebuildTrail(message);
    const selectedPosition = selectedEntityId === 'input-message' && message.visible
      ? this.messageGroup.position
      : this.nodeGroups.get(selectedEntityId)?.position;
    if (selectedPosition) {
      this.selectionRing.visible = true;
      this.selectionRing.position.set(selectedPosition.x, Math.max(0.08, selectedPosition.y - 0.45), selectedPosition.z);
    } else this.selectionRing.visible = false;
    this.container.dataset.messageLocation = message.currentEntityId || 'unresolved';
    this.container.dataset.observationMode = message.observationMode;
    this.container.dataset.trailEvents = String(message.trail.length);
  }

  layoutLabels() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    const candidates = [];
    for (const [entityId, group] of this.nodeGroups) {
      const label = group.userData.label;
      if (label) candidates.push({label, entityId, priority: entityId === this.selectedEntityId ? 100 : 50, deck: false});
    }
    if (this.messageGroup.visible && this.messageGroup.userData.label) {
      candidates.push({label: this.messageGroup.userData.label, entityId: 'input-message', priority: this.selectedEntityId === 'input-message' ? 110 : 90, deck: false});
    }
    for (const label of this.deckLabels) candidates.push({label, entityId: label.userData.deckId, priority: 5, deck: true});
    candidates.sort((a, b) => b.priority - a.priority);
    const placed = [];
    const layout = [];
    const world = new THREE.Vector3();
    for (const item of candidates) {
      const {label, entityId, deck} = item;
      label.getWorldPosition(world);
      const distance = this.camera.position.distanceTo(world);
      const projected = world.clone().project(this.camera);
      const baseX = (projected.x + 1) * width / 2;
      const baseY = (1 - projected.y) * height / 2;
      const onScreen = projected.z >= -1 && projected.z <= 1 && baseX > -80 && baseX < width + 80 && baseY > -80 && baseY < height + 80;
      const selected = entityId === this.selectedEntityId;
      const desiredHeight = selected ? 42 : entityId === 'input-message' ? 34 : deck ? 23 : distance > 19 ? 24 : 29;
      const desiredWidth = desiredHeight * (label.userData.labelAspect || 3.55);
      const worldHeight = 2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * desiredHeight / height;
      label.scale.set(worldHeight * (label.userData.labelAspect || 3.55), worldHeight, 1);
      label.material.opacity = selected ? 1 : deck ? 0.56 : distance > 19 ? 0.64 : 0.9;
      label.renderOrder = selected ? 24 : entityId === 'input-message' ? 23 : deck ? 18 : 20;
      let accepted = false;
      let acceptedRect = null;
      let acceptedOffset = 0;
      if (onScreen) {
        for (const offset of [0, -1, 1, -2, 2, -3, 3]) {
          const offsetPx = offset * (desiredHeight + 7);
          const x = THREE.MathUtils.clamp(baseX, desiredWidth / 2 + 6, width - desiredWidth / 2 - 6);
          const y = THREE.MathUtils.clamp(baseY + offsetPx, desiredHeight / 2 + 62, height - desiredHeight / 2 - 54);
          const rect = {left: x - desiredWidth / 2, right: x + desiredWidth / 2, top: y - desiredHeight / 2, bottom: y + desiredHeight / 2};
          const collision = placed.some(other => rect.left < other.right + 4 && rect.right > other.left - 4 && rect.top < other.bottom + 4 && rect.bottom > other.top - 4);
          if (collision) continue;
          accepted = true;
          acceptedRect = rect;
          acceptedOffset = y - baseY;
          break;
        }
      }
      label.visible = accepted;
      if (accepted) {
        label.center.set(
          0.5 - ((acceptedRect.left + acceptedRect.right) / 2 - baseX) / desiredWidth,
          0.5 + acceptedOffset / desiredHeight
        );
        placed.push(acceptedRect);
      }
      layout.push({entityId, deck, visible: accepted, offsetPx: acceptedOffset, rect: acceptedRect, distance});
    }
    this.labelLayout = layout;
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  focusEntity(entityId) {
    const message = this.exploration.space.message;
    const position = entityId === 'input-message' && message.visible
      ? this.messageTarget
      : this.nodeGroups.get(entityId)?.position;
    if (!position) return;
    this.following = false;
    this.focusTarget = position.clone();
    this.focusCamera = position.clone().add(new THREE.Vector3(3.8, 3.2, 4.8));
  }

  overview() {
    this.following = false;
    this.focusTarget = new THREE.Vector3(-1.2, 0.35, 0.8);
    this.focusCamera = new THREE.Vector3(4.5, 6.4, 12.2);
  }

  setFollowing(value) {
    this.following = value;
    if (!value) this.focusTarget = null;
  }

  start() {
    if (this.frameId) return;
    this.active = true;
    this.resize();
    const frame = () => {
      if (!this.active) {this.frameId = null; return;}
      if (this.messageGroup.visible && this.messageTarget) this.messageGroup.position.lerp(this.messageTarget, 0.18);
      const visualMessageTarget = this.messageGroup.visible ? this.messageGroup.position : null;
      if (this.following && visualMessageTarget) {
        this.focusTarget = null;
        this.controls.target.lerp(visualMessageTarget, 0.18);
        const desired = visualMessageTarget.clone().add(new THREE.Vector3(3.4, 2.8, 4.3));
        this.camera.position.lerp(desired, 0.12);
      } else if (this.focusTarget && this.focusCamera) {
        this.controls.target.lerp(this.focusTarget, 0.12);
        this.camera.position.lerp(this.focusCamera, 0.1);
        if (this.controls.target.distanceTo(this.focusTarget) < 0.015 && this.camera.position.distanceTo(this.focusCamera) < 0.02) {
          this.focusTarget = null;
          this.focusCamera = null;
        }
      }
      if (this.selectedEntityId === 'input-message' && this.messageGroup.visible) {
        this.selectionRing.position.set(this.messageGroup.position.x, Math.max(0.08, this.messageGroup.position.y - 0.45), this.messageGroup.position.z);
      }
      this.controls.update();
      this.layoutLabels();
      this.renderer.render(this.scene, this.camera);
      this.renderCount += 1;
      this.frameId = requestAnimationFrame(frame);
    };
    this.frameId = requestAnimationFrame(frame);
  }

  stop() {
    this.active = false;
    if (this.frameId) cancelAnimationFrame(this.frameId);
    this.frameId = null;
  }

  getDebugState() {
    const message = this.exploration.space.message;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const entityScreenPositions = {};
    for (const [entityId, group] of this.nodeGroups) {
      const projected = group.position.clone().project(this.camera);
      entityScreenPositions[entityId] = {
        x: rect.left + (projected.x + 1) * rect.width / 2,
        y: rect.top + (1 - projected.y) * rect.height / 2,
        inViewport: projected.z >= -1 && projected.z <= 1 && projected.x >= -1 && projected.x <= 1 && projected.y >= -1 && projected.y <= 1
      };
    }
    return {
      active: this.active === true,
      following: this.following,
      selectedEntityId: this.selectedEntityId,
      messageId: message.messageId,
      messageVisible: this.messageGroup.visible,
      messagePosition: this.messageGroup.position.toArray(),
      modelPosition: message.currentPosition ? [...message.currentPosition] : null,
      targetPosition: this.messageTarget ? this.messageTarget.toArray() : null,
      followUsesVisualCargo: true,
      currentEntityId: message.currentEntityId,
      observationMode: message.observationMode,
      locationBasis: message.locationBasis,
      trailEventIds: message.trail.map(item => item.eventId),
      cameraPosition: this.camera.position.toArray(),
      cameraTarget: this.controls.target.toArray(),
      entityScreenPositions,
      labelLayout: this.labelLayout.map(item => ({...item, rect: item.rect ? {...item.rect} : null})),
      lastPointer: this.lastPointerDebug || null,
      renderCount: this.renderCount
    };
  }
}

export function createSoftwareWorldUi(callbacks = {}) {
  const overlay = element('section', 'software-world-overlay');
  overlay.id = 'software-world';
  overlay.hidden = true;
  overlay.dataset.open = 'false';
  overlay.dataset.view = 'explore';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'software-world-title');
  overlay.innerHTML = `
    <header class="software-world-header">
      <div><span class="eyebrow">INSIDE YOUR ACTUAL OPERATION · G0.5b.2 可玩纵切片</span><h2 id="software-world-title">穿越一次 W 键</h2><p id="software-world-subtitle">从你自己完成的操作进入，不是通用协议演示。</p></div>
      <div class="software-world-live"><span class="live-pulse"></span><b>Rover 世界持续运行</b><code id="software-world-tick">tick —</code></div>
      <button id="software-world-return" class="primary">返回 Rover 世界 <kbd>Esc</kbd></button>
    </header>
    <section class="software-identity-strip" aria-label="当前研究对象身份">
      <div><span>operation_id</span><code id="software-operation-id">—</code></div>
      <div><span>gesture_id</span><code id="software-gesture-id">—</code></div>
      <div><span>message_id</span><code id="software-message-id">—</code></div>
      <div><span>消息一致性</span><code id="software-message-integrity">—</code></div>
      <button id="software-toggle-ids" title="默认缩短显示；展开查看完整身份">完整身份</button>
      <button id="software-counterpart">查看同手势的另一半</button>
    </section>
    <nav class="software-view-tabs" aria-label="探索层次">
      <button data-software-view="explore" data-active="true">① 空间与消息</button>
      <button data-software-view="experiment">② 协议拆解与真实组件</button>
      <button data-software-view="research">③ 研究课题与版本对照</button>
      <button data-software-view="input_research">④ 双世界输入实验</button>
    </nav>
    <div class="software-world-content">
      <section id="software-view-explore" class="software-view" data-view-panel="explore">
        <div class="software-explore-grid">
          <section class="software-space-card">
            <div class="software-section-heading"><div><span class="eyebrow">LIVING CUTAWAY · ACTUAL OPERATION</span><h3>进入这次 W 的软件空间</h3></div><small>拖拽旋转 · 滚轮缩放 · 点击实体</small></div>
            <div class="software-scene-shell">
              <div id="software-scene-viewport" class="software-scene-viewport"></div>
              <div class="software-scene-hud">
                <span id="software-observation-mode">模型投影</span>
                <b id="software-message-location">正在定位这次消息</b>
                <code id="software-message-location-event">—</code>
              </div>
              <div class="software-scene-controls" aria-label="空间视角控制">
                <button id="software-camera-overview">全景</button>
                <button id="software-camera-queue">消息舱</button>
                <button id="software-camera-guest">Guest</button>
                <button id="software-toggle-inspector">收起检视器</button>
                <button id="software-toggle-scene">大场景</button>
                <button id="software-scene-follow" class="primary">跟随这条消息</button>
              </div>
            </div>
            <div class="software-scene-legend"><span><i class="legend-live"></i>当前模型事实</span><span><i class="legend-source"></i>静态源码参照</span><span><i class="legend-archive"></i>独立真实组件归档</span><span><i class="legend-trail"></i>保留事件轨迹</span><small>网格、镜头过渡和高亮仅为视觉表现</small></div>
            <div id="software-spatial-trail" class="software-spatial-trail" aria-label="这次消息的真实事件轨迹"></div>
            <div class="software-section-heading software-index-heading"><h3>区域索引</h3><small>与三维实体相同，可键盘选择</small></div>
            <div id="software-entity-space" class="software-entity-space" aria-label="可选择的软件实体"></div>
            <section class="software-queue"><div class="software-section-heading"><h3>当前输入队列</h3><span id="software-queue-capacity">—</span></div><div id="software-queue-items"></div></section>
          </section>
          <aside class="software-inspector">
            <div id="software-entity-detail"></div>
            <div class="software-inspector-actions"><button id="software-follow-message">跟随这次 InputMessage</button><button id="software-entity-source">查看对应函数与结构</button><button id="software-entity-experiment">比较真实 W 封包</button></div>
            <section class="software-coverage" id="software-coverage"></section>
            <section class="software-causality"><div class="software-section-heading"><h3>同次操作的因果记录</h3><small>点击事件定位实体</small></div><div id="software-event-list"></div></section>
          </aside>
        </div>
      </section>
      <section id="software-view-experiment" class="software-view" data-view-panel="experiment" hidden>
        <div class="software-experiment-heading"><div><span class="eyebrow">PROTOCOL CARGO · MEASURED LAYOUT</span><h3>把这次 W 当作一件可研究的业务货物</h3><p>先核对当前模型运单，再拆开独立真实组件归档；本地可生成一份新的真实实验。三者身份永不合并。</p></div><div id="software-archive-identity"></div></div>
        <div id="software-evidence-ledger" class="software-evidence-ledger" aria-label="四类证据身份"></div>
        <div class="software-model-vs-real"><section><span class="eyebrow">A · 当前选择 · simulation_model</span><div id="software-model-message"></div></section><section><span class="eyebrow">B · 已保存归档 · real_component</span><div id="software-real-message"></div></section></div>
        <section id="software-protocol-workbench" class="software-byte-bench" data-exploded="false">
          <div class="software-section-heading"><div><span class="eyebrow">LOADING DOCK → CUTAWAY → SOURCE</span><h3>协议加工工作台</h3><p>外壳、CTP 运单和 W 载荷按实测结构拆分；选择字段后可直接追踪定义、写入和发送边界。</p></div><span id="software-byte-total"></span></div>
          <div class="protocol-workbench-grid">
            <div class="protocol-machine" aria-label="W 协议货物剖面">
              <div class="protocol-machine-beam"><span>CTP PACKING STATION</span><i></i><i></i><i></i></div>
              <div id="software-protocol-cargo" class="protocol-cargo">
                <div class="protocol-cargo-waybill"><span id="software-cargo-phase">W down</span><code id="software-cargo-serial">serial —</code></div>
                <div id="software-protocol-layers" class="protocol-layers">
                  <button data-protocol-layer="ProxyProtolHeader" class="protocol-layer protocol-layer-proxy"><span>运输箱 · Proxy</span><code id="software-proxy-layer-size">—</code><small>传输封装，不是 Rover 队列</small></button>
                  <button data-protocol-layer="CtpDataHeader" class="protocol-layer protocol-layer-ctp"><span>分层运单 · CTP DataHeader</span><code id="software-ctp-layer-size">—</code><small>serial 保持 64 位十进制字符串</small></button>
                  <button data-protocol-layer="Payload" class="protocol-layer protocol-layer-payload"><span>业务货物 · W Payload</span><code id="software-payload-layer-size">—</code><small>Set 1 make / break</small></button>
                </div>
              </div>
              <div class="protocol-conveyor" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
              <div class="protocol-workbench-actions">
                <button data-archive-phase="down">检查 down 货物</button><button data-archive-phase="up">检查 up 货物</button>
                <button id="software-toggle-cargo" class="primary">拆开三层结构</button>
              </div>
            </div>
            <div class="protocol-field-inspector">
              <div id="software-layout-status" class="software-layout-status" role="status"></div>
              <div id="software-byte-fields" class="software-byte-fields"></div>
              <div id="software-field-detail" class="software-field-detail"></div>
            </div>
          </div>
        </section>
        <section class="software-source-route"><div class="software-section-heading"><div><span class="eyebrow">NATIVE CTP ONLY</span><h3>从字段连续进入真实源码</h3><p>每一步使用 catalog 的精确 source_id；不会改开通用弹窗，也不会接到 VDI/GTK。</p></div></div><div id="software-source-chain" class="software-source-chain"></div></section>
        <section class="software-live-experiment"><div><span class="eyebrow">C · FRESH LOCAL EXPERIMENT</span><h3>重新执行固定 W 组件，并与 B 归档比较</h3><p id="software-execution-boundary">只执行真实 CCtpMsgOutBuffer 与公共结构；不执行 InputModule、Channel、Socket、Guest 或生产 Display。</p></div><div class="software-experiment-actions"><button id="software-run-w" class="primary">本地重跑真实 W 组件</button><button id="software-run-model">运行明确标记的模型对照</button></div><div id="software-execution-result" class="software-execution-result" role="status">尚未产生 C 类新实验。</div></section>
        <div class="software-experiment-bottom"><section><h3>同一次归档实验的 down / up</h3><div id="software-payload-compare"></div></section><section><h3>W 的键码命名空间</h3><div id="software-key-namespaces"></div><small>数值相同不代表命名空间可互换。</small></section></div>
        <section class="software-capability-section"><h3>这件货物现在允许你做什么</h3><div id="software-capability-matrix" class="software-capability-matrix"></div><p id="software-shared-causality"></p></section>
        <section class="software-limitations"><h3>这份证据没有证明什么</h3><ul id="software-experiment-limitations"></ul></section>
      </section>
      <section id="software-view-research" class="software-view" data-view-panel="research" hidden>
        <div class="software-section-heading"><div><span class="eyebrow">OPEN RESEARCH · NOT CONFIRMED PRODUCTION INCIDENTS</span><h3>带着证据继续研究</h3></div><button id="software-open-input-lab" class="primary">用这次 W 创建双世界实验</button></div>
        <div id="software-research-topics" class="software-research-topics"></div>
        <section class="software-version-compare"><div class="software-section-heading"><div><h3>两条实现链独立对照</h3><p>它们可以比较设计与键码，但不能拼成同一次生产端到端调用。</p></div></div><div class="software-version-columns"><article><span class="eyebrow">原生 CTP / Guest</span><h4>InputModule → CTP Buffer → Channel / Transport</h4><p>Guest Input 队列与工作线程 → ServiceBus → user_session → X11。</p><button id="software-native-source">查看原生链源码</button></article><article><span class="eyebrow">VDI / GTK</span><h4>WebSocket JSON → control_sdk → gtk_control_sdk</h4><p>GTK RedKey / Set 1 → SPICE InputsChannel / SpiceMsgOut；不是原生 CTP 链的后段。</p><button id="software-vdi-source">查看 VDI/GTK 源码</button></article></div></section>
      </section>
      <section id="software-view-input-research" class="software-view" data-view-panel="input_research" hidden>
        <div id="input-research-lab"><p>首次进入研究区域时加载本地双世界模型；不请求内部执行接口。</p></div>
      </section>
    </div>
    <footer class="software-world-footer"><span id="software-world-status" role="status">观察不拥有调度权；只释放驾驶意图，不暂停 Guest 或 Display。</span><span>个人认知由你本人标记 · 无全工程虚假百分比</span></footer>`;
  document.body.append(overlay);
  const byId = id => overlay.querySelector(`#${id}`);
  let active = false;
  let operationId = null;
  let exploration = null;
  let selectedEntityId = 'client-input';
  let selectedFieldIndex = 8;
  let archivePhase = 'down';
  let selectedProtocolLayer = 'Payload';
  let showFullIdentity = false;
  let freshExperiment = null;
  let modelExperiment = null;
  let runningW = false;
  let experimentSequence = 0;
  let renderSignature = '';
  let previousFocus = null;
  let spaceScene = null;
  let followingMessage = false;
  let spaceSceneFailed = false;
  let inputResearchUi = null;
  let inputResearchPromise = null;
  let inputResearchLoadToken = 0;

  async function ensureInputResearch() {
    if (inputResearchUi) {
      inputResearchUi.open(operationId);
      return;
    }
    if (inputResearchPromise) return inputResearchPromise;
    const token = ++inputResearchLoadToken;
    inputResearchPromise = (async () => {
      try {
        const {createInputResearchUi} = await import('./input_research_ui.js');
        if (token !== inputResearchLoadToken || !active) return;
        inputResearchUi = createInputResearchUi({
          container: byId('input-research-lab'),
          getState: callbacks.getState,
          onOpenSource: callbacks.onOpenSource,
          onNotice: callbacks.onNotice
        });
        inputResearchUi.open(operationId);
        renderSignature = '';
        render();
      } catch (error) {
        if (token !== inputResearchLoadToken) return;
        byId('input-research-lab').replaceChildren(element('p', 'input-research-error', `双世界模型加载失败：${error?.message || error}。既有 Rover 与研究课题仍可使用。`));
        callbacks.onNotice?.('双世界模型未能加载；没有将失败写成实验通过。', 'error');
      } finally {
        if (token === inputResearchLoadToken) inputResearchPromise = null;
      }
    })();
    return inputResearchPromise;
  }

  function updateFollowControls() {
    const resolved = exploration?.messageIntegrity === 'resolved' && exploration?.space?.message?.visible;
    overlay.dataset.followingMessage = String(followingMessage && resolved);
    const sceneFollow = byId('software-scene-follow');
    const detailFollow = byId('software-follow-message');
    sceneFollow.disabled = !resolved;
    detailFollow.disabled = !resolved;
    sceneFollow.textContent = followingMessage && resolved ? '取消跟随 · 自由观察' : '跟随这条消息';
    detailFollow.textContent = followingMessage && resolved ? '取消跟随 InputMessage' : '跟随这次 InputMessage';
    sceneFollow.dataset.active = String(followingMessage && resolved);
    detailFollow.dataset.active = String(followingMessage && resolved);
  }

  function ensureSpaceScene() {
    if (spaceScene || spaceSceneFailed || !exploration) return;
    const container = byId('software-scene-viewport');
    try {
      spaceScene = new SoftwareSpaceScene(container, exploration, {
        onSelect: selectEntity,
        onFreeObserve() {
          if (!followingMessage) return;
          followingMessage = false;
          spaceScene?.setFollowing(false);
          updateFollowControls();
          byId('software-world-status').textContent = '已切换为自由观察；消息生命周期仍由 Rover Worker 独立推进。';
        }
      });
    } catch (error) {
      spaceSceneFailed = true;
      container.replaceChildren(element('p', 'software-scene-fallback', '当前浏览器无法建立三维视图；以下区域索引和事件轨迹仍保留真实模型信息。'));
      callbacks.onNotice?.(`三维软件空间初始化失败：${error.message}`, 'error');
    }
  }

  function selectEntity(entityId) {
    if (!exploration?.entities.some(item => item.id === entityId)) return;
    if (entityId !== 'input-message' && followingMessage) {
      followingMessage = false;
      spaceScene?.setFollowing(false);
    }
    selectedEntityId = entityId;
    selectedFieldIndex = 8;
    if (!followingMessage) spaceScene?.focusEntity(entityId);
    updateFollowControls();
    renderSignature = '';
    render();
  }

  function setFollowing(value) {
    if (value && (!exploration?.space?.message?.visible || exploration.messageIntegrity !== 'resolved')) {
      callbacks.onNotice?.('这条操作尚未保留唯一消息身份，不能任意选择一条进行跟随。', 'error');
      return;
    }
    followingMessage = value;
    if (value) selectedEntityId = 'input-message';
    spaceScene?.setFollowing(value);
    updateFollowControls();
    renderSignature = '';
    render();
  }

  function renderSpatialStatus() {
    const message = exploration.space.message;
    const entity = exploration.entities.find(item => item.id === message.currentEntityId);
    const modeLabels = {
      live_queue_observation: '实时运行观察 · 队列成员',
      retained_event_history: '历史回顾 · 已消费消息保留轨迹',
      evicted_snapshot: '历史快照 · 操作已退出活动历史',
      no_retained_location: '位置尚未保留'
    };
    byId('software-observation-mode').textContent = modeLabels[message.observationMode] || message.observationMode;
    byId('software-observation-mode').dataset.mode = message.observationMode;
    byId('software-message-location').textContent = message.visible
      ? `${shortId(message.messageId, 16, 8)} · ${entity?.name || message.currentEntityId} · ${STATUS_LABELS[message.lifecycleStage] || message.lifecycleStage}`
      : message.identityPolicy;
    byId('software-message-location-event').textContent = message.currentEventId
      ? `${message.locationBasis} · ${message.currentEventId} · tick ${message.currentTick}`
      : '没有可用的事件定位依据';
    const trail = byId('software-spatial-trail');
    trail.replaceChildren();
    message.trail.forEach((item, index) => {
      const control = button('', () => {
        selectEntity(item.entityId);
        const row = overlay.querySelector(`[data-event-id="${CSS.escape(item.eventId)}"]`);
        row?.scrollIntoView({block: 'nearest', behavior: 'smooth'});
      }, 'software-trail-step');
      control.dataset.eventId = item.eventId;
      control.dataset.current = String(item.eventId === message.currentEventId);
      control.append(element('i', '', String(index + 1)), element('span', '', item.eventType), element('code', '', `tick ${item.tick}`));
      trail.append(control);
    });
    if (!message.trail.length) trail.append(element('small', '', '没有可显示的保留轨迹；不会生成预设动画替代。'));
    updateFollowControls();
  }

  function selfAssessment(knowledgeId) {
    try {return JSON.parse(localStorage.getItem(`ctp-world-g05b1-p-${knowledgeId}`) || 'null');} catch {return null;}
  }

  function renderCoverage(knowledgeId) {
    const coverage = coverageFor(knowledgeId);
    const saved = selfAssessment(knowledgeId);
    const container = byId('software-coverage');
    container.replaceChildren();
    container.append(element('h3', '', 'K / W / P 分开记录'));
    const grid = element('div', 'software-kwp-grid');
    grid.append(
      element('div', '', `K · 工程知识\n${coverage.knowledge}`),
      element('div', '', `W · 游戏实现\n${coverage.world}`),
      element('div', '', `P · 本人认知\n${saved?.state === 'observed' ? '本人已观察' : saved?.state === 'can_explain' ? '本人标记能复述边界' : '尚未由本人评估'}`)
    );
    container.append(grid);
    const note = element('small', '', 'P 只由你本人主动标记；AI 不代填，也不把点击次数当成理解度。');
    container.append(note);
    const actions = element('div', 'software-self-assessment');
    for (const [state, label] of [['observed', '我已观察'], ['can_explain', '我能复述边界']]) {
      const control = button(label, () => {
        try {localStorage.setItem(`ctp-world-g05b1-p-${knowledgeId}`, JSON.stringify({state, assessed_by: 'player'}));} catch { /* Storage may be unavailable; the world remains usable. */ }
        renderSignature = '';
        render();
      });
      control.dataset.selfAssessment = state;
      control.dataset.active = String(saved?.state === state);
      actions.append(control);
    }
    container.append(actions);
  }

  function renderEntityDetail() {
    if (!exploration) return;
    const entity = exploration.entities.find(item => item.id === selectedEntityId) || exploration.entities[0];
    selectedEntityId = entity.id;
    overlay.dataset.selectedEntity = entity.id;
    const detail = byId('software-entity-detail');
    detail.replaceChildren();
    const heading = element('div', 'software-entity-title');
    const title = element('div');
    title.append(element('span', 'eyebrow', entity.zone), element('h3', '', entity.name));
    heading.append(title, element('span', `software-status status-${entity.status}`, STATUS_LABELS[entity.status] || entity.status));
    detail.append(heading, element('p', 'software-entity-summary', entity.summary));
    const evidence = element('p', `software-evidence evidence-${entity.evidenceClass}`, `${EVIDENCE_LABELS[entity.evidenceClass]} · ${entity.evidenceClass}`);
    detail.append(evidence);
    const facts = element('dl', 'software-fact-list');
    const addFact = (name, value) => {
      facts.append(element('dt', '', name), element('dd', '', value ?? '—'));
    };
    addFact('operation_id', exploration.operation.operation_id);
    if (entity.id === 'client-input') {
      addFact('浏览器动作', `${exploration.operation.action.code} ${exploration.operation.action.phase}`);
      addFact('接受事件', entity.event?.event_id);
      addFact('模型 tick', entity.event?.tick);
    } else if (entity.id === 'input-module') {
      addFact('实际函数', 'InputModule::HandleKeyboardEvent');
      addFact('静态 W 映射', 'CTPKBD_W=17 → Set 1 make 0x11 / break 0x91');
      addFact('本次是否执行', '否；没有生产 InputModule 轨迹');
    } else if (entity.id === 'input-message') {
      addFact('message_id', exploration.messageId);
      addFact('队列状态', exploration.queueItem ? `remaining_ticks=${exploration.queueItem.remaining_ticks}` : '已出队或仅保留事件');
      addFact('入队事件', entity.event?.event_id);
    } else if (entity.id === 'send-buffer') {
      addFact('真实组件函数', 'CCtpMsgOutBuffer::CreateCtpMsgOutBuffer / AddProxyHeader');
      addFact('归档 capture_id', exploration.archive.capture_id);
      addFact('不属于当前连接', 'serial=1/2 · Proxy id=7 是实验夹具');
    } else if (entity.id === 'guest-input') {
      addFact('消费事件', exploration.events.find(event => event.type === 'guest_input_consumed')?.event_id);
      addFact('应用变化', exploration.events.find(event => event.type === 'guest_application_changed')?.summary || '尚未观察');
    } else if (entity.id === 'worker-bus') {
      addFact('线程边界', 'InputThreadFunction 出队后在锁外 HandleInputPacket');
      addFact('跨进程边界', 'InputHandler → ServiceBus → ctp-usr-svc');
      addFact('本次是否执行', '否；只读真实源码参照');
    } else {
      addFact('静态映射', 'Set 1 0x11 → X11 keycode 25');
      addFact('普通 W 行为', 'KeyDown 内立即 press+release+flush；KeyUp 再 release+flush');
      addFact('真实桌面效果', 'unknown · 未动态验证');
      const openLab = button('用这次 W 创建双世界实验', () => setView('input_research'), 'primary');
      openLab.id = 'software-x11-input-lab';
      detail.append(openLab);
    }
    detail.append(facts);
    byId('software-entity-source').dataset.knowledgeId = entity.knowledgeId;
    renderCoverage(entity.knowledgeId);
  }

  function renderEvents() {
    const list = byId('software-event-list');
    list.replaceChildren();
    for (const event of exploration.events) {
      const row = button('', () => {
        const entityId = EVENT_ENTITIES[event.type];
        if (entityId) selectEntity(entityId);
      }, 'software-event-row');
      row.dataset.eventId = event.event_id;
      row.dataset.eventType = event.type;
      const top = element('div');
      top.append(element('b', '', event.type), element('code', '', `tick ${event.tick}`));
      row.append(top, element('p', '', event.summary));
      const parents = (event.causal_event_ids || []).join(' ← ');
      row.append(element('small', '', `${event.event_id}${parents ? ` ← ${parents}` : ''}`));
      list.append(row);
    }
    if (!exploration.events.length) list.append(element('p', '', '当前历史窗口没有保留这次操作的事件。'));
  }

  function renderExplore() {
    const space = byId('software-entity-space');
    space.replaceChildren();
    for (const item of exploration.entities) {
      const node = button('', () => selectEntity(item.id), `software-entity entity-${item.id}`);
      node.dataset.entityId = item.id;
      node.dataset.status = item.status;
      node.dataset.active = String(item.id === selectedEntityId);
      node.append(element('span', 'entity-zone', item.zone), element('b', '', item.name), element('small', '', STATUS_LABELS[item.status] || item.status));
      const evidence = element('i', `evidence-dot evidence-${item.evidenceClass}`);
      evidence.title = EVIDENCE_LABELS[item.evidenceClass];
      node.append(evidence);
      space.append(node);
    }
    byId('software-queue-capacity').textContent = `队列 ${exploration.capacities.currentQueueDepth} / ${exploration.capacities.input} · 可探索 W ${exploration.queue.length} · 历史 ${exploration.capacities.currentOperations}/${exploration.capacities.operations}`;
    const queue = byId('software-queue-items');
    queue.replaceChildren();
    for (const item of exploration.queue) {
      const control = button('', () => open(item.operation_id), 'software-queue-item');
      control.dataset.messageId = item.message_id;
      control.dataset.operationId = item.operation_id;
      control.dataset.active = String(item.selected);
      control.append(element('code', '', shortId(item.message_id)), element('span', '', `${item.code} ${item.phase}`), element('small', '', item.selected ? '当前研究对象' : '选择这次实际操作'));
      queue.append(control);
    }
    if (!exploration.queue.length) queue.append(element('p', '', '当前队列为空。已消费消息仍可通过同次操作事件研究。'));
    renderEntityDetail();
    renderEvents();
    renderSpatialStatus();
    spaceScene?.sync(exploration, selectedEntityId, followingMessage);
  }

  function renderEvidenceLedger() {
    const ledger = byId('software-evidence-ledger');
    ledger.replaceChildren();
    const fresh = freshExperiment?.response;
    const entries = [
      {id: 'A', title: '当前 Rover 模型', className: 'simulation_model', status: '当前操作', detail: `${exploration.operation.action.code} ${exploration.operation.action.phase} · ${shortId(exploration.messageId)}`},
      {id: 'B', title: '已保存真实组件归档', className: 'real_component', status: `${exploration.archive.checks.passed}/${exploration.archive.checks.total}`, detail: exploration.archive.capture_id},
      {id: 'C', title: '玩家触发的新真实组件实验', className: 'real_component', status: runningW ? '正在执行固定 harness' : fresh?.status === 'succeeded' ? '新执行已完成' : isPublicStaticDeployment() ? '公开版不开放' : '尚未执行', detail: fresh?.request_id || (isPublicStaticDeployment() ? '不会请求本地接口' : '仅在本地授权环境可用')},
      {id: 'D', title: '真实生产 CTP 运行证据', className: 'unknown', status: '未采集', detail: '本批没有生产 Session、Socket、Guest 或 Display 动态轨迹'}
    ];
    for (const entry of entries) {
      const card = element('article', `software-evidence-card evidence-${entry.className}`);
      card.dataset.evidence = entry.id;
      card.dataset.status = entry.status;
      card.append(element('span', 'eyebrow', `${entry.id} · ${entry.className}`), element('h4', '', entry.title), element('b', '', entry.status), element('small', '', entry.detail));
      ledger.append(card);
    }
  }

  function renderSourceChain(selected) {
    const container = byId('software-source-chain');
    container.replaceChildren();
    if (!selected) {
      container.append(element('p', 'software-layout-rejected', '布局未通过校验，已停止字段到源码的连续解释。'));
      return;
    }
    const chain = FIELD_SOURCE_CHAIN[selected.section];
    const route = [
      {step: '01', title: '业务输入 → 原生 W 映射', symbol: 'InputModule::init_scan_code_table', sourceId: 'G05B1-S-CLIENT-SCANCODE-TABLE-001', knowledgeId: 'G05B1-K-CLIENT-INPUT-001', note: 'static_source_inspection · 本批未执行 InputModule'},
      {step: '02', title: `字段结构 · ${selected.section}.${selected.name}`, symbol: selected.sourceSymbol, sourceId: selected.sourceId, knowledgeId: selected.knowledgeId, note: `实测 offset=${selected.section_offset} · width=${selected.size}B`},
      {step: '03', title: '字段写入与封包', symbol: chain.write === 'G05B1-S-MESSAGE-PROXY-SERIAL-001' ? 'CCtpMsgOutBuffer::AddProxyHeader' : 'CCtpMsgOutBuffer::CreateCtpMsgOutBuffer', sourceId: chain.write, knowledgeId: selected.knowledgeId, note: '归档与本地新实验执行到这一真实组件边界'},
      {step: '04', title: '发送边界 · 只读源码', symbol: 'CCtpChannel::SendMsgToServerByProxy', sourceId: 'G05B1-S-MESSAGE-PROXY-SEND-001', knowledgeId: selected.knowledgeId, note: '未执行 Channel / TcpSocket / 网络发送'}
    ];
    route.forEach((item, index) => {
      const control = button('', () => callbacks.onOpenSource?.(item.knowledgeId, item.sourceId), 'software-source-step');
      control.dataset.sourceId = item.sourceId;
      control.dataset.knowledgeId = item.knowledgeId;
      control.append(element('span', 'source-step-index', item.step), element('b', '', item.title), element('code', '', item.symbol), element('small', '', item.note));
      container.append(control);
      if (index < route.length - 1) container.append(element('i', 'source-route-arrow', '→'));
    });
  }

  function freshArchive() {
    const response = freshExperiment?.response;
    if (response?.status !== 'succeeded' || !response.result) return null;
    return {
      ...response.result,
      capture_id: `fresh:${response.request_id}`,
      // These labels remain static source inspection; the fresh process supplies measured layouts and bytes.
      key_namespaces: exploration.archive.key_namespaces
    };
  }

  function freshComparisonState(archiveInspection) {
    const fresh = freshArchive();
    if (!fresh) return 'none';
    const freshInspection = buildProtocolInspection(fresh, archivePhase);
    if (freshInspection.status !== 'ready' || archiveInspection.status !== 'ready') return 'layout_rejected';
    const layoutSignature = inspection => JSON.stringify(inspection.fields.map(field => `${field.section}.${field.name}@${field.section_offset}+${field.size}#${field.frame_offset}`));
    return layoutSignature(freshInspection) === layoutSignature(archiveInspection) ? 'ready' : 'layout_rejected';
  }

  function renderExecutionResult(archiveInspection) {
    const container = byId('software-execution-result');
    container.replaceChildren();
    container.dataset.state = runningW ? 'running' : freshExperiment?.error ? 'failed' : freshExperiment?.response ? 'succeeded' : modelExperiment ? 'model_only' : 'idle';
    if (runningW) {
      container.append(element('b', '', '正在本地独立进程中执行固定 W down/up harness'), element('p', '', '没有增加 Rover 业务时延，也没有向生产连接发送数据。'));
      return;
    }
    if (modelExperiment) {
      const card = element('section', 'model-experiment-card');
      card.dataset.evidenceClass = 'simulation_model';
      card.append(element('b', '', `模型对照 · ${modelExperiment.phase} · 未执行真实组件`), element('p', '', `A 只提供当前 Rover 的 operation/message/action；B 提供独立归档字节。当前归档 down/up 差异字段：${modelExperiment.changedFields.join('、') || '无'}。`), element('small', '', '此操作不生成 C 类证据，不证明生产 CTP 调用。'));
      container.append(card);
    }
    if (freshExperiment?.error) {
      container.append(element('b', '', 'C 类真实组件实验未完成'), element('p', '', freshExperiment.error), element('small', '', '没有将失败请求改记为模型结果或归档结果。'));
      return;
    }
    const response = freshExperiment?.response;
    if (!response) {
      if (!modelExperiment) container.textContent = isPublicStaticDeployment() ? '公开版不产生 C 类证据；可运行上方明确标记的模型对照。' : '尚未产生 C 类新实验。';
      return;
    }
    if (response.status !== 'succeeded' || !response.result) {
      container.dataset.state = 'failed';
      container.append(element('b', '', `真实组件执行状态：${response.status}`), element('p', '', response.error || '组件没有返回可用结果。'));
      return;
    }
    const fresh = freshArchive();
    const freshInspection = buildProtocolInspection(fresh, archivePhase);
    const summary = element('section', 'fresh-execution-summary');
    summary.append(element('b', '', `C · 新真实组件执行 · ${response.request_id}`), element('p', '', `真实检查 ${response.result.checks.passed}/${response.result.checks.total} · 进程 ${response.process.duration_ms}ms · exit=${response.process.exit_code}`), element('small', '', `serial=${response.result.messages[archivePhase].application.serial}（十进制字符串） · 不属于当前 Rover/玩家连接`));
    container.append(summary);
    if (freshInspection.status !== 'ready') {
      container.dataset.state = 'rejected';
      container.append(element('p', 'software-layout-rejected', '新实验的布局或字节未通过校验；拒绝沿用 B 归档解释。'));
      freshInspection.errors.forEach(error => container.append(element('code', 'execution-error', `${error.phase}:${error.code} · ${error.message}`)));
      return;
    }
    if (archiveInspection.status !== 'ready') {
      container.dataset.state = 'rejected';
      container.append(element('p', 'software-layout-rejected', 'B 归档布局当前不可解释，因此只保留 C 的独立执行身份，不生成新旧字段比较。'));
      return;
    }
    if (freshComparisonState(archiveInspection) !== 'ready') {
      container.dataset.state = 'rejected';
      container.append(element('p', 'software-layout-rejected', 'C 与 B 的实测布局不同；已拒绝按旧字段偏移解释新字节。请分别研究两份布局，不能复用旧结论。'));
      return;
    }
    const oldFields = new Map(archiveInspection.fields.map(field => [`${field.section}.${field.name}`, field]));
    const differences = freshInspection.fields.map(field => {
      const previous = oldFields.get(`${field.section}.${field.name}`);
      return {field, previous, same: previous?.value === field.value && previous?.hex === field.hex};
    });
    const comparison = element('section', 'fresh-archive-comparison');
    comparison.dataset.layoutChanged = 'false';
    comparison.append(element('h4', '', `C × B · 布局一致 · ${differences.filter(item => !item.same).length} 个字段值不同`));
    const table = element('div', 'fresh-field-table');
    for (const item of differences) {
      const row = element('div', 'fresh-field-row');
      row.dataset.same = String(item.same);
      row.append(element('code', '', `${item.field.section}.${item.field.name}`), element('span', '', `B ${item.previous?.value ?? '—'} · ${item.previous?.hex ?? '—'}`), element('span', '', `C ${item.field.value} · ${item.field.hex}`));
      table.append(row);
    }
    comparison.append(table);
    container.append(comparison);
  }

  async function runRealW() {
    if (isPublicStaticDeployment()) {
      callbacks.onNotice?.('公开静态版不会调用本地真实组件接口。', 'error');
      return;
    }
    if (runningW) return;
    const token = ++experimentSequence;
    runningW = true;
    modelExperiment = null;
    renderSignature = '';
    render();
    try {
      const response = await fetch('/api/g05b-input/execute', {
        method: 'POST', cache: 'no-store', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({request_id: `g05b2-${crypto.randomUUID()}`, scenario: 'w_down_up_v1'})
      });
      const payload = await response.json();
      if (token !== experimentSequence) return;
      if (!response.ok) throw new Error(payload.error || `本地 W 组件接口 HTTP ${response.status}`);
      freshExperiment = {response: payload, receivedAt: new Date().toISOString()};
    } catch (error) {
      if (token === experimentSequence) freshExperiment = {error: error?.message || String(error)};
    } finally {
      if (token === experimentSequence) {
        runningW = false;
        renderSignature = '';
        render();
      }
    }
  }

  function runModelComparison() {
    if (runningW) return;
    const inspection = buildProtocolInspection(exploration.archive, archivePhase);
    modelExperiment = {
      evidenceClass: 'simulation_model', phase: archivePhase,
      changedFields: inspection.comparison.changedFields || [],
      executedRealComponent: false
    };
    renderSignature = '';
    render();
  }

  function renderExperiment() {
    const {archive, operation} = exploration;
    const inspection = buildProtocolInspection(archive, archivePhase);
    const byteFields = inspection.fields;
    const archived = archive.messages[archivePhase];
    overlay.dataset.archivePhase = archivePhase;
    overlay.dataset.publicStatic = String(isPublicStaticDeployment());
    byId('software-archive-identity').replaceChildren(
      element('code', '', archive.capture_id),
      element('span', '', `${archive.checks.passed}/${archive.checks.total} · 退出码 ${archive.process.exit_code}`),
      element('small', '', archive.captured_at)
    );
    renderEvidenceLedger();
    const model = byId('software-model-message');
    model.replaceChildren();
    model.append(element('h4', '', `${operation.action.code} ${operation.action.phase}`));
    for (const text of [`message_id: ${shortId(exploration.messageId)}`, `gesture_id: ${shortId(operation.gesture_id)}`, `operation 状态: ${operation.status}`, '此侧不含生产 CTP 字节或生产 serial。']) model.append(element('p', '', text));
    const real = byId('software-real-message');
    real.replaceChildren();
    real.append(element('h4', '', `真实组件归档 · ${archivePhase}`));
    for (const text of [`CTP type=${archived.application.type} · serial=${archived.application.serial} · body=${archived.application.size}B`, `应用消息 ${archived.application.data_size}B · Proxy 帧 ${archived.proxy.frame_size}B`, `Proxy id=${archived.proxy.id}（夹具） · data_len=${archived.proxy.data_len}`, 'serial 为十进制字符串，不经 JavaScript Number 转换。']) real.append(element('p', '', text));

    byId('software-cargo-phase').textContent = `W ${archivePhase} · type ${archived.application.type}`;
    byId('software-cargo-serial').textContent = `serial ${archived.application.serial} · 独立归档夹具`;
    const definitions = inspection.layout?.definitions || {};
    const layerSizes = {
      ProxyProtolHeader: definitions.ProxyProtolHeader?.sizeof,
      CtpDataHeader: definitions.CtpDataHeader?.sizeof,
      Payload: definitions[archivePhase === 'down' ? 'CtpMsgcKeyDown' : 'CtpMsgcKeyUp']?.sizeof
    };
    for (const control of overlay.querySelectorAll('[data-protocol-layer]')) {
      const layer = control.dataset.protocolLayer;
      const size = layerSizes[layer];
      control.dataset.active = String(layer === selectedProtocolLayer);
      control.dataset.bytes = String(size ?? 'rejected');
      control.disabled = inspection.status !== 'ready';
      control.style.setProperty('--layer-bytes', String(size || 1));
      const sizeNode = control.querySelector('code');
      if (sizeNode) sizeNode.textContent = Number.isSafeInteger(size) ? `sizeof=${size}B · 实测布局` : '布局不可用';
    }
    for (const control of overlay.querySelectorAll('[data-archive-phase]')) control.dataset.active = String(control.dataset.archivePhase === archivePhase);
    byId('software-protocol-workbench').dataset.layoutStatus = inspection.status;
    byId('software-byte-total').textContent = `${archived.proxy.frame_size} bytes · little-endian 归档`;
    const layoutStatus = byId('software-layout-status');
    layoutStatus.replaceChildren();
    layoutStatus.dataset.state = inspection.status;
    if (inspection.status === 'ready') {
      layoutStatus.append(element('b', '', '实测布局与三层字节边界一致'), element('span', '', `${inspection.layout.captureId} · ${inspection.layout.byteOrder}`), element('small', '', '字段宽度只来自该归档布局的排序 offset 与 sizeof；没有使用另一套 JavaScript 偏移常量。'));
    } else {
      layoutStatus.append(element('b', '', '布局不一致：拒绝沿用旧解释'));
      inspection.errors.forEach(error => layoutStatus.append(element('code', '', `${error.phase}:${error.code} · ${error.message}`)));
    }

    const fields = byId('software-byte-fields');
    fields.replaceChildren();
    byteFields.forEach((field, index) => {
      const control = button('', () => {
        selectedFieldIndex = index;
        selectedProtocolLayer = field.section;
        renderSignature = '';
        render();
      }, `software-byte-field field-${field.section.toLowerCase()}`);
      control.dataset.fieldName = field.name;
      control.dataset.fieldSection = field.section;
      control.dataset.active = String(index === selectedFieldIndex);
      control.style.setProperty('--field-bytes', String(field.size));
      control.append(element('span', '', `${field.section}.${field.name}`), element('code', '', field.hex), element('small', '', `${field.size}B · frame+${field.frame_offset}`));
      fields.append(control);
    });
    let selected = byteFields[selectedFieldIndex];
    if (!selected && byteFields.length) {
      selectedFieldIndex = Math.max(0, byteFields.findIndex(field => field.section === selectedProtocolLayer));
      selected = byteFields[selectedFieldIndex];
    }
    if (selected) selectedProtocolLayer = selected.section;
    const fieldDetail = byId('software-field-detail');
    fieldDetail.replaceChildren();
    if (selected) {
      fieldDetail.dataset.fieldKey = `${selected.section}.${selected.name}`;
      fieldDetail.append(element('b', '', `${selected.section}.${selected.name} = ${selected.value}`), element('code', '', selected.hex));
      fieldDetail.append(element('p', '', `真实字节范围 frame[${selected.frame_offset}, ${selected.frame_offset + selected.size}) · 结构内 offset=${selected.section_offset} · ${selected.size}B · 实际值=${selected.value}`));
      fieldDetail.append(element('p', '', `来源：${selected.sourceSymbol} · ${selected.sourceId} · ${selected.chain}`));
      const source = button('查看这个字段的精确定义', () => callbacks.onOpenSource?.(selected.knowledgeId, selected.sourceId));
      source.dataset.sourceId = selected.sourceId;
      fieldDetail.append(source);
    } else fieldDetail.append(element('p', '', '没有可解释字段；先修复布局证据，不以旧结构填补。'));
    renderSourceChain(selected);

    const payloads = byId('software-payload-compare');
    payloads.replaceChildren();
    for (const phase of ['down', 'up']) {
      const card = button('', () => {
        archivePhase = phase;
        selectedFieldIndex = 8;
        selectedProtocolLayer = 'Payload';
        renderSignature = '';
        render();
      }, 'software-payload-card');
      card.dataset.phase = phase;
      card.dataset.active = String(phase === archivePhase);
      card.append(element('b', '', phase), element('code', '', archive.messages[phase].payload_hex), element('small', '', `type ${archive.messages[phase].application.type} · serial ${archive.messages[phase].application.serial}`));
      payloads.append(card);
    }
    if (inspection.comparison.status === 'ready') {
      const differences = element('div', 'software-field-comparison');
      for (const item of inspection.comparison.fields.filter(field => field.changed)) {
        const row = element('div');
        row.dataset.fieldKey = item.key;
        row.append(element('code', '', item.key), element('span', '', `down ${item.down?.value ?? '—'} · ${item.down?.hex ?? '—'}`), element('span', '', `up ${item.up?.value ?? '—'} · ${item.up?.hex ?? '—'}`));
        differences.append(row);
      }
      payloads.append(differences);
    }
    const namespaces = byId('software-key-namespaces');
    namespaces.replaceChildren();
    for (const item of archive.key_namespaces) {
      const row = element('div');
      row.append(element('span', '', item.name), element('code', '', String(item.value)), element('small', '', item.evidence_class));
      namespaces.append(row);
    }
    const runW = byId('software-run-w');
    runW.hidden = isPublicStaticDeployment();
    runW.disabled = runningW || isPublicStaticDeployment();
    runW.textContent = runningW ? '正在执行真实 W 组件…' : '本地重跑真实 W 组件';
    byId('software-run-model').disabled = runningW;
    byId('software-run-model').textContent = isPublicStaticDeployment() ? '运行模型对照 · 非真实执行' : '运行明确标记的模型对照';
    byId('software-execution-boundary').textContent = isPublicStaticDeployment()
      ? '公开版不请求本地真实组件接口；仅比较 B 归档，或将 A 与 B 做明确标记的模型对照。D 类生产证据未采集。'
      : 'C 只执行真实 CCtpMsgOutBuffer 与公共结构；不执行 InputModule、Channel、Socket、Guest 或生产 Display。';
    renderExecutionResult(inspection);
    const comparisonState = freshComparisonState(inspection);

    const capabilities = byId('software-capability-matrix');
    capabilities.replaceChildren();
    for (const [id, label, scope] of CAPABILITY_LABELS) {
      const modelCapability = exploration.capabilities.matrix.find(item => item.capability === id);
      const status = id === 'executable' ? (isPublicStaticDeployment() ? 'public_unavailable' : freshExperiment?.response?.status === 'succeeded' ? 'executed_local' : 'available_local')
        : id === 'experimental' ? (comparisonState === 'ready' ? 'real_component_comparison' : comparisonState === 'layout_rejected' ? 'layout_rejected' : modelExperiment ? 'model_only' : isPublicStaticDeployment() ? 'model_only' : 'available_local')
          : modelCapability?.status || 'unknown';
      const card = element('article', 'software-capability-card');
      card.dataset.capability = id;
      card.dataset.status = status;
      card.append(element('b', '', label), element('code', '', status), element('p', '', scope), element('small', '', id === 'executable' && isPublicStaticDeployment() ? '公开版不可调用本地接口' : modelCapability?.scope || ''));
      capabilities.append(card);
    }
    const shared = exploration.capabilities.sharedModelCausality;
    byId('software-shared-causality').textContent = `共享因果：Guest revision=${shared.guestRevision ?? '—'} 由持续世界及多个操作共同推进；当前仍保持的控制操作=${shared.activeControlOperations.map(id => shortId(id)).join('、') || '无'}。Frame 的 operation_id 只是模型归因线索，不证明该帧由本次 W 独占产生；生产 CTP 因果仍未验证。`;
    const limitations = byId('software-experiment-limitations');
    limitations.replaceChildren();
    for (const item of archive.limitations) limitations.append(element('li', '', item));
  }

  function renderResearch() {
    const topics = byId('software-research-topics');
    topics.replaceChildren();
    for (const topic of RESEARCH_TOPICS) {
      const card = element('article', 'software-research-card');
      card.dataset.researchId = topic.id;
      card.append(element('span', 'eyebrow', topic.code), element('h3', '', topic.title), element('b', '', topic.status), element('p', '', topic.question));
      const facts = element('dl');
      for (const [label, value] of [['已有证据', topic.known], ['尚未证明', topic.unknown], ['最小下一步', topic.next]]) {
        facts.append(element('dt', '', label), element('dd', '', value));
      }
      card.append(facts, button('打开该课题的独立源码证据', () => callbacks.onOpenSource?.(topic.knowledgeId)));
      topics.append(card);
    }
  }

  function render() {
    if (!active || !exploration) return;
    byId('software-world-tick').textContent = `tick ${exploration.worldTick}${exploration.worldPaused ? ' · 玩家已显式暂停' : ' · advancing'}`;
    byId('software-operation-id').textContent = showFullIdentity ? exploration.operation.operation_id : shortId(exploration.operation.operation_id, 16, 8);
    byId('software-gesture-id').textContent = showFullIdentity ? exploration.operation.gesture_id || '—' : shortId(exploration.operation.gesture_id, 16, 8);
    byId('software-message-id').textContent = showFullIdentity ? exploration.messageId || '—' : shortId(exploration.messageId, 16, 8);
    byId('software-operation-id').title = exploration.operation.operation_id;
    byId('software-gesture-id').title = exploration.operation.gesture_id || '';
    byId('software-message-id').title = exploration.messageId || '';
    byId('software-toggle-ids').textContent = showFullIdentity ? '缩短身份' : '完整身份';
    byId('software-toggle-ids').dataset.active = String(showFullIdentity);
    overlay.dataset.fullIdentity = String(showFullIdentity);
    byId('software-message-integrity').textContent = exploration.messageIntegrity === 'resolved' ? '唯一匹配' : exploration.messageIntegrity === 'conflicted' ? '冲突：拒绝合并' : '尚未保留';
    byId('software-message-integrity').dataset.state = exploration.messageIntegrity;
    byId('software-world-subtitle').textContent = exploration.messageIntegrity === 'conflicted'
      ? '检测到同一操作的消息身份冲突；已拒绝选择，不能用任意一条冒充这次 W。'
      : '从你自己完成的操作进入，不是通用协议演示。';
    overlay.dataset.messageIntegrity = exploration.messageIntegrity;
    overlay.dataset.operationId = exploration.operation.operation_id;
    overlay.dataset.messageId = exploration.messageId || '';
    overlay.dataset.phase = exploration.operation.action.phase;
    const counterpart = byId('software-counterpart');
    counterpart.disabled = !exploration.counterpart;
    counterpart.textContent = exploration.counterpart ? `对照同手势 ${exploration.counterpart.operation.action.phase}` : '同手势另一半尚未保留';
    const view = overlay.dataset.view;
    const liveExploreState = view === 'explore' ? [
      exploration.messageId, exploration.messageIntegrity, exploration.operation.status,
      exploration.events.map(event => `${event.event_id}:${event.type}`).join(','),
      exploration.queue.map(item => `${item.operation_id}:${item.message_id}:${item.remaining_ticks}`).join(','),
      exploration.capacities.currentQueueDepth, exploration.capacities.currentOperations,
      exploration.entities.map(item => item.status).join(','), exploration.activityStatus || ''
    ] : [];
    const signature = [
      exploration.operation.operation_id, exploration.operation.action.phase,
      exploration.archive.capture_id, archivePhase, selectedProtocolLayer, showFullIdentity,
      runningW, freshExperiment?.response?.request_id || freshExperiment?.error || '',
      modelExperiment ? `${modelExperiment.phase}:${modelExperiment.changedFields.join(',')}` : '',
      ...liveExploreState,
      selectedEntityId, selectedFieldIndex, view
    ].join('|');
    if (signature === renderSignature) return;
    renderSignature = signature;
    renderExplore();
    renderExperiment();
    renderResearch();
    byId('software-world-status').textContent = exploration.activityStatus === 'evicted'
      ? '该操作已退出活动历史；当前显示最后一次保留快照。Rover 世界仍在继续。'
      : exploration.historyTruncated ? '该操作早期历史已截断；只展示仍保留的因果证据。' : '观察不拥有调度权；只释放驾驶意图，不暂停 Guest 或 Display。';
  }

  function setView(view) {
    if (!['explore', 'experiment', 'research', 'input_research'].includes(view)) return;
    overlay.dataset.view = view;
    for (const tab of overlay.querySelectorAll('[data-software-view]')) tab.dataset.active = String(tab.dataset.softwareView === view);
    for (const panel of overlay.querySelectorAll('[data-view-panel]')) panel.hidden = panel.dataset.viewPanel !== view;
    if (view === 'explore') spaceScene?.start();
    else spaceScene?.stop();
    if (view === 'input_research') void ensureInputResearch();
    renderSignature = '';
    render();
  }

  function open(nextOperationId) {
    const next = buildSoftwareExploration(callbacks.getState?.(), nextOperationId);
    if (!next) {
      callbacks.onNotice?.('请选择一个仍保留的 Rover W down/up 操作；连接、其他按键或已裁掉的操作不能冒充本次 W。', 'error');
      return false;
    }
    if (!active) previousFocus = document.activeElement;
    active = true;
    operationId = nextOperationId;
    exploration = next;
    selectedEntityId = 'client-input';
    selectedFieldIndex = 8;
    archivePhase = next.operation.action.phase;
    selectedProtocolLayer = 'Payload';
    showFullIdentity = false;
    freshExperiment = null;
    modelExperiment = null;
    runningW = false;
    experimentSequence += 1;
    followingMessage = false;
    spaceScene?.setFollowing(false);
    overlay.hidden = false;
    overlay.dataset.open = 'true';
    ensureSpaceScene();
    spaceScene?.sync(exploration, selectedEntityId, false);
    setView('explore');
    callbacks.onEnter?.(nextOperationId);
    byId('software-world-return').focus({preventScroll: true});
    render();
    return true;
  }

  function close() {
    if (!active) return;
    active = false;
    inputResearchLoadToken += 1;
    followingMessage = false;
    spaceScene?.setFollowing(false);
    spaceScene?.stop();
    overlay.hidden = true;
    overlay.dataset.open = 'false';
    callbacks.onReturn?.(operationId);
    if (previousFocus?.isConnected) previousFocus.focus({preventScroll: true});
    previousFocus = null;
  }

  function update(state) {
    if (!active) return;
    const next = buildSoftwareExploration(state, operationId);
    if (next) exploration = next;
    else if (exploration) {
      exploration = {
        ...exploration,
        worldTick: state.tick,
        worldPaused: state.paused === true,
        activityStatus: 'evicted',
        space: {
          ...exploration.space,
          message: {...exploration.space.message, observationMode: 'evicted_snapshot'}
        },
        queue: (state.rover?.queues?.input || []).filter(item => item.action?.code === 'KeyW').map(item => ({...item, selected: false, phase: item.action?.phase, code: item.action?.code})),
        capacities: {
          ...exploration.capacities,
          currentQueueDepth: state.rover?.queues?.input?.length || 0,
          currentOperations: state.rover?.operations?.length || 0
        }
      };
    }
    render();
    if (overlay.dataset.view === 'input_research') inputResearchUi?.refresh();
    spaceScene?.sync(exploration, selectedEntityId, followingMessage);
  }

  byId('software-world-return').addEventListener('click', close);
  byId('software-open-input-lab').addEventListener('click', () => setView('input_research'));
  byId('software-counterpart').addEventListener('click', () => {if (exploration?.counterpart) open(exploration.counterpart.operation.operation_id);});
  byId('software-follow-message').addEventListener('click', () => setFollowing(!followingMessage));
  byId('software-scene-follow').addEventListener('click', () => setFollowing(!followingMessage));
  byId('software-camera-overview').addEventListener('click', () => {
    followingMessage = false;
    spaceScene?.overview();
    updateFollowControls();
  });
  byId('software-camera-queue').addEventListener('click', () => {
    followingMessage = false;
    spaceScene?.setFollowing(false);
    spaceScene?.focusEntity('input-message');
    updateFollowControls();
  });
  byId('software-camera-guest').addEventListener('click', () => {
    followingMessage = false;
    spaceScene?.setFollowing(false);
    spaceScene?.focusEntity('guest-input');
    updateFollowControls();
  });
  byId('software-toggle-ids').addEventListener('click', () => {
    showFullIdentity = !showFullIdentity;
    renderSignature = '';
    render();
  });
  byId('software-toggle-inspector').addEventListener('click', () => {
    const collapsed = overlay.dataset.inspectorCollapsed !== 'true';
    overlay.dataset.inspectorCollapsed = String(collapsed);
    byId('software-toggle-inspector').textContent = collapsed ? '展开检视器' : '收起检视器';
    byId('software-toggle-inspector').dataset.active = String(collapsed);
    requestAnimationFrame(() => spaceScene?.resize());
  });
  byId('software-toggle-scene').addEventListener('click', () => {
    const large = overlay.dataset.sceneLarge !== 'true';
    overlay.dataset.sceneLarge = String(large);
    byId('software-toggle-scene').textContent = large ? '标准场景' : '大场景';
    byId('software-toggle-scene').dataset.active = String(large);
    requestAnimationFrame(() => spaceScene?.resize());
  });
  for (const control of overlay.querySelectorAll('[data-protocol-layer]')) {
    control.addEventListener('click', () => {
      selectedProtocolLayer = control.dataset.protocolLayer;
      const inspection = buildProtocolInspection(exploration.archive, archivePhase);
      selectedFieldIndex = inspection.fields.findIndex(field => field.section === selectedProtocolLayer);
      renderSignature = '';
      render();
    });
  }
  for (const control of overlay.querySelectorAll('[data-archive-phase]')) {
    control.addEventListener('click', () => {
      archivePhase = control.dataset.archivePhase;
      selectedProtocolLayer = 'Payload';
      selectedFieldIndex = 8;
      renderSignature = '';
      render();
    });
  }
  byId('software-toggle-cargo').addEventListener('click', () => {
    const workbench = byId('software-protocol-workbench');
    const exploded = workbench.dataset.exploded !== 'true';
    workbench.dataset.exploded = String(exploded);
    byId('software-toggle-cargo').textContent = exploded ? '合拢三层结构' : '拆开三层结构';
    byId('software-toggle-cargo').dataset.active = String(exploded);
  });
  byId('software-run-w').addEventListener('click', () => { void runRealW(); });
  byId('software-run-model').addEventListener('click', runModelComparison);
  byId('software-entity-source').addEventListener('click', () => {
    const entity = exploration?.entities.find(item => item.id === selectedEntityId);
    if (entity) callbacks.onOpenSource?.(entity.knowledgeId);
  });
  byId('software-entity-experiment').addEventListener('click', () => setView('experiment'));
  byId('software-native-source').addEventListener('click', () => callbacks.onOpenSource?.('G05B1-K-CLIENT-INPUT-001'));
  byId('software-vdi-source').addEventListener('click', () => callbacks.onOpenSource?.('G05B1-K-VDI-OWNERSHIP-001'));
  for (const tab of overlay.querySelectorAll('[data-software-view]')) tab.addEventListener('click', () => setView(tab.dataset.softwareView));
  document.addEventListener('keydown', event => {
    if (!active) return;
    if (event.code === 'KeyF' && !event.repeat && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setFollowing(!followingMessage);
      return;
    }
    if (event.code !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close();
  }, true);

  return {
    open, close, update, setView,
    isOpen: () => active,
    getExploration: () => exploration,
    getSelectedEntity: () => selectedEntityId,
    getSelectedField: () => exploration ? buildProtocolInspection(exploration.archive, archivePhase).fields[selectedFieldIndex] || null : null,
    getProtocolState: () => ({archivePhase, selectedProtocolLayer, runningW, freshExperiment, modelExperiment}),
    getView: () => overlay.dataset.view,
    isFollowingMessage: () => followingMessage,
    getSpatialState: () => spaceScene?.getDebugState() || null,
    getInputResearchState: () => inputResearchUi?.getDebugState() || null,
    focus() {if (active) byId('software-world-return').focus({preventScroll: true});},
    element: overlay
  };
}
