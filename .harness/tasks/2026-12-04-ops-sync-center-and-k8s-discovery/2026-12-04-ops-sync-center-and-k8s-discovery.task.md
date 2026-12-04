# Task Packet: 2026-12-04-ops-sync-center-and-k8s-discovery

Stage 3：统一同步与一致性中心及 K8s 骨架资源自动发现

## Goal

在 Ops 内建立统一同步与一致性模块及控制台，基于明确的数据所有权自动发现 K8s 骨架资源并与 CMDB/业务域/服务目录建立真实关联。

## Primary Layer

business/*

## Dependency Layers

`business/k8s`、`business/cmdb`、`business/bizscope`、`business/service`、`business/opsinit`。后台同步协程接入 Base `contracts.RegisterShutdownHook`。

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
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`

## Scope

### In

- 在 Ops 内部建立统一同步与一致性基础模块：统一管理数据源连接态、同步任务状态（`Pending/Running/Success/Failed/Partial/Cancelled`）、单集群分布式租约锁（防多副本并发写冲突）、幂等重试、差异记录与异常告警，全部后台协程接入 Base `contracts.RegisterShutdownHook`。
- 落实三类数据所有权边界：外部权威（K8s 骨架资源）、Ops 权威（业务域/负责人/维护窗口/授权关系）、双方可改（RBAC/部分标签/关联），确保重复同步绝不覆盖 Ops 侧维护的业务属性。
- 实现 K8s 骨架资源（Cluster/Node/Namespace/Deployment/StatefulSet/DaemonSet/Service/Ingress/PV/PVC）的 List 初次发现 + ResourceVersion 定期对账（以及低频资源可控 Watch），落地 5 态生命周期（`Discovered/Managed/Drifted/Unreachable/Deleted`）；高频 `Pod` 与 `Event` 保持实时直连/短缓存不落 CMDB 主表。
- 打通 `业务域 → 应用/服务 → Deployment → Node → CMDB VM` 自动关联视图，并提供统一同步与差异控制台页面（查看数据源健康、新增/变更/删除/权限差异/高危差异与一键重试）。

### Out

- 将高频 `Pod`/`Event` 全量落库、自动接管所有未确认外部资源、非 K8s 基础设施同步（归属 Stage 5）、复杂双向冲突自动合并引擎。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-sync-center-and-k8s-discovery/summary.md`
- `.harness/evidence/2026-12-04-ops-sync-center-and-k8s-discovery/commands.json`
- `.harness/evidence/2026-12-04-ops-sync-center-and-k8s-discovery/review.md`

### Modify

- `business-overlay.json`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/k8s/k8s.go`
- `backend/modules/business/cmdb/cmdb.go`
- 按任务范围新增同步中心模块、迁移、权限、菜单、locale、前端控制台与测试。

### Do Not Touch

- Base 锁定快照的共享产品源码
- 已发布迁移与生产环境配置

## Implementation Notes

- 归属 [多集群权限与同步架构计划](../2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md) Stage 3，前置依赖 Stage 2 与 `2026-12-04-ops-real-executors-k8s-and-obs`。
- 第一步先以 List + ResourceVersion 定期对账跑通稳定性与性能基线，再对低频骨架资源按需启用可控 Watch，避免多集群并发 Watch 冲击数据库。

### Source References

- `docs/reviews/pantheon-ops权限整改.txt`
- `backend/modules/business/k8s/cluster/cluster_service.go`
- `backend/modules/business/cmdb/host/host_service.go`
- `backend/modules/business/service/service.go`
- `backend/modules/business/opsinit/opsinit.go`

## Verification Plan

- Windows CGO 运行 `go test -race ./modules/business/...`；前端运行 lint/type-check/build 与业务 smoke；在隔离集群执行外部 kubectl 变更发现与属性保真验收。

### Acceptance Criteria

- 在隔离集群外部通过 `kubectl` 创建/修改/删除 Deployment/Service/Ingress 后，同步中心自动识别新增/变更/删除并更新 `Discovered/Managed/Drifted/Deleted` 状态，且已绑定的 Ops 业务负责人与业务域属性不被覆盖。
- Node IP 自动匹配 CMDB VM 并展示 `业务域 → 应用 → Deployment → Node → VM` 关系；双副本并发压测下租约锁保证无重复写与死锁，同步失败可幂等重试并上报异常。
- 同步中心控制台通过 1440×900/390px 明暗视觉、权限隔离、Windows CGO `-race` 与业务 smoke 验收。

## Linkage

- Task ID: 2026-12-04-ops-sync-center-and-k8s-discovery
- Task Manifest: .harness/tasks/2026-12-04-ops-sync-center-and-k8s-discovery/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-sync-center-and-k8s-discovery/
- Review File: .harness/evidence/2026-12-04-ops-sync-center-and-k8s-discovery/review.md

## Evidence Required

- 外部 `kubectl` 变更发现回执、业务属性保真测试、多副本租约锁并发 race 证据、控制台截图与独立评审。

## Human Gates

- 同步中心数据表、菜单入口与自动发现纳管策略在开工前经维护者确认。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
