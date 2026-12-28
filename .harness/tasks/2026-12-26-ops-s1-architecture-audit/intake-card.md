# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L1
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、产品代码/API/DB/权限/菜单/i18n、历史归档 evidence、未跟踪用户任务书（.pr-body-sonar2.md、.harness/CMDB_Phase3_First_Batch_Task_Pack.md、docs/reviews/pantheon-ops-*.md）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: S1 只读架构审查（ARCH-001～010）：以当前代码建立真实模块清单、组合根图、依赖矩阵、数据所有权地图、Capability 契约目录、事件/异步任务地图、耦合审查、迁移兼容性、前端路由权限上下文审查与架构整改分级决策，并输出四条黄金路径 gap 分析。
- Out of Scope: 修复发现的耦合/契约问题；修改 API/DB/权限/菜单/i18n；重写 GraphStage/Deploy DAG；功能开发或微服务拆分。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 当前仓库真实代码与配置为唯一事实源：`backend/modules/business/modulegovernance/{catalog.go,integration.go}`、`opsinit/{opsinit.go,module_plan.go}`、`backend/pkg/database/migrations`、`business-overlay.json`、`frontend/src`；复用 2026-12-22 模块治理设计文档作为参照但以当前代码复核差异；既有审查报告格式与 `.harness` 任务包/证据格式。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（只读审查，不新增/修改权限码）
- Negative / Boundary Cases: 记录模块禁用/集成关闭/硬依赖缺失的降级语义；记录跨租户/DataScope 风险点与后续负向测试任务；不声称已完成未执行的 403 负向验收。

## 5. UI 六态与交互锚点

- UI States & Prototype: 审查前端 8 个业务模块路由前缀守卫、10 个 overlay 模块、38 个组件注册及模块关闭/无权限时的 `PageForbidden` 行为；记录 ModuleGovernance/OpsInit 内部常驻例外候选，由后续 MOD-010 决策；不修改 UI。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 仅记录 i18n 架构归属与契约缺口（ARCH-005/ARCH-010），不修改任何 locale/fallback；迁移仅做一致性/编号审查，不改迁移文件。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-26-ops-s1-architecture-audit.task.md`；`node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-26-ops-s1-architecture-audit/commands.json`；`node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-26-ops-s1-architecture-audit/review.md`
- Open Questions: none
