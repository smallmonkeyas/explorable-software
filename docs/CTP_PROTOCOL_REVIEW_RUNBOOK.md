# CTP 协议复核执行手册

- 适用工作区：`d:/prj/explorable-software`
- 依据：`tools/run_protocol_experiments.py`、`tools/verify_protocol_results.py`、`tools/convert_protocol_observations.py`、`tools/validate_genesis_artifacts.py`、`tools/build_protocol_bridge.py`、`AGENTS.md`、`README.md`、`reports/g0.2/DELIVERY_REPORT.md`、`docs/GENESIS_FEASIBILITY_REPORT.md`，以及中央治理 CLI `D:/prj/item/ontology/ctp-engineering/tools/ctp_governance_cli.py`。
- 本文是执行手册，不替代实际运行。文中的“当前值”来自工作区现存证据（生成于 2026-11-29），本次没有重新执行。

## 1. 复核对象与结论口径

在本工作区，“CTP 协议复核”指下面这条具体链路，不是通用的 CTP 全系统测试：

1. 直接编译并运行当前只读 CTP 源码中的两个真实组件 harness。
2. 用独立脚本重新解析字节、TCP 流、TID、分片、二进制哈希、EXE/源码/适配器哈希和参考仓库状态，共 84 项。
3. 把已验证结果转换为统一观测数据。
4. 由交付校验脚本绑定协议复核报告与观测数据。
5. 用中央治理 CLI 和人工清单补充治理旁证。

### 1.1 真实执行范围

| Harness | 直接参与编译的真实源码 | 明确替身 |
|---|---|---|
| `client_protocol_harness` | `ctp_client/ctp_sdk_core` 的 `CCtpMsgOutBuffer.cpp/.h`、`CCtpMsgInBuffer.cpp/.h`、`win/TCPSocket.cpp`、`TCPSocket.h`；`ctp_common/protocol/ctp/protocol.h`、`enums.h` | 日志函数为无操作替身；测试适配器只编排 exact-size Recv、缓冲访问和断言 |
| `server_fragmentation_harness` | `ctp_server/ctp_agent` 的 `CCtpMsgOutBuffer.cpp/.h`；`ctp_common/protocol/ctp/protocol.h`、`enums.h` | `QObject` 与 Qt 类型注册为编译/链接替身；重组循环是测试断言适配器 |

### 1.2 明确不证明的内容

- 未执行 `CCtpProxyChannel`、客户端完整 Channel、服务端 `CCtpTransport/CCtpTCPTransport`。
- 未验证真实 Qt 信号、MOC、完整客户端交付、建链、CAG、加密或完整 CTP 系统。
- TCP 分段到达不是 CTP 应用分片；两帧交付不是按 serial 的业务重组证明。
- 真实分片输出可被测试适配器按测试规则还原，不等于生产业务重组已经存在或正确。
- 治理文本检查不是编译证明；`compile_verified=false` 不得写成“编译通过”。

### 1.3 当前证据基线

| 证据 | 路径 | 当前值 |
|---|---|---|
| 真实 harness 运行 | `experiments/protocol/results/run_summary.json` | 8/8 通过，两个进程退出码均为 0 |
| 独立协议复核 | `experiments/protocol/results/verification_report.json` | 84/84 通过，检查名称唯一 |
| 统一观测 | `observations/protocol_world.json` | 2 个 source run、24 个实体、27 个事件、7 个真实 TID 事件 |
| 交付校验 | `reports/validation_report.json` | 74/74 通过，JSON Schema 运行时校验通过 |
| 治理旁证 | `reports/governance/protocol_sources_check.json` | `execution_success=true`，`scan_coverage.complete=false` |
| 完整交付链 | `reports/g0.2/delivery_checks.json` | 10/10 通过 |

> `docs/GENESIS_FEASIBILITY_REPORT.md` 中的 65/65 是历史登记数量；当前权威值是 `reports/validation_report.json` 的 74/74。两者不能混用。

## 2. 前置条件与只读边界

### 2.1 环境

- Windows；Python 3.13+。
- 真实组件构建使用本机 MSVC、CMake、Ninja 和 Windows SDK。`tools/run_protocol_experiments.py` 通过 `vswhere` 定位 MSVC，并使用固定的 CMake/Ninja 路径：
  - `D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/CMake/bin/cmake.exe`
  - `D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/Ninja/ninja.exe`
