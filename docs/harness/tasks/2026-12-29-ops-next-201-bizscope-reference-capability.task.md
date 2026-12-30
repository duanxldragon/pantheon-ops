---
title: BizScope 跨模块引用检查能力化
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-201-bizscope-reference-capability

## Goal

移除 BizScope 对 Applications、Kubernetes、Deploy 私有表的直接读取，改由各 owner module 提供只读引用检查 capability，并在能力缺失时 fail-closed。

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
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`（ARCH-F-03）
- `.harness/tasks/2026-12-29-ops-next-201-bizscope-reference-capability/intake-card.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

## Scope

### In

- `BizScopeReferenceReader` capability contract。
- Applications、K8s cluster、Deploy task 的 owner-side reference checks。
- BizScope 删除保护的 capability 注入、租户传播和 fail-closed 行为。
- 相关架构契约与回归测试。

### Out

- 不修改 Base、不触碰 `k8s/service`。
- 不改变 API、权限 key、业务表或迁移。
- 不新增 UI 或产品功能。

## Expected Files

### Create

- `backend/modules/business/deploy/business_scope_reference.go`
- `backend/modules/business/k8s/reference_capability.go`
- `.harness/evidence/2026-12-29-ops-next-201-bizscope-reference-capability/**`

### Modify

- `backend/modules/business/capability/capability.go`
- `backend/modules/business/bizscope/**`
- `backend/modules/business/applications/capability.go`
- `backend/modules/business/k8s/capability.go`
- `backend/modules/business/k8s/cluster/cluster_service.go`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/architecture_contract_test.go`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- `BizScopeReferenceReader` 是只读 owner-module contract，不携带请求输入的表名或 SQL。
- BizScope 要求 Applications、K8s、Deploy 三类 capability 完整注入；缺失时返回稳定错误并拒绝删除。
- owner 查询使用现有 `tenant.Scoper`，GORM 默认排除软删除行。

## Verification Plan

- `go test ./modules/business/bizscope ./modules/business/applications ./modules/business/k8s ./modules/business/deploy ./modules/business/opsinit ./modules/business`
- `npm run check:business-boundaries`
- `npm run check:boundaries -- --strict`
- `npm run test:module-governance`
- `git diff --check`

## Evidence Required

- owner capability、BizScope fail-closed 和组合根 wiring 的测试结果。
- boundary/治理检查结果与剩余 gap。

## Human Gates

- 无 UI 或外部生产 Gate；维护者仅需在最终交付验收时确认架构边界证据。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-201-bizscope-reference-capability`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-201-bizscope-reference-capability/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-201-bizscope-reference-capability/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-201-bizscope-reference-capability/plan.md`, `.harness/tasks/2026-12-29-ops-next-201-bizscope-reference-capability/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-201-bizscope-reference-capability/`
