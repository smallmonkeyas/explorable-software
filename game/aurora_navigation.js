export const AURORA_NAV_BOUNDS = Object.freeze({minX: -5.15, maxX: 9.3, minZ: -4.05, maxZ: 4.95});

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function insideObstacle(point, obstacle, padding) {
  if (obstacle.type === 'circle') return Math.hypot(point.x - obstacle.x, point.z - obstacle.z) < obstacle.radius + padding;
  return Math.abs(point.x - obstacle.x) < obstacle.halfX + padding && Math.abs(point.z - obstacle.z) < obstacle.halfZ + padding;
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
    const length = distance(from, to);
    const steps = Math.max(1, Math.ceil(length / (cellSize * 0.28)));
    for (let index = 0; index <= steps; index += 1) {
      const ratio = index / steps;
      if (!isWalkable({x: from.x + (to.x - from.x) * ratio, z: from.z + (to.z - from.z) * ratio})) return false;
    }
    return true;
  }

  function smoothPath(points) {
    if (points.length <= 2) return points;
    const result = [points[0]];
    let anchor = 0;
    while (anchor < points.length - 1) {
      let next = points.length - 1;
      while (next > anchor + 1 && !lineWalkable(points[anchor], points[next])) next -= 1;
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
    const raw = [actualStart, ...cells.slice(1), goalWorld];
    const deduplicated = raw.filter((point, index) => index === 0 || distance(point, raw[index - 1]) > 0.025);
    const path = smoothPath(deduplicated);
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
