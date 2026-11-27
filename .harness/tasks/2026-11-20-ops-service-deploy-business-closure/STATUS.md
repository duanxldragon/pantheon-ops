# 服务目录与实例部署关联闭环

- Status: in-progress
- Updated: 2026-11-27
- Owner: 服务部署闭环负责人
- Priority: P0
- Activation: core
- Dependencies: T03, T04, T05, T06, T09
- Candidate: `ce8e114f` + 工作树；foundation `pantheon-base-v0.19.0`

## Verified progress

主体由 T20/T21/T22 交付并已复核：

- 实例 → 部署入口、一次性 route intent、复用创建弹窗、服务/实例关联与任务名默认值。
- 任务按 service/instance 过滤并下推 SQL/导出；`serviceName` 快照；详情回链。
- 实例 tab 服务端分页（125 条 / 第 6 页）、环境/目标类型/状态筛选、只读角色隐藏变更控件。
- 主机详情承载实例/最近部署；业务域目录统计；固定模板资产与执行器能力一致性。
- 本轮回归：`go build ./...`、service 包 29.264s、deploy 服务关联/回滚定向 301.568s、前端 `tsc -b`/ESLint/`npm run build` 全部通过。

## Next Atomic Action

在 T19 环境中完成实例 → 部署 → 终态/日志/审计的真实链路，并确认手工结果上报在 durable attempt 下的合法路径；或由 T09 合同明确服务关联任务的手工上报语义后回到本包复验。

## Evidence

- .harness/evidence/2026-11-20-ops-service-deploy-business-closure/commands.json
- .harness/evidence/2026-11-20-ops-service-deploy-business-closure/summary.md
- .harness/evidence/2026-11-25-ops-service-instance-deploy-entry/{summary,commands,review}.md/json
- .harness/evidence/2026-11-25-ops-cmdb-asset-relation-views/
- .harness/evidence/2026-11-25-ops-install-assets-executor-consistency/

## Known Gaps

- 服务关联任务存在 durable attempt 时，无 worker claim 的 `mark-result` 返回 `business.deploy.taskHost.staleReport`，浏览器链路止于 preview，未到终态。
- 真实 SSH/K8s、最小角色 provider、失败/越权/取消真实副作用由 T19 承接。
- 无独立审查；reviewFile 保持 none。
