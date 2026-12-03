# CTP World G0.5b.2 公开交付摘要

> 文档性质：面向公开评审的脱敏摘要，不是内部完整交付报告的镜像。  
> 发布 ID：`g05b2-20261203T002716040Z-3231d77791`  
> 版本：G0.5b.2 / `0.5.2`
> 发布时间：`2026-12-03T00:27:16.040Z`  
> Git commit：`3231d7779175b18e94e92b6098cee7c62f3ee9ce`（dirty=false）  
> 源码快照 SHA-256：`cdac44ec3bb798e3944093c7381f010d5bc9f311af0440537903084c748f02f3`

## 1. 当前结论

G0.5b.2 第二批已实现“驾驶探索车 → 从自己真实的 W 操作进入持续运行的三维软件空间 → 跟随同一 `message_id` 的实际视觉货物 → 拆解 Proxy/CTP DataHeader/Payload → 检查真实字段并比较 down/up → 连续下钻精确源码 → 本地重跑固定真实组件或公开模型对照 → 返回 Rover 世界”。空间位置与轨迹来自当前队列和保留事件；相机移动与视觉插值不伪装消息生命周期，字段偏移只来自实测布局，布局变化时拒绝沿用旧解释。

当前状态是**第二批可操作协议工作台与自动化证据可供评审，真人产品试玩尚未执行**。公开版不能调用本地真实组件接口，只提供归档比较和明确标记的模型实验。X11 动态对照实验和 D 类生产 CTP 证据不属于本批完成范围；完整路径录像已落盘，但尚未专项验证解码至 ended。G0.2/G0.3 的真人否决继续有效；公开构建、测试数量、真实 C++ 独立实验和 IDE 能力均不等于产品体验通过。

## 2. 当前自动化与真实组件结果

| 范围 | 结果 | 生成时间 |
|---|---|---|
| Rover 模型风险 | passed，9/9 | 2026-12-02T09:47:16.490Z |
| 浏览器风险与真实 Worker | passed，32/32 | 2026-12-02T19:43:18.245Z |
| 独立 Worker 容量恢复 | passed，3/3 | 2026-12-02T19:43:20.879Z |
| 软件探索模型 | passed，8/8 | 2026-12-02T09:47:19.582Z |
| 本地完整玩家路径 | passed，11/11 | 2026-12-02T19:43:31.136Z |
| 公开静态完整玩家路径 | passed，12/12 | 2026-12-02T19:43:50.993Z |
| 空间/协议模型 | passed，11/11 | 2026-12-02T11:22:55.648Z |
| 本地空间与协议完整路径 | passed，41/41 | 2026-12-02T19:29:09.600Z |
| 公开静态空间与协议完整路径 | passed，38/38 | 2026-12-02T19:30:19.992Z |
| 双策略输入研究模型 | passed，12/12 | 2026-12-02T19:29:08.905Z |
| 研究记录与故障恢复 | passed，10/10 | 2026-12-02T19:29:09.377Z |
| 本地真实键盘研究完整路径 | passed，21/21 | 2026-12-02T19:18:12.297Z |
| 公开静态真实键盘研究完整路径 | passed，22/22 | 2026-12-02T19:18:59.385Z |
| 研究录像解码并播放至 ended | passed，2/2 | 2026-12-02T19:22:59.616Z |
| 完整 Python 回归 | passed，50/50 | 2026-12-02T19:35:38.753Z |
| 独立真实 W 组件归档 | passed_within_declared_scope，38/38 | 2026-12-01T12:49:10.495199Z |

历史基础回归同时保留：Rover 纯模型 passed，15/15；G0.5a 世界与录像验收 passed，33/33；公开专用采集 passed。本轮没有改写旧报告正文，manifest 重新绑定当前文件字节和原始生成时间。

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
- 经目检的公开截图：`reports/g0.5b2/rover-entry-public.png`、`space-following-public.png` 和 `space-source-selected-public.png`；只含游戏与脱敏知识，不含内部路径、源码原文或 IDE。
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

## 5. 发布一致性与审计

文件站、游戏 `VERSION.txt`、评审报告、manifest、差异索引和 ZIP 使用同一发布 ID `g05b2-20261203T002716040Z-3231d77791`。`PUBLIC_CHANGE_INDEX.json` 只比较白名单核心文件相对 G0.5b 基线的状态与哈希，不公开内部补丁内容。

构建门禁校验公开 DTO 与内部归档逐字段一致、K/W 投影无漂移、模型绑定与证据源码哈希无漂移、检查数符合本轮契约、实际 Vite 产物无内部源码身份，并要求公开路径 `public_static=true` 且内部 API 请求为空。所有自动 enforcement 仍不能替代人工代码审查和真人试玩。
