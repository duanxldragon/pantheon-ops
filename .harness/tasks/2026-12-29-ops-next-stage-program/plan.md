# Plan：2026-12-29-ops-next-stage-program

权威输入：`docs/harness/tasks/Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md`（基线 `16d4cb07`）。本计划将其 P0–P6 分解到当前 Ops 队列；不复制旧的 middleware/VM-only 方案。

1. **N0 基线落盘（`NEXT-001` → `NEXT-002`）**：完成残余收口、F7 视觉证据、PR/CI/Sonar、method-consumption receipt 和 clean RC1 candidate。
2. **N1 Applications 身份与导航迁移（`NEXT-101` → `NEXT-107`）**：
   - `NEXT-101`：全仓引用审计、标识映射、菜单授权影响、冲突/幂等/回滚迁移设计，过 Human Gate。
   - `NEXT-102`：后端 `service` → `applications` 重命名，保留 Business Service/Service Instance 领域语义、表和 API DTO。
   - `NEXT-103`：前端模块、组件 key、路由/菜单声明、Overlay、测试和 i18n 重命名，保留旧页面路由兼容。
   - `NEXT-104`：迁移 `business.service`、`service.*`、`deploy.service.state` 治理/集成 ID，保留状态、配置、审计和回滚能力。
   - `NEXT-105`：使用系统 `M` 目录节点实现资源管理/应用交付/可观测性导航分组，验证权限、模块启停和空目录裁剪。
   - `NEXT-106`：回归 CMDB、BizScope、Applications、Deploy、Kubernetes、Observability、FileDist 的 capability/Reader 关联和边界。
   - `NEXT-107`：完成文档、测试、迁移、菜单 seed、权限矩阵、overlay/inheritance、前端视觉证据和交付 review。
3. **N2 残余架构与文档清债（`NEXT-201` → `NEXT-204`）**：继续能力化修复 ARCH-F-03/04，补齐 ARCH-F-05/07 文档与 capability 矩阵，收口 ARCH-F-10。
4. **N3 体验与上线 Gate（`NEXT-301` → `NEXT-303`）**：在新导航 IA 稳定后完成 CMDB 交互减法、warning triage、生产规模/恢复压测、RC1-012 和外部 Secret Gate。

## 全局兼容约束

- 不修改 `pantheon-base`、`foundation-release.lock.json` 或共享 Base 源码。
- 不重命名 `biz_application`、`biz_service`、`biz_service_instance`。
- 不修改 `business:service:*` 权限 key，不立即修改 `/business/service` API group。
- 保留旧 `/business/service-catalog` 路由、菜单 ID、角色授权和历史审计。
- 迁移必须检测新旧 ID 冲突，冲突 fail-closed；重复执行幂等，并提供反向迁移/回滚路径。
- `k8s/service/` 与 Kubernetes 原生 Service 不得被业务模块重命名误伤。