- 工具链实际路径和版本记录在 `baseline/baseline.json`。
- 协议复核脚本本身不依赖前端；交付校验需要项目 `.venv` 中的 `jsonschema`。

### 2.2 只读边界

- `D:/prj/item/ctp` 及其子仓库、`D:/prj/item/ontology` 等参考工程必须保持只读。
- 不要清理、提交、切换分支或回滚参考仓库。
- 复核会逐仓比较 10 个参考仓库的 `branch`、`HEAD` 和 `git status --porcelain=v1`；任何变化都会让 30 项仓库状态检查失败。
- 不要把 `experiments/protocol/` 下的适配器、替身或隔离变体描述成当前生产 CTP。

### 2.3 开始前检查

在工作区根目录执行：

```powershell
Test-Path baseline/baseline.json
Test-Path experiments/protocol/CMakeLists.txt
Test-Path D:/prj/item/ctp/ctp_common/protocol/ctp/protocol.h
Test-Path D:/prj/item/ctp/ctp_client/ctp_sdk_core/src/framework/CCtpMsgOutBuffer.cpp
Test-Path D:/prj/item/ctp/ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp
```

查看基线快照时间与参考仓库状态：

```powershell
$b = Get-Content -Raw -Encoding utf8 baseline/baseline.json | ConvertFrom-Json
$b.generated_at
$b.repositories.PSObject.Properties | ForEach-Object {
  "{0} branch={1} commit={2} dirty={3}" -f $_.Name, $_.Value.branch, $_.Value.commit, $_.Value.dirty
}
```

如果参考仓库自基线采集后确实发生变化，不要直接沿用旧 PASS。应先保留旧快照，再决定是否重新采集：

```powershell
python tools/collect_baseline.py
python tools/compare_baselines.py baseline/history/g0.1-baseline.json baseline/baseline.json reports/g0.2_baseline_diff.json
```

重新采集只建立新快照，不会自动让旧结果继续有效；源码哈希、EXE 哈希和结果哈希仍需重新生成并通过复核。

## 3. 复核模式选择

| 模式 | 适用场景 | 执行步骤 |
|---|---|---|
| 只复核现有证据 | 不重新编译，只确认现有结果仍能通过独立复核 | 第 5 节 |
| 完整重新生成 | 参考源码、工具链或适配器发生变化，需要新的 8/8、84/84 | 第 4 → 5 → 6 → 7 节 |

注意：`tools/verify_protocol_results.py` 没有 `--dry-run`，执行即覆盖 `experiments/protocol/results/verification_report.json`。如果复核失败，必须保留失败报告并记录本轮错误，不能用旧 PASS 覆盖。

## 4. 重新构建并运行真实组件 harness

### 4.1 命令

```powershell
python tools/run_protocol_experiments.py
```

### 4.2 脚本实际执行的动作

1. 通过 `vswhere` 定位 MSVC x64 编译器，并显式构造 `INCLUDE`、`LIB`、`PATH`，不依赖 `vcvars` 或注册表。
2. 用 CMake `--fresh` 配置 `experiments/protocol/build`，生成 Ninja Debug 工程，并传入 `-DCTP_ROOT=D:/prj/item/ctp`。
3. 编译 `client_protocol_harness` 和 `server_fragmentation_harness`。
4. 依次运行两个 harness，写出结果和二进制证据。
5. 为结果补充 `execution_class`、`provenance`、`build`、`limitations`、`process` 和 `binary_evidence`。

### 4.3 输出

- `experiments/protocol/results/client_protocol_result.json`
- `experiments/protocol/results/server_fragmentation_result.json`
- `experiments/protocol/results/bytes/server_large_input.bin`
- `experiments/protocol/results/bytes/server_large_reassembled.bin`
- `experiments/protocol/results/bytes/server_large_segment_0.bin` 到 `server_large_segment_3.bin`
- `experiments/protocol/results/build.log`
- `experiments/protocol/results/execution.log`
- `experiments/protocol/results/run_summary.json`

### 4.4 通过标准

- 进程退出码为 0。
- `run_summary.json` 的 `summary` 为 `{"total": 8, "passed": 8, "failed": 0}`。
- 两个 harness 的 `process.exit_code` 均为 0。
- 客户端 4 个用例、服务端 4 个用例全部 `passed=true`。

### 4.5 关键期望值

