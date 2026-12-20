# 独立只读评审记录：2026-12-20-ops-cmdb-12-webshell

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6e285ca6ffezP8DPo46RISrvg`）
- **评审方式**：只读检查源码、测试、文档与证据；未修改/创建/删除文件，未提交/推送，未写数据库。
- **结论**：`approved with documented P2 follow-up`

## 评审范围与核验

- REST 创建会话 + 一次性 WebSocket 附加：路由挂载于 `TenantScopedBusinessGroup`（认证/租户/DataScope），RBAC 绑定 `business:cmdb:host:webshell`；创建前解析授权主机、凭据与 Host Key 并同步打开 SSH PTY；附加握手复核用户/租户/主机/会话归属/Origin（同源或 `PANTHEON_ALLOWED_ORIGINS`）。
- 协议与资源：Binary PTY 输出 + Text JSON 控制；客户端 JSON 仅接受 `input`（≤16 KiB）/`resize`（20..500 × 5..200）/`ping`/`close`，未知字段/类型/超限按协议违规关闭并记录事件；消息/输入/并发/空闲/最大时长限制与全退出路径资源回收通过 service/handler/ws 自动化测试。
- 审计与脱敏：事件/日志/API 响应不含终端内容、凭据、私钥或目标地址；Base Audit 已登记 metadata-only（F-01 修复，见批次/文件管理评审）。
- 前端：xterm + fit addon，权限受控入口，错误/无凭据/退出/重试态；5 locale 一致；Vitest、全量 unit/build、真实后端入口态 Playwright smoke 通过；真实 Linux WebSocket 验收验证 UTF-8/resize/ping-pong/close 与一次性附加。
- 共享层修复：F-02/F-03（SFTP/事件）由 `shared/remoteaccess` 修复，WebShell 复用链路无回归。

## 发现与处置

| 编号 | 级别 | 发现                                                                                                               | 处置                                                                                                                                         | 状态                 |
| ---- | ---- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| F-07 | P2   | 会话建立/附加后不周期复查登出或权限撤销                                                                            | 中英文设计文档明确策略：附加时校验，已附加会话不中途复查，暴露窗口受 25m 最大时长/5m 空闲超时限制；管理端强制踢出不在本批范围。              | closed（documented） |
| F-13 | P2   | metadata-only Base Audit 下 Download/Attach 成功路径未调用 `SetOutcome`/`SetMetadata`，Base Audit 摘要行归因不完整 | 业务事件表 `biz_cmdb_host_remote_event` 已记录完整租户/操作者/主机/会话/结果，未丢失审计数据且无安全边界影响；记录为后续可选改进 follow-up。 | documented-follow-up |

## 已知缺口（批次级）

- 浏览器 xterm 未在 Playwright 中直连真实 Linux 主机（凭据不进入浏览器自动化）；由 Vitest 组件测试、真实后端入口/错误态 smoke 与真机 WebSocket 协议验收组合覆盖。
- 25m 空闲/最大时长等待未在共享靶机实际等待，由服务端自动化测试覆盖。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-12-webshell",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6e285ca6ffezP8DPo46RISrvg)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-re-review",
  "reviewedAt": "2026-12-20",
  "findings": [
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
      "id": "F-13",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "metadata-only Base Audit outcome/attribution",
      "summary": "Successful upgraded WebSocket attach does not explicitly call auditpolicy.SetOutcome/SetMetadata; Base Audit summary outcome/actor/tenant attribution is incomplete while the business event table records full attribution/result. No content leak or business audit loss; optional follow-up.",
      "files": [
        "backend/modules/business/cmdb/webshell/handler.go",
        "backend/modules/business/cmdb/remote/event.go"
      ]
    }
  ],
  "verified": {
    "authTenantOriginOneTimeAttach": {
      "status": "closed",
      "notes": "创建/附加均校验认证、租户、DataScope、主机、RBAC、Origin 与会话归属；仅允许一次成功附加，二次/过期/跨用户拒绝并记录事件。"
    },
    "protocolBoundsAndCleanup": {
      "status": "closed",
      "notes": "JSON 严格解析、未知字段/类型/超限拒绝；输入/resize/消息/并发/空闲/最大时长受限；退出路径关闭 WS/SSH session/channel/连接。"
    },
    "frontendAndI18n": {
      "status": "closed",
      "notes": "xterm 6.0.0 + addon-fit 0.11.0；权限受控入口、错误/无凭据/重试态；5 locale 一致；type-check/eslint/Vitest/unit/build/smoke 通过。"
    },
    "realLinuxWebsocket": {
      "status": "closed",
      "notes": "真实 Linux 验收验证 UTF-8 输入输出、resize、ping/pong、主动关闭与一次性附加（仅一个连接 ready）。"
    },
    "browserXtermRealHostE2E": {
      "status": "documented-follow-up",
      "notes": "Playwright 未直连真实 Linux 主机；组合覆盖见 summary 已知缺口。"
    }
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-12-webshell/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-12-webshell.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-12-webshell/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-12-webshell/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-12-webshell/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-12-webshell/EXECUTION_QUEUE.md"
    ]
  }
}
```
