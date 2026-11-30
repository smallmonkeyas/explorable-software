# CTP World · G0.5a《雾溪谷远程勘察》试玩交付报告

- 阶段：G0.5 第一批 · 真正可玩的远程应用
- 默认试玩：`http://127.0.0.1:8765`
- G0.4 历史入口：`http://127.0.0.1:8765/?experience=g04`
- 基线 commit：`ca197cd9642ddc04070cf12169a5e8f6472f0967`（`g0.4-wip.1`）
- 当前身份：G0.5a 源码锚点以 Git 提交记录为准；公开发布身份以线上 `VERSION.txt` 和 `manifest.json` 为准，本文不硬编码自身提交哈希
- 技术结论：**G0.5a 自动化验收通过，可提交真人试玩**
- 产品结论：**`human_playtest = not_performed`，不判定好玩、清晰或愿意回访**
- 发布状态：GitHub Pages 公开入口为 `https://smallmonkeyas.github.io/explorable-software/play/`；每次实际 `release_id`、`gh-pages` commit 和验收结果由发布报告绑定

## 1. 启动与第一件事

在 `D:\prj\explorable-software` 执行：

```bash
npm install --ignore-scripts
npm run build
npm start
```

打开 `http://127.0.0.1:8765`。`npm start` 启动只绑定 loopback 的完整服务，同时提供 `dist/`、Source Navigator API 和隔离技术实验 API。`npm run dev` 只启动 Vite，不等于后端已经启动。

首次体验不需要阅读研发文档或填写协议参数：

1. 点击“启动云电脑并上车”，等待第一张远程图像。
2. 点击画面取得驾驶焦点；按住 `W/S` 前进/后退，按 `A/D` 转向。也可按住画面下方按钮。
3. 自主选择光苔洼或风蚀碑，靠近后按住 `Space` 调查；两处没有强制顺序。
4. 查看成果如何进入野外笔记、工作室样本架和谷地地图；两处记录会拼出旧勘察路线。
5. 展开“运行透视”，选择一次实际操作，查看输入、Guest 消费、Frame 生产/交付和 Client 上屏；可按需打开“相关源码与证据”或与林博士交谈。
6. `Esc` 只离开驾驶焦点，`P` 才显式暂停/恢复。阅读源码、切换视图和进入里世界不隐式暂停 Rover。

存档写入当前浏览器 localStorage。位图不写入存档；恢复后必须由 Guest 生成并交付新 Frame，已交付成果继续保留。世界只在活跃页面内运行，不是全天候服务器。

## 2. 本批实际交付

| 范围 | 实现与证据 |
|---|---|
| 可玩的远程应用 | 640×360 Guest 图像、连续驾驶、碰撞与边界、两处非强制调查目标、扫描中断、有效成果用途 |
| 独立 Guest | Worker 内 Rover 状态与 `OffscreenCanvas` 渲染；Client 不读取 Guest 实时位置绘制远程画面 |
| 有身份的 Frame | `session_id:frame:sequence`、revision、创建 tick、来源操作、宽高和格式元数据 |
| 真实模型图像交付 | 有界 Display 队列、背压记录、`ImageBitmap` 转移、Client `drawImage` 后独立上屏确认 |
| 输入生命周期 | `operation_id` 与 `gesture_id`；key down/up、repeat 抑制、blur、页面隐藏、离开和断开释放 |
| 持续世界 | `state.mode` 不再决定 Rover/G0.4 业务是否推进；观察不冻结正常业务 |
| 因果与边界 | Input/Display 多父 `causal_event_ids`；操作、事件、输入、Display 和关联 Frame 数量均有界 |
| 保存恢复 | 清 held 输入和旧位图驻留，保留成果及历史；恢复后生成新 Frame，并能继续驾驶与重连 |
| 工作室内外一致性 | 只有已交付发现进入样本架、野外笔记和路线结果；不是 Guest 发现后由 Client 直接发奖 |
| 历史兼容 | 默认 Rover；`?experience=g04` 显式打开旧观测闭环，再进入独立技术实验 |
| 最小按需研究 | 操作时间线、白名单静态源码、研究伙伴提示、隔离真实协议实验入口 |

主要实现文件：

- `game/rover_model.js`：Rover 业务、输入、显示、因果、成果和恢复模型。
- `game/rover_frame_renderer.js`：Worker 内实际图像生成与临时位图载荷管理。
- `game/rover_ui.js`：无信号、远程画面、驾驶、野外笔记和操作追踪。
- `game/world_worker.js`：持续调度、Display 交付和位图转移。
- `game/main.js`：实际 Client 上屏、上屏确认、工作室投影和历史体验切换。
- `game/ui.js`、`game/styles.css`、`index.html`：G0.5a 品牌、布局、小窗口和入口说明。
- `spikes/g05-remote-frame/`：先于正式实现验证的最小远程图像 Spike。

