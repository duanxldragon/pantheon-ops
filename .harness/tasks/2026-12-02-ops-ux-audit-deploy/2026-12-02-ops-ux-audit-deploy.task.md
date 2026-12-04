# Task Packet: 2026-12-02-ops-ux-audit-deploy

UX-00-AUDIT-DEPLOY 部署编排、创建与执行及文件分发审查

## Goal

验证运维人员可以理解模板、确认目标及风险，执行后定位到失败目标与日志并合法恢复。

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

- 核对软件包、模板/步骤、凭据、部署任务与历史入口，审查依赖、条件、失败策略、高级 JSON 和现有编排可视化。
- 分别走独立及服务实例入口，核对来源、目标解析和排除、Schema 分组校验、秘密脱敏、预检、影响范围、预览票据/过期/不可变快照及幂等确认。
- 核对多目标总体和逐目标状态、依赖、当前步骤与耗时、attempt 与日志关联、失败原因及可用重试/取消/回滚。对文件分发覆盖目标作用域、预览、执行和追溯。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-audit-deploy/coverage.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-deploy/journeys.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-deploy/findings.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-deploy/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-audit-deploy/summary.md`

### Modify

- 任务状态与证据索引按实际进展更新。

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-AUDIT-DEPLOY`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-audit-baseline](../2026-12-02-ops-ux-audit-baseline/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `frontend/src/modules/business/deploy/index.ts`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `backend/modules/business/deploy/task_preview.go`
- `frontend/src/modules/business/filedist/index.ts`
- `frontend/tests/smoke/business/deploy/template-experience.spec.ts`
- `frontend/tests/smoke/business/deploy/deploy-pages.spec.ts`

## Verification Plan

- 按 deploy 和 observability-filedist smoke 检视旅程，留真正 Playwright trace；真实执行未就绪时分开记录确定性夹具与 provider 结果。
- 对适用页保留 1440×900、390×844、实际中间断点、支持主题与关键状态证据。

### Acceptance Criteria

- 模板、独立/实例部署创建、失败定位与恢复、文件分发各有阶段表，并区分已实现/部分/缺失/不适用。运行证据覆盖有效和拒绝路径，权限、秘密、快照和失败状态有明确处置。
- 重点有同候选 1440×900/390×844 证据。窄屏逐项尝试切换目标、步骤、日志及返回修改。以已完成的 UX-01 至 UX-07 作为回归基线，记录本轮检查结果。

## Linkage

- Task ID: 2026-12-02-ops-ux-audit-deploy
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-audit-deploy/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-audit-deploy/
- Review File: .harness/evidence/2026-12-02-ops-ux-audit-deploy/review.md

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
