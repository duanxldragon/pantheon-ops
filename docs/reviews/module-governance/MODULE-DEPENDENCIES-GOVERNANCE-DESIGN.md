---
title: Service/Deploy/Observability/FileDist/CICD 依赖治理设计
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/module-dependency-matrix.md
  - docs/architecture/module-governance/ADR-002-module-integration.md
---

# Service/Deploy/Observability/FileDist/CICD 依赖治理设计

对应任务 `2026-12-22-ops-mg-p2-module-dependencies`。

## 各模块治理

- **Service**：`Manager.SetIntegrationEnabledChecker` 注入 gate；VM 实例仅需 `service.cmdb.host`，K8s 实例仅需 `service.k8s.target`，应用创建需 `service.bizscope.scope`；缺失或关闭统一返回 `integration_disabled`。状态变更仍由 Service 拥有，`ServiceInstanceStateApplier`/`ServiceInstanceReferenceReader` 不变。
- **Deploy**：保留对 Service 的真实强依赖（catalog `RequiredModules` 校验）；移除 `bizscope.NewService(db)` 隐式回退；`deploy.cmdb.hosts`/`deploy.bizscope.scope`/`deploy.service.state` gate 化；`InitDeployModule*` 不再启动未跟踪的 `reconcileQueueOnce` goroutine，Queue Reconciler 仅由组合根 `LifecycleManager` 启动，停用模块不启动；不杀正在执行任务，历史记录保留。
- **Observability**：`observability.bizscope.filter` 关闭时跳过 BizScope 表查询（手动目标仍可创建，`DeptID=0`）；`observability.cmdb.host_target` 关闭时 host 目标返回 403 `integration_disabled`；AlertEvaluator 由组合根生命周期启动/停止；Query Workspace/Query Policies/Ready/Preflight 约束保持不变。
- **File Distribution**：CMDB 目标选择 provider 缺失（集成关闭）时，选择型任务返回 `integration_disabled`；手工目标路径与 Job Authorization fail-closed 保持不变；后台任务由组合根生命周期管理。
- **CICD / ArgoCD**：新增集成 `cicd.argocd.reconcile`；组合根仅在该集成启用时启动 ArgoCD Reconciler；外部连接未配置/不可达由现有 server 状态 `disconnected` 表达，不导致启动崩溃；加密与访问控制不变。

## 残留

- Observability 的 `InitObservabilityModule` 仍保留 `*bizscope.Service` 参数以兼容既有调用；实际数据访问已由集成 gate 与直接查询路径控制。
- File Distribution 仍直接 import `cmdb` 目标选择类型（未抽出独立 capability 包），集成关闭时 fail-closed。
