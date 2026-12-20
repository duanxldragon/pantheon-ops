# 独立只读评审记录：2026-12-20-ops-cmdb-31-audit-attribution

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6d50a94dffeoz7XRy5WtXTVCP`）
- **评审方式**：只读检查代码、测试、文档与证据；未修改/创建/删除文件，未提交/推送，未写数据库。
- **结论**：`approved with documented P2 follow-up`

## 评审范围与核验

- **文件管理 6 个入口**：`List`/`Download`/`Upload`/`Mkdir`/`Rename`/`Delete` 在 `identity(c)` 成功后调用 `SetSafeAuditIdentity` 写入 `SafeMetadata{TenantID, ActorID}`；`Download` 在流复制完成记 `OutcomeSuccess`、复制错误记 `OutcomeUpstream`（包括已写 HTTP 200 后的流出错）；其余入口成功/失败分别由 `common.Success`/`common.Fail` 设置 outcome，`SetOutcome` 独立存储不覆盖 SafeMetadata 归因。
- **WebShell**：`CreateSession`/`AttachSession` 在 `requestIdentity` 后写归因；Create 成功/失败沿用 common helpers；Attach 升级失败与 `MarkAttached` 失败显式 `OutcomeDenied`，`bridge` 返回后显式 `OutcomeSuccess`；Origin/attach 拒绝走 `common.Fail`（denied）。
- **无内容泄漏**：`SafeMetadata` 仅数值 ID/outcome；下载测试断言文件内容 sentinel 不出现在持久化 `system_log_oper`；既有 metadata-only 上传测试继续验证中间件不读取 body。
- **测试**：独立复跑 filemanager/webshell 新 metadata handler 测试通过；检查真实 MySQL + `OperationLogMiddleware` 的 `TestDownloadHandlerPersistsMetadataAttributionAndSuccessOutcome` 验证路由模板、成功状态、`actorId=7`、`tenantId=3`、`outcome=1` 与 sentinel 缺失；记录完整 race 运行通过。
- **边界**：未修改 Base 审计框架/策略；延期事项（浏览器大文件下载、专用靶机故障注入）明确记录未宣称完成。

## 发现与处置

| 编号         | 级别 | 发现                                                                                                                                                       | 处置                                                                                                                                | 状态                 |
| ------------ | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| CMDB31-P2-01 | P2   | 畸形 `:id` / `:sessionId` 在 `identity(c)`/`requestIdentity` 前即返回；已认证请求该路径记录 `OutcomeDenied` 但 `TenantID/ActorID=0`                        | 不影响成功路径归因与安全边界；在 summary/commands knownGaps 明确记录为后续统一处理项（可在参数校验前按请求上下文先写 SafeMetadata） | documented-follow-up |
| CMDB31-P2-02 | P2   | WebShell metadata 测试直接覆盖 Create/Attach 成功与 Origin 拒绝；重复附加拒绝与升级失败的 `OutcomeDenied` 生产代码已设置但未在 metadata 捕获测试中逐一断言 | 记录为后续测试增强项；现有重复附加 HTTP 拒绝测试覆盖行为                                                                            | noted-test-gap       |
| CMDB31-P2-04 | P2   | 浏览器大文件下载内存优化与专用 Linux 靶机破坏性/故障注入验收未实施                                                                                         | 任务 Out、summary、commands knownGaps 明确登记                                                                                      | documented-deferred  |

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-31-audit-attribution",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6d50a94dffeoz7XRy5WtXTVCP)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-20",
  "findings": [
    {
      "id": "CMDB31-P2-01",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "audit-attribution",
      "summary": "Malformed :id/:sessionId inputs return before SetSafeAuditIdentity; authenticated requests on this defensive validation edge record OutcomeDenied with TenantID=0/ActorID=0. Documented as follow-up; no impact on success paths or security boundary.",
      "files": [
        "backend/modules/business/cmdb/filemanager/handler.go",
        "backend/modules/business/cmdb/webshell/handler.go",
        ".harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/summary.md"
      ]
    },
    {
      "id": "CMDB31-P2-02",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "audit-attribution-tests",
      "summary": "WebShell metadata capture test asserts Create/Attach success and Origin rejection; duplicate-attach rejection and upgrade failure set OutcomeDenied in production but lack dedicated metadata assertions. Recorded as test enhancement follow-up.",
      "files": [
        "backend/modules/business/cmdb/webshell/handler.go",
        "backend/modules/business/cmdb/webshell/handler_test.go"
      ]
    },
    {
      "id": "CMDB31-P2-04",
      "severity": "P2",
      "status": "documented-deferred",
      "area": "scope-and-evidence",
      "summary": "Browser large-file download XHR blob memory optimization and dedicated isolated Linux destructive/fault-injection acceptance remain out of scope and are explicitly documented as deferred gaps.",
      "files": [
        "docs/harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution.task.md",
        ".harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/summary.md",
        ".harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/commands.json"
      ]
    }
  ],
  "verified": {
    "fileManagerIdentityAndOutcome": {
      "status": "closed",
      "notes": "All 6 handlers set tenant/actor SafeMetadata; Download success/upstream outcome; other handlers common Success/Fail outcomes preserve identity."
    },
    "webshellIdentityAndOutcome": {
      "status": "closed",
      "notes": "CreateSession and AttachSession set identity; Attach success after bridge and denied on upgrade/duplicate; Origin reject denied."
    },
    "persistedBaseAuditDownload": {
      "status": "closed",
      "notes": "Real MySQL + OperationLogMiddleware test asserts actorId=7, tenantId=3, outcome=1, success status, route template, and no download content in system_log_oper."
    },
    "noContentLeakAndBoundary": {
      "status": "closed",
      "notes": "SafeMetadata numeric only; sentinel absent; no Base changes."
    }
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-31-audit-attribution/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-31-audit-attribution/EXECUTION_QUEUE.md"
    ]
  }
}
```
