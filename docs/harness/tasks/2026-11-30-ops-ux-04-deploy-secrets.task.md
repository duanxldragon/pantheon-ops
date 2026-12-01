---
title: "部署秘密参数与持久化边界"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-30-ops-ux-04-deploy-secrets

## Goal

统一固定模板与自定义模板的秘密参数语义，保护现有任务和历史执行链。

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
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`
- `docs/contracts/TENANT_CONTRACT_V1.md`

## Scope

### In

- 复用受保护存储，将参数识别、写入/保留/替换与可持久化数据分离。任务表单按语义渲染密码控件。
- 在受控授权内评估历史存量，只记录计数和必要元数据。按证据另行决定修复、清理和轮换策略。

### Out

- 部署向导与 DAG 编辑器由 UX-02/01 承接；生产数据处置和凭据轮换需已有授权。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/review.md`

### Modify

- `frontend/src/modules/business/deploy/catalog.ts`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `backend/modules/business/deploy/deploy_helpers.go`
- `backend/modules/business/deploy/deploy_service.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-04、DEP-04。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/deploy/catalog.ts`
- `frontend/src/modules/business/deploy/task/DeployTaskList.tsx`
- `backend/modules/business/deploy/deploy_helpers.go`
- `backend/modules/business/deploy/deploy_service.go`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/deploy/...，使用隔离 MySQL 及合成值。
- frontend 运行部署定向单测、npm run build 与创建/编辑浏览器 smoke。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 固定模板与自定义模板的合成秘密仅进入加密存储。任务模型、执行快照、预览、列表、详情、导出、日志与审计均通过脱敏断言。
- 执行、重试、回滚可解析合成秘密；编辑可保留或替换，失败回滚保持任务与秘密一致。
- 历史任务读写兼容及存量处置决策留证，UI 屏蔽秘密回显。

## Linkage

- Task ID: 2026-11-30-ops-ux-04-deploy-secrets
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-04-deploy-secrets/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/
- Review File: .harness/evidence/2026-11-30-ops-ux-04-deploy-secrets/review.md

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
