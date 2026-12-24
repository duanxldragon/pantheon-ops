# 2026-12-22-ops-cmdb-phase4-recording 执行计划

## 目标

交付 CMDB Phase 4 第五批：堡垒机录屏回放。租户级录屏开关与保留期、WebShell 终端事件录制（asciicast v2，AES-256-GCM 加密落库）、元数据列表/详情、授权解密回放、保留期后台清理，以及主机工作台录屏弹窗。

## 阶段 0 审查结论

- WebShell 服务已有 `SetRecording(recorder, policy)` 与 `RecordingHandle` 接口（`OnInput/OnOutput/OnResize/Close`），桥接层在会话关闭时调用 `Close`，终端事件接入点齐全。
- 加密复用 `business/secrets`（AES-256-GCM，`v1:` 信封）；不新增依赖。
- 录屏策略属于 CMDB 业务自有设置（按租户），不放 Base system settings、不进入模块 Catalog。
- 主机 scoped 的录屏列表/详情/回放必须做租户 + DataScope 主机可见性校验；策略路由按租户隔离。

## 垂直切片

1. **后端 `cmdb/recording`**：`model.go`（`biz_cmdb_webshell_recording` / `biz_cmdb_webshell_recording_setting`）、`dto.go`、`service.go`（策略解析/更新、List/Get/Replay/PurgeExpired/Start/RunRetention）、`handler.go`（列表/详情/回放/策略 GET/PUT + 主机授权）、测试。
2. **WebShell 集成**：`webshell/recording.go`（RecordingMeta/Handle/Recorder/Policy）、`service.go` CreateSession 按策略开启录制、`ws_bridge.go` 事件转发、`handler.go` 请求级策略解析。
3. **接线**：迁移 `000060_cmdb_webshell_recording` 双副本 + overlay；`permission_routes.go` 两权限五路由绑定；`request_limits.go`；`remote_audit.go` metadata-only；`module.go` 菜单动作/错误 key seed；`opsinit/module_plan.go` 后台任务清单；`remote_access.go` 注入 HostResolver 与生命周期注册。
4. **前端**：`host/CmdbRecordingModal.tsx` 与 `api.ts`（历史/回放/策略），`CmdbHostWorkbench.tsx` 入口按 `business:cmdb:host:recording` 显隐，五语言 locale + fallback。
5. **文档/验收**：设计文档 #23、错误附录、任务包/证据/评审。

## 安全与边界

- 默认关闭录制；租户开启后保留天数限定 1–365。
- 终端内容仅 Close 加密落库；列表/详情无密文/明文；回放仅授权租户主机可解密。
- 主机 scoped 路由经 `ResolveRemoteTarget` 授权，未配置解析器 fail-closed 403；跨租户/不可见主机 404。
- 单会话 ≤2 MiB，超限 truncate；非法 UTF-8 丢弃；不修改 Base/已发布迁移。

## 验证命令

- `cd backend && go build ./... && go test -count=1 ./modules/business/cmdb/recording/... ./modules/business/cmdb/webshell/... ./modules/business/cmdb/host/...`
- `cd frontend && npm run type-check && npm run build`
- `node scripts/verify-slice.mjs --infra local --scope cmdb`
- harness task-packet / evidence / review / render-task-index 门禁
