# UX-00-AUDIT-BASELINE 路由种子与分包

## 静态路由来源

基线路由种子以[页面清单](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)的 37 条规范路径为权威快照：八个 Ops 模块的 33 条业务路径，加 4 条共享入口。清单逐条记录组件注册、声明权限、入口类型和五模式采样结果。

- 业务路由声明：`frontend/src/modules/business/{bizscope,service,cmdb,deploy,k8s,filedist,observability,cicd}/index.ts`。
- 业务模块聚合及组件注册：`frontend/src/modules/businessOverlay.ts`、`frontend/src/core/router/businessOverlayComponentRegistry.ts`、`backend/modules/business/business_overlay_registry.go`。
- 路由聚合：`frontend/src/core/router/modules.ts`。共享入口的运行态菜单与 IAM 权限归入 Shell 审查，不因本业务静态种子而视为已验收。
- 扫描结果：[`route-sweep.json`](../../../docs/audits/OPS-UX-EVIDENCE/route-sweep.json)；37 个规范路径在 desktop、narrow、desktop-dark、intermediate、narrow-dark 各有一个样本。

## 唯一审查包分配

以下前缀彼此不重叠，页面清单中的每条规范路径据此只归入一个 A1 包。路径数量按静态清单核对。

| A1 审查包                                                                | 路由集合                                                                           | 数量 | 关键子视图 / 备注                                                                                                |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---: | ---------------------------------------------------------------------------------------------------------------- |
| [Shell](../../tasks/2026-12-02-ops-ux-audit-shell/manifest.json)         | `/dashboard`、`/system/profile`、`/auth/security`、`/system/operation-log`         |    4 | 首页、个人入口、审计与共享壳层；其他 IAM/审计子路由不在这 4 个样本内，仍待枚举。                                 |
| [Resources](../../tasks/2026-12-02-ops-ux-audit-resources/manifest.json) | `/business/business-scope/**`、`/business/service-catalog/**`、`/business/cmdb/**` |   12 | 业务域主机/目录/环境/绑定；服务目录 applications/services/instances 子路由；CMDB 主机详情、分组和标签。          |
| [Deploy](../../tasks/2026-12-02-ops-ux-audit-deploy/manifest.json)       | `/business/deploy/**`、`/business/filedist/**`                                     |    8 | 包、模板、凭据、任务详情；文件与任务列表/详情。任务目标和事件是详情子视图。                                      |
| [K8s](../../tasks/2026-12-02-ops-ux-audit-k8s/manifest.json)             | `/business/k8s/**`、`/business/cicd/argocd`                                        |    9 | 集群及节点/Namespace/ConfigMap/Secret，工作负载/Pod/事件/日志，发布、Service、Ingress、Storage、备份和 Argo CD。 |
| [OBS](../../tasks/2026-12-02-ops-ux-audit-obs/manifest.json)             | `/business/observability/**`                                                       |    4 | 监控、告警、日志和链路追踪；连接及查询结果依赖 provider。                                                        |

详情参数以 `:id` 表示。合成缺失对象 `999999` 仅用于对应页面的 404 路径样本，不能代替存在对象或权限拒绝验收。

## 路径别名与运行态可见性

- 当前 37 条是组件注册表中的规范路径集合；页面清单记录的 `/business/service-catalog/applications`、`services`、`instances` 是单独规范子路由，不合并为别名。
- 文件分发的 `hosts` 是 API `targets` 别名，不是新增前端路由。静态路由来源未确认其他应计入本轮的 URL 别名。
- 路由声明权限来自业务模块静态配置。动态菜单 seed、租户配置、角色和模块开关可能改变实际可见集合，基线扫描尚未完成登录态对账。
- 基线扫描以管理员身份进行。UX-06 后续真实部门角色仅覆盖三条合成失效深链；普通/只读/审计角色、全量租户和全部子视图继续作为开放验收项，不能反推为此处已覆盖。

## 缺口处置

页面清单包含逐路径组件/权限/子视图，以上映射将其唯一分配给审查包。运行时菜单、普通角色和动态模块条件需在可用隔离夹具上复测；若启动或身份夹具不可用，保留具体阻塞条件，不以静态路由替代。
