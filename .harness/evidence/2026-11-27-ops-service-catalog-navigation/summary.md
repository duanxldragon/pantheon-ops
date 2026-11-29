# 服务目录导航与二级菜单唯一内容视图 — 执行结果

Task: 2026-11-27-ops-service-catalog-navigation · Status: completed
Candidate: `855969f3`（工作区未提交）· 隔离运行时：backend `127.0.0.1:8082` + MySQL `pantheon_nav_20261128` + Redis `26322`
来源：审查条目 OPS-UX-03 / 人工问题 1

## 问题

服务目录的三个二级菜单（应用 / 服务 / 服务实例）是同一页面 `ServiceCatalog` 的三个 tab 锚点。三条子路由都声明了 `activeMenu: '/business/service-catalog'`，于是导航到子路由后 `useLayoutMenu` 解析出的仍是父菜单：服务目录分组不保持展开、没有任何二级项被选中——这正是"点二级菜单后弹回上一级"的可复现状态。

复现方式（负向对照）：把 `activeMenu` 还原成父路由后跑新增导航用例，失败点在 `ServiceCatalog.nav.spec.ts:317`——点击「应用」后侧边栏 `.arco-menu-selected` 里找不到该二级项。修复后同一用例 1/1 PASS。**不是**改 `beforeEach` 的重定向，也不是视图挂载顺序问题。

## 修复

| 文件                                                                                    | 改动                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/modules/business/service/index.ts`                                        | 三条子路由移除 `activeMenu`，各自持有 `routeName`/`titleKey`/菜单项，高亮归属自身；父路由继续独占 `business:service:list`                                                                       |
| `backend/modules/business/service/seed.go`                                              | 新增 `bindAdminGrant`：seed 每个菜单后为平台 admin 角色绑定菜单（C 节点）与 `page_perm`/`perms` 权限。此前 service 模块在全新库上 `business:service:*` 授权为 0，**管理员自己打开页面也是 403** |
| `backend/modules/business/service/seed_migrate_test.go`                                 | 新增 `TestSeedMenusGrantsPlatformAdmin`：连跑两次 seed，断言 4 条菜单绑定与 5 个权限键各恰好一行（幂等）                                                                                        |
| `frontend/tests/smoke/business/service/ServiceCatalog.nav.spec.ts`                      | 三个二级项：点击后断言 tab `aria-selected`、对应「新增」按钮可见、其余两个不可见、侧边栏二级项仍选中且分组保持展开；含页内 tab、前进/后退、直达链接 + 刷新、无 `/business/service` 404          |
| `frontend/tests/smoke/business/service/service-pages.spec.ts`                           | 生命周期用例第二次 API 登录后补 `installClientSession(page, login)`：admin 单活动会话，第二次登录会吊销 `beforeEach` 的会话，页面仍带旧 cookie 才得到 403                                       |
| `frontend/src/modules/business/serviceinstance/`（`ServiceInstanceList.tsx`、`api.ts`） | 删除。该目录无任何引用、无路由、无菜单，是 `ServiceCatalog` 内实例视图的孤儿副本                                                                                                                |
| `business-overlay.json`                                                                 | 摘掉已删除的 `serviceinstance` 声明（已被 `frontend/src/modules/business` 覆盖）；删除重复的 `000042`/`000043` 迁移条目——重复项让 `check-business-overlay.mjs` 直接抛错，属既有缺陷             |

## 验证

| 项                                                                                                       | 结果                                                                         |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `go build ./...`                                                                                         | PASS                                                                         |
| `go vet ./modules/business/service/...`                                                                  | PASS，无发现                                                                 |
| `go test ./modules/business/service -run 'TestMergeLegacyServiceMenu\|TestSeedMenusGrantsPlatformAdmin'` | PASS                                                                         |
| `npm run build`（prebuild 门禁 + `tsc -b` + `vite build`）                                               | PASS                                                                         |
| `npm run lint`                                                                                           | 0 error，1 个既有 warning（`observability/AlertCenter.tsx:159`，与本包无关） |
| 冒烟 `service-pages.spec.ts` + `ServiceCatalog.nav.spec.ts`                                              | **19/19 PASS**（2.7m）                                                       |
| 导航用例负向对照（还原父级 `activeMenu`）                                                                | **按预期失败**（侧边栏无选中项）；还原后 1/1 PASS                            |
| 渲染证据 1440x900 / 390x844 × 三个视图                                                                   | 6 张截图，断言「新增」按钮、tab 选中、二级项选中、无横向溢出                 |
| `check-business-overlay.mjs`                                                                             | OK（53 paths）                                                               |

## 顺带发现的真实缺陷

冒烟首次运行 18/19，失败用例显示页面"加载失败"且统计为零，但后端访问日志是 200——Playwright trace 里的响应体是 `{"code":403,...,"message":"permission.denied"}`。两条独立原因：

1. **产品缺陷**：service 模块的 seed 从不给 admin 角色授权，而 cmdb/bizscope 等模块都会绑定。全新库上 `system_role_permission` 中 `business:service%` 为 0 行，登录返回的权限列表缺全部 5 个 service 键。补 `bindAdminGrant` 并重建后端后，库中有 5 行、全新登录 + 列表请求 200。已加回归测试。
2. **测试缺陷**：admin 只允许一个活动会话，用例第二次 `loginByApi` 吊销了 `beforeEach` 建的会话，页面继续用旧 cookie。补一行 `installClientSession` 后通过。

## 仍开放的 gap

1. 人工描述的"瞬时返回"未以完整用户可见弹回形式复现；可复现的等价状态是"二级项不选中、分组不展开"，负向对照已证明用例能抓到。受限角色（只有部分菜单）下的复现未记录。
2. 渲染证据是空目录状态（隔离库无数据）；有数据的外观由 mock 的 `service-pages` 套件覆盖，不在这份视觉证据内。
3. `business.serviceinstance.*` 的 i18n 键随孤儿组件失去引用，未删——无门禁报错，保留以避免误删潜在的动态引用。
4. `.business-overlay-report.json` 是上次 rebuild 的生成物，仍列着 serviceinstance；无检查器校验其文件清单，未重新生成（重新生成需要对着 foundation 快照跑完整 rebuild）。

## 未做（本包边界）

- 不改 `ServiceCatalog` 的数据模型、接口语义或页内 tab 视觉。
- 不改共享 `useLayoutMenu`/路由规范（归 pantheon-base）。
- 不触碰 T19 的 8081 实例与 `ops_t19_20261127` 库。
