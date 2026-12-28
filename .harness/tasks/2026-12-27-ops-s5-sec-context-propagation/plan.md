# Plan：2026-12-27-ops-s5-sec-context-propagation

## 目标

按路线图 S5 SEC-001 对身份与租户上下文传播进行验收：确认同步调用、异步任务、事件消费和后台任务中的操作者、租户与请求上下文正确传播或安全降级，产出验收矩阵、实跑证据、显式 gap 与评审记录；如发现真实缺陷则最小修复并留证。

## 步骤

1. 盘点 `tenant`、`common` 审计元数据、`WithTenantContext`、后台任务与事件消费者实现及既有测试（bizscope/service/cmdb/argocd/filedist/k8s/observability/deploy）。
2. 运行跨模块上下文/租户/审计相关 Go 测试包（19 个包 487 个测试函数 + deploy 定向上下文与租户测试），记录日志。
3. 运行 6 个上下文相关包的 CGO `-race` 子集测试。
4. 逐项映射 SEC-001 四类传播路径（同步/异步/事件/后台）与操作者身份/审计，登记覆盖与显式 gap。
5. 编写验收矩阵、S5 SEC-001 报告、任务包证据/评审；更新 ROADMAP-BACKLOG、父总任务 summary/EXECUTION_QUEUE、STATUS/TASK_INDEX；运行聚焦校验。

## 验收

- SEC-001 四类传播路径均有实跑测试与结论；无独立评审等 gap 显式记录。
- 未触碰禁止边界；凭据仅按变量名注入，未输出/落盘。
- 任务包/证据/评审通过聚焦校验。
