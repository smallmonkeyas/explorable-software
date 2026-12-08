import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createAuroraNavigator, AURORA_NAV_BOUNDS, AURORA_OBSTACLES} from '../game/aurora_navigation.js';
import {getAuroraActivities} from '../game/aurora_model.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/aurora');
mkdirSync(output, {recursive: true});
const sourcePaths = ['game/aurora_navigation.js', 'game/aurora_scene.js', 'game/aurora_model.js', 'tools/test_aurora_navigation.mjs'];
const report = {
  schema_version: 'ctp_world.aurora-navigation.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'deterministic_presentation_pathfinding_model',
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  bounds: AURORA_NAV_BOUNDS,
  obstacle_count: AURORA_OBSTACLES.length,
  checks: [],
  observations: {},
  world_tick_modified: false,
  business_state_modified: false,
  productionExecution: false,
  guestToolExecutorExecuted: false,
  realCtpInputChainExecuted: false
};
const navigator = createAuroraNavigator({obstacles: AURORA_OBSTACLES});
const spawn = {x: 0, z: 4.15};
function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}`);
}
function validPath(result, start) {
  return result.status === 'ok' && result.path.length >= 1 &&
    Math.hypot(result.path[0].x - start.x, result.path[0].z - start.z) < 0.001 &&
    result.path.every(point => navigator.isWalkable(point)) &&
    result.path.slice(1).every((point, index) => navigator.lineWalkable(result.path[index], point));
}
function denseWalkable(result) {
  return result.path.slice(1).every((point, index) => {
    const previous = result.path[index];
    for (let sample = 0; sample <= 500; sample += 1) {
      const ratio = sample / 500;
      if (!navigator.isWalkable({x: previous.x + (point.x - previous.x) * ratio, z: previous.z + (point.z - previous.z) * ratio})) return false;
    }
    return true;
  });
}

try {
  check('AURORA-NAV-001', 'spawn and every autonomous Lin Lan activity stand on walkable floor', navigator.isWalkable(spawn) && getAuroraActivities().every(activity => navigator.isWalkable(activity)),
    {spawn, activities: getAuroraActivities()});

  const garden = navigator.plan(spawn, {x: 7.25, z: -0.1});
  report.observations.garden = garden;
  check('AURORA-NAV-002', 'room-to-garden route is walkable and smoothed without crossing furniture', validPath(garden, spawn) && garden.path.length >= 2 && garden.nodesExpanded > 0 && garden.nodesExpanded < 5000,
    {path: garden.path, nodesExpanded: garden.nodesExpanded});

  const blocked = navigator.plan(spawn, {x: -1.8, z: 1.8});
  check('AURORA-NAV-003', 'ground destination inside the tea table is rejected without teleporting', blocked.status === 'unreachable' && blocked.reason === 'destination_blocked' && blocked.path.length === 0, blocked);

  const adjusted = navigator.plan(spawn, {x: -1.8, z: 1.8}, {adjustGoal: true});
  check('AURORA-NAV-004', 'explicit approach adjustment finds a nearby walkable cell and marks the adjustment', validPath(adjusted, spawn) && adjusted.adjustedDestination === true && navigator.isWalkable(adjusted.destination),
    {destination: adjusted.destination, adjusted: adjusted.adjustedDestination});

  const aroundTea = navigator.plan({x: -3.05, z: 0.1}, {x: -0.35, z: 3.7});
  report.observations.aroundTea = aroundTea;
  check('AURORA-NAV-005', 'route around tea furniture never cuts a blocked corner', validPath(aroundTea, {x: -3.05, z: 0.1}) && aroundTea.path.length >= 3,
    {path: aroundTea.path, segmentsWalkable: aroundTea.path.slice(1).map((point, index) => navigator.lineWalkable(aroundTea.path[index], point))});

  const enclosedNavigator = createAuroraNavigator({
    bounds: {minX: 0, maxX: 5, minZ: 0, maxZ: 5},
    obstacles: [{type: 'rect', x: 2.5, z: 2.5, halfX: 0.2, halfZ: 2.5}],
    cellSize: 0.25,
    actorRadius: 0.2
  });
  const enclosed = enclosedNavigator.plan({x: 0.5, z: 2.5}, {x: 4.5, z: 2.5});
  check('AURORA-NAV-006', 'fully enclosed destination returns no_route rather than leaking through a wall', enclosed.status === 'unreachable' && enclosed.reason === 'no_route' && enclosed.path.length === 0, enclosed);

  const repeated = navigator.plan(spawn, {x: 7.25, z: -0.1});
  check('AURORA-NAV-007', 'same inventory and endpoints produce a deterministic path', JSON.stringify(repeated) === JSON.stringify(garden));

  const approaches = {
    tea: [[0, 1.65], [1.55, 0], [-1.55, 0]].map(([x, z]) => ({x: -1.8 + x, z: 1.8 + z})),
    research: [[0, 1.45], [1.55, 0.55], [-1.55, 0.55]].map(([x, z]) => ({x: -1.9 + x, z: -1.6 + z})),
    overlook: [[0, -1.35], [-1.5, -0.55], [1.45, -0.55]].map(([x, z]) => ({x: 7.55 + x, z: 3.25 + z}))
  };
  const approachResults = Object.fromEntries(Object.entries(approaches).map(([id, points]) => [id, points.map(point => navigator.plan(spawn, point))]));
  report.observations.approaches = approachResults;
  check('AURORA-NAV-008', 'tea, research desk and outdoor bench each have at least one reachable approach', Object.values(approachResults).every(results => results.some(result => validPath(result, spawn))),
    Object.fromEntries(Object.entries(approachResults).map(([id, results]) => [id, results.map(result => result.status)])));

  const cornerStart = {x: -0.75, z: -0.1};
  const cornerRoute = navigator.plan(cornerStart, {x: 0, z: 4.16});
  report.observations.paddedCorner = cornerRoute;
  check('AURORA-NAV-009', 'smoothing cannot clip the padded tea-table corner between a free start and grid cells', validPath(cornerRoute, cornerStart) && denseWalkable(cornerRoute),
    {path: cornerRoute.path, denseWalkable: denseWalkable(cornerRoute)});
} catch (error) {
  report.error = String(error.stack || error);
  console.error(error);
} finally {
  report.passed = report.checks.filter(item => item.passed).length;
  report.total = report.checks.length;
  report.result = !report.error && report.total > 0 && report.passed === report.total ? 'passed' : 'failed';
  report.generated_at = new Date().toISOString();
  writeFileSync(resolve(output, 'navigation.json'), JSON.stringify(report, null, 2) + '\n');
}

assert.equal(report.result, 'passed', JSON.stringify({error: report.error, failed: report.checks.filter(item => !item.passed).map(item => item.id)}));
console.log(`Aurora navigation: ${report.passed}/${report.total}; report=reports/aurora/navigation.json`);
