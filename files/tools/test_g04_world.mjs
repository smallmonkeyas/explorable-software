import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.4');
mkdirSync(resolve(output, 'videos'), {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const gameUrl = new URL(process.env.GAME_URL || 'http://127.0.0.1:8765');
gameUrl.searchParams.set('experience', 'g04');
const report = {
  schema_version: 'ctp_world.g04-world-acceptance.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'simulation_model',
  url: gameUrl.href,
  checks: [],
  operations: [],
  console_errors: [],
  screenshots: {},
  video: null,
  source_navigator: {},
  human_playtest: 'not_judged_by_automation'
};
const browser = await chromium.launch({
  executablePath: baseline.tools.edge.path,
  headless: true
});
const context = await browser.newContext({
  viewport: {width: 1440, height: 900},
  deviceScaleFactor: 1,
  recordVideo: {dir: resolve(output, 'videos'), size: {width: 1440, height: 900}}
});
const page = await context.newPage();
const video = page.video();
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() === 'error') report.console_errors.push(`console: ${message.text()}`);
});
function check(name, condition, details) {
  report.checks.push({name, passed: Boolean(condition), ...(details === undefined ? {} : {details})});
  assert.ok(condition, `${name}: ${JSON.stringify(details)}`);
}
async function screenshot(name) {
  await page.screenshot({path: resolve(output, `${name}.png`)});
  report.screenshots[name] = `reports/g0.4/${name}.png`;
}
async function state() {
  return page.evaluate(() => window.__gameTest.getState());
}
async function waitForBusiness(predicate, argument = null, timeout = 10000) {
  await page.waitForFunction(predicate, argument, {timeout});
}
async function latestInput() {
  return page.evaluate(() => {
    const operations = window.__gameTest.getState().business.operations;
    return operations.filter(operation => operation.kind === 'observation_input').at(-1) || null;
  });
}
function summarizeOperation(operation, events) {
  return {
    operation_id: operation.operation_id,
    action: operation.action,
    status: operation.status,
    guest_revision: operation.guest_revision,
    delivered_revision: operation.delivered_revision,
    events: events.map(event => ({
      event_id: event.event_id,
      type: event.type,
      causal_event_id: event.causal_event_id,
      evidence_class: event.evidence_class,
      knowledge_id: event.knowledge_id
    }))
  };
}

async function verifyVideoPlayback(videoPath) {
  const verificationContext = await browser.newContext();
  try {
    const verificationPage = await verificationContext.newPage();
    await verificationPage.goto(pathToFileURL(videoPath).href, {waitUntil: 'domcontentloaded'});
    await verificationPage.waitForSelector('video', {timeout: 10000});
    return await verificationPage.evaluate(() => new Promise((resolvePlayback, rejectPlayback) => {
      const media = document.querySelector('video');
      let settled = false;
      const timer = setTimeout(() => finish(new Error('Video did not reach ended within 60 seconds')), 60000);
      function finish(error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {
          rejectPlayback(error);
          return;
        }
        const quality = media.getVideoPlaybackQuality?.();
        resolvePlayback({
          browser_reached_ended: media.ended,
          duration_s: Number.isFinite(media.duration) ? media.duration : media.currentTime,
          presented_frames: quality?.totalVideoFrames ?? null,
          dropped_frames: quality?.droppedVideoFrames ?? null,
          media_error: media.error?.message || null
        });
      }
      media.addEventListener('ended', () => finish());
      media.addEventListener('error', () => finish(new Error(media.error?.message || 'Video decode error')));
      media.playbackRate = 4;
      media.play().catch(error => finish(error));
    }));
  } finally {
    await verificationContext.close();
  }
}

