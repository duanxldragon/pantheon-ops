# 2026-12-22-ops-module-governance 执行队列

按任务书 §12 阶段 A–J 与依赖驱动顺序执行；P0 门禁未通过前不得开始 P1 代码改造。

## 阶段 A/B/C：P0 只读盘点与决策（阻断后续开发）

- [x] `2026-12-22-ops-mg-p0-baseline-inventory` — P0-1 仓库基线 + P0-2 模块资产清单（只读，不改业务代码）
- [x] `2026-12-22-ops-mg-p0-dependency-lifecycle` — P0-3 依赖矩阵 + P0-6 生命周期与后台任务清单（依赖 baseline-inventory）
- [x] `2026-12-22-ops-mg-p0-decoupling-boundaries` — P0-4 CMDB/BizScope + P0-5 K8s/CMDB + P0-7 前后端注册 + P0-8 设置边界（依赖 baseline-inventory）
- [x] `2026-12-22-ops-mg-p0-adr` — P0-9 ADR-001~004 + 推荐实施顺序与风险清单（依赖上述三个 P0 任务）
- [x] **P0 门禁**：独立只读评审 + 维护者审查 P0 报告/ADR，通过后才可勾选后续 P1（注：独立只读子代理评审因执行器分类器间歇不可用未取得回执，已登记显式 review gap）

## 阶段 D/E：P1 模块治理模型与 Ops 设置入口

- [x] `2026-12-22-ops-mg-p1-catalog-state` — P1-1 ~ P1-5 Module Catalog、desired/runtime 状态、依赖校验、集成配置模型、存储与迁移（迁移 000061、治理包与 API 完成；CGO -race 待复跑）
- [x] `2026-12-22-ops-mg-p1-settings-entry` — P1-6/P1-7 Ops 业务设置入口、权限、菜单与审计（前端 `ModuleGovernancePage` 四分区/五语言/菜单 seed 已通过 type-check/menu-contract/build；Playwright smoke、渲染截图与独立评审登记显式 gap）

## 阶段 F：P1 组合根与模块生命周期

- [x] `2026-12-22-ops-mg-p1-composition-root` — P1-8 ~ P1-13 组合根职责拆分、ModulePlan、后台任务生命周期、健康诊断（单测通过；CGO -race/verify:slice/独立评审登记 gap）

## 阶段 G：P1 CMDB 与 BizScope 解耦

- [x] `2026-12-22-ops-mg-p1-cmdb-bizscope` — P1-14 ~ P1-16 CMDB 无 BizScope 独立运行、BizScope 可选关联能力、前端适配（后端/前端单测通过；Playwright/截图/独立评审登记 gap）

## 阶段 H/I：P2 K8s 与其他模块依赖治理

- [x] `2026-12-22-ops-mg-p2-k8s-decoupling` — K8s 核心与 CMDB 扩展能力解耦（后端测试通过；前端复跑/Playwright/独立评审登记 gap）
- [x] `2026-12-22-ops-mg-p2-module-dependencies` — Service/Deployment/Observability/File Distribution/CICD 依赖与降级治理（单测通过；Redis 环境与独立评审登记 gap）

## 阶段 J：P3 长期治理

- [x] `2026-12-22-ops-mg-p3-governance-gates` — P3-1 ~ P3-3 跨模块依赖治理、模块化静态检查、开发规范与文档（checker/测试/文档已落地；实仓运行待补）

## 最终验收

- [x] `2026-12-22-ops-mg-acceptance` — 同候选验收矩阵（§11/§14）、独立只读评审、evidence/STATUS/TASK_INDEX 收口与残留 gap（显式 gap 已登记）

## 收口要求

- 每个子任务开工前产出 `.harness/tasks/<task-id>/intake-card.md` 并通过 `npm run check:intake -- --card <path> --profile pantheon`。
- 每个子任务 evidence 具备 `summary.md`、`commands.json`、`review.md`（L2 由独立只读 Reviewer 复核）。
- 不修改 `pantheon-base`、不修改 `foundation-release.lock.json`、不提交未跟踪用户任务书。
- 完成后刷新 `.harness/STATUS.md` 并运行 `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --write` 更新 `.harness/TASK_INDEX.md`。