| 项目 | 期望值 |
|---|---|
| Proxy 头大小 | 4 字节 |
| CTP 数据头大小 | 19 字节 |
| 客户端 TCP 发送块 | `[2, 5, 7, 1, 39]` 字节 |
| 客户端接收 | 两个连续 Proxy 帧 |
| 服务端边界输入 | 65,516 / 65,517 / 200,000 字节 |
| 对应分片数 | 1 / 2 / 4 |
| 200,000 字节四个完整帧大小 | 65,539 / 65,539 / 65,539 / 3,418 |
| 单消息最大 Payload | 65,512 字节 |
| 首片 Payload 容量 | 65,516 字节 |
| 200,000 字节输入与适配器还原 SHA-256 | `c7a7d73b68d21102bf7d6d9be27b4106497efc8119224bebfbd26b375541bde7` |

### 4.6 失败处理

- 缺少构建前置条件时，脚本返回 2 并输出 `Missing build prerequisite`；不要修改只读参考源码来绕过。
- CMake 配置阶段会检查 5 个必需源码是否存在；缺文件时直接 `FATAL_ERROR`。
- 编译或运行失败时，先读 `build.log` / `execution.log` 的第一个错误，再处理工具链或适配器问题。
- 不要并行运行本脚本与另一个会写 `experiments/protocol/results/` 的脚本。

## 5. 独立复核 84 项

### 5.1 命令

```powershell
python tools/verify_protocol_results.py
```

### 5.2 脚本实际检查什么

脚本不读取 harness 的 PASS 标记作为结论，而是重新计算：

| 类别 | 数量 | 内容 |
|---|---:|---|
| 汇总与进程 | 2 | 8/8 汇总、两个进程退出码 |
| 结果哈希稳定性 | 2 | `run_summary.json` 中登记的结果 SHA-256 与当前文件一致 |
| 客户端字节与 TCP | 8 | Proxy/CTP 布局、重新拼帧、发送块、两个接收帧、真实且不同的收发 TID、不得把 TCP 分块说成业务重组 |
| 服务端边界与布局 | 5 | 分片数、输入大小、1 字节续片、200,000 字节分片布局、单消息上限与首片容量区分 |
| 二进制证据 | 12 | 6 个 `.bin` 文件的大小和 SHA-256 |
| 二进制还原 | 5 | 输入模式完整、适配器还原一致、首片 CTP 头、独立分片重建、仅首片有 CTP 头 |
| 可执行文件哈希 | 2 | client/server harness EXE |
| 源码哈希 | 10 | 参与编译的真实源码和头文件 |
| 适配器哈希 | 8 | harness、公共头、日志替身、Qt 替身 |
| 参考仓库状态 | 30 | 10 个仓库 × branch / HEAD / porcelain |

合计：54 项技术重算 + 30 项仓库状态 = 84 项。

### 5.3 输出与通过标准

输出：`experiments/protocol/results/verification_report.json`

通过时应看到：

```json
{
  "result": "passed",
  "summary": {"total": 84, "passed": 84, "failed": 0},
  "unique_check_names": true
}
```

### 5.4 失败处理

- 脚本捕获异常时会写入 `result=failed` 的报告并返回 1。
- 检查项失败时同样写 `failed` 报告并返回 1。
- 常见失败原因：
  - 参考仓库的 branch、HEAD 或 porcelain 与 baseline 不一致。
  - 重新编译了 EXE，但结果 JSON 中仍是旧 EXE 哈希。
  - 结果 JSON 在 `run_summary.json` 写入后被改动。
  - 真实源码哈希变化。
  - 二进制证据被替换或截断。
- 失败报告必须保留，不能删除或改写成 PASS。

## 6. 重新生成统一观测

只有在第 4 节重新运行了 harness、结果 JSON 发生变化时，才需要执行本节。

### 6.1 命令

```powershell
python tools/convert_protocol_observations.py
```

### 6.2 输出与当前值

输出：`observations/protocol_world.json`

当前值：

- `source_runs=2`
- `entities=24`
- `events=27`
- `real_tid_events=7`
- `unestablished_causality_events=27`

### 6.3 必须保持的语义

- `sequence` 只是转换后的确定性输出顺序，不是真实时间轴或因果证明。
- 仅 TCP 发送/接收事件使用 harness 实际采集的 Windows TID；其余线程和时间保持 `null`。
- 所有 `causality` 保持 `not_established`。
- 不得从数组顺序推断因果。

