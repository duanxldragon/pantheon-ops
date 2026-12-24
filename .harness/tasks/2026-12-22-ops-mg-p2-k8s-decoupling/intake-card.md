# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: K8s 核心模块（cluster/namespace/workload/configmap/secret/service/ingress/storage/helm/release/rbac/backup/sync 核心）在 CMDB 关闭时仍可装配运行；install 主机安装子功能在 CMDB/集成关闭时返回明确 integration_disabled 而非跳过校验；VM 发现适配器受 `k8s.cmdb.vm_discovery` 集成门控；BizScope 归属在集成关闭时返回 integration_disabled；前端展示 K8s 子功能状态并禁用不可用安装入口。
- Out of Scope: 拆分 `k8s/` 目录为多个可启停模块或微服务；用空实现伪装依赖关闭成功；修改 Base 或 foundation-release.lock.json。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `capability.BizScopeReader`/`K8sTargetReader`、`contracts.TenantScopedBusinessGroup`、`k8sIdentityAndSecurityMiddleware`、Base `DataScope`、`modulegovernance` 集成开关、Base Design System 组件与 `usePermission`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: K8s 安装/集群权限沿用现有 `business:k8s:*` 权限路由；集成状态读取仅在具备 `business:module-governance:view` 时调用治理 API，否则回退默认可用；API 独立校验。
- Negative / Boundary Cases: `hostService == nil` 或 `k8s.cmdb.remote_install` 关闭时创建安装任务返回 403 `integration_disabled`；VM 发现集成关闭时 Discover 返回 integration_disabled；集群业务域集成关闭时带 `businessScopeId` 创建返回 integration_disabled；核心集群路由/迁移仍可运行；无权限/跨租户边界沿用现有测试。

## 5. UI 六态与交互锚点

- UI States & Prototype: 集群安装面板展示 remoteInstall/vmDiscovery/bizscopeScope 三个子功能状态标签（可用/集成未启用/依赖模块未启用/外部连接未配置/初始化失败），remoteInstall 不可用时禁用新建安装任务按钮；loading/empty/error 沿用现有面板。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增 `business.k8s.feature.*` 与 `business.k8s.feature.status.*` 到五语言 locale JSON 与 fallback；新增集成 `cicd.argocd.reconcile` 与 `business.module_governance.integration_disabled` 错误 key。
- Verification Command: `cd backend && go test -count=1 ./modules/business/k8s/... ./modules/business/opsinit/...`；`cd frontend && npm run type-check && npx vitest run tests/unit/business/k8s/featureStatus.test.ts`。
- Open Questions: none
