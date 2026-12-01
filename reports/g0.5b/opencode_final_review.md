> reviewer · zhanlu/glm-5.3-flash
[0m→ [0mRead game/rover_model.js
[0m→ [0mRead game/world_worker.js
[0m→ [0mRead game/main.js
[0m→ [0mRead game/rover_ui.js
[0m→ [0mRead game/main.js[90m [offset=960][0m→ [0mRead docs/G05B_SOFTWARE_EXPLORATION_DESIGN.md
[0m→ [0mRead reports/g0.5b/model_risks_after.json
[0m→ [0mRead reports/g0.5b/worker_capacity_after.json
[0m→ [0mRead reports/g0.5b/browser_risks_after.json
**G0.5b 工程复审（只读静态分析；范围限指定 4 个 game 文件 + 1 个 docs + 3 个报告，未扫描其他目录）**

---

## 项 1：96 满载时 recoverOperationAdmissionSlot 逐出安全性 + KeyUp 恢复 — **未发现问题**

- rover_model.js:164-172：逐出条件为「终态（:39：completed/ready/disconnected/terminated/superseded）且不在保护集」；活动状态（accepted/input_queued/guest_changed/display_pending/delivered）不在终态集，**活动操作不可能被逐出**。
- rover_model.js:115-133：保护集覆盖 goal、connection、guest.last_operation_id、frame_metadata、control_operations、输入/显示队列项及含 client.frame_id 的操作；全部 96 条受保护时 :169 返回 false，背压保持——与文档 docs:186「若全部 96 条均受保护……仍应保持背压」一致。
- rover_model.js:180-186、722：每 tick 末尾至多尝试逐出一条最旧可逐出项；被拒 up 在 :430-437 于任何 record 之前返回（不发事件），故该空闲恢复入口必要且不会误伤。
- KeyUp 恢复：被拒 up 不清除 input_gestures（仅 :446 在 up 被接受时删除），重试以**新 operation_id**（main.js:753-757 每次生成新 UUID）+ **原 gesture_id** 通过 :431/:434 校验；UI 侧 rover_ui.js:110-121 以 `input_gestures[code] === gesture.id` 为重发前提，与模型判据一致。证据：model_risks_after.json:113-130（96→95→同 gesture 重试成功）、worker_capacity_after.json:38-89（3/3，含 Guest 释放 W）。
- 说明（非问题）：'ready'（连接操作）按 :39 属终态，被 last_operation_id/frame_metadata 引用期间受保护，引用解除后可被历史裁剪逐出——这是设计内裁剪，不是逐出活动操作。

## 项 2：world_worker 分类与 rover_ui 双容量重试一致性 — **未发现问题（附 1 条轻微观察）**

- world_worker.js:279-285：up 阶段按 gesture_mismatch → input_queue_full → operation_capacity_full → not_retryable 分类，retryable 仅限两个容量原因；与 rover_model.js:435-437 的 up 相限（队列 64 / 操作 96）一致。
- rover_ui.js:112-116、335：UI 用同一 `model_policy || ROVER_LIMITS` 表达式复检双容量再重发；:117 与 worker :281 用同一 gesture 判据；down 被拒时 UI :322-326 清除 gesture、不重试，与模型 down 预留（-5）不冲突。
- [轻] world_worker.js:279-280 与 rover_ui.js:112-113 读取 `model_policy.input_queue_capacity/operation_capacity` 兜底，而 rover_model.js:435-437 对输入/操作容量直读 ROVER_LIMITS（对比 :307 的 display 容量有 policy 覆盖口）；当前 ROVER_MODEL_POLICY（:24-36）未定义这两个字段，三方同为 64/96，**今日无实际不一致**；若将来加入 policy 覆盖会静默分叉。需人工确认是否有意只给 display 留覆盖；若否，两侧统一为直读 ROVER_LIMITS 或模型补同款兜底即可。

## 项 3：delivered/drawn/presented 与隐藏视图 ACK — **未发现问题**

- 三态分离：delivered 仅由模型 advanceDisplay 记录（rover_model.js:648-678）；drawn 仅在主线程 drawImage（rover_ui.js:168-184，:176 latestDrawnFrame）；presented 仅在可见性门禁通过后 ACK（rover_ui.js:156-167 检查 panel.hidden/document.hidden/visibilityState/canvas 连接/视口/样式，:164-165 才记 latestPresentedFrame 并回调）。
- 隐藏不 ACK：rover_ui.js:148、269-270 在隐藏期间 syncPresentation 直接返回 false；恢复可见后对**同一已绘制帧**补 ACK，不产生新交付（main.js:689-696 仅 delivered 事件携带位图；758-761 才发 rover_presented）。
- 成果门禁只用 presented_findings：rover_model.js:695-713（呈现时才入架/达标）、rover_ui.js:194-211、main.js:377-385；delivered-only 不触发通知/笔记/样本架。证据：browser_risks_after.json:47-68（隐藏 ACK 暂停、恢复同帧补 ACK 且交付数不变）、:176-199（FINDING-GATE / FINDING-PRESENTED）。
- 幂等：presentRoverFrame 仅接受 client.frame_id 最新交付帧（rover_model.js:681），UI 也只 ACK 最新绘制帧，无旧帧混 ACK、无 drawn 冒充 presented。

## 项 4：文档是否把自动化写成真人验收 — **未发现问题**

- docs:9、212-214：明确「是否进入正式实现等待产品负责人真人试玩结论」「33/33 自动化保留验收不等于真人产品体验通过」「G0.2/G0.3 的真人否决不被新自动化结果覆盖」；:188 明确自动化不得推断「好玩」。
- docs:184-186 对 9/9、3/3、32/32 的表述均指向自动化检查文件，无「真人验收/体验通过」类措辞。
- 报告自述边界：worker_capacity_after.json:93-94 与 browser_risks_after.json:551-552 均写明 visibility_scope 非 human sight、`human_playtest=not_performed_automation_cannot_judge_fun`，execution_class=simulation_model。

---

**[轻] 汇总（非阻断）**：仅项 2 的 policy 兜底分叉观察一条，需人工确认，不影响当前行为。

审核结论：可直接进入真人试玩门禁——四项检查均未发现阻断问题，代码行为与报告证据一致，文档未把自动化冒充真人验收；真人试玩门禁保留，G0.5b 正式实现范围仍以真人试玩反馈为准（docs:9、212-214）。
