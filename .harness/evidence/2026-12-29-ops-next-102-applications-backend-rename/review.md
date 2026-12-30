# NEXT-102 Review

后端业务包已从 `business/service` 物理迁移到 `business/applications`，Go package 和 `InitApplicationsModule` 已更新，组合根内部符号同步为 Applications 语义。权限 key、API group、错误 key、表名和 `k8s/service` 均保持不变。
