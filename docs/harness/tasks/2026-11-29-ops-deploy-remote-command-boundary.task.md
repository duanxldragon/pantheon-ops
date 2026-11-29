---
title: 部署远端命令边界与业务残余收口
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-29
linked_contracts:
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-29-ops-deploy-remote-command-boundary

部署远端命令边界与业务残余收口

## Goal

关闭 T19 遗留的 `T19-REMOTE-CHILD` 语义缺口：远端命令一旦越过派发边界，超时/取消/进程重启都不能让同一主机被当成"干净可重试"，必须由持有结果标记权限的操作者确认远端已停止；同时把 T20 交付的服务实例详情入口、受限角色主机级任务可见性与租户上下文在能力边界的传播补齐到可运行状态。

## Primary Layer

business/*

## Dependency Layers

- business/*

## Harness Profile

- Template: custom
- Overlay: pantheon-ops
- Quality Profile: permission-policy
- Delivery Tier: L2
- Priority: P1
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Workspace Context

- Target Repository: pantheon-ops
- Repository Role: business-consumer
- Upstream Dependencies: pantheon-base
- Downstream Consumers: none
- Sync Expectation: deferred
- Release Requirement: none
- Downstream Sync Note: 只消费正式 foundation release（`pantheon-base-v0.19.1`）；共享平台/系统域缺口回 `pantheon-base`，不在 Ops override。

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/TASK_PACKET_OPS_TEMPLATE.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `docs/contracts/TENANT_CONTRACT_V1.md`
- `business-overlay.json`
- `foundation-release.lock.json`

## Source Findings

- `T19-REMOTE-CHILD`（T19 V7 受限 SSH，10/10 PASS 时发现）：取消/超时只关 SSH 会话，远端 `sleep 300` 在观察窗内仍存活；失败消息没有 remote-state-unknown 标记而主机租约已释放，新任务可立即在同一主机启动。
- T19 收口记录把该缺口显式转交"deploy 远程执行实现侧"，本包即该实现侧交付。
- T20/T21 交付后复核发现：服务实例列表有"部署"按钮但对已退役/非 active 实例仍可点；实例没有详情入口，任务详情里的服务/实例链路在无 `business:service:list` 时仍渲染成链接；实例状态筛选值 `inactive` 与后端 `disabled` 不一致。
- 租户运行时（T14 phase 2）在 `deploy → cmdb/bizscope/k8s/service` 的能力调用上使用 `context.Background()`，worker 侧无请求上下文时租户信息丢失，隔离只靠调用方自觉。
- 证据：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/summary.md`、`.harness/evidence/2026-11-25-ops-residual-live-acceptance/` 下 V7 与 WS 释放记录。

## Scope

### In

- 新增 `remote_attempt_id` 命令边界：派发前在同一事务内落库，结束后清零；边界未清时该主机视为远端未知态
- 远端未知态阻止同一主机上的新任务启动、任务删除与主机记录删除；错误键 `business.deploy.taskHost.remoteStateUnknown` 归入 409 分类并登记 canonical 清单
- 操作者确认路径：`mark-result` 接受 `remoteAttemptId` 绑定，仅在该 attempt 处于 failed 且边界未清时解除阻止并写审计事件 `host.remote_stopped_confirmed`
- 任务详情/主机明细暴露 `remoteAttemptId`，前端提供"确认远端命令已停止"入口（不填日志、只做核实确认）
- 队列对账改为 30s 周期运行（`RunQueueReconciler`），并在对账时按 attempt 边界把主机/尝试收敛为 failed 而不是无条件视为可重试
- 受限角色主机级任务可见性：按 hostId 过滤时先用 `GetByIDs` 校验该主机可见，group 目标任务用 `biz_deploy_task_host` 冻结行判定而非 `JSON_CONTAINS`
- executorType=`agent` 在启动/恢复/重试路径拒绝（前端隐藏入口，后端 `errDeployExecutorTypeUnsupported` 兜底），历史 agent 任务保持可读
- 服务实例详情抽屉（`instanceId` 深链 + 最近部署列表），实例状态筛选值改 `disabled`，部署按钮仅对 active/vm/未退役实例显示，任务详情的服务/实例链接按 `business:service:list` 授权渲染
- 租户上下文在 `deploy/bizscope/cmdb/k8s/service/filedist/observability` 能力调用处传播（`tenantcontext.With/From`），worker 无请求上下文时按任务租户重建
- 迁移 `000047_deploy_remote_command_guard`（up/down，幂等）；`000045` 未发布的 A 档前缀迁移改为单条原子 `RENAME TABLE`；`check:deploy-assets` 改为缺资产即失败并进入 overlay 脚本白名单

### Out

- 远端进程实际 kill / remote agent 协议；本包只保证"未知即阻止"和人工确认语义
- 真实 Argo CD provider 的授权边界（T12 gap，仍待维护者选择暴露口径）
- Velero、多租户端到端、受限 SSH 其余环境项
- `platform/system/*`、共享 UI 规范与 base 生成器；如需契约变更回 `pantheon-base`
- Ingress 的 `update` 不隐含 `list` 与 `k8s.ingress.not_found` 404 映射（刻意保留）

## Assumptions and Open Questions

- Confirmed Facts: `biz_deploy_host_lease` 已有 `host_id/task_id/owner` 唯一性约束，新增列即可承载边界；`mark-result` 已有主机级权限与执行版本校验，可复用为确认入口。
- Working Assumptions: 远端未知态属"人工核实"而非自动恢复；自动对账不得伪造成功。
- Open Questions: 是否需要独立"远端回收"命令（真正 kill 远端进程）由后续包决定，本包不做。
- Evidence State: 本地隔离库 + 真实 MySQL 回归已执行，结果见 evidence summary。

## Structural Scope

- Affected Subgraph: 任务派发 -> 租约边界(remote_attempt_id) -> 远端执行 -> 结果收敛 -> 任务/主机明细 -> 前端确认入口
- Boundary Crossings: business/deploy -> cmdb 能力(租户上下文) -> bizscope 归属校验；前端权限键 -> 服务/部署路由
- Risk Nodes: `T19-REMOTE-CHILD`、越权确认他人主机、无请求上下文的 worker 租户回退
- Graph Focus: sensitive-input-flow, call-depth

## Expected Files

### Create

- `docs/harness/tasks/2026-11-29-ops-deploy-remote-command-boundary.task.md`
- `.harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/manifest.json`
- `.harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/HANDOFF.md`
- `.harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/STATUS.md`
- `backend/modules/business/deploy/remote_state.go`
- `backend/modules/business/deploy/remote_state_test.go`
- `backend/modules/business/deploy/migrations/000047_deploy_remote_command_guard.up.sql`
- `backend/modules/business/deploy/migrations/000047_deploy_remote_command_guard.down.sql`
- `backend/pkg/database/migrations/000047_deploy_remote_command_guard.up.sql`
- `backend/pkg/database/migrations/000047_deploy_remote_command_guard.down.sql`
- `frontend/src/modules/business/service/ServiceInstanceDetails.tsx`
- `.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/commands.json`
- `.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/summary.md`
- `.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/review.md`
- `.harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/pr-body.md`

### Modify

- `backend/modules/business/deploy/{deploy,deploy_service,deploy_handler,deploy_dto,deploy_model,attempt_ownership,task_command,task_preview,target_selection,credential_scope_options}.go`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/{bizscope,cmdb,k8s,service,filedist,observability}/**`（租户上下文传播）
- `backend/modules/business/deploy/migrations/000045_ops_business_table_prefix_a.up.sql`（未发布，改原子重命名）
- `business-overlay.json`、`package.json`、`scripts/business-overlay/rebuild-from-base.mjs`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `frontend/src/modules/business/{deploy,service}/**`、`frontend/src/components/feedback/RouteContentFallback.tsx`、`frontend/src/index.css`
- `frontend/tests/{smoke,unit}/**`（deploy/service/cmdb smoke 与 deploy 详情单测）

### Do Not Touch

- `backend/modules/system/**`
- `backend/internal/**`
- `frontend/src/core/**`
- `frontend/src/api/request.ts`
- `foundation-release.lock.json`
- 已归档历史 evidence 与原字节

## Implementation Notes

- Minimal Complexity Rung: 复用既有租约表与 `mark-result` 权限，不新增独立"远端回收"接口与权限键；只加一列边界与一个确认语义。
- 边界必须在派发前落库（`setRemoteCommandInFlight(true)`），执行结束后清零；`RowsAffected != 1` 即视为并发/越权并返回未知态，不吞错。
- worker 侧没有请求上下文时用任务行的 `tenant_id` 重建租户上下文，`tenant0` 走 compat；不依赖调用方传参。
- 受限角色按 hostId 查任务时先校验主机可见，再查冻结行；避免 `JSON_CONTAINS` 把不可见主机的任务算进来。
- 前端只在 `business:service:list` 授权时把服务/实例渲染成链接；`agent` 执行器一律不显示启动/恢复/重试。
- `check:deploy-assets` 由"缺资产静默通过"改为 `-require-deploy-assets` 失败关闭，并在 overlay 重建中保留该脚本条目。

## Acceptance Criteria

- [x] 远端命令越过派发边界后，超时/取消/进程重启都不会让该主机被新任务复用；错误键 `business.deploy.taskHost.remoteStateUnknown` 以 409 返回并进入 canonical 错误清单
- [x] `mark-result` 带 `remoteAttemptId` 时：仅该 attempt 为 failed 且边界未清可清除阻止，写 `host.remote_stopped_confirmed` 审计；不匹配 attempt 返回所有权错误
- [x] 对账按边界把主机/尝试收敛为 failed（不再当成可重试）；30s 周期对账在进程内持续运行
- [x] 受限角色按 hostId 过滤任务时，不可见主机返回空集而不是命中他人任务；group 目标任务通过冻结行匹配
- [x] `agent` 执行器在启动/恢复/重试上被拒绝，历史 agent 任务仍可读且前端不显示动作
- [x] 服务实例详情可深链打开并列出最近部署；状态筛选 `disabled` 生效；非 active/已退役/k8s 实例不显示部署入口
- [x] 能力调用使用调用方租户上下文；worker 无上下文时按任务租户重建
- [x] `go build ./...`、`go vet`、受影响包 `go test`、前端 `npm run build` 全部通过；`check:business-overlay`、`check:boundaries`、`check:encoding`、`check:ui-quality-gate` 通过
- [x] 迁移 `000047` 在已建库上幂等；`000045` 单条原子重命名在真实 MySQL 上重放通过

## Verification Plan

- `go build ./...`，工作目录 `backend`
- `go vet ./modules/business/...`，工作目录 `backend`
- `go test -count=1 ./modules/business/deploy/... ./modules/business/service/... ./modules/business/cmdb/... ./modules/business/bizscope/...`（含真实 MySQL/Redis，`PANTHEON_TEST_DSN_REQUIRED=true`），工作目录 `backend`
- `npm run build`（含 prebuild 全部契约检查），工作目录 `frontend`
- `node scripts/business-overlay/check-business-overlay.mjs`、`node scripts/check-business-module-boundaries.mjs`、`node scripts/check-encoding.mjs --strict`、`node scripts/harness/check-boundaries.mjs --strict --repo pantheon-ops --baseline config/boundary-baseline.json`、`npm run check:ui-quality-gate`，工作目录仓库根
- 运行态：本地隔离库 `ops_manual_20261129`（88 表、迁移版本 47）+ 后端 8080 + 前端 5173，人工验收

## Execution Roles

- Implementer Posture: 业务部署能力负责人；只补边界与确认语义，不扩大到远端进程管理。
- Reviewer Posture: 对照 `T19-REMOTE-CHILD` 检查边界落库时机、清除条件、权限与审计；对租户上下文传播检查是否有 `context.Background()` 漏传。

## Stop Points

- 需要真正 kill 远端进程或引入 remote agent 协议时停止，交独立包。
- 需要修改 base 共享契约（CSRF/翻译器/租户助手）时停止，回 `pantheon-base`。

## State Plan

- Checkpoint Expectation: 实现后跑定向测试与构建；运行态与人工验收单独记录候选身份。

## Linkage

- Task ID: 2026-11-29-ops-deploy-remote-command-boundary
- Task Manifest: .harness/tasks/2026-11-29-ops-deploy-remote-command-boundary/manifest.json
- Evidence Directory: .harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/
- Review File: .harness/evidence/2026-11-29-ops-deploy-remote-command-boundary/review.md
- OpenSpec Change: none
- Change Ref: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-20-ops-review-remediation/plan.md

## Evidence Required

- commands.json 含真实执行状态/cwd/工具版本
- summary.md 记录验收结果、运行态与视觉 gap、来源判定
- review.md 为 findings-first 审查并含机器可读 JSON 块

## Human Gates

- 需求/范围偏好、门禁策略与豁免、最终视觉/功能验收按维护者三触点契约处理
- 生产变更与外部凭据操作需已有授权

## Rollback Plan

`000047` 有配套 down（删列）且列默认 0，旧代码读不到该列也不受影响；应用回滚按提交回退，边界为 0 时行为等同旧版本。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
