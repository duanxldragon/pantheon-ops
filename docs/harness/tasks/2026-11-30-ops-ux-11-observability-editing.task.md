---
title: "可观测规则、通知与监控目标"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-11-observability-editing

## Goal

补全告警与通知生命周期，并用真实的业务对象身份关联监控目标。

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
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`

## Scope

### In

- 优先接规则/渠道编辑与合法性校验，明确测试发送的权限与业务接口。增加常用告警构建，并在 MonitoringCenter 接 CMDB/实例目标映射，保留高级表达式。

### Out

- 四类真实 provider 验收归独立包；告警规则和事件分页归 UX-12。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-11-observability-editing/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-11-observability-editing/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-11-observability-editing/review.md`

### Modify

- `frontend/src/modules/business/observability/AlertCenter.tsx`
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- `frontend/src/modules/business/observability/api.ts`
- `backend/modules/business/observability/observability_handler.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-11、OBS-01、OBS-02、OBS-03。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-12-business-pagination`、`2026-11-30-ops-observability-provider-acceptance`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/observability/AlertCenter.tsx`
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- `frontend/src/modules/business/observability/api.ts`
- `backend/modules/business/observability/observability_handler.go`
- `.harness/evidence/2026-11-27-ops-observability-workbench/summary.md`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/observability/...；frontend 跑可观测 smoke、客户端及构建。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 规则和渠道能读回、编辑、保存与反馈错误；通知凭据可保留/替换且不回显。
- 覆盖测试发送授权和失败；目标展示关联对象、登记状态与实际采集状态。

## Linkage

- Task ID: 2026-11-30-ops-ux-11-observability-editing
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-11-observability-editing/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-11-observability-editing/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
