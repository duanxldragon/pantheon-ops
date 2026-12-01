---
title: "Velero 计划编辑与 CRD 一致性"
doc_type: Remediation
layer: business
status: Draft
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-30-ops-velero-schedule-sync

## Goal

让计划编辑结果反映集群实际生效的配置。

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
- `docs/contracts/TENANT_CONTRACT_V1.md`

## Scope

### In

- 同步计划修改到所属集群的 Schedule CRD，定义重命名与失败重试规则。后端行为验证后接前端编辑。

### Out

- 跨集群迁移与 BSL 管理。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-velero-schedule-sync/summary.md`
- `.harness/evidence/2026-11-30-ops-velero-schedule-sync/commands.json`
- `.harness/evidence/2026-11-30-ops-velero-schedule-sync/review.md`

### Modify

- `backend/modules/business/k8s/backup/backup_service.go`
- `backend/modules/business/k8s/backup/backup_handler.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-08/Schedule、K8S-05。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-08-velero-core-ui`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `backend/modules/business/k8s/backup/backup_service.go`
- `backend/modules/business/k8s/backup/backup_handler.go`
- `.harness/tasks/2026-11-27-ops-velero-workflow/STATUS.md`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/k8s/backup/...；隔离真实 Velero 验证更新及失败；frontend 测编辑结果。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 修改 cron 或模板后 CRD 与数据库值一致；provider 失败时 UI 不显示成功。
- 重试、并发修改、暂停/恢复和租户/DataScope 负例有定向回归。

## Linkage

- Task ID: 2026-11-30-ops-velero-schedule-sync
- Task Manifest: .harness/tasks/2026-11-30-ops-velero-schedule-sync/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-velero-schedule-sync/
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
