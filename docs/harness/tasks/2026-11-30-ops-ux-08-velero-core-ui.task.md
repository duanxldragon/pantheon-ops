---
title: "Velero 备份、计划与恢复界面"
doc_type: Remediation
layer: business
status: Draft
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-08-velero-core-ui

## Goal

在已有可用 BSL 上从页面完成备份、计划创建和暂停/恢复，以及从备份发起恢复。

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

- 复用现有客户端和 API，展示选定集群、备份来源、恢复影响、运行状态和 provider 失败。

### Out

- 计划编辑时的远端同步、BSL 集群绑定与 CRD 管理由独立包承接。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-08-velero-core-ui/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-08-velero-core-ui/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-08-velero-core-ui/review.md`

### Modify

- `frontend/src/modules/business/k8s/backup/BackupList.tsx`
- `frontend/src/modules/business/k8s/api.ts`
- `backend/modules/business/k8s/backup/backup_handler.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-08、K8S-05。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/k8s/backup/BackupList.tsx`
- `frontend/src/modules/business/k8s/api.ts`
- `backend/modules/business/k8s/backup/backup_handler.go`
- `.harness/tasks/2026-11-25-ops-residual-live-acceptance/STATUS.md`

## Verification Plan

- frontend 跑 K8s Playwright smoke 和构建；用隔离 Velero + MinIO 重验核心动作。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 最小授权角色可完成备份、创建计划、暂停/恢复和选备份发起恢复，对照 UI、数据库与 Velero CRD 状态。
- provider 失败、无权限、无可用 BSL 在页面有明确状态。

## Linkage

- Task ID: 2026-11-30-ops-ux-08-velero-core-ui
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-08-velero-core-ui/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-08-velero-core-ui/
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
