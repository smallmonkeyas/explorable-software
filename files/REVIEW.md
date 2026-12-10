# CTP World G0.6-B2 在线评审

> 发布 ID：`g06b2-20261210T080433743Z-4870b04466`  
> 发布时间：`2026-12-10T08:04:33.743Z`  
> Git commit：`4870b04466a069b8664ab8faf471c5b332ad55a0`（工作树快照，dirty=true）

## 评审入口

- [文件目录 index.html](https://smallmonkeyas.github.io/explorable-software/index.html)：文件路径、UTF-8 在线阅读地址和原文件下载地址直接包含在初始 HTML 中。
- [manifest.json](https://smallmonkeyas.github.io/explorable-software/manifest.json)：本次发布文件的大小、SHA-256、访问 URL 和证据分类。
- [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt)：版本、commit、发布 ID、发布时间和源码快照哈希。
- [在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)与[游戏 VERSION.txt](https://smallmonkeyas.github.io/explorable-software/play/VERSION.txt)：与文件站使用相同发布 ID。
- [公开交付摘要](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/PUBLIC_DELIVERY_REPORT.md.html)。
- [公开差异索引](https://smallmonkeyas.github.io/explorable-software/PUBLIC_CHANGE_INDEX.json)：仅列出白名单核心文件相对 G0.5c-A 基线的新增、修改、未变状态与 SHA-256，不包含内部补丁或源码路径。
- 专用评审 ZIP 同时包含 `review/`、`play/` 和逐文件 `ZIP_MANIFEST.json`；ZIP 只复制本次生成的公开目录，不扫描或打包 `.venv`、`node_modules`、运行时缓存及内部实验现场。

## 当前产品状态

当前评审快照为 **G0.6-B2 Project Aurora 最小双纵切片**。默认入口仍是《雾溪谷远程勘察》；通过 `?experience=aurora` 可进入林间居所，与有自主需要、植物志目标、主动邀请和独处边界的 32 岁成年系统研究员林澜相处。邀请需要经过安顿、玩家选择与共同相处才完成；聊天、讨论新页面或安静相处会形成不同选择记录，完成时才写入一次有来源引用的共同记忆，拒绝和独处不受惩罚。

玩家可自愿倾听归档问题、运行同一合成时间线上的双策略实验并创造“守候归档器”。安装只提交 `archive_botanical_note` 模型任务，不直接发页面；同一书桌上的请求去重、资源互斥、排队/运行取消、停止确认和终态去重由调度器执行，只有对应完成事件才把植物志入架。协助复用原请求身份，后续自主草稿继续调用同一能力；既有生产保持、运输和回收仍在同一 Worker 中运行。

Aurora 复用同一个 Worker、世界 tick、运输状态、因果事件、Source Navigator 和存档，不建立第二个持续世界。公开版只消费脱敏投影，不包含内部源码路径、源码正文、参考仓库身份、V4.0 原始材料及其文档身份哈希或个人认知账本。公开完整路径断言内部 API、源码正文和真实组件请求均为零。**本批没有执行真实 Guest Tool Executor、生产 C++ CTP、V01–V14 或专项工程验收；移动端仅为浏览器触摸模拟，不是实际手机；真人产品试玩尚未执行，不宣称居所归属感、人物魅力、好玩或长期回访意愿已通过**。既往真人否决不能由本批自动化抵消。

## 核心变更

1. 保留可实际活动的林间居所与 Aurora 专用入口；生活互动有独立价值，不要求先完成研究，也不替换默认 Rover。
2. 林澜的活动由休息、养护、灵感、独处与陪伴需要及待整理压力选择；共同活动具有安顿、选择、相处和完成阶段，持久记忆引用活动、选择、页面与因果事件。
3. 守候归档器仍由玩家自愿研究和有效反例解锁；同一合成初始状态、请求载荷与虚拟 tick 时间线比较新请求 ID 重放与原身份查询，副作用计数来自实际模型事件流。
4. 新增确定性 Guest Tool 调度模型：同请求合并、异参拒绝、书桌资源互斥、容量上限、排队取消、运行取消等待停止确认、迟到完成忽略、恢复与终态去重；安装不直接生成页面。
5. 完成事件生成绑定草稿、研究、请求和调度事件的植物志；协助不制造第二次副作用，后续自主草稿复用能力。库存达到阈值时保持生产进度，在途运输和回收继续，库存下降后恢复。
6. Aurora 复用既有 Source Navigator、研究记录、恢复校验、快捷键、技术视图和因果事件；公开静态 Source Navigator 只显示脱敏说明，不读取内部源码。
7. 当前证据包括 Aurora 模型 14/14、调度器 10/10、启动故障矩阵 42/42、共享 Worker 17/17、移动端触摸模拟 10/10、本地浏览器 37/37、公开静态浏览器 38/38；本地与公开录像均实际解码并播放至 `ended`。
8. 本轮收尾已重跑 G0.5 33/33 与 Python 62/62；输入研究录像 2/2、Atlas 公开录像 1/1 均重新解码至结束并绑定当前哈希。`npm run build` 完整通过，Vite 转换 38 个模块；完整白名单门禁通过，包含 133 个公开载荷文件和 33 份公开证据。这些只是本地工程结果，不是发布或线上验收。
9. V4.0 五份核心文档仅完成静态审阅；停止确认前资源不得释放及后续任务不得提前启动是模型给出的工程测试建议，尚未合入正式设计或通过真实 C++ 验收。

## 重要文件入口

| 范围 | 在线阅读 |
|---|---|
| 产品宪章（脱敏副本） | [PRODUCT_CHARTER.md](https://smallmonkeyas.github.io/explorable-software/read/docs/PRODUCT_CHARTER.md.html) |
| Aurora 产品与最小纵切片（脱敏副本） | [AURORA_VERTICAL_SLICE.md](https://smallmonkeyas.github.io/explorable-software/read/docs/AURORA_VERTICAL_SLICE.md.html) |
| Aurora 生活、NPC 与共享世界规则 | [aurora_model.js](https://smallmonkeyas.github.io/explorable-software/read/game/aurora_model.js.html) · [aurora_ui.js](https://smallmonkeyas.github.io/explorable-software/read/game/aurora_ui.js.html) · [aurora_scene.js](https://smallmonkeyas.github.io/explorable-software/read/game/aurora_scene.js.html) |
| Aurora 合成归档研究模型 | [guest_tool_model.js](https://smallmonkeyas.github.io/explorable-software/read/game/guest_tool_model.js.html) |
| Guest Tool 调度创造模型与专项回归 | [guest_tool_scheduler.js](https://smallmonkeyas.github.io/explorable-software/read/game/guest_tool_scheduler.js.html) · [test_guest_tool_scheduler.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_guest_tool_scheduler.mjs.html) |
| Aurora 三层验证 | [模型](https://smallmonkeyas.github.io/explorable-software/read/tools/test_aurora_model.mjs.html) · [Worker](https://smallmonkeyas.github.io/explorable-software/read/tools/test_aurora_world.mjs.html) · [浏览器](https://smallmonkeyas.github.io/explorable-software/read/tools/test_aurora_browser.mjs.html) |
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
| Aurora 纯模型 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/aurora/model.json.html) | 14/14；合成模型，不是真实 Guest Tool Executor |
| Guest Tool 调度器纯模型 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/aurora/scheduler.json.html) | 10/10；去重、资源互斥、取消确认、恢复与终态去重，不是真实 C++ 调度器 |
| Aurora 启动故障矩阵 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/aurora/startup.json.html) | 42/42；真实 Edge 中的受控故障注入，不是生产兼容性全量验收 |
| Aurora 共享 Worker 契约 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/aurora/world.json.html) | 17/17；同一 tick 推进生活、研究、调度创造、运输与 Rover |
| Aurora 移动端触摸模拟 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/aurora/mobile.json.html) | 10/10；`real_phone_executed=false`，不是实际手机 |
| Aurora 本地完整纵切片 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/aurora/browser.json.html) | 37/37；含共同活动、调度取消、协助去重、完成入架与恢复 |
| Aurora 公开静态完整纵切片 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/aurora/browser_public.json.html) | 38/38；内部 API、源码正文和真实组件请求均为 0 |
| Aurora 公开截图与录像 | [居所](https://smallmonkeyas.github.io/explorable-software/files/reports/aurora/aurora-entry-public.png) · [研究](https://smallmonkeyas.github.io/explorable-software/files/reports/aurora/aurora-research-public.png) · [创造](https://smallmonkeyas.github.io/explorable-software/files/reports/aurora/aurora-created-public.png) · [生产保持](https://smallmonkeyas.github.io/explorable-software/files/reports/aurora/aurora-holding-public.png) · [WebM](https://smallmonkeyas.github.io/explorable-software/files/reports/aurora/browser-public.webm) | 录像绑定当前 SHA-256，实际解码并播放至 `ended`；截图和逐秒抽帧已复核，不等于真人试玩 |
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
| 完整 Python 回归 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/python_regression.json.html) | 62/62，含 Atlas、全部公开证据的源码绑定、安全门禁和差异索引测试 |
| 本地 IDE 实测 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5b1/ide_navigation.json.html) | 文件打开已核实；光标行未视觉确认 |
| 真实 W 组件公开归档 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/game/g05b_input_archive.json.html) | `g05b1-w-20261201T124910495199Z`，38/38，独立归档 |
| 远程 Frame Spike | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/spike/spike_acceptance.json.html) | 最小技术验证，不是完整游戏验收 |

