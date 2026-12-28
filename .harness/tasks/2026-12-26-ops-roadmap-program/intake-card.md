# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**（Base 任务在 Base 仓单独分支/PR 执行）、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、未跟踪用户任务书（.pr-body-sonar2.md、.harness/CMDB_Phase3_First_Batch_Task_Pack.md、docs/reviews/pantheon-ops-*.md）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 建立 Pantheon 路线图执行总任务：S0/S1 只读审查已完成；全量 S0–S8 + BASE-M 任务 ID 映射到 Backlog 与后续独立 harness 任务包；只读阶段不修改产品代码、API、数据库、权限、菜单、i18n。
- Out of Scope: S2 起功能/验收执行（待每个任务独立任务包与准入卡）、GraphStage/Deploy DAG 重写、微服务拆分、跨仓库私有实现复制、降低 CI/Sonar 门禁、使用 Mock 冒充真实验收。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 现有 `.harness` 任务包格式（manifest/plan/EXECUTION_QUEUE/intake-card + task doc + evidence/review）、`docs/reviews/roadmap-2026-12/` 审查报告、既有 CMDB/K8s/Deploy/Observability 实现与 GraphStage/DAG 组件、既有 `verify:slice` / `npm run check:*` / harness 校验脚本。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（本总任务只做规划与只读审查，不新增路由/权限码；后续实现任务逐项定义）
- Negative / Boundary Cases: 后续所有跨模块/远程执行/文件/录屏任务必须覆盖受限角色 403 且拒绝无副作用、跨租户/DataScope 隔离；模块禁用不能仅靠前端菜单隐藏，后端 API/任务必须拒绝。

## 5. UI 六态与交互锚点

- UI States & Prototype: 后续 UX 任务覆盖 loading/empty/error/partial-failure/module-off/no-permission 六态；复用既有 GraphStage 与 Deploy DAG；不新增重复工作台 CRUD 入口。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 后续触碰菜单/权限/i18n/迁移/契约的任务必须同步更新五语言 locale/fallback、权限种子、测试、smoke 与架构文档；Base 共享契约改动仅在 Base 仓独立 PR。
- Verification Command: `npm run check:intake -- --card .harness/tasks/2026-12-26-ops-roadmap-program/intake-card.md --profile pantheon`；`node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-26-ops-roadmap-program.task.md`；`node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- Open Questions: none
