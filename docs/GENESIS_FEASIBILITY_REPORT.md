# Project Genesis 技术可行性与证据报告

**文档状态：技术探索证据汇总；不是正式游戏验收、引擎选型或生产合入批准**  
**最终修订时间：2026-11-29 05:57 +0800**  
**工作区：`D:\prj\explorable-software`**

## 0. 报告契约与结论

本报告承接：

- `docs/PRODUCT_CHARTER.md` V1.0，SHA-256 `ca342fc8b121ab3e17955eeb78d6aad1eedd2365694913cd640065a32011a48b`。
- `docs/GENESIS_GAME_DESIGN.md` V1.0，SHA-256 `c93b91f3ed66b16e67cff111d3d1ef0234237558cf534c9f447b57af021ecc26`。

两份文档是在本轮实验后补充提供的，本报告已按其中的产品边界和 A/B/C 门禁重新归类产品结论。历史 D01、压缩包和旧原型没有被当作本轮重新核验的事实来源。

证据标签：

| 标签 | 含义 |
|---|---|
| REAL | 当前源码直接参与编译和执行的独立实验，或有明确命令与结果的本机操作 |
| STATIC | 当前源码/配置的静态阅读或检索，不代表运行复现 |
| MODEL | 测试适配器或模型行为，不代表真实生产组件具有该能力 |
| DOC | 官方公开资料，不代表本机实测 |
| INFER | 基于证据的工程建议，仍需 Spike 或负责人裁决 |
| UNKNOWN | 当前未验证；不得由其他证据自动补齐 |

### 0.1 一句话结论

本轮已经获得可复验的真实 CTP C++ 组件执行证据，并验证了一个严格限于隔离副本的演进闭环；但尚未形成游戏设备消费真实结果的可玩原型，也未验证 Main/Input/Display 正式业务闭环，因此不能宣称整个 Genesis 产品验收通过。

### 0.2 A/B/C 门禁总览

| 方向 | 当前结论 | 已有证据 | 尚不能宣称 |
|---|---|---|---|
| A 游戏性 | **未评估** | 有玩法假设与技术数据，没有本轮可玩原型和真人试玩 | A01～A09 通过、玩家愿意回访、健康世界已经好玩 |
| B 技术真实性 | **独立实验部分成立** | B01 有 8/8 真实组件用例；B04/B06 有契约和样例；B03 仅选定范围 | B02 游戏设备驱动、完整接收重组、B05 正式业务闭环 |
| C 演进性 | **受控样例成立** | C01～C03 在常量隔离副本上完成 6/6 复验，旧证据保留 | C04 持续/暂停恢复、C05 完整确定性与资源有界、C06 全量共享权限体系 |

“技术探索任务完成”与“Genesis 产品门禁全部通过”是两个不同结论。本报告只支持前者，并明确保留后者的未通过项。

## 1. 工程基线与只读边界

### 1.1 多仓库事实

`D:\prj\item\ctp` 和 `D:\prj\item\ctp\ctp_client` 根本身不是 Git 仓库。不能把整个目录写成一个 HEAD，也不能在根目录执行一次 `git diff` 代替各真实仓库状态。

基线文件：`baseline/baseline.json`，记录 10 个仓库、16 个协议源码锚点、文件 SHA-256、本机工具链和限制。

| 仓库 | 分支 | HEAD | 采集时工作区 |
|---|---|---|---|
| `D:/prj/item/ontology` | `feature/ctp-agent-linkage-analysis` | `e6e6f7d434aa9e60a5c9f5f6fbffd2d47e5fffac` | dirty，含既有修改和未跟踪文件 |
| `ctp_common` | `develop` | `15bad086dc3d73735c219876c8fa1037967846ac` | dirty；`enums.h`、`message.h` 为既有 staged 修改 |
| `ctp_build` | `develop` | `4dfe48c0063d908fb679ca949375981c5f717c0b` | clean |
| `ctp_sdk_core` | `develop` | `9670afb2717647bd8252e0edaaab70ccf72ea8a8` | clean |
| `ctp_sdk` | `develop` | `70e8e6a5db4d8a0aea2cd5419c7c8edfa52e596e` | clean |
| `ctp_agent` | `ctp-base` | `db1d4e99e74196b47368ceebe79d0b2f76b0381a` | clean |
| `ctp_auto_test` | `develop` | `0fb89058fb057e73c81f69a6f2c0c76417487270` | clean |
| `ctp_thirdparty` | `develop` | `cef5306318dd714c79f178d2d61117dc1ceb3719` | clean |
| `cutt_vdi` | `dev_cutt_3.6.0` | `7f37ae991ac544e4d29e81e1c9835e8152ad7f0d` | dirty；引用文件按 HEAD+工作区哈希解释 |
| `cutt_gtk` | `dev_cutt_3.6.0` | `27f812ef2a19621ee1af71f8edb9f2d7d06b4e70` | clean |

HEAD 加 dirty 不能复现一个工作区。所有实际实验输入另存精确文件哈希；既有 dirty 内容不属于本任务成果，也没有被回滚、清理或提交。

### 1.2 本机工具与限制

REAL 采集结果：

- Windows 11 AMD64；Python 3.13.14；Git 2.55.0；Node 22.22.2。
- MSVC 14.44.35207，对应编译器版本 19.44；Windows SDK 10.0.26100.0。
- CMake 3.31.6、Ninja 1.12.1；Edge 可定位。
- `qmake`、Godot、Unity、Docker 不在 PATH；`npm` 未由基线脚本定位。
- WSL 状态查询被安全策略拒绝，未重试或绕过。
- PATH 未暴露某工具不等于全机绝对未安装；本轮未做全盘扫描或大规模依赖安装。

独立协议复核最终 84/84 全部通过：其中 30 项比较 10 个参考仓库的 branch、HEAD 和 porcelain 状态，其余 54 项独立重算结果哈希、字节布局、TCP 流、分片及二进制证据；未发现本轮造成的参考仓库状态变化。

## 2. 六层协议语义必须分开

