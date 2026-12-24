# 独立只读评审记录：2026-12-21-ops-cmdb-phase4-schedule

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d6768e480ffeXMibYbzHuMGwRl`）
- **评审方式**：两轮独立只读检查 `feat/ops-cmdb-phase4-schedule` 相对 main `d7c55b34e38d5af7e428e14626a8d419200a08a7` 的未提交改动、任务包、文档与测试；未修改/创建/删除文件、未提交/推送、未操作 Docker/数据库/外部网络，忽略两份未跟踪用户任务书。
- **首轮结论**：`changes requested`（4 个 P2、6 个 P3；无 P0/P1）。
- **复审结论**：`approved with documented P2 follow-up`（P2-1/P2-2/P2-3 与 P3-1/P3-3/P3-4/P3-5/P3-6 复核关闭；仅 P2-4 绿色完整 verify 与证据收口待完成，随后已补齐归档；P3-2/P3-7 作为已记录后续项保留）。
- **后续处置**：实现者修复全部 P2 与可处理 P3、补回归测试，生成绿色完整 `verify:slice` 报告（17/17 steps PASS、24/24 smoke、90 文件 587 用例、6388 i18n keys），完成 summary/commands/review 证据与收口门禁。

## 评审范围

- 后端 `backend/modules/business/cmdb/schedule/{model.go,dto.go,cron.go,service.go,worker.go,handler.go,cron_test.go,service_test.go,handler_test.go}`、`cmdb/script/dsl.go`、`cmdb/{module.go,remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,*_test.go}`、迁移 `000058_cmdb_schedule_center` 双副本。
- 前端 `frontend/src/modules/business/cmdb/schedule/{index.ts,api.ts,scheduleDsl.ts,CmdbScheduleList.tsx,CmdbScheduleFormModal.tsx,CmdbScheduleRunsModal.tsx}`、`script/CmdbScriptParamFields.tsx`（从运行弹窗提取复用）、`host/CmdbScriptRunModal.tsx`、`cmdb/index.ts`、`cmdb.css`、五语言模块 locale JSON + `src/i18n/resources/business/*.ts` fallback；单测 `scheduleDsl.test.ts`/`scheduleApi.test.ts`、smoke `cmdb-pages.spec.ts`。
- 文档与证据：`docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` #21、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` §5.4、`docs/reviews/cmdb/CMDB-PHASE4-SCHEDULE-CENTER-DESIGN.md`、任务包/manifest/evidence（`summary.md`、`commands.json`、`verify-slice-report.json`、`isolated-schedule-summary.json`、`ui/*.png`）。
- 边界：未修改 `pantheon-base`、`foundation-release.lock.json`、新增依赖或共享系统域逻辑；`backend/modules/system/iam/menu/business_overlay_component_registry.go` 仅追加 Ops overlay 组件白名单键 `business/cmdb/schedule/CmdbScheduleList`，已在任务包/manifest 声明例外；两份未跟踪用户任务书保持未跟踪/未暂存。

## 发现与处置

| 编号 | 级别 | 发现                                                                                                         | 处置                                                                                                                                                                      | 状态           |
| :--- | :--- | :----------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------- |
| P2-1 | P2   | 声明 `maxCronExprBytes` 但未强制；超长表达式可在 preview 通过而落库超出 `cron_expr VARCHAR(128)`             | `ParseCron` 强制规范化表达式 ≤128 字节，`digitsOnly` 拒绝带符号 token，补超长/签名/星号语义测试                                                                           | closed         |
| P2-2 | P2   | `finalizeRun` 更新 Run/Job 摘要未以租约 fencing 原子保护，陈旧执行者可能覆盖接管后的 `failed/leaseLost` 结果 | 事务内 `FOR UPDATE` 锁租约行校验 holder+version 后再写 Run/Job；陈旧分支不覆盖；`Delete` 锁序统一 lease→run→job；补 `TestScheduleFinalizeFencingDoesNotOverwriteTakeover` | closed         |
| P2-3 | P2   | 预览请求关闭/字段变更后加载态不复位且迟到响应可回填过期预览                                                  | `clearPreview` 中止并复位 preview/error/loading；关闭/打开均复位 loading；cron/时区/script 变更调用清理；过期参数键按 schema 过滤                                         | closed         |
| P2-4 | P2   | 旧 `verify-slice` 报告 `ok:false`，证据目录缺 summary/commands/review/verify 报告与截图                      | 修复 smoke `.last()` 定位器并重跑绿色完整 `verify-slice`（17/17 steps PASS、24/24 smoke、90 文件 587 用例、6388 i18n keys），归档报告/截图/summary/commands/review        | closed         |
| P3-1 | P3   | 启用按钮此前错误要求 `schedule:run`，与后端仅需 `schedule:update` + 脚本执行权限不一致                       | 启用门禁改为 `schedule:update` + `script:view` + 脚本类型执行权限；停用仅 `schedule:update`                                                                               | closed         |
| P3-2 | P3   | 主机候选仅加载首批 100 台（选择上限 20），无服务端分页搜索                                                   | 在 §21.4、验收记录与 summary 显式记录为已知范围缺口/后续优化，不阻断 20 台上限与 API 能力                                                                                 | open（已记录） |
| P3-3 | P3   | 编辑表单引用脚本 schema 变更后残留过期参数不可提交                                                           | `filterScriptParamsForValues` 在显示/校验/提交前过滤未声明键并补单测                                                                                                      | closed         |
| P3-4 | P3   | 空租约接管收敛 orphan `running` 时未同步耗时与 Job last_run 摘要                                             | `claimLease` 更新 orphan 耗时并写入最新 orphan 的 Job `last_run_*` 摘要，补测试断言                                                                                       | closed         |
| P3-5 | P3   | Create/Update 在检查 `script:view` 前查询脚本，可能区分存在/不存在                                           | 处理器先检查 `script:view`（403）再查询脚本，随后校验脚本类型执行权限                                                                                                     | closed         |
| P3-6 | P3   | cron 带符号 token、`*/1` 通配语义差异，缺少 DST 回退/并发 ProcessDue/超时取消测试                            | `digitsOnly` 拒绝签名；`*` 前缀 DOM/DOW 使用标准 AND 语义；补 DST 回退仅一次、并发 ProcessDue、run-now 超时/取消、fencing 等测试                                          | closed         |
| P3-7 | P3   | 极端 stale-fence 分支下 RunNow 内存响应仍带本地计算计数/逐主机结果（数据库/历史保持接管后的失败事实）        | 记录为可接受 P3 后续优化，不影响持久化/历史真实性与租约安全                                                                                                               | open（已记录） |

## 已验证的安全与质量要点

- **Cron/时区/预览**：仅 5 段最小语法，拒绝秒/宏/`L/W/#`/别名/`a/n`/签名/超 128 字节；显式 IANA 时区默认 UTC、拒绝 `Local`；DOM/DOW OR 与 `*` 前缀 AND 语义；DST 不存在时间跳过、重复时间只触发一次；服务端未来 5 次 RFC3339 预览。
- **租约 single-flight**：MySQL 条件领取、`lease_version` fencing、周期续租、失租取消执行 ctx、接管时 orphan running 收敛为 `failed/leaseLost` 并同步 Job last_run 摘要；`ProcessDue` 每任务重读时钟、批次 50、`skip` 合并错过点、`(job_id, fire_instance)` 幂等；租约占用返回 `busy`；`finalizeRun` 行锁 fencing 原子写；锁序与删除一致。
- **安全与数据边界**：脚本/主机/参数/租户隔离与 DataScope 校验；脚本执行委托既有 `command.Service.Execute`/`inspection.Service.RunCustom`，无原始输出/渲染命令/参数值/凭据/地址进入运行历史、日志或 Audit；全部 schedule 路由 metadata-only Audit + SafeMetadata；requestlimits 64 KiB/10 秒与 run-now 11 分钟；权限矩阵覆盖 `script:view` 与命令/巡检/租户巡检 DSL 额外 `command-exec`。
- **前端**：治理汇总/列表/搜索/筛选/CRUD/启停/立即执行/历史弹窗与逐主机结果、权限隐藏、运行中禁用重复提交与中止、预览防竞态/字段变更失效、过期参数键过滤、共享 `CmdbScriptParamFields` 复用；1440/390 无横向溢出、无原始 i18n key、控制台零错误。
- **迁移/同步/质量**：000058 双副本字节一致、overlay manifest 同步且不改共享系统域逻辑；五语言 6388 keys 0 missing/extra；后端 CGO `-race`、前端 type-check/lint/unit/build、完整 `verify:slice` 17/17、隔离 Linux 41/41、harness/overlay/drift/boundary/encoding/UI/GORM 门禁全绿。

