# G0.5b 最小真实 C++ W 键 down/up 组件实验

## 结论

- **real_component：PASS（限定边界）**。实际编译并执行了客户端原生 `CCtpMsgOutBuffer.cpp`、公共 `CtpMsgcKeyDown/CtpMsgcKeyUp` 与协议头，down/up 共 38 项运行时断言全部通过，进程退出码为 0。
- **InputModule：未执行**。W 的 `CTPKBD_W=17`、down `0x11`、up `0x91` 仅为 `static_source_inspection`，不是本实验由真实 `InputModule::HandleKeyboardEvent` 生成的结果。
- **网络与生产端到端：未执行、未证明**。Proxy 帧来自直接调用真实 `CCtpMsgOutBuffer::AddProxyHeader`，不是 `CCtpChannel::SendMsgToServerByProxy` 或 socket 收包轨迹。

## 1. 源码身份与只读保护

治理绑定：`GOV=D:/prj/item/ontology/ctp-engineering`，`CTP=D:/prj/item/ctp`。实验落点仅为 `D:/prj/explorable-software/experiments/g05b_input/`。

### 客户端 SDK

- Git 根：`D:/prj/item/ctp/ctp_client/ctp_sdk_core`
- HEAD：`9670afb2717647bd8252e0edaaab70ccf72ea8a8`
- 实验前后 `git status --short` 均为空。

| 实际文件（相对 SDK 根） | 用途 | 实际工作区 SHA-256 |
|---|---|---|
| `src/modules/input_module/InputModule.cpp` | 仅静态检查 | `a0455a870f7cc10ab095ce888ee825b9030053afc1a3edad92769f2e9dcdbd79` |
| `src/modules/input_module/InputModule.h` | 仅静态检查 | `26229f6ff0a4fd6bf56c68104bfee47c9e33ecb0d87a6e60675693ff70755e92` |
| `src/framework/CCtpChannel.h` | 仅静态检查发送接口 | `fe5b737f3f243282380542612dae5598419792813bb01e6e92edbafb52782473` |
| `src/framework/CCtpChannel.cpp` | 仅静态检查发送实现 | `3c5d058f9dedd01b301dda6e48e69c218d8f7d54f867ef41e00b7b983f57427b` |
| `src/framework/CCtpMsgOutBuffer.cpp` | **实际编译执行** | `5563d6d587dbd65738f3c9138dff2e1705870691fbb41adfd64ea99b3ffeb246` |
| `src/framework/CCtpMsgOutBuffer.h` | 实际包含 | `66c7d4584e71c367d1de0a786b183dd13c6fda6335c452727decd9598831ee45` |

### 公共协议 `ctp_common`

- Git 根：`D:/prj/item/ctp/ctp_common`
- HEAD：`15bad086dc3d73735c219876c8fa1037967846ac`
- 实验前后均存在用户已有的**已暂存**改动：`M  protocol/ctp/enums.h`、`M  protocol/ctp/message.h`；未暂存 diff 为空。HEAD 不能单独复现本次输入，以下哈希绑定实际读取的工作区文件；本实验未修改、暂存或回滚它们。

| 实际文件（相对 `ctp_common` 根） | 实际工作区 SHA-256 |
|---|---|
| `protocol/ctp/message.h` | `30bf47fda20361a749c427c64a92b50d685b32b92f2476b1387ab8798317f588` |
| `protocol/ctp/enums.h` | `4a449d04da90dc6bd765314b48445c421aa8d536ee86d8ffc8315076b59df99e` |
| `protocol/ctp/protocol.h` | `01194965c388cfec95d50df744bff60ccc0e024fc769463b1accc65a6d94fec5` |
| `protocol/ctp/types.h` | `bd284c3a7b07b0c10de68a40aff05975e75322221f20c9e0187528224b120ac5` |
| `protocol/ctp/vd_agent_msg.h` | `9ae00d7ff167482077eb178a4f3dad21016391eeb2653c1ade407bec29029c13` |
| `protocol/ctp/start-packed.h` | `62905c8f5e7c96ad89d3c97da14b80078c6765cdc4c7f99731f9b51fc3cf83c8` |
| `protocol/ctp/end-packed.h` | `90bb81721692b004eddf18b6a82c81df1af1e16f09ac8e52e667194a1174e815` |
| `utils/logutils/include/CtpLog.h` | `63720a3926262ceaac7ee8a723c259d0d87597189e0e6910316033d24b352a18` |
| `utils/API_EXPORT_TEMPLATE.h` | `8c230f413400e69bebba85aca8df89a9da2fb96a586dd4a8d6adf135bff2352d` |

