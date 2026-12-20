# 2026-12-20-ops-cmdb-31-audit-attribution 计划

## 目标

补齐 Phase 3 审查发现的 P2：WebShell/文件管理 8 条 Base Audit metadata-only 路由中，成功流式下载与 WebSocket 附加没有显式设置 outcome，且所有授权入口未设置 SafeMetadata 租户/操作者归因，导致 `system_log_oper` 摘要行归因不完整。

## 切片

1. 在 `cmdb/remote` 增加安全审计辅助：`SetSafeAuditIdentity`（写 `SafeMetadata{TenantID, ActorID}`）与 `SetSafeAuditOutcome`（写类型化 outcome）。
2. 文件管理 6 个 handler 在 `identity(c)` 成功后调用 `SetSafeAuditIdentity`；Download 在流复制成功后 `OutcomeSuccess`、流写失败 `OutcomeUpstream`；其余沿用 `common.Success` / `common.Fail` 的 outcome。
3. WebShell CreateSession/AttachSession 在身份解析后设置归因；Attach 升级失败与一次性 attach 拒绝记 `OutcomeDenied`，bridge 正常返回记 `OutcomeSuccess`。
4. 在 filemanager/webshell handler 测试中注册 metadata-only 路由并捕获 `auditpolicy.Metadata(c)`，覆盖成功/拒绝场景的租户/操作者/outcome。
5. 文档、证据、独立评审、门禁与索引收口。

## 风险与边界

- 仅调用 Base `auditpolicy` 公开 API；不修改 Base 审计中间件、不新增请求体采集。
- SafeMetadata 只包含数值 ID 与 outcome 枚举，不包含凭据、文件内容或终端内容。
- 浏览器大文件下载内存与专用 Linux 靶机故障注入验收不在本任务内。
