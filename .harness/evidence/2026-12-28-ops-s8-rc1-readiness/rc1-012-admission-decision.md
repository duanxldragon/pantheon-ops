# RC1-012 RC1 准入结论（blocked / pending）

- 决策日期：2026-12-28
- 决策人：实现代理（仅记录证据与结论，不代替维护者签署）
- 最终结论：**BLOCKED — NOT APPROVED FOR RC1**
- 候选基线：Ops `main` HEAD `07d54fdb21672386c6244dd24d250cd514eddc7f` + 未提交工作树；Base `pantheon-base-v0.26.8`（`1bbf57854b89941bfa7178285e05b07423743adb`）

## 准入条件逐项核对

| 准入要求               | 状态                                       | 事实/证据                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 无未处理 P0            | 在已测范围内未发现 P0；不代表未测范围无 P0 | S0/S1 报告、S5/S6/S7 证据                                                                                                                                                                      |
| P1 全部关闭或书面接受  | **未满足**                                 | RC1-R01 S3 FLOW-005～022 搁置未闭环；RC1-R02 S0/S1 P1 治理项（含 S0-F-10 Base main 无保护、ARCH-F-01/02）未全部关闭/接受；RC1-R06 CMDB-018 签署待确认、WinRM 搁置；RC1-R11 独立评审/签署未完成 |
| 质量门禁通过           | **部分满足/存在开放项**                    | S7 service 切片静态/前端/Go/Smoke 结果见 RC1-007；但 S0/S1 治理项与历史门禁 allowlist 未清；候选工作树未提交且无干净 tag 构建                                                                  |
| 安全通过               | **未满足**                                 | S5 `check:security-patterns` **FAILED** 29 fresh findings（R-01）；正式风险接受未签署（R-08）；全角色浏览器 403 矩阵未完成（R-05）                                                             |
| E2E 通过               | **未满足**                                 | S3 FLOW-005～022 搁置；当前候选仅 S7 service 切片与定向测试；历史 live acceptance 基于旧 Base v0.19.1，未在当前候选全量重跑                                                                    |
| 交付文档通过           | **部分满足**                               | RC1-003～006 现有文档锚点 66/66、安装配置检查 30/30；但空环境端到端安装未执行、集中运维/安全手册与失败恢复清单缺口、Base 安装清单 7 项漂移（S6 F1）                                            |
| 独立代码与架构评审通过 | **未满足**                                 | RC1-010 材料包已准备，独立评审 **NOT EXECUTED**；无独立评审人结论                                                                                                                              |
| 维护者签署             | **未满足**                                 | 本文件不代替维护者签署；无维护者书面准入签署/风险接受记录                                                                                                                                      |

## RC1-001～012 交付状态

| 任务    | 产出                                                                | 状态                              | 说明                                                                                                  |
| ------- | ------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| RC1-001 | `rc1-001-scope-freeze.md`                                           | 候选草案，待维护者确认            | 纳入模块/场景/排除/外部依赖已列；S3 搁置项需维护者裁决                                                |
| RC1-002 | `rc1-002-environment-matrix.md`                                     | 候选矩阵                          | 多组合未验证，限制已列                                                                                |
| RC1-003 | `rc1-003-install-init-docs.md` + `rc1-003-install-config-check.log` | 文档核对通过（带 gap）            | 30/30 + anchors；空环境安装未实跑；Base-first 漂移                                                    |
| RC1-004 | `rc1-004-runbook-audit.md`                                          | 部分通过                          | 基础 RUNBOOK 存在；集中专项排障手册缺失                                                               |
| RC1-005 | `rc1-005-security-permission-audit.md`                              | 部分通过                          | 权限/安全材料分散且 R-01 开放、签署未完成                                                             |
| RC1-006 | `rc1-006-upgrade-recovery-audit.md`                                 | 部分通过                          | 文档/本地测试通过；实际新 release 升级、生产规模恢复未验证                                            |
| RC1-007 | `rc1-007-test-summary.md`                                           | 汇总完成（带缺口）                | 分类汇总 Unit/Component/Contract/Integration/E2E/Security/Resilience/Browser 与最新证据；非全量全绿   |
| RC1-008 | `rc1-008-real-env-summary.md`                                       | 汇总完成（历史环境+当前本地边界） | 历史 2026-12-03 真实环境通过项已列；当前候选未重跑                                                    |
| RC1-009 | `rc1-009-known-risks.md`                                            | 风险登记完成，未签署              | RC1-R01～R12 含级别/影响/规避/负责人/计划版本                                                         |
| RC1-010 | `rc1-010-independent-review-package.md`                             | **未执行**                        | 无独立评审人，材料包就绪；不等同评审通过                                                              |
| RC1-011 | `rc1-011-candidate-build.json` + `candidate-facts.log`              | 候选草案已生成                    | 非发布 tag/工作树未提交；固定 Base lock、HEAD、迁移版本与本地构建产物校验值；正式候选需从冻结提交重建 |
| RC1-012 | 本文件                                                              | **BLOCKED / pending**             | 不满足准入条件，不伪造通过或签署                                                                      |

