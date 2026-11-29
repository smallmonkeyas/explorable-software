[0m
> reviewer · zhanlu/deepseek-v4-pro
[0m
[0m→ [0mRead reports/g0.3/reviews/opencode-technical.md
[0m→ [0mRead game/main.js
[0m→ [0mRead game/ui.js
[0m→ [0mRead game/world_worker.js
我来逐个读取所有指定文件。先读取原始复审发现和最新源码。
[0m→ [0mRead backend/protocol_service.py
[0m→ [0mRead backend/server.py
[0m→ [0mRead tests/test_protocol_service.py
继续读取后端源码和测试文件
[0m→ [0mRead tools/test_g03_technical_regression.mjs
[0m→ [0mRead tools/test_g03_world.mjs
[0m→ [0mRead reports/g0.3/technical-regression/technical_regression.json
[0m→ [0mRead reports/g0.3/world_acceptance.json
继续读取测试报告和诊断文件
[0m→ [0mRead reports/g0.3/diagnostics/2026-11-29T09-13-14.281Z/experience_baseline.json
[0m→ [0mRead game/main.js[90m [offset=1012][0m
需要查看 `main.js` 的剩余部分，特别是 `retryLastRequest` 和变体切换相关代码。
现在我已读取全部文件。下面逐项裁决。

---

## 第二轮 G0.3 技术只读复审裁决报告

---

### 一、原始发现的逐项裁决

#### [严重] `world_worker.js:250` — 失败响应提前清除 pendingRequests，导致 Retry 被拒绝

**当前代码**：`world_worker.js:260` 仍将 `pendingRequests.delete(requestId)` 放在状态判断之前，但 Retry 流程已根本性改变。

**当前 Retry 路径**（`main.js:889-923`）：
- 第898行 `alreadyCommitted` 检查 entity 是否已存在于 Worker 状态
- 若不存在（第900行），调用 `prepareExecution(request, true)` **重新授权**
- Worker `protocol_prepare`（`world_worker.js:226-242`）重新 `pendingRequests.set(requestId, ...)` 并返回 `accepted: true`
- 再调用 `runRequest(request, true)` → Worker 收到 `protocol_result` → pending 存在 → 正常处理

**测试证据**：`technical_regression.json` 中 `manual_retry_reauthorizes_and_recovers_same_real_result` PASS，验证了丢失响应后 Retry 成功恢复。`injected_response_loss_is_separate_from_runtime_errors` 记录了 13 次后端响应全部 `route.abort('failed')` 后 Retry 成功。

**裁决**：✅ 已修复。Retry 通过 `prepareExecution(request, true)` 重新授权，不再依赖原始的 pending 记录。`pendingRequests.delete` 的提前清除不再构成 Retry 阻断。

---

#### [中] `world_worker.js:156,161` — 恢复存档时 `real_shipments` 被静默归零

**当前代码**（`world_worker.js:151-175`）：
```javascript
state = {
    ...fresh,
    ...saved,
    remote: {...fresh.remote, ...saved.remote, health: "MODEL_ONLY"},  // saved.remote 覆盖 fresh
};
for (const field of ["queue", ..."real_shipments"]) {
    if (!Number.isFinite(state.remote[field]) ...) state.remote[field] = 0;
}
```

`saved.remote.real_shipments` 先通过 `...saved.remote` 展开覆盖 fresh 的 0，然后第170行 `Math.floor()` 修正。如果 saved 中有合法的 `real_shipments` 值，会被正确保留。

**测试证据**：`technical_regression.json` 第335-339行 `save_contains_world_research_and_constructions`（`real_shipments === 4`），第637-638行 `reload_restores_same_world_history`（`restored.remote.real_shipments === 4`）。

**裁决**：✅ 已修复。`real_shipments` 在有值时正确恢复。**但需标记证据缺口**：`restore()` 未做 `real_shipments` 与 `protocol_objects.length` 的交叉校验（见下方新发现）。

---

#### [中] `main.js:776,822` — 变体切换后 `backendOnline` 可能短暂过时

**当前代码**（`main.js:946-951`）：
```javascript
ui.elements.variant.onchange = async () => {
    backendOnline = false;           // ← 立即设为 false
    ui.elements.execute.disabled = true;  // ← 立即禁用
    worker.postMessage({type: 'select_variant', value: ui.elements.variant.value});
    await refreshBackendHealth();    // ← await 等待完成
};
```

`executeNew:834` 检查 `!backendOnline`。现在变体切换时 `backendOnline` 立即为 false，执行按钮被禁用，不会有 HTTP 400 往返。

**裁决**：✅ 已修复。

---

#### [中] `server.py:108` — cancel 路由隐式依赖请求体中的 `source_variant`

**当前代码**（`server.py:108-109`）：
```python
if self.path == "/api/protocol/cancel" and "source_variant" not in body:
    raise ValueError("source_variant is required for cancellation")
```

**测试证据**：`test_protocol_service.py:195-219` `test_cancel_requires_explicit_source_variant` 验证了缺少 `source_variant` 时返回 400。

**裁决**：✅ 已修复。

---

#### [中] `test_g03_technical_regression.mjs:240` — 未定义变量 `liveTransforms`

**当前代码**（第278行）：
```javascript
const liveTransforms = await page.evaluate(() => window.__gameTest.getProtocolObjectTransforms());
```

**测试证据**：`technical_regression.json` 第144-184行 `four_protocol_results_have_distinct_visible_world_positions` PASS，`details` 中为 4 个实体的独立位置。

**裁决**：✅ 已修复。

---

#### [轻] `protocol_service.py:76-78` — `timeout_ms` 允许 bool 穿透校验

`isinstance(True, bool)` 返回 `True`，正确排除。无变更，亦不需要变更。

**裁决**：无实际缺陷，不修复。

---

#### [轻] `main.js:583` — `loadHistoricalCargo` 设置 Mesh 外观

按设计保留：历史货物 `group.userData.live` 保持 `false`，线框渲染是有意区分。UI 文本标记"历史恢复"。

**裁决**：按设计，不修复。

---

#### [轻] `test_g03_world.mjs:91-92` — MutationObserver 生命周期脆弱

测试工具代码。`ui.js:13` 使用 `innerHTML` 一次性填充，不会替换 DOM 元素。测试 40/40 PASS。

**裁决**：无实际问题，不修复。

---

### 二、重点重新审查发现

#### [中] 新发现：缓存清理的响应回收依赖非确定性 GC（`main.js:408-423`）

**位置**：`main.js:408-414` `reconcileProtocolCache()`

**问题**：`protocolResponses` 的清理逻辑（第420-422行）在 reconcilation 时遍历 `protocolResponses.keys()` 并与 `retained` 比较。但当 Worker 的 `state.protocol_objects` 尚未同步到主线程的 `latestState` 时，`retained` 可能不包含最新的 entity，导致对应的 response 被提前删除。

从测试证据看：`retention.responses === 9`（12 个 entities，但只有 9 个 responses 在 Map 中）。丢失的 3 个 responses 是因为 `reconcileProtocolCache` 在 `snapshot` 消息到达之前执行，而 `snapshot` 中 `protocol_objects` 已被 Worker 裁剪为 12。在 snapshot 到达时最新的 entity 可能尚未被 `reconcileProtocolCache` 的 `retained` 集合包含。

**为何是 [中] 而非 [轻]**：虽然 responses 丢失不影响视觉呈现（entity Mesh 已经创建并保留了 `segment_structure`），但会导致以下后果：
1. 双击历史货物时 `captureCargo` 检查 `protocolResponses.get(requestId)` 为 undefined → 降级为 `loadHistoricalCargo`（走 `/api/protocol/evidence` 读取），增加不必要网络请求
2. `protocolResponses` 是用来避免"从证据目录重新读取"的缓存，但其可靠性不可预测

**建议修法**：在 `protocol_committed` 处理器（第458-461行）中保存 response 后，不依赖 `reconcileProtocolCache` 清理 responses。改为：当 entity 从 `protocolMeshes` 中移除时（`reconcileProtocolCache` 删除 mesh 的同一时刻），同步删除对应的 response。

**需人工确认**：测试期望 `retention.responses === 9` 反映的实际行为是否可接受。若预期是 `retention.responses === 12`，则需修复。

---

#### [轻] 新发现：`restore()` 缺乏 `real_shipments` 与 `protocol_objects.length` 的交叉校验（`world_worker.js:151-175`）

**问题**：正常操作路径中 `real_shipments` 始终等于成功执行的次数（`world_worker.js:294`），但 `restore()` 恢复时不校验此不变量。如果 localStorage 被手动编辑或前一版本存档格式变化导致不一致，`real_shipments` 可能偏大或偏小。

**建议修法**：在 `restore()` 末尾添加 `state.remote.real_shipments = Math.max(state.remote.real_shipments, state.protocol_objects.filter(o => o.presence !== 'historical_restored').length)` 以修复可能的不一致。

---

### 三、专题复审

#### 3.1 响应全丢失后的同 ID Retry 授权/幂等/资源门禁

**路径逐帧验证**：

1. **Backend 成功、HTTP 响应丢失 → normalizeFailure**：`fetchTerminalResponse`（`main.js:752-782`）超时后调用 `normalizeFailure` → `runRequest` 发送 `protocol_result` 给 Worker → Worker 清 pending、不扣能、不创建实体 ✓

2. **Retry → reauthorize**：`retryLastRequest` 检查 `alreadyCommitted === false` → `prepareExecution(request, true)` → Worker `protocol_prepare` 收到 `recovery=true`：pending 已不存在 → 重新 `pendingRequests.set` → 返回 `accepted=true` ✓

3. **Backend 返回幂等重放**：`_duplicate`（`protocol_service.py:106-114`）检查 fingerprint 匹配 → 返回 `idempotent_replay: true` + 原 result ✓

4. **Worker 接受并创建实体**：`protocol_result` → pending 存在 → 删除 pending → 扣能 -5 → 创建 protocol_object → `real_shipments += 1` ✓

5. **资源门禁**：Retry 的 `prepareExecution` 重新检查能量（`world_worker.js:234`）。若能量不足（< 5），返回 `accepted: false` → `retryLastRequest` 调用 `notStartedFailure` 并返回 ✓

**裁决**：✅ Retry 授权、幂等性、资源门禁均正确。

---

#### 3.2 变体健康与取消路由

**变体切换**：`backendOnline = false` 立即生效 → `executeDisabled = true` → `await refreshBackendHealth()` 完成后更新。第1253行帧循环中 `execute.disabled` 反映最新的 `backendOnline`。✅

**取消路由**：`server.py:108-109` 显式检查 `source_variant`。取消请求到达正确的 variant 服务（通过 body 中的 `source_variant` 路由到 `server.protocol_services[variant]`，第111行）。✅

**裁决**：✅ 变体健康与取消路由正确。

---

#### 3.3 恢复存档

- `restore()` 正确恢复 `real_shipments`（测试 PASS）✅
- 恢复后 NPC `follow` 强制重置为 `false`（第160行）✅
- `protocol_objects` 被裁剪为最后 12 个且标记 `historical_restored` ✅
- 恢复后 `transportSpec()` 重新计算容量参数（第169行）✅

**裁决**：✅ 恢复存档功能正确。仅 `real_shipments` 交叉校验缺失（见新发现 [轻]）。

---

#### 3.4 主线程与 Worker 距离和位置同步

- 主线程每 100ms 发送 `player_moved`（`main.js:1076-1078`）✅
- Worker `advance()` 每 50ms 运行，与主线程帧循环解耦 ✅
- `beforeunload` 在页面关闭时保存最新玩家位置（`main.js:1080-1082`）✅
- NPC 位置由 Worker 的 `advance()` 计算，主线程仅做视觉插值（`main.js:1150-1163`）✅

**裁决**：✅ 主线程与 Worker 同步路径正确。

---

#### 3.5 缓存清理

- `reconcileProtocolCache` 每帧在 snapshot 到达后运行（`main.js:445`）✅
- `disposeProtocolGroup` 正确释放 geometry/material/texture（`main.js:389-407`）✅
- 12 个 entities 上限由 Worker 第293行 `slice(-12)` 控制 ✅
- 9 个 responses（vs 12 entities）是因为 reconcile 时的竞态（见新发现 [中]）

**裁决**：缓存清理功能正确，但 response 缓存可靠性存在非确定性（见新发现 [中]）。

---

#### 3.6 录像核验边界

`world_acceptance.json` 显示：
- `operation_video_decodes_and_reaches_end_in_browser` PASS
- `browser_reached_ended: true`
- `dropped_video_frames: 1440 / total_video_frames: 2007`（丢帧率 71.8%）
- `human_playtest: "not_judged_by_automation"`

**裁决**：录像 `ended` 不代表真人体验通过，自动化测试正确声明了 `human_playtest: "not_judged_by_automation"`。丢帧率说明 headless 渲染无法代表真实用户体验，属于环境限制而非产品缺陷。✅ 符合 AGENTS.md 的证据约束要求。

---

### 四、最终裁决表

| 严重度 | 编号 | 描述 | 裁决 |
|--------|------|------|------|
| [严重] | 原始 1 | Worker pendingRequests 提前清除致 Retry 拒绝 | ✅ 已修复 |
| [中] | 原始 2 | real_shipments 恢复归零 | ✅ 已修复 |
| [中] | 原始 3 | 变体切换 backendOnline 过时 | ✅ 已修复 |
| [中] | 原始 4 | cancel 路由依赖 source_variant | ✅ 已修复 |
| [中] | 原始 5 | liveTransforms 未定义 | ✅ 已修复 |
| [轻] | 原始 6 | bool 穿透校验 | ✅ 无需修复 |
| [轻] | 原始 7 | 历史货物 Mesh 外观 | ✅ 按设计 |
| [轻] | 原始 8 | MutationObserver 生命周期 | ✅ 无影响 |
| **[中]** | **新发现** | **response 缓存回收依赖非确定性 GC，retention.responses=9 并非确定性行为** | **需人工确认** |
| [轻] | 新发现 | restore() 缺乏 real_shipments 交叉校验 | 建议修复 |

---

### 总体结论

**修复 [中] 新发现后可上线。**

所有原始 [严重] 和 [中] 问题已全部修复并有测试覆盖。新发现 [中] 项（response 缓存非确定性）不影响功能正确性但影响归档行为的一致性。若 `retention.responses === 9` 被视为预期的灵活行为而非精确契约，可直接上线；若要求响应数量严格可预测，需在 `reconcileProtocolCache` 或 `protocol_committed` 路径中增加确定性清理。

技术试玩交付无阻断项。67/67 technical-regression checks 全部 PASS，40/40 world-acceptance checks 全部 PASS，两者的 `human_playtest` 均正确声明为自动化不能替代真人体验。但需注意录像 71.8% 丢帧率与真人现场体验无关——最终交付前需真人试玩确认 VR/交互体感。
