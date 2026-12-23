---
title: Pantheon Ops 模块化治理与可选集成改造（总控）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-22-ops-module-governance

## Goal

按 `docs/reviews/pantheon-ops-module-governance-taskbook.md` 分阶段治理 Pantheon Ops 业务模块化：先完成 P0 只读盘点与 ADR，再按 P1 建设模块治理模型/设置入口/组合根生命周期/CMDB-BizScope 解耦，随后完成 P2 K8s 与 Service/Deployment 等模块依赖治理，最后落地 P3 静态门禁与开发规范并同候选验收。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base IAM/RBAC/Casbin/Audit/Tenant/DataScope/Menu/i18n/Design System/Business Runtime Settings/Shutdown Hook 契约（不新增 Ops 专属能力到 Base）。
- `business/*`：Ops 内置业务模块（cmdb、bizscope、k8s、service、deploy、observability、cicd、filedist、credential、secrets、metrics、capability、shared、opsinit）与前端业务 overlay。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `docs/reviews/pantheon-ops-module-governance-taskbook.md`
- `docs/PROJECT_INHERITANCE.md`
- `foundation-release.lock.json`
- `business-overlay.json`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/capability/capability.go`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P0 只读盘点：仓库基线、模块资产清单、依赖矩阵、生命周期清单、CMDB/BizScope 与 K8s/CMDB 解耦分析、前后端注册一致性、设置边界与 ADR-001~004。
- P1 模块治理：Module Catalog/desired 与 runtime 状态/依赖校验/集成配置/存储迁移、Ops 业务设置入口与权限菜单审计、组合根与后台任务生命周期改造、CMDB 与 BizScope 解耦。
- P2 模块依赖治理：K8s 核心与 CMDB 子能力解耦、Service/Deployment/Observability/File Distribution/CICD 依赖分层与降级。
- P3 长期治理：跨模块依赖治理、模块化静态检查、新模块/capability/后台任务/迁移/前后端注册规范与文档。
- 最终同候选验收矩阵、独立只读评审、STATUS/TASK_INDEX 与残留 gap 收口。

### Out

- 把 Ops 改造成微服务、拆仓或拆分独立部署单元；新建平行 Module Registry/DI Container/Plugin Framework；反射式任意包加载；把每个子目录都变成开关。
- 复用或改写 Base `system/dynamicmodule` 作为 Ops 业务模块启停；复制 Base System Settings/IAM/审计/权限/公共 UI；直接修改 Base-owned 文件或锁定快照。
- 停用即删表/删数据/删源码/清理历史记录；运行时热卸载 Go 模块；未经 P0 证据直接拆分 CMDB/K8s。
- 在 Ops 设置页堆积所有模块业务参数；把密钥、密码、Token、私钥写入模块 Catalog 或普通设置字段。

## Expected Files

### Create

- `.harness/tasks/2026-12-22-ops-module-governance/{manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `docs/harness/tasks/2026-12-22-ops-module-governance.task.md`
- `.harness/evidence/2026-12-22-ops-module-governance/{summary.md,commands.json,review.md,acceptance-matrix.md}`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入，不修改）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 子任务树、任务书条目映射、阶段门禁与硬约束见 `.harness/tasks/2026-12-22-ops-module-governance/plan.md`；执行顺序见 `EXECUTION_QUEUE.md`。
- 先完成 P0 只读盘点与 ADR，P0 门禁未通过不得开始 P1 代码改造；每阶段独立提交、独立验证、独立证据。
- 模块启停（Module Activation）与模块集成（Module Integration）是两个独立维度；首期进程启动时装配，不实现运行时热卸载；停用不删表/删数据/删源码。
- 新治理/设置路径必须先由 P0/ADR 确认属于 Ops-owned overlay 路径，再登记 `business-overlay.json`。

## Verification Plan

- 每个子任务开工前：`npm run check:intake -- --card .harness/tasks/<task-id>/intake-card.md --profile pantheon`
- 隔离栈：`npm run verify:slice -- --infra local --scope <scope>`
- 后端：`go list -buildvcs=false -mod=readonly -deps -test ./...`、`go test -race -count=1 ./...`、`go build ./...`、`golangci-lint`
- 前端：`npm run type-check && npm run lint && npm run test:unit && npm run build`
- Overlay/继承/质量门禁：`npm run test:business-overlay && npm run check:business-overlay && npm run check:shared-design-contract`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`、`render-task-index --check`

## Linkage

- Task ID: `2026-12-22-ops-module-governance`
- Task Manifest: `.harness/tasks/2026-12-22-ops-module-governance/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-module-governance/`
- Review File: `.harness/evidence/2026-12-22-ops-module-governance/review.md`

## Evidence Required

- `summary.md`：阶段进展、子任务收口、验收矩阵摘要、残留 gap。
- `commands.json`：各阶段实际命令与结果。
- `review.md`：独立只读评审结论与 machine-readable JSON。
- `acceptance-matrix.md`：任务书 §14 验收标准逐项结论。

## Human Gates

- P0 产出（基线/清单/依赖矩阵/解耦分析/设置边界/ADR）完成后，由维护者审查通过后才启动 P1 代码改造。
- 涉及 Base 共享契约扩展时走 Base-first 并由正式 Foundation Release 消费。
- 最终同候选视觉/功能验收与残留 gap 由维护者确认。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Implementation complete
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