## 3. 真实性与证据边界

| 证据类别 | 本批能证明 | 本批不能证明 |
|---|---|---|
| `simulation_model` | 明确 tick 策略下的输入、Guest、Display、Frame、Client 和成果闭环 | 生产 CTP 状态机、真实网络时序或真实云电脑连接 |
| 浏览器运行事实 | 实际位图已交付并绘制、像素随操作变化、恢复后产生新 Frame、录像可解码 | 真人觉得好玩、所有 GPU/浏览器都流畅 |
| `static_source_inspection` | 登记版本源码文本、路径、符号、行号和 SHA-256 | Rover W 键已经过真实 CTP 全链运行，或静态函数已形成生产调用链 |
| `real_component_execution` | 独立实验中选定真实 C++ 分片组件及隔离变体执行 | Rover Session/Input/Display 使用生产 Transport、完整 Main/Input/Display 或真实业务重组 |

特别限制：

- 当前 Frame 是**未压缩模型图像**，`h264=false`、`production_ctp_video=false`；不得称为真实 CTP H.264。
- 探索车是 Guest 中的游戏应用，不是 CTP 原生工业控制能力，也不代表现实车辆或现实生物研究。
- 建链、输入服务、移动速度、扫描 tick 和显示交付延迟均为显式模型策略，不是生产性能测量。
- 当前源码按钮仍指向已登记的 Input 相关条目 `G04-K-INPUT-001`，尚未完成本次 W 键业务链的连续源码下钻；这属于 G0.5b。
- 独立真实协议实验不写 Rover Session、Input、Display、发现或收益，两种证据不得相互冒充。

## 4. 当前验证结果

| 验证项 | 当前结果 | 主要证据 |
|---|---:|---|
| 远程 Frame Spike | **11/11、passed** | `spike/spike_acceptance.json` |
| Rover 纯模型 | **15/15、passed** | `rover_model.json` |
| G0.5a 世界与录像 | **33/33、passed** | `world_acceptance.json` |
| G0.5a 公开静态专用采集 | **15/15、passed** | `public-expedition.json`；静态子路径、内部 API 请求 0、公开媒体解码 |
| G0.5a 非预期浏览器错误 | **0** | `world_acceptance.json` |
| G0.4 纯业务模型 | **80/80** | `../g0.4/business_acceptance.json` |
| G0.4 历史浏览器模式 | **36/36、passed** | `../g0.4/world_acceptance.json` |
| 完整 Python | **34/34** | `python -m unittest discover -s tests -v` |
| G0.3 综合世界当前复验 | **41/41、passed** | `../g0.3/world_acceptance.json` |
| G0.3 完整技术回归当前复验 | **67/67、passed** | `../g0.3/technical-regression/technical_regression.json` |
| 正式前端构建 | **成功** | `npm run build`；大 chunk 警告仍存在 |
| 真人 G0.5a 试玩 | **未执行** | 自动化不代答产品门禁 |

G0.5a 第 19 项曾失败于 5ms 定时器没有碰巧采到只持续一个 tick 的 Guest-only 状态。修复不是删除中间态要求，而是检查持久事件身份、因果与 tick 顺序：发现及其 Frame 生产必须先于交付，交付必须先于或同 tick 于上屏。完整复验后 33/33。

历史适配也经过真实红绿修复：G0.3/G0.4 测试显式进入 `?experience=g04`，G0.3 再进入技术实验；知识节点数量改为读取当前登记，而非硬编码旧数量 9。当前 67/67 只更新技术现状，不推翻 G0.3 真人否决。

### 4.1 源码与 Git 身份

三份 G0.5 报告均记录 commit、dirty、快照 SHA-256 和逐文件哈希：

| 报告 | Git commit | dirty | 源码快照 SHA-256 |
|---|---|---:|---|
| Spike | `ca197cd9642ddc04070cf12169a5e8f6472f0967` | true | `372a56f2ad333ba6929ba35a2ce6c7dbcb66e678e917b4ee3b382dffc4c57213` |
| Rover 模型 | 同上 | true | `462f1d32753328da35326219e51dba4ce9fc0855dc29cb8a35656a2649687992` |
| G0.5a 世界 | 同上 | true | `6bfa28eaa0653193894a91436d269995c861633bbe6ce43c7ca91022eae1a4fc` |

这些字段把报告绑定到证据生成时的源码字节和 Git 现场。后续创建提交不会改写历史报告中的 dirty 标记；当前提交与公开快照另由 `VERSION.txt` 和 `manifest.json` 绑定。外部 CTP、Ontology、VDI、GTK 仓库均保持只读；本轮没有修改生产 CTP，也没有把 CTP 源码治理检查冒充为游戏 JavaScript 验证。

