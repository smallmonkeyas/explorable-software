export const AURORA_NAV_BOUNDS = Object.freeze({minX: -5.15, maxX: 9.3, minZ: -4.05, maxZ: 4.95});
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

function interactionSpec(position, range, name, action, approachOffsets, dynamic = false) {
  return Object.freeze({
    position: Object.freeze(position), range, name, action,
    approachOffsets: Object.freeze(approachOffsets.map(offset => Object.freeze(offset))),
    ...(dynamic ? {dynamic: true} : {})
  });
}

// Presentation-neutral layout shared by the Three.js scene and headless driver.
// World rules remain in the Worker; these values only locate real interactions.
export const AURORA_INTERACTION_SPECS = Object.freeze({
  aurora_tea: interactionSpec([-1.8, 0.8, 1.8], 1.65, '茶桌', '坐下来喝茶', [[0, 1.65], [1.55, 0], [-1.55, 0]]),
  aurora_plant: interactionSpec([2.1, 0.8, -1.6], 1.45, '窗边蕨类', '照料植物', [[0, 1.25], [-1.15, 0.55], [1.15, 0.55]]),
  aurora_research: interactionSpec([-1.9, 0.9, -1.6], 1.65, '研究桌', '查看研究', [[0, 1.45], [1.55, 0.55], [-1.55, 0.55]]),
  aurora_rest: interactionSpec([-3.8, 0.5, 2.7], 1.55, '窗边躺椅', '休息一会儿', [[1.45, 0], [0, -1.3], [0, 1.3]]),
  aurora_light: interactionSpec([0.25, 1.2, 0.4], 1.25, '落地灯', '切换灯光', [[0.95, 0], [-0.95, 0], [0, 0.95]]),
  aurora_shelf: interactionSpec([3.75, 1.1, -3.45], 1.6, '植物志书架', '查看书架', [[0, 1.35], [-1.35, 0.7], [1.25, 0.75]]),
  aurora_remote: interactionSpec([4, 0.8, 0], 1.65, '居所运输台', '回收运输库存', [[0, 1.5], [-1.45, 0], [0, -1.5]]),
  aurora_talk: interactionSpec([-1.9, 1, -0.55], 1.5, '林澜', '和她聊聊', [[0, 1.25], [1.15, 0.45], [-1.15, 0.45], [0, -1.25]], true),
  aurora_garden: interactionSpec([7.25, 0.8, -1.55], 1.65, '小花园', '看看新开的花', [[0, 1.45], [-1.5, 0], [1.5, 0]]),
  aurora_overlook: interactionSpec([7.55, 0.8, 3.25], 1.6, '晚风长椅', '坐下来吹吹风', [[0, -1.35], [-1.5, -0.55], [1.45, -0.55]])
});

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function insideObstacle(point, obstacle, padding) {
  if (obstacle.type === 'circle') return Math.hypot(point.x - obstacle.x, point.z - obstacle.z) < obstacle.radius + padding;
  return Math.abs(point.x - obstacle.x) < obstacle.halfX + padding && Math.abs(point.z - obstacle.z) < obstacle.halfZ + padding;
}

function segmentCrossesCircle(from, to, obstacle, padding) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dz * dz;
  const ratio = lengthSquared > 0
    ? Math.max(0, Math.min(1, ((obstacle.x - from.x) * dx + (obstacle.z - from.z) * dz) / lengthSquared))
    : 0;
  return Math.hypot(from.x + dx * ratio - obstacle.x, from.z + dz * ratio - obstacle.z) < obstacle.radius + padding;
}

function segmentCrossesRect(from, to, obstacle, padding) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  let entering = 0;
  let leaving = 1;
  for (const [origin, delta, minimum, maximum] of [
    [from.x, dx, obstacle.x - obstacle.halfX - padding, obstacle.x + obstacle.halfX + padding],
    [from.z, dz, obstacle.z - obstacle.halfZ - padding, obstacle.z + obstacle.halfZ + padding]
  ]) {
    if (Math.abs(delta) < 1e-12) {
      if (origin <= minimum || origin >= maximum) return false;
      continue;
    }
    let near = (minimum - origin) / delta;
    let far = (maximum - origin) / delta;
    if (near > far) [near, far] = [far, near];
    entering = Math.max(entering, near);
    leaving = Math.min(leaving, far);
    // Touching an edge or corner is allowed; entering its interior is not.
    if (entering >= leaving) return false;
  }
  return leaving > 0 && entering < 1;
}

/**
 * Small, deterministic grid navigator for the Aurora room. It owns presentation
 * movement only: no world tick, business state or engineering clock is changed.
 */
