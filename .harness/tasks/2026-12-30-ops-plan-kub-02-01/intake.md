# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: pantheon-base（`../pantheon-base/**`）、`foundation-release.lock.json`、`VERSION`、`backend/modules/system/**`、数据库 schema/迁移文件、权限码与路由权限绑定；本任务不新增表或列。

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 完成 KUB-02-01（manifest 领取为 in-progress，owner=codebuddy-kimi，branch=feat/kub-02-01-module-ownership，baseCommit=caab358d3b738e6eb966da26479dde2032f112a2）：核对模块目录（catalog）、组合根（opsinit/business.go）、capability Reader 端口、路由权限绑定、迁移归属与后台任务归属，形成 `ownership-audit.json` 直接依赖与替代端口报告；新增 `k8s_ownership_test.go` 静态 AST/目录合同测试锁定：K8s 无强制 CMDB 依赖（CMDB/BizScope 仅为 OptionalModules）、最小组合（仅 K8s 必需内部支撑，关闭 CMDB/Deploy/Applications/BizScope/Observability/Filedist/CICD）通过 `ValidateActivation`、K8s 不 import 兄弟业务域包（仅 capability 契约与内部共享支撑）、K8s `.Table()`/SQL 不触碰外来业务私表、K8s SQL 迁移不引用外来业务表；并在隔离真实后端实测禁用 CMDB/Deploy/BizScope/Observability 后仍可读取与管理已导入集群记录，以及受限角色 403。
- Out of Scope: 不改模块启停对运行时路由/后台任务的阻断行为（停用与重启保护属 KUB-02-02，最小/反向三配置的完整资源占用与页面回归属 KUB-02-03）；不改 `catalog.go` 模块依赖结构（核对确认 K8s 现有 RequiredModules=[]、OptionalModules=[cmdb,bizscope] 与代码实际依赖一致）；不改前端功能组件；不导入真实线上 kubeconfig 做外网集群变更。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: 复用 `modulegovernance` 既有 `Catalog()`/`FindModule()`/`ValidateActivation()`/`EnabledSet()` 与 `Service.SetDesiredState()`（不新写一套模块启停校验）；跨模块契约复用既有 `business/capability` 的 `K8sTargetReader`/`CMDBHostReader`/`BizScopeReader` 端口与 `architecture_contract_test.go` 编译期绑定模式；Go 测试复用标准 `go/parser` 静态 AST 扫描（只读源码文件）与 `testmysql.Open(t)` 独立 MySQL 测试库；HTTP/浏览器验证复用既有 `/business/module-governance/modules/:id/state` 接口、admin 会话与隔离临时库 + 官方 `start-smoke-vite.mjs` 截图流程。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 模块治理查看/修改沿用既有 `business:module-governance:view` 与 `business:module-governance:module:update`；K8s 集群查看沿用既有路由绑定权限码。
- Negative / Boundary Cases: 仅含 `business:cmdb:host:view` 的受限角色直访 `PUT /api/v1/business/module-governance/modules/:id/state` 返回 403 且模块 desired_state 在 DB 中零变化，直访 `GET /api/v1/business/k8s/clusters` 返回 403；跨模块私表依赖测试若发现任何 K8s 读取 `cmdb_*`/`deploy_*` 等外来业务表即失败。

## 5. UI 六态与交互锚点

- UI States & Prototype: 复用既有模块治理页 `/business/module-governance` 与集群列表页的六态展示，不改 UI 组件；在隔离真实后端禁用可选模块后采集模块治理页与已导入集群列表的桌面 1440 与窄屏 390（Light/Dark）截图，确认 0 溢出、无原始 i18n key 外露，已导入集群仍出现在可管理列表中。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 不改菜单、权限、路由或 i18n key；`builtin_locale_resources.json` 用官方脚本 `--check` 校验保持不变；若 `catalog.go` 模块描述文本未改则前端五语言资源零变更。
- Verification Command: npm run check:intake -- --card .harness/tasks/2026-12-30-ops-plan-kub-02-01/intake.md ; cd backend && go test -race ./modules/business/modulegovernance -run "K8sOwnership|K8sMinimal" -count=1 ; npm run verify:slice -- --infra local ; npm run check:business-overlay ; npm run check:shared-drift
- Open Questions: none
