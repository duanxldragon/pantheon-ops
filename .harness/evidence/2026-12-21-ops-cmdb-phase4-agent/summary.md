# 2026-12-21-ops-cmdb-phase4-agent 收口总结

## 范围与边界

交付 CMDB Phase 4 第四批：Agent 管理。新增租户级 Agent 治理（注册/绑定主机/一次性令牌签发与轮换/启停/编辑/删除）与独立 Bearer Token + CSRF 双提交的单向只读上报端点；令牌仅存 SHA-256 哈希与短提示，创建/轮换仅返回一次明文；上报事务内锁定有效 Agent 行并复用 `host.ApplyAgentReportTx` 更新绑定主机允许配置字段、连通性与状态版本。未修改 `pantheon-base`、`foundation-release.lock.json` 或共享系统域逻辑；未提交两份未跟踪用户任务书。

说明：为满足菜单契约，追加了 Ops business overlay 白名单文件 `backend/modules/system/iam/menu/business_overlay_component_registry.go` 的一个业务组件键（`business/cmdb/agent/CmdbAgentList`）；该文件是 Ops overlay 扩展点，不属于共享系统域逻辑，亦未修改 `pantheon-base`。

## 实现摘要

- **后端 `cmdb/agent`**：
  - `model.go` / `token.go` / `dto.go`：单表 `biz_cmdb_agent`（租户/主机绑定、名称、令牌哈希+短提示、状态 active/disabled、最近上报/Agent 版本/上报次数、操作者与时间）；`pantheon_ca_` + 32 字节 `crypto/rand` base64url 令牌，仅存 SHA-256 十六进制哈希与 23 字符前后缀提示，明文仅创建/轮换响应返回一次。
  - `service.go`：租户级 CRUD、名称租户内唯一、一主机一 Agent（DB + 预检）、主机存在/租户/DataScope/未退役校验、控制字符与长度校验、启停/轮换/删除；Token 上报认证（禁用 403、未知/轮换/删除 401）、严格 payload 校验（64 KiB、组件≤100 且名称唯一、负值/非有限值拒绝）、单事务 `FOR UPDATE` 锁定 Agent 后复用 host 事务更新主机并更新上报元数据；跨租户不可见（notFound）。
  - `handler.go`：`/agents` GET/POST、`/agents/:id` GET/PUT/DELETE、`/agents/:id/state` PATCH、`/agents/:id/rotate` POST 与根组 `/business/cmdb/agent/report` POST；创建/更新额外校验 `host:view`；错误 key 稳定映射；管理路由 metadata-only Audit + SafeMetadata（租户/操作者），上报路由 metadata-only Audit（租户来自令牌、actor=0）且不读取请求体。
  - 测试：`service_test.go`、`handler_test.go`、`host/host_agent_test.go` 覆盖 CRUD/校验/租户隔离/令牌一次性与哈希/轮换启停删除失效/上报字段白名单与受保护字段保留/跨租户/事务回滚/权限矩阵/Audit 无 body。
- **host 包最小扩展**：`ApplyAgentReportTx` 在调用方事务内按租户更新绑定主机允许字段（OS/版本/CPU/内存/磁盘/可选主机名/组件）、`reachable`/`observedAt`/递增 `state_version`，复用 `hostStatusFromState` 与既有校验；不修改标签/归属/生命周期/凭据/IP/来源。
- **迁移与接线**：`000059_cmdb_agent_management` 双副本（`backend/modules/business/cmdb/migrations` 与 `backend/pkg/database/migrations`）并同步 `business-overlay.json businessMigrations`；`permission_routes.go` 新增 `agent:view/create/update/delete` 并绑定 7 条管理路由（上报路由不绑定 RBAC）；`request_limits.go` 注册写/上报 64 KiB/10 秒与 GET/DELETE 10 秒；`remote_audit.go` 注册 8 条路由 metadata-only Audit；`module.go` 新增菜单 `/business/cmdb/agent`（`desktop` 图标）、权限/动作与中英文 seed；Ops overlay 组件白名单与前端注册表同步。
- **前端**：
  - `agent/{api.ts,agentDsl.ts,index.ts}`：类型/规范化/状态与健康度派生/草稿校验/过期参数过滤；API 显式超时与错误 key 解析。
  - `CmdbAgentList.tsx`：治理汇总/指标/侧栏、关键词+状态筛选、标准操作条、表格（名称/绑定主机/启用状态/上报健康度/最近上报/次数/版本/令牌提示）、创建/编辑/轮换令牌/启停/删除/接入说明按权限显隐，防重复提交与结果错配，forbidden/空/错误/重试状态。
  - `CmdbAgentFormModal.tsx`：名称+主机候选（首 100 台）、校验与权限门控。
  - `CmdbAgentTokenModal.tsx`：创建/轮换成功后一次性令牌展示（告警仅显示一次、复制、上报端点/headers/CSRF 双提交与 payload 接入说明，不落 localStorage）。
  - 五语言模块 locale 与 `frontend/src/i18n/resources/business/*.ts` fallback 同步；`cmdb/index.ts` 路由/菜单/权限；1440/390 无横向溢出、无原始 i18n key、控制台零错误。
