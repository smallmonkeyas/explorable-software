# 公开发布手册（GitHub Pages 镜像）

> 适用对象：本工作区维护者。评审方只读镜像内容，不执行本手册。本手册不进入公开快照。

## 1. 发布对象与边界

- 目标：GitHub 仓库 `https://github.com/smallmonkeyas/explorable-software` 的 `gh-pages` 分支，经 GitHub Pages 公开服务。
- 内容：由 `tools/build_public_review.py` 生成的脱敏白名单快照（manifest 列出的文件）加上前端 `dist/` 游戏构建。内部 CTP、VDI、GTK、Ontology 内容、内部源码登记和个人认知账本不发布。
- 每次发布生成唯一 `release_id`，写入 VERSION.txt、manifest.json、REVIEW.md、CHANGELOG.md、PUBLIC_AUDIT.json 等所有产物；不存在"同一 ID、不同内容"的浮动版本。给外部评审时引用具体发布 ID 或 gh-pages 提交哈希。

## 2. 前置条件

- 项目 `.venv` 已创建（构建与验收脚本由 `.venv` 解释器执行）。
- 游戏有改动时可先执行 `npm run build` 做本地根路径复核；发布脚本会再执行 `npm run build:public`，以 `/explorable-software/play/` 为资产基路径重新构建，再复制到镜像 `play/` 子路径。
- `npm run build` 和 `npm run build:public` 都会生成只含脱敏知识说明的 `dist/public-sources.json`；正式发布会写入本次 `release_id` 后同时放入游戏和公开评审副本。
- `git credential` 已存 GitHub 凭据。发布脚本通过 `git credential fill` 读取；凭据不进入脚本、快照或报告。建议使用 fine-grained PAT，仅授予本仓库 `Contents: Read and write`（写 gh-pages 分支）。Pages 配置已就位时脚本跳过 `/pages` 写接口；仅在 Pages 尚未启用或配置不符时，才需要额外授予 `Administration: Read and write`（GitHub 将站点配置修改归入该权限，`Pages: Read and write` 只覆盖状态/构建查询）。

## 3. 一键发布与验收

在本工作区根目录按顺序执行：

```powershell
.venv\Scripts\python.exe tools\publish_public_pages.py
.venv\Scripts\python.exe tools\verify_public_pages.py
```

1. `publish_public_pages.py`：执行公开子路径构建 → 按 `build_public_review.py` 的当前版本常量构建白名单与脱敏知识快照 → 将 evidence JSON 转换为独立公开副本并复扫 → 对其余文本文件执行安全扫描 → 以非强制追加提交上传 gh-pages → 启用/更新 GitHub Pages → 输出发布报告 `tools/ctp-github-pages-publish.json`。
2. 内部原始 evidence JSON 不改写。公开副本由 `tools/public_evidence_sanitizer.py` 递归脱敏，新增 `public_redaction` 来源信息；manifest 同时登记公开副本 SHA-256 和内部原始报告 SHA-256，并保留内部报告原始 `generated_at`。`result`、`summary`、通过计数、check 身份及结果、`source_files` 绑定若发生变化，构建必须失败。
3. 递归规则覆盖源码正文、源码位置、内部目录、原始日志、请求/响应正文、headers、错误堆栈和凭据等字段。未知字段若含登记源码范围的单行或连续三行指纹，构建直接阻断；不得仅靠删除某个已知字段认定安全。
4. `verify_public_pages.py`：非 JavaScript HTTP 验收，从 `build_public_review.py` 读取当前 release 前缀、公开版本和包版本，覆盖 manifest 与白名单完整性、PUBLIC_AUDIT 一致性、静态 INDEX 原生链接、全部快照文件字节哈希、游戏子路径资产、`public-sources.json` 脱敏结构和安全 404 项；同时从实际公开 URL 重新下载所有 evidence JSON，复核内外哈希绑定、登记源码指纹和递归字段，输出 `tools/ctp-github-pages-http-verification.json`。全数通过才算当前发布技术验收完成。
5. 两个 JSON 是本地临时产物，已通过 `.gitignore` 排除，不进入版本库。

## 4. 新增文件如何进入发布

白名单是显式清单，新增文件**不会**自动公开，这是防止内部内容泄漏的有意设计：

1. 把文件加入 `tools/build_public_review.py` 的 `CORE_FILES`（代码/文档/配置）或 `EVIDENCE_FILES`（证据）。证据类还需在 `EVIDENCE_METHODS` 登记验证方法。
2. 二进制媒体（截图、录像）不经正则脱敏扫描：加入白名单前必须人工或明确标注身份的视觉复核画面，确认无内部源码正文、内部路径、IDE 痕迹、凭据或个人信息，并在评审入口注明复核结论。录像还须用 `tools/verify_video_playback.mjs` 实际解码并播放至 `ended`，记录解码帧数与丢帧数；文件存在、非零时长或哈希正确均不足以证明可播放。抽帧联系图用于辅助复核，但不是逐帧保密证明，也不能替代真人试玩。
3. 重新执行第 3 节两条命令。
4. 每次发布前先看 `PUBLIC_AUDIT.json`：它列出 Git 跟踪但未发布的候选文件及排除原因。验收会校验审计与白名单一致性；含内部特征的路径只以计数形式保留，不列出文件名。

## 5. 历史公开范围与事件处置

- 普通发布是对 `gh-pages` 的非强制追加提交，只替换当前站点文件。它**不会**删除旧提交、旧 release 或基于固定提交仍可访问的历史文件，也不等于历史公开风险已经清除。
- 怀疑历史泄露时，使用 `tools/audit_public_history.py` 按历史 manifest 枚举并核验实际公开 JSON。扫描结果必须区分完成、不完整和已确认暴露；未取得字节、哈希不匹配或网络失败均不得计为已扫描。
- 内部原始泄露证据应保全在受权限控制且不进入公开白名单的位置。公开报告只保留字段路径、规则、哈希和影响范围，不复制敏感正文。
- 未经明确授权，不重写远程历史、不强制推送、不删除历史分支或提交。是否需要企业安全流程、凭据轮换、历史清除或其他处置由负责人另行裁决；即使决定清理历史，也必须先保全审计证据并评估缓存、 fork 和已下载副本等不可召回范围。
- 自动源码指纹扫描只覆盖当前登记的源码范围与既定规则，不能证明未登记、已变化的历史源码或所有媒体瞬时帧绝对不存在敏感内容。

## 6. 失败处理

- 业务回归、世界验收或公开采集任一为非 passed 时，构建直接拒绝发布。
- 安全扫描命中内部路径或凭据特征时构建失败，需先清理内容再发布。
- 验收失败必须保留本轮失败报告；下一轮成功报告覆盖旧结果，不沿用陈旧 PASS。
