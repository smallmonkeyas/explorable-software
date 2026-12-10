---
title: "CTP World G0.6-B2 最小双纵切片交接文档"
created_at: "2026-12-09T09:06:00+08:00"
updated_at: "2026-12-10T17:24:11+08:00"
timezone: "Asia/Shanghai (UTC+08:00)"
status: "published_http_verified"
source_commit: "4870b04466a069b8664ab8faf471c5b332ad55a0"
release_tag: "g0.6-b2.1"
release_id: "g06b2-20261210T080433743Z-4870b04466"
gh_pages_commit: "6aedb43bfd3803400fd05d2134044d4f593f106b"
http_verification: "passed 51/51"
base_release_id: "g06b11-20261208T210517015Z-9ef235e252"
local_validation_snapshot_id: "local-g06b2-final-20261210T051310Z"
---

# CTP World G0.6-B2 最小双纵切片交接文档

- **交接范围**：V2.0 产品宪章纳入后的“人物与生活 + Guest Tool 调度创造”最小双纵切片。
- **当前状态**：本地模型、浏览器、历史回归、录像播放、构建与完整白名单门禁已实际通过；源码、注释标签和正式 Pages 快照已推送，当前发布 HTTP 验收 **51/51 通过**。真人产品体验、真实 C++ CTP、生产 Guest Tool Executor 和真实手机仍未验收。
- **工作区**：正式发布源版本为 `4870b04466a069b8664ab8faf471c5b332ad55a0`，标签 `g0.6-b2.1` 继续指向该源版本；本交接文档以单独的发布后提交记录。大量未跟踪失败诊断仍保留，工作树保持 dirty，不得回滚或清理。
- **授权边界**：用户已于 2026-12-10 明确授权本次先创建标签，再推送源码与标签并发布到 GitHub Pages。正式发布身份必须由发布器实际生成；本授权不包含强制推送、改写历史或其他额外发布。

> 后续会话先阅读本文、`docs/PRODUCT_CHARTER.md`、`docs/AURORA_VERTICAL_SLICE.md` 和磁盘上的最新正式报告。历史交接、后台通知、已登记 PASS 数或测试数量都不是永久产品裁决，必须重新核对当前源码、环境、正式 JSON 与真实消费者。

## 1. 当前基线与工作区身份

```text
源码根 / Git 根：D:/prj/explorable-software
中央治理根：D:/prj/item/ontology/ctp-engineering
正式发布源码提交：4870b04466a069b8664ab8faf471c5b332ad55a0
正式注释标签：g0.6-b2.1
当前公开 gh-pages：6aedb43bfd3803400fd05d2134044d4f593f106b
工作树：dirty，正式源码与证据已提交，未跟踪失败诊断继续保留
```

当前公开正式版本是 **G0.6-B2 / 标签 G0.6-B2.1**：

```text
source_commit=4870b04466a069b8664ab8faf471c5b332ad55a0
release_tag=g0.6-b2.1
release_id=g06b2-20261210T080433743Z-4870b04466
gh-pages=6aedb43bfd3803400fd05d2134044d4f593f106b
gh_pages_parent=86468ded893009b7219e5b9f4db8c2f1aec9796a
gh_pages_tree=2f25e3568f0335e3d43309687f2254160e4e5873
source_snapshot_sha256=ae5e642a7ee0b4f8629c0cb3cadfe0ca64c470c2033d83146afe1414cb37c60b
http_verification=passed 51/51
```

本次发布前的线上基线仍是历史 B1.1，可用于追踪追加关系，不再代表当前站点：

```text
previous_source_commit=9ef235e252e00966c222aac332a03ffa66b2ef1d
previous_release_id=g06b11-20261208T210517015Z-9ef235e252
previous_gh_pages=86468ded893009b7219e5b9f4db8c2f1aec9796a
previous_source_snapshot_sha256=ce42b5c72a3a27a0ac397f8d653cd876673fe298e0e4834b97c9518240b7d71b
```

当前线上入口已经由 HTTP 验收绑定到上述 B2 `release_id`：

