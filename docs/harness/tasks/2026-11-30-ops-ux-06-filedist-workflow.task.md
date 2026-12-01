---
title: "文件分发向导与批量指纹复核"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
---

# Task Packet: 2026-11-30-ops-ux-06-filedist-workflow

## Goal

在现行 admin/all 范围内完成可核对的大批量分发流程。

## Primary Layer

business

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

- 复用目标解析及执行端 SSH 指纹校验，按文件、目标、连接和确认组织流程。分页或虚拟化显示目标指纹，FiledistDetail 详情展示目标/事件失败原因并仅重试失败目标。

### Out

- 受限角色开放及指纹信任策略变更由独立合同承接。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/review.md`
- `frontend/src/modules/business/filedist/fingerprintReview.ts`
- `frontend/tests/unit/business/filedist/fingerprint-review.test.ts`

### Modify

- `frontend/src/modules/business/filedist/FiledistList.tsx`
- `frontend/src/modules/business/filedist/FiledistDetail.tsx`
- `frontend/src/modules/business/filedist/createTaskPayload.ts`
- `frontend/src/modules/business/filedist/filedist.css`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`
- `frontend/src/modules/business/v12locales/zh-CN.json`
- `frontend/src/modules/business/v12locales/en-US.json`
- `frontend/tests/unit/business/filedist/FiledistLifetime.test.ts`
- `backend/modules/business/filedist/target_selection.go`
- `backend/modules/business/filedist/sftp_client.go`
- `backend/modules/business/filedist/transfer_engine.go`
- `backend/modules/business/filedist/sftp_client_test.go`
- `backend/modules/business/filedist/target_selection_test.go`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-06、FD-01、FD-02、FD-04、PERF-01。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/filedist/FiledistList.tsx`
- `frontend/src/modules/business/filedist/FiledistDetail.tsx`
- `frontend/src/modules/business/filedist/createTaskPayload.ts`
- `backend/modules/business/filedist/target_selection.go`
- `backend/modules/business/filedist/sftp_client.go`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/filedist/...；frontend 跑分发浏览器 smoke、批量样本和构建；隔离 SFTP 验证。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 批量目标指纹可逐项核对，界面不会一次渲染全部输入控件。缺失、变化或不匹配时给出可定位反馈并阻止不安全执行。
- 状态或授权变动能提示刷新。用户可看到分发进度并仅重试失败目标。

## Linkage

- Task ID: 2026-11-30-ops-ux-06-filedist-workflow
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-06-filedist-workflow/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/
- Review File: .harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/review.md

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
- [ ] Review completed
