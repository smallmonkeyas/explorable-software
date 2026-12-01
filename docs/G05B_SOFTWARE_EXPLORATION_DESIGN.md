# G0.5b 软件内部探索设计：从一次 W 键进入实现与证据

## 1. 本文定位

本文是 **G0.5b 准备阶段设计**，不是大规模游戏空间重构许可，也不替代真人试玩。

保留的当前业务是“雾溪谷远程勘察”：玩家在自己的工作室使用云电脑，驾驶 Guest 中独立运行的虚拟探索车。Rover 的输入、应用变化、Display 队列和 Client 呈现均是 `simulation_model`。真实 CTP 源码与组件只提供独立、限定范围的工程证据，不得被描述为 Rover 已经调用的生产链。

本轮只建立探索语义、真实源码索引、知识版本约束和已复现边界问题的最小修复。是否进入正式游戏实现，仍等待产品负责人的真人试玩结论。

## 2. 基线与证据边界

### 2.1 工作区与只读参考仓库

| 范围 | 根目录 | 基线 |
|---|---|---|
| 游戏 | `D:/prj/explorable-software` | `e75e0b17586ae6c391df00d09941ffb17f308443` |
| 原生 CTP SDK | `D:/prj/item/ctp/ctp_client/ctp_sdk_core` | `9670afb2717647bd8252e0edaaab70ccf72ea8a8` |
| Guest Agent | `D:/prj/item/ctp/ctp_server/ctp_agent` | `81c0584b01d77056ebf128b9747f086dc55c99cd` |
| CTP 公共协议 | `D:/prj/item/ctp/ctp_common` | `15bad086dc3d73735c219876c8fa1037967846ac`；`message.h` 等存在既有暂存修改，另绑定工作区文件哈希 |
| VDI | `D:/prj/item/cutt/sdk_reform/cutt_vdi` | `7f37ae991ac544e4d29e81e1c9835e8152ad7f0d` |
| GTK | `D:/prj/item/cutt/cutt_gtk` | `27f812ef2a19621ee1af71f8edb9f2d7d06b4e70` |

五个只读参考 Git 根（SDK、Guest、ctp_common、VDI、GTK）全程只读；游戏工作区只修改本任务明确文件。新证据必须绑定真实 Git 根、commit、branch、dirty 状态、文件哈希、函数和行范围。各仓 dirty 状态只描述各自现场，不能相互代替；HEAD 不能单独复现 dirty 工作区。

### 2.2 三本账和五类证据

- **K / 工程知识**：真实源码、真实组件执行、真实运行轨迹及其限定范围。
- **W / 世界实现**：Rover 模型、Frame renderer、Worker 交付、Client 绘制与界面。
- **P / 个人认知**：只能由玩家本人评估；AI 不得因为 W 已实现或 K 已登记就提升 P。

界面必须区分：

| 证据类别 | 能证明什么 | 不能证明什么 |
|---|---|---|
| `simulation_model` | 当前游戏中实际执行的模型状态、事件和策略 | CTP 生产时序、真实进程调用、真实网络或工业控制能力 |
| `static_source_inspection` | 指定仓库版本中函数、数据结构和静态调用关系 | 这些函数已被 Rover 或本次业务运行调用 |
| `real_component` | 在隔离环境中直接执行的选定真实组件及其输入输出 | 完整 Session、Transport、Guest 业务或 Display 端到端运行 |
| `real_system_trace` | 已采集且带身份关联的真实系统轨迹 | 未采集节点、其他版本或其他部署的同类行为 |
| `unknown` | 尚未建立充分证据的边界 | 不得用名称相似、模型事件或固定状态灯补齐 |

模型实现、源码证据和真实组件实验可以互相提供研究线索，但不能相互冒认。

## 3. 四个空间必须分离

| 空间 | 玩家看到和操作的对象 | 状态来源 | 明确禁止 |
|---|---|---|---|
| 表世界 | 工作室、云电脑终端、已交付远程图像、探索成果 | 当前 Rover 业务与已交付 Frame | 用技术参数表单代替云电脑业务；Client 直接读取 Guest 实时状态绘图 |
| 里世界 | **当前这一次操作关联的** Client、Session、Input/Display、Guest 应用、Frame 与呈现端点 | 当前业务的实际模型事件与实体关系 | 把旧协议加工台换名；用固定流程图和状态灯冒充可探索运行实体 |
| 微观世界 | 选中实体的字段、按键手势、事件父链、队列项、Frame 身份、函数和源码片段 | 当前模型对象；另行绑定的静态源码或真实组件证据 | 把模型字段当 CTP 生产字段；把不同仓库版本拼成已验证生产链 |
| 独立实验室 | 真实 C++ 组件、隔离变体、受控输入、假设和反证 | 独立实验状态与证据目录 | 写入 Rover Session、Input、Display、发现或成果；将实验结果称为当前业务已运行 |

