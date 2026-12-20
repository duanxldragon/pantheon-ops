# 独立只读评审记录：2026-12-20-ops-cmdb-11-remote-access

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6e285ca6ffezP8DPo46RISrvg`）
- **评审方式**：只读检查源码、测试、文档与证据；未修改/创建/删除文件，未提交/推送，未写数据库。
- **第一轮结论**：`changes requested`（P1 F-02、F-03；P2 F-05、F-06、F-07/F-08 关联项）
- **第二轮结论**：`approved`（全部 P1 关闭，可闭合 P2 已修复或文档化）

## 第一轮发现与修复核验

| 编号 | 级别 | 发现                                                                                                | 修复                                                                                                                                                                                                                                                                                                   | 状态   |
| ---- | ---- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| F-02 | P1   | SFTP 初始化/阻塞写入不受超时/取消约束，上传传 `cancelClosesConnection=false` 可挂起占用连接与并发槽 | `dialSSHConn` 将 operation deadline 透传到 TCP 连接；`openSFTPFileSystem` 对 `sftp.NewClient`/`RealPath` 注册取消关闭 transport，错误路径全部关闭；上传改为 `cancelClosesConnection=true`；中断后 `cleanupTempUploadBestEffort` 用独立有界连接清理临时文件。新增停滞 SFTP 服务端 timeout/cancel 测试。 | closed |
| F-03 | P1   | 事件写入使用请求 context，断开/超时后失败与取消事件丢失                                             | `recordEvent`、`remote.Recorder.Record`、`filemanager.recordAuthFailure` 使用 `context.WithoutCancel` 保留租户上下文并加 5s 超时；新增取消上下文事件测试与真实 MySQL Recorder 持久化测试。                                                                                                             | closed |
| F-05 | P2   | 下载大小仅在 Stat 前检查，流式期间文件增长可超限                                                    | `downloadStream.Read` 累计字节并超过 `maxBytes` 时仅返回允许字节并返回 `ErrFileTooLarge`，记录失败事件；新增单测。                                                                                                                                                                                     | closed |
| F-06 | P2   | `copyUploadBody` 将所有 body 读取错误归类为 cancelled                                               | 区分 `http.MaxBytesError`→`tooLarge`、`io.ErrUnexpectedEOF`→`cancelled`、context→timeout/cancel、其他→`operationFailed`；测试覆盖。                                                                                                                                                                    | closed |
| F-08 | P2   | 设计文档上传 body 上限写成 257 MiB，代码为 256 MiB                                                  | 中英文设计文档均更正为 256 MiB，并补充 deadline/cancel/temp 清理/累计下载上限/事件与审计说明。                                                                                                                                                                                                         | closed |

## 第二轮独立核验

- **Host Key fail-closed**：空指纹拒绝、恒定时间 SHA256 指纹比较、无 `InsecureIgnoreHostKey` 或自动信任路径；错误不包含指纹、地址或凭据。
- **凭据边界**：仅通过注入的 `CredentialResolver`（`opsinit` 适配共享 `business/credential`）解析 `default_credential_ref_id`；缺失/停用/不支持/解析失败均映射 canonical key 且 fail-closed。
- **共享层边界**：`shared/remoteaccess` 不 import CMDB/Deploy/FileDist 业务模块；Base 无远程访问业务逻辑。
- **资源与路径安全**：超时/取消/并发上限、PTY/会话关闭、虚拟根 RealPath + 段边界校验、符号链接逃逸拒绝、临时文件原子提交与清理、事件/错误脱敏均通过自动化测试；真实 Linux 非破坏性验收 31/31 通过。
- **验证**：`go test -race -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/remote` 通过；`golangci-lint` 0 issues。

## 遗留项

- 共享验收主机无法执行破坏性测试（Host Key 轮换/清除、SSH 停服、网络中断、25m 超时等待、256MiB 边界），由自动化（含假 SSH 服务端/停滞 SFTP 服务端/内存 SFTP）覆盖，待专用隔离 Linux 靶机补真机破坏性验收（批次级 gap，不阻塞本任务代码验收）。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-11-remote-access",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6e285ca6ffezP8DPo46RISrvg)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-re-review",
  "reviewedAt": "2026-12-20",
  "findings": [
    {
      "id": "F-02",
      "severity": "P1",
      "status": "closed",
      "area": "SFTP timeout / cancellation / cleanup",
      "summary": "dialSSHConn carries operation deadline to TCP; openSFTPFileSystem closes transport on cancel during SFTP init/RealPath; upload uses cancelClosesConnection=true and cleans temp files over a fresh bounded connection; stalled-SFTP tests cover timeout/cancel.",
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
      "summary": "Remote-access events, CMDB Recorder writes and file-manager auth-failure events use context.WithoutCancel with 5s timeout preserving tenant values; cancellation-context and real-MySQL persistence tests added.",
      "files": [
        "backend/modules/business/shared/remoteaccess/event.go",
        "backend/modules/business/cmdb/remote/event.go",
        "backend/modules/business/cmdb/filemanager/service.go",
        "backend/modules/business/cmdb/remote/event_test.go",
        "backend/modules/business/shared/remoteaccess/file_test.go"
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
      "id": "F-08",
      "severity": "P2",
      "status": "closed",
      "area": "design documentation upload cap",
      "summary": "Both design docs corrected upload cap from 257 MiB to 256 MiB and document SFTP deadline/cancel/temp cleanup/cumulative download cap behavior.",
      "files": [
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md"
      ]
    }
  ],
  "verified": {
    "hostKeyFailClosed": {
      "status": "closed",
      "notes": "严格 SHA256 指纹比较，空指纹/不匹配拒绝，无 InsecureIgnoreHostKey；真实 Host Key 信任流程复用现有指纹保存。"
    },
    "credentialBoundary": {
      "status": "closed",
      "notes": "仅经 credential resolver 解析 default_credential_ref_id；缺失/停用/不支持/解析失败 fail-closed 并映射 canonical key。"
    },
    "sharedBoundary": {
      "status": "closed",
      "notes": "shared/remoteaccess 不依赖 CMDB/Deploy/FileDist 业务模块；Base 无远程访问业务逻辑。"
    },
    "realLinuxNonDestructive": {
      "status": "closed",
      "notes": "批次真实 Linux 非破坏性验收 31/31 PASS；凭据停用/错误密码/符号链接/路径穿越/12MiB 传输验证通过。"
    },
    "destructiveFaultInjection": {
      "status": "documented-follow-up",
      "notes": "共享靶机禁止破坏性测试；Host Key 轮换/SSH 停服/网络中断/25m 等待/256MiB 边界由自动化测试覆盖，待专用靶机补真机验收。"
    }
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-11-remote-access/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-11-remote-access.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-11-remote-access/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-11-remote-access/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-11-remote-access/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-11-remote-access/EXECUTION_QUEUE.md"
    ]
  }
}
```
