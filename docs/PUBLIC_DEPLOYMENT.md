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

1. `publish_public_pages.py`：执行公开子路径构建 → 按 `build_public_review.py` 的当前版本常量构建白名单与脱敏知识快照 → 对每个文本文件执行安全扫描 → 上传 gh-pages → 启用/更新 GitHub Pages → 输出发布报告 `tools/ctp-github-pages-publish.json`。
2. `verify_public_pages.py`：非 JavaScript HTTP 验收，从 `build_public_review.py` 读取当前 release 前缀、公开版本和包版本，覆盖 manifest 与白名单完整性、PUBLIC_AUDIT 一致性、静态 INDEX 原生链接、全部快照文件字节哈希、游戏子路径资产、`public-sources.json` 脱敏结构和安全 404 项，输出 `tools/ctp-github-pages-http-verification.json`。全数通过才算发布完成。
3. 两个 JSON 是本地临时产物，已通过 `.gitignore` 排除，不进入版本库。

## 4. 新增文件如何进入发布

白名单是显式清单，新增文件**不会**自动公开，这是防止内部内容泄漏的有意设计：

1. 把文件加入 `tools/build_public_review.py` 的 `CORE_FILES`（代码/文档/配置）或 `EVIDENCE_FILES`（证据）。证据类还需在 `EVIDENCE_METHODS` 登记验证方法。
2. 二进制媒体（截图、录像）不经正则脱敏扫描：加入白名单前必须人工目检画面，确认无内部路径、IDE 痕迹或其他未脱敏内容，并在评审入口注明目检结论。
3. 重新执行第 3 节两条命令。
4. 每次发布前先看 `PUBLIC_AUDIT.json`：它列出 Git 跟踪但未发布的候选文件及排除原因。验收会校验审计与白名单一致性；含内部特征的路径只以计数形式保留，不列出文件名。

## 5. 失败处理

- 业务回归、世界验收或公开采集任一为非 passed 时，构建直接拒绝发布。
- 安全扫描命中内部路径或凭据特征时构建失败，需先清理内容再发布。
- 验收失败必须保留本轮失败报告；下一轮成功报告覆盖旧结果，不沿用陈旧 PASS。
