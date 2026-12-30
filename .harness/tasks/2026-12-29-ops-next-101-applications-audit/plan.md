# NEXT-101 Plan

1. 盘点 Service 目录、包名、模块 key、治理 ID、集成 ID、路由、权限、表名、菜单与 i18n 的现状。
2. 将可改身份与必须兼容的运行时合同分开，形成迁移矩阵。
3. 用审计证据阻止批量替换 `business:service:*`、`/business/service`、`biz_service*` 与 `k8s/service/**`。
