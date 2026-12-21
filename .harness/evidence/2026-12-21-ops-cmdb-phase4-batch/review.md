# 独立只读评审记录：2026-12-21-ops-cmdb-phase4-batch

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d69b87d21ffeyhuC7EFuJ6RQWi`）
- **评审方式**：两轮独立只读检查 `feat/ops-cmdb-phase4-batch` 相对 main `57db880d` 的未提交改动、证据与文档；未修改/创建/删除文件、未提交/推送、未触碰容器/数据库/外部网络、未输出 `.env.local` 凭据，忽略两份未跟踪用户任务书。
- **首轮结论**：`changes requested`（1 个 P1、1 个 P2、4 个 P3；无 P0）。
- **复审结论**：`approved`（无未解决 P0/P1/P2；F-04/F-07 为已记录的 P3 follow-up，P1/P2 已确认修复并带回归测试）。
- **后续处置**：实现者修复 F-01/F-02/F-03/F-05 并重跑 `verify:slice` 17/17 与定向验证；复审后完成 F-06 收口（本 `review.md`、manifest `completed`、task packet / EXECUTION_QUEUE / STATUS / TASK_INDEX 与最终门禁）。

## 评审范围

- 后端 `backend/modules/business/cmdb/batch/{dto.go,service.go,handler.go,service_test.go,handler_test.go}` 与 `cmdb/{module.go,remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,remote/handler_helpers.go,permission_routes_test.go,permission_route_actions_test.go,request_limits_test.go,remote_audit_test.go}`。
- 前端 `frontend/src/modules/business/cmdb/host/{api.ts,CmdbHostList.tsx,hostBatch.ts,CmdbBatchCommandModal.tsx,CmdbBatchInspectionModal.tsx}`、`cmdb.css`、5 语言模块 locale JSON + `src/i18n/resources/business/*.ts` fallback；单测 `hostBatch.test.ts`/`hostBatchApi.test.ts`、真实后端 smoke `cmdb-pages.spec.ts`。
- 文档与证据：`docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` #19、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md`、`docs/reviews/cmdb/CMDB-PHASE4-BATCH-DESIGN.md`、任务包/manifest/evidence 目录（`verify-slice-report.json`、`isolated-batch-summary.json`、`summary.md`、`commands.json`、`ui/*.png`）。
- 边界：未修改 `pantheon-base`、`backend/modules/system/**`、`foundation-release.lock.json`；无新增迁移/权限/菜单；未提交未跟踪用户任务书。

## 发现与处置

| 编号 | 级别 | 发现                                                                                                                                        | 处置                                                                                                                                                                               | 状态           |
| :--- | :--- | :------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------- |
| F-01 | P1   | 前端两条批量 API 未显式设置超时，沿用共享 Axios 10 秒默认值，会中断合法批量命令（默认 30s、上限 60s）与多主机批量执行（后端上限 11 分钟）   | `hostBatch.ts` 导出 `BATCH_REQUEST_TIMEOUT_MS = 11*60*1000 + 5000`，两条批量 API 显式传入 `timeout`；新增 `hostBatchApi.test.ts` 回归断言                                          | closed         |
| F-02 | P2   | 批量 API 未设置 `skipErrorMessage`，全局错误 toast 与弹窗内联错误重复，且关闭/重跑取消请求可能弹出伪网络错误 toast                          | 两条批量 API 设置 `skipErrorMessage: true`，由弹窗内联 Alert 单一承载；取消由弹窗静默忽略；`hostBatchApi.test.ts` 覆盖                                                             | closed         |
| F-03 | P3   | 中文错误附录 `invalidHost` 描述错字“批量主机制列表”                                                                                         | 修正为“批量主机列表包含 0 或重复主机 ID”                                                                                                                                           | closed         |
| F-04 | P3   | 受限角色 smoke 未逐场景断言主机列表批量按钮隐藏；非空 stdout/stderr 与检查项表格未做弹窗级 E2E（由隔离 Docker API 验收与助手/API 单测覆盖） | 记录为已接受的测试 follow-up（`summary.md`/`commands.json` knownGaps），后续补 UI 弹窗级 E2E                                                                                       | open（已记录） |
| F-05 | P3   | 设计 §19.4 称弹窗最多 20 台但主机列表不限制选择；巡检隐藏按钮复用“收起输出”；批命令结果表 8 列在 1440 弹窗需横向滚动                        | 弹窗超过 20 台即时显示 `tooManyHosts` 并禁用执行；新增 `business.cmdb.batch.hideChecks` 五语言 key 与 fallback；中英文设计 §19.4 更新选择/超时/错误行为；列宽/固定列作为 F-07 记录 | closed         |
| F-06 | P3   | 收口证据暂缺（review.md、manifest、task checklist、STATUS/TASK_INDEX）且 `commands.json` 预先记录了收口门禁                                 | 复审后完成全部收口文件并重跑最终门禁，`commands.json`/`summary.md` 已更新为真实结果                                                                                                | closed         |
| F-07 | P3   | 批量命令 8 列结果表在 1440 弹窗内横向滚动，查看输出后主机列滚出视野；无页面级横向溢出                                                       | 记录为后续 UI polish follow-up（sticky 主机列或更窄列宽）                                                                                                                          | open（已记录） |

| F-08 | P3 | 复审后拆分的 Go 测试表仅断言 `env.Message`，丢失缺失身份 403 / 参数非法 400 的 envelope `env.Code` 断言 | 已补回 `wantCode` 表字段并断言 `env.Code`（403/400/400）；`go test ./modules/business/cmdb/batch` 通过 | closed |

**复审后变更说明**：PR #304 CI 首轮仅 SonarCloud 新增代码重复率 9.4% 未通过；实现者做行为等价去重重构（新增 `hostBatchController.ts`/`CmdbBatchModalParts.tsx` 共享弹窗状态与组件，`CmdbHostList.tsx` 复用批量按钮，Go `KeyRequestFailed` 常量与测试拆分）。独立评审子代理再次只读确认重构无 P0/P1/P2 回归并维持 `approved`，仅提出 F-08（已即时修复）；重构后 `verify:slice` 再次 17/17 steps PASS（unit 86 文件 571 用例、smoke 18/18）。

## 已验证的安全与质量要点

- **后端校验与编排**：1–20 唯一正整数主机 ID 在任何执行器调用前校验（空/超 20/重复/0 分别返回稳定 key）；命令复用 `remoteaccess.ValidateCommand`（trim/空/NUL/8KiB）与 timeout 默认 30、范围 1–60；worker=2 有界并发保持顺序；逐主机错误隔离、稳定 key 映射、未知错误收敛 `request.failed` 不泄漏细节；取消时未开始主机返回 `cancelled`；批量层不新增命令/输出持久化或日志，逐主机委托既有 `command.Service.Execute` / `inspection.Service.Run`。
- **路由/安全**：仅复用 `business:cmdb:host:command-exec` / `inspect`；`requestlimits` 64KiB body + 11 分钟超时覆盖最坏批量执行；metadata-only Audit 注册与处理器 `SafeMetadata` 归因；含请求体不进入 Audit 的处理器测试；无 Base/system/迁移/权限/菜单改动。
- **前端**：批量按钮按权限显示；弹窗覆盖 idle/running/success/partial failure/request error/empty host 状态；临时 stdout/stderr 切换与检查项快照；超 20 台即时提示并禁用；批量 API 665s 超时与 `skipErrorMessage` 归一；5 语言 module locale + fallback 共 6163 keys 0 missing/extra；1440/390 无页面横向溢出、无原始 i18n key；截图已归档。
- **验证与证据真实性**：`verify-slice-report.json` 为 `ok: true`、17/17 steps PASS（前端 type-check/lint/i18n audit/unit 86 文件 571 用例/build、后端 `cmdb/...` CGO `-race`、真实后端 Playwright CMDB smoke 18/18 passed）；`shared/remoteaccess` + `cmdb/...` `-race`、`go build ./...`、`golangci-lint` 0 issues；本地 Docker 隔离双 Linux 主机批量验收 15/15 PASS（真实命令/超时/巡检/部分失败隔离/历史仅元数据/资源清理）。`VITEST_MAX_WORKERS=4` 环境偏差与 smoke 60 秒用例超时均透明记录，未放宽断言/测试配置。

## 复审结论

无未解决 P0/P1/P2；F-01/F-02/F-03/F-05 修复正确完整；剩余 F-04/F-07 为已记录的 P3 follow-up；F-06 在收口阶段完成。**Verdict: `approved`**。

## Machine Readable

```json
{
  "taskId": "2026-12-21-ops-cmdb-phase4-batch",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d69b87d21ffeyhuC7EFuJ6RQWi)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-21",
  "findings": [
    {
      "id": "F-01",
      "severity": "P1",
      "status": "closed",
      "area": "frontend/batch-api-timeout",
      "issue": "Batch API requests previously inherited the shared Axios 10s default; fixed with explicit BATCH_REQUEST_TIMEOUT_MS = 11*60*1000 + 5000 and regression test.",
      "files": [
        "frontend/src/modules/business/cmdb/host/hostBatch.ts",
        "frontend/src/modules/business/cmdb/host/api.ts",
        "frontend/tests/unit/business/cmdb/hostBatchApi.test.ts"
      ]
    },
    {
      "id": "F-02",
      "severity": "P2",
      "status": "closed",
      "area": "frontend/abort-and-error-handling",
      "issue": "Batch API calls now set skipErrorMessage: true so modal inline Alert is the single error surface and aborted requests do not show global toasts.",
      "files": [
        "frontend/src/modules/business/cmdb/host/api.ts",
        "frontend/src/modules/business/cmdb/host/CmdbBatchCommandModal.tsx",
        "frontend/src/modules/business/cmdb/host/CmdbBatchInspectionModal.tsx",
        "frontend/tests/unit/business/cmdb/hostBatchApi.test.ts"
      ]
    },
    {
      "id": "F-03",
      "severity": "P3",
      "status": "closed",
      "area": "docs/error-appendix",
      "issue": "Chinese error appendix typo fixed for business.cmdb.batch.invalidHost.",
      "files": ["docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md"]
    },
    {
      "id": "F-04",
      "severity": "P3",
      "status": "open",
      "area": "tests/adequacy",
      "issue": "Accepted P3 test follow-up: restricted-role host-list batch button hiding assertions and populated stdout/stderr/check modal E2E; covered by helper/API unit tests and isolated Docker API acceptance.",
      "files": [
        "frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts",
        "frontend/tests/unit/business/cmdb/hostBatch.test.ts",
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-batch/summary.md",
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-batch/commands.json"
      ]
    },
    {
      "id": "F-05",
      "severity": "P3",
      "status": "closed",
      "area": "frontend-docs/ui-consistency",
      "issue": "Both modals show immediate tooManyHosts error and disable Run above 20 hosts; inspection hide button uses dedicated hideChecks key in 5 locales/fallbacks; design docs section 19.4 zh/en updated.",
      "files": [
        "frontend/src/modules/business/cmdb/host/CmdbBatchCommandModal.tsx",
        "frontend/src/modules/business/cmdb/host/CmdbBatchInspectionModal.tsx",
        "frontend/src/modules/business/cmdb/locales/zh-CN.json",
        "frontend/src/modules/business/cmdb/locales/en-US.json",
        "frontend/src/modules/business/cmdb/locales/ja-JP.json",
        "frontend/src/modules/business/cmdb/locales/ko-KR.json",
        "frontend/src/modules/business/cmdb/locales/fr-FR.json",
        "frontend/src/i18n/resources/business/zh-CN.ts",
        "frontend/src/i18n/resources/business/en-US.ts",
        "frontend/src/i18n/resources/business/ja-JP.ts",
        "frontend/src/i18n/resources/business/ko-KR.ts",
        "frontend/src/i18n/resources/business/fr-FR.ts",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md"
      ]
    },
    {
      "id": "F-06",
      "severity": "P3",
      "status": "closed",
      "area": "closeout/evidence-bookkeeping",
      "issue": "Closeout completed after re-review: review.md written, manifest completed, task packet/EXECUTION_QUEUE/STATUS/TASK_INDEX updated, final closure gates re-run and recorded.",
      "files": [
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-batch/commands.json",
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-batch/summary.md",
        ".harness/tasks/2026-12-21-ops-cmdb-phase4-batch/manifest.json",
        "docs/harness/tasks/2026-12-21-ops-cmdb-phase4-batch.task.md",
        ".harness/STATUS.md",
        ".harness/TASK_INDEX.md"
      ]
    },
    {
      "id": "F-07",
      "severity": "P3",
      "status": "open",
      "area": "frontend/ui-polish",
      "issue": "Accepted cosmetic follow-up: 8-column batch command result table scrolls horizontally within modal at 1440; no page-level horizontal overflow.",
      "files": [
        "frontend/src/modules/business/cmdb/host/CmdbBatchCommandModal.tsx",
        "frontend/src/modules/business/cmdb/cmdb.css"
      ]
    },
    {
      "id": "F-08",
      "severity": "P3",
      "status": "closed",
      "area": "tests/assertion-strength",
      "issue": "Post-approval test split dropped envelope env.Code assertions (403 missing identity, 400 malformed/empty); restored wantCode table assertions and batch Go tests pass.",
      "files": ["backend/modules/business/cmdb/batch/handler_test.go"]
    }
  ],
  "verified": {
    "backendBatchOrchestration": {
      "status": "closed",
      "notes": "Input validation 1-20 unique positive hosts; command reuse 8KiB/NUL and timeout 30 default/1-60; worker=2 ordered; per-host isolation/stable error keys; cancellation; no command/output persistence or logging; delegates to existing command/inspection services."
    },
    "routesSecurity": {
      "status": "closed",
      "notes": "Reuses command-exec/inspect permissions only; requestlimits 64KiB/11m; metadata-only Audit with body-not-read test; SafeMetadata tenant/actor attribution; no migrations/permissions/menus/base changes."
    },
    "frontend": {
      "status": "closed",
      "notes": "Permission-gated batch actions; modals states/results/transient output/check snapshot; over-20 immediate error/disabled Run; hideChecks key; 665s timeout + skipErrorMessage; 5 locales 6163 keys 0 missing/extra; 1440/390 screenshots no overflow/raw keys."
    },
    "verification": {
      "status": "closed",
      "notes": "verify-slice 17/17 PASS after dedup refactor (unit 86 files/571 tests, smoke 18 passed, cmdb/... -race); shared/remoteaccess+cmdb -race; go build; golangci-lint 0 issues; isolated Docker 15/15 PASS; VITEST_MAX_WORKERS=4 and 60s smoke timeout documented."
    },
    "postApprovalRefactor": {
      "status": "closed",
      "notes": "Shared hostBatchController.ts/CmdbBatchModalParts.tsx extracted to eliminate modal duplication (SonarCloud new-code duplication); independent reviewer confirmed behavior-preserving with no P0/P1/P2; F-08 test assertion restored."
    }
  },
  "knownGaps": [
    "F-04 (P3): restricted-role host-list batch button hiding assertions and populated-output/check modal E2E accepted follow-up; covered by Docker API acceptance and helper/API unit tests.",
    "F-07 (P3): batch command result table horizontal scroll/wide columns accepted cosmetic follow-up.",
    "Pre-existing single-host command/inspection frontend APIs share the 10s Axios default timeout and global toast behavior; future shared-layer follow-up, out of batch scope.",
    "VITEST_MAX_WORKERS=4 required locally for two unrelated pre-existing timing-sensitive unit tests; documented transparently, no test config change.",
    "Script marketplace, command/inspection DSL, scheduled task center, Agent management, bastion replay, and Windows WinRM remain later Phase 4 phases out of scope."
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-21-ops-cmdb-phase4-batch/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-21-ops-cmdb-phase4-batch.task.md",
    "evidence": ".harness/evidence/2026-12-21-ops-cmdb-phase4-batch/commands.json",
    "reviewFile": ".harness/evidence/2026-12-21-ops-cmdb-phase4-batch/review.md",
    "summaryFile": ".harness/evidence/2026-12-21-ops-cmdb-phase4-batch/summary.md",
    "planRefs": [
      ".harness/tasks/2026-12-21-ops-cmdb-phase4-batch/plan.md",
      ".harness/tasks/2026-12-21-ops-cmdb-phase4-batch/EXECUTION_QUEUE.md"
    ],
    "changeRef": "none"
  }
}
```
