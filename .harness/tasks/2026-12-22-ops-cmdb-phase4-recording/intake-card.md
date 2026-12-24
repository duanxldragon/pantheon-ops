# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; 已发布迁移文件; 历史归档 evidence; 未跟踪用户任务书 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: CMDB Phase 4 第五批——堡垒机录屏回放：租户级录屏开关与保留期策略（默认关闭，保留 1–365 天）；WebShell 会话终端输入/输出/resize 事件以 asciicast v2 增量录制并在会话关闭时 AES-256-GCM 加密落库（单会话 2 MiB 上限，超限截断）；元数据列表/详情（无密文/明文）与授权解密回放；保留期后台清理纳入组合根生命周期；主机 scoped 路由经 HostService.ResolveRemoteTarget 做租户+DataScope 授权且未配置解析器 fail-closed；前端主机工作台录屏弹窗（权限显隐、历史、xterm 回放、策略配置）；迁移 000060 双副本 + overlay、权限/菜单/五语言 i18n、requestlimits、metadata-only Audit。
- Out of Scope: 录屏导出/下载/搜索/共享；非 WebShell 会话录制；Windows WinRM（独立第六批）；不修改 pantheon-base；不新增第三方依赖；不操作共享靶机。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: `cmdb/webshell` RecordingHandle/Recorder/RecordingPolicy 接入点、`cmdb/remote`（AuthorizeHost/AuthorizeRequest/ParsePositiveID/ErrorKey/SetSafeAuditIdentity）、`cmdb/host.HostService.ResolveRemoteTarget`、`business/secrets` AES-256-GCM、Base `requestlimits`/`auditpolicy`/`permissionroutes`/`common`；前端 `AppModal`/`AppTable`/`PageLoading`/`PageEmpty`/`PageError`/`Status`/`usePermission`/`formatDateTime`/`requestErrorKey`/xterm + FitAddon、五语言模块 locale + fallback。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: `business:cmdb:host:recording`（列表/详情/回放/读取策略）与 `business:cmdb:host:recording-config`（写入策略）；前端弹窗入口与保存按钮按权限显隐；admin seed 自动绑定。
- Negative / Boundary Cases: 未认证 403；缺权限 403（路由绑定）；跨租户或 DataScope 不可见主机 404（ResolveRemoteTarget 拒绝）；未安装 HostResolver 时 403 fail-closed；租户未开启录制不产生录制；策略越界保留天数回落 30；回放密文解密失败返回稳定 key；非法 UTF-8 事件丢弃；单会话超 2 MiB 截断；终端内容/密文不进入列表/详情/Audit/日志。

## 5. UI 六态与交互锚点

- UI States & Prototype: 主机工作台“会话录屏”按钮（`business:cmdb:host:recording` 可见）；弹窗 loading（PageLoading）/empty（PageEmpty）/error（PageError+重试）/正常表格/回放中/加载回放/回放失败/策略保存中；策略开关与保留天数仅 `recording-config` 可编辑，否则禁用隐藏保存；1440/390 无横向溢出、无原始 i18n key。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: 录屏权限/错误/弹窗/列/状态/回放/策略 key 同步五语言模块 locale + `src/i18n/resources/business/*.ts` fallback + 后端 zh-CN/en-US seed；错误附录与设计文档 #23 同步；迁移 000060 双副本与 `business-overlay.json businessMigrations` 同步。
- Verification Command: `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-cmdb-phase4-recording/intake-card.md --profile pantheon`；`cd backend && go build ./... && go test -count=1 ./modules/business/cmdb/recording/... ./modules/business/cmdb/webshell/... ./modules/business/cmdb/host/...`；`cd frontend && npm run type-check && npm run build`；`node scripts/verify-slice.mjs --infra local --scope cmdb`；harness 门禁与独立只读评审。
- Open Questions: none