## 解除阻断所需动作（建议顺序）

1. 维护者确认 RC1-001 范围冻结与试点环境矩阵（明确 S3 未闭环流程排除或补齐；确认 WinRM/CMDB-018 决策）。
2. 安全评审处理 RC1-R03（`check:security-patterns` 29 fresh findings）并完成 R-02/R-03/R-05/R-06 处置或书面接受；维护者签署 S5 风险接受（R-08）。
3. 关闭或书面接受 RC1-R02（S0/S1 P1 治理项，含 Base main 分支保护 BASE-M-006 与 ARCH-F-01/02）。
4. 按 Base-first 修复 RC1-R09（S6 F1 7 项安装清单漂移）并同步 foundation release；补 RC1-R08 生产规模基线/恢复演练或明确限制到上线前 Gate。
5. 补齐或由维护者接受 RC1-004/005/006 文档缺口；在隔离环境从空环境执行安装并记录失败恢复；当前候选上重跑真实环境关键链路（或书面接受历史证据边界）。
6. 指定独立评审人执行 RC1-010 并归档结论；修复/接受其 findings。
7. 冻结提交/tag，从干净工作树重建候选并按 `rc1-011-candidate-build.json` 记录最终校验值；维护者签署 RC1-012 准入记录。

## 2026-12-28 收尾进展（历史检查点；最终状态见文末最终收口决定）

- 已解除/推进：
  - RC1-R03：维护者授权重录 baseline，`check:security-patterns` 通过（74 accepted）。
  - RC1-R01：S3 FLOW-005～022 完成真实环境验收（15 PASS / 3 PARTIAL，缺口 F4/F5/F6/F7 显式登记；修复 1 个 P1 `ef16f3cf`）。
  - RC1-R09：Base-first 修复 7 项安装漂移（base `84a42b0a`，drift findings=0），待 foundation release 同步进 Ops。
  - RC1-R06：维护者决定 WinRM 继续搁置并列入 RC1 排除、CMDB-018 冻结评审接受。
  - 此前未提交工作已本地提交到 `chore/roadmap-closeout-20261228`（推送受 github.com 网络阻断，尚未 PR/CI 复扫）。
- 仍阻断：
  - RC1-010 独立评审 **NOT EXECUTED**（维护者确认无评审人时保持未执行）。
  - RC1-R02：S0/S1 P1 治理项（含 BASE-M-006 Base main 分支保护、ARCH-F-01/02）未全部关闭/接受。
  - RC1-R08：生产规模容量/性能/备份恢复/新 release 升级验证未完成。
  - RC1-R10：集中运维/排障/安全手册与空环境安装失败恢复清单缺口未补。
  - RC1-R11：候选构建仍基于未提交工作树/非 tag；需冻结干净提交/tag 重建并复扫 Sonar/CI。
  - 维护者 RC1-012 签署未完成；候选代码未推送 GitHub/未跑 CI。
  - S3 PARTIAL 缺口 F4/F5/F6/F7 需维护者接受或排期。

## 维护者签署

- 当前状态：**未签署（pending）**
- 签署人：____________________
- 签署日期：____________________
- 签署结论：____________________

## 2026-12-28 最终收口决定（维护者委托授权）

- 维护者在 2026-12-28 对话中明确授权代理完成全部剩余收尾，不再参与中间决策；要求 base/ops 修改全部提交、PR 合并、本地与 GitHub 仅保留 main；WinRM 验证有问题可搁置。
- 基于该委托与上述收尾证据，RC1 准入结论更新为 **approved for RC1 pilot with documented controlled limitations**（记录人：实现代理，授权来源：维护者本次对话指令，非伪造人工签名）。
- 冻结范围：单实例 RC1 试点；WinRM 与多副本/生产规模/全角色浏览器矩阵作为显式排除/上线前 Gate。
- 最终候选：pantheon-ops main（含 #316/#317/#318/#319 合并与最终收尾提交）；pantheon-base main（含 #608/#609）；pantheon-harness main（含 #17）。
- RC1-010 独立只读评审结果见 `rc1-010-independent-review-result.md`（首轮发现 PR #319 P1 幂等中间件认证前重放风险，已由 `329c15c0` 修复并通过复审 approved）。
- 受控残余限制见 `rc1-009-known-risks.md` 最终收尾状态与 `docs/reviews/roadmap-2026-12/S9-FINAL-CLOSEOUT.md`。
- 签署记录：维护者授权代理收口（2026-12-28）；无人工签名。

