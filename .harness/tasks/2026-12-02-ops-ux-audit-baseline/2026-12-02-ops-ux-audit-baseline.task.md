# Task Packet: 2026-12-02-ops-ux-audit-baseline

UX-00-AUDIT-BASELINE 锁定候选、枚举路由与准备审查环境

## Goal

使每个审查包在同一可复现的候选、角色和数据条件下采证。

## Primary Layer

business/*

## Dependency Layers

业务域负责本任务。平台层和系统域入口按锁定 Base 版本观察，共享问题登记给 Base。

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

- 记录仓库、分支、SHA/构建、审查日期、Go/Gin 与 React/Arco/Vite 实际版本、Base 锁、启动方式、隔离数据库/Redis 和可复现数据准备。
- 沿前后端路由注册、动态菜单、权限、租户及模块开关生成路由种子，核对登录后的路由和深链。为五个分包分配规范路径、别名、参数详情及页内视图。
- 确认普通操作者、受限/只读及审计角色的可用测试身份和租户夹具，查明主题/实际中间断点。收集历史 UX 任务状态与候选差异。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-audit-baseline/baseline.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-baseline/route-seed.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-baseline/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-audit-baseline/summary.md`

### Modify

- 任务状态与证据索引按实际进展更新。

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-AUDIT-BASELINE`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 本包可作为规划入口。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `frontend/src/modules/businessOverlay.ts`
- `frontend/src/core/router/modules.ts`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `backend/modules/business/business_overlay_registry.go`
- `frontend/package-lock.json`
- `backend/go.mod`
- `frontend/playwright.config.ts`
- `.harness/evidence/2026-11-30-ops-release-candidate-acceptance/summary.md`

## Verification Plan

- 在隔离候选记录前后端启动与健康检查，读取仓库 Playwright 配置和可用 smoke。对两个视口检查登录、菜单、路由身份、角色与主题。
- 对适用页保留 1440×900、390×844、实际中间断点、支持主题与关键状态证据。

### Acceptance Criteria

- 运行记录可重放，前后端代码和测试数据可归到同一候选。记录每个不可用的角色、开关、数据或 provider 与对应复验条件。
- 路由种子中每条路由有静态出处、可见条件和唯一审查包。用至少一条业务入口和一条深链完成真实 1440×900、390×844 采证，或如实记录启动阻塞。启动受阻时其余包按同一 checkout 先做代码审查；审查完成门槛保持开放。

## Linkage

- Task ID: 2026-12-02-ops-ux-audit-baseline
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-audit-baseline/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-audit-baseline/
- Review File: .harness/evidence/2026-12-02-ops-ux-audit-baseline/review.md

## Evidence Required

- 记录实际候选 SHA、环境、命令、结果及可复验缺口。

## Human Gates

- 本包按现有环境授权和父计划验收节点推进。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
