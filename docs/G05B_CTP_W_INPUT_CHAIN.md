# G0.5b 真实 CTP W 输入链核查

> 状态：准备阶段源码审计与局部组件实验，不是生产端到端验收。
>
> 核心约束：原生 CTP SDK/Guest 与 VDI/GTK 是两条独立实现链。本文分别记录，不用相同键值、消息号或相似 Proxy 字段把二者拼成未经验证的生产调用关系。

## 1. 结论与证据语义

本轮取得三类结果：

1. `static_source_inspection`：直接读取指定工作区中的函数、字段、条件分支和上下游；只证明该工作区的静态实现。
2. `real_component`：在隔离实验中直接执行客户端 `CCtpMsgOutBuffer` 与公共 KeyDown/Up 结构，38/38 检查通过；不覆盖 Channel、socket、CAG、Guest 或 Display。
3. `unknown`：没有采集带同一操作身份的在线系统轨迹，因此任何“真实 W 已注入 Guest OS 并导致某帧可见变化”的端到端结论都不成立。

Rover 的 `operation_id`、`gesture_id`、64/96 容量、模型 tick、RGBA8 `ImageBitmap` 和可见呈现属于 `simulation_model`，不是下述生产源码的实测行为。

## 2. 仓库身份与路径别名

以下均为本次直接核查的实际工作区。外部参考仓库全程只读；dirty 是既有现场，不是本轮修改。

| 别名 | 真实 Git 根 | HEAD | branch | 工作区状态 |
|---|---|---|---|---|
| `SDK` | `D:/prj/item/ctp/ctp_client/ctp_sdk_core` | `9670afb2717647bd8252e0edaaab70ccf72ea8a8` | `develop` | clean |
| `COMMON` | `D:/prj/item/ctp/ctp_common` | `15bad086dc3d73735c219876c8fa1037967846ac` | `develop` | dirty；`enums.h`、`message.h` 有既有暂存修改 |
| `GUEST` | `D:/prj/item/ctp/ctp_server/ctp_agent` | `81c0584b01d77056ebf128b9747f086dc55c99cd` | `develop` | dirty；`src/services/redirect_service/cutt_redirect_service` 有既有修改 |
| `VDI` | `D:/prj/item/cutt/sdk_reform/cutt_vdi` | `7f37ae991ac544e4d29e81e1c9835e8152ad7f0d` | `dev_cutt_3.6.0` | dirty；两个既有 tracked 修改及多项 untracked；本文两个目标文件未列入修改 |
| `GTK` | `D:/prj/item/cutt/cutt_gtk` | `27f812ef2a19621ee1af71f8edb9f2d7d06b4e70` | `dev_cutt_3.6.0` | clean |

HEAD 不能单独复现 dirty 工作区；下文文件 SHA-256 是实际实验和行号证据的必要组成部分。治理查询绑定 `CTP=D:/prj/item/ctp`、`GOV=D:/prj/item/ontology/ctp-engineering`；Guest `CInputModule.cpp` 的 `rules for-path` 返回 38 条适用规则。该命令退出 0 只表示查询成功，不表示零违规、编译通过或动态链通过。

## 3. 文件指纹

节点表用文件 ID 引用本表，避免用仓库 HEAD 代替实际输入文件身份。

