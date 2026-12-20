# 2026-12-20-ops-cmdb-31-audit-attribution 收口总结

## 范围

按 Phase 3 审查建议补齐 P2：Base Audit metadata-only 路由的成功文件下载与 WebSocket 附加未显式设置 outcome，且授权入口未写入租户/操作者归因，导致 `system_log_oper` 摘要行归因不完整。本次仅修改 Ops CMDB handler/审计辅助与文档/证据，不修改 `pantheon-base` 审计框架，不记录文件/终端内容或凭据。

## 修复内容

- **安全审计辅助**：新增 `cmdb/remote/audit.go`：
  - `SetSafeAuditIdentity(c, tenantID, actorID)`：对已注册 metadata-only 路由写入 `SafeMetadata{TenantID, ActorID}`。
  - `SetSafeAuditOutcome(c, outcome)`：写入 Base `auditpolicy` 类型化 outcome（成功/拒绝/上游失败）。
- **文件管理**：List/Download/Upload/Mkdir/Rename/Delete 在 `identity(c)` 成功后写入租户/操作者归因；流式 Download 成功路径显式 `OutcomeSuccess`，流写出错 `OutcomeUpstream`；其余成功/失败沿用 `common.Success`/`common.Fail` 的 outcome（同时保留归因）。
- **WebShell**：CreateSession/AttachSession 在身份解析后写入归因；CreateSession 成功沿用 `common.Success` 成功；AttachSession 在升级失败或一次性附加标记失败时记 `OutcomeDenied`，bridge 正常返回后显式 `OutcomeSuccess`。
- **文档**：中英文 `BUSINESS_CMDB_MODULE_DESIGN` 16.5 补充 SafeMetadata/Outcome 归因策略。

## 验证摘要

- `backend/modules/business/cmdb/filemanager` 新增 `TestFileManagerHandlersRecordMetadataAuditIdentityAndOutcome`：在 metadata-only 路由注册下捕获 `auditpolicy.Metadata(c)`，覆盖 list/download/upload/mkdir/rename/delete 成功（`TenantID=3, ActorID=7, OutcomeSuccess`）与 host not found 拒绝（`OutcomeDenied`）。
- `backend/modules/business/cmdb/webshell` 新增 `TestWebshellHandlersRecordMetadataAuditIdentityAndOutcome`：覆盖 CreateSession 成功/失败、AttachSession 成功（bridge 返回后 `OutcomeSuccess`）与 Origin 拒绝（`OutcomeDenied`）的租户/操作者/outcome。
- `backend/modules/business/cmdb` 新增 `TestDownloadHandlerPersistsMetadataAttributionAndSuccessOutcome`：真实 MySQL + `middleware.OperationLogMiddleware` + 真实 `filemanager.Handler.Download`，断言 `system_log_oper` 行的 `oper_param` 含 `actorId=7`、`tenantId=3`、`outcome=1`、`status` success、路由模板正确且不含下载内容 sentinel；既有 `TestRemoteAuditRoutesAreMetadataOnly` 继续验证上传体 0 次被中间件读取且不落盘。
- `go test -race -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/... ./internal/middleware` PASS；真实 Linux 非破坏性验收重跑 31/31 PASS；`verify:slice`、lint、overlay/边界/继承/编码/Harness 门禁最终结果见 `commands.json`。

## 边界与已知缺口

- Base Audit 仅保存数值 ID 与 outcome 枚举等安全元数据；不上传/不落盘请求体、文件内容、终端内容、凭据或目标地址。
- 认证/RBAC 中间件在进入业务 handler 前即拒绝的请求没有业务 handler 归因（由 Base 平台审计策略决定，不在本业务任务范围）。
- 独立评审 P2 观察：畸形 `:id` / `:sessionId` 参数在 `identity(c)` 解析前即返回 `common.param_invalid`，已认证请求该路径 `outcome=denied` 但 `TenantID/ActorID` 仍为 0；属防御性参数校验边缘路径，不影响成功路径归因与安全边界，记录为后续统一处理项（可在参数校验前按请求租户/用户上下文先写入 SafeMetadata）。
- 独立评审 P2 观察：WebShell 重复附加拒绝与 WebSocket 升级失败路径生产代码已记录 `OutcomeDenied`，归因 metadata 测试目前直接断言 Create/Attach 成功与 Origin 拒绝，重复附加/升级失败 metadata 断言留作后续测试增强。
- 按审查建议延期的独立事项：浏览器大文件下载 XHR blob 内存优化；专用隔离 Linux 靶机破坏性/故障注入验收。