```text
https://smallmonkeyas.github.io/explorable-software/play/?experience=aurora&public=1
```

中央治理 CLI 曾对当前 JavaScript 测试路径返回 `Total: 0`，没有命中 C++ 专属规则，不能据此声称治理通过、零违规或 C++ 编译通过。当前工作区缺少 `ctp_server/ctp_agent`、`ctp_common` 和 `ctp_build`，本轮未执行 C++ 治理扫描、C++ 编译或真实 CTP 验证。参考 CTP、VDI、GTK、Ontology 与 V4.0 原始材料保持只读。

## 2. 必须保持的产品与证据约束

1. `docs/PRODUCT_CHARTER.md` 为 PC-001 V2.0，包含 PC-01～PC-23；产品负责人于 2026-12-09 明确确认生效。
2. B2 只验证两个最小纵切片：
   - 林澜的自主需要、多阶段共同活动、玩家选择、拒绝与独处边界、带引用的持久共同经历。
   - 正常业务提交、协助、取消、完成入架的 Guest Tool 调度创造；后续自主草稿继续复用同一能力。
3. `game/world_worker.js` 是唯一业务执行环境；不得新增第二套演示世界或测试写状态后门。
4. 不得通过直接写 Worker 状态、强制 NPC、延长任务、传送玩家、降低阈值、强制点击禁用按钮或删除断言制造通过。
5. JavaScript 调度器是 `simulation_model`，不是生产 Guest Tool Executor，不是真实 C++ CTP，也没有执行 V01–V14 或专项工程验收。
6. 仿真模型、浏览器自动化、真实组件、真实 C++ CTP、真实手机和真人试玩必须分别记录。
7. 自动化、截图和录像不能证明人物魅力、归属感、好玩或长期回访意愿；既往真人否决不能被本批自动化抵消。
8. PC-20 债务仍在：Renderer 构造失败后的完整解耦没有在本阶段扩大处理；不得把局部启动验证写成兼容性专项完成。

## 3. 当前实现契约

### 3.1 人物与生活

- 林澜的活动由 `rest / plantCare / inspiration / solitude / companionship` 需要和待整理压力选择，不再机械轮换。
- 自然散步产生有界草稿，玩家不能替她宣告个人目标完成。
- 共同活动按 `offered → settling → awaiting_choice → together → completed` 推进。
- 接受邀请不等于完成；聊天、讨论页面或安静相处是真实定时选择，完成时才写一次共同记忆。
- 记忆引用 `activityId / choice / sourcePageIds / sourceEventIds`；拒绝和独处不受惩罚。

### 3.2 调度创造

- 守候归档器安装只提交 `archive_botanical_note` 模型任务，不直接生成页面。
- 同请求 ID、工具、资源与规范化负载合并；同 ID 异参拒绝。
- 同一 `linlan_archive_desk` 同时最多一个运行或停止中任务；容量、排队和运行取消均有明确状态。
- `cancel_requested` 在两个 tick 的停止确认前继续持有冲突资源；后续任务 `startedTick` 不得早于前任务 `terminalTick`。
- 玩家协助复用原请求身份，不创建第二次业务副作用；只有与草稿、研究、请求身份相符的完成事件才能入架。
- 页面保留 `sourceDraftId / sourceRequestId / sourceSchedulerEventId`；后续自主草稿继续复用能力。
- 草稿、任务、取消期限、共同活动和记忆进入同一 Worker 快照及恢复路径。

### 3.3 点击距离与业务执行距离分离

- `game/aurora_ui.js` 的协助按钮仍调用 `onNavigate('aurora_talk', 'assist_archiving', draft.noteId)`。
- `startAuroraRoute()` 的 `1.15` 只决定点击后能否立即交互；更大距离应正常寻路，不是产品失败。
- `AURORA_INTERACTION_SPECS.aurora_talk.range` 才是业务执行范围，当前为 `1.5`。
- 最新测试在真实执行事件对应的同一 Worker tick 核对到达、必要寻路、不可达为空、执行距离、运行状态、请求身份、去重和唯一任务，不再把点击瞬间 `<=1.15` 当成唯一合法路径。

