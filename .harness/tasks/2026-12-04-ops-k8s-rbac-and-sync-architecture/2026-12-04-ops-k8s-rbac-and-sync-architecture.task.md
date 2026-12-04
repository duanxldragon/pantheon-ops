# Task Packet: 2026-12-04-ops-k8s-rbac-and-sync-architecture

多集群 K8s RBAC 权限体系与统一资源同步架构演进

## Goal

在不重复建设 IAM 的前提下，建立 Ops 多集群/Namespace 声明式 RBAC 授权、受控 Impersonation/可选 OIDC 身份体系与统一资源反向同步机制，支持独立于 KubeSphere 运行。

## Primary Layer

business/*

## Dependency Layers

`business/k8s`、`business/cmdb`、`business/bizscope`、`business/service`、`business/opsinit`、`system/auth`、`system/iam`。平台层与系统域复用 Base 正式 release，不在 Ops 覆写底座源码。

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
- `docs/contracts/SYSTEM_IAM_CONTRACT.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`

## Scope

### In

- 统筹五个递进阶段：Stage 1 多集群授权模型与四类预定义 K8s 角色模板 → Stage 2 受控 Impersonation 执行链路与声明式异步 RBAC 同步控制器 → Stage 3 统一同步与一致性中心及 K8s 骨架资源自动发现 → Stage 4 内网 OIDC 身份认证独立化（按需激活） → Stage 5 其他基础设施发现扩展（按需激活）。
- 严格遵循 Base-first 边界：复用 Pantheon Base 多租户/用户/角色/Casbin，由 Ops 管理集群/Namespace/角色授权关系与同步对账，由 Kubernetes 原生 RBAC 执行最终资源级授权。

### Out

- 在 Ops 自建第二套用户/租户/IAM 中心、建设完整自定义 K8s RBAC 规则编辑器、跨集群批量写操作、将高频 `Pod`/`Event` 全量持久化至 CMDB、在 Base 侧大规模重构认证架构。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-k8s-rbac-and-sync-architecture/summary.md`
- `.harness/evidence/2026-12-04-ops-k8s-rbac-and-sync-architecture/commands.json`
- `.harness/evidence/2026-12-04-ops-k8s-rbac-and-sync-architecture/review.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- Base 锁定快照的共享产品源码（如需 Base 轻量钩子则先在 `pantheon-base` 排期发版）
- 已发布迁移、历史验收凭证及生产集群配置

## Implementation Notes

- 依据 [pantheon-ops权限整改.txt](../../../docs/reviews/pantheon-ops权限整改.txt) 及 2026-12-04 架构评估修正落地，详细分期与修正理由见 [开发计划](./plan.md)。
- 排期位于 `2026-12-04-ops-grok-ux-remediation` 的 Batch 0（P0 安全止血）与 Batch 2（Base 方案 B 消费）之后，确保不互相冲突并直接复用 Base `RegisterShutdownHook` 等扩展能力。

### Source References

- `docs/reviews/pantheon-ops权限整改.txt`
- `.harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`

## Verification Plan

- 按阶段执行后端 Windows CGO `go test -race ./modules/business/k8s/... ./modules/business/cmdb/...`、前端构建与业务 smoke，以及隔离真实 K8s 集群的多角色/撤销/漂移/发现验收。

### Acceptance Criteria

- Stage 1–3 核心阶段全部在获授权隔离多集群与多租户环境中验证通过：普通用户无法越权访问未授权集群/Namespace，平台管理员不自动拥有 `cluster-admin`，RBAC 撤销与外部漂移检测闭环，K8s 骨架资源自动发现与 CMDB 关联可追溯。
- Stage 4（内网 OIDC）与 Stage 5（非 K8s 基础设施发现）保留清晰激活条件与 PoC 门禁，不在未验证前置条件前盲目开工。
- 全链路通过 Windows MinGW+CGO `go test -race ./...`、前端 lint/type-check/build/smoke、overlay/边界校验、独立安全审查与维护者验收。

## Linkage

- Task ID: 2026-12-04-ops-k8s-rbac-and-sync-architecture
- Task Manifest: .harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-k8s-rbac-and-sync-architecture/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-k8s-rbac-and-sync-architecture/
- Review File: .harness/evidence/2026-12-04-ops-k8s-rbac-and-sync-architecture/review.md

## Evidence Required

- 各阶段候选 SHA、隔离集群原生 RBAC 授权/撤销/漂移实测回执、双身份审计样本、多租户反例回归、1440×900/390px 渲染截图与独立安全评审回执。

## Human Gates

- Stage 1 数据模型与代理 ServiceAccount 最小权限清单由维护者审定；Stage 4/5 按激活条件经维护者拍板启动；最终在隔离集群完成维护者验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
