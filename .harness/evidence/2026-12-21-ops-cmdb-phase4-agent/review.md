# 独立只读评审记录：2026-12-21-ops-cmdb-phase4-agent

- **评审者**：Independent read-only reviewer subagent（general agent，session `ses_d66f42dbdffeJZPOs1ZC3Agd5n`）
- **评审方式**：独立只读检查 `feat/ops-cmdb-phase4-agent` 相对 main `0e10578806b85f44d4d976fb4868be2af2b5b68f` 的改动、任务包、文档、测试与设计记录；未修改/创建/删除文件、未提交/推送、未操作 Docker/数据库/外部网络，忽略两份未跟踪用户任务书。
- **评审结论**：`approved with documented follow-up`，无 P0/P1/P2 缺陷；仅有 7 项 P3 低风险/边角 follow-up（见下表）。`verify:slice`、最终证据归档与 overlay 报告刷新属于收口步骤，评审者确认非代码缺陷；收口补齐后最终 verdict 保持 `approved`。
- **后续处置**：实现者在收口阶段保持代码与评审范围一致，补齐完整 `verify:slice` 证据、脱敏隔离验收证据、5 张 UI 截图与 overlay 报告；P3 项作为已记录后续项保留，不阻断本阶段交付。

## 评审范围

- 后端 `backend/modules/business/cmdb/agent/{model.go,token.go,dto.go,service.go,handler.go,service_test.go,handler_test.go}`、`cmdb/host/{host_service.go,host_agent_test.go}`（`ApplyAgentReportTx`）、迁移 `000059_cmdb_agent_management` 双副本。
- CMDB 接线：`backend/modules/business/cmdb/{remote_access.go,permission_routes.go,request_limits.go,remote_audit.go,module.go,*_test.go}`、`business-overlay.json`、组件白名单 `backend/modules/system/iam/menu/business_overlay_component_registry.go`（仅追加 `business/cmdb/agent/CmdbAgentList` 键）。
- 前端 `frontend/src/modules/business/cmdb/agent/*`、`cmdb/{index.ts,cmdb.css,locales/*.json}`、`src/i18n/resources/business/*.ts`、`businessOverlayComponentRegistry.ts`、单测 `agentDsl`/`agentApi` 与 smoke `tests/smoke/business/cmdb/cmdb-pages.spec.ts`。
- 文档：`docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` #22、`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` §5.5、`docs/reviews/cmdb/CMDB-PHASE4-AGENT-MANAGEMENT-DESIGN.md`、任务包/manifest/evidence。
- 边界：未修改 `pantheon-base`、`foundation-release.lock.json`、共享系统域逻辑或新增依赖；未提交未跟踪用户任务书。

## 发现与处置

| 编号 | 级别 | 发现                                                                                                                                           | 处置                                                                                                               | 状态           |
| :--- | :--- | :--------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- | :------------- |
| P3-1 | P3   | `Update`/`SetState` 以 `RowsAffected != 1` 判 `notFound`；MySQL 默认 changed-rows 下同值同毫秒幂等更新可能返回虚假 404                         | 记录为后续优化；常规更新会改变 `updated_at`，UI 路径不受阻断                                                       | open（已记录） |
| P3-2 | P3   | 并发改绑与上报竞争时，成功响应里的 `hostId` 来自事务前读取，可能短暂与提交后的主机名/状态不一致                                                | 事务内锁定并更新的是最新绑定主机；响应字段同步作为后续优化                                                         | open（已记录） |
| P3-3 | P3   | 多字节主机名/OS 文本在 Agent 侧按 rune、host 校验按 byte 计长；33–128 rune 多字节值可能落到 `common.param_invalid` 而非统一 `reportInvalid`    | 仍为 400 且不写库；后续对齐 byte/rune 边界或统一映射                                                               | open（已记录） |
| P3-4 | P3   | 上报 payload 的数值字段非指针，缺失时解码为 0；未知 JSON 字段被忽略                                                                            | 不绕过字段白名单、不写受保护字段；后续可改为必填指针并用 `DisallowUnknownFields` 增强严格性                        | open（已记录） |
| P3-5 | P3   | 上报显式替换 `installedComponents` 时仅保留 name/version，会清除同名既有组件的部署来源（`deployedAt`/`deployTaskId` 等）                       | 替换语义与只读上报边界已实现并测试；后续按 name 合并保留部署溯源                                                   | open（已记录） |
| P3-6 | P3   | `agentTokenHint` 对异常短输入的兜底会返回原始输入（固定 32 字节生成器下不可达）                                                                | 固定生成器不会触达；后续统一改为仅前缀/空提示以防重构误用                                                          | open（已记录） |
| P3-7 | P3   | 测试补充项：`Update` 缺 `host:view` 反例、`Report` 与 `Rotate/SetState/Delete` 并发锁竞争用例、smoke `toContainText('1')` 辨识度、390 弹窗截图 | 现有 service/handler/smoke/隔离验收已覆盖核心权限、密钥失效与 390 列表无溢出；并发锁与补充断言语义作为后续测试增强 | open（已记录） |