### 6.4 失败处理

- 如果结果文件在 `run_summary.json` 写入后被改动，脚本会直接报错 `Result changed after run summary was written`。
- 此时应回到第 4 节重新生成，而不是手工修改结果或观测。

## 7. 交付校验绑定

### 7.1 命令

```powershell
.venv\Scripts\python.exe tools\validate_genesis_artifacts.py
```

使用 `.venv` 的 Python 是为了让 `jsonschema` 的 `Draft202012Validator` 真正执行；如果环境里没有 `jsonschema`，`full_json_schema_runtime_validation` 会失败。

### 7.2 输出与当前值

输出：`reports/validation_report.json`

当前值：

```json
{
  "result": "passed",
  "summary": {"total": 74, "passed": 74, "failed": 0},
  "unique_check_names": true,
  "json_schema_runtime_validation": "passed"
}
```

### 7.3 与协议复核直接相关的检查

- `independent_protocol_verification_passed`：要求 `verification_report.json` 为 `passed`、84/84、84 条检查、名称唯一、全部 `passed=true`。
- `verification_precedes_this_validation`：要求协议复核报告生成时间早于本次交付校验。
- `verification_file_stable_during_validation`：要求校验期间协议报告 SHA-256 不变。
- 观测文件的结构、ID 唯一性、事件引用、TID、时间、因果限制。
- 演进实验 6/6、Schema 运行时校验、覆盖登记源码哈希和 Python 语法。

### 7.4 失败处理

- 校验失败会写入 `reports/validation_report.json`，不会保留旧 PASS。
- 如果是 `verification_precedes_this_validation` 失败，说明协议复核在交付校验之后重新运行过；应按“协议复核 → 演进实验 → 交付校验”的顺序重跑下游。
- 如果是 `full_json_schema_runtime_validation` 失败，先确认使用的是 `.venv\Scripts\python.exe`，并确认 `jsonschema` 已安装。

## 8. 治理旁证与人工清单

治理检查是旁证，不是 84 项独立复核的一部分，也不能替代真实构建和运行。

### 8.1 查询适用规则

```powershell
python "D:/prj/item/ontology/ctp-engineering/tools/ctp_governance_cli.py" rules for-path "ctp_common/protocol/ctp/protocol.h" --source-root "D:/prj/item/ctp" --format terminal
```

### 8.2 运行报告模式检查

```powershell
python "D:/prj/item/ontology/ctp-engineering/tools/ctp_governance_cli.py" check --source-root "D:/prj/item/ctp" --files "ctp_common/protocol/ctp/protocol.h" "ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp" "ctp_server/ctp_agent/src/services/main_service/framework/CCtpTransport.cpp" --format json --output reports/governance/protocol_sources_check.json
```

如果要保留旧报告，先把现有文件复制到 `reports/governance/history/` 并记录 SHA-256，再运行上面的命令。

### 8.3 如何解读现有治理报告

`reports/governance/protocol_sources_check.json` 的当前结论：

| 字段/项 | 当前值 | 含义 |
|---|---|---|
| `execution_success` | `true` | 只表示工具执行成功 |
| `scan_coverage.complete` | `false` | 覆盖不完整 |
| `rules_executed` | 15 | 实际执行的规则数 |
| `rules_passed` | 14 | 通过数 |
| `rules_with_violations` | 1 | 违规规则数 |
| `findings` | 32 | 全部为 `CTP-STYLE-009` warning |
| `rules_unsupported` | 1 | `CTP-PROTO-006`；`CTP_TOOL_CONTRACT_TEST` 未设置 |
| `rules_skipped` | 3 | 跳过数 |
| `rules_not_executed` | 41 | 未执行数 |
| `compile_verified` | `false` | 文本检查不证明编译通过 |
| `input_file_count` | 3 | 实际进入 `input_manifest` 的文件数 |

报告中的 `registry_sha256` 是扫描时快照 `b21d1107…`；当前中央 `registry/rules.json` 的 SHA-256 为 `6a17997b09bc882285ebc71193a8d23940d9d55bc0bfa8b24101cd98da7b009c`。两者不同，说明现有报告不能冒充按当前 Registry 复审；需要当前规则结论时必须重新运行 CLI。

### 8.4 不能写成“客户端治理通过”

