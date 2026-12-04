# Task Packet: 2026-12-04-ops-grok-ux-remediation

Ops 全局审查与 Grok UX 整合整改计划（含 P0 止血、方案 B 与真实执行能力）

## Goal

在同一批次内统筹交付 P0 安全与硬伤止血、Grok UX-01..17 改进、消费 Base 方案 B 去表单化工作台升级，以及空壳模块的真实执行能力补齐，并在同一候选完成集成验收。

## Primary Layer

business/*

## Dependency Layers

`business/*`、`platform`、`system/iam`、`system/config`。平台层与系统域的共享行为按正式 Base release 消费。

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
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 统筹 12 个子任务（Batch 0 P0 安全与阻断级硬伤止血 → Batch 1 业务域体验与隔离完善 → Batch 2 消费 Base 方案 B 正式发行 → Batch 3 去表单化工作台核心页 → Batch 4 补齐空壳模块真实执行能力 → Batch 5 同候选集成终验）。
- 保持既有验收基线，在选定候选上执行安全/跨租户反例、跨模块旅程、角色矩阵、视觉和真实 provider 验收，并与 `pantheon-base` 方案 B 排期对齐交接边界。

### Out

- 改写审查原文、在 Ops 本地直接覆写 Base 共享产品源码、在生产环境执行验收。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-remediation/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-remediation/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-remediation/review.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-remediation/acceptance-matrix.md`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-01 至 UX-17。以 [开发计划](./plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `.harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md`
- `.harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md`
- `.harness/evidence/2026-12-03-ops-live-acceptance/summary.md`
- `docs/contracts/PLATFORM_CONTRACT.md`

## Verification Plan

- 仓库根运行 `npm run check:task-packet`、`npm run check:harness-docs`、方法消费与任务索引检查；对 `.harness` 新任务包使用检查器显式路径。
- 按 plan.md 执行同候选完整 smoke、Windows CGO/race 和继承校验，更新每个子任务的 summary 和父级验收矩阵。

### Acceptance Criteria

- UX-01 至 UX-17 均能从计划定位到责任任务、候选验收回执或包含理由和所有者的承接记录。父子依赖存在且无环。
- 本轮子任务达到共同关闭条件；同候选验证按 plan.md 保存命令、结果、角色、渲染、provider、审查与最终验收回执。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-remediation
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-remediation/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-remediation/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-remediation/review.md

## Evidence Required

- 同一候选的 17 项验收矩阵、各环境与角色的运行回执、真实 provider 与夹具证据来源。
- 记录实际命令、退出码、独立评审或显式缺口及维护者最终验收。

## Human Gates

- 质量门禁异常按维护者契约处理，同候选由维护者完成最终视觉与功能验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