## 2. 组件边界选择

只读检查了 SDK 根/`src`/`gtest_tests` 的 CMake、`InputModule` 构造与初始化、`CCtpInputChannel`、`CCtpChannel` 和现有 `inputmodule_unittest.cpp`。

不直接实例化 `InputModule` 的原因：

1. 构造函数与 `SetInputChannel` 是 private；正常注入依赖 session/channel 创建回调。
2. 成员静态类型为具体 `CCtpInputChannel *`，而 `CCtpChannel::SendMsgToServerByProxy` 在 `CCtpChannel.h:121` **不是 virtual**。简单 fake subclass 无法截获经该基类指针发出的消息。
3. 真实发送路径继续依赖 channel 状态、`TcpSocket`、配置与框架对象图；现有 input gtest 是连接真实环境的场景测试，不是可控输出捕获夹具。为本实验修改生产接口或模拟对象布局都不符合最小、真实、只读边界。

因此实际执行边界缩小为：

- 真实公共 `CtpMsgcKeyDown/CtpMsgcKeyUp`、枚举和 packed 头；
- 真实客户端 `CCtpMsgOutBuffer::CreateCtpMsgOutBuffer/Get*` 与 `AddProxyHeader`；
- 本地 `main.cpp` 仅组装 W 的静态预期 payload 并检查真实组件输出，没有复制 `InputModule` 映射函数；
- 本地 `log_stub.cpp` 只替换两个日志函数为空实现，避免引入日志 DLL/Boost；协议、序列号、缓冲区和 Proxy 逻辑均来自真实源码。所有级别的真实日志（包括 ERROR）在该边界不可见，harness 的 nullptr/context 输出是失败诊断。

静态事实锚点：`InputModule.h:18-38` 的顺序枚举推出 `CTPKBD_W=17`；`InputModule.cpp:637-643` 定义普通键 make/break，`:667-688` 初始化 W，`:240-258` 构造 down/up。公共布局位于 `message.h:50-58`、`protocol.h:137-149`；消息类型位于 `enums.h:594-595`，`PROXY_HEAD_CMD_DATA=0x0a` 位于 `enums.h:720`。这些行号与上表实际文件 SHA-256 共同绑定。

## 3. 构建与执行

- 编译器：MSVC `19.44.35229.0`，工具集 `14.44.35207`，x64 Debug。
- CMake：`3.31.6-msvc6`；生成器 Ninja；C++17，`/W4 /permissive- /utf-8`。
- 可复现入口：`run.cmd`，其中包含完整 configure、build、run 命令及已核实的 Windows SDK `10.0.26100.0` 路径。

```bash
MSYS_NO_PATHCONV=1 cmd.exe /d /c D:/prj/explorable-software/experiments/g05b_input/run.cmd
```

最终连续 configure、build、run **均退出 0**；另行直接执行 `build-ninja/g05b_input.exe` 也退出 0。最终输出为 `RESULT failures=0 status=PASS`。只有 `build-ninja/` 是有效产物目录；`build/` 保留首次 VS 生成器失败诊断，不作为 PASS 证据。工具链与 SDK 路径是本机固定值，换机需调整 `run.cmd`，不声称可移植。

环境诊断：最初 VS 生成器未找到编译器；改用 vcvars + Ninja 后，沙箱阻止 vcvars 内的 `reg.exe` 查询，导致 SDK 工具/库路径缺失，且默认中文代码页使参考头注释解析失败。`run.cmd` 显式设置已确认存在的 SDK bin/include/lib，并添加 `/utf-8` 后成功。最终运行仍会显示 vcvars 内部的 `reg.exe` 拦截诊断；未单独重试或替代查询该程序。参考实现仍报告既有 `C4267`（`size_t` 到 `uint32_t`）和 `C4189` 警告，本实验未改生产源码消除它们。

