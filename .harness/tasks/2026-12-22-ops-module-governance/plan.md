# 2026-12-22-ops-module-governance 整改计划

## 输入与基线

- 输入任务书：[pantheon-ops-module-governance-taskbook.md](../../../docs/reviews/pantheon-ops-module-governance-taskbook.md)（只读输入，不修改）。
- 登记基线：Ops `main` `0e10578806b85f44d4d976fb4868be2af2b5b68f`；Foundation `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`；`VERSION=0.26.5`。开工前按 `recheckBeforeImplementation` 重新核对 HEAD 与工作区状态。
- 继承约束：以 `foundation-release.lock.json` 锁定快照为兼容基准；sibling `pantheon-base` main 只作参考；Base 通用能力缺陷先判断所有权，走 Base-first 正式 Foundation Release 消费，不在 Ops 平行复制或直接改 Base-owned 文件。

## 执行原则（来自任务书 §0/§2/§13）

- 基于现有代码演进，不另造模块框架，不以目录重构代替架构治理；不大规模移动目录。
- 先完成 P0 只读盘点与 ADR；**P0 验收通过前不得开始 P1 代码改造**。
- 模块启停（Module Activation）与模块集成（Module Integration）是两个独立维度，按具体能力建模，不提供含义模糊的 `enableIntegration=true`。
- 首期采用进程启动时装配，不实现运行时热卸载 Go 模块；保存 desired state、标记 `restart_required`、重启后按新配置装配并报告实际状态。
- 停用 ≠ 卸载 ≠ 删除：停用不删表、不删数据、不删源码、不清理历史记录；禁止把停用实现为源码删除。
- 严禁复用 Base `/system/modules` 或 `system/dynamicmodule` 管理 Ops 内置业务模块。
- 普通、非敏感、可声明默认值的模块运行参数优先评估复用 Base `business_runtime_settings`；密钥/密码/Token/私钥继续走 Credential / Secrets / Base 安全能力。
- 每阶段独立提交、独立验证、独立证据，避免巨型 PR 混合所有模块。

## 任务树与分级

| 任务 ID                                      | 任务书条目             | 阶段           | 优先级 | 依赖           | 交付                                                                                                                       |
| -------------------------------------------- | ---------------------- | -------------- | ------ | -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `2026-12-22-ops-module-governance`           | 总控（§0/§2/§12/§14）  | 总控           | P0     | 全部子任务     | 计划/队列、阶段门禁、验收矩阵、STATUS/TASK_INDEX                                                                           |
| `2026-12-22-ops-mg-p0-baseline-inventory`    | P0-1、P0-2             | A 只读盘点     | P0     | 无             | `repository-baseline.md`、`module-inventory.md`                                                                            |
| `2026-12-22-ops-mg-p0-dependency-lifecycle`  | P0-3、P0-6             | B 只读盘点     | P0     | A              | `module-dependency-matrix.md`、`module-lifecycle-inventory.md`                                                             |
| `2026-12-22-ops-mg-p0-decoupling-boundaries` | P0-4、P0-5、P0-7、P0-8 | B 只读盘点     | P0     | A              | `cmdb-bizscope-decoupling.md`、`k8s-cmdb-decoupling.md`、`frontend-backend-module-registration.md`、`settings-boundary.md` |
| `2026-12-22-ops-mg-p0-adr`                   | P0-9                   | C 决策         | P0     | A、B           | `ADR-001-module-activation.md` ~ `ADR-004-settings-and-scope.md`、实施顺序与风险清单                                       |
| `2026-12-22-ops-mg-p1-catalog-state`         | P1-1 ~ P1-5            | D 治理模型     | P1     | C（P0 门禁）   | Module Catalog、desired/runtime 状态、依赖校验器、集成配置模型、配置存储与迁移                                             |
| `2026-12-22-ops-mg-p1-settings-entry`        | P1-6、P1-7             | E 设置入口     | P1     | D              | Ops 业务设置入口（模块管理/模块集成/模块诊断/平台业务配置）、权限/菜单/审计                                                |
| `2026-12-22-ops-mg-p1-composition-root`      | P1-8 ~ P1-13           | F 组合根       | P1     | D              | 组合根职责拆分、模块运行时接口/Adapter、装配计划、安全初始化与回滚、后台任务生命周期、健康诊断                             |
| `2026-12-22-ops-mg-p1-cmdb-bizscope`         | P1-14 ~ P1-16          | G CMDB 解耦    | P1     | B、C、F        | CMDB 无 BizScope 独立运行、BizScope 关联可选能力、前端适配与迁移验证                                                       |
| `2026-12-22-ops-mg-p2-k8s-decoupling`        | §7 P2-1 ~ P2-3         | H K8s 解耦     | P2     | G、F           | K8s 核心能力与 CMDB 扩展能力分层、依赖注入收敛、子功能状态与验收                                                           |
| `2026-12-22-ops-mg-p2-module-dependencies`   | §8 P2-1 ~ P2-5         | I 其他模块治理 | P2     | B、F           | Service 依赖分层、Deployment 强依赖与队列生命周期、Observability/FileDist/CICD 降级与集成治理                              |
| `2026-12-22-ops-mg-p3-governance-gates`      | P3-1 ~ P3-3            | J 长期治理     | P3     | G、H、I        | 跨模块依赖治理、模块化静态检查、开发规范与文档                                                                             |
| `2026-12-22-ops-mg-acceptance`               | §11、§14 最终验收      | 验收           | P0     | 全部实现子任务 | 同候选验收矩阵、独立只读评审、收口与残留 gap                                                                               |

