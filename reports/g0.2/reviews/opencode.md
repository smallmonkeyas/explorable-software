[0m
> reviewer · zhanlu/glm-5.3-flash
[0m
[0m✱ [0mGlob "**/game/main.js"[90m 1 match[0m
[0m✱ [0mGlob "**/game/world_worker.js"[90m 1 match[0m
[0m✱ [0mGlob "**/backend/protocol_service.py"[90m 1 match[0m
[0m✱ [0mGlob "**/game/ui.js"[90m 1 match[0m
[0m✱ [0mGlob "**/backend/server.py"[90m 1 match[0m
[0m✱ [0mGlob "**/experiments/protocol/protocol_bridge.cpp"[90m 1 match[0m
[0m✱ [0mGlob "**/experiments/protocol/CMakeLists.txt"[90m 1 match[0m
[0m✱ [0mGlob "**/tools/test_g02_world.mjs"[90m 1 match[0m
[0m✱ [0mGlob "**/reports/g0.2/*.json"[90m 3 matches[0m
[0m✱ [0mGlob "**/reports/validation_report.json"[90m 1 match[0m
[0m→ [0mRead game/main.js
[0m→ [0mRead game/world_worker.js
[0m→ [0mRead game/ui.js
[0m→ [0mRead backend/protocol_service.py
[0m→ [0mRead backend/server.py
[0m→ [0mRead experiments/protocol/protocol_bridge.cpp
[0m→ [0mRead experiments/protocol/CMakeLists.txt
[0m→ [0mRead tools/test_g02_world.mjs
[0m→ [0mRead reports/g0.2/world_acceptance.json
[0m✱ [0mGlob "tests/**"[90m 2 matches[0m
[0m→ [0mRead tests/test_protocol_service.py
[0m→ [0mRead reports/validation_report.json
[0m→ [0mRead knowledge/coverage_registry.json
[0m→ [0mRead reports/g0.2/delivery_checks.json
[0m✱ [0mGlob "experiments/evolution/isolated/v2/CCtpMsgOutBuffer.cpp"[90m 1 match[0m
[0m✱ [0mGrep "JsonEscape|Require|PROXY_HEAD_CMD_DATA"[90m in experiments/protocol · 7 matches[0m
[0m✱ [0mGrep "PROXY_HEAD_CMD_DATA"[90m in experiments/protocol · 15 matches[0m
[0m✱ [0mGrep "MAX_MSG_BUFFER_SEGMENT_SIZE\s*="[90m in experiments · 4 matches[0m
# CTP World G0.2 只读审查报告

审查范围：`game/main.js`、`game/world_worker.js`、`game/ui.js`、`backend/protocol_service.py`、`backend/server.py`、`experiments/protocol/protocol_bridge.cpp`、`experiments/protocol/CMakeLists.txt`、`tests/`、`tools/test_g02_world.mjs`、`reports/g0.2/world_acceptance.json`、`reports/validation_report.json`，并旁证 `knowledge/coverage_registry.json`、`experiments/evolution/isolated/`、`harness_common.h`。全程未修改文件、未执行命令。

---

## 一、重点核对结论（先给答案）

| 审查点 | 结论 |
|---|---|
| 真实 C++ 调用是否被前端伪造 | **未发现伪造**。前端唯一结果来源是 `/api/protocol/execute`（main.js:291）；bridge 直接编译只读参考源 `ctp_agent/.../CCtpMsgOutBuffer.cpp`（CMakeLists.txt:49-58）；worker 仅在 `status==="succeeded" && execution_class==="real_component"` 双条件下生成实体（world_worker.js:157）。前端无任何本地生成 real_component 的代码路径 |
| serial 是否无损字符串 | **是**。bridge 手写 JSON 中 serial 带引号输出为十进制字符串并标注 `serial_encoding`（protocol_bridge.cpp:199）；Python `json.loads` 得到 str，前端 `String()` 无损（world_worker.js:165）；验收记录 `serial_type: "string"`（world_acceptance.json:320）；单测断言 `assertIsInstance(str)`（test_protocol_service.py:45） |
| 唯一/幂等/冲突/失败/超时/取消 | 服务层**完整且有测试**：request_id 正则约束（protocol_service.py:16）、fingerprint 冲突 409（:107）、运行中重复 202（:109）、磁盘重放恢复（:125-129）、timeout 504（:224）、取消 202/409（:233-236）；tests/test_protocol_service.py:55-63、119-146、148-152 全覆盖。**浏览器端集成层只验了成功+幂等重放，失败/超时/取消的 UI 路径未端到端验证**（见 Major-4） |
| 只有成功 real_component 才生成实体 | **是**。world_worker.js:156-159 双重门禁 + request_id 去重（:156）+ `slice(-12)` 防膨胀（:188）；失败时仅 notice（:158） |
| 建设与资源效果 | 正确。relay 改生产周期 45→30（world_worker.js:67）、capacitor 上限 150（:225-227）、archive 研究 1→2（:190）；材料/能量收支与验收断言一致（42→7 的链路可复算） |
| NPC 自主状态机 | 正确。4 巡航点 + 等待 40 tick 轮转（world_worker.js:6-11、80-92），follow 模式独立分支（:75-78）；验收断言位移 >0.05 |
| 九项认知与个人未评估边界 | registry 恰 9 条 entries，全部 `personal_coverage.state === "not_assessed_by_player"` 且 `ai_may_not_set: true`；验收断言 9 节点 + 未代填（test_g02_world.mjs:132-134） |
| 保存恢复的历史标记 | **正确**。restore 强制 `presence: "historical_restored", live_real_component: false`（world_worker.js:108）、`remote.health` 强制 MODEL_ONLY（:105）、`npc.follow` 重置（:106）；UI 区分 REAL LIVE/HISTORY（ui.js:126）；双击历史实体明确提示"没有实时字节流"（main.js:396）；验收断言（test_g02_world.mjs:175） |
| 65534 与当前参考是否混淆 | **未混淆**。独立可执行、独立证据目录、`CTP_BRIDGE_SOURCE_IMPLEMENTATION="isolated_65534_not_current_ctp"`（CMakeLists.txt:67-69）；隔离源与参考唯一差异是常量 65535→65534（constant_change.patch:7-8）；验收断言 source_implementation 与证据目录独立（test_g02_world.mjs:117-118） |
| 完整字节证据与浏览器存档边界 | **正确**。input.bin/segment_N.bin/result.json/stdout/stderr 全部落盘 + sha256 清单（protocol_service.py:196-202）；浏览器内 hex 超 256 字符仅截断显示（ui.js:145），完整文件留在证据目录；游戏存档只存元数据不存字节，恢复实体不冒充实时流 |
| 自动验收是否存在测试后门 | **未发现后门**。`window.__gameTest` 全部是只读 getter（main.js:503-525）；移动用键盘模拟、执行走真实按钮点击；`human_playtest` 字段明确保留 `not_performed...`（test_g02_world.mjs:19） |

---

## 二、发现（按严重程度）

### Major

**M1. 执行中崩溃后，该 request_id 永久不可用（重启恢复承诺有洞）**
- 位置：`backend/protocol_service.py:130`
- 问题：`evidence.mkdir(parents=True, exist_ok=False)` 在落盘 record.json 之前执行；若进程在 mkdir 之后、`_persist`（:222）之前被强杀/断电，磁盘留下无 record.json 的 evidence 目录。重启后同 request_id 重试会在此行抛 `FileExistsError` → 500，且**永远**无法用该 ID 执行。
- 为什么是问题：:125-129 的磁盘恢复机制宣称跨重启幂等，但对"中断执行"这一最需要恢复的场景失效。
- 建议：改为 `exist_ok=True` 并检测"目录存在但无 record.json"时清理重建。
- 需人工确认崩溃窗口是否被部署方式排除（如单机演示可接受）。

**M2. 能量不足时，前端仍把真实执行请求发给后端，之后才补取消**
- 位置：`game/main.js:334-335`（先 `protocol_started` 后无条件 `runRequest`）+ `game/world_worker.js:144-145`（worker 异步拒绝）+ `game/main.js:202-205`（收到拒绝后才 fetch cancel）
- 问题：`postMessage` 是异步的，`runRequest` 的 fetch 先行发出；worker 拒绝后前端才取消。结果是：能量不足也会启动一次真实 C++ 进程再 terminate；若 cancel 网络失败，请求会跑满 timeout。另外 :204 的 cancel 用 `ui.elements.variant.value`（DOM 当前值）而非请求的 `source_variant`，用户此时切换下拉会取消到错误 service（404 后请求继续跑）。
- 为什么是问题：浪费真实执行资源，且取消链路存在竞态；`cancelRequest`（:339）自己都用了正确的 `lastRequest.source_variant`，:204 不一致。
- 建议：执行前先向 worker 请求预检并等回复（或把能量检查放前端主循环最新状态），:204 改用 `message.request_id` 对应的 variant。

**M3. 失败/超时/取消均不退还已扣的 5 点能量，玩家主动取消也一样**
- 位置：`game/world_worker.js:147`（扣费）与 :153-160（失败分支无退款）
- 问题：`protocol_started` 无条件扣 5 能量；`protocol_result` 失败/超时/取消只 notice 不退款。取消是玩家主动行为，与"实验失败消耗能量"的设计合理性不同。
- 为什么是问题：经济语义未声明，且与 M2 叠加时玩家可能"什么都没得到还扣了能量"。
- 建议：明确设计意图；若保留扣费，在 UI 和 NPC 台词中声明"失败实验同样消耗能量"。
- 需人工确认是否设计意图（可能是阶段设计而非缺陷）。

**M4. 浏览器端验收存在关键漏测：失败/超时/取消/能量不足的端到端 UI 路径未验证**
- 位置：`tools/test_g02_world.mjs`（全文件仅 `executePreset` 成功路径 + 一次幂等重放 :105-107）
- 问题：服务层单测已覆盖 timeout/cancel/component-failure（test_protocol_service.py:119-152），但 `runRequest → protocol_result → notice "未生成实体" → 能量已扣` 的浏览器集成路径、能量不足 `execution_rejected` 路径、取消按钮、恢复后立即执行新实验（历史+实时混合显示）均无验收。
- 为什么是问题：`ui.showResponse` 对"result 非 null 但结构不完整"的响应会抛 TypeError（ui.js:142 访问 `result.message.serial` 无防护），这条防御纵深从未被任何测试走到；M2 的竞态也正好落在这条未测路径上。
- 建议：用 fake bridge（后端已有机制）+ 独立端口为浏览器验收补失败/取消/能量不足三例。
- 定性：**验收缺口**，不是测试后门。

### Minor

**m1. 幂等指纹不含 timeout_ms 与 source_variant**
- `backend/protocol_service.py:87`：同 request_id 换 timeout 重试会静默返回旧结果。跨 variant 无实际影响（server.py:80-82 按 variant 路由到独立 service/目录），但指纹语义不完整。建议把 `timeout_ms` 纳入指纹或文档声明。

**m2. `communicate` 二次超时未捕获**
- `backend/protocol_service.py:173-177`：`process.kill()` 后第二个 `communicate(timeout=2)` 若再超时会抛未捕获异常 → 500 且 record 永久停在 running（与 M1 叠加）。概率极低，建议 try/except 兜底。

**m3. 202 进行中重放响应缺 schema_version**
- `backend/protocol_service.py:109`：该响应无 `schema_version` 字段，前端会走 `normalizeFailure` 显示为"本地请求失败"（main.js:293）。正常流程难触达（busy 门禁），但协议不自洽。建议补 schema_version 并让前端区分"进行中"。

**m4. backendOnline 只在页面加载时探测一次**
- `game/main.js:417-422`：后端稍后启动则执行按钮永久禁用，无重试。建议定时重探或在 execute 失败时重探。

**m5. main.js:299-300 两个 if 分支动作完全相同**
- 成功与失败都 postMessage `protocol_result`，冗余写法暗示原意可能是"仅成功才通知"，未来易改出分叉。建议合并为一行并加注释说明失败也要通知（用于 notice）。

**m6. CMakeLists.txt:4 硬编码绝对路径 `D:/prj/item/ctp`**
- 可被缓存变量覆盖，但违反工作区"相对路径优先"约定，换机即失败。建议从环境变量或上级探测。

**m7. server.py:104 `server.protocol_service` 赋值无任何消费者**
- 死代码，建议删除。

**m8. ui.js:112 每帧回写 variant 下拉值**
- 用户展开下拉选择瞬间可能被程序设值打断。建议仅在值变化时写回。

**m9. 建筑规格双份定义**
- `game/world_worker.js:1-5` 与 `game/ui.js:52-56` 重复维护 cost/effect，漂移风险。建议从 worker 单向广播或共享 JSON。

**m10. 验收断言硬编码材料值**
- `tools/test_g02_world.mjs:107`（materials === 42）、:154（=== 7）与初始资源 40 强耦合，改初始资源即碎。建议基于 initialResources 推导。

**m11. request_id 正则未排除 Windows 保留设备名**
- `backend/protocol_service.py:16` 允许 `aux`、`con` 等，在 Windows 上 `mkdir`/写文件会失败 → 500。本地单机低危。建议加保留名黑名单。

---

## 三、可信优点（有文件与行号证据）

1. **真实组件链路无伪造，且防篡改**：bridge 编译只读参考源（CMakeLists.txt:52 引 `${CTP_AGENT}/.../CCtpMsgOutBuffer.cpp`），Qt/日志为 stub 且在 `provenance.source_scope` 显式声明（protocol_service.py:215）；每次响应带 `executable_sha256`，且有测试验证重建后哈希刷新（test_protocol_service.py:154-160）。
2. **bridge 是薄适配器并自证**：字节级校验 proxy 字段、帧长、分片与输入 memcmp 一致（protocol_bridge.cpp:151-176），并在 `verification.scope` 中明确"test adapter only; not production reassembly"（:204）——不冒充业务重组验证。
3. **实体生成门禁坚固**：world_worker.js:156-159 双条件 + request_id 去重；即使存档被手工注入 `presence: "live_real_component"`，restore 的 map（:108）也会强制改写为 historical_restored——**存档无法伪造实时真实实体**。
4. **双世界隔离可追溯**：reference 与 isolated_65534 使用独立可执行、独立证据目录（server.py:120-123）、独立 source_implementation 标记；隔离副本差异仅一个常量（constant_change.patch），参考仓库未改（evolution `reference_source_unchanged: true`）。
5. **验收报告与证据自洽**：world_acceptance.json 中 4 次执行的 request_id、分片数（14→1 片 37B；65516→1 片 65539B；65517→2 片 [65539,5]；isolated 65516→2 片 [65538,5]）、sha256、serial_type 与代码逻辑完全对得上；35/35 通过且 `unique_check_names: true`。
6. **诚实的边界声明**：registry 的 unknowns/conflicts/next_verification 完整保留（如 GEN-K-SERVER-IN-BUFFER-001 的静态风险"未运行复现"、GEN-CONFLICT-CONTINUATION-HEADER 冲突不静默合并）；NPC 台词在游戏内复述同一边界（world_worker.js:191-193）；`human_playtest` 保留门禁；`validation_report.json` 的 `human_review_required` 列出 4 项待人工事项。

---

## 四、未验证项（不做断言）

1. **`reports/g0.2/delivery_checks.json` 顶层 `result` 仍为 `"running"`**（:4）——尽管 11 个步骤全部 `passed: true` 且末步 archive 已完成（exit 0），按你的指示不将其视为最终交付结论；需等其落终态后复核。
2. **真人试玩未做**——这是保留门禁，本报告不对游戏性、好玩度、留存意图做任何判断。
3. 字节布局断言（Proxy 头 4B、CTP 头 19B、首片容量 65516）仅在 MSVC x64 Debug little-endian 范围内成立（registry GEN-K-PROTO-LAYOUT-001 unknowns 已声明），其他平台未实测。
4. 后续裸分片进入真实 `CCtpMsgInBuffer` 的行为风险（GEN-K-SERVER-IN-BUFFER-001）仍是静态风险候选，未运行复现——游戏不涉及该路径，但不应外推"安全"。
5. 本次为静态审查：未构建、未运行任何测试或服务；所有"通过"结论均来自对已落盘报告与源码的交叉核对，非本机复跑。

---

## 五、总体结论

**修复后上线。** 无 blocker：核心诚信链路（真实 C++ 调用、serial 无损字符串、成功门禁、历史标记、双世界隔离、个人认知边界、证据落盘）全部经得起源码级核对，且自动验收无测试后门。上线前应优先处理 M1（恢复鲁棒性）、M2（取消竞态与错误 variant 取消）、M4（补浏览器端失败/取消/能量不足验收）；M3 需产品侧确认能量语义后文档化。真人试玩门禁保持未决。
