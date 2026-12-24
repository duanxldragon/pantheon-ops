---
title: CMDB Phase 4 第五批（堡垒机录屏回放）设计与验收记录
doc_type: Assessment
layer: business/*
status: Active
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md
updated_at: 2026-12-22
---

# CMDB Phase 4 第五批：堡垒机录屏回放

## 1. 目标与边界

在既有 WebShell 会话与共享远程访问底座上交付 CMDB Phase 4 第五批：堡垒机录屏回放。按租户策略录制 WebShell 终端的输入/输出/resize 事件，会话关闭时加密落库，提供元数据列表、授权回放、保留期清理与主机工作台录屏弹窗。录屏内容与策略均属 CMDB 业务域自有表，不修改 `pantheon-base`、不进入 Base 系统设置或模块 Catalog，不新增第三方依赖。

## 2. 阶段 0 审查与设计决策

- **接入点**：`webshell.Service.SetRecording(Recorder, RecordingPolicy)` 与 `RecordingHandle`（`OnInput/OnOutput/OnResize/Close`）已存在，桥接层在会话关闭/桥接关闭时调用 `Close(reason)`；录屏包实现 `webshell.Recorder` 即可接入，不复制 WebShell 会话/并发/桥接逻辑。
- **策略归属**：保留时长做成“租户设置 + 开关”，保存在 CMDB 自有表 `biz_cmdb_webshell_recording_setting`（每租户一行），读写路由 `/api/v1/business/cmdb/recording/policy`，不写 Base `system_setting`。默认关闭（`Enabled=false`），保留天数默认为 30、限定 1–365，越界回落默认。
- **加密与机密性**：终端内容在 `Close` 时经 `secrets.Encrypt`（AES-256-GCM，`v1:` 信封）整体加密存入 `content_cipher`；列表/详情只返回元数据（会话 ID/操作者/状态/列行/事件数/字节/起止/过期时间），不返回密文或明文；回放接口解密后仅返回给已授权的当前租户主机请求，不落缓存。
- **数据上限与健壮性**：单会话录屏原始数据上限 2 MiB，超限标记 `truncated` 并停止追加；`cols`/`rows` 越界回落 80×24；非法 UTF-8 的输入/输出事件丢弃；记录格式为 asciicast v2（首行 header JSON，事件行 `[time, "i"|"o"|"r", data]`）。
- **主机授权（P0 关键）**：主机 scoped 的列表/详情/回放路由必须经 `host.HostService.ResolveRemoteTarget(ctx, hostID, common.GetDataScope(c))` 做租户 + DataScope 主机可见性校验；未安装解析器时 fail-closed 返回 403 `permission.denied`；不可见/跨租户主机映射 404 `business.cmdb.host.notFound`。仅在 token 中取 tenant 不足以阻止同租户内不同 DataScope 用户越权读取其他部门主机录屏，故不能在处理器层绕过主机授权。
- **保留清理**：`PurgeExpired(now)` 删除 `expires_at < now` 的行；`RunRetention(ctx, 1h)` 后台循环由组合根 `LifecycleManager`（`cmdb-recording-retention`）启动/取消，并保留 Base shutdown hook 兜底。
- **权限与审计**：新增 `business:cmdb:host:recording`（列表/详情/回放/读取策略）与 `business:cmdb:host:recording-config`（写入策略）；全部路由注册 metadata-only Base Audit（不读/不落请求体与终端内容）与 requestlimits（GET 10s、PUT 64 KiB/10s）。
- **迁移**：`000060_cmdb_webshell_recording` 创建 `biz_cmdb_webshell_recording`（会话唯一键、租户+时间索引、主机索引、过期索引）与 `biz_cmdb_webshell_recording_setting`（租户唯一键）；双副本与 `business-overlay.json businessMigrations` 同步；down 仅删表。

## 3. 实现摘要

- **后端 `cmdb/recording`**：
  - `model.go`：`Recording`、`Setting` 模型与状态常量（`recording`/`completed`/`truncated`）。
  - `dto.go`：`Policy`、元数据 `Response`、`ReplayResponse` 与稳定错误 key（`notFound`/`replayFailed`/`disabled`）。
  - `service.go`：策略解析/规范化/更新、`List/Get/Replay`、`PurgeExpired/RunRetention`、`Start`（实现 `webshell.Recorder`）与 `sessionRecording` 句柄（事件追加、上限截断、关闭加密）。
  - `handler.go`：`GET /hosts/:id/recordings`、`GET /hosts/:id/recordings/:recordingId`、`GET /hosts/:id/recordings/:recordingId/replay`、`GET/PUT /recording/policy`；`authorizeHost` 通过 `HostResolver` 校验主机可见性并取归属租户，未配置解析器 fail-closed。
  - 测试：`service_test.go`（策略边界/租户隔离、asciicast v2 加密存储与回放、保留清理、越界截断）与 `handler_test.go`（主机授权 fail-closed、不可见主机 404、DataScope 传递、畸形 ID 早拒）。
- **WebShell 集成**：`webshell/recording.go`（`RecordingMeta/RecordingHandle/Recorder/RecordingPolicy` 与 policy context）；`service.go` CreateSession 仅当策略启用时创建录制句柄；`ws_bridge.go` 转发输出/输入/resize 事件并在关闭时 `Close`；`handler.go` 解析请求级策略。
- **接线**：`remote_access.go` 初始化 recording 服务、注入 HostResolver 并注册 `cmdb-recording-retention` 生命周期；`permission_routes.go` 绑定 2 权限 5 路由；`request_limits.go` 注册 limits；`remote_audit.go` 注册 metadata-only Audit；`module.go` 菜单动作与权限/错误 key seed；`opsinit/module_plan.go` 记录后台任务；迁移 000060 双副本与 overlay。
- **前端**：`host/api.ts` 新增录屏列表/回放/策略 API；`CmdbRecordingModal.tsx` 历史列表（状态/事件数/大小/时间/保留至）、按事件时间回放的禁用输入 xterm 终端、策略开关与保留天数（仅 `recording-config` 可编辑）；`CmdbHostWorkbench.tsx` 新增“会话录屏”入口（`business:cmdb:host:recording` 可见）；五语言模块 locale 与 `src/i18n/resources/business/*.ts` fallback 同步；1440/390 无横向溢出。

## 4. 验收结果

- 定向后端测试、前端 type-check/build/单测与 `verify:slice --scope cmdb` 结果见 `.harness/evidence/2026-12-22-ops-cmdb-phase4-recording/commands.json`。
- 显式范围缺口：录屏导出/下载/搜索/共享与跨会话回放时间轴拖动不在本批；录屏内容持久化与保留策略已由租户开关 + 保留天数明确并默认关闭。
