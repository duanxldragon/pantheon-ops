# 验收矩阵：2026-12-28-ops-s8-rc1-readiness

- 任务：S8 RC1-001～012 试点准备与准入材料
- 基线：Ops `07d54fdb21672386c6244dd24d250cd514eddc7f` + 未提交工作树；Base `pantheon-base-v0.26.8`（`1bbf57854b89941bfa7178285e05b07423743adb`）
- 结论：RC1 准入 **blocked / pending**（不满足准入条件；材料完整，未伪造独立评审或维护者签署）

| 任务 ID  | 验收要求                                                | 产出/证据                                                                               | 状态                          | 结论/缺口                                                                                               |
| -------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| RC1-001  | 功能范围冻结草案                                        | `rc1-001-scope-freeze.md`                                                               | 完成（候选）                  | 纳入模块/场景/排除/外部依赖已列；S3 FLOW-005～022 纳入/排除待维护者确认                                 |
| RC1-002  | 环境矩阵                                                | `rc1-002-environment-matrix.md`                                                         | 完成（候选）                  | 支持版本/组合与未验证限制已列；未验证组合保留 gap                                                       |
| RC1-003  | 安装与初始化文档                                        | `rc1-003-install-init-docs.md`、`rc1-003-install-config-check.log`                      | 文档核对通过（带 gap）        | 30/30 PASS；空环境端到端安装未实跑；Base 安装清单 7 项漂移                                              |
| RC1-004  | 运维手册                                                | `rc1-004-runbook-audit.md`                                                              | 部分通过                      | 基础 RUNBOOK/USER_MANUAL/DATABASE_TUNING 等存在；集中专项排障手册缺口                                   |
| RC1-005  | 权限与安全说明                                          | `rc1-005-security-permission-audit.md`                                                  | 部分通过                      | 188 权限键/角色矩阵/S5 R-01～R08 索引已核对；安全模式门禁 FAILED 29 fresh findings；签署未完成          |
| RC1-006  | 升级与恢复手册                                          | `rc1-006-upgrade-recovery-audit.md`                                                     | 部分通过                      | 版本/备份恢复/租户迁移/000031 专项 runbook 与 S6 本地演练已索引；新 release 实际升级/生产规模恢复未验证 |
| RC1-007  | 自动化测试总报告                                        | `rc1-007-test-summary.md`                                                               | 完成（带缺口）                | 8 类测试汇总；S7 service 切片本地通过；安全门禁红、S3 搁置、当前候选真实环境未重跑                      |
| RC1-008  | 真实环境验收报告                                        | `rc1-008-real-env-summary.md`                                                           | 完成（汇总历史+当前本地边界） | 历史 2026-12-03/04 live acceptance 基于 Base v0.19.1；当前候选未在真实环境全量重跑                      |
| RC1-009  | 已知问题和风险接受                                      | `rc1-009-known-risks.md`                                                                | 登记完成，未签署              | RC1-R01～R12 含级别/影响/规避/负责人/计划版本/阻断标记                                                  |
| RC1-010  | 独立代码与架构评审                                      | `rc1-010-independent-review-package.md`                                                 | **NOT EXECUTED**              | 材料包/清单/触发记录就绪；无独立评审结论                                                                |
| RC1-011  | 发布候选构建                                            | `rc1-011-candidate-build.json`、`rc1-011-candidate-facts.log`                           | 候选草案                      | Base/HEAD/迁移/构建产物校验值已记录；未提交工作树/非 tag                                                |
| RC1-012  | 准入签署                                                | `rc1-012-admission-decision.md`                                                         | **BLOCKED / pending**         | 准入条件逐项核对、解除动作与维护者签署位已列；未签署                                                    |
| 文档核对 | 现有文档/锚点静态核对                                   | `rc1-003-install-config-check.log`、`rc1-003-006-docs-audit.log`、`rc1-docs-audit.json` | PASS                          | 30/30 + 66/66 anchors                                                                                   |
| 边界     | 不改产品代码/Base/锁文件/历史证据；不泄凭据；不伪造通过 | `commands.json`、`summary.md`、`review.md`                                              | PASS                          | 本轮无产品代码改动；仅证据/报告/状态文档                                                                |

## 阻断清单（与 rc1-009 / rc1-012 一致）

- RC1-R01 S3 FLOW-005～022 搁置未闭环。
- RC1-R02 S0/S1 P1 治理项未全部关闭/接受（含 Base main 分支保护 BASE-M-006、ARCH-F-01/02）。
- RC1-R03 S5 `check:security-patterns` 29 fresh findings；R-08 风险接受未签署。
- RC1-R06 CMDB-015 WinRM 搁置、CMDB-018 签署待确认。
- RC1-R08 生产规模容量/性能/恢复/升级缺口；RC1-R09 Base 安装清单漂移。
- RC1-R11 独立评审未执行、候选构建非冻结 tag、维护者 RC1-012 签署未完成。

## 2026-12-28 最终状态

- S3 FLOW-005～022 已完成 115 真实环境验收（15 PASS / 3 PARTIAL）；F2/F3/F4/F5 由 PR #319 关闭；F6 负向补证；F7 受控限制。
- 安全门禁 PASS；S0/S1 治理关闭；Base 安装漂移 Base PR #608 修复；R10 文档与空环境安装 PR #317 关闭；RC1-010 独立评审已执行；RC1-012 按维护者委托授权记录收口。