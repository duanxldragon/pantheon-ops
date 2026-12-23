# 评审记录：2026-12-22-ops-cmdb-phase4-winrm

## 评审状态

**收尾自查（findings-first）；独立只读 Reviewer 子代理回执在收尾时未能取得（Agent 工具不可用），登记为显式 review gap（F-REVIEW-GAP）。**

## 评审范围

- `backend/modules/business/cmdb/host/host_winrm.go`、`host_winrm_test.go`、`host_service.go`（`os == windows` 分支）
- `backend/go.mod`、`backend/go.sum`、`business-overlay.json`（`goDependencies`）
- 五语言模块 locale/fallback（WinRM 错误 key）、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` §5.6、`docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` #24、`docs/reviews/cmdb/CMDB-PHASE4-WINRM-COLLECTION-DESIGN.md`

## 发现与处置

| 编号 | 级别 | 发现                                                                                                      | 处置                                                                                         | 状态             |
| ---- | ---- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------- |
| F-01 | P1   | `winrm.NewEndpoint(host, port, https, https, ...)` 把 `Insecure` 与 `https` 绑定，5986 HTTPS 跳过证书校验 | 抽出 `newWinRMEndpoint` 并固定 `Insecure=false`；新增断言 HTTPS `Insecure==false` 的单元测试 | closed           |
| F-02 | P2   | 真机 WinRM 只读采集未在开发机执行                                                                         | 依赖开发机 WinRM 服务/账号可用性；已登记显式 gap                                             | open（显式 gap） |
| F-03 | P2   | 完整 `verify:slice --scope cmdb` 未在本轮收尾重跑                                                         | 已登记显式 gap（与第五批共用）                                                               | open（显式 gap） |
| F-04 | P3   | Windows 命令执行/巡检/WebShell/文件管理、证书/Kerberos 认证与自定义 CA 不在本批                           | 范围外，已在设计文档与 summary 记录                                                          | open（已记录）   |

## 已验证要点

- 端口/协议：0/22 → 5985 HTTP；5986 → HTTPS；其他显式端口 HTTP；HTTPS 证书校验保持开启。
- 凭据即采即弃：托管凭据优先、否则请求凭据；`private_key` 返回 `business.cmdb.collect.winrmAuthUnsupported`；空用户/口令返回 `common.param_invalid`；口令不落库/不写日志/不进入失败消息。
- 固定只读 PowerShell 清点命令，不接收用户输入拼接；key=value 解析校验 OS=windows、版本非空与正资源值。
- 成功/失败均写采集运行记录，错误 key 经 `collectionErrorKey` 归一，超时映射 `business.cmdb.collect.winrmTimeout`；复用 `applyCollectedInfo` 更新配置/连通性/状态版本。
- 依赖写入 `go.mod/go.sum` 与 overlay `goDependencies`；错误 key 五语言 locale/fallback 与附录同步。

## Machine Readable

```json
{
  "taskId": "2026-12-22-ops-cmdb-phase4-winrm",
  "reviewer": "Closeout findings-first review (independent read-only reviewer subagent unavailable at closeout; explicit review gap F-REVIEW-GAP)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "closeout-review-with-explicit-independent-review-gap",
  "reviewedAt": "2026-12-23",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-22-ops-cmdb-phase4-winrm.task.md",
    "evidence": ".harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/commands.json",
    "reviewFile": ".harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/plan.md",
      ".harness/tasks/2026-12-22-ops-cmdb-phase4-winrm/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "F-01",
      "severity": "P1",
      "status": "closed",
      "area": "security/tls",
      "issue": "WinRM HTTPS endpoint bound Insecure to https flag; fixed via newWinRMEndpoint with Insecure=false and regression test.",
      "files": [
        "backend/modules/business/cmdb/host/host_winrm.go",
        "backend/modules/business/cmdb/host/host_winrm_test.go"
      ]
    },
    {
      "id": "F-02",
      "severity": "P2",
      "status": "open",
      "area": "verification/live-winrm",
      "issue": "Live WinRM read-only collection against dev Windows host not executed; explicit gap.",
      "files": [
        ".harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/commands.json"
      ]
    },
    {
      "id": "F-03",
      "severity": "P2",
      "status": "open",
      "area": "verification/verify-slice",
      "issue": "Full verify:slice --scope cmdb not re-run in closeout; explicit gap.",
      "files": [
        ".harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/commands.json"
      ]
    },
    {
      "id": "F-04",
      "severity": "P3",
      "status": "open",
      "area": "scope",
      "issue": "Windows command execution/inspection/WebShell/file management, certificate/Kerberos auth and custom CA are out of scope.",
      "files": ["docs/reviews/cmdb/CMDB-PHASE4-WINRM-COLLECTION-DESIGN.md"]
    },
    {
      "id": "F-REVIEW-GAP",
      "severity": "P2",
      "status": "open",
      "area": "process/review-gap",
      "issue": "Independent read-only reviewer subagent receipt not obtained at closeout (Agent tool unavailable); review is closeout findings-first review.",
      "files": [".harness/evidence/2026-12-22-ops-cmdb-phase4-winrm/review.md"]
    }
  ]
}
```
