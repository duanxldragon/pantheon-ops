# Deploy 与文件分发覆盖

## 路由和主要功能

本包覆盖[页面清单](../../../docs/audits/OPS-UX-PAGE-INVENTORY.md)中 `/business/deploy/**`、`/business/filedist/**` 共 8 条路径。历史 route-sweep 每条路径有 desktop、narrow、desktop-dark、intermediate、narrow-dark 五模式记录。部署入口来源于 `frontend/src/modules/business/deploy/index.ts`；文件分发来源于 `frontend/src/modules/business/filedist/index.ts`。

| 子范围   | 页面/流程                                        | 证据状态                                                                 |
| -------- | ------------------------------------------------ | ------------------------------------------------------------------------ |
| Deploy   | 模板、模板详情/预览、执行列表/详情、工作台、密钥 | 静态路由及初次管理员视口样本；模板配置和远端执行状态需当前候选复验。     |
| FileDist | 文件列表、上传、任务详情、删除/重试              | 有前端 smoke 及历史 UX-AUDIT-BASELINE 路由样本；上传链路依赖运行态服务。 |

实际执行终端、凭证脱敏和 FileDist 真上传均不能由静态截图证明。无凭据时不得连接生产 SSH/provider 或写入远端。

## 角色与错误状态

- 历史页面清单将模块路径、权限边界和代表性子视图列出；route-sweep 不包含真实非管理员权限矩阵。
- 既有 invalid task 回归和 ISSUE-001 修复记录见[问题台账](../../../docs/audits/OPS-UX-ISSUES.md)及相关 UX-06 证据。
- 菜单动态 seed、成功上传、删除确认/失败恢复及实时 SSH 结果未在本轮运行。
