# Shell 审查发现与处置

| ID                                                        | 级别 | 发现/证据                                                                                                                        | 归属与状态                                                                      |
| --------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [OPS-UX-ISSUE-004](../../../docs/audits/OPS-UX-ISSUES.md) | P2   | 操作日志中的 `system.audit.failureType.denied` 与 `system.audit.failureType.http_4xx` 显示原始 key；route-sweep 的五模式均可见。 | 共享系统审计/i18n，Base-first；未在 Ops 覆写。待 Base 修复及正式 release 消费。 |

未确认其他 Shell 产品缺陷不等同于证明无缺陷。菜单/角色/任务中心覆盖缺口和复验条件列于[coverage](coverage.md)及[journeys](journeys.md)，不另造未经运行证据支持的问题 ID。

补充：workspace `check-audit-coverage.mjs --root ..` 报告 410 条 write routes、0 findings、49 条建议级 warnings（operation audit metadata）；这是当前工作树的静态扫描，不是基线浏览器结果，也未逐条确认影响。故不升级为已验证产品缺陷，需在独立审查中决定是否抽查。
