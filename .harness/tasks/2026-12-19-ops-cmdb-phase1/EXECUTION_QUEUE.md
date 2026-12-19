# CMDB 第一批执行队列

执行顺序（依赖驱动，全部纳入本批次）：

1. [x] `2026-12-19-ops-cmdb-01-review` — 只读审查，产出 `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`，不修改业务代码；输出 CMDB-02 精确清单。
2. [x] `2026-12-19-ops-cmdb-02-backend` — 先修 P1 阻断项：查询/排序/过滤、后端权威校验与乐观锁、CSV 预览/校验、审计、preview 权限绑定与测试。
3. [x] `2026-12-19-ops-cmdb-02-frontend` — 在 backend 契约稳定后完善列表/详情/表单/预览/批量结果反馈与 i18n/单测/smoke。
4. [x] `2026-12-19-ops-cmdb-02-acceptance` — 本地真实 MySQL 后端 + Playwright smoke 13 用例、前端 build/unit/lint/type-check、harness 门禁与独立只读评审。

收口要求：

- 不改 Base；不新增 Ops 专属能力到 Base。
- 每个任务 evidence 具备 `summary.md`、`commands.json`、`review.md`（L2 由独立只读 Reviewer 复核）。
- 更新 `.harness/STATUS.md` 并通过 `render-task-index.mjs --write` 刷新 `.harness/TASK_INDEX.md`。
