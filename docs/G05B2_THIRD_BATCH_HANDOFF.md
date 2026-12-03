---
title: "CTP World G0.5b.2 第三批交接文档"
created_at: "2026-12-03T09:55:15+08:00"
updated_at: "2026-12-03T09:55:15+08:00"
timezone: "Asia/Shanghai (UTC+08:00)"
status: "released_and_online_verified"
source_commit: "3231d7779175b18e94e92b6098cee7c62f3ee9ce"
release_id: "g05b2-20261203T002716040Z-3231d77791"
---

# CTP World G0.5b.2 第三批交接文档

- **创建时间**：2026-12-03 09:55:15（UTC+08:00）
- **更新时间**：2026-12-03 09:55:15（UTC+08:00）
- **交接范围**：第三批工程研究实验的实现、提交、发布、线上验收及未决边界
- **当前状态**：第三批已发布并完成线上自动化验收；真人试玩、生产/X11 动态验证和历史公开暴露处置仍未完成

> 本文档用于新会话接续。先阅读本文和所列线上验收汇总，不要重复提交或发布已经完成的第三批。

## 1. 工作区与基线

```text
工作区/Git 根：D:/prj/explorable-software
中央治理根：D:/prj/item/ontology/ctp-engineering
当前源码提交：3231d7779175b18e94e92b6098cee7c62f3ee9ce
提交信息：G0.5b.2: add executable input research experiment
```

- 本文创建前，产品源码和已跟踪验收报告处于干净状态。
- 本文档是应用户要求新增的交接文件，不属于上述源码提交或已发布版本。
- 本地 `main` 没有 remote/upstream，未声称已把源码主分支推送到远程。
- 未执行强制推送、远程历史重写或旧提交清理。

项目记忆：

```text
.workbuddy/memory/2026-12-03.md
```

## 2. 第三批完成内容

第三批交付的是可执行的工程研究闭环，而不只是静态 X11 展示页：

1. 玩家在正常 Rover 世界中执行真实 `W` down/up 手势。
2. 研究入口绑定玩家实际执行且仍保留的完整手势，并克隆创建研究记录时的 Rover 位姿。
3. 玩家调整参数、提出假设并与研究伙伴讨论。
4. 系统实际运行共享初始状态和输入序列的双策略隔离模型。
5. 玩家从真实轨迹中发现反例、保存结论、恢复旧条件并重跑。
6. 玩家返回仍持续运行的正常 Rover 世界，不暂停或接管 Worker。
7. 研究记录、讨论和回顾不会凭空增加执行次数；只有实际重跑才追加实验。

### 核心源码

| 文件 | 职责 |
| --- | --- |
| `game/input_research_model.js` | 独立双策略纯模型，生成并比较实际轨迹 |
| `game/input_research_store.js` | 研究记录、手势绑定、保存恢复、容量与存储故障 |
| `game/input_research_ui.js` | 假设、讨论、调参、双世界轨迹、反例、结论和重跑 |
| `game/software_world_ui.js` | 集成 `input_research` 第四视图并动态导入研究 UI |
| `game/main.js` | 仅增加只读 `getInputResearchState` 测试转发 |
| `knowledge/source_catalog.json` | 将研究文件纳入既有 X11 知识条目的源码绑定 |
| `tests/test_source_service.py` | 保持源码 SHA-256、符号和精确文件集合约束 |

模型没有改变正常 `game/rover_model.js` 的运动规则，也没有连接生产 CTP 或 X Server。

## 3. 双策略和证据语义

- **策略 A**：KeyDown 后保持，原始 KeyUp 后释放。
- **策略 B**：根据静态源码构造普通键瞬时 press/release 的模型假设。
- 两个世界共享克隆位姿、输入序列、整数虚拟时间和 Rover 运动规则。
- 结论必须来自实际轨迹，不得按预设答案生成文字比较。

虚拟时间顺序：

```text
enqueue_due_client_inputs
consume_ready_inputs_in_sequence_order
advance_application_one_fixed_tick
record_trajectory_sample
```

已验证的反例语义包括：

- 零时长输入可以反驳“两个世界终态永远不同”。
- `pressImpulseMs=200` 时，实际模型中的 A/B 都运动 4 tick，路程和终态相同。
- 反例只约束隔离模型，不是已证实的 Rover、X11 或生产 CTP 行为。

普通 W 的静态源码事实包括 `CTPKBD_W=17`、Set 1 `make=0x11`、`break=0x91` 和 X11 keycode 25。实际 X Server、焦点应用及生产 CTP 输入链行为仍属动态未知。

## 4. 正式发布身份

```text
source_commit=3231d7779175b18e94e92b6098cee7c62f3ee9ce
release_id=g05b2-20261203T002716040Z-3231d77791
gh-pages_commit=b027599b169f4e12c085d193e009ab58ae78cd55
file_count=270
size_bytes=26336798
```

- 发布方式：通过 GitHub API 向 `gh-pages` **非强制追加**提交。
- 正式游戏：<https://smallmonkeyas.github.io/explorable-software/play/>
- 静态评审：<https://smallmonkeyas.github.io/explorable-software/review/INDEX.html>
- 未改写远程历史；当前站点替换不等于历史公开风险已经清除。

任务状态：#90 提交、#91 部署发布、#92 线上验收均为 completed。

## 5. 验证结果

### 本地及公开预演

| 验证项 | 结果 |
| --- | ---: |
| 双策略模型 | 12/12 |
| 研究记录层 | 10/10 |
| 本地研究浏览器 | 21/21 |
| 本地公开静态研究浏览器 | 22/22 |
| 世界验收 | 33/33 |
| Browser risks | 32/32 |
| Worker capacity | 3/3 |
| 公开评审模块 | 16/16 |
| 完整 Python 回归 | 50/50 |

