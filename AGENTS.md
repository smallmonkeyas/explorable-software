# AGENTS.md — Explorable Software / CTP World

## 工作区边界

- 本目录是独立实验与游戏原型工作区。
- `D:/prj/item/ontology`、`D:/prj/item/ctp`、`D:/prj/item/ctp/ctp_client`、`D:/prj/item/cutt/sdk_reform/cutt_vdi`、`D:/prj/item/cutt/cutt_gtk` 及其子仓库均为只读参考；不得修改、清理、提交或切换分支。
- 真实组件适配代码放在本工作区；参考源码只能直接编译或在明确标记的隔离副本中做受控变更。
- 不提交凭据、个人信息、真实用户数据、生产配置或未脱敏日志。

## 证据约束

- 严格区分静态源码推导、仿真模型、真实组件执行、真实系统轨迹与离线回放。
- 不得在前端重写协议算法冒充真实 C++ 执行；不得伪造 TID、时间、因果或真人试玩。
- 64 位整数字段在 JSON 中以十进制字符串传输，禁止经 JavaScript Number 转换。
- 历史 `observations/protocol_world.json` 只用于启动验证、证据查看和回放，不作为实时事件流。
- 失败验证必须覆盖旧 PASS 报告并记录本轮错误；证据生成顺序固定为协议复核、演进实验、交付校验。
- 个人认知账本只能由玩家本人评估，AI 不得代填。

## 工程约定

- Python 依赖安装在项目 `.venv`，不污染系统环境。
- 前端依赖和构建产物分别隔离在 `node_modules` 与 `dist`；原生构建置于各实验的 `build*` 目录。
- 新证据优先使用工作区相对 POSIX 路径；历史绝对路径只在证据生成机解析，并同时保留文件 SHA-256。
- 修改前读取就近源码、真实消费者、CMake 与适用治理规则；参考 CTP 源码仍由中央 `D:/prj/item/ontology/ctp-engineering` 治理。
- OpenCode/Zhanlu 只读审核不能替代构建、运行、自动化测试或真人试玩。