- **文档**：`docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增 #22 并更新延期列表；`docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` 新增 §5.5 Agent 错误 key；新增 `docs/reviews/cmdb/CMDB-PHASE4-AGENT-MANAGEMENT-DESIGN.md`。

## 验证证据

- **完整切片**：`node .tmp/run-verify-slice.cjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-agent.json` **17/17 steps PASS**（`ok:true`）：静态/边界/overlay/UI contract/GORM；前端 type-check/lint/i18n audit（5 语言 **6500 keys，0 missing/extra**）/unit **92 文件 593 用例**/build；后端 `cmdb/...` CGO `-race`；后端 build-server；真实后端 Playwright CMDB smoke **26/26 passed (3.0m)**（含 Agent 创建/一次性令牌弹窗/真实 Bearer+CSRF 上报更新主机/轮换/禁用/启用/编辑/删除闭环与受限角色只读，均断言控制台无错误；归档 5 张截图）。报告归档 `verify-slice-report.json`，`commands.json` 记录完整。
- **后端定向与构建**：`go build ./...` PASS；`go test -race -count=1 -p 1 -timeout 300s ./modules/business/shared/remoteaccess` PASS；`golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...` **0 issues**（本轮修复一处 `recordingRequestContext` 参数顺序 revive 问题）；修复后 `cmdb/agent` 与 `cmdb/webshell` CGO `-race` 定向测试均 PASS。
- **本地隔离真实 API 验收**：`node .tmp/isolated-agent-acceptance.mjs`（使用当前代码重建的 `.tmp/live-server-phase4-agent.exe`）**41/41 checks PASS**（`ISOLATED_AGENT_ACCEPTANCE_OK`）：真实隔离栈启动/登录/主机分配与退役、创建校验与一次性令牌、重名/重复主机拒绝、列表/详情不回显密钥、上报缺失/不匹配 CSRF 403、缺失/未知/已删除/已轮换令牌 401、禁用 403、合法上报 200 且主机配置与连通性更新/受保护字段保留/Audit 无 body、非法 payload 400 且不写主机、启停/轮换/更新/删除与清理；脱敏摘要归档 `isolated-agent-summary.json`，脚本归档 `isolated-agent-acceptance.mjs`。
- **独立只读评审**：`review.md` 最终 verdict `approved`，无未解决 P0/P1/P2；其余 7 项 P3 边角/后续增强已显式记录。
- **静态/收口门禁**：harness intake/task packet/evidence/review/task index、docs-frontmatter、business-overlay、shared-drift、inheritance-contract、method-consumption、boundaries、business-boundaries、harness-permission-contract、business-ui-contract、structure、ui-quality-gate、gorm-sql-literal、encoding、generated-modules 与 menu-contract 全部通过；overlay 报告刷新后 ownedFiles 覆盖恢复后的业务文件与新证据。详见 `commands.json`。

## 已知缺口与后续

- P3-1..P3-7（已记录，均在 `review.md`）：同值同毫秒更新的 RowsAffected 404 边界、并发改绑时响应 hostId 可能短暂滞后、多字节长度错误 key 统一、上报数值必填/未知字段严格性、组件替换保留部署溯源、异常短令牌提示兜底、测试增强项。
- Agent 表单主机候选加载首批 100 台，更大清单需通过主机页/API 绑定（已记录限制）。
- 堡垒机录屏回放（Stage 5，需先明确终端内容持久化/加密/保留策略）与 Windows WinRM（Stage 6，需 Windows 靶机与依赖确认）为后续独立阶段。
- 本地隔离验收使用专用容器镜像，不替代后续阶段生产网络或 Windows 真机验收。
