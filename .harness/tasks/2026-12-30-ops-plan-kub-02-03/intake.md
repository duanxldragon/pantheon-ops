# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base（`../pantheon-base/**`）、`foundation-release.lock.json`、`VERSION`、`backend/modules/system/**`、任何数据库表结构/SQL 迁移（复用既有业务表，不加表不加列）、既有模块启停与禁用守卫合同、前端生产代码。

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成 KUB-02-03（manifest 领取为 in-progress，owner=buffy，branch=feat/kub-02-03-combination-matrix，baseCommit=c66f725f991e248114cd8e6cd4d86214ab0d201e）：① 新增 `backend/modules/business/modulegovernance/combination_test.go` 纯测试锁定三种组合的目录/激活校验（最小 Kubernetes：仅 `business.k8s` 启用、其余可见业务模块禁用；综合：8 个可见业务模块全部启用；传统主机：`business.k8s` 禁用、其余 7 个可见业务模块启用），并覆盖依赖缺失反例与跨模块集成先决条件断言；② 用同一编译产物 `server.exe` 在隔离 MySQL/Redis 环境中通过既有模块治理 `PUT /business/module-governance/modules/:id/state` 切换三种组合并重启验证，记录每次运行的进程数量与内存峰值（WorkingSet/PeakWorkingSet），验证
  - 最小 Kubernetes 组合下 K8s 路由可用且被禁用模块路由未挂载、后台任务未运行；
  - 传统主机组合下 CMDB 主机 CRUD 与 Deploy 软件包/任务模板 CRUD 可用，K8s 路由与 `/api/v1/install` 未挂载、K8s 后台任务未调度，切换前后既有数据不丢；
  - 受限角色（零权限）直访治理、K8s、CMDB、Deploy 受保护接口返回 403 且数据库期望状态/行数零变化；
  - 证据脱敏后写入 `.harness/evidence/2026-12-30-ops-plan-kub-02-03/`。
- Out of Scope: 不修改任何后端产品接口/装配/权限/i18n/迁移/表结构；不改前端模块治理页面；不做 KUB-03 及之后的节点/安装/组合交付任务；不新增权限码、菜单、审计动作或错误码；不更改“期望状态保存后重启生效”的既有启停合同。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 复用 `modulegovernance.VisibleCatalog/FindModule/Catalog/EnabledSet/ValidateActivation/TopologicalOrder/ValidateIntegration`；复用既有治理 API `GET /business/module-governance/modules`、`GET /diagnostics`、`PUT /modules/:id/state` 与 `DisabledModuleWriteGuard`/`DisabledModuleRoutePrefixes` 启动计划；复用既有 CMDB 主机 CRUD（`/business/cmdb/hosts`）与 Deploy 软件包/模板 CRUD（`/business/deploy/packages`、`/templates`）接口；复用 KUB-02-02 隔离真实后端证据脚本模式（`.tmp/kub0203-evidence.mjs`，读取 `.env.local` 创建临时库并在结束时 DROP）。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 管理员用于组合切换与 CRUD；另建零权限受限角色（`menuIds=[]`、`permissionKeys=[]`）用于 403 反例，不新增或放宽任何权限码。
- Negative / Boundary Cases: 受限角色在三种组合下直访 `/business/module-governance/diagnostics`、`PUT /business/module-governance/modules/business.k8s/state`、K8s 集群接口、CMDB 主机接口与 Deploy 任务接口均返回业务码 403，且数据库 `biz_ops_module_state`、主机表与部署表行数/内容不变；尝试在 `business.deploy` 启用时直接禁用 `business.cmdb` 被 `dependency_missing` 拒绝且期望状态不变；传统主机组合下受限角色尝试重新启用 K8s 返回 403，DB 中 `business.k8s` 仍为 disabled；禁用 K8s 后重启，K8s 路由 GET 404、写请求被拒且后台任务不重复调度。

## 5. UI 六态与交互锚点

- UI States & Prototype: N/A（本任务不修改任何生产 UI 或文案；运行态验收通过真实后端 API 与隔离数据库完成，证据为脱敏 JSON 摘要，无需界面截图）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 无新增 i18n key、权限码、菜单、审计动作或接口合同；接口复用既有治理与 CMDB/Deploy API；迁移无变更（三组合切换后既有表数据保留）；多语言无变更（无新增用户可见文本）。
- Verification Command: npm run check:intake -- --card .harness/tasks/2026-12-30-ops-plan-kub-02-03/intake.md ; cd backend && go test -race ./modules/business/modulegovernance/... ; npm run verify:slice -- --infra local ; npm run check:business-overlay ; npm run check:shared-drift ; node .tmp/kub0203-evidence.mjs ; npm run check:task-packet
- Open Questions: none
