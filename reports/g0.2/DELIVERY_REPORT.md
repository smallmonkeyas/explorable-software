# CTP World G0.2 最小可玩世界交付报告

- 日期：2026-11-29
- 工作区：`D:\prj\explorable-software`
- 本地入口：**http://127.0.0.1:8765**
- 阶段：G0.2 最小可玩世界自动化交付收束

## 1. 交付结论

| 项目 | 结论 |
|---|---|
| 可进入、探索、操作和建设的本地三维原型 | 已交付并实际运行 |
| 游戏内设备调用真实 CTP C++ 组件 | 已实现，5 次正式真实执行证据通过 |
| 当前参考与隔离 65,534 双实验世界 | 已实现，结果可比较、可追溯 |
| 完整自动化交付链 | **10/10 步通过** |
| 浏览器世界验收 | **49/49 通过，浏览器运行错误 0** |
| 第二轮 OpenCode / Zhanlu 独立只读审核 | 均为 **0 Blocker、0 Major** |
| 真人试玩 | **未执行** |
| 真实 Main/Input/Display、生产 Transport/业务重组联调 | **未实现，不作通过声明** |

本报告所称“交付通过”仅指 **G0.2 本地原型的自动化工程验收范围**，不等于生产上线、完整 CTP 业务联调或游戏性验收。自动测试不能判断游戏是否有趣，也不能代替玩家决定是否愿意回访。

## 2. 启动与第一次操作

### 2.1 环境

- Windows；Python 3.13+；Node.js 22+。
- 真实桥构建需要本机 MSVC、CMake 和 Ninja；实际工具链见 `baseline/baseline.json` 与构建报告。
- 前端版本由 `package-lock.json` 固定；完整 Schema 校验使用项目 `.venv` 中的 `jsonschema 4.25.1`。

### 2.2 启动命令

在工作区根目录执行：

```bash
npm install --ignore-scripts
python tools/build_protocol_bridge.py
npm run build
npm start
```

然后打开 **http://127.0.0.1:8765**。服务只绑定 loopback，同时提供静态世界和 `/api/protocol/*` 接口，不是公网服务。

最终收束时已实际请求 `/api/health`：`reference` 与 `isolated_65534` 的 `real_bridge_available` 均为 `true`，`static_world_available=true`；两个 EXE 哈希与正式清单一致。

### 2.3 推荐第一次体验

1. 用 `WASD` 靠近中央“真实 CTP 加工设备”，按 `E`。
2. 分别执行 65,516 和 65,517 字节预设：当前参考实现分别产生 1 片和 2 片。
3. 切换“隔离变体 · 65,534”，对同样 65,516 字节输入执行，观察其产生 2 片。
4. 可调整 Message type、Proxy ID 和 100～10,000ms Timeout；双击协议实体查看本次真实证据。
5. 前往创造工作间建设设施，到远端 MODEL 设施按 `E` 回收模型产物。
6. 使用 `V` 切换视角、`F` 切换伙伴跟随、`G` 跟随真实数据、`K` 打开认知地图、`P` 暂停。

只有真实成功的实验消耗 5 点能量。失败、超时、取消、预检拒绝和能量不足均不扣费、不生成实体。

存档写入当前浏览器 localStorage；完整帧字节保留在后端逐次证据目录。重新加载后的协议实体标为 `historical_restored`，不会冒充本次实时执行。世界 Worker 只在活跃页面内持续运行，不是全天候服务器。

## 3. 已实现能力