| ID | 相对对应 Git 根的文件 | SHA-256 |
|---|---|---|
| S1 | `SDK/src/modules/input_module/InputModule.cpp` | `a0455a870f7cc10ab095ce888ee825b9030053afc1a3edad92769f2e9dcdbd79` |
| S2 | `SDK/src/modules/input_module/InputModule.h` | `26229f6ff0a4fd6bf56c68104bfee47c9e33ecb0d87a6e60675693ff70755e92` |
| S3 | `SDK/src/framework/CCtpSession.cpp` | `3689606824aedc629e7153f20f9c80690fe0f1fcb0fe7e1be0242ed9de2268ec` |
| S4 | `SDK/src/framework/CCtpChannel.cpp` | `3c5d058f9dedd01b301dda6e48e69c218d8f7d54f867ef41e00b7b983f57427b` |
| S5 | `SDK/src/framework/CCtpMsgOutBuffer.cpp` | `5563d6d587dbd65738f3c9138dff2e1705870691fbb41adfd64ea99b3ffeb246` |
| S6 | `SDK/src/modules/display_module/DisplayModule.cpp` | `bb3e1705a5acd0759eacc821002c3eb1fbbe73d679351ee6f1c9b81fadb302df` |
| C1 | `COMMON/protocol/ctp/message.h` | `30bf47fda20361a749c427c64a92b50d685b32b92f2476b1387ab8798317f588` |
| C2 | `COMMON/protocol/ctp/protocol.h` | `01194965c388cfec95d50df744bff60ccc0e024fc769463b1accc65a6d94fec5` |
| G1 | `GUEST/src/services/main_service/framework/CCtpNetworkListener.cpp` | `c92dd4089c511c34d36de7d32f36a8c8b88a48b74d02d24ac06b33aa4239cfc8` |
| G2 | `GUEST/src/services/main_service/framework/CCtpTCPTransport.cpp` | `761176febd97541b680d4ec7b4ef8b5831bb17467d2394a16b946094a4908eb1` |
| G3 | `GUEST/src/services/main_service/framework/CCtpTransport.cpp` | `f02c051f863ffca430430a215cd4c0cdc8ccce8445590429b95a60a1a350acb2` |
| G4 | `GUEST/src/services/main_service/framework/CCtpInputChannel.cpp` | `c61d7ab91fd86aa64bb30d11b537531ff059c9e8b5a469690bb5096ebee794c2` |
| G5 | `GUEST/src/services/main_service/framework/CCtpChannel.cpp` | `b0ad31c3c17a2d6c4b9bcad800b8a04be818ca3c541348c338e70f0fad7f3cfd` |
| G6 | `GUEST/src/middleware/module_bus/src/ModuleBus.cpp` | `cf71eddda2eebcf3821135ade454d509ac3a6778284e7e763bb2999490e65425` |
| G7 | `GUEST/src/services/main_service/modules/input_module/CInputModule.cpp` | `3dcefc5ca8507cf20e71874f9790db4f87c824bd5309d98df8a68ff92a81d36c` |
| G8 | `GUEST/src/services/main_service/modules/input_module/InputHandler.cpp` | `12bc3d1f2167cf74541c869925e95e7ea74122d1a0b6e3db2934bc6c9a6ae51c` |
| G9 | `GUEST/src/services/user_session/modules/main_service_module/processors/processor_input/InputProcessor.cpp` | `4a0c223dc3f2c74d5ff383c3c4ccbea89000d22d641da5acfa8922102fdbd591` |
| G10 | `GUEST/src/system_abstraction/input/platforms/linux/CX11InputSource.cpp` | `cefee0bf330305c05a9122fde3f7cc90fb7436045315e8e886c5c5c250ab2be2` |
| G11 | `GUEST/src/services/main_service/modules/display_module/CDisplayModule.cpp` | `19a65b3687665c3604a39cff9deb7dd942e8ae06ab89b74c6308349ba7fc1a8a` |
| V1 | `VDI/terminalLogin/source/spice-client-VDI/sdk/input_websocket_server.cpp` | `c7f36def6ae8137225e30f8644a4c3f5b72e78738c4a9338d38db1e0edc7ddcc` |
| V2 | `VDI/terminalLogin/source/spice-client-VDI/cutt_sdk_interface.cpp` | `6cb34ab835ac90040552651f52634eea2144d704f26fe47a3cb15e0e4b7e219f` |
| K1 | `GTK/spice-client/source/spice-gtk-0.22/gtk/cutt_sdk_interface.c` | `cdca3301c93b6984ab718c5066cb236907481c509110f131f9fea65d73805a97` |
| K2 | `GTK/spice-client/source/spice-gtk-0.22/gtk/channel-inputs.c` | `02521ccbed94eefa9b613ffc25cbe82f7d13bf4b30f49d785cb8ebb2d5482e02` |
| K3 | `GTK/spice-client/source/spice-gtk-0.22/gtk/spice-gtk.c` | `e65ebb02a0d1710c79fddc045b574243ae96298508a84c4955ba8417848cab68` |
| K4 | `GTK/spice-client/source/spice-gtk-0.22/gtk/red-key.h` | `e21da4554c46a3640a6407ee4c73cf855092113ba8c2e8405d544750d45654ec` |
| K5 | `GTK/spice-client/source/spice-gtk-0.22/gtk/spice-channel.c` | `52f1eb668cd6c2b8e20e7e09cb624b3b1cd128b6a5f43cb863c716164335b6a1` |

