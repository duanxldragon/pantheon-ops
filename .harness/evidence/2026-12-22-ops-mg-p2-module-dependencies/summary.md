# 2026-12-22-ops-mg-p2-module-dependencies 总结

## 已交付

- **Service**：`Manager.SetIntegrationEnabledChecker`；VM 实例仅依赖 `service.cmdb.host`，K8s 实例仅依赖 `service.k8s.target`，应用创建依赖 `service.bizscope.scope`；缺失/关闭返回 `integration_disabled`。测试 `service/dependency_gate_test.go`。
- **Deploy**：移除 `bizscope.NewService(db)` 隐式回退（`deploy.go`、`deploy_service.go`）；`deploy.cmdb.hosts`/`deploy.bizscope.scope` gate 化，错误统一 `integration_disabled`；`InitDeployModule*` 不再启动未跟踪 goroutine，Queue Reconciler 仅由组合根 `LifecycleManager` 启动；测试 `deploy/dependency_gate_test.go`。
- **Observability**：`SetIntegrationEnabledChecker`；`observability.bizscope.filter` 关闭时跳过 BizScope 表查询，手动目标可创建；`observability.cmdb.host_target` 关闭时 host 目标返回 403 `integration_disabled`；AlertEvaluator 由组合根生命周期接管；测试 `observability/integration_gate_test.go`。
- **File Distribution**：选择型任务在 `targetSelection == nil`（集成关闭）时返回 `integration_disabled`；手工目标与 Job Authorization fail-closed 不变。
- **CICD / ArgoCD**：新增集成 `cicd.argocd.reconcile`；组合根仅在该集成启用时启动 ArgoCD Reconciler；外部连接状态沿用 server `disconnected`，不崩溃。
- **opsinit**：为 Service/Deploy/Observability 注入叠加模块启停状态的集成 gate；CICD reconciler 受集成门控。

## 已验证

- `go test ./modules/business/service ./modules/business/deploy ./modules/business/filedist ./modules/business/modulegovernance ./modules/business/opsinit` PASS。
- observability 新增集成 gate 测试通过；包级失败为既有 Redis 26316 环境不可达。

## 显式 gap

- CGO `-race` 本机 ThreadSanitizer 报内存分配错误（error 87），需隔离环境复跑；独立只读 Reviewer 未执行（Agent 调用被分类器拒绝）。
- File Distribution 仍直接 import cmdb 目标选择类型；Observability Init 仍保留 bizscope.Service 参数（实际访问已 gate 化）。
