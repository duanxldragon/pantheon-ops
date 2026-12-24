---
title: Ops 模块治理收尾（能力契约解耦、Redis 验证与 Linux 主机验收）任务包
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-24
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/module-dependency-matrix.md
  - docs/architecture/module-governance/k8s-cmdb-decoupling.md
  - docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md
  - .harness/tasks/2026-12-24-ops-governance-residual-closeout/intake-card.md
---

# Task Packet: 2026-12-24-ops-governance-residual-closeout

## Goal

关闭模块治理验收矩阵残留 gap（除维护者明确搁置的 Windows WinRM 真机验收外全部关闭）：VMProbeAdapter/血缘改走 `capability.CMDBHostDiscoveryCapability` 不再读写 CMDB 表；Filedist 目标选择契约收敛到 `business/capability` 不再 import cmdb；K8s 后台任务无 Lifecycle 兼容路径不以 `context.Background()` 启动；CI `quality.yml` 接入模块边界/治理门禁；修复 `verify:slice` Windows 端口与 smoke 稳定性；用本地 Redis/MySQL 与 Docker Linux CGO `-race` 复验；在本地后端 + Docker 隔离 Linux SSH 靶机验证 CMDB Linux 主机管理闭环；评审 R-01~R-06 全部关闭。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base-v0.26.5`（锁定 commit `767ec3eb13ce33baafb31a30213b16977308039a`）
- Downstream Consumers: none
- Sync Expectation: `required`
- Release Requirement: `none`

## Dependency Layers

- `platform`: Base 认证、tenant/DataScope、RBAC、HTTP 契约与通用错误语义；不修改 Base。
- `business/*`: capability 契约、cmdb/k8s/filedist/opsinit 组合根装配与验收证据。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: backend-runtime
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/architecture/module-governance/module-dependency-matrix.md`
- `docs/architecture/module-governance/k8s-cmdb-decoupling.md`
- `docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md`
- `.harness/tasks/2026-12-24-ops-governance-residual-closeout/intake-card.md`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- `capability.CMDBHostDiscoveryCapability` + cmdb 实现；k8s/sync VMProbeAdapter 与 lineage 改走 capability，opsinit 仅 CMDB 启用时注入。
- 目标选择 DTO/错误/主 capability 收敛到 `business/capability`（opaque 事务句柄）；filedist 不再 import cmdb；cmdb 保留类型别名兼容 deploy。
- K8s rbac/sync/backup 无 Lifecycle 兼容路径改用可取消的模块上下文并注册唯一命名 shutdown hook。
- 本地 Redis/MySQL 运行 observability 既有测试；Docker Linux CGO `-race` 覆盖受影响包。
- 本地后端 + Docker 隔离 Linux SSH 靶机验证 CMDB Linux 主机管理闭环。
- 维护者 2026-12-24 授权关闭其余 gap：CI `quality.yml` 接入模块边界/治理门禁；修复 `verify:slice` Windows 端口与 smoke 稳定性；关闭评审 R-01~R-06。
- 评审与验收矩阵/STATUS/TASK_INDEX 收口。

### Out

- Windows WinRM 真机验证；Windows 命令执行/巡检/WebShell/文件管理。
- Base 共享契约/系统域改动；HTTP API/权限/i18n/菜单/迁移变更。

## Expected Files

### Create

- `backend/modules/business/capability/target_selection.go`
- `backend/modules/business/cmdb/capability_discovery_test.go`
- `.harness/tasks/2026-12-24-ops-governance-residual-closeout/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-24-ops-governance-residual-closeout.task.md`
- `.harness/evidence/2026-12-24-ops-governance-residual-closeout/{commands.json,summary.md,review.md,acceptance-matrix.md}`

### Modify

- `.github/workflows/quality.yml`
- `scripts/verify-slice.mjs`
- `backend/modules/business/capability/capability.go`
- `backend/modules/business/cmdb/{capability.go,target_selection.go}`
- `backend/modules/business/filedist/{distribution_model.go,distribution_service.go,module.go,target_selection.go,target_selection_test.go}`
- `backend/modules/business/deploy/retire_lifecycle_test.go`
- `backend/modules/business/observability/query_permit_test.go`
- `backend/modules/business/k8s/k8s.go`
- `backend/modules/business/k8s/sync/{engine.go,infra_adapters.go,lineage.go,sync_center_test.go,vm_adapter_gate_test.go}`
- `backend/modules/business/opsinit/opsinit.go`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `frontend/tests/smoke/business/k8s/k8s-pages.spec.ts`
- `docs/reviews/module-governance/{FINAL-ACCEPTANCE.md,MODULE-GOVERNANCE-STATIC-CHECK-DESIGN.md}`
- `.harness/evidence/2026-12-22-ops-mg-acceptance/acceptance-matrix.md`
- `.harness/STATUS.md`, `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 历史归档 evidence
- 已发布迁移文件
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md`、`docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md` 与 `docs/reviews/pantheon-ops-module-governance-taskbook.md`

## Implementation Notes

- capability 包禁止暴露 GORM 类型；`CMDBHostDiscoveryCapability` 只暴露最小投影 `CMDBHostSnapshot` 与 `tenant.Context`，表读写留在 CMDB。
- 目标选择 DTO/错误/主 capability 位于 `business/capability/target_selection.go`，事务绑定使用 opaque `any` 句柄；cmdb 以类型别名兼容 deploy。
- VMProbeAdapter/血缘在 capability 缺失或 `k8s.cmdb.vm_discovery` 关闭时 fail-closed / 降级，不读写 CMDB 表；仅通过 capability 记录 `connectivity_state`/`connectivity_observed_at`。
- K8s 无 Lifecycle 兼容路径创建可取消模块上下文并注册唯一命名 shutdown hook 取消。
- 新增 `capability_discovery_test.go` 覆盖双租户隔离与平台字段保留；`RecordHostConnectivity` 使用 `observedAt.UTC()`。
- `observability` Redis 测试地址按 obs→test→runtime 环境变量回退，密码同步回退。
- `.github/workflows/quality.yml` `docs-governance` 接入 `check:business-boundaries` / `check:module-governance`。
- smoke 稳定性：CMDB 等待 `.arco-select` 非 disabled；k8s 首用例 timeout 90s；`verify-slice` 随机端口改用 41000-41999。

## Verification Plan

- `cd backend && go build ./...`
- `cd backend && go test -count=1 ./modules/business/{filedist,capability,opsinit,cmdb,k8s/sync}/...`
- Docker Linux `golang:1.26` `go test -race -count=1 ./modules/business/{capability,filedist,k8s,opsinit,cmdb,observability,modulegovernance}/...`
- 本地 Redis 下 `go test -race -count=1 ./modules/business/observability/...`
- `npm run verify:slice -- --infra local --scope cmdb`
- `npm run verify:slice -- --infra local --scope k8s`
- `npm run check:business-foundation` 与 harness `check-intake-card`/`check-task-packet`/`check-evidence`/`check-review`/`render-task-index --check`

## Acceptance Criteria

- [x] A1 VMProbeAdapter/血缘与 filedist 不再直接读写 CMDB 表或 import cmdb 类型；能力契约收敛到 capability 且别名兼容 deploy。
- [x] A2 K8s 后台任务不存在以 context.Background() 直接启动的路径；集成关闭/缺失时 fail-closed。
- [x] A3 本地 Redis/MySQL 下 observability 测试与受影响包（含 Docker Linux CGO `-race`）全绿。
- [x] A4 本地后端 + Docker 隔离 Linux 靶机验证 CMDB Linux 主机管理闭环通过（Windows WinRM 显式搁置）。
- [x] A5 CI workflow 接入模块边界/治理门禁；verify:slice smoke 稳定性关闭；评审 R-01~R-06 关闭且无未解决 P0/P1/P2；验收矩阵/STATUS/TASK_INDEX 与证据同步。

## Linkage

- Task ID: `2026-12-24-ops-governance-residual-closeout`
- Task Manifest: `.harness/tasks/2026-12-24-ops-governance-residual-closeout/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-24-ops-governance-residual-closeout/`
- Review File: `.harness/evidence/2026-12-24-ops-governance-residual-closeout/review.md`
- Plan References: `.harness/tasks/2026-12-24-ops-governance-residual-closeout/plan.md`, `.harness/tasks/2026-12-24-ops-governance-residual-closeout/EXECUTION_QUEUE.md`

## Human Gates

- 维护者 2026-12-24 明确授权关闭除 WinRM 外的其余 gap（含 CI workflow 门禁接线与评审 P3 follow-up）。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] Task packet/evidence/STATUS/TASK_INDEX updated and gates pass

## Evidence Required

- `commands.json`: Go build/定向测试、Docker Linux CGO `-race`、本地 Redis observability、verify:slice、Linux 主机验收与 harness 命令结果。
- `summary.md`: 实现摘要、边界、测试/验收证据、残留风险。
- `review.md`: 独立只读评审结论与 machine-readable JSON。
