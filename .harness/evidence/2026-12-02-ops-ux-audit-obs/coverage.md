# Observability 覆盖

## 页面、路径和视口

本包覆盖[页面清单](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)登记的 4 条 `/business/observability/**` 路径。历史 route-sweep 每条有 desktop、narrow、desktop-dark、intermediate、narrow-dark 五模式截图；路由注册见 `frontend/src/modules/business/observability/index.ts`。

| 子流程                | 初始路径覆盖           | 运行态边界                                                      |
| --------------------- | ---------------------- | --------------------------------------------------------------- |
| 指标概览/趋势与数据源 | 路由、组件及五视口样本 | 未连接可用 metrics provider，不证明查询结果、时区/范围及空态。  |
| 告警规则/通知         | 页面及配置入口样本     | 未验证真实触发、通知送达、权限与静默/恢复生命周期。             |
| 日志/链路检索         | 页面清单中的查询入口   | 未有本轮有效数据集，无法验证跨页上下文、关联 trace 或结果分页。 |

样本是初次 route-sweep 的管理员视口，不代表端到端 Provider 或普通/只读角色验收。
