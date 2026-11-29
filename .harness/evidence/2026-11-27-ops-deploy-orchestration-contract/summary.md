# T13A 部署步骤、参数与执行顺序契约 — 执行记录

- 任务：`.harness/tasks/2026-11-27-ops-deploy-orchestration-contract/manifest.json`
- 候选：`855969f3d32a5c2e39b3d88343eb4caaa8ad1b5c` + 未提交改动
- 记录时间：2026-11-28

## 问题

T13A 要求"缺失依赖、环、非法 JSON、类型不匹配在执行前被拒绝，并标出步骤或字段"，但现有实现有三条真实缺口：

1. **环错误不标步骤**：`orchestrator.ValidateDAG` 检测到环只报 `cycle detected in step dependencies`，用户不知道是哪一步。执行顺序问题最难排查的恰恰是环。
2. **步骤配置类型不校验**：`step_config` 中 `dependencies: "prepare"`（字符串而非数组）会被 `stringSliceConfig` 静默丢弃，`condition` 不是对象时同样被忽略。保存和快照都成功，实际执行顺序与用户所见不一致 —— 这是"保存成功但执行错序"的最隐蔽来源。
3. **带细节的模板错误返回 500**：`deployTaskValidationError` 用精确字符串匹配错误码；一旦错误带上 `: step x: …` 细节，就落不到 400 分支。用户看到 500，前端拿不到可定位的错误。

另外 `orderSteps` 里有一段永远不会生效的 `sort.SliceStable`（被 `topoOrder` 完全覆盖），容易让人误以为存在第二套排序语义。

## 修复

| 文件                                                                          | 改动                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/modules/business/deploy/orchestrator/orchestrator.go`                | `findDAGCycle` 返回成环节点，错误变成 `cycle detected in step dependencies at step <key>`；删除 `orderSteps` 的死排序分支，统一走 `topoOrder`                                                                                           |
| `backend/modules/business/deploy/deploy_service.go`                           | 新增 `validStepCondition` / `validStepFailurePolicy` / `validateStepConfigTypes`；`validateDeploySnapshotDAG` 的 condition/failurePolicy 错误带上步骤名；`validateStepConfigTypes` 接入 `buildTemplateStepSnapshot`（快照路径）         |
| `backend/modules/business/deploy/deploy_template_service.go`                  | 保存路径 `resolveTemplateStep` 同样调用 `validateStepConfigTypes`，模板保存即拒绝错误类型                                                                                                                                               |
| `backend/modules/business/deploy/deploy_handler.go`                           | `deployTaskValidationError` 先按 `templateInvalid:` / `templateParamsInvalid:` 前缀判定 400，再走原有精确匹配                                                                                                                           |
| `backend/modules/business/deploy/orchestrator/orchestrator_test.go`（新）     | 该包此前 0 个测试；覆盖 DAG 合法/缺依赖/自依赖/重复键/空键/环、依赖优先且稳定排序、always/on_success/on_failure/param_equals 条件、fail-fast 与 continue_hosts                                                                          |
| `backend/modules/business/deploy/deploy_orchestration_contract_test.go`（新） | 保存路径拒绝错误类型并标步骤；快照路径拒绝缺依赖/环/重复键/非法 condition/非法 failurePolicy/错误类型 dependencies；旧模板（无步骤）回退单一 `template_default`；两个步骤各自保留参数默认值且任务级覆盖同时生效；带细节模板错误归为 400 |

类型错误信息只包含步骤 key 与字段名，不回显参数值，避免把敏感值带进业务错误。

## 验证

完整命令与退出码见 `commands.json`。

| 验证                                                                  | 结果                                                        |
| --------------------------------------------------------------------- | ----------------------------------------------------------- |
| `go build ./...`                                                      | PASS                                                        |
| `go vet ./modules/business/deploy/...`                                | PASS                                                        |
| `golangci-lint run --new-from-rev=HEAD ./modules/business/deploy/...` | 0 issues（整包既有 76 条历史告警，CI 对 main 只报告不阻断） |
| `go test ./modules/business/deploy/orchestrator/...`                  | PASS                                                        |
| `go test ./modules/business/deploy/... -timeout 60m`（隔离 MySQL）    | PASS：deploy 851.734s + orchestrator 0.029s                 |
| 新增契约测试（`-run` 定向）                                           | PASS                                                        |

全量首次运行在默认 10m 超时处中断（`TestServiceLinkAdmissionOwnerMismatchAtEveryMutation`，单跑 27s 通过），定位为本机 MySQL 慢而非产品挂起；显式 `-timeout 60m` 后全绿。该失败如实记录为 `failed`，没有改写。

## 与验收标准的对应

- **拒绝 + 定位**：缺依赖、环、重复键、非法 condition/failurePolicy、错误类型 dependencies 均在保存或快照阶段拒绝，错误带步骤名与字段名。
- **同名参数按定义进入步骤**：每个步骤独立 `mergeDeployTemplateParams(step.TemplateParams, taskParams)`，测试覆盖"两步各自默认值 + 任务级覆盖同时生效"。
- **敏感值不外泄**：本轮未改预览脱敏代码；全量运行中的 `TestPreviewPlanRedactionAndBudgets`、`TestPreviewSecretMaterialIsNeverReturned`、`TestPreviewUnreadableSecretHidesAllNewValues` 保持通过。新增错误只含字段名。
- **保存/预览/快照/执行顺序**：保存即校验；快照保留声明顺序与冻结依赖；预览读取冻结快照；orchestrator 以拓扑顺序执行（无依赖时保持声明顺序）。

## 已知限制（显式）

1. 环错误只点名一个成员，具体是哪个取决于 DFS 起点（map 遍历顺序）；测试断言"是环成员之一"而不是固定 key。对排障足够，但不保证可重复到同一个 key。
2. `validateStepConfigTypes` 只守 `dependencies`、`condition`、`failurePolicy` 三个影响执行语义的键；其他 `step_config` 键原样透传。
3. 带细节的错误文本经共享 `translateMessage` 处理：开发构建会附带原始文本，生产构建只显示翻译后的通用文案。前端表单的 Select/Form.Item 本身就限制了这些错误形状，因此主要影响 API 客户端与历史脏数据；是否需要在生产 UI 显示细节留给 T13B 决定（`frontend/src/api/request.ts` 属 base 共享代码，不在 ops 直接改）。
4. 本机全量 deploy 套件约 14 分钟；这是环境耗时，不是任务缺陷，已用显式 `-timeout` 处理。

## 范围外

- 编排页面与视觉验收、浏览器 smoke 归 T13B。
- 共享执行基础设施、生产发布、旧迁移改写不在本包。