## 已验证的安全与质量要点

- **令牌/凭据**：32 字节 `crypto/rand` + `pantheon_ca_` 前缀；数据库仅存 SHA-256 hex 与 23 字符前后缀提示；`TokenHash` JSON 隐藏；明文仅创建/轮换响应一次返回；列表/详情/错误/Audit 均无明文或哈希；前端令牌只存在于一次性弹窗本地状态，关闭即清空，不落 localStorage。
- **令牌失效**：轮换立即改哈希；删除硬删除；禁用同时在 `AuthenticateReportToken` 与事务锁定行拒绝；service/handler/smoke/隔离验收均有覆盖。
- **上报认证与边界**：路由挂在 `/api/v1` 根组，位于用户会话/RBAC/DataScope 组之外；Bearer 认证；全局 CSRF 双提交生效；deny-all checker 测试证明不依赖 RBAC；禁用返回 403 `business.cmdb.agent.disabled`，未知/轮换/删除返回 401 `business.cmdb.agent.unauthorized`。
- **上报写入**：单事务内先 `FOR UPDATE` 锁有效 Agent 行，再 `ApplyAgentReportTx` 锁租户主机；回滚测试覆盖；仅写 OS/版本/CPU/内存/磁盘/可选主机名/可选组件及 connectivity/observedAt/state_version/status/updated_by/updated_at；标签、归属、生命周期、凭据、IP/端口、来源、业务域/部门保持不变；退役/删除/跨租户主机拒绝。
- **校验与隔离**：名称唯一、一主机一 Agent（DB + 预检）、控制字符拒绝、100 rune 上限；主机存在/租户/DataScope/未退役校验；全部管理操作跨租户 notFound；上报 payload 边界、组件数量/唯一性、负值/非有限值拒绝。
- **限制与 Audit**：8 条路由注册 64 KiB/10 秒（写/上报）与 10 秒 GET/DELETE；全部注册 metadata-only Audit；管理路由 `SafeMetadata` 租户/操作者，上报路由租户来自令牌（actor=0）；专项测试证明 Audit 中间件读取 0 字节请求体且不落令牌/请求体。
- **权限/接线**：4 个权限绑定 7 条管理路由；上报路由不绑定 RBAC；创建/更新额外校验 `host:view`；seed 计数与路由覆盖测试已更新；菜单/组件键在两端白名单注册；无 Base/共享系统域逻辑改动（仅追加允许的组件键）。
- **Schema/i18n/文档**：000059 双副本逐字节一致；`business-overlay.json businessMigrations` 已更新；五语言 locale JSON 与 TS fallback 的 Agent key 集合/值一致；后端 zh-CN/en-US seed 覆盖菜单/权限；设计文档与错误附录中英文同步。
- **前端**：权限门控（`view/create/update/delete` + 创建/编辑需 `host:view`）、forbidden 状态、一次性令牌弹窗、重名/绑定冲突错误 key 展示、smoke 控制台零错误断言、1440/390 列表无横向溢出与响应式 CSS 收敛。

## 复审结论

无未解决 P0/P1/P2 代码/安全/边界缺陷；P3-1..P3-7 均为边角/后续增强并已显式记录。收口补齐完整 `verify:slice`、隔离真实验收摘要、5 张截图、`commands.json`、`summary.md` 与 overlay 报告后，**Verdict: `approved`**。

## Machine Readable