“里世界”是当前业务的运行观察空间；“独立实验室”是受控验证空间。二者可以传递研究问题，但不能共享业务副作用。

## 4. 一次 W 键的完整探索交互

### 4.1 表世界：先完成真实玩家目标

1. 玩家启动云电脑，等待 Guest 生成、Display 交付且 Client 实际可见的首帧。
2. 玩家按住 W，再松开。客户端分别生成 `operation_id` 和稳定的 `gesture_id`。
3. 客户端只提交 down/up 意图；Guest 消费后才改变探索车，Client 只绘制已交付位图。
4. 玩家可以自由驾驶和调查，不需要先打开技术面板。

### 4.2 从操作进入里世界

玩家展开“运行透视”，默认处于 `live`，跟随当前操作；点击任一历史操作进入 `pinned`，新操作不会抢走选择；“跟随实时”显式返回 live。

选择一个 W down 或 W up 后，玩家点击“观察本次操作的软件内部”。进入里世界时：

- 固定上下文为 `{operation_id, gesture_id, selected_event_id}`，而不是打开通用演示。
- 业务世界继续运行；切换视图只改变呈现和操作焦点。
- 为避免误驾驶，可以释放客户端物理输入意图，但不能暂停 Guest、Display 或其他业务。
- 玩家可以选中当前操作实际关联的实体，查看其身份、当前状态、输入和输出，并沿事件父链前进或后退。

里世界的最小实体集合：

```text
ClientInput
  → Session / MainChannel / InputChannel
  → InputMessage / InputQueue
  → GuestInputBoundary / RoverApplication
  → DisplayQueue / Frame
  → ClientDisplaySink / VisiblePresentation
```

这些是当前游戏模型中的可执行实体。实体卡片必须标注 `simulation_model`，不得显示成“真实 CTP 进程正在运行”。

### 4.3 从里世界进入微观世界

玩家选中一个具体对象而非整张固定流程图：

- 选中 `ClientInput`：查看 code、phase、operation_id、gesture_id、接受或拒绝原因。
- 选中 `InputMessage`：查看 message_id、队列位置、剩余模型 tick、accepted/enqueued 事件。
- 选中 `RoverApplication`：查看被消费的 down/up、held_controls、control_operations、revision。
- 选中 `Frame`：查看 frame_id、sequence、revision、生成原因、元数据、生产/交付事件。
- 选中 `ClientDisplaySink`：分别查看 delivered、drawn、DOM/layout/viewport 可见确认，不能混为同一状态。
- 选中任一事件：展开 `causal_event_ids` 多父关系；历史被裁剪时显式显示 `history_truncated`，不得伪装完整。

### 4.4 从模型对象进入源码

源码入口分为两个并列页签：

1. **当前模型实现**
   - `game/rover_model.js`
   - `game/rover_frame_renderer.js`
   - `game/world_worker.js`
   - `game/main.js`
   - `game/rover_ui.js`

   每个知识条目通过模型绑定 ID 关联文件 SHA-256 和必要符号。文件漂移时返回 `stale_model`，公开构建拒绝继续，而不是继续展示旧业务说明。

2. **真实 CTP 参照**
   - 按原生 SDK、Guest Agent、VDI、GTK 分仓库呈现。
   - 每条记录绑定 commit、文件、函数、行号、上游、下游、数据结构和证据类型。
   - 明示“静态参照，不是 Rover 已调用”；不同基线之间不自动连边。
   - 本地授权环境可读取白名单片段和尝试 IDE 链接；公开静态版只保留脱敏解释、证据边界和未知项。

### 4.5 从未知进入独立实验室

当真实源码只能证明静态结构，或需要验证消息字节、ABI、线程和真实对端行为时，玩家可以把问题送入独立实验室：

```text
研究问题
  → 选择明确组件和版本
  → 定义受控 W down/up 输入
  → 运行或记录不能运行的原因
  → 保存字节、结构、日志、哈希和限制
  → 回到微观世界比较“模型 / 真实组件 / 未知”
```

实验不修改正常业务。既有服务端 `CCtpMsgOutBuffer` 分片实验不能因为没有更合适的组件就冒充 W 输入构造。若找不到适用的客户端输入组件，交付阴性结论和后续验证条件。

本轮已选择与 W 直接匹配的**客户端** `CCtpMsgOutBuffer.cpp` 和公共 `CtpMsgcKeyDown/Up`，在 `experiments/g05b_input/` 隔离执行，38/38 检查通过：本机小端环境下 down/up payload 分别为 `11 00 00 00`、`91 00 00 00`，应用消息均为 23 bytes。`serial=1/2` 与 `id=7` 只是实验进程/夹具值。未执行 InputModule、Channel、socket、CAG、Guest 或生产 Display，不能写成真实端到端通过。

