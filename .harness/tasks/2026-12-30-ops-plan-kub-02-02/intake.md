# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base（`../pantheon-base/**`）、`foundation-release.lock.json`、`VERSION`、`backend/modules/system/**`（官方脚本生成的 `i18n/builtin_locale_resources.json` 除外）、任何数据库表结构/SQL 迁移文件（复用 `biz_ops_module_state` 与 `system_menu` 既有字段，不加表不加列）、既有“期望状态保存后需重启生效”的启停持久化合同与 `PlanSnapshot` 原字段结构。

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成 KUB-02-02（manifest 领取为 in-progress，owner=codebuddy-kimi，branch=feat/kub-02-02-disable-guard，baseCommit=17340b020fc5308d871c0d986dfaab3c0ae470f5）：① 在 `modulegovernance` 新增纯函数 `BuildModulePlanEntries(modules []ModuleState)` 并在 `/diagnostics` 响应中新增 `planEntries` 数组字段（每个模块给出 dependents 启用引用方列表、runningTasks/inFlightTaskCount 在途后台作业、blockReasons 结构化阻断原因码如 `required_by:{mod}`/`restart_required_to_unmount`/`in_flight_tasks:{n}`/`non_disableable_internal`、entryMounted 入口是否仍挂载、safeStopReady 是否无在途作业可安全停止）；② 新增服务端 `DisabledModuleWriteGuard` Gin 中间件，组合根在 `initGovernancePlan` 之后对 `plan.DisabledModules` 对应的 API 前缀（含 k8s `/api/v1/install` 与 applications 的 `/business/service` 及 `/business/applications` 兼容别名）拒绝非安全方法的写入并返回业务码 403 `business.module_governance.module_disabled`，绝不拦截 GET/HEAD/OPTIONS 或治理管理路由自身；③ 前端模块治理页新增 `启停计划` 页签（仅 `canDiagnose` 可见，复用 `TablePanel` 六态）展示上述明细与五语言资源。
- Out of Scope: 不改变既有“保存期望状态后重启卸载模块”的产品语义（保存禁用后 runtime 仍为 active 并标记 restart_required 是既有合同，本任务仅对“当前进程启动计划已判定为禁用的模块”在入口层加写保护纵深防御，不提前卸载在途运行路由以免违背 restartNotice 合同）；不改 LifecycleManager.Stop 超时与回滚实现；不做 KUB-02-03 的三配置内存资源核算；不新增权限码（planEntries 随既有 `/diagnostics` 走 `permDiagnose`）。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 复用 `Service.ListModules(ctx)` 已聚合好的 `ModuleState`（含 RuntimeState/RestartRequired/BackgroundTasks）与 `Catalog()` 的 RequiredModules/OptionalModules/CanDisable 纯内存计算（不新增每请求 DB 查询）；写保护复用 `common.Fail(c, common.CodeForbidden, ErrKeyModuleDisabled)` 与 `common.SetAuditMetadata` 审计语义，且挂载在 `initGovernancePlan` 之后确保治理路由本身已注册且豁免前缀双保险；前端复用 `api.ts` 既有 `apiRequest` 与 `normalize*` 模式、`ModuleGovernancePage.tsx` 既有 `TablePanel`/`Status` 组件和 `loadData` 的 requestId 并发保护状态流；i18n 复用 `modulegovernance/locales/*.json` + 确定性 `business/*.ts` 生成 + 官方 `export-i18n-builtin-snapshot.mjs`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: `/diagnostics` 与 `planEntries` 沿用既有 `business:module-governance:diagnose:view`（`permDiagnose`）权限；写保护中间件在鉴权链内对写请求返回 403 `module_disabled`（在权限校验通过后被模块停用守卫拦截）。
- Negative / Boundary Cases: 无 `permDiagnose` 的受限角色直访 `/diagnostics` 返回业务码 403 且无数据泄露（planEntries 不外泄）；无模块写权限角色直访治理启停接口仍 403；已禁用模块前缀下的 POST/PUT/PATCH/DELETE 被写守卫返回 `module_disabled` 且目标业务表行数零变化，但治理启停路由 `PUT /business/module-governance/modules/:id/state` 不被守卫误拦（仍可由管理员重新启用）；禁用模块重启后后台任务不重复调度（Diagnostics 中该模块 runningTasks 为空且 Lifecycle 无其运行任务）。

## 5. UI 六态与交互锚点

- UI States & Prototype: 新增 `启停计划` 页签复用 `TablePanel` 的 loading（PageLoading）/error（PageError+retry）/empty（PageEmpty）/正常表格四态，状态列复用 `Status` 组件，权限不足不渲染该页签（forbidden 由父级 `!canView` Alert 与路由守卫既有逻辑覆盖）；展示文本全部走五语言 i18n。隔离真实浏览器采集新页签在桌面 1440 与窄屏 390（Light/Dark）截图，确认显示引用方/在途/阻断原因、0 横向页面溢出（表格自带 scroll x）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增 `business.module_governance.module_disabled`（写保护错误，入 `i18nSeeds` 与五语言 JSON）及启停计划页签约 11 个 UI 展示 key（五语言 JSON）→ 确定性重生成 `business/*.ts` → 官方脚本导出 `builtin_locale_resources.json`；新字段 `planEntries` 为 `/diagnostics` 响应新增可选/数组字段，向后兼容旧前端（忽略多余 JSON 字段），保留 `Plan` 原字段不动。
- Verification Command: npm run check:intake -- --card .harness/tasks/2026-12-30-ops-plan-kub-02-02/intake.md ; cd backend && go test -race ./modules/business/modulegovernance ./modules/business/opsinit -run "PlanEntries|WriteGuard|DisabledRoutePrefixes|ModulePlan" -count=1 ; npm run verify:slice -- --infra local ; npm run check:business-overlay ; npm run check:shared-drift ; node frontend/scripts/export-i18n-builtin-snapshot.mjs --check
- Open Questions: none
