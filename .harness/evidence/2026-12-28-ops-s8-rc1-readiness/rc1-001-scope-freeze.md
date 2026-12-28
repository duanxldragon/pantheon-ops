# RC1-001 RC1 功能范围冻结（候选草案）

- 冻结日期：2026-12-28
- CMDB-018 冻结评审维护者接受记录：2026-12-28 维护者在 S3 补齐请求中确认接受 CMDB 冻结范围与限制
- 状态：**已按维护者委托授权最终确认（见文末最终确认）；非人工签名**
- 2026-12-28 维护者范围决定：**WinRM 真机继续搁置并列入 RC1 范围排除**（CMDB-015，不宣称已验证）；**CMDB-018 冻结评审接受**；**S3 FLOW-005～022 全部补齐验收**（15 PASS / 3 PARTIAL，FLOW-013/014/022 产品/场景缺口见 [S3-FLOW-005-022-ACCEPTANCE.md](../../../docs/reviews/roadmap-2026-12/S3-FLOW-005-022-ACCEPTANCE.md) 与 RC1 风险登记 F4/F5/F6/F7）
- 基线：Ops `main` HEAD `07d54fdb21672386c6244dd24d250cd514eddc7f`（本轮含未提交变更）；Base `pantheon-base-v0.26.8`（`1bbf57854b89941bfa7178285e05b07423743adb`）

## 纳入模块

| 模块                                                           | 角色                                                       | 现有证据                                                                                  | 状态                                        |
| -------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------- |
| Base 平台（auth / IAM / org / config / i18n / audit / tenant） | 认证、会话、权限、租户、配置、审计底座                     | S0 基线、S5 SEC-001/002/003/008、2026-12-03 live acceptance 397/397 smoke、S6/S7 本轮验证 | 纳入                                        |
| Ops Workbench（`business.opsinit`）                            | 只读工作台与服务总览聚合、失败部署与上下文入口             | S7 `2026-12-28-ops-s7-ux-workbench-convergence`（本轮实跑）                               | 纳入（本轮新增服务总览）                    |
| BizScope（`business.bizscope`）                                | 业务域、环境、主机归属                                     | S2/S3 FLOW-002/003、S5 SEC-003                                                            | 纳入                                        |
| CMDB（`business.cmdb`）                                        | 主机/分组/标签/脚本/计划任务/Agent/WebShell/录屏/文件      | S2、S3 FLOW-004、S5 SEC-004/006、live acceptance                                          | 纳入（WinRM 真实链路除外）                  |
| Service（`business.service`）                                  | 应用、服务、实例目录与健康/版本摘要                        | S3 FLOW-003/004、S7 服务目录与总览 smoke                                                  | 纳入                                        |
| Deploy（`business.deploy`）                                    | 模板/包/任务/凭据、DAG 执行与回滚                          | S3 FLOW-004、S5 SEC-004/005、live acceptance Deploy SSH、S7 deploy 深链                   | 纳入（S3 FLOW-005～022 已完成验收，残余受控限制见下）       |
| K8s（`business.k8s`）                                          | 集群/工作负载/服务/Ingress/存储/发布/RBAC/同步/备份/Events | live acceptance k3s/Velero/ArgoCD、S4 模块治理、S5 SEC                                    | 纳入（多集群/对象存储等外部依赖按矩阵限制） |
| Observability（`business.observability`）                      | 监控数据源/目标、告警规则与事件、日志、链路                | S3 FLOW-004、live acceptance Prometheus/VictoriaMetrics/Loki/Tempo/webhook、S5/S7         | 纳入                                        |
| FileDist（`business.filedist`）                                | 文件、分发任务、目标执行                                   | S5 SEC-006、S6 REL-009 本地演练、live acceptance SFTP                                     | 纳入（对象存储远程后端见风险）              |
| CICD / ArgoCD（`business.cicd`）                               | ArgoCD server/应用/GitOps 同步与回滚                       | live acceptance ArgoCD 真实 server                                                        | 纳入（外部 ArgoCD 环境限制见风险）          |
| Module Governance（`business.modulegovernance`）               | 模块启停、集成开关、运行时诊断                             | S4 28/28 + 51/51 checks、verify-slice 17/17                                               | 纳入（多副本 MOD-007 gap）                  |
| 运维/部署文档与门禁                                            | 安装、运维、安全、升级恢复、测试报告、发布候选             | S6、S8 文档核对与本报告                                                                   | 纳入但 集中手册缺口见风险                   |

