# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L1
- Do Not Touch: ../pantheon-base/**、backend/modules/system/**、foundation-release.lock.json、已发布迁移文件、历史归档 evidence

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: RC1-R10 文档收口（集中运维排障手册、权限与安全手册、安装失败恢复清单）+ 隔离空库 PANTHEON_ENV=production 安装演练（失败路径/成功路径）。
- Out of Scope: 改产品代码/API/DB/权限/i18n/Base；生产环境或共享测试库写入；打印任何凭据明文。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `docs/operations/RUNBOOK.md`、`docs/DEPLOYMENT_GUIDE.md` §4、S5/S6/S8 证据与 runbooks 链接；本地 MySQL/Redis（`.env.local`）；`backend` 二进制与 `schema_migrations` 版本化迁移链。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 安装演练使用初始管理员账号；权限/安全说明引用 S5 SEC-002/003/009 矩阵与证据。
- Negative / Boundary Cases: 生产缺 `PANTHEON_REDIS_ADDR` fail-fast；缺安全 token secrets 被 `InitSecurityConfig` 拒绝；非生产/生产外部依赖限制显式说明。

## 5. UI 六态与交互锚点

- UI States & Prototype: 文档类任务不新增 UI；安全/安装步骤覆盖登录、MFA 与健康检查页面入口。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不改 i18n/权限/菜单/迁移；文档与现有关键错误 key 对齐。
- Verification Command: `node .tmp/rc1-empty-install.mjs` + harness checks
- Open Questions: none