G1 仅作监听框架补充证据；本文没有据此声称某次真实连接经过特定 accept 回调。S6/G11 仅用于第 7 节的 Display 已知边界，不属于 W 主链路节点。

## 4. W 的键码层与真实局部实验

### 4.1 不得混用键码层

| 层 | 当前证据 | W 的静态值 | 边界 |
|---|---|---|---|
| 原生 CTP 枚举 | S2 `InputModule.h:18-148`，`CTPKBD_W` 在 `:37` | 连续枚举推导为 `17` | 不是 Windows VK、Linux/evdev 或 X11 keycode |
| HarmonyOS 映射 | S2 `InputModule.h:157-198`，`HMKBD_W` 在 `:195` | `2039` | 输入侧枚举，不是线上 scan code |
| 原生 CTP Set 1 | S1 `init_scan_code:638-643`；W 初始化 `:667-688`；查询 `:799-818` | make `0x11`；break `0x91` | 由当前普通键表静态推导 |
| GTK RedKey | K4 `red-key.h:25-154`，`REDKEY_W` 在 `:43` | 连续枚举推导为 `17` | 数值相同不证明与原生 CTP 协议兼容 |
| GTK Set 1 | K2 `init_scan_code:67-72`；W 初始化 `:93-190`，W 在 `:118` | make `0x11`；break `0x91` | 由 GTK 自己的表生成 |
| Guest X11 | G10 `SET1_TO_X11_MAP:20-143`，`{0x11, 25}` 在 `:43`；映射函数 `:644-693` | X11 keycode `25` | 不是 Linux/evdev 键码证明 |

Windows VK `87`、Linux/evdev `25`、X11 keycode `25` 和上述枚举属于不同命名空间。没有实际映射代码和运行轨迹时不得相互替换。

### 4.2 已执行的局部真实组件

证据目录：`experiments/g05b_input/`；结果：`RESULT.md`；可执行文件：`build-ninja/g05b_input.exe`。本轮直接运行退出码为 0，`38/38 checks`，`failures=0 status=PASS`。

实际执行：S5 的真实 `CCtpMsgOutBuffer.cpp`、C1 的 `CtpMsgcKeyDown/Up`、C2 的 packed 协议头。`log_stub.cpp` 只替换日志函数，协议结构和缓冲区实现不改写。

| 实测项 | 结果 |
|---|---|
| `CtpMsgcKeyDown` / `CtpMsgcKeyUp` | 各 4 bytes |
| `CtpDataHeader` / `ProxyProtolHeader` | 19 / 4 bytes |
| down | type `101`，payload `11 00 00 00`，application message 23 bytes |
| up | type `102`，payload `91 00 00 00`，application message 23 bytes |
| serial | 本实验进程内 down=`1`、up=`2` |
| Proxy `id` | 测试值 `7`，不是真实连接分配 |

环境为本机 Windows/x64、MSVC、小端。未执行 InputModule、Channel、socket、CAG、Guest、生产 Display，也未做拆包、非法大小、断线或并发实验。

## 5. 原生 CTP SDK → Guest 静态业务链

本节所有节点均为 `static_source_inspection`；箭头表示当前源码中的候选调用/数据流，不表示已经采集到同一次 W 的动态轨迹。

