import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.5b1');
mkdirSync(output, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const sourcePaths = ['game/main.js', 'game/rover_ui.js', 'game/software_world_model.js', 'game/software_world_ui.js', 'game/source_ui.js', 'game/g05b_input_archive.json', 'game/g05b1_coverage.json', 'tools/test_g05b1_browser.mjs'];
const publicStatic = process.env.PUBLIC_STATIC === '1';
const report = {
  schema_version: 'ctp_world.g05b1-browser-path.v1', generated_at: new Date().toISOString(), result: 'failed',
  execution_class: 'simulation_model_with_archived_real_component_comparison',
  public_static: publicStatic,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  url: process.env.GAME_URL || 'http://127.0.0.1:8765', checks: [], console_errors: [], internal_api_requests: [],
  human_playtest: 'not_performed_automation_cannot_judge_product_experience'
};
function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}${details === undefined ? '' : ` ${JSON.stringify(details)}`}`);
}
const localServer = process.env.GAME_URL ? null : spawn('python', ['backend/server.py', '--port', '0'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
if (localServer) {
  report.url = await new Promise((resolveUrl, reject) => {
    let stderr = '';
    localServer.stderr.on('data', chunk => {stderr += chunk;});
    localServer.once('error', reject);
    localServer.once('exit', code => reject(new Error(`local server exited ${code}: ${stderr}`)));
    localServer.stdout.on('data', chunk => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (!line.startsWith('{')) continue;
        try {resolveUrl(JSON.parse(line).url);} catch { /* wait for the startup record */ }
      }
    });
  });
}
const entryUrl = new URL(report.url);
if (publicStatic) entryUrl.searchParams.set('public', '1');
report.url = entryUrl.toString();
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
  page.on('console', message => {if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);});
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname.startsWith('/api/')) report.internal_api_requests.push(`${request.method()} ${pathname}`);
  });
  await page.goto(report.url, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__gameReady === true);
  await page.locator('#rover-connect').click();
  await page.waitForFunction(() => {const rover = window.__gameTest.getState().rover; return rover.session.state === 'ready' && rover.client.presented_frame_id;});
  await page.locator('#rover-display').click();
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => window.__gameTest.getState().rover.guest.held_controls.KeyW === true);
  const downId = await page.evaluate(() => window.__gameTest.getState().rover.operations.filter(item => item.action?.code === 'KeyW' && item.action?.phase === 'down').at(-1)?.operation_id);
  await page.locator('#rover-trace').evaluate(element => {element.open = true;});
  await page.locator(`#rover-operation-tabs [data-operation-id="${downId}"]`).click();
  await page.locator('#enter-software-world').click();
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => window.__gameTest.isSoftwareWorldOpen());
  await page.waitForFunction(() => {const exploration = window.__gameTest.getSoftwareExploration(); return exploration?.counterpart?.operation?.action?.phase === 'up' && exploration.counterpart.messageIntegrity === 'resolved' && !window.__gameTest.getState().rover.guest.held_controls.KeyW;});
  const entered = await page.evaluate(() => window.__gameTest.getSoftwareExploration());
  const upId = entered?.counterpart?.operation?.operation_id;
  check('G05B1-PATH-ENTER', 'actual W down enters the same operation with resolved message identity', entered?.operation?.operation_id === downId && entered?.messageIntegrity === 'resolved' && typeof entered?.messageId === 'string', {downId, actual: entered?.operation?.operation_id, messageIntegrity: entered?.messageIntegrity});
  check('G05B1-PATH-COUNTERPART', 'same gesture retains its independent W up operation and message', typeof upId === 'string' && entered?.counterpart?.messageIntegrity === 'resolved' && entered?.counterpart?.messageId !== entered?.messageId, {upId, counterpart: entered?.counterpart?.operation?.operation_id});
  const tickBefore = entered.worldTick;
  await page.waitForFunction(tick => window.__gameTest.getState().tick > tick && window.__gameTest.getSoftwareExploration().worldTick > tick, tickBefore);
  check('G05B1-PATH-CONTINUOUS', 'software exploration refreshes while the Rover world continues ticking', true, {tickBefore, tickAfter: await page.evaluate(() => window.__gameTest.getSoftwareExploration().worldTick)});
  const presentedBefore = await page.evaluate(() => window.__g05bPresentedCount = window.__gameTest.getState().rover.metrics.presented_frames);
  await page.waitForFunction(() => {const rover = window.__gameTest.getState().rover; return document.querySelector('#rover-panel').dataset.clientFrameId && document.querySelector('#rover-panel').dataset.clientFrameId !== rover.client.presented_frame_id;});
  const obscured = await page.evaluate(() => ({drawn: document.querySelector('#rover-panel').dataset.clientFrameId, presented: window.__gameTest.getState().rover.client.presented_frame_id}));
  check('G05B1-PATH-OBSCURED', 'covered Rover canvas is not falsely visibly acknowledged', obscured.drawn !== obscured.presented, {presentedBefore, ...obscured});

  await page.locator('#software-entity-source').click();
  await page.waitForFunction(() => window.__gameTest.isSourceOpen());
  if (publicStatic) {
    await page.waitForFunction(() => {
      const overlay = document.querySelector('.source-navigator-overlay');
      return overlay?.dataset.publicStatic === 'true' && overlay.textContent.includes('公开静态说明已加载；未读取内部源码或本地 API。');
    });
    const publicSource = await page.locator('.source-navigator-overlay').textContent();
    const withheld = await page.locator('.source-navigator-sources [data-source-id]').count();
    const ideLinks = await page.locator('.source-navigator-sources a[href^="vscode:"]').count();
    check('G05B1-PATH-SOURCE', 'public static source view keeps knowledge but withholds internal source and IDE controls', publicSource.includes('公开静态说明') && publicSource.includes('3 条内部源码登记') && publicSource.includes('未读取内部源码') && withheld === 0 && ideLinks === 0, {withheld, ideLinks});
  } else {
    await page.locator('.source-navigator-sources [data-source-id]').first().click();
    await page.waitForFunction(() => document.querySelector('.source-navigator-viewer')?.textContent.includes('HandleKeyboardEvent'));
    check('G05B1-PATH-SOURCE', 'selected software entity opens its registered real function snippet', true);
  }
  await page.keyboard.press('Escape');
  check('G05B1-PATH-ESCAPE-TOP', 'first Escape closes only the source navigator', await page.evaluate(() => !window.__gameTest.isSourceOpen() && window.__gameTest.isSoftwareWorldOpen()));
  await page.locator('[data-software-view="experiment"]').click();
  await page.locator('.software-byte-field').nth(8).click();
  const field = await page.evaluate(() => window.__gameTest.getSoftwareField());
  check('G05B1-PATH-BYTES', 'selected W payload exposes real bytes and Set 1 namespace', field?.name === 'code' && field?.hex === (entered.operation.action.phase === 'down' ? '11 00 00 00' : '91 00 00 00') && field?.value.includes('Set 1'), field);
  const archive = await page.evaluate(() => {const value = window.__gameTest.getSoftwareExploration().archive; return {capture: value.capture_id, checks: value.checks, presentation: value.presentation};});
  check('G05B1-PATH-ARCHIVE', 'real component comparison is archive-labelled and all checks passed', archive.presentation === 'archived_real_component_capture_not_current_rover_execution' && archive.checks.passed === archive.checks.total, archive);
  await page.locator('[data-software-view="research"]').click();
  const topics = await page.locator('#software-research-topics').textContent();
  check('G05B1-PATH-RESEARCH', 'three research topics preserve static and unknown evidence boundaries', ['持续按键', 'Session', 'QByteArray::constData()', '未复现'].every(text => topics.includes(text)) && !topics.includes('现网已确认故障'));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !window.__gameTest.isSoftwareWorldOpen());
  await page.waitForFunction(frame => window.__gameTest.getState().rover.client.presented_frame_id === frame, obscured.drawn);
  check('G05B1-PATH-RETURN', 'second Escape returns to the same live Rover world and resumes visible acknowledgement', await page.evaluate(() => window.__gameTest.getState().rover.session.state === 'ready'));
  if (publicStatic) {
    check('G05B1-PATH-NO-INTERNAL-API', 'public static complete path never requests an internal API', report.internal_api_requests.length === 0, report.internal_api_requests);
  }
  check('G05B1-PATH-CONSOLE', 'complete player path produces no browser errors', report.console_errors.length === 0, report.console_errors);
} catch (error) {
  report.scenario_error = String(error.stack || error);
  console.error(error);
} finally {
  report.result = report.checks.length > 0 && report.checks.every(item => item.passed) && !report.scenario_error ? 'passed' : 'failed';
  report.passed = report.checks.filter(item => item.passed).length;
  report.total = report.checks.length;
  const reportName = publicStatic ? 'browser_path_public.json' : 'browser_path.json';
  writeFileSync(resolve(output, reportName), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
  localServer?.kill();
}
if (report.result !== 'passed') process.exitCode = 1;
