# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移、历史归档 evidence、未跟踪用户任务书（.harness/CMDB_Phase3_First_Batch_Task_Pack.md、docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md、docs/reviews/pantheon-ops-module-governance-taskbook.md）

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 关闭模块治理验收矩阵残留 gap：K8s VM 发现/血缘与 File Distribution 目标选择改走共享 capability 契约、K8s 后台任务不再以 context.Background() 启动、用本地 Redis/MySQL 复验 observability 测试与 CGO -race，并在本地后端 + Docker 隔离 Linux SSH 靶机验证 CMDB Linux 主机管理闭环。
- Out of Scope: Windows WinRM 真机验收（本地 Windows 主机验证搁置）、CI workflow/门禁策略修改（维护者触点）、Base 共享契约变更、HTTP API/权限/i18n/菜单/迁移变更、前端页面改动。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `backend/modules/business/capability` 既有跨模块接口模式（CMDBHostReader/CMDBOwnershipCommand/BizScopeReader）、`backend/modules/business/shared/dashboard` 共享契约包模式、`business/module_governance.integration_disabled` 稳定错误、`opsinit` ModulePlan/IntegrationEnabled 装配、`scripts/verify-slice.mjs` 与现有 CMDB Playwright smoke / 隔离 Docker Linux 靶机验收脚本。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: N/A（不新增路由/权限码；沿用既有 CMDB 权限与 modulegovernance 只读/管理权限）
- Negative / Boundary Cases: 集成关闭或 CMDB 模块禁用时 VM 发现适配器返回 `business.module_governance.integration_disabled` 且不读写 CMDB 表；跨租户探针/血缘只读取当前租户快照；CMDB 写入仅更新 connectivity_state/connectivity_observed_at，不覆盖业务域/标签/负责人/生命周期等平台权威字段。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（后端契约收尾；复用既有 CMDB/modulegovernance Playwright smoke 的 1440/390 渲染证据）

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增 i18n key/权限/菜单/迁移；同步模块依赖矩阵与验收矩阵残留 gap 文档。
- Verification Command: cd backend && go build ./...；Docker Linux CGO `go test -race` 覆盖 capability/shared/filedist/k8s/opsinit/cmdb；本地 MySQL/Redis 下 observability 测试；`npm run verify:slice -- --infra local --scope cmdb` 与 `--scope k8s`；`npm run check:business-foundation` 与 harness 门禁。
- Open Questions: none