## 4. 当前关键源码身份

```text
game/main.js
  aec8b00676fbfa85c688ca525d62910316055e986a57039c2fbf322cf30e7f1c
game/world_worker.js
  8e13c9e2321b2c4b5c11d95f9fa114264020c1a2fdc60749e950ae2c7e19bb4f
game/aurora_model.js
  ecd8f1d3c661b72aec8875722017c028ca8726f991d2a5dbc966eed7fe124f7a
game/aurora_ui.js
  f3cd93848f01890532bc124108db88bc73615484d81b78a94e277685de986ce1
game/guest_tool_scheduler.js
  1044687b8b19680ee3ae874196cb097c3a5811ad2c8332d8431c6da3464cef2a
tools/test_aurora_browser.mjs
  8e268c4d0b3de80e02c73db73121828be53f7d4db3e58d657cc5fd9c6409091b
```

本次续接实际修改的测试文件是 `tools/test_aurora_browser.mjs`；文件还包含大量此前未提交改动，不能把整个历史 diff 都归为最后一次修复。当前 `node --check tools/test_aurora_browser.mjs` 与精确 `git diff --check` 已通过，但语法和格式检查不代替场景验收。

## 5. 历史失败与修复链（必须保留）

### 5.1 早期 19/23、场景异常及 24/24 后异常

早期正式报告曾只有 19/23 项登记通过、4 项失败，另有场景异常；也曾出现已登记 24/24 但后续场景异常、总结果仍失败的情况。教训是已登记 PASS 数不能代替正式 `result`、场景异常和完整收尾。

当时已定位的问题包括：

- 自然活动观察顺序错过短暂散步窗口。
- 近距离动态目标没有满足重规划阈值，旧断言错误地要求一定出现 `replanned`。
- `settling` 仅 4 tick，测试读取过晚。
- 8765 后端未启动导致 Source Navigator 500。
- 12 tick（600 ms）任务窗口内，Playwright 滚动和 CDP 往返导致运行按钮被终态 DOM 替换。

修复采用正常操作路径、同窗口只读观察和真实鼠标输入，没有延长任务、强制 NPC 或写状态。相机拖拽也曾单独超时；后续通过只说明当次路径恢复，不能宣称偶发问题已永久根治。

### 5.2 协助第二篇 `element is not enabled`

原公开运行在取消后协助第二篇时错过 600 ms 窗口，按钮随任务成功和 DOM 更新被移除。修复是在真实点击前布置只读 `MutationObserver`，捕获真实运行布局，再发送普通 `page.mouse.click()`；没有强制点击禁用按钮。

### 5.3 5173 误投导致 37/38

一次公开复验漏传 `GAME_URL`，公开知识请求落到 Vite 5173 根路径并收到 HTML，最终 37/38。正确命令必须显式绑定 8877 独立静态环境：

```bash
GAME_URL="http://127.0.0.1:8877/explorable-software/play" \
PUBLIC_STATIC=1 npm run test:aurora:browser -- --public
```

最新正式报告 URL 已核对为：

```text
http://127.0.0.1:8877/explorable-software/play/?experience=aurora&public=1
```

### 5.4 正确静态环境中的旧请求号超时

正确 8877 复验曾在已登记 22 项通过后等待旧导航请求号超时。生产导航已从请求 25 重规划为请求 26 并到达，测试仍等待被取代的请求 25。

`startAuroraRoute()` 每次启动或重规划都会递增 `auroraMove.requestId`。`waitForAuroraRouteOutcome()` 现在跟踪该输入之后首个真实 `arrived` 或 `unreachable` 终态，不再等待旧请求号；真实不可达仍是失败，不会被写成到达。

### 5.5 1.2024 协助距离误拒与报告未刷新

另一次复验在点击距离 `1.2024323666395134` 时把正常再次寻路误判为失败。旧断言要求点击瞬间必须 `<=1.15`，混淆了点击阈值与业务执行范围。

修复包括：

