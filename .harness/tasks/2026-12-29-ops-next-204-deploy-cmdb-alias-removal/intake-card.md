# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: `../pantheon-base/**`, `backend/modules/business/k8s/service/**`, `backend/modules/system/**`, `foundation-release.lock.json`, API/permission/table/i18n contracts

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 关闭 ARCH-F-10：把 Deploy 使用的 CMDB 目标选择/回写 DTO 与接口 alias 全部收口到 `business/capability`，通过 `DeployReadCapabilityBinder` 去掉 Deploy 生产代码构造 `cmdb.NewDeployCMDBCapability` 的包级 import，使 Deploy 生产代码 0 个 `deploy -> cmdb` import。
- Out of Scope: 不改 CMDB/Deploy 业务流程、API、权限、数据库、i18n、UI；测试文件仍可用 `cmdb` 构造真实 owner capability；不修改 Base。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `business/capability` 现有 `DeployCMDBCapability`、`TargetSelectionCapability`、`DeployHostResolveRequest`、`DeployHostWritebackRequest`、`InstalledComponentUpsert` 与错误别名；`cmdb` 侧保留兼容 alias；`business-overlay` 与 boundary checker。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（纯内部接口重构，不改路由/权限/数据范围；沿用 Deploy 与 CMDB 既有权限码与 DataScope）。
- Negative / Boundary Cases: 目标选择能力缺失或 provider 不满足绑定接口时保持 `business.cmdb.selection.notConfigured`/`invalid`/`conflict` 既有语义；发现路径不启用 ownership lock；跨租户读取仍由 owner capability 的 tenant/DataScope 约束。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（纯后端接口重构，不触碰 UI）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: N/A（不新增/修改错误 key，既有 `business.cmdb.selection.*` 与中文/英文错误语义保持不变）。
- Verification Command: `go build ./...`、`node scripts/check-business-module-boundaries.mjs`、`node scripts/harness/check-boundaries.mjs --strict --repo pantheon-ops --baseline config/boundary-baseline.json`、定向 `go test -count=1 ./modules/business/cmdb/ ./modules/business/opsinit/` 与 `go test -count=1 ./modules/business/deploy/ -run 'TestSelected|TestPreview|TestCanceledSelection|TestOwnershipStartDiscovery|TestServiceTransaction'`
- Open Questions: none
