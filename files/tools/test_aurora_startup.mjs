import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, relative, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const diagnostic = process.argv.includes('--diagnose');
const output = resolve(root, process.env.AURORA_STARTUP_OUTPUT_DIR || (diagnostic ? 'runtime/g06b11-webgl-disabled' : 'reports/aurora'));
mkdirSync(output, {recursive: true});
const saveKey = 'ctp-world-g0.2-save-v1';
const savedFixture = JSON.stringify({
  schema_version: 'ctp_world.save.v1',
  tick: 7,
  simulation_time_ms: 350,
  player: {x: 0.25, y: 1.7, z: 4.5},
  resources: {energy: 87, max_energy: 100, materials: 31, research: 2},
  mode: 'business'
});
const hash = value => createHash('sha256').update(value).digest('hex');
const workspacePath = path => relative(root, path).replace(/\\/g, '/');
function reportValue(value) {
  if (Array.isArray(value)) return value.map(reportValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, reportValue(child)]));
  }
  if (typeof value !== 'string') return value;
  try {
    const url = new URL(value);
    const workspacePrefix = `/@fs/${root.replace(/\\/g, '/')}/`;
    if (url.pathname.toLowerCase().startsWith(workspacePrefix.toLowerCase())) {
      return url.pathname.slice(workspacePrefix.length) + url.search + url.hash;
    }
  } catch { /* Not an absolute URL; preserve the original evidence value. */ }
  return value;
}
const startupControlIds = ['quality', 'return-business', 'open-business', 'view', 'follow', 'data-follow', 'interact', 'map', 'history', 'pause', 'save'];
const sourceFiles = [
  'game/main.js', 'game/ui.js', 'game/aurora_ui.js', 'game/aurora_scene.js',
  'game/world_worker.js', 'game/styles.css', 'index.html', 'tools/test_aurora_startup.mjs'
];
const report = {
  schema_version: 'ctp_world.aurora-startup.v2',
  generated_at: new Date().toISOString(),
  mode: diagnostic ? 'diagnostic' : 'fault_matrix',
  result: diagnostic ? 'observation' : 'failed',
  execution_class: 'real_edge_browser_startup_fault_injection',
  human_playtest: false,
  real_phone_executed: false,
  production_execution: false,
  guest_tool_executor_executed: false,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourceFiles.map(path => ({path, sha256: hash(readFileSync(resolve(root, path)))})),
  url: `${(process.env.GAME_URL || 'http://127.0.0.1:5173').replace(/\/$/, '')}/?experience=aurora&public=1`,
  scenarios: [],
  checks: []
};
const scenarioNames = diagnostic
  ? ['webgl-disabled']
  : ['webgl-disabled', 'worker-error', 'worker-timeout', 'player-resource-failure'];

