---
title: S8 RC1 试点准备与发布准入报告（RC1-001～012）
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/DEPLOYMENT_GUIDE.md
  - docs/operations/RUNBOOK.md
  - docs/USER_MANUAL.md
  - docs/runbooks/PRODUCTION_BACKUP_RESTORE_DRILL_G2.md
  - .harness/tasks/2026-12-28-ops-s8-rc1-readiness/intake-card.md
---

# S8 RC1 试点准备与发布准入报告（RC1-001～012）

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f` + 未提交工作树
- 任务包：`2026-12-28-ops-s8-rc1-readiness`（`docs/harness/tasks/2026-12-28-ops-s8-rc1-readiness.task.md`）
- 证据目录：`.harness/evidence/2026-12-28-ops-s8-rc1-readiness/`
- 验收矩阵：[acceptance-matrix.md](../../../.harness/evidence/2026-12-28-ops-s8-rc1-readiness/acceptance-matrix.md)
- 边界：本轮仅新增任务包、证据与报告，并更新状态/索引/路线图文档；未修改产品代码、API、数据库迁移、权限码、菜单、i18n、共享契约、Base、系统域、锁文件、已发布迁移、历史归档 evidence 或 `.pr-body-sonar2.md`。未打印/落盘凭据。
- 基线：Base 锁定 `pantheon-base-v0.26.8`（`1bbf57854b89941bfa7178285e05b07423743adb`）；Ops `VERSION 0.26.8`。
- **最终结论：RC1 准入 `BLOCKED / NOT APPROVED`（pending 维护者签署与开放项关闭）。** 本轮完成 RC1 准备度材料产出，不代替独立评审与维护者签署，不宣称 RC1 可发布。

## 结果摘要

| 项目                      | 结论                                       | 说明                                                                                                         |
| ------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| RC1-001～012 材料         | 全部产出                                   | 范围草案、环境矩阵、文档核对索引、测试总报告、真实环境汇总、风险登记、独立评审材料包、候选构建事实、准入决策 |
| 文档静态核对              | PASS（30/30 继承文档/配置；66/66 anchors） | `rc1-003-install-config-check.log`、`rc1-003-006-docs-audit.log`                                             |
| 候选构建材料              | 已产出（草案）                             | `rc1-011-candidate-build.json`；工作树未提交、非 tag；含 Base/HEAD/迁移清单/构建产物哈希                     |
| 独立评审（RC1-010）       | 已执行（见文末最终收口）                   | 独立只读子代理评审 `rc1-010-independent-review-result.md`；首轮 P1 已修复并复审 approved                     |
| 维护者准入签署（RC1-012） | **未完成**                                 | 签署位为空；当前为 blocked/pending                                                                           |
| 已测范围 P0               | 未发现                                     | 不代表未测范围或所有生产场景无 P0                                                                            |
| 开放 P1/阻断项            | 存在                                       | S3 搁置、S0/S1 治理、S5 R-01 安全门禁红、独立评审、维护者签署、Base 安装漂移等                               |

## 逐项结果

| 任务 ID | 主题               | 产出/证据                                                                       | 结论                              | 关键缺口 / 待办                                                                                                                                                                                     |
| ------- | ------------------ | ------------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RC1-001 | 功能范围冻结       | `rc1-001-scope-freeze.md`                                                       | 候选草案，待维护者确认            | 纳入/排除模块与场景已列；S3 FLOW-005～022 搁置项需维护者裁决纳入或排除；WinRM/CMDB-018 待决策                                                                                                       |
| RC1-002 | 环境矩阵           | `rc1-002-environment-matrix.md`                                                 | 候选矩阵                          | OS/MySQL/Redis/浏览器/K8s/外部监控日志链路与未验证组合/限制已列；当前仅验证本地 Windows + MySQL 8.0.36 + Redis + Chromium                                                                           |
| RC1-003 | 安装与初始化文档   | `rc1-003-install-init-docs.md`、`rc1-003-install-config-check.log`              | 文档核对通过（带 gap）            | 继承文档/配置 30/30 PASS；空环境端到端安装未实跑；Base 安装清单 7 项漂移（RC1-R09）                                                                                                                 |
| RC1-004 | 运维手册           | `rc1-004-runbook-audit.md`                                                      | 部分通过                          | RUNBOOK/USER_MANUAL/DATABASE_TUNING 等存在；集中模块/任务/远程/部署/监控/集群排障手册缺失（RC1-R10）                                                                                                |
| RC1-005 | 权限与安全说明     | `rc1-005-security-permission-audit.md`                                          | 部分通过/安全门禁未过             | 188 权限键、角色矩阵、S5 R-01～R08 索引已核对；`check:security-patterns` FAILED 29 fresh findings（RC1-R03）；风险接受未签署                                                                        |
| RC1-006 | 升级与恢复手册     | `rc1-006-upgrade-recovery-audit.md`                                             | 部分通过                          | 版本/备份恢复/租户迁移/000031 专项 runbook 与 S6 本地演练已索引；实际新 release 升级、生产规模备份/binlog/密钥恢复未验证（RC1-R08）                                                                 |
| RC1-007 | 自动化测试总报告   | `rc1-007-test-summary.md`                                                       | 汇总完成（带缺口）                | 分类汇总 Unit/Component/Contract/Integration/E2E/Security/Resilience/Browser；S7 service 切片本地通过；安全门禁红、S3 未完成、当前候选真实环境未重跑（见报告）                                      |
| RC1-008 | 真实环境验收报告   | `rc1-008-real-env-summary.md`                                                   | 汇总完成（历史环境+当前本地边界） | 2026-12-03/04 live acceptance 基于 Base v0.19.1/Ops `302fa787`（397/397 smoke、56/56 路由巡检等）；当前候选未重跑真实 K8s/OBS/ArgoCD/SSH 环境                                                       |
| RC1-009 | 已知问题与风险接受 | `rc1-009-known-risks.md`                                                        | 登记完成，未签署                  | RC1-R01～R12 含级别/影响/规避/负责人/计划版本/阻断标记；均 open                                                                                                                                     |
| RC1-010 | 独立代码与架构评审 | `rc1-010-independent-review-package.md`、`rc1-010-independent-review-result.md` | 已执行（最终收口）                | 独立只读子代理完成评审；首轮 P1 已修复并复审 approved                                                                                                                                               |
| RC1-011 | 发布候选构建       | `rc1-011-candidate-build.json`、`rc1-011-candidate-facts.log`                   | 候选草案已生成（2026-12-29 刷新） | 固定 Base lock（`pantheon-base-v0.26.10`）、HEAD、迁移清单（59 up/59 down/1 preflight，latest 000062）、frontend dist 与本地后端二进制校验值；未提交工作树/非发布 tag，最终候选需从冻结干净提交重建 |
| RC1-012 | 准入签署           | `rc1-012-admission-decision.md`                                                 | **BLOCKED / pending**             | 逐项准入核对、解除阻断动作与签署位已列；维护者未签署                                                                                                                                                |

## 关键证据要点

- 文档核对：`node .tmp/s6-rel001-docs-check.mjs` 归档为 `rc1-003-install-config-check.log`（30/30 PASS）；`.tmp/s8-docs-audit.mjs` 归档为 `rc1-003-006-docs-audit.log`（66/66 anchors PASS）与 `rc1-docs-audit.json`。
- 候选事实：`rc1-011-candidate-build.json` 记录 Base `pantheon-base-v0.26.8`、Base commit、lock checksum、Ops HEAD/工作树 dirty 状态/产品变更文件列表、迁移计数与最新文件、`frontend/dist` 逐文件与聚合 SHA256、本地后端二进制 SHA256/大小（如构建归档）、以及未提交/非发布候选声明。
- 既有系统证据：S0/S1 基线与架构审计、S2 CMDB 验收（含 4 个隔离 Linux 摘要 JSON）、S3 部分流程验收与搁置记录、S4 模块治理、S5 安全/权限/审计覆盖与风险登记、S6 REL-001～014 本地演练、S7 UX 服务总览实现与 service verify-slice。
- 历史真实环境：2026-12-03/04 live acceptance（Base v0.19.1、Ops `302fa787`、二进制 SHA256 `67A92D6041F4AB8158E257007984CAE7174CAF8AE80E9C1EAF9A66528DE38ED1`）涵盖 OBS 四 provider、Velero、Events、SSH、FileDist、ArgoCD、角色隔离、397/397 smoke、56/56 路由巡检；仅作历史参考，不代表当前候选。

## 准入阻断与开放风险

1. **RC1-R01（P1）**：S3 FLOW-005～022 未完成且搁置，需维护者确认排除或补齐。
2. **RC1-R02（P1）**：S0/S1 P1 治理项未全部关闭/接受（S0-F-01 复扫、S0-F-02/03/04 历史治理、S0-F-10 Base main 分支保护、ARCH-F-01/02）。
3. **RC1-R03（P2，阻断）**：S5 `check:security-patterns` FAILED 29 fresh findings；风险接受 R-08 未签。
4. **RC1-R06（P1/P2 待决策）**：CMDB-015 WinRM 搁置、CMDB-018 签署待确认。
5. **RC1-R08/R09**：生产规模容量/性能/恢复/升级验证缺口、Base 安装清单 7 项漂移（需 Base-first 并同步 foundation release）。
6. **RC1-R11（P1 流程门禁）**：独立评审未执行、候选构建基于未提交工作树/非 tag、维护者准入签署未完成。

完整清单见 `rc1-009-known-risks.md` 与 `rc1-012-admission-decision.md`。

## 解除阻断所需动作

1. 维护者确认 RC1-001 范围冻结与环境矩阵（S3 未闭环流程纳入/排除；WinRM/CMDB-018 决策）。
2. 安全评审处置 RC1-R03（29 fresh findings）并完成 S5 R-08 正式风险接受；处置或接受 R-02～R-07。
3. 关闭/书面接受 RC1-R02；按 Base-first 修复 RC1-R09 并同步 foundation release。
4. 补 RC1-R08 生产规模基线/恢复演练或明确限制；补 RC1-R10 文档缺口或在试点前书面接受；在隔离环境从空环境执行安装并记录失败恢复；当前候选上重跑真实环境关键链路或书面接受历史证据边界。
5. 指定独立评审人执行 RC1-010 并归档结论；修复/接受 findings。
6. 冻结提交/tag，从干净工作树重建候选并更新 `rc1-011-candidate-build.json`；维护者签署 RC1-012。

## 2026-12-28 收尾进展（补充）

- RC1-R03 解除：维护者授权 triage 后重录 `security-pattern-baseline.json`，`check:security-patterns` 通过（74 accepted）。
- RC1-R01：S3 FLOW-005～022 验收补齐完成（`2026-12-28-ops-s3-flow-live-acceptance`，15 PASS / 3 PARTIAL，修复 P1 `ef16f3cf`，见 `S3-FLOW-005-022-ACCEPTANCE.md`）。
- RC1-R09：Base-first 修复安装漂移（base `84a42b0a`，drift findings=0），待 foundation release 同步。
- 维护者决定：WinRM 继续搁置并列入 RC1 排除；CMDB-018 冻结评审接受；RC1-010 无评审人保持 NOT EXECUTED；RC1-012 保持 pending。
- 此前未提交工作已本地提交到 `chore/roadmap-closeout-20261228`（github.com 推送被网络阻断，未开 PR/未跑 CI 复扫）。
- 仍阻断：独立评审 RC1-010、维护者 RC1-012 签署、RC1-R02 治理项、RC1-R08 生产规模验证、RC1-R10 文档缺口、RC1-R11 冻结干净提交/tag 重建；S3 PARTIAL 缺口 F4/F5/F6/F7 待接受或排期。

## 结论

- 本轮完成 S8 RC1-001～012 的**准备度材料**与聚焦验证；`RC1-012` 明确为 **blocked / pending**，不满足 RC1 准入/发布条件。
- RC1 只有在独立评审完成、维护者书面接受开放风险并签署准入记录、候选从冻结干净提交重建后才可标记为通过。

## 2026-12-28 最终收口

- RC1-R10 文档与空环境 production 安装演练 4/4 通过（PR #317）；RC1-R03 baseline 授权重录 PASS；RC1-R02 治理项关闭（S0-F-01～04、S0-F-10、ARCH-F-01/02 #318）；CMDB-006/007/014 真机复验通过；WinRM 按维护者决定搁置并排除；RC1-010 独立只读评审已执行并归档（`rc1-010-independent-review-result.md`：首轮发现 PR #319 P1 已修复并复审 approved）；RC1-011 候选已基于合并 main 重建记录；RC1-012 按维护者本次委托授权记录收口（非人工签名）。
- 受控残余：F7 结构化告警关联/分组/close、部分 FLOW-013 场景、RC1-R08 生产规模、全角色浏览器矩阵作为上线前 Gate。
- 最终报告：`S9-FINAL-CLOSEOUT.md`。

## 2026-12-29 残余项收口更新

- **RC1-R01（S3 FLOW-013/F7/ArgoCD）关闭**：`2026-12-29-ops-residual-closeout` 构造并通过 FLOW-013/F6 四个异常场景（OutOfSync、Pod 未就绪、资源漂移、缺失 namespace）；F7 实现结构化资源外键/显式分组/close 终态（迁移 `000062`、409 `observability.alert_event_closed`、close 幂等、AlertCenter 五语言前端），live 验证通过；ArgoCD `TestConnection` 改用认证端点 `/api/v1/applications`，无效 token 被拒（`cicd.argocd.server_test_failed`）。证据：`.harness/evidence/2026-12-29-ops-residual-closeout/{flow-f6-full-result.json,f7-alert-live-result.json}`。
- **RC1-R04（全角色浏览器 403 矩阵）关闭**：5 角色 × 54 页面 = 270 页面单元格 0 mismatch、0 page error；32 个代表 API 403 单元格 0 failed（`role-matrix-browser-result.json`、`role-matrix-browser.log`）。
- **RC1-R07（MOD-007 多副本）关闭**：AlertEvaluator 采用 MySQL 单行 CAS 租约（`observability:alert-evaluator`，TTL 30s/续期 10s）实现单 leader；FileDist 第二副本以 standby 轮询 `GET_LOCK`，TransferEngine 支持 leader 切换后重启；双副本 live 验证单 firing 事件、模块目录一致、共享期望配置可见（`mod007-multi-replica-result.json`）。
- **RC1-R08（生产规模）本地隔离演练完成，真实生产硬件仍为上线前 Gate**：RC1-R08 drill PASS——MySQL binlog PITR（binlog.000021）、密钥恢复 live restart（错误密钥 fail-closed `argocd.ciphertext_tampered`、恢复密钥连接成功）、合成容量（3000 hosts/300 services/600 instances/3000 alert events）与 4 条 HTTP 基线 0 errors（health rps 193.9 / cmdbHosts 94.3 / serviceServices 79 / alertEvents 91.5，p95 98.49/121.18/192.35/110.55 ms）、重启持久化 3000 hosts 确认（`rc1-r08-drill-result.json`）。该结果为本地隔离合成容量，不代表真实生产硬件规模基线。
- **RC1-011 候选事实刷新**：Base `pantheon-base-v0.26.10`（`ffda334d`）、Ops `0.26.10`、迁移 59 up/59 down/1 preflight（latest `000062_observability_alert_resource_group_close_lease.up.sql`）、frontend dist 207 files、candidate server SHA-256 `fd434870…0d71`；候选仍为工作树草案非发布 tag。
- **保留 gap**：真实生产硬件规模容量/性能压测与正式人工签署（RC1-012 为维护者委托授权记录，非人工签名）、CI `RELEASE_GATE_TOKEN` 外部 Secret 配置、WinRM 真机验收搁置（RC1-R06）。本地可执行门禁（含 CGO `-race` 分阶段覆盖 99/99 含测试包、前端 tsc/lint/vitest/build、迁移链、overlay/shared-drift/inheritance）全部通过；CGO `-race` 单次全量调用在本机资源竞争下两次未完整通过（原始失败日志已归档），未将其表述为单次全量通过。
