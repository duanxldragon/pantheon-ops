# 独立只读评审记录：2026-12-20-ops-cmdb-phase2-risk-closure

- Reviewer：Independent read-only reviewer subagent（general agent，session `ses_d70ecc34bffeXigplMBtBUb2Pf`）
- 第一轮：`changes requested`（发现 F-01 P0、F-02 P1、F-03～F-06 P2，已全部修复并补测）
- 第二轮（最终）：`approved with documented P2 follow-up`

## 首轮 Findings 与复核

| 首轮项 | 级别 | 问题                                                                                                 | 复核结果                                                                                                                                                                                                                                                              |
| :----- | :--- | :--------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F-01   | P0   | `failGroupError` / `failLabelError` 在非 `business.cmdb.*` 错误路径自递归，可导致栈溢出崩溃          | 已修复：两处改为 `common.FailWithError(c, common.CodeError, err, fallback)`；新增 `group_handler_test.go` / `label_handler_test.go` 覆盖 canonical 透传与数据库原始错误 fallback，`go test` PASS                                                                      |
| F-02   | P1   | 前端指纹不匹配检测仍匹配旧 `ssh_host_key_mismatch`，导致 `trustNewHostKey` 勾选与专用路由流程不可达  | 已修复：新增 `collectError.ts` 精确识别 canonical `business.cmdb.collect.sshHostKeyMismatch`；新增 Vitest `hostCollect.test.ts` 覆盖 mismatch 识别（含拒绝旧子串）与 trust-key 路由选择                                                                               |
| F-03   | P2   | `CmdbHostList.tsx` 残留 `cmdbhost.` 旧前缀；`v12locales` 保留历史 key                                | 已修复/说明：移除旧前缀分支；`v12locales` 无运行时引用且 README 明确标注为 5.x 前历史兼容资源                                                                                                                                                                         |
| F-04   | P2   | `Collect` 结果持久化失败未落失败 run；失败采集后详情运行历史不自动刷新                               | 已修复：持久化/重查失败经 `failRun` 记录失败运行；前端 `onCollectionSettled` token 在采集结束时递增，`useHostCollectionRuns` 依赖 `refreshKey` 刷新                                                                                                                   |
| F-05   | P2   | `credential.Service.Migrate()` 未调用，表迁移仍依赖 Deploy                                           | 已修复：`opsinit.go` 显式调用 `credentialService.Migrate()` 后注入 CMDB                                                                                                                                                                                               |
| F-06   | P2   | 缺少 group/label fallback、批量标签 DataScope/CAS stale 测试；英文附录未同步；review/evidence 待收口 | 已修复：新增 `TestBatchUpdateLabelsEnforcesDataScopeAndStateVersionCAS`；中英文附录同步 Phase 2 canonical 清单并移除未实现的 `invalidLabel`/`unsupportedOs` 具体行及通用示例残留；`commands.json` 补 `taskPacket` linkage；evidence/STATUS/summary 更新至最终实跑结果 |

## 第二轮结论

**Verdict：approved with documented P2 follow-up**

本轮未发现 P0/P1 阻塞项。D-07～D-13 均有代码、测试与文档落点：

- **D-07 已关闭**：`backend/modules/business/credential` 独立拥有 `Ref` 模型、AES-256-GCM、Scope/DataScope、CRUD、表迁移与 `ResolveHostCredential`；`opsinit` 直接注入并显式迁移；CMDB/credential 包无 `business/deploy`、`business/filedist` import；Deploy 保留 `biz_deploy_credential_ref` 表名、旧错误 key 与兼容 API；`pantheon-base` 工作树干净。
- **D-08 已关闭**：`CollectionRun` 模型与 `000054` 两处迁移同步；不保存凭据/私钥/原始错误/目标地址，仅单个 `collected_at`；`Collect` 成功、失败与结果持久化失败路径均落记录；`GET /hosts/:id/collection-runs` 复用 `host:detail` 权限并保持租户/DataScope 约束；详情“采集信息”分区与失败后刷新已补齐。
- **D-09 已关闭**：`business:cmdb:host:trust-key` 权限、独立路由、独立审计标题、普通 `/collect` 对 `trustNewHostKey=true` fail-closed、seed/权限路由/前端权限 23 项一致；前端 canonical mismatch 识别与 trust-key 路由选择已修复并单测。
- **D-10 已关闭**：`assigned` 可直接 `retire` 且保留活动服务引用检查；`restore`/`unretire` 仅 `retired→pending`，重置 connectivity=`unknown`、清空观测时间并复检引用；前端恢复操作存在。
- **D-11 已关闭**：`POST /hosts/batch/labels` 逐项租户/DataScope 校验、`state_version` CAS、逐项结果；新增 DataScope+CAS stale 测试；前端批量标签弹窗与部分失败展示；Group 保持动态条件模型，无远程命令。
- **D-12 已关闭**：前端权限声明与后端 23 个有效权限键一致，移除 3 个未 seed list 键并加入 `trust-key`。
- **D-13 已关闭**：后端 CMDB 包无历史 `cmdbhost.*`/`cmdbgroup.*`/`cmdblabel.*` 返回；三个 fail helper 正确透传 canonical key 并回落 `request.failed`；五语言 cmdb JSON（354 key）与 TS 资源（2979 key）一致；前端旧 `cmdbhost.` 前缀分支已移除。

