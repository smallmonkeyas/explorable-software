import {readFileSync, writeFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright-core';

const root = resolve(new URL('..', import.meta.url).pathname.replace(/^\/(?:([A-Za-z]:))/, '$1'));
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const outputDirectory = resolve(root, 'reports/spikes');
const baseUrl = process.env.SPIKE_BASE_URL || 'http://127.0.0.1:5173';
const report = {
  schema_version: 'ctp_world.engine-spike-results.v1',
  generated_at: new Date().toISOString(),
  base_url: baseUrl,
  scene_spec_sha256: createHash('sha256').update(readFileSync(resolve(root, 'spikes/shared/scene_spec.json'))).digest('hex'),
  shared_protocol_request_id: 'smoke-real-001',
  human_playtest: 'not_performed_automation_is_not_fun_validation',
  engines: []
};

const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
for (const engineName of ['three', 'babylon']) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1});
  const checks = [];
  const consoleErrors = [];
  page.on('pageerror', error => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(`console: ${message.text()}`); });
  const check = (name, condition) => checks.push({name, passed: Boolean(condition)});
  let metrics = null;
  try {
    await page.goto(`${baseUrl}/spikes/${engineName}.html`, {waitUntil: 'networkidle'});
    await page.waitForFunction(() => window.__spikeTest?.getWorld()?.tick >= 8, null, {timeout: 15000});
    check('world_worker_progresses_without_render_dependency', await page.evaluate(() => window.__spikeTest.getWorld().tick >= 8));

    const before = await page.evaluate(() => window.__spikeTest.getPlayer());
    await page.keyboard.down('w');
    await page.waitForTimeout(450);
    await page.keyboard.up('w');
    const after = await page.evaluate(() => window.__spikeTest.getPlayer());
    check('keyboard_movement_changes_player_position', Math.hypot(after[0] - before[0], after[2] - before[2]) > 0.2);

    await page.locator('#view').click();
    check('overhead_view_switch', await page.evaluate(() => window.__spikeTest.getView() === 'overhead'));
    await page.locator('#view').click();
    check('first_person_view_switch', await page.evaluate(() => window.__spikeTest.getView() === 'first'));
    await page.locator('#follow').click();
    check('companion_follow_mode', (await page.locator('#follow').textContent()).includes('取消'));
    await page.locator('#follow').click();

    await page.locator('#inspect').click();
    check('real_protocol_result_visible', await page.locator('#protocol-details').isVisible());
    const details = await page.locator('#protocol-details').textContent();
    check('u64_serial_remains_string', details.includes('Serial(u64字符串): 1'));
    check('actual_frame_bytes_visible', details.includes('0a0b21000100000000000000e9030e'));
    check('test_adapter_scope_visible', details.includes('not production CCtpTransport'));

    await page.locator('#pause').click();
    const pausedTick = await page.evaluate(() => window.__spikeTest.getWorld().tick);
    await page.waitForTimeout(300);
    check('pause_stops_simulation_tick', await page.evaluate(expected => window.__spikeTest.getWorld().tick === expected && window.__spikeTest.getWorld().paused, pausedTick));
    await page.locator('#pause').click();
    await page.waitForTimeout(300);
    check('resume_advances_simulation_tick', await page.evaluate(expected => window.__spikeTest.getWorld().tick > expected && !window.__spikeTest.getWorld().paused, pausedTick));

    await page.waitForTimeout(1000);
    metrics = await page.evaluate(() => {
      const canvas = document.querySelector('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      const extension = gl?.getExtension('WEBGL_debug_renderer_info');
      return {
        ...window.__spikeMetrics,
        frame_samples: undefined,
        browser_user_agent: navigator.userAgent,
        webgl_renderer: extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : 'unavailable'
      };
    });
    check('frames_actually_rendered', metrics.rendered_frames > 30);
    await page.screenshot({path: resolve(outputDirectory, `${engineName}.png`), fullPage: true});
  } catch (error) {
    checks.push({name: 'unexpected_spike_error', passed: false, error: String(error)});
  }
  check('no_browser_runtime_errors', consoleErrors.length === 0);
  const prefix = engineName === 'three' ? 'three-' : 'babylon-';
  const bundle = readdirSync(resolve(root, 'dist/assets')).find(name => name.startsWith(prefix) && name.endsWith('.js'));
  report.engines.push({
    engine: engineName,
    version: JSON.parse(readFileSync(resolve(root, `node_modules/${engineName === 'three' ? 'three' : 'babylonjs'}/package.json`), 'utf8')).version,
    result: checks.every(item => item.passed) ? 'passed' : 'failed',
    summary: {total: checks.length, passed: checks.filter(item => item.passed).length, failed: checks.filter(item => !item.passed).length},
    checks,
    console_errors: consoleErrors,
    metrics,
    initial_bundle_bytes: bundle ? statSync(resolve(root, 'dist/assets', bundle)).size : null,
    screenshot: existsSync(resolve(outputDirectory, `${engineName}.png`)) ? `reports/spikes/${engineName}.png` : null
  });
  await page.close();
}
await browser.close();
report.result = report.engines.every(item => item.result === 'passed') ? 'passed' : 'failed';
writeFileSync(resolve(outputDirectory, 'engine_spike_results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
