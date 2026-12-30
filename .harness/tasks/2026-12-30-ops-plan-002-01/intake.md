# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base（`../pantheon-base/**`）、`foundation-release.lock.json`、`VERSION`、`backend/modules/system/**`（官方导出脚本生成的 `i18n/builtin_locale_resources.json` 除外）、数据库迁移文件（复用既有 `biz_business_scope`/`biz_business_environment` 表及索引，不加列不改表）、既有 `GetEnvironment` 与 `/options` 的 CRUD 语义。

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成 002-01（manifest 领取为 in-progress，owner=codebuddy-kimi，branch=feat/plan-002-01-env-reader，baseCommit=cd26f9257bd1cbec53c35ef65f76b87a46c47f7c）：在 `business/capability` 新增 `EnvironmentRef` 与 `EnvironmentReader` 契约（GetActiveEnvironment 按 businessScopeId+environmentId、ListActiveEnvironments、ResolveActiveEnvironmentByCode），由 `bizscope.Service` 实现：强制校验父项目 active + 操作者数据范围（复用 `GetActive`）、环境 `status=active`、同 `business_scope_id`、同租户（tenant.WithTenantScope），对停用/错配/越权跨租户统一拒绝且不回显对象值；跨项目同 code 命中多个启用环境时返回新增 `business.bizscope.environment.ambiguous`（HTTP 业务码 409）拒绝歧义。新增只读选择接口 `GET /api/v1/business/bizscope/:id/environments/selection`（支持可选 `environmentId` 精确解析与 `code` 精确筛选，返回稳定 `environmentId`/`businessScopeId` 字段列表，绑定既有权限码 `business:bizscope:environment:view`），前端 `api.ts` 增加对应类型与调用函数。
- Out of Scope: 不改原有 `GetEnvironment`（后台 CRUD 仍需看到 inactive 环境以重新启用）与 `/options` 返回值结构；不做 002-02 简易模式默认值写入确认；不改表结构/索引/迁移（`biz_business_environment` 无 DeptID 列，数据范围通过父项目 `biz_business_scope.dept_id` 校验，已在代码中确认）；不新增权限码。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 复用 `bizscope.Service.GetActive(ctx, scopeID, dataScope)` 完成父项目启用、租户与数据范围过滤（其内部已用 `tenant.WithTenantScope` + `database.WithDataScope` + `status=active`）；环境查询复用同一 `tenant.WithTenantScope(tenantcontext.From(s.ownerContext(ctx)))` 与 `activeStatus` 常量；HTTP 错误复用 `failBizScopeError`/`bizScopeErrorCode`/`resolveBizScopeErrorKey` 映射（404 notFound、409 ambiguous、403 permission.denied）与 `common.GetDataScope(c)`；权限复用 `permissionroutes.Register` 既有 `envReads` 绑定；五语言 i18n 复用 `bizscope/locales/*.json` 源、`generateBusinessFallbacks` 相同确定性合并规则及官方 `export-i18n-builtin-snapshot.mjs`；Go 测试复用 `business/shared/tenantfixture.Open(t)`（提供 TenantA/TenantB 隔离上下文与独立临时库）。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 选择接口绑定既有 `business:bizscope:environment:view` 权限码（与 `envReads` 其他只读接口一致）。
- Negative / Boundary Cases: 无 `business:bizscope:environment:view` 权限的受限角色直访 selection 接口返回业务码 403（permission.denied）且零副作用；跨项目错配（scope A + 属于 scope B 的 environmentId）、停用环境（status=inactive）、停用父项目、跨租户 environmentId（TenantB 请求 TenantA 环境）、数据范围外父项目（DataScopeModeDept 不匹配 scope.dept_id）全部拒绝；跨两个项目同 code 且均可见时 `ResolveActiveEnvironmentByCode` 返回 `ambiguous` 拒绝歧义而非任意取一个。

## 5. UI 六态与交互锚点

- UI States & Prototype: 不改动现有页面组件与交互步数（新增 Reader/选择接口供后续交付链路消费）；复用 BizScope 环境页 `/business/business-scope/environments` 现有六态，在隔离真实环境采集桌面 1440 与窄屏 390（Light/Dark）页面健康截图（确认 0 溢出、无原始 key 外露）以及前端 API 单测覆盖请求 URL/参数拼装。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增 1 个错误 key `business.bizscope.environment.ambiguous`：写入 `bizscope/locales` 五语言 JSON、`module.go` `i18nSeeds`（zh/en DB 种子），确定性重生成 `frontend/src/i18n/resources/business/*.ts` 并用官方脚本导出 `builtin_locale_resources.json`；不修改任何既有 key。新路由同步注册进 `permission_routes.go` 的 `envReads` 保证路由权限契约 fail-closed 校验通过。
- Verification Command: npm run check:intake -- --card .harness/tasks/2026-12-30-ops-plan-002-01/intake.md ; cd backend && go test -race ./modules/business/bizscope -run "EnvironmentReader|ActiveEnvironment" -count=1 ; npm run verify:slice -- --infra local ; npm run check:business-overlay ; npm run check:shared-drift ; node frontend/scripts/export-i18n-builtin-snapshot.mjs --check
- Open Questions: none
