# S5 SEC-009 验收矩阵（2026-12-27-ops-s5-sec-negative-no-side-effect）

- 基线：pantheon-ops main 07d54fdb21672386c6244dd24d250cd514eddc7f；pantheon-base-v0.26.8（1bbf57854b89941bfa7178285e05b07423743adb）
- 本轮真实验收：
  1. 定向 Go 测试覆盖 16 包：13 包执行负向 pattern 测试通过，cmdb/remote、cmdb/filemanager、cmdb/command 该 pattern 无匹配测试（no tests to run，仍 PASS）（go-test-negative.log）。
  2. 复用 SEC-002（权限矩阵 188 键/合同 0 finding/22 warning）、SEC-003（13 包 + deploy 159 测试函数）、SEC-004（远程安全 CMDB 9 包 + deploy 定向）与 SEC-006（文件/录屏 7 包）证据；未修改产品代码。

| 验收点                                  | 要求                                                                                     | 实测结果                                                                                                                   | 证据                                                                                           | 缺口/后续                                                                                                                                            |
| --------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| CMDB 核心负向与无副作用                 | 拒绝/越权/取消/失败关闭/回滚 pattern 与前置校验无副作用                                  | cmdb 55.9s pattern-matched tests PASS；host 14.8s、agent 10.6s、schedule 9.6s、script 9.8s、webshell 8.4s、batch 2.4s PASS | go-test-negative.log                                                                           | 未连接真实 DB 外部副作用观察；真实主机/Agent 未连接                                                                                                  |
| 远程命令/文件维护无匹配项               | 取消不调用执行器、校验在远端前、文件路径/失败关闭                                        | cmdb/remote、cmdb/filemanager、cmdb/command 该 pattern 无匹配测试（no tests to run）                                       | go-test-negative.log                                                                           | 相关路径由 SEC-004（TestExecuteCommandsCancelledContextSkipsExecutor 等）与 SEC-006（TestFileManagerHandlerFailsClosedAndAuthorizesHost 等）实测覆盖 |
| FileDist/K8s/Observability 负向         | 分发/存储/路径/权限/查询/告警拒绝与取消无副作用                                          | filedist 13.1s、k8s/rbac 4.1s、observability 6.5s pattern-matched tests PASS                                               | go-test-negative.log                                                                           | 真实 S3/SFTP/K8s 集群未连接                                                                                                                          |
| Service/BizScope/Module Governance 负向 | 状态事务非法转换拒绝、作用域拒绝、治理路由/拒绝路径                                      | service 31.4s、bizscope 7.1s、modulegovernance 2.6s pattern-matched tests PASS                                             | go-test-negative.log                                                                           | 真实跨服务调用与模块启停外部影响未做本轮 E2E                                                                                                         |
| 权限与 DataScope 复用证据               | 10 域 188 权限键、22 条 warning 登记；DataScope 部门/本人/全部/降级与跨租户 159 测试函数 | SEC-002 + SEC-003 已完成并归档；本切片只复用不重跑全量                                                                     | ../2026-12-27-ops-s5-sec-permission-matrix/、../2026-12-27-ops-s5-sec-datascope-resource-auth/ | 全角色逐页面/逐端点浏览器/API 403 矩阵未做，归 S7 UX-007/RC1；22 条 warning 待维护者决策                                                             |
| 浏览器/HTTP 全角色负向                  | 受限角色逐页/逐端点 403 与无副作用断言                                                   | 本轮未执行浏览器/HTTP 全角色矩阵                                                                                           | —                                                                                              | 显式 gap：需隔离后端 + 浏览器 E2E，后续 UX-007/RC1 与真实环境补齐                                                                                    |

## 显式 gap / 开放 finding

1. 未执行浏览器/HTTP 全角色逐页/逐端点 403 与无副作用矩阵（归 S7 UX-007/RC1/真实环境）。
2. 未在真实 SSH/K8s/S3/SFTP/外部数据源环境观察外部副作用；S3 暂搁置。
3. cmdb/remote、cmdb/filemanager、cmdb/command 在该负向 pattern 无匹配测试（相关测试由 SEC-004/006 覆盖）。
4. 无独立只读评审子代理可用，采用实现代理验收自查并记录 review gap。

## 结论

SEC-009 负向测试无副作用断言定向测试通过（16 包中 13 包执行测试、3 包该 pattern 无匹配测试）；保留浏览器/HTTP 全角色矩阵、真实外部副作用与独立评审 gap，未发现新 P0/P1。
