# Plan：2026-12-27-ops-s5-sec-permission-matrix

## 目标

按路线图 S5 SEC-002 建立并验收 CMDB、Service、Deploy、K8s、Observability、FileDist 等业务域权限矩阵：确认读、写、执行、审批、下载、管理权限键与路由/菜单绑定一致，运行静态权限合同检查与既有 Go/前端权限测试，登记显式 gap。

## 步骤

1. 盘点各业务域 `permission_routes.go`、seed 权限键与权限类别，整理域/动作/关键权限矩阵。
2. 运行 `npm run check:harness-permission-contract -- --strict` 与分析 22 条 warning。
3. 运行 12 个包 22 项权限路由/种子/动作隔离/下载双权限 Go 测试、前端 `checkPermission` 单测。
4. 记录显式 gap（跨角色全矩阵、warning 审视、无独立评审等）并产出验收矩阵、报告、任务包与评审；更新路线图/父任务/STATUS/TASK_INDEX，运行聚焦校验。

## 验收

- 权限矩阵覆盖路线图要求的业务域与动作类别；权限合同检查无 finding，既有权限测试全部通过。
- 显式 gap 不隐瞒；未触碰禁止边界、凭据不入日志。
- 任务包/证据/评审通过聚焦校验。
