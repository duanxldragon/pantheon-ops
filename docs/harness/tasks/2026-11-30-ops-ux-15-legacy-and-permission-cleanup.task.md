---
title: "遗留业务组件和未接线权限键清理"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - business-overlay.json
---

# Task Packet: 2026-11-30-ops-ux-15-legacy-and-permission-cleanup

## Goal

按真实消费者清理遗留页面和权限声明，保持现有租户升级兼容。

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

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `business-overlay.json`

## Scope

### In

- 检查 ServiceList、AlertManagement 与三项观测旧注册的动态消费者；核对 workload:update、configmap:update、secret:update、ingress:create、storage:create。
- 确认处置后从源清单更新并重新生成，按实际升级合同处理声明、种子和旧角色。

### Out

- 平台、IAM 权限机制或生成注册表的本地覆盖。已删除的 serviceinstance 模块以历史记录为准。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/review.md`

### Modify

- `business-overlay.json`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `backend/modules/system/iam/menu/business_overlay_component_registry.go`
- `frontend/src/modules/business/k8s/index.ts`
- `backend/modules/business/k8s/k8s_seed.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-15、SVC-03、K8S-04、OBS-05、AUTH-02。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `business-overlay.json`
- `frontend/src/core/router/businessOverlayComponentRegistry.ts`
- `backend/modules/system/iam/menu/business_overlay_component_registry.go`
- `frontend/src/modules/business/k8s/index.ts`
- `backend/modules/business/k8s/k8s_seed.go`

## Verification Plan

- 仓库根运行 npm run check:business-overlay、npm run check:business-boundaries；frontend 跑菜单、权限契约和构建；复验升级样本。

### Acceptance Criteria

- 每个候选有消费结论。现有种子和历史菜单/角色升级后仍可用；生成注册、路由、权限和 i18n 对齐。

## Linkage

- Task ID: 2026-11-30-ops-ux-15-legacy-and-permission-cleanup
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-15-legacy-and-permission-cleanup/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。

## Human Gates

- 权限与发布策略按现行维护者交付契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