## 复审结论

无未解决 P0/P1/P2 代码问题；首轮 4 个 P2 中 P2-1/P2-2/P2-3 已修复并复核，P2-4 绿色完整验证与证据收口补齐；P3 中除 P3-2（100 台主机候选上限）与 P3-7（极端 fencing 分支内存响应细节）作为已记录可接受后续项外均关闭。**Verdict: `approved`**。

## Machine Readable

```json
{
  "taskId": "2026-12-21-ops-cmdb-phase4-schedule",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d6768e480ffeXMibYbzHuMGwRl)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-21",
  "findings": [
    {
      "id": "P2-1",
      "severity": "P2",
      "status": "closed",
      "area": "backend/cron-validation",
      "issue": "ParseCron enforces normalized expression <=128 bytes and rejects signed/plus tokens; cron tests cover length, signs and wildcard semantics.",
      "files": [
        "backend/modules/business/cmdb/schedule/cron.go",
        "backend/modules/business/cmdb/schedule/cron_test.go"
      ]
    },
    {
      "id": "P2-2",
      "severity": "P2",
      "status": "closed",
      "area": "backend/lease-fencing",
      "issue": "finalizeRun locks the lease row FOR UPDATE, verifies holder and lease_version and writes run/job summary only when fenced; Delete shares lease->run->job lock order; stale finalize cannot overwrite takeover reconciliation; regression tests added.",
      "files": [
        "backend/modules/business/cmdb/schedule/worker.go",
        "backend/modules/business/cmdb/schedule/service.go",
        "backend/modules/business/cmdb/schedule/service_test.go"
      ]
    },
    {
      "id": "P2-3",
      "severity": "P2",
      "status": "closed",
      "area": "frontend/preview-and-params-race",
      "issue": "clearPreview aborts in-flight preview and resets loading/error state on field changes and close/open; script change clears preview; expired parameter snapshot keys are filtered before validation and payload.",
      "files": [
        "frontend/src/modules/business/cmdb/schedule/CmdbScheduleFormModal.tsx",
        "frontend/src/modules/business/cmdb/schedule/scheduleDsl.ts",
        "frontend/tests/unit/business/cmdb/scheduleDsl.test.ts"
      ]
    },
    {
      "id": "P2-4",
      "severity": "P2",
      "status": "closed",
      "area": "evidence/verification-closeout",
      "issue": "Regenerated green verify-slice report (17/17 steps PASS, 24/24 smoke, 90 files/587 tests, 6388 i18n keys, backend CGO -race PASS) and archived report, screenshots, summary, commands and review.",
      "files": [
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/verify-slice-report.json",
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/commands.json",
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/summary.md",
        ".harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/review.md",
        "docs/reviews/cmdb/CMDB-PHASE4-SCHEDULE-CENTER-DESIGN.md",
        "frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts"
      ]
    },
    {
      "id": "P3-1",
      "severity": "P3",
      "status": "closed",
      "area": "frontend/rbac-gating",
      "issue": "Enable button gating requires schedule:update + script:view + script kind execution permissions, without requiring schedule:run.",
      "files": [
        "frontend/src/modules/business/cmdb/schedule/CmdbScheduleList.tsx"
      ]
    },
    {
      "id": "P3-2",
      "severity": "P3",
      "status": "open",
      "area": "frontend/host-selection",
      "issue": "Documented limitation: form loads first 100 host candidates with selection capped at 20; larger inventories need API or future server-side paging/search.",
      "files": [
        "frontend/src/modules/business/cmdb/schedule/CmdbScheduleFormModal.tsx",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md",
        "docs/designs/BUSINESS_CMDB_MODULE_DESIGN.en.md"
      ]
    },
    {
      "id": "P3-3",
      "severity": "P3",
      "status": "closed",
      "area": "frontend/stale-params",
      "issue": "Expired parameter snapshot keys are filtered by current script schema before display, validation and submit; unit test added.",
      "files": [
        "frontend/src/modules/business/cmdb/schedule/CmdbScheduleFormModal.tsx",
        "frontend/src/modules/business/cmdb/schedule/scheduleDsl.ts",
        "frontend/tests/unit/business/cmdb/scheduleDsl.test.ts"
      ]
    },
    {
      "id": "P3-4",
      "severity": "P3",
      "status": "closed",
      "area": "backend/orphan-summary",
      "issue": "claimLease orphan reconciliation updates duration_ms and the latest orphan into the Job last_run_* summary; test asserts job summary.",
      "files": [
        "backend/modules/business/cmdb/schedule/worker.go",
        "backend/modules/business/cmdb/schedule/service_test.go"
      ]
    },
    {
      "id": "P3-5",
      "severity": "P3",
      "status": "closed",
      "area": "backend/auth-ordering",
      "issue": "Create/Update handlers check script:view before looking up the referenced script; execution permissions still checked afterwards.",
      "files": ["backend/modules/business/cmdb/schedule/handler.go"]
    },
    {
      "id": "P3-6",
      "severity": "P3",
      "status": "closed",
      "area": "backend/cron-edges-and-tests",
      "issue": "Rejects signed tokens; treats *-prefixed DOM/DOW (including */1) with standard wildcard AND semantics; adds DST fall-back-once, concurrent ProcessDue and run-now timeout/cancel tests.",
      "files": [
        "backend/modules/business/cmdb/schedule/cron.go",
        "backend/modules/business/cmdb/schedule/cron_test.go",
        "backend/modules/business/cmdb/schedule/service_test.go"
      ]
    },
    {
      "id": "P3-7",
      "severity": "P3",
      "status": "open",
      "area": "backend/fencing-response",
      "issue": "Accepted P3 follow-up: in the extreme stale-fence branch RunNow in-memory response may retain locally computed counts/host results while persisted run/job remain the takeover failed/leaseLost facts.",
      "files": ["backend/modules/business/cmdb/schedule/worker.go"]
    }
  ],
  "verified": {
    "cronTimezonePreview": {
      "status": "closed",
      "notes": "Minimal 5-field grammar, 128-byte cap, signed token rejection, explicit IANA timezone, DOM/DOW OR and star-prefix AND semantics, DST skip and fall-back-once, server-side 5-fire preview verified with tests."
    },
    "leaseSingleFlight": {
      "status": "closed",
      "notes": "Conditional MySQL claim, lease_version fencing, renewal, lease-loss cancellation, orphan reconciliation with job summary, atomic finalize locking, skip-misfire cursor, idempotent fire keys, busy response and concurrent ProcessDue tests verified."
    },
    "authorizationAndDataBoundary": {
      "status": "closed",
      "notes": "Tenant/DataScope/script/host checks, script:view-first auth ordering, handler execution permission matrix, metadata-only history/audit, 64 KiB and 11-minute requestlimits, no raw output/params/credentials/addresses persisted."
    },
    "frontend": {
      "status": "closed",
      "notes": "List/form/preview/history modal states, permission gating, abort/stale-preview protection, filtered expired params, shared param fields, 1440/390 no overflow and no raw i18n keys; unit tests 90 files/587 total."
    },
    "migrationAndSync": {
      "status": "closed",
      "notes": "000058 dual copies byte-identical, overlay manifest updated, permissions/menus/zh-CN and en-US seeds and 5-locale resources/fallback synchronized; only allowlisted Ops overlay registry key appended; no pantheon-base changes."
    },
    "verification": {
      "status": "closed",
      "notes": "verify-slice local cmdb 17/17 steps PASS (ok:true), smoke 24/24 passed 3.9m, i18n 5 locales 6388 keys 0 missing/extra, backend CGO -race PASS, go build ./... PASS, golangci-lint 0 issues, isolated Docker Linux acceptance 41/41 PASS, harness/overlay/drift/boundary/encoding/UI/GORM gates PASS."
    }
  },
  "knownGaps": [
    "P3-2: frontend schedule form loads the first 100 host candidates (selection capped at 20); larger inventories require API or future server-side paging/search.",
    "P3-7: extreme stale-fence RunNow in-memory response may carry local counts/results while persisted run/job retain takeover failed/leaseLost state.",
    "Isolated Docker Linux acceptance uses a dedicated container image and does not replace production network or Windows validation.",
    "Agent management (Stage 4), bastion recording/replay (Stage 5, requires terminal-content persistence/encryption/retention policy decision) and Windows WinRM (Stage 6, requires Windows target and dependency confirmation) remain later independent phases."
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-21-ops-cmdb-phase4-schedule.task.md",
    "evidence": ".harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/commands.json",
    "reviewFile": ".harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/review.md",
    "summaryFile": ".harness/evidence/2026-12-21-ops-cmdb-phase4-schedule/summary.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/plan.md",
      ".harness/tasks/2026-12-21-ops-cmdb-phase4-schedule/EXECUTION_QUEUE.md"
    ]
  }
}
```
