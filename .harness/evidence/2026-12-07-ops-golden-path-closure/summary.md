# Verification Summary: 2026-12-07-ops-golden-path-closure

- **Task**: 主机接入→部署→服务→监控黄金路径闭环（包 2，`business/*` 业务域）
- **Baseline / Candidate**: 基于 PR #250 (`2a02843a`) 与 PR #253 (`5ec9da49`)，在当前 `HEAD` `19bc268d`（真机验收后端二进制 SHA256 `8D54364D9CC19C65CB1AD64F4C93B6B076DCC2DBAE4FDFA98A952BBBE1A5285E`）完成 115 真机全链路实测；锁定底座 `pantheon-base-v0.20.0` (`f33b38d67e5aedb1784c292441579bbd1b62543d`，0 意外漂移)
- **Status**: `completed`（2026-12-08 维护者终验通过结单）— 代码实现、迁移 000053、独立 L2 安全与代码评审（`approved`）、托管 CI 完整 Linux MySQL `-race`（含 `business/deploy`）、SonarCloud 质量门禁（`OK`）、CodeQL `js/double-escaping` 修复、CMDB SSH 采集握手超时收敛（`dialSSHWithTimeout`）、监控目标 `hostId` 过滤（关闭 `>100` 分页缺口）、全量前端单测/构建/5 语言审计、`check:shared-drift` / `test:business-overlay`、**59/59 真后端隔离 Playwright 烟测**、**115 真实隔离 Linux SSH 主机 + Prometheus HTTP-SD 实时探活端到端实测（L1–L7 全绿，13 张明暗/窄屏真机截图 + 后端审计回执）**及维护者终验均已完成；无剩余阻塞缺口

## Goal & Scope

在包 1（PR #250，`2026-12-07-ops-deploy-operator-workbench`）基础上，打通「主机接入 → 部署 → 服务 → 监控」黄金路径闭环（包 2）：

- **A1 免手填 SSH 指纹与受控 TOFU 自动钉扎**：
  - CMDB 采集与 Deploy SSH 启动均支持在首次连接时由服务端受控自动钉扎主机 SSH 公钥指纹（严禁 `ssh.InsecureIgnoreHostKey()`）；
  - 已钉扎主机后续连接强制严格校验，指纹漂移立即阻断（`cmdbhost.ssh_host_key_mismatch`），仅支持用户在 CMDB 采集弹窗显式确认“信任并刷新新指纹”；
  - Deploy 区分单机已钉扎继承、多机异指纹已钉扎（`PINNED_PER_HOST`，绝不降级 TOFU）与受控首连自动钉扎（`AUTO_PIN` + `AutoPinHostKey: true`），在入口拒绝伪造哨兵，执行期 `openHostSSHRunner` 全程携带多租户 `ownerContext` 且在主机查询异常时 fail-closed。
- **A2 主机默认凭据持久化与继承**：
  - 新增幂等版本化迁移 `000053_cmdb_host_default_credential.{up,down}.sql`（已同步至 `backend/pkg/database/migrations/` 并登记 `business-overlay.json`）；
  - CMDB 主机创建/更新持久化 `default_credential_ref_id` 前强制经 `CredentialResolver` 校验租户与 DataScope 权限，解绑业务域时自动清零，CMDB 采集与 Deploy 工作台自动继承主机默认凭据与已钉扎指纹。
- **A3 部署工作台轻量显式勾选联动（服务目录 + Prometheus HTTP-SD 监控）**：
  - 部署工作台 Step 1 新增可选“部署后联动”勾选区：可绑定已有 VM 服务实例或一键创建服务 + VM 实例（由既有 `ServiceInstanceStateApplier` 回写版本与运行态）；可勾选部署成功后自动纳入 Prometheus HTTP-SD 监控并探活；
  - 部署结果页（`DeployTaskDetail`）在部署 `success` 后自动消费 `PendingMonitoringIntent` 幂等注册监控目标并探活，严格解耦部署成功态与监控探活结果（探活失败仅在独立监控状态栏提示并提供重新探活/一键纳管入口，绝不改写部署成功状态），并全量对齐可观测真实 RBAC 权限码 `business:observability:metric_source:{view,create,update}`。
