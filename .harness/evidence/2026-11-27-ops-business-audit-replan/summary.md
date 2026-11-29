# Ops 业务任务重排对账

- 对账基线 `origin/main` `875331ba`（含 #233 / #232 / #231 合入），Foundation `pantheon-base-v0.19.1`。
- 本包的交付物是"重排后的计划"本身：执行队列、依赖与验收。功能实现由各任务包承担。

## 队列与登记对账

执行队列引用 22 个任务包。登记前 `resolved=14`、`missing=8`，队列里三分之一的行指向不存在的目录，链接无法追溯。本次登记 8 个包后 `resolved=22`、`missing=0`：

| 任务包                              | 来源                       | 依赖                                                  |
| ----------------------------------- | -------------------------- | ----------------------------------------------------- |
| `ops-business-table-prefix`         | 人工问题 4（业务表命名）   | table-inventory                                       |
| `ops-service-catalog-navigation`    | 人工问题 1（服务目录导航） | service-instance-deploy-entry                         |
| `ops-bizscope-workbench`            | 人工问题 3（业务域与环境） | cmdb-asset-relation-views, service-catalog-navigation |
| `ops-observability-workbench`       | OPS-UX-04 / 12             | tenant-runtime-enforcement                            |
| `ops-velero-workflow`               | OPS-UX-05 / 06             | —                                                     |
| `ops-cmdb-workflow`                 | OPS-UX-07 / 08             | cmdb-asset-relation-views                             |
| `ops-k8s-common-resources`          | OPS-UX-09                  | ingress-snapshot-collection                           |
| `ops-local-delivery-reconciliation` | 报告 §5–7 / §10            | —                                                     |

## 四项人工发现的归属

1. 服务目录导航 → `ops-service-catalog-navigation`（登记）。
2. T13 交付 → `deploy-orchestration-contract` + `deploy-orchestration-workflow`（既有，本轮补 linkage）。
3. 业务域与环境 → `ops-bizscope-workbench`（登记）。
4. 业务表命名 → `ops-business-table-inventory`（已完成）+ `ops-business-table-prefix`（登记）。

四项都有包、有依赖、有验收，队列内引用全部可解析。

## 收口边界

- 登记的 8 个包全部是 `planned`，**没有一行实现代码**。本包只保证"计划完整、引用可追溯、依赖不悬空"。
- 队列里 OPS-UX-01–13 逐条的运行时结论仍需各包自己的证据，本包不代为结论。