- 导入 `AURORA_INTERACTION_SPECS`，用真实 `aurora_talk.range=1.5` 校验执行点。
- 用只读 `MutationObserver` 保存业务事件、调度事件、任务、唯一任务计数、人物位置、距离和导航事件。
- 验证 `arrived / routedWhenRequired / noUnreachable / sameWorkerTick / withinInteractionRange / runningAtExecution / originalRequestIdentity / playerDeduplicated / schedulerAssistanceRecorded / uniqueTask`。
- 将真实取消和协助输入前移，再读取已保存证据并执行报告检查，避免测试自身 CDP 工作消耗运行窗口；没有删除后续断言。

原异步准备 Promise 还可能在后续 `await` 前拒绝，绕过正式报告与录像收尾。`settlePreparation()` 在 Promise 创建时立即附加拒绝处理，`resolvePreparation()` 在原等待点重新抛出，使错误进入顶层 `catch/finally`；安装与协助准备均覆盖。

### 5.6 本轮构建的安全删除工具超时

首次最终 `npm run build` 在 Vite 清空 `dist` 时失败：

```text
[safe-delete] 操作失败: spawnSync ... genie-trash/win32-x64.exe ETIMEDOUT
```

当时尚未进入完整公开门禁，不能把 38 modules transformed 当作构建通过。旧目录被完整保留并移动到：

```text
runtime/g06b2-dist-before-safe-delete-timeout-20261210T050603Z
```

随后在全新 `dist` 上重跑同一 `npm run build`，完整通过。没有绕过安全删除保护、静态扫描或白名单校验。

### 5.7 正式发布上传失败、非强制追加与验收收尾

- 源码提交 `4870b04466a069b8664ab8faf471c5b332ad55a0` 和注释标签 `g0.6-b2.1` 已先创建标签，再一起推送。GitHub 对两个 50 MB 以上 WebM 只给出建议性警告，没有拒绝推送，也未改写历史或改用 LFS。
- 原发布器两次均在 `Uploaded blobs 40/384` 后收到 `401 Bad credentials`，没有创建新的 `gh-pages` 提交。停止重复逐 blob 上传后，正式发布快照由同一白名单构建器生成，唯一 `release_id` 为 `g06b2-20261210T080433743Z-4870b04466`。
- Git 传输随后多次遇到本地代理 `CONNECT tunnel failed, response 502`，直连也不可达；只读 API 仍可访问。最终没有重试原逐文件方式，而是用一次嵌套树请求引用远程已有的 217 个 blob，仅写入 167 个 UTF-8 文本 blob（10,062,598 字节）。返回树 `2f25e3568f0335e3d43309687f2254160e4e5873` 与本地完整快照树完全一致后，才创建提交 `6aedb43bfd3803400fd05d2134044d4f593f106b`，父提交为 `86468ded893009b7219e5b9f4db8c2f1aec9796a`，再以 `force=false` 更新 `gh-pages`。Pages 配置保持 `gh-pages /`。
- 第一次全量 HTTP 验收无输出运行超过 22 分钟后停止；磁盘上原有 51/51 报告属于 B1.1，未用于本次结论。第二次请求级日志验收走完全部检查并进入清理，但主机安全策略阻止一次清理 406 个文件，进程在写本轮报告前退出。第三次保持全部线上检查不变，只把临时快照清理改为不执行并保留目录，最终生成当前 release 的正式 **51/51 通过**报告。大媒体逐字节下载是验收耗时主要原因；没有删除断言、跳过文件或用固定提交 API 代替 Pages HTTP 验收。

## 6. 当前正式验证结果

