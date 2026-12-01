---
title: "恢复 SonarCloud 扫描与门禁结果"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-30-ops-sonarcloud-scan

## Goal

恢复扫描器访问 SonarCloud，并记录当前候选的真实质量门禁结果。

## Primary Layer

business/*

## Dependency Layers

业务域拥有本任务。平台层与系统域按 Ops 当前锁定的 Base release 使用，共享变更按正式继承流程处理。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - method-health

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 检查工作流和 SonarCloud 项目权限，凭据可用性由具备项目授权的维护者核验；记录扫描链接及合并规则适用情况。

### Out

- 凭据值、生产配置与质量阈值变更交由已有授权及门禁策略决定。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-sonarcloud-scan/summary.md`
- `.harness/evidence/2026-11-30-ops-sonarcloud-scan/commands.json`

### Modify

- `.github/workflows/sonarcloud.yml`
- `sonar-project.properties`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L1，审查编号为 CI、SonarCloud HTTP 403。
- 启动条件：凭据修复或扫描配置变更按项目授权与维护者门禁策略处理。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `.github/workflows/sonarcloud.yml`
- `sonar-project.properties`

## Verification Plan

- 读取 Actions 扫描日志和 SonarCloud 门禁结果，固定 SHA 与验证时间。

### Acceptance Criteria

- 目标候选扫描越过 JRE 引导并产出分析和质量门禁结果。
- 有权限时查证合并规则；若仍受限记录缺口。扫描通过与质量通过分别报告。

## Linkage

- Task ID: 2026-11-30-ops-sonarcloud-scan
- Task Manifest: .harness/tasks/2026-11-30-ops-sonarcloud-scan/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-sonarcloud-scan/
- Review File: none

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- 根据实际风险记录检查结果与复核结论。

## Human Gates

- 凭据修复或扫描配置变更按项目授权与维护者门禁策略处理。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [ ] Review completed