export function createAuroraNavigator({
  bounds = AURORA_NAV_BOUNDS,
  obstacles = [],
  cellSize = 0.32,
  actorRadius = 0.24
} = {}) {
  if (!(cellSize > 0) || !(actorRadius >= 0)) throw new RangeError('invalid Aurora navigation dimensions');

  function isWalkable(point, padding = actorRadius) {
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) return false;
    if (point.x < bounds.minX + padding || point.x > bounds.maxX - padding ||
      point.z < bounds.minZ + padding || point.z > bounds.maxZ - padding) return false;
    return !obstacles.some(obstacle => insideObstacle(point, obstacle, padding));
  }

  function toCell(point) {
    return {x: Math.round(point.x / cellSize), z: Math.round(point.z / cellSize)};
  }

  function toPoint(cell) {
    return {x: cell.x * cellSize, z: cell.z * cellSize};
  }

  function cellKey(cell) {
    return `${cell.x},${cell.z}`;
  }

  function nearestWalkableCell(point, maximumRing = 12) {
    const center = toCell(point);
    for (let ring = 0; ring <= maximumRing; ring += 1) {
      const candidates = [];
      for (let dx = -ring; dx <= ring; dx += 1) {
        for (let dz = -ring; dz <= ring; dz += 1) {
          if (ring > 0 && Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
          const cell = {x: center.x + dx, z: center.z + dz};
          const world = toPoint(cell);
          if (isWalkable(world)) candidates.push({cell, world});
        }
      }
      candidates.sort((a, b) => distance(a.world, point) - distance(b.world, point) || cellKey(a.cell).localeCompare(cellKey(b.cell)));
      if (candidates.length) return candidates[0];
    }
    return null;
  }

  function lineWalkable(from, to) {
    if (!isWalkable(from) || !isWalkable(to)) return false;
    return !obstacles.some(obstacle => obstacle.type === 'circle'
      ? segmentCrossesCircle(from, to, obstacle, actorRadius)
      : segmentCrossesRect(from, to, obstacle, actorRadius));
  }

  function smoothPath(points) {
    if (points.length <= 1) return points;
    const result = [points[0]];
    let anchor = 0;
    while (anchor < points.length - 1) {
      let next = points.length - 1;
      while (next > anchor + 1 && !lineWalkable(points[anchor], points[next])) next -= 1;
      // The first/last raw point need not be a grid centre. Never assume an
      // unexamined adjacent segment is safe merely because A* found the cells.
      if (!lineWalkable(points[anchor], points[next])) return null;
      result.push(points[next]);
      anchor = next;
    }
    return result;
  }

  function plan(start, requestedGoal, {adjustGoal = false} = {}) {
    if (!isWalkable(requestedGoal, 0)) {
      if (!adjustGoal) return {status: 'unreachable', reason: 'destination_blocked', path: [], destination: null, nodesExpanded: 0};
    }
    const origin = nearestWalkableCell(start, 4);
    const goal = isWalkable(requestedGoal) ? {cell: toCell(requestedGoal), world: {x: requestedGoal.x, z: requestedGoal.z}} : nearestWalkableCell(requestedGoal);
    if (!origin || !goal || !isWalkable(goal.world)) return {status: 'unreachable', reason: 'destination_blocked', path: [], destination: null, nodesExpanded: 0};

    const startCell = origin.cell;
    const goalCell = toCell(goal.world);
    const goalWorld = isWalkable(goal.world) && distance(toPoint(goalCell), goal.world) < cellSize * 0.75 ? goal.world : toPoint(goalCell);
    const startKey = cellKey(startCell);
    const goalKey = cellKey(goalCell);
    const open = [{cell: startCell, key: startKey, g: 0, f: distance(toPoint(startCell), goalWorld)}];
    const best = new Map([[startKey, open[0]]]);
    const closed = new Set();
    const parents = new Map();
    const directions = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]
    ];
    let found = null;
    let nodesExpanded = 0;
    while (open.length && nodesExpanded < 5000) {
      open.sort((a, b) => a.f - b.f || a.g - b.g || a.key.localeCompare(b.key));
      const current = open.shift();
      if (closed.has(current.key)) continue;
      if (current.key === goalKey) {found = current; break;}
      closed.add(current.key);
      nodesExpanded += 1;
      for (const [dx, dz, cost] of directions) {
        const cell = {x: current.cell.x + dx, z: current.cell.z + dz};
        const key = cellKey(cell);
        if (closed.has(key)) continue;
        const world = toPoint(cell);
        if (!isWalkable(world)) continue;
        if (dx && dz) {
          if (!isWalkable(toPoint({x: current.cell.x + dx, z: current.cell.z})) ||
            !isWalkable(toPoint({x: current.cell.x, z: current.cell.z + dz}))) continue;
        }
        const g = current.g + cost;
        const previous = best.get(key);
        if (previous && previous.g <= g) continue;
        const entry = {cell, key, g, f: g + distance(world, goalWorld)};
        best.set(key, entry);
        parents.set(key, current.key);
        open.push(entry);
      }
    }
    if (!found) return {status: 'unreachable', reason: 'no_route', path: [], destination: null, nodesExpanded};

    const cells = [];
    let cursor = found.key;
    while (cursor) {
      const entry = best.get(cursor);
      if (!entry) break;
      cells.push(toPoint(entry.cell));
      cursor = parents.get(cursor);
    }
    cells.reverse();
    const actualStart = isWalkable(start) ? {x: start.x, z: start.z} : origin.world;
    const raw = [actualStart];
    if (distance(actualStart, origin.world) > 0.025) raw.push(origin.world);
    raw.push(...cells.slice(1));
    if (distance(raw.at(-1), goalWorld) > 0.025) raw.push(goalWorld);
    const deduplicated = raw.filter((point, index) => index === 0 || distance(point, raw[index - 1]) > 0.025);
    const path = smoothPath(deduplicated);
    if (!path) return {status: 'unreachable', reason: 'no_route', path: [], destination: null, nodesExpanded};
    return {
      status: 'ok',
      reason: null,
      path,
      destination: path.at(-1),
      adjustedDestination: distance(goalWorld, requestedGoal) > 0.05,
      nodesExpanded
    };
  }

  return {isWalkable, lineWalkable, plan, bounds, obstacles, cellSize, actorRadius};
}