## 安全与边界

- 未修改 `pantheon-base`；未引入 WebShell/SFTP/远程命令/巡检中心/Agent。
- 采集运行记录与 API 响应未发现凭据、私钥或目标地址泄漏；批量标签无远程命令。
- `business-overlay.json` 已声明 `backend/modules/business/credential`，`.business-overlay-report.json` 已包含 credential 目录文件（收口时补充新增 handler 测试条目）。
- 独立静态核验：`go build` 与 handler/credential 定向单测通过；未重复执行真实 MySQL/Playwright（只读评审约束），采信 evidence 中记录的实跑结果并核对与代码一致。

## 非阻塞 P2 follow-up

1. **P2-1（收口已处理）**：写入本 `review.md` 后重新执行 `check-review --strict`，与 `commands.json`/`summary.md` 对齐。
2. **P2-2（收口已处理）**：刷新 `.business-overlay-report.json`，补充 `group_handler_test.go`、`label_handler_test.go` 等新增文件条目。
3. **P2-3（记录 gap）**：真实 SSH 指纹不匹配 → 弹窗 → 勾选信任 → trust-key 路由的 DOM/E2E 路径需要可控 SSH 靶机；本次由 canonical 识别/路由选择 Vitest、后端权限/fail-closed 测试与本地真实后端 smoke 覆盖，已在 `summary.md` 登记为已知缺口。
4. **P2-4（收口已处理）**：中英文附录通用错误映射示例中的 `*.invalidLabel` 已替换为 `*.invalidValue`，不再引用退役 key。

## Machine Readable

