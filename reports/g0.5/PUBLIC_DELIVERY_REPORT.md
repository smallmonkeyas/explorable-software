# CTP World G0.5a 公开交付摘要

> 文档性质：面向公开评审的脱敏摘要，不是内部完整交付报告的镜像。
> 发布 ID：`{{RELEASE_ID}}`
> 版本：G0.5a / `0.5.0`
> 发布时间：`{{PUBLISHED_AT}}`
> 源码快照 SHA-256：`{{SOURCE_SNAPSHOT_SHA256}}`

## 1. 当前结论

G0.5a 已实现可进入的个人研究基地、云电脑远程探索车、两处非强制调查目标、实际模型图像生成与交付、Client 上屏确认、操作因果追踪、成果用途和保存恢复。当前状态是**技术实现与自动化证据可供评审，真人产品试玩尚未执行**。

G0.2/G0.3 真人试玩不通过结论继续有效。本公开摘要不把自动化通过、真实 C++ 独立技术实验、公开部署或 IDE 链接能力解释为产品体验通过。

## 2. 本次自动化结果

| 范围 | 结果 | 生成时间 | 证据类别 |
|---|---|---|---|
| 远程 Frame Spike | {{SPIKE_RESULT}}，{{SPIKE_PASSED}}/{{SPIKE_TOTAL}} | {{SPIKE_GENERATED_AT}} | 浏览器自动化 + `simulation_model` |
| Rover 纯模型 | {{ROVER_RESULT}}，{{ROVER_PASSED}}/{{ROVER_TOTAL}} | {{ROVER_GENERATED_AT}} | 确定性模型回归 |
| G0.5a 世界与录像验收 | {{WORLD_RESULT}}，{{WORLD_PASSED}}/{{WORLD_TOTAL}} | {{WORLD_GENERATED_AT}} | 浏览器自动化、位图交付、导航、恢复与录像解码 |
| 公开静态专用采集 | {{PUBLIC_CAPTURE_RESULT}} | {{PUBLIC_CAPTURE_GENERATED_AT}} | 静态公开构建中的真实页面操作与网络边界断言 |

公开专用采集实际启动会话、驾驶探索车、完成至少一个调查目标，并打开公开静态知识说明。采集报告要求内部源码 API 请求数为零；公开录像不包含内部源码原文或 IDE 画面。

## 3. 公开核心入口

- Rover 模型与交互：`game/rover_model.js`、`game/rover_ui.js`。
- Guest 图像生成：`game/rover_frame_renderer.js`。
- 持续调度、Display 交付与位图转移：`game/world_worker.js`。
- Client 实际上屏与工作室投影：`game/main.js`。
- 公开知识降级：`game/source_ui.js` 和游戏目录中的 `public-sources.json`。
- 最小 Spike：`spikes/g05-remote-frame/`。
- 设计与测试：`docs/G05_VERTICAL_SLICE_DESIGN.md`、`tools/test_g05_spike.mjs`、`tools/test_rover_model.mjs`、`tools/test_g05_world.mjs`。

具体阅读及下载 URL、文件大小和 SHA-256 以本次 `manifest.json` 为准。

## 4. 证据边界

- 当前 Frame 是 640×360 未压缩模型图像，`h264=false`、`production_ctp_video=false`。
- 探索车只是 Guest 中的游戏应用，不代表 CTP 原生工业控制能力或现实车辆。
- 建链、输入服务、移动速度、扫描 tick 和显示交付延迟均为显式模型策略，不是生产性能测量。
- 公开静态知识只保留业务解释、模型证据、证据边界、未知项和内部源码登记数量，不提供内部路径或源码原文。
- 本地独立真实协议实验不与 Rover Session、Input、Display、发现或收益混写。
- G0.5a 真人试玩未执行；G0.5b/c 尚未实施，本发布不提前宣称其能力。

## 5. 发布一致性

文件站、在线游戏的 `VERSION.txt`、公开评审报告和证据清单使用同一发布 ID `{{RELEASE_ID}}`。历史证据正文不被重写；本次发布通过清单记录其原始 SHA-256、生成时间和证据类别。

公开版本不包含企业内部 CTP、VDI、GTK 或 Ontology 源码，也不公开任意文件读取、IDE 启动或真实组件执行接口。