## 任务书条目映射

| 任务书条目                                           | 责任任务                          | 主要产物                                                                      |
| ---------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------- |
| P0-1 仓库与 Foundation 基线                          | `ops-mg-p0-baseline-inventory`    | `docs/architecture/module-governance/repository-baseline.md`                  |
| P0-2 真实模块资产清单                                | `ops-mg-p0-baseline-inventory`    | `docs/architecture/module-governance/module-inventory.md`                     |
| P0-3 模块依赖矩阵和调用证据                          | `ops-mg-p0-dependency-lifecycle`  | `docs/architecture/module-governance/module-dependency-matrix.md`             |
| P0-4 CMDB 与 BizScope 独立运行边界                   | `ops-mg-p0-decoupling-boundaries` | `docs/architecture/module-governance/cmdb-bizscope-decoupling.md`             |
| P0-5 Kubernetes 核心与 CMDB 子能力边界               | `ops-mg-p0-decoupling-boundaries` | `docs/architecture/module-governance/k8s-cmdb-decoupling.md`                  |
| P0-6 模块生命周期和后台任务                          | `ops-mg-p0-dependency-lifecycle`  | `docs/architecture/module-governance/module-lifecycle-inventory.md`           |
| P0-7 前后端注册一致性                                | `ops-mg-p0-decoupling-boundaries` | `docs/architecture/module-governance/frontend-backend-module-registration.md` |
| P0-8 配置能力与设置入口边界                          | `ops-mg-p0-decoupling-boundaries` | `docs/architecture/module-governance/settings-boundary.md`                    |
| P0-9 架构决策记录                                    | `ops-mg-p0-adr`                   | `ADR-001-module-activation.md` ~ `ADR-004-settings-and-scope.md`              |
| P1-1 ~ P1-5 模块目录/状态/依赖校验/集成模型/存储迁移 | `ops-mg-p1-catalog-state`         | 治理模型、迁移、单元测试                                                      |
| P1-6 ~ P1-7 设置入口/权限菜单审计                    | `ops-mg-p1-settings-entry`        | 后端治理 API、前端设置入口、五语言 i18n、权限 seed                            |
| P1-8 ~ P1-13 组合根与生命周期                        | `ops-mg-p1-composition-root`      | 装配计划、模块生命周期、健康诊断、后台任务统一管理                            |
| P1-14 ~ P1-16 CMDB/BizScope 解耦                     | `ops-mg-p1-cmdb-bizscope`         | CMDB 核心独立、可选集成能力、前端适配与迁移                                   |
| §7 K8s/CMDB 解耦                                     | `ops-mg-p2-k8s-decoupling`        | K8s 核心独立运行、CMDB 扩展子功能显式状态                                     |
| §8 Service/Deployment/Observability/FileDist/CICD    | `ops-mg-p2-module-dependencies`   | 依赖分层、降级策略、队列/Reconciler 生命周期                                  |
| P3-1 ~ P3-3 跨模块治理/静态检查/规范                 | `ops-mg-p3-governance-gates`      | 门禁脚本/测试、开发规范与文档                                                 |
| §14 最终验收标准                                     | `ops-mg-acceptance`               | `acceptance-matrix.md`、独立评审、收口                                        |

