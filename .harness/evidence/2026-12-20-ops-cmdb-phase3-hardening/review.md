# 独立只读评审记录：2026-12-20-ops-cmdb-phase3-hardening

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6c0ef000fferCtBnHBL4gaqEx`）
- **评审方式**：只读检查 `feat/ops-cmdb-phase3-hardening` 相对 main `9ff6fe98` 的未提交改动、证据与文档；未修改/创建/删除文件，未提交/推送，未执行破坏性操作。
- **初始结论**：`approved with documented P2 follow-up`（无 P0/P1 实现/安全/边界缺陷）。
- **后续处置**：实现者已闭环全部 4 项 P2 发现并补充单元测试与文档，最终 `verify:slice` 17/17 与 harness/overlay/drift/boundary 门禁通过，见 `summary.md`、`commands.json`、`verify-slice-report.json`。

## 评审范围

- `frontend/src/modules/business/cmdb/host/api.ts`：`downloadHostFile` 移除 XHR Blob，改用 File System Access API 流式写盘 + 原生浏览器下载回退；取消/错误/进度边界。
- `CmdbFileManagerModal.tsx` 与 `downloadStarted` 五语言模块 locale/fallback、下载单元测试与既有 file-manager 单测。
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts` 受限角色 E2E（detail-only/command-only/inspect-only/history-only、真实角色/用户 API、会话切换、无越权 POST、1440/390 截图）。
- 隔离靶机验收摘要/脚本/Dockerfile、`verify-slice-report.json`、`summary.md`、`commands.json`、中英文 CMDB 设计 §18 与 `CMDB-PHASE3-HARDENING.md`。
- 边界：未修改 `pantheon-base`，未新增后端路由/权限/迁移，未触碰未跟踪用户任务书与共享靶机。

## 发现与处置

| 编号 | 级别 | 发现                                                                                                                         | 处置                                                                                                                                                                            | 状态   |
| :--- | :--- | :--------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----- |
| F-01 | P2   | 评审时 `review.md` 尚未落盘，manifest/commands/summary/设计文档已引用它                                                      | 落盘本 `review.md` 并重跑 `check-review --strict` / `check-evidence --strict`                                                                                                   | closed |
| F-02 | P2   | 浏览器磁盘写入/`createWritable` 原始 DOMException 可能作为未翻译文本显示为 UI 错误；`createWritable` 失败未取消响应体        | `streamResponseToWritable` 非取消错误统一映射 `request.failed`（保留 cause）；`createWritable` 失败取消 `response.body` 并映射取消/`request.failed`；补充流式取消/回退测试      | closed |
| F-03 | P2   | 原生 anchor 回退无法附带自定义请求头（`X-Tenant-Id`/操作令牌），平台固定租户视角下可能错取租户；且无法解析后端 JSON 错误 key | 无租户视角时走原生流式回退；平台固定租户视角保留携带完整请求头的兼容下载路径（同时覆盖 picker 不可用/非取消失败）；设计 §18.1 明确记录回退能力限制                              | closed |
| F-04 | P2   | 未知 Content-Length 时进度提前显示完成；390 受限场景未断言无原始 i18n key；验收脚本仅存在于 gitignored `.tmp`                | 未知长度时 `total=0` 让弹窗使用条目大小估量；390 重载补充 `expectNoVisibleCmdbI18nKeys`；归档脱敏 `isolated-destructive-acceptance.mjs` 与 `isolated-ssh.Dockerfile` 到证据目录 | closed |

## 已验证的安全与质量要点

- **下载内存与边界**：普通路径 `File System Access API` 逐块写入磁盘，无 Blob URL/整文件 Blob；取消/picker 取消/写失败清理 reader 与 writable；后端 32 KiB 流式响应、路径/权限/Audit/requestlimits 边界未改动。
- **租户安全**：原生流式回退仅在无 `X-Tenant-Id` 视角时启用；固定租户视角走携带 `X-Tenant-Id` 等请求头的兼容路径，避免跨租户错取。
- **受限角色 E2E**：真实 `/system/role`、`/system/user` 创建四类受限角色并逐场景重登（清理 cookies 与 `pantheon_auth_user` 快照）；验证动作按钮/历史按权限渲染、无越权请求、无原始 i18n key、1440/390 无横向溢出；截图归档 `ui/`。
- **隔离靶机**：本地 Docker 专用容器、随机回环端口、临时密钥、完成后销毁；21/21 checks 覆盖 Host Key 缺失/轮换/清除/重信任、SSH 停服/恢复、网络挂起超时（约 2.2s）/恢复、并发上限拒绝、历史无内容；不操作共享靶机；摘要无凭据/目标地址泄漏。
- **边界/交付**：Base 未改动；无后端/权限/迁移变更；用户未跟踪任务书未改动。

