# G0.5c-A Project Atlas：能力复用、认知疆域与 Session 纵切片设计

## 1. 范围与结论

本文只覆盖 **G0.5c-A**：版本化疆域、六类独立分母、K/W/P 三账、现有能力复用分析、可操作的最小只读地图，以及 Session 纵切片设计。

本批不实现 Session 运行模型，不实现 MainChannel 建链实验，不演进研究记录存储，不增加自主研究伙伴，也不宣布游戏性、生产 CTP、Linux/X11 或历史公开风险已经通过。

设计结论如下：

1. 保留唯一 `world_worker.js` 和正常 Rover 业务；Atlas 只是当前世界的只读观察视图。
2. 保留 Input Research 和既有 W 软件空间；不把固定 W 模型改名为通用 Session 模型。
3. 新地图直接消费版本化登记的浏览器安全投影。公开版不获得内部仓库身份、源码路径、源码正文或个人研究账本。
4. 六类分母都是“当前显式登记的单元集合”，不是全 CTP 完备清单，不生成全项目掌握百分比。
5. G0.5c-B 可以从 Session readiness 差异切入，但必须新建领域专用模型并通过既有通用观察能力接线；本批只交付设计。

## 2. 基线和证据边界

### 2.1 产品基线

本批从 G0.5b.2 已发布快照继续。起点的源码、发布与部署精确标识保留在内部交付记录中，本公开设计文档不复制这些身份；当前公开版本的标识以对应 `VERSION.txt` 和 `manifest.json` 为准。

起点身份只描述本批基线，不代表本批未提交工作树已有新的发布身份。

### 2.2 唯一 Ontology 与只读源码

唯一内部 Ontology 与原生参考实现均在授权开发环境中按只读快照核查。公开文档不复制其绝对路径、内部仓库名称或提交哈希；快照覆盖原生公共协议、客户端核心、Guest Agent、VDI 与 GTK。

各快照的 HEAD、工作树状态、相对源码路径和文件 SHA-256 只保存在内部 Atlas 登记中。HEAD 不能单独复现 dirty 工作树；VDI/GTK 与原生 CTP 的结论不得拼成一条已验证的生产调用链。

Ontology 的模型数量与 capability 关联结果只说明模型内部结构，不证明组件存在、生产运行正确或玩家已经掌握。

## 3. 当前能力 A/B/C/D 复用分析

### 3.1 A：当前即可跨场景复用

| 能力 | 现有实现 | 可复用边界 |
|---|---|---|
| 单一世界状态接线 | `game/main.js` 的 `latestState`、Worker snapshot、`roverUi.update()`、`softwareWorldUi.update()` | 新视图读取同一状态，不创建第二个 Worker 或私有世界副本 |
| 有序保留事件的因果筛选 | `operationEventClosure()` | 输入已按保留顺序排列时，以 operation/message 为根筛选现存事件；裁剪必须显式可见 |
| 实体与消息身份完整性 | 稳定 operation/event/message ID 及冲突拒绝语义 | ID 只在本模型命名空间内保证唯一；不把不同协议 ID 强行统一 |
| 连续源码导航 | `sourceNavigator.open(knowledgeId, sourceId?)`、`SourceService` 的公开降级 | Atlas 只发起已有知识入口，不另建源码阅读器 |
| 懒加载与异步防竞态 | Input Research 的动态 import 和 load token | Atlas 采用同一模式，旧异步加载不得覆盖新选择 |
| 严格公开投影与脱敏门禁 | `project_g05b1_coverage.py`、公开证据递归脱敏、实际 bundle 扫描 | Atlas 新增自己的显式 DTO，不扩大通用公开序列化器 |
| 世界/视图职责边界 | `rover_ui.js` 的遮挡与呈现确认 | Atlas 打开时释放驾驶意图并阻止遮挡中的“已呈现”确认，但不暂停世界 |

`operationEventClosure()` 是单遍前向 reachable，不承诺任意乱序异步事件的完整图遍历；若未来事件输入不有序，应先补测试和算法，不在本批暗中推广。

### 3.2 B：小改后可以复用

