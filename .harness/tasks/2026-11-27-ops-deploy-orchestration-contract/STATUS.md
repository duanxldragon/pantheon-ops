# T13A 部署步骤、参数与执行顺序契约

- 更新于 2026-11-28
- 状态：`completed`。证据见 [evidence](../../evidence/2026-11-27-ops-deploy-orchestration-contract/summary.md)。
- 上游：[父任务](../2026-11-20-ops-deploy-template-and-task-experience/manifest.json)；后续：[T13B 编排页面](../2026-11-27-ops-deploy-orchestration-workflow/manifest.json)。

## 问题定位

保存、快照、执行三处对步骤配置的类型/引用假设不一致：

- `step_config` 的 `dependencies` / `condition` / `failurePolicy` 类型不对时被静默丢弃，保存成功但执行顺序与作者所见不同。
- 环检测不点名任何步骤，无法定位。
- 带 `: step x: …` 细节的模板错误按精确字符串匹配，落不进 400 分支，返回 500。

`orderSteps` 还保留了一段被 `topoOrder` 完全覆盖的死排序。

## 结果

- `validateStepConfigTypes` 接入保存路径（`resolveTemplateStep`）与快照路径（`buildTemplateStepSnapshot`），错误带步骤 key 与字段名，不回显值。
- `findDAGCycle` 返回成环节点，错误为 `cycle detected in step dependencies at step <key>`。
- `deployTaskValidationError` 按 `templateInvalid:` / `templateParamsInvalid:` 前缀判定 400。
- 删除 `orderSteps` 死排序，统一 `topoOrder`。
- 新增 `orchestrator_test.go`（该包此前 0 测试）与 `deploy_orchestration_contract_test.go`：DAG、拓扑顺序、条件（always/on_success/on_failure/param_equals）、失败策略、保存/快照拒绝、旧模板回退、同名参数步内默认值与任务覆盖、400 分类。

验证：`go build`/`go vet` 干净；`golangci-lint --new-from-rev=HEAD` 0 issues；全量 deploy 套件 PASS（851.734s，隔离 MySQL）+ orchestrator PASS；新增契约测试定向 PASS。

## 未关闭

- 环错误点名的成员取决于 DFS 起点，不保证固定 key。
- `validateStepConfigTypes` 只守三个影响执行语义的键。
- 带细节的错误在生产构建经共享 `translateMessage` 只剩通用文案；是否在 UI 显示细节留给 T13B（该文件属 base 共享代码）。
- 本机全量套件需显式 `-timeout`（约 14 分钟，超过 Go 默认 10 分钟）。
