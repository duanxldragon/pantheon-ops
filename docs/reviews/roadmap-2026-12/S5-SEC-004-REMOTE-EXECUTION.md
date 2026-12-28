---
title: S5 SEC-004 远程执行安全验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-remote-execution/intake-card.md
---

# S5 SEC-004 远程执行安全验收报告

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-remote-execution.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-remote-execution/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-remote-execution/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移、历史归档 evidence 或安全 baseline。

## 结果摘要

- CMDB 9 包定向远程安全测试：8 包 PASS，schedule 该 pattern 无匹配测试（`go-test-remote.log`）。
- Deploy 定向远程安全测试：**PASS 29.3s**（`go-test-deploy-remote.log`），覆盖固定模板注入拒绝、SSH 主机密钥变化/取消、来源 URL 注入、内联秘密拒绝、秘密参数加密与预览脱敏、损坏秘密失败关闭。
- `npm run check:security-patterns`：**FAILED 29 fresh findings**（`security-patterns.log`）。triage 为 27 条参数化/静态 SQL Raw/Exec pattern 命中未收录旧 baseline + 2 条 `harbor_admin_password: '$ADMIN_PASSWORD'` 模板占位符（含本地生成二进制）误报；未自行重录 baseline，登记为 P2 open finding 待安全评审。

## 覆盖要点

- 命令/批量执行前参数与目标校验、取消不调用执行器；脚本定义/模板渲染/执行权限组合。
- WebShell 创建失败关闭与鉴权、Attach Origin 校验与一次性桥接、元数据审计不泄露密钥；文件下载文件名清洗；录屏路由失败关闭/不可见主机/非法 host ID 拒绝。
- 固定模板拒绝 shell 替换/引号换行/路径穿越/破坏性卸载根与别名/非法端口/不安全版本与元数据；来源 URL scheme 与注入拒绝；步骤/DAG 循环校验。
- SSH transport 主机密钥变化拒绝、预取消不打开会话、握手/会话打开/输出期间取消终止且不执行命令；凭据引用拒绝内联秘密，秘密参数加密保存，预览不返回秘密，损坏/旧重复秘密失败关闭。

## 显式 gap / 开放 finding

- **P2 open**：`check:security-patterns` 失败 29 项，门禁当前红色；需安全评审决定重录 baseline 或代码/排除生成目录消警。不得提交 `backend/.tmp/test-server.exe`。
- 未连接真实 SSH/Linux 靶机、外部 Git/制品源、K8s 集群（S3 暂搁置）。
- 文件/录屏全矩阵归 SEC-006；秘密治理全量归 SEC-005；输入安全归 SEC-007；审计完整性归 SEC-008；负向全矩阵归 SEC-009；风险接受归 SEC-010。
- 无独立只读评审子代理（review gap 已记录）。

## 下一步

1. 安全评审处理 `check:security-patterns` 29 项 fresh findings（重录 baseline 或改代码/排除生成目录），保持门禁可信。
2. 继续 S5 SEC-005～SEC-010，随后 S6 REL、S7 UX、S8 RC1（S3 暂搁置）。
