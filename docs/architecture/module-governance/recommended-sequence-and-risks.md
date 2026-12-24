---
title: Ops 模块化治理 P0-9 推荐实施顺序与风险清单
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/architecture/module-governance/ADR-001-module-activation.md
  - docs/architecture/module-governance/ADR-002-module-integration.md
  - docs/architecture/module-governance/ADR-003-composition-root.md
  - docs/architecture/module-governance/ADR-004-settings-and-scope.md
---

# P0-9 推荐实施顺序与风险清单

## 1. 推荐实施顺序（对应任务书 §12 阶段 A–J）

| 顺序 | 任务                                         | 阶段 | 前置               | 主要交付                                                                                |
| ---- | -------------------------------------------- | ---- | ------------------ | --------------------------------------------------------------------------------------- |
| 1    | `2026-12-22-ops-mg-p0-baseline-inventory`    | A    | 无                 | 基线报告、模块资产清单（**已完成**）                                                    |
| 2    | `2026-12-22-ops-mg-p0-dependency-lifecycle`  | B    | A                  | 依赖矩阵、生命周期清单（**已完成**）                                                    |
| 3    | `2026-12-22-ops-mg-p0-decoupling-boundaries` | B    | A                  | CMDB-BizScope、K8s-CMDB、前后端注册、设置边界（**已完成**）                             |
| 4    | `2026-12-22-ops-mg-p0-adr`                   | C    | A/B                | ADR-001~004、本清单（**已完成**）                                                       |
| 5    | `2026-12-22-ops-mg-p1-catalog-state`         | D    | C + 维护者 P0 审查 | Module Catalog、desired/runtime 状态、依赖校验器、集成模型、存储迁移（候选 `000061+`）  |
| 6    | `2026-12-22-ops-mg-p1-settings-entry`        | E    | D                  | Ops 业务设置入口（模块管理/集成/诊断/平台业务配置）、权限/菜单/审计、五语言、Playwright |
| 7    | `2026-12-22-ops-mg-p1-composition-root`      | F    | D                  | 组合根职责拆分、模块 Adapter、装配计划、失败回滚、后台任务统一生命周期、健康诊断        |
| 8    | `2026-12-22-ops-mg-p1-cmdb-bizscope`         | G    | B/C/F              | CMDB 无 BizScope 独立运行、BizScope 关联可选能力、前端适配、迁移验证                    |
| 9    | `2026-12-22-ops-mg-p2-k8s-decoupling`        | H    | G/F                | K8s 核心独立、install/sync CMDB 依赖收敛、子功能状态                                    |
| 10   | `2026-12-22-ops-mg-p2-module-dependencies`   | I    | B/F                | Service 依赖分层、Deployment 队列生命周期、Observability/FileDist/CICD 降级             |
| 11   | `2026-12-22-ops-mg-p3-governance-gates`      | J    | G/H/I              | 跨模块依赖治理、模块化静态检查、开发规范文档                                            |
| 12   | `2026-12-22-ops-mg-acceptance`               | 验收 | 全部               | 同候选验收矩阵、独立评审、收口                                                          |

**建议额外前置（在 P1 开始前/中插入）**：

- 修正 P0-7 发现的 `business-overlay.json` `components` 缺失 3 键（`CmdbScriptList`/`CmdbScheduleList`/`CmdbAgentList`）与前端双聚合入口不一致，避免 `rebuild-from-base` 生成漂移。
- 确认当前 Phase 4 未提交改动的归属与提交状态，避免 P1 改动叠加在脏基线上。
- 若决定将普通运行参数写入契约纳入 Base Business Runtime Settings 写入/版本能力，先立 Base-first 任务并等待正式 Foundation Release，不阻塞 P1 治理表落地。

## 2. 风险清单

