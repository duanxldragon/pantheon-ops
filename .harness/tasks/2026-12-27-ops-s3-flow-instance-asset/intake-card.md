# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L1
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、未记录的产品代码/API/DB/权限/i18n 变更、.pr-body-sonar2.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S3 FLOW-004：验证 Service 实例与 CMDB 资产（主机）关联：实例创建绑定 hostId、实例列表显示主机资产、目标校验/重绑/过期版本单测、API 清理，归档结果与 gap。
- Out of Scope: FLOW-005 及以后任务；修改产品代码/API/DB/权限/i18n/Base；写入生产数据。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `scripts/verify-slice.mjs --infra local --scope service`、`frontend/tests/smoke/business/service/service-pages.spec.ts` 的真实后端 catalog lifecycle 与实例重绑/过期版本用例（唯一 `service-smoke-` 时间戳前缀与 API 清理）、本地 MySQL/Redis、既有 DataScope/租户隔离单测。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 管理员用于创建/清理测试数据；无部署权限角色不显示部署入口由 smoke 覆盖；DataScope/租户隔离由后端单测覆盖。
- Negative / Boundary Cases: 清理依次删除实例/服务/应用/解绑主机/主机/业务域，失败断言为空；实例重绑显式提交完整目标与版本、过期版本保留用户输入由 smoke 覆盖；完整受限角色 403 无副作用矩阵留 S5 SEC-003。

## 5. UI 六态与交互锚点

- UI States & Prototype: service smoke 覆盖 1440×900 catalog/实例下钻、390 手机视口、只读目录隐藏写操作、实例详情/部署入口、console error 为空；本任务不修改 UI。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n/权限/菜单/迁移；验证 `audit:i18n-locales` 与无可见 raw key（smoke 已断言）。
- Verification Command: `node scripts/verify-slice.mjs --infra local --scope service --report .harness/evidence/2026-12-27-ops-s3-flow-instance-asset/verify-slice-service-report.json`
- Open Questions: none
