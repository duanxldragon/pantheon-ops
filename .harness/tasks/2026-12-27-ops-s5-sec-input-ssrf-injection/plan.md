# Plan：2026-12-27-ops-s5-sec-input-ssrf-injection

## 目标

按路线图 S5 SEC-007 验收输入与外部调用安全：实跑跨业务模块输入校验、模板/来源校验、外部调用限制与拒绝路径定向测试，产出矩阵、证据、显式 gap 与评审。

## 步骤

1. 运行 CMDB/Deploy/Observability/ArgoCD/FileDist/Service/K8s/Module Governance 输入与外部调用安全定向测试并归档日志。
2. 核对注入、SSRF/私网、路径穿越、模板/来源、Webhook、状态事务与拒绝路径覆盖。
3. 编写 SEC-007 矩阵、总结、评审、任务包与报告。
4. 更新路线图、父任务、STATUS、TASK_INDEX 并运行聚焦校验。

## 验收

- 跨模块非法输入、外部调用与拒绝路径有实跑测试证据；真实外部服务、全量 SSRF/DNS rebinding 与独立评审 gap 显式登记。
- 未触碰禁止边界与凭据卫生；任务包/证据/评审通过聚焦校验。
