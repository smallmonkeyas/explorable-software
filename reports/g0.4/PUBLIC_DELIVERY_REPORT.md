# CTP World G0.4 公开交付摘要

> 文档性质：面向公开评审的脱敏摘要，不是内部完整交付报告的镜像。  
> 发布 ID：`{{RELEASE_ID}}`  
> 版本：G0.4 / `0.4.0`  
> 发布时间：`{{PUBLISHED_AT}}`  
> 源码快照 SHA-256：`{{SOURCE_SNAPSHOT_SHA256}}`

## 1. 当前结论

G0.4 已完成默认 Main/Input/Display 业务模型、3D Guest/Client 分视图、Source Navigator、存档和自动化验收实现。当前状态是**技术实现与自动化证据可供评审，G0.4 真人产品试玩尚未完成**。

G0.3 的真人试玩不通过结论继续有效。本公开摘要不把自动化通过、真实 C++ 技术实验或 IDE 链接生成解释为产品体验通过。

## 2. 本次自动化结果

| 范围 | 结果 | 生成时间 | 证据类别 |
|---|---|---|---|
| 业务模型回归 | {{BUSINESS_RESULT}}，{{BUSINESS_PASSED}}/{{BUSINESS_TOTAL}} | {{BUSINESS_GENERATED_AT}} | `simulation_model` |
| G0.4 浏览器与世界验收 | {{WORLD_RESULT}}，{{WORLD_PASSED}}/{{WORLD_TOTAL}} | {{WORLD_GENERATED_AT}} | 浏览器自动化 + 静态源码核查 + 本地存档重载 |
| 公开业务闭环采集 | {{PUBLIC_CAPTURE_RESULT}} | {{PUBLIC_CAPTURE_GENERATED_AT}} | 真实页面自动化操作，`simulation_model` |

公开业务闭环采集实际执行页面点击并等待事件状态，不使用预设动画替代业务闭环。公开录像只包含连接和 45° 输入/显示交付，不包含 Source Navigator 的内部源码画面。

## 3. 公开核心入口

- 游戏入口及核心交互：`game/main.js`、`game/business_ui.js`、`game/business_model.js`。
- 世界运行内核：`game/world_worker.js`。
- 后端执行桥：`backend/protocol_service.py`；公开内容为本地执行服务的项目代码，不在公网启动该服务。
- Source Navigator：`game/source_ui.js`、`backend/source_service.py`、`tests/test_source_service.py`。
- 知识覆盖登记：`knowledge/PUBLIC_COVERAGE_REGISTRY.json`，内部来源路径、源码登记及个人账本未公开。
- 产品与设计：`docs/PRODUCT_CHARTER.md`、`docs/GENESIS_GAME_DESIGN.md`、`docs/G04_PRODUCT_CORRECTION.md`。

具体阅读及下载 URL、文件大小和 SHA-256 以本次 `manifest.json` 为准。

## 4. 证据边界

- 默认业务事件共享 `operation_id`，并通过 `causal_event_id` 串联 Client 输入、Guest 变化、Display 产出与 Client 呈现。
- 业务事件为 `simulation_model`，不是实际生产 CTP Main/Input/Display 调用链。
- Source Navigator 自动化只证明源码弹窗、路径复制和 IDE 链接存在，不证明外部 IDE 实际启动。
- 含内部路径和源码内容的 Source Navigator 截图、旧完整录像、内部源码登记及原始交付报告不在公开范围内。
- G0.4 真人试玩结果未产生；个人认知账本只能由玩家本人评估。

## 5. 发布一致性

文件站、在线游戏的 `VERSION.txt`、公开评审报告和证据清单使用同一发布 ID `{{RELEASE_ID}}`。历史证据正文不被重写；本次发布通过清单记录其原始 SHA-256、生成时间和证据类别，防止不同版本材料被无标识混用。

公开版本不包含企业内部 CTP、VDI、GTK 或 Ontology 源码，也不公开任意文件读取、IDE 启动或真实组件执行接口。
