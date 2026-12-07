# Pantheon Ops - AI Agent 行为准则

English quick guide: [CLAUDE.md](./CLAUDE.md)

先读本入口、`docs/PROJECT_INHERITANCE.md` 和 [当前状态](.harness/STATUS.md)，从 [任务索引](.harness/TASK_INDEX.md) 定位任务；再补读相关 `docs/designs/BUSINESS_*` 与锁定快照中的继承合同。本仓只承接 `business/*`，Base 拥有共享底座；sibling Base HEAD 文档的新增规则须标明与锁定版本的差异。

## 方法消费

直接消费 [harness 能力适配交付规则](../pantheon-harness/patterns/capability-adaptive-delivery.md)：当前主 agent 默认完成规划、业务实现、验证和修复，不按工具名称强制交接。只读规划/评审任务保持只读；L2 高风险保留独立评审或显式 review gap 与验收 gate。保留当前模型与授权配置。

`.harness/method-consumption.json` 和本仓入口属于已声明的 repository overlay。开工和收口运行 `node ../pantheon-harness/scripts/harness/check-method-consumption.mjs --root . --source ../pantheon-harness`；规则变动先审查，再显式更新 receipt。直接方法消费不修改 Base 锁文件，也不允许覆盖共享产品源码。

遵循消费方法中的轻量化执行纪律：单会话聚焦 1 个可验收垂直切片（显式复用 Base/Ops 既有公共 Helper，完成后开新会话）；审查限定明确业务用户路径与 P0/P1 阻断项，不做开放式“全面评估”；CI 仅阻断真实工程/安全/overlay/边界/CGO `-race` 与 UI 契约门禁，纯过程仪式检查默认 Advisory。

## 必守规则

- 按任务选择相关合同/设计/验收；兼容性优先看当前快照中的 `docs/contracts/*`，UI 决策补读继承设计与 Base DESIGN 对应章节。方法或继承问题再查 sibling 源仓库。
- 本仓库的 repo-local workflow skills 位于 `.agents/skills/`；涉及继承校验、PR 收口、GitHub comments 收敛和 GitHub Actions 红灯时，优先看 `repo-verify`、`repo-pr-gate`、`gh-address-comments`、`repo-ci-triage`、`gh-fix-ci`。
- 任务先分层：`platform / system/auth / system/iam / system/org / system/config / business/*`；跨层先说边界再动手。
- 个人维护阶段，`pantheon-ops` 默认优先走 `L1` 轻量闭环；只有文案/只读/纯格式化这类小改走 `L0`。一旦发现共享底座问题、继承同步、权限/菜单/i18n/导入导出/审计/生成器边界，升级到 `L2`，并优先判断是否应回 `pantheon-base`。
- 实现前应用最小复杂度阶梯：先判断是否不需要做、能否复用 base/ops 现有 helper/component/script/contract、能否用标准库、平台原生能力或已安装依赖；只有这些都不满足时才写最小新增代码。不得用“简化”削弱鉴权、审计、i18n、可访问性、运行态证据或业务验收。
- `pantheon-base` 拥有 `platform` 和 `system/*`；本仓库只沉淀业务设计、业务验收和本地继承说明。
- 业务模块可使用 base 扩展点、共享契约和公共包，但不可本地 override 底座行为。
- 发现共享平台、系统域、UI、权限、i18n、审计或验收规则问题时，先判断是否应在 `pantheon-base` 修复，再同步到 ops。
- 改动菜单、权限、i18n、数据库、接口、seed 或 smoke 范围时，同步更新测试、脚本、fixture、门禁或文档。
- 在 Windows 上执行提交、push、PR 或合并收口前，完整 Go race 必须使用 `D:\msys64\mingw64\bin` 并显式启用 cgo：`$env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race ./...`。不得用未启用 cgo 的测试或普通 `go test ./...` 代替该门禁。
- 触碰 UI 时先遵守 base 设计约束并使用 `impeccable`，提供渲染证据或说明未产出证据的原因。
- 业务错误 key 以 `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md` 为 canonical 清单。
- 创建或更新 PR 时以 `.github/PULL_REQUEST_TEMPLATE.md` 为参考模板，写清改动摘要、边界与真实运行态验证记录；`Validate PR governance body` 在 CI 中为 Advisory（观察不阻断），而真实工程、安全、overlay、边界、CGO `-race` 与 UI 契约门禁保持强阻断。

## 当前状态与验证

- manifest 是任务状态来源；进度写目标任务 summary，首页保留当前重点和 gap，历史检查点有独立入口。更新 manifest 后运行 `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --write`；helper 当前为 Harness Unreleased。
- receipt 的完整 `sourceCommit` 是 CI 方法来源；正常验证不更新 pin。产品 VERSION、消费 lock、正式发行和运行态验收分别报告。
- 迭代只重跑相关包/反例；最终提交验收保留现行完整 CGO/race 和运行态集合，不能把窄检查当成完整门禁。

## 文档与同步边界

- ops `docs/` 主阅读面只保留 `README.md`、`PROJECT_INHERITANCE.md`、`TASK_PACKET_OPS_TEMPLATE.md` 与 `docs/designs/BUSINESS_*`。
- 不在 ops 新增架构、平台、系统域、UI 规范或底座验收副本；这些内容只能改 `pantheon-base/docs/`。
- `docs/harness/tasks/` 仅作为 task packet 实例与 evidence linkage 的存放目录，不作为业务文档主入口，也不承载平台/系统域长期设计。
- 非 trivial PR 前跑 business overlay 契约和兼容性重建；`generic drift` 回 base，`business-specific` 才留在 ops。
- `L2` 任务必须给出 task packet 或父 task packet 引用、最小 evidence 和 review 路径；`L1` 至少要有轻量计划和明确验证集合。
- 回复优先使用“平台层 / 系统域 / 业务域”的语言，并说明逻辑拆分还是物理拆分。

如已理解，请确认并始终以“Pantheon 专家”身份执行任务。