完整仓库身份、源码 SHA-256、函数行号、上下游及未知项见 `docs/G05B_CTP_W_INPUT_CHAIN.md`。原生 CTP 与 VDI/GTK 分链记录，不因 W 枚举值或消息号相似而自动连边。

## 5. 不做固定流程图式“假探索”

正式实现若获真人门禁许可，应满足：

- 入口来自玩家刚完成的一次实际操作，而不是固定“开始演示”按钮。
- 可选择不同 operation、event、entity 和源码证据；选择会改变可见内容。
- 能比较 W down 与 W up、已交付与已呈现、当前模型与真实源码。
- 未知项可成为研究问题；不是把所有节点预涂成绿色。
- 业务持续运行，观察不冻结世界。
- 裁剪、背压、拒绝、恢复和不可见都是真实状态，不为了流程整齐而隐藏。
- 独立实验室与里世界有不同标题、状态和副作用边界。

准备阶段不实现大型可穿行技术空间，不扩大 Rover 地图，也不增加大量 NPC、任务或游戏道具。

## 6. 知识版本同步

### 6.1 历史与当前条目

G0.4 的旋转、补光、`game/business_model.js` 条目是历史业务证据，继续保留并标记 `experience=g04`、`status=historical`。不得把它们静默改名后冒充 Rover。

Rover 建立独立的当前条目，覆盖 Session、W 输入、Input 队列、Guest 消费、Frame/Display、可见呈现和发现成果。模型事件中的 `knowledge_id` 与“相关源码与证据”按钮使用这些当前 ID。

### 6.2 最小模型绑定

当前业务绑定至少验证：

| 文件 | 必要符号或职责 |
|---|---|
| `game/rover_model.js` | connectRover、submitRoverInput、advanceRover、presentRoverFrame、restoreRoverState |
| `game/rover_frame_renderer.js` | createRoverFrameRenderer、OffscreenCanvas、transferToImageBitmap |
| `game/world_worker.js` | advanceRover 调度、rover_frame 的 ImageBitmap transfer、rover_presented |
| `game/main.js` | 只把已交付 Frame 交给 Client、可见呈现确认、样本架使用 presented_findings |
| `game/rover_ui.js` | gesture 确认、live/pinned 追踪、delivered/drawn/visible 分离 |

绑定校验失败是显式 stale 状态，不是警告后继续使用。公开知识只包含安全的项目相对实现说明、哈希和脱敏边界，不包含内部参考仓库路径或源码原文。

## 7. 本轮工程风险门禁

必须先复现再修复，并保留前后证据：

1. 输入队列满、暂停积压和快速 down/up 时的合法 KeyUp。
2. Worker 接受前客户端清理 gesture，以及释放未确认后的恢复。
3. operations/events 容量、活动长操作、现存根的多父因果闭包和恢复。
4. live、pinned、历史研究与首目标完成后的选择语义。
5. delivered、Canvas drawn、实际可见 presented 和成果入架。
6. Guest 图像生产、Worker 投递、主线程接收、drawImage 和终端纹理更新分别计量。

已闭合的新增边界：`G05B-MODEL-RISK-009` 先复现 operations 恰好 96、KeyUp 被拒绝后空转无法释放容量的问题，再于 `advanceRover()` 末尾增加 `recoverOperationAdmissionSlot()`，每次世界推进结束时仅尝试逐出一条最旧、终态且不受保护的操作。同一九项测试由 8/9 变为 9/9，证据分别为 `reports/g0.5b/model_risks_capacity_before.json` 与 `model_risks_after.json`；恢复由生产 tick 自主完成，而非测试夹具直接减到 95。

真实模块 Worker 进一步实测 `operation_capacity_full` 分类、自主恢复到 95、新 `operation_id` + 原 `gesture_id` 重试及 Guest 最终释放 W：`worker_capacity_after.json` 为 3/3，完整 `browser_risks_after.json` 为 32/32，且无 scenario/console errors。UI 契约中主动裁剪到 95 的用例只验证恢复后的重试，不冒充模型自主恢复证据。若全部 96 条操作均受保护或不可逐出，仍应保持背压，不能破坏活动状态制造“恢复成功”。

真实耗时只描述实际测量环境。平均 WebGL 帧间隔不能代替真实 GPU 合成、低端设备、多浏览器或长时间性能证明，也不能由自动化推断“好玩”。

## 8. 已确认的真实实现边界

以下均是 `static_source_inspection`，不是 Rover 已调用，也不是生产动态 E2E：

