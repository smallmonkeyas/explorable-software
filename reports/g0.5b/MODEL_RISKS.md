# G0.5b Rover 模型风险红绿报告

## 1. 范围与证据边界

- 源码根 / Git 根：`D:/prj/explorable-software`。
- 游戏 HEAD：`e75e0b17586ae6c391df00d09941ffb17f308443`；工作区为 dirty，本轮没有 commit、tag、push 或 publish。
- 本报告只证明 `simulation_model`。它不声明生产 CTP、真实 Input/Display、GPU、真人可见性或产品体验结论。
- 纯模型测试：`tools/test_g05b_model_risks.mjs`。同阶段的 UI、Worker、知识和公开边界修改由浏览器报告与 Python 测试另行覆盖。
- 外部 CTP、VDI、GTK 仓库保持只读。

## 2. 历史首批风险

纯 HEAD 旧模型证据保留在 `model_risks_before.json`：

| 证据 | 模型 SHA-256 | 当时结果 |
|---|---|---|
| `model_risks_before.json` | `4097a701d8c70d87fa9ba3ce4a7ad3ba4ea8458686da8be9acc6234f1ea85039` | 0/8 通过 |
| 当前 `model_risks_after.json` | `681e80b7e5df8f82b94ac5472542aabbf1fdada476a1cfcddaacc315d2093091` | 9/9 通过 |

这两份报告测试版本不同，不能把 0/8 与 9/9 当作同一测试集的严格前后对比。旧实现直接失败包括：

- 已接受 down 占用第 64 槽后，匹配 up 被拒绝。
- 110 轮正常点按后 events 突破 480。
- 活动 W 控制操作被裁剪，持续事件失去因果根。
- 两批积压后 operations 突破 96。
- 正常恢复出现根祖先缺失，人工旧断链没有显式截断标记。

对应最小修复包括：down/up 双容量准入、活动引用保护、递归因果闭包、480/96 硬上限、显式 `superseded` 和 `history_truncated`。

## 3. 满载低事件密度的严格红绿复测

新增 RISK-009 后，前后报告绑定同一测试文件：

```text
tools/test_g05b_model_risks.mjs
SHA-256 = 8d49254647078f377cc6a83a1cb0ccc314ffde90cffd39c4153322992ef44889
```

| 证据 | 模型 SHA-256 | 结果 | 关键事实 |
|---|---|---|---|
| `model_risks_capacity_before.json` | `82200136cf96855ad01e330fa541ff7e88f2dfcb879545ef54ea2f1d706b509f` | 8/9，通过除 RISK-009 外的 8 项 | 合法 W up 在 96 被拒绝；两个空转 tick 后仍为 96，无法自主恢复 |
| `model_risks_after.json` | `681e80b7e5df8f82b94ac5472542aabbf1fdada476a1cfcddaacc315d2093091` | 9/9 | 世界推进后自动降为 95；同一 gesture 的 retry up 被接受并最终释放 |

测试夹具只负责构造“已有合法 W down + 96 条可逐出终态历史”的边界。与旧浏览器契约不同，恢复阶段**没有**由测试直接把 96 改成 95；槽位由生产 `advanceRover()` 自主回收。

最小新增策略位于 `game/rover_model.js`：每次世界推进结束时，如果操作历史恰好满载，逐出一条最旧且不受保护的终态操作。活动 Guest 控制、输入队列、Display 队列、当前 Frame、目标和连接引用继续由原 `protectedOperationIds()` 保护。全部 96 条均不可逐出时不会破坏活动状态，也不承诺无条件接受新操作。

## 4. 当前九项模型检查

1. 59 个 down 槽加 5 个合法 release 槽；队列推进后 held/gesture 清空。
2. 110 轮正常 A 点按后的 operations/events 双上限与根祖先闭包。
3. W 长按叠加 110 轮 A 点按，活动操作及持续因果保留。
4. 两批积压的容量、释放和根祖先检查。
5. 新存档恢复后的双上限、完整祖先和无截断标记。
6. 人为删除旧存档父事件后显式标记并可 JSON 序列化。
7. 91/96 的 down/up 准入边界及拒绝时不破坏 gesture。
8. stale Guest/delivered 操作显式 superseded，活动 W 不受误伤。
9. 恰好 96 且低事件密度时自主回收一个终态槽，同 gesture 释放恢复。

## 5. Worker 与浏览器交叉证据

`browser_risks_after.json` 对 8771 的当前 Vite 源码执行为 32/32，通过且场景异常、浏览器错误均为 0。其中新增真实 Worker 场景只在 Worker 源码响应中追加测试夹具消息，用于注入 96 条终态历史；拒绝分类、tick、模型、同 gesture 重试与 Guest 释放均执行生产代码：

- 首次 up：`accepted=false`、`retryable=true`、`retry_reason=operation_capacity_full`。
- 自主恢复：operations 从 96 降为 95。
- 新 `operation_id` 携带原 `gesture_id` 的 retry up：`accepted=true`。
- 最终 `input_gestures.KeyW` 清除，`guest.held_controls.KeyW=false`。

8765 曾是旧静态构建，不能作为当前源码的 Worker 模块入口；最终 32/32 报告明确绑定 `http://127.0.0.1:8771`。这仍是 DOM/layout/viewport 与模型证据，不是真人可见性或生产 CTP scanout。

## 6. 执行结果

- `node tools/test_g05b_model_risks.mjs --phase=before --report=model_risks_capacity_before.json`：预期退出 1，8/9，仅 RISK-009 失败。
- `node tools/test_g05b_model_risks.mjs --phase=after`：退出 0，9/9。
- `npm run test:rover`：退出 0，15/15。
- `GAME_URL=http://127.0.0.1:8771 ... test_g05b_browser_risks.mjs`：退出 0，32/32。
- `python -m unittest discover -s tests -v`：退出 0，37/37；包含模型绑定、stale、公开脱敏和既有协议安全回归。
- `npm run build` 与 `npm run build:public`：均成功；仅有既有大 chunk 警告，未发布。
- 当前模型 SHA-256 已同步到六条 G05B 当前知识的 `model_binding`。

## 7. 未覆盖事项

- 全部操作均受保护且无法逐出时，系统会持续背压；测试不把它伪造成必然恢复。
- 自动化不证明真人长期驾驶、多浏览器、真实 GPU 合成、低端设备或生产 CTP 行为。
- 技术回归不覆盖历史真人“产品体验验收不通过”，也不替代 G0.5b 真人试玩。
