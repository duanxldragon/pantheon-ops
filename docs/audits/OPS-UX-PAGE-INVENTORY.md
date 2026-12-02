# Pantheon Ops 页面清单

基线为 cad21479 与 Base v0.19.1。以下 37 条是八个 Ops 注册模块的 33 条路由、外加 4 条共享入口样本。模块菜单列来自模块声明的静态路径。动态菜单 seed、租户配置和角色仍需运行态交叉核对。所有路由均进入管理员五模式浏览器采样，初次采样可能含加载态。详见[证据索引](OPS-UX-EVIDENCE/README.md)。

| 规范路径                                 | 组件注册                                                                                               | 路由权限                                    | 入口/类型     | 浏览器采样 |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------- | ------------- | ---------- |
| `/dashboard`                             | Dashboard                                                                                              | `platform:dashboard:view`                   | 首页          | 5/5        |
| `/system/profile`                        | ProfileCenter                                                                                          | `已登录`                                    | 个人菜单      | 5/5        |
| `/auth/security`                         | SecurityCenter                                                                                         | `继承路由权限`                              | 个人菜单      | 5/5        |
| `/system/operation-log`                  | OperationLog                                                                                           | `继承路由权限`                              | 系统审计      | 5/5        |
| `/business/business-scope`               | [business/bizscope/BizScopeList](../../frontend/src/modules/business/bizscope/index.ts)                | `business:bizscope:list`                    | 模块菜单      | 5/5        |
| `/business/business-scope/:id`           | [business/bizscope/BizScopeDetail](../../frontend/src/modules/business/bizscope/index.ts)              | `business:bizscope:view`                    | 深链/页内入口 | 5/5        |
| `/business/business-scope/host-binding`  | [business/bizscope/HostBinding](../../frontend/src/modules/business/bizscope/index.ts)                 | `business:bizscope:view`                    | 模块菜单      | 5/5        |
| `/business/business-scope/environments`  | [business/bizscope/EnvironmentList](../../frontend/src/modules/business/bizscope/index.ts)             | `business:bizscope:environment`             | 模块菜单      | 5/5        |
| `/business/service-catalog`              | [business/service/ServiceCatalog](../../frontend/src/modules/business/service/index.ts)                | `business:service:list`                     | 模块菜单      | 5/5        |
| `/business/service-catalog/applications` | [business/service/ServiceCatalog](../../frontend/src/modules/business/service/index.ts)                | `business:service:list（父级）`             | 模块菜单      | 5/5        |
| `/business/service-catalog/services`     | [business/service/ServiceCatalog](../../frontend/src/modules/business/service/index.ts)                | `business:service:list（父级）`             | 模块菜单      | 5/5        |
| `/business/service-catalog/instances`    | [business/service/ServiceCatalog](../../frontend/src/modules/business/service/index.ts)                | `business:service:list（父级）`             | 模块菜单      | 5/5        |
| `/business/cmdb/host`                    | [business/cmdb/host/CmdbHostList](../../frontend/src/modules/business/cmdb/index.ts)                   | `business:cmdb:host:view`                   | 模块菜单      | 5/5        |
| `/business/cmdb/host/:id`                | [business/cmdb/host/CmdbHostDetail](../../frontend/src/modules/business/cmdb/index.ts)                 | `business:cmdb:host:detail`                 | 深链/页内入口 | 5/5        |
| `/business/cmdb/group`                   | [business/cmdb/group/CmdbGroupList](../../frontend/src/modules/business/cmdb/index.ts)                 | `business:cmdb:group:view`                  | 模块菜单      | 5/5        |
| `/business/cmdb/label`                   | [business/cmdb/label/CmdbLabelSchemaList](../../frontend/src/modules/business/cmdb/index.ts)           | `business:cmdb:label:view`                  | 模块菜单      | 5/5        |
| `/business/deploy/package`               | [business/deploy/package/DeployPackageList](../../frontend/src/modules/business/deploy/index.ts)       | `business:deploy:package:view`              | 模块菜单      | 5/5        |
| `/business/deploy/template`              | [business/deploy/template/DeployTemplateList](../../frontend/src/modules/business/deploy/index.ts)     | `business:deploy:template:list`             | 模块菜单      | 5/5        |
| `/business/deploy/task`                  | [business/deploy/task/DeployTaskList](../../frontend/src/modules/business/deploy/index.ts)             | `business:deploy:task:view`                 | 模块菜单      | 5/5        |
| `/business/deploy/credential`            | [business/deploy/credential/DeployCredentialList](../../frontend/src/modules/business/deploy/index.ts) | `business:deploy:credential:list`           | 模块菜单      | 5/5        |
| `/business/deploy/task/:id`              | [business/deploy/task/DeployTaskDetail](../../frontend/src/modules/business/deploy/index.ts)           | `business:deploy:task:detail`               | 深链/页内入口 | 5/5        |
| `/business/k8s/cluster`                  | [business/k8s/cluster/ClusterList](../../frontend/src/modules/business/k8s/index.ts)                   | `business:k8s:cluster:list`                 | 模块菜单      | 5/5        |
| `/business/k8s/cluster/:id`              | [business/k8s/cluster/ClusterDetail](../../frontend/src/modules/business/k8s/index.ts)                 | `business:k8s:cluster:view`                 | 深链/页内入口 | 5/5        |
| `/business/k8s/workload`                 | [business/k8s/workload/WorkloadList](../../frontend/src/modules/business/k8s/index.ts)                 | `business:k8s:workload:list`                | 模块菜单      | 5/5        |
| `/business/k8s/release`                  | [business/k8s/release/ReleaseList](../../frontend/src/modules/business/k8s/index.ts)                   | `business:k8s:release:list`                 | 模块菜单      | 5/5        |
| `/business/k8s/service`                  | [business/k8s/service/ServiceList](../../frontend/src/modules/business/k8s/index.ts)                   | `business:k8s:service:list`                 | 模块菜单      | 5/5        |
| `/business/k8s/ingress`                  | [business/k8s/ingress/IngressList](../../frontend/src/modules/business/k8s/index.ts)                   | `business:k8s:ingress:list`                 | 模块菜单      | 5/5        |
| `/business/k8s/storage`                  | [business/k8s/storage/StorageList](../../frontend/src/modules/business/k8s/index.ts)                   | `business:k8s:storage:list`                 | 模块菜单      | 5/5        |
| `/business/k8s/backup`                   | [business/k8s/backup/BackupList](../../frontend/src/modules/business/k8s/index.ts)                     | `business:k8s:backup:list`                  | 模块菜单      | 5/5        |
| `/business/filedist/files`               | [business/filedist/FiledistList](../../frontend/src/modules/business/filedist/index.ts)                | `business:filedist:list`                    | 模块菜单      | 5/5        |
| `/business/filedist/tasks`               | [business/filedist/FiledistList](../../frontend/src/modules/business/filedist/index.ts)                | `business:filedist:list`                    | 深链/页内入口 | 5/5        |
| `/business/filedist/tasks/:id`           | [business/filedist/FiledistDetail](../../frontend/src/modules/business/filedist/index.ts)              | `business:filedist:list`                    | 深链/页内入口 | 5/5        |
| `/business/observability/monitoring`     | [business/observability/MonitoringCenter](../../frontend/src/modules/business/observability/index.ts)  | `business:observability:metric_source:view` | 模块菜单      | 5/5        |
| `/business/observability/alerts`         | [business/observability/AlertCenter](../../frontend/src/modules/business/observability/index.ts)       | `business:observability:alert_rule:view`    | 模块菜单      | 5/5        |
| `/business/observability/logs`           | [business/observability/LogExplorer](../../frontend/src/modules/business/observability/index.ts)       | `business:observability:logs:view`          | 模块菜单      | 5/5        |
| `/business/observability/traces`         | [business/observability/TraceExplorer](../../frontend/src/modules/business/observability/index.ts)     | `business:observability:traces:view`        | 模块菜单      | 5/5        |
| `/business/cicd/argocd`                  | [business/cicd/argocd/ArgoCDList](../../frontend/src/modules/business/cicd/index.ts)                   | `business:cicd:argocd:list`                 | 模块菜单      | 5/5        |

