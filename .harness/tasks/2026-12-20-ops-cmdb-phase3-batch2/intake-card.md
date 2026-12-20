# Pantheon Intake Card

## 1. 目标仓与分层归属

- Target Repo: pantheon-ops
- Layer: business/*
- Risk Tier: L2
- Do Not Touch: ../pantheon-base/**; backend/modules/system/**; foundation-release.lock.json; 历史归档 evidence; 未跟踪的 .harness/CMDB_Phase3_First_Batch_Task_Pack.md 与 pantheon-ops-cmdb-phase1-taskbook.md

## 2. 本次唯一交付切片（In / Out）

- Deliverable Slice: 在现有 CMDB 远程访问技术底座上交付 CMDB-14 单机命令执行、CMDB-15 固定只读 Linux 主机巡检、CMDB-16 统一运维历史与主机工作台整合，覆盖权限/租户/审计/失败闭环、自动化测试与真实 Linux 非破坏性验收。
- Out of Scope: 不修改 pantheon-base；不实现批量命令/批量巡检/脚本市场、定时任务中心、Agent 管理、堡垒机录屏回放、命令策略 DSL、自定义巡检 DSL、Windows WinRM、浏览器大文件下载优化与专用隔离靶机破坏性故障注入（显式延期）。

## 3. 强制复用既有 Helper / 组件

- Must Reuse: Base TenantScopedBusinessGroup/tenant/DataScope/auditpolicy/requestlimits/permissionroutes/i18n/Design System；Ops shared/remoteaccess 凭据解析、Host Key 严格校验、dialSSHConn、EventSink/Limits；HostService.ResolveRemoteTarget；remote.Recorder metadata-only 事件；现有 CMDB HostDetail/AppModal/AppTable/Status/PageEmpty/PageError/PageLoading/FormSection 与五语言 locale/fallback 机制。

## 4. 受限角色 RBAC 与多租户反例

- Minimum Role & Permissions: 受限角色仅被授予 business:cmdb:host:detail 且按需追加单个动作：business:cmdb:host:command-exec（执行单机命令）、business:cmdb:host:inspect（发起主机巡检）、business:cmdb:host:history（读取统一运维历史与历史巡检详情）；admin seed 授予全部新权限。已有 webshell/file-read/file-write 权限保持独立，不互相继承。
- Negative / Boundary Cases: 未登录/缺权限 403（路由策略/Casbin 覆盖测试）；跨租户或 DataScope 外主机 404 且不建立 SSH 连接；Host Key 缺失/不匹配、凭据停用/缺失/不支持的认证 fail-closed 且无明文/地址泄漏；命令空/超长/超时/取消/并发上限/输出截断；非 Linux 主机巡检拒绝；非法 history category/limit 400；跨主机或跨租户 inspection runId 404；命令/巡检/历史路由 metadata-only Base Audit 不读取/不持久化请求体，数据库/审计不含命令文本、输出、凭据、主机地址。

## 5. UI 六态与交互锚点

- UI States & Prototype: 主机详情“运维工作台”卡片承载动作入口（WebShell/文件管理/单机命令/主机巡检）与统一运维历史，覆盖 loading/empty/error/forbidden/submitting/success；命令弹窗显示警告、运行态、退出码/stdout/stderr/截断提示与失败；巡检弹窗显示运行态、汇总计数与逐项检查结果，历史巡检可只读查看详情；复用 Design System 并与 1440 桌面/390 移动视口渲染截图。

## 6. 多源 i18n、验证命令与未决疑问

- i18n & Contract Sync: CMDB 五语言模块 locale JSON + src/i18n/resources/business 五语言 fallback + backend module.go zh-CN/en-US seed + 权限/错误语义附录中英文 + BUSINESS_CMDB_MODULE_DESIGN 中英文；新增迁移 000056 与 business-overlay.json/generated migration/overlay 报告；权限/菜单 seed 与前端 permissions 声明同步。
- Verification Command: 在 workspace 根目录运行 npm run check:intake -- --card pantheon-ops/.harness/tasks/2026-12-20-ops-cmdb-phase3-batch2/intake-card.md --profile pantheon；编码后运行 npm run verify:slice -- --infra local --scope cmdb、后端 CGO -race 定向测试、前端 type-check/lint/unit/build、真实 Linux 非破坏性命令/巡检验收与 harness/overlay/drift/boundary/encoding 门禁。
- Open Questions: none
