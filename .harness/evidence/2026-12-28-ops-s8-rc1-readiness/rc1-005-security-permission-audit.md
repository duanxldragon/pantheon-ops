# RC1-005 权限与安全说明核对

- 核对日期：2026-12-28
- 证据：`rc1-003-006-docs-audit.log`（RC1-005 anchors 全部命中）、`rc1-docs-audit.json`、S5 `risk-register.md`

## 现有材料

| 要求主题      | 现有入口                                                                                                                                                                                                                                          | 覆盖                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 角色权限矩阵  | `docs/reviews/roadmap-2026-12/S5-SEC-002-PERMISSION-MATRIX.md`、`.harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/permission-matrix.md`（10 域 188 权限键，读/写/执行/审批/下载/管理）、`docs/audits/FINAL-OPS-K8S-PERMISSION-MATRIX.md` | 静态矩阵 + 权限合同 strict 0 finding/22 warning + Go 权限测试 12 包 22 项；live acceptance 角色矩阵（viewer 48 权限/operator 128/restricted 20）与 S7 受限角色 overview 浏览器反例 |
| 凭据管理      | S5 SEC-005、SEC-010、S6 REL-004/011 报告与测试；deploy 凭据轮换/加密；静态 key 清单                                                                                                                                                               | 单测/静态清单覆盖；真实 KMS/生产密钥恢复 gap                                                                                                                                       |
| 审计          | S5 SEC-008、SEC-010 报告；`check-audit-coverage` 0 finding/74 warning/520 write routes；真实 OperationLog 端到端未做                                                                                                                              | 静态与定向测试覆盖                                                                                                                                                                 |
| 文件下载/访问 | S5 SEC-006 报告；FileDist/CMDB 文件/录屏访问控制测试；live acceptance SFTP                                                                                                                                                                        | 定向测试与实机片段；全角色浏览器流式/录屏回放未做                                                                                                                                  |
| 远程执行      | S5 SEC-004 报告；CMDB 高危动作独立权限；live acceptance SSH/WebShell 证据                                                                                                                                                                         | 测试与实机证据；WinRM 搁置；安全模式 29 fresh findings 未关闭                                                                                                                      |
| 数据隔离/租户 | `docs/contracts/TENANT_CONTRACT_V1.md`、`docs/contracts/SYSTEM_AUTH_CONTRACT.md`、S5 SEC-003 DataScope 报告                                                                                                                                       | Go 测试 159 函数与跨租户定向；双实例/并发租约未实跑                                                                                                                                |
| 风险接受      | `.harness/evidence/2026-12-27-ops-s5-sec-review-risk-acceptance/risk-register.md` R-01～R-08                                                                                                                                                      | 建议结论 `approved with documented P2/P3 follow-up`，**维护者正式签署未完成**                                                                                                      |

## 开放安全项（阻断/风险）

- **P2 R-01**：`check:security-patterns` **FAILED**，29 fresh findings（8 Raw + 19 Exec 参数化/静态 SQL；2 条 `$ADMIN_PASSWORD` 模板占位符，含本地生成 `backend/.tmp/test-server.exe`），baseline 未改，待安全评审/rebaseline 或消警。
- **P2 R-02**：权限合同 22 warning（legacy list 权限与 list-near-action；系统域项 Base-first）待逐项确认，仅 advisory 接受。
- **P2 R-04**：真实外部环境安全回归未覆盖（SSH/K8s/ArgoCD/SMTP/Webhook/KMS/S3/SFTP）；S3 FLOW-005～022 搁置。
- **P2 R-05**：全角色逐页/逐端点浏览器 403 与无副作用矩阵未做（S7 仅工作台服务总览受限角色反例 + 现有模块级 403 测试）。
- **P2 R-06**：统一 trace/request ID 异步传播、双实例/多实例并发与租约未实跑。
- **P3 R-07**：无独立只读评审。
- **P3 R-08**：维护者正式风险接受签署未完成。

## 显式 gap

- 无单一面向用户的“权限与安全说明”手册；当前信息分散在 S5 报告/权限矩阵/契约/live acceptance 中，需要在 RC1 前沿上述入口整理或由维护者接受现有索引作为 RC1 文档。

## 结论

权限与安全说明材料存在且可追溯；**安全模式门禁当前红（R-01）与正式风险签署未完成**，不得在 RC1-012 宣称安全门禁通过。

## 2026-12-28 最终状态

安全门禁已转绿（baseline 授权重录 74 accepted）；集中安全手册已落地（docs/operations/RC1_SECURITY_MANUAL.md）；S3 已完成 115 真机验收；WinRM 搁置排除。R-02～R-08 作为受控限制记录。