| 模块        | 路由内子视图和跨页入口                                                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 业务域/服务 | 域详情包含主机关联、目录摘要、环境分页和绑定抽屉。服务目录的 applications、services、instances 是子路由，业务域摘要通过查询条件带入作用域。 |
| CMDB        | 主机列表、详情深链及同页查看弹层。分组、标签独立路由。主机详情支持服务实例关系与状态快照。                                                  |
| 部署        | 模板编排、包版本、凭据、任务创建向导和执行详情。目标/步骤/结果是详情子视图。                                                                |
| Kubernetes  | 集群详情下有节点、Namespace、ConfigMap、Secret。工作负载下有 Pod、事件、日志。发布、Service、Ingress、Storage、备份与 GitOps 有独立入口。   |
| 文件分发    | 文件与任务是独立入口。任务详情下有目标和事件。API 的 hosts 是 targets 别名。                                                                |
| 观测        | 监控、告警、日志与追踪各有独立页面，连接和执行结果依赖数据源。                                                                              |
| 共享        | 平台壳层、仪表板、个人中心、安全中心、操作日志。其他 IAM、审计子路由和实际角色矩阵待覆盖。                                                  |

参数页以 ID 999999 作为缺失样本。CMDB 和部署的存在对象覆盖以现有 Playwright 回执为准。登录为采样入口，计数未纳入 37 条受保护路由。
