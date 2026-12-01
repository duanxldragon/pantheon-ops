---
title: "ArgoCD 真实 provider 与最小角色验收"
doc_type: Remediation
layer: business
status: Draft
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-30-ops-argocd-provider-acceptance

## Goal

按授权接入真实 ArgoCD provider，用隔离候选证明远端操作和后台对账。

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

## Scope

### In

- 在保持当前 TLS 与地址校验的前提下，验收连接、创建、同步、刷新、回滚、对账及最小角色。记录本地与远端观察结果。

### Out

- 未经授权的公开暴露、凭据操作、生产 webhook 启用和变更安全边界。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-argocd-provider-acceptance/summary.md`
- `.harness/evidence/2026-11-30-ops-argocd-provider-acceptance/commands.json`
- `.harness/evidence/2026-11-30-ops-argocd-provider-acceptance/review.md`

### Modify

- `backend/modules/business/cicd/argocd/argocd_reconciler.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 T12/T19、GITOPS-03、AUTH-03。
- 启动条件：须有正式授权的 provider 访问方式和隔离环境。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-09-argocd-workspace`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `.harness/tasks/2026-11-20-ops-argocd-ownership-and-webhook/STATUS.md`
- `.harness/tasks/2026-11-25-ops-residual-live-acceptance/STATUS.md`
- `backend/modules/business/cicd/argocd/argocd_reconciler.go`

## Verification Plan

- 使用经授权的隔离 ArgoCD 环境进行运行验收，记录证据时间、候选与权限边界。

### Acceptance Criteria

- 同一 SHA 上记录 provider 操作前后状态、失败语义及跨角色/租户隔离；临时环境按授权回收。
- 访问尚未就绪时保持 planned 或记录实际阻塞，stub 证据单列。

## Linkage

- Task ID: 2026-11-30-ops-argocd-provider-acceptance
- Task Manifest: .harness/tasks/2026-11-30-ops-argocd-provider-acceptance/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-argocd-provider-acceptance/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 须有正式授权的 provider 访问方式和隔离环境。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