- **A4 跨模块深链与缺陷修复**：
  - 主机详情新增主机密钥状态标签、监控纳管状态、立即探活与一键纳入监控弹窗；
  - 统一抽取 `observabilityDeepLink.ts`，对齐 `MonitoringCenter`（`?ip`/`?instance`/`?host` → 安全转义 PromQL，无参默认 `targets`）、`LogExplorer`（`?keyword`/`?host` → 安全转义 LogQL）、`AlertCenter`（`?keyword`/`?host` → 初始筛选关键词）；
  - 修复 `HostBinding.tsx` 404 路由（`/business/bizscope/:id` → `/business/business-scope/:id`）与 `opsinit/dashboard_provider.go` 错误表名（`biz_cicd_argocd_application` → `biz_argocd_application`）。

## 2. 验收记录与门禁状态（A1–A4）

- **后端构建与 Windows MinGW64 CGO `-race`（真实 MySQL 8.0）**：
  - `go build ./cmd/server` 与托管 GitHub CI `Backend Tests`（完整 Linux MySQL `-race`，含完整 `modules/business/deploy`）通过，`SonarCloud Code Analysis` 质量门禁 `OK`；
  - 本地 `opsinit`（含新增 `TestOpsDashboardProviderCountsDegradedArgoFromRealTable`）、`cmdb`、`cmdb/group`、`cmdb/host`（含 `TestCollectHostKeyCallbackAutoPinAndStrictEnforcement`、`TestValidateDefaultCredentialEnforcesResolverAndTenantScope` 与新增 `TestDialSSHWithTimeoutBoundsHangingHandshake`）、`cmdb/label`、`service`、`observability`（含 `TestMonitoringTargetHTTPSDAndProbe` 与新增 `hostId` 后端查询过滤）CGO `-race` 通过（0 DATA RACE）；
  - `deploy` 定向 CGO `-race`（`TestNormalizeDeploySSHHostFingerprint` 7 子用例、`TestOpenHostSSHRunnerFailClosedAndTenantScoped` 3 子用例、`TestPreview*` 全套、`TestDeployCredentialScopeMigrationIsIdempotent`）全部通过（0 DATA RACE）。
- **PR #253 后续门禁与生产加固修复**：
  - 修复 CodeQL Alert #88（`js/double-escaping`）：将 `observabilityDeepLink.ts` 中 `escapePromQLRegexLiteral` 重写为单遍字符替换并补测反斜杠/双引号组合；
  - 关闭监控目标 `>100` 分页缺口：后端 `TargetListQuery` / `ListTargets` 支持 `hostId` 查询过滤，`observability/api.ts`、`CmdbHostDetail.tsx`、`DeployTaskDetail.tsx` 按 `hostId` 精确拉取；
  - 修复真机 SSH 探测暴露的真实缺陷：`cmdb/host/host_service.go` 原 `ssh.Dial` 未限制握手阶段 I/O 超时，改为 `dialSSHWithTimeout`（`net.Dialer.DialContext` + `context.AfterFunc` + `ssh.NewClientConn`）并补 `TestDialSSHWithTimeoutBoundsHangingHandshake` 回归。
- **前端类型/规范/构建/本地化/单测**：
  - `tsc -b` 0 error、`eslint .` 0 error / 0 warning、14 项 `prebuild` 契约门禁全过、`vite build`（2174 模块）通过；
  - `audit:i18n-locales` 5 语言 5724/5724 keys（0 缺失 / 0 多余 / 0 空值，新增 48 键全部同步至模块 JSON 与运行时 TS 资源）；
  - `vitest run` **73/73 文件、510/510 用例**全绿（含新增 `observability-deeplink.test.ts` 与 `deploy-workbench.test.tsx` `autoPinHostKey` / `PendingMonitoringIntent` 回归；测试直接捕获并修复 `DeployTaskPreview.tsx` 丢弃 `autoPinHostKey` 的真实缺陷）。