### 4.2 截图与录像

最终截图已逐张目检：

- `g05a-entry.png`：新品牌、无信号和启动目标明确，无旧 G0.4 顶部品牌。
- `g05a-first-frame.png`：远程图像、Frame 身份、驾驶提示和操作按钮可见。
- `g05a-moss-delivered.png`：光苔洼成果、样本架更新和操作追踪可见。
- `g05a-route-complete.png`：两处成果和旧勘察路线完成状态可见。
- `g05a-compact.png`：1024×700 下远程图像、方向、Space、断开和伙伴按钮仍可见。

未发现明显遮挡、空白远程画面或关键按钮裁切；小字号信息密度和实际观感仍由真人评价，不以截图目检替代体验验收。

最终录像：`g05a-first-expedition.webm`

```text
bytes = 13264079
sha256 = 2043de8b3cf02f308a388ead8e4946b760ecd102d1211cf68d03fca4b9f31993
duration_s = 56.56
browser_decode_verified = true
browser_reached_ended = true
presented_frames = 1414
dropped_frames = 24
media_error = null
```

录像在浏览器以 4 倍速解码并播放至 `ended`。dropped frame 是核验播放统计，不等于源文件损坏，也不等于人工逐帧观看或无损逐帧校验。原始浏览器录像和失败诊断留在本地排除范围；上述主交付录像与五张截图是保留证据。

公开专用采集另行生成 `public-expedition.json`、三张 PNG 和 `public-expedition.webm`，结果 15/15、内部 API 请求 0、浏览器错误 0。公开录像为 19.88 秒、4,122,618 字节，SHA-256 为 `7fa8365503abe872e440dcd03ae2fb7cf55ef7d9c7d785cd5cdbf1cb4ab25309`。三张公开截图和五个录像代表帧已目检；首帧只有录制初始化空白，其余均为正常游戏或脱敏说明，未出现内部路径、源码原文或 IDE 画面。含内部 Source Navigator 的主交付录像不进入公开白名单。

## 5. 复核命令

先构建并运行完整服务，再顺序执行：

```bash
npm run build
npm start
```

另一个终端：

```bash
npm run test:g05spike
npm run test:rover
npm run test:g05
npm run test:business
python -m unittest discover -s tests -v
npm run test:g04
npm run test:g03
node tools/test_g03_technical_regression.mjs
```

不要让争用同一服务、存档或输出路径的浏览器脚本并行运行。每次以最新报告和源码快照为准，不沿用旧 PASS。

## 6. 尚未完成与风险

- G0.5a 真人试玩尚未执行；技术通过不等于愿意主动驾驶、理解成果或继续探索。
- G0.4 真人门禁同样尚未判定；G0.2/G0.3 产品否决保持有效。
- G0.5b 的消息实体空间、捕获/跟随/结构展开、连续源码下钻、真实 W 键源码链、跨仓库职责对应和 IDE 实际打开验证尚未完成。
- G0.5c 的对照实验、多层认知地图、未知研究保存、伙伴协作和跨仓库研究尚未完成。
- 公开版已加入显式白名单、脱敏静态知识和公开专用媒体；内部源码路径、源码原文、个人认知账本、后端健康轮询、任意文件读取、真实组件执行与 IDE 接口不进入公开静态体验。
- 旧 G0.4 快速重复补光的滞后 Client 状态问题仍保留；不能用 Rover 新链证明它已修复。
- 当前浏览器验收平均渲染帧耗时约 58.98ms，只描述本次环境；未验证真实 GPU、低端设备、多浏览器或长时间运行性能。
- 构建仍有 Vite 大 chunk 警告，不影响本次构建成功，但尚未做加载性能优化。

## 7. 真人试玩门禁

请玩家直接从默认入口独立尝试，AI 不引导出预设答案：

1. 进入后是否知道第一件事做什么，是否愿意主动启动和驾驶？
2. 不看本文，是否能完成至少一个自己选择的探索目标？
3. 是否理解调查成果在样本架、地图和旧路线中的用途？
4. 是否愿意继续去另一地点、自由勘察或追踪一次实际操作？
5. 画面、操控、延迟、反馈和小窗口是否仍有明显问题？
6. 运行透视是否帮助理解“操作为何不是本地立即回显”，还是反而打断体验？

只有真实玩家反馈能决定 G0.5a 产品体验是否通过。若核心体验仍不成立，应优先修正目标、空间、操控、反馈和成果，不以 G0.5b/c 功能数量或更多自动化掩盖失败。