| 层级 | 当前可支持的定义 | 证据与禁止推断 |
|---|---|---|
| 1. CTP 应用消息 | `CtpDataHeader{serial,type,size,sub_list,is_encrypted}` 加逻辑 Payload | REAL/STATIC；`size` 是完整应用负载声明，不是任意 TCP 块长度 |
| 2. CTP 应用分片 | 服务端真实发送算法生成的首片和后续裸片 | REAL；首片有 CTP 头，后续片没有独立 serial，不能仅靠数组顺序冒充生产因果 |
| 3. Proxy 协议帧 | `ProxyProtolHeader{cmd,id,data_len}` 加当前帧 Body | REAL；一个完整 Proxy 帧不自动等于一个完整应用消息 |
| 4. TCP/SSL/KCP 输入块 | 传输实现实际交给上层的输入单元 | TCP loopback 为 REAL；SSL/KCP 本轮只有 STATIC；KCP 自身重组不是 CTP 应用重组 |
| 5. 接收缓冲与解析状态 | `m_recvBuffer`、头/body 等待、当前完整 Proxy 帧对象 | 服务端 Transport 为 STATIC；客户端 exact-size Recv 适配为 REAL |
| 6. 业务重组与交付 | 按真实消费者语义形成并交付完整业务消息 | 当前仅测试适配器还原为 MODEL/REAL adapter；生产通用重组与交付为 UNKNOWN |

模块语义同样不可混用：ModuleBus 的发布订阅、IpcRingQueue 的 Single/First/Cont/Last IPC Block 状态、Channel 的 LINK/TICKET/CONNECTED 生命周期，都不是上述 CTP 应用分片状态机。

## 3. 真实 C++ 协议实验

### 3.1 实验目标与真实边界

独立工程 `experiments/protocol/CMakeLists.txt` 直接编译当前参考源码。以下路径均相对各自真实 Git 仓库根，而不是统一相对 `D:/prj/item/ctp`；其中 `ctp_agent` 仓库根为 `D:/prj/item/ctp/ctp_server/ctp_agent`：

1. `client_protocol_harness`
   - `ctp_sdk_core/src/framework/CCtpMsgOutBuffer.cpp`
   - `ctp_sdk_core/src/framework/CCtpMsgInBuffer.cpp`
   - `ctp_sdk_core/src/framework/os_depends/win/TCPSocket.cpp`
   - 日志为无操作替身；测试适配器只编排输入、调用和断言。
2. `server_fragmentation_harness`
   - `ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp`
   - QObject/类型注册/日志仅为明确标注的依赖替身。

未执行：`CCtpProxyChannel`、客户端完整 Channel、服务端 `CCtpTransport/CCtpTCPTransport`、真实 Qt 信号交付、完整 CTP 系统或真实云电脑。

### 3.2 实际命令

一键复验入口：

```bash
python D:/prj/explorable-software/tools/run_protocol_experiments.py
python D:/prj/explorable-software/tools/verify_protocol_results.py
```

`experiments/protocol/results/run_summary.json` 保存了实际 argv、开始/结束时间、退出码和工具链。首轮成功的四个阶段为：

```text
D:\VS2022BT\BuildTools\Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe --fresh -S D:\prj\explorable-software\experiments\protocol -B D:\prj\explorable-software\experiments\protocol\build -G Ninja -DCMAKE_MAKE_PROGRAM=D:/VS2022BT/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/Ninja/ninja.exe -DCMAKE_BUILD_TYPE=Debug -DCTP_ROOT=D:/prj/item/ctp "-DCMAKE_RC_COMPILER=C:/Program Files (x86)/Windows Kits/10/bin/10.0.26100.0/x64/rc.exe" "-DCMAKE_MT=C:/Program Files (x86)/Windows Kits/10/bin/10.0.26100.0/x64/mt.exe"
D:\VS2022BT\BuildTools\Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe --build D:\prj\explorable-software\experiments\protocol\build --verbose
D:\prj\explorable-software\experiments\protocol\build\client_protocol_harness.exe D:\prj\explorable-software\experiments\protocol\results\client_protocol_result.json
D:\prj\explorable-software\experiments\protocol\build\server_fragmentation_harness.exe D:\prj\explorable-software\experiments\protocol\results\server_fragmentation_result.json D:\prj\explorable-software\experiments\protocol\results\bytes
```

逐字命令、环境构造和时间戳仍以 `run_summary.json` 为机器可读证据。四个实际进程退出码均为 0。

### 3.3 结果

| Harness | 用例 | 结果 | 关键实测 |
|---|---|---|---|
| client | `layout_constants` | PASS | MSVC x64 little-endian 下 Proxy 头 4 字节、CTP 头 19 字节、版本 2.2 |
| client | `normal_message_and_actual_bytes` | PASS | 真实 CTP/Proxy 字节、重复添加 Proxy 头被拒绝、移除后恢复 CTP 视图 |
| client | `meaningful_buffer_boundaries` | PASS | 超限拒绝、零长度 body 视图为空、非零长度空 Payload 被零初始化 |
| client | `tcp_header_body_splits_and_consecutive_frames` | PASS | 2/5/7/1/39 字节发送块经适配器恢复两个连续 Proxy 帧；采集真实 Windows TID |
| server | `normal_message_actual_bytes` | PASS | 普通真实帧字节和实际长度 |
| server | `legal_fragment_boundaries` | PASS | 65,516/65,517/200,000 字节边界和真实分片布局 |
| server | `large_message_binary_evidence` | PASS | 原输入、四个分片和适配器还原结果均保存为二进制文件 |
| server | `invalid_and_single_message_limits` | PASS | 空输入拒绝；单消息上限与首片容量不被混淆 |
| **合计** | **8** | **8 PASS / 0 FAIL** | 进程退出码均为 0 |

结果文件：

- `experiments/protocol/results/client_protocol_result.json`
- `experiments/protocol/results/server_fragmentation_result.json`
- `experiments/protocol/results/build.log`
- `experiments/protocol/results/execution.log`
- `experiments/protocol/results/run_summary.json`

### 3.4 字节和分片证据

客户端普通帧的实际完整 Proxy 十六进制：

```text
0a 07 19 00 01 00 00 00 00 00 00 00 70 00 06 00 00 00 00 00 00 00 00 de ad be ef 00 7f
```

该证据只适用于记录的源码哈希、MSVC x64 Debug 和 little-endian 环境，不是其他 ABI、端序或部署版本的兼容性证明。

服务端分片 REAL 结果：

| 应用 Payload | 片数 | 各片 Proxy Body | 各片完整帧大小 | 首片/后续片 |
|---:|---:|---|---|---|
| 65,516 | 1 | 65,535 | 65,539 | 首片含 19 字节 CTP 头 |
| 65,517 | 2 | 65,535 / 1 | 65,539 / 5 | 第二片为 1 字节裸 Payload |
| 200,000 | 4 | 65,535 / 65,535 / 65,535 / 3,414 | 65,539 / 65,539 / 65,539 / 3,418 | 后续三片均无独立 CTP 头 |

