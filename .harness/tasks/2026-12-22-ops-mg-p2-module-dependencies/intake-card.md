# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; docs/reviews/pantheon-ops-module-governance-taskbook.md（只读输入）; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: Service 按实例类型依赖分层（VM 不依赖 K8s、K8s 不依赖 CMDB）并在集成关闭时返回稳定 integration_disabled；Deploy 移除隐式 `bizscope.NewService` 回退、保留 Service 强依赖、Queue Reconciler 仅由组合根生命周期启动、移除未跟踪 goroutine；Observability 业务域过滤与 CMDB 主机目标受集成门控，关闭时手动目标仍可用；File Distribution 选择型任务在目标选择集成关闭时返回 integration_disabled；CICD Reconciler 受 `cicd.argocd.reconcile` 集成门控。
- Out of Scope: 取消 Deployment→Service 真实强依赖；直接修改其他模块内部表或绕过 capability；停用模块时删除历史任务/部署记录/服务实例引用；修改 Base 或 foundation-release.lock.json。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `capability.ServiceInstanceStateApplier`/`ServiceInstanceReferenceReader`/`DeploymentReferenceReader`、`service.Reader`、`contracts.RegisteredBusinessJobAuthorizationReader`、`modulegovernance` 集成开关与 Catalog、Base `DataScope`/`TenantScopedBusinessGroup`、既有 `LifecycleManager`。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 各模块沿用既有权限路由；集成状态不新增写接口；停用模块只影响装配与后台任务，不删除历史数据。
- Negative / Boundary Cases: 集成关闭时 VM/K8s 目标校验返回 integration_disabled 且互不牵连；Deploy 作用域解析无 BizScope reader 返回 integration_disabled；Observability 集成关闭时 host 目标返回 403 integration_disabled，手动目标可创建；Filedist 选择型任务无 provider 返回 integration_disabled；CICD 禁用时不启动 reconciler。

## 5. UI 六态与交互锚点

- UI States & Prototype: 本切片以 API 与装配门控为主；K8s 子功能状态标签由 `ops-mg-p2-k8s-decoupling` 覆盖；其余模块前端沿用既有错误提示（集成关闭错误 key 已入 seed）。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 新增集成 `cicd.argocd.reconcile`；错误 key `business.module_governance.integration_disabled` 复用；前端无需新增 locale key。
- Verification Command: `cd backend && go test -count=1 ./modules/business/service ./modules/business/deploy ./modules/business/observability ./modules/business/filedist ./modules/business/cicd/... ./modules/business/opsinit`。
- Open Questions: none
