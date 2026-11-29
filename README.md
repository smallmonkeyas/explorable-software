# Explorable Software / CTP World

这是一个把真实 CTP C++ 组件、可持续运行的小世界、研究交互与受控工程演进连接起来的独立实验工作区。当前试玩版本是 **G0.3《协议运输港》**：聚焦真实协议加工、货物捕获与拆解、MODEL 运输交付和创造建设。

- **当前入口：**[G0.3 试玩交付报告](reports/g0.3/DELIVERY_REPORT.md)。
- **历史技术基线：**[G0.2 最小可玩世界交付报告](reports/g0.2/DELIVERY_REPORT.md)。其自动化技术证据继续有效，但用户已明确判定 G0.2 产品体验验收不通过；G0.3 没有用测试数量覆盖这项裁决。
- **真人门禁：**G0.3 真人试玩尚未执行，趣味性、视觉满意度和回访意愿均未判定。

## 环境与依赖

- Windows；Python 3.13+；Node.js 22+；支持 WebGL2 的浏览器。
- 真实协议组件构建使用本机 MSVC、CMake 与 Ninja，具体路径和版本见 `baseline/baseline.json`。
- 前端依赖版本由 `package-lock.json` 固定；Python 校验依赖只安装到项目隔离环境：

```bash
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
```

如果默认包源不可用，可显式选择组织允许的镜像；不得把依赖未安装写成校验通过。

## 启动 G0.3 试玩版

在本工作区根目录执行：

```bash
npm install --ignore-scripts
python tools/build_protocol_bridge.py
npm run build
npm start
```

然后打开 **http://127.0.0.1:8765**。`npm start` 启动只绑定 loopback 的本地服务，同时提供静态世界和 `/api/protocol/*` 真实组件接口；它不是公网服务。若依赖和 EXE 已构建，可只执行 `npm start`。

右上角画质档位同时限制 DPR 与总像素预算：流畅最高 1× / 210 万像素，均衡最高 1.5× / 360 万像素，清晰最高 2× / 620 万像素。软件渲染环境仍可能很慢，画质档位不等于帧率保证。

### 推荐第一次体验

1. 用 `WASD` 靠近中央协议加工台，按住鼠标左键观察；准星对准设备后按 `E`。
2. 普通操作只需选择货物预设并点击“启动真实加工”。Message type、Proxy ID、Timeout 和实验变体位于“高级工程参数”，默认无需填写。
3. 分别执行 65,516 与 65,517 字节预设，观察当前参考组件返回 1 片与 2 片。输入壳体进入加工区；只有真实结果提交后，结构化货物才沿输出带离港。
4. 走近带绿色光柱的货物按 `E`，或按 `V` 后在俯视下双击捕获。可跟随、拆解、合拢并查看 Proxy Header、首片 CTP Header、Payload、后续片差异、字节偏移和原始证据。
5. 到创造工作间比较“稳定运输”和“批量运输”，再靠近 MODEL 运输站回收实际交付库存。队列、车辆容量、在途时间、库存上限与背压来自共享 Worker 模型，不是定时假队列。
6. 靠近各建造台建设中继塔、电容阵列或研究档案架；按 `K` 打开知识条目，使用 `F` 切换伙伴跟随、`G` 跟随已捕获货物、`P` 暂停。
7. 在高级参数中切换“隔离变体 · 65,534”，用相同输入比较结果。该变体只编译工作区隔离副本，不修改也不冒充当前参考 CTP。

只有真实成功且被世界接收的实验扣 5 点能量并生成货物；失败、超时、取消、预检拒绝和能量不足不扣费、不生成真实货物。材料只来自实际 MODEL 运输交付，不随分片数增加。运输模型始终标为 `MODEL_ONLY`，不代表生产 Transport 或真实业务性能。

存档写入当前浏览器的 localStorage；大型完整帧字节保留在后端逐次证据目录。重新加载后的协议实体标为 `historical_restored`，不会冒充本次实时执行。世界 Worker 只在活跃页面内持续运行，不是全天候服务器。

## 当前实测与证据

最新 G0.3 结果：

| 项目 | 结果 | 证据 |
|---|---:|---|
| 完整技术回归 | **67/67** | `reports/g0.3/technical-regression/technical_regression.json` |
| 综合世界验收 | **40/40** | `reports/g0.3/world_acceptance.json` |
| Python 单元/集成测试 | **17/17** | 本轮 `python -m unittest discover -s tests -v` 实际输出 |
| 技术回归真实 C++ 成功执行 | **13 次** | 技术回归报告 `executions`；含 1 次隔离 65,534 变体 |
| 世界验收真实 C++ 成功执行 | **2 次** | 65,516B / 1 片与 65,517B / 2 片 |
| 非预期浏览器运行错误 | **0** | 两份验收报告的 `console_errors` |
| 完整操作录像 | **80.28 秒** | `reports/g0.3/g03-complete-operation.webm`；浏览器实际播放至 `ended` |
| 最新体验诊断 | **已观测，不是产品通过** | `reports/g0.3/diagnostics/2026-11-29T09-13-14.281Z/` |

1920×1080、DPR 1 环境的 drawing buffer 为 1920×1080；1600×900、DPR 2 环境为 2400×1350，实际像素比 1.5。两者均使用 SwiftShader 软件渲染，平均帧耗时约 91–98ms。E 键页面内同步反馈约 0.7ms，浏览器端到端面板等待约 501ms；本地逻辑很快不代表当前软件渲染体验流畅。

录像 SHA-256 为 `9702045e60445308e9766504dd83fb10103b0a7b445abf299d90dfc4a7ed9109`。浏览器播放到结尾只证明文件可连续读取和解码，不等于人工逐帧观看；8 倍速核验中的 dropped frame 统计不等于源录像损坏。

### 复核命令

保持本地服务运行，分别执行：

```bash
npm run build
python -m unittest discover -s tests -v
node tools/test_g03_technical_regression.mjs
npm run test:g03
node tools/diagnose_g03_experience.mjs
```

技术回归、综合验收和诊断会写入 `reports/g0.3/`；诊断按时间戳分轮次保存。不要并行运行会争用同一服务、浏览器存档或输出文件的验收脚本。失败应非零退出并保留本轮失败报告，不能沿用陈旧 PASS。

G0.1/G0.2 历史证据仍可按原顺序复核：

```bash
python tools/verify_protocol_results.py
python tools/run_evolution_experiment.py
.venv/Scripts/python.exe tools/validate_genesis_artifacts.py
python tools/run_g02_delivery_checks.py
```

历史正式结果包括协议复核 84/84、隔离演进 6/6、Schema 与交付语义 74/74、G0.2 浏览器世界 49/49 和完整交付链 10/10。G0.2 的权威证据只以 `reports/g0.2/evidence_manifest.json` 指向的归档根为准；G0.3 回归不会覆盖这些文件。

资产来源与第三方许可见 `reports/g0.3/ASSET_LICENSES.md`。两轮独立技术、体验与视觉审核及主执行者裁决见 `reports/g0.3/reviews/` 和 G0.3 交付报告。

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
