# 2026-12-27-ops-s5-sec-permission-matrix 总结

## 范围

路线图 S5 SEC-002 角色与业务权限矩阵验收：盘点并记录 CMDB、Service、Deploy、K8s、Observability、FileDist 及相邻业务域权限键/动作类别，运行权限合同严格检查与既有 Go/前端权限测试。仅新增任务包/证据/报告/状态文档；未修改产品代码、权限码、角色、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移或历史归档 evidence。

## 实跑结果

- `npm run check:harness-permission-contract`（strict）：**0 finding / 22 warning / 0 scan warning**（`permission-contract.log`）。
- 12 个 business 包 22 项权限路由/种子/动作隔离/双权限下载 Go 测试 **12/12 包 PASS**（`go-test.log`）：cmdb、cmdb/remote、cmdb/agent、cmdb/schedule、cmdb/script、deploy、filedist、k8s、observability、service、cicd/argocd、modulegovernance。
- 前端 `tests/unit/core/permission/checkPermission.test.ts`：**1 文件 6 用例 PASS**（`frontend-checkPermission.log`）。
- 权限矩阵盘点：10 个业务域/子域共 188 个显式权限键；读/写/执行/审批/下载/管理六类动作均有明确权限键映射与测试证据（`permission-matrix.md`）。

## 关键结论

- CMDB 44 个权限键：高危 host 动作（command-exec/file-read/file-write/webshell/recording/inspect/collect/trust-key）独立授权，CSV 导出与列表分离，脚本执行需 view + 匹配执行权限。
- Deploy 29 键：任务控制（start/cancel/pause/resume/retry/rollback/mark-result）独立键；日志下载需 `task:detail` + `task:export` 双权限。
- K8s 65 键：Service 权限不扩张到 nodes；RBAC approve/revoke/drift/reconcile 独立；路由/种子与方法一致。
- Observability 20 键、FileDist 4 键、Service 5 键、BizScope 12 键、Argocd 4 键、Module Governance 4 键、Ops Workbench 1 键均由路由/种子测试钉住。

## 显式 gap

- 未执行全角色逐页面/逐端点的浏览器/API 403 负向矩阵（模块级受限角色 403 单测/smoke 已有；完整矩阵归 SEC-009）。
- 22 条权限合同 warning 全部为 `list` 权限/旧基线审视提示（2 条 legacy Type F baseline、18 条 list-near-action、含 3 条前端提示）；未改变既有权限语义，其中系统域 3 条涉及 Base-first，留维护者/后续条目决策。
- 无独立只读评审子代理（review gap 已记录）。
- S5 SEC-003～SEC-010 尚未验收，本切片不替代。

## 结论

SEC-002 通过（权限矩阵建立 + strict 合同 0 finding + 12 包 22 项 Go 权限测试 + 前端 6 用例 PASS）；未发现新的产品 P0/P1 缺陷；warning 与 gap 已显式登记，等待后续 S5 条目与维护者验收推进。