| 编号 | 风险                                                                                                                                                                                                                            | 影响                                                        | 缓解                                                                                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| R-01 | 当前工作区脏（42 个 M + 51 个未跟踪，含 Phase 4 未提交改动与用户任务书）                                                                                                                                                        | 基线不一致、误提交/误清理他人改动                           | 每个实现任务开工前重新核对 HEAD/工作区；只提交本任务范围文件；不提交未跟踪用户任务书；不 `git reset/checkout` 清理既有改动 |
| R-02 | P0-7 发现 `business-overlay.json` `components` 33 条 vs 前端/后端 registry 36 条                                                                                                                                                | `rebuild:from-base` 重新生成注册表可能丢失 3 个 CMDB 组件键 | P1 前同步 manifest 并重新生成/校验                                                                                         |
| R-03 | 后台任务缺口：Observability AlertEvaluator、K8s backup 未注册 Shutdown Hook；Observability/K8s RBAC/sync/backup 使用 `context.Background()`；Deploy queue/CMDB schedule/recording/Observability/K8s RBAC/sync/backup 无条件启动 | 停机泄漏、模块停用后仍运行                                  | P1-12 统一 parent context + 模块生命周期；生命周期/goroutine 泄漏/race 测试                                                |
| R-04 | `k8s/sync/infra_adapters.go` 直接写 `biz_cmdb_host` 表                                                                                                                                                                          | 跨模块写表、CMDB 关闭时运行异常                             | P2 改为 capability 或禁用适配器；静态检查禁止跨模块写表                                                                    |
| R-05 | `filedist` 直接 import `cmdb` 包类型、`observability` 直接查 `bizscope` 表/import `cmdb/host`、`k8s/install` 持有 `*host.HostService`、`deploy` 回退 `bizscope.NewService(db)`                                                  | 无法独立控制集成、耦合难拆                                  | P1/P2 收敛为 capability/接口；静态检查 import 方向                                                                         |
| R-06 | 关闭 BizScope 集成可能影响 `service`/`deploy`/`credential`/`k8s`/`observability` 数据权限或业务准入                                                                                                                             | 数据越权或功能异常                                          | ADR-002/004 明确 required/optional；保持 fail-closed；多租户/DataScope 正反例测试；会扩大可见范围的改动必须阻断            |
| R-07 | Base Business Runtime Settings 缺写入/版本契约                                                                                                                                                                                  | 模块治理配置无法复用 Base 设置                              | ADR-004 采用 Ops 专用表；如需统一写入走 Base-first 正式 Release                                                            |
| R-08 | `opsinit.Init` 改造面大，`contracts.RegisterBackendModules` 的 Migrate/Bootstrap 同时启动任务（如 `k8s.go:211-226`）                                                                                                            | 重复启动/漏启动/半启动残留                                  | 轻量 Adapter、Migrate/Start 分离、失败逆序 Stop、默认行为回归、CGO `-race`                                                 |
| R-09 | 模块 ID/权限 key/集成 ID 命名与现有 `business.*`/190+ 权限键冲突                                                                                                                                                                | 菜单/权限/路由冲突                                          | P1-1/P1-7 做冲突检查；沿用现有命名规范                                                                                     |
| R-10 | 迁移编号 `000061+` 与双副本/overlay 登记遗漏                                                                                                                                                                                    | 启动失败/漂移                                               | 遵循 `business-overlay.json businessMigrations` 与生成副本流程；测试库验证 up/down                                         |
| R-11 | 多实例重复执行（Deploy queue/ArgoCD/Observability/K8s RBAC/K8s backup 无 leader election）                                                                                                                                      | 重复通知/重复对账                                           | P1/P2 说明多实例行为或引入租约（仅在真实需要时）                                                                           |
| R-12 | 前端 `registeredModules` 静态聚合，无模块状态门控；仅 RBAC 隐藏                                                                                                                                                                 | 停用后仍可直达页面/API                                      | P1-6/P1-7 模块状态 API + 路由守卫 + 后端 API 独立校验                                                                      |
| R-13 | Base 共享契约扩展需求                                                                                                                                                                                                           | 跨仓阻塞                                                    | Base-first 任务 + 正式 Foundation Release 消费，不本地覆写 Base-owned 文件                                                 |
| R-14 | 工作区中未跟踪用户任务书（`.harness/CMDB_Phase3_First_Batch_Task_Pack.md`、`docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`、`docs/reviews/pantheon-ops-module-governance-taskbook.md`）                                     | 误提交                                                      | 加入 doNotTouch；只读输入不修改                                                                                            |

## 3. P0 验收门槛 10 项核对

| #   | 门槛项                             | 产物                                                                          | 状态   |
| --- | ---------------------------------- | ----------------------------------------------------------------------------- | ------ |
| 1   | 仓库基线报告                       | `docs/architecture/module-governance/repository-baseline.md`                  | 已完成 |
| 2   | 模块资产清单                       | `docs/architecture/module-governance/module-inventory.md`                     | 已完成 |
| 3   | 依赖矩阵（每条关键依赖有代码证据） | `docs/architecture/module-governance/module-dependency-matrix.md`             | 已完成 |
| 4   | CMDB/BizScope 解耦方案             | `docs/architecture/module-governance/cmdb-bizscope-decoupling.md`             | 已完成 |
| 5   | K8s/CMDB 解耦方案                  | `docs/architecture/module-governance/k8s-cmdb-decoupling.md`                  | 已完成 |
| 6   | 生命周期清单                       | `docs/architecture/module-governance/module-lifecycle-inventory.md`           | 已完成 |
| 7   | 前后端注册机制说明                 | `docs/architecture/module-governance/frontend-backend-module-registration.md` | 已完成 |
| 8   | 设置边界说明                       | `docs/architecture/module-governance/settings-boundary.md`                    | 已完成 |
| 9   | ADR                                | `ADR-001` ~ `ADR-004`                                                         | 已完成 |
| 10  | 推荐实施顺序与风险清单             | 本文件                                                                        | 已完成 |

## 4. 需维护者在 P0 审查时裁定的事项

1. `business.bizscope` 是否允许管理员停用，还是固定启用的数据权限上下文（ADR-001/002）。
2. `service.bizscope.scope`、`deploy.bizscope.scope` 是 required 还是 optional（ADR-002）。
3. 模块 ID 统一命名规则（`business.<module>`）与治理包/前端页面路径名（ADR-001/003）。
4. 治理表表名/字段名与权限 key 命名（ADR-004）。
5. 是否接受 P1 前先修正 `business-overlay.json` 缺失 3 个组件键与前端双聚合入口（P0-7）。