首片应用 Payload 容量为 `65535-19=65516`。非分片单消息 `MAX_MSG_SIZE=65535-4-19=65512`，二者是不同约束。

200,000 字节输入和测试适配器还原文档的 SHA-256 均为：

```text
c7a7d73b68d21102bf7d6d9be27b4106497efc8119224bebfbd26b375541bde7
```

这只证明“真实分片输出可被测试适配器按测试规则还原”，不是生产业务重组已存在或已正确的证据。

### 3.5 独立复核

`tools/verify_protocol_results.py` 不只读取 harness 的 PASS 标记，还重新解析 CTP/Proxy 字节、TCP 流、TID、分片、二进制哈希、EXE/源码/适配器哈希和参考仓库状态。

最终 REAL 复核：**84/84 通过，0 失败**。报告：`experiments/protocol/results/verification_report.json`。

## 4. 接收、通用重组与静态风险

### 4.1 当前通用接收链的 STATIC 结论

版本：`ctp_agent@db1d4e99e74196b47368ceebe79d0b2f76b0381a`。

- `CCtpTCPTransport.cpp:67-116` 用 8,192 字节缓冲循环 `recv`，把任意 TCP 输入块交给基类。
- `CCtpTransport.cpp:57-185` 追加 `m_recvBuffer`，等待 Proxy 头和 Body 完整，并围绕当前 Proxy 帧创建 `CCtpMsgInBuffer`、发出 `sigPacket`。
- `CCtpTransport.cpp:338-365` 的 `ProcessDataHeader/ProcessMessageBody` 没有维护跨 Proxy 帧的 serial/size 聚合表。
- `CCtpChannel` 负责建连与业务路由；`CCtpMainChannel.cpp:640-713` 的 VDAgent 内层流重组是专用业务机制，不是通用 CTP 应用分片重组。

在 `ctp_server/ctp_agent/src/services/main_service` 的 `*.cpp/*.h` 中检索 `serial/Serial/fragment/Fragment/reassembl/Reassembl` 并回核上述文件后，未发现通用 serial 聚合表。该结论是**限定范围内的静态未发现**，不是全系统不存在的形式化证明，也不是运行失败结论。

因此下一步不能预设“真实通用重组器已经存在，只差测试”。应先由协议负责人确认分片设计责任和真实消费者，再决定验证现有专用路径或建立透明模型/候选实现。

### 4.2 `CCtpMsgInBuffer` 静态风险候选

文件：`ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgInBuffer.cpp`（相对 CTP 根 `D:/prj/item/ctp`）  
SHA-256：`0fa253d975b80ad16e87f4c8fd3d42976cac3eb67b00eb72da6c5e3f6be59041`

STATIC 控制流事实：

1. `GetProxyBodyBuffer()` 在 `:59-72` 对非空 Proxy body 无条件设置 `m_hasCtpHeader=true`，并同时设置 Proxy/CTP body ready。
2. `GetCtpBodySize()` 在 `:152-158` 返回 `GetCtpHeader()->size`，即首片声明的完整应用大小，而不是当前帧剩余可访问长度；调用后没有判空。
3. `GetCtpHeader()` 在 `:178-189` 对不足 `Proxy+CTP` 头的缓冲区可返回 `nullptr`。

由此形成三个待复验风险：首片按声明总长度读取可能越过当前帧分配；后续裸片可能被误解释为带 CTP 头；短 CTP 头帧可能出现空指针解引用。**本轮没有运行复现、ASan 或真实 Transport 输入验证，不能写成已确认运行缺陷。**

登记位置：`knowledge/coverage_registry.json#GEN-K-SERVER-IN-BUFFER-001`。

### 4.3 现有测试不能替代本轮证据

STATIC 核查发现：

- 现有正常 TCP 测试主要逐个输入完整 Proxy 帧，没有形成严格的拆分 TCP 块、多帧粘连和生产 `sigPacket` 断言证据。
- 部分生产 `sigPacket` 连接在 `#if 0` 中；当前订阅的自定义 ModuleBus 消息不能代替 Transport 信号。
- 大数据测试的“重组”由测试侧遍历 segments 并 `insert` 完成，没有回灌生产 Transport。
- 多个异常/随机用例只检查“不崩溃”或记录日志，没有输出帧数、业务边界和字节完整性断言。
- 默认测试配置没有启用 TCP/大数据/KCP 等全部相关用例；独立 `asan` 配置文件不代表编译器 sanitizer 已启用。
- 预编译 `CtpCoreUnitTests.exe` 的既有 AES 结果不能作为协议证据。

这些是对测试覆盖的边界判断，不是宣称既有测试全部失败。

## 5. 统一执行与观测契约

交付物：

- `contracts/unified_observation.schema.json`
- `tools/convert_protocol_observations.py`
- `observations/protocol_world.json`

实际世界数据：

| 指标 | 数量/状态 |
|---|---|
| source runs | 2 |
| entities | 24 |
| events | 27 |
| 带真实 Windows TID 的事件 | 7 |
| 事件时间 | 全部 `wall_clock=null`、`monotonic_ns=null`、`capture_status=not_captured` |
| 事件因果 | 27 个全部 `not_established` |
| 执行主体 | 当前事件均为 `real_component` |
| 渲染耦合 | `decoupled_observation_data` |

真实 TID 只来自 TCP 发送/接收路径：sender 43880、receiver 33216。其他事件保持 `thread_id=null`。`sequence` 仅表示转换后的确定性输出顺序，不代表真实系统时序或因果。

该文件已经能作为渲染器无关的技术验证数据，但**尚未被正式游戏设备消费**，所以不能用 24 实体/27 事件宣称 B02 或可玩世界完成。

## 6. 认知覆盖、知识迷雾与个人边界

`knowledge/coverage_registry.json` 当前有 9 个轻量样例：

| 本地知识 ID | 工程知识状态摘要 | 世界实现状态摘要 |
|---|---|---|
| `GEN-K-PROTO-LAYOUT-001` | 当前 ABI 实测 | 可观察数据；非游戏可玩证明 |
| `GEN-K-CLIENT-BUFFER-001` | 客户端组件实测，Channel 问题开放 | 可观察/可实验，原生不可改 |
| `GEN-K-TCP-RECV-001` | exact-size 适配实测，不是完整解析器 | 可观察/可实验 |
| `GEN-K-PROTO-FRAGMENT-001` | 真实出向分片及隔离演进实测 | 隔离副本可修改；参考源码不可改 |
| `GEN-K-TRANSPORT-PARSER-001` | 静态识别，运行未验证 | 知识迷雾 |
| `GEN-K-BUSINESS-REASSEMBLY-001` | 适配器已验；通用 serial 表为限定静态未发现 | 知识迷雾 |
| `GEN-K-SERVER-IN-BUFFER-001` | 静态风险，未运行复现 | 静态风险可见，运行未知 |
| `GEN-K-INPUT-OWNER-001` | Ontology owner 冲突保留 | 冲突可见，未自动修正 |
| `GEN-K-SESSION-CREATION-001` | Ontology 已定义，源码/运行未闭环 | 未实现 |