| 验证项 | 当前实际结果 | 正式证据与限制 |
| --- | --- | --- |
| Aurora 纯模型 | 14/14，通过 | `reports/aurora/model.json`；合成模型 |
| Guest Tool 调度器 | 10/10，通过 | `reports/aurora/scheduler.json`；不是 C++ 调度器 |
| 启动故障矩阵 | 42/42，通过 | `reports/aurora/startup.json`；不是全量兼容性验收 |
| Aurora 导航 | 9/9，通过 | `reports/aurora/navigation.json` |
| 原生模块 Worker 契约 | 17/17，通过 | `reports/aurora/world.json` |
| 移动端浏览器触摸模拟 | 10/10，通过 | `reports/aurora/mobile.json`；`real_phone_executed=false` |
| 本地 Aurora 完整浏览器 | **37/37，通过** | `reports/aurora/browser.json`，生成于 2026-12-10T04:18:19.157Z |
| 公开静态 Aurora | **38/38，通过** | `reports/aurora/browser_public.json`，生成于 2026-12-10T04:13:48.333Z |
| G0.5 历史回归 | **33/33，通过** | `reports/g0.5/world_acceptance.json`，本轮重新生成并刷新 `index.html` 绑定 |
| Python 全量回归 | **62/62，通过** | `reports/g0.5b1/python_regression.json`；失败、错误、跳过均为 0 |
| 输入研究录像播放 | **2/2，通过** | `reports/g0.5b2/input_research_video_playback.json` |
| Atlas 公开录像播放 | **1/1，通过** | `reports/g0.5c/atlas_video_playback.json` |
| 本地完整构建 | **通过** | `npm run build`；Vite 38 modules transformed；大 chunk 仅警告 |
| 本地完整白名单快照 | **通过** | 133 个公开载荷文件、33 份公开证据；这是本地 review-only 快照，不是正式发布 |
| 正式公开快照逐字节验收 | **384/384，通过** | 当前 `release_id` 下全部 Pages 文件与发布快照一致；白名单载荷仍为 133 个 |
| 正式 Pages HTTP 验收 | **51/51，通过** | `tools/ctp-github-pages-http-verification.json`；无失败项，含公开证据脱敏、游戏子路径和安全 404 |

本地 Aurora 报告已核对：

```text
result=passed
passed=37
total=37
scenario_errors=[]
console_errors=[]
real_component_requests=[]
productionExecution=false
guestToolExecutorExecuted=false
realCtpInputChainExecuted=false
tools/test_aurora_browser.mjs SHA-256=8e268c4d0b3de80e02c73db73121828be53f7d4db3e58d657cc5fd9c6409091b
```

公开静态报告另确认 `internal_api_requests=[]`、`source_content_requests=[]`、`real_component_requests=[]`。公开成功样本的协助执行点为 tick 2130，任务仍为 `running`，`origin='player'`、`deduplicated=true`、`newTaskCreated=false`、唯一任务数为 1，调度事件 `playerAssistanceRecorded=true`。

该公开成功样本点击距离约 0.369、执行距离约 0.509，因此它证明了新执行点断言和立即交互路径；**不能把它描述成该样本实际走完了大于 1.15 的再次寻路**。新断言保留正常寻路分支检查，但具体样本覆盖范围不得夸大。

## 7. 录像、截图与媒体副本

本地 Aurora：

```text
path=reports/aurora/browser.webm
sha256=0cb58024b5ee44049f1c767f7708d6906e3e2998cbf3020c60e6edc9afcfb73a
bytes=81414263
browser_reached_ended=true
duration_s=165.04
presented_frames=4126
dropped_frames=18
media_error=null
video_decode_verified=true
```

公开 Aurora：

```text
path=reports/aurora/browser-public.webm
sha256=bebf4aa1d9ed55f384d8819d8a55ceda1db61c7e972fef1a2dd925b8cd1e9960
bytes=71985895
browser_reached_ended=true
duration_s=144.68
presented_frames=3617
dropped_frames=24
media_error=null
video_decode_verified=true
```

本轮媒体核对曾发现旧输入研究与 Atlas 播放报告绑定的公开 WebM 已过期，因此重新执行了解码与播放验证：

- 输入研究本地：31.92 秒、798 帧，SHA-256 `bf61feafdca535a636ac26d2350096508d12caa8a1bad0b930add215e35c4da0`。
- 输入研究公开：25.36 秒、634 帧，SHA-256 `a7317de3e2b0a9985060164f97bcbd69c20f84d661aecc02a3461f19b2950b9b`。
- Atlas 公开：10.76 秒、269 帧，SHA-256 `e6ac83833d2335ede10a2e83164479b03807500c5f1bcea1680a75f936887e8b`。
- 公开输入研究的 `runtime/g05b2-input-research/input-research-browser-public.webm` 与 `reports/g0.5b2/input-research-browser-public.webm` 已同步为同一已验证哈希。

