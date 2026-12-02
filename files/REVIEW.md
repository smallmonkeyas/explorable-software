# CTP World G0.5b.2 在线评审

> 发布 ID：`g05b2-20261202T172450949Z-1ae54e5c25`  
> 发布时间：`2026-12-02T17:24:50.949Z`  
> Git commit：`1ae54e5c25b465b6bdff5389f6fecc54ce86a06d`（工作树快照，dirty=false）

## 评审入口

- [文件目录 index.html](https://smallmonkeyas.github.io/explorable-software/index.html)：文件路径、UTF-8 在线阅读地址和原文件下载地址直接包含在初始 HTML 中。
- [manifest.json](https://smallmonkeyas.github.io/explorable-software/manifest.json)：本次发布文件的大小、SHA-256、访问 URL 和证据分类。
- [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt)：版本、commit、发布 ID、发布时间和源码快照哈希。
- [在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)与[游戏 VERSION.txt](https://smallmonkeyas.github.io/explorable-software/play/VERSION.txt)：与文件站使用相同发布 ID。
- [公开交付摘要](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/PUBLIC_DELIVERY_REPORT.md.html)。
- [公开差异索引](https://smallmonkeyas.github.io/explorable-software/PUBLIC_CHANGE_INDEX.json)：仅列出白名单核心文件相对 G0.5b 基线的新增、修改、未变状态与 SHA-256，不包含内部补丁或源码路径。
- 专用评审 ZIP 同时包含 `review/`、`play/` 和逐文件 `ZIP_MANIFEST.json`；ZIP 只复制本次生成的公开目录，不扫描或打包 `.venv`、`node_modules`、运行时缓存及内部实验现场。

## 当前产品状态

当前公开快照为 **G0.5b.2 第二批可操作协议世界**。玩家从《雾溪谷远程勘察》的实际驾驶出发，通过远程画面内的直接入口进入同一次 W `operation_id` 的三维软件空间，跟随同一 `message_id` 的实际视觉货物从 queue 迁移到 Guest，再把消息拆成 Proxy 运输箱、CTP DataHeader 分层运单和 W Payload 业务货物，检查真实字段、比较 down/up、连续下钻源码，并在本地授权版重跑固定真实组件实验后返回 Rover。

公开版保留同一次操作探索、协议拆解、归档比较和明确标记的模型实验；内部源码路径、原文及真实组件执行接口均不开放。公开完整路径断言内部 API 请求为零。**本批不包含 X11 动态对照实验或 D 类生产 CTP 证据；完整路径录像已落盘但未专项验证解码至 ended。真人试玩尚未执行，不宣称好玩、清晰或愿意回访**。G0.2/G0.3 的真人否决仍有效，自动化通过不替代产品验收。

## 核心变更

1. 远程画面直接显示当前 W 操作的软件空间入口；无需展开技术折叠区，仍绑定同一 `operation_id`，down/up 不合并消息。
2. 相机跟随插值后的实际 Three.js 货物；浏览器采集同一消息从 `live_queue_observation` 到 `retained_event_history` 的中间位置和最终收敛样本，业务策略保持 50ms Worker 与 2 tick 输入服务。
3. 以实测布局生成 Proxy、CTP DataHeader、Payload 三层可操作货物，支持拆解、字段值/hex/字节范围、W down/up 比较和超过 2^53 的 serial 字符串精度。
4. 字段携带精确 knowledge/source ID，连续进入结构定义、字段写入、CreateCtpMsgOutBuffer/AddProxyHeader 和只读发送边界；本地证据失效与公开静态说明明确分离。
5. 本地固定 W 场景只允许 request_id 与 scenario，真实执行客户端缓冲区组件并逐请求存证；新旧实验先校验布局，布局不同即拒绝按旧字段语义比较。公开版无真实执行入口，仅提供归档与模型实验。
6. A/B/C/D 证据台账与五类能力矩阵区分当前模型、归档、新实验和未采集生产证据；共享 Guest/Frame 不归因于 W 独占。
7. 第二批证据包括空间/协议模型 11/11、本地完整路径 41/41、公开静态路径 38/38、W 服务 13/13；旧模型 8/8、旧本地路径 11/11、旧世界 33/33、浏览器风险 32/32 和 Python 47/47 保持通过。
8. 实际 Vite 产物执行内部路径、源码身份和哈希扫描；新增公开报告全部进入源码漂移门禁。默认、小窗口、近景、拆解和实验截图已自动布局复核与图像目检，但不等于真人试玩。

## 重要文件入口

| 范围 | 在线阅读 |
|---|---|
| 产品宪章（脱敏副本） | [PRODUCT_CHARTER.md](https://smallmonkeyas.github.io/explorable-software/read/docs/PRODUCT_CHARTER.md.html) |
| G0.5 纵切片设计 | [G05_VERTICAL_SLICE_DESIGN.md](https://smallmonkeyas.github.io/explorable-software/read/docs/G05_VERTICAL_SLICE_DESIGN.md.html) |
| Rover 业务与因果模型 | [game/rover_model.js](https://smallmonkeyas.github.io/explorable-software/read/game/rover_model.js.html) |
| Guest 图像生成 | [game/rover_frame_renderer.js](https://smallmonkeyas.github.io/explorable-software/read/game/rover_frame_renderer.js.html) |
| 远程终端交互 | [game/rover_ui.js](https://smallmonkeyas.github.io/explorable-software/read/game/rover_ui.js.html) |
| Client 上屏与工作室投影 | [game/main.js](https://smallmonkeyas.github.io/explorable-software/read/game/main.js.html) |
| 持续世界与 Display 交付 | [game/world_worker.js](https://smallmonkeyas.github.io/explorable-software/read/game/world_worker.js.html) |
| 公开静态知识降级 | [game/source_ui.js](https://smallmonkeyas.github.io/explorable-software/read/game/source_ui.js.html) |
| 同次操作探索模型 | [game/software_world_model.js](https://smallmonkeyas.github.io/explorable-software/read/game/software_world_model.js.html) |
| 软件内部探索界面 | [game/software_world_ui.js](https://smallmonkeyas.github.io/explorable-software/read/game/software_world_ui.js.html) |
| 真实组件公开 DTO | [game/g05b_input_archive.json](https://smallmonkeyas.github.io/explorable-software/read/game/g05b_input_archive.json.html) |
| 细粒度公开 K/W 投影 | [game/g05b1_coverage.json](https://smallmonkeyas.github.io/explorable-software/read/game/g05b1_coverage.json.html) |
| 脱敏知识登记 | [PUBLIC_COVERAGE_REGISTRY.json](https://smallmonkeyas.github.io/explorable-software/read/knowledge/PUBLIC_COVERAGE_REGISTRY.json.html) |
| G0.5a 浏览器验收 | [test_g05_world.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_g05_world.mjs.html) |
| G0.5b.1 完整玩家路径 | [test_g05b1_browser.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_g05b1_browser.mjs.html) |
| 软件探索模型回归 | [test_g05b1_software_model.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_g05b1_software_model.mjs.html) |
| 三维空间浏览器专项 | [test_g05b2_space_browser.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_g05b2_space_browser.mjs.html) |
| 空间投影模型专项 | [test_g05b2_space_model.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_g05b2_space_model.mjs.html) |
| 公开专用采集 | [capture_public_review.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/capture_public_review.mjs.html) |

## 游戏评审证据

| 证据 | 访问地址 | 边界 |
|---|---|---|
| 公开静态游戏入口 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5/public-expedition-entry.png) | 实际公开构建截图 |
| 已交付探索成果 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5/public-expedition-finding.png) | `simulation_model`，不是生产 CTP |
| 公开静态知识说明 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5/public-static-source.png) | 仅脱敏说明，不含源码原文 |
| 公开专用探索录像 | [WebM](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5/public-expedition.webm) | 静态公开构建中的真实页面操作 |
| 同次采集与网络边界记录 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/public-expedition.json.html) | 包含事件顺序和内部 API 零请求断言 |
| G0.5a 完整世界验收 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/world_acceptance.json.html) | 自动化结果，真人字段仍为未执行 |
| Rover 纯模型回归 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/rover_model.json.html) | 确定性模型测试，15/15 |
| G0.5b 模型风险 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b/model_risks_after.json.html) | 9/9，保留旧风险契约 |
| 当前浏览器与 Worker 回归 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b/browser_risks_g05b1.json.html) | 32/32，含 Worker 3 项 |
| 软件探索模型 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/software_model.json.html) | 8/8，同次 W 操作与消息身份 |
| 本地完整玩家路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/browser_path.json.html) | 11/11，读取本地登记源码 |
| 公开静态完整玩家路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/browser_path_public.json.html) | 12/12，内部 API 请求为 0 |
| 空间/协议模型 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/space_model.json.html) | 11/11，实测布局、序列号精度、队列/保留轨迹与共享因果 |
| 本地完整空间与协议路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/space_browser.json.html) | 41/41，含实际货物迁移、真实 W 重跑、C/B 比较与布局拒绝 |
| 公开静态完整空间与协议路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/space_browser_public.json.html) | 38/38，内部 API、真实组件请求与非预期浏览器错误均为 0 |
| W 操作直接入口 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5b2/rover-entry-public.png) | 公开构建截图，已目检，无内部路径或 IDE |
| 真实相机消息跟随 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5b2/space-following-public.png) | 公开构建截图，消息位置来自模型与保留事件 |
| 三维静态实体选择 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5b2/space-source-selected-public.png) | InputModule 为静态参照，本次未执行；画面已目检 |
| 完整 Python 回归 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/python_regression.json.html) | 47/47，含全部公开证据的源码绑定、安全门禁和差异索引测试 |
| 本地 IDE 实测 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/ide_navigation.json.html) | 文件打开已核实；光标行未视觉确认 |
| 真实 W 组件公开归档 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/game/g05b_input_archive.json.html) | `g05b1-w-20261201T124910495199Z`，38/38，独立归档 |
| 远程 Frame Spike | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/spike/spike_acceptance.json.html) | 最小技术验证，不是完整游戏验收 |

