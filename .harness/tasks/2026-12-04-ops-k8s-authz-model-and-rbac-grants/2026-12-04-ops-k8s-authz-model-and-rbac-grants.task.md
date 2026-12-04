# Task Packet: 2026-12-04-ops-k8s-authz-model-and-rbac-grants

Stage 1：多集群授权模型、预定义 K8s 角色模板与授权管理

## Goal

建立平台/租户/普通用户三层视角下的集群与 Namespace 授权模型、四类预定义 K8s 角色模板及 7 态授权生命周期管理，升级替代旧 `NamespaceBinding`。

## Primary Layer

business/*

## Dependency Layers

`business/k8s`、`system/iam`。平台层与系统域复用 Base 正式 release。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/contracts/SYSTEM_IAM_CONTRACT.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`

## Scope

### In

- 建立租户-集群授权关系表（`biz_k8s_tenant_cluster_grant`）、用户-集群/Namespace 授权表（`biz_k8s_rbac_grant`，含 7 态状态机 `Pending/Active/Updating/Revoking/Revoked/Failed/Drifted` 与期望角色版本）及与既有 `biz_k8s_namespace_binding` 的平滑兼容升级迁移。
- 定义并版本化管理四类预定义 K8s 角色模板：`k8s_viewer`、`k8s_operator`、`k8s_namespace_admin`、`k8s_cluster_admin`（严格排除原生 `cluster-admin`、任意 RBAC 修改、未授权 Secret 读取、特权 Pod、宿主机访问与 Impersonation 权限）。
- 严格落实平台管理权限与集群资源权限分离：平台管理员负责集群纳管与租户授权，租户管理员仅管理本租户已授权集群下的用户/Namespace 授权，普通用户仅见已授权集群与 Namespace，后端全链路校验租户+集群+Namespace+角色。
- 提供集群授权/Namespace 授权管理 API、完整操作审计（租户/操作人/目标集群/NS/操作前后状态/请求 ID）与前端授权管理工作台视图。

### Out

- 自定义任意 Kubernetes Role/ClusterRole 规则编辑器、异步 RBAC 对账器与 Impersonation（归属 Stage 2）、第二套 IAM 用户系统。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-k8s-authz-model-and-rbac-grants/summary.md`
- `.harness/evidence/2026-12-04-ops-k8s-authz-model-and-rbac-grants/commands.json`
- `.harness/evidence/2026-12-04-ops-k8s-authz-model-and-rbac-grants/review.md`

### Modify

- `business-overlay.json`
- `backend/modules/business/k8s/rbac/rbac.go`
- `backend/modules/business/k8s/namespace/namespace_service.go`
- `backend/modules/business/k8s/k8s.go`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- 按任务范围新增版本化迁移、权限 seed、locale、单测与 smoke。

### Do Not Touch

- Base 锁定快照的共享产品源码
- 已发布迁移与生产环境配置

## Implementation Notes

- 归属 [多集群权限与同步架构计划](../2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md) Stage 1，前置依赖 `2026-12-04-ops-p0-security-and-blockers` 与 `2026-12-04-ops-grok-ux-k8s-context`。
- 新增业务迁移必须按 `docs/PROJECT_INHERITANCE.md` 第 8 节规范登记在 `business-overlay.json` 的 `businessMigrations`。

### Source References

- `docs/reviews/pantheon-ops权限整改.txt`
- `backend/modules/business/k8s/rbac/rbac.go`
- `backend/modules/business/k8s/namespace/namespace_service.go`
- `backend/modules/business/k8s/cluster/cluster_service.go`

## Verification Plan

- Windows CGO 运行 `go test -race ./modules/business/k8s/...`；前端运行 lint/type-check/build 与 `npm run test:smoke:business:k8s`；仓库根运行 `npm run check:business-foundation` 与 `npm run check:harness-permission-contract`。

### Acceptance Criteria

- 租户管理员只能对本租户已获授权的集群分配本租户用户的 Namespace/集群预定义角色，跨租户或未授权集群请求一律 403；平台管理员未显式获颁集群角色时不自动获得集群资源写权限。
- 四类预定义角色模板不含高危越权规则，授权变更/撤销完整经历 7 态状态机并写入含前后状态与请求 ID 的审计记录。
- 版本化迁移 up/down 幂等且兼容既有 `biz_k8s_namespace_binding` 数据；Windows CGO `-race`、权限契约与前端 1440×900/390px 渲染回归通过。

## Linkage

- Task ID: 2026-12-04-ops-k8s-authz-model-and-rbac-grants
- Task Manifest: .harness/tasks/2026-12-04-ops-k8s-authz-model-and-rbac-grants/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-k8s-authz-model-and-rbac-grants/
- Review File: .harness/evidence/2026-12-04-ops-k8s-authz-model-and-rbac-grants/review.md

## Evidence Required

- 三层角色（平台管理员/租户管理员/普通用户）授权矩阵测试、迁移双路径校验、审计样例、1440×900/390px 截图与安全评审回执。

## Human Gates

- 四类预定义角色模板权限清单与表结构设计在开工前经维护者确认。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
