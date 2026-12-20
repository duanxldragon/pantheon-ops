# 独立只读评审记录：2026-12-20-ops-cmdb-phase3-batch1-acceptance

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6e285ca6ffezP8DPo46RISrvg`）
- **评审方式**：两轮独立只读检查源码、测试、文档与证据；未修改/创建/删除文件，未提交/推送，未写数据库。
- **第一轮结论**：`changes requested`（P1 F-01/F-02/F-03/F-04；P2 F-05..F-12）
- **第二轮结论**：`approved with documented P2 follow-up`（全部 P1 代码缺陷关闭；F-04/F-09 为收口待办，已在收口时关闭/记录；新增非阻塞 P2 F-13）

## 第一轮 P1 发现与第二轮核验

| 编号 | 级别 | 第一轮发现                                                                                                                             | 修复与第二轮核验                                                                                                                                                                                                                                 | 状态                 |
| ---- | ---- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| F-01 | P1   | CMDB 原始上传路由未被 Base Audit metadata-only 策略覆盖，JSON Content-Type 文件内容可被 legacy 中间件写入 `system_log_oper.oper_param` | `RegisterRemoteAuditRoutes` 注册 8 条路由（`InitCmdbRemoteAccess` 在 seal 前调用）；新增真实 MySQL+中间件测试验证 JSON 上传体读取 0 次、审计行不含 sentinel、成功元数据正确。第二轮确认关闭。                                                    | closed               |
| F-02 | P1   | SFTP 初始化/阻塞写不受超时/取消约束，上传路径 `cancelClosesConnection=false` 可导致连接/并发槽挂起与临时文件残留                       | `dialSSHConn` 透传 operation deadline 至 TCP；`openSFTPFileSystem` 初始化/RealPath 受取消/超时中断且关闭全部资源；上传取消关闭在途连接，随后用独立有界连接清理临时文件；停滞 SFTP 服务端测试验证 timeout/cancel 有界返回。第二轮确认关闭。       | closed               |
| F-03 | P1   | 事件记录使用请求 context，客户端断开/超时后取消/失败事件丢失                                                                           | `recordEvent`、`Recorder.Record`、`filemanager.recordAuthFailure` 改为 `context.WithoutCancel` + 5s 超时并保留租户上下文；新增取消上下文事件与真实 MySQL 持久化测试。第二轮确认关闭。                                                            | closed               |
| F-04 | P1   | 验收任务缺少必需 `commands.json`，summary 过早声称门禁/索引通过；review、manifest、STATUS、TASK_INDEX 未收口                           | 收口时补齐 `commands.json`、summary 修正、5 份 `review.md`、manifest 状态、`STATUS.md` 与重新渲染 `TASK_INDEX.md`；定向 strict `check-task-packet/check-evidence/check-review` 与全仓 encoding/structure/overlay/inheritance/boundary 门禁通过。 | resolved-at-closeout |

## P2 发现与处置

| 编号 | 级别 | 发现                                                                                                                | 处置                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | 状态                         |
| ---- | ---- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| F-05 | P2   | 下载仅在初始 Stat 检查大小，流式期间可超限                                                                          | `downloadStream.Read` 累计字节并超过上限即返回允许字节 + `ErrFileTooLarge`；单测覆盖。                                                                                                                                                                                                                                                                                                                                                                                      | closed                       |
| F-06 | P2   | 上传 body 读错误全部归类 cancelled                                                                                  | 区分 `http.MaxBytesError`→`tooLarge`、`io.ErrUnexpectedEOF`→`cancelled`、context→timeout/cancel、其他→`operationFailed`；测试覆盖。                                                                                                                                                                                                                                                                                                                                         | closed                       |
| F-07 | P2   | WebShell 已附加会话不复查登出/权限撤销                                                                              | 中英文设计文档明确策略：创建/附加时校验，附加后不周期复查，由 25m max/5m idle 限制暴露窗口；强制踢出不在本批范围。                                                                                                                                                                                                                                                                                                                                                          | closed（documented）         |
| F-08 | P2   | 设计文档上传上限 257 MiB 与代码 256 MiB 不一致                                                                      | 中英文设计文档更正为 256 MiB，并补充 SFTP deadline/cancel/清理、下载累计上限、metadata-only Audit/事件脱离取消说明。                                                                                                                                                                                                                                                                                                                                                        | closed                       |
| F-09 | P2   | 全量后端 `go test -race ./...` 结果未入证据                                                                         | 首次默认并发在 Windows 单机共享 MySQL 下 4 个无关重包 10m 超时；重跑 `go test -race -count=1 -p 4 -timeout 30m ./...`：88/89 包通过（含全部改动/相关包及 auth/login、system/i18n、pkg/database），仅 `modules/business/deploy` 30m 超时（Windows 单机共享 MySQL 慢包，非本次改动范围；其凭据/Scope/Tenant 回归由 PR CI 完整 Backend Tests 兜底）。改动包 `shared/remoteaccess`、`cmdb/...`、`opsinit`、`cmd/server` 全部 `-race` 通过。结果已记入 `commands.json`/summary。 | documented-follow-up（环境） |
| F-10 | P2   | 共享主机未做 Host Key 轮换/清除、SSH 停服、网络中断、25m 等待、256MiB 边界等破坏性真机验收                          | 共享验收主机禁止破坏性测试；由可控假 SSH 服务端/停滞 SFTP/内存 SFTP 自动化测试覆盖，待专用隔离 Linux 靶机补真机破坏性验收。                                                                                                                                                                                                                                                                                                                                                 | documented-follow-up         |
| F-11 | P2   | 真机验收使用 admin + 未认证 401；未在真机跑非管理员/跨租户/Origin 反例与浏览器 xterm 直连真机 E2E                   | 由 handler/service/remoteaccess 测试 + Vitest 组件测试 + 真实后端入口态 smoke + 真机 WebSocket/SFTP API 验收组合覆盖，作为显式环境/覆盖缺口记录。                                                                                                                                                                                                                                                                                                                           | documented-follow-up         |
| F-12 | P2   | 浏览器下载使用 XHR `responseType='blob'`，大文件在标签页内存缓冲                                                    | 服务端流式且限制 512MiB；当前 12MiB 真机验证可接受，大文件 UI 后续改流式落盘/下载令牌，已记录 `knownGaps`。                                                                                                                                                                                                                                                                                                                                                                 | documented-follow-up         |
| F-13 | P2   | metadata-only Base Audit 下 Download/Attach 成功路径未设置 outcome/actor/tenant 元数据，Base Audit 摘要行归因不完整 | 业务事件表 `biz_cmdb_host_remote_event` 已记录完整租户/操作者/主机/会话/结果/路径，无审计数据丢失与安全影响；记录为可选后续改进。                                                                                                                                                                                                                                                                                                                                           | documented-follow-up         |

## 集成验收结果摘要

- **自动化门禁**：`verify:slice --infra local --scope cmdb` 18/18 步 PASS（10 静态门禁、前端 type-check/lint/i18n audit/全量 unit/build、后端 `go test -race ./modules/business/cmdb/...`、build server、真实后端 Playwright CMDB smoke **15 passed (1.1m)**）。报告归档 `verify-slice-report.json`，截图归档 `ui/`。
- **真实 Linux 非破坏性验收**：评审修复后重跑 **31/31 checks PASS**（`LIVE_ACCEPTANCE_OK`，`2026-12-20T05:47:47Z` → `05:50:03Z`），脚本/结果/脱敏日志归档 `real-linux/`；覆盖 WebShell UTF-8/resize/ping-pong/close/一次性附加，SFTP 小文件与 12MiB SHA-256 一致、冲突/overwrite/rename、path traversal/编码/真实符号链接逃逸/非空目录拒绝、凭据停用/错误密码 fail-closed、远端清理与原主机凭据引用恢复。证据中无凭据、私钥或目标地址。
- **边界**：Base 仅通过官方 `pantheon-base-v0.26.5` 获取通用 requestlimits/middleware/Vite 能力，无 SSH/SFTP/WebShell/CMDB 业务逻辑；CMDB 不依赖 Deploy/FileDist 业务实现；`shared remoteaccess` 位于 Ops 业务域内。

## 已知缺口（显式）

1. 共享靶机破坏性/故障注入项（Host Key 轮换/清除、SSH 停服、网络中断、25m 空闲/最大时长等待、256MiB 边界）未真机执行；由自动化测试覆盖，待专用隔离靶机。
2. 真实 Linux 非管理员 RBAC/跨租户/非法 Origin 现场 E2E 未执行；由 handler/service/remoteaccess 自动化测试覆盖。
3. 浏览器 xterm/文件管理弹窗未在 Playwright 中直连真实 Linux 主机；由 Vitest 组件测试、真实后端入口态 smoke、真机 WebSocket/SFTP API 验收组合覆盖。
4. 完整后端 `go test -race ./...` 在 Windows 单机共享 MySQL 下仅 `modules/business/deploy` 30m 超时；其余 88/89 包通过，PR CI 完整 Backend Tests 兜底。
5. F-12 浏览器大文件下载内存与 F-13 Base Audit 成功路径元数据归因为非阻塞 P2 follow-up。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-phase3-batch1-acceptance",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6e285ca6ffezP8DPo46RISrvg)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-re-review",
  "reviewedAt": "2026-12-20",
  "findings": [
    {
      "id": "F-01",
      "severity": "P1",
      "status": "closed",
      "area": "Base Audit file content leak",
      "summary": "WebShell/file-manager routes registered metadata-only; middleware never reads upload bodies; real-MySQL test confirms JSON upload body not persisted to system_log_oper.",
      "files": [
        "backend/modules/business/cmdb/remote_audit.go",
        "backend/modules/business/cmdb/remote_audit_test.go",
        "backend/modules/business/cmdb/remote_access.go"
      ]
    },
    {
      "id": "F-02",
      "severity": "P1",
      "status": "closed",
      "area": "SFTP timeout / cancellation / cleanup",
      "summary": "Operation deadlines reach TCP; SFTP init/RealPath cancellation closes transport; upload cancellation closes in-flight connection and cleans temp files over a fresh bounded connection; stalled-SFTP tests cover timeout/cancel.",
      "files": [
        "backend/modules/business/shared/remoteaccess/dial.go",
        "backend/modules/business/shared/remoteaccess/sftp.go",
        "backend/modules/business/shared/remoteaccess/sftp_timeout_test.go"
      ]
    },
    {
      "id": "F-03",
      "severity": "P1",
      "status": "closed",
      "area": "audit event persistence on cancellation/timeout",
      "summary": "Remote-access events, Recorder writes and file-manager auth-failure events detach request cancellation with 5s timeout preserving tenant values; canceled-context and real-MySQL persistence tests added.",
      "files": [
        "backend/modules/business/shared/remoteaccess/event.go",
        "backend/modules/business/cmdb/remote/event.go",
        "backend/modules/business/cmdb/filemanager/service.go",
        "backend/modules/business/cmdb/remote/event_test.go"
      ]
    },
    {
      "id": "F-04",
      "severity": "P1",
      "status": "resolved-at-closeout",
      "area": "acceptance evidence / closeout integrity",
      "summary": "Acceptance commands.json, 5 review.md files, manifest statuses, STATUS.md and TASK_INDEX.md completed and validated with strict targeted harness checks and final gates.",
      "files": [
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/commands.json",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/summary.md",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/review.md",
        ".harness/STATUS.md",
        ".harness/TASK_INDEX.md"
      ]
    },
    {
      "id": "F-05",
      "severity": "P2",
      "status": "closed",
      "area": "download cumulative size limit",
      "summary": "downloadStream.Read enforces cumulative maxBytes and returns only allowed bytes plus ErrFileTooLarge; unit test covers it.",
      "files": [
        "backend/modules/business/shared/remoteaccess/sftp.go",
        "backend/modules/business/shared/remoteaccess/file_test.go"
      ]
    },
    {
      "id": "F-06",
      "severity": "P2",
      "status": "closed",
      "area": "upload body error classification",
      "summary": "copyUploadBody maps http.MaxBytesError to ErrFileTooLarge, io.ErrUnexpectedEOF to ErrCancelled, context errors to timeout/cancel, and other read errors to ErrFileOperationFailed; tests cover each.",
      "files": [
        "backend/modules/business/shared/remoteaccess/sftp.go",
        "backend/modules/business/shared/remoteaccess/file_test.go"
      ]
    },
    {
      "id": "F-07",
      "severity": "P2",
      "status": "closed",
      "area": "WebShell mid-session revocation strategy",
      "summary": "Both design docs explicitly document attach-time validation, no mid-session periodic re-check, bounded exposure by 25m max / 5m idle, and out-of-scope forced kick.",
      "files": [
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md"
      ]
    },
    {
      "id": "F-08",
      "severity": "P2",
      "status": "closed",
      "area": "design documentation upload cap",
      "summary": "Both design docs corrected upload cap from 257 MiB to 256 MiB and document SFTP deadline/cancel/temp cleanup/cumulative download cap/audit metadata behavior.",
      "files": [
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md"
      ]
    },
    {
      "id": "F-09",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "full backend race gate on Windows shared MySQL",
      "summary": "go test -race -count=1 -p 4 -timeout 30m ./...: 88/89 packages passed (including all changed/relevant packages and auth/login, system/i18n, pkg/database); only modules/business/deploy timed out at 30m due Windows single-host shared MySQL slowness. Changed packages passed -race; PR CI full Backend Tests covers deploy.",
      "files": [
        "AGENTS.md",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/commands.json",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/summary.md"
      ]
    },
    {
      "id": "F-10",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "shared-host destructive real-Linux acceptance",
      "summary": "Host Key rotation/clear, SSH stop, network interruption, 25m waits and 256MiB boundary not run on shared host; covered by fake SSH/stalled SFTP/in-memory SFTP tests; dedicated isolated Linux host still required for destructive real-host acceptance.",
      "files": [
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/summary.md",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/commands.json",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/real-linux/live-acceptance.mjs"
      ]
    },
    {
      "id": "F-11",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "real non-admin RBAC/tenant and browser xterm E2E",
      "summary": "Live Linux run uses admin plus unauthenticated 401; non-admin/cross-tenant/Origin live E2E and Playwright xterm/file-modal against real SSH host remain documented gaps covered by handler/service/remoteaccess tests, Vitest, real-backend smoke and live WS/SFTP API acceptance.",
      "files": [
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/summary.md",
        "frontend/tests/unit/business/cmdb/webshell-modal.test.tsx",
        "frontend/tests/unit/business/cmdb/file-manager-modal.test.tsx",
        "frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts"
      ]
    },
    {
      "id": "F-12",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "frontend large-file download buffer",
      "summary": "Browser download uses XHR responseType='blob' (whole file buffered in tab memory); retained and documented as follow-up; 12 MiB real-host verification acceptable.",
      "files": [
        "frontend/src/modules/business/cmdb/host/api.ts",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/commands.json",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/summary.md"
      ]
    },
    {
      "id": "F-13",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "metadata-only Base Audit outcome/attribution",
      "summary": "Successful download and WebSocket attach paths do not explicitly call auditpolicy.SetOutcome/SetMetadata; Base Audit summary attribution/outcome incomplete while business event table has full attribution/result. No content leak or audit loss; optional follow-up.",
      "files": [
        "backend/modules/business/cmdb/filemanager/handler.go",
        "backend/modules/business/cmdb/webshell/handler.go"
      ]
    }
  ],
  "verified": {
    "automatedGates": {
      "status": "closed",
      "notes": "verify:slice 18/18 steps PASS after fixes; frontend type-check/lint/i18n audit/unit/build pass; real-backend Playwright cmdb smoke 15 passed (1.1m); changed packages go test -race pass."
    },
    "realLinuxNonDestructive": {
      "status": "closed",
      "notes": "31/31 checks PASS after fixes, LIVE_ACCEPTANCE_OK, 05:47:47Z-05:50:03Z; evidence redacted; cleanup and original credential restore verified."
    },
    "boundariesAndDrift": {
      "status": "closed",
      "notes": "Base untouched except official v0.26.5 release consumption; shared drift 963/953/10/40 verified; CMDB no Deploy/FileDist dependency; check:boundaries/business-boundaries/overlay/inheritance pass."
    },
    "evidenceHygiene": {
      "status": "closed",
      "notes": "Scan of evidence texts against .env.local/secret/private-key/target patterns found no credentials, private keys or target addresses; only benign public org/user substring matches."
    }
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-phase3-batch1-acceptance/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-phase3-batch1-acceptance.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-phase3-batch1-acceptance/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-phase3-batch1-acceptance/EXECUTION_QUEUE.md"
    ]
  }
}
```