| 能力 | 实际实现与边界 |
|---|---|
| 持续三维小世界 | Three.js 主世界；Worker 以 50ms 逻辑步维护共享状态，渲染只消费快照 |
| 第一人称、俯视、跟随和微观检视 | 已进入真实浏览器验收；协议实体在空间上分列分行，历史与实时对象可区分 |
| 真实协议加工设备 | 后端每次启动新进程，直接执行编译自真实 `CCtpMsgOutBuffer.cpp` 的桥；前端不重写协议算法 |
| 玩家自主实验参数 | Payload、Message type、Proxy ID、Timeout 和源码变体由玩家选择 |
| 逐次真实证据 | 唯一请求 ID、输入、请求、响应、结果、完整帧、stdout/stderr、进程终态和 EXE 身份分别保存 |
| 64 位字段无损传递 | `serial` 使用十进制字符串，不经过 JavaScript `Number`；每次新进程内本次验收均为 `"1"`，跨请求唯一性由 `request_id` 保证 |
| 世界预检授权 | `protocol_prepare` → `protocol_prepared.accepted=true` → HTTP；拒绝或预检超时不会启动真实组件进程 |
| 成功与异常经济规则 | 仅真实成功扣 5 点能量并生成实体；失败、超时、取消和能量不足不扣费、不生成实体 |
| 幂等与冲突 | 相同 ID 和指纹返回原结果，不重复生成实体或奖励；相同 ID 不同指纹返回冲突 |
| 中断恢复 | 不完整执行目录恢复为明确失败，保留部分产物，不以同一 ID 重新执行 |
| EXE 身份保护 | health 动态读取哈希；每次执行前后计算并比对，执行期间变化则拒绝结果 |
| 双实验世界 | 当前参考与隔离 65,534 使用不同 EXE、证据根和来源标记；隔离变体不修改、不冒充当前 CTP |
| 建设规则 | 中继塔使远端生产周期 45→30 tick；电容阵列使能量上限 100→150；研究档案架使新真实执行研究收益 1→2 |
| 研究伙伴 | 成年研究伙伴“林博士”使用传统状态机自主巡查、跟随、观察和解释真实结果，不是自主 AI Agent |
| 知识迷雾 | 9 个真实工程问题形成三维认知地图；个人认知全部保持 `not_assessed_by_player`，AI 不代填 |
| 保存与恢复后继续实验 | 4 个历史实体恢复后，又完成 1 次新真实执行；5 个对象共存且空间可区分 |
| 远端实验设施 | 持续产生可回收资源，但始终标为 `MODEL_ONLY`，只代表 Main/Input/Display 简化模型 |
| 引擎选型 | Three.js 与 Babylon.js 同场景 Spike 均 13/13；后续唯一主世界使用 Three.js，Babylon 仅保留历史 Spike |

## 4. 最终实测结果

| 验证项 | 结果 | 主要证据 |
|---|---:|---|
| 真实协议独立复核 | **84/84** | `experiments/protocol/results/verification_report.json` |
| 隔离演进实验 | **6/6** | `experiments/evolution/results/evolution_report.json` |
| Schema 与交付语义 | **74/74** | `reports/validation_report.json` |
| Python 单元/集成测试 | **16/16** | `reports/g0.2/delivery_checks.json` |
| 浏览器世界验收 | **49/49** | `reports/g0.2/world_acceptance.json` |
| 完整交付步骤 | **10/10** | `reports/g0.2/delivery_checks.json` |
| 正式真实 C++ 执行 | **5 次** | `reports/g0.2/evidence_manifest.json` |
| 正式执行证据文件 | **42 个** | 同上；另有独立 `bridge_build.json` |
| 浏览器运行错误 | **0** | `world_acceptance.json.console_errors` |

完整交付链实际依次完成：真实桥构建、84 项协议复核、6 项演进、Schema 与交付语义、Python 测试、全新隔离目录 `npm ci`、工作区依赖 reconcile、前端生产构建、真实浏览器世界验收、正式证据归档。每一步均保存实际命令、stdout/stderr、耗时和退出码，最终报告不是中途 `running` 状态。

完整 JSON Schema 校验确实在运行时使用 `jsonschema 4.25.1` 的 `Draft202012Validator` 执行，`status=passed`、`errors=[]`，不是仅检查 Schema 文本。

浏览器验收使用 SwiftShader；帧数据只能证明实际渲染和当前软件渲染环境，不能外推为真实 GPU、低端设备或长时间运行性能结论。

## 5. 五次正式真实执行

| 请求 ID | 来源 | 输入 | 分片 | 验收目的 |
|---|---|---:|---:|---|
| `bf2ceace-3df2-4b2d-98cc-70e601416145` | 当前参考 | 14 B | 1 | 第一次游戏内真实操作 |
| `77622a78-dbac-428c-b8c8-161d62e6fdcb` | 当前参考 | 65,516 B | 1 | 当前首片边界 |
| `ac11961b-aab7-430f-9320-593ce2da70dc` | 当前参考 | 65,517 B | 2 | 当前边界 +1 |
| `af9c7fae-5ff0-4a40-87d3-6c69ed1b464c` | 隔离 65,534 | 65,516 B | 2 | 同输入隔离演进比较 |
| `7cd72c9e-dbcc-4f9b-9eb7-368ce73801a0` | 当前参考 | 14 B | 1 | 恢复后再次真实执行 |

