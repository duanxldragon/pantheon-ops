---
title: "部署模板 JSON 严格校验"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-30
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
---

# Task Packet: 2026-11-30-ops-ux-05-deploy-template-validation

## Goal

让无效参数 schema 和平台脚本配置在写入前失败，并定位到字段或步骤。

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
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Scope

### In

- 复用 T13A 的保存与快照校验；收敛可编辑 JSON 的语法、对象形状和平台脚本契约。

### Out

- DAG 画布由 UX-01 承接；合法扩展字段和既有模板读取兼容性纳入验证。

## Expected Files

### Create

- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/commands.json`
- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/review.md`
- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/browser/probe-result.json`
- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/browser/ux05-01-invalid-parameter-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/browser/ux05-02-invalid-platform-scripts-1440x900.png`
- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/browser/ux05-03-invalid-platform-scripts-390x844.png`
- `.harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/browser/ux05-04-invalid-platform-scripts-dark-1440x900.png`

### Modify

- `backend/modules/business/deploy/deploy_handler.go`
- `backend/modules/business/deploy/deploy_service.go`
- `backend/modules/business/deploy/deploy_orchestration_contract_test.go`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `frontend/src/modules/business/deploy/locales/zh-CN.json`
- `frontend/src/modules/business/deploy/locales/en-US.json`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`

### Do Not Touch

- Base 锁定快照的共享源码与已发布迁移
- 历史任务证据原件
- 生产环境与凭据，按已有授权处理

## Implementation Notes

- Minimal Complexity Rung: 复用现有业务 API、组件、合同和验收资产，差异见范围与验收。
- 交付分级为 L2，审查编号为 UX-05、DEP-05、DEP-06。
- 启动条件：按执行队列推进。
- 硬依赖：无。
- 来源为 2026-11-29《Pantheon Ops 综合业务审查报告》及 2026-11-30 的代码对照复核。任务开工先重新核对实际候选和锁定合同。

### Source References

- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `backend/modules/business/deploy/deploy_template_service.go`
- `backend/modules/business/deploy/deploy_orchestration_contract_test.go`

## Verification Plan

- backend 运行 go test -count=1 ./modules/business/deploy/...；frontend 运行 template-experience smoke 和构建。
- 按锁定 Base 设计合同使用 impeccable 验收；同一候选记录 1440×900 和 390×844、明暗主题、可键盘操作、加载/空态/拒绝/冲突/错误和成功的适用场景。

### Acceptance Criteria

- 无效 JSON、数组/标量和不合法脚本配置返回可定位错误；失败后的已保存配置保持原样。
- 合法旧模板可读回及编辑，保存和生成快照的已定义字段校验一致。

## Linkage

- Task ID: 2026-11-30-ops-ux-05-deploy-template-validation
- Task Manifest: .harness/tasks/2026-11-30-ops-ux-05-deploy-template-validation/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-30-ops-business-audit-remediation/plan.md, .harness/tasks/2026-11-30-ops-business-audit-remediation/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/
- Review File: .harness/evidence/2026-11-30-ops-ux-05-deploy-template-validation/review.md

## Evidence Required

- commands.json 记录实际命令、工作目录、环境与状态。summary.md 按候选 SHA 记录结果和缺口。
- review.md 留 findings-first 独立评审，或按适用合同记录明确缺口。
- 记录关键状态的桌面/窄屏渲染、业务旅程与控制台观察。

## Human Gates

- 维护者按实际候选做最终视觉与功能验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
