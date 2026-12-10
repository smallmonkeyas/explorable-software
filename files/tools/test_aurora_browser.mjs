import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, relative, resolve} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {createAuroraNavigator, AURORA_OBSTACLES, AURORA_INTERACTION_SPECS} from '../game/aurora_navigation.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const auroraNavigator = createAuroraNavigator({obstacles: AURORA_OBSTACLES});
const AURORA_INSTALL_TEST_DISTANCE = 0.55;
const AURORA_TALK_INTERACTION_RANGE = AURORA_INTERACTION_SPECS.aurora_talk.range;
const publicStatic = process.env.PUBLIC_STATIC === '1' || process.argv.includes('--public');
const suffix = publicStatic ? '-public' : '';
const output = resolve(root, process.env.AURORA_OUTPUT_DIR || 'reports/aurora');
const workspacePath = path => relative(root, path).replace(/\\/g, '/');
mkdirSync(resolve(output, 'videos'), {recursive: true});
const runtimeAssetPaths = [
  'assets/aurora/linlan-life.webp',
  'assets/aurora/linlan-research.webp',
  'assets/aurora/player-traveler.webp'
];
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const baseUrl = (process.env.GAME_URL || 'http://127.0.0.1:5173').replace(/\/$/, '');
const auroraEntry = new URL(`${baseUrl}/`);
auroraEntry.searchParams.set('experience', 'aurora');
if (publicStatic) auroraEntry.searchParams.set('public', '1');
const defaultEntry = new URL(`${baseUrl}/`);
if (publicStatic) defaultEntry.searchParams.set('public', '1');
const auroraUrl = auroraEntry.href;
const sourcePaths = [
  'game/main.js',
  'game/aurora_ui.js',
  'game/aurora_scene.js',
  'game/aurora_model.js',
  'game/aurora_characters.js',
  'game/aurora_navigation.js',
  'game/guest_tool_model.js',
  'game/guest_tool_scheduler.js',
  'game/world_worker.js',
  'game/source_ui.js',
  'tools/test_aurora_browser.mjs'
];
const report = {
  schema_version: 'ctp_world.aurora-browser.v1',
  generated_at: new Date().toISOString(),
  result: 'failed',
  execution_class: 'browser_simulation_model',
  public_static: publicStatic,
  git_commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: root, encoding: 'utf8'}).trim(),
  git_worktree_dirty: Boolean(execFileSync('git', ['status', '--porcelain'], {cwd: root, encoding: 'utf8'}).trim()),
  source_files: sourcePaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex')})),
  runtime_assets: runtimeAssetPaths.map(path => ({path, sha256: createHash('sha256').update(readFileSync(resolve(root, path))).digest('hex'), bytes: statSync(resolve(root, path)).size})),
  url: auroraUrl,
  checks: [],
  observations: {},
  scenario_errors: [],
  console_errors: [],
  expected_local_health_failures: [],
  internal_api_requests: [],
  source_content_requests: [],
  real_component_requests: [],
  screenshots: {},
  video: null,
  video_decode_verified: false,
  productionExecution: false,
  guestToolExecutorExecuted: false,
  realCtpInputChainExecuted: false,
  visibility_scope: 'DOM visibility, WebGL scene flags, viewport screenshots and decoded browser recording; not human sight or production CTP scanout',
  human_playtest: 'not_performed_automation_cannot_judge_belonging_character_appeal_or_long_term_attraction'
};
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const context = await browser.newContext({
  viewport: {width: 1440, height: 900},
  deviceScaleFactor: 1,
  recordVideo: {dir: resolve(output, 'videos'), size: {width: 1440, height: 900}}
});
const page = await context.newPage();
const video = page.video();
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() !== 'error') return;
  const sourceUrl = message.location().url || '';
  if (!publicStatic && /\/api\/health$/.test(sourceUrl) && message.text().includes('Failed to load resource')) {
    report.expected_local_health_failures.push(message.text());
    return;
  }
  report.console_errors.push(`console: ${message.text()}`);
});
page.on('response', response => {
  const path = new URL(response.url()).pathname;
  if (!publicStatic && path === '/api/health' && response.status() === 500) {
    report.expected_local_health_failures.push(`http 500: ${path}`);
    return;
  }
  if (response.status() >= 400) report.console_errors.push(`http ${response.status()}: ${response.url()}`);
});
page.on('request', request => {
  const url = new URL(request.url());
  if (/\/api(?:\/|$)/.test(url.pathname)) report.internal_api_requests.push(`${request.method()} ${url.pathname}`);
  if (url.pathname.endsWith('/api/sources/content')) report.source_content_requests.push(request.method());
  if (url.pathname.endsWith('/api/g05b-input/execute')) report.real_component_requests.push(request.method());
});

