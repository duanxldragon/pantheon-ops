# 2026-12-22-ops-mg-p1-composition-root 总结

## 已交付

- `backend/modules/business/opsinit/module_plan.go`：`ModulePlan`（启用/禁用模块、依赖顺序、禁用集成、迁移/路由/后台任务/外部依赖/启动告警）与 `BuildModulePlan`；启动前 `ValidateActivation` + `TopologicalOrder`，校验失败直接 panic，不注册部分模块。
- `backend/modules/business/opsinit/background_lifecycle.go`：`LifecycleManager`（Starter/Runner、启动失败逆序回滚、Stop 幂等、逆序停止、超时 `ErrBackgroundStopTimeout`、panic 隔离、状态回调）。
- `backend/modules/business/opsinit/opsinit.go`：按 `plan.ModuleEnabled` 门控 8 个可见模块（bizscope/cmdb/k8s/service/deploy/filedist/observability/cicd）的初始化、路由与后台任务；集成 gate 注入 CMDB/Service/Deploy/Observability/K8s；后台任务统一交给 `LifecycleManager`；保留统一 Shutdown Hook `ops-background-loops`。
- `backend/modules/business/modulegovernance`：新增 `DesiredStates`/`IntegrationSwitches`、只读诊断 `DiagnosticsResponse{modules, plan, backgroundTasks}`、`BackgroundTaskState`、集成禁用错误 key `business.module_governance.integration_disabled`。
- `backend/modules/business/observability`：`StartBackground`/`StopBackground` 由组合根生命周期接管；alert evaluator 的 ctx watcher 在显式 Stop 时退出；`RegisterRoutes` 不再自启后台任务。
- `backend/modules/business/k8s/backup`：`BackgroundRuntime`/`StartBackground`/`Stop` 纳入 `k8s-backup-reconciler` Shutdown Hook，移除 `StartAll(context.Background())` 永久 goroutine。
- 测试：`opsinit/module_plan_test.go`、`opsinit/background_lifecycle_test.go`（启动/失败回滚/逆序 Stop/幂等/超时/panic/goroutine 泄漏）。

## 已验证

- `go build ./...` PASS。
- `go test -count=1 ./modules/business/opsinit/... ./modules/business/modulegovernance/...` PASS。
- 受影响包（k8s/cmdb/filedist）测试 PASS；observability 仅既有 Redis 环境测试失败。

## 显式 gap

- CGO `-race` 本机 ThreadSanitizer 报内存分配错误（error 87），需隔离 Linux/WSL2 复跑；`verify:slice` 与独立只读 Reviewer 未执行（Agent 调用被分类器拒绝）。
- K8s rbac/sync 的 `Start(context.Background())` 未改由组合根传入 parent context（已有 Stop shutdown hook）。