- **仓库契约与继承门禁**：
  - `check:business-ui-contract`（0/129）、`test:business-ui-contract`（3/3）、`check:business-overlay`（54 声明路径）、`test:business-overlay`（59/59）、`check:shared-drift`（900 共享文件 0 意外漂移，36 派生业务迁移含 000053 逐字节核验通过）、`check:ui-quality-gate`（0 findings）、`check:gorm-sql-literal`、`check:encoding`（0/5508）、`check:business-boundaries`、`check:harness-method`、`check:task-packet`、`check:docs-frontmatter`、`check:task-packet-template` 全绿。
- **真后端隔离 Playwright 烟测（127.0.0.1:18082，隔离库 `pantheon_ops_accept_p2_20261207` 自动建库跑满 53 迁移并在结束销毁）**：
  - **59/59 PASS**：`cmdb` 10/10、`deploy:api` 5/5、`deploy` 18/18、`service` 21/21、`observability` 5/5（捕获并修复 `MonitoringCenter` 无参默认 tab 与 `observability-filedist-pages.spec.ts` Arco 激活 tab 选择器）。
- **独立 L2 代码与安全审查**：
  - 独立只读审查子代理（`1a36588e-c453-4dae-803e-5a745d917a58`）两轮审查捕获 2×P0 + 3×P1 + 5×P2，全部修复并补充单测后复核通过（**APPROVED WITH RESIDUAL GAPS**，0 阻塞项）。

- **115 真实隔离 Linux SSH 主机 + 实时 Exporter 探活端到端实测（`pantheon_ops_live115_20261207` 隔离库 + 最小部署角色 `live_deploy_op`）**：
  - 清理 115 主机 k3s 残留测试计划 `accept-real-schedule`（1,015 条测试 Backup CRD）与 5 个残留测试命名空间（释放约 2.1 GiB 磁盘）后，L1–L7 全链路一次性通过：
  - 免输指纹托管凭据采集自动钉扎 `SHA256:i62Swok2N3hS3DRV0QIAiGh4Eai9x6BGK56r1JY/5/A` 并保存默认凭据（采集回 `Ubuntu 24.04 LTS` / 4 核 / 3.8 GiB）；伪造指纹严格阻断（`cmdbhost.ssh_host_key_mismatch`）且仅在 UI 显式勾选信任后刷新；
  - 部署工作台自动继承默认凭据与已钉扎指纹，真机 SSH 安装成功（任务 `#1`）并联动新建 VM 服务实例 `#1`、注册 HTTP-SD 且对 `115.190.***.143:9090/metrics` 实时探活返回 `up`（`已纳管 · 探活正常`）；任务 `#2` 对外网未放行的 `:9100/metrics` 验证部署 `success` 与监控 `已纳管 · 探活待就绪` 严格解耦；
  - 回原主机与监控/日志/告警深链在 `1440×900` 明色与 `390×844` 暗色下 13 张真机截图 `0px` 溢出、0 报错、0 裸 i18n key，产出脱敏审计回执 [live-115-ssh-receipt.json](./live/live-115-ssh-receipt.json) 并在结束后销毁远端 `/tmp/pantheon-live-accept` 与本地隔离库。

## Remaining Explicit Gaps

见 [runtime-gap.md](./live/runtime-gap.md)。无剩余缺口——托管 CI 完整 Linux MySQL `-race`、监控目标 `hostId` 分页缺口、115 真实隔离 SSH + 实时 Exporter 探活实测及维护者最终验收（Human Gate）均已于 2026-12-08 完成，任务 manifest 已结单为 `completed`。
