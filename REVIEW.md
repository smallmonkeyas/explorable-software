# CTP World G0.5c-A 在线评审

> 发布 ID：`g05ca-20261203T150428938Z-605fd887ca`  
> 发布时间：`2026-12-03T15:04:28.938Z`  
> Git commit：`605fd887caa68ec5b390855c5bf17df6eaf38090`（工作树快照，dirty=false）

## 评审入口

- [文件目录 index.html](https://smallmonkeyas.github.io/explorable-software/index.html)：文件路径、UTF-8 在线阅读地址和原文件下载地址直接包含在初始 HTML 中。
- [manifest.json](https://smallmonkeyas.github.io/explorable-software/manifest.json)：本次发布文件的大小、SHA-256、访问 URL 和证据分类。
- [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt)：版本、commit、发布 ID、发布时间和源码快照哈希。
- [在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)与[游戏 VERSION.txt](https://smallmonkeyas.github.io/explorable-software/play/VERSION.txt)：与文件站使用相同发布 ID。
- [公开交付摘要](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/PUBLIC_DELIVERY_REPORT.md.html)。
- [公开差异索引](https://smallmonkeyas.github.io/explorable-software/PUBLIC_CHANGE_INDEX.json)：仅列出白名单核心文件相对 G0.5b 基线的新增、修改、未变状态与 SHA-256，不包含内部补丁或源码路径。
- 专用评审 ZIP 同时包含 `review/`、`play/` 和逐文件 `ZIP_MANIFEST.json`；ZIP 只复制本次生成的公开目录，不扫描或打包 `.venv`、`node_modules`、运行时缓存及内部实验现场。

## 当前产品状态

当前公开快照为 **G0.5c-A Project Atlas**。玩家可从正常《雾溪谷远程勘察》世界打开“CTP 疆域”，查看 11 个已登记区域、12 条关系、六类独立登记分母以及各区域已确认事实、未知项和下一研究问题。Atlas 是同一世界的只读观察视图，不是第二个仿真或研究平台；既有 W 操作、三维软件空间、协议拆解和输入研究路径继续保留。

公开版只消费脱敏投影，不包含内部源码路径、源码正文、参考仓库身份、提交哈希或个人认知账本。公开 Atlas 完整路径断言内部 API、源码正文和真实组件请求均为零。**本批不实现 Session 运行模型，不包含 Linux/X11 或生产 CTP 动态证据；真人试玩尚未执行，不宣称好玩、清晰或愿意回访**。G0.2/G0.3 的真人否决仍有效，自动化通过不替代产品验收。

## 核心变更

1. Atlas 通过动态 import 和版本化 JSON 首次加载；失败显示明确错误并可重试，旧异步结果不能覆盖新状态，关闭重开复用已加载 DTO。
2. 六类分母分别统计组件、业务能力、协议消息、进程/线程机制、主要跨进程关系和研究问题；只描述当前修订显式登记集合，不相加、不换算成全项目掌握百分比。
3. K/W/P 三账分离：K 保留证据类别与未知边界，W 只描述游戏实际能力，P 只能由玩家本人评估；未知区域显示知识迷雾，不伪装成运行设施。
4. 打开 Atlas 的同一同步路径释放驾驶输入并启用遮挡保护；唯一 Worker 和世界 tick 继续，遮挡期间不确认 Frame 已可见呈现，返回后确认已绘制的同一 Frame。
5. 区域支持 Tab、方向键、Home/End 和 Escape；Source Navigator 第一层 Escape 返回 Atlas 知识按钮，第二层才返回 Rover 入口，重试成功后的焦点也留在 Atlas 内。
6. 本地 Atlas 可沿既有知识入口读取登记证据；公开版只加载脱敏 Source Navigator 说明，不请求内部 API、源码正文或真实组件执行。
7. 当前证据包括 Atlas 本地/公开完整路径各 16/16、公开 Atlas 录像实际解码并播放至 `ended`、完整 Python 61/61；既有 Rover、空间、输入研究和公开安全报告按当前源码哈希重新执行，不沿用漂移 PASS。
8. Session 建链纵切片仅形成下一阶段实施契约；本批没有实现通用 Session 引擎、研究记录演进、研究伙伴或持久化研究平台。

## 重要文件入口

| 范围 | 在线阅读 |
|---|---|
| 产品宪章（脱敏副本） | [PRODUCT_CHARTER.md](https://smallmonkeyas.github.io/explorable-software/read/docs/PRODUCT_CHARTER.md.html) |
| G0.5 纵切片设计 | [G05_VERTICAL_SLICE_DESIGN.md](https://smallmonkeyas.github.io/explorable-software/read/docs/G05_VERTICAL_SLICE_DESIGN.md.html) |
| Atlas 复用与 Session 设计 | [G05C_ATLAS_REUSE_AND_SESSION_DESIGN.md](https://smallmonkeyas.github.io/explorable-software/read/docs/G05C_ATLAS_REUSE_AND_SESSION_DESIGN.md.html) |
| Atlas 界面与公开 DTO | [project_atlas_ui.js](https://smallmonkeyas.github.io/explorable-software/read/game/project_atlas_ui.js.html) · [project_atlas.json](https://smallmonkeyas.github.io/explorable-software/read/game/project_atlas.json.html) |
| Atlas 完整浏览器专项 | [test_g05c_atlas_browser.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_g05c_atlas_browser.mjs.html) |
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
| 本地真实键盘研究完整路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/input_research_browser.json.html) | 21/21，双策略对照、记录恢复与连续源码路径 |
| 公开静态真实键盘研究完整路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/input_research_browser_public.json.html) | 22/22，内部 API、源码正文请求与浏览器错误均为 0 |
| 输入研究录像解码 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b2/input_research_video_playback.json.html) | 2/2 实际解码并播放至 `ended`，不等于真人观看 |
| 本地 Project Atlas 完整路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5c/atlas_browser.json.html) | 16/16，动态加载、世界持续、遮挡、键盘、焦点与源码层叠 |
| 公开静态 Project Atlas 完整路径 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5c/atlas_browser_public.json.html) | 16/16，内部 API、源码正文、真实组件请求与浏览器错误均为 0 |
| Atlas 公开截图 | [区域](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5c/atlas-ready-public.png) · [知识](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5c/atlas-source-public.png) · [小窗口](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5c/atlas-small-public.png) | 已目检桌面、公开脱敏和 700×640 布局 |
| Atlas 公开录像与解码记录 | [WebM](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5c/atlas-browser-public.webm) · [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5c/atlas_video_playback.json.html) | 绑定当前录像 SHA-256，实际解码并播放至 `ended` |
| W 操作直接入口 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5b2/rover-entry-public.png) | 公开构建截图，已目检，无内部路径或 IDE |
| 真实相机消息跟随 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5b2/space-following-public.png) | 公开构建截图，消息位置来自模型与保留事件 |
| 三维静态实体选择 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.5b2/space-source-selected-public.png) | InputModule 为静态参照，本次未执行；画面已目检 |
| 完整 Python 回归 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/python_regression.json.html) | 61/61，含 Atlas、全部公开证据的源码绑定、安全门禁和差异索引测试 |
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
- Atlas 公开 DTO 只包含登记区域、关系、六类分母、K/W 安全解释和通用玩家策略；内部源码引用、仓库/提交身份、文件哈希与个人 P 账本均不公开。
- 发布成功、自动化通过、截图和录像解码均不能替代真人产品体验验收。
