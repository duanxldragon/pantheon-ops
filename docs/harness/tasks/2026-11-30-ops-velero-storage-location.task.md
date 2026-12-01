---
title: "Velero 存储位置归属与管理"
doc_type: Remediation
layer: business
status: Draft
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-30-ops-velero-storage-location

## Goal

明确存储位置与集群的归属、可用性和管理合同。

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

- 评审 MinIO 与默认 SeaweedFS 的运行边界，定义 tenant/cluster BSL 发现、登记及 CRD 管理范围。确认范围后按合同实施，并在 BackupList 展示 BSL 的集群归属与可用性。

### Out

- 通用对象存储平台与现网存储切换。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-velero-storage-location/summary.md`
- `.harness/evidence/2026-11-30-ops-velero-storage-location/commands.json`
- `.harness/evidence/2026-11-30-ops-velero-storage-location/review.md`

### Modify

- `backend/modules/business/k8s/backup/backup_service.go`
- `frontend/src/modules/business/k8s/api.ts`
- `frontend/src/modules/business/k8s/backup/BackupList.tsx`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-08/BSL、K8S-05、default SeaweedFS BSL。
- 启动条件：确认 BSL 管理范围及受控存储环境后启动实施。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-08-velero-core-ui`、`2026-11-30-ops-velero-schedule-sync`、`2026-11-30-ops-ux-14-instance-runtime-links`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `backend/modules/business/k8s/backup/backup_service.go`
- `frontend/src/modules/business/k8s/api.ts`
- `frontend/src/modules/business/k8s/backup/BackupList.tsx`
- `.harness/tasks/2026-11-25-ops-residual-live-acceptance/STATUS.md`

## Verification Plan

- 隔离 K8s/Velero 与最小角色矩阵，验证集群归属、CRD 状态、provider 故障和旧数据。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 至少两个集群的共享名称可区分，目标集群不可选用其范围外或不可用 BSL；旧登记保留兼容说明。
- 真实 BSL 状态和备份行为一致；SeaweedFS 的可用性或残余有独立证据。

## Linkage

- Task ID: 2026-11-30-ops-velero-storage-location
- Task Manifest: .harness/tasks/2026-11-30-ops-velero-storage-location/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-velero-storage-location/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 确认 BSL 管理范围及受控存储环境后启动实施。
- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