已生成联系表并抽样查看 Aurora、输入研究和 Atlas 画面；抽样未见明显内部路径或错误提示的结论不能外推为每个瞬态帧均无敏感内容。录像解码、截图和联系表均不等于真人观看或真人产品验收。

## 8. 构建与本地快照身份

最终 `npm run build` 实际完成：

```text
project_runtime_coverage.py：27 records
project_g05b1_coverage.py：passed，6 records
project_atlas.py：passed，11 regions
Vite：38 modules transformed，built successfully
build_public_review.py --public-sources-output：ok=true，release_id=local-static
```

文档同步后的最终白名单快照：

```text
release_id=local-g06b2-final-20261210T051310Z
published_at=2026-12-10T05:13:11.225Z
git_commit=9ef235e252e00966c222aac332a03ffa66b2ef1d
git_worktree_dirty=true
source_snapshot_sha256=ae5e642a7ee0b4f8629c0cb3cadfe0ca64c470c2033d83146afe1414cb37c60b
public_dir=runtime/g06b2-public-review-final-20261210T051310Z/public
payload_files=133
public_evidence_json_count=33
public_evidence_redacted_field_count=249
audit_excluded=330
audit_redacted_internal=0
review_zip=null
game_public_dir=null
```

该快照是本地白名单评审文件快照，不含游戏输出目录或 ZIP，不是正式发布 ID。8877 上的公开浏览器证据来自独立的 `runtime/g06b2-public-static` 静态环境；不要把它与上述 review-only 快照或正式 Pages 发布混为一谈。

正式 Pages 发布身份如下：

```text
release_id=g06b2-20261210T080433743Z-4870b04466
published_at=2026-12-10T08:04:33.743Z
git_commit=4870b04466a069b8664ab8faf471c5b332ad55a0
release_tag=g0.6-b2.1
gh_pages_commit=6aedb43bfd3803400fd05d2134044d4f593f106b
gh_pages_parent=86468ded893009b7219e5b9f4db8c2f1aec9796a
gh_pages_tree=2f25e3568f0335e3d43309687f2254160e4e5873
source_snapshot_sha256=ae5e642a7ee0b4f8629c0cb3cadfe0ca64c470c2033d83146afe1414cb37c60b
payload_files=133
pages_files=384
size_bytes=115370137
public_dir=runtime/g06b2-pages-release-20261210T080344Z/public
http_verification=passed 51/51
```

构建时的 `git_worktree_dirty=true` 来自保留的未跟踪失败诊断；正式源码、证据和发布前文档均已进入上述源提交。为遵守主机安全清理限制并保留本轮核验现场，正式发布临时目录没有在验收后删除。

## 9. 五类验收状态必须分开

| 验收维度 | 当前状态 |
| --- | --- |
| 真人产品体验 | **未执行**；不能判断人物魅力、归属感、好玩或长期回访意愿 |
| 软件机制真实性 | JavaScript 模型和浏览器因果链已验证；生产 Guest Tool Executor、真实 C++ `CToolScheduler`、V01–V14 与专项工程验收未执行 |
| 现实研发价值 | 已形成精确副作用、资源持有和停止确认的可证伪测试建议；尚未经真实 C++ 组件或生产环境裁决 |
| 工程质量 | 当前列明的模型、浏览器、G0.5、Python、构建和白名单门禁通过；工作树仍 dirty，局部自动化不等于所有平台或所有偶发路径均已覆盖 |
| 安全发布 | 正式 `release_id` 已非强制追加到 `gh-pages`，当前 HTTP 验收 **51/51 通过**；384 个公开文件逐字节一致、33 份公开证据递归脱敏无错误，安全 404 项通过。普通发布不改写历史，旧固定提交仍可访问；临时发布快照按主机安全策略保留 |

## 10. 当前服务与后续建议

本地验证时曾存在以下服务，但后台 ID 和监听状态不是永久事实，续接时须重新检查：

