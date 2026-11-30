import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'reports/g0.3/technical-regression');
import {mkdirSync} from 'node:fs';
mkdirSync(output, {recursive: true});
const baseline = JSON.parse(readFileSync(resolve(root, 'baseline/baseline.json'), 'utf8'));
const knowledgeRegistry = JSON.parse(readFileSync(resolve(root, 'knowledge/coverage_registry.json'), 'utf8'));
function historicalTechnicalUrl(value) {
  const url = new URL(value);
  url.searchParams.set('experience', 'g04');
  return url.href;
}
const report = {
  schema_version: 'ctp_world.g03-technical-regression.v1',
  generated_at: new Date().toISOString(),
  url: historicalTechnicalUrl(process.env.GAME_URL || 'http://127.0.0.1:8765'),
  entry_mode: 'explicit_historical_g04_then_technical_lab',
  result: 'failed',
  checks: [],
  executions: [],
  exception_executions: [],
  exception_fixture: null,
  console_errors: [],
  expected_protocol_http_errors: [],
  response_fault_injection: {backend_responses: 0, aborted_responses: 0, already_handled_after_backend_response: 0, errors: []},
  screenshots: {},
  human_playtest: 'not_performed_automation_cannot_judge_fun_or_return_intent'
};
const browser = await chromium.launch({executablePath: baseline.tools.edge.path, headless: true});
const context = await browser.newContext({viewport: {width: 1600, height: 1000}, deviceScaleFactor: 1});
const page = await context.newPage();
let processFixture = null;
page.on('pageerror', error => report.console_errors.push(`pageerror: ${error.message}`));
page.on('console', message => {
  if (message.type() !== 'error') return;
  if (message.text().includes('net::ERR_FAILED') && message.location().url.includes('/api/protocol/execute')) report.expected_protocol_http_errors.push(message.text());
  else report.console_errors.push(`console: ${message.text()}`);
});
function check(name, condition, details = undefined) {
  report.checks.push({name, passed: Boolean(condition), ...(details === undefined ? {} : {details})});
  assert.ok(condition, `${name}: ${JSON.stringify(details)}`);
}
async function screenshot(name, targetPage = page) {
  const path = resolve(output, `${name}.png`);
  await targetPage.screenshot({path, fullPage: true});
  report.screenshots[name] = `reports/g0.3/technical-regression/${name}.png`;
}
async function aimAt(targetPage, x, y, z) {
  const {width, height} = targetPage.viewportSize();
  for (let iteration = 0; iteration < 5; iteration++) {
    const current = await targetPage.evaluate(() => ({position: window.__gameTest.getPlayer(), look: window.__gameTest.getLook()}));
    const [px, py, pz] = current.position;
    const dx = x - px, dy = y - py, dz = z - pz;
    const desiredYaw = Math.atan2(dx, -dz);
    const desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
    let yawDelta = desiredYaw - current.look.yaw;
    yawDelta = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta));
    const pitchDelta = desiredPitch - current.look.pitch;
    if (Math.abs(yawDelta) < 0.01 && Math.abs(pitchDelta) < 0.01) return;
    const movementX = Math.max(-560, Math.min(560, -yawDelta / 0.004));
    const movementY = Math.max(-300, Math.min(300, -pitchDelta / 0.003));
    await targetPage.mouse.move(width / 2, height / 2);
    await targetPage.mouse.down();
    await targetPage.mouse.move(width / 2 + movementX, height / 2 + movementY, {steps: 2});
    await targetPage.mouse.up();
    await targetPage.waitForTimeout(100);
  }
}
async function moveTo(x, z, desiredNearest, targetPage = page) {
  if (await targetPage.evaluate(() => window.__gameTest.getView() !== 'first')) await targetPage.locator('#view').click();
  await targetPage.locator('#world').click({position: {x: 500, y: 450}});
  await aimAt(targetPage, x, 1.1, z);
  for (let i = 0; i < 50; i++) {
    const current = await targetPage.evaluate(() => ({position: window.__gameTest.getPlayer(), nearest: window.__gameTest.getNearest()}));
    if (desiredNearest && current.nearest === desiredNearest) return;
    if (!desiredNearest && Math.hypot(current.position[0] - x, current.position[2] - z) < 1.5) return;
    if (Math.hypot(current.position[0] - x, current.position[2] - z) < 2.2) await aimAt(targetPage, x, 1.1, z);
    await targetPage.keyboard.down('w');
    await targetPage.waitForTimeout(120);
    await targetPage.keyboard.up('w');
  }
  throw new Error(`Movement did not reach ${desiredNearest || `${x},${z}`}`);
}
function executionRecord(response) {
  return {
    request_id: response.request_id,
    status: response.status,
    source_variant: response.source_variant,
    execution_class: response.result?.execution_class,
    source_implementation: response.result?.source_implementation,
    executable_sha256: response.provenance?.executable_sha256,
    input_size: response.result?.input.size,
    segment_count: response.result?.segment_count,
    serial: response.result?.message.serial,
    serial_type: typeof response.result?.message.serial,
    evidence_directory: response.evidence?.directory,
    artifacts: response.evidence?.artifacts
  };
}
async function executePreset(preset, variant = 'reference') {
  await page.locator('#advanced-config').evaluate(element => {element.open = true;});
  await page.locator('#preset').selectOption(preset);
  await page.locator('#variant').selectOption(variant);
  await page.waitForFunction(() => !document.getElementById('execute').disabled, null, {timeout: 10000});
  await page.locator('#execute').click();
  const request = await page.evaluate(() => window.__gameTest.getPendingRequest());
  await page.waitForFunction(id => {
    const response = window.__gameTest.getLatestResponse();
    return response?.request_id === id && !window.__gameTest.isBusy();
  }, request.request_id, {timeout: 25000});
  const response = await page.evaluate(() => window.__gameTest.getLatestResponse());
  report.executions.push(executionRecord(response));
  return response;
}
function spatiallyDistinct(transforms, epsilon = 0.01) {
  return transforms.every((item, index) => transforms.slice(index + 1).every(other =>
    Math.hypot(...item.position.map((value, axis) => value - other.position[axis])) > epsilon
  ));
}
async function startProcessFixture() {
  const child = spawn(process.env.PYTHON || 'python', ['tests/world_process_fixture.py'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']});
  let stderr = '';
  child.stderr.on('data', chunk => {stderr += chunk.toString();});
  const info = await new Promise((resolveInfo, rejectInfo) => {
    let stdout = '';
    const timer = setTimeout(() => {
      child.kill();
      rejectInfo(new Error('Controlled process fixture startup timed out'));
    }, 10000);
    child.stdout.on('data', chunk => {
      stdout += chunk.toString();
      if (!stdout.includes('\n')) return;
      try {
        clearTimeout(timer);
        resolveInfo(JSON.parse(stdout.split(/\r?\n/, 1)[0]));
      } catch (error) {
        clearTimeout(timer);
        child.kill();
        rejectInfo(error);
      }
    });
    child.once('error', error => {clearTimeout(timer); rejectInfo(error);});
    child.once('exit', code => {
      if (code) {
        clearTimeout(timer);
        rejectInfo(new Error(`Controlled process fixture exited ${code}: ${stderr}`));
      }
    });
  });
  return {child, info, getStderr: () => stderr};
}
async function stopProcessFixture() {
  if (!processFixture) return;
  const {child, info, getStderr} = processFixture;
  if (child.exitCode === null && child.signalCode === null) {
    await new Promise(resolveStop => {
      const timer = setTimeout(resolveStop, 3000);
      child.once('exit', () => {clearTimeout(timer); resolveStop();});
      child.kill();
    });
  }
  report.exception_fixture = {...info, stderr: getStderr(), stopped: child.exitCode !== null || child.signalCode !== null};
}
async function executeControlled(targetPage, payload, timeoutMs, cancel = false) {
  await targetPage.locator('#advanced-config').evaluate(element => {element.open = true;});
  await targetPage.locator('#preset').selectOption('custom');
  await targetPage.locator('#payload').fill(payload);
  await targetPage.locator('#timeout').fill(String(timeoutMs));
  const previousId = await targetPage.evaluate(() => window.__gameTest.getPendingRequest()?.request_id || null);
  const before = await targetPage.evaluate(() => window.__gameTest.getState().resources);
  await targetPage.locator('#execute').click();
  await targetPage.waitForFunction(previous => window.__gameTest.getPendingRequest()?.request_id !== previous, previousId, {timeout: 5000});
  const request = await targetPage.evaluate(() => window.__gameTest.getPendingRequest());
  if (cancel) {
    await targetPage.waitForFunction(() => !document.getElementById('cancel').disabled, null, {timeout: 5000});
    await targetPage.locator('#cancel').click();
  }
  await targetPage.waitForFunction(id => window.__gameTest.getLatestResponse()?.request_id === id && !window.__gameTest.isBusy(), request.request_id, {timeout: 15000});
  const response = await targetPage.evaluate(() => window.__gameTest.getLatestResponse());
  const after = await targetPage.evaluate(() => window.__gameTest.getState().resources);
  report.exception_executions.push({
    request_id: request.request_id,
    requested_outcome: payload,
    status: response.status,
    error: response.error,
    process_model: response.process?.model,
    energy_before: before.energy,
    energy_after: after.energy,
    protocol_object_count: await targetPage.evaluate(() => window.__gameTest.getState().protocol_objects.length),
    real_ctp_component_executed: false
  });
  return {before, after, response};
}

try {
  await page.goto(report.url, {waitUntil: 'networkidle'});
  await page.waitForFunction(() => window.__gameReady && window.__gameTest.getState()?.tick > 3, null, {timeout: 15000});
  await page.locator('#enter-technical-lab').click();
  await page.waitForFunction(() => window.__gameTest.getState().mode === 'technical_lab');
  const health = await page.evaluate(() => fetch('/api/health').then(response => response.json()));
  check('loopback_backend_and_static_world_ready', health.status === 'ok' && health.static_world_available);
  check('reference_and_isolated_real_bridges_available', health.variants.reference.real_bridge_available && health.variants.isolated_65534.real_bridge_available);
  check('world_starts_without_premade_protocol_entities', await page.evaluate(() => window.__gameTest.getState().protocol_objects.length === 0));
  const initialNpc = await page.evaluate(() => window.__gameTest.getState().npc);

  await moveTo(0, 1, 'device');
  await page.locator('#interact').click();
  check('nearby_device_opens_real_operation_panel', await page.evaluate(() => window.__gameTest.isPanelVisible('device-panel')));
  const initialResources = await page.evaluate(() => window.__gameTest.getState().resources);
  await page.route('**/api/protocol/execute', async route => {
    try {
      await route.fetch();
      report.response_fault_injection.backend_responses += 1;
      try {
        await route.abort('failed');
        report.response_fault_injection.aborted_responses += 1;
      } catch (error) {
        // The page's own timeout can cancel a routed request after the backend replied.
        // Keep that observable; the same-ID idempotent replay assertion below still proves recovery.
        if (!String(error).includes('Route is already handled')) throw error;
        report.response_fault_injection.already_handled_after_backend_response += 1;
      }
    } catch (error) {
      report.response_fault_injection.errors.push(String(error));
    }
  });
  const lost = await executePreset('14');
  const afterLost = await page.evaluate(() => window.__gameTest.getState());
  check('exhausted_response_recovery_reports_unknown_not_component_failure', lost.status === 'failed' && lost.process.model === 'response_recovery_exhausted_outcome_unknown' && lost.result === null, lost.process);
  check('unrecovered_response_does_not_charge_or_create_cargo', afterLost.protocol_objects.length === 0 && afterLost.resources.research === initialResources.research && afterLost.resources.energy >= initialResources.energy, {initialResources, afterLost: afterLost.resources});
  await page.unroute('**/api/protocol/execute');
  await page.locator('#retry').click();
  await page.waitForFunction(id => window.__gameTest.getLatestResponse()?.request_id === id && window.__gameTest.getLatestResponse()?.status === 'succeeded' && !window.__gameTest.isBusy(), lost.request_id, {timeout: 10000});
  await page.waitForFunction(id => window.__gameTest.getState().protocol_objects.filter(object => object.request_id === id).length === 1, lost.request_id);
  const first = await page.evaluate(() => window.__gameTest.getLatestResponse());
  const recordedIndex = report.executions.findIndex(item => item.request_id === first.request_id);
  if (recordedIndex >= 0) report.executions[recordedIndex] = executionRecord(first);
  check('first_game_operation_executes_real_cpp', recordedIndex >= 0 && first.status === 'succeeded' && first.result.execution_class === 'real_component', first.result?.component);
  check('manual_retry_reauthorizes_and_recovers_same_real_result', first.idempotent_replay === true && first.request_id === lost.request_id);
  const recoveryMetrics = await page.evaluate(() => window.__gameTest.getMetrics());
  check('injected_response_loss_is_separate_from_runtime_errors', report.expected_protocol_http_errors.length > 0 && report.response_fault_injection.backend_responses > 0 && report.response_fault_injection.errors.length === 0 && report.console_errors.length === 0, {expected_count: report.expected_protocol_http_errors.length, fault_injection: report.response_fault_injection, errors: report.console_errors});
  check('first_real_result_creates_one_world_entity', await page.evaluate(() => window.__gameTest.getState().protocol_objects.length === 1 && window.__gameTest.getProtocolObjectCount() === 1));
  check('serial_is_lossless_decimal_string', typeof first.result.message.serial === 'string' && /^\d+$/.test(first.result.message.serial));
  const afterFirst = await page.evaluate(() => window.__gameTest.getState().resources);
  check('real_experiment_charges_energy_and_research_not_segment_materials', afterFirst.energy < initialResources.energy - 1e-6 && afterFirst.materials === initialResources.materials && afterFirst.research === initialResources.research + 1, {initialResources, afterFirst});
  await screenshot('first-real-execution');
  await page.locator('[data-close="device-panel"]').click();
  const firstCargoPosition = await page.evaluate(id => window.__gameTest.getCargoPresentation(id).position, first.request_id);
  await moveTo(firstCargoPosition[0], firstCargoPosition[2], null);
  await page.locator('#view').click();
  await page.waitForTimeout(300);
  const firstScreenPosition = await page.evaluate(id => window.__gameTest.getProtocolObjectScreenPosition(id), first.request_id);
  await page.mouse.dblclick(firstScreenPosition.x, firstScreenPosition.y);
  check('double_click_protocol_entity_opens_microscopic_evidence', await page.evaluate(id => window.__gameTest.isPanelVisible('cargo-panel') && window.__gameTest.getLatestResponse()?.request_id === id, first.request_id));
  await page.locator('#cargo-follow').click();
  check('real_protocol_data_can_be_followed_in_world', await page.evaluate(id => window.__gameTest.getDataFollow() === id, first.request_id));
  await page.keyboard.press('g');
  await moveTo(0, 1, 'device');
  await page.locator('#interact').click();
  await page.locator('#advanced-config').evaluate(element => {element.open = true;});

  await page.locator('#retry').click();
  await page.waitForFunction(() => window.__gameTest.getLatestResponse()?.idempotent_replay && !window.__gameTest.isBusy());
  check('duplicate_request_replays_without_new_world_entity_or_reward', await page.evaluate(expected => window.__gameTest.getState().protocol_objects.length === 1 && window.__gameTest.getState().resources.materials === expected, afterFirst.materials));

  const currentBoundary = await executePreset('65516');
  const currentPlusOne = await executePreset('65517');
  check('current_real_boundary_65516_is_one_segment', currentBoundary.result.segment_count === 1);
  check('current_real_boundary_65517_is_two_segments', currentPlusOne.result.segment_count === 2);
  check('each_new_operation_has_unique_request_id', new Set(report.executions.map(item => item.request_id)).size === 3);
  const isolatedBoundary = await executePreset('65516', 'isolated_65534');
  check('isolated_real_variant_shifts_same_input_to_two_segments', isolatedBoundary.result.segment_count === 2);
  check('isolated_variant_never_claims_current_reference', isolatedBoundary.result.source_implementation === 'isolated_65534_not_current_ctp');
  check('current_and_isolated_outputs_are_independently_traceable', currentBoundary.request_id !== isolatedBoundary.request_id && currentBoundary.evidence.directory !== isolatedBoundary.evidence.directory);
  check('all_four_new_operations_have_unique_request_ids', new Set(report.executions.map(item => item.request_id)).size === 4);
  check('each_execution_binds_the_current_real_executable_hash', report.executions.every(item => item.executable_sha256 && item.executable_sha256 === health.variants[item.source_variant].executable_sha256));
  await page.waitForFunction(() => {
    const items = window.__gameTest.getProtocolObjectTransforms();
    return window.__gameTest.getState().protocol_objects.length === 4 && items.length === 4 && items.every(item => item.visible);
  });
  const liveTransforms = await page.evaluate(() => window.__gameTest.getProtocolObjectTransforms());
  check('four_protocol_results_have_distinct_visible_world_positions', liveTransforms.length === 4 && liveTransforms.every(item => item.visible) && spatiallyDistinct(liveTransforms), liveTransforms);

  const currentNpc = await page.evaluate(() => window.__gameTest.getState().npc);
  check('research_partner_moves_autonomously_in_shared_world', Math.hypot(currentNpc.x - initialNpc.x, currentNpc.z - initialNpc.z) > 0.05, {initialNpc, currentNpc});
  await page.locator('#follow').click();
  await page.waitForFunction(() => window.__gameTest.getState().npc.follow);
  check('research_partner_follow_toggle_reaches_worker_state', await page.evaluate(() => window.__gameTest.getState().npc.follow));
  await page.locator('#follow').click();
  await page.locator('#map').click();
  check('all_registered_knowledge_nodes_are_available', await page.locator('.knowledge-item').count() === knowledgeRegistry.entries.length, {expected: knowledgeRegistry.entries.length, actual: await page.locator('.knowledge-item').count()});
  const personalStates = await page.locator('.knowledge-item small').allTextContents();
  check('personal_cognition_is_not_ai_assessed', personalStates.every(text => text.includes('not_assessed_by_player')));
  await page.locator('[data-close="knowledge-panel"]').click();

  await page.locator('#pause').click();
  const pausedTick = await page.evaluate(() => window.__gameTest.getState().tick);
  await page.waitForTimeout(350);
  check('pause_stops_shared_world', await page.evaluate(expected => window.__gameTest.getState().paused && window.__gameTest.getState().tick === expected, pausedTick));
  await page.locator('#pause').click();
  await page.waitForTimeout(350);
  check('resume_restarts_shared_world', await page.evaluate(expected => !window.__gameTest.getState().paused && window.__gameTest.getState().tick > expected, pausedTick));

  if (await page.locator('[data-close="device-panel"]').isVisible()) await page.locator('[data-close="device-panel"]').click();
  await moveTo(4, -2, 'remote');
  await page.waitForFunction(() => window.__gameTest.getState().remote.stock >= 2, null, {timeout: 15000});
  const materialsBeforeCollection = await page.evaluate(() => window.__gameTest.getState().resources.materials);
  const collectionBefore = await page.evaluate(() => ({player: window.__gameTest.getPlayer(), state: window.__gameTest.getState(), nearest: window.__gameTest.getNearest()}));
  await page.locator('#interact').click();
  await page.waitForTimeout(200);
  const collectionAfter = await page.evaluate(() => ({player: window.__gameTest.getPlayer(), state: window.__gameTest.getState(), nearest: window.__gameTest.getNearest(), notice: document.getElementById('notice').textContent}));
  report.remote_collection_attempt = {before: collectionBefore, after: collectionAfter};
  await page.waitForFunction(expected => window.__gameTest.getState().resources.materials > expected, materialsBeforeCollection, {timeout: 5000});
  const materialsAfterCollection = await page.evaluate(() => window.__gameTest.getState().resources.materials);
  check('continuous_remote_model_produces_collectible_resources', materialsAfterCollection > materialsBeforeCollection, {materialsBeforeCollection, materialsAfterCollection, attempt: report.remote_collection_attempt});

  await moveTo(-5, 2.4, 'workshop');
  await page.locator('#interact').click();
  check('workshop_is_entered_by_world_proximity', await page.evaluate(() => window.__gameTest.isPanelVisible('workshop-panel')));
  const beforeBuild = await page.evaluate(() => window.__gameTest.getState());
  await moveTo(-6, 3, null);
  await page.locator('#build-relay').click();
  await page.waitForFunction(() => window.__gameTest.getState().buildings.length === 1, null, {timeout: 5000});
  await moveTo(-3, 5, null);
  await page.locator('#build-capacitor').click();
  await page.waitForFunction(() => window.__gameTest.getState().buildings.length === 2, null, {timeout: 5000});
  const afterBuild = await page.evaluate(() => window.__gameTest.getState());
  check('construction_consumes_resources_and_changes_world', afterBuild.resources.materials === beforeBuild.resources.materials - 45 && afterBuild.resources.max_energy === 150 && await page.evaluate(() => window.__gameTest.getConstructedCount() === 2), {beforeBuild: beforeBuild.resources, afterBuild: afterBuild.resources});
  await moveTo(-6, 0, null);
  await page.locator('#build-archive').click();
  await page.waitForTimeout(300);
  check('insufficient_resources_prevent_third_construction', await page.evaluate(() => window.__gameTest.getState().buildings.length === 2));

  await page.locator('#save').click();
  await page.waitForFunction(() => Boolean(localStorage.getItem('ctp-world-g0.2-save-v1')) && document.getElementById('notice').textContent.includes('世界已保存'));
  check('manual_save_has_explicit_confirmation', (await page.locator('#notice').textContent()).includes('世界已保存'));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('ctp-world-g0.2-save-v1')));
  check('save_contains_world_research_and_constructions', saved.protocol_objects.length === 4 && saved.buildings.length === 2 && saved.resources.research === beforeBuild.resources.research && saved.remote.real_shipments === 4);
  await page.reload({waitUntil: 'networkidle'});
  await page.waitForFunction(() => window.__gameReady && window.__gameTest.getState()?.tick >= 1, null, {timeout: 15000});
  const restored = await page.evaluate(() => window.__gameTest.getState());
  check('reload_restores_same_world_history', restored.protocol_objects.length === 4 && restored.buildings.length === 2 && restored.remote.real_shipments === 4);
  check('restored_protocol_entities_are_marked_historical_not_live', restored.protocol_objects.every(object => object.presence === 'historical_restored' && !object.live_real_component));
  check('restored_constructions_reappear_in_three_dimensional_world', await page.evaluate(() => window.__gameTest.getConstructedCount() === 2));
  await page.waitForFunction(() => {
    const items = window.__gameTest.getProtocolObjectTransforms();
    return items.length === 4 && items.every((item, index) => items.slice(index + 1).every(other => Math.hypot(...item.position.map((value, axis) => value - other.position[axis])) > 0.01));
  });
  const restoredTransforms = await page.evaluate(() => window.__gameTest.getProtocolObjectTransforms());
  check('restored_protocol_entities_remain_spatially_distinguishable', restoredTransforms.length === 4 && restoredTransforms.every(item => item.visible) && spatiallyDistinct(restoredTransforms), restoredTransforms);
  await page.locator('#view').click();
  await page.waitForTimeout(250);
  await screenshot('restored-world-overhead');

  await moveTo(0, 1, 'device');
  await page.locator('#interact').click();
  const beforePostRestore = await page.evaluate(() => window.__gameTest.getState());
  const postRestore = await executePreset('14', 'reference');
  const afterPostRestore = await page.evaluate(() => window.__gameTest.getState());
  check('new_real_execution_after_restore_coexists_with_history', postRestore.status === 'succeeded' && afterPostRestore.protocol_objects.length === 5 && afterPostRestore.protocol_objects.filter(object => object.presence === 'historical_restored').length === 4 && afterPostRestore.protocol_objects.filter(object => object.presence === 'live_real_component').length === 1);
  check('post_restore_execution_has_normal_cost_yield_and_executable_identity', afterPostRestore.resources.research === beforePostRestore.resources.research + 1 && afterPostRestore.resources.materials === beforePostRestore.resources.materials && postRestore.provenance.executable_sha256 === health.variants.reference.executable_sha256);
  await page.waitForFunction(() => window.__gameTest.getProtocolObjectTransforms().length === 5 && window.__gameTest.getProtocolObjectTransforms().every(item => item.visible));
  const mixedTransforms = await page.evaluate(() => window.__gameTest.getProtocolObjectTransforms());
  check('historical_and_new_live_entities_remain_spatially_separate', spatiallyDistinct(mixedTransforms), mixedTransforms);
  if (await page.locator('[data-close="device-panel"]').isVisible()) await page.locator('[data-close="device-panel"]').click();
  await screenshot('post-restore-live-execution');
  const historicalId = restored.protocol_objects[0].request_id;
  const historicalPosition = await page.evaluate(id => window.__gameTest.getCargoPresentation(id).position, historicalId);
  await moveTo(historicalPosition[0], historicalPosition[2], null);
  await page.locator('#view').click();
  await page.waitForTimeout(250);
  const historicalScreen = await page.evaluate(id => window.__gameTest.getProtocolObjectScreenPosition(id), historicalId);
  await page.mouse.dblclick(historicalScreen.x, historicalScreen.y);
  await page.waitForFunction(() => window.__gameTest.isPanelVisible('cargo-panel'), null, {timeout: 7000});
  check('historical_cargo_reads_matching_evidence_without_new_execution', await page.evaluate(id => window.__gameTest.getLatestResponse()?.request_id === id && document.getElementById('cargo-capture-meta').textContent.includes('历史恢复') && document.getElementById('cargo-capture-meta').textContent.includes('本次未执行'), historicalId));
  await page.locator('[data-close="cargo-panel"]').click();
  await moveTo(0, 1, 'device');
  await page.locator('#interact').click();
  const labelCountBeforeRetention = await page.evaluate(() => window.__gameTest.getWorldLabelMetrics().length);
  for (let index = 0; index < 8; index++) {
    const response = await executePreset('14');
    check(`retention_real_execution_${index + 1}`, response.status === 'succeeded' && response.result.execution_class === 'real_component');
  }
  await page.waitForFunction(() => window.__gameTest.getProtocolObjectCount() === 12);
  const retention = await page.evaluate(() => ({world: window.__gameTest.getState().protocol_objects.length, meshes: window.__gameTest.getProtocolObjectCount(), responses: window.__gameTest.getProtocolResponseCount()}));
  check('world_history_limit_releases_meshes_and_large_response_bytes', retention.world === 12 && retention.meshes === 12 && retention.responses === 9, retention);
  const labelCountAfterRetention = await page.evaluate(() => window.__gameTest.getWorldLabelMetrics().length);
  check('retention_also_releases_cargo_label_references', labelCountAfterRetention - labelCountBeforeRetention === 28, {labelCountBeforeRetention, labelCountAfterRetention});

  const metrics = await page.evaluate(() => window.__gameTest.getMetrics());
  check('http_response_recovery_was_actually_exercised', recoveryMetrics.recovered_responses === 1 && recoveryMetrics.request_attempts >= 13, {before_reload: recoveryMetrics, after_reload: metrics});
  check('actual_frames_rendered_in_final_world', metrics.rendered_frames > 20, metrics);

  processFixture = await startProcessFixture();
  const exceptionPage = await context.newPage();
  const executeRequests = [];
  exceptionPage.on('pageerror', error => report.console_errors.push(`exception pageerror: ${error.message}`));
  exceptionPage.on('console', message => {
    if (message.type() !== 'error') return;
    if (message.text().includes('status of 504')) report.expected_protocol_http_errors.push(message.text());
    else report.console_errors.push(`exception console: ${message.text()}`);
  });
  exceptionPage.on('request', request => {
    if (new URL(request.url()).pathname === '/api/protocol/execute') executeRequests.push(request.url());
  });
  await exceptionPage.goto(historicalTechnicalUrl(processFixture.info.url), {waitUntil: 'networkidle'});
  await exceptionPage.waitForFunction(() => window.__gameReady && window.__gameTest.getState()?.tick > 3, null, {timeout: 15000});
  await exceptionPage.locator('#enter-technical-lab').click();
  await exceptionPage.waitForFunction(() => window.__gameTest.getState().mode === 'technical_lab');
  check('controlled_exception_fixture_is_not_claimed_as_real_ctp', processFixture.info.real_ctp_component_executed === false && processFixture.info.fixture.includes('controlled_process_outcomes'));
  await moveTo(0, 1, 'device', exceptionPage);
  await exceptionPage.locator('#interact').click();
  await exceptionPage.locator('#pause').click();
  await exceptionPage.waitForFunction(() => window.__gameTest.getState().paused);

  const failure = await executeControlled(exceptionPage, 'controlled-component-failure', 3000);
  check('browser_receives_real_service_component_failure', failure.response.status === 'failed' && failure.response.result === null && failure.response.process.exit_code === 1);
  check('component_failure_does_not_charge_energy_or_create_entity', failure.after.energy === failure.before.energy && await exceptionPage.evaluate(() => window.__gameTest.getState().protocol_objects.length === 0));

  const timeout = await executeControlled(exceptionPage, 'controlled-timeout', 100);
  check('browser_receives_real_service_timeout', timeout.response.status === 'timeout' && timeout.response.result === null);
  check('timeout_does_not_charge_energy_or_create_entity', timeout.after.energy === timeout.before.energy && await exceptionPage.evaluate(() => window.__gameTest.getState().protocol_objects.length === 0));

  const cancellation = await executeControlled(exceptionPage, 'controlled-cancel', 10000, true);
  check('browser_cancel_terminates_controlled_running_process', cancellation.response.status === 'cancelled' && cancellation.response.result === null);
  check('cancellation_does_not_charge_energy_or_create_entity', cancellation.after.energy === cancellation.before.energy && await exceptionPage.evaluate(() => window.__gameTest.getState().protocol_objects.length === 0));

  const zeroEnergyState = await exceptionPage.evaluate(() => {
    const state = window.__gameTest.getState();
    return {...state, paused: true, resources: {...state.resources, energy: 0}};
  });
  await exceptionPage.addInitScript(saved => {
    if (sessionStorage.getItem('g02-zero-energy-seeded')) return;
    localStorage.setItem('ctp-world-g0.2-save-v1', JSON.stringify(saved));
    sessionStorage.setItem('g02-zero-energy-seeded', 'true');
  }, zeroEnergyState);
  await exceptionPage.reload({waitUntil: 'networkidle'});
  await exceptionPage.waitForFunction(() => window.__gameReady && window.__gameTest.getState()?.paused, null, {timeout: 15000});
  await moveTo(0, 1, 'device', exceptionPage);
  await exceptionPage.locator('#interact').click();
  const requestsBeforeInsufficient = executeRequests.length;
  const rejectedId = await exceptionPage.evaluate(() => window.__gameTest.getPendingRequest()?.request_id);
  await exceptionPage.locator('#execute').click();
  await exceptionPage.waitForTimeout(350);
  check('insufficient_energy_never_starts_http_execution', executeRequests.length === requestsBeforeInsufficient && await exceptionPage.evaluate(id => window.__gameTest.getPendingRequest()?.request_id === id, rejectedId));
  check('insufficient_energy_preserves_resources_and_empty_world', await exceptionPage.evaluate(() => window.__gameTest.getState().resources.energy === 0 && window.__gameTest.getState().protocol_objects.length === 0 && !window.__gameTest.isBusy()));
  check('insufficient_energy_explains_rejection_to_player', (await exceptionPage.locator('#notice').textContent()).includes('能量不足'));
  report.energy_rejection_fixture = {method: 'restored_zero_energy_paused_local_save', initial_energy: zeroEnergyState.resources.energy, execution_request_count_before: requestsBeforeInsufficient, execution_request_count_after: executeRequests.length};
  await screenshot('exception-paths-no-charge', exceptionPage);
  await exceptionPage.close();

  check('no_browser_runtime_errors', report.console_errors.length === 0, report.console_errors);
  report.metrics = metrics;
  report.result = 'passed';
} catch (error) {
  report.checks.push({name: 'unexpected_world_acceptance_error', passed: false, error: String(error)});
  try { await screenshot('failed-world-acceptance'); } catch { /* screenshot may be unavailable after a browser failure */ }
} finally {
  report.summary = {total: report.checks.length, passed: report.checks.filter(item => item.passed).length, failed: report.checks.filter(item => !item.passed).length};
  report.unique_check_names = new Set(report.checks.map(item => item.name)).size === report.checks.length;
  await browser.close();
  await stopProcessFixture();
  writeFileSync(resolve(output, 'technical_regression.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({result: report.result, summary: report.summary, executions: report.executions, screenshots: report.screenshots, errors: report.console_errors, failed_checks: report.checks.filter(item => !item.passed)}, null, 2));
}
if (report.result !== 'passed') process.exitCode = 1;
