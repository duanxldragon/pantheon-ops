---
title: S5 SEC-002 角色与业务权限矩阵验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-27
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md
  - .harness/tasks/2026-12-27-ops-s5-sec-permission-matrix/intake-card.md
---

# S5 SEC-002 角色与业务权限矩阵验收报告

- 作者：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`
- 任务包：`docs/harness/tasks/2026-12-27-ops-s5-sec-permission-matrix.task.md`
- 权限矩阵：`.harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/permission-matrix.md`
- 证据目录：`.harness/evidence/2026-12-27-ops-s5-sec-permission-matrix/`
- 边界：仅新增任务包/证据/报告/状态文档；未修改产品代码、权限码、角色、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移或历史归档 evidence。

## 结果摘要

对路线图 S5 SEC-002 进行验收：建立 10 个业务域/子域共 **188 个显式业务权限键**矩阵（CMDB 44、Service 5、Deploy 29、K8s 65、Observability 20、FileDist 4、BizScope 12、CICD ArgoCD 4、Module Governance 4、Ops Workbench 1），映射读/写/执行/审批/下载/管理六类动作。

- 权限合同严格检查：**0 finding / 22 warning / 0 scan warning**（`permission-contract.log`）。
- Go 权限验证：12 个 business 包 **22 项权限路由/种子/动作隔离/双权限下载测试全部 PASS**（`go-test.log`）。
- 前端权限工具：`checkPermission.test.ts` **6/6 PASS**（`frontend-checkPermission.log`）。

## 覆盖要点

- **CMDB**：高危 host 动作独立权限键（command-exec/file-read/file-write/webshell/recording/inspect/collect/trust-key），CSV 导出与列表分离，脚本执行需 view + 匹配执行权限，Agent 创建/更新需 `host:view`；权限注册失败阻止模块初始化。
- **Deploy**：任务控制动作（start/cancel/pause/resume/retry/rollback/mark-result）独立键；日志下载需 `task:detail` + `task:export` 双权限；模板权限/菜单/i18n 一致。
- **K8s**：65 键覆盖 cluster/namespace/workload/service/ingress/configmap/secret/storage/backup/release/rbac/sync/oidc；Service 权限不扩张到 nodes；RBAC approve/revoke/drift/reconcile 独立；路由/方法与种子一致。
- **Observability / FileDist / Service / BizScope / ArgoCD / Module Governance**：路由与权限绑定、种子菜单权限、拒绝路径测试 PASS。

## 显式 gap

- 未执行全角色逐页面/逐端点浏览器/API 403 负向矩阵（模块级受限角色 403 测试已有；完整矩阵归 SEC-009）。
- 22 条权限合同 warning（2 条 legacy Type F list 权限基线：`business:deploy:credential:list`、`system:tenant:plan:list`；18 条 list-near-action 提示含系统域 `system:user:list` 与 3 条前端提示）未改变既有权限语义，需维护者/后续条目确认 list 键仅作读/导航门控；系统域项需 Base-first。
- 无独立只读评审子代理（review gap 已记录）。
- S5 SEC-003～SEC-010 尚未验收。

## 下一步

1. 按路线图继续 S5 SEC-003 DataScope 资源级授权、SEC-004 远程执行安全、SEC-005 秘密治理、SEC-006 文件/录屏访问控制、SEC-007 输入/外部调用安全、SEC-008 审计完整性、SEC-009 负向无副作用矩阵、SEC-010 安全复核与风险接受；以及 S6 REL、S7 UX、S8 RC1（S3 按维护者指示暂搁置）。
2. 维护 warning 与 gap 台账：list 权限动作门控审视、全角色负向矩阵、多副本/trace ID/真实外部系统/独立评审。
