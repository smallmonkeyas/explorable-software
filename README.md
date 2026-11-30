# Explorable Software / CTP World

这是一个从真实业务问题出发探索软件实现的游戏工作区。当前默认入口是 **G0.4《远程观测研究室》**：在工作室操作云电脑终端，让远端虚拟观测设备转到指定角度，再沿同一次操作查看业务因果链和经过版本校验的真实 CTP 源码。

- **当前入口：**[G0.4 第一批交付报告](reports/g0.4/DELIVERY_REPORT.md)。
- **公开评审：**[GitHub Pages 文件目录](https://smallmonkeyas.github.io/explorable-software/review/INDEX.html)；[在线游戏](https://smallmonkeyas.github.io/explorable-software/play/)；[发布手册](docs/PUBLIC_DEPLOYMENT.md)。
- **产品方向：**[G0.4 产品方向纠正](docs/G04_PRODUCT_CORRECTION.md)。
- **历史基线：**[G0.2 交付报告](reports/g0.2/DELIVERY_REPORT.md)与 [G0.3 交付报告](reports/g0.3/DELIVERY_REPORT.md)。G0.2 自动化技术证据继续有效，但 G0.2、G0.3 产品体验均由用户明确判定不通过。
- **真人门禁：**G0.4 第一批技术功能验证已通过，真人产品体验尚未执行、尚未判定。自动化测试和录像不能代替这项结论。

## 公开评审镜像

GitHub Pages 镜像供外部评审方和智能体直接读取，不需要预开标签页或本地服务：

- **静态评审索引**（无 JavaScript，含全部原生链接）：https://smallmonkeyas.github.io/explorable-software/review/INDEX.html
- **白名单清单**（32 个文件的路径、大小、SHA-256 与 URL）：https://smallmonkeyas.github.io/explorable-software/manifest.json
- **版本标识**：https://smallmonkeyas.github.io/explorable-software/VERSION.txt
- **发布完整性审计**（Git 跟踪但未发布的候选文件及排除原因）：https://smallmonkeyas.github.io/explorable-software/PUBLIC_AUDIT.json
- **在线游戏**：https://smallmonkeyas.github.io/explorable-software/play/

镜像与本地证据使用同一发布 ID（每次发布生成唯一 ID，见 VERSION.txt），只包含脱敏白名单快照，不公开内部 CTP、VDI、GTK 或 Ontology 内容。外部可复核自动化证据本身；真人试玩与生产运行结论仍以本工作区记录为准。镜像由 `tools/build_public_review.py` 生成，经非 JavaScript HTTP 验收全数通过后发布；发布与验收流程见 `docs/PUBLIC_DEPLOYMENT.md`。README 其他小节的相对链接（如 `reports/` 内部报告）以本工作区为准；在镜像上阅读时请以 manifest.json 列出的白名单为完整入口。

## 环境与依赖

- Windows；Python 3.13+；Node.js 22+；支持 WebGL2 的浏览器。
- 当前第一条业务闭环和 Source Navigator 不需要重新编译真实协议组件；进入独立技术实验并使用真实组件时，才需要已构建的协议桥 EXE。
- 真实协议组件构建使用本机 MSVC、CMake 与 Ninja，具体路径和版本见 `baseline/baseline.json`。
- 前端依赖版本由 `package-lock.json` 固定。可选的 Python 校验环境使用 `requirements.txt`，依赖只安装到项目隔离环境。

## 启动 G0.4 试玩版

在本工作区根目录执行：

```bash
npm install --ignore-scripts
npm run build
npm start
```

打开 **http://127.0.0.1:8765**。`npm start` 启动仅绑定 loopback 的 Python 服务，同时提供 `dist/` 静态世界、Source Navigator API 和技术实验的真实组件 API；不得把 `npm run dev` 当作已自动启动后端的完整服务。

### 第一次体验：只完成一条真实业务目标

1. 打开“云电脑终端”，点击“连接远端观测站”，等待 Session、Main、Input、Display 就绪。
2. 点击“转到 45°”。左侧是客户端**已交付画面**，右侧是 Guest **现场诊断**；点击接受时不会直接改写客户端画面。
3. 观察 Guest 先变化、显示交付后客户端才更新，以及同一次 `operation_id` 的因果时间线。
4. 点击“源码导航”，查看本次业务相关的真实 CTP 文件、版本、路径、符号和行号。可切换其他知识条目，或复制路径/尝试在 VS Code 中打开。
5. 尝试解释“为什么点击后两边可能暂时不同”，以及“模型事件与真实 CTP 运行证据有什么区别”。游戏内模型不是 CTP 自带工业控制能力。
6. 如需旧协议加工实验，点击“独立技术实验”；它与当前远程观测业务状态隔离，可随时返回。

业务状态由 Worker 持续 tick 推进；阅读源码、捕获、跟随和检视不暂停或改写业务。存档保存在当前浏览器 localStorage。业务页面只在活跃页面内运行，不是全天候服务器。

## 当前实测与证据

| 项目 | 当前结果 | 边界 |
|---|---:|---|
| G0.4 纯业务模型 | **80/80** | `simulation_model`，不是生产 CTP 运行 |
| G0.4 浏览器与录像验收 | **36/36** | 含 Worker、三维投影、保存恢复和 Source Navigator |
| 完整 Python 测试 | **32/32** | 含 Source Navigator 专项 11/11、公开阅读编码与导航 4/4 |
| G0.4 非预期浏览器错误 | **0** | 当前验收报告 |
| G0.4 操作录像 | **16.56 秒** | 浏览器解码并播放至 `ended`，不等于真人观看或验收 |
| G0.4 真人产品试玩 | **未执行** | 不判定清晰、好玩或愿意回访 |
| G0.3 最新完整技术回归 | **57/59，failed** | 历史问题尚未修复；不能用当前 Python 结果替代 |
| G0.3 综合世界验收 | **41/41，历史证据** | 不推翻用户作出的产品体验不通过裁决 |

当前 G0.4 证据入口为 `reports/g0.4/world_acceptance.json` 和 `reports/g0.4/DELIVERY_REPORT.md`。录像为 `reports/g0.4/g04-first-business-loop.webm`，SHA-256 为 `e9e9523a5d58cd9f2a8151410ed2d76002555a9e21b6b81ef30169ec448a4061`。浏览器播放到结尾只证明文件可连续读取和解码；4 倍速核验的 dropped frame 统计不等于源文件损坏。

Source Navigator 只读取 `knowledge/source_catalog.json` 登记且 SHA-256 匹配的源码范围，证据类别是 `static_source_inspection`。它不接受客户端传入任意路径、行号或命令，也不证明这些源码已经组成一条经过生产运行验证的调用链。VDI/GTK 目前仅有有限检索，未与登记的 CTP 版本建立直接生产调用关系。

### 复核命令

保持本地服务运行，按顺序执行：

```bash
npm run build
npm run test:business
python -m unittest discover -s tests -v
npm run test:g04
```

浏览器验收会写入 `reports/g0.4/`。不要并行运行会争用同一服务、浏览器存档或输出文件的验收脚本；失败应保留本轮报告，不能沿用陈旧 PASS。

G0.3 的历史复核脚本为 `node tools/test_g03_technical_regression.mjs`、`npm run test:g03` 和 `node tools/diagnose_g03_experience.mjs`。其最新完整技术回归仍为 57/59、failed。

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
