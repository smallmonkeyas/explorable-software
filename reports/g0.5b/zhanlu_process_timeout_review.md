> reviewer · moma/glm-5.3-flash
[0m✱ [0mGlob "**/protocol_service.py" 1 match[0m✱ [0mGlob "**/test_protocol_service.py" 1 match[0m→ [0mRead tests/test_protocol_service.py
[0m→ [0mRead backend/protocol_service.py
# 只读审核报告：backend/protocol_service.py 与 tests/test_protocol_service.py

## 审核范围确认
仅审 `backend/protocol_service.py`（301 行）与 `tests/test_protocol_service.py`（295 行）当前工作区内容；未执行命令、未修改文件。核心变更：PIPE+communicate → `tempfile.TemporaryFile` 承接输出、terminate/kill 后仅 `wait` 直接组件、父进程读临时文件并写证据。

## 修复目标核验
- 第 203-204 行：`TemporaryFile` 承接 stdout/stderr，非 PIPE，`process.wait()`（第 220 行）只等直接子进程，孙进程持有句柄不再阻塞父进程——旧 bug 的根因已消除。
- POSIX 上 `TemporaryFile` 创建即 unlink，Windows 上 `O_TEMPORARY` 由最后句柄关闭删除；孙进程继承句柄均不会导致父进程 `close` 阻塞——两平台语义正确。
- 第 209-217 行超时/取消先于收割判定，第 226-227 行收割失败降级为 failed，状态机自洽。
- 证据语义无回退：`executable_sha256`/`sha256_after`/`identity_stable_during_execution`、`exit_code`、`duration_ms` 均保留；stdout/stderr 改由父进程落盘（第 237-238 行），避免孙进程句柄污染证据文件。

## 问题清单（按严重度排序）

**[中] backend/protocol_service.py:273,276（对照 112-115）— terminal 状态与 response 赋值存在竞态窗口**
第 273 行在锁外先写 `record["status"] = outcome`，第 276 行 `_persist` 内部第 99 行才写 `record["response"]`；两语句之间，另一线程持锁进入 `_duplicate`（第 110 行）看到 status 已 terminal，走到第 112 行 `copy.deepcopy(record["response"])` 得到 `None`，第 113 行 `response["idempotent_replay"] = True` 抛 `TypeError`，同 request_id 的幂等重放变 500。建议：先赋 `record["response"] = response` 再改 status（或在 `_duplicate` 中对 response 为 None 兜底返回 202）。

**[中] backend/protocol_service.py:232-278 — 执行收尾段无异常兜底，失败时记录永久卡在 running**
该区间任一异常（如第 237-238 行写 stdout.txt 失败、第 254 行 `_artifacts` 遍历目录 OSError、第 276 行 `_persist` 写盘失败）会使 `record["status"]` 停留 "running"、`record["process"]` 滞留 Popen 对象；此后 `cancel` 永远返回 202 但无人消费事件，同 id 请求永远 202 幂等挂起，直到服务重启才走恢复路径。建议：用 try/except 包裹收尾段，异常时强制写 failed 终态并置 `record["process"] = None`。

**[中] backend/protocol_service.py:228-231 — 收割失败/取消路径下输出快照可能不完整或含孙进程输出**
读取发生在直接子进程退出后，但被 terminate/kill 场景中遗留的孙进程可能仍持有临时文件句柄并继续写入；`stdout.txt`/`stderr.txt` 是快照而非最终输出，证据中未注明此限制。这是修复的固有代价而非回归，但涉及证据语义：需人工确认生产 bridge（ctp_protocol_bridge_current.exe）是否会派生继承 std 句柄的后代进程；若会，建议在 response 中注明「post-terminate output is a snapshot」。

**[中] tests/test_protocol_service.py:148-159 — 超时测试未断言耗时上限，回归检出能力不完整**
`test_timeout_does_not_wait_for_inherited_output_handles` 只断言 504 与 status；若实现部分退化（例如误等孙进程 2 秒内），测试仍通过。建议增加 `elapsed < timeout_ms + 裕量` 断言，才能稳定锁定「不等待继承句柄」这一行为。

**[中] backend/protocol_service.py:219-227 — kill 后仍无法收割时进程对象未显式清理**
两次 `wait(timeout=2)` 均超时后仅改 outcome 为 failed；POSIX 上 Popen 对象被 GC 时才尝试非阻塞收割，期间残留僵尸进程；Windows 上句柄滞留至进程终止。实际触发概率极低且已如实报 failed，属可接受残余，建议 finally 中对 Popen 做一次 `poll()` 收割兜底。

**[轻] backend/protocol_service.py:215,227 — 收割失败时原始超时信息被覆盖**
第 227 行 `error_message = "Component process could not be reaped after kill"` 覆盖第 215 行的超时描述，丢失「超时了多少 ms」这一关键证据。建议拼接保留两段信息。

**[轻] backend/protocol_service.py:230-231 — stdout/stderr 全量读入内存且无上限**
payload 有 200KB 限制但组件输出无限制，组件疯写可耗尽内存（旧 PIPE 实现同样存在，非回归）。建议设置读取上限并在证据中截断标注。

**[轻] tests/test_protocol_service.py:107-117,154-159 — 测试孤儿孙进程的残余风险**
常规路径 finally 会释放孙进程；但若测试进程在 release 写入前被强杀，child_code 的 `while not release.exists()` 轮询循环会孤儿化长期运行。建议 child_code 加最大等待次数自退出。

**[轻] tests/test_protocol_service.py:167 — 测试直接访问私有 `self.service._records`**
与实现强耦合，实现重构会误伤测试。建议暴露只读查询或在 service 上提供测试辅助。

**[轻] tests/test_protocol_service.py:195-196 — 两个测试函数之间缺空行，风格问题。**

## 并发与平台行为补充核验（无问题项）
- `CREATE_NEW_PROCESS_GROUP` 仅 Windows 生效、POSIX 传 0；`terminate()` 在两平台分别对应 TerminateProcess/SIGTERM，均不影响孙进程，与「仅等待直接组件」一致。
- 取消与超时同时命中时报 cancelled（第 209 行先判），语义确定；超时后即使组件已写出有效 result.json 也不采信（第 245 行仅在 succeeded 时读取），证据文件仍可审计，语义正确。
- request_id 白名单 + Windows 保留名 + 尾点校验（第 51 行）阻断了证据目录穿越；`_persist` 排除 `process`/`cancel_event` 键，无不可序列化对象落盘风险。

## 残余风险（非阻断）
1. 孙进程长命时：POSIX 上已 unlink 临时文件的空间被占用、Windows 上 O_TEMPORARY 文件滞留至孙进程退出——这是「不等待后代」设计的固有代价，当前无可避免，依赖生产 bridge 不派生长命后代（需人工确认）。
2. 中断恢复路径（第 134-135 行）对磁盘 record.json/response.json 直接 `json.loads`，文件损坏时抛异常变 500，属既有行为未回归。

## 总体结论
旁路模型原结论为“修复后上线”，并建议优先处理两个既有中等问题；该结论不构成上线审批，是否发布由主 Agent 按本轮实际范围与验证结果裁决。

## 主 Agent 回核与裁决

- 采纳输出证据边界建议：response.process 显式记录 `output_capture=snapshot_at_component_exit` 与 `process_tree_tracking=not_managed`，公开交付摘要同步说明，不宣称整个派生进程树已回收。
- 采纳测试增强建议：继承输出句柄场景增加 2500ms 耗时上限和上述证据字段断言；测试子进程增加 10 秒自退出期限，避免测试进程被强杀时永久孤儿化。
- terminal 状态/response 赋值竞态、收尾写盘异常兜底、输出总量上限均位于既有通用实现，不是本次输出捕获改动引入；本轮不扩大为执行服务重构，也不把这些既有风险写成已修复。
- 红绿事实：新增继承输出句柄用例在旧 PIPE 实现稳定复现 `504 != 200`，耗时约 5.077 秒；匿名临时文件实现下为 504/timeout。最终代码在 5 个全新解释器进程中分别完成 38/38，全部 OK。
- 旁路模型关于 Windows/POSIX TemporaryFile 语义的说明由实际 Windows 回归支持；POSIX 本轮未运行，不声称完成 POSIX 实测。发布结论不采用旁路模型的越权“上线”措辞。
