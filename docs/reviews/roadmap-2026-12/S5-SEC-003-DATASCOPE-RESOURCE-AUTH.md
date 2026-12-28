---
title: S5 SEC-003 DataScope 与资源级授权验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth/intake-card.md
---

# S5 SEC-003 DataScope 与资源级授权验收报告

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-datascope-resource-auth.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-datascope-resource-auth/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-datascope-resource-auth/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、角色、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移或历史归档 evidence。

## 结果摘要

对路线图 S5 SEC-003 进行验收：13 个 business 包范围/隔离/权限定向 Go 测试 **13/13 包 PASS**（`go-test-datascope.log`）；deploy 包同 pattern **PASS 166.0s**（`go-test-deploy-scope.log`）；静态核对共命中 **159 个测试函数**，命令退出码均为 0；未发现新的产品 P0/P1 缺陷。

## 覆盖要点

- **DataScope 读取**：部门/子部门过滤覆盖 bizscope 列表/详情 host 计数、CMDB host 列表、命令巡检历史、Datasource 部门范围、Service 实例、Deploy 任务可见性。
- **范围种类与降级**：FileDist 部门/仅本人/显式 unrestricted 与不支持范围拒绝；全局凭据仅管理员；BizScope 集成关闭时主机核心/历史范围不回退；兼容模式不产生 tenant_id=0 行。
- **跨租户与资源级归属**：猜测 ID 跨租户读写/导出/导入拒绝；目标选择/主机标量更新/业务域绑定/导入行按范围与归属拒绝；批量标签更新逐对象校验 DataScope 与 CAS。
- **锁内重检与撤销**：Credential update/start claim 锁内重检 DataScope；范围撤销在 claim→execute、resume、SSH 连接前/后、cleanup/取消请求等路径失败关闭且无越权写入；任务写操作越界无副作用。
- **文件分发/凭据/错误语义**：FileDist DataScope 门控不影响兄弟路由；凭据解析/默认凭据/使用者受租户与业务范围约束；Deploy handler 返回 Forbidden/NotFound 与 canonical 范围错误。

## 显式 gap

- 未做真实后端+浏览器全角色逐页面/逐端点 403 与范围表现核对（归 SEC-009/UX-007）。
- 未连接真实 SSH/Linux 靶机、K8s、ArgoCD、外部数据源与双实例后端（S3 按维护者指示暂搁置）。
- 无独立只读评审子代理（review gap 已记录）。
- S5 SEC-004～SEC-010 尚未验收。

## 下一步

1. 继续 S5 SEC-004 远程执行安全、SEC-005 秘密治理、SEC-006 文件/录屏访问控制、SEC-007 输入/外部调用安全、SEC-008 审计完整性、SEC-009 负向无副作用矩阵、SEC-010 安全复核与风险接受；随后 S6 REL、S7 UX、S8 RC1（S3 暂搁置）。
2. 维护 gap 台账：真实浏览器全角色矩阵、真实外部依赖/双实例、独立评审等。
