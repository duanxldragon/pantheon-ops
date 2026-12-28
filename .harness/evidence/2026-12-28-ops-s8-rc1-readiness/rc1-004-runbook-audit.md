# RC1-004 运维手册核对

- 核对日期：2026-12-28
- 证据：`rc1-003-006-docs-audit.log`（RC1-004 文档 anchors 全部命中）、`rc1-docs-audit.json`

## 排障路径核对

| 要求排障路径                                     | 现有入口                                                                                                                                                                                                                       | 核对结果                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| 基础运行（Redis/数据库/审计队列/认证/性能/健康） | `docs/operations/RUNBOOK.md`（Redis Failure Scenarios、Database Connection Saturation、Operation Log Queue Saturation、Authentication Failures、Performance Degradation、Health Checks）；`docs/operations/DATABASE_TUNING.md` | 存在且 anchors 命中；S6 已验证本地 Redis 诊断单测，真实断连未演练  |
| 常见用户故障                                     | `docs/USER_MANUAL.md` 故障排查/常见问题；`docs/runbooks/TENANT_TROUBLESHOOTING.md`                                                                                                                                             | 存在                                                               |
| 模块状态/启停排障                                | `docs/reviews/roadmap-2026-12/S4-MODULE-GOVERNANCE-ACCEPTANCE.md`、模块治理运行时诊断（MOD-009）                                                                                                                               | 仅验收报告与模块诊断接口覆盖；无独立“模块异常排障 runbook”章节     |
| 任务失败 / 部署失败                              | `docs/reviews/roadmap-2026-12/S4-*`、S3 FLOW-004、Deploy 任务/失败证据；工作台失败部署入口（S7）                                                                                                                               | 有验收与页面入口；无按错误类型/节点日志/重试回滚的集中排障路径清单 |
| 远程连接（SSH/WebShell）                         | S5 SEC-004 报告、live acceptance SSH/SFTP 证据、CMDB 文档                                                                                                                                                                      | 安全边界与实机证据存在；无独立运维排障手册                         |
| 监控无数据 / 集群不可达                          | live acceptance OBS 四类 provider 证据、S5/S6 报告、`docs/operations/RUNBOOK.md` 健康检查                                                                                                                                      | 有验收证据与局部说明；无按数据源/目标/权限/网络逐层定位的 runbook  |
| 迁移/升级/恢复                                   | 见 RC1-006 文档入口                                                                                                                                                                                                            | 存在完整运行手册与演练规程                                         |

## 显式 gap

1. 没有单一、按排障路径组织的 RC1 运维手册：模块状态、任务失败、远程连接、部署失败、监控无数据、集群不可达主要散落在 RUNBOOK、USER_MANUAL、S4/S6 报告与模块文档中。
2. 真实故障注入（Redis 断连、网络/DNS/TLS 证书错误、集群可达性变化）未在 S6/S8 实跑。
3. 多副本/租约一致性（MOD-007）无运维处置指引。

## 结论

基础运维手册存在并通过静态锚点核对；**模块/任务/远程/部署/监控/集群专项排障路径未集中成册**，登记为 RC1-009 风险与 RC1-012 准入条件。

## 2026-12-28 最终状态

集中运维排障手册已落地（docs/operations/RC1_TROUBLESHOOTING_RUNBOOK.md）；RC1-R10 已关闭（PR #317）。