## 显式遗留与后续阶段

- 原生 anchor 回退不具备后端 JSON 错误 key 解析能力（浏览器按普通下载处理），已在设计 §18.1 记录；需要完整错误反馈的环境应使用支持 File System Access API 的浏览器或固定租户兼容路径。
- 批量命令/批量巡检、脚本市场、命令/巡检 DSL、定时任务中心、Agent 管理、堡垒机录屏回放、Windows WinRM 属后续独立产品阶段，本切片未实施；WinRM 需 Windows 靶机，堡垒机回放需先明确终端内容落库/加密/保留策略。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-phase3-hardening",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6c0ef000fferCtBnHBL4gaqEx)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-20",
  "findings": [
    {
      "id": "F-01",
      "severity": "P2",
      "status": "closed",
      "area": "evidence-closeout",
      "summary": "review.md was pending at initial review; written and rechecked.",
      "files": [
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/review.md"
      ]
    },
    {
      "id": "F-02",
      "severity": "P2",
      "status": "closed",
      "area": "download-error-handling",
      "summary": "Non-abort streaming/createWritable errors map to request.failed with cause; createWritable failure cancels response body; tests added.",
      "files": [
        "frontend/src/modules/business/cmdb/host/api.ts",
        "frontend/tests/unit/business/cmdb/hostFileDownload.test.ts"
      ]
    },
    {
      "id": "F-03",
      "severity": "P2",
      "status": "closed",
      "area": "tenant-viewpoint-fallback",
      "summary": "Pinned super-admin tenant viewpoint uses header-preserving download fallback; limitation documented.",
      "files": [
        "frontend/src/modules/business/cmdb/host/api.ts",
        "frontend/tests/unit/business/cmdb/hostFileDownload.test.ts",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md"
      ]
    },
    {
      "id": "F-04",
      "severity": "P2",
      "status": "closed",
      "area": "progress-test-evidence",
      "summary": "Unknown Content-Length progress total fixed; 390 reload asserts no raw i18n keys; acceptance script and Dockerfile archived in evidence.",
      "files": [
        "frontend/src/modules/business/cmdb/host/api.ts",
        "frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/isolated-destructive-acceptance.mjs",
        ".harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/isolated-ssh.Dockerfile"
      ]
    }
  ],
  "verified": {
    "streamingDownload": {
      "status": "closed",
      "notes": "File System Access API streaming with progress/cancel/error mapping; native fallback; header-aware pinned tenant path; unit tests cover streaming/error/cancel/picker cancel/viewpoint fallback/native fallback."
    },
    "restrictedRoleE2E": {
      "status": "closed",
      "notes": "detail-only/command-only/inspect-only/history-only real roles; no unauthorized POSTs; 1440/390 no overflow/raw i18n; 5 screenshots archived."
    },
    "isolatedTargetAcceptance": {
      "status": "closed",
      "notes": "Local Docker isolated target 21/21 checks; key rotation/clear/retrust, SSH stop/restart, network pause timeout/unpause, concurrency, metadata-only history; container/credentials cleaned; no shared target mutation."
    },
    "boundaries": {
      "status": "closed",
      "notes": "pantheon-base untouched; no backend route/permission/migration change; untracked user taskbooks untouched."
    }
  },
  "knownGaps": [
    "Native anchor fallback cannot parse backend JSON error keys and cannot attach custom headers (documented; pinned tenant viewpoint uses header-preserving path).",
    "Batch commands/inspections, script marketplace, command/inspection DSL, scheduler center, Agent management, bastion recording/replay and Windows WinRM remain later independent product phases.",
    "Windows/WinRM real target and production network fault acceptance not executed; isolated Docker Linux container covers destructive/fault-injection scope."
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-phase3-hardening.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/review.md",
    "summaryFile": ".harness/evidence/2026-12-20-ops-cmdb-phase3-hardening/summary.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-phase3-hardening/EXECUTION_QUEUE.md"
    ]
  }
}
```
