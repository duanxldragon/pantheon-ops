---
title: "ArgoCD 登记与 Application 工作台"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-09-argocd-workspace

## Goal

补齐 Server、Repository、Application 操作入口和清楚的本地/远端状态。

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

- 复用已存在的新增、连接测试、同步、刷新、回滚、历史客户端，补需要的更新客户端。区分本地登记和 provider 变更，展示来源、目标、健康与失败。

### Out

- 生产 webhook 入口和真实访问方式由 T12 和运行验收包承接；保持当前 TLS 与 provider 地址约束。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/review.md`

### Modify

- `frontend/src/modules/business/cicd/argocd/ArgoCDList.tsx`
- `frontend/src/modules/business/cicd/argocd/api.ts`
- `backend/modules/business/cicd/argocd/argocd_handler.go`
- `backend/modules/business/cicd/argocd/argocd_service.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-09、GITOPS-01、GITOPS-02。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-argocd-provider-acceptance`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/cicd/argocd/ArgoCDList.tsx`
- `frontend/src/modules/business/cicd/argocd/api.ts`
- `backend/modules/business/cicd/argocd/argocd_handler.go`
- `backend/modules/business/cicd/argocd/argocd_service.go`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/cicd/argocd/...；frontend 运行浏览器 smoke 和构建，记录 stub 与真实 provider 的范围。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 允许角色可从页面完成登记、编辑和查看状态，凭据按保留/替换语义处理。
- Repo/App 的本地写入与可远端执行动作呈现准确，远端成功以相应动作证据为准。

## Linkage

- Task ID: 2026-11-30-ops-ux-09-argocd-workspace
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-09-argocd-workspace/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/
- Review File: none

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