function check(id, name, condition, details) {
  const passed = Boolean(condition);
  report.checks.push({id, name, passed, ...(details === undefined ? {} : {details})});
  console.log(`${passed ? 'PASS' : 'FAIL'} ${id} ${name}`);
}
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
async function state() {return page.evaluate(() => window.__gameTest.getState());}
async function projection() {return page.evaluate(() => window.__gameTest.getAuroraProjection());}
async function navigation() {return page.evaluate(() => window.__gameTest.getAuroraNavigation());}
async function playerPosition() {return page.evaluate(() => window.__gameTest.getPlayer());}
async function wait(predicate, argument = null, timeout = 30000) {await page.waitForFunction(predicate, argument, {timeout});}
async function waitForValue(predicate, argument = null, timeout = 30000, polling = 'raf') {
  const handle = await page.waitForFunction(predicate, argument, {timeout, polling});
  try {return await handle.jsonValue();} finally {await handle.dispose();}
}
function settlePreparation(promise) {
  // Observers are armed before a real click and may reject before the scenario
  // reaches their await. Attach rejection handling now, then rethrow at that
  // await so the top-level report/video path always receives the failure.
  return promise.then(value => ({status: 'fulfilled', value}), reason => ({status: 'rejected', reason}));
}
async function resolvePreparation(settled) {
  const outcome = await settled;
  if (outcome.status === 'rejected') throw outcome.reason;
  return outcome.value;
}
async function clickRenderedElement(selector) {
  const point = await page.evaluate(value => {
    const element = document.querySelector(value);
    if (!(element instanceof HTMLElement) || (element instanceof HTMLButtonElement && element.disabled)) {
      throw new Error(`element is not enabled: ${value}`);
    }
    element.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!(rect.width > 0 && rect.height > 0 && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight &&
      (hit === element || element.contains(hit)))) {
      throw new Error(`element has no clear viewport point: ${value}; ${hit?.outerHTML?.slice(0, 180) || 'no hit target'}`);
    }
    return {x, y};
  }, selector);
  await page.mouse.click(point.x, point.y);
}
async function prepareAuroraSettlingObservation() {
  await page.evaluate(() => {
    window.__auroraSettlingObservation = null;
    const capture = () => {
      const snapshot = window.__gameTest.getState();
      if (snapshot.aurora.invitation.status !== 'settling') return false;
      window.__auroraSettlingObservation = {
        state: structuredClone(snapshot),
        navigation: structuredClone(window.__gameTest.getAuroraNavigation()),
        encounterView: structuredClone(window.__gameTest.getAuroraProjection()),
        portraitVisible: Boolean(document.querySelector('#aurora-portrait')?.getClientRects().length),
        portraitLoaded: Boolean(document.querySelector('#aurora-portrait')?.complete && document.querySelector('#aurora-portrait')?.naturalWidth > 0),
        sharedProgress: document.querySelector('#aurora-shared-progress')?.textContent || ''
      };
      return true;
    };
    const observer = new MutationObserver(() => {
      if (capture()) observer.disconnect();
    });
    observer.observe(document.querySelector('#aurora-panel'), {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true
    });
    setTimeout(() => observer.disconnect(), 10000);
  });
}
async function prepareAuroraArchiveObservation(sourceRequestId) {
  await page.evaluate(requestId => {
    window.__auroraArchiveObservation = null;
    let active = true;
    const capture = () => {
      if (!active) return;
      const snapshot = window.__gameTest.getState();
      const aurora = snapshot.aurora;
      const archivedPage = aurora.journalPages.find(item => item.sourceRequestId === requestId);
      const element = archivedPage && document.querySelector(`[data-page-id="${archivedPage.pageId}"]`);
      if (archivedPage && aurora.invitation.status === 'offered' && aurora.invitation.kind === 'journal_review' &&
        aurora.invitation.sourcePageId === archivedPage.pageId && element) {
        const style = getComputedStyle(element);
        window.__auroraArchiveObservation = {
          tick: snapshot.tick,
          selectedExperimentId: aurora.research.selectedExperimentId,
          page: structuredClone(archivedPage),
          invitation: structuredClone(aurora.invitation),
          tasks: structuredClone(aurora.scheduler.tasks),
          journalPages: structuredClone(aurora.journalPages),
          view: structuredClone(window.__gameTest.getAuroraProjection()),
          pageVisible: element.getClientRects().length > 0 && style.visibility !== 'hidden' && style.display !== 'none',
          pageText: element.textContent
        };
        active = false;
        return;
      }
      requestAnimationFrame(capture);
    };
    setTimeout(() => {active = false;}, 30000);
    requestAnimationFrame(capture);
  }, sourceRequestId);
}
async function prepareAuroraHoldingObservation() {
  await page.evaluate(() => {
    window.__auroraHoldingObservation = null;
    let active = true;
    let before = null;
    const capture = () => {
      if (!active) return;
      const snapshot = window.__gameTest.getState();
      const remote = snapshot.remote;
      const eligible = snapshot.aurora.creation.installed && remote.production_holding && remote.in_transit > 0 &&
        remote.transport_progress_s <= remote.travel_time_s - 0.25;
      if (!eligible) {
        before = null;
      } else {
        if (!before || before.remote.stock !== remote.stock || before.remote.in_transit !== remote.in_transit ||
          remote.transport_progress_s < before.remote.transport_progress_s) {
          before = {tick: snapshot.tick, remote: structuredClone(remote)};
        }
        if (snapshot.tick >= before.tick + 3 && remote.stock === before.remote.stock &&
          remote.in_transit === before.remote.in_transit && remote.producer_progress_s === before.remote.producer_progress_s &&
          remote.transport_progress_s > before.remote.transport_progress_s) {
          window.__auroraHoldingObservation = {
            before: structuredClone(before),
            observed: {
              tick: snapshot.tick,
              remote: structuredClone(remote),
              productionHolding: window.__gameTest.getAuroraProjection().productionHolding,
              transportHolding: document.querySelector('#aurora-transport-state')?.dataset.holding || null
            }
          };
          active = false;
          return;
        }
      }
      requestAnimationFrame(capture);
    };
    setTimeout(() => {active = false;}, 30000);
    requestAnimationFrame(capture);
  });
}
async function prepareAuroraInstallationAndCancellation(firstRequestId, secondRequestId) {
  // Arm the read-only observers before the real install click. Resolving the
  // installation snapshot and the cancel coordinates in the same browser task
  // avoids spending most of the 12-tick running window on CDP round trips.
  return page.evaluate(({firstRequestId, secondRequestId}) => new Promise((resolvePrepared, rejectPrepared) => {
    const panel = document.querySelector('#aurora-panel');
    const drafts = document.querySelector('#aurora-drafts');
    let pendingArmed = false;
    window.__auroraCancellationPendingObservation = null;
    window.__auroraCancellationActualClick = null;
    window.__auroraAssistanceActualClick = null;
    const captureActualClick = event => {
      if (!(event.target instanceof Element)) return;
      const button = event.target.closest('[data-cancel-request], [data-assist-note]');
      if (!button) return;
      const snapshot = window.__gameTest.getState();
      const player = window.__gameTest.getPlayer();
      const navigation = window.__gameTest.getAuroraNavigation();
      const noteId = button.closest('[data-note-id]')?.dataset.noteId || null;
      const actualClick = {
        requestId: button.dataset.cancelRequest || snapshot.aurora.ownGoal.drafts.find(draft => draft.noteId === noteId)?.requestId || null,
        noteId,
        client: {x: event.clientX, y: event.clientY},
        tick: snapshot.tick,
        distance: Math.hypot(player[0] - snapshot.aurora.npc.x, player[2] - snapshot.aurora.npc.z),
        navigationRequestId: navigation.events.length ? navigation.events[navigation.events.length - 1].requestId : 0,
        navigationStatus: navigation.status,
        tasks: snapshot.aurora.scheduler.tasks.map(task => ({requestId: task.requestId, status: task.status}))
      };
      if (button.dataset.assistNote) window.__auroraAssistanceActualClick = actualClick;
      else window.__auroraCancellationActualClick = actualClick;
    };
    const capturePending = () => {
      const current = window.__gameTest.getState();
      const aurora = current.aurora;
      const draft = document.querySelector('[data-note-id="linlan-field-note-001"]');
      if (!(aurora.scheduler.tasks.find(task => task.requestId === firstRequestId)?.status === 'cancel_requested' &&
        aurora.scheduler.tasks.find(task => task.requestId === secondRequestId)?.status === 'queued' &&
        draft?.dataset.status === 'cancel_requested')) return false;
      window.__auroraCancellationPendingObservation = {
        state: {
          tick: current.tick,
          aurora: {scheduler: {tasks: aurora.scheduler.tasks.map(task => ({
            requestId: task.requestId,
            status: task.status
          }))}}
        },
        draftText: draft.textContent,
        pendingVisible: Boolean(draft.querySelector('.aurora-cancel-pending')?.getClientRects().length)
      };
      return true;
    };
    const pendingObserver = new MutationObserver(() => {
      if (capturePending()) pendingObserver.disconnect();
    });
    const timeoutId = setTimeout(() => {
      preparationObserver.disconnect();
      pendingObserver.disconnect();
      drafts.removeEventListener('click', captureActualClick, true);
      rejectPrepared(new Error('installation and running cancellation preparation timed out'));
    }, 30000);
    const capturePreparation = () => {
      const snapshot = window.__gameTest.getState();
      const aurora = snapshot.aurora;
      const currentView = window.__gameTest.getAuroraProjection();
      if (!(aurora.creation.installed && aurora.scheduler.tasks.length >= 2 &&
        aurora.scheduler.tasks.find(task => task.requestId === firstRequestId)?.status === 'running' &&
        aurora.scheduler.tasks.find(task => task.requestId === secondRequestId)?.status === 'queued' &&
        currentView.ui.activeTab === 'shelf')) return false;
      const button = document.querySelector(`[data-cancel-request="${CSS.escape(firstRequestId)}"]`);
      if (!(button instanceof HTMLButtonElement)) return false;
      button.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (!(rect.width > 0 && rect.height > 0 && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight &&
        (hit === button || button.contains(hit)))) return false;
      const player = window.__gameTest.getPlayer();
      const distance = Math.hypot(player[0] - snapshot.aurora.npc.x, player[2] - snapshot.aurora.npc.z);
      if (distance > 1.15) {
        preparationObserver.disconnect();
        clearTimeout(timeoutId);
        rejectPrepared(new Error(`cancellation would require another walking route: ${distance}`));
        return true;
      }
      if (!pendingArmed) {
        pendingArmed = true;
        pendingObserver.observe(drafts, {childList: true, subtree: true, attributes: true, attributeFilter: ['data-status']});
        setTimeout(() => pendingObserver.disconnect(), 10000);
        drafts.addEventListener('click', captureActualClick, true);
      }
      const navigation = window.__gameTest.getAuroraNavigation();
      const installationObservation = {
        state: {
          tick: snapshot.tick,
          aurora: {
            journalPages: aurora.journalPages.map(page => page.pageId),
            scheduler: {tasks: aurora.scheduler.tasks.map(task => ({requestId: task.requestId, status: task.status}))},
            ownGoal: {drafts: aurora.ownGoal.drafts.map(draft => ({requestId: draft.requestId}))},
            creation: {sourceExperimentId: aurora.creation.sourceExperimentId},
            research: {selectedExperimentId: aurora.research.selectedExperimentId}
          }
        },
        view: {
          archiverVisible: currentView.archiverVisible,
          archivedPageVisible: currentView.archivedPageVisible,
          ui: {
            activeTab: currentView.ui.activeTab,
            renderedPages: currentView.ui.renderedPages,
            renderedDrafts: currentView.ui.renderedDrafts
          }
        },
        renderedDraftCards: document.querySelectorAll('#aurora-drafts [data-note-id]').length
      };
      const cancelPoint = {x, y, before: {
        tick: snapshot.tick,
        activityId: snapshot.aurora.npc.activityId,
        activityElapsedTicks: snapshot.aurora.npc.activityElapsedTicks,
        player,
        npc: {x: snapshot.aurora.npc.x, z: snapshot.aurora.npc.z},
        distance,
        navigation: {
          status: navigation.status,
          targetKey: navigation.targetKey,
          replans: navigation.replans,
          events: navigation.events.slice(-4)
        },
        tasks: snapshot.aurora.scheduler.tasks.map(task => ({requestId: task.requestId, status: task.status, startedTick: task.startedTick}))
      }};
      preparationObserver.disconnect();
      clearTimeout(timeoutId);
      resolvePrepared({installationObservation, cancelPoint});
      return true;
    };
    const preparationObserver = new MutationObserver(capturePreparation);
    preparationObserver.observe(panel, {childList: true, subtree: true, characterData: true, attributes: true});
    capturePreparation();
  }), {firstRequestId, secondRequestId});
}
async function prepareAuroraAssistanceAfterCancellation(firstRequestId, secondRequestId) {
  // Arm this read-only observer before cancellation. The following task has a
  // bounded running window, so a CDP wait that also accepts its terminal state
  // can legitimately miss the only interval in which assistance is meaningful.
  return page.evaluate(({firstRequestId, secondRequestId}) => new Promise((resolvePrepared, rejectPrepared) => {
    const panel = document.querySelector('#aurora-panel');
    window.__auroraAssistanceExecutionObservation = null;
    let executionActive = true;
    const captureExecution = () => {
      if (!executionActive) return;
      const snapshot = window.__gameTest.getState();
      const aurora = snapshot.aurora;
      const event = [...aurora.events].reverse().find(item => item.type === 'aurora_archive_task_submitted' &&
        item.requestId === secondRequestId && item.origin === 'player');
      if (event) {
        const matchingTasks = aurora.scheduler.tasks.filter(task => task.requestId === secondRequestId);
        const task = matchingTasks[0] || null;
        const schedulerEvent = aurora.scheduler.events.find(item => item.eventId === event.schedulerEventId) || null;
        const player = window.__gameTest.getPlayer();
        const navigation = window.__gameTest.getAuroraNavigation();
        window.__auroraAssistanceExecutionObservation = {
          tick: snapshot.tick,
          event: structuredClone(event),
          schedulerEvent: schedulerEvent ? structuredClone(schedulerEvent) : null,
          task: task ? structuredClone(task) : null,
          matchingTaskCount: matchingTasks.length,
          player,
          npc: {x: aurora.npc.x, z: aurora.npc.z},
          distance: Math.hypot(player[0] - aurora.npc.x, player[2] - aurora.npc.z),
          navigation: {
            status: navigation.status,
            targetKey: navigation.targetKey,
            intent: structuredClone(navigation.intent),
            failureReason: navigation.failureReason,
            events: structuredClone(navigation.events.slice(-24))
          }
        };
        executionActive = false;
        executionObserver.disconnect();
        clearTimeout(executionTimeoutId);
        return;
      }
      return false;
    };
    const executionObserver = new MutationObserver(captureExecution);
    const executionTimeoutId = setTimeout(() => {
      executionActive = false;
      executionObserver.disconnect();
    }, 30000);
    executionObserver.observe(panel, {childList: true, subtree: true, characterData: true, attributes: true});
    captureExecution();
    const capture = () => {
      const snapshot = window.__gameTest.getState();
      const aurora = snapshot.aurora;
      const first = aurora.scheduler.tasks.find(task => task.requestId === firstRequestId);
      const second = aurora.scheduler.tasks.find(task => task.requestId === secondRequestId);
      const button = document.querySelector(`[data-assist-note="${CSS.escape(second?.payload?.note?.noteId || '')}"]`);
      const draft = button?.closest('[data-note-id]');
      if (!(first?.status === 'cancelled' && second?.status === 'running' &&
        second.startedTick >= first.terminalTick && draft?.dataset.status === 'running')) return false;
      if (!(button instanceof HTMLButtonElement) || button.disabled) {
        cleanup();
        rejectPrepared(new Error(`running assistance has no enabled button: ${JSON.stringify({
          first: first.status,
          second: second.status,
          draftStatus: draft?.dataset.status || null,
          buttonPresent: Boolean(button)
        })}`));
        return true;
      }
      button.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
      const rect = button.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (!(rect.width > 0 && rect.height > 0 && x >= 0 && x < innerWidth && y >= 0 && y < innerHeight &&
        (hit === button || button.contains(hit)))) {
        cleanup();
        rejectPrepared(new Error(`running assistance has no clear viewport point: ${hit?.outerHTML?.slice(0, 180) || 'no hit target'}`));
        return true;
      }
      const player = window.__gameTest.getPlayer();
      const distance = Math.hypot(player[0] - aurora.npc.x, player[2] - aurora.npc.z);
      const cancellationConfirmed = {
        tick: snapshot.tick,
        first: structuredClone(first),
        second: structuredClone(second)
      };
      const assistPoint = {x, y, before: {
        tick: snapshot.tick,
        player,
        npc: {x: aurora.npc.x, z: aurora.npc.z},
        distance,
        tasks: aurora.scheduler.tasks.map(task => ({requestId: task.requestId, status: task.status, startedTick: task.startedTick}))
      }};
      cleanup();
      resolvePrepared({cancellationConfirmed, assistPoint});
      return true;
    };
    const observer = new MutationObserver(capture);
    const cleanup = () => {
      observer.disconnect();
      clearTimeout(timeoutId);
    };
    const timeoutId = setTimeout(() => {
      cleanup();
      const aurora = window.__gameTest.getState().aurora;
      rejectPrepared(new Error(`running assistance preparation timed out: ${JSON.stringify(aurora.scheduler.tasks.map(task => ({
        requestId: task.requestId,
        status: task.status,
        startedTick: task.startedTick,
        terminalTick: task.terminalTick
      })))}`));
    }, 30000);
    observer.observe(panel, {childList: true, subtree: true, characterData: true, attributes: true});
    capture();
  }), {firstRequestId, secondRequestId});
}
async function clickAuroraGround(point, {waitForClear = false, requireClear = false, cameraAlreadyStable = false, observationKey = null} = {}) {
  const startedAt = Date.now();
  let initialInteraction = null;
  let currentInteraction = null;
  let probes = 0;
  let stableClearProbes = 0;
  let previousSample = null;
  let screen = null;
  const recentProbes = [];
  do {
    // Project again after every real animation interval: the third-person camera
    // keeps easing towards the player even when no new pointer input is sent.
    const sample = await page.evaluate(value => {
      const screen = window.__gameTest.getAuroraGroundScreenPosition(value);
      const element = document.elementFromPoint(screen.x, screen.y);
      return {
        screen,
        camera: window.__gameTest.getCameraState(),
        tick: window.__gameTest.getState().tick,
        hit: {canvas: element === document.querySelector('#world'), tag: element?.tagName || null, id: element?.id || null}
      };
    }, point);
    screen = sample.screen;
    const hit = sample.hit;
    assert.ok(Number.isFinite(screen.x) && Number.isFinite(screen.y) && screen.x >= 0 && screen.x < 1440 && screen.y >= 0 && screen.y < 900,
      `ground point is outside the viewport: ${JSON.stringify({point, screen})}`);
    assert.ok(hit.canvas, `ground point is covered by UI: ${JSON.stringify({point, screen, hit})}`);

    // Use the production hover path as a read-only probe. A moving resident may
    // legitimately cover the ground; require clear, stable consecutive frames
    // before sending the same real mouse input available to a player.
    await page.mouse.move(screen.x, screen.y);
    currentInteraction = await page.evaluate(() => window.__gameTest.getPointerInteraction());
    initialInteraction ??= currentInteraction;
    probes += 1;
    assert.ok(!requireClear || !currentInteraction,
      `ground point is occupied by an interaction: ${JSON.stringify({point, currentInteraction})}`);
    const stable = previousSample &&
      Math.hypot(screen.x - previousSample.screen.x, screen.y - previousSample.screen.y) < 0.25 &&
      Math.hypot(...sample.camera.position.map((value, index) => value - previousSample.camera.position[index])) < 0.001;
    stableClearProbes = !currentInteraction && stable ? stableClearProbes + 1 : 0;
    recentProbes.push({screen, cameraPosition: sample.camera.position, tick: sample.tick, interaction: currentInteraction, stableClearProbes});
    if (recentProbes.length > 8) recentProbes.shift();
    const stableProbesRequired = (waitForClear || requireClear) && !cameraAlreadyStable;
    if (!stableProbesRequired || stableClearProbes >= 2) break;
    assert.ok(Date.now() - startedAt < 30000,
      `ground point did not become clear with a stable camera: ${JSON.stringify({point, screen, currentInteraction, probes, recentProbes})}`);
    previousSample = sample;
    await page.waitForTimeout(50);
  } while (true);
  // The preceding mouse.move already positioned the real pointer. Avoid a
  // second protocol move inside click(); down/up remain ordinary mouse input.
  await page.mouse.down();
  await page.mouse.up();
  if (observationKey) {
    report.observations[observationKey] = {
      point, screen, initialInteraction, finalInteraction: currentInteraction,
      probes, stableClearProbes, waitedMs: Date.now() - startedAt, recentProbes
    };
  }
  return screen;
}
async function waitForArrival(targetKey = null, requestId = null) {
  await wait(({key, id}) => {
    const current = window.__gameTest.getAuroraNavigation();
    return current.status === 'arrived' && current.events.some(event => event.type === 'arrived' &&
      (!key || event.targetKey === key) && (!id || event.requestId === id));
  }, {key: targetKey, id: requestId});
}
async function waitForAuroraRouteOutcome(requestId) {
  // A moving resident can make the production navigator replan with a new
  // request ID. Follow this input's terminal outcome instead of waiting for a
  // superseded ID; a real unreachable result remains a rejected approach.
  return waitForValue(id => {
    const current = window.__gameTest.getAuroraNavigation();
    const event = [...current.events].reverse().find(item => item.requestId >= id &&
      (item.type === 'arrived' || item.type === 'unreachable'));
    if (!event) return false;
    return {
      event: structuredClone(event),
      navigation: {
        status: current.status,
        targetKey: current.targetKey,
        destination: current.destination,
        failureReason: current.failureReason
      }
    };
  }, requestId, 30000, 10);
}
async function waitForAuroraCameraStable() {
  const startedAt = Date.now();
  let previousSample = null;
  let stableProbes = 0;
  const recentSamples = [];
  do {
    const sample = await page.evaluate(() => {
      const player = window.__gameTest.getPlayer();
      const camera = window.__gameTest.getCameraState();
      return {
        tick: window.__gameTest.getState().tick,
        player: {x: player[0], z: player[2]},
        cameraPosition: camera.position
      };
    });
    const stable = previousSample &&
      Math.hypot(sample.player.x - previousSample.player.x, sample.player.z - previousSample.player.z) < 0.001 &&
      Math.hypot(...sample.cameraPosition.map((value, index) => value - previousSample.cameraPosition[index])) < 0.001;
    stableProbes = stable ? stableProbes + 1 : 0;
    recentSamples.push(sample);
    if (recentSamples.length > 4) recentSamples.shift();
    if (stableProbes >= 2) {
      return {tick: sample.tick, stableProbes, waitedMs: Date.now() - startedAt, recentSamples};
    }
    assert.ok(Date.now() - startedAt < 10000,
      `camera did not stabilise after arrival: ${JSON.stringify(recentSamples)}`);
    previousSample = sample;
    await page.waitForTimeout(50);
  } while (true);
}
async function readAuroraApproachSnapshot(withMotion = false) {
  return page.evaluate(observeMotion => {
    const read = () => {
      const snapshot = window.__gameTest.getState();
      const player = window.__gameTest.getPlayer();
      const currentNavigation = window.__gameTest.getAuroraNavigation();
      const lastRoute = [...currentNavigation.events].reverse().find(event =>
        event.type === 'route_started' || event.type === 'replanned');
      const lastEvent = currentNavigation.events.length ?
        currentNavigation.events[currentNavigation.events.length - 1] : null;
      return {
        tick: snapshot.tick,
        activityId: snapshot.aurora.npc.activityId,
        activityElapsedTicks: snapshot.aurora.npc.activityElapsedTicks,
        player: {x: player[0], z: player[2]},
        npc: {x: snapshot.aurora.npc.x, z: snapshot.aurora.npc.z},
        distance: Math.hypot(player[0] - snapshot.aurora.npc.x, player[2] - snapshot.aurora.npc.z),
        navigation: {
          status: currentNavigation.status,
          targetKey: currentNavigation.targetKey,
          destination: currentNavigation.destination,
          lastRoute,
          lastEvent
        }
      };
    };
    if (!observeMotion) return read();
    // Measure the real Worker displacement inside the page. A single protocol
    // response therefore includes both adjacent-tick snapshots instead of
    // spending several more ticks on a second CDP read.
    return new Promise(resolveMotion => {
      const first = read();
      const next = () => {
        const current = read();
        if (current.tick === first.tick) {
          requestAnimationFrame(next);
          return;
        }
        const elapsedTicks = current.tick - first.tick;
        const sameActivity = current.activityId === first.activityId;
        resolveMotion({
          ...current,
          npcMotion: {
            valid: sameActivity,
            observedTicks: elapsedTicks,
            x: sameActivity ? (current.npc.x - first.npc.x) / elapsedTicks : 0,
            z: sameActivity ? (current.npc.z - first.npc.z) / elapsedTicks : 0,
            from: {tick: first.tick, activityId: first.activityId, npc: first.npc}
          }
        });
      };
      requestAnimationFrame(next);
    });
  }, withMotion);
}
async function clickAuroraApproachCandidate(candidates) {
  // Resolve all already-qualified candidates in one read-only render probe.
  // The subsequent move/down/up are real mouse input. If Lin Lan covers the
  // chosen pixel, the production picker may legitimately turn it into a talk
  // interaction; the caller verifies that actual outcome and the same 0.55
  // distance margin instead of rejecting it before input.
  const selection = await page.evaluate(points => {
    const rejected = [];
    for (const [index, point] of points.entries()) {
      const screen = window.__gameTest.getAuroraGroundScreenPosition(point);
      const inside = Number.isFinite(screen.x) && Number.isFinite(screen.y) &&
        screen.x >= 0 && screen.x < innerWidth && screen.y >= 0 && screen.y < innerHeight;
      const element = inside ? document.elementFromPoint(screen.x, screen.y) : null;
      if (inside && element === document.querySelector('#world')) return {index, point, screen};
      rejected.push({index, point, screen, inside,
        hit: {tag: element?.tagName || null, id: element?.id || null}});
    }
    return {index: null, rejected};
  }, candidates.map(candidate => candidate.point));
  assert.ok(Number.isInteger(selection.index),
    `no qualified approach candidate has a clear canvas point: ${JSON.stringify(selection.rejected)}`);
  await page.mouse.click(selection.screen.x, selection.screen.y);
  return selection;
}
async function moveWithinAuroraInteractionDistance() {
  // A third-person camera continues easing after the player arrives. Wait for
  // its real rendering state once, then reuse it while the player is stationary.
  const cameraStable = await waitForAuroraCameraStable();
  const startedAt = Date.now();
  const rejected = [];
  let initialSetup = null;
  let setup = null;
  let searches = 0;
  let lastCandidates = [];
  let lastStagingCandidate = null;
  let stagingAttempts = 0;
  const stagingApproaches = [];
  do {
    assert.ok(Date.now() - startedAt < 20000,
      `immediate-interaction approach search timed out: ${JSON.stringify({initialSetup, setup, searches, lastCandidates, lastStagingCandidate, stagingAttempts, stagingApproaches, rejected})}`);
    // Lin Lan never pauses for test input. Some autonomous routes pass close
    // to furniture, and a navigator-adjusted destination can be much farther
    // away than the requested radial point. Wait for a genuine short, walkable
    // approach instead of knowingly walking to a point that is already too far.
    setup = await readAuroraApproachSnapshot(true);
    initialSetup ??= setup;
    searches += 1;
    if (setup.distance <= AURORA_INSTALL_TEST_DISTANCE) {
      return {
        tick: setup.tick,
        activityId: setup.activityId,
        activityElapsedTicks: setup.activityElapsedTicks,
        distance: setup.distance,
        inputOutcome: 'natural_npc_approach',
        timing: {
          cameraStable,
          initialSetup: {tick: initialSetup.tick, player: initialSetup.player, npc: initialSetup.npc, distance: initialSetup.distance},
          setup: {tick: setup.tick, player: setup.player, npc: setup.npc, distance: setup.distance},
          searches,
          candidate: null,
          rejected,
          clicked: setup,
          arrived: setup,
          stagingApproaches,
          npcTravelDuringRoute: 0
        }
      };
    }
    const candidates = [];
    if (auroraNavigator.isWalkable(setup.npc)) {
      for (const radius of [0.45, 0.55, 0.65, 0.75]) {
        for (let angleIndex = 0; angleIndex < 16; angleIndex += 1) {
          const angle = angleIndex * Math.PI / 8;
          const requestedPoint = {
            x: setup.npc.x + Math.cos(angle) * radius,
            z: setup.npc.z + Math.sin(angle) * radius
          };
          const route = auroraNavigator.plan(setup.player, requestedPoint);
          if (route.status !== 'ok') continue;
          let length = 0;
          for (let part = 1; part < route.path.length; part += 1) {
            length += Math.hypot(route.path[part].x - route.path[part - 1].x, route.path[part].z - route.path[part - 1].z);
          }
          const destinationDistance = Math.hypot(route.destination.x - setup.npc.x, route.destination.z - setup.npc.z);
          // Lin Lan moves at 0.7 units/s while the player follows a route at
          // 2.8 units/s. This conservative score rejects routes whose target
          // plus worst-case same-direction travel cannot meet the test margin.
          const arrivalRisk = destinationDistance + length * 0.25;
          if (destinationDistance > 0.65 || length > 1.6 || arrivalRisk > 0.85) continue;
          candidates.push({point: route.destination, length, radius, angleIndex, path: route.path, destinationDistance, arrivalRisk});
        }
      }
    }
    for (const candidate of candidates) {
      // The original geometric budgets above remain unchanged. Use the actual
      // adjacent-tick velocity only to rank those candidates for the real input
      // and route latency; it never writes or advances either world model.
      const estimatedInputTicks = 12;
      const estimatedRouteTicks = candidate.length / (2.8 * 0.05);
      const estimatedTicks = estimatedInputTicks + estimatedRouteTicks;
      const predictedNpc = setup.npcMotion?.valid ? {
        x: setup.npc.x + setup.npcMotion.x * estimatedTicks,
        z: setup.npc.z + setup.npcMotion.z * estimatedTicks
      } : setup.npc;
      candidate.prediction = {
        valid: Boolean(setup.npcMotion?.valid),
        estimatedInputTicks,
        estimatedRouteTicks,
        predictedNpc,
        predictedDistance: Math.hypot(candidate.point.x - predictedNpc.x, candidate.point.z - predictedNpc.z)
      };
    }
    candidates.sort((left, right) => left.prediction.predictedDistance - right.prediction.predictedDistance ||
      left.arrivalRisk - right.arrivalRisk || left.length - right.length);
    lastCandidates = candidates.slice(0, 6).map(candidate => ({
      point: candidate.point, length: candidate.length, radius: candidate.radius,
      angleIndex: candidate.angleIndex, destinationDistance: candidate.destinationDistance,
      arrivalRisk: candidate.arrivalRisk, prediction: candidate.prediction
    }));
    if (candidates.length) {
      // Never retry a series of candidates computed from one stale NPC position.
      // One page-side render probe selects the best currently visible qualified
      // candidate, then ordinary mouse input is validated from actual events.
      let selection = null;
      try {
        selection = await clickAuroraApproachCandidate(candidates);
      } catch (error) {
        rejected.push({setupTick: setup.tick, candidates: lastCandidates, error: String(error.message || error)});
        if (rejected.length > 12) rejected.shift();
      }
      if (selection) {
        const candidate = candidates[selection.index];
        const clicked = await readAuroraApproachSnapshot();
        const beforeRequestId = Math.max(
          setup.navigation.lastRoute?.requestId || 0,
          setup.navigation.lastEvent?.requestId || 0
        );
        const groundRequestId = clicked.navigation.lastRoute?.requestId;
        const startedGroundRoute = groundRequestId > beforeRequestId;
        const lastEvent = clicked.navigation.lastEvent;
        const immediateInteraction = lastEvent?.type === 'arrived' &&
          lastEvent.targetKey === 'aurora_talk' && lastEvent.requestId > beforeRequestId;
        if ((!startedGroundRoute && !immediateInteraction) ||
          (immediateInteraction && clicked.distance > AURORA_INSTALL_TEST_DISTANCE)) {
          rejected.push({
            setupTick: setup.tick,
            candidate,
            selection,
            clicked,
            error: immediateInteraction ?
              `ground candidate became an immediate NPC interaction at distance ${clicked.distance}` :
              'ground click produced neither a new route nor an immediate interaction'
          });
          if (rejected.length > 12) rejected.shift();
          await page.waitForTimeout(50);
        } else {
          let arrived = clicked;
          let inputOutcome = 'immediate_npc_interaction';
          let routeOutcome = null;
          if (startedGroundRoute) {
            routeOutcome = await waitForAuroraRouteOutcome(groundRequestId);
            if (routeOutcome.event.type === 'unreachable') {
              rejected.push({setupTick: setup.tick, candidate, selection, clicked, routeOutcome,
                error: 'approach route became unreachable'});
              if (rejected.length > 12) rejected.shift();
              await page.waitForTimeout(50);
              continue;
            }
            arrived = await readAuroraApproachSnapshot();
            inputOutcome = routeOutcome.event.targetKey === 'aurora_talk' ?
              'npc_interaction_route_arrived' : 'ground_route_arrived';
          }
          return {
            tick: arrived.tick,
            activityId: arrived.activityId,
            activityElapsedTicks: arrived.activityElapsedTicks,
            distance: arrived.distance,
            inputOutcome,
            timing: {
              cameraStable,
              initialSetup: {tick: initialSetup.tick, player: initialSetup.player, npc: initialSetup.npc, distance: initialSetup.distance},
              setup: {tick: setup.tick, player: setup.player, npc: setup.npc, distance: setup.distance, npcMotion: setup.npcMotion},
              searches,
              candidate,
              selection,
              rejected,
              clicked,
              routeOutcome,
              arrived,
              stagingApproaches,
              npcTravelDuringInputAndRoute: Math.hypot(arrived.npc.x - setup.npc.x, arrived.npc.z - setup.npc.z),
              npcTravelDuringRoute: Math.hypot(arrived.npc.x - clicked.npc.x, arrived.npc.z - clicked.npc.z)
            }
          };
        }
      }
    }
    if (!candidates.length && searches >= 6 && stagingAttempts < 3) {
      // A normal talk arrival can legitimately be farther away than the entire
      // final-approach length budget. Walk to a real intermediate ground point
      // outside the immediate interaction radius, then recompute the unchanged
      // short-path candidates from the new actual player/NPC positions.
      const stagingCandidates = [];
      for (const radius of [1.35, 1.5, 1.65]) {
        for (let angleIndex = 0; angleIndex < 16; angleIndex += 1) {
          const angle = angleIndex * Math.PI / 8;
          const requestedPoint = {
            x: setup.npc.x + Math.cos(angle) * radius,
            z: setup.npc.z + Math.sin(angle) * radius
          };
          const route = auroraNavigator.plan(setup.player, requestedPoint);
          if (route.status !== 'ok') continue;
          let length = 0;
          for (let part = 1; part < route.path.length; part += 1) {
            length += Math.hypot(route.path[part].x - route.path[part - 1].x, route.path[part].z - route.path[part - 1].z);
          }
          const destinationDistance = Math.hypot(route.destination.x - setup.npc.x, route.destination.z - setup.npc.z);
          if (destinationDistance < 1.2 || destinationDistance > 1.8 || length < 0.05 || length > 4) continue;
          stagingCandidates.push({point: route.destination, length, radius, angleIndex, path: route.path, destinationDistance});
        }
      }
      stagingCandidates.sort((left, right) => left.length - right.length || left.destinationDistance - right.destinationDistance);
      const staging = stagingCandidates[0];
      lastStagingCandidate = staging ? {
        point: staging.point, length: staging.length, radius: staging.radius,
        angleIndex: staging.angleIndex, destinationDistance: staging.destinationDistance
      } : null;
      if (staging) {
        stagingAttempts += 1;
        try {
          await clickAuroraGround(staging.point, {requireClear: true, cameraAlreadyStable: true});
        } catch (error) {
          rejected.push({kind: 'staging', setupTick: setup.tick, candidate: lastStagingCandidate, error: String(error.message || error)});
          if (rejected.length > 12) rejected.shift();
          await page.waitForTimeout(50);
          continue;
        }
        const clicked = await readAuroraApproachSnapshot();
        const beforeRequestId = Math.max(
          setup.navigation.lastRoute?.requestId || 0,
          setup.navigation.lastEvent?.requestId || 0
        );
        const groundRequestId = clicked.navigation.lastRoute?.requestId;
        const startedGroundRoute = groundRequestId > beforeRequestId;
        const lastEvent = clicked.navigation.lastEvent;
        const immediateInteraction = lastEvent?.type === 'arrived' &&
          lastEvent.targetKey === 'aurora_talk' && lastEvent.requestId > beforeRequestId;
        if (!startedGroundRoute && !immediateInteraction) {
          rejected.push({kind: 'staging', setupTick: setup.tick, candidate: lastStagingCandidate, clicked,
            error: 'staging click produced neither a new route nor an immediate interaction'});
          if (rejected.length > 12) rejected.shift();
          await page.waitForTimeout(50);
          continue;
        }
        let arrived = clicked;
        let routeOutcome = null;
        if (startedGroundRoute) {
          routeOutcome = await waitForAuroraRouteOutcome(groundRequestId);
          if (routeOutcome.event.type === 'unreachable') {
            rejected.push({kind: 'staging', setupTick: setup.tick, candidate: lastStagingCandidate,
              clicked, routeOutcome, error: 'staging route became unreachable'});
            if (rejected.length > 12) rejected.shift();
            await page.waitForTimeout(50);
            continue;
          }
          arrived = await readAuroraApproachSnapshot();
          await waitForAuroraCameraStable();
        }
        stagingApproaches.push({
          setupTick: setup.tick,
          candidate: lastStagingCandidate,
          clicked,
          routeOutcome,
          arrived,
          inputOutcome: startedGroundRoute ? 'staging_ground_route_arrived' : 'staging_immediate_npc_interaction'
        });
        continue;
      }
    }
    await page.waitForTimeout(50);
    assert.ok(Date.now() - startedAt < 20000,
      `no short walkable immediate-interaction route appeared: ${JSON.stringify({initialSetup, setup, searches, lastCandidates, lastStagingCandidate, stagingAttempts, stagingApproaches, rejected})}`);
  } while (true);
}
async function navigateFromPanel(selector, targetKey, predicate) {
  await page.locator(selector).click();
  await waitForArrival(targetKey);
  try {
    await wait(predicate);
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      player: window.__gameTest.getPlayer(),
      navigation: window.__gameTest.getAuroraNavigation(),
      life: window.__gameTest.getState().aurora.life,
      dialogue: window.__gameTest.getState().aurora.npc.dialogue
    }));
    throw new Error(`${selector} arrival did not produce its action: ${JSON.stringify(diagnostic)}`, {cause: error});
  }
}
async function screenshot(name) {
  const path = resolve(output, `${name}${suffix}.png`);
  await page.screenshot({path});
  report.screenshots[`${name}${suffix}`] = {
    path: workspacePath(path),
    sha256: createHash('sha256').update(readFileSync(path)).digest('hex'),
    bytes: statSync(path).size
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
      const timer = setTimeout(() => finish(new Error('Aurora video did not reach ended within 60 seconds')), 60000);
      function finish(error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {rejectPlayback(error); return;}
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
      media.addEventListener('error', () => finish(new Error(media.error?.message || 'Aurora video decode error')));
      media.playbackRate = 4;
      media.play().catch(error => finish(error));
    }));
  } finally {
    await verificationContext.close();
  }
}

