# Plan：2026-12-27-ops-s5-sec-remote-execution

## 目标

按路线图 S5 SEC-004 验收远程执行安全：实跑 CMDB 远程命令/批量/脚本/WebShell/文件/录屏与 Deploy SSH/固定模板/来源校验定向 Go 测试，运行安全模式检查并 triage 结果，产出矩阵、证据、显式 gap 与评审。

## 步骤

1. 运行 CMDB 与远程执行相关包定向安全测试并归档日志。
2. 运行 deploy 固定模板/SSH transport/来源 URL/秘密参数/取消定向安全测试并归档日志。
3. 运行 `npm run check:security-patterns`，triage 29 项失败（27 条参数化/静态 SQL pattern + 2 条模板占位符硬编码密码 pattern），不擅自改 baseline。
4. 编写 SEC-004 矩阵/总结/评审/报告；更新路线图、父任务、STATUS、TASK_INDEX 并跑聚焦校验。

## 验收

- 远程执行关键安全路径有实跑测试证据；静态安全模式检查结果如实登记（含 open finding，不隐瞒失败）。
- 未触碰禁止边界与凭据卫生。
- 任务包/证据/评审通过聚焦校验。