| 节点 | 文件、函数与行范围 | 上游 → 下游 | 已证明内容与边界 |
|---|---|---|---|
| N01 Session / Proxy / Main | S3 `CCtpSession::Connect:443-468`；`HandleProxyChannelConnected:470-488`；`HandleChannelConnected:490-544`；`HandleMainChannelProvideChannelList:612-632` | 外部 Connect → Proxy → Main → 通道列表创建 Input/Display 等 | Main/Display 参与局部 connected 计数；Input 分支只记录连接日志。不是 Rover 的 Input/Display 双就绪算法 |
| N02 客户端输入映射与 W down/up | S1 `InputModule::HandleKeyboardEvent:212-265`；S2 枚举；S1 键表 `:638-643,667-688,799-818` | 平台键码/RedKey → make/break → `CtpMsgcKeyDown/Up` | 仅在 `m_is_input_channel_connected` 时发送；函数返回 true 不等于对端已收到 |
| N03 公共消息与协议头 | C1 `message.h:50-58`；C2 `protocol.h:137-149` | N02 栈上结构 → 序列化输入 | KeyDown/Up 均只含 `uint32_t code`；`CtpDataHeader` packed，`ProxyProtolHeader` 当前定义未标 packed；4 bytes 仅是当前 Windows/x64/MSVC 实测 ABI，不是跨平台固定线格式常量，其他编译器/平台未验证 |
| N04 客户端发送缓冲 | S5 `CreateCtpMsgOutBuffer:9-35`；`AddProxyHeader:132-152`；`GetNextSerial:174-178` | N02/N03 → CTP header/body → Proxy header | serial 为进程内原子递增；缓冲区创建不等于网络交付 |
| N05 SDK Channel / TcpSocket | S4 `SendRawDataToServerByProxy:411-441`；`SendMsgToServerByProxy:443-458` | N04 → 加 Proxy header → `TcpSocket::Send` | Channel 非连接态会拒绝；发送失败会更新通道状态。CAG 实际转发和在线 ACK 未验证 |
| N06 Guest TCP 任意块接收 | G2 `CCtpTCPTransport::ReceiveData:67-116` | socket `recv()` → `CCtpTransport::HandlePacket` | 每次最多读取 8192 字节；一次 `recv()` 不是一条业务消息 |
| N07 Proxy/CTP 重组 | G3 `CCtpTransport::HandlePacket:57-185`；`ProcessDataHeader`/`ProcessMessageBody` 由该函数调用 | 接收缓冲 → WAITING_HEADER → WAITING_BODY → MESSAGE_COMPLETE → `sigPacket` | `sigPacket` 在 `:174`；一条 Proxy 帧仍需经过 CTP 头、body 和 `CCtpMsgInBuffer` 处理。发送侧条件分支见 `:187-245`，头处理见 `:310-378` |
| N08 Guest InputChannel | G4 `CCtpInputChannel::HandlePacket:33-63` | N07 → 建连状态机 → 已连接业务包 | 仅 `STEP_CONNECTED` 在 `:48-49` 进入 `CCtpChannel::HandlePacket`；其他状态处理 link/ticket |
| N09 Channel 编译期分派 | G5 `CCtpChannel::HandlePacket:67-101` | N08 → Qt signal 或 ModuleBus | `USE_QT_SIGNAL_NOT_MODULEBUS` 全走 Qt；否则 `PERIPHERAL_USE_QT_SIGNAL` 只让 `CTP_CHANNEL_FORWARD_COMMON` 走 Qt，其余走 ModuleBus；默认也走 ModuleBus。不得省略宏条件声称只有一条路径 |
| N10 ModuleBus | G6 队列满等待/重试 `:129-173`；Task 入队 `:219-280`；公共 `Publish:404-408` | N09 → `Framework_ChannelPacket` → 订阅者 | 当前实现含等待、重试和背压；Rover 64/96 有界准入不是生产 ModuleBus 行为 |
| N11 MainService 输入过滤与到达入队 | G7 `OnMBusChannelPacket:212-231`；`OnSessionChannelCreated:543-579`；`OnInputChannelPacket:581-593`；`EnqueueInputMessage:1263-1278` | ModuleBus/Qt 信号 → Inputs 类型过滤 → `m_inputMessageQueue` | 非 Inputs 包被过滤；入队后 `wakeOne`，不代表已消费。Qt 路径的信号连接由 `:543-579` 补充证明 |
| N12 Guest 工作线程与消息分派 | G7 `InputThreadFunction:1211-1260`；`HandleInputPacket:308-363` | 队列等待/出队 → 锁外处理 → KeyDown/Up handler | 空队列条件等待，出队后在锁外处理；按 `CTP_MSGC_INPUTS_KEY_DOWN/UP` 分派 |
| N13 ServiceBus 跨进程发送 | G8 `HandleKeyDownEvent:250-297`；`HandleKeyUpEvent:299-344` | N12 → 读取 `code` → press JSON → `ServiceBus::SendTo("ctp-usr-svc", kInputEvents, ...)` | ServiceBus 未 ready 或发送失败会返回失败；不能由 MainService 入队推断 user_session 已收到 |
| N14 user_session 过滤和映射 | G9 `CInputProcessor::Create:103-204`；`HandleKeyDownSimulation:206-241`；`HandleKeyUpSimulation:243-276` | ServiceBus → topic/event/sourceService 过滤 → `MapScanCodeToKeyCode` → InputSource | 非 Debug 只接受 `MainService`；Debug 另接受 `testservice`。payload 解析、来源过滤或映射失败均会中断 |
| N15 Linux/X11 输入注入 | G10 `SET1_TO_X11_MAP:20-143`；`IsHoldKey:195-250`；`MapScanCodeToKeyCode:644-693`；`KeyDown:695-768`；`KeyUp:770-814` | N14 → X11 keycode → XTEST → X Server | 普通 W 的 X11 keycode 25 不在 HOLD_KEYS；KeyDown 内立即 press+release+flush，原始 KeyUp 随后再 release+flush。不是“300ms 后自动释放”；真实 X Server/桌面效果未运行验证 |