约束均已落实：

- `GEN-K-*` 是 Genesis 本地知识 ID，不冒充 Ontology 已有 ID。
- 未建立全项目分母；`denominator` 和三类全项目百分比均为 `null`。
- 未知、冲突、静态未发现、适配器行为和真实执行分别记录。
- 所有个人认知均为 `not_assessed_by_player`，`assessed_by=null`，AI 不得替玩家设置理解等级。

## 7. 受控世界演进闭环

### 7.1 隔离实验

一键入口：

```bash
python D:/prj/explorable-software/tools/run_evolution_experiment.py
```

脚本先复制当前真实 `CCtpMsgOutBuffer.cpp` 为 v1 并构建执行，再只在 v2 独立副本中替换：

```cpp
// v1
const uint32_t MAX_MSG_BUFFER_SEGMENT_SIZE = 65535;
// v2，仅隔离副本
const uint32_t MAX_MSG_BUFFER_SEGMENT_SIZE = 65534;
```

参考目录没有发生该修改。

### 7.2 结果和历史保留

| 输入 | v1（65,535） | v2（65,534） |
|---|---|---|
| 65,516 字节应用 Payload | 1 片 | 2 片 |
| 其他边界与 200,000 字节用例 | 按 v1 算法验证 | 按 v2 算法验证并检查适配器还原 |

演进用例 **6/6 通过**，v1/v2 configure、build、执行进程退出码均为 0。完整命令和日志见 `experiments/evolution/results/evolution_report.json` 与 `build_and_execution.log`。

闭环产物：

- `world_v1.json`：旧世界和旧结果哈希。
- `invalidated_before_v2_revalidation.json`：影响定位与失效状态。
- `world_v2.json`：复验后的隔离新世界。
- `v1_result.json`、`v2_result.json`：两版真实执行结果。
- `constant_change.patch`：受控差异。

`status_history` 同时保留 `stale_pending_revalidation` 和 `revalidated_and_promoted_only_for_isolated_v2`。v2 只代表隔离副本，不代表现行 CTP，也没有自动发布到生产或覆盖旧知识。

### 7.3 C 门禁未覆盖部分

该样例没有证明持续游戏模型的暂停/恢复、快照随机流隔离、一般源码变更的自动语义解析、无限事件历史或完整资源有界性。因此 C01～C03 可以记为“选定常量样例通过”，C04～C06 仍需后续原型验证。

## 8. Ontology 证据与冲突边界

### 8.1 静态核查、稳定 ID 与校验证据边界

唯一指定 Ontology 固定为：

- `D:/prj/item/ontology`
- `feature/ctp-agent-linkage-analysis@e6e6f7d434aa9e60a5c9f5f6fbffd2d47e5fffac`
- dirty；本轮未修改、清理或提交。

前序探索记录曾转述一次“六个 YAML、`6/6 checks=ok`、`issues=0`”的通用校验结果，但最终收束时发现：其输出没有归档到本工作区，所记 `D:/prj/item/ontology/tools/validate.py` 当前不存在，`tools` 目录也不存在；在指定根内检索未找到其他通用 `validate.py`。因此该结果**降级为 UNKNOWN/当前未复验，不再作为本报告的 REAL 通过证据**，也不能据此宣称六模型运行时校验通过。

当前可直接复核的是 M1、M2、M4、ME 的实际文件路径和 `knowledge/coverage_registry.json` 中登记的 SHA-256，以及此前对 M3/M5 的静态阅读结论。它们只支持对应 YAML 锚点和静态分析，不证明业务语义全部正确。指定根内也未找到通用六模型 merge/quality/selftest 生成器，历史报告不能当成本轮重新生成的结果。

可复用稳定 ID 包括：

- 对象：`OBJ-CT-CTP-TRANSPORT`、`OBJ-CT-CLIENT-SESSION`、`OBJ-CT-MAIN-CHANNEL`、`OBJ-CT-INPUT-CHANNEL` 等。
- 行为/事件/场景：`BHV-CT-ROUTE-BUSINESS-DATA`、`BHV-CT-RECEIVE-INPUT-EVENTS`、`EVT-CT-TRANSPORT-CONNECTED`、`SCN-CT-CLIENT-CONNECT` 等。

现有 Ontology 没有为 `CCtpMsgOutBuffer`、`CCtpMsgInBuffer`、Proxy 帧或应用分片提供独立 OBJ/BHV ID。不得把 Genesis 本地 ID 写成已有本体 ID。

### 8.2 静态冲突登记

以下 18 类是从 YAML 间 linkage/注释及静态路径比较得到的“需回核/裁决”事项，不等于均已运行复现，也没有被本轮自动修复：

