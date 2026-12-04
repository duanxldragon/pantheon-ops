# Shell、共享平台与系统入口覆盖

## 静态与浏览器覆盖

基线 `cad21479`、Base v0.19.1。4 条共享入口在[页面清单](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)中登记：`/dashboard`、`/system/profile`、`/auth/security`、`/system/operation-log`。每条均有 desktop、narrow、desktop-dark、intermediate、narrow-dark 五条截图记录，见[route-sweep](../../../docs/audits/OPS-UX-EVIDENCE/route-sweep.json)。初次扫描短等待，不能代表页面终态。

入口组件/路由出处包括 `frontend/src/modules/platform/index.ts`、`frontend/src/modules/system/profile/index.ts`、`frontend/src/modules/system/audit/index.ts`、`frontend/src/core/layout/AppLayout.tsx`、`LayoutBreadcrumb.tsx` 和 `RoutePermissionGuard.tsx`。静态路由权限及截图文件名以页面清单/route-sweep 为准。

## 状态覆盖

| 维度                                 | 证据状态                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| 桌面、窄屏、中间断点、浅色/暗色      | 4/4 入口均有五模式初次样本。                                                                    |
| 首页、个人中心、安全中心、操作日志   | 初始管理员登录态页面样本；没有证明普通角色菜单可见性。                                          |
| IAM、任务中心、事件与审计关联深链    | 页面清单明确指出其他 IAM/审计子路由及实际角色矩阵未覆盖。                                       |
| 空、筛选空、成功、拒绝及键盘弹层旅程 | 初次 route sweep 未逐项驱动这些状态。受限角色 fixture 属后续 UX-06 证据，不等同真实角色全矩阵。 |

汇总边界见[审查报告](../../../docs/audits/OPS-UX-GLOBAL-AUDIT.md)和[证据索引](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。
