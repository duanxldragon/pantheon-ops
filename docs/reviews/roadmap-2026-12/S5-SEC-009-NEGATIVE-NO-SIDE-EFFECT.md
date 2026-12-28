---
title: S5 SEC-009 负向测试无副作用断言验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-negative-no-side-effect/intake-card.md
---

# S5 SEC-009 负向测试无副作用断言验收报告

- 作者：Ops main 07d54fdb21672386c6244dd24d250cd514eddc7f
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-negative-no-side-effect.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-negative-no-side-effect/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-negative-no-side-effect/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移、历史归档 evidence。

## 结果摘要

- 16 包定向负向 pattern 测试 PASS（go-test-negative.log）：13 包执行测试通过，cmdb/remote、cmdb/filemanager、cmdb/command 该 pattern 无匹配测试。
- 覆盖拒绝/越权/取消/失败关闭/回滚/无写入等负向断言，并关联 SEC-002 权限矩阵、SEC-003 DataScope/资源级授权、SEC-004 远程执行安全与 SEC-006 文件/录屏访问控制证据。

## 覆盖要点

- CMDB/host/agent/schedule/script/WebShell/batch 负向与无副作用 pattern 测试。
- FileDist/K8s RBAC/Observability 负向与拒绝路径。
- Service/BizScope/Module Governance 状态事务与作用域拒绝路径。
- 权限合同 0 finding/22 warning 与 DataScope 159 测试函数证据复用。

## 显式 gap / 开放 finding

- 未执行浏览器/HTTP 全角色逐页/逐端点 403 与无副作用矩阵（归 S7 UX-007/RC1/真实环境）。
- 未在真实 SSH/K8s/S3/SFTP/外部数据源环境观察外部副作用；S3 暂搁置。
- cmdb/remote、cmdb/filemanager、cmdb/command 在该负向 pattern 无匹配测试（相关测试由 SEC-004/006 覆盖）。
- 无独立只读评审子代理可用，采用实现代理验收自查并记录 review gap。

## 下一步

1. 在隔离栈与浏览器环境补全角色逐页/逐端点 403 与无副作用矩阵（UX-007/RC1）。
2. 继续 S5 SEC-010 安全复核与风险接受，随后 S6 REL、S7 UX、S8 RC1（S3 暂搁置）。