### 正式线上验收

| 验证项 | 结果 |
| --- | ---: |
| HTTP 传播、逐字节、白名单和脱敏检查 | 51/51 |
| 第三批真实键盘研究公开路径 | 22/22 |
| 空间与协议公开路径 | 38/38 |
| G0.5b.1 既有玩家公开路径 | 12/12 |
| 三条真实浏览器路径合计 | **72/72** |

- 三条公开路径均无异常控制台错误。
- 研究公开路径确认 `internal_api_requests=[]`、`source_content_requests=[]`。
- 真实研究流程覆盖手势绑定、双策略执行、反例、玩家结论、恢复重跑、存储故障、reload、小窗口和公开源码降级。

### 线上录像专项验收

```text
文件：runtime/g05b2-online-20261203T002716040Z/input-research-browser-public.online.webm
SHA-256：8894b64296a658155d6b2b9976104bd739cadfab89173dce339ad4ad49160c87
时长：25.88 秒
分辨率：1440×900
总帧数：647
丢弃帧数：9
readyState：4
ended：true
```

录像已在浏览器中实际解码并播放至 `ended`，不是仅凭文件存在或哈希正确认定可用。抽帧接触表已复核；起始存在短暂空白帧，抽样所见研究流程清晰，未发现明显敏感文本。

**限制**：抽帧复核不是对每一个瞬态帧均无敏感内容的证明。

## 6. 线上证据位置

独立证据目录：

```text
runtime/g05b2-online-20261203T002716040Z/
```

核心文件：

```text
ctp-github-pages-publish.json
ctp-github-pages-http-verification.json
input_research_browser_public.online.json
space_browser_public.online.json
browser_path_public.online.json
input-research-browser-public.online.webm
input_research_video_playback.online.json
research-results-public.online.png
research-small-public.online.png
online_acceptance.json
playback-frames/
```

线上验收汇总：

```text
runtime/g05b2-online-20261203T002716040Z/online_acceptance.json
SHA-256=d735d30289887f1419f2cced7d5ebb101aa1d3744bd27d2a9acf086b3bd4cfbd
```

汇总中的 10 份核心证据哈希及计数已自动复核一致。

## 7. 必须保持的边界

1. 不得把策略 B 冒充真实 X11 或生产 CTP 运行结果。
2. 始终保持 `productionExecution=false`、`x11Executed=false`、`realCtpInputChainExecuted=false`，直到有对应授权动态证据。
3. 三条输入链保持分离：原生 CTP/XTEST、VDI/Qt/SPICE、Rover DOM/仿真 tick。
4. 不得修改正式参考源码或在未经授权的生产桌面上实验。
5. AI 不得因玩家打开面板、讨论或完成实验而代评个人认知掌握状态。
6. 公开页面不得请求内部 `/api/` 或源码正文接口，不得公开内部路径和源码正文。
7. 当前公开包必须经过白名单、递归脱敏、源码绑定、敏感文本扫描和媒体门禁。
8. 中央治理的 `EXECUTION ERROR`、`unsupported`、`input_files=0` 或 `compile_verified=false` 不得写成治理通过。
9. 真人试玩由用户裁决，自动化不能替代产品体验评价。
10. 未经明确授权，不得 force push、重写远程历史或清理旧公开提交。

## 8. 仍未完成的事项

### #89 历史公开暴露与企业安全处置

当前站点的脱敏问题已经处理，但历史公开提交仍可能访问旧泄露文件。是否清理历史、如何履行企业安全流程仍待负责人决定。不得自行重写历史。

### 授权 Linux/X11 与生产 CTP 动态验证

尚未采集授权 Linux/X11 和生产 CTP 输入链动态证据。即使未来只验证 XTEST 基础机制，也不得宣称已经验证生产 CTP 输入链。

### 用户真人试玩

正式线上版本已经开放，但真人试玩和体验验收仍由用户完成。自动化结果不能代替用户判断。

这些未决事项不影响“第三批工程实现、发布和线上自动化验收已完成”的结论，但也不能被自动标记为完成。

## 9. 后续重跑注意事项

线上浏览器测试会覆盖以下已跟踪本地报告：

```text
reports/g0.5b2/input_research_browser_public.json
reports/g0.5b2/space_browser_public.json
reports/g0.5b1/browser_path_public.json
```

本轮已将线上版本保存为 `.online.json`，并把上述报告恢复到本地提交版本。后续如果重跑：

1. 先把线上结果保存到新的独立证据目录。
2. 核对报告 URL、提交身份、公开静态标记和零内部 API。
3. 只恢复本轮自己生成的报告改动，不回滚其他用户改动。
4. 录像仍需实际解码并播放至 `ended`，不能只检查文件和哈希。

## 10. 新会话建议开场

```text
请先阅读 docs/G05B2_THIRD_BATCH_HANDOFF.md、
.workbuddy/memory/2026-12-03.md 和
runtime/g05b2-online-20261203T002716040Z/online_acceptance.json。

第三批已经完成提交、发布和线上自动化验收，不要重复发布。
本次我希望继续：[真人试玩 / #89 历史暴露处置 / 授权 X11 动态验证 / 其他新需求]。
请保持生产 CTP、真实 X11、静态源码、双策略模型和个人认知评估的边界；
未经明确授权不要改写远程历史。
```

---

**文档维护说明**：后续修改本文档时，保留 `created_at` 不变，并同步更新 YAML 头部与标题下方的 `updated_at` / “更新时间”。