| # | 冲突或范围问题 | 主要锚点 |
|---:|---|---|
| 1 | Input 行为 owner 指向 Record，步骤却指向 Input | M2 行 885-925；input-ref 行 301-318 |
| 2 | `NEW_TRANSPORT_CREATED` 对象集合与 TransportsCreated 不一致 | M1 行 194-238、447-499 |
| 3 | Transport↔Service 注释和 linkage 不完整 | M2 行 107-130、M3 行 180-205 |
| 4 | “五模块”缺少 credential；M2 为七模块 | M1 行 42-59；M2 行 25-34 |
| 5 | RingQueue 音频 consumers/produces 与“单向显存推送”不一致 | M2 行 1799-1811、1509-1519、1716-1727 |
| 6 | Playback/Record 的 RealTimeData 分发对象不一致 | M2 行 1781-1797、1827-1834、1873-1884 |
| 7 | VDAgent 路由目的地与 linkage 不一致 | M2 行 1603-1614、1638-1649、1741-1752 |
| 8 | Proxy→Main 的 Forward/Reply 语义待统一 | M1 行 240-255、555-571；M2 行 518-572 |
| 9 | ProxyChannel 注释称空壳，M2 却有 AccessResources 行为 | M1 行 266-291；M2 行 536-572 |
| 10 | Main Init parse 对象范围不一致 | M2 行 609-637、654-668、769-785 |
| 11 | 心跳 ack 的 producer/consumer 不一致 | M2 行 679-705；input-ref 行 335-351 |
| 12 | 主 Channel Link 事件对象关系不完整 | M2 行 512-534、570-583；M1 行 258-265 |
| 13 | Display StartVideo 对象与 SharedMemoryBus 关系待核 | M2 行 1371-1396、1418-1432；M1 行 534-553 |
| 14 | 4 条 auto-test 消息“自定义”标注不一致 | M1 行 421-445、471-489；M3 行 213-223 |
| 15 | Display 是否同时由 SDK+proxy 创建表述不一致 | M2 行 69-88；M1 行 301-339 |
| 16 | M4 仅 CLIENT_CONNECT 且 PRE_LINKED 与 M2 连接顺序不一致 | M4 行 7-10、13-49、83-101、182-194 |
| 17 | 同一 `connection.*` id 跨 CTP/VDI+Agent 重复；VDI+Agent 部分 relation 指向 `ctp.*` | M1 行 31-40、149-162、163-169、309-339；VDI+Agent 行 31-48、321-349；M2 VDI+Agent 行 60-76、705-716 |
| 18 | 组件/事件/行为覆盖不全，尤其缓冲、分片、错误路径和线程关联 | M1 行 68-88；ME 行 14-19、238-267；M2 行 25-34 |

这些冲突应进入负责人裁决和最小修正流程，不能用文档层级覆盖源码事实，也不能把未知渲染成已经掌握。

## 9. CTP、VDI、GTK 差异与候选职责

### 9.1 不可拼接的版本前提

`ctp_client` 下的 CORE、SDK、DEVICE 是不同 Git 仓库；COMMON 又是独立协议来源。VDI 当前实际加载的 GTK 动态库是否由 `cutt_gtk@27f812ef...` 构建尚未知。即使源码路径可以静态连接，也不能称为已上线二进制的同一条链路。

GTK 的 `script/version.txt`、当前 `version.h` 和预编译 DLL/SO 的版本标识并不足以绑定同一 commit；历史 `build.log` 还是 untracked 失败日志，只能证明那次构建尝试失败。

### 9.2 协议布局对照

| 路径组合 | Proxy/代理头 | CTP 头 | 静态字段摘要 | 版本边界 |
|---|---|---|---|---|
| COMMON+CORE+AGENT | 4 字节：`uint8 cmd/id + uint16 data_len` | 19 字节 | `uint64 serial + uint16 type + uint32 size + uint32 sub_list + uint8 is_encrypted` | COMMON/CORE/AGENT 各自固定工作区；8/8 仅独立组件 |
| VDI+AGENT | 4 字节 | 19 字节 | serial/type/size/sub_list/is_encrypted | `red_channel.h`；STATIC，未验证与 CORE 字节兼容 |
| VDI 自身 `red_agent.h` | 6 字节：cmd/type + data_len + reserved | 不适用 | 属于 `VDI AGENT CONTROL/DATA` 边界 | 不得与前两种 4 字节头混用 |
| GTK | 4 字节：channel + data_len + flags | 19 字节 | serial/type/size/sub_list/is_encrypted | `channel-proxy.h`、`spice/protocol.h`；STATIC |

字段尺寸对应不等于完整业务兼容。CTP 常直接 `memcpy/cast` 内部 C struct；GTK 的真实线格式应由 `spice.proto` 和生成 marshallers/demarshallers 判断。已发现 Motion/KeyModifiers 的声明宽度差异，以及 `CtpRect` 的 `left,top,right,bottom` 与 GTK 线顺序 `top,left,bottom,right`、Clip 变长编码差异。因此不能据头尺寸相同推出 Display body 可直接互换。

### 9.3 会话与业务实现差异

| 方向 | CTP 当前源码 | VDI/GTK 当前源码 | 禁止推断 |
|---|---|---|---|
| Session | `CCtpSession.cpp:268-380,443-544` 创建 Main/Input/Display，Connected 计数不含 Input | GTK 动态计数和通道创建；VDI 成功 UI 还受主 Display 首次 MARK 等里程碑影响 | 启动 API 返回不等于全部通道、首帧或 Guest 操作成功 |
| Main | `CCtpMainChannel.cpp:104-131` 向上层提供硬编码 Display/Inputs/Playback/Record 为 0 | `channel-main.c:3072-3299` 按服务端实际 type/id 创建通道 | 硬编码视图不等于真实服务端 Channels List |
| Input | CORE 普通移动主要走 absolute Position；现有测试偏 API 返回 | GTK 有 READY、发送队列和更多输入状态，但部分 Motion ACK 在 `#if 0` | Handle/Sent/回调成功不等于 Guest 已执行 |
| Display | 有 Stream Create/Data 静态解码路径；桌面 DataEx 的 `isDesktopStream(...) && false` 分支禁用，后续聚合/渲染未完成 | GTK 有较完整 demarshal、桌面聚合、视频队列和 Stream Report 静态路径 | 不能宣称 CTP DataEx 已闭环或 Electron 已实际渲染 |
| VDAgent | CORE 已核函数一次交付完整 VDAgentMessage | GTK 有 token、业务切分和 partial reconstruction | 专用 VDAgent 重组不能外推为通用 CTP 分片重组 |

另一个 STATIC 风险是 VDI `red_window.cpp`/`application.cpp` 到 GTK `cutt_sdk_interface.c` 的 relative motion 参数顺序，与 GTK `spice-gtk.c:607-635` 的 `spice_gtk_mouse_motion(int x,int y,int button_state)` 签名不一致。按这两份源码直接组合会发生参数错映射；部署库版本和运行影响未知，本轮未复现。

GTK 登录页 `code/containers/Login/code.py:468-491` 还存在 `len==24` 与提示“应小于 24”的静态边界疑点，以及部分 `showWarning` 属性风险。均只作为候选问题保留，没有修改或宣称运行故障。

### 9.4 ModuleBus、IpcRingQueue、Channel 职责

| 候选 | 可承担 | 不可冒充 |
|---|---|---|
| ModuleBus | 进程内 pub/sub、异步分发、per-receiver FIFO、队列水位与回调观测、满队背压 | TCP 半包/粘包解析、serial 分片表、完整业务交付证明 |
| IpcRingQueue | Boost.Interprocess 跨进程有界 Block 队列；Push/Pop 处理 IPC 跨槽块 | CTP 应用分片；当前首版 Linux 边界也不能直接写成 Windows 可用 |
| Channel | LINK/TICKET/CONNECTED 生命周期、Proxy cmd/id 路由和业务交付 | 把连接状态改名充当分片状态；通用 serial 重组 |