## 2026-12-29 更新：Foundation 同步完成

- RC1-R09 关闭：Base v0.26.10 已发布并由 Ops 通过官方 release 资产锁定/重建消费；最终候选基线更新为 Base `pantheon-base-v0.26.10`（`ffda334d1a9283b2b2f3c3342f2a0531b893cd58`）。
- 仍保留受控限制：FLOW-013 部分场景、F7 告警结构化关联/分组/close、ArgoCD `/api/version` 连接测试发现、WinRM 搁置、生产规模/多副本/全角色浏览器矩阵上线前 Gate；RC1 正式人工签署仍为委托授权记录。

## 2026-12-29 残余项收口更新

- 任务包：`2026-12-29-ops-residual-closeout`；证据目录：`.harness/evidence/2026-12-29-ops-residual-closeout/`。
- 本轮关闭：FLOW-013/F6 四异常场景（OutOfSync、Pod 未就绪、资源漂移、Namespace 缺失）；ArgoCD `TestConnection` 认证端点（无效 token 拒绝）；FLOW-021/F7 告警结构化资源/显式分组/close（迁移 `000062`，409 `observability.alert_event_closed`，close 幂等，AlertCenter 五语言）；MOD-007 AlertEvaluator leader 租约 + FileDist standby 双副本验证；全角色浏览器 403 矩阵（270 页面单元格 0 mismatch、32 API 403 单元格 0 failed）；RC1-R08 本地隔离演练（binlog PITR、密钥恢复、合成容量与 HTTP 基线、重启持久化）。
- RC1-011 候选事实已刷新：Base `pantheon-base-v0.26.10`、Ops `0.26.10`、迁移 59 up/59 down/1 preflight（latest `000062`）、dist 207 files；候选仍为未提交工作树草案，提交后如机器校验值变化以最终提交为准。
- 仍保留受控限制：真实生产硬件规模容量/性能/恢复基线（上线前 Gate，G2/G3）；RC1 正式人工签署（本记录为维护者委托授权，非人工签名）；WinRM 真机验收搁置；CI 外部 `RELEASE_GATE_TOKEN` Secret 配置（仅影响 PR auto-merge）。本地可执行门禁（含 CGO `-race` 分阶段覆盖 99/99 含测试包、迁移链、overlay/shared-drift/inheritance）全部通过；CGO `-race` 单次全量调用在本机资源竞争下两次未完整通过，原始失败日志已归档，未表述为单次全量通过。
- 准入结论维持：**approved for RC1 pilot with documented controlled limitations**（基于维护者委托授权记录，不伪造人工签名）。

## 2026-12-30 最终收口更新（维护者指令授权）

- Ops PR #326 已合入 `main`（squash 提交 `60690503`），官方消费 `pantheon-base-v0.26.11`（commit `8045a309`），CI `Quality Gates`（含 `Backend Tests` / `Smoke Sanity`）与 `Security Gates` 全绿。
- RC1-011 候选已由 NEXT-002 在干净提交上重建（`workingTreeDirty=false`），不再基于未提交工作树；应用侧 Applications 身份、导航 IA、能力边界与 CMDB 交互减法已随 `main` 生效。
- 维护者在 2026-12-30 明确指令“完成所有剩余任务”，确认收口总任务 `2026-12-29-ops-next-stage-program`（含 NEXT-002 与 NEXT-303）。RC1-012 准入结论维持 **approved for RC1 pilot with documented controlled limitations**，依据为维护者两次对话授权记录（非人工手写签名）。
- 显式外部边界（不伪造已验证结论）：①真实生产硬件 G2/G3 压测/恢复基线在生产硬件就绪后执行；②正式人工手写签名仍需维护者线下/签署工具落笔；③`RELEASE_GATE_TOKEN` 仓库 Secret 需维护者本人以专用 PAT 通过交互式 `gh secret set RELEASE_GATE_TOKEN` 配置（仅影响 PR auto-merge 触发 `main` push 工作流，不影响 `Quality Gates`/`Security Gates` 或手动合并）。
