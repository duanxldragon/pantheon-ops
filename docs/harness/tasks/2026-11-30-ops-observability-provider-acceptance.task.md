---
title: "四类可观测 provider 真实验收"
doc_type: Remediation
layer: business
status: Draft
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-30-ops-observability-provider-acceptance

## Goal

按 provider 核对真实指标、查询、日志和链路的数据与权限。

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

- 分别验证 Prometheus、VictoriaMetrics、Loki、Tempo 的稳态、超时/错误、最小角色和租户范围。

### Out

- 生产数据或凭据变更。现有 stub 证据仍适用于相应代码路径。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-observability-provider-acceptance/summary.md`
- `.harness/evidence/2026-11-30-ops-observability-provider-acceptance/commands.json`
- `.harness/evidence/2026-11-30-ops-observability-provider-acceptance/review.md`

### Modify

- `backend/modules/business/observability/observability_handler.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 OBS runtime、OBS-06、AUTH-03。
- 启动条件：有已授权的 provider 和测试数据时逐项执行。
- 硬依赖：无。
- 协调包：`2026-11-30-ops-ux-11-observability-editing`。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `.harness/evidence/2026-11-27-ops-observability-workbench/summary.md`
- `backend/modules/business/observability/observability_handler.go`

## Verification Plan

- 按 provider 逐项运行隔离环境验收，记录成功查询、权限与 provider 错误。

### Acceptance Criteria

- 每类 provider 有候选 SHA、环境、样本数据与实际结果，成功、失败和未验证状态可独立追踪。
- 受限角色查询与数据源授权符合合同，超时、查询预算和错误可诊断。

## Linkage

- Task ID: 2026-11-30-ops-observability-provider-acceptance
- Task Manifest: .harness/tasks/2026-11-30-ops-observability-provider-acceptance/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-observability-provider-acceptance/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录隔离环境、实际运行场景、provider 和最小角色证据。

## Human Gates

- 有已授权的 provider 和测试数据时逐项执行。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