由此得到的静态主路径是：

```text
InputModule::HandleKeyboardEvent
  → CCtpMsgOutBuffer + CtpMsgcKeyDown/Up
  → CCtpChannel::SendMsgToServerByProxy / TcpSocket
  → [CAG 与真实网络：unknown]
  → CCtpTCPTransport::ReceiveData
  → CCtpTransport::HandlePacket
  → CCtpInputChannel / CCtpChannel
  → [编译期 Qt signal 或 ModuleBus]
  → CInputModule 队列与工作线程
  → InputHandler / ServiceBus
  → user_session CInputProcessor
  → CX11InputSource
  → [真实 X Server 与业务效果：unknown]
```

## 6. VDI/GTK WebSocket → SPICE 静态实现链

本节同样全部为 `static_source_inspection`。它不是第 5 节原生 CTP 链的补充段落，也没有证明实际部署加载的动态库身份。

| 节点 | 文件、函数与行范围 | 上游 → 下游 | 已证明内容与边界 |
|---|---|---|---|
| V01 本地 WebSocket JSON 入口 | V1 `handleNewConnection:982-1034`；`handleTextMessage:1249-1296` | localhost WebSocket text → JSON object → `forwardInputPayload` | 连接校验包含 path/token/machineId/sessionId/displayId；只接受 `type="input"` 后继续。在线 Electron/DOM 的 W 生产者及其实际映射仍未核查 |
| V02 VDI 输入规范化与同步转发 | V1 `forwardInputPayload:1433-1830`，关键段 `:1445-1501`；诊断字段 `:1511-1563` | JSON payload → displayId/键盘状态处理 → compact JSON → `control_sdk` | `key` 没被该函数重写；注释 `:431-433` 指明它应是 GTK 期望的 RedKey/scan code。`:1500-1501` 将临时 `QByteArray payloadData` 的 `constData()` 同步传入 |
| V03 VDI `control_sdk` 分派 | V2 `control_sdk` 的 `CUTT_SDK_CTRL_INPUT:621-626`；尾部 `:634-637` | V02 → `gtk_control_sdk(CTRL_INPUT, jsonParam)` | VDI 自己的 `free((char*)jsonParam)` 已注释；但实际被调用的 GTK 层仍释放，见 V04 |
| V04 GTK 输入解析与跨层释放 | K1 `ctrl_input_sdk:161-193`；`gtk_control_sdk` 的 `CTRL_INPUT:684-688`；尾部 `:722-725` | V03 → `inputType==1`、`type 0/1` → `spice_gtk_key_down/up` | `type=0` down、`type=1` up；完整传递为 V02 `QByteArray::constData()` → V03 `control_sdk`（free 已注释）→ GTK `gtk_control_sdk`（末尾 `free((char*)jsonParam)`）。这构成跨层指针所有权静态风险；未运行复现，不能宣称部署已崩溃 |
| V05 GTK RedKey → make/break | K3 `spice_gtk_key_down:697-724`；`spice_gtk_key_up:726-753`；K4 `REDKEY_W:43`；K2 键表 `:67-72,93-190` | V04 → 当前 session 查找 `SPICE_CHANNEL_INPUTS` → make/break → InputsChannel | 当前版本在两个函数中直接 `spice_session_lookup_channel`；检查 channel error/ready 和 RedKey 范围。旧摘要中的独立 `spice_get_inputs_channel` 行段不作为本版证据 |
| V06 SPICE InputsChannel / SpiceMsgOut | K2 `spice_inputs_key_press:776-799`；`spice_inputs_key_release:801-817` | V05 → `SPICE_MSGC_INPUTS_KEY_DOWN/UP` → marshaller → `spice_msg_out_send` | 两处均检查 ready 和 read-only；marshall 完成只表示待发送消息已构造 |
| V07 公共发送进入 `xmit_queue` | K5 `spice_msg_out_send:909-943`；对照 `spice_msg_out_send_internal:945-952` | V06 → 加锁入 `c->xmit_queue` → idle wakeup | 普通 W 使用公共 send；队列 blocked 时会告警并丢弃。公共 send 本身不直接写 socket；internal 是直接 `write_msg` 的另一入口 |
| V08 Direct/Proxy 实际写出分层 | K5 `spice_channel_iterate_write:2715-2733`；`spice_channel_write_msg:1134-1165`；`spice_channel_write:1105-1117`；`spice_channel_flush_wire:995-1103` | idle wakeup/coroutine → 出队 → linearize → Direct 或 Proxy | `spice_channel_write` 按 `_send_by_proxy` 选择 `spice_channel_flush_wire` 或 `proxy_add_data`；Direct 最终走 `SSL_write` 或 `g_socket_send`。不是 `spice_msg_out_send` 内直接选择 `spice_channel_proxy_write` |
| V09 Channel 创建/连接上下文 | K5 `spice_channel_new:2592-2666`；`spice_channel_coroutine:3010` 起；K3 `channel_new:1705-1800`，Inputs 分支 `:1760-1764` | session channel-new → InputsChannel connect → coroutine 迭代读写 | 仅证明创建与调度结构；不证明某次 W 的服务器接收、Guest OS 注入或显示响应 |