```json
{
  "taskId": "2026-12-20-ops-cmdb-phase2-risk-closure",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d70ecc34bffeXigplMBtBUb2Pf)",
  "verdict": "approved with documented P2 follow-up",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-re-review",
  "reviewedAt": "2026-12-20",
  "findings": [
    {
      "id": "P2-1",
      "severity": "P2",
      "status": "resolved-at-closeout",
      "area": "evidence/governance",
      "summary": "review.md 已写入并将在收口时重跑 check-review --strict，与 commands.json/summary.md 对齐。",
      "files": [
        ".harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/commands.json",
        ".harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/summary.md",
        ".harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/review.md"
      ]
    },
    {
      "id": "P2-2",
      "severity": "P2",
      "status": "resolved-at-closeout",
      "area": "overlay-report",
      "summary": "收口时刷新 .business-overlay-report.json ownedFiles，补充新增 group/label handler 测试与前端 helper/单测文件条目。",
      "files": [
        ".business-overlay-report.json",
        "business-overlay.json",
        "backend/modules/business/cmdb/group/group_handler_test.go",
        "backend/modules/business/cmdb/label/label_handler_test.go"
      ]
    },
    {
      "id": "P2-3",
      "severity": "P2",
      "status": "documented-follow-up",
      "area": "frontend-test-coverage",
      "summary": "hostDetail 指纹不匹配 → 信任勾选 → trust-key 路由缺受控 SSH 靶机级 DOM/E2E 测试；canonical 识别、路由选择、后端权限与本地 smoke 已覆盖，不阻塞。",
      "files": [
        "frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx",
        "frontend/src/modules/business/cmdb/host/collectError.ts",
        "frontend/tests/unit/business/cmdb/hostCollect.test.ts"
      ]
    },
    {
      "id": "P2-4",
      "severity": "P2",
      "status": "resolved-at-closeout",
      "area": "docs",
      "summary": "中英文附录通用错误映射示例中的 *.invalidLabel 已替换为 *.invalidValue。",
      "files": [
        "docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md",
        "docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.en.md"
      ]
    }
  ],
  "verified": {
    "F-01": {
      "status": "closed",
      "notes": "failGroupError/failLabelError 已改为 common.FailWithError；新增 handler fallback 单测，本地定向 go test 通过"
    },
    "F-02": {
      "status": "closed",
      "notes": "collectError.ts 精确识别 canonical business.cmdb.collect.sshHostKeyMismatch；RequestError message/messageKey 契约一致；hostCollect.test.ts 覆盖 mismatch 与 trust-key 路由选择；组件 DOM/E2E 残留记为 P2-3"
    },
    "F-03": {
      "status": "closed",
      "notes": "CmdbHostList 移除 cmdbhost. 旧前缀；v12locales 无运行时引用并有历史 README"
    },
    "F-04": {
      "status": "closed",
      "notes": "Collect 持久化/重查失败经 failRun 记录失败 run；前端 onCollectionSettled token 刷新 collection-runs"
    },
    "F-05": {
      "status": "closed",
      "notes": "opsinit 显式调用 credentialService.Migrate()；credential 表迁移不再仅依赖 Deploy Migrate"
    },
    "F-06": {
      "status": "closed",
      "notes": "DataScope+CAS stale 测试已新增；中英文附录同步 Phase 2；证据与 overlay 报告在收口时对齐；review/commands 重跑 check-review"
    },
    "D-07": {
      "status": "closed",
      "notes": "独立 credential 基础设施、opsinit 直接注入与显式迁移、CMDB 无 Deploy/FileDist import、Deploy 兼容表名/API/错误 key 均成立"
    },
    "D-08": {
      "status": "closed",
      "notes": "CollectionRun 模型与 000054 两处迁移同步；无凭据/原始错误/目标地址；单 collected_at；Collect 成功/失败与持久化失败记录；API 权限与 UI 分区/刷新齐备"
    },
    "D-09": {
      "status": "closed",
      "notes": "trust-key 权限/独立路由/审计标题/普通 collect fail-closed/seed 与前端权限一致；前端 canonical mismatch 识别与 trust-key 路由选择已修复并单测"
    },
    "D-10": {
      "status": "closed",
      "notes": "assigned 直接 retire、restore/unretire retired→pending、connectivity unknown/观测时间清空、引用保护与前端恢复操作成立"
    },
    "D-11": {
      "status": "closed",
      "notes": "批量标签 API 逐项租户/DataScope/资源存在与 state_version CAS，前端弹窗与部分失败展示；Group 保持动态条件模型；新增 DataScope+CAS 测试"
    },
    "D-12": {
      "status": "closed",
      "notes": "前端权限 23 项与后端有效权限一致，移除未 seed list key 并加入 trust-key"
    },
    "D-13": {
      "status": "closed",
      "notes": "后端 CMDB 无历史前缀返回；三个 fail helper 正确透传 canonical 并回落 request.failed；五语言 JSON(354)x5 与 TS(2979)x5 对齐；前端旧 cmdbhost 前缀分支已移除"
    },
    "securityBoundary": {
      "status": "closed",
      "notes": "pantheon-base 未修改；无 WebShell/SFTP/远程命令/巡检中心；采集记录与 API 无凭据/私钥/目标地址泄漏；overlay 声明包含 business/credential"
    },
    "evidenceConsistency": {
      "status": "closed",
      "notes": "commands/summary 与当前代码修复和测试文件一致；review.md 写入后重跑 check-review；overlay report 收口刷新"
    },
    "readOnlyCompliance": {
      "status": "closed",
      "notes": "仅只读检查与不触库的编译/定向无 DB 单测；未修改任何文件、未提交、未写数据库/环境"
    }
  },
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure.task.md",
    "evidence": ".harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/commands.json",
    "reviewFile": ".harness/evidence/2026-12-20-ops-cmdb-phase2-risk-closure/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure/plan.md",
      ".harness/tasks/2026-12-20-ops-cmdb-phase2-risk-closure/EXECUTION_QUEUE.md"
    ]
  }
}
```
