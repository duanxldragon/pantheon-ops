# 服务目录导航修复 — findings-first 审查（实现者自审）

作者：主 agent（本包实现者）。**这是实现者自审，不替代独立评审。**

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-service-catalog-navigation",
  "verdict": "approved with documented P2 follow-up",
  "reviewerType": "implementer-self-review",
  "findings": [
    {
      "id": "SCN-NAV",
      "status": "fixed",
      "severity": "high",
      "summary": "The three child routes pointed activeMenu at the parent, so a child navigation resolved the sidebar to the parent: group collapsed, no leaf selected. Children now own routeName/titleKey/menu. Negative control: re-adding activeMenu makes the new assertion fail at ServiceCatalog.nav.spec.ts:317; restored source (sha256 558cc37c…) passes 1/1."
    },
    {
      "id": "SCN-GRANT",
      "status": "fixed",
      "severity": "high",
      "summary": "service seedMenus never bound the platform admin role, unlike cmdb/bizscope. On a fresh database system_role_permission had zero business:service% rows, so even the administrator got permission.denied from every catalog read. bindAdminGrant now binds C-node menus plus page_perm/perms; fresh login returns all five service keys and the list answers 200."
    },
    {
      "id": "SCN-SESSION-TEST",
      "status": "fixed",
      "severity": "medium",
      "summary": "The lifecycle smoke failed after the grant fix because its second loginByApi revokes the session created in beforeEach while the page keeps the old cookie. One installClientSession call after the second login; suite went 18/19 -> 19/19."
    },
    {
      "id": "SCN-TEST-COVERAGE",
      "status": "fixed",
      "severity": "medium",
      "summary": "Added assertions that only the active tab's action renders, the sidebar leaf stays selected, the group stays open, and browser back/forward plus deep-link reload keep the same view. Also asserts no /business/service 404."
    },
    {
      "id": "SCN-ORPHAN-MODULE",
      "status": "fixed",
      "severity": "low",
      "summary": "frontend/src/modules/business/serviceinstance had no importer, route or menu. Deleted; its i18n keys are left in place because nothing reports them and a dynamic consumer cannot be ruled out."
    },
    {
      "id": "SCN-OVERLAY-DUP",
      "status": "fixed",
      "severity": "medium",
      "summary": "Pre-existing business-overlay.json defects blocked the checker outright: 000042/000043 migration entries declared twice, and the serviceinstance path declared after the module was removed. Deduplicated and dropped; check-business-overlay.mjs now reports OK (53 paths)."
    },
    {
      "id": "SCN-VISUAL",
      "status": "fixed",
      "severity": "medium",
      "summary": "Six rendered screenshots (1440x900 and 390x844 across applications/services/instances) from a real browser against the real backend; each asserted add-button, aria-selected tab, selected sidebar child, and no horizontal overflow."
    },
    {
      "id": "SCN-BOUNCE-UNREPRODUCED",
      "status": "open",
      "severity": "low",
      "summary": "The human report of an instant bounce was not reproduced as a full user-visible bounce with an unrestricted admin. The equivalent pre-fix state (no child selected, group collapsed) is reproduced by the negative control. A restricted-role reproduction is still missing."
    },
    {
      "id": "SCN-EMPTY-VISUAL",
      "status": "open",
      "severity": "low",
      "summary": "Rendered evidence shows the empty catalog only; populated-table appearance rests on the mocked service-pages suite rather than this evidence set."
    },
    {
      "id": "SCN-STALE-REPORT",
      "status": "open",
      "severity": "low",
      "summary": ".business-overlay-report.json still lists the deleted serviceinstance files. No checker validates its file list against the live tree, and regenerating it needs a full rebuild against the foundation snapshot; recorded rather than silently refreshed."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-service-catalog-navigation/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-service-catalog-navigation/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-service-catalog-navigation/review.md",
    "summaryFile": ".harness/evidence/2026-11-27-ops-service-catalog-navigation/summary.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md"
    ],
    "candidateHead": "855969f3d32a5c2e39b3d88343eb4caaa8ad1b5c"
  }
}
```

## 为什么是 approved with documented P2 follow-ups

两条 high 都是"用户直接撞上"的级别：二级菜单点进去没有高亮/分组回弹，以及管理员在全新库上被 403 锁在自己页面的门外。现在都有真实运行结果，不是推断。

最有价值的一点是：**冒烟测试同时抓到了产品缺陷和测试缺陷**。先看到 403 响应体才去查库，发现不是"接口坏了"而是"授权从没播过种"；修完后仍红，才发现第二条是会话轮换导致的测试自身问题。只看后端 200 与前端空态会把这两条都放过去。

负向对照是这轮补上的关键证据：没有它，"改路由修好了瞬时返回"只是合理推断。把父级 `activeMenu` 还原后用例精确失败在侧边栏选中断言上，说明用例真的钉住了这个行为，而不是顺手变绿。

## 值得注意的设计选择

- **子路由自己持有菜单高亮**，而不是让父路由继续做激活项：`useLayoutMenu` 用子路由解析出的菜单链决定展开与选中，指向父级就等于宣称"当前在父页面"。父路由保留 `business:service:list`，权限树仍是一个 C 节点一个 pagePerm。
- **`bindAdminGrant` 放在 seed 事务内**、复用 base 的 `rbacbind` 与 `tenant.PlatformGlobalTenantID`，不新造授权路径；对已存在的库是幂等 upsert。
- **serviceinstance 整目录删除**而不是保留为"以后可能用"：没有路由、菜单、引用，留着只会让下一个读代码的人以为它可达。
- **overlay manifest 顺手修两处既有缺陷**：重复迁移版本会让 checker 在 `assertSafeManifest` 直接抛错，这不是本包引入但会让任何跑 checker 的人红灯。

## 实现者没有做的事

- 没有手工往 `system_role_permission` 插行来"验证"授权：授权来自重启后 seed 的真实执行。
- 没有为了绿而放宽任何门禁；`lint` 的既有 warning 如实保留。
- 没有改动 `useLayoutMenu`、共享路由规范或平台层代码。
- 没有触碰 T19 的 8081 实例与 `ops_t19_20261127` 库。
