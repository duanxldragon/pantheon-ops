# Plan：2026-12-27-ops-s5-sec-review-risk-acceptance

## 目标

按路线图 S5 SEC-010 完成安全复核与风险接受：汇总 SEC-001～009 实测证据，复跑关键门禁并如实登记失败/警告，建立风险登记册与维护者正式签认事项。

## 步骤

1. 汇总 SEC-001～SEC-009 任务证据与显式 gap，形成 S5 全景。
2. 复跑 `check:boundaries`、`check:security-patterns`、`check:harness-permission-contract` 与 workspace 根 `check-audit-coverage --strict` 并归档日志。
3. 编写 S5 风险登记册、验收矩阵、总结、评审、任务包与报告。
4. 更新路线图、父任务、STATUS、TASK_INDEX 并运行聚焦校验。

## 验收

- 门禁结果如实记录（含 `check:security-patterns` FAILED）；已测范围无未解决 P0/P1；P2/P3 开放项进入风险登记册并给出处置/接受建议。
- 未触碰禁止边界与凭据卫生；任务包/证据/评审通过聚焦校验；正式风险接受仍待维护者签署。
