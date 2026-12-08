# CTP World G0.6-A Project Aurora 公开交付摘要

> 文档性质：面向公开评审的脱敏摘要，不是内部完整交付报告的镜像。  
> 发布 ID：`g06b11-20261208T210517015Z-9ef235e252`  
> 版本：G0.6-A / `0.6.0`
> 发布时间：`2026-12-08T21:05:17.015Z`  
> Git commit：`9ef235e252e00966c222aac332a03ffa66b2ef1d`（dirty=false）  
> 源码快照 SHA-256：`ce42b5c72a3a27a0ac397f8d653cd876673fe298e0e4834b97c9518240b7d71b`

## 1. 当前结论

G0.6-A 将产品重点从继续扩张技术研究工具纠正为可生活、可相处、可自愿研究与创造的数字世界。默认《雾溪谷远程勘察》保留；通过 `?experience=aurora` 可进入林间居所，直接喝茶、照料植物、调亮灯光和休息，与拥有自主日程、植物志目标、主动邀请和独处边界的 32 岁成年系统研究员林澜相处。玩家可自愿研究归档问题，并根据实际合成模型反例创造“守候归档器”，让植物志进入居所书架并改变生产保持规则。

当前状态是 **Aurora 最小可操作纵切片、V4.0 静态审阅结论和自动化证据可供评审**。Aurora 复用同一个 Worker、世界 tick、运输状态、因果事件、Source Navigator 和存档，不建立第二个持续世界。公开版只提供脱敏 DTO 与知识说明，不包含 V4.0 原始材料及文档身份哈希，也不能调用内部源码或真实组件接口。真实 Guest Tool Executor、生产 CTP、V01–V14、专项工程验收与真人产品试玩均未执行；不宣称居所归属感、人物魅力、好玩或长期回访意愿已经通过。G0.2/G0.3 的真人否决继续有效。

## 2. 当前自动化与真实组件结果

| 范围 | 结果 | 生成时间 |
|---|---|---|
| Rover 模型风险 | passed，9/9 | 2026-12-03T10:51:04.913Z |
| 浏览器风险与真实 Worker | passed，32/32 | 2026-12-08T18:28:22.884Z |
| 独立 Worker 容量恢复 | passed，3/3 | 2026-12-08T18:28:25.067Z |
| 软件探索模型 | passed，8/8 | 2026-12-06T02:28:59.210Z |
| 本地完整玩家路径 | passed，11/11 | 2026-12-08T18:28:26.049Z |
| 公开静态完整玩家路径 | passed，12/12 | 2026-12-08T18:32:24.226Z |
| 空间/协议模型 | passed，11/11 | 2026-12-07T17:22:50.492Z |
| 本地空间与协议完整路径 | passed，41/41 | 2026-12-08T18:28:45.255Z |
| 公开静态空间与协议完整路径 | passed，38/38 | 2026-12-08T18:32:42.670Z |
| 双策略输入研究模型 | passed，12/12 | 2026-12-06T02:29:01.601Z |
| 研究记录与故障恢复 | passed，10/10 | 2026-12-06T02:29:02.131Z |
| 本地真实键盘研究完整路径 | passed，21/21 | 2026-12-08T18:29:23.550Z |
| 公开静态真实键盘研究完整路径 | passed，22/22 | 2026-12-08T18:33:17.790Z |
| 本地 Project Atlas 完整路径 | passed，16/16 | 2026-12-08T18:29:48.500Z |
| 公开静态 Project Atlas 完整路径 | passed，16/16 | 2026-12-08T18:33:42.832Z |
| Aurora 纯模型 | passed，8/8 | 2026-12-08T17:55:06.418Z |
| Aurora 原生模块 Worker 契约 | passed，15/15 | 2026-12-08T18:01:19.600Z |
| 本地 Aurora 完整纵切片 | passed，28/28 | 2026-12-08T18:06:39.616Z |
| 公开静态 Aurora 完整纵切片 | passed，29/29 | 2026-12-08T18:36:11.229Z |
| 研究录像解码并播放至 ended | passed，2/2 | 2026-12-08T18:36:38.675Z |
| Atlas 公开录像解码并播放至 ended | passed，1/1 | 2026-12-08T18:37:41.623Z |
| Aurora 公开录像解码并播放至 ended | passed，1/1，2741 frames | 2026-12-08T18:36:11.229Z |
| 完整 Python 回归 | passed，61/61 | 2026-12-08T18:30:08.413Z |
| 独立真实 W 组件归档 | passed_within_declared_scope，38/38 | 2026-12-01T12:49:10.495199Z |

