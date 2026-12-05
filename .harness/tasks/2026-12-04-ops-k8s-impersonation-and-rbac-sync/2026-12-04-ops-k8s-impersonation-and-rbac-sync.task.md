# Task Packet: 2026-12-04-ops-k8s-impersonation-and-rbac-sync

Stage 2：受控 Impersonation 执行链路与声明式异步 RBAC 同步控制器

## Goal

将 K8s 资源最终授权交给 Kubernetes 原生 RBAC 执行，并通过声明式异步同步、高优撤销、标签防误删与外部高危漂移检测保持平台与集群一致。

## Primary Layer

business/*

## Dependency Layers

`business/k8s`、`business/opsinit`、`system/auth`。消费 Base 既有的 `businessauth.OwnerLifecycleReader` 与方案 B 的 `contracts.RegisterShutdownHook`。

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
- `docs/contracts/SYSTEM_AUTH_CONTRACT.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`

## Scope

### In

- 受控 Impersonation 访问链路：基于已认证 Base 会话与 Ops 授权表，在 `client_factory` / `client_pool` 服务端派生固定前缀 `pantheon:t<tenantId>:u<userId>` 的 `rest.ImpersonationConfig`（严禁读取或信任前端任何用户/组参数）；提供集群代理 ServiceAccount 最小权限安装清单（绝不使用 `cluster-admin`），并记录真实操作人与模拟身份双审计。
- 声明式异步 RBAC 同步控制器：对比 Ops 期望 Grant 与集群实际 `ClusterRole`/`Role`/`RoleBinding`/`ClusterRoleBinding`，执行幂等创建/更新/删除与指数退避重试；所有平台管理对象打专属标签 `pantheon-ops.io/managed-by=pantheon-ops` 与 `pantheon-ops.io/grant-id`，严禁删除非平台管理的外部 RBAC 对象。
- 撤销高优先级与生命周期联动：撤销/降权失败立即告警并保留待重试任务（集群不可达绝不标 `Revoked`）；控制器定期调用 Base `businessauth.OwnerLifecycleReader` 检查已禁用/删除用户与停用租户并自动转 `Revoking` 清理集群 RBAC；接入 Base 方案 B `contracts.RegisterShutdownHook` 优雅停机与单集群租约锁。
- 外部 RBAC 发现与高危漂移检测：定期对账识别人工修改平台对象或集群内新增高危 RBAC 绑定（`cluster-admin`/Secret 宽读/Impersonation），标记 `Drifted` 并产出安全告警与审计事件（不自动认可为平台授权）。

### Out

- 内网 OIDC / Keycloak 集成（归属 Stage 4）、非 RBAC 业务资源发现与 CMDB 同步中心（归属 Stage 3）。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-k8s-impersonation-and-rbac-sync/summary.md`
- `.harness/evidence/2026-12-04-ops-k8s-impersonation-and-rbac-sync/commands.json`
- `.harness/evidence/2026-12-04-ops-k8s-impersonation-and-rbac-sync/review.md`

### Modify

- `backend/modules/business/k8s/pkg/client_factory.go`
- `backend/modules/business/k8s/pkg/client_pool.go`
- `backend/modules/business/k8s/rbac/rbac.go`
- `backend/modules/business/k8s/cluster/cluster_service.go`
- `backend/modules/business/opsinit/opsinit.go`
- 按任务范围新增 RBAC 同步控制器、对账任务、测试与最小权限集群部署文档。

### Do Not Touch

- Base 锁定快照的共享产品源码
- 非 `pantheon-ops` 管理的外部 K8s RBAC 对象

## Implementation Notes

- 归属 [多集群权限与同步架构计划](../2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md) Stage 2，前置依赖 Stage 1 与 `2026-12-04-ops-base-plan-b-consumption`。
- 顺带清理 `k8s/pkg/client_pool.go` 的 `GetDynamicClient` 未池化与 `Delete` 未 `Evict` 问题，保障多租户 Impersonation 场景下连接安全隔离与零泄漏。

### Source References

- `docs/reviews/pantheon-ops权限整改.txt`
- `backend/modules/business/k8s/pkg/client_factory.go`
- `backend/modules/business/k8s/pkg/client_pool.go`
- `backend/modules/business/k8s/rbac/rbac.go`
- `backend/modules/business/opsinit/opsinit.go`

## Verification Plan

- Windows CGO 运行 `go test -race ./modules/business/k8s/... ./modules/business/opsinit/...`；在获授权隔离 K8s 集群执行授权/升权/降权/撤销/断网重试/外部篡改漂移全链路实测。

### Acceptance Criteria

- 在隔离真实 K8s 集群实测：授权 Viewer 后可通过 Ops 读 Pod、尝试 Scale/Delete 被 K8s 原生 RBAC 返回 403；升级 Operator 后可重启工作负载仍不可读 Secret；撤销授权后 RoleBinding 被删除且集群不可达时停留在 `Revoking` 持续重试而非误标 `Revoked`。
- 在集群中手工存在非平台标签的 RoleBinding 与人工篡改平台 RoleBinding 两种反例下，同步器绝不误删外部绑定，且能检出篡改并触发 `Drifted` 状态与安全告警。
- 禁用 Base 用户或停用租户后，新请求立即阻断且控制器在周期内自动清理对应 K8s RBAC 绑定；Windows CGO `-race` 与隔离集群安全审查全通过。

## Linkage

- Task ID: 2026-12-04-ops-k8s-impersonation-and-rbac-sync
- Task Manifest: .harness/tasks/2026-12-04-ops-k8s-impersonation-and-rbac-sync/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-k8s-impersonation-and-rbac-sync/
- Review File: .harness/evidence/2026-12-04-ops-k8s-impersonation-and-rbac-sync/review.md

## Evidence Required

- 隔离集群 K8s 原生 RBAC 403 实测回执、双身份审计记录、断网撤销重试与外部 RBAC 零误删证据、代理 SA 最小权限清单及独立安全评审。

## Human Gates

- 代理 ServiceAccount 最小权限清单与隔离集群 RBAC 写验收前经维护者确认。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
