---
title: CMDB Phase 4 第四批（Agent 管理）设计与验收记录
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-21
---

# CMDB Phase 4 第四批：Agent 管理

## 1. 目标与边界

交付 CMDB Phase 4 第四批：Agent 管理。租户级 Agent 绑定主机并签发一次性令牌，主机侧 Agent 通过 Token 认证的单向只读上报端点推送主机配置与连通性观测；管理端提供 Agent CRUD、启停、令牌轮换与接入说明。仅沉淀 `business/cmdb/agent` 与 `host` 包最小事务方法，不修改 `pantheon-base` 或共享系统域逻辑；堡垒机录屏回放与 Windows WinRM 仍为后续独立阶段。

## 2. 阶段 0 审查与设计决策

- **主机状态边界**：现有 `host.Host` 已有 OS/版本/CPU/内存/磁盘/已装组件与 `connectivity_state`/`connectivity_observed_at`/`state_version` 字段，`hostStatusFromState` 统一计算生命周期+连通性状态。Agent 上报只调用 host 包最小事务方法 `ApplyAgentReportTx`，复用既有校验与状态计算，不复制/绕过主机状态机。
- **机器认证独立于用户会话**：`TenantScopedBusinessGroup` 面向用户会话/RBAC；Agent 上报需要每个 Agent 独立高熵 Bearer Token，挂载在 `opsinit` 传入的 `/api/v1` 根组下 `POST /api/v1/business/cmdb/agent/report`，不在用户鉴权/DataScope 组内，但注册 requestlimits 与 metadata-only Audit。Base 全局 CSRF 中间件仍生效，因此机器客户端同时发送匹配的 `X-CSRF-Token` 与 `pantheon_csrf_token` cookie（无用户会话依赖）。
- **令牌只存哈希**：`pantheon_ca_` + 32 字节 crypto/rand base64url；数据库仅存 SHA-256 十六进制哈希与短提示（前后缀）；创建/轮换响应仅一次返回明文；列表/详情/Audit/日志/错误 no token/hash。查找令牌用哈希唯一索引；上报事务内 `FOR UPDATE` 锁定 `id + token_hash + status=active` 行，防轮换/禁用/删除竞争。
- **租户与主机绑定**：名称租户内唯一（≤100 rune、拒绝控制字符）；每租户每主机最多一个 Agent；主机必须属于当前租户、未删除、未退役。创建/更新处理器在路由权限外额外要求 `business:cmdb:host:view`；轮换/状态仅需 `agent:update`，删除需 `agent:delete`，查看需 `agent:view`。
- **上报写入边界**：payload 仅允许 `agentVersion`（可选）、`hostname`（可选）、`os`、`osVersion`、`cpuCores`、`memoryGb`、`diskGb`、`installedComponents`（可选，≤100 项且名称唯一，仅 name/version）。服务端 UTC 时间作为观测时间，不信任客户端时间；只更新允许配置字段、`connectivity_state=reachable`、`connectivity_observed_at`、`state_version+1`、`updated_by=agent:<id>` 与按生命周期计算的 `status`；不修改标签、业务域、负责部门、凭据、生命周期、IP/SSH 端口、`source_type`。
- **数据与迁移**：迁移 `000059_cmdb_agent_management` 创建 `biz_cmdb_agent`（`tenant_id`、`name`、`host_id`、`token_hash`、`token_hint`、`status`、`last_report_at`、`last_agent_version`、`report_count`、审计字段），唯一键 `(tenant_id,name)`、`(tenant_id,host_id)`、`token_hash`；不保存明文令牌、Host Key/凭据、命令/输出或终端内容。双副本与 overlay `businessMigrations` 同步。
- **Audit 与 limits**：全部 Agent 路由 metadata-only Base Audit；管理路由 `SafeMetadata` 带租户/操作者（`remote.AuthorizeRequest`），上报路由带令牌解析出的租户（actor=0）；上报与管理请求体不进入 Audit。管理 CRUD/状态/轮换 64 KiB/10 秒、GET 10 秒、上报 64 KiB/10 秒。

## 3. 实现摘要

- **后端 `cmdb/agent`**：
  - `token.go`：安全随机令牌生成、SHA-256 哈希、短提示。
  - `service.go`：租户 CRUD/搜索筛选、名称/主机校验与唯一性、令牌轮换、启停、删除、Token 上报事务（锁定有效 Agent → host `ApplyAgentReportTx` → 原子递增 report_count/更新 last_report_at/last_agent_version）；错误 key 稳定映射；跨租户 notFound。
  - `handler.go`：管理 REST 路由 `/agents`、`/agents/:id`、`/agents/:id/state`、`/agents/:id/rotate`（metadata-only Audit + SafeMetadata）；独立 `/business/cmdb/agent/report`（Bearer 解析、错误码 401/403/400、SafeMetadata 租户归因）。
- **`host` 包**：`ApplyAgentReportTx` 在调用方事务内按显式租户校验主机、拒绝退役/缺失、按允许字段更新并复用 `hostStatusFromState`/state_version，返回更新后主机视图信息；补 host 包单测。
- **接线**：迁移 000059 双副本 + overlay；`permission_routes.go` 绑定 4 个 Agent 权限（view/create/update/delete）与路由；`request_limits.go` 注册管理/上报 limits；`remote_audit.go` 注册全部 Agent 路由 metadata-only；`module.go` 菜单 `/business/cmdb/agent`（`desktop` 图标）、动作权限与中英文 seed；Ops overlay 组件白名单仅追加 `business/cmdb/agent/CmdbAgentList` 与前端注册表同步。
- **前端**：
  - `agent/agentDsl.ts`：类型/规范化/状态与健康度（在线/过期/从未上报/已禁用）/表单校验/错误 key 归一化。
  - `agent/api.ts`：管理 API、令牌一次性响应、上报说明常量。
  - `CmdbAgentList.tsx`：治理汇总/侧栏、关键词+状态筛选、表格（绑定主机/状态/健康度/最近上报/次数/版本/令牌提示）、创建/编辑/令牌轮换/启停/删除/接入说明按权限显隐。
  - `CmdbAgentFormModal.tsx`：名称+主机选择（`getHostList` 候选加载与本地搜索，显示限制说明）、创建/更新复用校验。
  - `CmdbAgentTokenModal.tsx`：一次性令牌告警与复制、上报端点、Bearer/CSRF 双提交头、示例 payload；关闭后不再可查看。
  - 五语言模块 locale 与 `src/i18n/resources/business/*.ts` fallback 同步；`cmdb/index.ts` 路由/菜单/权限；1440/390 无横向溢出。
- **文档**：`BUSINESS_CMDB_MODULE_DESIGN.md/.en.md` 新增 #22 并更新延期列表；`BUSINESS_ERROR_SEMANTICS_APPENDIX.md/.en.md` 新增 §5.5 Agent 错误 key；本设计/验收记录。

## 4. 验收结果（待收口更新）

- 后端/前端/verify:slice/隔离真实上报验收/评审/PR CI 结果在收口后补齐。
- 显式范围缺口：Agent 页面主机候选首 100 台与令牌一次性展示属于产品边界；堡垒机回放/WinRM 留后续阶段。
