# 服务目录导航与二级菜单唯一内容视图

- 更新于 2026-11-28
- 状态：`completed`。证据见 [evidence](../../evidence/2026-11-27-ops-service-catalog-navigation/summary.md)。
- 上游：[审查重排父任务](../2026-11-27-ops-business-audit-replan/manifest.json)；人工问题 1（服务目录导航）。
- 对应审查条目：OPS-UX-03。

## 为什么要单独成包

服务目录的三个二级菜单是同一个页面的 tab 锚点（见 `service/seed.go` 的 `service-applications` / `service-services` / `service-instances`）。菜单点击后右侧内容是否跟随、刷新是否回落，取决于前端路由选择，不是后端能单独决定的。

## 复现结论

三条子路由都声明了 `activeMenu: '/business/service-catalog'`，导航到子路由后 `useLayoutMenu` 仍解析到父菜单：服务目录分组不保持展开、没有二级项被选中——与"点二级菜单弹回上一级"同一状态。负向对照（还原 `activeMenu`）在 `ServiceCatalog.nav.spec.ts:317` 精确失败；修复后 1/1 通过。不是重定向或挂载顺序问题。

## 结果

- 子路由各自持有 `routeName`/`titleKey`/菜单，高亮归属自身；父路由保留 `business:service:list`。
- 顺带修复：service seed 从不给平台 admin 角色授权，全新库上 `business:service:*` 为 0 行，管理员读页面得到 403。新增 `bindAdminGrant` + `TestSeedMenusGrantsPlatformAdmin`。
- 删除无引用、无路由、无菜单的 `frontend/src/modules/business/serviceinstance/` 孤儿副本。
- 修复 `business-overlay.json` 两处既有缺陷（重复 `000042`/`000043` 迁移条目、已删路径声明），`check-business-overlay.mjs` 恢复 OK。

验证：`go build`/`go vet` 干净，seed 回归绿，service 冒烟 19/19，`npm run build` 通过，`lint` 0 error，6 张 1440/390 渲染截图。

## 未关闭

- 完整用户可见的"瞬时弹回"未复现；受限角色下的复现未记录。
- 视觉证据只有空目录状态。
- `business.serviceinstance.*` i18n 键已无引用，未删。
- `.business-overlay-report.json` 仍列着已删文件（无检查器校验，未重建）。
