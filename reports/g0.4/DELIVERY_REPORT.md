# CTP World · G0.4 第一批交付报告

- 阶段：远程观测研究室 · 最小业务闭环
- 默认入口：`http://127.0.0.1:8765`
- 技术功能结论：**当前自动化验收通过，可提交真人试玩**
- 产品体验结论：**尚未执行 G0.4 真人试玩，门禁未判定**

## 1. 启动与第一件事

在 `D:\prj\explorable-software` 执行：

```bash
npm install --ignore-scripts
npm run build
npm start
```

打开上述 loopback 地址。点击“云电脑终端”并连接远端观测站，待 Session、Main、Input、Display 就绪后点击“转到 45°”。观察 Guest 现场与客户端已交付画面的先后变化，再沿本次操作的因果时间线打开“源码导航”。

`npm run dev` 只启动 Vite，不会自动启动 Python 后端；完整试玩使用 `npm run build && npm start`。

## 2. 本批交付范围

- 一个明确目标：在工作室通过云电脑终端，让远端虚拟观测设备转到 45°，并收到客户端反馈。
- 共享业务身份与持续状态：工作室终端、远端设备、Session、Main/Input/Display、输入队列和显示交付由 Worker 驱动。
- 禁止本地回显：点击只接受操作意图；Guest 由输入消费改变，客户端由显示交付改变。
- 同一 `operation_id` 与 `causal_event_id` 串联接受、入队、Guest 消费/变化、显示生产/交付和客户端呈现。
- 双观测视图与三维投影：客户端和 Guest 的角度、revision、补光灯状态均来自 snapshot。
- 保存、刷新恢复和恢复后新操作；阅读源码、捕获、跟随和检视不改变正常业务状态。
- 默认隐藏旧经营与协议场景；“独立技术实验”与业务模式隔离。
- Source Navigator：真实源码只读片段、知识解释、版本/路径/符号/行号/SHA-256、复制路径和安全 VS Code 文件/行号链接。

## 3. 证据边界

| 类别 | 当前能证明什么 | 不能证明什么 |
|---|---|---|
| `simulation_model` | 明确模型策略下的业务状态、因果和显示交付闭环 | 生产 CTP 时序、真实云电脑连接或工业控制能力 |
| `static_source_inspection` | 登记版本源码文本、符号和行范围 | 这些函数已在同一次生产运行中形成完整调用链 |
| `real_component_execution` | 既有技术实验中选定真实 C++ 分片组件的执行结果 | 本批业务链使用真实 Transport、完整 Main/Input/Display 或生产业务重组 |

远端虚拟观测设备是游戏业务应用，不是 CTP 自带控制能力。建链、通道和显示的 tick 延迟是显式游戏模型策略，不是实测性能。VDI/GTK 当前只有有限文件检索，未与登记的 CTP 版本建立直接生产调用链。

Source Navigator 登记 6 个 G04 知识条目、14 个源码范围；真实 SDK Git 根为 `D:\prj\item\ctp\ctp_client\ctp_sdk_core`，会话实现为 `CCtpSession.cpp`。接口仅接受 `knowledge_id` 和 `source_id`，仓库/文件/符号白名单、路径约束与 SHA-256 漂移检查由后端执行；外部 IDE 只生成登记路径和起始行的 `vscode://file/...:line`，不执行命令。参考源码未修改。

## 4. 当前技术证据

| 验证项 | 结果 | 证据 |
|---|---:|---|
| 纯业务模型 | 80/80 | `tools/test_business_model.mjs` 实际输出 |
| Source Navigator 专项 | 11/11 | `tests/test_source_service.py` |
| 完整 Python | 32/32 | `python -m unittest discover -s tests -v` |
| G0.4 浏览器与录像验收 | 36/36 | `world_acceptance.json` |
| 非预期浏览器错误 | 0 | `world_acceptance.json` |
| 操作录像 | 16.56 秒；4,186,290 字节 | `g04-first-business-loop.webm` |

录像 SHA-256：

```text
e9e9523a5d58cd9f2a8151410ed2d76002555a9e21b6b81ef30169ec448a4061
```

浏览器解码成功并播放至 `ended`；4 倍速核验记录 414 个 presented frames、4 个 dropped frames。这只证明可读取和解码，不等于人工逐帧观看或产品体验通过。

截图：`business-entry.png`、`business-45-delivered.png`、`source-navigator.png`、`business-compact.png`。最终视觉复核确认远端设备已移到右侧面板之外，客户端与 Guest 的 45° 状态可区分；源码视图可见真实行号和 C++ 内容。长行使用代码区内部滚动，不代表所有平台排版均已验证。

### 实际红绿修复

- 初始隐藏旧场景后，动态标签、恢复建筑和历史货物仍可能重新可见；在动态渲染路径继续按模式约束。
- `onShowTechnical` 回调和 `business_action` 消息接线修正，避免技术入口和操作状态失效。
- 截图复核后调整设备/标签位置、源码滚动定位和目标完成布局。
- 浏览器采样曾把 Guest 已变化的样本误当点击瞬间；改为在暂停状态通过真实 Worker 消息确认无回显，再恢复正常 tick 验证中间状态，未放宽断言。

## 5. 未完成与独立历史结论

- 本批未接真实云电脑，未执行完整生产 CTP 业务链，未建立 VDI/GTK 直接生产调用关系。
- 尚未完成第二、第三批：真实业务消息与协议加工关联、自由探索/研究伙伴/知识迷雾扩展。
- G0.3 最新完整技术回归仍为 **57/59、failed**；本批完整 Python 32/32 不代表该问题已修复。
- G0.2、G0.3 产品体验均已由用户判定不通过；本批不能借新测试数量改写历史。
- 构建有大 chunk 警告；未借本批提前迁移引擎。
- Git 标签只是现场锚点，不是正式 release；产品状态以第 6 节为准。

## 公开镜像身份

本次提交前实际复核的 GitHub Pages 发布为 `g04-20261130T121815388Z-3daa35e245`，对应 gh-pages commit `a6653494444a8459b1e6dff6a453a57b2b31deb9`，发布验收 **39/39**。Edge 实测旧 TXT、新 HTML、业务源码和产品文档四类地址均无乱码。详见 `docs/PUBLIC_DEPLOYMENT.md`。

本次提交另外修正了嵌套阅读页的返回目录链接及生成器默认地址；这项后续修复只进入本地 Git 锚点，**未借本次 commit/tag 再次覆盖线上镜像**。

## 6. 真人试玩门禁

请玩家从默认入口独立尝试，不由 AI 代答：

1. 连接远端观测站并完成 45° 操作。
2. 解释客户端和 Guest 为什么可能暂时不同。
3. 找到本次操作事件并打开真实源码。
4. 区分模型事件、静态源码和真实组件运行证据。
5. 评价是否理解目标、能否独立走完、是否真正帮助理解 CTP、是否愿意继续探索。

只有玩家实际反馈可以决定本批产品体验是否通过。技术验证通过不等于“好玩”“清晰”或“愿意回访”。
