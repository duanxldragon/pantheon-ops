---
title: S0 基线固定与审查准备报告（PLAN-001～008）
doc_type: Assessment
layer: business/*
status: Active
updated_at: 2026-12-26
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/README.md
  - .harness/tasks/2026-12-26-ops-s0-baseline-audit/intake-card.md
  - .harness/evidence/2026-12-26-ops-s0-baseline-audit/commands.json
---

# S0 基线固定与审查准备报告

- 审查日期：2026-12-26
- 审查范围：只读审查，不修改产品代码、API、数据库、权限、菜单、i18n 或 Base 文件
- 证据目录：`.harness/evidence/2026-12-26-ops-s0-baseline-audit/`
- 关联任务包：`docs/harness/tasks/2026-12-26-ops-s0-baseline-audit.task.md`
- 问题清单：`docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`

## 结论摘要

`pantheon-base` 与 `pantheon-ops` 主分支基线已固定；两仓库 main 最新提交上的 CI 全部成功；SonarCloud main 分析对应最新提交且 Quality Gate 为 OK，但 Ops main 仍有 3 条未解决 `go:S3776` 代码异味；Foundation Release / Overlay / 继承边界检查全部通过；真实浏览器登录与关键页面验收 19/19 通过；Harness 全量检查存在大量历史包不通过（主要为 `business/*` Primary Layer 规则与旧 linkage 缺失）。未发现阻塞进入 S1 的 P0；P1/P2 见问题清单与 PLAN-008 Gate。

## PLAN-001：固定仓库基线

| 项目            | pantheon-base                                                                                                                                                                                                   | pantheon-ops                                                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 默认分支        | `main`                                                                                                                                                                                                          | `main`                                                                                                                            |
| 本地 HEAD SHA   | `1bbf57854b89941bfa7178285e05b07423743adb`                                                                                                                                                                      | `07d54fdb21672386c6244dd24d250cd514eddc7f`                                                                                        |
| 最新 tag        | `pantheon-base-v0.26.8`                                                                                                                                                                                         | `backup/origin-main-before-v0161-sync`（业务版本见 VERSION/lock）                                                                 |
| VERSION         | `0.26.8`                                                                                                                                                                                                        | `0.26.8`                                                                                                                          |
| 最近合并 PR     | #604 `fix(release): add cross-layer i18n contract bridge for v0.26.8`（2026-12-25，merge `1bbf5785…`）                                                                                                          | #312（2026-12-26，merge `07d54fdb…`）；#311 `fix(sonar): clear SonarCloud code smells (batch 1)`（2026-12-25，merge `5c90079e…`） |
| 开放 PR / Issue | 0 / 0                                                                                                                                                                                                           | 0 / 0                                                                                                                             |
| 本地工作区      | 3 个已跟踪文档/证据文件被修改（`.harness/evidence/2026-12-25-base-v0268-i18n-contract-bridge/{review,summary}.md`、`docs/harness/tasks/2026-12-25-base-v0268-i18n-contract-bridge.task.md`，+18/-1 行），未提交 | 未跟踪 `.pr-body-sonar2.md`（历史 PR 正文草稿）；无已跟踪改动                                                                     |
| 分支保护        | `GET branches/main/protection` 返回 404 `Branch not protected`                                                                                                                                                  | 要求 `Quality Gates`、`Security Gates`；`enforce_admins=true`；`required_approving_review_count=0`；`dismiss_stale_reviews=true`  |

Foundation Release 锁定（`pantheon-ops`）：

- 锁定版本：`pantheon-base-v0.26.8` / commit `1bbf57854b89941bfa7178285e05b07423743adb`
- bundle SHA-256：`bdac6037…4ecf`；repo.tar SHA-256：`655d464f…4f57`（见 2026-12-25 任务证据）
- Ops `VERSION` `0.26.8` 与锁定版本、README/继承说明一致，未发现版本文件与锁定依赖不一致项。

一致性差异（已记录，不在此任务修改）：

1. Base 本地工作区存在 3 个未提交的文档/证据改动；Base 远端 main 为 `1bbf5785…`。后续所有 Base 结论以远端 main SHA 为准。
2. Ops 本地存在未跟踪 `.pr-body-sonar2.md`；提交前需清理或保持排除。
3. Ops `.harness/STATUS.md` 计数行与实际 manifest 数不一致（见 PLAN-005）。
4. Base main 未启用分支保护，见 PLAN-002。

## PLAN-002：CI 与质量门禁复核

### Ops main（SHA `07d54fdb21672386c6244dd24d250cd514eddc7f`）

- `Security Gates`、`Branch Hygiene`、`SonarCloud Scan`、`Code Quality Gates` 四个 push run 均为 `success`（run id 51905100968 / 51905101017 / 51905100991 / 51905100976，createdAt `2026-12-26T05:48:32Z`）。
- PR #312 合并前检查：`Quality Gates`、`Security Gates`、`SonarCloud Scan`、`SonarCloud Code Analysis`、CodeQL、Frontend Contract、Backend Tests、Smoke Sanity、Go Lint、Docs Governance、Change Scope、Duplication Gate、PR Governance/GitHub Feedback Prereq 均为 SUCCESS；仅 `Automate Solo PR` 为 FAILURE（缺少 `RELEASE_GATE_TOKEN`，非必需检查，不阻塞合并）。
- 必需检查：`Quality Gates`、`Security Gates`（`enforce_admins=true`，审批数 0）。未将 SonarCloud Quality Gate 单独设为必需检查，但 `SonarCloud Scan` 与 `SonarCloud Code Analysis` 在 PR 及 main 上实际执行并成功。
- workflow 绕过/降级检查：`quality.yml`/`security.yml` 触发 `pull_request`、`push`、`merge_group`；`sonarcloud.yml` 触发 `pull_request` 与 `push`（无 `merge_group`，因合并后 push/main 会重跑 Sonar，故非阻塞缺口）；`pr-automation.yml` 的 `Validate PR governance body` 使用 `continue-on-error: true`（advisory，与 solo auto-merge 一致）；PR Automation 依赖 `RELEASE_GATE_TOKEN` 的步骤失败为已知非阻塞噪声。
- SonarCloud main 分析 revision：`07d54fdb`（与 main HEAD 一致），Quality Gate `OK`，`new_duplicated_lines_density 1.2`，但存在 3 条未解决 `go:S3776` issue（详见 PLAN-003）。

### Base main（SHA `1bbf57854b89941bfa7178285e05b07423743adb`）

- main 最新提交的 `Code Quality Gates`、`Core Smoke Tests`、`Full Smoke Suite`、`Security`/`SonarCloud`、`Branch Hygiene`、`Foundation Release Cut` 等 run 均为 `success`。
- SonarCloud main分析 revision `1bbf5785`，Quality Gate OK，0 条未解决 issue。
- 分支保护：`main` 未受保护（API 404）。这是 Base 治理缺口，建议在 `BASE-M-006` 中处理，不影响本阶段 Ops 只读审查。

## PLAN-003：PR #311/#312 与代码异味收尾

- PR #311：`MERGED`（2026-12-25T21:12:24Z，merge `5c90079e346976d88b46de5b2d520051b726ee5c`），主题 `fix(sonar): clear SonarCloud code smells (batch 1)`。
- PR #312：`MERGED`（2026-12-26T05:48:29Z，merge `07d54fdb21672386c6244dd24d250cd514eddc7f`）；合并前 Quality/Security/Sonar PR 检查全部 SUCCESS。
- SonarCloud main（revision `07d54fdb`）未解决 issue 共 3 条，全部为 `go:S3776`（认知复杂度）：
  - `backend/modules/business/cmdb/schedule/service_test.go:294`（CC 19）
  - `backend/modules/business/cmdb/history/service.go:184`（CC 16）
  - `backend/modules/business/cmdb/webshell/ws_bridge.go:180`（CC 16）
- 这三个文件均为 PR #312 触达文件，属于本轮代码异味收尾的遗留项，建议列为 P1 后续修复（不降低 Quality Gate、不使用 suppression）。
- suppression 检查：Ops 业务 Go 代码中存在 12 处 `// NOSONAR gosecurity:S3649`（既有安全门禁整改遗留、已登记理由），本轮未新增 `NOSONAR`、`eslint-disable` 或规则排除/阈值放宽；PR #311/#312 改动未见降低质量门禁配置。
- 分类结论：3 条 S3776 为必须修复（P1，跟踪任务见 `S0-S1-FINDINGS.md`）；历史其他异味无需机械清空。

## PLAN-004：Foundation Release 与 Overlay 边界审查

在 Ops 工作区执行并保存结果（详见 `commands.json`）：

| 检查                   | 命令                                                                                                        | 结果                                                                              |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Overlay 路径清单       | `npm run check:business-overlay`                                                                            | PASS，60 paths                                                                    |
| Shared drift           | `npm run check:shared-drift`                                                                                | 965 compared / 955 identical / 10 allowlisted / 616 skipped / 52 migrations，PASS |
| 继承合同               | `npm run check:inheritance-contract -- --strict`                                                            | 0 findings，PASS                                                                  |
| 模块边界               | `npm run check:boundaries -- --strict`                                                                      | 0 findings，PASS                                                                  |
| Overlay 迁移副本一致性 | 自检脚本对比 `business-overlay.json` 52 个 businessMigrations 与 `backend/pkg/database/migrations` 同名文件 | 52/52 字节一致，0 缺失/差异                                                       |

- Ops 锁定 Foundation Release `pantheon-base-v0.26.8`（`1bbf5785…`），与 `pantheon-base` main HEAD 一致；bundle/repo.tar 校验值已在 2026-12-25 任务证据登记。
- Ops 未发现复制 Base 私有实现或绕过公开 contract 的未解释漂移；10 条 allowlist 与 52 个 overlay 迁移均在既有受控清单内。
- i18n/主题/Token/通用组件公开 contract 通过 `check:inheritance-contract` 与 shared-design 检查；Base v0.26.8 的 `contracts.ReloadI18nDefaultCache`/`BuiltinI18nLocaleValue` 已被 Ops 使用（见 2026-12-25 任务）。
- 可重复性：2026-12-25 任务已执行 clean rebuild 校验（bundle/repo.tar SHA 校验、overlay、shared-drift、inheritance、boundary）；本轮未重新下载 Foundation Release，只读复核复用既有证据。

## PLAN-005：Harness Manifest / STATUS 审计

- Manifest 实际计数：183 个（181 completed + 2 abandoned）；`TASK_INDEX.md` 与之一致，`render-task-index --check` PASS。
- `.harness/STATUS.md` 第 41 行计数仍为 "completed 179 / abandoned 2 / 共 181"，已过期（实际 181 / 2 / 183）；本轮在 STATUS 追加当前工作并修正计数。
- 全量检查结果（当前仓库，修复前）：
  - `check-task-packet`：28 PASS / 196 FAIL（共 224 个 task doc）。主因是 task doc frontmatter `Primary Layer: business/*` 被 checker 拒绝（要求具体 key 如 `business/ops`）；最新的 `2026-12-25-ops-docs-branding-i18n-v0267.task.md` 也因同样原因失败；另有历史旧格式失败。
  - `check-evidence --strict`：107 个 FAIL（多为历史证据缺少新 schema 字段）；`check-review --strict`：115 个 FAIL（多为缺少 `linkage.taskPacket` 等旧格式）。
  - `check-method-consumption`：两仓库均失败 `Method checkout does not match sourceCommit`（本地 harness checkout 与锁定 commit 不一致，环境类问题）。
  - Base 仓库：`check-task-packet` 5 FAIL、`check-evidence` 22 FAIL、`check-review` 27 FAIL、`render-task-index --check` 失败（TASK_INDEX 过期）。
- 资料缺失：
  - Ops 有 8 个 manifest 缺 taskDoc（`2026-11-27-ops-*` 系列 8 个任务）。
  - 1 个 manifest 缺 summary；4 个任务缺 review.md（`2026-11-20-ops-review-remediation`、`2026-11-20-ops-service-deploy-business-closure`、`2026-11-30-ops-sonarcloud-scan`、`2026-11-30-ops-ux-16-capability-matrix`）。
  - 近期多个 L2 任务在证据中明确记录"无独立只读评审"gap（含 2026-12-25 品牌任务）。
- 抽样复核：SPOT-CHECK 2026-12-24 governance-residual-closeout 包含完整实现/测试/评审/验收矩阵；2026-12-26 浏览器验收为本次真实运行新证据；未发现虚假 completed 或未登记的大规模已完成工作，但历史包格式债务与缺失评审需在 PLAN-005 治理任务中通过追加勘误/规则对齐解决，不得篡改历史记录。
- 建议（P1，需维护者确认）：二选一统一 Primary Layer 规则——让 checker 接受 `business/*`，或提供仅修正 frontmatter 的批量 errata 脚本并给 checker 加回归测试；历史 evidence/review 以 `enforceFrom` 分界或逐包补 errata，不做静默伪造。

## PLAN-006：品牌、登录页和关键页面浏览器验收

执行方式：真实 Chrome（Playwright 驱动）→ 本地隔离临时 MySQL 库（创建后已删除）→ 当前 HEAD 构建后端 `.tmp/s0-audit-server.exe`（端口 18182）→ Vite dev server（端口 15174）。脚本 `.tmp/s0-browser-audit.mjs`，结果 `.harness/evidence/2026-12-26-ops-s0-baseline-audit/browser/result.json`，截图同目录。

- 结果：**19/19 checks PASS**，`status: PASSED`，浏览器 console errors 0。
- 覆盖并实测：
  - 品牌：登录页与工作台 header 显示 `/brand/pantheon-ops.svg` Logo；在模拟正常浏览器（非 `navigator.webdriver`）时通过远端 i18n pack 显示 Ops 中英文品牌文案（"Pantheon Ops / 运维认证控制台 / 统一运维入口 / 运维业务统一工作台 / Pantheon Ops · 运维业务工作台"）。
  - 桌面 1440×900 与移动 390×844：登录页/工作台无横向溢出（0px）；中英文与主题/语言控件可用；桌面/移动截图已保存。
  - 表单错误：无效登录显示错误提示；键盘 Tab 焦点可见。
  - 登录/会话：admin 登录进入工作台、刷新后会话保持、过期会话重定向登录、登出后回到登录页。
- 既有实现发现（S0-F-06，P2）：Vite dev 模式下若 `navigator.webdriver=true`（自动浏览器），`frontend/src/core/runtime/automationPolicy.ts` 会抑制远端 i18n pack，自动 smoke 会看到 Base fallback 文案；真实用户浏览器/生产模式看到 Ops 文案。自动化验收需要非 webdriver 方式或生产构建/显式断言，避免品牌回退无法被 smoke 捕获。
- 未在本轮聚焦浏览器脚本中覆盖（显式 gap）：深色主题视觉对比截图、受限角色无权限页面 403/PageForbidden 的浏览器路径（已有 CMDB/k8s/module-governance smoke 套件另行覆盖，建议 PLAN-006 后续补齐本脚本）。
- 未改变认证/API 契约；临时库与后端进程已清理。

截图清单：

- `browser/login-1440x900-zh.png`
- `browser/login-390x844-en.png`
- `browser/login-error-1440x900.png`
- `browser/dashboard-1440x900.png`
- `browser/dashboard-390x844.png`
- `browser/result.json`

## PLAN-007：近期交付成果盘点

"已有实现+证据"指仓库内已有代码与合并记录/证据可追溯；"本轮实测"仅指 S0 实际运行的检查。S2 需对 CMDB 做真实环境验收后冻结。

| 能力/成果                                                                                                     | 当前状态                                   | 已有证据线索                                                                                                                                      | 本轮实测                                             | 未验证/风险                                                                                               |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| CMDB Phase 1～4（资产、采集、SSH/SFTP/WebShell、批量、巡检 DSL、脚本、定时任务、Agent、录屏、WinRM 配置采集） | 已实现，多批已完成并留证                   | 2026-12-21～24 任务 manifest/evidence/review；2026-12-24 residual closeout 验收矩阵                                                               | 未重跑后端套件；仅复核边界/浏览器                    | Windows WinRM 真机未实测；录屏默认关闭策略/保留清理需 S2 实战复验；多租户 DataScope 专项待 S2；S3776 3 条 |
| 模块治理 13/13 设计项 + 运行时治理                                                                            | 已实现，主验收通过（除 WinRM 真机搁置）    | `docs/reviews/module-governance/FINAL-ACCEPTANCE.md`、`2026-12-22-ops-mg-acceptance`、`2026-12-24-ops-governance-residual-closeout`               | `check:boundaries`、inheritance、overlay、drift PASS | 架构文档基线较旧；observability/k8s/bizscope/opsinit 仍有跨模块直读表；动态启停/多副本行为待 S4 实测      |
| GraphStage 画布组件                                                                                           | 已实现并被使用                             | `frontend/src/components/graph/GraphStage.tsx`、`graph-stage.css`、`2026-12-15-ops-v0241-graphstage-fit`                                          | 未重跑                                               | 不得重写；UX 任务复用即可                                                                                 |
| Deploy DAG / 编排                                                                                             | 已实现并有单元/契约/UX 证据                | `backend/modules/business/deploy/orchestrator/orchestrator.go`、`deploy_orchestration_contract_test.go`、`2026-11-30-ops-ux-01-deploy-dag-editor` | 未重跑                                               | 既有证据记录的 T19 远端取消不终止远端命令/状态不确定性；回滚语义需 FLOW-019 复核                          |
| 品牌/登录/i18n v0.26.8                                                                                        | 已完成（此前视觉未验，本轮已补浏览器验收） | `2026-12-25-ops-docs-branding-i18n-v0267`；本轮 browser evidence                                                                                  | 浏览器 19/19 PASS                                    | 自动 dev smoke 品牌回退风险（见 S0-F-06）；深色主题/受限角色路径未在本脚本覆盖                            |
| Host→BizScope→Service→Deploy→Observability 关联                                                               | 已实现并有真实环境证据（历史）             | 2026-12-08 service-catalog-monitoring-linkage 证据（115 项真实 SSH+Prometheus、26/26 smoke）                                                      | 未重跑                                               | 需在 FLOW-002～008 按当前 SHA 复验；模块禁用/集成关闭场景待 S4                                            |
| K8s / Argo CD / Sync Center                                                                                   | 核心已实现                                 | k8s 模块代码与 2026-12-24 k8s verify-slice 证据；STATUS 记录 ArgoCD 真机 provider 仍开放                                                          | 未重跑                                               | ArgoCD 真实 provider 受限；FLOW-009～014 需端到端复验                                                     |
| FileDist / CI/CD                                                                                              | 已实现                                     | 代码、路由、迁移、既有证据                                                                                                                        | 未重跑                                               | 大数据量/恢复/容量待 S6                                                                                   |
| SonarCloud / CI                                                                                               | main 门禁成功                              | run 列表与 PR 检查（本轮查询）                                                                                                                    | 已查询                                               | 3 条 S3776；Base main 无分支保护                                                                          |

## PLAN-008：S0 审查结论与维护者 Gate

- P0：0 项（未发现需要立即停止进入 S1 的阻塞项）。
- P1：S0-F-01（Sonar 3×S3776）、S0-F-02（task-packet Primary Layer checker 失败 196/224）、S0-F-03（历史 evidence/review strict 失败）、S0-F-04（STATUS/任务资料缺失与评审 gap）、S0-F-10（Base main 无分支保护，归 BASE-M-006）。
- P2：S0-F-05（method-consumption 环境不一致）、S0-F-06（自动化浏览器 i18n 回退风险+深色/受限角色缺口）、S0-F-07（advisory continue-on-error 与 PR automation 失败噪声）、S0-F-08（WinRM/ArgoCD/T19 已登记未验证限制）、S0-F-09（untracked `.pr-body-sonar2.md`）。
- 完整证据见 `S0-S1-FINDINGS.md`；S1 架构审查见 `S1-ARCHITECTURE-AUDIT.md`；全量路线图分解见 `ROADMAP-BACKLOG.md`。
- **维护者 Gate 待确认项**：
  1. 确认接受本 S0/S1 基线报告，作为后续实现任务的输入。
  2. 确认 P1 处理顺序：先修 3 条 S3776 与 Harness 规则对齐，还是直接进入 S2 CMDB 验收准备。
  3. 确认 Base main 分支保护是否由 `BASE-M-006` 恢复。
  4. 确认 WinRM 真机验收继续搁置并作为 RC1 限制。