## 4. 实测布局与消息

以下为本机 x64 小端执行结果；`serial` 是该进程内真实静态原子计数器从 1 开始的值，不代表跨进程全局序列。

| 类型 | sizeof | 字段 offset |
|---|---:|---|
| `CtpMsgcKeyDown` | 4 | `code=0` |
| `CtpMsgcKeyUp` | 4 | `code=0` |
| `CtpDataHeader` | 19 | `serial=0, type=8, size=10, sub_list=14, is_encrypted=18` |
| `ProxyProtolHeader` | 4 | `cmd=0, id=1, data_len=2` |

| 事件 | type | serial | body size | 未加 Proxy 的 data size | payload hex |
|---|---:|---:|---:|---:|---|
| down | 101 | 1 | 4 | 23 | `11 00 00 00` |
| up | 102 | 2 | 4 | 23 | `91 00 00 00` |

未加 Proxy 的完整应用消息（19 字节 `CtpDataHeader` + 4 字节 payload）：

```text
down: 01 00 00 00 00 00 00 00 65 00 04 00 00 00 00 00 00 00 00 11 00 00 00
up:   02 00 00 00 00 00 00 00 66 00 04 00 00 00 00 00 00 00 00 91 00 00 00
```

直接执行真实 `AddProxyHeader(PROXY_HEAD_CMD_DATA, 7, 23)` 后，两者均为 `cmd=10 (0x0a)`、测试指定的 `id=7`、`data_len=23`、`frame_size=27`；CTP type/serial/size 保持不变，且 Proxy body 与添加前的完整应用消息逐字节一致。重复添加 Proxy 均按真实实现返回 false。

```text
down: 0a 07 17 00 01 00 00 00 00 00 00 00 65 00 04 00 00 00 00 00 00 00 00 11 00 00 00
up:   0a 07 17 00 02 00 00 00 00 00 00 00 66 00 04 00 00 00 00 00 00 00 00 91 00 00 00
```

## 5. 新增文件与复核范围

- `CMakeLists.txt`：只构建本地 harness、日志 stub 和外部真实 `CCtpMsgOutBuffer.cpp`。
- `main.cpp`：布局、应用消息、payload、Proxy 字段与字节保持断言。
- `log_stub.cpp`：仅日志空实现。
- `run.cmd`：固定工具链和复现命令。
- `RESULT.md`：本报告。
- `build-ninja/g05b_input.exe`：本次实际运行产物。

治理查询覆盖了 SDK 的 draft `CTP-ARCH-018`，以及公共协议的 GOV/ARCH/PROTO/STYLE/PROC 规则；人工核对了真实消费者、target、非虚发送接口、CMake、packed 布局和只读依赖方向。没有 CTP 生产文件变更，故无生产 diff 可供中央增量 `check`；实际验证是上述真实 configure/build/run，不把文本扫描称为编译通过。

OpenCode `glm-5.3-flash` 只读旁路审核已完成。其外部参考目录读取被权限规则拒绝，因此其基于其他隔离副本的推断**不采作本实验事实来源**；主执行者已直接回核上述真实源码和运行输出。采纳并补齐了静态行号/哈希锚点、日志 stub 边界、小端标注、失败 build 目录说明及 harness 参数简化。未采纳运行时 CMake 哈希注入（报告已绑定实际哈希）和删除失败目录（保留阴性诊断）；其“上线”措辞不适用于本非生产实验。

## 6. 明确未证明项

- 未运行真实 `InputModule::HandleKeyboardEvent`，未证明 OS W 事件到 `CTPKBD_W` 的动态映射；`0x11/0x91` 是静态预期输入。
- 未运行 `CCtpChannel::SendMsgToServerByProxy`、`TcpSocket::Send`、CAG 或服务端；Proxy `id=7` 是测试值，不是真实连接分配值。
- 未证明生产客户端到服务端的 W down/up 端到端业务，也未做服务端重组。
- 未做拆包、非法大小、断线或并发实验；它们不属于当前固定 4 字节 W 消息缓冲区边界。
- 结果仅绑定上述 Windows/x64 工具链和两个仓库的实际文件哈希，尤其不能仅用干净的 `ctp_common` HEAD 重放当前 dirty 协议输入。
