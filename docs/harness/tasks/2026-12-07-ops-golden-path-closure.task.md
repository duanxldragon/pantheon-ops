---
title: "主机接入→部署→服务→监控黄金路径闭环（包 2）"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-08
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md
  - docs/designs/BUSINESS_OBSERVABILITY_MODULE_DESIGN.md
---

# Task Packet: 2026-12-07-ops-golden-path-closure

## Goal

在 PR #250（`2026-12-07-ops-deploy-operator-workbench`）三步部署工作台的基础上，打通「主机接入 → 部署 → 服务 → 监控」完整黄金路径闭环：操作者只需提供主机凭据/密码即可完成主机采集与部署，无需手动上 Linux 获取 SSH 指纹（服务端首次握手受控自动钉扎并在密钥变更时告警确认）；在部署工作台可显式轻量勾选关联/登记服务实例与同步纳管 Prometheus 监控（主任务与监控探活状态解耦）；并修通主机详情到监控/日志/告警的深链参数契约及两处现成跨模块缺陷。

## Primary Layer

business/*

## Dependency Layers

Ops 业务域（`business/cmdb`、`business/deploy`、`business/service`、`business/observability`、`business/bizscope`、`business/capability`、`business/opsinit`）。平台层与系统域认证、权限、数据范围、审计、i18n 沿用锁定 `pantheon-base-v0.20.0` 合同，不修改 Base 共享源码。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `DESIGN.md`
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_OBSERVABILITY_MODULE_DESIGN.md`

## Scope

### In

- **免手填指纹自动钉扎与主机默认凭据**：新增业务迁移 `000053_cmdb_host_default_credential` 为 `biz_cmdb_host` 增加 `default_credential_ref_id`；`capability.HostRef` 暴露 `DefaultCredentialRefID` 与 `SSHHostFingerprint`；CMDB 采集与 Deploy SSH 支持显式 `autoPinHostKey` 受控首次自动钉扎并回写主机指纹（默认未开启仍 fail-closed 保留安全语义，绝不使用 `ssh.InsecureIgnoreHostKey`）；CMDB 采集前端直传 `credentialId` 免重输密码；Deploy 工作台自动继承默认凭据并默认隐藏指纹手填框（保留折叠高级项与指纹变更提示）。
- **部署轻量勾选服务目录与监控纳管**：在部署工作台步骤 ① 提供可选「部署后联动」区块，支持绑定已有/轻量登记新服务实例并回写，以及勾选同步纳管监控目标（端口/路径默认预填，结果页独立展示探活状态与重试入口，不因监控探活失败污染部署终态）。
- **主机工作台监控联动与现成断点修复**：修通 `MonitoringCenter` / `LogExplorer` / `AlertCenter` 接收 `?host=`/`?ip=`/`?keyword=` 深链参数；在主机详情展示凭据/指纹状态及监控目标状态与一键纳管入口；修复 `HostBinding.tsx` `/business/bizscope/:id` 404 死链与 `opsinit/dashboard_provider.go` `biz_cicd_argocd_application` 表名错误。

### Out

- 全局侧栏菜单大重排、K8s/ArgoCD 页面改造（归后续 Day 2 专项）。
- Base 升级或修改 Base 共享源码、修改系统域权限模型、修改已发布迁移。

## Expected Files

### Create

- `backend/modules/business/cmdb/migrations/000053_cmdb_host_default_credential.up.sql` & `.down.sql`（及装配到 `backend/pkg/database/migrations/`）
- `.harness/evidence/2026-12-07-ops-golden-path-closure/summary.md`、`commands.json`、`review.md`

### Modify

- `business-overlay.json`
- `backend/modules/business/capability/capability.go`
- `backend/modules/business/cmdb/capability.go`、`backend/modules/business/cmdb/host/host_model.go`、`host_dto.go`、`host_service.go` 及单测
- `backend/modules/business/deploy/deploy_dto.go`、`deploy_service.go`、`task_preview.go` 及单测
- `backend/modules/business/opsinit/dashboard_provider.go`
- `frontend/src/modules/business/cmdb/api.ts`、`host/CmdbHostDetail.tsx`、`host/CmdbHostForm.tsx` 及 locales
- `frontend/src/modules/business/deploy/api.ts`、`task/DeployTaskList.tsx`、`task/DeployTaskWorkbenchModal.tsx`、`task/DeployTaskDetail.tsx` 及 locales
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`、`LogExplorer.tsx`、`AlertCenter.tsx`
- `frontend/src/modules/business/bizscope/HostBinding.tsx`
- 相关前端单测与业务烟测

### Do Not Touch

- `foundation-release.lock.json`、Base 共享源码、系统域权限模型、已发布迁移（`<= 000052`）及 `.github/workflows/quality.yml`。

## Implementation Notes

- Minimal Complexity Rung：复用既有 `CredentialResolver`、`ServiceInstanceStateApplier`、`biz_cmdb_host.ssh_host_fingerprint`、Service/Observability 现有 REST API，不新增平行凭据表或独立监控聚合表。
- 安全边界：未显式传入 `autoPinHostKey: true` 且主机无已钉扎指纹时继续 fail-closed 报错；已钉扎指纹与远端不一致时必须返回 mismatch 拒绝连接，绝不使用 `ssh.InsecureIgnoreHostKey()`。

## Verification Plan

- 后端：Windows MinGW64 `CGO_ENABLED=1 go test -race` 覆盖 `cmdb/...`、`deploy/...`、`opsinit`、`service`、`observability` 及受影响包。
- 前端：`type-check`、`lint`、`build`（14 prebuild 门禁）、`audit:i18n-locales`、`vitest run` 及真后端隔离烟测（`cmdb`、`deploy:api`、`deploy`、`service`、`observability`）。
- 继承与治理：`check:business-overlay`、`test:business-overlay`、`check:shared-drift`、`check:business-ui-contract`、`check:ui-quality-gate`、`check:gorm-sql-literal`、`check:encoding`、`check:harness-evidence`、`check:task-packet`。

### Acceptance Criteria

- A1 主机采集与部署仅需选择托管凭据或输入密码，无需手填 SHA256 指纹；首次受控连接自动钉扎并持久化 `ssh_host_fingerprint`，后续连接自动强校验且指纹变化时明确拒连；原有空指纹默认拒绝安全测试继续通过。
- A2 主机可保存默认凭据，进入部署工作台自动继承默认凭据与指纹状态。
- A3 部署工作台步骤 ① 支持显式轻量勾选关联/登记服务实例及同步纳管监控，结果页清晰区分部署终态与监控探活状态。
- A4 主机详情到监控/日志/告警深链自动带入对应主机查询/过滤条件；`HostBinding` 跳转与 `opsinit` ArgoCD 降级统计修复并通过单测/回归。

## Linkage

- Task ID: `2026-12-07-ops-golden-path-closure`
- Task Manifest: `.harness/tasks/2026-12-07-ops-golden-path-closure/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-07-ops-golden-path-closure/`
- Review File: `.harness/evidence/2026-12-07-ops-golden-path-closure/review.md`

## Evidence Required

- `summary.md`、`commands.json`、`review.md` 及前后端回归/真后端烟测结果。

## Human Gates

- 维护者确认免指纹自动钉扎、部署轻量勾选服务/监控与深链闭环体验。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
