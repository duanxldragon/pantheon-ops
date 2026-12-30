---
title: Ops 业务导航 IA 与 Applications 身份说明
doc_type: Design
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md
  - docs/architecture/module-governance/module-dependency-matrix.md
---

# Ops 业务导航 IA 与 Applications 身份说明

## 1. 模块身份

`business.applications` 是模块治理与代码目录的 canonical identity；业务领域仍保留 `Application → Service → ServiceInstance` 语义。为兼容既有客户端和历史数据，下列合同不变：

- API group `/api/v1/business/service` 与旧页面 `/business/service-catalog/**`。
- 权限 key `business:service:*`、错误/i18n namespace `business.service.*`。
- `biz_application`、`biz_service`、`biz_service_instance` 表名与历史审计。
- 旧 module/integration ID 仅用于兼容读取和一次性迁移；新写入使用 `business.applications` 与 `applications.*` canonical IDs。

## 2. 菜单树

导航目录由不进入 Module Governance Catalog 的 `business.navigation` 纯装配 owner 持有。它没有 API、数据库表、capability 或业务依赖；业务模块仍独立注册、启停和拥有页面/动作权限。

```text
Resource Management (M) /business/resources
├── CMDB (M) /business/cmdb
└── Kubernetes (M) /business/k8s

Application Delivery (M) /business/application-delivery
├── Applications (C) /business/service-catalog
├── Deploy (M) /business/deploy
└── ArgoCD (C) /business/cicd/argocd

Observability (C/root) /business/observability
Business Scope (C/root) /business/business-scope
File Management (M + C) /business/filedist
```

目录与页面的关系：

1. M 节点只承担目录和排序，不替代模块 owner，也不承载页面/动作权限。
2. 现有子节点只更新 `parent_id`，保留 menu ID、角色绑定、页面/动作权限、route/path 和 module owner。
3. 角色导航按系统菜单服务的祖先补全规则返回；用户没有任何可见子项时不会选中目录。
4. seed 每次重放刷新目录的可见性；当没有可见非 F 子项时，目录 `is_visible=0`，避免空目录。
5. 目录标题由 `business.navigation` seed 提供 `zh-CN/en-US/ja-JP/ko-KR/fr-FR` 五语言值；既有模块 i18n namespace 不迁移。

## 3. 依赖方向

| Consumer      | Owner contract                                                                          | 约束                                              |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------- |
| CMDB          | `BizScopeReader`、`ServiceInstanceReferenceReader`                                      | 不读取 BizScope/Applications 私表                 |
| BizScope      | `CMDBHostReader`、`CMDBOwnershipCommand`                                                | 不读取 CMDB 私表                                  |
| Applications  | `BizScopeReader`、`CMDBHostReader`、`K8sTargetReader`、`DeploymentReferenceReader`      | Service 领域只能经 capability/Reader 验证外部引用 |
| Deploy        | Applications `Reader`、`ServiceInstanceStateApplier`、CMDB capability、`BizScopeReader` | 状态回写经 owner transaction seam                 |
| Kubernetes    | `BizScopeReader`、CMDB capability（受控安装/探测子功能）                                | 核心 K8s 资源不依赖 CMDB                          |
| Observability | `CMDBHostReader`、`BizScopeReader` setter                                               | 外部查询/告警沿用现有 fail-closed 规则            |
| FileDist      | `TargetSelectionCapability`、Base Job Authorization                                     | CMDB 目标选择可选，手工目标仍走授权/指纹校验      |

`npm run check:business-boundaries` 与 `npm run check:boundaries -- --strict` 是该矩阵的自动门禁；`backend/modules/business/architecture_contract_test.go` 固化关键接口的编译期实现关系。

## 4. 交付边界

本 IA 只收口结构和兼容合同，不代表真实生产规模、Redis/Kubernetes/SSH/ArgoCD 外部验收或 RC1-012 人工签署已完成。NEXT-201～204 的架构债务仍按队列后续执行。
