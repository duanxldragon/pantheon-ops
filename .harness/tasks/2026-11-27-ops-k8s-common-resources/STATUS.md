# K8s 常用资源页面与授权

- 更新于 2026-11-28
- 状态：`completed`。证据见 [summary](../../evidence/2026-11-27-ops-k8s-common-resources/summary.md)，执行记录见 [commands](../../evidence/2026-11-27-ops-k8s-common-resources/commands.json)，评审见 [review](../../evidence/2026-11-27-ops-k8s-common-resources/review.md)。
- 上游：[审查重排父任务](../2026-11-27-ops-business-audit-replan/manifest.json)；对应审查条目：OPS-UX-09。

## 已完成

- 前端 48 个 k8s 权限声明键与后端 48 个 `Perms`/`PagePerm` 种子键一一覆盖，无前端判断但未种子的键。
- 补齐 Velero 备份动作权限：`backup:view/create/delete` 菜单种子 + 路由绑定；读 GET 同时绑定 list/view。
- 扩缩容/重启按钮改用后端真实键 `workload:scale` / `workload:restart`。
- 只读角色矩阵：11 读 0 拒绝，7 写全部 403；真实 MySQL 种子核验；菜单契约、tsc、eslint、build、go test 全绿。

## 剩余 gap

- 隔离环境无真实 K8s 集群：读接口验证的是授权放行，不是集群数据；扩缩容/重启按钮无浏览器渲染证据。
- 5 个无路由的已种子键（workload/configmap/secret `:update`、ingress/storage `:create`）保留声明面，未删除。
- 矩阵临时角色/用户留在一次性隔离库，未清理。
- 无独立评审人；最终视觉/功能验收留维护者。
- 改动未提交、未推送（会话统一收口时处理）。
