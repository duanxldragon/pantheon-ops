# 2026-12-27-ops-s5-sec-datascope-resource-auth 总结

## 范围

路线图 S5 SEC-003 DataScope 与资源级授权验收：盘点部门/仅本人/全部/降级数据范围在业务模块的消费，运行 13 个 business 包 + deploy 包范围/隔离/权限定向 Go 测试并归档日志。仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、角色、菜单、API、DB、i18n、Base、系统域、锁文件、已发布迁移或历史归档 evidence。

## 实跑结果

- 13 个 business 包（bizscope、service、cmdb、cmdb/host、cmdb/remote、cmdb/agent、cmdb/schedule、k8s、k8s/rbac、observability、filedist、cicd/argocd、modulegovernance）定向 pattern `Scope|Isolation|Tenant|Permission|Forbidden|Denied|OutOfScope|CrossTenant`：**13/13 包 PASS**（`go-test-datascope.log`）；k8s/rbac 该 pattern 无匹配测试（no tests to run）。
- deploy 包同 pattern：**PASS 166.0s**（`go-test-deploy-scope.log`），覆盖范围/租户/隔离/凭据锁内重检/恢复撤销失败关闭/任务命令/导出/看板定向测试。
- 静态清单核对：两轮定向共命中 **159 个测试函数**（13 包 109 + deploy 50），命令退出码 0。
- 验收矩阵按 11 个维度记录：列表/详情部门与子部门过滤、仅本人/全部/管理员范围、集成禁用/兼容降级、跨租户读写导出导入、资源级目标选择与归属、批量写/导入/导出/权限组合、锁内重检与范围撤销失败关闭、FileDist DataScope 门控、凭据/敏感数据范围绑定、canonical 错误/Forbidden vs NotFound。

## 显式 gap

- 未做真实后端+浏览器全角色逐页面/逐端点 403 与范围表现核对（归 SEC-009/UX-007）。
- 未连接真实 SSH/Linux 靶机、K8s、ArgoCD、外部数据源与双实例后端（S3 按维护者指示暂搁置）。
- 无独立只读评审子代理（review gap 已记录）。
- S5 SEC-004～SEC-010 尚未验收，本切片不替代。

## 结论

SEC-003 通过（定向范围/隔离/权限测试 PASS，未发现新 P0/P1 产品缺陷）；gap 已显式登记，等待后续 S5 条目与维护者验收推进。
