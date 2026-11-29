import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.3/diagnostics', process.env.G03_DIAGNOSTIC_RUN || new Date().toISOString().replaceAll(':', '-'));
mkdirSync(output, {recursive: true});
const relativeOutput = `reports/g0.3/diagnostics/${output.split(/[\\/]/).at(-1)}`;
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const report = {
  schema_version: 'ctp_world.g03-experience-diagnostic.v2',
  generated_at: new Date().toISOString(),
  result: 'observed_not_product_pass',
  url: process.env.GAME_URL || 'http://127.0.0.1:8765',
  environments: [],
  interaction: null,
  console_errors: [],
  human_playtest: 'g03_human_playtest_not_performed_automation_cannot_judge_fun_or_return_intent'
};

async function observe(name, viewport, deviceScaleFactor, interact = false) {
  const context = await browser.newContext({viewport, deviceScaleFactor});
  const page = await context.newPage();
  page.on('pageerror', error => report.console_errors.push(`${name}: pageerror: ${error.message}`));
  page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`${name}: console: ${message.text()}`);});
  await page.goto(report.url, {waitUntil: 'networkidle'});
  await page.waitForFunction(() => window.__gameReady && window.__gameTest.getState()?.tick > 5);
  await page.waitForTimeout(500);
  const environment = await page.evaluate(() => {
    const canvas = document.getElementById('world');
    const rect = canvas.getBoundingClientRect();
    const metrics = window.__gameTest.getMetrics();
    const mission = document.querySelector('.mission');
    const drawer = document.querySelector('.drawer');
    return {
      viewport: {width: innerWidth, height: innerHeight},
      device_pixel_ratio: devicePixelRatio,
      visual_viewport_scale: visualViewport.scale,
      canvas_css: {width: rect.width, height: rect.height},
      drawing_buffer: {width: canvas.width, height: canvas.height},
      effective_pixel_ratio_x: canvas.width / rect.width,
      effective_pixel_ratio_y: canvas.height / rect.height,
      webgl_renderer: metrics.webgl_renderer,
      average_frame_ms: metrics.average_frame_ms,
      mission_font_px: getComputedStyle(mission).fontSize,
      drawer_font_px: getComputedStyle(drawer).fontSize,
      user_agent: navigator.userAgent
    };
  });
  environment.name = name;
  environment.screenshot = `${relativeOutput}/baseline-${name}.png`;
  await page.screenshot({path: resolve(output, `baseline-${name}.png`)});
  report.environments.push(environment);

  if (interact) {
    await page.locator('#world').click({position: {x: viewport.width / 2, y: viewport.height / 2}});
    await page.keyboard.down('w');
    await page.waitForTimeout(850);
    await page.keyboard.up('w');
    await page.waitForFunction(() => window.__gameTest.getNearest() === 'device');
    await page.screenshot({path: resolve(output, 'baseline-device-before-e.png')});
    const before = await page.evaluate(() => ({
      panel_visible: window.__gameTest.isPanelVisible('device-panel'),
      latest_response: window.__gameTest.getLatestResponse(),
      protocol_objects: window.__gameTest.getState().protocol_objects.length,
      nearest: window.__gameTest.getNearest(),
      metrics: window.__gameTest.getMetrics()
    }));
    const started = performance.now();
    await page.keyboard.press('e');
    await page.waitForFunction(() => window.__gameTest.isPanelVisible('device-panel'), null, {polling: 10});
    const feedbackMs = performance.now() - started;
    await page.screenshot({path: resolve(output, 'baseline-device-after-e.png')});
    const after = await page.evaluate(() => ({
      panel_visible: window.__gameTest.isPanelVisible('device-panel'),
      latest_response: window.__gameTest.getLatestResponse(),
      protocol_objects: window.__gameTest.getState().protocol_objects.length,
      nearest: window.__gameTest.getNearest(),
      metrics: window.__gameTest.getMetrics()
    }));
    report.interaction = {
      before,
      after,
      panel_feedback_ms: feedbackMs,
      observation: 'E uses a center-screen ray and distance to open the operation deck. Local visual feedback is immediate; no real completion or cargo is claimed until the C++ result returns.'
    };
  }
  await context.close();
}

try {
  await observe('1920x1080-dpr1', {width: 1920, height: 1080}, 1, true);
  await observe('1600x900-dpr2', {width: 1600, height: 900}, 2, false);
} catch (error) {
  report.result = 'diagnostic_failed';
  report.error = String(error);
  throw error;
} finally {
  writeFileSync(resolve(output, 'experience_baseline.json'), JSON.stringify(report, null, 2));
  await browser.close();
}

console.log(JSON.stringify({result: report.result, environments: report.environments, interaction: report.interaction, console_errors: report.console_errors}, null, 2));
