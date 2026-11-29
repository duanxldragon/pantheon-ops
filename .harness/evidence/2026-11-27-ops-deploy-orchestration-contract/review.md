# T13A 部署编排契约 — findings-first 审查（实现者自审）

作者：主 agent（本包实现者）。**这是实现者自审，不替代独立评审。**

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-deploy-orchestration-contract",
  "verdict": "approved with documented P2 follow-up",
  "reviewerType": "implementer-self-review",
  "findings": [
    {
      "id": "ORC-SILENT-DROP",
      "status": "fixed",
      "severity": "high",
      "summary": "A step_config whose dependencies/condition/failurePolicy had the wrong JSON shape was silently ignored: stringSliceConfig dropped a string dependency, mapConfig dropped a scalar condition. The template saved and a snapshot froze with a different execution order than the author wrote. validateStepConfigTypes now rejects these shapes on the save path and the snapshot path, naming the step and field without echoing values."
    },
    {
      "id": "ORC-CYCLE-UNNAMED",
      "status": "fixed",
      "severity": "high",
      "summary": "ValidateDAG reported a cycle without naming any step, so the author could not tell which dependency edge to break. findDAGCycle now returns the back-edge key and the error reads 'cycle detected in step dependencies at step <key>'; the deploy-layer test asserts the message carries a step key."
    },
    {
      "id": "ORC-500-ON-DETAIL",
      "status": "fixed",
      "severity": "high",
      "summary": "deployTaskValidationError matched exact error strings; any templateInvalid message with a ': step …' suffix fell through to the generic 500 branch, so the new locatable errors would have surfaced as server errors. Prefix matching for templateInvalid/templateParamsInvalid now classifies them as 400, covered by a direct unit test."
    },
    {
      "id": "ORC-NO-TESTS",
      "status": "fixed",
      "severity": "high",
      "summary": "The orchestrator package had zero tests and the deploy package had no snapshot/DAG contract tests, so ordering and condition semantics were only exercised indirectly by SSH fake-runner suites. Added orchestrator_test.go (DAG, topo order, condition types, fail-fast vs continue) and deploy_orchestration_contract_test.go (save path, snapshot path, legacy fallback, per-step params, 400 classification)."
    },
    {
      "id": "ORC-DEAD-SORT",
      "status": "fixed",
      "severity": "low",
      "summary": "orderSteps contained a sort.SliceStable branch that could never run because topoOrder already ordered every step; it suggested a second ordering rule. Removed together with the sort import; one ordering path remains."
    },
    {
      "id": "ORC-CYCLE-NONDETERMINISTIC",
      "status": "open",
      "severity": "low",
      "summary": "Which cycle member gets named depends on map iteration order (DFS root). The message is always a real member, and the test asserts membership instead of one fixed key. Deterministic reporting would need an ordered node list in the DAG validator."
    },
    {
      "id": "ORC-UI-DETAIL",
      "status": "open",
      "severity": "medium",
      "summary": "The shared translateMessage shows detail-bearing messages (key + ': detail') only in dev builds; production shows the translated fallback. The template form's selects cannot produce these malformed shapes, so this affects API clients and legacy rows. Fixing it means changing base-owned frontend/src/api/request.ts or adding a module-local error surface; deferred to T13B's UI decision."
    },
    {
      "id": "ORC-SUITE-TIMEOUT",
      "status": "open",
      "severity": "low",
      "summary": "The full deploy suite on this machine takes ~14 minutes and trips Go's default 10m test timeout in a service-link test that passes alone in 27s. Evidence records the timeout run as failed and the explicit -timeout 60m rerun as passed; any future runner needs the same explicit timeout."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-deploy-orchestration-contract/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-deploy-orchestration-contract/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-deploy-orchestration-contract/review.md",
    "summaryFile": ".harness/evidence/2026-11-27-ops-deploy-orchestration-contract/summary.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md"
    ],
    "candidateHead": "855969f3d32a5c2e39b3d88343eb4caaa8ad1b5c"
  }
}
```

## 为什么是 approved with documented P2 follow-up

三条 high 都是同一类问题：**错误在"保存成功"之后才暴露，或者暴露了却无法定位**。类型静默丢弃会让实际执行顺序与用户保存的顺序不同；环错误不点名等于让用户自己遍历依赖图；带细节的错误落进 500 则让前端无法区分"输入错了"和"服务器挂了"。修复都落在共享函数本身，保存与快照两条路径同时生效，而不是只在某一个入口打补丁。

测试价值最高的是 `TestValidateStepConfigTypesRejectsWrongShapes` 与快照契约测试：它们直接构造了 API 客户端能提交、但前端表单提交不出的形状，正好锁住"静默丢弃"这条回归。`deployTaskValidationError` 的前缀测试则防止未来任何带细节的错误再次退化成 500。

## 值得注意的设计选择

- **校验放在 `resolveTemplateStep` 与 `buildTemplateStepSnapshot` 两处**：保存时给作者即时反馈，快照时保护历史模板和已有草稿；两处复用同一个 `validateStepConfigTypes`，语义不会漂移。
- **错误只带步骤 key 与字段名**：acceptance 要求"标出步骤或字段"，但没要求回显值；参数值可能含凭据，错误串不参与脱敏链路，所以从源头不回显是最小且安全的做法。
- **`findDAGCycle` 返回 key 而不是布尔**：改动只有一个返回值，却把"有环"升级成"哪一步有环"，没有引入新的图结构。
- **删除死排序而不是保留**：两套排序语义同时存在时，下一个人无法判断哪套生效；`topoOrder` 已经覆盖声明顺序与依赖优先，删掉重复路径是净减法。

## 实现者没有做的事

- 没有为了让 lint 变绿去动 76 条历史告警所在的文件；只确认本次改动新增 0 条。
- 没有改前端共享代码来展示错误细节（base 所属），只在 summary/review 里显式记录。
- 没有把环检测改成确定性排序；那需要 DAG 校验接收有序节点列表，超出本包最小契约范围。
- 没有使用任何未真实执行的命令结果；10m 超时那次失败原样记录为 `failed`。
