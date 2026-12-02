# CTP World G0.5b.2 在线评审

> 发布 ID：`g05b2-20261202T050032728Z-20c72042e4`  
> 发布时间：`2026-12-02T05:00:32.728Z`  
> Git commit：`20c72042e4ee638b25b9ac3fb9426c25c2aaa642`（工作树快照，dirty=false）

## 评审入口

- [文件目录 index.html](https://smallmonkeyas.github.io/explorable-software/index.html)：文件路径、UTF-8 在线阅读地址和原文件下载地址直接包含在初始 HTML 中。
- [manifest.json](https://smallmonkeyas.github.io/explorable-software/manifest.json)：本次发布文件的大小、SHA-256、访问 URL 和证据分类。
- [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt)：版本、commit、发布 ID、发布时间和源码快照哈希。
- [在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)与[游戏 VERSION.txt](https://smallmonkeyas.github.io/explorable-software/play/VERSION.txt)：与文件站使用相同发布 ID。
- [公开交付摘要](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/PUBLIC_DELIVERY_REPORT.md.html)。
- [公开差异索引](https://smallmonkeyas.github.io/explorable-software/PUBLIC_CHANGE_INDEX.json)：仅列出白名单核心文件相对 G0.5b 基线的新增、修改、未变状态与 SHA-256，不包含内部补丁或源码路径。
- 专用评审 ZIP 同时包含 `review/`、`play/` 和逐文件 `ZIP_MANIFEST.json`；ZIP 只复制本次生成的公开目录，不扫描或打包 `.venv`、`node_modules`、运行时缓存及内部实验现场。

## 当前产品状态

当前公开快照为 **G0.5b.2 第一批空间探索纵切片**。玩家从《雾溪谷远程勘察》的实际驾驶出发，通过远程画面内的直接入口进入同一次 W `operation_id` 的三维软件空间，观察由当前队列与保留事件推导的消息位置，使用真实相机跟随同一 `message_id`，并点击三维实体查看模型事实、静态源码参照或独立真实组件归档，再返回仍在运行的 Rover 世界。

公开版保留同一次操作探索、字段与真实组件归档比较、三个研究课题及 K/W/P 边界；内部源码路径和原文改为脱敏说明。公开完整玩家路径与空间路径均断言内部 API 请求为零。**本批不包含协议拆解、连续源码下钻、X11 动态对照实验或完整公开录像；真人试玩尚未执行，不宣称好玩、清晰或愿意回访**。G0.2/G0.3 的真人否决仍有效，自动化通过不替代产品验收。

## 核心变更

1. 远程画面直接显示当前 W 操作的软件空间入口；无需展开技术折叠区，仍绑定同一 `operation_id`，down/up 不合并消息。
2. 以现有 operation/message/queue/event 为三维实体，区分当前队列观察、保留事件回顾、裁出快照和无保留位置；消息轨迹不由独立预设动画伪造。
3. 跟随会实际移动 Three.js 相机和 `OrbitControls.target`，后续 Worker 快照继续锁定同一消息；F、拖拽和选择其他实体可释放跟随。
4. 三维 Raycaster 支持真实实体选择；实体几何优先于前景文字 Sprite，避免标签遮挡，只有标签时仍可选择。
5. 探索 Overlay 不拥有 Worker 调度权；离开空间页只停止 Three.js 渲染，不停止世界，遮挡期间不伪报可见呈现。
6. 保留 G0.5b.1 的二维检视器、真实字段字节、独立 W 组件归档、三个研究课题及 K/W/P 边界；原生 CTP/Guest 与 VDI/GTK 不拼接成未经验证的生产链。
7. 第一批证据包括空间模型 6/6、本地空间路径 15/15、公开空间路径 16/16；旧模型 8/8、旧本地路径 11/11、旧公开路径 12/12 和 Python 47/47 保持通过。
8. 实际 Vite 产物执行内部路径、源码身份和哈希扫描；新增公开报告全部进入源码漂移门禁，三张公开截图已人工目检，无内部路径、源码原文、IDE 或凭据。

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
| 空间投影模型 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/space_model.json.html) | 6/6，队列、保留轨迹、身份冲突与裁出快照 |
| 本地三维空间路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/space_browser.json.html) | 15/15，含真实相机跟随、Raycaster 和渲染生命周期 |
| 公开静态三维空间路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/space_browser_public.json.html) | 16/16，内部 API 请求与浏览器错误为 0 |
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
