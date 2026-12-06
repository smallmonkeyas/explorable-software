# Explorable Software / CTP World

这是一个从真实业务问题出发探索软件实现的游戏工作区。当前工作区版本为 **G0.6-A Project Aurora**：默认体验仍是《雾溪谷远程勘察》，也可通过 `?experience=aurora` 进入林间居所，与有自主目标和边界的成年研究员林澜共同生活，并从玩家自愿倾听的问题出发研究、创造“守候归档器”。Rover、Atlas、软件空间与历史入口继续保留。线上公开版本与不可变 `release_id` 始终以 `VERSION.txt` 为准，本地工作区状态不冒充已发布状态。

- **当前交付：**[G0.6-A Project Aurora 产品纠偏与最小纵切片](docs/AURORA_VERTICAL_SLICE.md)、[G0.5c-A Atlas 复用与 Session 设计](docs/G05C_ATLAS_REUSE_AND_SESSION_DESIGN.md)、[G0.5b 软件探索设计](docs/G05B_SOFTWARE_EXPLORATION_DESIGN.md)与 [G0.5 纵切片设计](docs/G05_VERTICAL_SLICE_DESIGN.md)。
- **历史入口：**`http://127.0.0.1:8765/?experience=g04` 打开 [G0.4 远程观测闭环](reports/g0.4/DELIVERY_REPORT.md)；G0.3 独立技术实验从历史界面进入。
- **公开评审：**[GitHub Pages 文件目录](https://smallmonkeyas.github.io/explorable-software/review/INDEX.html)；[在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)；[发布手册](docs/PUBLIC_DEPLOYMENT.md)。当前公开版本与不可变 `release_id` 以 [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt) 为准。
- **历史基线：**[G0.2 交付报告](reports/g0.2/DELIVERY_REPORT.md)与 [G0.3 交付报告](reports/g0.3/DELIVERY_REPORT.md)。G0.2 自动化技术证据继续有效，但 G0.2、G0.3 产品体验均由用户明确判定不通过。
- **真人门禁：**G0.5a 技术纵切片曾获得有条件通过；G0.6-A 的自动化、公开构建与模型实验不代表居所归属感、人物魅力或长期回访意愿已通过真人验证。真实 Guest Tool Executor、生产 CTP、V01–V14 与专项工程验收均未执行。G0.4 真人门禁也尚未判定。

## 公开评审镜像

GitHub Pages 镜像供外部评审方和智能体直接读取，不需要预开标签页或本地服务：

- **静态评审索引**（无 JavaScript，含全部原生链接）：https://smallmonkeyas.github.io/explorable-software/review/INDEX.html
- **白名单清单**（本次公开文件的路径、大小、SHA-256 与 URL）：https://smallmonkeyas.github.io/explorable-software/manifest.json
- **版本标识**：https://smallmonkeyas.github.io/explorable-software/VERSION.txt
- **发布完整性审计**（Git 跟踪但未发布的候选文件及排除原因）：https://smallmonkeyas.github.io/explorable-software/PUBLIC_AUDIT.json
- **在线游戏**：https://smallmonkeyas.github.io/explorable-software/play/

镜像与本地证据使用同一发布 ID（每次发布生成唯一 ID，见 VERSION.txt），只包含脱敏白名单快照，不公开内部 CTP、VDI、GTK 或 Ontology 内容。外部可复核自动化证据本身；真人试玩与生产运行结论仍以本工作区记录为准。镜像由 `tools/build_public_review.py` 生成，经非 JavaScript HTTP 验收全数通过后发布；发布与验收流程见 `docs/PUBLIC_DEPLOYMENT.md`。README 其他小节的相对链接（如 `reports/` 内部报告）以本工作区为准；在镜像上阅读时请以 manifest.json 列出的白名单为完整入口。

## 环境与依赖

- Windows；Python 3.13+；Node.js 22+；支持 WebGL2 的浏览器。
- 当前第一条业务闭环和 Source Navigator 不需要重新编译真实协议组件；进入独立技术实验并使用真实组件时，才需要已构建的协议桥 EXE。
- 真实协议组件构建使用本机 MSVC、CMake 与 Ninja，具体路径和版本见 `baseline/baseline.json`。
- 前端依赖版本由 `package-lock.json` 固定。可选的 Python 校验环境使用 `requirements.txt`，依赖只安装到项目隔离环境。

## 启动当前试玩版

在本工作区根目录执行：

```bash
npm install --ignore-scripts
npm run build
npm start
```

打开 **http://127.0.0.1:8765**。`npm start` 启动仅绑定 loopback 的 Python 服务，同时提供 `dist/` 静态世界、Source Navigator API 和独立技术实验的真实组件 API；不得把 `npm run dev` 当作已自动启动后端的完整服务。

- **默认 Rover 试玩：**http://127.0.0.1:8765
- **Aurora 林间居所：**http://127.0.0.1:8765/?experience=aurora
- **G0.4 历史闭环：**http://127.0.0.1:8765/?experience=g04

### Aurora 第一次体验：先生活，再决定是否研究

1. 打开 Aurora 入口后可直接喝茶、照料植物、调亮灯光或休息；这些生活互动不要求先完成研究。
2. 林澜会按照自己的日程阅读、养护植物、散步和泡茶，也可能主动邀请玩家。可以接受，也可以拒绝；她有自己的植物志目标和独处边界，玩家不能替她完成个人目标。
3. 自愿倾听她关于迟到应答与重复归档的烦恼后，可写下自己的假设并运行同一条合成虚拟时间线上的双策略实验。
4. 只有实际观察到朴素重放反例，才能安装“守候归档器”；居所书架会出现一篇绑定研究来源的植物志，既有运输与生产也会受到真实游戏规则影响。
5. 该实验是可执行假设模型，不是真实 Guest Tool Executor 或生产 CTP 验收；公开静态版不读取内部源码、文档身份或真实组件接口。

### 默认 Rover 体验：去一个自己选择的地点

1. 点击“启动云电脑并上车”，等待第一张由 Guest 生成、经 Display 交付并实际呈现到 Client 的图像。
2. 点击远程画面取得驾驶焦点；按住 **W/S** 前进或后退，按 **A/D** 转向，松开后经输入释放与显示交付停下。也可按住画面下方对应按钮。
3. 自由选择河湾旁的**光苔洼**或高处的**风蚀碑**；靠近后按住 **Space** 调查。地点没有强制顺序，也不必一次完成。
4. 已交付成果会进入野外笔记、工作室样本架和谷地地图；两处记录组合后补全旧勘察路线。可继续驾驶，不必退出会话。
5. 完成一次 W 后，可直接点击远程画面右下角的“潜入这次 W 的软件空间”，进入同一操作的三维空间；可跟随消息、按 F 或拖拽释放跟随、点击实体查看证据。进入协议工作台后可拆开三层货物、选择字段、比较 down/up 并连续查看精确源码；本地授权版可重跑固定 W 真实组件实验，公开版只提供归档和明确标记的模型对照。也可展开“运行透视”选择历史操作，使用原二维检视与源码入口。
6. 点击“CTP 疆域”打开只读 Project Atlas，查看 11 个登记区域、12 条关系和六类独立分母。Tab、方向键、Home/End 可选择区域；知识按钮进入既有 Source Navigator，第一次 **Esc** 返回 Atlas，第二次返回 Rover。六类数量不是全项目完备清单，也不产生掌握百分比。
7. **Esc** 离开驾驶焦点或返回 Rover，**P** 才是显式暂停/恢复。切换视图、Atlas、空间探索和阅读源码不暂停 Rover；“进入里世界”打开的是隔离技术实验。

当前源码按钮按所选 Rover 操作进入已登记的 Session、Input、Display 或业务知识；当前条目绑定游戏实现哈希，静态源码参照按原生 CTP 与 VDI/GTK 基线分别整理。**这些证据尚未形成生产端到端运行轨迹**。探索车、Session、Input、Display 和 Frame 都是明确模型；未压缩 `ImageBitmap` 不是 H.264，也不是生产 CTP 视频链路。

存档保存在当前浏览器 localStorage，只保存有界元数据而不保存位图；恢复后 Guest 生成新 Frame，已交付成果保留。世界 Worker 只在活跃页面内运行，不是全天候服务器。

## 当前实测与证据

| 项目 | 当前结果 | 边界 |
|---|---:|---|
| Aurora 纯模型 / 原生模块 Worker | **8/8；12/12** | 生活、NPC 自主目标与边界、研究、创造、恢复和共享 tick |
| Aurora 本地 / 公开静态完整纵切片 | **19/19；20/20** | 公开路径内部 API、源码正文与真实组件请求均为 0 |
| Aurora 公开录像 | **23.72 秒，播放至 ended** | 1440×900，593 个 presented frames；不等于真人观看或试玩 |
| Aurora 真实工程与真人产品验证 | **未执行** | 不宣称 Guest Tool Executor、生产 CTP、V01–V14、人物魅力或长期吸引力通过 |
| G0.5 远程 Frame Spike | **11/11** | `simulation_model`；验证 Worker 图像、队列与 Client 上屏 |
| Rover 纯模型保留回归 | **15/15** | 输入、因果、背压、成果、断开、恢复与有界历史 |
| G0.5a 浏览器与录像保留验收 | **33/33** | 含两个自主地点、持续世界、源码观察和恢复后新 Frame |
| G0.5a 非预期浏览器错误 | **0** | 当前验收报告 |
| G0.5a 操作录像 | **47.44 秒** | 当前构建重新采集，浏览器解码并播放至 `ended`，不等于真人观看或验收 |
| G0.5b 公开静态专用采集 | **15/15** | 静态子路径、一次探索成果、脱敏知识说明、内部 API 请求 0、录像可解码 |
| G0.5b 模型风险同集红绿回归 | **8/9 → 9/9** | 仅满载恢复项由红转绿，其余八项保持通过 |
| G0.5b 真实 Worker / 浏览器风险回归 | **3/3；32/32** | 容量分类、自主恢复、同 gesture 重试及显示边界 |
| G0.5b.2 空间/协议模型与本地完整路径 | **11/11；41/41** | 实测布局拆解、真实货物迁移、连续源码、真实重跑与布局拒绝 |
| G0.5b.2 公开静态完整路径 | **38/38** | 内部 API、真实组件请求和非预期浏览器错误均为 0；模型实验明确标记 |
| 局部真实 C++ 输入缓冲归档与新实验 | **38/38；38/38** | `real_component`；不是 InputModule、网络、Guest 或生产端到端 |
| W 固定场景重跑服务专项与真实集成 | **13/13** | 严格请求、独立存证、并发隔离、布局/字节校验和 loopback 边界 |
| G0.5b.2 输入研究本地 / 公开完整路径 | **21/21；22/22** | 真实键盘、双策略对照、记录恢复；公开内部 API 与源码正文请求为 0 |
| G0.5b.2 输入研究录像解码 | **2/2 播放至 ended** | 解码与抽帧目检不等于真人观看或产品验收 |
| G0.5c-A Atlas 本地 / 公开完整路径 | **16/16；16/16** | 同一 Worker、持续 tick、遮挡呈现、键盘/焦点、Source Navigator 与网络边界 |
| G0.5c-A Atlas 公开录像解码 | **1/1 播放至 ended** | 绑定当前 WebM 字节、尺寸、时长和解码帧数 |
| G0.5c-A 六类独立登记分母 | **14 / 10 / 8 / 4 / 2 / 11** | 组件、业务能力、协议消息、进程/线程、跨进程关系、研究问题；不可相加 |
| G0.5c-A 真人产品试玩 | **未执行** | 不判定清晰、好玩或愿意回访 |
| G0.4 纯业务模型 / 历史浏览器模式 | **80/80；36/36** | 显式 `?experience=g04`，仍是 `simulation_model` |
| 完整 Python 测试 | **61/61** | 含 Atlas 登记/投影、Source Navigator、模型漂移、公开白名单与证据安全门禁 |
| G0.3 完整技术回归 / 综合世界当前复验 | **67/67；41/41** | 历史技术结果；不推翻用户作出的产品体验不通过裁决 |

当前 G0.6-A 设计入口为 `docs/AURORA_VERTICAL_SLICE.md`；G0.5c-A 设计入口为 `docs/G05C_ATLAS_REUSE_AND_SESSION_DESIGN.md`；G0.5b 设计入口为 `docs/G05B_SOFTWARE_EXPLORATION_DESIGN.md` 和 `docs/G05B_CTP_W_INPUT_CHAIN.md`；G0.5a 保留验收入口为 `reports/g0.5/DELIVERY_REPORT.md` 和 `reports/g0.5/world_acceptance.json`。当前内部完整验收录像及其 SHA-256、时长、解码帧数和 `ended` 结果以 `reports/g0.5/world_acceptance.json` 为准；文件可读取并播放至结尾不等于人工逐帧观看、无损校验或真人验收。

公开专用媒体为 `public-expedition-entry.png`、`public-expedition-finding.png`、`public-static-source.png` 和 `public-expedition.webm`。本轮三张截图及浏览器实际解码的六个录像代表帧已检查；首帧存在录制初始化空白，随后为正常游戏与脱敏说明，没有内部路径、源码原文或 IDE 画面。公开录像 17.56 秒、4,017,816 字节，SHA-256 为 `c9c8e00129716ffde08f7776888d4cb8124cac1445f2ceae7b3ddc0bc91b81bb`。

证据报告保留各自生成时的 commit、dirty 状态、源码快照 SHA-256 和逐文件哈希。历史报告不会回写或伪装生成现场；当前发布清单单独记录发布时的源码 commit 与 dirty 状态，是否已发布以及具体 release ID 只以 `VERSION.txt` 和 `manifest.json` 为准。

Source Navigator 只读取 `knowledge/source_catalog.json` 登记且 SHA-256 匹配的源码范围，证据类别是 `static_source_inspection`。当前 Rover 条目还绑定游戏实现文件和必要符号，漂移时显式返回 `409 stale_model`。原生 CTP 与 VDI/GTK 静态链分别核查，不拼接成未经验证的生产链；所有静态证据都不证明真实客户端到 Guest、显示再回到客户端的端到端运行。

### 复核命令

先执行 `npm run build` 并保持 `npm start` 服务运行，再按顺序执行：

```bash
npm run test:aurora:model
npm run test:aurora:world
npm run test:aurora:browser
npm run test:g05spike
npm run test:rover
npm run test:g05
npm run test:g05c:atlas
npm run test:g05c:atlas-public
PUBLIC_STATIC=1 GAME_URL=http://127.0.0.1:8765 npm run test:aurora:browser -- --public
npm run test:business
python tools/test_python_regression.py
npm run test:g04
npm run test:g03
node tools/test_g03_technical_regression.mjs
```

G0.5 验收分别写入 `reports/g0.5/` 与 `reports/g0.5/spike/`。不要并行运行会争用同一服务、浏览器存档或输出文件的验收脚本；失败应保留本轮报告，不能沿用陈旧 PASS。G0.3/G0.4 浏览器脚本会显式进入历史入口，不能省略这一步来断言旧功能损坏。

G0.1/G0.2 历史证据仍可按原顺序复核：

```bash
python tools/verify_protocol_results.py
python tools/run_evolution_experiment.py
.venv/Scripts/python.exe tools/validate_genesis_artifacts.py
python tools/run_g02_delivery_checks.py
```

历史正式结果包括协议复核 84/84、隔离演进 6/6、Schema 与交付语义 74/74、G0.2 浏览器世界 49/49 和完整交付链 10/10。G0.2 的权威证据只以 `reports/g0.2/evidence_manifest.json` 指向的归档根为准。

资产来源与第三方许可见 `reports/g0.3/ASSET_LICENSES.md`；历史技术、体验与视觉审核见 `reports/g0.3/reviews/`。

## 目录

- `game/`：Three.js 主世界、Worker、HUD、建设、NPC 与存档交互。
- `backend/`：仅绑定 loopback 的真实执行 HTTP 服务。
- `docs/`：产品宪章、游戏设计和阶段报告。
- `contracts/`：统一观测契约。
- `experiments/`：真实协议组件 Harness、执行结果与隔离演进。
- `knowledge/`：工程知识、世界实现、个人认知三本账。
- `observations/`：历史证据与回放数据，不是实时事件流。
- `tools/`：采集、构建、复核与转换工具。
- `reports/`：验证、治理和独立审核证据。

## 只读边界

所有参考 CTP、Ontology、VDI、GTK 工程均不修改。隔离变体只存在于本工作区，不能描述为当前生产 CTP。游戏是否有趣、是否愿意回访，以及个人认知覆盖，必须由真实玩家判断。