文档口径曾要求检查六个文件：`ctp_common/protocol/ctp/protocol.h`、CORE 的 `CCtpMsgOutBuffer.cpp`、`CCtpMsgInBuffer.cpp`、`win/TCPSocket.cpp`、AGENT 的 `CCtpMsgOutBuffer.cpp`、`CCtpTransport.cpp`。现有报告的 `input_manifest` 只有三个：

1. `ctp_common/protocol/ctp/protocol.h`
2. `ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp`
3. `ctp_server/ctp_agent/src/services/main_service/framework/CCtpTransport.cpp`

因此三个 CORE 客户端文件没有命中实际扫描范围，不能写成“客户端治理通过”。

### 8.5 人工清单

按中央 `D:/prj/item/ontology/ctp-engineering/docs/MANUAL_REVIEW_CHECKLIST.md` 逐项回核，并明确写“已验证”或“未验证”。`CTP-PROC-003` 要求不得把 grep/静态扫描称为编译通过；公共边界或冲突必须由用户裁决，Agent 不能自行批准。

## 9. 证据顺序与下游刷新

`AGENTS.md` 规定证据生成顺序固定为：

```text
协议复核 → 演进实验 → 交付校验
```

因此：

- 重新运行 `tools/verify_protocol_results.py` 后，`reports/validation_report.json` 相对变旧，交付校验中的时间顺序检查会失败，必须重新运行 `tools/validate_genesis_artifacts.py`。
- 如果还要刷新演进实验，先运行 `python tools/run_evolution_experiment.py`，再运行交付校验。
- 不要并行运行会写同一结果文件的脚本。
- 完整交付链还包含构建桥、Python 测试、npm ci、前端构建、浏览器验收和证据归档，入口为：

```powershell
python tools/run_g02_delivery_checks.py
```

该脚本要求本地服务 `http://127.0.0.1:8765/api/health` 已就绪且 `static_world_available=true`；未启动服务时会直接写失败报告并退出。

## 10. 命令速查

```powershell
# 0. 前置检查
Test-Path baseline/baseline.json

# 1. 完整重新生成：构建并运行真实组件
python tools/run_protocol_experiments.py

# 2. 独立复核 84 项
python tools/verify_protocol_results.py

# 3. 结果变化后重新生成统一观测
python tools/convert_protocol_observations.py

# 4. 交付校验绑定
.venv\Scripts\python.exe tools\validate_genesis_artifacts.py

# 5. 治理旁证
python "D:/prj/item/ontology/ctp-engineering/tools/ctp_governance_cli.py" rules for-path "ctp_common/protocol/ctp/protocol.h" --source-root "D:/prj/item/ctp" --format terminal
python "D:/prj/item/ontology/ctp-engineering/tools/ctp_governance_cli.py" check --source-root "D:/prj/item/ctp" --files "ctp_common/protocol/ctp/protocol.h" "ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp" "ctp_server/ctp_agent/src/services/main_service/framework/CCtpTransport.cpp" --format json --output reports/governance/protocol_sources_check.json

# 6. 如需同时复核游戏内真实组件桥
python tools/build_protocol_bridge.py
```

`tools/build_protocol_bridge.py` 生成 `experiments/protocol/build-bridge/` 下的当前参考和隔离 65,534 两个 EXE，并写 `experiments/interactive/results/bridge_build.json`；它不是 84 项协议复核的必要步骤。

## 11. 验收清单

- [ ] 参考仓库未被修改、清理、提交或切换分支。
- [ ] `run_summary.json` 为 8/8，两个 harness 退出码为 0。
- [ ] `verification_report.json` 为 84/84、`result=passed`、检查名称唯一。
- [ ] 84 项中 30 项参考仓库状态检查全部通过。
- [ ] `observations/protocol_world.json` 的 source run、实体、事件数量与结果一致。
- [ ] 观测中仅有真实 TCP 事件带 TID，时间保持 `null`，因果保持 `not_established`。
- [ ] `reports/validation_report.json` 为通过，且协议复核时间早于交付校验。
- [ ] 治理报告只作为旁证；未把 `execution_success=true` 写成“零违规”，未把 `unsupported` 写成“通过”，未把文本检查写成“编译通过”。
- [ ] 所有失败轮次保留失败报告，没有用旧 PASS 覆盖本轮错误。
- [ ] 结论限定在“独立协议复核范围”，不扩展为完整 CTP、生产环境或真人试玩通过。
