# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/system/**`, `foundation-release.lock.json`, `backend/modules/business/k8s/service/**`, 权限码合同、共享 checker 脚本严格度

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: NEXT-302 warning triage：逐条分类 `check-permission-contract` 的 22 条 warning 与 `check-audit-coverage --root .. --strict` 的 74 条 warning，输出清晰 triage 表；修复 Ops business/* 侧低风险真实缺口（写 handler 缺失 `common.SetAuditMetadata` 语义标题）；附带修复 NEXT-104 遗留的 `applications.cmdb.host` 集成 ID 测试断言。
- Out of Scope: 不修改 Base 共享文件或 Ops 侧继承的 system/auth 共享文件；不修改权限码/菜单/API/数据库/i18n/UI；不降低 checker 严格度、不修改共享 checker 脚本；不伪造 `-race` 通过。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `common.SetAuditMetadata` / `common.BusinessInsert|Update|Delete|Import`、既有 `OperationLogMiddleware`（metadata-only 审计默认兜底）、`check-permission-contract.mjs`、`check-audit-coverage.mjs`、`check-business-module-boundaries.mjs`、`check-boundaries.mjs`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（仅审计元数据标题与测试断言；不修改路由权限、权限码或 DataScope）。
- Negative / Boundary Cases: 权限合同与写路由扫描保持 0 finding；受限角色 403 与跨租户语义不变；审计元数据不引入敏感参数或内容。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（无 UI 变更）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n key；审计标题沿用既有中文/点分 key 约定（deploy/k8s 中文，observability/applications 点分 key）。
- Verification Command: `node ../pantheon-harness/scripts/harness/check-intake-card.mjs --card .harness/tasks/2026-12-30-ops-next-302-warning-triage/intake-card.md --profile pantheon` && `node ../pantheon-harness/scripts/harness/check-task-packet.mjs docs/harness/tasks/2026-12-30-ops-next-302-warning-triage.task.md` && `go build ./...` && `go vet` 变更包 && `node scripts/harness/check-permission-contract.mjs --root . --strict` && `node scripts/harness/check-audit-coverage.mjs --root .. --strict` && 受影响 Go 包测试与 Deploy 定向测试
- Open Questions: none