| 能力 | 需要的小改 | 本批处理 |
|---|---|---|
| World Worker 调度外壳 | 将 Rover 固定推进与新领域模型推进分开注册；视图仍无调度权 | 只设计，不实施 Session |
| Session/Message/Frame/Queue 生命周期 | 保留稳定身份和事件接口，引入 Session 领域状态及独立里程碑 | 只设计，不把 Rover 双通道 ready 当真实 CTP |
| `resolveOperationMessage()` | 把操作到消息的匹配规则作为领域策略注入，保留缺失/冲突拒绝 | G0.5c-B 实现 |
| `buildSoftwareExploration()` 组合方式 | 复用“operation → closure → identity → degradation”管线，而非复用 W 判断本身 | G0.5c-B 新建 Session composer |
| 软件空间投影 | 将实体布局、消息轨迹与 W 坐标解耦；复用 Three.js 选择、跟随和历史快照 | 本批 Atlas 使用轻量 DOM/SVG，不预建通用 3D 引擎 |
| `coverageFor()` | 注入 registry/区域，而非读取固定六条 W 知识 | Atlas 直接使用自己的区域 K/W 数据 |
| 协议字段和字节检视 | 把 Proxy/CTP/W 固定结构换成已登记的 Session 消息布局；缺证据时拒绝展示 | G0.5c-B 按消息逐个登记 |
| 双策略隔离实验 | 复用“初始状态快照 + 策略 + 确定性推进 + 对照”契约，替换 Input 专属策略 | G0.5c-B 实现一个非 W 实验 |
| 研究记录 | 复用初始状态、执行、结论不可脱绑的契约；版本、裁剪、字节预算和导出需另行演进 | G0.5c-C，不在本批改存储 |
| 证据分级 | 将现有 simulation/static/component/system/unknown 应用到 Session | 本批登记和设计已使用 |

### 3.3 C：仍与 W/Rover 强耦合

- `world_worker.js` 中固定 50ms Rover 推进、Rover 消息类型和 ImageBitmap 交付。
- `connectRover()` 的固定 Session/Input/Display 双通道 readiness、tick 等待和恢复语义。
- `buildSoftwareExploration()` 只接受 `kind=rover_input`、`code=KeyW`。
- `SoftwareSpaceScene` 的固定实体、空间坐标、消息轨迹、相机机位和选中实体。
- `buildProtocolInspection()` 的 Proxy/CTP DataHeader/W Payload 固定布局及 down/up 对照。
- `w_down_up_v1` 真实组件服务、固定请求字段和公开归档。
- Input Research 的手势、重复输入、观察窗口、localStorage key 和研究结果结构。
- 六条 G0.5b.1 知识的公开投影和现有模型绑定。

这些实现可提取模式，但不能仅通过改名宣称跨领域复用。

### 3.4 D：尚不具备抽象依据

- 通用 Session readiness 或全通道成功判据。
- 通用 Session 实验执行器。
- 统一所有 operation/message/frame/gesture 的全局 ID 规范。
- 通用公开地图序列化器或通用仿真引擎。
- 全 CTP 认知百分比、自动玩家掌握度或由 AI 填写 P。
- 通用研究伙伴规划器、云端研究数据库或多智能体持久化平台。

至少完成一个真实 Session 纵切片并验证消费者后，才能判断哪些接口值得提炼。

## 4. 项目疆域与六类独立分母

### 4.1 登记单元

Atlas 的区域来自实际 Ontology/源码核查，不从预设分类反向编造对象。每个单元包含：

- 本项目稳定 ID、名称、主区域和业务职责。
- Ontology 引用（若存在）和真实源码引用（若已核定）。
- 源码仓库、HEAD、工作树状态、相对路径和文件 SHA-256。
- 证据类别、已确认事实、未知项和下一研究问题。
- 独立的 K、W、P 状态。

跨区关系单独登记，不通过重复单元增加分母。没有独立 Ontology ID 时使用 `ATLAS-*` 本地 ID，并明确它不是 Ontology ID。

### 4.2 六个不可相加的分母

