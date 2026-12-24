---
title: P3 跨模块依赖治理、模块化静态检查与开发规范文档
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-22-ops-mg-p3-governance-gates

## Goal

固化模块边界：治理直接跨模块内部引用与写表，评估并落地模块化静态检查门禁，补齐新模块/capability/后台任务/迁移/前后端注册开发规范，避免长期回退。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base 已有 checker 与共享规则（不复制）。
- `business/*`：Ops 业务模块边界、门禁脚本与开发规范文档。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - architecture-fitness
  - maintainability
  - method-health

## Contract Anchors

- `docs/reviews/pantheon-ops-module-governance-taskbook.md`
- `docs/PROJECT_INHERITANCE.md`
- `business-overlay.json`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P3-1 跨模块依赖治理：检查直接引用其他模块内部 repository/model、跨模块直接写表、共享包放业务逻辑、业务模块循环 import、全局变量共享 Service、重复 DTO、模块间错误码/状态语义不一致；确保业务数据归属唯一、跨模块读走 Reader/Query capability、写走 Command capability、DTO 最小投影、capability 不承载复杂编排、组合根不承载业务规则。
- P3-2 模块化静态检查：在现有 CI/质量门禁基础上评估并落地模块 import 方向、禁止跨模块访问内部 repository/model、模块 ID 与 Catalog 一致、模块路由注册与状态控制一致、迁移文件登记 overlay、前端 registry 与后端 Catalog 一致、后台任务有 Stop/Shutdown、未登记业务目录不进 overlay、Ops 不覆盖 Base-owned 路径等检查；不复制 Base 已有 checker，共享通用规则先 Base-first 再正式 Release 消费。
- P3-3 文档与开发规范：新模块接入流程、新 capability 增加流程、新后台任务生命周期规范、模块依赖声明规范、模块集成定义规范、数据迁移规范、前后端模块注册规范、Base contract 变更流程。

### Out

- 在 Ops 复制 Base 已有 checker 或直接修改 Base-owned 规则。
- 为让检查通过而删除既有安全校验或绕过 overlay。
- 修改 `pantheon-base` 或 `foundation-release.lock.json`。

## Expected Files

### Create

- `scripts/harness/<module-governance-checker>.mjs` 与对应 `tests/scripts/*.test.mjs`（按现有门禁脚本风格；若规则属 Base 通用则先形成 Base-first 任务）
- `docs/designs/MODULE_GOVERNANCE_DEVELOPMENT_GUIDE.md`（或 P0/ADR 约定路径，含新模块/capability/后台任务/迁移/前后端注册规范）
- `docs/reviews/module-governance/MODULE-GOVERNANCE-STATIC-CHECK-DESIGN.md`（或 P0 约定路径）
- `.harness/tasks/2026-12-22-ops-mg-p3-governance-gates/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p3-governance-gates/{summary.md,commands.json,review.md}`

### Modify

- `package.json`（新增 checker 脚本，若适用）
- `.github/workflows/quality.yml`（仅当新增门禁并已通过；不削弱既有门禁）
- `scripts/harness/README.md`（若仓库要求登记 checker）
- `business-overlay.json`（若新增路径/门禁脚本声明）
- `docs/README.md`（文档入口，若新增长期规范文档）
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 优先复用现有门禁脚本与 Base 共享规则；新规则保持零基线，不增加脆弱白名单。
- 新增 checker 必须有失败用例测试，证明门禁真实可失败。
- 文档规范以任务书 P3-3 清单为准，放在 Ops-owned 文档路径并登记 overlay（如适用）。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-p3-governance-gates/intake-card.md --profile pantheon`
- `node scripts/harness/<module-governance-checker>.mjs --root . --strict`
- `npm run test:scripts && npm run check:task-packet-template && npm run check:harness-docs && npm run check:harness-encoding`
- `npm run check:business-overlay && npm run check:inheritance-contract && npm run check:boundaries && npm run check:business-boundaries`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`

## Linkage

- Task ID: `2026-12-22-ops-mg-p3-governance-gates`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p3-governance-gates/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p3-governance-gates/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p3-governance-gates/review.md`

## Evidence Required

- `summary.md`：违规项处置、门禁与文档清单、验证结果。
- `commands.json`：实际命令与结果。
- `review.md`：独立只读评审与 machine-readable JSON。

## Human Gates

- 依赖 G/H/I 模块治理完成；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 门禁规则变更/CI 策略调整属于维护者门禁策略触点，需维护者确认后合入。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
