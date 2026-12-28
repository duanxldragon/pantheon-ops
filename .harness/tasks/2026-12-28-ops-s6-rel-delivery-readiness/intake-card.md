# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、.pr-body-sonar2.md、产品代码/API/DB/权限/菜单/i18n（本轮为验收与证据任务，不做产品改动）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S6 REL-001～014 交付、升级、恢复与容量性能验收：在本地隔离 MySQL/Redis 上实跑安装清单核对、初始化幂等、外部依赖诊断、密钥配置、Foundation 升级校验、迁移前置/中断/回滚、FileDist 与数据库备份恢复演练、密钥凭据恢复、容量模型与性能微基准，并输出验收矩阵、显式 gap 与报告。
- Out of Scope: 修改产品代码/API/DB/权限/菜单/i18n/Base；执行生产库 DDL、生产备份或真实生产恢复；新增性能优化；S7 UX、S8 RC1；S3 FLOW-005～022（维护者指示暂搁置）。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 继承文档与配置 `docs/DEPLOYMENT_GUIDE.md`、`docs/operations/RUNBOOK.md`、`docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md`、`docs/runbooks/TENANT_MIGRATION_RUNBOOK.md`、`.env.example`、`docker-compose.yml`、`foundation-release.lock.json`；overlay 校验脚本 `scripts/business-overlay/check-business-overlay.mjs`、`check-shared-drift.mjs` 与 `tests/scripts/business-overlay/*.test.mjs`；Go 测试 `pkg/database`、`modules/platform`、`modules/business/opsinit`、`modules/business/deploy`、`modules/business/secrets`、`modules/business/credential`、`modules/business/filedist`、`modules/business/cmdb/agent`、`modules/business/cmdb/recording`、`modules/business/cicd/argocd`、`modules/business/k8s/pkg`、`cmd/tenantsizing`、`cmd/server`；既有基准测试；`.tmp/s6-*.mjs` 本地演练脚本。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 运维/安装/恢复验收不新增权限码；沿用既有业务权限与租户隔离测试（FileDist、Agent、录屏、Deploy、凭据、密钥）作为回归范围。
- Negative / Boundary Cases: 迁移 dirty 状态拒绝执行并保留状态；000031 破坏性迁移预检拒绝；损坏旧密钥失败关闭；FileDist 本地演练篡改检测；备份恢复 scratch 库隔离并清理；不触碰生产数据；不落盘或打印凭据。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本轮不改 UI，不新增页面或截图；验收证据为后端/Go/SQL/本地文件演练日志与 JSON。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增或修改 i18n key、权限码、菜单或共享契约；仅归档既有测试证据与报告。
- Verification Command: `npm run check:intake -- --card .harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness/intake-card.md --profile pantheon`；`node .tmp/run-s6-evidence.mjs`（内部逐条调用 `.tmp/s6-exec.mjs` 归档日志）；`node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness.task.md`；`node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/commands.json`；`node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/review.md`；`node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --check`。
- Open Questions: none