历史基础回归同时保留并按当前源码绑定复验：Rover 纯模型 passed，15/15；G0.5a 世界与录像验收 passed，33/33；公开专用采集 passed。manifest 绑定各报告当前文件字节和各自生成时间，不把历史生成现场改写成干净提交或真人验收。

本地 VS Code 实测结果为 `file_open_verified_visual_line_unverified`：登记文件已打开，协议调用由系统接受，起始行已作为 `--goto` 参数传入；安全策略阻止桌面辅助功能读取，因此不声称光标行已视觉确认。

## 3. 玩家与评审入口

- Aurora 产品与纵切片说明：`docs/AURORA_VERTICAL_SLICE.md`（公开副本只保留 V4.0 审阅摘要）。
- Aurora 生活、NPC、研究与创造：`game/aurora_model.js`、`game/aurora_scene.js`、`game/aurora_ui.js`、`game/guest_tool_model.js`。
- Aurora 三层验证：`tools/test_aurora_model.mjs`、`tools/test_aurora_world.mjs`、`tools/test_aurora_browser.mjs`；公开截图为 `reports/aurora/aurora-*-public.png`，公开录像为 `reports/aurora/browser-public.webm`。
- 同次操作探索模型：`game/software_world_model.js`。
- 软件内部探索界面：`game/software_world_ui.js`。
- Rover 操作选择与入口：`game/rover_ui.js`、`game/main.js`。
- 真实组件公开归档：`game/g05b_input_archive.json`，capture ID 为 `g05b1-w-20261201T124910495199Z`。
- 细粒度公开 K/W 投影：`game/g05b1_coverage.json`；P 不由 AI 代填。
- 公开知识降级：`game/source_ui.js` 和 `public-sources.json`。
- 完整玩家路径：`tools/test_g05b1_browser.mjs`；模型回归：`tools/test_g05b1_software_model.mjs`。
- 第二批空间与协议路径：`tools/test_g05b2_space_browser.mjs`；空间投影、实测布局和共享因果回归：`tools/test_g05b2_space_model.mjs`。
- Atlas 复用与 Session 设计：`docs/G05C_ATLAS_REUSE_AND_SESSION_DESIGN.md`；界面与公开 DTO：`game/project_atlas_ui.js`、`game/project_atlas.json`。
- Atlas 本地/公开完整路径：`tools/test_g05c_atlas_browser.mjs`；公开截图：`reports/g0.5c/atlas-ready-public.png`、`atlas-source-public.png`、`atlas-small-public.png`；录像及解码：`atlas-browser-public.webm`、`atlas_video_playback.json`。
- 经目检的既有公开截图：`reports/g0.5b2/rover-entry-public.png`、`space-following-public.png` 和 `space-source-selected-public.png`；只含游戏与脱敏知识，不含内部路径、源码原文或 IDE。
- 文件站、manifest、差异索引、审计和版本信息：https://smallmonkeyas.github.io/explorable-software/index.html。
- 可运行公开游戏：https://smallmonkeyas.github.io/explorable-software/play/；Aurora 入口：https://smallmonkeyas.github.io/explorable-software/play/?experience=aurora&public=1。

专用 ZIP 的 `review/` 保存白名单源码、说明和证据，`play/` 保存可运行静态游戏，根目录 `ZIP_MANIFEST.json` 记录逐文件大小与 SHA-256。ZIP 仅复制两个已生成并扫描的公开目录，不包含 `.venv`、`node_modules`、无关 runtime、缓存或内部实验现场。

