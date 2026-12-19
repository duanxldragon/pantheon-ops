---
title: CMDB Phase 2 风险收口（D-07～D-13）
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-20
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - docs/reviews/cmdb/CMDB-01-RISK-CLOSURE.md
---

# Task Packet: 2026-12-20-ops-cmdb-phase2-risk-closure

## Goal

逐项关闭 CMDB Phase 1 审查保留的 D-07～D-13，保持 Base-first 边界与 Tenant/DataScope/权限 fail-closed，补齐代码、测试、前端 i18n、文档附录、证据与独立只读评审。

## Primary Layer

business/cmdb

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` v0.26.3（未修改）
- Downstream Consumers: none
- Sync Expectation: `not-required`
- Release Requirement: `none`

## Dependency Layers

- `platform`：复用 Base 通用契约、权限路由、审计与 tenant/DataScope；不修改 Base。
- `business/*`：CMDB Host/Group/Label、独立 credential 包、opsinit 装配、Deploy 凭据兼容委托、前端 CMDB/i18n/Playwright。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`
- `docs/reviews/cmdb/CMDB-01-RISK-CLOSURE.md`

## Baseline

- Ops main: `1a56ce0e761143cc42c947ebf40ed4d08220b70a`
- Foundation: `pantheon-base-v0.26.3` / `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`
- VERSION: `0.26.3`

## Scope

### In

- D-07 独立 credential 包与 CMDB/Deploy 接线解耦。
- D-08 采集运行模型、迁移 000054、采集运行 API 与详情采集信息 UI。
- D-09 独立 `business:cmdb:host:trust-key` 权限、专用路由与审计标题。
- D-10 assigned 直接退役、retired restore 与前端操作。
- D-11 批量标签 API（逐项结果/CAS）与批量标签弹窗；Group 保持动态条件模型。
- D-12 前端权限声明移除未 seed 键并对齐有效权限。
- D-13 canonical 错误 key 全量迁移与文档/五语言同步。
- 验证证据与独立只读评审收口。

### Out

- 修改 `pantheon-base` 或向 Base 写 Ops 专属能力。
- WebShell/SFTP/远程命令/巡检中心/Agent。
- Group 持久成员表或远程批量命令。
- 历史归档 evidence。

## Expected Files

### Create

- `.harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure/{manifest.json,plan.md,EXECUTION_QUEUE.md}`
- `.harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/{commands.json,summary.md,review.md,ui/*.png}`
- `backend/modules/business/credential/{model.go,crypto.go,service.go,crypto_test.go}`
- `backend/modules/business/cmdb/host/host_phase2_risk_test.go`
- `backend/modules/business/cmdb/group/group_handler_test.go`
- `backend/modules/business/cmdb/label/label_handler_test.go`
- `frontend/src/modules/business/cmdb/host/collectError.ts`
- `frontend/tests/unit/business/cmdb/hostCollect.test.ts`
- `backend/modules/business/cmdb/migrations/000054_cmdb_host_collection_run.{up,down}.sql`
- `backend/pkg/database/migrations/000054_cmdb_host_collection_run.{up,down}.sql`
- `docs/reviews/cmdb/CMDB-01-RISK-CLOSURE.md`

### Modify

- `backend/modules/business/cmdb/**`
- `backend/modules/business/deploy/deploy_{credential,model,service}.go`
- `backend/modules/business/opsinit/{cmdb_credential_adapter.go,opsinit.go}`
- `business-overlay.json`、`.business-overlay-report.json`
- `frontend/src/modules/business/cmdb/**`、`frontend/src/i18n/resources/business/*.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.en.md`
- `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- 历史归档 evidence
- 未跟踪的 `pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- D-07 保留 `biz_deploy_credential_ref` 表名与 Deploy API 兼容，但实现归属 `business/credential`；`opsinit` 注入 CMDB，CMDB 包无 Deploy import。
- D-08 运行记录仅存稳定 error key/耗时/actor/trusted 标记与单个 collected_at；不输出原始错误或凭据。
- D-09 普通 `/collect` 对 `trustNewHostKey=true` fail-closed；专用 trust 路由独立权限与审计标题。
- D-10 restore 清空观测时间与连接状态为 unknown，并复用有效服务引用检查。
- D-11 批量标签按 host 逐项返回结果并 CAS state_version；Group 动态条件设计不变。
- D-13 handler 显式透传 camelCase canonical key；五语言 JSON/TS 资源与附录同步。

## Verification Plan

- `cd backend && go test -count=1 ./modules/business/cmdb/... ./modules/business/credential/...`
- `cd backend && PATH=MinGW64; CGO_ENABLED=1 go test -race -count=1 ./modules/business/cmdb/... ./modules/business/credential/...`
- `cd backend && go test -count=1 -run 'TestDeployCredential|TestUpdateCredential|TestDeleteCredential|TestDeployTenantIsolation' ./modules/business/deploy`
- `cd frontend && npm run type-check && npx eslint src/modules/business/cmdb tests/unit/business/cmdb tests/smoke/business/cmdb && npx vitest run tests/unit/business/cmdb && npm run test:unit && npm run build`
- `cd frontend && npm run test:smoke:business:cmdb`
- harness task-packet/evidence/review/render-task-index，docs-frontmatter/encoding/structure/business-overlay。

## Acceptance Criteria

- A1 D-07～D-13 全部有代码/测试/文档/证据落点；Base 未改。
- A2 后端 CMDB+credential 测试与 race 通过；Deploy 凭据定向测试通过；迁移 000054 up/down 同步。
- A3 前端 type-check/eslint/unit/build/smoke 14/14 通过；五语言 locale 对齐。
- A4 独立只读评审通过，证据无凭据/目标地址/私钥泄漏，STATUS/TASK_INDEX 同步。

## Linkage

- Task ID: `2026-12-20-ops-cmdb-phase2-risk-closure`
- Task Manifest: `.harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/`
- Review File: `.harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/review.md`
- Plan References: `.harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure/plan.md`, `.harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure/EXECUTION_QUEUE.md`

## Evidence Required

- `commands.json`：后端/前端/Playwright/harness 实跑命令与结果。
- `summary.md`：D-07～D-13 收口摘要、边界、验证结果与剩余 gap。
- `review.md`：独立只读 Reviewer findings + machine-readable block。
- `ui/`：脱敏渲染截图（列表、详情、phase2 采集/恢复、移动端）。

## Human Gates

- 用户明确要求处理后续风险 D-07～D-13；不修改 Base，不扩展 WebShell/SFTP/远程命令/巡检中心。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
