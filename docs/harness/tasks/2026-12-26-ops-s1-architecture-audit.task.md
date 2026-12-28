---
title: S1 Ops 架构与模块边界审查（ARCH-001～010）任务包
doc_type: Assessment
layer: business/*
status: Archived
updated_at: 2026-12-26
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/architecture/module-governance/module-dependency-matrix.md
  - docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md
  - .harness/tasks/2026-12-26-ops-s1-architecture-audit/intake-card.md
---

# Task Packet: 2026-12-26-ops-s1-architecture-audit

## Goal

以 HEAD `07d54fdb21672386c6244dd24d250cd514eddc7f` 真实代码完成 ARCH-001～010 只读架构与模块边界审查，输出模块清单、组合根图、依赖矩阵、数据所有权地图、Capability 契约目录、事件/异步任务地图、耦合审查、迁移兼容性、前端路由权限审查、整改分级决策与四条黄金路径 gap 分析。

## Primary Layer

business/ops

## Dependency Layers

- platform
- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality
  - method-health

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/architecture/module-governance/module-dependency-matrix.md`
- `docs/architecture/module-governance/module-inventory.md`
- `docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `.harness/tasks/2026-12-26-ops-s1-architecture-audit/intake-card.md`

## Scope

### In

- ARCH-001 真实模块目录清单（后端/前端/路由/数据表/任务/测试）。
- ARCH-002 模块注册与组合根图（`opsinit.Init` 顺序、路由、生命周期、关闭钩子）。
- ARCH-003 模块依赖矩阵（硬依赖、可选集成、外部依赖、运行时/数据引用、降级）。
- ARCH-004 数据所有权地图与模块关闭后的历史数据访问规则。
- ARCH-005 API/Capability 契约目录与缺口。
- ARCH-006 事件与异步任务地图（10 个后台任务、重试/取消/多副本/审计）。
- ARCH-007 模块内聚与跨模块耦合审查。
- ARCH-008 数据库迁移与数据兼容性审查。
- ARCH-009 前端路由、权限和上下文传递审查。
- ARCH-010 架构整改分级决策与四条黄金路径 gap 分析。

### Out

- 修复 ARCH-F-01～10 的代码/契约/文档问题（归后续独立任务）。
- 修改任何产品代码、API、数据库迁移、权限、菜单、i18n 或 Base 文件。
- 重写 GraphStage/Deploy DAG；功能开发或微服务拆分。

## Expected Files

### Create

- `docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md`
- `docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- `docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- `.harness/tasks/2026-12-26-ops-s1-architecture-audit/{intake-card.md,manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-26-ops-s1-architecture-audit.task.md`
- `.harness/evidence/2026-12-26-ops-s1-architecture-audit/{commands.json,summary.md,review.md}`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- 已发布迁移文件
- 历史归档 evidence
- `.pr-body-sonar2.md`

## Implementation Notes

- 以当前 HEAD 代码为准，旧架构文档只作参照并标出差异（ARCH-F-05）。
- 跨模块依赖由 import 边扫描 + 组合根装配核对，不能只按目录推断。
- 黄金路径 gap 区分已有实现/已有证据/本轮复核/未验证；不虚构已实测。

## Verification Plan

- `node ../pantheon-harness/scripts/harness/check-task-packet.mjs --root . docs/harness/tasks/2026-12-26-ops-s1-architecture-audit.task.md`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --root . --strict .harness/evidence/2026-12-26-ops-s1-architecture-audit/commands.json`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --root . --strict .harness/evidence/2026-12-26-ops-s1-architecture-audit/review.md`
- Overlay 迁移一致性自检：`business-overlay.json` 52 个 businessMigrations 与 `backend/pkg/database/migrations` 同名副本字节一致（0 差异）。

## Linkage

- Task ID: `2026-12-26-ops-s1-architecture-audit`
- Task Manifest: `.harness/tasks/2026-12-26-ops-s1-architecture-audit/manifest.json`
- OpenSpec Change: `none`
- Superpowers Plan: `.harness/tasks/2026-12-26-ops-s1-architecture-audit/plan.md`
- Evidence Directory: `.harness/evidence/2026-12-26-ops-s1-architecture-audit/`
- Review File: `.harness/evidence/2026-12-26-ops-s1-architecture-audit/review.md`
- Plan References: `.harness/tasks/2026-12-26-ops-s1-architecture-audit/plan.md`, `.harness/tasks/2026-12-26-ops-s1-architecture-audit/EXECUTION_QUEUE.md`

## Evidence Required

- `S1-ARCHITECTURE-AUDIT.md` 覆盖 ARCH-001～010。
- `S0-S1-FINDINGS.md` 每条发现附文件/行号/命令证据。
- `ROADMAP-BACKLOG.md` 覆盖全部路线图任务 ID。
- `commands.json` / `summary.md` / `review.md` 完整并通过严格校验。

## Human Gates

- ARCH-010：维护者对 ARCH-F-01/02 修复或书面接受、ARCH-F-03/F-04 能力化或例外作出裁决。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