## 真实性与公开安全边界

- Aurora 的居所、林澜、归档研究、调度器和植物志创造均是当前可执行游戏/合成模型；林澜的自主行为来自显式规则与状态机，不是现实人物或生产智能体。自动化不判断玩家是否产生归属感、喜爱角色或愿意长期回访。
- 调度器的停止确认、资源互斥和事件序号只在 JavaScript 模型中验证；没有执行真实 C++ `CToolScheduler`、生产线程/进程树、120 秒缓存或真实连接隔离。
- Aurora 的归档对照只反驳当前合成场景下的朴素新 ID 重放安全主张，不证明 V4.0 设计正确。真实 Guest Tool Executor、生产 CTP、V01–V14、真实组件故障注入和专项工程验收均未执行，精确副作用与停止确认资源链仍只是工程反馈。
- 公开 Aurora 运行数据只保留静态审阅状态、登记文档数量、身份隐藏标志和 `engineeringAcceptanceExecuted=false`；原始 V4.0 材料、ZIP/文档路径与 SHA-256 不进入运行时、公开证据、浏览器 bundle 或公开快照。
- Rover、Session、Input、Display 和探索成果均属于 `simulation_model`；图像为未压缩模型帧，**不是 H.264，不是真实 CTP 视频链路，也不是现实车辆控制**。
- 三维场景只是当前模型的空间投影。当前位置和轨迹来自队列与保留事件；InputModule 等静态实体没有在本次 Rover 中执行，视觉插值不代表新消息事件。
- 本地授权版的 `static_source_inspection` 只证明登记版本的源码文本与静态关系，不证明生产调用链已运行。
- `real_component` 归档实际执行公共 KeyDown/Up 结构、协议头和客户端缓冲区，但未执行 InputModule、Channel、Socket、CAG、Guest 或生产 Display；serial 与 Proxy id 是实验夹具，不属于当前 Rover 连接。
- 三个研究课题只有静态差异或风险候选，没有目标桌面动态复现、内存检查器或现网故障结论。
- 公开知识文件保留业务解释、模型证据、证据边界、未知项和内部登记数量；内部仓库路径、源码位置清单、源码原文、个人认知账本均已移除。
- 公开快照不包含企业内部 CTP、VDI、GTK 或 Ontology 源码，不包含任意文件读取、真实组件执行或 IDE 启动接口。
- Atlas 公开 DTO 只包含登记区域、关系、六类分母、K/W 安全解释和通用玩家策略；内部源码引用、仓库/提交身份、文件哈希与个人 P 账本均不公开。
- 发布成功、自动化通过、截图和录像解码均不能替代真人产品体验验收。
