---
title: S0/S1 审查问题清单（P0/P1/P2）
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-26
linked_contracts:
  - docs/reviews/roadmap-2026-12/S0-BASELINE-AUDIT.md
  - docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md
  - .harness/tasks/2026-12-26-ops-roadmap-program/intake-card.md
  - .harness/evidence/2026-12-26-ops-s0-baseline-audit/commands.json
---

# S0/S1 审查问题清单

- 基线：Ops `07d54fdb21672386c6244dd24d250cd514eddc7f`；Base `1bbf57854b89941bfa7178285e05b07423743adb`
- 规则：仅列真实代码/配置/运行证据；区分事实、推断、建议；未发现 P0；历史记录不篡改，用追加勘误或后续任务处理。
- 状态：`open` 表示本次只读审查未修改代码/配置（审查范围禁止）；处置建议见归属任务。

## P0

无。主分支基线可追溯，Ops main CI 全绿，SonarCloud Quality Gate OK，Foundation/Overlay/继承/边界检查通过，真实浏览器关键路径 19/19 通过。

## P1

| ID        | 领域                  | 事实与证据                                                                                                                                                                                                                                                                                                                                              | 影响                                                                                        | 建议/归属                                                                                                                                                  |
| --------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S0-F-01   | 质量门禁              | SonarCloud main（revision `07d54fdb`）仍有 3 条未解决 `go:S3776`：`backend/modules/business/cmdb/schedule/service_test.go:294` CC19、`backend/modules/business/cmdb/history/service.go:184` CC16、`backend/modules/business/cmdb/webshell/ws_bridge.go:180` CC16；均为 PR #312 触达文件；Quality Gate OK                                                | 代码异味收尾未清零；与仓库 zero-issue 目标不一致；不能靠 suppression 掩盖                   | 新建独立修复任务：拆分函数/测试表驱动；保留现有断言与行为；PR 单独证据                                                                                     |
| S0-F-02   | Harness 任务包规范    | `check-task-packet` 28 PASS / 196 FAIL（224 个 task doc）；主因 task doc frontmatter `Primary Layer: business/*` 被 checker 判为非法；最新 `2026-12-25-ops-docs-branding-i18n-v0267.task.md` 同样失败；Base 5 FAIL                                                                                                                                      | 任务包门禁对绝大多数历史/当前任务失真，无法作为交付门禁                                     | 维护者二选一：checker 接受 `business/*`（加测试）或提供仅 frontmatter 的批量 errata；历史正文不改写；归属 PLAN-005/治理任务                                |
| S0-F-03   | Harness 证据/评审规范 | Ops `check-evidence --strict` 107 FAIL；`check-review --strict` 115 FAIL（多为旧 schema 缺少 `linkage.taskPacket` 等）；Base evidence 22 FAIL / review 27 FAIL                                                                                                                                                                                          | 严格模式全量不可用，风险是新任务与历史包混在一起无法区分                                    | 用 `enforceFrom` 分界或批量 errata 补历史 linkage；新任务保持严格通过；不做静默伪造                                                                        |
| S0-F-04   | Harness 记录完整性    | `.harness/STATUS.md` 第 41 行计数过期（179/2/181，实际 181/2/183）；8 个 manifest 缺 taskDoc（`2026-11-27-ops-*`）；1 个缺 summary；4 个缺 review（`2026-11-20-ops-review-remediation`、`2026-11-20-ops-service-deploy-business-closure`、`2026-11-30-ops-sonarcloud-scan`、`2026-11-30-ops-ux-16-capability-matrix`）；多个 L2 任务记录"无独立评审"gap | 统计和证据可信度受损；L2 独立评审缺口                                                       | 本轮修正 STATUS 计数并追加当前工作；缺失资料/评审在 PLAN-005 治理任务中逐项追加勘误/补评审说明；不篡改历史结论                                             |
| S0-F-10   | Base 供应链治理       | `gh api repos/duanxldragon/pantheon-base/branches/main/protection` 返回 404 `Branch not protected`；main CI runs 成功；Ops main 有保护（Quality Gates + Security Gates，enforce_admins=true）                                                                                                                                                           | Base main 可被直接推送绕过必需检查（Base 处于维护模式）                                     | 归属 `BASE-M-006`：恢复 Base main 分支保护并验证必需检查；不改 Ops 基线                                                                                    |
| ARCH-F-01 | 架构边界（P1）        | `backend/modules/business/observability/observability.go:14,232-241,323-324,403-405` 直接 import `cmdb/host`、`bizscope`，并直接查询 `biz_cmdb_host`、`biz_business_scope` 表；对应可选集成 `observability.cmdb.host_target`、`observability.bizscope.filter`                                                                                           | 跨模块私有表访问违反 ARCH 红线；集成关闭不完全消除耦合；模块表/模型变更会破坏 observability | 归属 S3/S4 契约修复：新增 host target/bizscope filter 读能力（或只读查询服务），observability 只经 capability，集成关闭返回稳定错误；补跨租户/字段保护测试 |
| ARCH-F-02 | 架构边界（P1）        | `backend/modules/business/k8s/k8s.go:147,279`（`hostService *host.HostService` 参数/Options）与 `k8s/install/install.go:102,112,148,229,321` 持有具体 CMDB `*host.HostService`；组合根在 CMDB 禁用时传 nil；集成 `k8s.cmdb.remote_install` 门控                                                                                                         | 代码级硬依赖 CMDB 类型；模块独立构建/演进受限；需明确接受或能力化                           | ARCH-010 裁决：优先改为 `capability` 安装/主机能力接口；若接受为有界适配器，写入架构决策并加禁用启动测试；归属 S3 FLOW-011 前置任务                        |

