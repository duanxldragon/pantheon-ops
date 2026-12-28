---
title: S5 SEC-007 输入与外部调用安全验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection/intake-card.md
---

# S5 SEC-007 输入与外部调用安全验收报告

- 作者：Ops main 07d54fdb21672386c6244dd24d250cd514eddc7f
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-input-ssrf-injection.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-input-ssrf-injection/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-input-ssrf-injection/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移、历史归档 evidence。

## 结果摘要

- 15 包定向测试 PASS（go-test-input-ssrf.log）：11 包执行测试通过，cmdb/command、bizscope、k8s/cluster、k8s/rbac 该 pattern 无匹配测试。
- 覆盖 CMDB 输入/导入/cron/脚本/批量/HostKey、Deploy 模板/来源/循环、Observability 数据源/查询/Webhook/邮箱私网与 CRLF、ArgoCD 事件拒绝、FileDist 路径/分发与 Service 状态事务拒绝。

## 覆盖要点

- CMDB 主机/导入/目标选择/脚本模板/cron/批量与 HostKey 校验。
- Deploy 固定模板与来源 URL/来源获取/步骤配置/DAG 循环拒绝。
- Observability 数据源、查询、告警、Webhook、邮箱 SMTP 私网与 CRLF、错误消息脱敏。
- ArgoCD、FileDist、Service、K8s、Module Governance 输入/状态/路径拒绝路径。

## 显式 gap / 开放 finding

- 未连接真实 HTTP/Git/制品/K8s/ArgoCD/SMTP/Webhook 外部服务，未做全量 SSRF/DNS rebinding 专项实测。
- cmdb/command、bizscope、k8s/cluster、k8s/rbac 该 pattern 无匹配测试（部分由其他切片覆盖）。
- 无独立只读评审子代理可用，采用实现代理验收自查并记录 review gap。

## 下一步

1. 在隔离环境补真实外部服务与全量 SSRF/DNS rebinding/网络策略验证。
2. 继续 S5 SEC-008～SEC-010，随后 S6 REL、S7 UX、S8 RC1（S3 暂搁置）。
