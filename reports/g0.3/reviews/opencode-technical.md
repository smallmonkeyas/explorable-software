[0m
> reviewer · zhanlu/deepseek-v4-pro
[0m
[0m→ [0mRead game/main.js
[0m→ [0mRead game/ui.js
[0m→ [0mRead game/world_worker.js
[0m→ [0mRead backend/protocol_service.py
[0m→ [0mRead backend/server.py
[0m→ [0mRead tests/test_protocol_service.py
[0m→ [0mRead tools/test_g03_world.mjs
[0m→ [0mRead tools/test_g03_technical_regression.mjs
现在我已读取全部 8 个文件，下面按严重程度列出审查发现。

---

## 审查报告

### [严重] `world_worker.js:250` — 失败响应提前清除 pendingRequests，导致后续同 ID 恢复被拒绝

`protocol_result` 处理器中 `pendingRequests.delete(requestId)` 无条件执行（第 250 行），然后才在第 251-253 行检查 status 是否为 succeeded。当 HTTP 响应丢失导致 `runRequest` 将 `normalizeFailure`（status="failed"）发送给 worker 后，pendingRequests 已被清空。用户点击 Retry 按钮时，`main.js:810` 直接调用 `runRequest(lastRequest, true)` 跳过 `prepareExecution`（即不重新授权），后端返回幂等重放成功后，worker 因 `pendingRequests.get(requestId)` 为 undefined 而拒绝，输出"未授权或世界不匹配"。

**可复现条件**：后端成功提交结果后，HTTP 响应在传输中丢失，且所有后续轮询（`fetchTerminalResponse`）在 deadline 内均超时 → normalizeFailure 发送失败结果到 worker → pendingRequests 被清除 → 用户点 Retry → 后端返回幂等重放成功 → worker 拒绝。

**最小修复**（二选一）：
- 方案 A：将 `pendingRequests.delete(requestId)` 移到第 253 行 return 之前，并在第 251 行判断失败时也删除（即仅成功/失败时才清除，不要在处理前清除）。然后让 Retry 流程重新通过 `prepareExecution` 授权。
- 方案 B：在 worker 的 `protocol_result` 中，当 `pendingRequests` 找不到时，额外检查 `response.idempotent_replay === true && !state.protocol_objects.some(...)`，若满足则视为合法恢复，直接创建实体（但仍需校验 `source_variant`）。

**必要测试**：模拟 HTTP 响应丢失且全部轮询超时后点 Retry，验证实体被创建且无重复扣能/奖励。

---

### [中] `world_worker.js:156,161` — 恢复存档时 `real_shipments` 被静默归零

`restore()` 中 `state.remote` 的校验循环（第 160 行）会对 `real_shipments` 等字段进行 `Number.isFinite` 与正数检查，若不存在或异常则置为 0（第 161 行）。该字段在第 284 行随每次真实协议提交递增，但存档恢复后丢失所有历史累计计数。虽然不影响资源/玩法，但直接违反了"历史证据完整性"的设计原则，且 `TEST_G03_TECHNICAL_REGRESSION.MJS:332` 期望 `retention.responses === 9` 所依赖的计数语义会被此行为模糊。

**最小修复**：在 `restore()` 中为 `real_shipments` 增加显式从 saved 恢复的逻辑，并确保负值/非数字校验只作用于队列/库存等物理状态字段。

---

### [中] `main.js:776,822` — 变体切换后 `backendOnline` 可能短暂过时

`ui.elements.variant.onchange`（第 819-822 行）调用 `refreshBackendHealth()` 但不 `await`，因此异步 HTTP 请求在后台飞行。若用户在变体切换后立即点击"执行"，第 745-748 行 `backendOnline` 仍为前一变体的值。虽然后端 `server.py:110` 会拒绝不存在变体的请求（返回 400），但若前一变体恰为 "reference"（bridge 可用），用户切换到 "isolated_65534" 时 `backendOnline` 仍为 true，Execute 不会被前端阻止，实际请求却因 `variant not in protocol_services` 被后端拒绝。用户体验上会看到一次不必要的 HTTP 400 往返。

**最小修复**：在 `onchange` 中 `await refreshBackendHealth()`，或在函数开始时将 `backendOnline` 立即置为 false 直到 health 返回。

---

### [中] `server.py:108` — cancel 路由隐式依赖请求体中的 `source_variant`

`do_POST`（第 106-111 行）对所有 POST 路由统一调用 `body.pop("source_variant", "reference")`，再用 `variant` 索引 `protocol_services`。`/api/protocol/cancel` 的路由处理在第 114-115 行，但 `variant` 已在第 108 行被 pop。当 cancel 请求体不携带 `source_variant` 时，`variant` 默认为 "reference"，cancel 会被路由到 reference 服务而非实际执行的服务（如 "isolated_65534"）。虽然 `main.js:799` 总是发送此字段，但 HTTP API 作为独立接口缺少防御性校验。

**最小修复**：cancel 路由单独解析 `source_variant`（不从 body pop），或从 `_records` 中反查 request_id 所属服务，避免依赖请求体字段。

---

### [中] `test_g03_technical_regression.mjs:240` — 未定义变量 `liveTransforms`

```javascript
check('four_protocol_results_have_distinct_visible_world_positions', liveTransforms.length === 4 && ...)
```

`liveTransforms` 在全文件 409 行中从未声明或赋值。该行会抛出 `ReferenceError`，导致测试在到达此处时崩溃，整个 `checks` 数组不包含此条目及后续检查。实际上，该断言期望验证 4 个协议实体在三维空间中互不重叠且可见，但从未执行。`report.result` 只能在未进入 `catch` 块时设为 `'passed'`（第 397 行），所以此异常会被第 398-400 行的 `catch` 捕获，测试最终标记为 `failed`，但失败原因被隐藏为 "unexpected_world_acceptance_error"。

**最小修复**：在第 239 行后添加：
```javascript
const liveTransforms = await page.evaluate(() => window.__gameTest.getProtocolObjectTransforms());
```
并在第 240 行前检查该值非空。同时增加独立测试确保此断言过去曾通过或当前数据正确。

**需人工确认**：此测试文件是否曾被成功执行并生成过 PASS 报告？若存在历史基线，可与当前失败信息对比。

---

### [轻] `protocol_service.py:76-78` — `timeout_ms` 允许 bool 穿透校验

第 78 行 `isinstance(timeout_ms, bool)` 明确排除了布尔值，但同时 `message_type` 和 `proxy_id` 也有相同检查（第 74、76 行）。由于 Python 中 `bool` 是 `int` 的子类，`isinstance(True, int)` 返回 `True`，因此这些显式布尔检查是正确且必要的。但 `timeout_ms` 使用的是同一个 `isinstance(value, bool) or not isinstance(value, int)` 模式——在当前代码中是正确的，但容易在重构时被遗漏。非 bug，仅防御性标记。

---

### [轻] `main.js:583` — `loadHistoricalCargo` 设置 `protocolResponses` 但不更新 Mesh 外观

历史货物通过双击触发后被加载到内存（`protocolResponses.set`），但 `group.userData.live` 保持 `false`，货物 Mesh 仍以线框半透明渲染。UI 文本正确标记为"历史恢复"，但视觉与交互状态不一致——用户看到的是线框货物却有完整的结构拆解面板。设计上可能无需修复（历史货物不应显示为"live"），但在视觉设计审查中值得确认意图。

---

### [轻] `tools/test_g03_world.mjs:91-92` — `MutationObserver` 的 `observe` 在 `machine-status` 元素上注册，但 `element` 通过 `document.getElementById` 获取，若元素在 observer 注册后被替换（如 SPA 重渲染），observer 失效

当前 `createGameUi` 使用 `innerHTML` 一次性填充（`ui.js:13`），无后续替换，故现状下安全。但架构上 observer 的生命周期未与 UI 刷新机制耦合，属脆弱依赖。

---

### 总体结论

**修复 [严重] 项后可上线。** [严重] 项（worker 提前清除 pendingRequests 导致 Retry 失败）在正常网络条件下不触发（后端响应正常情况下会被 `fetchTerminalResponse` 轮询捕获），但在网络波动 + 后端已成功提交的边界场景下会导致玩家损失协议实体。建议优先修复该项并通过 `test_g03_technical_regression.mjs` 补充对应的网络异常恢复测试。
