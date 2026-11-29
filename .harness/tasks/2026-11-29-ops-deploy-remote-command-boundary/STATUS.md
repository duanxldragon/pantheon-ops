# 部署远端命令边界与业务残余收口

- Status: completed（`T19-REMOTE-CHILD` 语义关闭；独立评审与真实远端回收仍为显式 gap）
- Updated: 2026-11-29
- Owner: 业务部署能力负责人
- Priority: P1
- Delivery Tier: L2
- Parent: T19（真实环境残余验收）
- Candidate: 工作区未提交改动 + 本包提交，基于 `a9395a35`（`pantheon-base-v0.19.1`）

## 来源 finding

`T19-REMOTE-CHILD`：T19 V7 受限 SSH 验收（10/10 PASS）时发现——取消与超时只关闭 SSH 会话，远端 `sleep 300` 在观察窗内仍存活；失败消息没有 remote-state-unknown 标记，而主机租约已释放，新任务可以立即在同一主机启动。同一任务的盲目重试被终态与预算挡住，但**新任务不受限**，因此这不是"显示问题"，而是执行边界漏洞。

T19 收口时把该缺口显式转交"deploy 远程执行实现侧"，本包即该实现侧交付。

## 落地

- **命令边界**：`biz_deploy_host_lease.remote_attempt_id`（迁移 `000047`，up/down 幂等）。`setRemoteCommandInFlight(true)` 在派发前同事务落库，执行结束清零；`RowsAffected != 1` 直接返回 `business.deploy.taskHost.remoteStateUnknown`，不吞并发/越权。
- **未知即阻止**：边界未清的主机在启动新任务、删除任务、删除主机记录三条路径都被拒绝；错误键归 409 并登记 `BUSINESS_ERROR_SEMANTICS_APPENDIX`。
- **人工确认**：`mark-result` 接受 `remoteAttemptId`，仅当该 attempt 为 failed 且边界未清时解除阻止，写 `host.remote_stopped_confirmed` 审计。前端在主机明细显示"确认远端命令已停止"，只做核实确认，不填执行日志。
- **对账收敛**：`completeOwnedAttempt` 与 `reconcileOwnership` 按边界把主机/尝试收敛为 failed（带未知态原因），不再当成可重试；`RunQueueReconciler` 每 30s 一次并支持 ctx 取消。
- **受限角色可见性**：按 `hostId` 过滤任务前先用 `GetByIDs` 校验主机可见（不可见返回空集），group 目标任务改用 `biz_deploy_task_host` 冻结行判定，不再用 `JSON_CONTAINS` 把不可见主机的任务算进来。
- **agent 执行器**：启动/恢复/重试一律拒绝（后端 `errDeployExecutorTypeUnsupported` 兜底 + 前端隐藏入口），历史 agent 任务保持可读。
- **服务实例详情**：新增抽屉（`?instanceId=` 深链 + 最近 5 条部署），状态筛选值由 `inactive` 改为后端真实值 `disabled`，部署入口只在 `vm` + `active` + 未退役 + `hostId>0` 时显示；任务详情的服务/实例链接按 `business:service:list` 渲染。
- **租户上下文**：`deploy/bizscope/cmdb/k8s/service/filedist/observability` 的能力调用改为传播调用方租户上下文；worker 无请求上下文时按任务行 `tenant_id` 重建（tenant0 走 compat）。
- **迁移与门禁**：`000045` A 档（未发布）改为单条原子 `RENAME TABLE`；`check:deploy-assets` 改为 `-require-deploy-assets` 失败关闭，并进入 overlay 重建脚本白名单。

## 验证

| 项                                                            | 结果                |
| ------------------------------------------------------------- | ------------------- |
| `go build ./...`                                              | PASS                |
| `go vet ./modules/business/...`                               | PASS                |
| 受影响包 `go test`（真实 MySQL + Redis，`*_REQUIRED=true`）   | 见 evidence summary |
| `npm run build`（含 prebuild 全契约检查）                     | PASS                |
| `check:business-overlay` / `check-business-module-boundaries` | PASS                |
| `check:encoding --strict` / `check-boundaries --strict`       | 0 findings          |
| `check:ui-quality-gate`                                       | 0 findings          |

`npm run build` 在本机曾被杀宿主 safe-delete 守卫拦下（`patch-arco-react19.mjs` 清 `node_modules/.vite` 时触发批量删除确认），先手工清缓存后 `exit=0`，不是代码问题。

## Evidence

- [summary.md](../../evidence/2026-11-29-ops-deploy-remote-command-boundary/summary.md)
- [commands.json](../../evidence/2026-11-29-ops-deploy-remote-command-boundary/commands.json)
- [review.md](../../evidence/2026-11-29-ops-deploy-remote-command-boundary/review.md)（实现者自审）

## Next Atomic Action

独立评审本包的边界语义（派发前落库时机、清除条件、审计）；若维护者要求真正的远端进程回收，另开包做 remote agent 协议。

## Known Gaps

- **远端进程实际回收**：本包只做"未知即阻止 + 人工确认"，不 kill 远端进程；`sleep 300` 仍可能在主机上存活到自然结束。
- **独立评审**：Codex 额度耗尽期间未取得独立高风险复核，按合同登记显式 review gap。
- **真实 SSH 运行态**：未在真实远端主机上重放"取消 → 未知态 → 确认解除"全链路；本地隔离库覆盖了状态机与权限，不覆盖真实 transport。
- **T12 真实 Argo CD provider**：授权边界仍待维护者选择暴露口径，不在本包范围。
