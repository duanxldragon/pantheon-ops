# 2026-12-27-ops-s5-sec-context-propagation 总结

## 范围

路线图 S5 SEC-001 身份与租户上下文传播验收：验证同步调用、异步任务、事件消费和后台任务中的操作者、租户与请求上下文传播。仅新增任务包/证据/报告/状态文档；未修改产品代码、API、DB、权限、菜单、i18n，未触碰 `pantheon-base`、`backend/modules/system/**`、`foundation-release.lock.json`、已发布迁移与历史归档 evidence。

## 实跑结果

- 19 个相关 Go 包（bizscope、service、cmdb、cmdb/host、cmdb agent/batch/command/filemanager/remote/schedule/webshell、argocd、filedist、k8s rbac/pkg/release、observability、credential、secrets）**487 个测试函数全部 PASS**（`go-test.log`、`go-test-extra.log`）。
- deploy 定向上下文/租户测试 7 个 **PASS**（22.6s，`go-test-deploy-scope.log`）：`TestAsyncRecoveryKeepsOriginatingTenant`、租户隔离/兼容模式、越权写拒绝、撤销范围竞态、任务命令范围、凭据业务域匹配。
- 6 个上下文相关包 CGO `-race` **PASS**（`go-test-race.log`）：k8s/rbac、k8s/pkg、cmdb/remote、credential、secrets、bizscope。
- 四类传播路径均有测试证据：同步（租户/DataScope/请求取消/RBAC/impersonation）、异步（克隆租户上下文、持久化行恢复租户、取消隔离、凭据匹配）、事件消费（ArgoCD Webhook/Git 失败关闭与跨租户拒绝、CMDB remote 终态事件落盘、Agent Bearer 审计）、后台任务（schedule 租约/租户、ArgoCD reconciler 取消、Observability evaluator 租户绑定、FileDist 租约/恢复）。

## 显式 gap

- 统一 request/trace ID 在全部异步任务/事件/后台任务中的传播协议未见/未验证；后台任务按持久化行恢复租户/操作者是现有有意语义，不等价于全链路 trace ID。
- 未启动真实双实例多副本并发验证（与 S4 MOD-007 同源）；未连接真实 ArgoCD/Git/K8s/Observability 外部系统（本地测试库/fake/取消上下文覆盖）。
- 本地 Windows 完整 deploy 包存在已知整套测试耗时/超时（S3 deploy-chain 记录），本切片只跑 7 个定向测试。
- 无独立只读评审子代理（review gap 记录）。
- S5 其余 SEC-002～SEC-010 尚未验收，本切片不替代权限矩阵、DataScope 资源级全矩阵、远程执行、秘密治理、文件/录屏、输入安全、审计完整性与负向无副作用矩阵。

## 结论

SEC-001 通过（全量相关包测试 + 定向 deploy 测试 + CGO `-race` 子集 PASS）；未发现新的产品 P0/P1 缺陷；gap 已登记，等待后续 S5 条目与维护者验收推进。
