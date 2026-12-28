# Plan：2026-12-27-ops-s5-sec-datascope-resource-auth

## 目标

按路线图 S5 SEC-003 验收 DataScope 与资源级授权：确认部门/仅本人/全部数据范围、跨租户与越权资源在列表/详情/写/导出/导入/目标选择/凭据/任务/文件分发中被正确限制，并形成矩阵、实跑证据、显式 gap 与评审。

## 步骤

1. 盘点各业务模块 `DataScope`/`read_scope`/`target_selection`/capability 消费与既有测试。
2. 运行 13 个 business 包（bizscope/service/cmdb/cmdb host/remote/agent/schedule/k8s/k8s rbac/observability/filedist/argocd/modulegovernance）范围/隔离/权限定向 Go 测试并归档日志。
3. 运行 deploy 包范围/租户/隔离定向测试（166s PASS）并归档日志。
4. 编写 SEC-003 验收矩阵、gap、报告、评审与任务包；更新路线图/父任务/STATUS/TASK_INDEX 并跑聚焦校验。

## 验收

- DataScope 与资源级授权各维度有实跑测试证据；越权/跨租户反例通过。
- 显式 gap（真实全角色浏览器端到端、双实例、独立评审等）不隐瞒；未触碰禁止边界与凭据卫生。
- 任务包/证据/评审通过聚焦校验。
