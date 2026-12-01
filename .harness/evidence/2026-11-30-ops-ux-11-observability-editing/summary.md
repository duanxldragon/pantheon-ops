# UX-11 可观测规则、通知与监控目标 — Summary

## Candidate

- `pantheon-ops`, baseline `26b5f098` + uncommitted working tree; foundation `pantheon-base-v0.19.1` (`7f5cc804`).
- Backend verified with real MySQL; UI verified by type-check/lint. Browser walkthrough is deferred to the unified acceptance round.

## Behaviour

- **规则编辑**：规则可读回并编辑名称、数据源、PromQL、级别、评估间隔、持续时长与通知渠道；名称为空/纯空白或表达式为空返回 400，不再落库。
- **常用告警模板**：目标掉线、5xx 错误率、CPU、内存、磁盘五个模板填充 PromQL/时长/级别，表达式仍可继续编辑，高级规则不受限。
- **通知渠道编辑**：支持 Webhook、Slack、DingTalk、Feishu、Email 的创建与编辑；已保存密钥留空即保留，不回显。
- **测试发送**：`POST /notification-channels/:id/test` 走真实投递路径并写通知日志，仅返回成功或投递错误，不泄露凭据。
- **CMDB 目标映射**：监控目标可关联 CMDB 主机，服务端派生名称、采集地址（`http://<ip>:9100`）、类型与业务域；业务域不一致返回 400，越权主机返回 403 且零落库。

## Changes

- `backend/.../observability/observability.go`: `HostID`/`HostName`/`HostIP`, host binding in `CreateTarget`, batch host identity on list.
- `notification_service.go` + `observability_handler.go` + `audit_policy.go`: `SendTest`, `POST /notification-channels/:id/test` under `notification:update`.
- `alert_rule_service.go`: trim + blank rejection (`errAlertRuleInvalid`), handler maps it to 400.
- `frontend/.../observability/AlertCenter.tsx`: edit dialogs for rules/channels, five presets, email fields, test-send, enabled switch.
- `MonitoringCenter.tsx`: CMDB host picker that prefills name/endpoint/scope; linked-host column.
- `api.ts`: `updateAlertRule`, `updateNotificationChannel`, `testNotificationChannel`, host fields, shared payload types.
- Locale keys in zh-CN/en-US runtime resources and v12 bundles.

## Verification

| Check                                                                              | Result                                                                             |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `go build ./...`                                                                   | pass                                                                               |
| `go test -run TestCreateTarget ./modules/business/observability/` (MySQL)          | pass                                                                               |
| `go test -run TestAlertRuleRejectsBlank ./modules/business/observability/` (MySQL) | pass                                                                               |
| `go test ./modules/business/observability/ ./modules/business/cmdb/...`            | cmdb pass; observability Redis-dependent tests fail (Redis 127.0.0.1:26316 absent) |
| `tsc -b`                                                                           | pass                                                                               |
| eslint (AlertCenter, MonitoringCenter, api)                                        | 0 findings                                                                         |

## Gaps

- Browser walkthrough deferred to unified acceptance.
- Redis prerequisite missing for the query-permit suite.
- No outbound provider delivery for test-send; no independent L2 review.
