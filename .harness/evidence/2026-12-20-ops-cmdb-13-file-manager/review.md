# 独立只读评审记录：2026-12-20-ops-cmdb-13-file-manager

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6e285ca6ffezP8DPo46RISrvg`）
- **评审方式**：只读检查源码、测试、文档与证据；未修改/创建/删除文件，未提交/推送，未写数据库。
- **第一轮结论**：`changes requested`（P1 F-01、F-02、F-03；P2 F-05、F-06、F-12）
- **第二轮结论**：`approved with documented P2 follow-up`（P1 全关闭，F-13 为新增非阻塞 P2 观察）

## 第一轮发现与修复核验

| 编号 | 级别 | 发现                                                                                                                                       | 修复                                                                                                                                                                                                                                                                                                                                              | 状态                 |
| ---- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| F-01 | P1   | 原始文件上传路由未注册 metadata-only，Base Audit legacy 分支可读取并把 JSON Content-Type 上传体前 16 KiB 写入 `system_log_oper.oper_param` | 新增 `cmdb.RegisterRemoteAuditRoutes` 将 WebShell/文件管理 8 条路由注册为 `auditpolicy` metadata-only（`InitCmdbRemoteAccess` 在 seal 前调用）；`OperationLogMiddleware` 不再读取/缓冲这些路由请求体。新增 `TestRemoteAuditRoutesAreMetadataOnly`（真实 MySQL+Ops 中间件）验证 JSON 上传体读取 0 次、`system_log_oper` 不含内容且记录成功元数据。 | closed               |
| F-02 | P1   | SFTP 操作 deadline 未落到连接、初始化/写入可被阻塞，上传中断后可挂起且无法清理临时文件                                                     | 见 CMDB-11 review F-02：deadline 透传 TCP、初始化/RealPath 取消关闭、上传取消关闭连接、独立有界连接清理临时文件；新增停滞 SFTP 测试。                                                                                                                                                                                                             | closed               |
| F-03 | P1   | 请求取消/超时后文件操作失败/取消事件丢失                                                                                                   | 见 CMDB-11 review F-03：事件写入脱离取消并保留租户上下文（5s 超时），新增取消上下文文件事件与真实 MySQL Recorder 测试。                                                                                                                                                                                                                           | closed               |
| F-05 | P2   | 下载仅初始 Stat 检查大小，流式期间文件增长可超限                                                                                           | 累计字节限制，超过仅返回允许字节并 `ErrFileTooLarge`；新增单测。                                                                                                                                                                                                                                                                                  | closed               |
| F-06 | P2   | 上传 body 读错误全部归类 cancelled                                                                                                         | 区分 `http.MaxBytesError`→`tooLarge`、`io.ErrUnexpectedEOF`→`cancelled`、context→timeout/cancel、其他→`operationFailed`；测试覆盖。                                                                                                                                                                                                               | closed               |
| F-08 | P2   | 文档上传上限 257 MiB 与代码 256 MiB 不一致                                                                                                 | 中英文设计文档改为 256 MiB 并补充行为说明。                                                                                                                                                                                                                                                                                                       | closed               |
| F-12 | P2   | 浏览器下载 XHR `responseType='blob'` 将整文件缓存在标签页内存（服务端为流式）                                                              | 保留当前实现，验收证据 `knownGaps` 与 summary 明确记录大文件 UI follow-up；12MiB 真机验证可接受。                                                                                                                                                                                                                                                 | documented-follow-up |
| F-13 | P2   | metadata-only Base Audit 下成功下载流未调用 `SetOutcome`/`SetMetadata`，Base Audit 摘要行归因不完整                                        | 业务事件表 `biz_cmdb_host_remote_event` 已记录完整租户/操作者/结果/路径，无数据丢失与安全影响；记录为后续可选改进 follow-up。                                                                                                                                                                                                                     | documented-follow-up |

## 第二轮独立核验

- SFTP 虚拟根 = 登录 home；路径规范化拒绝 `..`/`.`/空段/反斜杠/控制字符/百分号编码；`RealPath` 段边界校验防符号链接逃逸；真实符号链接的列出/下载/上传/删除拒绝均在真机验证通过。
- 上传同目录随机临时文件 + 原子 rename，默认冲突拒绝、显式 overwrite 才覆盖；失败/取消清理（含独立连接）；非空目录/根/符号链接删除拒绝。真机 12MiB 上传下载 SHA-256 一致、Unicode 文件名与内容一致。
- 权限路由绑定 `file-read`/`file-write`；请求限制策略与真实路由校验（上传 256 MiB/15m、下载 15m）；事件/错误/响应不含文件内容、凭据、私钥、目标地址。
- 前端：进度/取消/覆盖确认/删除确认/非空目录/空/错误态与权限隐藏写操作；5 locale；Vitest/type-check/eslint/build/smoke 通过。

## 已知缺口

- 256MiB 上限边界与人为传输中断由自动化测试覆盖；真机仅执行 12MiB 实际传输。
- 浏览器未直连真实 Linux 主机执行完整上传/下载 UI 流程；由 Vitest 组件测试、真实后端入口态 smoke、真机 SFTP API 验收组合覆盖。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-13-file-manager",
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
      "summary": "WebShell/file-manager routes registered metadata-only via auditpolicy.RegisterMetadataOnly in InitCmdbRemoteAccess before seal; middleware never reads/persists upload bodies; real-MySQL regression test proves JSON upload body read count 0 and sentinel absent from system_log_oper.",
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
      "summary": "Operation deadline reaches TCP; SFTP init/RealPath cancellation closes transport; upload cancellation closes in-flight connection and cleans temp files over a fresh bounded connection; stalled-SFTP tests cover timeout/cancel.",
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
      "summary": "Remote-access events, Recorder writes and file-manager auth-failure events detach cancellation with 5s timeout preserving tenant values; canceled-context and real-MySQL persistence tests added.",
      "files": [
        "backend/modules/business/shared/remoteaccess/event.go",
        "backend/modules/business/cmdb/remote/event.go",
        "backend/modules/business/cmdb/filemanager/service.go",
        "backend/modules/business/cmdb/remote/event_test.go"
      ]
    },
    {
      "id": "F-05",
      "severity": "P2",
      "status": "closed",
      "area": "download cumulative size limit",
      "summary": "downloadStream.Read enforces cumulative maxBytes and returns only allowed bytes plus ErrFileTooLarge; test covers.",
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
      "summary": "copyUploadBody maps http.MaxBytesError to ErrFileTooLarge, io.ErrUnexpectedEOF to ErrCancelled, context errors to timeout/cancel, others to ErrFileOperationFailed; tests cover each.",
      "files": [
        "backend/modules/business/shared/remoteaccess/sftp.go",
        "backend/modules/business/shared/remoteaccess/file_test.go"
      ]
    },
    {
      "id": "F-08",
      "severity": "P2",
      "status": "closed",
      "area": "design documentation upload cap",
      "summary": "Both design docs corrected upload cap from 257 MiB to 256 MiB and document SFTP deadline/cancel/temp cleanup/cumulative download cap.",
      "files": [
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md"
      ]
    },
    {
      "id": "F-12",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "frontend large-file download buffer",
      "summary": "Browser download uses XHR responseType='blob' (whole file in tab memory); server streams and caps at 512 MiB. Retained and documented as follow-up; 12 MiB real-host verification acceptable.",
      "files": [
        "frontend/src/modules/business/cmdb/host/api.ts",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-batch1-acceptance/commands.json"
      ]
    },
    {
      "id": "F-13",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "metadata-only Base Audit outcome/attribution",
      "summary": "Successful streaming download does not explicitly call auditpolicy.SetOutcome/SetMetadata; Base Audit summary outcome/actor/tenant attribution is incomplete while business event table records full attribution/result. No content leak or data loss; optional follow-up.",
      "files": [
        "backend/modules/business/cmdb/filemanager/handler.go",
        "backend/modules/business/cmdb/remote/event.go"
      ]
    }
  ],
  "verified": {
    "pathAndSymlinkConfinement": {
      "status": "closed",
      "notes": "虚拟根 SFTP home；RealPath + 段边界根校验；路径穿越/编码绕过/真实符号链接逃逸拒绝通过单测与真机验证。"
    },
    "uploadAtomicityAndCleanup": {
      "status": "closed",
      "notes": "同目录随机临时文件原子提交、默认冲突拒绝、overwrite 显式覆盖；失败/取消经独立有界连接清理；真机 12MiB SHA-256 一致。"
    },
    "permissionsAndRequestLimits": {
      "status": "closed",
      "notes": "file-read/file-write 路由绑定；requestlimits 上传 256MiB/15m、下载 15m 与真实路由校验；非空目录/根/符号链接删除拒绝。"
    },
    "frontendStatesAndI18n": {
      "status": "closed",
      "notes": "进度/取消/覆盖与删除确认/空/错误/非空目录态、权限隐藏写操作；5 locale；Vitest/type-check/eslint/build/smoke 通过。"
    }
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-13-file-manager/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-13-file-manager.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-13-file-manager/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-13-file-manager/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-13-file-manager/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-13-file-manager/EXECUTION_QUEUE.md"
    ]
  }
}
```