真实执行桥身份：

- 当前参考 EXE SHA-256：`97901ac899eabdedcd10f790da4856312c5b35da9ba59b1a5b42fe82b9c9959a`
- 隔离变体 EXE SHA-256：`efd25becf6316dd736abf4553f99698be9e90d5c0734a6cd733420e8a43b28dd`

当前正式证据：

- 验收文件 SHA-256：`a33184f5a24b34d876504d46af3bb97eea5bda75a817459b79261fb0502d411a`
- 当前归档根：`reports/g0.2/executions/a33184f5a24b/`
- 权威索引：`reports/g0.2/evidence_manifest.json`

最终收束时主执行者再次实际计算并确认：验收 SHA-256 与清单一致；5 个请求 ID 在验收与清单中的顺序和内容一致，归档目录中的请求 ID 集合也一致；42 个执行证据文件全部存在，逐文件 SHA-256 无不匹配。

`reports/g0.2/executions/` 可保留多个历史归档根。**只有最新 `evidence_manifest.json` 指向的归档根是当前正式交付证据**，其他目录仅是历史记录。

## 6. 异常、取消与恢复证据

浏览器异常生命周期使用真实 HTTP 服务和真实世界，但子进程是明确标记的受控替身，`real_ctp_component_executed=false`。这些测试证明服务的异常生命周期和世界资源规则，不冒充真实 CTP 组件异常复现。

| 路径 | 实际终态 | 能量 | 协议实体 |
|---|---|---:|---:|
| 受控组件进程 exit 1 | `failed` | 100→100 | 0 |
| 受控进程超过 100ms | `timeout` | 100→100 | 0 |
| 玩家点击取消 | `cancelled` | 100→100 | 0 |
| 零能量存档 | 预检拒绝，未发出新执行 HTTP 请求 | 保持 0 | 0 |

超时测试产生的预期 HTTP 504 单独保存在 `expected_protocol_http_errors`，没有混入 JavaScript `console_errors`。

另有 Python 测试实际覆盖：中断目录恢复为失败且同 ID 不重执行、桥重建后身份刷新、执行期间 EXE 变化拒绝结果、重复请求、指纹冲突、非法 Windows 请求目录名和不同 Timeout 的指纹冲突。

## 7. 截图与视觉复核

以下最终截图均已由主执行者实际打开检查：

1. [第一次真实执行](first-real-execution.png)：第一人称近景、真实设备面板、真实组件输出与资源变化。
2. [恢复后的世界俯视](restored-world-overhead.png)：完整基地、已建设施、知识区域和四个空间分离的历史实体。
3. [恢复后的新实时执行](post-restore-live-execution.png)：四个历史线框实体和一个新实时实体共存。
4. [异常路径与零能量门禁](exception-paths-no-charge.png)：能量不足提示、设备面板和三维场景。

首轮失败、握手中断回归、零能量存档回归及对应截图保留在 `reports/g0.2/history/`，没有以最终 PASS 覆盖失败历史。

## 8. 第二轮独立审核与主执行者裁决

| 审核 | 正文 | 结论 |
|---|---|---|
| OpenCode 第二轮只读审核 | `reports/g0.2/reviews/opencode-round2.md` | 0 Blocker、0 Major；9 项 Minor |
| Zhanlu 第二轮只读审核 | `reports/g0.2/reviews/zhanlu-round2.md` | 0 Blocker、0 Major；2 项 Minor |

主执行者已逐项回核：

- 首轮关于预检授权、失败扣费、中断恢复、异常浏览器路径、恢复后新实验、EXE 身份和证据一致性的 Major 均已由源码与实际测试关闭。
- Zhanlu 正文将“16 项 Python 单元/集成测试”一处误写为“16 项 Python 语法检查”；以实际 unittest 输出为准，本报告不沿用该错误措辞。
- Zhanlu 第二轮 CLI 包装任务曾显示异常状态，但正文完整且 stderr 记录 `exit=0`；该包装异常如实保留，不把工具调用描述为无条件干净成功。
- 两路审核都只是只读静态复核，不能替代构建、运行、浏览器验收或真人试玩。
- 审核正文中的“可上线”被主执行者限定解释为“G0.2 自动化原型交付可收束”，不扩展为生产发布批准。

