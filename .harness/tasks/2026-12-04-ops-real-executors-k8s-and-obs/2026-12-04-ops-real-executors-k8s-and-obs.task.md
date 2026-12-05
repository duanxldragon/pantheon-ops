# Task Packet: 2026-12-04-ops-real-executors-k8s-and-obs

补齐半成品与空壳模块的真实执行能力

## Goal

将 `k8s/helm`、`k8s/install`、`k8s/ingress&storage`、`observability/MonitoringTarget` 与 `filedist` 对象存储从 DB 登记/快照补齐为真实可执行、可验证的运维闭环。

## Primary Layer

business/*

## Dependency Layers

`business/k8s`、`business/observability`、`business/filedist`、`business/metrics`。平台层与系统域的共享行为按正式 Base release 消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_K8S_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_OBSERVABILITY_MODULE_DESIGN.md`

## Scope

### In

- `k8s/helm` 真实执行闭环：接入 Helm Action/SDK 执行器，实现真实 Chart 拉取、Dry-Run 预览、Install / Upgrade / Rollback / Uninstall 与集群 Release 状态同步，替换写死的 `status=registered`，并补齐 `HelmRelease` DataScope 与表结构一致性。
- `k8s/install` 真实执行闭环：修正 `/api/v1/install/install` 畸形路由为 `/api/v1/business/k8s/installs`，接入受控集群组件安装/初始化异步执行器与状态/日志追踪（含租户隔离与审计）。
- `k8s/ingress` 与 `k8s/storage` 真实写能力：补齐 Ingress 规则/TLS 详情与真实创建/更新/删除集群资源；补齐 PVC 真实创建与集群侧安全删除（受 `NamespaceBinding` 与 RV 乐观锁保护）；前端补齐对应查看与操作工作台。
- `observability/MonitoringTarget` 真实采集联动：提供受权 Prometheus `http_sd_configs` 服务端点（按租户/业务域隔离）及目标存活探测能力，使 `MonitoringTarget` 真正驱动采集发现与健康状态更新。
- `filedist` 真实对象存储（S3/OSS/MinIO）与原子传输：实现 S3 兼容对象存储的真实上传/下载/删除（加密凭据 + SSRF 校验）；SFTP 传输改为写临时文件后原子 rename + 远端 SHA-256 哈希校验，补齐 `GetTaskEvents` 真实任务事件流；顺带修复业务 Prometheus `metrics` 缺失 `tenant` 维度与分页覆盖失真问题。

### Out

- 自研 Helm/Prometheus 存储引擎、修改 Base 共享源码、未授权对生产集群执行写入验收。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-real-executors-k8s-and-obs/summary.md`
- `.harness/evidence/2026-12-04-ops-real-executors-k8s-and-obs/commands.json`
- `.harness/evidence/2026-12-04-ops-real-executors-k8s-and-obs/review.md`

### Modify

- `business-overlay.json`
- `backend/modules/business/k8s/k8s.go`
- `backend/modules/business/k8s/helm/helm.go`
- `backend/modules/business/k8s/install/install.go`
- `backend/modules/business/k8s/ingress/ingress.go`
- `backend/modules/business/k8s/storage/storage.go`
- `backend/modules/business/observability/observability.go`
- `backend/modules/business/filedist/storage_service.go`
- `backend/modules/business/filedist/sftp_client.go`
- `backend/modules/business/filedist/transfer_engine.go`
- `backend/modules/business/filedist/filedist_handler.go`
- `backend/modules/business/metrics/metrics.go`
- `frontend/src/modules/business/k8s/ingress/IngressList.tsx`
- `frontend/src/modules/business/k8s/storage/StorageList.tsx`
- `frontend/src/modules/business/observability/MonitoringCenter.tsx`
- 按任务范围同步迁移、权限、locale、测试与 smoke。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 归属 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md) Batch 4，依赖 P0 止血、FileDist、K8s 上下文与监控趋势任务。
- `filedist` 对象存储优先复用 Base 已安装的 S3 SDK（避免重复引入不必要依赖）；新增 Go 依赖必须登记在 `business-overlay.json` 的 `goDependencies` 并经由 `check:business-foundation` 与 `go list -mod=readonly` 校验。

### Source References

- `.harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md`
- `backend/modules/business/k8s/helm/helm.go`
- `backend/modules/business/k8s/install/install.go`
- `backend/modules/business/k8s/ingress/ingress.go`
- `backend/modules/business/k8s/storage/storage.go`
- `backend/modules/business/observability/observability.go`
- `backend/modules/business/filedist/storage_service.go`

## Verification Plan

- Windows CGO 运行 `go test -race ./modules/business/k8s/... ./modules/business/observability/... ./modules/business/filedist/... ./modules/business/metrics/...`；前端运行 lint/type-check/build 及业务 smoke；在获授权隔离 K8s/MinIO/Prometheus 环境完成真实 provider 验收。

### Acceptance Criteria

- 隔离 K8s 集群实测 Helm Chart 真实 install → upgrade → rollback → uninstall，Ingress 与 PVC 真实 CRUD 并在集群侧生效且遵守 `NamespaceBinding` 403/409 契约；`k8s/install` 路由规范且可追踪真实任务终态。
- 隔离 Prometheus 可直接拉取 `http_sd` 端点发现启用中的 `MonitoringTarget`，目标探测返回真实可达状态；隔离 MinIO/S3 实测 FileDist 上传→SFTP 原子 rename 分发→远端 SHA-256 校验通过，且任务事件时间线非空。
- 新增 Go 依赖按 `business-overlay.json` 规范声明并通过 `check:business-foundation`、`go list -mod=readonly` 与 Windows CGO `-race`；所有写操作具完整权限、租户隔离、审计与最小角色矩阵证据。

## Linkage

- Task ID: 2026-12-04-ops-real-executors-k8s-and-obs
- Task Manifest: .harness/tasks/2026-12-04-ops-real-executors-k8s-and-obs/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-real-executors-k8s-and-obs/
- Review File: .harness/evidence/2026-12-04-ops-real-executors-k8s-and-obs/review.md

## Evidence Required

- 隔离 K8s/MinIO/Prometheus/SFTP 真实 provider 运行回执、最小角色 403 矩阵、新增迁移双路径验证、1440×900/390px 渲染证据与独立评审回执。

## Human Gates

- 新增 Go 依赖（如 Helm SDK/S3 SDK）及隔离真机 provider 写验收前确认授权；随父计划完成维护者最终验收。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
