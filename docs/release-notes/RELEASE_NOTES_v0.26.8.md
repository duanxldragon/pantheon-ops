# Pantheon Base v0.26.8 Release Notes

- 在 `backend/pkg/contracts` 新增跨层 i18n 钩子合同：`RegisterI18nHooks`、`ReloadI18nDefaultCache`、`BuiltinI18nLocaleValue`。
- `backend/modules/system/i18n` 在初始化时注册实现，业务 overlay 刷新语言缓存与识别内置默认值无需导入 system 模块内部包，遵守跨层边界。
- 保留 `i18n.ReloadDefaultCache()` 与 `i18n.BuiltinLocaleValue()` 兼容包装；无数据库迁移、业务 API、权限、菜单、审计或 i18n 数据合同变更。
- 消费者需通过官方 Foundation 资产锁定并重建 `pantheon-base-v0.26.8`。

## 消费说明

- `pantheon-ops` 已通过官方 `npm run fetch:base-release -- --release pantheon-base-v0.26.8` 锁定 `1bbf57854b89941bfa7178285e05b07423743adb`，重建并切换 `opsinit` 至 `backend/pkg/contracts` i18n 钩子合同，避免导入 system 模块内部包。
- 无数据库迁移；业务 overlay/权限/菜单/审计/业务 i18n 条目保持 Ops 自有。
