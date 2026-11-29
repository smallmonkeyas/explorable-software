[0m
> reviewer · zhanlu/glm-5.3-flash
[0m
[0m✱ [0mGlob "*"[90m 100 matches[0m
[0m✱ [0mGlob "reports/**/*"[90m 100 matches[0m
[0m→ [0mRead backend/protocol_service.py
[0m→ [0mRead backend/server.py
[0m→ [0mRead game/main.js
[0m→ [0mRead game/world_worker.js
[0m→ [0mRead experiments/protocol/protocol_bridge.cpp
[0m→ [0mRead tests/world_process_fixture.py
[0m→ [0mRead tools/run_g02_delivery_checks.py
[0m→ [0mRead tools/archive_g02_evidence.py
[0m→ [0mRead reports/g0.2/delivery_checks.json[90m [limit=120][0m
[0m→ [0mRead reports/g0.2/world_acceptance.json
[0m→ [0mRead reports/g0.2/delivery_checks.json[90m [offset=121][0m
[0m→ [0mRead reports/g0.2/evidence_manifest.json
[0m→ [0mRead reports/validation_report.json[90m [limit=100][0m
[0m→ [0mRead tools/test_g02_world.mjs
[0m→ [0mRead tests/test_protocol_service.py
[0m→ [0mRead game/ui.js
[0m→ [0mRead knowledge/coverage_registry.json
[0m→ [0mRead tools/build_protocol_bridge.py
[0m→ [0mRead reports/g0.2/reviews/zhanlu.md
[0m→ [0mRead reports/g0.2/reviews/opencode.md
[0m→ [0mRead experiments/protocol/CMakeLists.txt
[0m→ [0mRead tests/test_evidence_tools.py[90m [limit=60][0m
[0m→ [0mRead .gitignore
[0m✱ [0mGrep "MAX_MSG_BUFFER_SEGMENT_SIZE|6553[45]"[90m in experiments/evolution · 51 matches[0m
[0m→ [0mRead reports/validation_report.json[90m [offset=280][0m
[0m→ [0mRead reports/g0.2/ctp_component_rules.json
# CTP World G0.2 第二轮独立只读审核报告

**方法**：全程只读静态分析，未执行 shell、未修改文件。本轮亲自读取：`backend/protocol_service.py`、`backend/server.py`、`game/main.js`、`game/world_worker.js`、`game/ui.js`、`experiments/protocol/protocol_bridge.cpp`、`experiments/protocol/CMakeLists.txt`、`tests/world_process_fixture.py`、`tests/test_protocol_service.py`、`tests/test_evidence_tools.py`、`tools/run_g02_delivery_checks.py`、`tools/archive_g02_evidence.py`、`tools/build_protocol_bridge.py`、`tools/test_g02_world.mjs`、`knowledge/coverage_registry.json`、`reports/g0.2/delivery_checks.json`、`reports/g0.2/world_acceptance.json`、`reports/g0.2/evidence_manifest.json`、`reports/validation_report.json`、`reports/g0.2/ctp_component_rules.json`。所有“通过”结论均来自本轮对落盘源码与报告的交叉核对，非沿用历史审查结论。

---

## 一、首轮 Major 回核结果（逐项，均以本轮源码/报告为证）

| 首轮 Major | 本轮结论 | 证据 |
|---|---|---|
| 授权先于 HTTP（opencode-M2） | **已修复** | `main.js:326-377` 先 `prepareExecution`（:361）等待 worker `protocol_prepared`（:203-209），拒绝/超时（:311-315，含 `protocol_abort` 撤销授权）均不发 HTTP；`world_worker.js:143-157` 预检校验变体、ID 重复、能量≥5 |
| 仅真实成功扣 5 能量（zhanlu-M1/M2、opencode-M3） | **已修复** | `world_worker.js:175-179` 仅 `status==="succeeded" && result.execution_class==="real_component"` 才 `energy -= 5`；失败/超时/取消三例 `energy_before === energy_after`（world_acceptance.json:571-596）；UI 明示规则（ui.js:18） |
| 中断目录不冒充成功、同 ID 不重放执行（opencode-M1） | **已修复** | `protocol_service.py:137-171` 恢复为 `failed`（`interrupted_request_recovery_without_reexecution`），不重执行；`tests/test_protocol_service.py:168-182` 验证原 input.bin 未动、重放幂等 |
| 失败/超时/取消/零能量浏览器路径（opencode-M4） | **已补齐** | `tests/world_process_fixture.py` 受控替身（文件头与启动横幅均声明非真实组件，`real_ctp_component_executed: false`，:20、:44）；`test_g02_world.mjs:289-343` 九项端到端检查，验收 49 项中含全部异常路径且零能量路径以 HTTP 请求计数证明未发出（:334-338） |
| 恢复后新真实执行与历史共存 | **通过** | `world_worker.js:109` 恢复强制 `historical_restored`；`test_g02_world.mjs:273-282` 5 实体混合空间分离；恢复流程强制 `remote.health="MODEL_ONLY"`（:106） |
| EXE 执行前后身份（zhanlu-M5） | **已修复** | `protocol_service.py:197`（执行前）与 ：226-229（执行后比对，变化即拒绝）、:260-261 落入 provenance；`test_protocol_service.py:161-167、184-190` 双向覆盖 |
| 验收/清单/交付链一致性（zhanlu-M3） | **已修复** | manifest 新增 `acceptance_request_ids`（evidence_manifest.json:7-13），5 个 request_id 与当前 acceptance、归档目录三方一致；`delivery_checks.json` 已落终态 `passed`（:4、:153-158），不再是首轮的 running 状态 |
| 首轮 Minor 批量 | **基本修复** | 指纹含 timeout_ms（protocol_service.py:86）；二次 communicate 捕获（:216-225）；202 响应带 schema_version（:110）；健康每 5s 重探（main.js:470）；Windows 保留名拦截（:17、:50，含测试 ：89-91）；材料断言改为推导（test_g02_world.mjs:239-240）；variant 回写仅在不同步时（ui.js:112）。**未修**：建设规格双份定义（见 Minor-6） |

## 二、指定专项核对（本轮源码级）

- **真实 C++ 未被前端伪造**：前端无任何协议算法；唯一来源 `/api/protocol/execute`（main.js:296）。bridge 直接编译只读参考源 `D:/prj/item/ctp/.../CCtpMsgOutBuffer.cpp`（CMakeLists.txt:52；build_protocol_bridge.py:33、:76 标记 `read_only_reference`），Qt/日志为 stub 且在 `source_scope` 声明（protocol_service.py:263）。验收 5 次执行 `executable_sha256=97901ac8…` 与构建步骤 stdout 哈希一致。
- **serial 十进制字符串**：bridge 以带引号十进制写出并标注编码（protocol_bridge.cpp:199-200）；worker `String()`（world_worker.js:184-185）；验收 `serial_type:"string"`；单测断言 `assertIsInstance(str)`（test_protocol_service.py:45）。无 Number 转换路径。
- **幂等冲突**：fingerprint 覆盖 payload+全部协议参数含 timeout_ms（protocol_service.py:80-88），冲突 409（:106-108、server.py:91-92），运行中重复 202（:109-110）；测试覆盖（test_protocol_service.py:55-65）。
- **隔离 65534**：独立源副本仅差常量 65535→65534（experiments/evolution/isolated/v2/CCtpMsgOutBuffer.cpp:6 vs v1:6；constant_change.patch）；独立 target 与 `CTP_BRIDGE_SOURCE_IMPLEMENTATION="isolated_65534_not_current_ctp"`（CMakeLists.txt:60-69）；独立证据根（server.py:119-122）；演进报告 `reference_source_unchanged: true`（delivery_checks.json:44）。
- **MODEL_ONLY / 个人认知**：远端设施初始与恢复均强制 MODEL_ONLY（world_worker.js:21、:106）；registry 恰 9 条，全部 `not_assessed_by_player` + `ai_may_not_set:true`；UI 仅展示 P 状态不代填（ui.js:79）。
- **替身与真实证据区分**：acceptance 中 `executions`（5 次真实）与 `exception_executions`（3 次受控，`real_ctp_component_executed:false`）分列（world_acceptance.json:379-605）；替身 fixture 产物（`execution_class:"controlled_process_fixture"`）若到达 worker 会被执行级别门禁拒绝（world_worker.js:175）。
- **数量核对**：验收 49/49（checks 名称逐一枚举与 test_g02_world.mjs 一致，`unique_check_names:true`）；Python 16 项（test_protocol_service.py 11 + test_evidence_tools.py 5，与 delivery stdout 测试名吻合）；交付链 10/10 且终态 passed；request_id 5 个且三处一致；归档 5 执行 42 文件（8+8+9+9+8），acceptance 与 manifest 的工件 sha256/size 逐条比对一致，`acceptance_sha256` 前缀 `a33184f5a24b` 即归档根目录名。SHA-256 具体哈希值无法离线复算（需人工确认），但结构链一致。

## 三、发现（Blocker / Major / Minor）

### Blocker
无。

### Major
无。首轮两份报告的全部 Major 均已在源码与验收中核实修复，未发现新的中等级别正确性/并发缺陷。

### Minor

1. **`backend/protocol_service.py:102-104,137-171` — 崩溃窗口可让恢复流程覆盖“孤立的已成功 response.json”**。`_persist` 先写 response.json 后写 record.json；若恰在两写之间崩溃，重启后恢复分支判定“无终态记录”，用 failed 恢复响应覆盖原 succeeded response.json。方向保守（不虚报、不扣能量，result.json/分片字节仍在），但丢失了一份成功响应记录。建议：恢复分支发现已有 response.json 时采信其为终态而非覆盖。
2. **`game/world_worker.js:179` vs `:181-205` — 先扣能量后构建实体对象，非原子**。若服务端返回 succeeded 且 `execution_class==="real_component"` 但 result 缺 `message.serial`/`segments`（服务端 ：242 只校验 request_id 与 status，不校验结构），worker 在 ：184/:194 抛异常，能量已扣、无实体、pending 已删。当前 bridge 哈希钉定且结构完整，该路径不可达（需人工确认可接受）；建议先构建并校验对象、最后扣能量并包 try/catch。
3. **`game/main.js:291-308` + `:455-457` — 执行中刷新/关闭页面：真实执行在服务端完成但 `protocol_result` 永不到达 worker**。结果：证据落盘但世界无实体、能量未扣（经济口径 fail-open，非造假）。建议：加载时对 `runtime/executions` 近期记录与存档做对账提示，或在文档中声明该口径。
4. **`backend/protocol_service.py:186-201` — 锁释放到 Popen 之间无异常保护**。写 input.bin/request.json 或 Popen 抛错时，记录永久停留 `queued`，同 ID 之后只会 202（:109-110），目录已占位。建议该段包 try/except，失败时落终态 record。
5. **`backend/protocol_service.py:40` — `_records` 随请求无界增长**（含从磁盘回灌的 ：135）。长驻本地服务内存缓慢上涨。建议加上限或 LRU（磁盘重放路径已可兜底）。
6. **`game/ui.js:52-56` 与 `game/world_worker.js:1-5` — 建设规格仍双份定义**（首轮 m9 未修），漂移风险。建议单向广播或共享 JSON。
7. **`tools/run_g02_delivery_checks.py:120-123` — 交付链前置健康检查未断言 `real_bridge_available`**，桥缺失只能等到验收第 2 项才失败。建议预检即校验各 variant 的桥可用性。
8. **`reports/g0.2/executions/` 下并存历史归档根 `a5b0593c0772`、`5790b2c965f1` 与当前 `a33184f5a24b`**，消费者须以 evidence_manifest.json 为准。是否保留作证据历史需人工确认；建议在 manifest 或 README 显式声明“仅最新 manifest 所指根为有效”。
9. **`game/main.js:357,362-367` — 预检拒绝路径不恢复 retry 按钮可用性**（仅 runRequest 内恢复）。体验小瑕疵，不影响正确性。

## 四、保留门禁与未验证项

- **真人试玩仍未执行**：两份报告均如实记录 `human_playtest: "not_performed_automation_cannot_judge_fun_or_return_intent"`（delivery_checks.json:152、world_acceptance.json:616）。本报告不对游戏性做任何判断。
- 受控替身 fixture 的成功结果路径（`controlled_process_fixture` 被 worker 拒绝）未在浏览器端实际演练，属门禁冗余验证缺口，非缺陷。
- 验收/清单中具体 SHA-256 值未离线复算（只读约束），结构一致性已核对；字节布局断言仍限于 MSVC x64 Debug little-endian 范围（registry unknowns 已声明）。

## 五、总体结论

**可直接上线（G0.2 自动化交付范围）。** 首轮全部 Major 已修复并有源码行号与验收证据支撑；核心诚信链（真实 C++ 调用、serial 无损、成功门禁、中断恢复、EXE 身份、双世界隔离、个人认知边界、5 项证据链一致性）本轮逐一回核通过。上列 9 项 Minor 均不阻塞发布，建议随下一迭代处理；真人试玩门禁保持未决。