```text
5173：Vite 开发服务
8765：本地后端，/api/health 实测 HTTP 200
8877：独立静态服务，目录 runtime/g06b2-public-static
```

建议后续顺序：

1. 若继续工程工作，先核查 Git 状态、正式报告和当前源码绑定，保护未跟踪失败诊断，不重复启动冲突服务，不把发布成功当作永久回归结论。
2. 若要验收产品价值，安排真人试玩，单独记录人物魅力、生活价值、玩家自发愿望与回访意愿；不得让 AI 代填个人认知账本。
3. 若要验证真实 Guest Tool 机制，在明确授权和正确 C++ 工作区中执行真实组件、停止确认、精确副作用及 V01–V14/专项测试；本工作区当前布局不具备声称完成这些工作的条件。
4. 若需要真实手机验收，使用实际设备；浏览器触摸模拟不能替代。
5. 向外部评审交接时使用本次完整 `release_id` 或 `gh-pages` 提交及第 12 节固定地址；浮动 Pages 地址适合试玩，不应单独充当不可变证据。若后续内容变化，必须另生成新发布身份，不能复用本次 ID。

## 11. 新会话建议开场

```text
请阅读 docs/G06B2_HANDOFF.md、docs/PRODUCT_CHARTER.md、
docs/AURORA_VERTICAL_SLICE.md 和磁盘上的最新正式报告。

G0.6-B2 已以源码提交 4870b04466a069b8664ab8faf471c5b332ad55a0、
标签 g0.6-b2.1、release_id g06b2-20261210T080433743Z-4870b04466、
gh-pages 提交 6aedb43bfd3803400fd05d2134044d4f593f106b 正式发布，
当前线上 HTTP 验收 51/51 通过，384 个公开文件逐字节一致。

本地 Aurora 37/37、正确 8877 公开静态 38/38、G0.5 33/33、Python 62/62、
构建和完整白名单门禁已通过。这些结果不替代真人、真实 C++ CTP、
生产 Guest Tool Executor 和真实手机验收。请保护 dirty 工作区和未跟踪诊断，
不扩大为大型版本或新的启动兼容性专项，不用写状态或降低断言制造通过。
后续未经明确授权不要提交、推送、打标签、部署或发布。
```

## 12. 正式发布与固定证据入口

公开入口：

```text
游戏：https://smallmonkeyas.github.io/explorable-software/play/
Aurora：https://smallmonkeyas.github.io/explorable-software/play/?experience=aurora&public=1
静态评审：https://smallmonkeyas.github.io/explorable-software/review/INDEX.html
版本：https://smallmonkeyas.github.io/explorable-software/VERSION.txt
清单：https://smallmonkeyas.github.io/explorable-software/manifest.json
```

按不可变 `gh-pages` 提交固定的 GitHub API：

```text
提交对象：
https://api.github.com/repos/smallmonkeyas/explorable-software/git/commits/6aedb43bfd3803400fd05d2134044d4f593f106b

VERSION.txt：
https://api.github.com/repos/smallmonkeyas/explorable-software/contents/VERSION.txt?ref=6aedb43bfd3803400fd05d2134044d4f593f106b

manifest.json：
https://api.github.com/repos/smallmonkeyas/explorable-software/contents/manifest.json?ref=6aedb43bfd3803400fd05d2134044d4f593f106b
```

上述固定内容已独立下载并与发布快照比较，两个文件均逐字节匹配：

```text
VERSION.txt  sha256=13c89063db19129469a174f233f6642973f2151457f760545b0651e721adacf4
manifest.json sha256=de44d6764c823dcab50fd74238a41298ec8e592e224efb1afd86bf38bde6f72c
```

当前正式 HTTP 报告为 `tools/ctp-github-pages-http-verification.json`：`release_id=g06b2-20261210T080433743Z-4870b04466`、`result=passed`、`check_count=51`、`passed_checks=51`、失败项为空。该报告和发布报告是本地临时产物，不进入公开白名单；公开评审以固定提交中的 `VERSION.txt`、`manifest.json` 和白名单证据为准。
