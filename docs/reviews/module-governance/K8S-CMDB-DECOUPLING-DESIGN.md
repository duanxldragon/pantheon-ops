---
title: K8s 核心与 CMDB 子能力解耦设计
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/k8s-cmdb-decoupling.md
  - docs/architecture/module-governance/ADR-002-module-integration.md
---

# K8s 核心与 CMDB 子能力解耦设计

对应任务 `2026-12-22-ops-mg-p2-k8s-decoupling`（P2-1~P2-3）。

## 核心与扩展边界

- 核心：cluster、namespace、workload、configmap、secret、service、ingress、storage、helm、release、rbac、backup 及 sync 引擎主体，不依赖 CMDB。
- 扩展子功能：
  - `k8s/install` 主机校验/远程安装 → 集成 `k8s.cmdb.remote_install`。
  - `k8s/sync` VM 发现适配器 → 集成 `k8s.cmdb.vm_discovery`。
  - 集群业务域归属与血缘名称 → 集成 `k8s.bizscope.scope`。

## 实现

- `InitK8sModule` 保持兼容签名（`hostService` 可为 nil），新增 `InitK8sModuleWithOptions(..., Options{IntegrationEnabled})`；组合根通过 options 注入集成 gate。
- `InstallService.Create` 在 `hostService == nil` 或 `k8s.cmdb.remote_install` 关闭时返回 403 `integration_disabled`，不再跳过主机校验。
- `VMProbeAdapter.Discover` 在 `k8s.cmdb.vm_discovery` 关闭时返回 `integration_disabled`；`SyncEngine.SetIntegrationEnabledChecker` 负责注入。
- `ClusterService.getBusinessScope` 在 `k8s.bizscope.scope` 关闭或 reader 缺失时返回 `integration_disabled`。
- K8s 核心路由、迁移与后台任务不因 CMDB/BizScope 关闭而整体 disabled。
- 前端 `k8s/featureStatus.ts` 计算三个子功能状态（available / integration_disabled / dependency_disabled / external_not_configured / init_failed），`InstallPanel` 展示状态标签并在 remoteInstall 不可用时禁用新建安装任务按钮。

## 残留

- `VMProbeAdapter` 仍直接读写 `biz_cmdb_host` 连通性字段；集成关闭时已 fail-closed，后续可改为 capability 注入（P3-1 跟踪）。
