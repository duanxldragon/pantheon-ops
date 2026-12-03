# UX-06 验收证据核对与独立审查补充

> 2026-12-03 live acceptance supersedes the earlier blocked state: full smoke 396/396, live OBS/Velero/SSH/FileDist and the role matrix passed. Remaining deferrals are recorded in [the live review](../2026-12-03-ops-live-acceptance/review.md).

本记录的证据一致性部分由执行者完成，不构成独立审查或维护者验收。2026-12-02，独立 code-review agent 复核了当前工作树 diff 及相关验收/task evidence，未发现显著问题；未重跑运行态 smoke。该独立 diff 审查关闭 UX06-R1，不代表维护者验收或全矩阵通过。

## 已核对范围

- 候选 SHA、隔离环境和执行记录与 `commands.json` 一致。
- 15 组失效详情视口结果均记录单次主对象读取、无横向溢出及键盘返回。文件分发的 404 属于本测试的预期失效对象，不是未处理的浏览器异常。
- 三条真实部门角色深链保留了权限、响应和清理记录；两个 403 Playwright 场景使用响应夹具，不作为真实 provider 或真实角色覆盖。
- 前置实现包的独立审查见 [失效深链审查](../2026-12-02-ops-ux-stale-detail/review.md)，其范围不包含本验收切片。

## 未关闭项

| ID      | 事项                                                  | 状态 / 处置                                                                                        |
| ------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| UX06-R1 | 本验收切片独立 diff 审查                              | **已关闭**。非执行者复核当前工作树 diff 及相关证据，未发现显著问题；运行态 smoke 未重跑。          |
| UX06-R2 | 维护者尚未在同一运行候选完成视觉与操作验收            | **开放**。保留 L2 human gate，不由执行者代签。                                                     |
| UX06-R3 | 全量角色、租户、provider 及页面子视图矩阵未在本包覆盖 | **开放并分流**。继续由对应 provider/运行态验收任务承接；本包的一个真实部门角色不代表全量通过。     |
| UX06-R4 | 合并后 Security Gates 的前端 npm audit 失败           | **开放**。报告及锁文件哈希见 `commands.json`；需按门禁策略处置，不在本 UX 验收包内豁免或修改依赖。 |

## 结论

现有材料支持已记录的视口回归、两项定向 Playwright 测试、三条真实部门角色深链及独立 diff 审查，不足以关闭 UX-06 或父 Epic。UX06-R2 至 R4 完成并更新证据前，维持 `in-progress`。

## Machine Readable

```json
{
  "taskId": "2026-12-02-ops-ux-final-acceptance",
  "reviewer": "execution agent (evidence consistency) and independent code-review agent (current worktree diff/evidence)",
  "verdict": "approved with documented follow-up",
  "scope": "UX-06 final acceptance evidence consistency and independent current-worktree diff review; runtime smoke not rerun",
  "findings": [
    {
      "id": "UX06-R1",
      "severity": "P1",
      "status": "closed",
      "summary": "Independent review of the current worktree diff and related acceptance evidence found no significant issues; runtime smoke was not rerun."
    },
    {
      "id": "UX06-R2",
      "severity": "P1",
      "status": "open",
      "summary": "Maintainer visual and operational sign-off on the same candidate is pending."
    },
    {
      "id": "UX06-R3",
      "severity": "P2",
      "status": "open",
      "summary": "Full role, tenant, provider and subview coverage remains with corresponding acceptance tasks."
    },
    {
      "id": "UX06-R4",
      "severity": "P1",
      "status": "open",
      "summary": "Post-merge frontend npm audit Security Gate failed and has no recorded disposition."
    }
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-02-ops-ux-final-acceptance/manifest.json",
    "evidence": ".harness/evidence/2026-12-02-ops-ux-final-acceptance/commands.json",
    "reviewFile": ".harness/evidence/2026-12-02-ops-ux-final-acceptance/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-02-ops-ux-overhaul/plan.md",
      ".harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md"
    ]
  }
}
```
