# Execution Queue：2026-12-29-ops-next-stage-program

图例：`[x]` 已完成；`[ ]` 未开始；`[~]` 进行中。状态词仅用 harness 允许值（`planned` / `in-progress` / `completed` / `abandoned`）。本队列已吸收 `D:\Downloads\Pantheon-Ops-业务模块命名与导航架构调整实施任务书.md` 的 P0–P6 实施阶段；产品子任务均保持未完成，必须独立建包和留证。

## N0：基线落盘与治理对齐

- [x] `NEXT-001`（P0，`completed`）：残余收口、AlertCenter F7 截图、PR/CI/Sonar 合并（PR #323 已合入且 CI/Sonar 全绿；16 张 F7 截图与 capture-result 已归档）
- [ ] `NEXT-002`（P1，`planned`，依赖 `NEXT-001`）：method-consumption receipt 与 clean RC1 candidate 刷新

## N1：Applications 模块身份、持久化兼容与导航 IA

- [x] `NEXT-101`（P0，`completed`，依赖 `NEXT-001`）：全仓引用审计与迁移设计
  - 审计 `service`、`business.service`、`service.*` 集成 ID、菜单、路由、权限、i18n、overlay、模块治理状态、历史迁移和角色授权。
  - 产出新旧标识映射、菜单授权影响表、冲突检测、幂等迁移、回滚和 Human Gate 方案。
- [x] `NEXT-102`（P1，`completed`，依赖 `NEXT-101` + Human Gate）：后端 Applications 模块重命名
  - `backend/modules/business/service` → `backend/modules/business/applications`，同步 Go 包、组合根、Reader/Capability 注册。
  - 保留 `Business Service`、`Service Instance` 领域语义、数据库表和 API DTO 契约。
- [x] `NEXT-103`（P1，`completed`，依赖 `NEXT-102`）：前端模块与 Overlay 重命名
  - `ServiceModule` → `ApplicationsModule`，同步前端目录、组件 key、路由、菜单、`business-overlay.json`、测试和 i18n。
  - 保留旧 `/business/service-catalog` 路由兼容。
- [x] `NEXT-104`（P1，`completed`，依赖 `NEXT-103`）：模块治理 ID 与集成 ID 迁移
  - `business.service` → `business.applications`，迁移 `service.*` 与 `deploy.service.state` 集成 ID。
  - 保留模块启停状态、集成配置版本、审计历史；冲突时 fail-closed；迁移可重复、可回滚。
- [x] `NEXT-105`（P1，`completed`，依赖 `NEXT-104`）：导航信息架构与菜单分组
  - 使用系统菜单 `M` 目录节点组织资源管理、应用交付、可观测性等用户场景。
  - 保留业务模块独立启停、原菜单 ID、角色授权、页面/动作权限；空目录按权限和启用子项自动隐藏。
- [x] `NEXT-106`（P1/P2，`completed`，依赖 `NEXT-105`）：跨模块关联与架构边界回归
  - 回归 CMDB、BizScope、Applications、Deploy、Kubernetes、Observability、FileDist 的 capability/Reader 关联和依赖方向。
  - 覆盖 VM、Kubernetes、Deploy 回写、业务范围、告警监控和文件分发路径，禁止跨模块私表读取与循环依赖。
- [x] `NEXT-107`（P1，`completed`，依赖 `NEXT-106`）：文档、测试与交付收口
  - 更新模块清单、依赖矩阵、导航 IA、业务设计、STATUS、任务索引和证据。
  - 完成 race、前端门禁、菜单 seed 幂等、迁移 up/down/replay、权限矩阵、overlay/shared-drift/inheritance 和 Light/Dark 1440/390 证据。

## N2：残余架构边界与文档清债

- [x] `NEXT-201`（P2，`completed`，依赖 `NEXT-001`）：修复 `ARCH-F-03`，将 BizScope 跨模块引用检查能力化
- [x] `NEXT-202`（P2，`completed`，依赖 `NEXT-001`）：修复 `ARCH-F-04`，将 OpsInit dashboard 聚合改走受控读能力
- [x] `NEXT-203`（P2，`completed`，依赖 `NEXT-201`、`NEXT-202`）：同步模块治理文档与 capability 契约矩阵（`ARCH-F-05/07`）
- [x] `NEXT-204`（P2，`completed`，依赖 `NEXT-203`）：评估并收口 `deploy → cmdb` 遗留类型别名（`ARCH-F-10`）

## N3：体验减法、Warning Triage 与上线前外部 Gate

- [x] `NEXT-301`（P2，`completed`，依赖 `NEXT-105`、`NEXT-107`）：CMDB 列表与主机详情工作台交互减法收束，不扩功能
  - 行操作/批量操作收进更多菜单，采集入口统一进运维工作台；前端静态门禁、Playwright CMDB smoke 26/26 与 1440/390 Light/Dark 截图对比完成；`go -race` 受既有 gcc 环境缺口阻断已登记。
- [x] `NEXT-302`（P2，`completed`，依赖 `NEXT-001`）：权限合同 22 warning 与审计覆盖 74 warning 分类 triage，Base-first 项单独登记
  - 22 条权限 warning 逐条分类（17 正常/1 Type F 基线/4 Base-first）；74 条审计 warning 逐条分类，修复 Ops 业务真实缺口后降为 47，附带修复 applications 集成 ID 测试遗留。
- [ ] `NEXT-303`（P1 上线前，`planned`，依赖 `NEXT-002`、`NEXT-107`）：生产硬件 G2/G3 压测/恢复、RC1-012 人工签署与 `RELEASE_GATE_TOKEN` 配置

## 明确排除 / 后置

- **K8s / ArgoCD 新功能演进**：整体后置，仅维持既有可停用模块形态。
- **CMDB 新功能与 Windows WinRM 真机**：CMDB 已冻结，WinRM 列入 RC1 排除。
- **pantheon-base UI 扩张**：Base 维持维护模式；本次导航和业务模块工作只改 Ops 业务层。
- **机械替换领域 Service**：不改 `biz_service` 表、不改 Kubernetes 原生 Service、不改 `business:service:*` 权限 key、不立即改 `/business/service` API group。
