# CMDB、业务归属与服务目录覆盖

## 静态路由与视口

本包负责 [`/business/business-scope/**`、`/business/service-catalog/**`、`/business/cmdb/**`](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)，共 12 条规范路径。保留的 route-sweep 每条路径有五模式截图记录；候选基线与证据边界见[索引](../../../docs/audits/OPS-UX-EVIDENCE/README.md)。

| 范围     | 已列页面/子视图                                        | 当前证据边界                                                |
| -------- | ------------------------------------------------------ | ----------------------------------------------------------- |
| 业务域   | 列表、详情、主机关联、目录摘要、环境分页、主机绑定抽屉 | 初次管理员截图；失效详情 003 的终态在后续 UX-06 回归。      |
| 服务目录 | 目录及 applications、services、instances 子路由        | 静态路径和组件已登记；真实域/服务数据的双向关联待逐项复验。 |
| CMDB     | 主机列表/详情、动态分组、标签、服务实例关系与状态快照  | 路由及五模式截图；缺失主机的初始截图可能仍在加载态。        |

来源包括 `frontend/src/modules/business/{bizscope,service,cmdb}/index.ts`、`BizScopeDetail.tsx`、`CmdbHostDetail.tsx`、`ServiceInstanceDetails.tsx`。已有 CMDB 与 service smoke 作为回归入口，具体测试见 task manifest 的 sourceRefs。

## 角色、数据和状态

- 基线扫描使用管理员和合成详情 ID；未验证普通/只读角色的动态菜单或全量租户范围。
- 后续 UX-06 用真实部门范围角色访问业务域/K8s/FileDist 三个失效深链，不能替代 CMDB 资源数据范围矩阵。
- 业务域失效详情主对象优先加载、权限出口及环境分页回归见 [OPS-UX-ISSUE-003](../../../docs/audits/OPS-UX-ISSUES.md) 和[UX-06 证据](../2026-12-02-ops-ux-final-acceptance/summary.md)。
- CMDB 成功对象到服务实例、资源关系的可见性与反向入口需用有效隔离样本复测；当前记录不把 999999 当作真实资源。
