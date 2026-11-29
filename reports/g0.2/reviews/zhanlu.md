湛卢有新版本 1.8.1（当前 1.7.1），可运行 zl upgrade 升级。
log stream error: write after end
[0m
> reviewer · moma/deepseek-v4-pro
[0m
[0m→ [0mRead .
[0m→ [0mRead README.md
[0m→ [0mRead reports/g0.2/world_acceptance.json
[0m→ [0mRead reports/validation_report.json
[0m→ [0mRead reports
[0m→ [0mRead tools/test_g02_world.mjs
[0m→ [0mRead tools/run_g02_delivery_checks.py
[0m→ [0mRead tools/archive_g02_evidence.py
[0m→ [0mRead backend
[0m→ [0mRead game
[0m→ [0mRead experiments
[0m→ [0mRead tests
[0m→ [0mRead backend/server.py
[0m→ [0mRead backend/protocol_service.py
[0m→ [0mRead game/main.js
[0m→ [0mRead game/world_worker.js
[0m→ [0mRead game/ui.js
[0m→ [0mRead experiments/protocol
[0m→ [0mRead experiments/protocol/protocol_bridge.cpp
[0m→ [0mRead tests/test_protocol_service.py
[0m→ [0mRead tests/test_evidence_tools.py
[0m→ [0mRead experiments/evolution
[0m→ [0mRead experiments/interactive
[0m→ [0mRead contracts
[0m→ [0mRead knowledge
[0m→ [0mRead knowledge/coverage_registry.json
[0m→ [0mRead game/styles.css[90m [limit=50][0m
[0m✱ [0mGlob "*"[90m in reports/g0.2 · 53 matches[0m
[0m✱ [0mGlob "**/*"[90m in runtime · 100 matches[0m
[0m→ [0mRead reports/g0.2/delivery_checks.json[90m [limit=50][0m
[0m→ [0mRead reports/g0.2/evidence_manifest.json
[0m→ [0mRead reports/g0.2/ctp_component_rules.json
[0m→ [0mRead experiments/evolution/results
[0m→ [0mRead experiments/protocol/results
现在让我读取一些关键的执行结果文件和演进报告，以完成审查。
[0m→ [0mRead reports/g0.2/delivery_checks.json[90m [offset=51][0m
现在我已拥有完整的审查材料。以下是最终报告：

---

# CTP World G0.2 独立只读审查报告

**审查范围**：`backend/`、`game/`、`experiments/protocol/`、`tests/`、`tools/test_g02_world.mjs`、`tools/run_g02_delivery_checks.py`、`tools/archive_g02_evidence.py`、`reports/g0.2/world_acceptance.json`、`reports/validation_report.json`、`README.md`  
**方法**：只读静态分析，不修改任何文件，不执行命令。

**注**：`delivery_checks.json` 正在后台重建，当前磁盘版本为非最终状态（`result: "running"`，缺少 `finished_at`），以下涉及该文件的判断均标注"需以重建完成后的版本为准"。

---

## [严重] Blocker

无。

---

## [中] Major

### M1 `game/main.js:333-334` + `game/world_worker.js:143-150` — 能量扣除不可回滚

- **问题**：`executeNew()` 在执行 HTTP 请求前先发 `protocol_started` 到 Worker，Worker 立即扣除 5 能量（world_worker.js:147）。若后续 HTTP 请求失败、超时或被取消，`protocol_result` 返回非 `succeeded`，Worker 仅打印错误通知（world_worker.js:158）**不返还能量**。玩家首次操作若遇到后端不可用或超时，5 能量永久消失。虽有每 tick +0.025 被动恢复，但对新玩家体验影响显著。
- **复现**：启动前端，不启动后端 → 靠近设备按 E → `backendOnline` 为 false → `executeNew` 提前返回（main.js:311），此时不会触发 Worker 扣除，安全。但若后端刚关闭导致 HTTP 500 → `runRequest` 发送 `protocol_result`（status=failed）→ Worker 已扣能量不回滚。
- **建议**：将能量扣除逻辑从 `protocol_started` 移至 `protocol_result` 成功分支（world_worker.js:189 之后），或失败时显式返还 5 能量。

### M2 `game/main.js:299-300` — 失败路径与成功路径使用同一 `protocol_result` 频道无区分

- **问题**：无论 status 是 succeeded 还是 failed，都以同一消息类型 `protocol_result` 发送到 Worker。Worker 仅在 world_worker.js:157 过滤 `response.status !== "succeeded"` 来拒绝创建实体，但失败时的通知信息不足以让玩家了解能量已经丢失。
- **建议**：失败时发送独立消息类型（如 `protocol_failed`），Worker 可显式返还能量并展示补偿提示。

### M3 `reports/g0.2/world_acceptance.json` 与 `reports/g0.2/evidence_manifest.json` — 引用不同 request_id 集合

- **问题**：盘上 `world_acceptance.json` 的 4 个 execution request_id（0109215e、658a8023、437508eb、9c0f0a24）与 `evidence_manifest.json` 中记录的 4 个 request_id（93b41e07、1703f4f6、787dd4fd、3079447c）**完全不同**。`evidence_manifest.json:6` 声明的 `acceptance_sha256` 指向的是已被覆盖的旧版 `world_acceptance.json`（此旧版在 delivery_checks.json stdout 中可验证，行133）。当前磁盘状态是：接受报告来自运行 C，但证据清单来自运行 B。
- **证据**：`delivery_checks.json` 的步骤 `real_browser_world_acceptance` stdout（行133）显示原始 request_ids 为 93b41e07/1703f4f6/787dd4fd/3079447c，与 evidence_manifest 一致，但与当前 `world_acceptance.json` 不一致。
- **原因**：`world_acceptance.json` 被后续独立运行覆盖，archive 未重新执行。这本身是操作顺序问题而非代码 bug，但说明 `archive_g02_evidence.py` 缺乏对 acceptance 完整性的交叉验证。
- **建议**：在 evidence_manifest 中写入 `acceptance_sha256` 的同时也存储 `acceptance_request_ids` 列表供交叉比对。

### M4 `backend/protocol_service.py:42` — `self.executable_sha256` 为死代码

- **问题**：构造函数行42计算并存储 `self.executable_sha256`，但整个类中从未读取该属性。`execute()`（行117）和 `health()`（行243）均独立调用 `sha256(self.executable)`。这让维护者误以为存在缓存机制。
- **建议**：删除行42的赋值、或统一用 `self.executable_sha256` 并在每次构造/health 时更新。

### M5 `backend/protocol_service.py:117` — EXE hash 在锁外计算，与进程执行存在 TOCTOU 窗口

- **问题**：行117 `executable_sha256 = sha256(self.executable)` 在 `with self._lock:`（行119）之前执行。若在此期间 EXE 文件被重建（例如并发 npm run build），则写入响应的 hash 可能与行158 `subprocess.Popen` 实际执行的文件不同。窗口极小（两行代码间），但在自动化流水线构建场景下可能触发。
- **建议**：将 sha256 计算移到 lock 内部，或从子进程实际路径二次验证。

### M6 `game/main.js:455-456` — 恢复后历史协议实体全部压缩到同一排

- **问题**：非 live 实体的渲染逻辑将所有历史对象放置在 `y=1.1, z=4.4 + row*1.05` 的狭窄带状区域，而 live 实体有 `y=2.3+sin()` 动画和递增 z 偏移。历史实体虽 x 可区分，但视觉上被"归档"到角落，缺少空间个性。虽然 `world_acceptance.json:219` 检查通过了空间可区分性（因 x 不同），但这对玩家而言是降级体验。
- **影响**：恢复后的世界看起来像是"所有旧实验被压缩到一排"，削弱了"每个实验都有独立空间位置"的宣称。
- **建议**：为历史实体恢复原始创建位置或使用更分散的布局。

---

## [轻] Minor

### m1 `tools/test_g02_world.mjs:97` — 浮点能量比较无容差

`afterFirst.energy < initialResources.energy` 使用严格浮点比较。当前恰好成立（95.225 < 100），但 tick 恢复 0.025 的累积使此比较在高 tick 环境中潜在不稳定。建议：`afterFirst.energy < initialResources.energy - 1e-6`。

### m2 `tools/test_g02_world.mjs:154` — 建设材料检查硬编码不健壮

`afterBuild.resources.materials === 7` 依赖精确初始值和中间过程零干扰。若世界 tick 间 remote stock 变化，此断言可能失败。建议：`initialMaterials - 20 - 25` 或基于预期消耗。

### m3 `tools/test_g02_world.mjs:179` — 坐标比较使用 `toFixed(2)` 字符串化

`item.position.map(v => v.toFixed(2)).join(',')` 将数值转为字符串进行去重，依赖网格精度。若未来坐标偏离精确值的倍数，可能误报。建议：使用数值 epsilon 比较。

### m4 `backend/protocol_service.py:172` — `time.sleep(0.01)` 高频轮询

等待子进程时以 10ms 间隔轮询，3000ms 超时内最多 300 次唤醒。对每条执行请求这不是显著开销，但在高并发场景下可优化为使用 `WaitForSingleObject`（Windows）或增大间隔。

### m5 `game/ui.js:52-56` vs `game/world_worker.js:1-5` — BUILDING_SPECS 定义重复

建设蓝图在两个文件中独立定义（中继塔/电容/档案），内容相同但无共享来源。未来修改需手动同步两份。建议：提取为共享常量或从 Worker 导出到主线程。

### m6 `reports/validation_report.json:316-319` — `json_schema_runtime_validation` status 与 reason 矛盾

`"status": "passed"` 但 `"reason": "校验器尚未执行"`。虽然这可能是 Schema 工具存在但验证结果缓存的表示，但 `passed` 与 `尚未执行` 的并列容易误导审计者。建议：未执行时使用 `"skipped"` 或 `"not_executed"`。

### m7 `experiments/protocol/protocol_bridge.cpp:48-57` — `HexCompact` 对大输入产生膨胀 JSON

`frame_hex` 输出完整十六进制（`data.size() * 2` 字节），对 65539 字节 frame 产生约 131KB 十六进制字符串嵌入 `result.json`。对大 payload 的 result.json 体积不必要地膨胀。建议：对大 frame 使用外部 `.bin` 文件引用而非内联 hex。

### m8 `backend/protocol_service.py:162` — `communication timeout` 硬编码为 2 秒

进程终止后 `process.communicate(timeout=2)` 无配置项。对异常进程需 2 秒才能 kill，但在正常情况下无影响。

---

## 各专项审查结论

| 审查项 | 状态 | 详情 |
|--------|------|------|
| 每次实际 EXE 哈希 | ✅ 正确 | `execute()` 行117和 `health()` 行243均实时计算 |
| 新进程 serial 边界 | ✅ 正确 | `fresh_component_process_per_request` 模型，每次请求独立进程，serial 从 CTP header 读取 |
| 重复请求奖励 | ✅ 正确 | Worker 行156检查 `request_id` 是否已存在，避免重复推入 materials/research |
| 失败与取消后的世界提交 | ❌ 缺陷 | 能量预扣不可回滚（见 M1） |
| 资源扣除竞态 | ✅ 安全 | `busy` flag + Worker 单线程保证串行化 |
| 恢复后实时/历史混淆 | ✅ 正确 | `presence: "historical_restored"` 与 `live_real_component: false` 正确标记；双击行为分离 |
| 多个协议实体是否重叠 | ✅ 可区分 | x 轴分散，4 实体空间独立 |
| 俯视/微观检视是否实测 | ✅ 已测 | `test_g02_world.mjs:101-103` 双击检视、`:180-182` overhead 截图 |
| 双世界是否只是UI切换 | ✅ 真实 | 隔离变体有独立 EXE、不同分片数、不同 `source_implementation` 声明 |
| MODEL_ONLY 与个人认知边界 | ✅ 清晰 | `remote.health = "MODEL_ONLY"`、NPC 对话明确警告、所有 personal_coverage 为 `not_assessed_by_player` |
| 失败报告是否留痕 | ✅ 有 | `reports/g0.2/history/` 含多轮失败记录、截图和验收 JSON |

---

## 可接受范围

- 单进程请求模型（`fresh_component_process_per_request`）在当前规模下合理，对真实组件行为证据充分。
- `world_worker.js` 的串行化模型（单 Worker + 50ms tick interval）对 JS 主线程交互是安全的。
- 知识账本（GEN-K-*）正确区分了已执行/未执行/静态风险/知识迷雾四个层级，没有虚报覆盖。
- 证据归档流程的 SHA-256 校验链路（`archive_g02_evidence.py:56-63`）正确验证了每个归档文件的完整性。

## 剩余风险

1. **能量回滚缺失**（M1）是当前最直接影响玩家体验的缺陷，但可通过手动 re-execute 绕过。
2. **TOCTOU 哈希窗口**（M5）在手动操作场景下几乎不可触发，但在 CI 自动化构建流水中可能暴露。
3. **delivery_checks.json 当前为非最终状态**，需等待重建完成后再次验证证据链一致性（M3 可能随重建自动消解）。
4. 知识账本中 `GEN-K-TRANSPORT-PARSER-001` 和 `GEN-K-BUSINESS-REASSEMBLY-001` 标记为 `knowledge_fog`（未运行验证），但这些明确标注了 scope 限制，属于诚实声明而非缺陷。

---

**总体结论：修复后上线。** 两个中等缺陷（M1 能量回滚、M3 证据链不一致）应在发布前解决。M1 是简单的逻辑修复，M3 最可能在 delivery_checks 重建完成后自动消解。其余发现均为可维护性改进，不阻塞 G0.2 功能交付。
