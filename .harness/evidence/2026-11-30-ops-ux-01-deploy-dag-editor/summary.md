# UX-01 部署模板 DAG 编排编辑器 — Summary

Candidate: `26b5f098` + uncommitted working tree
Foundation: `pantheon-base-v0.19.1` (`7f5cc804`)
Status: **completed (code level) — maintainer visual/functional gate and independent L2 review remain open**

## Behaviour verified

- 模板编辑器在步骤列表上方渲染编排图：按依赖分层展示节点、显示节点依赖芯片（可点 × 移除边）、顶部标签显示“编排有效/编排错误计数”、底部显示与后端 `topoOrder` 同序的“执行顺序”。
- 依赖新增/移除仍复用既有依赖多选；分支依赖保存后 GET 回读包含两条依赖，重排步骤后 `sort` 持久化，删除步骤后持久化为 3 步。
- 环依赖在客户端定位到闭合节点并显示本地化“步骤 X 处存在循环依赖”；保存被阻断且零 PUT 请求到达 API。
- 后端 `buildTemplateAggregate` 增加保存时 DAG 校验：无效模板（环/未知依赖/重复或空 stepCode/自依赖）以 `部署任务模板无效: ...` 拒绝写入，覆盖 Create 与 Update。
- 修复既有删除步骤时 Arco `Space` 的重复 key 警告（添加按钮补 `key="add-step"`）。
- 纯 DAG 分析抽到 `template/dag.ts`，消除新增的 fast-refresh lint 红灯。

## Verification results

| Check                                       | Result                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| Method consumption                          | PASS (1.5.0, 7 policies)                                                       |
| `go build ./cmd/server`                     | PASS                                                                           |
| `go test ./modules/business/deploy/...`     | PASS 0.105s                                                                    |
| `npx tsc -b`                                | PASS                                                                           |
| `npx vitest run`                            | PASS 56 files / 442 tests, 102.02s                                             |
| Focused DAG unit test                       | PASS 4/4, 1.98s                                                                |
| `npm run build`                             | PASS 1.02s                                                                     |
| `npm run lint`                              | FAIL baseline: 4 problems (3 errors/1 warning), all pre-existing and unrelated |
| Shell visual contract                       | PASS                                                                           |
| UI contract                                 | PASS 0 findings / 409 files                                                    |
| Playwright probe (5173 + 8081, isolated DB) | PASS; 4 screenshots; 0 unexpected console errors; fixtures deleted             |

## Rendered evidence

- `.harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/browser/ux01-01-dag-branch-1440x900.png`
- `.../ux01-02-dag-cycle-error-1440x900.png`
- `.../ux01-03-dag-cycle-narrow-390x844.png`
- `.../ux01-04-dag-branch-dark-1440x900.png`

## Gaps

1. **P1 — maintainer final visual/functional acceptance** remains the human gate.
2. **P2 — no independent L2 review**; recorded as explicit review gap.
3. Existing keyboard controls are Tab-reachable, but a full keyboard traversal and focus-order script was not produced.
4. Execution order mirrors the backend `topoOrder` and is unit-tested, but no task was created and executed from the edited template to compare task-preview order live.
5. Browser evidence uses an API-created script template on the isolated acceptance DB; it verifies UI/API persistence, not real host execution.
6. Lint baseline red on unrelated pre-existing findings (`DeployTaskList` exports ×2, `ServiceCatalog` effect, `AlertCenter` ref warning).
