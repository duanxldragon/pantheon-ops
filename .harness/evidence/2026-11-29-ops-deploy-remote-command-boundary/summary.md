# 部署远端命令边界与业务残余收口 — 验收记录

- Task: `2026-11-29-ops-deploy-remote-command-boundary`
- Candidate: `a9395a35` + 本批提交（`pantheon-base-v0.19.1`）
- 层级：business/*（L2 / P1）
- 来源：T19 收盘时转出的 `T19-REMOTE-CHILD`
- 运行态：隔离库 `ops_manual_20261129`（88 表，`schema_migrations` version 47, dirty=0）+ 后端 8080 + 前端 5173

## 问题

T19 V7 受限 SSH 验收 10/10 PASS 时记录：取消或超时只关闭 SSH 会话，远端 `sleep 300` 在观察窗内仍存活；失败消息里没有"远端状态未知"标记，而主机租约已释放。同一任务的重试被终态与预算挡住，但**新任务可以立即在同一主机启动**——这是执行边界漏洞，不是显示问题。

## 改了什么

**1. 命令边界**（`remote_state.go` + 迁移 `000047`）

- `biz_deploy_host_lease.remote_attempt_id`：派发前在 `fencedTransaction` 内落到租约行（`0 → attemptID`），执行结束清零（`attemptID → 0`）。
- `RowsAffected != 1` 视为并发或越权，返回 `business.deploy.taskHost.remoteStateUnknown`，不吞错。
- 边界未清时：新任务启动被拒（`validateTaskExecutionAdmission` 直接计数阻止）、任务删除被拒、主机记录删除被拒。

**2. 未知态收敛与人工确认**

- `completeOwnedAttempt` 与 `reconcileOwnership` 见到边界不再按 `running→failed(可重试)` 处理，而是把主机与尝试都收敛为 `failed` 并写未知态原因。
- `mark-result` 接受 `remoteAttemptId`；只有该 attempt 为 `failed` 且边界未清时才删除边界行并写 `host.remote_stopped_confirmed` 审计；其余情况返回所有权错误。
- 前端在主机明细显示"确认远端命令已停止"，只做核实确认，不填执行日志。

**3. 队列对账**

`RunQueueReconciler(ctx)` 每 30s 跑一次，随 extension context 取消退出；原一次性 goroutine 保留在不再被调用的两个 legacy 入口里，且已修正为"路由注册同步、对账异步"，避免这些入口把路由注册推到后台。

**4. 其他同批残余**

- 受限角色 `hostId` 过滤：先 `GetByIDs` 校验主机可见（不可见返回空集），group 目标任务改用 `biz_deploy_task_host` 冻结行判定，不再用 `JSON_CONTAINS`。
- `executorType=agent`：启动/恢复/重试一律拒绝，历史任务仍可读（前端隐藏动作，后端 `errDeployExecutorTypeUnsupported` 兜底）。
- 服务实例详情抽屉（`?instanceId=` 深链 + 最近 5 条部署）；筛选值 `inactive → disabled`；部署入口只在 `vm + active + 未退役 + hostId>0` 出现；任务详情里的服务/实例链接按 `business:service:list` 渲染。
- 能力边界租户上下文传播；worker 无请求上下文时按任务 `tenant_id` 重建（tenant0 走 compat）。
- `000045`（未发布）改单条原子 `RENAME TABLE`；`check:deploy-assets` 改为 `-require-deploy-assets` 失败关闭并进入 overlay 白名单。

## 验收结果

| 项                                                                                                      | 结果                                                             |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `go build ./...`                                                                                        | PASS                                                             |
| `go vet ./modules/business/...`                                                                         | PASS                                                             |
| `golangci-lint --new-from-rev=HEAD`（受影响包）                                                         | 0 issues                                                         |
| `TestRemoteCommandGuardBlocksReuseUntilConfirmed`（真实 MySQL）                                         | **3/3 PASS**（timeout 8.48s / cancel 8.59s / worker-lost 8.34s） |
| deploy 定向 8 个用例（agent 拒绝、mark-result 延迟、主机上报冲突、租约互斥、导出作用域、deadline 复核） | PASS（66.7s）                                                    |
| `service` / `cmdb` / `cmdb/host` / `cmdb/label` / `cmdb/group` / `bizscope`（真实 MySQL + Redis）       | 全 PASS（118.6 / 28.3 / 59.6 / 14.8 / 11.4 / 27.5s）             |
| `npx vitest run tests/unit/business/operational/deploy-detail-read.test.tsx`                            | **12/12 PASS**                                                   |
| `npm run build`（含 prebuild 全契约检查）                                                               | PASS                                                             |
| `check:business-overlay` / `check-business-module-boundaries`                                           | PASS                                                             |
| `check:encoding --strict` / `check-boundaries --strict`                                                 | 0 findings                                                       |
| `check:ui-quality-gate`                                                                                 | 0 findings                                                       |
| 运行态启动（隔离库 47 版）                                                                              | `/api/v1/auth/login` 200，页面可登录                             |

## 显式 gap

1. **deploy 整包本地超时**：Windows + Docker MySQL 上整包（含全部既有用例）超过 `go test` 默认 10 分钟；本机按 3600s 重跑仍在推进，未取得整包 PASS。整包 `-race` 以托管 `Backend Tests`（Linux、`go test -race ./...`）为权威门禁。
2. **远端进程实际回收**：本包只做"未知即阻止 + 人工确认"，不 kill 远端进程；`sleep 300` 仍可能存活到自然结束。
3. **真实 SSH 运行态**：未在真实远端主机上重放"取消 → 未知态 → 确认解除"；本地覆盖状态机与权限，不覆盖 transport。
4. **独立评审**：Codex 额度耗尽期间未取得独立高风险复核，按合同登记 review gap。
5. **T12 真实 Argo CD provider**：授权边界仍待维护者选择暴露口径，不在本包范围。

## 判定

`T19-REMOTE-CHILD` 的**语义**缺口关闭（未知即阻止、需人工确认、有审计、有回归）；**执行能力**（真正回收远端进程）不在本包，按 gap 2 转后续包。
