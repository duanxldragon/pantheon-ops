# 独立只读评审记录：2026-12-20-ops-cmdb-31-sftp-no-overwrite-race

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6d50a94dffeoz7XRy5WtXTVCP`）
- **评审方式**：只读检查代码、测试、文档与证据；未修改/创建/删除文件，未提交/推送，未写数据库。
- **结论**：`approved`

## 评审范围与核验

- `remoteFS.Rename` 映射到标准 SFTP `sftp.Client.Rename`（`SSH_FXP_RENAME`，协议要求目标存在时失败）；`PosixRename` 仅在 `commitUpload` 且 `overwrite=true` 时使用，重命名接口无处使用 `PosixRename`。
- `commitUpload`：`overwrite=false` 调用 `fs.Rename` 并在失败时通过 `mapNoReplaceRenameError` 分类；`overwrite=true` 调用 `PosixRename`。重命名接口始终调用 `fs.Rename`。
- `mapNoReplaceRenameError` 处理 `os.ErrExist`/存在类错误；对 SFTP v3 `SSH_FX_FAILURE`（OpenSSH 将 EEXIST 报为通用 failure）通过目标 `Lstat` 复检归类 `business.cmdb.file.alreadyExists`；无目标存在的其他错误仍经 `mapRemoteError`。
- 新增 `sftp_no_overwrite_test.go` 在 `Rename` RPC 内部注入“预检查后目标被另一客户端创建”：旧实现使用 `PosixRename` 时会覆盖目标并失败测试。测试断言：
  - 默认上传：返回 `alreadyExists`，目标保持 `other-client`，临时文件清理，`PosixRename=0`。
  - SFTP 通用 failure + 目标存在复检：仍归类 `alreadyExists` 且不覆盖。
  - 显式 `overwrite=true`：仅使用 `PosixRename`，目标被替换为上传内容。
  - 重命名接口：返回 `alreadyExists`，源文件与目标内容均保留，`PosixRename=0`。
- 既有目录/符号链接/特殊文件预检查、临时文件 defer 清理与外层 best-effort 清理保持完整。
- 独立复跑 4 个新增 remoteaccess 定向测试（非 race）PASS；检查 `.tmp/verify-slice-cmdb-31.json` 17/17 步 exit 0、smoke 15 passed；检查真实 Linux 验收证据 31/31 `ok=true`、`LIVE_ACCEPTANCE_OK` 且时间戳与 summary 一致；证据无凭据泄漏、无 Base 改动。

## 发现与处置

| 编号         | 级别 | 发现                                                                                                                                       | 处置                                                                    | 状态                |
| ------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------- |
| CMDB31-P2-03 | P2   | 标准 SFTP RENAME 的 no-replace 语义依赖服务端实现（OpenSSH 先做服务端检查再 rename）；Ops 客户端无法控制违反协议的服务端，且未引入分布式锁 | 在 summary 显式记录服务端依赖/无分布式锁边界；真实 OpenSSH 目标验收通过 | documented-residual |
| CMDB31-P2-04 | P2   | 浏览器大文件下载内存优化与专用 Linux 靶机破坏性/故障注入验收未实施                                                                         | 已在任务 packet Out、summary、commands knownGaps 明确登记，未宣称完成   | documented-deferred |

## 已知缺口

- 标准 `Rename` 依赖远端 SFTP 服务端遵守协议（OpenSSH 与 `pkg/sftp` server 均按协议拒绝已存在目标；测试内存 SFTP 按同一语义建模）。
- 按审查建议延期的浏览器大文件下载内存优化与专用隔离靶机故障注入验收保留后续安排。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-31-sftp-no-overwrite-race",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6d50a94dffeoz7XRy5WtXTVCP)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-20",
  "findings": [
    {
      "id": "CMDB31-P2-03",
      "severity": "P2",
      "status": "documented-residual",
      "area": "sftp-no-overwrite",
      "summary": "Ops pre-check-to-rename cross-process race is closed by standard SFTP RENAME; atomic no-replace behavior still depends on compliant SFTP server implementation and no distributed lock is used. Documented in summary.",
      "files": [
        "backend/modules/business/shared/remoteaccess/sftp.go",
        ".harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/summary.md"
      ]
    },
    {
      "id": "CMDB31-P2-04",
      "severity": "P2",
      "status": "documented-deferred",
      "area": "scope-and-evidence",
      "summary": "Browser large-file download XHR blob memory optimization and dedicated isolated Linux destructive/fault-injection acceptance remain out of scope and are explicitly documented as deferred gaps.",
      "files": [
        "docs/harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race.task.md",
        ".harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/summary.md",
        ".harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/commands.json"
      ]
    }
  ],
  "verified": {
    "standardRenameNoReplace": {
      "status": "closed",
      "notes": "Default upload and rename endpoint use standard sftp.Client.Rename; PosixRename only for explicit overwrite=true."
    },
    "concurrentDestinationTests": {
      "status": "closed",
      "notes": "New tests inject destination creation inside Rename RPC after pre-check; old PosixRename implementation would overwrite/fail; all 4 tests pass."
    },
    "errorClassificationAndCleanup": {
      "status": "closed",
      "notes": "os.ErrExist and SFTP v3 generic failure with target Lstat recheck map to alreadyExists; temp file cleanup and source/target preservation verified."
    },
    "realLinuxRegression": {
      "status": "closed",
      "notes": "Real OpenSSH SFTP acceptance 31/31 PASS after fix, including conflict/overwrite/rename and 12MiB transfer."
    }
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-31-sftp-no-overwrite-race/EXECUTION_QUEUE.md"
    ]
  }
}
```
