# Review: Ops 业务任务重排对账

- findings-first；机器可读 linkage 见 manifest。
- 复核基线 `origin/main` `875331ba`。

## Findings

### F1（已处置）队列三分之一引用不可解析

`EXECUTION_QUEUE.md` 引用 22 个任务包，8 个目录不存在。影响是双向的：回看队列时点不进包，回头核对某条 OPS-UX 时找不到对应验收。已全部登记，现 22/22 可解析。

遗留风险：登记只能依据队列里的一行描述，`scope.in` 是按那一行反推的，实现前必须按真实代码复核并收窄。这一点已写进各包 STATUS。

### F2（已处置）T13 两个包缺 linkage

`deploy-orchestration-contract` / `-workflow` 的 manifest 没有 `linkage` 段，等它们产生证据时会直接过不了 `check-evidence`。已补齐五要素。

### F3（已处置）父任务自身证据缺失导致文档断链

`docs/harness/tasks/2026-11-27-ops-business-audit-replan.task.md` 链接的 `summary.md` 不存在，`check-doc-links` 一直报这一条。本次写入 summary/review/commands 后消失。

### F4（已处置，自我纠正）table-inventory 的 taskDoc 指向不存在的文件

先前把 `linkage.taskDoc` 指向 `docs/harness/tasks/2026-11-27-ops-business-table-inventory.task.md`，但该文件当时没写。已补，并让 `check-task-packet` 从 FAIL 转为 PASS（同时修正 `Structural Scope` 缺 `Graph Focus`、完成态文档仍标 `Active` 两处）。

## 未复核项

- 新登记的 8 个包，范围与优先级**未与维护者确认**，属实现者推断。
- 队列中"删除 15 个旧计划标题"是否已全部落地，本次未逐条比对。
- 生产侧状态未访问。

## 结论

计划层面的欠账已清零：引用可解析、依赖不悬空、四项人工发现都有归属。功能层面没有任何推进，9 个包（8 个新登记 + table-prefix）仍为 `planned`。

## Machine Readable

```json
{
  "taskId": "2026-11-27-ops-business-audit-replan",
  "reviewer": "self (implementer)",
  "verdict": "approved",
  "scope": "planning-only replan registration and link reconciliation",
  "findings": [
    "F1 queue references resolved",
    "F2 T13 linkage added",
    "F3 parent evidence link fixed",
    "F4 table-inventory doc fixed"
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-11-27-ops-business-audit-replan/manifest.json",
    "evidence": ".harness/evidence/2026-11-27-ops-business-audit-replan/commands.json",
    "reviewFile": ".harness/evidence/2026-11-27-ops-business-audit-replan/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-11-27-ops-business-audit-replan/plan.md",
      ".harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md"
    ]
  }
}
```