try {
  await page.goto(report.url, {waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__gameReady === true, null, {timeout: 15000});
  let current = await state();
  check('default mode is remote observation business', current.mode === 'business', current.mode);
  check('business state is explicitly a simulation model', current.business.execution_class === 'simulation_model');
  check('old protocol world is hidden by default', await page.evaluate(() => window.__gameTest.getBusinessProjection().world_visible && !window.__gameTest.getBusinessProjection().technical_visible));
  check('first business goal is visible', await page.locator('#business-panel').isVisible() && (await page.locator('#business-goal h3').textContent()).includes('45'));
  check('old economy is hidden in business mode', await page.locator('.resources').isHidden() && await page.locator('.mission').isHidden());
  await screenshot('business-entry');

  await page.locator('#business-connect').click();
  await waitForBusiness(() => {
    const business = window.__gameTest.getState().business;
    return business.session.state === 'ready' && business.client.display_state === 'delivered';
  });
  current = await state();
  check('Session Main Input and Display become ready', current.business.session.main_channel === 'ready' && current.business.session.input_channel === 'ready' && current.business.session.display_channel === 'ready');
  check('initial Guest state arrives through display delivery', current.business.client.revision === current.business.guest.revision && current.business.client.display_state === 'delivered');

  // Pause only to make the acceptance boundary deterministic under slow CI
  // rendering. The operation is still submitted to the real Worker message
  // path; normal tick-driven Guest and Display progress resumes immediately.
  await page.locator('#pause').click();
  await waitForBusiness(() => window.__gameTest.getState().paused === true);
  await page.evaluate(() => {
    window.__g04Samples = [];
    window.__g04Sampler = setInterval(() => {
      const business = window.__gameTest.getState()?.business;
      if (!business) return;
      const operation = business.operations.filter(item => item.kind === 'observation_input').at(-1);
      window.__g04Samples.push({
        tick: window.__gameTest.getState().tick,
        operation_id: operation?.operation_id || null,
        status: operation?.status || null,
        guest_angle: business.guest.angle_deg,
        client_angle: business.client.angle_deg,
        guest_revision: business.guest.revision,
        client_revision: business.client.revision
      });
    }, 5);
  });
  await page.locator('#business-rotate-45').click();
  await waitForBusiness(() => window.__gameTest.getState().business.operations.some(operation => operation.kind === 'observation_input'));
  const acceptedWhilePaused = await state();
  check('paused acceptance mutates neither Guest nor delivered client', acceptedWhilePaused.business.guest.angle_deg === 0 && acceptedWhilePaused.business.client.angle_deg === 0 && acceptedWhilePaused.business.guest.revision === 0 && acceptedWhilePaused.business.client.revision === 0);
  await page.waitForTimeout(30);
  await page.locator('#pause').click();
  await waitForBusiness(() => window.__gameTest.getState().business.goal.achieved === true);
  await page.evaluate(() => clearInterval(window.__g04Sampler));
  current = await state();
  const rotate45 = await latestInput();
  const events45 = await page.evaluate(id => window.__gameTest.getBusinessEvents(id), rotate45.operation_id);
  const samples = await page.evaluate(() => window.__g04Samples);
  const acceptedSample = samples.find(sample => sample.operation_id === rotate45.operation_id);
  const guestOnlySample = samples.find(sample => sample.operation_id === rotate45.operation_id && sample.guest_angle === 45 && sample.client_angle === 0);
  check('click is accepted without local client echo', acceptedSample?.client_angle === 0, acceptedSample);
  check('click does not directly mutate Guest', acceptedSample?.guest_angle === 0, acceptedSample);
  check('Guest changes before client presentation', Boolean(guestOnlySample), guestOnlySample);
  check('business goal completes only after delivered 45 degree view', current.business.client.angle_deg === 45 && current.business.guest.angle_deg === 45 && current.business.goal.operation_id === rotate45.operation_id);
  check('client revision comes from the same display revision', current.business.client.revision === current.business.guest.revision && rotate45.delivered_revision === rotate45.guest_revision);
  const expectedTypes = ['client_input_accepted', 'input_message_enqueued', 'guest_input_consumed', 'guest_application_changed', 'display_frame_produced', 'display_frame_delivered', 'client_view_presented', 'business_goal_achieved'];
  check('complete business event chain is observed', expectedTypes.every(type => events45.some(event => event.type === type)), events45.map(event => event.type));
  check('all operation events share identity and model evidence', events45.every(event => event.operation_id === rotate45.operation_id && event.evidence_class === 'simulation_model'));
  check('causal parent chain is contiguous', events45.every((event, index) => event.causal_event_id === (index === 0 ? null : events45[index - 1].event_id)));
  const projection45 = await page.evaluate(() => window.__gameTest.getBusinessProjection());
  check('3D Guest and delivered client both project 45 degrees', Math.abs(projection45.guest_angle_deg - 45) < 0.01 && Math.abs(projection45.client_angle_deg - 45) < 0.01, projection45);
  check('goal success is visible in terminal', (await page.locator('#goal-display').textContent()).includes('已收到 45°'));
  report.operations.push(summarizeOperation(rotate45, events45));
  await screenshot('business-45-delivered');

  await page.locator('#business-lamp').click();
  await waitForBusiness(() => {
    const business = window.__gameTest.getState().business;
    return business.client.lamp_on === true && business.guest.lamp_on === true;
  });
  const lamp = await latestInput();
  const lampEvents = await page.evaluate(id => window.__gameTest.getBusinessEvents(id), lamp.operation_id);
  check('lamp operation completes through its own operation identity', lamp.status === 'completed' && lampEvents.every(event => event.operation_id === lamp.operation_id));
  report.operations.push(summarizeOperation(lamp, lampEvents));

  const angleInput = page.locator('#angle-target');
  await angleInput.evaluate((element, value) => {
    element.value = value;
    element.dispatchEvent(new Event('input', {bubbles: true}));
  }, '90');
  await page.locator('#business-send-angle').click();
  await waitForBusiness(() => window.__gameTest.getState().business.client.angle_deg === 90);
  const rotate90 = await latestInput();
  check('continuous operation keeps independent identity', rotate90.operation_id !== rotate45.operation_id && rotate90.status === 'completed');
  report.operations.push(summarizeOperation(rotate90, await page.evaluate(id => window.__gameTest.getBusinessEvents(id), rotate90.operation_id)));

  const beforeSource = await page.evaluate(() => JSON.stringify(window.__gameTest.getState().business));
  const tickBeforeSource = (await state()).tick;
  await page.evaluate(() => window.__gameTest.openSource('G04-K-INPUT-001'));
  const sourceDialog = page.getByRole('dialog');
  await sourceDialog.waitFor({state: 'visible', timeout: 10000});
  await page.waitForFunction(() => document.querySelector('[role="dialog"]')?.textContent.includes('InputModule.cpp'), null, {timeout: 10000});
  const sourceText = await sourceDialog.textContent();
  check('Source Navigator shows registered real SDK source', sourceText.includes('InputModule.cpp') && sourceText.includes('9670afb2717647bd8252e0edaaab70ccf72ea8a8'));
  check('Source Navigator distinguishes model from static source evidence', sourceText.includes('simulation_model') && sourceText.includes('static_source_inspection'));
  await sourceDialog.locator('button[data-source-id="G04-S-INPUT-MOUSE-001"]').click();
  await page.waitForFunction(() => document.querySelector('.source-navigator-viewer pre code')?.textContent.includes('CreateCtpMsgOutBuffer'), null, {timeout: 10000});
  const codeText = await sourceDialog.locator('.source-navigator-viewer pre code').textContent();
  check('in-game viewer reads exact hash-pinned source lines', codeText.includes('147 |') && codeText.includes('CreateCtpMsgOutBuffer') && codeText.includes('SendMsgToServerByProxy'));
  check('safe IDE link and copy-path fallback are exposed', await sourceDialog.locator('a[href^="vscode://file/"]').count() > 0 && await sourceDialog.getByRole('button', {name: '复制路径', exact: true}).count() > 0);
  report.source_navigator.knowledge_id = 'G04-K-INPUT-001';
  report.source_navigator.dialog_visible = true;
  await page.waitForTimeout(250);
  check('source observation does not change business state', await page.evaluate(before => JSON.stringify(window.__gameTest.getState().business) === before, beforeSource));
  check('source observation does not pause the continuous world', (await state()).tick > tickBeforeSource);
  await screenshot('source-navigator');
  await page.keyboard.press('Escape');
  check('source panel closes without changing mode', await sourceDialog.isHidden() && (await state()).mode === 'business');

  await page.locator('#enter-technical-lab').click();
  await waitForBusiness(() => window.__gameTest.getState().mode === 'technical_lab');
  check('technical lab is explicitly separate', await page.locator('#business-panel').isHidden() && await page.locator('.mission').isVisible());
  check('technical lab return action is available', await page.locator('#return-business').isVisible());
  await page.locator('#return-business').click();
  await waitForBusiness(() => window.__gameTest.getState().mode === 'business');
  check('return preserves delivered business revision', (await state()).business.client.revision === rotate90.delivered_revision);

  await page.locator('#save').click();
  await page.waitForFunction(() => {
    try { return JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1'))?.business?.client?.angle_deg === 90; } catch { return false; }
  }, null, {timeout: 5000});
  const operationCountBeforeReload = (await state()).business.operations.length;
  await page.reload({waitUntil: 'domcontentloaded'});
  await page.waitForFunction(() => window.__gameReady === true, null, {timeout: 15000});
  current = await state();
  check('save restore keeps business mode and delivered view', current.mode === 'business' && current.business.client.angle_deg === 90 && current.business.client.lamp_on === true);
  check('restore does not duplicate operations', current.business.operations.length === operationCountBeforeReload);
  await angleInput.evaluate((element, value) => {
    element.value = value;
    element.dispatchEvent(new Event('input', {bubbles: true}));
  }, '135');
  await page.locator('#business-send-angle').click();
  await waitForBusiness(() => window.__gameTest.getState().business.client.angle_deg === 135);
  const afterRestore = await latestInput();
  check('new business operation works after restore', afterRestore.status === 'completed' && ![rotate45, rotate90, lamp].some(operation => operation.operation_id === afterRestore.operation_id));
  report.operations.push(summarizeOperation(afterRestore, await page.evaluate(id => window.__gameTest.getBusinessEvents(id), afterRestore.operation_id)));

  await page.setViewportSize({width: 1024, height: 700});
  await page.waitForTimeout(200);
  check('compact viewport keeps terminal usable', await page.locator('#business-panel').isVisible() && await page.locator('#business-rotate-45').isVisible());
  await screenshot('business-compact');
  check('browser runtime has no errors', report.console_errors.length === 0, report.console_errors);
  report.result = 'passed';
} catch (error) {
  report.failure = String(error.stack || error);
  try { await screenshot('failed-g04-world'); } catch { /* Preserve the original failure. */ }
} finally {
  await context.close();
  try {
    const videoPath = resolve(output, 'g04-first-business-loop.webm');
    await video.saveAs(videoPath);
    report.video = {
      path: 'reports/g0.4/g04-first-business-loop.webm',
      bytes: statSync(videoPath).size,
      sha256: createHash('sha256').update(readFileSync(videoPath)).digest('hex'),
      browser_decode_verified: false
    };
    const playback = await verifyVideoPlayback(videoPath);
    Object.assign(report.video, playback);
    report.video.browser_decode_verified = playback.browser_reached_ended && !playback.media_error;
    report.checks.push({name: 'operation video decodes and reaches ended in browser', passed: report.video.browser_decode_verified, details: playback});
    if (!report.video.browser_decode_verified) report.result = 'failed';
  } catch (error) {
    report.video_error = String(error);
    report.checks.push({name: 'operation video decodes and reaches ended in browser', passed: false, details: report.video_error});
    report.result = 'failed';
  }
  report.check_count = report.checks.length;
  report.passed_checks = report.checks.filter(item => item.passed).length;
  report.generated_at = new Date().toISOString();
  writeFileSync(resolve(output, 'world_acceptance.json'), JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}

console.log(JSON.stringify({
  result: report.result,
  check_count: report.check_count,
  passed_checks: report.passed_checks,
  execution_class: report.execution_class,
  human_playtest: report.human_playtest,
  failure: report.failure,
  report: 'reports/g0.4/world_acceptance.json'
}, null, 2));
if (report.result !== 'passed') process.exitCode = 1;
