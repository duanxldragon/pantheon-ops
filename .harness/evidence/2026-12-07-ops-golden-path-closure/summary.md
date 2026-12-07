# Verification Summary: 2026-12-07-ops-golden-path-closure

- **Task**: 主机接入→部署→服务→监控黄金路径闭环（包 2，`business/*` 业务域）
- **Baseline / Candidate**: 基于 PR #250 (`0ba616fd`, 含最新 `origin/main` + `k8s-pages.spec.ts` 标题修复) + 锁定底座 `pantheon-base-v0.20.0` (`f33b38d67e5aedb1784c292441579bbd1b62543d`，0 意外漂移)；候选后端在托管 CI 完整 Linux MySQL `-race` 与本地真后端隔离烟测均已验证
- **Status**: `in-progress` — 代码实现、迁移 000053、独立 L2 安全与代码评审（`approved`）、托管 CI 完整 Linux MySQL `-race`（含 `business/deploy`）、SonarCloud 质量门禁（`OK`）、CodeQL `js/double-escaping` 修复、CMDB SSH 采集握手超时收敛（`dialSSHWithTimeout`）、监控目标 `hostId` 过滤（关闭 `>100` 分页缺口）、全量前端单测/构建/5 语言审计、`check:shared-drift` / `test:business-overlay` 及 **59/59 真后端隔离 Playwright 烟测**均已通过；保留真实隔离 SSH 主机 + Exporter 实测（当前受本机 TUN 代理 `198.18.0.1` 劫持阻塞，需维护者加直连规则后复跑）与维护者终验作为显式 gap（manifest 维持 `in-progress`）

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

## Remaining Explicit Gaps

见 [runtime-gap.md](./live/runtime-gap.md)。托管 CI 完整 Linux MySQL `-race` 与监控目标 `hostId` 分页缺口均已关闭；因真实隔离 SSH 目标主机实测受本机 TUN 代理（`198.18.0.1`）劫持尚未跑通，且维护者最终视觉/功能验收仍开放，任务 manifest 状态保持 `in-progress`。
