---
title: S5 SEC-001 身份与租户上下文传播验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-context-propagation/intake-card.md
---

# S5 SEC-001 身份与租户上下文传播验收报告

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-context-propagation.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-context-propagation/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-context-propagation/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、API、DB、权限、i18n、Base、系统域、锁文件、已发布迁移或历史归档 evidence。

## 结果摘要

对路线图 S5 SEC-001 进行当前工作树验收：19 个相关 Go 包共 **487 个测试函数全部 PASS**（`go-test.log`、`go-test-extra.log`）；deploy 7 个定向上下文/租户测试 **PASS**（22.6s，`go-test-deploy-scope.log`）；6 个上下文相关包 CGO `-race` **PASS**（`go-test-race.log`）。

四类传播路径均有实际测试证据：

1. **同步调用**：bizscope/service/host 租户隔离与 DataScope 传播；K8s RBAC 取消边界与服务端派生 impersonation 拒绝伪造头；CMDB 审计 metadata-only 不含请求体/Token。
2. **异步任务**：FileDist 请求级租户克隆重新绑定存储服务；K8s release 重建租户 client provider；deploy 持久化任务恢复原租户且不产生 tenant_id=0 行、撤销范围竞态拒绝且不改数据；批量命令取消上下文不执行 executor；查询取消/预算边界。
3. **事件消费**：ArgoCD Webhook 认证失败关闭且在数据库访问前拒绝、Git/ArgoCD 事件歧义租户/跨租户同名/未归属对象拒绝并按归属租户同步；CMDB remote 取消请求后仍落盘终态事件；Agent Bearer 认证与 tenant 审计。
4. **后台任务**：CMDB schedule 租约/租户隔离/租约丢失取消；ArgoCD reconciler 启停取消；Observability evaluator 绑定规则所属租户；FileDist 分发租约防并发恢复、恢复不重放；操作者身份和审计字段由 handler/服务上下文记录。

## 验收执行

| 序号 | 命令/方式                                                                                                                                | 结果                                            |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| 1    | `node .tmp/run-with-env.mjs backend go test -count=1 -timeout 15m <15 packages>`                                                         | **15/15 包 PASS**，日志 `go-test.log`           |
| 2    | `go test -count=1 ./modules/business/cmdb ./modules/business/cmdb/host ./modules/business/credential/... ./modules/business/secrets/...` | **4/4 包 PASS**，日志 `go-test-extra.log`       |
| 3    | `go test -count=1 ./modules/business/deploy -run '<7 tests>'`                                                                            | **PASS 22.6s**，日志 `go-test-deploy-scope.log` |
| 4    | `CGO_ENABLED=1 go test -race -count=1 <6 packages>`                                                                                      | **6/6 包 PASS**，日志 `go-test-race.log`        |
| 5    | 验收矩阵与显式 gap                                                                                                                       | 见 `acceptance-matrix.md`                       |

## 结论与显式 gap

- **SEC-001 通过**：四类传播路径均有本轮实跑测试与通过结论；未发现新的产品 P0/P1 缺陷。
- **显式 gap**：
  - 统一 request/trace ID 在全部异步任务/事件/后台任务中的传播协议未验证/未见统一实现；后台任务从持久化行恢复租户/操作者或使用 `context.Background()` 做终态落盘属于现有有意语义，不等价于全链路 trace ID 传播。
  - 未启动真实双实例多副本并发验证（与 S4 MOD-007 同源）；未连接真实 ArgoCD/Git/K8s/Observability 外部系统。
  - 本地 Windows 完整 deploy 包存在已知整套测试耗时/超时（S3 deploy-chain 记录），本切片只跑 7 个定向上下文/租户测试。
  - 无独立只读评审子代理（review gap 已记录）。
  - S5 SEC-002～SEC-010 其余安全验收尚未完成。

## 下一步

1. 按路线图继续 S5 SEC-002 权限矩阵、SEC-003 DataScope/资源级授权、SEC-004 远程执行安全、SEC-005 秘密治理、SEC-006 文件/录屏访问控制、SEC-007 输入/外部调用安全、SEC-008 审计完整性、SEC-009 负向无副作用断言、SEC-010 安全复核与风险接受。
2. 维持显式 gap 台账：统一 trace ID 异步传播、多副本并发、真实外部系统与独立评审。