当前可复核的局部静态路径为：

```text
WebSocket JSON input
  → InputWebSocketServer::forwardInputPayload
  → VDI control_sdk(CUTT_SDK_CTRL_INPUT)
  → GTK gtk_control_sdk(CTRL_INPUT)
  → ctrl_input_sdk
  → spice_gtk_key_down/up
  → spice_inputs_get_key_make/break_code
  → spice_inputs_key_press/release
  → SpiceMsgOut / spice_msg_out_send
  → xmit_queue / idle wakeup
  → spice_channel_iterate_write / spice_channel_write_msg
  → spice_channel_write
       ├─ _send_by_proxy=false → spice_channel_flush_wire → SSL_write/g_socket_send
       └─ _send_by_proxy=true  → proxy_add_data
  → [SPICE server、Guest OS、显示因果：unknown]
```

## 7. Display 只作为已知边界，不补造 W 的图像因果

- SDK S6 `CDisplayModule::OnCtpChannelCallbackEX:305-382` 可证明客户端 Display 回调的静态处理位置。
- Guest G11 `CDisplayModule::SendSplitDisplayPacket:346-374` 可证明服务端分片发送函数的静态位置。
- 两者不能证明某一次 W 引发了某一帧，更不能证明该帧已被真实用户看见。
- Rover 的 640×360 RGBA8、`OffscreenCanvas`、`ImageBitmap` 是 `simulation_model` 图像；不是 CTP H.264、生产编码器或真实 scanout。
- `delivered`、Canvas `drawn`、DOM/layout/viewport `presented` 必须分离；隐藏技术视图可以继续生产和绘制，但不能确认可见呈现。

## 8. 未证明项与后续最小验证

| 未知项 | 需要的最小真实证据 |
|---|---|
| 原生 CTP 在线 W E2E | 同一连接身份下的 SDK 输入、TcpSocket/CAG、Guest Transport/Channel、队列线程、ServiceBus、user_session、X Server 轨迹 |
| X11 普通 W 的实际业务效果 | 目标 Linux 桌面中的 X server 事件与焦点应用观察，区分 down 内自动 release 和原始 up |
| VDI 在线 Electron/DOM W 生产者 | 实际前端事件字段、DOM code/keyText/virtualKey 到 RedKey 的映射及版本身份 |
| 实际部署动态库身份 | 进程/模块加载清单、构建哈希与本文 VDI/GTK 工作区的对应关系 |
| VDI/GTK 指针所有权风险 | 先明确接口所有权契约，再用受控可复现用例和内存检查器验证；不得直接在生产上触发 |
| SPICE server 与 Guest OS 消费 | 与同一 W 对应的 server 收包、Guest 输入注入及应用结果轨迹 |
| W → Frame → 可见呈现 | input/frame/scanout/client decode/draw/present 的共同关联 ID 或可信时间关联；任一缺失段保持 unknown |
| 两条链之间是否存在直接生产调用 | 真实构建依赖、部署模块与运行调用证据；相同数值或字段不构成证据 |

在这些证据补齐前，Rover 只能把上述内容作为“静态源码参照”和“局部真实组件实验”，不能显示成已接通的生产能力，也不能据此通过真人产品体验验收。