## 真实性与公开安全边界

- Rover、Session、Input、Display 和探索成果均属于 `simulation_model`；图像为未压缩模型帧，**不是 H.264，不是真实 CTP 视频链路，也不是现实车辆控制**。
- 三维场景只是当前模型的空间投影。当前位置和轨迹来自队列与保留事件；InputModule 等静态实体没有在本次 Rover 中执行，视觉插值不代表新消息事件。
- 本地授权版的 `static_source_inspection` 只证明登记版本的源码文本与静态关系，不证明生产调用链已运行。
- `real_component` 归档实际执行公共 KeyDown/Up 结构、协议头和客户端缓冲区，但未执行 InputModule、Channel、Socket、CAG、Guest 或生产 Display；serial 与 Proxy id 是实验夹具，不属于当前 Rover 连接。
- 三个研究课题只有静态差异或风险候选，没有目标桌面动态复现、内存检查器或现网故障结论。
- 公开知识文件保留业务解释、模型证据、证据边界、未知项和内部登记数量；内部仓库路径、源码位置清单、源码原文、个人认知账本均已移除。
- 公开快照不包含企业内部 CTP、VDI、GTK 或 Ontology 源码，不包含任意文件读取、真实组件执行或 IDE 启动接口。
- 发布成功、自动化通过、截图和录像解码均不能替代真人产品体验验收。
