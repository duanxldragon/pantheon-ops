# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移文件、历史归档 evidence、`k8s/service/**`

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 将 `D:\Downloads\Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md` 的 P0–P6 分解纳入 `2026-12-29-ops-next-stage-program`：N0 基线收口，N1 Applications/应用管理模块身份、模块/集成 ID 兼容迁移、导航 IA、跨模块关联与交付收口，N2 架构清债，N3 体验减法、warning triage 与上线 Gate；供执行工具按单任务独立建包推进。
- Out of Scope: 本总任务不直接修改任何产品代码、API、数据库迁移、权限、菜单、i18n 或 Base 共享文件；不扩展 K8s/ArgoCD 新功能；不在 CMDB 新增后端功能。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `.harness/tasks/` 四件套模板（`manifest.json`、`intake-card.md`、`plan.md`、`EXECUTION_QUEUE.md`）、`docs/harness/tasks/*.task.md`、`pantheon-harness/scripts/harness/{check-intake-card,check-task-packet,render-task-index}.mjs`、既有工作区规格 `docs/plans/Pantheon-Ops-下一阶段任务分解包-2026-12-29.md` 与已归档任务书 `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（本总任务为任务分解与队列治理，不改运行时接口；各子任务如 `NEXT-102/103/104/105/201/202` 须在自身 intake-card 中声明精确权限码与 403/跨租户反例）。
- Negative / Boundary Cases: N/A（治理总任务；子任务开工前各自声明负向与跨租户反例，并在 PR 阶段实测验证）。

## 5. UI 六态与交互锚点

- UI States & Prototype: 治理总任务不直接改 UI；`NEXT-001` 补 F7 截图，`NEXT-105`/`NEXT-107` 验证导航与菜单状态，`NEXT-301` 覆盖 loading/empty/error/forbidden/submitting/success 六态及 Light/Dark 1440/390 截图。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A（治理总任务不改 i18n；`NEXT-102` / `NEXT-104` 须同步 `frontend/src/i18n/resources/business/*.ts` 与 `frontend/src/modules/business/v12locales/*.json` 5 语言及后端 `seed.go`）。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-29-ops-next-stage-program/intake-card.md --profile pantheon` && `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-29-ops-next-stage-program.task.md` && `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`
- Open Questions: none