- 原生 Guest Channel 在 `USE_QT_SIGNAL_NOT_MODULEBUS`、`PERIPHERAL_USE_QT_SIGNAL` 与默认 ModuleBus 路径间按编译期条件分派；生产 ModuleBus 的等待/重试/背压不能替换成 Rover 64/96 规则。
- 普通 W 经 Set 1 `0x11/0x91` 映射为 X11 keycode 25；25 不属于 `HOLD_KEYS`，当前 `CX11InputSource::KeyDown` 会立即 press+release+flush，原始 KeyUp 随后再次 release+flush。没有“300ms 后自动释放”的已证实行为，真实 X Server 和焦点应用效果仍待运行验证。
- VDI WebSocket JSON 在 `forwardInputPayload` 中转为临时 `QByteArray`，其 `constData()` 同步进入 `control_sdk`；VDI 自身 free 已注释，但被调用的 GTK `gtk_control_sdk` 末尾仍 `free((char*)jsonParam)`。这只能登记为跨层指针所有权静态风险，未运行复现，不能宣称真实部署已经崩溃。
- GTK W 经 InputsChannel 构造 `SPICE_MSGC_INPUTS_KEY_DOWN/UP`。当前版本 `spice_msg_out_send()` 将消息送入 `xmit_queue`；后续 `spice_channel_iterate_write()` 出队，`spice_channel_write()` 按 `_send_by_proxy` 选择 Direct `spice_channel_flush_wire()` 或 Proxy `proxy_add_data()`。调用 send 不等于服务器收到，更不等于 Guest OS 注入或画面改变。
- SDK `CDisplayModule::OnCtpChannelCallbackEX` 与 Guest `CDisplayModule::SendSplitDisplayPacket` 只是 Display 静态边界；没有同一次 W 到真实 Frame/scanout/Client 可见呈现的身份关联。

## 9. 保留回归与后续门禁

任何修复都必须保留：

- Rover 禁止本地回显、连续驾驶、两个非强制目标和成果用途。
- Guest 独立图像、Frame 身份、有界 Display 和 ImageBitmap transfer。
- 视图切换和源码观察不暂停业务。
- 保存恢复、恢复后新 Frame 和新输入。
- G0.4 显式历史入口及其历史证据。
- 独立实验隔离、64 位序列字符串、请求恢复和公开白名单。
- 公开静态脱敏知识与零内部 API 轮询。

G0.5a 保留验收已在当前普通构建与新知识 API 环境 `http://127.0.0.1:8877` 复跑，`reports/g0.5/world_acceptance.json` 记录 33/33、`result=passed`、`execution_class=simulation_model`。该报告同时明确 Rover Frame 为 640×360 RGBA8 `ImageBitmap`，`production_ctp_video=false`、`h264=false`。

G0.5a 仍是“技术纵切片有条件通过”；33/33 自动化保留验收不等于真人产品体验通过。G0.2/G0.3 的真人否决不被新自动化结果覆盖。G0.5b 正式游戏实现范围只能在真人试玩反馈后确定。本轮不自动 commit、tag 或 publish。

### 9.1 旁路审核与主 Agent 裁决

原始输出保存在 `reports/g0.5b/zhanlu_final_review.md` 与 `reports/g0.5b/opencode_final_review.md`。旁路结论只作建议，关键事实由主 Agent 回核：

- 源码深审完整覆盖两条独立实现链；其 M1 所述“三步传递”实际已由 V02→V03→V04 分行记录，不采纳“遗漏中间层”的定性，但已让 V04 单独写明完整传递链。M2 仅吸收为“4 bytes 是当前 ABI 实测，不是跨平台固定线格式常量”；M3 无需修改。其未覆盖的 S3/S4/S6 行段已由主 Agent 直接补核，Display 文件在指纹表中的边界用途也已澄清。
- 不采纳深审报告末尾“可直接上线”及“所有行号均已核实”的超范围总括：报告自身列有未核查项，且静态审核不能授权上线、证明动态 E2E 或替代真人验收。
- 工程快审首次超时且只有阅读记录，未作为结论；缩小范围后重跑完成，四项均未发现当前阻断问题。其容量 policy 观察已直接回核：64/96 仍由模型的 `ROVER_LIMITS` 决定，UI/Worker 的 `model_policy` 回退当前不改变行为。本轮不为此改动已验证源码；未来若开放这两个容量配置，必须同步模型准入、Worker 分类、UI 重试与回归证据。
- 主 Agent 最终复跑 Python 37/37、Rover 模型 15/15、真实局部组件 38/38；六个 Rover 当前知识条目的模型文件哈希和必要符号全部匹配，外部链路表的 26 个文件 SHA-256 全部匹配。以上仍是准备阶段技术结论，真人试玩与后续正式实现门禁不变。
