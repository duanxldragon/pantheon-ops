# Plan：2026-12-27-ops-s5-sec-audit-integrity

## 目标

按路线图 S5 SEC-008 验收审计完整性：实跑跨业务模块审计元数据与不落敏定向测试，并在 workspace 根运行审计覆盖 strict 扫描，产出矩阵、warning 登记、显式 gap 与评审。

## 步骤

1. 运行 14 个业务包审计元数据/请求体不落敏/执行与下载审计定向测试并归档日志。
2. 在包含双仓的 workspace 根运行 check-audit-coverage --strict，核对写路由与 warning。
3. 编写 SEC-008 矩阵、总结、评审、任务包与报告。
4. 更新路线图、父任务、STATUS、TASK_INDEX 并运行聚焦校验。

## 验收

- 审计元数据/不落敏/归属有实跑测试证据，写路由覆盖 strict 0 finding；74 条语义 warning、真实审计落库端到端与独立评审 gap 显式登记。
- 未触碰禁止边界与凭据卫生；任务包/证据/评审通过聚焦校验。
