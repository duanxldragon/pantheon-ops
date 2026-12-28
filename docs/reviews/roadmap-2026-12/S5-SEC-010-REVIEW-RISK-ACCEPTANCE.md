---
title: S5 SEC-010 安全复核与风险接受报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance/intake-card.md
---

# S5 SEC-010 安全复核与风险接受报告

- 作者：Ops main 07d54fdb21672386c6244dd24d250cd514eddc7f
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-review-risk-acceptance.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/acceptance-matrix.md`
- 风险登记册：`.harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/risk-register.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、安全 baseline、权限码、共享契约、Base、系统域、锁文件、已发布迁移或历史证据。

## 结果摘要

- 门禁复跑/复核：`check:boundaries` **PASS**（0 finding/0 warning）；`check:security-patterns` **FAILED**（29 fresh findings：8 Raw + 19 Exec + 2 Hardcoded password，baseline 未改）；`check:harness-permission-contract` **PASS**（0 finding/22 warning/0 scan warning）；`check-audit-coverage --root .. --strict` **PASS**（0 finding/74 warning/0 scan warning/520 write routes）。
- S5 全景：SEC-001～SEC-009 均已建立独立任务包、证据、评审与报告；本包汇总并形成风险登记册 R-01～R-08。
- 已测范围内无未解决 P0/P1；结论 `approved with documented P2/P3 follow-up`，不宣称安全模式门禁全绿，正式风险接受待维护者签署。

## S5 全景

| 任务                           | 验收重点                                  | 关键实测                                                                             | 开放项                                                                    |
| ------------------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| SEC-001 身份与租户上下文传播   | 同步/异步/事件/后台任务上下文与租户归属   | 19 包 487 测试函数 + deploy 7 定向 + 6 包 CGO -race PASS                             | trace/request ID 异步传播、双实例、真实外部系统                           |
| SEC-002 角色与业务权限矩阵     | 10 域 188 权限键与动作映射                | 权限合同 strict 0 finding/22 warning；12 包 22 项 Go + 前端 checkPermission 6/6 PASS | 22 条 warning 审视（系统域 Base-first）；逐端点 403 矩阵归 SEC-009/UX-007 |
| SEC-003 DataScope 与资源级授权 | 部门/本人/全部/降级与跨租户资源授权       | 13 包 + deploy 定向 PASS，159 测试函数                                               | 浏览器全角色矩阵、外部环境/双实例                                         |
| SEC-004 远程执行安全           | 命令/脚本/WebShell/模板/SSH/来源/秘密参数 | CMDB 9 包 + deploy 定向 PASS 29.3s                                                   | `check:security-patterns` 29 fresh findings（R-01）                       |
| SEC-005 秘密与凭据治理         | 加解密/脱敏/内联拒绝/预览与损坏失败关闭   | 6/6 包秘密/凭据定向 PASS                                                             | baseline 复审（R-01）、真实 KMS/外部服务                                  |
| SEC-006 文件与录屏访问控制     | 文件/WebShell/录屏/FileDist 下载访问控制  | 7 包定向 PASS（cmdb/remote no tests to run）                                         | 浏览器流式/录屏回放、真实 S3/SFTP/SSH/多实例                              |
| SEC-007 输入与外部调用安全     | 输入校验/模板/来源/Webhook/邮箱/路径/状态 | 15 包定向 PASS（4 包 no tests to run）                                               | 真实外部服务、全量 SSRF/DNS rebinding                                     |
| SEC-008 审计完整性             | metadata-only 审计/不落敏/归属/写路由覆盖 | 14 包定向 PASS；审计覆盖 0 finding/74 warning/520 routes                             | 真实 OperationLog 端到端、74 条语义 warning                               |
| SEC-009 负向测试无副作用断言   | 拒绝/取消/失败关闭/回滚/无写入            | 16 包负向 pattern PASS（3 包 no tests to run）                                       | 浏览器/HTTP 全角色 403 矩阵、真实外部副作用                               |
| SEC-010 安全复核与风险接受     | 证据汇总/门禁复核/风险登记/正式签认事项   | 本包 4 项门禁复跑/复核 + risk-register.md                                            | 维护者正式风险签署（R-08）与上述开放项                                    |

## 覆盖要点

- SEC-001～SEC-009 每个任务包均有独立 intake-card、manifest、plan、EXECUTION_QUEUE、task packet、commands.json、summary/review/acceptance-matrix 与验收报告。
- 跨模块测试总覆盖：上下文/权限/DataScope/远程执行/秘密/文件录屏/输入外部调用/审计/负向 pattern 均基于真实 Go 测试运行日志，不以单测冒充浏览器/外部系统端到端。
- 门禁复核：边界 PASS，权限合同 PASS（22 warning），审计覆盖 PASS（74 warning），安全模式 FAILED（29 fresh findings）并完整 triage 登记，未擅自改 baseline。
- 风险登记册 R-01～R-08 明确级别、当前状态、处置/接受建议、责任方与升级阻断条件。

## 显式 gap / 开放 finding

- **P2 R-01**：`check:security-patterns` 失败 29 项 fresh findings（8 Raw + 19 Exec 参数化/静态 SQL；2 条 `$ADMIN_PASSWORD` 模板占位符含本地生成二进制），待安全评审/rebaseline 或代码/生成目录消警；不得提交 `backend/.tmp/test-server.exe`。
- **P2 R-02**：权限合同 22 条 warning（legacy Type F 与 list-near-action，系统域项 Base-first）待逐项确认。
- **P3 R-03**：审计覆盖 74 条 advisory warning 待语义审视与真实 OperationLog 端到端。
- **P2 R-04～R-06**：真实 SSH/K8s/ArgoCD/SMTP/Webhook/KMS/对象存储未连接，S3 FLOW-005～022 按维护者指示暂搁置；浏览器全角色逐页/逐端点 403 矩阵未做；统一 trace/request ID 异步传播、双实例/多实例租约未实跑。
- **P3 R-07**：无独立只读评审子代理，采用实现代理验收自查。
- **P3 R-08**：维护者正式风险接受签署尚未完成；本包为建议结论，不代替维护者签署。

## 下一步

1. 维护者/安全评审处理 R-01（`check:security-patterns` 29 项 fresh findings），确认后重录 baseline 或代码/生成目录消警。
2. 维护者审阅 risk-register.md 并签署 S5 风险接受；确认是否接受 R-02～R-07，系统域/Base 项按 Base-first 处理。
3. 继续 S6 REL、S7 UX（含浏览器全角色 403 矩阵 UX-007）、S8 RC1；S3 FLOW-005～022 保持搁置待维护者指示。
