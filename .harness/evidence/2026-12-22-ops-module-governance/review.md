# 独立只读评审记录：2026-12-22-ops-module-governance（总控）

## 评审状态

**独立只读 Reviewer 子代理多轮迭代评审（`.tmp/claude-review*.log`，2026-12-23）已收敛；最后遗留 P1 已修复并由轮次验证。**

## 评审历程

- 首轮（`.tmp/claude-review.log`）：P0/P1 多项（Tenant 作用域拒绝、ConfigVersion 起始值、审计行、生命周期注册、Service 引用保护、Deploy/K8s 集成门控、前端路由守卫等）→ 修复。
- 第 2–4 轮：验证修复并复检，依次关闭运行时接口鉴权、前端路由守卫、菜单隐藏与重复密钥回归等 P1/P2。
- 第 5 轮（`.tmp/claude-review-5.log`）：11 个任务包 `approved` / `approved with documented P2 follow-up`；仅剩 1 项 P1：`RoutePermissionGuard` 把成功返回的空菜单树当加载态，导致无菜单受限角色在业务模块路由一直渲染骨架屏、无法显示 `PageForbidden`，回归 restricted-role 403 smoke。
- 收尾修复（2026-12-23）：`frontend/src/modules/business/modulegovernance/routeGuard.tsx` 用 `resolvedKey` 记录本次菜单请求已完成，空菜单树加载完成后进入 `moduleHasVisibleMenu` 判定并展示 `PageForbidden`，不重复请求 `/system/menu/tree`；新增 `frontend/tests/unit/business/modulegovernance/routeGuardState.test.ts` 覆盖路由前缀映射与可见菜单判定；`npm run check:module-governance` 与 `npm run test:module-governance` 8/8 PASS。
- 同期关闭两条 P2：`hideDisabledModuleMenus` 返回错误且启动失败 panic（`opsinit/module_plan.go` + `module_plan_test.go` 新增隐藏测试）；`check-module-governance.mjs` 新增 `routeGuardState.ts` 可见 Catalog 映射与 `opsinit` 隐藏调用校验 + 失败用例测试。

## 发现与处置

| 编号 | 级别 | 发现                                                                                     | 处置                                                                                                                     | 状态               |
| ---- | ---- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| F-01 | P1   | 停用模块仅隐藏菜单，前端静态路由仍渲染旧 URL                                             | 新增 `routeGuard.tsx`/`routeGuardRegistry.ts`/`routeGuardState.ts` 并接入 `businessOverlay.ts`，按菜单树拒绝停用模块路由 | closed             |
| F-02 | P1   | 空菜单树受限角色被当作加载态，403 页面不显示                                             | `routeGuard.tsx` 记录加载完成状态后进入可见性判定；补 `routeGuardState.test.ts`                                          | closed             |
| F-03 | P2   | `hideDisabledModuleMenus` 丢弃更新错误且无启动测试                                       | 返回错误、启动 panic；新增 `TestHideDisabledModuleMenusHidesOnlyDisabledRows`                                            | closed             |
| F-04 | P2   | 静态检查未覆盖前端路由前缀映射与菜单隐藏不变量                                           | `check-module-governance.mjs` 新增两项校验与失败用例测试                                                                 | closed             |
| F-05 | P2   | 架构残留（VMProbeAdapter/Filedist/K8s context）                                          | 集成关闭 fail-closed 已登记；后续抽 capability                                                                           | open（已登记 gap） |
| F-06 | P2   | 完整 `verify:slice` 隔离栈在 12-23 19:20 复跑通过（此前 12-22 受执行器分类器影响未执行） | 12-23 收尾修改后需再复跑一次（见 acceptance commands）                                                                   | open（最后复跑）   |

## Machine Readable

```json
{
  "taskId": "2026-12-22-ops-module-governance",
  "reviewer": "Independent read-only reviewer subagent iterations (.tmp/claude-review*.log, 2026-12-23) plus closeout fixes",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-23",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-22-ops-module-governance/manifest.json",
    "evidence": ".harness/evidence/2026-12-22-ops-module-governance/commands.json",
    "reviewFile": ".harness/evidence/2026-12-22-ops-module-governance/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-22-ops-module-governance/plan.md",
      ".harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F-01",
      "severity": "P1",
      "status": "closed",
      "area": "module-governance/frontend-route-visibility",
      "issue": "Disabled modules only hid menu rows while static frontend routes still rendered old URLs; fixed with overlay route guard.",
      "files": [
        "frontend/src/modules/business/modulegovernance/routeGuard.tsx",
        "frontend/src/modules/business/modulegovernance/routeGuardRegistry.ts",
        "frontend/src/modules/business/modulegovernance/routeGuardState.ts"
      ]
    },
    {
      "id": "F-02",
      "severity": "P1",
      "status": "closed",
      "area": "frontend/route-guard",
      "issue": "Empty menu tree was treated as loading so limited roles never reached PageForbidden; fixed with resolvedKey completion state and unit tests.",
      "files": [
        "frontend/src/modules/business/modulegovernance/routeGuard.tsx",
        "frontend/tests/unit/business/modulegovernance/routeGuardState.test.ts"
      ]
    },
    {
      "id": "F-03",
      "severity": "P2",
      "status": "closed",
      "area": "startup/fail-closed",
      "issue": "hideDisabledModuleMenus discarded update errors and lacked startup test; now returns error with panic and test.",
      "files": [
        "backend/modules/business/opsinit/module_plan.go",
        "backend/modules/business/opsinit/module_plan_test.go"
      ]
    },
    {
      "id": "F-04",
      "severity": "P2",
      "status": "closed",
      "area": "static-governance-checker",
      "issue": "Checker lacked frontend route prefix mapping and hidden-menu invariant checks; now added with failure tests.",
      "files": [
        "scripts/harness/check-module-governance.mjs",
        "tests/scripts/check-module-governance.test.mjs"
      ]
    },
    {
      "id": "F-05",
      "severity": "P2",
      "status": "open",
      "area": "architecture/residual",
      "issue": "Documented architecture residuals (VMProbeAdapter direct CMDB table, Filedist direct import, K8s Start context.Background) remain as explicit gaps.",
      "files": ["docs/reviews/module-governance/FINAL-ACCEPTANCE.md"]
    },
    {
      "id": "F-06",
      "severity": "P2",
      "status": "open",
      "area": "verification/verify-slice",
      "issue": "Final verify:slice re-run after 2026-12-23 closeout edits tracked in acceptance commands.json.",
      "files": [".harness/evidence/2026-12-22-ops-mg-acceptance/commands.json"]
    }
  ]
}
```