INFER 的最小职责划分是：OutBuffer 出向封包/分片 → Transport Proxy 成帧 → 经确认的独立应用重组职责（若设计需要）→ Channel/业务消费者；ModuleBus 只做分发。该方案未实施，若未来形成公共抽象仍需真实多消费者和用户裁决。

### 9.5 观测现状

`EnablePerfTrace`、`PerfTraceScope::FromEnv` 和环境变量控制路径存在 STATIC 接入设计，但当前 thirdparty Perfetto SDK 未物化，本轮不能声称 Perfetto target 已独立构建。网络 framework 也未发现协议级统一插桩。

TransportStats、日志和 ModuleBus 统计可回答部分字节、速率、队列和回调问题，但缺少统一的 transport/channel/serial、首/后续片、声明总长度、当前片长度、累计长度、重组结果和清理原因记录。

## 10. 治理检查与人工复核

### 10.1 绑定和真实扫描范围

- GOV：`D:/prj/item/ontology/ctp-engineering`，实际 CLI 入口为 `tools/ctp_governance_cli.py`；扫描 JSON 没有单独的 `gov_root` 字段，不能声称该文件可自行证明 GOV 目录。
- CTP：`D:/prj/item/ctp`
- 真实 Git 根按 `ctp_common`、`ctp_sdk_core`、`ctp_agent` 等分别识别。
- 报告：`reports/governance/protocol_sources_check.json`
- 扫描快照：ruleset 2.1.0；checker 0.2.4；JSON 字段 `registry_sha256` 为 `b21d11072a96072fc0d516b5b80d88c3edfef7f490b569ef736b4a5cb900a0b8`。
- 最终收束时中央 `registry/rules.json` 的 SHA-256 为 `6a17997b09bc882285ebc71193a8d23940d9d55bc0bfa8b24101cd98da7b009c`，与扫描快照不同。因此下列结果只代表原报告记录的规则语义和扫描时点，**不宣称已按当前中央 Registry 再复审**；需要当前规则结论时必须重新运行 CLI。

请求检查六个文件：COMMON `protocol.h`，CORE 的 MsgOut/MsgIn/Win TCPSocket，AGENT 的 MsgOut/Transport。

实际进入 `input_manifest` 的只有三个：

1. `ctp_common/protocol/ctp/protocol.h`
2. `ctp_server/ctp_agent/src/services/main_service/framework/CCtpMsgOutBuffer.cpp`
3. `ctp_server/ctp_agent/src/services/main_service/framework/CCtpTransport.cpp`

所以三个 CORE 客户端文件没有命中实际扫描规则，不能写成“客户端治理通过”。

### 10.2 结果解释

| 项目 | 实际值 |
|---|---|
| `execution_success` | true；只表示工具执行成功 |
| `scan_coverage.complete` | false |
| selected rules | 16 |
| `rules_executed` | 15 |
| passed / with violations / errored | 14 / 1 / 0 |
| unsupported / skipped / not_executed | 1 / 3 / 41 |
| findings | 32，全部为 `CTP-STYLE-009` warning |
| unsupported 项 | `CTP-PROTO-006`；`CTP_TOOL_CONTRACT_TEST` 未设置，未运行真实 TOOL_DATA C++/Qt 契约测试 |
| baseline | 未使用可信基线；new/resolved 不可用于趋势或否定直接事实 |
| `compile_verified` | false；这是治理文本检查的固定边界 |

CLI exit 0 不等于零违规，`unsupported` 不等于通过，空输入规则的 `passed` 也不等于目标文件被该规则实查。治理报告的 `compile_verified=false` 不能写成编译通过，也不否定本报告第 3 节另行完成的真实独立构建。

本轮只读发现参考源码的 32 个 warning，没有修改或修复它们，也没有把静态扫描称为运行验证。

### 10.3 人工清单状态

已按中央 `docs/MANUAL_REVIEW_CHECKLIST.md` 回核，结论不是“全部人工规则通过”：

| 范围 | 本轮状态 |
|---|---|
| 工作区、源码根、Git 根、既有 dirty、文件哈希 | 已核并保存证据 |
| 真实消费者、进程/target、CMake、同层能力 | 对实验涉及组件做了静态核查；未来公共协议/抽象仍待用户裁决 |
| 业务源码变更范围 | 本轮无业务源码修改，无 diff 可宣称修复 |
| 独立 harness 的 include、C++17、MSVC、链接与执行 | 已真实 configure/build/run |
| 完整 CTP、Qt MOC/信号、Linux target、ASan/TSan | 未验证 |
| 文档与当前代码一致性 | 本报告按已核证据修订；未自动改 Ontology 或中央规范 |
| 空输入、边界、并发、取消、断线、资源清理 | 仅部分缓冲/分片边界实测；其余明确未验证 |

## 11. 引擎与运行方式预研

### 11.1 当前不作选型

本机没有完成 Godot/Unity/Web 引擎 Demo、性能基准、NPC 工作流、原生插件或 Web 嵌入 Spike。以下矩阵混合了 DOC 与 INFER，不能据公开资料直接锁定引擎。

产品约束来自补充文档：小研究基地、第一人称/俯视/数据跟随/微观检视候选、活跃会话内持续运行、渲染不影响逻辑、传统 NPC 可离线运行、真实 C++ 组件优先复用。首期不承诺关闭客户端后 24 小时运行，也不需要大型开放世界。

### 11.2 候选矩阵

