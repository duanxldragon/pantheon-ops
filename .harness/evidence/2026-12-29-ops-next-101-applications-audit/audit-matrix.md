# NEXT-101 Applications 审计矩阵

审计日期：2026-12-29。审计范围为 `pantheon-ops`，明确排除 `pantheon-base` 与 `backend/modules/business/k8s/service/**`。

| 领域                  | 当前命中                                                                                    | 本轮处理                                | 兼容约束                                   |
| --------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------ |
| 后端业务包            | `backend/modules/business/service/**`、`package service`、opsinit/deploy 导入               | NEXT-102 物理目录和 Go 包迁移           | 不改 Base；不误伤 `k8s/service/**`         |
| 模块身份              | `business.service`、`moduleService`、治理测试                                               | NEXT-104 迁移到 `business.applications` | 保留旧治理状态/迁移映射，避免直接删除旧 ID |
| API                   | `/business/service`、旧 `/business/service-catalog`                                         | 保持现状，后续加兼容路由/新语义         | 任务书明确暂不改 API group，旧路由继续可用 |
| 权限                  | `business:service:list/view/create/update/delete`                                           | 保持现状                                | 不批量改权限 key                           |
| 错误与 i18n namespace | `business.service.*`                                                                        | 保持现状，后续双读/过渡                 | 任务书明确不批量替换错误码与 namespace     |
| 数据库                | `biz_application`、`biz_service`、`biz_service_instance`                                    | 保持现状                                | 不重命名表、不新增已发布迁移覆盖           |
| 前端模块              | `frontend/src/modules/business/service/**`、`ServiceModule`、Overlay 路径                   | NEXT-103 迁移到 Applications            | 保留旧 route alias 与旧菜单 ID             |
| 导航                  | `/business/service-catalog`、菜单 module `business.service`                                 | NEXT-105 使用系统 `M` 目录节点分组      | 不伪造 business module，不删除角色绑定     |
| 集成 ID               | `service.k8s.target`、`service.cmdb.host`、`service.bizscope.scope`、`deploy.service.state` | NEXT-104 新 ID + 旧 ID 映射             | 迁移需幂等，旧记录可解析                   |
| 测试/Smoke            | `frontend/tests/smoke/business/service/**`、Go service/deploy/opsinit 测试                  | NEXT-107 同步路径/断言                  | 保留覆盖旧合同兼容场景                     |

## 启动顺序

1. NEXT-102：后端目录/包名纯重命名。
2. NEXT-103：前端目录、导出名和 Overlay 重命名。
3. NEXT-104：模块治理 ID 与集成 ID 迁移。
4. NEXT-105：菜单目录和导航 IA。
5. NEXT-106/107：关联回归、文档、Smoke 与交付收口。

## 禁止批量替换清单

- `business:service:*`
- `/business/service`
- `business.service.*` 错误 key和 i18n namespace
- `biz_application`、`biz_service`、`biz_service_instance`
- `backend/modules/business/k8s/service/**`
