# Explorable Software / CTP World

这是一个从真实业务问题出发探索软件实现的游戏工作区。当前默认入口是 **G0.5a《雾溪谷远程勘察》**：在个人工作室启动云电脑，驾驶 Guest 中独立运行的虚拟探索车，自由调查光苔洼和风蚀碑，再按需追踪一次实际操作。

- **当前交付：**[G0.5a 试玩交付报告](reports/g0.5/DELIVERY_REPORT.md)与 [G0.5 纵切片设计](docs/G05_VERTICAL_SLICE_DESIGN.md)。
- **历史入口：**`http://127.0.0.1:8765/?experience=g04` 打开 [G0.4 远程观测闭环](reports/g0.4/DELIVERY_REPORT.md)；G0.3 独立技术实验从历史界面进入。
- **公开评审：**[GitHub Pages 文件目录](https://smallmonkeyas.github.io/explorable-software/review/INDEX.html)；[在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)；[发布手册](docs/PUBLIC_DEPLOYMENT.md)。当前公开版本与不可变 `release_id` 以 [VERSION.txt](https://smallmonkeyas.github.io/explorable-software/VERSION.txt) 为准。
- **历史基线：**[G0.2 交付报告](reports/g0.2/DELIVERY_REPORT.md)与 [G0.3 交付报告](reports/g0.3/DELIVERY_REPORT.md)。G0.2 自动化技术证据继续有效，但 G0.2、G0.3 产品体验均由用户明确判定不通过。
- **真人门禁：**G0.5a 技术功能验证已通过，真人产品体验尚未执行；G0.4 真人门禁也尚未判定。自动化测试、截图和录像均不能代替玩家结论。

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

## 启动 G0.5a 试玩版

在本工作区根目录执行：

```bash
npm install --ignore-scripts
npm run build
npm start
```

打开 **http://127.0.0.1:8765**。`npm start` 启动仅绑定 loopback 的 Python 服务，同时提供 `dist/` 静态世界、Source Navigator API 和独立技术实验的真实组件 API；不得把 `npm run dev` 当作已自动启动后端的完整服务。

- **默认试玩：**http://127.0.0.1:8765
- **G0.4 历史闭环：**http://127.0.0.1:8765/?experience=g04

### 第一次体验：先去一个自己选择的地点

1. 点击“启动云电脑并上车”，等待第一张由 Guest 生成、经 Display 交付并实际呈现到 Client 的图像。
2. 点击远程画面取得驾驶焦点；按住 **W/S** 前进或后退，按 **A/D** 转向，松开后经输入释放与显示交付停下。也可按住画面下方对应按钮。
3. 自由选择河湾旁的**光苔洼**或高处的**风蚀碑**；靠近后按住 **Space** 调查。地点没有强制顺序，也不必一次完成。
4. 已交付成果会进入野外笔记、工作室样本架和谷地地图；两处记录组合后补全旧勘察路线。可继续驾驶，不必退出会话。
5. 展开“运行透视”选择一次真实按键，查看输入、Guest 消费、Frame 生产/交付与 Client 上屏记录；可打开“相关源码与证据”或与林博士交谈。
6. **Esc** 离开驾驶焦点，**P** 才是显式暂停/恢复。切换视图和阅读源码不暂停 Rover；“进入里世界”打开的是隔离技术实验。

当前源码按钮提供已登记的 Input 相关静态源码，但**尚未形成这条 Rover W 键操作对应的真实 CTP 全链源码下钻**。探索车、Session、Input、Display 和 Frame 都是明确模型；未压缩 `ImageBitmap` 不是 H.264，也不是生产 CTP 视频链路。

存档保存在当前浏览器 localStorage，只保存有界元数据而不保存位图；恢复后 Guest 生成新 Frame，已交付成果保留。世界 Worker 只在活跃页面内运行，不是全天候服务器。

## 当前实测与证据

| 项目 | 当前结果 | 边界 |
|---|---:|---|
| G0.5 远程 Frame Spike | **11/11** | `simulation_model`；验证 Worker 图像、队列与 Client 上屏 |
| G0.5a Rover 纯模型 | **15/15** | 输入、因果、背压、成果、断开、恢复与有界历史 |
| G0.5a 浏览器与录像验收 | **33/33** | 含两个自主地点、持续世界、源码观察和恢复后新 Frame |
| G0.5a 非预期浏览器错误 | **0** | 当前验收报告 |
| G0.5a 操作录像 | **56.56 秒** | 浏览器解码并播放至 `ended`，不等于真人观看或验收 |
| G0.5a 公开静态专用采集 | **15/15** | 静态子路径、一次探索成果、脱敏知识说明、内部 API 请求 0、录像可解码 |
| G0.5a 真人产品试玩 | **未执行** | 不判定清晰、好玩或愿意回访 |
| G0.4 纯业务模型 / 历史浏览器模式 | **80/80；36/36** | 显式 `?experience=g04`，仍是 `simulation_model` |
| 完整 Python 测试 | **34/34** | 含 Source Navigator 专项 11/11、公开阅读/脱敏与版本白名单 6/6 |
| G0.3 完整技术回归 / 综合世界当前复验 | **67/67；41/41** | 当前技术结果；不推翻用户作出的产品体验不通过裁决 |

当前 G0.5a 权威入口为 `reports/g0.5/DELIVERY_REPORT.md` 和 `reports/g0.5/world_acceptance.json`。内部完整验收录像为 `reports/g0.5/g05a-first-expedition.webm`，13,264,079 字节，SHA-256 为 `2043de8b3cf02f308a388ead8e4946b760ecd102d1211cf68d03fca4b9f31993`。4 倍速解码核验记录 1,414 个 presented frames、24 个 dropped frames；这只证明文件可读取并播放至结尾，不等于人工逐帧观看或无损校验。

公开专用媒体为 `public-expedition-entry.png`、`public-expedition-finding.png`、`public-static-source.png` 和 `public-expedition.webm`。三张截图及录像的五个代表帧已目检；录像首帧存在录制初始化空白，随后为正常游戏与脱敏说明，没有内部路径、源码原文或 IDE 画面。公开录像 19.88 秒、4,122,618 字节，SHA-256 为 `7fa8365503abe872e440dcd03ae2fb7cf55ef7d9c7d785cd5cdbf1cb4ab25309`。

G0.5 三份关键报告均记录生成时的 `git_commit=ca197cd9642ddc04070cf12169a5e8f6472f0967`、`git_worktree_dirty=true`、源码快照 SHA-256 和逐文件哈希。dirty 是证据生成现场，不表示后续工作树一直处于该状态。当前 Spike、Rover 模型和世界验收快照分别为 `372a56f2ad333ba6929ba35a2ce6c7dbcb66e678e917b4ee3b382dffc4c57213`、`462f1d32753328da35326219e51dba4ce9fc0855dc29cb8a35656a2649687992`、`6bfa28eaa0653193894a91436d269995c861633bbe6ce43c7ca91022eae1a4fc`。

Source Navigator 只读取 `knowledge/source_catalog.json` 登记且 SHA-256 匹配的源码范围，证据类别是 `static_source_inspection`。它不接受客户端传入任意路径、行号或命令，也不证明这些源码已经组成一条经过生产运行验证的调用链。VDI/GTK 目前仅有有限检索，未与登记的 CTP 版本建立直接生产调用关系。

### 复核命令

先执行 `npm run build` 并保持 `npm start` 服务运行，再按顺序执行：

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
