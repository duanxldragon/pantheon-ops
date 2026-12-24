# 2026-12-24-ops-governance-residual-closeout 执行队列

| 顺序 | 项                                                                                                       | 状态                                          |
| ---- | -------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 1    | 共享 capability/契约：`CMDBHostDiscoveryCapability`、`capability/target_selection.go`、cmdb 实现与别名   | done                                          |
| 2    | k8s/sync VMProbeAdapter 与 lineage 改走 capability；opsinit 注入；K8s 后台 fallback 上下文与唯一 hook 名 | done                                          |
| 3    | filedist 改 import `business/capability`；deploy 测试 stub 同步                                          | done                                          |
| 4    | CI `quality.yml` 接入 `check:business-boundaries` / `check:module-governance`                            | done                                          |
| 5    | Go build/vet/定向测试、Docker Linux CGO `-race`、本地 Redis observability 测试                           | done（最终 refactor 后 Docker race 复跑全绿） |
| 6    | 本地后端 + Docker 隔离 Linux 主机管理验收（schedule/batch/agent/destructive；Windows WinRM 搁置）        | done                                          |
| 7    | `verify:slice --scope cmdb` 与 `--scope k8s`（端口/smoke 稳定性修复后）                                  | done（cmdb 18 步、k8s 18 步 PASS）            |
| 8    | 评审 R-01~R-06 关闭、验收矩阵/STATUS/TASK_INDEX 与证据收口                                               | done                                          |