| 路线 | 官方资料可支持的事实（DOC） | 对 Genesis 的工程推断（INFER） | 主要未验证项 |
|---|---|---|---|
| Three.js | Web 渲染库；官方仓库 LICENSE 为 MIT | 自由度和 Web 嵌入较直接，适合自定义微观协议表现；游戏循环、物理、NPC、编辑工具需自行组合 | 实例化性能、物理/拾取精度、大世界策略、NPC 工具链、C++ 接入、持续逻辑架构 |
| Babylon.js | 官方文档有 `useLargeWorldRendering`、64 位 CPU 中间矩阵和 floating origin；自定义 shader/uniform 有约定；官方仓库为 Apache-2.0 | 较完整的 Web 3D 能力可能减少基础设施组合；适合浏览器对照 Spike | 大世界功能的实际版本稳定性、阴影/billboard 等限制、物理精度、Havok 多区域、真实负载性能 |
| Godot | 4.x 文档有 `--headless` 和 Dedicated Server 导出/视觉资源裁剪；4.5 Web 文档限定 Compatibility/WebGL2，非活动标签页暂停 `_process/_physics_process`，GDExtension 需 Web 专门编译并涉及 cross-origin isolation；Godot 4 C# 不能导出 Web | 原生小世界、编辑器、传统 NPC 和 headless 模型候选较自然；桌面侧 GDExtension 可评估 | 本机未安装/实测；Web 与原生插件差异、C++ 依赖构建、Web 网络/音频/持久化、后台策略 |
| Unity | 6000.4 文档将 Dedicated Server 定义为 Windows/Linux/macOS 桌面平台子目标并可裁剪代码/资源；原生插件文档描述 C/C++ 入口 | 成熟编辑器和桌面服务器候选；适合验证原生插件与 NPC 工作流 | 本机未安装/实测；不能把桌面原生插件自动外推到 Web；许可、包体、性能与嵌入成本需单独评估 |

补充许可事实：Godot 官方仓库为 MIT；Three.js 为 MIT；Babylon.js 为 Apache-2.0。它们仍可能带第三方组件和 NOTICE/署名义务；Unity 需要按实际版本与使用方式做许可审查。本报告不是法律意见。

### 11.3 持续世界的正确门槛

MDN Page Visibility 文档说明，大多数浏览器会停止后台标签页的 `requestAnimationFrame`，并节流计时器；Godot Web 文档也明确非活动标签页会暂停处理。因此：

- 不能把世界逻辑只绑定在渲染帧回调中。
- 视角切换、设备检视和渲染降帧不得重置协议或业务状态。
- 活跃会话内是否采用独立 OS 进程、Web Worker、原生 headless 服务或其他调度，应由 Spike 决定，不预设全天候服务器。
- 关闭客户端后的离线推进、持久化周期和资源预算仍未冻结，不在 Genesis 强制实现。

### 11.4 分阶段 Spike 决策门槛

以下均为 INFER 的验证计划，不是已完成结果：

| Spike | 必做内容 | 通过证据 | 失败时动作 |
|---|---|---|---|
| S0 共享语义夹具 | 所有候选消费同一 `protocol_world.json` 和真实帧文件；保留执行主体/版本/证据 | 同一输入得到可核对的一致实体、字段和结果 | 先修契约，不做美术扩张 |
| S1 B02 真组件之桥 | 至少一个游戏设备直接消费真实 harness 输出，而非预编排字节 | 设备状态、字段、十六进制和结果文件一一对应；B02 才可申请通过 | 缩小接入范围或保留“数据查看器”，不称游戏设备闭环 |
| S2 小世界与视角 | 一个紧凑研究站；第一人称、俯视、数据跟随、微观检视；切换不重置 | 状态 ID、世界版本和业务事件跨视角连续；快捷操作不强迫跑图 | 修正空间/交互，不增加城市内容 |
| S3 活跃会话持续与恢复 | 渲染降帧、视角切换、标签页隐藏/恢复、存档/读档；明确仿真与真实时钟 | 逻辑不依赖帧率；隐藏期间行为按设计发生或明确暂停；恢复无重复交付 | 解耦世界与渲染，重测暂停语义 |
| S4 代表负载与性能 | 使用真实证据或显式 MODEL 负载，测试实例化、事件聚合、拣选和长时间运行 | 记录硬件、版本、场景、事件率、p50/p95/p99、内存和聚合比例；不得标成 CTP 实测 | 降低范围/聚合或淘汰路线；不用高帧率代替好玩 |
| S5 C++ 与 IPC | 复用真实 harness；比较 sidecar/IPC 与原生插件；Web 单独验证 | 真实 `.cpp` 仍参与构建，适配层不改写协议算法；崩溃/断连可诊断 | 保留独立进程实验，不伪造直接插件兼容 |
| S6 演进与作品 | 在游戏中呈现 65,535→65,534 隔离变更、失效、复验、旧/新世界和保存作品 | 原生基线不变，历史可追溯，v2 不冒充现网 | 停止自动扩张，退回最小版本绑定 |
| S7 NPC 与离线 | 一位传统行为驱动的研究伙伴，有日常、有限判断和离线行为 | 无 LLM 时世界和角色基本行为继续；技术回答有证据 | 缩减对话，优先现场行为 |
| S8 A/B/C 汇合 | 真人形成性试玩 A01～A09；复核 B01～B06、C01～C06 | 记录原话、自主动作、退出原因、回访意愿和技术证据 | 按失败域返工，不用新增功能遮盖 |

性能数值预算应在 Spike 前由产品与目标设备共同冻结；当前没有真实负载和目标硬件依据，不擅自编造“多少实体/多少 FPS 即可上线”的通用阈值。

官方资料核查入口（2026-11-28—29）：

- MDN Page Visibility：<https://developer.mozilla.org/zh-CN/docs/Web/API/Page_Visibility_API>
- Godot Dedicated Server：<https://docs.godotengine.org/zh-cn/4.x/tutorials/export/exporting_for_dedicated_servers.html>
- Godot 4.5 Web：<https://docs.godotengine.org/en/4.5/tutorials/export/exporting_for_web.html>
- Unity 6000.4 Dedicated Server：<https://docs.unity3d.com/6000.4/Documentation/Manual/dedicated-server-introduction.html>
- Unity 原生插件资料：<https://docs.unity3d.com/7000.0/Documentation/Manual/plug-ins-native-overview.html>；实际 Unity 目标版本需重新核对，不把 7000.0 文档当作其他版本证明。
- Babylon.js Large World：<https://doc.babylonjs.com/features/featuresDeepDive/scene/large_world>
- Three.js LICENSE：<https://github.com/mrdoob/three.js/blob/dev/LICENSE>
- Babylon.js LICENSE：<https://github.com/BabylonJS/Babylon.js/blob/master/license.md>
- Godot LICENSE：<https://github.com/godotengine/godot/blob/master/LICENSE.txt>

## 12. 逐项验收状态

### 12.1 A：游戏体验

A01～A09 全部保持 `not_assessed_by_playtest`。本轮没有可玩小世界、真人形成性试玩、主动行为记录或回访证据。协议 harness、JSON 世界数据和调试证据不能替代游戏性验收。

最小解除条件：先实现补充策划允许的简化 A 原型，以明确 MODEL 标签验证建设目标、健康世界的运行之美、空间价值、现场反馈、研究伙伴和再次进入动机；再按策划进行形成性试玩。A 模型不得冒充 B 的真实执行。