| 维度 | 计数单位 | 当前统计口径 |
|---|---|---|
| `components` | 一个有明确工程职责的组件/通道/服务单元 | 只计显式登记且有 Ontology 或源码存在证据的单元 |
| `business_capabilities` | 一个可区分的业务能力或行为 | 不以函数数、文件数或 UI 按钮数替代 |
| `protocol_messages` | 一个已核定的消息、协议头或通道控制语义单元 | 不把字段、枚举值或字节数当消息数 |
| `process_thread_mechanisms` | 一个进程、线程池、执行上下文或线程亲和机制 | 静态识别与真实运行证据分开 |
| `ipc_cross_process_relations` | 一条方向明确、端点和载体已核定的主要跨进程关系 | 进程内回调、同进程 Bus 和逻辑依赖不混入 |
| `research_questions` | 一个可反驳、可指定下一证据动作的已研究/待研究问题 | 问题状态不等于 K 已掌握，也不等于 P |

各分母分别绑定 `atlas_revision`、Ontology/源码快照和选择规则。它们不能直接相加，不能相互换算，也不产生“全 CTP 完成度”。

### 4.3 K/W/P 三账

- **K**：区域及单元的静态源码、Ontology、真实组件或真实系统证据。`registered` 不代表已验证运行。
- **W**：当前游戏是否真正可观察、可执行、可实验、可修改。Atlas 自身可观察地图不等于区域已在世界中运行。
- **P**：玩家本人的认知证据。内部默认 `not_assessed_by_player`、`ai_may_not_set=true`；打开区域、阅读事实、打开源码或保存结论都不改变 P。

公开投影只包含 K/W 的安全解释和分母数量，不包含个人账本、源码位置、仓库身份或内部证据正文。

## 5. 最小 Project Atlas 原型

### 5.1 玩家路径

```text
正常 Rover 世界
  → 工具栏 / 云电脑面板“CTP 疆域”
  → 释放驾驶意图，打开只读 Atlas
  → 选择区域节点，查看关系、存在依据、K/W、六类登记单元及未知项
  → 可选：沿既有 Source Navigator 查看脱敏知识
  → 返回原操作焦点，继续同一 Rover 世界
```

Atlas 没有 tick、connect、advance、save、P 写入或真实组件执行接口。未知区域显示为“知识迷雾/待研究”，没有假装运行中的状态灯、动态数据或实验按钮。

### 5.2 呈现与可访问性

- 使用独立懒加载模块和版本化 JSON；空间节点由区域坐标和关系线构成，而不是静态知识列表改名。
- 区域节点均为原生 button，支持 Tab、方向键、Home/End、Escape；选择状态使用 `aria-pressed`。
- 详情同时展示“为何存在、确认事实、缺少证据、下一步”，避免只给技术名词。
- 保留 Rover 世界持续运行 tick；遮挡时不确认新 Frame 已呈现。
- 加载失败显示明确错误并允许重试/返回；旧异步结果不能覆盖重新打开的新状态。
- 公开版不请求 `/api/*`；本地也只有玩家点击已有知识入口时才进入 Source Navigator。

## 6. Session 建链纵切片设计（G0.5c-B 的实施契约）

### 6.1 原生 CTP：已核实的静态事实

1. `Connect()` 返回只表示异步建链流程启动，不等于 Session 已连接。
2. Desktop 在 `OnCtpSessionConnected()` 后才进入 `DESKTOP_STATE_CONNECTED`。
3. 当前客户端成功计数为 `ProxyChannel + MainChannel + DisplayChannel = 3`；Input、Playback、Record 不参与该计数。
4. MainChannel 在 `MAIN_INIT` 后发送 `ATTACH_CHANNELS`。
5. 客户端读取服务端通道列表，但当前实际固定创建 Display、Input、Playback、Record 四个通道。
6. DisplayChannel connected、STREAM_CREATE、MARK、解码器创建和真实首帧是不同里程碑。
7. 原生协议路径的 `MainInit.session_id` 当前固定为 0，与 Transport 内部字符串 Session ID 不是同一身份。
8. Input/Playback 存在通道级自动重连，不能推广为全 Session 自动重连。

这些是限定源码版本的静态结论，不是本 Rover 已执行原生 CTP 的证据。

### 6.2 上线 VDI/GTK：分开登记

已核实的 GTK 调用链为：

```text
Application::run()
→ BlockWorker::on_start()
→ cutt_start()
→ spice_gtk_new_session()
→ spice_gtk_connect_session()
→ spice_session_connect()
```

