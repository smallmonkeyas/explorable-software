# CTP World G0.5b 在线评审

> 发布 ID：`g05b-20261201T065931560Z-2d511ae912`  
> 发布时间：`2026-12-01T06:59:31.560Z`  
> Git commit：`2d511ae9125e714e701cad5939a7de5559593282`（工作树快照，dirty=false）

## 评审入口

- [文件目录 index.html](https://smallmonkeyas.github.io/explorable-software/index.html)：文件路径、UTF-8 在线阅读地址和原文件下载地址直接包含在初始 HTML 中。
- [manifest.json](https://smallmonkeyas.github.io/explorable-software/manifest.json)：本次发布文件的大小、SHA-256、访问 URL 和证据分类。
- [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt)：版本、commit、发布 ID、发布时间和源码快照哈希。
- [在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)与[游戏 VERSION.txt](https://smallmonkeyas.github.io/explorable-software/play/VERSION.txt)：与文件站使用相同发布 ID。
- [公开交付摘要](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/PUBLIC_DELIVERY_REPORT.md.html)。

## 当前产品状态

当前公开快照为 **G0.5b 可探索软件准备阶段**，默认业务仍是《雾溪谷远程勘察》。玩家在个人研究基地启动云电脑，驾驶 Guest 中独立运行的探索车，自主选择光苔洼或风蚀碑进行调查；已交付并实际呈现的成果会进入野外笔记、工作室样本架和旧勘察路线。本轮补齐当前操作的知识绑定、容量边界恢复和分基线源码研究，但没有扩张正式技术空间。

G0.5a 技术纵切片曾获得有条件通过；G0.5b 自动化和公开发布均不代表真人产品体验通过。**真人试玩尚未执行，不宣称好玩、清晰或愿意回访**。G0.2/G0.3 的真人否决仍然有效，G0.4 真人门禁也未由本发布补做。

## 核心变更

1. Guest 在 Worker 内使用 `OffscreenCanvas` 生成 640×360 模型图像，经有界 Display 队列和 `ImageBitmap` 转移交付；Client 只绘制已交付 Frame。
2. `operation_id`、`gesture_id` 和多父 `causal_event_ids` 关联输入、Guest 变化、Frame 生产/交付及 Client 实际上屏。
3. 两处非强制探索目标可自由顺序完成，成果具有世界内用途；保存恢复后由 Guest 生成新 Frame，旧位图不冒充仍驻留。
4. 视图切换和知识观察不隐式暂停业务；只有显式暂停、单步或实验故障注入改变执行状态。
5. 公开版知识入口读取脱敏 `public-sources.json`，不请求内部源码 API，不显示内部路径、源码原文或 IDE 链接。
6. 当前 Rover 知识按实际操作关联 Session、Input、Display 和业务条目；实现文件漂移会在公开构建前阻断为 `stale_model`。
7. 操作历史满载时，世界推进可回收一个不受保护的终态操作；KeyUp 容量重试保留原 `gesture_id`，不伪造本地释放结果。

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
| 脱敏知识登记 | [PUBLIC_COVERAGE_REGISTRY.json](https://smallmonkeyas.github.io/explorable-software/read/knowledge/PUBLIC_COVERAGE_REGISTRY.json.html) |
| G0.5a 浏览器验收 | [test_g05_world.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_g05_world.mjs.html) |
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
| Rover 纯模型回归 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/rover_model.json.html) | 确定性模型测试 |
| 远程 Frame Spike | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.5/spike/spike_acceptance.json.html) | 最小技术验证，不是完整游戏验收 |

## 真实性与公开安全边界

- Rover、Session、Input、Display 和探索成果均属于 `simulation_model`；图像为未压缩模型帧，**不是 H.264，不是真实 CTP 视频链路，也不是现实车辆控制**。
- 本地授权版的 `static_source_inspection` 只证明登记版本的源码文本与静态关系，不证明生产调用链已运行。
- 公开知识文件保留业务解释、模型证据、证据边界、未知项和内部登记数量；内部仓库路径、源码位置清单、源码原文、个人认知账本均已移除。
- 公开快照不包含企业内部 CTP、VDI、GTK 或 Ontology 源码，不包含任意文件读取、真实组件执行或 IDE 启动接口。
- 发布成功、自动化通过、截图和录像解码均不能替代真人产品体验验收。