### 12.2 B：技术真实性

| ID | 状态 | 判定 |
|---|---|---|
| B01 | **通过（独立实验范围）** | 两类真实当前源码组件实际构建执行，8/8，版本/输入/输出/断言/哈希齐全 |
| B02 | **未通过** | 尚无正式游戏设备消费输出；只有渲染器无关观测数据 |
| B03 | **部分通过** | 选定发送/缓冲/TCP 适配范围区分六层；真实 Transport 和业务交付未执行 |
| B04 | **通过（当前交付物）** | 来源版本、执行主体、真实 TID、未采集时间、未知因果和替身均显式记录 |
| B05 | **未验证，且技术阶段不要求立即完成** | 没有 Input→Guest→Display→客户端真实/明确模型的正式纵切片闭环 |
| B06 | **通过（9 个样例）** | 未知、冲突、静态风险和未执行项均有登记与下一步 |

### 12.3 C：演进与工程

| ID | 状态 | 判定 |
|---|---|---|
| C01 | **通过（选定常量）** | 变更定位知识、实体、模型和证据；参考源码不变 |
| C02 | **通过（选定常量）** | 旧模型、旧结果、失效历史和 patch 均保留 |
| C03 | **通过（隔离 v2）** | 6/6 复验后才生成 world_v2；失败路径会保留未晋升报告 |
| C04 | **未完整验证** | harness 不依赖渲染/LLM，但持续游戏模型、暂停恢复和状态不丢失未测 |
| C05 | **未完整验证** | 尚无通用确定性、快照随机流、资源上限和错误诊断矩阵 |
| C06 | **部分满足** | 本地证据可追溯、参考目录只读；跨智能体共享权限和敏感数据流程未做完整实测 |

## 13. 关键未知与最小解除条件

| 未知/阻塞 | 当前证据 | 最小解除条件 |
|---|---|---|
| 通用 CTP 应用重组责任 | 限定静态范围未发现 serial 聚合表 | 协议负责人确认设计责任和真实消费者；再验证 serial、长度上限、超时/断连清理和背压 |
| 服务端 InBuffer 风险是否可触发 | 静态控制流风险，未运行 | 真实 InBuffer/Transport 输入首片、裸后续片、短帧和畸形长度；ASan 或可靠护栏；严格输出断言 |
| 真实 Qt `sigPacket` 交付 | 本轮未执行 | 在匹配 Qt/MOC/ModuleBus 的适用环境直接编译生产 Transport；空 QObject 替身不算 |
| 完整 Main/Input/Display 闭环 | 只有静态差异和局部真实组件证据 | 固定同一兼容版本，采集独立连接里程碑、Guest 输入效果和客户端显示交付；建立显式因果 ID |
| 跨 CTP/VDI/GTK 上线兼容 | 有结构对应和字段/生命周期差异；部署库归属未知 | 获取实际二进制哈希、构建版本和对端部署；逐字段线格式及运行对照，不拼接伪造链路 |
| Ontology 冲突 | 18 类静态登记 | 负责人逐项裁决真实消费者、目标模型和迁移；保留旧版本与冲突证据 |
| 引擎路线 | 只有官方资料和工程推断 | 完成 S0～S8 中适用的对照 Spike，再形成决策记录 |
| 个人认知 | 全部未评估 | 玩家自愿解释、预测、诊断、创造或真实实践证据；AI 不自动评分 |
| 完整 JSON Schema 校验 | 本机无 `jsonschema`，未安装 | 在用户批准的环境安装/提供运行时后执行；当前 65 项语义检查不能冒充 Schema 全量验证 |

## 14. 交付索引与复核结果

| 交付物 | 路径 |
|---|---|
| 工程基线 | `baseline/baseline.json` |
| 协议构建与执行 | `experiments/protocol/` |
| 协议独立复核 | `experiments/protocol/results/verification_report.json`，84/84 |
| 统一观测 Schema | `contracts/unified_observation.schema.json` |
| 实际观测世界 | `observations/protocol_world.json` |
| 认知覆盖登记 | `knowledge/coverage_registry.json`，9 个样例 |
| 隔离演进实验 | `experiments/evolution/results/evolution_report.json`，6/6 |
| 治理检查 | `reports/governance/protocol_sources_check.json` |
| 语义与追溯校验 | `reports/validation_report.json`，65/65 |
| 本报告 | `docs/GENESIS_FEASIBILITY_REPORT.md` |

`tools/validate_genesis_artifacts.py` 已检查实体/事件引用、唯一 ID、TID、时间、因果、三维认知覆盖、个人认知限制、源码哈希、演进历史和 Python 语法。最终 **65/65 通过，65 个检查名称唯一**。其中协议复核检查要求 84 项全部存在且通过；输出文件的 `protocol_verification` 字段记录所绑定 `verification_report.json` 的路径、SHA-256 和生成时间。

最终证据生成顺序固定为：先运行 `verify_protocol_results.py` 生成 84/84，再运行 `validate_genesis_artifacts.py` 生成 65/65；不得并行生成这对有依赖关系的报告，也不得脱离记录哈希单独解释“最终”。

完整 JSON Schema 运行时校验为 `not_run`，原因是本机未安装 `jsonschema`，本轮未擅自安装依赖。65 项自定义检查通过不能被改写为完整 Schema 校验通过。

## 15. 建议的下一步顺序

1. **先补 B02 最小桥，不建完整游戏**：让一个最简设备/场景消费 `protocol_world.json` 和真实帧证据，证明表现来自实际输出。
2. **并行做小规模 A 体验原型**：只验证建设动机、空间价值、健康世界和一位研究伙伴；明确 MODEL，不等真实 CTP 全链路。
3. **由协议负责人裁决重组责任**：在真实 Qt/Transport 环境验证首片、后续裸片和短帧，必要时启用 ASan；未裁决前不建设“已有通用重组器”的游戏叙事。
4. **按 Spike 门槛做引擎对照**：同一数据契约、同一小场景、同一负载和同一验收表；完成后再写决策记录，不预先锁定 Three.js/Babylon.js、Godot 或 Unity。
5. **A/B/C 汇合评审后再扩大纵切片**：任何一域失败都在本域返工，不通过新增城市、通道、NPC 或技术面板掩盖根本问题。

本轮最有价值的成果不是“画面已经像 CTP”，而是已经能把真实源码、真实字节、真实执行、适配器行为、静态风险、未知和个人认知分别保存并复验。这为后续小世界提供了可信起点，但不替代可玩性和正式业务闭环验证。
