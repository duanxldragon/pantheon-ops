# UX-16 业务能力和验收矩阵 — Summary

## Candidate

- Repository: `pantheon-ops`, baseline `26b5f098` (working tree, uncommitted)
- Foundation lock: `pantheon-base-v0.19.1` (`7f5cc804`)

## 交付内容

- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md` §5.1 新增任务级能力与验收矩阵：UX-01 至 UX-16、Velero 计划/BSL、ArgoCD/OBS 真实 provider、CMDB-01/02、PERF-04、5.2 状态词汇、Release 与 Sonar 共 26 行；每行记录入口、权限/范围、验证类型、证据或“无 summary”、状态与开放项。已完成的 UX-04/UX-05/UX-13 链接到各自同候选 summary；planned 行明确标注未提供证据。
- 同一节记录历史证据适用范围：T13B 浏览器 smoke 与 T19 真实环境证据只对其记录的候选/环境有效，新增包必须重新复验；#236 远端未知状态保护沿用。
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md` 更新为当前计划/基线，新增按模块的能力状态摘要，并保留 11/16 检查点为历史口径。
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md` §15 增加工作台相关包（UX-03、UX-10、UX-14、5.2、PERF-04）状态表并回链矩阵。

## Verification

| 检查                                                                                 | 结果                                                                                       |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `npm run check:docs-frontmatter`                                                     | PASS（557 docs，406 带 frontmatter）                                                       |
| `node scripts/harness/check-task-packet.mjs docs/harness/tasks/2026-11-30-*.task.md` | PASS（本计划全部 task packet）                                                             |
| `npm run check:harness-docs`                                                         | 本任务链接已闭合；剩余 `docs/VERSION_MANAGEMENT_GUIDE.md` 指向缺失 workflow 为仓库既有问题 |

`npm run check:task-packet` 全仓运行仍因历史文档 `docs/harness/tasks/k8s-recovery.task.md`（2026-11-20 合入、非本计划）缺模板段落而 FAIL；legacy allowlist 设计为空表且不得吸收模板后文档，故按既有仓库问题记录，不在本任务修改历史文档。

## Gaps

- planned 行没有 summary/浏览器/真实 provider 证据，矩阵按“未提供”显式记录，不视为通过。
- 无独立评审：UX-16 为 L1 文档任务，`reviewFile` 为 none。
- 维护者终验保持开放；矩阵或门禁策略的实质变更按交付契约处理。
