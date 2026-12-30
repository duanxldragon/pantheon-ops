---
title: 跨模块关联与架构边界回归
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-106-cross-module-regression

## Goal

回归 CMDB、BizScope、Applications、Deploy、Kubernetes、Observability、FileDist 的 capability/Reader 关联与依赖方向，阻止跨模块私表读取和循环依赖回归。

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
- `docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`
- `.harness/tasks/2026-12-29-ops-next-106-cross-module-regression/intake-card.md`
- `backend/modules/business/capability/**`

## Scope

### In

- capability/Reader 编译期契约回归。
- CMDB → BizScope、Deploy → CMDB/BizScope/Applications、Applications → CMDB/BizScope/Kubernetes/Deploy 的受控关联。
- Observability/FileDist 的 capability setter wiring 与现有静态边界 checker。

### Out

- 不新增业务行为、数据库表、API、权限或 i18n。
- 不修改 Base、k8s/service 或既有业务表。

## Expected Files

### Create

- `backend/modules/business/architecture_contract_test.go`
- `.harness/evidence/2026-12-29-ops-next-106-cross-module-regression/**`

### Modify

- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- 测试只做编译期接口断言，不实例化外部服务，不改变运行时 wiring。
- 既有 `check-business-module-boundaries` 继续作为私表访问门禁，`check-boundaries --strict` 作为跨层门禁；门禁结果写入证据。

## Verification Plan

- `go test ./modules/business`
- `npm run check:business-boundaries`
- `npm run check:boundaries -- --strict`
- `npm run test:module-governance`
- `git diff --check`

## Evidence Required

- capability/Reader 编译测试日志。
- 三类静态边界门禁结果与任何环境缺口说明。

## Human Gates

- 维护者确认本切片仅固化现有边界，不引入新的跨模块依赖。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-106-cross-module-regression`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-106-cross-module-regression/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-106-cross-module-regression/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-106-cross-module-regression/plan.md`, `.harness/tasks/2026-12-29-ops-next-106-cross-module-regression/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-106-cross-module-regression/`
