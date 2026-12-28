---
title: S5 SEC-006 文件与录屏访问控制验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-file-recording-access/intake-card.md
---

# S5 SEC-006 文件与录屏访问控制验收报告

- 作者：Ops main 07d54fdb21672386c6244dd24d250cd514eddc7f
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-file-recording-access.task.md`
- 验收矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-file-recording-access/acceptance-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-file-recording-access/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移、历史归档 evidence。

## 结果摘要

- 7 包定向访问控制测试 PASS（go-test-file-recording.log）：cmdb、cmdb/filemanager、cmdb/webshell、cmdb/recording、filedist、deploy 执行测试通过，cmdb/remote 该 pattern 无匹配测试。
- 覆盖文件管理鉴权与下载清洗、WebShell Origin/一次性桥接、录屏 host 失败关闭与租户/DataScope/加密回放、FileDist 路径/分发/租约、Deploy 双权限下载与脱敏/失败关闭。

## 覆盖要点

- 文件访问失败关闭与路径/文件名清洗，下载流与元数据归属审计。
- 录屏 host 路由失败关闭、租户策略受限、DataScope 与回放内容加密/保留清理。
- FileDist 路径越界拒绝、分发撤销、受限角色下载与存储安全。
- Deploy 下载双权限、UTF-8/分块脱敏与损坏秘密下载失败关闭。

## 显式 gap / 开放 finding

- 真实浏览器流式下载、录屏回放与 WebSocket/SSH 路径未在本切片执行（依赖真实环境与 S3 暂搁置）。
- 真实 S3/SFTP、对象存储与多实例租约未连接验证。
- 无独立只读评审子代理可用，采用实现代理验收自查并记录 review gap。

## 下一步

1. 在隔离真实环境恢复后补真实浏览器流式下载/录屏回放、S3/SFTP/多实例租约验证。
2. 继续 S5 SEC-007～SEC-010，随后 S6 REL、S7 UX、S8 RC1（S3 暂搁置）。
