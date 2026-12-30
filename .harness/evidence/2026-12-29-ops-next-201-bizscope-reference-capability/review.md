# NEXT-201 Review

## 结论

实现符合 ARCH-F-03 的最小修复范围：跨模块引用存在性检查由资源 owner module 执行，BizScope 只依赖 `BizScopeReferenceReader`，不再依赖 Applications/K8s/Deploy 的私有表结构。组合根在可选模块初始化后统一完成 wiring。

## 安全与兼容性

- 未改变 API、权限 key、业务表、迁移或 UI。
- 现有 `business.bizscope.inUse` 错误合同保留；新增 capability 缺失错误并提供中英文 i18n。
- 所有 owner 查询经过既有 tenant scoper；软删除行由 GORM 默认过滤。
- capability 数量不完整时 fail-closed，避免停用模块后的历史资源绕过删除保护。

## 剩余事项

- NEXT-202（OpsInit dashboard 受控读能力）仍待执行。
- NEXT-203 将同步模块治理文档与 capability 契约矩阵。