## 阶段门禁

1. **P0 门禁（硬阻断）**：四个 P0 任务完成并通过独立只读评审，维护者审查 P0 报告与 ADR 后，才可启动 `ops-mg-p1-catalog-state` 及后续 P1 代码改造。P0 发现任务书与真实代码不一致时，先更新任务书/ADR，再实施。
2. **P1 模型门禁**：`ops-mg-p1-catalog-state` 的 Catalog、状态、依赖校验、集成配置与迁移设计/测试通过后，才启动设置入口与组合根改造。
3. **P1 组合根门禁**：`ops-mg-p1-composition-root` 默认配置行为保持不变、启动失败无半启动残留、后台任务可优雅停止且 race 通过后，才启动 CMDB/BizScope 与 P2 模块解耦。
4. **P2 门禁**：K8s 与 Service/Deployment 等模块在依赖关闭/集成关闭组合下无 nil panic、路由残留、后台任务泄漏或数据越权。
5. **最终门禁**：同候选执行 §11 验证矩阵与 §14 验收标准，独立只读评审无未解决 P0/P1，残留 gap 显式记录。

## 硬约束与安全底线

- 数据安全：停用不删数据/表/附件/历史记录；不修改已发布 migration；不重编号已发布业务 migration；新迁移进入 `business-overlay.json` 且 `.up.sql`/`.down.sql` 成对；down migration 不默认删除业务数据。
- 权限安全：Base IAM/RBAC/Casbin 为统一权限来源；模块停用后 API 返回明确不可用错误；前端隐藏不是安全控制；数据权限/租户隔离/部门范围不可因集成关闭失效；不得把“BizScope 未启用”解释为“所有数据可见”。
- 配置作用域：模块启停通常为实例级部署/产品能力配置，不默认按租户开放；若支持租户授权另行定义关系。
- 安全默认值：首次升级默认配置保持当前生产行为，不得意外关闭已有模块；缺少配置不得静默采用更宽松数据访问策略；密钥/密码/Token/私钥不得写入 Catalog 或普通设置字段。
- 验证真实性：不得声称未执行的测试已通过；不得用空实现伪装成功；不得通过删除测试/安全断言/放宽门禁让检查变绿。

## 验证与收口

- 每个子任务开工前产出 `.harness/tasks/<task-id>/intake-card.md` 并通过 `npm run check:intake -- --card <path> --profile pantheon`（`Open Questions: none`）。
- 代码任务执行：隔离栈 `npm run verify:slice`、定向/全量 Go 测试与 CGO `-race`、前端 type-check/lint/unit/build、相关 Playwright smoke、overlay/共享漂移/继承/边界/UI/编码/文档门禁。
- 每个子任务 evidence 目录包含 `summary.md`、`commands.json`、`review.md`（L2 独立只读评审）及阶段产物；完成后刷新 `.harness/STATUS.md` 与 `.harness/TASK_INDEX.md`。
- 父任务在全部子任务完成后输出 `acceptance-matrix.md` 与最终总结，登记残留 gap 与维护者验收结论。

## 风险与待确认

- **路径归属**：模块治理新包与前端设置入口路径必须先由 P0-1/ADR-003 确认属于 `business-overlay.json` 允许的 Ops-owned 路径，再登记 overlay；禁止落在 Base-owned 路径。
- **Base 契约缺口**：若业务运行时设置缺少写入/租户覆盖/版本管理等能力，先审查 Base 现有契约；确实缺失时提出 Base-first 合约扩展，不在 Ops 另建无边界配置 CRUD。
- **数据权限**：CMDB/BizScope、K8s/BizScope、Observability/BizScope 解耦前必须证明不会扩大数据可见范围；若会扩大，必须阻断。
- **现状基线**：登记时工作树存在未提交的 Phase 4 Agent 改动与未跟踪用户任务书；开工前重新核对 HEAD/工作区并保留他人改动，不提交未跟踪任务书。
- **P0 结论可能调整任务书示例**：集成 ID、模块清单、依赖类型均以 P0 代码证据和 ADR 为准，不照抄示例。