for (const name of scenarioNames) {
  const webglDisabled = name === 'webgl-disabled';
  const args = webglDisabled ? ['--disable-webgl', '--disable-webgl2'] : [];
  const scenario = {
    name,
    result: diagnostic ? 'observation' : 'failed',
    execution_class: webglDisabled
      ? 'real_edge_browser_with_webgl_disabled'
      : 'real_edge_browser_with_controlled_startup_fault_injection',
    injected_fault: webglDisabled ? 'browser_webgl_disabled' : name,
    browser: {name: 'Microsoft Edge', executable: 'baseline.tools.edge.path', headless: true, args},
    save: {key: saveKey, before_sha256: hash(savedFixture), before_bytes: Buffer.byteLength(savedFixture)},
    console: [], page_errors: [], worker_requests: [], checks: []
  };
  const check = (id, condition, details) => {
    const item = {id: diagnostic ? id : `${name}/${id}`, passed: Boolean(condition), ...(details === undefined ? {} : {details})};
    scenario.checks.push(item);
    report.checks.push(item);
  };
  const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true, args});
  let context;
  try {
    context = await browser.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1});
    const page = await context.newPage();
    page.on('console', message => scenario.console.push({type: message.type(), text: message.text()}));
    page.on('pageerror', error => scenario.page_errors.push({name: error.name, message: error.message}));
    page.on('request', request => {
      if (request.url().includes('world_worker.js')) scenario.worker_requests.push({method: request.method(), url: request.url()});
    });
    await page.addInitScript(({key, value}) => {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
      const probe = window.__startupProbe = {
        worker_constructions: [], worker_incoming: [], worker_outgoing: [],
        worker_errors: [], context_attempts: [], window_errors: []
      };
      const NativeWorker = window.Worker;
      window.Worker = new Proxy(NativeWorker, {
        construct(target, args) {
          const url = String(args[0]);
          const worker = Reflect.construct(target, args);
          const id = probe.worker_constructions.length;
          probe.worker_constructions.push({id, url, options: args[1] || null, at_ms: performance.now()});
          worker.addEventListener('message', event => {
            const message = event.data;
            const item = {worker_id: id, type: message?.type, at_ms: performance.now()};
            if (message?.type === 'snapshot') item.tick = message.state?.tick;
            probe.worker_incoming.push(item);
            if (probe.worker_incoming.length > 80) probe.worker_incoming.shift();
          });
          worker.addEventListener('error', event => {
            probe.worker_errors.push({worker_id: id, message: event.message, filename: event.filename, lineno: event.lineno});
          });
          const postMessage = worker.postMessage.bind(worker);
          worker.postMessage = (message, ...rest) => {
            probe.worker_outgoing.push({worker_id: id, type: message?.type, has_saved: Boolean(message?.saved), at_ms: performance.now()});
            if (probe.worker_outgoing.length > 80) probe.worker_outgoing.shift();
            return postMessage(message, ...rest);
          };
          return worker;
        }
      });
      const nativeGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        const context = nativeGetContext.call(this, type, ...args);
        probe.context_attempts.push({type, created: Boolean(context), canvas_id: this.id || null, at_ms: performance.now()});
        return context;
      };
      addEventListener('error', event => {
        probe.window_errors.push({message: event.message, filename: event.filename, lineno: event.lineno});
      });
    }, {key: saveKey, value: savedFixture});
    if (name === 'worker-error') {
      await page.route(/\/game\/world_worker\.js(?:\?.*)?$/, route => route.fulfill({
        status: 200, contentType: 'text/javascript',
        body: "throw new Error('Injected worker startup failure');"
      }));
    } else if (name === 'worker-timeout') {
      await page.route(/\/game\/world_worker\.js(?:\?.*)?$/, route => route.fulfill({
        status: 200, contentType: 'text/javascript', body: 'setInterval(() => {}, 1000);'
      }));
    } else if (name === 'player-resource-failure') {
      await page.route(/\/assets\/aurora\/player-traveler\.webp(?:\?.*)?$/, route => route.fulfill({
        status: 404, contentType: 'text/plain', body: 'Injected missing player resource'
      }));
    }
    await page.goto(report.url, {waitUntil: 'domcontentloaded', timeout: 30000});
    if (webglDisabled) await page.waitForTimeout(2500);
    else await page.waitForFunction(() => window.__startupStatus?.phase === 'failed', null, {timeout: name === 'worker-timeout' ? 40000 : 15000});
    await page.waitForTimeout(500);
    const inputSnapshot = () => page.evaluate(() => ({
      outgoing: window.__startupProbe.worker_outgoing.map(item => item.type),
      player: window.__gameTest?.getPlayer() || null,
      camera_distance: window.__gameTest?.getCameraState().distance ?? null
    }));
    const beforeInput = await inputSnapshot();
    await page.mouse.click(48, 420);
    await page.keyboard.press('e');
    await page.mouse.wheel(0, 160);
    await page.waitForTimeout(180);
    const afterInput = await inputSnapshot();
    const newOutgoing = afterInput.outgoing.slice(beforeInput.outgoing.length);
    scenario.input_probe = {
      before: beforeInput,
      after: afterInput,
      new_outgoing: newOutgoing,
      periodic_player_moved_count: newOutgoing.filter(type => type === 'player_moved').length,
      new_user_commands: newOutgoing.filter(type => type !== 'player_moved')
    };
    const observation = await page.evaluate(({key, controlIds}) => {
      const probe = window.__startupProbe;
      const canvas = document.createElement('canvas');
      const buttons = [...document.querySelectorAll('button')].map(button => {
        const rect = button.getBoundingClientRect();
        const style = getComputedStyle(button);
        return {
          id: button.id || null,
          text: button.textContent.trim().replace(/\s+/g, ' ').slice(0, 160),
          disabled: button.disabled,
          inert: Boolean(button.closest('[inert]')),
          visible: !button.hidden && style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
        };
      });
      return {
        title: document.title,
        brand: document.querySelector('#brand-title')?.textContent || null,
        mode_description: document.querySelector('#mode-description')?.textContent || null,
        tick_text: document.querySelector('#tick')?.textContent || null,
        game_ready: window.__gameReady === true,
        game_test_type: typeof window.__gameTest,
        body_experience: document.body.dataset.experience || null,
        body_mode: document.body.dataset.mode || null,
        startup_status: window.__startupStatus || null,
        startup_panel: document.querySelector('#startup-status')?.textContent || null,
        webgl_probe: {webgl: Boolean(canvas.getContext('webgl')), webgl2: Boolean(canvas.getContext('webgl2'))},
        worker_summary: {
          constructions: probe.worker_constructions.length,
          incoming_types: probe.worker_incoming.map(item => item.type),
          outgoing_types: probe.worker_outgoing.map(item => item.type),
          snapshot_ticks: probe.worker_incoming.filter(item => item.type === 'snapshot').map(item => item.tick),
          errors: probe.worker_errors
        },
        context_attempts: probe.context_attempts,
        window_errors: probe.window_errors,
        buttons,
        visible_legacy_controls: buttons.filter(button => controlIds.includes(button.id) && button.visible),
        visible_unblocked_world_buttons: buttons.filter(button => button.visible && !button.id?.startsWith('startup-') && !button.disabled && !button.inert),
        save_after: localStorage.getItem(key)
      };
    }, {key: saveKey, controlIds: startupControlIds});
    const {save_after: saveAfter, ...publicObservation} = observation;
    scenario.observations = publicObservation;
    scenario.save.after_sha256 = hash(saveAfter);
    scenario.save.after_bytes = Buffer.byteLength(saveAfter);
    scenario.save.unchanged = saveAfter === savedFixture;
    const screenshotPath = resolve(output, diagnostic ? 'baseline.png' : `startup-${name}.png`);
    await page.screenshot({path: screenshotPath});
    scenario.screenshot = {path: workspacePath(screenshotPath), sha256: hash(readFileSync(screenshotPath)), bytes: statSync(screenshotPath).size};

    check('save-not-overwritten', scenario.save.unchanged, scenario.save);
    check('failure-not-game-ready', !publicObservation.game_ready);
    check('retry-action-available', publicObservation.buttons.some(button => button.id === 'startup-retry' && button.visible && !button.disabled));
    check('return-action-available', publicObservation.buttons.some(button => button.id === 'startup-return' && button.visible && !button.disabled));
    check('legacy-controls-disabled', publicObservation.visible_legacy_controls.every(button => button.disabled), publicObservation.visible_legacy_controls);
    check('visible-world-actions-blocked', publicObservation.visible_unblocked_world_buttons.length === 0, publicObservation.visible_unblocked_world_buttons);
    check('failure-user-commands-blocked', scenario.input_probe.new_user_commands.length === 0, scenario.input_probe);
    check('failure-inputs-inert', JSON.stringify(beforeInput.player) === JSON.stringify(afterInput.player) && beforeInput.camera_distance === afterInput.camera_distance, scenario.input_probe);
    if (diagnostic) {
      check('baseline-renderer-failure-captured', scenario.page_errors.some(error => /WebGL|context/i.test(error.message)) || scenario.console.some(item => /Error creating WebGL context/i.test(item.text)));
      check('baseline-worker-never-constructed', publicObservation.worker_summary.constructions === 0, publicObservation.worker_summary);
      check('baseline-never-game-ready', !publicObservation.game_ready);
    } else if (webglDisabled) {
      check('webgl-actually-disabled', !publicObservation.webgl_probe.webgl && !publicObservation.webgl_probe.webgl2, publicObservation.webgl_probe.webgl);
      check('renderer-failure-present', publicObservation.startup_status?.stage === 'renderer' && /WebGL|三维|图形/.test(publicObservation.startup_panel));
      check('worker-never-constructed', publicObservation.worker_summary.constructions === 0, publicObservation.worker_summary);
    } else if (name === 'worker-error') {
      check('worker-error-present', publicObservation.startup_status?.stage === 'world' && publicObservation.worker_summary.errors.length > 0, publicObservation.startup_status);
      check('worker-never-initialized', !publicObservation.worker_summary.outgoing_types.includes('init'), publicObservation.worker_summary);
    } else if (name === 'worker-timeout') {
      check('bounded-worker-timeout', publicObservation.startup_status?.stage === 'world' && /限定时间/.test(publicObservation.startup_status?.detail || ''), publicObservation.startup_status);
      check('silent-worker-produced-no-snapshot', publicObservation.worker_summary.snapshot_ticks.length === 0, publicObservation.worker_summary);
    } else if (name === 'player-resource-failure') {
      const ticks = publicObservation.worker_summary.snapshot_ticks;
      check('resource-failure-present', publicObservation.startup_status?.stage === 'resources' && /人物/.test(publicObservation.startup_panel || ''), publicObservation.startup_status);
      check('world-continues-in-degraded-mode', publicObservation.startup_status?.worldState === 'degraded' && ticks.length >= 2 && ticks.at(-1) > ticks[0], ticks);
      check('ready-init-and-snapshot-observed', publicObservation.worker_summary.incoming_types.includes('ready') && publicObservation.worker_summary.outgoing_types.includes('init') && ticks.length > 0, publicObservation.worker_summary);
    }
    scenario.result = diagnostic
      ? (scenario.checks.every(item => item.passed) ? 'baseline_reproduced' : 'baseline_not_reproduced')
      : (scenario.checks.every(item => item.passed) ? 'passed' : 'failed');
  } catch (error) {
    scenario.result = diagnostic ? 'diagnostic_error' : 'failed';
    scenario.error = {name: error.name, message: error.message};
  } finally {
    report.scenarios.push(scenario);
    if (context) await context.close();
    await browser.close();
  }
}

if (diagnostic) report.result = report.scenarios[0]?.result || 'diagnostic_error';
else report.result = report.scenarios.length === scenarioNames.length && report.scenarios.every(item => item.result === 'passed') ? 'passed' : 'failed';
const disabledScenario = report.scenarios.find(item => item.name === 'webgl-disabled');
if (disabledScenario) {
  report.browser = disabledScenario.browser;
  report.save = disabledScenario.save;
  report.observations = disabledScenario.observations;
  report.console = disabledScenario.console;
  report.page_errors = disabledScenario.page_errors;
  report.worker_requests = disabledScenario.worker_requests;
  report.screenshot = disabledScenario.screenshot;
}
const reportPath = resolve(output, diagnostic ? 'baseline.json' : 'startup.json');
writeFileSync(reportPath, `${JSON.stringify(reportValue(report), null, 2)}\n`);
console.log(JSON.stringify({result: report.result, report: workspacePath(reportPath), scenarios: report.scenarios.map(item => ({name: item.name, result: item.result, error: item.error?.message})), checks: report.checks}, null, 2));
if (!diagnostic && report.result !== 'passed') process.exitCode = 1;
