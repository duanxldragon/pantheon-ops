# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L1
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence、未记录的产品代码/API/DB/权限/i18n 变更、.pr-body-sonar2.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 路线图 S3 FLOW-002：验证真实主机创建 → 业务域创建 → 主机绑定/解绑业务域 → 主机在业务域成员/服务目录可见 → 清理的黄金路径起点，并登记验收结果与 gap。
- Out of Scope: 执行 FLOW-003 及以后任务；修改产品代码/API/DB/权限/i18n/Base；写入生产数据。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `scripts/verify-slice.mjs --infra local --scope service`、`frontend/tests/smoke/business/service/service-pages.spec.ts` 的真实后端 catalog lifecycle 用例（唯一 `service-smoke-` 时间戳前缀与 API 清理）、本地 MySQL/Redis、既有 DataScope/租户隔离单测。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 管理员用于创建/绑定测试数据；DataScope/租户隔离由 `TestBizScopeBindHostsRespectsDataScope`、`TestBizScopeTenantCannotReadOrWriteAnotherTenant`、`TestBizScopeDetailHostCountRespectsDataScope` 覆盖；受限角色主机绑定 403 无副作用矩阵留 S5 SEC-003。
- Negative / Boundary Cases: 测试前缀数据全部经 API 解除绑定并删除主机/业务域/应用/服务/实例；清理失败会断言列表为空；跨租户读取/写入明确拒绝。

## 5. UI 六态与交互锚点

- UI States & Prototype: service smoke 覆盖 1440×900 catalog、390 手机视口、只读目录隐藏写操作、无权限不显示部署入口、console error 为空；本任务不修改 UI。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不新增/修改 i18n/权限/菜单/迁移；验证 `audit:i18n-locales` 与无可见 raw key（smoke 已断言）。
- Verification Command: `node scripts/verify-slice.mjs --infra local --scope service --report .harness/evidence/2026-12-27-ops-s3-flow-host-bizscope/verify-slice-service-report.json`
- Open Questions: none
