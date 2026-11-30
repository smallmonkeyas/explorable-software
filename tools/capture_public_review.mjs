import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const outputDir = resolve('reports/g0.4');
const baseURL = process.env.CTP_REVIEW_URL || 'http://127.0.0.1:8765';
const reportPath = resolve(outputDir, 'public-business-loop.json');
const videoTarget = resolve(outputDir, 'public-business-loop.webm');
const report = {
  schema: 'ctp_world.g04-public-business-loop.v1',
  generated_at: new Date().toISOString(),
  execution_class: 'simulation_model',
  human_playtest: 'not_judged_by_automation',
  mode: 'production_game',
  purpose: 'Public Main/Input/Display evidence without internal source navigation footage.',
  base_url: baseURL,
  result: 'failed',
  checks: [],
  operations: [],
  artifacts: {}
};
let browser;
let context;
let page;

function check(name, passed, detail = null) {
  report.checks.push({ name, passed, detail });
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`);
}
function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}
async function latestOperation(page, kind) {
  return page.evaluate((operationKind) => {
    const operations = window.__gameTest.getState().business.operations.filter((operation) => !operationKind || operation.kind === operationKind);
    const operation = operations.at(-1);
    return operation ? {...operation, events: window.__gameTest.getBusinessEvents(operation.operation_id)} : null;
  }, kind);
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
      media.play().catch((error) => finish(error));
    }));
  } finally {
    await verificationContext.close();
  }
}
function publicArtifact(path, contentType) {
  return { path: `reports/g0.4/${path.split(/[\\/]/).at(-1)}`, sha256: sha256(path), size_bytes: String(readFileSync(path).length), content_type: contentType };
}

try {
  const baseline = JSON.parse(readFileSync(resolve('baseline/baseline.json'), 'utf8'));
  browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
  context = await browser.newContext({
    viewport: { width: 1600, height: 1000 },
    recordVideo: { dir: outputDir, size: { width: 1600, height: 1000 } }
  });
  page = await context.newPage();
  page.setDefaultTimeout(30000);
  await page.goto(baseURL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__gameReady === true && Boolean(window.__gameTest?.getState()));
  check('game:ready', true);
  await page.screenshot({ path: resolve(outputDir, 'public-business-entry.png'), fullPage: true });
  report.artifacts.entry_screenshot = publicArtifact(resolve(outputDir, 'public-business-entry.png'), 'image/png');

  await page.locator('#business-connect').click();
  await page.waitForFunction(() => {
    const business = window.__gameTest.getState().business;
    return business.session.state === 'ready' && business.client.display_state === 'delivered';
  });
  const connected = await latestOperation(page, 'connect');
  check('business:connected', connected?.status === 'completed' && connected?.kind === 'connect');
  report.operations.push({ action: 'connect', operation_id: connected.operation_id, events: connected.events });

  await page.locator('#business-rotate-45').click();
  await page.waitForFunction(() => window.__gameTest.getState().business.goal.achieved === true);
  const delivered = await latestOperation(page, 'observation_input');
  const names = (delivered.events || []).map((event) => event.type);
  const expected = ['client_input_accepted', 'input_message_enqueued', 'guest_input_consumed', 'guest_application_changed', 'display_frame_produced', 'display_frame_delivered', 'client_view_presented', 'business_goal_achieved'];
  check('business:main-input-display-complete', names.length === expected.length && expected.every((name, index) => names[index] === name), names);
  const causal = delivered.events || [];
  check('business:shared-operation', causal.length > 0 && causal.every((event) => event.operation_id === delivered.operation_id));
  check('business:contiguous-causality', causal.length > 0 && causal.every((event, index) => event.causal_event_id === (index === 0 ? null : causal[index - 1].event_id)));
  const guestChanged = causal.find((event) => event.type === 'guest_application_changed');
  const clientPresented = causal.find((event) => event.type === 'client_view_presented');
  check('business:guest-before-client', Boolean(guestChanged && clientPresented && guestChanged.sequence < clientPresented.sequence && guestChanged.tick <= clientPresented.tick));
  check('business:evidence-class', causal.length > 0 && causal.every((event) => event.evidence_class === 'simulation_model'));
  check('business:delivered-45', delivered.status === 'completed' && delivered.action?.value === 45 && delivered.guest_revision === delivered.delivered_revision);
  report.operations.push({ action: 'rotate-45', operation_id: delivered.operation_id, events: delivered.events });
  await page.screenshot({ path: resolve(outputDir, 'public-business-45-delivered.png'), fullPage: true });
  report.artifacts.delivered_screenshot = publicArtifact(resolve(outputDir, 'public-business-45-delivered.png'), 'image/png');
} catch (error) {
  check('public_capture:exception', false, String(error?.stack || error));
} finally {
  try {
    if (context) await context.close();
  } catch (error) {
    check('public_capture:context-close', false, String(error?.stack || error));
  }
  if (page?.video()) {
    try {
      await page.video().saveAs(videoTarget);
      report.artifacts.operation_video = publicArtifact(videoTarget, 'video/webm');
      const playback = await verifyVideoPlayback(videoTarget);
      report.artifacts.operation_video.playback = playback;
      check('public_capture:video-decodes', playback.browser_reached_ended && !playback.media_error, playback);
    } catch (error) {
      check('public_capture:video-decodes', false, String(error?.stack || error));
    }
  } else {
    check('public_capture:video-recorded', false);
  }
  report.result = report.checks.length > 0 && report.checks.every((item) => item.passed) ? 'passed' : 'failed';
  report.check_count = report.checks.length;
  report.passed_checks = report.checks.filter((item) => item.passed).length;
  report.generated_at = new Date().toISOString();
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  if (browser) await browser.close();
}
console.log(JSON.stringify({ result: report.result, checks: report.checks.length, passed: report.checks.filter((item) => item.passed).length, report: reportPath, video: report.artifacts.operation_video || null }));
if (report.result !== 'passed') process.exitCode = 1;