```json
{
  "taskId": "2026-12-21-ops-cmdb-phase4-agent",
  "reviewer": "Independent read-only reviewer subagent (general agent, session ses_d66f42dbdffeJZPOs1ZC3Agd5n)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "independent-read-only-subagent-review",
  "reviewedAt": "2026-12-21",
  "findings": [
    {
      "id": "P3-1",
      "severity": "P3",
      "status": "open",
      "area": "backend/idempotent-update",
      "issue": "Accepted P3 follow-up: Update/SetState treat RowsAffected != 1 as notFound; under MySQL changed-rows semantics a same-value update within the same millisecond could return a false 404.",
      "files": ["backend/modules/business/cmdb/agent/service.go"]
    },
    {
      "id": "P3-2",
      "severity": "P3",
      "status": "open",
      "area": "backend/report-concurrency-response",
      "issue": "Accepted P3 follow-up: a success report result carries HostID from the pre-transaction lookup; a concurrent admin rebind can briefly make response hostId differ from the committed hostname/status.",
      "files": ["backend/modules/business/cmdb/agent/service.go"]
    },
    {
      "id": "P3-3",
      "severity": "P3",
      "status": "open",
      "area": "backend/report-multibyte-length",
      "issue": "Accepted P3 follow-up: Agent report validation counts runes while reused host validation counts bytes, so multi-byte lengths in the middle range return common.param_invalid instead of business.cmdb.agent.reportInvalid (still HTTP 400, no mutation).",
      "files": [
        "backend/modules/business/cmdb/agent/service.go",
        "backend/modules/business/cmdb/host/host_validation.go",
        "backend/modules/business/cmdb/host/host_service.go"
      ]
    },
    {
      "id": "P3-4",
      "severity": "P3",
      "status": "open",
      "area": "backend/report-payload-strictness",
      "issue": "Accepted P3 follow-up: report numeric fields decode as zero when omitted and unknown JSON fields are ignored; protected fields remain unwritable and the allowlist is enforced.",
      "files": [
        "backend/modules/business/cmdb/agent/dto.go",
        "backend/modules/business/cmdb/agent/service.go",
        "backend/modules/business/cmdb/agent/handler.go"
      ]
    },
    {
      "id": "P3-5",
      "severity": "P3",
      "status": "open",
      "area": "backend/component-provenance",
      "issue": "Accepted P3 follow-up: replacing installedComponents from an agent report keeps only name/version and clears deploy provenance fields on matching existing components.",
      "files": ["backend/modules/business/cmdb/host/host_service.go"]
    },
    {
      "id": "P3-6",
      "severity": "P3",
      "status": "open",
      "area": "backend/token-hint-fallback",
      "issue": "Accepted P3 follow-up: agentTokenHint returns raw input for abnormally short strings; unreachable with the fixed 32-byte generator but should never echo raw input.",
      "files": ["backend/modules/business/cmdb/agent/token.go"]
    },
    {
      "id": "P3-7",
      "severity": "P3",
      "status": "open",
      "area": "tests/coverage-gaps",
      "issue": "Accepted P3 follow-up: add Update host:view denial, concurrent Report vs Rotate/SetState/Delete lock contention, more discriminating smoke report-count assertion, and 390 modal screenshots.",
      "files": [
        "backend/modules/business/cmdb/agent/handler_test.go",
        "backend/modules/business/cmdb/agent/service_test.go",
        "frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts"
      ]
    }
  ],
  "verified": {
    "tokenLifecycle": {
      "status": "closed",
      "notes": "32-byte crypto/rand token, SHA-256 hash + hint only, one-time create/rotate return, immediate rotate/disable/delete invalidation, no secret in list/detail/errors/Audit/localStorage."
    },
    "reportAuthenticationAndBoundary": {
      "status": "closed",
      "notes": "Root-group report endpoint outside session/RBAC, Bearer auth + global CSRF double-submit, disabled 403 / unauthorized 401, transactional FOR UPDATE agent+host update via ApplyAgentReportTx, allowlisted fields only and protected host fields preserved."
    },
    "validationAndIsolation": {
      "status": "closed",
      "notes": "Tenant/DataScope host binding, unique name and one-agent-per-host, retired/deleted/cross-tenant rejection, payload bounds/component uniqueness/negative and non-finite rejection."
    },
    "limitsAuditAndPermissions": {
      "status": "closed",
      "notes": "All 8 routes metadata-only Audit and 64 KiB/10s limits, SafeMetadata tenant/actor attribution with token-derived tenant on report, 4 permissions bound to 7 management routes, extra host:view on create/update, no Base/shared system-domain logic changes."
    },
    "frontend": {
      "status": "closed",
      "notes": "Permission-gated list/form/token/guide modals, one-time token display, error key handling, 1440/390 list no overflow, no raw i18n keys, smoke console-error assertions."
    },
    "migrationAndSync": {
      "status": "closed",
      "notes": "000059 dual copies byte-identical, overlay migration manifest updated, menu/component keys in both allowlists, 5-locale locale/fallback and backend zh-CN/en-US seeds synchronized, design docs/error appendix bilingual."
    },
    "verification": {
      "status": "closed",
      "notes": "See verify-slice-report.json, isolated-agent-summary.json, commands.json and summary.md for final closed-out evidence."
    }
  },
  "knownGaps": [
    "P3-1..P3-7: low-severity backend edge enhancements and test strengthening listed above, explicitly recorded as accepted follow-ups.",
    "Agent form host candidates load the first 100 hosts; larger inventories require the host page or API binding (documented limitation).",
    "Bastion recording/replay (Stage 5, requires terminal-content persistence/encryption/retention policy decision) and Windows WinRM (Stage 6, requires Windows target and dependency confirmation) remain later independent phases."
  ],
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-21-ops-cmdb-phase4-agent/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-21-ops-cmdb-phase4-agent.task.md",
    "evidence": ".harness/evidence/2026-12-21-ops-cmdb-phase4-agent/commands.json",
    "reviewFile": ".harness/evidence/2026-12-21-ops-cmdb-phase4-agent/review.md",
    "summaryFile": ".harness/evidence/2026-12-21-ops-cmdb-phase4-agent/summary.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-21-ops-cmdb-phase4-agent/plan.md",
      ".harness/tasks/2026-12-21-ops-cmdb-phase4-agent/EXECUTION_QUEUE.md"
    ]
  }
}
```
