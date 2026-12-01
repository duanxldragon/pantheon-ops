---
title: "CMDB 资产生命周期与邻接关系"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-30-ops-cmdb-asset-lifecycle

## Goal

明确资产来源、最近采集时间、可靠性和失联状态，并把 CMDB 主机详情作为可追溯的资产上下文；关系保持邻接，不做全屏拓扑。

## Primary Layer

business/*

## Dependency Layers

业务域拥有本任务。平台层与系统域按 Ops 当前锁定的 Base release 使用，共享变更按正式继承流程处理。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 复核 Host 现有 lifecycle/connectivity 字段，补充资产来源、可靠性或最近采集展示，统一失联状态语义；主机详情保留服务实例与最近部署的邻接关系和可追溯操作。

### Out

- 云/虚拟化/K8s 外部发现 provider、全屏拓扑、影响分析、自动资产采集与关系推断。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-cmdb-asset-lifecycle/summary.md`
- `.harness/evidence/2026-11-30-ops-cmdb-asset-lifecycle/commands.json`
- `.harness/evidence/2026-11-30-ops-cmdb-asset-lifecycle/review.md`
- `backend/pkg/database/migrations/000048_cmdb_asset_lifecycle.up.sql`
- `backend/pkg/database/migrations/000048_cmdb_asset_lifecycle.down.sql`

### Modify

- `backend/modules/business/cmdb/host/host_model.go`
- `backend/modules/business/cmdb/host/host_dto.go`
- `backend/modules/business/cmdb/host/host_service.go`
- `backend/modules/business/cmdb/host/host_state.go`
- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- `frontend/src/modules/business/cmdb/host/CmdbHostList.tsx`
- `frontend/src/modules/business/cmdb/host/api.ts`
- `frontend/src/modules/business/cmdb/locales/zh-CN.json`
- `frontend/src/modules/business/cmdb/locales/en-US.json`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有 Host 状态字段、详情邻接关系和 CMDB API；只在产品确认的来源范围内补最小字段和展示，不新建资产发现框架。
- 交付分级为 L2，审查编号为 CMDB-01、CMDB-02。
- 启动条件：产品确认资产来源范围后启动实施。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-14-instance-runtime-links`、`2026-11-30-ops-ux-16-capability-matrix`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `backend/modules/business/cmdb/host/host_model.go`
- `backend/modules/business/cmdb/host/host_dto.go`
- `backend/modules/business/cmdb/host/host_service.go`
- `backend/modules/business/cmdb/host/host_state.go`
- `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`
- `frontend/src/modules/business/cmdb/host/CmdbHostList.tsx`
- `frontend/src/modules/business/cmdb/host/api.ts`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/cmdb/...；真实 MySQL 验证迁移 up/down、旧数据默认值和双租户隔离；frontend 跑 CMDB smoke 与构建。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 资产来源、最近采集/观测时间和可靠性或失联状态在主机列表与详情可读，同一资产在不同模块不出现未解释的矛盾状态。
- 主机详情保留服务实例与最近部署的邻接关系和可追溯操作；不引入全屏拓扑或未验证的关系推断。
- 迁移可重复 up/down，旧资产有兼容默认值，双租户查询不串租户。

## Linkage

- Task ID: 2026-11-30-ops-cmdb-asset-lifecycle
- Task Manifest: .harness/tasks/2026-11-30-ops-cmdb-asset-lifecycle/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-cmdb-asset-lifecycle/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。

## Human Gates

- 确认资产来源范围（人工、导入、云/虚拟化、K8s 映射）后启动实施。
- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