## 4. 真实性与未知边界

- Aurora 的居所、林澜、归档研究与植物志创造属于可执行游戏和合成模型。林澜的自主行为来自显式规则与状态机，不是现实人物或生产智能体；自动化不判断玩家是否产生归属感、喜爱角色或愿意长期回访。
- 归档实验在同一合成初始状态和虚拟时间线上比较朴素新 ID 重放与原身份查询，副作用计数来自实际模型事件流。它只反驳当前场景下的朴素安全主张，不证明 V4.0 设计正确，也不代表真实 Guest Tool Executor、生产 CTP、V01–V14 或专项工程验收已经执行。
- V4.0 五份核心文档仅完成静态审阅，V05-A 精确副作用链仍是工程反馈。公开运行数据只保留审阅状态、文档数量、身份隐藏标志和 `engineeringAcceptanceExecuted=false`；原始材料及 ZIP/文档路径、SHA-256 不进入公开快照。
- Rover、Session、Input、Display 和探索成果属于 `simulation_model`；640×360 图像不是 H.264、生产 CTP 视频或现实车辆控制。
- 三维空间中的当前位置、队列与事件轨迹仍是同一 Rover 模型的空间投影；InputModule 等蓝色实体只是静态源码参照，不是本次生产组件执行。
- `real_component` 归档及本地新实验只执行公共 KeyDown/Up 结构、协议头和客户端 `CCtpMsgOutBuffer`；没有执行 InputModule、Channel、Socket、CAG、Guest 或生产 Display。新实验逐请求独立存证，不覆盖归档；公开版不调用该接口。
- down payload 为 `11 00 00 00`，up payload 为 `91 00 00 00`；原生枚举、Set 1、Windows VK、X11 与 Linux/evdev 数值不跨命名空间混用。64 位 serial 保持十进制字符串。
- 实验 serial=1/2 与 Proxy id=7 是夹具，不属于当前 Rover 会话；归档与模型动作并排比较，不表示同一次生产调用。
- X11 持续按键、Session 就绪与 VDI/GTK `QByteArray::constData()` 所有权均为静态研究课题，没有目标桌面动态复现、内存检查器或现网故障结论。
- 公开静态知识只保留业务解释、模型证据、证据边界、未知项和内部登记数量；没有内部路径、源码原文、复制路径或 IDE 控件。公开 Aurora、Atlas、输入研究和空间完整路径均断言内部 API 请求为零，适用路径还断言源码正文和真实组件请求为零。
- Atlas 的 K/W 来自当前登记和游戏能力，P 仍由玩家本人评估；六类分母只统计当前修订的显式登记单元，不能相加或解释为全项目掌握百分比。
- Atlas 与 Aurora 都不拥有第二个世界调度器；公开录像解码、截图复核和自动化通过均不能替代真人产品体验验收。

## 5. 发布一致性与审计

文件站、游戏 `VERSION.txt`、评审报告、manifest、差异索引和 ZIP 使用同一发布 ID `g06b11-20261208T210517015Z-9ef235e252`。`PUBLIC_CHANGE_INDEX.json` 只比较白名单核心文件相对 **G0.5c-A** 基线的状态与哈希，不公开内部补丁内容。

构建门禁校验公开 DTO 与内部登记逐字段一致、Atlas/既有 K/W 投影无漂移、模型绑定与证据源码哈希无漂移、检查数符合本轮契约、实际 Vite 产物无内部源码或 V4.0 文档身份，并要求 Aurora 与既有公开路径满足各自的静态网络和证据边界。Aurora 公开录像必须匹配当前 WebM 的 SHA-256，具有有效时长、尺寸和解码帧数并播放至 `ended`；Atlas 与输入研究录像也有独立播放报告。公开 Aurora 文档仅保留脱敏审阅摘要，公开证据递归移除内部源码和仓库身份。所有自动 enforcement 仍不能替代人工代码审查、真实工程验收和真人试玩。
