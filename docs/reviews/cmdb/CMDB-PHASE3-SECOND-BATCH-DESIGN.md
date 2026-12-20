---
title: CMDB Phase 3 第二批现状审查与实施设计（CMDB-14/15/16）
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-20
---

# CMDB Phase 3 第二批现状审查与实施设计

> 基线：`pantheon-ops` main `0a209507bf4f096c730399322ae2df283e659b68`；继承 `pantheon-base-v0.26.5`（`767ec3eb13ce33baafb31a30213b16977308039a`）。
> 范围：用户确认的 Phase 3 第二批整体（CMDB-14 单机命令执行、CMDB-15 主机巡检、CMDB-16 运维历史与主机工作台整合）。本报告记录实施前事实与最小设计，不修改 `pantheon-base`。

## 1. 现状能力与代码证据

| 能力                  | 现有实现                                                                                                                                       | 证据                                                                                                                                                                               |
| :-------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 共享 SSH 安全底座     | 严格 SHA256 Host Key、凭据 fail-closed、`dialSSHConn` 连接/握手超时与取消、EventSink、并发/大小 Limits                                         | `backend/modules/business/shared/remoteaccess/{dial.go,errors.go,event.go,limits.go,types.go}` 与既有测试                                                                          |
| Shell / SFTP Provider | PTY Shell Session（空闲/最大时长、resize、并发）与 SFTP 流式文件/路径安全/原子提交                                                             | `remoteaccess/shell.go`、`sftp.go`、`shell_test.go`、`sftp_no_overwrite_test.go`                                                                                                   |
| CMDB 主机授权         | `HostService.ResolveRemoteTarget` 按 ctx 租户与 DataScope 解析可见主机，返回最小拨号元数据（无凭据明文）                                       | `backend/modules/business/cmdb/host/host_remote.go`                                                                                                                                |
| CMDB 远程业务入口     | WebShell 创建/一次性 WS 附加；文件管理 6 入口；metadata-only 事件表与迁移 000055；metadata-only Base Audit、requestlimits、权限路由与 Seed     | `cmdb/webshell/**`、`cmdb/filemanager/**`、`cmdb/remote/**`、`cmdb/remote_access.go`、`cmdb/permission_routes.go`、`cmdb/request_limits.go`、`cmdb/remote_audit.go`、迁移 `000055` |
| 主机前端              | 主机详情含 WebShell/文件管理弹窗、采集运行记录、关联实例、监控卡片；五语言 locale + fallback                                                   | `frontend/src/modules/business/cmdb/host/CmdbHostDetail.tsx`、`CmdbWebshellModal.tsx`、`CmdbFileManagerModal.tsx`、`locales/*.json`、`frontend/src/i18n/resources/business/*.ts`   |
| 权限与审计机制        | 29 个 CMDB 权限项（实施前 26，新增 3 项命令/巡检/历史）；路由精确绑定与 Casbin/RBAC 测试；Base Audit metadata-only；requestlimits 精确路由策略 | `cmdb/module.go`、`cmdb/permission_routes.go`、`cmdb/permission_route_actions_test.go`、`cmdb/request_limits_test.go`                                                              |

## 2. 缺失与风险

1. **无非交互命令 Provider**：Shell Provider 仅面向 PTY 交互；缺少 bounded exec、退出码、stdout/stderr 限流与并发/取消边界。
2. **无主机巡检能力**：仅有主机配置采集（写回 OS/容量/指纹），无固定只读巡检运行模型/结果快照。
3. **无统一运维历史与工作台**：采集运行、WebShell/文件事件分散；主机详情无集中远程操作入口与历史视图。
4. **安全与隐私风险**：命令文本/输出、巡检输出若落库/日志/Base Audit 会泄露敏感参数；必须 metadata-only 与 fail-closed。
5. **范围边界**：首批明确排除 CMDB-14/15/16；本批不引入批量命令/巡检、脚本市场、策略 DSL、定时任务中心、Agent、堡垒机录像回放或 Windows WinRM。

## 3. 模块依赖与接口契约

```text
Base: auth / tenant / DataScope / RBAC / auditpolicy / requestlimits / permissionroutes / Design System
  ▲
Ops business/cmdb
  ├─ command    ──┐
  ├─ inspection ──┼──> HostService.ResolveRemoteTarget（授权/DataScope）
  └─ history    ──┘         │
                            ▼
Ops business/shared/remoteaccess
  ├─ CommandProvider（新增，默认 SSHCommandProvider）
  ├─ ShellSessionProvider / RemoteFileProvider（既有）
  └─ CredentialResolver / strict HostKey / dialSSHConn / EventSink / Limits
```

- `remoteaccess.CommandProvider`：`Run(ctx, target, actor, CommandRequest{Command, Timeout, MaxOutputBytes, AuditOperation}) (CommandResult{ExitCode, Stdout, Stderr, Truncated, OutputBytes, DurationMs}, error)`。
- `cmdb/command.Service`：校验命令/超时 → 授权主机 → 预写元数据行 → 调用 Provider → 更新结果；只保存元数据。
- `cmdb/inspection.Service`：仅 Linux；固定只读基线 `linux-baseline-v1` 单次 exec；解析五项检查并保存 Run 快照。
- `cmdb/history.Service`：授权主机后按租户+主机聚合 command/inspection/collection/remote 事件元数据，按时间倒序、limit 截断。

