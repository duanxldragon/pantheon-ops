# Plan：2026-12-27-ops-s5-sec-secret-hygiene

## 目标

按路线图 S5 SEC-005 验收秘密与凭据治理：实跑 6 个包定向秘密/凭据测试，运行静态安全模式检查并复用 SEC-004 triage，产出验收矩阵、证据、显式 gap 与评审。

## 步骤

1. 运行 credential/secrets/observability/deploy/webshell/k8s rbac 定向秘密与凭据测试。
2. 关联 `check:security-patterns` 实跑失败与 29 项 triage。
3. 编写 SEC-005 矩阵/总结/评审/报告；更新路线图、父任务、STATUS、TASK_INDEX 并跑聚焦校验。

## 验收

- 秘密/凭据加密、脱敏、失败关闭、拒绝内联/预览泄露、跨租户隔离有实跑证据；静态门禁失败如实登记。
- 未触碰禁止边界与凭据卫生；任务包/证据/评审通过聚焦校验。