### 保留的非阻断改进项

以下项目没有冒充已解决：

1. `response.json` 与 `record.json` 两次写入之间的崩溃窗口可进一步细化，避免覆盖孤立成功响应。
2. Worker 可先完整校验真实成功响应并构建实体，再最后扣能量，使提交更原子化。
3. 执行中刷新或关闭页面时，后端证据可完成但结果可能不到达 Worker；当前不生成实体、不扣能量，后续可增加对账提示。
4. 写输入/请求文件和 `Popen` 之间可增加异常终态落盘保护。
5. `_records` 长驻内存可增加容量上限或 LRU。
6. 建筑规格在 UI 与 Worker 中仍有双份定义，可提取单一事实源。
7. 交付链前置 health 检查可更显式地提前断言两个 variant 的真实桥可用性；当前缺失也会由后续世界验收捕获。
8. 预检拒绝后的 retry 按钮状态可进一步优化。
9. `body.pop("source_variant")` 可改为非破坏性读取，属于可维护性改进。
10. 验收报告中的浮点能量可格式化显示，不影响当前资源规则断言。
11. 受控替身伪造成功结果被 Worker 拒绝的冗余门禁尚未单独做浏览器端演练。

历史归档根的使用规则已在本报告和 README 明确：只以最新 manifest 为准；旧目录不批量删除。

## 9. 未实现能力与保留门禁

- **真人试玩未执行**：尚未证明“有趣”“愿意回访”或真人操作体验达标。
- 真实 Main/Input/Display 业务联调未实现；远端设施始终是 `MODEL_ONLY`。
- 生产应用分片消费者、serial 业务重组、真实 Transport 和接收缓冲边界未验证；Proxy 帧完整不等于业务消息完整。
- `CCtpMsgInBuffer` 的相关内容仍是静态风险研究素材，没有写成已复现的运行缺陷。
- 真实 Qt 信号与完整客户端交付未验证。
- 真实 GPU、长时间运行、后台标签页、多浏览器和低端设备性能未验证。
- 个人认知覆盖未由玩家评估，AI 不生成个人认知完成度。
- 隔离 65,534 只存在于本工作区，不能描述为当前生产 CTP。
- 前端构建有大 chunk 警告；当前没有据此宣称已完成性能优化。
- `runtime/npm-ci-*` 隔离依赖目录按安全策略保留，未经确认不批量清理。
- 中央治理 `rules for-path` 已查询真实组件的适用规则；精确 `check --files` 早前以 SIGTERM 结束且未生成报告，不能宣称该自动治理检查通过。
- 所有参考 CTP、Ontology、VDI、GTK 工程保持只读；本次最终收束只修改独立工作区的交付文档和项目记录。

## 10. 源码、依赖与证据导航

- 主世界：`game/main.js`、`game/world_worker.js`、`game/ui.js`
- 本地服务：`backend/server.py`、`backend/protocol_service.py`
- 真实 C++ 桥：`experiments/protocol/protocol_bridge.cpp`、`experiments/protocol/CMakeLists.txt`
- 隔离变体：`experiments/evolution/isolated/v2/CCtpMsgOutBuffer.cpp`
- 测试：`tests/`、`tools/test_g02_world.mjs`
- 构建与交付工具：`tools/build_protocol_bridge.py`、`tools/run_g02_delivery_checks.py`、`tools/archive_g02_evidence.py`
- 依赖：`package.json`、`package-lock.json`、`requirements.txt`
- 引擎选型：`reports/spikes/ENGINE_SELECTION.md`
- 最终世界验收：`reports/g0.2/world_acceptance.json`
- 完整交付链：`reports/g0.2/delivery_checks.json`
- 正式证据清单：`reports/g0.2/evidence_manifest.json`
- 启动与复核说明：`README.md`

**最终判定：G0.2 最小可玩世界的自动化研发与证据交付可以收束；真人试玩、个人认知评估和生产 CTP 全链路联调继续保持未通过/未执行状态。**
