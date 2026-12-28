---
title: S5 SEC-005 秘密与凭据治理验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene/intake-card.md
---

# S5 SEC-005 秘密与凭据治理验收报告

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-secret-hygiene.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-secret-hygiene/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-secret-hygiene/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移、历史归档 evidence 或安全 baseline。

## 结果摘要

- 6/6 包定向秘密/凭据 Go 测试 **PASS**（`go-test-secrets.log`）：credential、secrets、observability、deploy、cmdb/webshell、k8s/rbac。
- 覆盖：凭据/配置秘密加解密与密钥校验（空值/无密钥/篡改拒绝）；观测通知/Webhook header/邮箱 CRLF/私网 SMTP/看板脱敏/租户限额；Deploy 内联秘密拒绝、秘密参数加密、预览不返回秘密、不可读/旧重复秘密隐藏新值、损坏秘密下载失败关闭；WebShell 主机密钥错误不落密钥；K8s OIDC claim 前缀与 AllowedActions 精确匹配。
- `npm run check:security-patterns`：**FAILED 29 fresh findings**（`security-patterns.log`）。triage：27 条参数化/静态 SQL Raw/Exec pattern 命中未收录旧 baseline + 2 条 `$ADMIN_PASSWORD` 模板占位符误报（含本地生成 `backend/.tmp/test-server.exe`）；未自行重录 baseline，登记 P2 open。

## 显式 gap / 开放 finding

- **P2 open**：security-pattern baseline 复审/rebaseline；不得提交 `backend/.tmp/test-server.exe`。
- 未连接真实 KMS/凭据存储、SMTP/Webhook、数据源、对象存储、K8s/OIDC provider 与 Linux 靶机（S3 暂搁置）。
- 无独立只读评审子代理（review gap 已记录）。
- S5 SEC-006～SEC-010 尚未验收。

## 下一步

1. 安全评审处理 `check:security-patterns` 29 项 fresh findings（重录 baseline 或代码/生成目录消警）。
2. 继续 S5 SEC-006～SEC-010，随后 S6 REL、S7 UX、S8 RC1（S3 暂搁置）。
