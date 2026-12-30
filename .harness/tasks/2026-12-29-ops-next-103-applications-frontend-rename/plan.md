# NEXT-103 Plan

1. 物理移动 `frontend/src/modules/business/service` 到 `applications`。
2. 将 `ServiceModule` 改为 `ApplicationsModule`，更新聚合注册与 Overlay 组件路径。
3. 保留旧 `/business/service-catalog/**` 路由、权限 key 和 i18n namespace，运行前端合同门禁。
