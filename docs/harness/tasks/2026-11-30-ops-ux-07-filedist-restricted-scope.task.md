---
title: "文件分发受限角色授权合同"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-30-ops-ux-07-filedist-restricted-scope

## Goal

评审部门/本人角色的分发需求，并为授权后的可用范围建立完整权限合同。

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

- 界定文件/任务/目标/凭据归属以及 DataScope，在创建、读、启动、重试和后台恢复一致应用；明确角色回收后的行为。

### Out

- 审批前保留现有 fail-closed 路由策略；界面重构属于 UX-06。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-07-filedist-restricted-scope/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-07-filedist-restricted-scope/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-07-filedist-restricted-scope/review.md`

### Modify

- `backend/modules/business/filedist/filedist_handler.go`
- `backend/modules/business/filedist/target_selection.go`
- `backend/modules/business/filedist/distribution_service.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-07、FD-03、AUTH-01。
- 启动条件：由维护者确认是否开放部门/本人角色及允许资源范围。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `backend/modules/business/filedist/filedist_handler.go`
- `backend/modules/business/filedist/target_selection.go`
- `backend/modules/business/filedist/distribution_service.go`
- `.harness/tasks/2026-11-20-ops-filedist-durable-lifecycle/manifest.json`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/filedist/...；隔离 MySQL/SFTP 与受限角色回归，完成独立 L2 评审。

### Acceptance Criteria

- 双租户、部门/本人及权限撤销矩阵全部符合合同；后台重启恢复按原租户及最新权限处理。
- 最小授权用户能处理自身范围，下载、目标详情、任务事件与执行结果符合可见性限制。

## Linkage

- Task ID: 2026-11-30-ops-ux-07-filedist-restricted-scope
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-07-filedist-restricted-scope/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-07-filedist-restricted-scope/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 由维护者确认是否开放部门/本人角色及允许资源范围。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