try {
  const startupStartedAt = Date.now();
  await page.goto(auroraUrl, {waitUntil: 'domcontentloaded'});
  const domContentLoadedMs = Date.now() - startupStartedAt;
  await wait(() => window.__gameReady === true);
  const gameReadyMs = Date.now() - startupStartedAt;
  await wait(() => window.__gameTest.getAuroraProjection().playerAssetLoaded === true);
  report.observations.startup = {
    domContentLoadedMs,
    gameReadyMs,
    playerAssetReadyMs: Date.now() - startupStartedAt,
    timeoutMs: 30000,
    resources: await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(item => /(?:world_worker|linlan-(?:life|research)|player-traveler)/.test(item.name))
      .map(item => ({name: item.name, duration_ms: item.duration, encodedBodySize: item.encodedBodySize, decodedBodySize: item.decodedBodySize})))
  };
  let current = await state();
  let view = await projection();
  check('AURORA-BROWSER-001', 'Aurora opens on a visible third-person living place with a compact welcome instead of a blocking drawer', current.experience === 'aurora' && current.mode === 'business' &&
    view.experience === 'aurora' && view.visible && !view.ui.open && view.ui.welcomeVisible && await page.locator('#aurora-panel').isHidden() &&
    await page.locator('#aurora-welcome').isVisible() && (await page.locator('#brand-title').textContent()).includes('林间居所') &&
    view.characterOutfit === 'new_chinese_life' && view.ui.portraitOutfit === 'new_chinese_life' &&
    (await page.evaluate(() => window.__gameTest.getCameraState())).view === 'third' &&
    await page.evaluate(() => document.querySelector('#aurora-welcome-portrait').complete && document.querySelector('#aurora-welcome-portrait').naturalWidth > 0), view);
  check('AURORA-BROWSER-002', 'other business presentations do not intrude into the initial Aurora home', await page.locator('#rover-panel').isHidden() &&
    await page.locator('#business-panel').isHidden() && await page.locator('.resources').isHidden() && await page.locator('.mission').isHidden());
  const playerAssetRequests = await page.evaluate(() => performance.getEntriesByType('resource')
    .filter(item => /player-traveler(?:-[A-Za-z0-9_-]+)?\.webp/.test(item.name))
    .map(item => ({name: item.name, encodedBodySize: item.encodedBodySize, decodedBodySize: item.decodedBodySize})));
  report.observations.playerArt = {
    assetId: view.playerAssetId,
    imageSize: view.playerImageSize,
    worldSize: view.playerWorldSize,
    footClearance: view.playerFootClearance,
    requests: playerAssetRequests
  };
  check('AURORA-BROWSER-B1-009', 'the formal visiting-researcher WebP loads once with the expected identity, world scale and grounded feet', view.playerCharacterId === 'player' &&
    view.playerOutfitId === 'visiting_researcher' && view.playerAssetId === 'player-traveler-v1-original-fictional-adult' &&
    view.playerAssetLoaded && !view.playerAssetLoadError && view.playerImageSize[0] === 524 && view.playerImageSize[1] === 1492 &&
    Math.abs(view.playerWorldSize[1] - 2.04) < 0.001 && view.playerWorldSize[0] > 0.65 && view.playerWorldSize[0] < 0.8 &&
    view.playerFootClearance > 0 && view.playerFootClearance < 0.05 && view.waterRippleCount === 3 &&
    playerAssetRequests.length === 1 && playerAssetRequests[0].encodedBodySize > 0 &&
    /\/player-traveler(?:-[A-Za-z0-9_-]+)?\.webp$/.test(new URL(playerAssetRequests[0].name).pathname), report.observations.playerArt);
  await screenshot('aurora-entry');

  const playerBeforeUi = await playerPosition();
  await page.locator('#aurora-welcome-dismiss').click();
  await page.waitForTimeout(180);
  const afterWelcomeUi = await navigation();
  check('AURORA-BROWSER-B1-001', 'welcome UI input stays isolated from the world canvas', afterWelcomeUi.gestures.taps === 0 &&
    JSON.stringify(await playerPosition()) === JSON.stringify(playerBeforeUi) && await page.locator('#aurora-welcome').isHidden());

  const tickBeforeGround = (await state()).tick;
  await clickAuroraGround({x: 3, z: 4.2});
  await wait(() => window.__gameTest.getAuroraNavigation().events.some(event => event.type === 'route_started'));
  await waitForArrival();
  const groundNavigation = await navigation();
  const groundPlayer = await playerPosition();
  check('AURORA-BROWSER-B1-002', 'a real canvas click follows a path frame by frame and reaches the projected destination', groundNavigation.gestures.taps === 1 &&
    groundNavigation.events.some(event => event.type === 'route_started' && event.pathPoints > 1) &&
    groundNavigation.events.some(event => event.type === 'arrived') && groundNavigation.destination &&
    Math.hypot(groundPlayer[0] - groundNavigation.destination.x, groundPlayer[2] - groundNavigation.destination.z) < 0.06 &&
    (await state()).tick > tickBeforeGround && !(await projection()).navigationMarkerVisible, {navigation: groundNavigation, player: groundPlayer});
  await screenshot('aurora-ground-arrived');

  // Form a genuinely distant starting point through an ordinary life action.
  // The indoor rest chair is far from Lin Lan's natural walking route; the
  // outdoor overlook is visited later so both life activities still run once.
  // This only reorders real player input and read-only observation; it never
  // selects an NPC activity, teleports the player or writes Aurora state.
  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  await navigateFromPanel('#aurora-rest', 'aurora_rest', () => window.__gameTest.getState().aurora.life.restCount === 1);
  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'offered');
  let researchActivityObservation;
  try {
    researchActivityObservation = await waitForValue(() => {
      const snapshot = window.__gameTest.getState();
      const npc = snapshot.aurora.npc;
      if (!(npc.activityId === 'walking' && npc.activityElapsedTicks < 12)) return false;
      const currentView = window.__gameTest.getAuroraProjection();
      if (!(currentView.characterOutfit === 'research_work' && currentView.researchOutfitVisible &&
        !currentView.lifeOutfitVisible && currentView.ui.portraitOutfit === 'research_work')) return false;
      return {tick: snapshot.tick, npc: structuredClone(npc), view: currentView};
    }, null, 40000);
  } catch (error) {
    report.observations.researchActivityFailure = await page.evaluate(() => ({
      tick: window.__gameTest.getState().tick,
      npc: structuredClone(window.__gameTest.getState().aurora.npc),
      drafts: structuredClone(window.__gameTest.getState().aurora.ownGoal.drafts),
      invitation: structuredClone(window.__gameTest.getState().aurora.invitation),
      view: window.__gameTest.getAuroraProjection()
    }));
    throw error;
  }
  const researchActivityView = researchActivityObservation.view;
  report.observations.researchActivity = {
    tick: researchActivityObservation.tick,
    npc: researchActivityObservation.npc
  };
  await screenshot('aurora-field-notes');
  const replansBeforeInvitation = (await navigation()).replans;
  const teaInvitation = (await state()).aurora.invitation;
  const memoriesBeforeTea = (await state()).aurora.sharedMemories.length;
  await prepareAuroraSettlingObservation();
  const [settlingObservation] = await Promise.all([
    waitForValue(() => window.__auroraSettlingObservation || false, null, 30000, 10),
    clickRenderedElement('#aurora-accept')
  ]);
  const dynamicNavigation = settlingObservation.navigation;
  check('AURORA-BROWSER-B1-007', 'approaching the autonomous moving Lin Lan replans instead of walking to a stale coordinate', dynamicNavigation.replans > replansBeforeInvitation &&
    dynamicNavigation.events.some(event => event.type === 'replanned' && event.targetKey === 'aurora_talk') &&
    dynamicNavigation.events.some(event => event.type === 'arrived' && event.targetKey === 'aurora_talk'), {before: replansBeforeInvitation, after: dynamicNavigation.replans, events: dynamicNavigation.events.filter(event => event.targetKey === 'aurora_talk')});
  const encounterView = settlingObservation.encounterView;
  // Her autonomous schedule may advance while the player walks and screenshots
  // are encoded. Verify the close-up against the same atomic NPC snapshot rather
  // than freezing her in research clothing for a later assertion.
  const encounterExpectsResearch = settlingObservation.state.aurora.npc.activityId === 'walking';
  const expectedPortraitPattern = encounterExpectsResearch
    ? /\/linlan-research(?:-[A-Za-z0-9_-]+)?\.webp$/
    : /\/linlan-life(?:-[A-Za-z0-9_-]+)?\.webp$/;
  check('AURORA-BROWSER-B1-008', 'autonomous field-note activity selects research clothing and arrival opens the same character in close-up',
    researchActivityView.characterOutfit === 'research_work' && researchActivityView.researchOutfitVisible &&
    !researchActivityView.lifeOutfitVisible && researchActivityView.ui.portraitOutfit === 'research_work' &&
    encounterView.characterOutfit === (encounterExpectsResearch ? 'research_work' : 'new_chinese_life') &&
    encounterView.researchOutfitVisible === encounterExpectsResearch &&
    encounterView.lifeOutfitVisible === !encounterExpectsResearch &&
    encounterView.ui.portraitOutfit === (encounterExpectsResearch ? 'research_work' : 'new_chinese_life') &&
    encounterView.characterAssetId === (encounterExpectsResearch
      ? 'linlan-research-v1-original-fictional-adult' : 'linlan-life-v1-original-fictional-adult') &&
    expectedPortraitPattern.test(new URL(encounterView.ui.portraitAsset).pathname) &&
    encounterView.ui.encounter && encounterView.ui.open &&
    settlingObservation.portraitVisible && settlingObservation.portraitLoaded,
    {researchActivityView, encounterActivityId: settlingObservation.state.aurora.npc.activityId, encounterView,
      portraitVisible: settlingObservation.portraitVisible, portraitLoaded: settlingObservation.portraitLoaded});
  await screenshot('aurora-encounter');

  current = settlingObservation.state;
  check('AURORA-BROWSER-B2-001', 'accepting an invitation only starts settling and cannot immediately create a shared memory or extra tea', current.aurora.invitation.status === 'settling' &&
    current.aurora.invitation.id === teaInvitation.id && current.aurora.life.teaCount === 0 &&
    current.aurora.sharedMemories.length === memoriesBeforeTea &&
    !current.aurora.sharedMemories.some(memory => memory.activityId === teaInvitation.id) &&
    settlingObservation.sharedProgress.includes('尚未写入共同记忆'));
  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'awaiting_choice' &&
    window.__gameTest.getAuroraProjection().ui.sharedChoicesVisible);
  check('AURORA-BROWSER-B2-002', 'the settled activity presents real player choices instead of completing on acceptance', await page.locator('#aurora-choose-chat').isVisible() &&
    await page.locator('#aurora-choose-quiet').isVisible() && await page.locator('#aurora-choose-page').isHidden() &&
    (await state()).aurora.life.teaCount === 0);
  await page.locator('#aurora-choose-chat').click();
  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'together');
  current = await state();
  check('AURORA-BROWSER-B2-003', 'choosing conversation starts time together without writing its memory early', current.aurora.invitation.choice === 'chat' &&
    current.aurora.life.teaCount === 0 && !current.aurora.sharedMemories.some(memory => memory.activityId === teaInvitation.id));
  await wait(id => {
    const aurora = window.__gameTest.getState().aurora;
    return aurora.invitation.status === 'completed' && aurora.sharedMemories.some(memory => memory.activityId === id);
  }, teaInvitation.id);
  await page.locator('#aurora-talk').click();
  await wait(() => window.__gameTest.getState().aurora.events.some(event => event.type === 'linlan_boundary_asserted'));
  current = await state();
  const acceptedEvent = current.aurora.events.find(event => event.type === 'aurora_accept_invitation' && event.activityId === teaInvitation.id);
  const offeredEvent = current.aurora.events.find(event => event.type === 'linlan_tea_invited' && event.invitationId === teaInvitation.id);
  check('AURORA-BROWSER-004', 'a chosen shared activity completes one cited memory and a quiet boundary is not punished', current.aurora.life.teaCount === 1 &&
    current.aurora.sharedMemories.filter(memory => memory.activityId === teaInvitation.id).length === 1 &&
    current.aurora.sharedMemories.some(memory => memory.activityId === teaInvitation.id && memory.choice === 'chat' && memory.sourceEventIds.includes(acceptedEvent?.event_id)) &&
    acceptedEvent?.causal_event_ids.includes(offeredEvent?.event_id) && current.aurora.events.some(event =>
      event.type === 'linlan_boundary_asserted' && event.playerPunished === false) && current.aurora.ownGoal.playerMayCompleteForHer === false);
  await page.keyboard.press('KeyK');
  await wait(() => !window.__gameTest.getAuroraProjection().ui.open);


  await clickAuroraGround({x: 6, z: 1.6});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'moving');
  await clickAuroraGround({x: 0.2, z: 3.8});
  await wait(() => window.__gameTest.getAuroraNavigation().events.some(event => event.type === 'target_replaced'));
  await page.keyboard.press('Escape');
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'idle');
  const escapePlayer = await playerPosition();
  await page.waitForTimeout(220);
  const escapeNavigation = await navigation();
  check('AURORA-BROWSER-B1-003', 'a second click replaces the active destination and Escape stops actual movement', escapeNavigation.events.some(event => event.type === 'target_replaced') &&
    escapeNavigation.events.some(event => event.type === 'cancelled') && escapeNavigation.gestures.cancels >= 1 &&
    JSON.stringify(await playerPosition()) === JSON.stringify(escapePlayer), escapeNavigation);

  await clickAuroraGround({x: 5.8, z: 3.8});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'moving');
  const tapsBeforeRightClick = (await navigation()).gestures.taps;
  const rightClickPoint = await page.evaluate(() => window.__gameTest.getAuroraGroundScreenPosition({x: 5.8, z: 3.8}));
  await page.mouse.click(rightClickPoint.x, rightClickPoint.y, {button: 'right'});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'idle');
  const rightClickNavigation = await navigation();
  check('AURORA-BROWSER-B1-004', 'right click cancels a route without emitting a movement tap', rightClickNavigation.gestures.cancels >= 2 &&
    rightClickNavigation.gestures.taps === tapsBeforeRightClick && rightClickNavigation.events.filter(event => event.type === 'cancelled').length >= 2, rightClickNavigation.gestures);

  const beforeBlocked = await playerPosition();
  await clickAuroraGround({x: 7.3, z: 4.75});
  await wait(() => window.__gameTest.getAuroraNavigation().status === 'unreachable');
  const blockedNavigation = await navigation();
  check('AURORA-BROWSER-B1-005', 'clicking blocked rail ground reports unreachable without teleporting or truncating collision checks', blockedNavigation.failureReason === 'no_walkable_approach' &&
    blockedNavigation.events.some(event => event.type === 'unreachable') && JSON.stringify(await playerPosition()) === JSON.stringify(beforeBlocked), blockedNavigation);
  await screenshot('aurora-unreachable');

  const cameraBeforeDrag = await page.evaluate(() => window.__gameTest.getCameraState());
  const tapsBeforeDrag = (await navigation()).gestures.taps;
  const playerBeforeDrag = await playerPosition();
  await page.mouse.move(760, 400);
  await page.mouse.down();
  await page.mouse.move(870, 452, {steps: 8});
  await page.mouse.up();
  try {
    await wait(yaw => Math.abs(window.__gameTest.getCameraState().orbitYaw - yaw) > 0.2, cameraBeforeDrag.orbitYaw);
  } catch (error) {
    report.observations.cameraDragFailure = await page.evaluate(({x, y}) => ({
      camera: window.__gameTest.getCameraState(),
      navigation: window.__gameTest.getAuroraNavigation(),
      hit: (() => {
        const element = document.elementFromPoint(x, y);
        return {tag: element?.tagName || null, id: element?.id || null, className: element?.className || null};
      })(),
      canvasPointerEvents: getComputedStyle(document.querySelector('#world')).pointerEvents
    }), {x: 760, y: 400});
    throw error;
  }
  const cameraAfterDrag = await page.evaluate(() => window.__gameTest.getCameraState());
  const dragNavigation = await navigation();
  const distanceBeforeWheel = cameraAfterDrag.distance;
  await page.mouse.wheel(0, -240);
  await wait(distance => window.__gameTest.getCameraState().distance < distance - 0.5, distanceBeforeWheel);
  const cameraAfterWheel = await page.evaluate(() => window.__gameTest.getCameraState());
  await page.keyboard.press('KeyV');
  await wait(() => {
    const camera = window.__gameTest.getCameraState();
    return camera.orbitYaw === 0 && camera.orbitPitch === 0.52 && camera.distance === 8.4;
  });
  check('AURORA-BROWSER-B1-006', 'drag orbits, wheel zooms, V resets, and neither gesture creates a fake tap or player motion', dragNavigation.gestures.drags >= 1 &&
    dragNavigation.gestures.taps === tapsBeforeDrag && Math.abs(cameraAfterDrag.orbitYaw - cameraBeforeDrag.orbitYaw) > 0.2 &&
    cameraAfterWheel.distance < distanceBeforeWheel && JSON.stringify(await playerPosition()) === JSON.stringify(playerBeforeDrag) &&
    (await page.evaluate(() => window.__gameTest.getCameraState())).view === 'third', {before: cameraBeforeDrag, afterDrag: cameraAfterDrag, afterWheel: cameraAfterWheel, gestures: dragNavigation.gestures});

  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  await navigateFromPanel('#aurora-tea', 'aurora_tea', () => window.__gameTest.getState().aurora.life.teaCount === 2);
  await navigateFromPanel('#aurora-plant', 'aurora_plant', () => window.__gameTest.getState().aurora.life.plantCareCount === 1);
  await navigateFromPanel('#aurora-light', 'aurora_light', () => window.__gameTest.getState().aurora.life.light === 'bright');
  await navigateFromPanel('#aurora-garden', 'aurora_garden', () => window.__gameTest.getState().aurora.life.gardenVisits === 1);
  await navigateFromPanel('#aurora-overlook', 'aurora_overlook', () => window.__gameTest.getState().aurora.life.breezeMoments === 1);
  current = await state();
  check('AURORA-BROWSER-003', 'panel choices walk to each real facility before performing life activities without starting research', current.aurora.research.heard === false &&
    current.aurora.life.teaCount === 2 && current.aurora.life.plantCareCount === 1 && current.aurora.life.restCount === 1 &&
    current.aurora.life.gardenVisits === 1 && current.aurora.life.breezeMoments === 1 && current.aurora.life.light === 'bright' &&
    current.aurora.sharedMemories.length >= 6 && current.aurora.creation.installed === false &&
    (await navigation()).events.filter(event => event.type === 'arrived').length >= 7);
  await screenshot('aurora-life');

  await page.locator('#aurora-listen').click();
  await wait(() => window.__gameTest.getState().aurora.research.heard && window.__gameTest.getAuroraProjection().ui.activeTab === 'research');
  await page.locator('#aurora-hypothesis').fill('浏览器纵切片：原请求迟到且仍追加时，新请求 ID 会重复同一语义键。');
  await page.locator('#aurora-run').click();
  await wait(() => window.__gameTest.getState().aurora.research.selectedExperimentId && window.__gameTest.getAuroraProjection().ui.renderedEvents > 0);
  current = await state();
  const selected = current.aurora.research.records.find(record => record.experiment.experimentId === current.aurora.research.selectedExperimentId);
  view = await projection();
  check('AURORA-BROWSER-005', 'research UI renders metrics and event streams from the actual Worker record', selected?.experiment.worlds.A.metrics.appendSideEffects === 2 &&
    selected?.experiment.worlds.B.metrics.appendSideEffects === 1 && selected?.experiment.worlds.B.metrics.unknownOutcomes === 1 &&
    selected?.experiment.comparison.naiveReplaySafetyClaimFalsified === true && selected?.hypothesis.includes('浏览器纵切片') &&
    view.ui.renderedEvents === selected.experiment.worlds.A.events.length + selected.experiment.worlds.B.events.length &&
    (await page.locator('#aurora-a-effects').textContent()).startsWith('2') && (await page.locator('#aurora-b-effects').textContent()).startsWith('1'));
  check('AURORA-BROWSER-006', 'research UI keeps V4.0 document review separate from unexecuted engineering acceptance', selected?.experiment.v4Reviewed === true &&
    selected?.experiment.v4DocumentReview.status === 'complete_static_review' && selected?.experiment.v4DocumentReview.engineeringAcceptanceExecuted === false &&
    selected?.experiment.guestToolExecutorExecuted === false && (await page.locator('.aurora-boundary').textContent()).includes('工程验收未执行'));
  await screenshot('aurora-research');

  await page.locator('#aurora-source').click();
  await wait(() => window.__gameTest.isSourceOpen());
  await wait(() => !document.querySelector('.source-navigator-status')?.textContent.includes('正在读取'));
  const sourceStatus = await page.locator('.source-navigator-status').textContent();
  const sourceError = await page.locator('.source-navigator-overlay').getAttribute('data-local-evidence-error');
  const sourceButtons = page.locator('.source-navigator-sources [data-source-id]');
  const sourceCount = await sourceButtons.count();
  const sourceTitle = await page.locator('#source-navigator-title').textContent();
  const sourceEvidence = await page.locator('.source-navigator-evidence').textContent();
  check('AURORA-BROWSER-007', 'Source Navigator preserves Aurora evidence classes in local and public modes', sourceTitle.includes('AURORA-K-GUEST-ARCHIVE-001') &&
    sourceEvidence.includes('simulation_model') && sourceEvidence.includes('static_source_inspection') &&
    (publicStatic
      ? sourceStatus.includes('公开静态说明') && sourceCount === 0 && sourceError !== 'true'
      : sourceError === 'false' && sourceStatus.includes('已登记') && sourceCount > 0),
    {publicStatic, sourceStatus, sourceError, sourceCount});
  if (publicStatic) {
    check('AURORA-BROWSER-008', 'public Source Navigator withholds internal source locations and content', sourceCount === 0 &&
      report.source_content_requests.length === 0 && await page.locator('.source-navigator-viewer pre:visible').count() === 0,
      {sourceContentRequests: report.source_content_requests, sourceCount});
  } else if (sourceCount > 0) {
    await sourceButtons.first().click();
    await page.locator('.source-navigator-viewer pre').waitFor({state: 'visible', timeout: 10000});
    check('AURORA-BROWSER-008', 'registered source content passes current hash validation and is readable', (await page.locator('.source-navigator-viewer').textContent()).includes('SHA-256') &&
      (await page.locator('.source-navigator-viewer pre').textContent()).length > 40);
  } else {
    check('AURORA-BROWSER-008', 'registered source content passes current hash validation and is readable', false, {sourceStatus, sourceError});
  }
  await page.keyboard.press('Escape');
  await wait(() => !window.__gameTest.isSourceOpen());
  check('AURORA-BROWSER-009', 'Escape closes only Source Navigator and restores focus inside the Aurora panel', await page.locator('#aurora-panel').isVisible() &&
    await page.evaluate(() => document.querySelector('#aurora-panel').contains(document.activeElement)));

  // The longer point-to-move journey may arrive here after the stock has
  // already filled and all deliveries have finished. Recover through the real
  // UI and walking route, then let natural production recreate the transient
  // holding + in-flight precondition. Never write remote state in this test.
  const transportPrecondition = await state();
  if (transportPrecondition.remote.stock >= 4 && transportPrecondition.remote.in_transit === 0) {
    await page.locator('#aurora-tab-shelf').click();
    await page.locator('#aurora-collect').click();
    await waitForArrival('aurora_remote');
    await wait(() => window.__gameTest.getState().remote.stock === 0);
    await page.locator('#aurora-tab-research').click();
  }
  await page.locator('#aurora-tab-moment').click();
  // Wait for natural drafts and transport before approaching. Then verify the
  // arrival itself: Lin Lan may legitimately start walking while the player
  // approaches, so retry the ordinary UI route in her next stationary window.
  await wait(() => {
    const currentState = window.__gameTest.getState();
    const remote = currentState.remote;
    const threshold = currentState.aurora.creation.stockHoldThreshold;
    return currentState.aurora.npc.activityId !== 'walking' &&
      remote.stock >= threshold && remote.stock < remote.stock_capacity &&
      remote.in_transit > 0 && remote.transport_progress_s <= remote.travel_time_s - 1 &&
      currentState.aurora.ownGoal.drafts.length >= 2;
  }, null, 40000);
  let installApproach = null;
  report.observations.installApproaches = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await page.locator('#aurora-tab-moment').click();
    const beforeTalkRequestId = await page.evaluate(() => {
      const events = window.__gameTest.getAuroraNavigation().events;
      return events.length ? events[events.length - 1].requestId : 0;
    });
    await page.locator('#aurora-talk').click();
    // An autonomous resident can temporarily have no legal approach. Observe
    // this request's actual outcome instead of waiting forever for an arrival
    // event that the production navigator has already ruled out.
    const talkOutcome = await waitForValue(({targetKey, beforeRequestId}) => {
      const current = window.__gameTest.getAuroraNavigation();
      const event = [...current.events].reverse().find(item => item.requestId > beforeRequestId &&
        (item.type === 'unreachable' || (item.type === 'arrived' && item.targetKey === targetKey)));
      if (!event) return false;
      return {
        event: structuredClone(event),
        navigation: {
          status: current.status,
          targetKey: current.targetKey,
          destination: current.destination,
          failureReason: current.failureReason
        }
      };
    }, {targetKey: 'aurora_talk', beforeRequestId: beforeTalkRequestId}, 30000, 10);
    installApproach = await readAuroraApproachSnapshot();
    report.observations.installApproaches.push({
      tick: installApproach.tick,
      activityId: installApproach.activityId,
      activityElapsedTicks: installApproach.activityElapsedTicks,
      distance: installApproach.distance,
      operation: talkOutcome.event.type === 'arrived' ? 'talk_arrival' : 'talk_unreachable',
      talkOutcome
    });
    if (talkOutcome.event.type === 'unreachable' || installApproach.distance > AURORA_INSTALL_TEST_DISTANCE) {
      installApproach = await moveWithinAuroraInteractionDistance();
      report.observations.installApproaches.push({...installApproach, operation: 'close_ground_arrival'});
    }
    if (installApproach.distance <= AURORA_INSTALL_TEST_DISTANCE) break;
  }
  assert.ok(installApproach.distance <= AURORA_INSTALL_TEST_DISTANCE,
    `installation requires a real immediate-interaction approach with margin: ${JSON.stringify(report.observations.installApproaches)}`);
  await clickRenderedElement('#aurora-tab-research');
  const firstRequestId = 'archive-linlan-field-note-001';
  const secondRequestId = 'archive-linlan-field-note-002';
  // The research view remains live while the panel scrolls. Resolve the current
  // install button once and send real mouse input instead of letting locator
  // actionability retries consume Lin Lan's stationary activity window.
  const installPoint = await page.evaluate(() => {
    const button = document.querySelector('#aurora-install');
    if (!(button instanceof HTMLButtonElement) || button.disabled) throw new Error('install button is not enabled');
    button.scrollIntoView({block: 'center', inline: 'nearest', behavior: 'instant'});
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    if (!(rect.width > 0 && rect.height > 0 && (hit === button || button.contains(hit)))) {
      throw new Error(`install button has no clear viewport point: ${hit?.outerHTML?.slice(0, 180) || 'no hit target'}`);
    }
    return {x, y};
  });
  await prepareAuroraArchiveObservation(secondRequestId);
  await prepareAuroraHoldingObservation();
  const installationPreparation = settlePreparation(prepareAuroraInstallationAndCancellation(firstRequestId, secondRequestId));
  await page.mouse.click(installPoint.x, installPoint.y);
  const {installationObservation, cancelPoint} = await resolvePreparation(installationPreparation);
  const installedTick = installationObservation.state.tick;
  const assistancePreparation = settlePreparation(prepareAuroraAssistanceAfterCancellation(firstRequestId, secondRequestId));
  current = installationObservation.state;
  view = installationObservation.view;
  check('AURORA-BROWSER-010', 'creation submits visible bounded work without using the installation flag to create a page', current.aurora.journalPages.length === 0 &&
    current.aurora.scheduler.tasks.length >= 2 && current.aurora.ownGoal.drafts.every(draft => draft.requestId) &&
    current.aurora.creation.sourceExperimentId === current.aurora.research.selectedExperimentId && view.archiverVisible && !view.archivedPageVisible &&
    view.ui.renderedPages === 0 && view.ui.renderedDrafts >= 2 && installationObservation.renderedDraftCards >= 2);
  // The pending, actual-target and following-running observers were armed before
  // this real mouse click; no button handler or synthetic business event is invoked.
  await page.mouse.click(cancelPoint.x, cancelPoint.y);
  const actualClick = await page.evaluate(() => window.__auroraCancellationActualClick);
  report.observations.cancelInput = {
    point: {x: cancelPoint.x, y: cancelPoint.y},
    before: cancelPoint.before,
    actualClick
  };
  assert.ok(actualClick?.requestId === firstRequestId,
    `real cancellation click changed target during DOM replacement: ${JSON.stringify(report.observations.cancelInput)}`);
  assert.ok(actualClick.distance <= 1.15,
    `cancellation must use the immediate interaction path: ${JSON.stringify(actualClick)}`);
  // Send the following real input as soon as its running layout is available.
  // The persisted observations are checked afterwards so CDP report work cannot
  // consume the untouched 12-tick task window.
  const {cancellationConfirmed, assistPoint} = await resolvePreparation(assistancePreparation);
  await page.mouse.click(assistPoint.x, assistPoint.y);
  const actualAssistanceClick = await page.evaluate(() => window.__auroraAssistanceActualClick);
  report.observations.assistInput = {point: {x: assistPoint.x, y: assistPoint.y}, before: assistPoint.before, actualClick: actualAssistanceClick};
  assert.ok(actualAssistanceClick?.noteId === 'linlan-field-note-002',
    `real assistance click changed target during DOM replacement: ${JSON.stringify(report.observations.assistInput)}`);
  const assistanceExecution = await waitForValue(
    () => window.__auroraAssistanceExecutionObservation || false, null, 30000, 10
  );
  report.observations.assistExecution = assistanceExecution;
  const assistanceNavigationEvents = assistanceExecution.navigation.events.filter(event =>
    event.requestId > actualAssistanceClick.navigationRequestId);
  const assistanceArrival = [...assistanceNavigationEvents].reverse().find(event =>
    event.type === 'arrived' && event.targetKey === 'aurora_talk');
  const assistanceRouteStarted = assistanceNavigationEvents.some(event =>
    event.type === 'route_started' && event.targetKey === 'aurora_talk');
  const executionEvent = assistanceExecution.event;
  const executionSchedulerEvent = assistanceExecution.schedulerEvent;
  const executionTask = assistanceExecution.task;
  const executionConditions = {
    arrived: Boolean(assistanceArrival),
    routedWhenRequired: actualAssistanceClick.distance <= 1.15 || assistanceRouteStarted,
    noUnreachable: !assistanceNavigationEvents.some(event => event.type === 'unreachable'),
    sameWorkerTick: assistanceExecution.tick === executionEvent.tick,
    withinInteractionRange: assistanceExecution.distance <= AURORA_TALK_INTERACTION_RANGE,
    runningAtExecution: executionEvent.taskStatus === 'running' && executionSchedulerEvent?.status === 'running' && executionTask?.status === 'running',
    originalRequestIdentity: executionEvent.requestId === secondRequestId && executionEvent.noteId === 'linlan-field-note-002' && executionTask?.requestId === secondRequestId,
    playerDeduplicated: executionEvent.origin === 'player' && executionEvent.deduplicated === true && executionEvent.newTaskCreated === false,
    schedulerAssistanceRecorded: executionSchedulerEvent?.type === 'request_deduplicated' &&
      executionSchedulerEvent.playerAssistanceRecorded === true && executionSchedulerEvent.newTaskCreated === false,
    uniqueTask: assistanceExecution.matchingTaskCount === 1 && executionTask?.playerAssisted === true
  };
  assert.ok(Object.values(executionConditions).every(Boolean),
    `assistance execution did not satisfy arrival/running/dedup conditions: ${JSON.stringify({
      conditions: executionConditions,
      input: report.observations.assistInput,
      execution: assistanceExecution
    })}`);
  const cancellationPendingObservation = await waitForValue(
    () => window.__auroraCancellationPendingObservation || false, null, 30000, 10
  );
  await waitForArrival('aurora_talk');
  const cancellationPending = cancellationPendingObservation.state.aurora.scheduler.tasks;
  check('AURORA-BROWSER-B2-004', 'running cancellation is visibly pending and keeps the conflicting desk occupied', cancellationPending.find(task => task.requestId === firstRequestId)?.status === 'cancel_requested' &&
    cancellationPending.find(task => task.requestId === secondRequestId)?.status === 'queued' &&
    cancellationPendingObservation.draftText.includes('仍占用书桌') && cancellationPendingObservation.pendingVisible);
  current = await state();
  check('AURORA-BROWSER-B2-005', 'assistance reuses the request identity and following work starts only after stop confirmation', current.aurora.scheduler.tasks.filter(task => task.requestId === secondRequestId).length === 1 &&
    current.aurora.scheduler.tasks.find(task => task.requestId === secondRequestId)?.playerAssisted &&
    !current.aurora.journalPages.some(page => page.sourceRequestId === firstRequestId) &&
    cancellationConfirmed.second.startedTick >= cancellationConfirmed.first.terminalTick,
  {cancellationConfirmed, executionTick: assistanceExecution.tick, conditions: executionConditions});

  // The recorder was armed before installation and captures the first rendered
  // completion in-page. A later CDP read only retrieves that immutable evidence;
  // it cannot accidentally judge this instant using the next autonomous page.
  const archived = await waitForValue(() => window.__auroraArchiveObservation || false, null, 30000, 10);
  view = archived.view;
  const archiveConditions = {
    sourceDraft: archived.page.sourceDraftId === 'linlan-field-note-002',
    sourceRequest: archived.page.sourceRequestId === secondRequestId,
    sourceExperiment: archived.page.sourceExperimentId === archived.selectedExperimentId,
    sourceSchedulerEvent: archived.page.sourceSchedulerEventId === archived.tasks.find(task => task.requestId === secondRequestId)?.terminalEventId,
    shelfVisible: view.archivedPageVisible,
    exactlyOneRenderedPage: view.ui.renderedPages === 1,
    citedPageVisible: archived.pageVisible,
    completionEventCited: archived.pageText.includes(archived.page.sourceSchedulerEventId)
  };
  check('AURORA-BROWSER-B2-006', 'only the assisted task completion creates a cited page in the panel and Three.js shelf', Object.values(archiveConditions).every(Boolean),
    {tick: archived.tick, conditions: archiveConditions, page: archived.page, invitation: archived.invitation, view, pageText: archived.pageText});

  await page.locator('#aurora-tab-moment').click();
  await prepareAuroraSettlingObservation();
  const [reviewSettlingState] = await Promise.all([
    waitForValue(() => window.__auroraSettlingObservation || false, null, 30000, 10),
    clickRenderedElement('#aurora-accept')
  ]);
  current = reviewSettlingState.state;
  check('AURORA-BROWSER-B2-007', 'journal review also requires settling before a player choice', current.aurora.invitation.kind === 'journal_review' &&
    current.aurora.invitation.id === archived.invitation.id && !current.aurora.sharedMemories.some(memory => memory.activityId === archived.invitation.id));
  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'awaiting_choice' &&
    window.__gameTest.getAuroraProjection().ui.sharedChoicesVisible);
  await page.locator('#aurora-choose-quiet').click();
  await wait(() => window.__gameTest.getState().aurora.invitation.status === 'together');
  current = await state();
  check('AURORA-BROWSER-B2-008', 'quiet company is an actual timed choice rather than an instant relationship reward', current.aurora.invitation.choice === 'quiet_company' &&
    current.aurora.invitation.completeTick > current.tick && !current.aurora.sharedMemories.some(memory => memory.activityId === archived.invitation.id));
  const reviewShared = await waitForValue(id => {
    const aurora = window.__gameTest.getState().aurora;
    if (aurora.invitation.status !== 'completed') return false;
    const memory = aurora.sharedMemories.find(item => item.activityId === id);
    if (!memory) return false;
    return {invitation: structuredClone(aurora.invitation), memory: structuredClone(memory), renderedMemories: document.querySelector('#aurora-memories').textContent};
  }, archived.invitation.id);
  check('AURORA-BROWSER-B2-009', 'completed journal review persists one memory citing the activity, choice, page and causal events', reviewShared.memory.choice === 'quiet_company' &&
    reviewShared.memory.sourcePageIds.includes(archived.page.pageId) && reviewShared.memory.sourceEventIds.includes(reviewShared.invitation.responseEventId) &&
    reviewShared.memory.sourceEventIds.includes(reviewShared.invitation.choiceEventId) && reviewShared.renderedMemories.includes(archived.page.pageId) &&
    reviewShared.renderedMemories.includes('quiet_company'));
  await page.locator('#aurora-tab-shelf').click();

  // Prefer the natural holding window recorded by the observer armed before
  // installation. If none occurred, use normal collection and real walking to
  // resume production, then arm the same read-only observer again. Never write
  // inventory, rewind transport or extend the business timing to fit the test.
  let holdingWindow = await page.evaluate(() => structuredClone(window.__auroraHoldingObservation || null));
  let holdingObservationSource = 'armed_before_installation';
  if (!holdingWindow) {
    holdingObservationSource = 'late_observer_after_normal_recovery';
    const holdingPrecondition = await state();
    report.observations.holdingPrecondition = {
      tick: holdingPrecondition.tick,
      remote: structuredClone(holdingPrecondition.remote)
    };
    if (holdingPrecondition.remote.production_holding &&
      (holdingPrecondition.remote.in_transit === 0 ||
        holdingPrecondition.remote.transport_progress_s > holdingPrecondition.remote.travel_time_s - 0.25)) {
      await page.locator('#aurora-collect').click();
      await waitForArrival('aurora_remote');
      await wait(() => {
        const remote = window.__gameTest.getState().remote;
        return remote.stock === 0 && !remote.production_holding;
      });
      const recovered = await state();
      report.observations.holdingRecovery = {
        before: report.observations.holdingPrecondition,
        after: {tick: recovered.tick, remote: structuredClone(recovered.remote)}
      };
    }
    await prepareAuroraHoldingObservation();
    try {
      holdingWindow = await waitForValue(() => window.__auroraHoldingObservation || false, null, 30000, 10);
    } catch (error) {
      report.observations.holdingPreconditionFailure = await page.evaluate(() => ({
        state: window.__gameTest.getState(),
        productionHolding: window.__gameTest.getAuroraProjection().productionHolding,
        transportHolding: document.querySelector('#aurora-transport-state')?.dataset.holding || null
      }));
      throw new Error(`holding precondition was not observed: ${JSON.stringify(report.observations.holdingPreconditionFailure)}`, {cause: error});
    }
  }
  const heldBeforeState = holdingWindow.before;
  const heldBefore = heldBeforeState.remote;
  const heldObservation = holdingWindow.observed;
  report.observations.holdingWindow = {source: holdingObservationSource, ...structuredClone(holdingWindow)};
  view = await projection();
  check('AURORA-BROWSER-011', 'holding freezes production while the same in-flight transport and world ticks continue', heldObservation.tick >= installedTick + 2 &&
    heldObservation.remote.production_holding && heldObservation.remote.producer_progress_s === heldBefore.producer_progress_s &&
    heldObservation.remote.transport_progress_s > heldBefore.transport_progress_s && heldObservation.productionHolding &&
    heldObservation.transportHolding === 'true', {before: heldBefore, observed: heldObservation, laterView: view.productionHolding});
  await screenshot('aurora-created');
  await screenshot('aurora-holding');

  // Collection now uses the same real point-to-move route as every other facility.
  // More stock may arrive while walking, so reconcile against the actual
  // collection feedback instead of the stale stock at button-click time.
  const beforeCollect = await state();
  await page.locator('#aurora-collect').click();
  let collection;
  try {
    collection = await waitForValue(previous => {
      const currentState = window.__gameTest.getState();
      const notice = document.querySelector('#notice');
      const match = notice?.dataset.kind === 'resource'
        ? notice.textContent.match(/居所运输台回收 (\d+) 单元库存，材料 \+(\d+)/) : null;
      if (!(currentState.remote.stock === 0 && currentState.resources.materials > previous.materials &&
        !currentState.remote.production_holding && match)) return false;
      return {
        state: structuredClone(currentState),
        delivered: Number(match[1]),
        materialGain: Number(match[2]),
        notice: notice.textContent
      };
    }, {materials: beforeCollect.resources.materials});
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      state: window.__gameTest.getState(),
      player: window.__gameTest.getPlayer(),
      navigation: window.__gameTest.getAuroraNavigation(),
      notice: {
        text: document.querySelector('#notice')?.textContent || '',
        kind: document.querySelector('#notice')?.dataset.kind || null,
        visible: document.querySelector('#notice')?.classList.contains('visible') || false
      }
    }));
    report.observations.collectionWaitFailure = diagnostic;
    throw new Error(`collection feedback was not observed: ${JSON.stringify(diagnostic)}`, {cause: error});
  }
  await waitForArrival('aurora_remote');
  const collected = collection.state;
  const player = await playerPosition();
  assert.ok(Math.hypot(player[0] - 4, player[2]) <= 1.66, `player did not reach Aurora transport: ${player}`);
  check('AURORA-BROWSER-012', 'point-to-move approach and panel collection reduce stock and grant model materials only after arrival', collected.remote.stock === 0 &&
    collection.materialGain === collected.resources.materials - beforeCollect.resources.materials &&
    collection.materialGain === collection.delivered * 3 && collection.delivered > 0 &&
    collected.remote.producer_progress_s >= beforeCollect.remote.producer_progress_s &&
    (await navigation()).events.some(event => event.type === 'arrived' && event.targetKey === 'aurora_remote'),
    {player, before: beforeCollect.remote, after: collected.remote, heldProgress: heldObservation.remote.producer_progress_s,
      delivered: collection.delivered, materialGain: collection.materialGain, notice: collection.notice});
  const resumed = await waitForValue(progress => {
    const snapshot = window.__gameTest.getState();
    if (!(snapshot.remote.producer_progress_s > progress)) return false;
    return {tick: snapshot.tick, remote: structuredClone(snapshot.remote)};
  }, collected.remote.producer_progress_s);
  check('AURORA-BROWSER-013', 'production resumes from the preserved progress after collection', resumed.tick > collected.tick &&
    !resumed.remote.production_holding && resumed.remote.producer_progress_s > collected.remote.producer_progress_s,
    {collected: {tick: collected.tick, remote: collected.remote}, resumed});

  await page.locator('#save').click();
  await wait(() => {
    try {return JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1'))?.aurora.creation.installed === true;} catch {return false;}
  });
  const beforeReload = await page.evaluate(() => ({
    live: structuredClone(window.__gameTest.getState()),
    saved: JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1')),
    view: structuredClone(window.__gameTest.getAuroraProjection())
  }));
  // The normal beforeunload handler saves once more during reload. Capture that
  // actual recovery input read-only before application code starts in the new
  // document; do not substitute the earlier manual-save snapshot for it.
  await page.addInitScript(() => {
    try {window.__auroraReloadInput = JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1'));}
    catch {window.__auroraReloadInput = null;}
    window.__auroraRestoredObservation = null;
    let active = true;
    const capture = () => {
      if (!active) return;
      if (window.__gameReady === true && window.__gameTest) {
        const current = window.__gameTest.getState();
        if (current.aurora.creation.installed) {
          window.__auroraRestoredObservation = {
            input: structuredClone(window.__auroraReloadInput),
            current: structuredClone(current),
            view: structuredClone(window.__gameTest.getAuroraProjection()),
            renderedPageIds: [...document.querySelectorAll('#aurora-pages [data-page-id]')].map(element => element.dataset.pageId)
          };
          active = false;
          return;
        }
      }
      requestAnimationFrame(capture);
    };
    setTimeout(() => {active = false;}, 30000);
    requestAnimationFrame(capture);
  });
  const experimentId = collected.aurora.research.selectedExperimentId;
  await page.reload({waitUntil: 'domcontentloaded'});
  const restored = await waitForValue(() => window.__auroraRestoredObservation || false, null, 30000, 10);
  current = restored.current;
  view = restored.view;
  const savedJournalPages = restored.input?.aurora?.journalPages || [];
  const restoredArchivedPage = current.aurora.journalPages.find(page => page.pageId === archived.page.pageId);
  const allSavedPagesPreserved = savedJournalPages.length > 0 &&
    current.aurora.journalPages.length === savedJournalPages.length &&
    savedJournalPages.every((page, index) => JSON.stringify(page) === JSON.stringify(current.aurora.journalPages[index]));
  const savedRenderedPageIds = savedJournalPages.map(page => page.pageId);
  const reloadConditions = {
    experience: current.experience === 'aurora',
    selectedExperiment: current.aurora.research.selectedExperimentId === experimentId,
    researchRecords: current.aurora.research.records.length > 0,
    allSavedPagesPreserved,
    archivedPageIdentity: restoredArchivedPage?.pageId === archived.page.pageId,
    archivedCompletionEvent: restoredArchivedPage?.sourceSchedulerEventId === archived.page.sourceSchedulerEventId,
    cancelledTask: current.aurora.scheduler.tasks.some(task => task.requestId === firstRequestId && task.status === 'cancelled'),
    cancelledDraft: current.aurora.ownGoal.drafts.some(draft => draft.noteId === 'linlan-field-note-001' && draft.status === 'cancelled'),
    citedSharedMemory: current.aurora.sharedMemories.some(memory => memory.activityId === archived.invitation.id && memory.sourcePageIds.includes(archived.page.pageId)),
    noRecoveryWarnings: current.aurora.recoveryWarnings.length === 0,
    visible: view.visible,
    archiverVisible: view.archiverVisible,
    archivedPageVisible: view.archivedPageVisible,
    panelClosed: !view.ui.open,
    welcomeVisible: view.ui.welcomeVisible,
    allSavedPagesRendered: view.ui.renderedPages === savedJournalPages.length &&
      JSON.stringify(restored.renderedPageIds) === JSON.stringify(savedRenderedPageIds)
  };
  const reloadEvidence = {
    manualSaveTick: beforeReload.saved.tick,
    beforeUnloadSaveTick: restored.input?.tick ?? null,
    restoredTick: current.tick,
    conditions: reloadConditions,
    beforeUnload: {
      journalPages: structuredClone(restored.input?.aurora?.journalPages || []),
      drafts: structuredClone(restored.input?.aurora?.ownGoal?.drafts || []),
      tasks: structuredClone(restored.input?.aurora?.scheduler?.tasks || []),
      sharedMemories: structuredClone(restored.input?.aurora?.sharedMemories || [])
    },
    restored: {
      selectedExperimentId: current.aurora.research.selectedExperimentId,
      researchRecordCount: current.aurora.research.records.length,
      journalPages: structuredClone(current.aurora.journalPages),
      drafts: structuredClone(current.aurora.ownGoal.drafts),
      tasks: structuredClone(current.aurora.scheduler.tasks),
      sharedMemories: structuredClone(current.aurora.sharedMemories),
      recoveryWarnings: structuredClone(current.aurora.recoveryWarnings),
      view: structuredClone(view),
      renderedPageIds: structuredClone(restored.renderedPageIds)
    }
  };
  report.observations.reloadRestore = reloadEvidence;
  check('AURORA-BROWSER-014', 'reload exactly restores every saved page, research, scheduled work, cancelled draft and cited shared memory', Object.values(reloadConditions).every(Boolean), reloadEvidence);
  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  await page.locator('#aurora-tab-shelf').click();
  await screenshot('aurora-restored');

  const tickBeforeTechnical = current.tick;
  const activityBeforeTechnical = current.aurora.npc.activityElapsedTicks;
  await page.evaluate(() => window.__gameTest.setWorldMode('technical_lab'));
  await wait(tick => window.__gameTest.getState().mode === 'technical_lab' && window.__gameTest.getState().tick >= tick + 5, tickBeforeTechnical);
  current = await state();
  check('AURORA-BROWSER-015', 'technical observation hides the home without pausing Aurora or the shared Worker', current.mode === 'technical_lab' &&
    current.tick >= tickBeforeTechnical + 5 && current.aurora.npc.activityElapsedTicks !== activityBeforeTechnical &&
    !(await projection()).visible && await page.locator('#aurora-panel').isHidden());
  await page.evaluate(() => window.__gameTest.setWorldMode('business'));
  await wait(() => window.__gameTest.getState().mode === 'business' && window.__gameTest.getAuroraProjection().visible);
  if (!(await projection()).ui.open) await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  await page.keyboard.press('KeyK');
  await wait(() => !window.__gameTest.getAuroraProjection().ui.open);
  await page.locator('#open-business').click();
  await wait(() => window.__gameTest.getAuroraProjection().ui.open);
  check('AURORA-BROWSER-016', 'K and the shared business button close and reopen the Aurora panel', await page.locator('#aurora-panel').isVisible());

  await page.goto(defaultEntry.href, {waitUntil: 'domcontentloaded'});
  await wait(() => window.__gameReady === true);
  current = await state();
  view = await projection();
  check('AURORA-BROWSER-017', 'default entry remains Rover rather than inheriting the Aurora presentation', current.experience === 'rover' && current.mode === 'business' &&
    view.experience === 'rover' && !view.visible && !view.ui.open && await page.locator('#rover-panel').isVisible() &&
    await page.locator('#aurora-panel').isHidden() && (await page.locator('#brand-title').textContent()).includes('雾溪谷研究站'));
  await screenshot('aurora-rover-regression');
  check('AURORA-BROWSER-018', 'browser ran without JavaScript or HTTP errors', report.console_errors.length === 0, report.console_errors);
  if (publicStatic) {
    check('AURORA-BROWSER-PUBLIC-NO-API', 'the complete public Aurora path never requests internal APIs, source content or real components',
      report.internal_api_requests.length === 0 && report.source_content_requests.length === 0 && report.real_component_requests.length === 0,
      {internalApi: report.internal_api_requests, sourceContent: report.source_content_requests, realComponents: report.real_component_requests});
  }
} catch (error) {
  report.scenario_errors.push(String(error.stack || error));
  console.error(error);
  try {
    report.observations.failureState = await page.evaluate(() => {
      const snapshot = window.__gameTest.getState();
      const player = window.__gameTest.getPlayer();
      return {
        tick: snapshot.tick,
        player,
        remote: structuredClone(snapshot.remote),
        npc: structuredClone(snapshot.aurora.npc),
        invitation: structuredClone(snapshot.aurora.invitation),
        navigation: structuredClone(window.__gameTest.getAuroraNavigation()),
        auroraProjection: structuredClone(window.__gameTest.getAuroraProjection()),
        drafts: structuredClone(snapshot.aurora.ownGoal.drafts),
        journalPages: structuredClone(snapshot.aurora.journalPages),
        scheduler: {
          tasks: structuredClone(snapshot.aurora.scheduler.tasks),
          events: structuredClone(snapshot.aurora.scheduler.events)
        },
        auroraEvents: structuredClone(snapshot.aurora.events.filter(event => /archive|watchful/.test(event.type)))
      };
    });
  } catch { /* browser may already be closed */ }
  try {await page.screenshot({path: resolve(output, 'aurora-failure.png')});} catch { /* browser may already be closed */ }
} finally {
  await context.close();
  if (video) {
    const videoPath = resolve(output, `browser${suffix}.webm`);
    try {
      await video.saveAs(videoPath);
      const playback = await verifyVideoPlayback(videoPath);
      report.video = {
        path: workspacePath(videoPath),
        sha256: createHash('sha256').update(readFileSync(videoPath)).digest('hex'),
        bytes: statSync(videoPath).size,
        ...playback
      };
      report.video_decode_verified = playback.browser_reached_ended === true && playback.presented_frames > 0;
      check('AURORA-BROWSER-019', 'recorded browser video decodes and plays to ended', report.video_decode_verified, playback);
    } catch (error) {
      report.scenario_errors.push(`video: ${String(error.stack || error)}`);
    }
  }
  report.passed = report.checks.filter(item => item.passed).length;
  report.total = report.checks.length;
  report.result = report.scenario_errors.length === 0 && report.console_errors.length === 0 && report.total > 0 && report.passed === report.total ? 'passed' : 'failed';
  report.generated_at = new Date().toISOString();
  const reportPath = resolve(output, publicStatic ? 'browser_public.json' : 'browser.json');
  writeFileSync(reportPath, JSON.stringify(reportValue(report), null, 2) + '\n');
  await browser.close();
}

console.log(`Aurora browser: ${report.passed}/${report.total}; result=${report.result}; report=${workspacePath(resolve(output, publicStatic ? 'browser_public.json' : 'browser.json'))}`);
assert.equal(report.result, 'passed', JSON.stringify({scenario_errors: report.scenario_errors, failed: report.checks.filter(item => !item.passed).map(item => item.id), console_errors: report.console_errors}));
