---
title: OpsInit dashboard 聚合能力化
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-202-dashboard-capabilities

## Goal

移除 OpsInit dashboard 对 Observability、Kubernetes、Deploy、FileDist、ArgoCD 私有表的直接读取，改由各 owner module 提供受控只读聚合能力，并保持现有 dashboard 输出合同。

## Primary Layer

business/*

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`（ARCH-F-04）
- `.harness/tasks/2026-12-29-ops-next-202-dashboard-capabilities/intake-card.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

## Scope

### In

- Owner module dashboard aggregate methods for Observability、K8s、Deploy、FileDist、ArgoCD。
- OpsInit dashboard provider 的 capability 注入和受控读取。
- 多租户上下文传播、现有 dashboard section/todo 输出与回归测试。

### Out

- 不修改 Base、不触碰 `k8s/service`。
- 不改变 API、权限 key、业务表、迁移或 dashboard UI。
- 不新增产品行为；能力缺失/查询失败保持既有零计数兼容。

## Expected Files

### Create

- `backend/modules/business/cicd/argocd/dashboard_capability.go`
- `backend/modules/business/filedist/dashboard_capability.go`
- `.harness/evidence/2026-12-29-ops-next-202-dashboard-capabilities/**`

### Modify

- `backend/modules/business/opsinit/dashboard_provider.go`
- `backend/modules/business/opsinit/dashboard_provider_test.go`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/observability/observability.go`
- `backend/modules/business/k8s/capability.go`
- `backend/modules/business/k8s/cluster/cluster_service.go`
- `backend/modules/business/k8s/reference_capability.go`
- `backend/modules/business/deploy/business_scope_reference.go`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- OpsInit 只依赖各 owner module 的命名 capability method，不携带表名、SQL 或跨模块模型。
- owner method 使用已有 tenant context/scoping；OpsInit 不再自行抽取 tenant ID 并拼接查询。
- capability 缺失或 owner 查询报错时保留原 dashboard 兼容策略，单项计数归零，不阻断其他 dashboard section。

## Verification Plan

- `go test ./modules/business/opsinit ./modules/business/k8s ./modules/business/deploy ./modules/business/filedist ./modules/business/cicd/argocd`
- `npm run check:business-boundaries`
- `npm run check:boundaries -- --strict`
- `npm run test:module-governance`
- `git diff --check`
- `rg` 确认 `opsinit/dashboard_provider.go` 不再包含五张业务私有表名。

## Evidence Required

- owner capability 和 OpsInit wiring 的测试结果。
- dashboard 回归测试、边界/治理检查结果与剩余环境 gap。

## Human Gates

- 无 UI 或外部生产 Gate；维护者仅需在最终交付验收时确认架构边界证据。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-202-dashboard-capabilities`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-202-dashboard-capabilities/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-202-dashboard-capabilities/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-202-dashboard-capabilities/plan.md`, `.harness/tasks/2026-12-29-ops-next-202-dashboard-capabilities/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-202-dashboard-capabilities/`
