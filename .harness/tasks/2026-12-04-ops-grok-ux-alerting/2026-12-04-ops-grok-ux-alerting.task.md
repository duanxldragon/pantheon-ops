# Task Packet: 2026-12-04-ops-grok-ux-alerting

告警事件默认视图与处置

## Goal

值班人员默认看到待处理告警，并能在单个事件内查看证据、处理记录和责任信息。

## Primary Layer

business/*

## Dependency Layers

`business/observability`。平台层与系统域的共享行为按正式 Base release 消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_OBSERVABILITY_MODULE_DESIGN.md`

## Scope

### In

- 默认打开事件并筛选待处理，保留规则、通知渠道入口；事件表补充触发 value、标签（服务/实例/Pod）与搜索筛选，事件详情显示触发、恢复和处置时间线，提供受权的认领、静默、处置状态及一键跳转监控/日志排障深链。
- 补齐告警评估器生产底线（遍历全部返回时间序列防多 Pod 漏报、支持比较符/阈值评估、未达 `ForDuration` 恢复不再误发 `resolved`、补全 `eventID` 与通知日志查询）；加密并脱敏通用 webhook 渠道的 `url`/`headers`；先定事件/静默合同补齐最小持久化、权限、并发、审计和 i18n，向运维首页提供同一待处理统计口径。

### Out

- 替换告警规则计算与通知服务、未经确认的 provider 级跨事件静默或生产写入。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-alerting/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-alerting/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-alerting/review.md`

### Modify

- `frontend/src/modules/business/observability/AlertCenter.tsx`
- `backend/modules/business/observability/observability_handler.go`
- `backend/modules/business/observability/audit_policy.go`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-09。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `frontend/src/modules/business/observability/AlertCenter.tsx`
- `backend/modules/business/observability/observability_handler.go`
- `backend/modules/business/observability/audit_policy.go`
- `.harness/evidence/2026-11-30-ops-ux-11-observability-editing/summary.md`
- `.harness/evidence/2026-11-30-ops-observability-provider-acceptance/summary.md`

## Verification Plan

- 后端运行 `go test ./modules/business/observability/...`；前端运行 `npm run test:smoke:business:observability`；仓库根运行 `npm run check:harness-permission-contract`；用隔离告警样本验证触发、恢复和处置全程。

### Acceptance Criteria

- 默认事件列表与首页相同用户、租户、可见范围和时间窗口下的待处理计数一致，刷新或规则恢复后语义保持一致。
- 一次告警能追踪触发、认领、处置、恢复和静默到期中适用的事件；并发认领可见冲突，详情可更新；只读或受限用户没有写入口，服务端仍按策略拒绝。
- 规则与通知原功能通过回归；对静默是否影响通知链路按已验证合同标注，provider 不支持时呈现能力缺口。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-alerting
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-alerting/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-alerting/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-alerting/review.md

## Evidence Required

- 在任务证据目录保存候选 SHA、命令与退出码、受权角色与状态检查、截图和适用 provider 回执。
- 检查 1440×900、390px、受影响暗色状态和键盘焦点；独立评审按 L2 留回执或显式缺口。

## Human Gates

- 随父计划完成维护者最终视觉与功能验收；质量门禁异常按仓库契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
