# Task Packet: 2026-12-02-ops-ux-audit-resources

UX-00-AUDIT-RESOURCES CMDB、业务域、服务目录与资源关系审查

## Goal

验证操作者能沿业务归属定位实例、真实资源和关联变更，区分空关系、未知和受限状态。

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

- 覆盖主机目录与详情、动态分组、标签和真实可见的其他资源类型，核对检索、筛选、自定义属性、健康与生命周期、变更、关系和操作。集群、中间件、数据库等范围项标注其真实落点或缺失证据。
- 从业务域和应用/服务追到实例、环境、主机或集群与部署任务，再核对正反向入口。Pod→Node→VM 等关系仅核对当前数据能证明的链路。

### Out

- 产品实现和生产操作。已发现的产品缺口进入问题台账。

## Expected Files

### Create

- `.harness/evidence/2026-12-02-ops-ux-audit-resources/coverage.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-resources/journeys.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-resources/findings.md`
- `.harness/evidence/2026-12-02-ops-ux-audit-resources/commands.json`
- `.harness/evidence/2026-12-02-ops-ux-audit-resources/summary.md`

### Modify

- 任务状态与证据索引按实际进展更新。

### Do Not Touch

- 业务/共享产品源码、已发布迁移、历史证据原件和现有环境授权。

## Implementation Notes

- 编号 `UX-00-AUDIT-RESOURCES`。工作流、证据与状态规则见[父计划](../2026-12-02-ops-ux-overhaul/plan.md)。
- 前置任务 [2026-12-02-ops-ux-audit-baseline](../2026-12-02-ops-ux-audit-baseline/manifest.json)。
- 优先复用现有组件、API、smoke 和范围相同的历史证据。引用历史结果时说明候选差异及复核范围。

### Source References

- `frontend/src/modules/business/cmdb/index.ts`
- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- `frontend/src/modules/business/bizscope/index.ts`
- `frontend/src/modules/business/bizscope/BizScopeDetail.tsx`
- `frontend/src/modules/business/service/index.ts`
- `frontend/src/modules/business/service/ServiceInstanceDetails.tsx`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `frontend/tests/smoke/business/service/service-pages.spec.ts`

## Verification Plan

- 从现有 CMDB 和服务 smoke 扩展审查记录，核对已登记 CMDB 生命周期、UX-13/14 的候选证据。
- 对适用页保留 1440×900、390×844、实际中间断点、支持主题与关键状态证据。

### Acceptance Criteria

- 每条资源/归属路由及关键子视图记录来源、页面模式、已建模关系和正反向入口。受限角色的链接和数据范围有实际证据或复验条件。
- 真实桌面与窄屏覆盖筛选→详情→关联入口→返回，以及无关系、不可访问和错误状态。区分 API 有数据但 UI 未展示与数据源缺失。

## Linkage

- Task ID: 2026-12-02-ops-ux-audit-resources
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-audit-resources/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-audit-resources/
- Review File: .harness/evidence/2026-12-02-ops-ux-audit-resources/review.md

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
