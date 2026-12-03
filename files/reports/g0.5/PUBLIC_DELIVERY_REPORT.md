# CTP World G0.5c-A 公开交付摘要

> 文档性质：面向公开评审的脱敏摘要，不是内部完整交付报告的镜像。  
> 发布 ID：`g05ca-20261203T150428938Z-605fd887ca`  
> 版本：G0.5c-A / `0.5.3`
> 发布时间：`2026-12-03T15:04:28.938Z`  
> Git commit：`605fd887caa68ec5b390855c5bf17df6eaf38090`（dirty=false）  
> 源码快照 SHA-256：`d9540754fd2088830882dae7f7ab0ef6551b370596308fcf4b790daee4a07676`

## 1. 当前结论

G0.5c-A 已在正常 Rover 世界中实现只读 Project Atlas：玩家可观察 11 个登记区域、12 条关系、六类独立分母、K/W 证据边界和下一研究问题，并沿既有 Source Navigator 连续阅读。Atlas 与 Rover 消费同一世界快照，不拥有调度权，不创建第二个 Worker，不写入 P，也不把未知区域伪装成运行设施。

当前状态是**Atlas 最小可操作原型、能力复用分析、Session 纵切片设计与自动化证据可供评审，真人产品试玩尚未执行**。公开版只提供脱敏 DTO 和公开知识说明，不能调用内部源码或真实组件接口。Session 运行模型、Linux/X11 动态对照和生产 CTP 证据不属于本批完成范围；Atlas 公开录像必须实际解码并播放至 `ended` 才能进入公开快照。G0.2/G0.3 的真人否决继续有效；公开构建、测试数量、真实 C++ 独立实验和 IDE 能力均不等于产品体验通过。

## 2. 当前自动化与真实组件结果

| 范围 | 结果 | 生成时间 |
|---|---|---|
| Rover 模型风险 | passed，9/9 | 2026-12-03T10:51:04.913Z |
| 浏览器风险与真实 Worker | passed，32/32 | 2026-12-03T10:41:12.665Z |
| 独立 Worker 容量恢复 | passed，3/3 | 2026-12-03T10:41:15.957Z |
| 软件探索模型 | passed，8/8 | 2026-12-03T10:51:09.964Z |
| 本地完整玩家路径 | passed，11/11 | 2026-12-03T10:42:41.340Z |
| 公开静态完整玩家路径 | passed，12/12 | 2026-12-03T10:43:05.101Z |
| 空间/协议模型 | passed，11/11 | 2026-12-03T10:51:12.695Z |
| 本地空间与协议完整路径 | passed，41/41 | 2026-12-03T10:43:48.182Z |
| 公开静态空间与协议完整路径 | passed，38/38 | 2026-12-03T10:44:40.722Z |
| 双策略输入研究模型 | passed，12/12 | 2026-12-03T10:51:13.121Z |
| 研究记录与故障恢复 | passed，10/10 | 2026-12-03T10:51:13.586Z |
| 本地真实键盘研究完整路径 | passed，21/21 | 2026-12-03T10:45:36.969Z |
| 公开静态真实键盘研究完整路径 | passed，22/22 | 2026-12-03T10:46:10.438Z |
| 本地 Project Atlas 完整路径 | passed，16/16 | 2026-12-03T10:08:54.970Z |
| 公开静态 Project Atlas 完整路径 | passed，16/16 | 2026-12-03T10:12:07.834Z |
| 研究录像解码并播放至 ended | passed，2/2 | 2026-12-03T10:47:46.078Z |
| Atlas 公开录像解码并播放至 ended | passed，1/1 | 2026-12-03T10:15:51.816Z |
| 完整 Python 回归 | passed，61/61 | 2026-12-03T11:07:05.852Z |
| 独立真实 W 组件归档 | passed_within_declared_scope，38/38 | 2026-12-01T12:49:10.495199Z |

历史基础回归同时保留并按当前源码绑定复验：Rover 纯模型 passed，15/15；G0.5a 世界与录像验收 passed，33/33；公开专用采集 passed。manifest 绑定各报告当前文件字节和各自生成时间，不把历史生成现场改写成干净提交或真人验收。

本地 VS Code 实测结果为 `file_open_verified_visual_line_unverified`：登记文件已打开，协议调用由系统接受，起始行已作为 `--goto` 参数传入；安全策略阻止桌面辅助功能读取，因此不声称光标行已视觉确认。

## 3. 玩家与评审入口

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
- 可运行公开游戏：https://smallmonkeyas.github.io/explorable-software/play/。

专用 ZIP 的 `review/` 保存白名单源码、说明和证据，`play/` 保存可运行静态游戏，根目录 `ZIP_MANIFEST.json` 记录逐文件大小与 SHA-256。ZIP 仅复制两个已生成并扫描的公开目录，不包含 `.venv`、`node_modules`、无关 runtime、缓存或内部实验现场。

## 4. 真实性与未知边界

- Rover、Session、Input、Display 和探索成果属于 `simulation_model`；640×360 图像不是 H.264、生产 CTP 视频或现实车辆控制。
- 三维空间中的当前位置、队列与事件轨迹仍是同一 Rover 模型的空间投影；InputModule 等蓝色实体只是静态源码参照，不是本次生产组件执行。
- `real_component` 归档及本地新实验只执行公共 KeyDown/Up 结构、协议头和客户端 `CCtpMsgOutBuffer`；没有执行 InputModule、Channel、Socket、CAG、Guest 或生产 Display。新实验逐请求独立存证，不覆盖归档；公开版不调用该接口。
- down payload 为 `11 00 00 00`，up payload 为 `91 00 00 00`；原生枚举、Set 1、Windows VK、X11 与 Linux/evdev 数值不跨命名空间混用。64 位 serial 保持十进制字符串。
- 实验 serial=1/2 与 Proxy id=7 是夹具，不属于当前 Rover 会话；归档与模型动作并排比较，不表示同一次生产调用。
- X11 持续按键、Session 就绪与 VDI/GTK `QByteArray::constData()` 所有权均为静态研究课题，没有目标桌面动态复现、内存检查器或现网故障结论。
- 公开静态知识只保留业务解释、模型证据、证据边界、未知项和内部登记数量；没有内部路径、源码原文、复制路径或 IDE 控件。公开完整路径已断言内部 API 请求为零。
- Atlas 的 K/W 来自当前登记和游戏能力，P 仍由玩家本人评估；六类分母只统计当前修订的显式登记单元，不能相加或解释为全项目掌握百分比。
- Atlas 不拥有世界调度权，不创建第二个 Worker，不推进或重置 Rover；公开 Atlas 路径同时断言源码正文与真实组件请求为零，证据类别保持浏览器操作的仿真模型观察。

## 5. 发布一致性与审计

文件站、游戏 `VERSION.txt`、评审报告、manifest、差异索引和 ZIP 使用同一发布 ID `g05ca-20261203T150428938Z-605fd887ca`。`PUBLIC_CHANGE_INDEX.json` 只比较白名单核心文件相对 G0.5b 基线的状态与哈希，不公开内部补丁内容。

构建门禁校验公开 DTO 与内部登记逐字段一致、Atlas/既有 K/W 投影无漂移、模型绑定与证据源码哈希无漂移、检查数符合本轮契约、实际 Vite 产物无内部源码身份，并要求 Atlas 与既有公开路径 `public_static=true` 且内部 API 请求为空。Atlas 公开录像还必须匹配当前 WebM 的 SHA-256，具有有效时长、尺寸和解码帧数并播放至 `ended`。所有自动 enforcement 仍不能替代人工代码审查和真人试玩。
