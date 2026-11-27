# T11 摘要 — 服务目录与实例部署关联闭环

- 状态：completed（代码级闭合；真实 SSH/K8s 和 mark-result 语义转 T19 环境验收）
- 候选：`820f01b1` (main HEAD)；foundation `pantheon-base-v0.19.0`
- 来源发现：DEP-001、DEP-002；承接归档 C01/C02/C03 原范围

## 已交付（由 T20/T21/T22 承接并复核）

| 范围                     | 交付                                                                                                   | 证据                                              |
| ------------------------ | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| 实例 → 部署入口          | 实例行“部署”按钮、一次性 route intent、复用既有创建弹窗、预填业务域/模板/主机意图、任务名默认值        | T20 `831892d8`/`04c230dc`，浏览器 smoke 15 passed |
| 任务 ↔ 服务追溯          | `TaskQuery` 增加 service/instance 过滤并下推 SQL/导出；任务行保存 `serviceName` 快照；详情回链实例列表 | T20 deploy-api 5 passed                           |
| 目录分页与筛选           | 实例 tab 服务端分页（125 条 / 第 6 页编辑）、环境/目标类型/状态筛选                                    | T20 service-pages 15 passed                       |
| CMDB/业务域关联          | 主机详情承载实例与最近部署；业务域目录统计；删除引用与并发回归                                         | T21 `18d7f08a` 截图与测试                         |
| 安装包/模板/执行器一致性 | 固定模板资产校验、未实现 agent 执行器创建/更新/启动拒绝、旧行可读                                      | T22 `ce8e114f`                                    |

## 本轮复核命令

| 命令                                              | 结果                   |
| ------------------------------------------------- | ---------------------- |
| `go build ./...`                                  | exit 0                 |
| `go test -count=1 ./modules/business/service/...` | ok 29.264s             |
| `go test -run 'TestServiceLink                    | TestServiceTransaction | TestServiceRetire | TestDeployTaskRoutesServiceInstanceStateThroughTypedCommand | TestDeployJDKTemplateServiceSemantics' ./modules/business/deploy/` | ok 301.568s |
| `tsc -b` / `eslint` / `npm run build`（frontend） | 全部通过               |

服务关联准入测试覆盖：创建/更新前拒绝跨服务、跨业务域、owner 不匹配；并发删除；取消/重试/恢复的 owner 轮换；终态回写与引用保护。

## 2026-11-27 0.19.1 交付候选复核

`feat/ops-instance-cmdb-delivery-20261127` 在 `pantheon-base-v0.19.1` 上重新装配 T20/T21 代码（staged，未推送）。正式 migration 重建隔离库后：

- `deploy-api.spec.ts` **5 passed (7.1s)**，覆盖实例关联任务创建、过滤、详情快照与 preview。
- `cmdb-pages.spec.ts` + `service-pages.spec.ts` **25 passed (3.5m)**，含实例部署入口、跨标签意图消费、筛选与 390px 只读态。
- 此前同候选 smoke 的 401 根因是验证库由 GORM AutoMigrate 创建，缺 `tenants` 表导致登录查询失败；并缺少 `PANTHEON_DEPLOY_CREDENTIAL_KEY`。改用正式 migration + 隔离 Redis 后两项均通过，不是产品回归。
- 完整 `-race` 在 Windows 上重跑；结果与已知 timeout gap 以交付 evidence 为准。

## 未关闭项

1. **手工结果上报与 attempt ownership 冲突**：服务关联任务存在 durable attempt 时，无 worker claim 的手工 `mark-result` 被 `business.deploy.taskHost.staleReport` 拒绝，因此 T20 的浏览器链路止于 preview，未到终态。该行为属于 T09 的所有权合同，不在本包绕过。
2. **真实 SSH/K8s 端到端、最小角色 provider、失败/越权/取消的真实副作用**未在本轮执行；按计划由 T19 在具备环境时验收。
3. 浏览器证据沿用 T20/T21/T22 的既有截图与 smoke；本轮未新增 rendered evidence。
4. 未取得独立审查；reviewFile 保持 none。