## P2

| ID        | 领域               | 事实与证据                                                                                                                                                                                                                                                                                         | 影响                                                                 | 建议/归属                                                                                                |
| --------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| S0-F-05   | 本地 Harness 环境  | 两仓库 `check-method-consumption` 均报 `Method checkout does not match sourceCommit`                                                                                                                                                                                                               | 方法消费校验不可用（环境类，不随提交变化）                           | 维护者同步本地 method checkout 到锁定 commit 或登记环境豁免；归属 Harness 治理                           |
| S0-F-06   | 浏览器验收缺口     | 真实 Chrome 19/19 PASS；但 Vite dev + `navigator.webdriver=true` 时 `frontend/src/core/runtime/automationPolicy.ts` 抑制远端 i18n pack，自动 smoke 看到 Base fallback 文案；正常浏览器显示 Ops 文案。本轮未截深色主题对比、未跑受限角色 403 页面（既有 CMDB/k8s/module-governance smoke 另行覆盖） | 自动 smoke 可能漏掉品牌文案回退；两类 UI 路径未在本脚本留证          | PLAN-006 后续/UX-007：自动化验收改生产构建或显式关闭 webdriver 判定；补深色与受限角色截图；断言 Ops 文案 |
| S0-F-07   | CI 噪声/一致性     | `quality.yml`/`security.yml` 支持 `pull_request`/`push`/`merge_group`，`sonarcloud.yml` 无 `merge_group`（合并后 push 仍分析）；`pr-automation.yml` 的 PR body 校验 `continue-on-error: true`；PR #312 `Automate Solo PR` 因缺 `RELEASE_GATE_TOKEN` FAILURE（非必需检查）                          | 不阻塞必需门禁，但误导 PR 状态；merge_group 场景无即时 Sonar PR 门禁 | 维护者决定是否补 `merge_group`、配置 token 或文档化 advisory 步骤；非本轮阻塞                            |
| S0-F-08   | 已登记未验证能力   | Windows WinRM 真机未实测（维护者搁置待确认）；Argo CD 真机 provider 仍开放（STATUS）；Deploy T19 远端取消不停止远端命令/租约释放后远端状态未知；CMDB 录屏等真实场景需 S2 实战复验                                                                                                                  | 不能对外宣称这些能力已验证；RC1 前需决策/限制                        | CMDB-015 决策；S2 验收；FLOW-012/017/019 实测并记录无假数据限制；RC1-009                                 |
| S0-F-09   | 本地工作区         | Ops 未跟踪 `.pr-body-sonar2.md`；Base 本地有 3 个未提交文档/证据修改（+18/-1 行）；Base main 无保护                                                                                                                                                                                                | 本地状态与远端不一致；误提交风险                                     | 提交前清理/确认；Base 未提交改动由维护者决定保留或回退；本任务未动 Base                                  |
| ARCH-F-03 | 架构边界（P2）     | `backend/modules/business/bizscope/bizscope_service.go:386` 只读查询 `biz_application`、`biz_k8s_cluster`、`biz_deploy_task` 做引用存在性检查                                                                                                                                                      | 跨模块表读，模块表变更耦合；当前只读且用于完整性保护                 | 与 ARCH-F-01 合并评估：提供引用检查能力或在 ARCH-010 记为批准例外；加集成测试                            |
| ARCH-F-04 | 架构边界（P2）     | `backend/modules/business/opsinit/dashboard_provider.go` 直接读取 `biz_argocd_application`、`biz_deploy_task`、`biz_filedist_task`、`biz_k8s_cluster`、`biz_observability_alert_event`                                                                                                             | 工作台聚合绕过模块所有权；模块禁用/数据迁移影响工作台                | UX-002/FLOW 聚合任务：改为读能力或明确 Ops-owned read-model 例外并补模块禁用降级测试                     |
| ARCH-F-05 | 文档漂移（P2）     | `docs/architecture/module-governance/*` 基线 2026-12-22（`0e105788`）仍描述已修复的 k8s VMProbe 直写表、filedist import cmdb 等问题；当前代码已改为 capability                                                                                                                                     | 后续任务按旧文档判断会误判耦合                                       | 更新模块治理架构文档到当前 HEAD 并标注 2026-12-24 收尾修复；归属 ARCH-010 文档同步                       |
| ARCH-F-06 | 异步/多副本（P2）  | 10 个后台任务中：k8s rbac/sync/backup、observability alert evaluator、argocd reconciler 未见 leader 选举/租约；deploy queue reconciler 以 `AddRunner` 注册，无自定义 stop 回调；filedist 使用 MySQL 锁；cmdb schedule 已有租约/fencing 设计                                                        | 多副本下重复处理/重复告警/任务取消语义不明；需实测后声明一致性       | MOD-006/007：逐任务补协调/停止/幂等语义与多副本测试；deploy cancel 纳入 FLOW-017                         |
| ARCH-F-07 | 契约文档（P2）     | 能力接口（`business/capability` + 模块导出的 capability/Reader）缺少统一版本、错误码、超时、幂等兼容矩阵文档                                                                                                                                                                                       | 跨模块消费方契约理解依赖源码                                         | ARCH-005 后续文档任务：补契约矩阵与版本兼容策略；不改接口语义                                            |
| ARCH-F-08 | 前端治理例外（P2） | `routeGuardRegistry.ts`/`RouteGuard.tsx` 按 8 个可见业务模块前缀做模块状态守卫；`ModuleGovernance`/`OpsInit` 不在其中                                                                                                                                                                              | 内部页面是否应受模块启停约束未明确                                   | S4 MOD-010 前确认内部常驻例外并补测试/文档                                                               |
| ARCH-F-09 | 迁移深审（P2）     | 58 个迁移 up/down 成对、无重复编号、52 overlay 一致；但未逐条审查大表 ALTER 锁表、不可逆 down、数据回填与多版本兼容                                                                                                                                                                                | 升级/回滚风险未量化                                                  | REL-006/007/008 深审并输出前置检查清单                                                                   |
| ARCH-F-10 | 低风险技术债（P2） | Deploy 仍 import `cmdb` 包以使用类型别名/`DeployCMDBCapability`（2026-12-24 收尾约定保留别名兼容 deploy）                                                                                                                                                                                          | 包级依赖仍指向 cmdb，但 DTO/目标选择主契约已在 capability            | 非本阶段必须；后续能力纯净度任务可迁移别名，保持兼容                                                     |

## 数量汇总

- P0：0
- P1：7（S0-F-01、S0-F-02、S0-F-03、S0-F-04、S0-F-10、ARCH-F-01、ARCH-F-02）
- P2：13（S0-F-05～09、ARCH-F-03～10）

## 维护者确认项

1. 接受 S0/S1 基线报告，并授权按 `ROADMAP-BACKLOG.md` 顺序进入 S2 实施/验收。
2. 确认 P1 处理顺序与负责人：S0-F-01～04、S0-F-10、ARCH-F-01～02。
3. 确认 Windows WinRM 真机验收是否继续搁置（CMDB-015）。
4. 确认 Base main 分支保护恢复（BASE-M-006）。
