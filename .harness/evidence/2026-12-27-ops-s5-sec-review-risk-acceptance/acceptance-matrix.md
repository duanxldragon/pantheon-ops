# S5 SEC-010 验收矩阵（2026-12-27-ops-s5-sec-review-risk-acceptance）

- 基线：pantheon-ops main 07d54fdb21672386c6244dd24d250cd514eddc7f；pantheon-base-v0.26.8（1bbf57854b89941bfa7178285e05b07423743adb）
- 本轮真实验收：
  1. `npm run check:boundaries`：PASS，0 findings / 0 warnings / 0 unresolved repo roots（boundaries.log）。
  2. `npm run check:security-patterns`：FAILED，29 fresh findings（Raw 8 + Exec 19 + Hardcoded password 2）；baseline accepted 46 既有指纹，未改动（security-patterns.log）。
  3. `npm run check:harness-permission-contract`：PASS，0 findings / 22 warnings / 0 scan warnings（permission-contract.log）。
  4. `node scripts/harness/check-audit-coverage.mjs --root .. --strict`：PASS，0 findings / 74 warnings / 0 scan warnings / 520 write routes（Base 145 + Ops 375）（audit-coverage.log）。

## S5 全景复核

| 任务                           | 状态                                     | 主要证据                                                                                           | 开放项                                                                    |
| ------------------------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| SEC-001 身份与租户上下文传播   | completed                                | 19 包 487 测试函数 + deploy 定向 7 测试 + 6 包 CGO -race PASS                                      | trace/request ID 异步传播、双实例、真实外部系统                           |
| SEC-002 角色与业务权限矩阵     | completed                                | 10 域 188 权限键；合同 strict 0 finding/22 warning；12 包 22 项 Go + 前端 checkPermission 6/6 PASS | 22 条 warning（含系统域项 Base-first）；全角色逐端点矩阵归 SEC-009/UX-007 |
| SEC-003 DataScope 与资源级授权 | completed                                | 13 包 + deploy 定向 PASS（159 测试函数）                                                           | 真实浏览器全角色矩阵、外部环境/双实例                                     |
| SEC-004 远程执行安全           | completed with P2 open                   | CMDB 9 包 + deploy 定向 PASS 29.3s；安全模式检查 FAILED 29 fresh findings 已 triage                | security-pattern baseline 复审（R-01）                                    |
| SEC-005 秘密与凭据治理         | completed with P2 open                   | 6/6 包秘密/凭据定向 PASS；安全模式失败同源登记                                                     | baseline 复审、真实 KMS/外部服务                                          |
| SEC-006 文件与录屏访问控制     | completed                                | 7 包定向 PASS（cmdb/remote no tests to run）                                                       | 浏览器流式/录屏回放、真实 S3/SFTP/SSH/多实例                              |
| SEC-007 输入与外部调用安全     | completed                                | 15 包定向 PASS（4 包 no tests to run）                                                             | 真实外部 HTTP/K8s/ArgoCD/SMTP/Webhook、全量 SSRF/DNS rebinding            |
| SEC-008 审计完整性             | completed                                | 14 包定向 PASS；审计覆盖 strict 0 finding/74 warning/520 routes                                    | 真实 OperationLog 端到端、74 条语义 warning                               |
| SEC-009 负向测试无副作用断言   | completed                                | 16 包负向 pattern PASS（3 包 no tests to run）；复用 SEC-002/003/004/006 证据                      | 浏览器/HTTP 全角色 403 矩阵、真实外部副作用                               |
| SEC-010 安全复核与风险接受     | completed with documented P2/P3 register | 本文件 + risk-register.md + 4 项门禁复跑/复核日志                                                  | 维护者正式风险签署（R-08）与上述开放项                                    |

## 门禁复核结果

| 验收点             | 要求                                             | 实测结果                                                                                                                                                                    | 证据                                | 缺口/后续                                              |
| ------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------ |
| 分层边界           | 仅 business/* 改动，不触 Base/系统域/共享契约    | `check:boundaries --strict` PASS：0 finding/0 warning/0 unresolved repo root                                                                                                | boundaries.log                      | 无                                                     |
| 安全模式           | 无未审危险模式                                   | **FAILED（open P2 R-01）**：29 fresh findings = 8 Raw + 19 Exec（参数化/静态 SQL）+ 2 Hardcoded password（`$ADMIN_PASSWORD` 模板占位符，含本地生成二进制）；baseline 未擅改 | security-patterns.log               | 安全评审后重录/改代码/排除生成目录；不得提交本地二进制 |
| 权限合同           | strict 0 finding，warning 登记                   | PASS：0 finding / 22 warning / 0 scan warning                                                                                                                               | permission-contract.log             | 逐项确认/Base-first（R-02）                            |
| 审计覆盖           | strict 0 finding，写路由扫描完整                 | PASS：0 finding / 74 warning / 0 scan warning / 520 write routes（Base 145 + Ops 375）                                                                                      | audit-coverage.log                  | 语义 warning 审视与真实落库端到端（R-03）              |
| 任务级安全验收汇总 | SEC-001～009 均有可复核证据与显式 gap            | 9 个任务包均已完成并通过各自任务包/证据/评审校验                                                                                                                            | 各任务证据目录与报告                | 外部环境/浏览器/双实例/独立评审 gap 见 R-04～R-07      |
| 风险接受           | 无未解决 P0/P1；P2/P3 登记并给出处置；维护者签署 | 已测范围无未解决 P0/P1；risk-register.md 登记 R-01～R-08；正式签署仍待维护者                                                                                                | risk-register.md、本矩阵、review.md | R-08 formal sign-off pending                           |

## 显式 gap / 开放 finding

1. **P2 R-01**：`check:security-patterns` 仍失败 29 fresh findings，baseline 未更新，需安全评审处置；不得提交 `backend/.tmp/test-server.exe`。
2. **P2 R-02**：权限合同 22 条 warning（2 条 legacy Type F + 18 条 list-near-action + 前端 3 条提示）待逐项确认，系统域项 Base-first。
3. **P3 R-03**：审计覆盖 74 条 advisory warning 待语义审视与真实 OperationLog 端到端。
4. **P2 R-04～R-06**：真实外部系统/靶机、浏览器全角色 403 矩阵、双实例/trace 传播/多实例租约未实跑；S3 暂搁置。
5. **P3 R-07**：无独立只读 Reviewer 子代理，采用实现代理自查。
6. **P3 R-08**：维护者正式风险接受签署尚未完成；本包不代替维护者签署。

## 结论

S5 SEC-001～SEC-010 任务级验收完成；`check:boundaries`、权限合同、审计覆盖通过，`check:security-patterns` 仍为失败并作为 P2 R-01 开放。已测范围内无未解决 P0/P1；建议结论 `approved with documented P2/P3 follow-up`，正式风险接受待维护者签署。