## 4. API、权限与审计映射

| 功能     | 方法与路径（前缀 `/api/v1/business/cmdb`） | 权限键                            | 租户/资源校验                                                                      | Audit / requestlimits                                |
| :------- | :----------------------------------------- | :-------------------------------- | :--------------------------------------------------------------------------------- | :--------------------------------------------------- |
| 单机命令 | `POST /hosts/:id/commands`                 | `business:cmdb:host:command-exec` | Base 中间件 + `ResolveRemoteTarget`（tenant/DataScope）；凭据/Host Key fail-closed | metadata-only；body ≤64 KiB；timeout 覆盖命令上限+5s |
| 发起巡检 | `POST /hosts/:id/inspections`              | `business:cmdb:host:inspect`      | 同上；非 Linux 拒绝                                                                | metadata-only；body ≤64 KiB；timeout 覆盖命令上限+5s |
| 巡检详情 | `GET /hosts/:id/inspections/:runId`        | `business:cmdb:host:history`      | 同上 + `tenant_id/host_id/run_id` 查询范围                                         | metadata-only；60s                                   |
| 运维历史 | `GET /hosts/:id/operations/history`        | `business:cmdb:host:history`      | 同上；limit 1..100，category 白名单                                                | metadata-only；60s                                   |

- 权限键加入 `hostMenuSeeds`、后端 i18n seed（zh-CN/en-US）、前端 `permissions` 声明与五语言 locale/fallback。
- 命令/巡检请求写入 `SafeMetadata{TenantID, ActorID}`；状态路径通过 `common.Success/Fail` 生成 outcome；metadata-only 保证 Base Audit 中间件不读取请求体。
- 命令/巡检/历史数据仅保存稳定元数据和不可逆摘要/技术指标；命令文本、stdout/stderr、原始巡检输出、凭据、私钥、目标地址永不落库/日志/Audit。

## 5. 数据模型与迁移

- 迁移 `000056_cmdb_host_operations`（`backend/modules/business/cmdb/migrations/` 同步生成副本到 `backend/pkg/database/migrations/`）：
  - `biz_cmdb_host_command_execution`：`tenant_id, host_id, actor, result, exit_code, output_bytes, truncated, duration_ms, error_key, occurred_at`。
  - `biz_cmdb_host_inspection_run`：`tenant_id, host_id, actor, profile, result, overall_status, error_key, check_count/pass_count/warn_count/fail_count/unknown_count, duration_ms, checks JSON, occurred_at`。
- `AutoMigrate` 覆盖测试/启动幂等；不新增凭据/明文/地址列。

## 6. 前端工作台与 UI 状态

- 主机详情头部保留生命周期/部署/采集/返回；WebShell 与文件管理入口迁入新的“运维工作台”卡片，避免重复按钮。
- 工作台卡片按权限显示 WebShell/文件管理/单机命令/主机巡检；内嵌最近运维历史（loading/empty/error/forbidden/success），每项展示类别、结果、操作者、耗时、退出码/巡检摘要；巡检历史可打开只读详情弹窗。
- 命令弹窗：警告、输入、超时（1–300s 默认 30s）、执行/运行态、错误提示、退出码/耗时/字节数、截断提示、stdout/stderr 独立输出块。巡检弹窗：运行态、总体状态/计数、五项检查表格、错误/重跑。全部复用 Base Design System 组件与五语言文案，提供 1440/390 真实渲染 smoke 截图。

## 7. 测试矩阵与验收方案

- **后端单元/集成（真实 MySQL，CGO `-race`）**：命令 Provider 并发/凭据/Host Key/超时/取消/截断/真实测试 SSH 往返；巡检解析/阈值/快照/跨主机与跨租户读取；历史聚合顺序/过滤/租户隔离/不含内容；权限路由精确覆盖 29 键；requestlimits 与 metadata-only Audit 不读取命令 body；seed 权限与角色绑定。
- **前端**：type-check、eslint、全量 Vitest（含新增 helper 单测）、生产构建；真实后端 Playwright CMDB smoke 覆盖工作台入口、命令/巡检失败闭环与历史展示、WebShell/文件管理回归。
- **真实 Linux（共享靶机、非破坏性）**：OpenSSH 命令成功 UTF-8 输出、非零退出记录、1.1 MB 输出截断、固定五项巡检与详情读取、历史聚合无命令标记、停用凭据 fail-closed、清理临时凭据/主机/scope。
- **独立只读评审**：L2 独立子代理审查权限/审计/敏感信息/跨租户/失败清理/测试与证据，修复发现后复审。
- **显式缺口**：破坏性/故障注入（Host Key 轮换/清除、SSH 停服、网络中断）、浏览器大文件下载内存优化、批量/脚本市场/定时中心/Agent/回放不在本批。

## 8. 准入与授权

用户已确认“Phase 3 第二批整体（14+15+16）”范围；准入卡 `.harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/intake-card.md` 经 `npm run check:intake -- --profile pantheon` 校验 `Open Questions: none`，允许按上述范围内迁移/权限/i18n/测试自主推进。