## 支持场景（纳入 RC1 试点）

1. 安装/初始化兼容模式 `compat` 与多租户 `multi` 配置；基础健康/就绪检查。
2. 登录、会话、MFA 配置、角色/权限与数据范围（按已授权角色）。
3. 业务域→CMDB 主机→Service 应用/服务/实例主数据链路。
4. 服务总览与统一上下文跳转（CMDB/Deploy/K8s/指标/日志/链路/告警）。
5. 模块启停与集成开关运行时治理（单实例重建语义）。
6. Deploy SSH/手动/模拟执行；FileDist 本地/SFTP 分发；K8s 工作负载/Events/发布/Velero 备份恢复；Observability 数据源查询/告警/日志/链路；ArgoCD 同步/回滚。
7. 版本化数据库迁移、升级中断 dirty 保护、备份恢复基础流程。

## 排除场景（RC1 不承诺或需维护者决策）

- S3 FLOW-005～022 已按维护者决定补齐验收（13→15 PASS / 3 PARTIAL，2026-12-28）；F2/F3/F4/F5 由 PR #319 关闭，F6 负向补证，F7 与部分 FLOW-013 场景作为受控限制登记。
- Windows WinRM 真机（CMDB-015 维护者搁置待确认）。
- 生产规模性能/容量承诺、生产库 DDL/备份/恢复/binlog 重放、真实密钥 KMS 恢复（S6 gap）。
- 跨多实例/多副本一致性语义（S4 MOD-007 gap、S5 R-06）。
- 未纳入的多集群/多租户大规模并发、外部监控/日志/链路系统全矩阵、对象存储/S3/SFTP 所有后端、SMTP/Webhook 全通道。
- 旧二进制对已迁移数据库的运行时回滚（依赖备份/前向修复）。

## 外部依赖

| 依赖            | 最低/支持口径                                           | 说明                                                       |
| --------------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| MySQL           | 8.0+                                                    | S6 本地 8.0.36 scratch 验证；生产由部署方提供              |
| Redis           | 7.0+                                                    | 会话/限流/Casbin watcher                                   |
| Go / Node       | 构建期 Go 1.26.x、Node 24                               | Base 共享清单 Go 版本漂移见 S6 F1                          |
| Kubernetes      | 1.2x 集群（live acceptance 为 v1.37.2+k3s1）            | 外部集群由客户提供；非生产全版本矩阵                       |
| 可观测后端      | Prometheus / VictoriaMetrics / Loki / Tempo（兼容 API） | 外部系统，真实连通证据见 RC1-008                           |
| 其他外部系统    | SSH/SFTP、ArgoCD、Velero、Webhook/SMTP、可选 S3         | 各能力按权限与配置启用；未连通项按风险限制                 |
| Base Foundation | `pantheon-base-v0.26.8`                                 | 锁定 `foundation-release.lock.json`；新 release 升级未实跑 |

## 冻结结论

- 交付范围与最终确认见文末“2026-12-28 最终确认（维护者委托授权）”；S3 已完成、独立评审已执行，受控限制已登记，RC1-012 按委托授权记录收口。

## 2026-12-28 最终确认（维护者委托授权）

- 维护者授权代理完成全部收尾后，本范围冻结确认：纳入 S0–S8 单实例 RC1 试点范围；排除 WinRM 真机（CMDB-015）、多副本 MOD-007、生产规模性能/恢复上线前 Gate；S3 采用 15 PASS / 3 PARTIAL 结论与 F7/部分 FLOW-013 受控限制；CMDB-018 冻结评审接受。
