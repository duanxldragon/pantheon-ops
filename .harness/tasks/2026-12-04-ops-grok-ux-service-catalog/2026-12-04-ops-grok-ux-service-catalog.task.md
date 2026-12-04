# Task Packet: 2026-12-04-ops-grok-ux-service-catalog

服务目录下钻与 CMDB 关联

## Goal

由应用下钻服务、由服务下钻实例，再进入有权限查看的运行资源。

## Primary Layer

business/*

## Dependency Layers

`business/service`、`business/cmdb`。平台层与系统域的共享行为按正式 Base release 消费。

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
- `docs/designs/BUSINESS_SERVICE_MODULE_DESIGN.md`

## Scope

### In

- 保留目录下的应用、服务、服务实例列表，清理父页面和页内三组重复入口。应用行按应用筛服务，服务行按服务筛实例；保留当前筛选、分页、刷新和返回行为，切 Tab 不再丢弃筛选上下文；VM 实例直接显示主机名与 IP（不再仅显示 `Host #id`）并展示 `healthMessage`。
- 复用实例运行态深链与主机详情关系区，按实际数据展示主机、工作负载、部署任务及反向的已知关联；补齐 service 三条子路由 `pagePermission` 与 `HasActiveHostReferences` 租户上下文、CMDB 分组左树右表真过滤联动、CMDB Host Create/Update/Import DataScope 校验，以及 CMDB 主机存储/沉淀已信任 SSH 指纹与复用部署凭据库采集能力。同步菜单、角色和 i18n。

### Out

- 全局拓扑、推断不存在的 CMDB 关系或增加资产类别。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-service-catalog/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-service-catalog/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-service-catalog/review.md`

### Modify

- `frontend/src/modules/business/service/index.ts`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-03、UX-15。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `frontend/src/modules/business/service/index.ts`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- `.harness/evidence/2026-11-30-ops-ux-14-instance-runtime-links/summary.md`
- `.harness/evidence/2026-11-30-ops-cmdb-asset-lifecycle/summary.md`

## Verification Plan

- 前端运行 `npm run test:smoke:business:service`、`npm run test:smoke:business:cmdb`、`npm run check:menu-contract`；为父路径兼容、上下钻和受限关联补断言。

### Acceptance Criteria

- 三列表可独立直达；旧父路径可进入有权限的落点。应用 A 下钻只显示 A 的服务，服务 S 下钻只显示 S 的实例，刷新和返回后筛选可追溯。
- 有权限的实例/主机关联可按键盘打开目标详情或受权列表并返回；无授权、归属变化或资源删除时不展示目标详情数据。现有列表创建、分页和 VM 部署入口继续通过。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-service-catalog
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-service-catalog/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-service-catalog/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-service-catalog/review.md

## Evidence Required

- 在任务证据目录保存候选 SHA、命令与退出码、受权角色与状态检查、截图和适用 provider 回执。
- 检查 1440×900、390px、受影响暗色状态和键盘焦点；独立评审按 L2 留回执或显式缺口。

## Human Gates

- 随父计划完成维护者最终视觉与功能验收；质量门禁异常按仓库契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
