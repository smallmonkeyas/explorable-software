# CTP World G0.4 在线评审

> 发布 ID：`g04-20261130T101754986Z-3daa35e245`  
> 发布时间：`2026-11-30T10:17:54.986Z`  
> Git commit：`3daa35e245d5be69c30ae8bee624b1daef9d00bf`（工作树快照，dirty=true）

## 评审入口

- [文件目录 index.html](https://smallmonkeyas.github.io/explorable-software/index.html)：初始 HTML 中直接包含文件路径、UTF-8 在线阅读地址和原文件下载地址。
- [manifest.json](https://smallmonkeyas.github.io/explorable-software/manifest.json)：本次发布文件的大小、SHA-256、实际访问 URL 和证据分类。
- [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt)：版本、commit、发布 ID、发布时间和源码快照哈希。
- [在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)与[游戏 VERSION.txt](https://smallmonkeyas.github.io/explorable-software/play/VERSION.txt)：与本文件站使用相同发布 ID。
- [公开交付摘要](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.4/PUBLIC_DELIVERY_REPORT.md.txt)。

## 当前产品状态

当前版本为 **G0.4《远程观测研究室》**。G0.4 是针对 G0.3 真人试玩否决后的产品纠偏版本；默认业务闭环、Guest/Client 分视图、Source Navigator 和自动化验收已经实现，但 **G0.4 尚未完成真人产品试玩，不宣称产品体验已通过**。

默认 Main/Input/Display 业务闭环属于 `simulation_model`。真实 C++ 协议桥是独立技术实验，不能替代默认业务验收，也不能据此宣称真实生产 CTP 调用链已经验证。

## 核心变更

1. 默认流程改为“连接会话 → Client 输入 → Guest 应用变化 → Display 交付 → Client 呈现”。
2. 使用同一 `operation_id` 和连续 `causal_event_id` 记录业务因果，不把预设动画作为业务完成证据。
3. 提供桌面/移动端 Source Navigator；源码读取和 IDE 链接仅属于本地授权能力。
4. 发布入口改为白名单静态快照，提供文本阅读副本、SHA-256、版本元数据和公开专用业务证据。

## 重要文件入口

| 范围 | 纯文本入口 |
|---|---|
| 产品宪章（移除内部路径的公开副本） | [PRODUCT_CHARTER.md](https://smallmonkeyas.github.io/explorable-software/read/docs/PRODUCT_CHARTER.md.txt) |
| 核心玩法设计 | [GENESIS_GAME_DESIGN.md](https://smallmonkeyas.github.io/explorable-software/read/docs/GENESIS_GAME_DESIGN.md.txt) |
| G0.4 产品纠偏 | [G04_PRODUCT_CORRECTION.md](https://smallmonkeyas.github.io/explorable-software/read/docs/G04_PRODUCT_CORRECTION.md.txt) |
| 游戏入口 | [game/main.js](https://smallmonkeyas.github.io/explorable-software/read/game/main.js.txt) |
| 核心交互 | [game/business_ui.js](https://smallmonkeyas.github.io/explorable-software/read/game/business_ui.js.txt) |
| 业务状态与因果 | [game/business_model.js](https://smallmonkeyas.github.io/explorable-software/read/game/business_model.js.txt) |
| 世界运行内核 | [game/world_worker.js](https://smallmonkeyas.github.io/explorable-software/read/game/world_worker.js.txt) |
| 后端执行桥 | [backend/protocol_service.py](https://smallmonkeyas.github.io/explorable-software/read/backend/protocol_service.py.txt) |
| Source Navigator | [game/source_ui.js](https://smallmonkeyas.github.io/explorable-software/read/game/source_ui.js.txt) |
| 知识覆盖登记（脱敏副本） | [PUBLIC_COVERAGE_REGISTRY.json](https://smallmonkeyas.github.io/explorable-software/read/knowledge/PUBLIC_COVERAGE_REGISTRY.json.txt) |
| 关键业务测试 | [test_business_model.mjs](https://smallmonkeyas.github.io/explorable-software/read/tools/test_business_model.mjs.txt) |
| Source Navigator 安全测试 | [test_source_service.py](https://smallmonkeyas.github.io/explorable-software/read/tests/test_source_service.py.txt) |

## 游戏评审证据

| 证据 | 访问地址 | 边界 |
|---|---|---|
| 进入游戏后的完整界面 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.4/public-business-entry.png) | 本次自动化采集，真实页面截图 |
| 完成 45° Main/Input/Display 闭环 | [PNG](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.4/public-business-45-delivered.png) | `simulation_model`，不是生产 CTP |
| 公开专用业务操作录像 | [WebM](https://smallmonkeyas.github.io/explorable-software/files/reports/g0.4/public-business-loop.webm) | 只记录业务闭环，不包含内部源码画面 |
| 操作与事件因果记录 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.4/public-business-loop.json.txt) | 与本次公开截图、录像同次采集 |
| 完整 G0.4 自动化验收 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.4/world_acceptance.json.txt) | 自动化结果；其中真人字段仍为未判定 |
| 业务模型回归 | [JSON](https://smallmonkeyas.github.io/explorable-software/read/reports/g0.4/business_acceptance.json.txt) | 模型测试，不替代真人试玩 |

Source Navigator 证据只证明源码弹窗、路径回退和 IDE 链接生成，**不证明外部 IDE 已实际启动**。含内部路径及源码内容的原始 Source Navigator 截图和旧录像不进入公开快照。

## 已知问题与待评审事项

- G0.4 真人试玩、趣味性、流程清晰度和回访意愿：待玩家本人评估。
- 外部 IDE 实际启动：未验证；不得把 `vscode://` 链接存在写成启动成功。
- 默认业务模型：需要评审输入到显示交付的因果是否符合产品目标。
- 公开知识覆盖登记：内部仓库路径、源码片段和个人认知账本已移除，只能用于评审模型覆盖，不能据此审计内部工程。
- 真实组件协议实验：与默认业务游戏分开，不作为生产云电脑能力证明。

## 公开安全边界

本快照不包含企业内部 CTP、VDI、GTK 或 Ontology 源码，不包含内部源码登记、个人认知账本、任意文件读取服务、IDE 启动服务或真实组件执行接口。公开游戏仅为静态构建；本地 Python 后端和原生执行桥不会随本发布暴露到公网。
