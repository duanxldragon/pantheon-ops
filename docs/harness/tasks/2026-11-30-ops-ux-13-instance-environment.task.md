---
title: "服务实例环境归属校验"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_SERVICE_MODULE_DESIGN.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-30-ops-ux-13-instance-environment

## Goal

让服务实例创建使用所属业务域中可用的环境定义，保留旧实例维护路径。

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
- `docs/designs/BUSINESS_SERVICE_MODULE_DESIGN.md`
- `docs/contracts/TENANT_CONTRACT_V1.md`

## Scope

### In

- 服务端从服务所属租户和业务域推导环境范围，创建表单按服务刷新环境选项并清除旧选择。
- 明确存量实例、环境停用/删除引用及 K8s namespace 绑定一致性的处理规则。

### Out

- 现有更新 DTO 的可变字段边界保持；环境迁移如需新增产品能力单独评估。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/review.md`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/browser/probe-result.json`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/browser/ux13-01-active-environments-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/browser/ux13-02-service-switch-cleared-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/browser/ux13-03-created-instance-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/browser/ux13-04-created-instance-390x844.png`
- `.harness/evidence/2026-11-30-ops-ux-13-instance-environment/browser/ux13-05-active-environments-dark-1440x900.png`

### Modify

- `backend/modules/business/service/capability.go`
- `backend/modules/business/service/service.go`
- `backend/modules/business/service/handler.go`
- `backend/modules/business/service/instance_environment_test.go`
- `backend/modules/business/service/instance_list_filter_test.go`
- `backend/modules/business/bizscope/environment_service.go`
- `backend/modules/business/bizscope/tenant_isolation_test.go`
- `backend/modules/business/opsinit/opsinit.go`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/v12locales/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.json`
- `frontend/src/i18n/resources/business/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.ts`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-13、BIZ-01。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `backend/modules/business/service/capability.go`
- `backend/modules/business/service/service.go`
- `backend/modules/business/service/handler.go`
- `backend/modules/business/service/instance_environment_test.go`
- `backend/modules/business/service/instance_list_filter_test.go`
- `backend/modules/business/bizscope/environment_service.go`
- `backend/modules/business/bizscope/tenant_isolation_test.go`
- `backend/modules/business/opsinit/opsinit.go`
- `frontend/src/modules/business/service/ServiceCatalog.tsx`
- `frontend/src/modules/business/v12locales/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.json`
- `frontend/src/i18n/resources/business/{zh-CN,en-US,fr-FR,ja-JP,ko-KR}.ts`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/service/... ./modules/business/bizscope/...，隔离双租户 MySQL；frontend 跑服务目录 smoke。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 启用环境可创建；不存在、停用、其他业务域与其他租户环境被拒，错误可理解。
- 服务切换清除旧值；旧实例仍可读取和修改允许字段；环境定义生命周期按合同执行。

## Linkage

- Task ID: 2026-11-30-ops-ux-13-instance-environment
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-13-instance-environment/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-13-instance-environment/
- Review File: .harness/evidence/2026-11-30-ops-ux-13-instance-environment/review.md

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
