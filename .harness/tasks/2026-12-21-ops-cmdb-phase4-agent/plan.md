# 2026-12-21-ops-cmdb-phase4-agent 执行计划

## 目标

交付 CMDB Phase 4 第四批：Agent 管理。租户级 Agent 注册、主机绑定、令牌签发/轮换/启停/删除；主机侧 Agent 以 Bearer Token 单向只读上报配置与连通性，前端治理页面、一次性令牌与接入说明、五语言与真实运行态验收。

## 阶段 0 审查结论

- 现有 `cmdb/host` 已拥有主机模型、校验、状态机（`hostStatusFromState`）与连通性观测字段；Agent 上报更新主机配置/连通性应在 host 包最小事务方法内完成，不复制状态逻辑或暴露通用更新。
- 现有 `TenantScopedBusinessGroup` 仅接受用户会话 token；机器上报需要独立的 Token 认证路由，挂载于 `opsinit` 传入的 `/api/v1` 根组 `/business/cmdb/agent/report`，不进入用户会话/RBAC 组；仍需注册 metadata-only Audit、requestlimits，并满足 Base 全局 CSRF 双提交（`X-CSRF-Token` + `pantheon_csrf_token` cookie）。
- 明文令牌只显示一次，数据库仅存 SHA-256 哈希与短提示；令牌查找 + 事务锁行 + 主机更新 + 上报元数据同一事务，轮换/禁用/删除后旧令牌立即失效。
- 新表迁移 000059（双副本 + overlay manifest）；新增权限/菜单/组件白名单/i18n/requestlimits/Audit；不修改 Base 或共享系统域逻辑。

## 垂直切片

1. **后端 `cmdb/agent`**：`model.go`（Agent 表模型/状态/边界）、`token.go`（安全随机令牌/哈希/提示）、`dto.go`、`service.go`（CRUD/主机绑定校验/名称与主机唯一/令牌轮换/状态/删除/Token 上报校验与事务）、`handler.go`（管理 REST + Token 上报、错误映射、Audit 归因）及单测。
2. **`host` 包最小扩展**：`ApplyAgentReportTx` 在调用方事务内按租户校验/更新绑定主机字段与连通性、状态版本，并复用 `hostStatusFromState`；补 host 包单测。
3. **接线**：迁移 `000059_cmdb_agent_management` 双副本 + `business-overlay.json`；`permission_routes.go` 新权限/路由绑定；`request_limits.go` 管理/上报 64 KiB/10 秒与 GET 10 秒；`remote_audit.go` metadata-only 全部 Agent 路由；`module.go` 菜单/权限/seed；Ops overlay 组件白名单与前端注册表。
4. **前端**：`cmdb/agent/{api.ts,agentDsl.ts,CmdbAgentList.tsx,CmdbAgentFormModal.tsx,CmdbAgentTokenModal.tsx,index.ts}`；治理汇总/筛选/表格/健康度/创建编辑/一次性令牌与接入说明弹窗/轮换/启停/删除/权限隐藏；五语言 locale/fallback；1440/390。
5. **测试/验收**：后端 service/handler/Audit/limits/route/seed/host 测试；前端 `agentDsl`/`agentApi` 单测；真实后端 smoke 扩展（Agent CRUD/令牌仅一次/真实上报更新主机/禁用/轮换/删除/受限角色只读/390/console error）；本地隔离真实 API 上报验收（Bearer/CSRF/跨租户/旧令牌失效/Audit 无 body）；文档/证据/独立只读评审/PR/CI 收口。

## 安全与边界

- 令牌：`pantheon_ca_` + 32 字节随机 base64url；仅存 SHA-256 十六进制哈希 + 短提示；列表/详情绝不回显；创建/轮换仅响应一次明文；日志/Audit/错误不含 token。
- 上报：独立 `/api/v1/business/cmdb/agent/report`，`Authorization: Bearer` + 全局 CSRF 双提交；禁用 403、未知/轮换/删除 401；payload 严格校验（≤64 KiB、组件≤100 名称唯一、字段范围与长度）；同事务锁定有效令牌行 + 更新绑定主机 + 更新 Agent 上报元数据；只写允许配置字段与 reachable/observedAt/version/status，不写标签/归属/生命周期/凭据/IP/来源。
- 管理：租户隔离、名称租户内唯一、一主机一 Agent、主机存在且未退役；创建/更新额外要求 host:view；全部管理路由 metadata-only Audit + SafeMetadata；跨租户 notFound。
- 不修改 `pantheon-base`、`foundation-release.lock.json`、共享系统域逻辑；不提交未跟踪用户任务书。

## 验证命令

- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/shared/remoteaccess ./modules/business/cmdb/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/shared/remoteaccess/... ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npm run lint && npx vitest run tests/unit/business/cmdb && npm run build`
- `$env:VITEST_MAX_WORKERS='4'; node scripts/verify-slice.mjs --infra local --scope cmdb --report .tmp/verify-slice-cmdb-phase4-agent.json`
- `node .tmp/isolated-agent-acceptance.mjs`（本地真实后端/隔离数据库 Agent 令牌与上报验收）
- Harness intake/task-packet/evidence/review/task-index/docs-frontmatter/overlay/shared-drift/inheritance/method/boundaries/permission/UI/structure/ui-quality/gorm/encoding/menu-contract
