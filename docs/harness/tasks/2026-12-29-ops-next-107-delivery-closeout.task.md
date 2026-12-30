---
title: 文档、测试与交付收口
doc_type: Plan
layer: business/*
status: Archived
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
---

# Task Packet: 2026-12-29-ops-next-107-delivery-closeout

## Goal

同步 Applications 身份、导航 IA、模块依赖矩阵、状态入口与任务索引，并复跑交付门禁，明确剩余外部环境和视觉验收缺口。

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
- `.harness/tasks/2026-12-29-ops-next-107-delivery-closeout/intake-card.md`
- `.harness/tasks/2026-12-29-ops-next-stage-program/EXECUTION_QUEUE.md`

## Scope

### In

- Applications canonical identity 与 Service 领域语义的设计文档同步。
- 业务模块依赖矩阵和导航 IA 文档。
- README、STATUS、TASK_INDEX 和 NEXT-101～107 证据链。
- 交付前静态、类型、业务和 frontend contract 门禁。

### Out

- 不新增产品功能，不改变 API、权限、业务表、Base 或 k8s/service。
- 不伪造真实外部环境、浏览器截图或人工签署证据。

## Expected Files

### Create

- `docs/architecture/business-navigation-ia.md`
- `.harness/evidence/2026-12-29-ops-next-107-delivery-closeout/**`

### Modify

- `README.md`
- `docs/README.md`
- `.harness/STATUS.md`
- `docs/designs/BUSINESS_SERVICE_MODULE_DESIGN.md`
- `docs/architecture/module-governance/module-dependency-matrix.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/business/k8s/service/**`

## Implementation Notes

- 文档明确 Applications 的 canonical module ID/path，同时保留 Service 领域语义、权限 key、API group、表名和旧页面路由。
- 导航 IA 文档记录 M 目录 owner、子模块挂接、权限祖先和空目录隐藏规则。
- 证据将区分静态通过、外部 Redis 缺口、浏览器视觉未渲染和待维护者人工 Gate。

## Verification Plan

- `go test ./modules/business`
- `npm run check:business-overlay`
- `npm run check:business-boundaries`
- `npm run check:boundaries -- --strict`
- `npm run check:docs-frontmatter`
- `npm run check:task-packet`
- `npm run test:business-ui-contract`
- `node scripts/run-frontend-typecheck.mjs`
- `git diff --check`

## Evidence Required

- 文档/任务索引更新清单。
- 各门禁日志与已知外部环境 gap。
- Review 明确 NEXT-201+、真实生产规模、浏览器视觉和人工签署仍未完成。

## Human Gates

- 维护者最终视觉/功能验收与 RC1-012/生产 Gate 仍需单独签署。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## Linkage

- Task ID: `2026-12-29-ops-next-107-delivery-closeout`
- Task Manifest: `.harness/tasks/2026-12-29-ops-next-107-delivery-closeout/manifest.json`
- OpenSpec Change: `none`
- Review File: `.harness/evidence/2026-12-29-ops-next-107-delivery-closeout/review.md`
- Plan References: `.harness/tasks/2026-12-29-ops-next-107-delivery-closeout/plan.md`, `.harness/tasks/2026-12-29-ops-next-107-delivery-closeout/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-29-ops-next-107-delivery-closeout/`