GTK 区分 Direct、链路合一和普通 Proxy 建链路径。以下里程碑必须独立：

- 单 Channel READY。
- Main READY。
- 全通道计数只设置 `is_connect_successful`。
- 主 Display 首次 MARK 且存在 primary surface 后触发 `session_connect_result_ui_cb(0)`。
- VDI SDK ready。
- Electron/legacy 首帧类通知。
- 客户端实际渲染。

当前 Electron 通知发生在首个有效 RenderFlow 到达提交入口时，不能称为已在客户端实际渲染。VDI 结论只描述当前 dirty 工作树，不冒充纯 HEAD 或其他部署行为。

### 6.3 首个有研究意义的问题

**问题：Rover 的“Input + Display 双通道 ready”是否能代表原生 CTP 或 VDI/GTK 的 Session 成功？**

当前答案是否定的。它是游戏模型自己的简化规则，可以作为对照策略，但不能被当成真实 SDK 判据。

未来实验至少比较：

| 策略 | 就绪条件 | 用途 |
|---|---|---|
| Rover 当前模型 | 既有 Input/Display 双通道及 tick 条件 | 保留当前业务，不作为生产事实 |
| 原生静态规则模型 | Proxy/Main/Display 三个连接里程碑，另记录 MainInit/AttachChannels | 复核“连接成功”和首帧分离 |
| 等待 Display 首帧的变体 | 在连接成功后继续等待 MARK/首帧类事件 | 证明 ready 与可见画面不同 |
| GTK 静态规则模型 | 按独立 GTK 里程碑建模，不与原生计数混用 | 研究不同实现的语义差异 |

策略只消费隔离初始状态和显式事件，不连接生产环境，不写正常 Rover。模型输出必须标记 `simulation_model` 或 `static_source_rule_model`，真实组件/系统字段保持未执行。

### 6.4 领域实体和因果事件

最小实体：

```text
SessionAttempt
Transport / ProxyChannel
MainChannel
DisplayChannel
InputChannel
ChannelAttachment
SessionReadiness
DisplayFirstFrameMilestone
```

最小事件按实际模型推进产生，保留稳定 ID、tick/顺序、父事件和证据类别：

```text
session_connect_requested
proxy_connected
main_connected
main_initialized
channel_attach_requested
display_connected
input_connected
session_readiness_changed
display_mark_observed
first_frame_milestone_observed
session_failed / channel_disconnected / channel_retry_scheduled
```

事件名是未来模型契约，不宣称它们已经是现有 CTP 生产事件。原生/GTK 各自拥有独立策略和来源绑定；缺失事件保持等待或未知，不用固定延时自动补齐。

### 6.5 预期实际复用点

G0.5c-B 应以代码和测试证明：

1. 同一 Worker snapshot 和正常 Rover 入口，无第二套游戏循环。
2. 同一保留事件历史、身份冲突拒绝和裁剪降级语义。
3. 同一 Source Navigator、协议检视器入口和研究记录入口。
4. 同一软件空间交互能力；领域 composer/布局与 W 分开。
5. 同一隔离实验初始状态绑定和结论边界；Session 策略替换 Input 策略。
6. K/W/P 和公开投影沿用同一账本原则。

本批尚未实现上述 Session 运行复用，只有 Atlas 对 snapshot、懒加载、源码导航、K/W/P 和公开门禁的实际复用。

## 7. 验收与未决事项

G0.5c-A 的自动验收应覆盖：

- 六类分母由唯一单元实时计算，重复 ID、缺失版本、未知关系和非法区域会失败。
- 公开 DTO 无内部源码身份、路径、哈希、P 账本或未经审定的全项目百分比。
- 从正常 Rover 世界真实点击进入 Atlas，区域选择、键盘导航、未知区和返回均有效。
- 打开地图前后 Worker tick 继续；没有 Atlas 调度/保存/生产执行接口。
- 公开静态模式无内部 API 请求；源码按钮只使用已有公开知识降级。
- 既有 Input/Rover 回归和公开安全门禁继续通过。

仍未完成：Session 可执行纵切片、真实 Linux/X11、生产 CTP 输入链、真人产品体验、研究记录演进、研究伙伴主动参与和历史公开风险处置。
