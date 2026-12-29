# Pantheon Base v0.26.10 Release Notes

- 共享操作日志页支持 `?keyword=` 深链预填（按 128 字符截断），pantheon-ops 告警中心与操作日志深链无需再覆写共享 `system/audit` 组件。
- 包含 v0.26.9 已交付的安装清单与文档修复：Go 1.26.12 工具链对齐、`k8s/secret.yaml.example` 必需键与 `pantheon_base` 库名、`PANTHEON_ENABLE_DYNAMIC_MODULES=false`、镜像 tag、文档跨仓链接与 v0.26.8 后依赖更新。
- 无数据库迁移、业务 API、权限、菜单、审计或 i18n 数据合同变更。
- 消费者需通过官方 Foundation 资产锁定并重建 `pantheon-base-v0.26.10`。

## 消费说明

- `pantheon-ops` 已通过官方 `npm run fetch:base-release -- --release pantheon-base-v0.26.10` 锁定 `ffda334d1a9283b2b2f3c3342f2a0531b893cd58`，重建并切换共享操作日志页到 Base 版本；此前 Ops PR #319 对共享 `OperationLogList.tsx` 的本地改动已回归 Base，当前共享漂移清零。
- 无数据库迁移；业务 overlay/权限/菜单/审计/业务 i18n 条目保持 Ops 自有。补充声明 Ops 既有 `docs/release-notes`、RC1 运维文档、`config/security-pattern-baseline.json`、acceptance smoke 与 `playwright.acceptance.config.ts` 为 repository/business overlay，保证重建器保留这些资产。
