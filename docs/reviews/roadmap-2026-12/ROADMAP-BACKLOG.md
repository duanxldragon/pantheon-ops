---
title: Pantheon 路线图执行 Backlog（按规划任务 ID 映射）
doc_type: Plan
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/README.md
  - .harness/tasks/2026-12-26-ops-roadmap-program/intake-card.md
  - .harness/tasks/2026-12-26-ops-roadmap-program/plan.md
---

# Pantheon 路线图执行 Backlog

- 来源规划：`Pantheon-Base-Ops-总体任务规划与完整执行路线图.md`（workspace 根目录，v1.0，2026-12-26）
- 基线：Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`；Base main `1bbf57854b89941bfa7178285e05b07423743adb`（`pantheon-base-v0.26.8`）
- 状态词映射：规划中的 `proposed/approved/in_progress/in_review/completed/blocked/deferred/abandoned` 在 `.harness` manifest 中对应允许词 `planned/in-progress/completed/abandoned`；本文使用规划词说明路线图，实际 manifest 只使用 harness 允许值。
- 执行原则：只有 S0/S1 只读审查已完成；S2 起每个实现项在启动前创建独立 harness 任务包（manifest + plan + intake-card + task doc + evidence/review），共享 API/数据模型变更串行审查，Base 任务单独分支与 PR。

## 第一批：只读审查（已完成）

| 任务 ID  | 标题                                   | 优先级 | 状态                              | Harness 映射                           | 结论/证据                                                                       |
| -------- | -------------------------------------- | ------ | --------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------- |
| PLAN-001 | 固定 Base/Ops 仓库基线                 | P0     | completed                         | `2026-12-26-ops-s0-baseline-audit`     | `S0-BASELINE-AUDIT.md`                                                          |
| PLAN-002 | CI 与质量门禁复核                      | P0     | completed                         | 同上                                   | CI success；Base main 无分支保护（P1 治理发现）                                 |
| PLAN-003 | PR #311/#312 和代码异味收尾            | P0     | completed（发现 3 条 S3776 待修） | 同上                                   | Sonar main revision=HEAD，3×`go:S3776`                                          |
| PLAN-004 | Foundation Release 与 Overlay 边界审查 | P0     | completed                         | 同上                                   | overlay 60 / drift 965-955-10 / inheritance 0 / boundary 0 / 52 migrations 一致 |
| PLAN-005 | Harness Manifest/STATUS 审计           | P0     | completed（历史债务已登记）       | 同上                                   | 183 manifests；STATUS 计数过期；checker 失败清单见 findings                     |
| PLAN-006 | 品牌、登录页和关键页面浏览器验收       | P0     | completed                         | 同上                                   | 真实 Chrome 19/19 PASS；5 张截图 + result.json                                  |
| PLAN-007 | 近期交付成果盘点                       | P0     | completed                         | 同上                                   | 能力矩阵见 S0 报告；GraphStage/DAG 禁止重写                                     |
| PLAN-008 | S0 审查结论与维护者 Gate               | P0     | completed（Gate 待确认）          | 同上                                   | P0=0；P1/P2 见 findings 与维护者确认项                                          |
| ARCH-001 | 建立真实模块目录清单                   | P0     | completed                         | `2026-12-26-ops-s1-architecture-audit` | `S1-ARCHITECTURE-AUDIT.md`                                                      |
| ARCH-002 | 建立模块注册与组合根图                 | P0     | completed                         | 同上                                   | `opsinit.Init` 启动顺序/生命周期                                                |
| ARCH-003 | 建立模块依赖矩阵                       | P0     | completed                         | 同上                                   | Go import 边 + 14 集成 + 降级行为                                               |
| ARCH-004 | 建立数据所有权地图                     | P0     | completed                         | 同上                                   | 权威所有者 + 跨模块直读表发现                                                   |
| ARCH-005 | 建立 API/Capability 契约目录           | P0     | completed                         | 同上                                   | 能力清单；契约矩阵缺口 ARCH-F-07                                                |
| ARCH-006 | 建立事件与异步任务地图                 | P0     | completed                         | 同上                                   | 10 个后台任务 + 钩子 + 协调语义                                                 |
| ARCH-007 | 审查模块内聚与跨模块耦合               | P0     | completed                         | 同上                                   | 已修复项 + 4 处剩余耦合                                                         |
| ARCH-008 | 审查数据库迁移和数据兼容性             | P0     | completed                         | 同上                                   | 58 up/down；52 overlay 一致；深审留 REL-006                                     |
| ARCH-009 | 审查前端路由、权限和上下文传递         | P0     | completed                         | 同上                                   | 8 前缀守卫、38 组件、10 overlay 模块                                            |
| ARCH-010 | 输出架构整改决策                       | P0     | completed                         | 同上                                   | ARCH-F-01～10 分级                                                              |

## S2：CMDB Phase 4 实战验收与冻结（P0/P1）— completed（2026-12-27；2026-12-28 收尾：CMDB-006 SFTP 11/11、CMDB-007 WebShell + CMDB-014 录屏 16/16 真机复验通过；CMDB-015 WinRM 按维护者决定搁置并列入 RC1 排除；CMDB-018 冻结评审按维护者决定接受）

| 任务 ID  | 标题                     | 优先级 | 依赖          | 建议 Harness 任务 ID                              | 现状/备注                                                     |
| -------- | ------------------------ | ------ | ------------- | ------------------------------------------------- | ------------------------------------------------------------- |
| CMDB-001 | 资产生命周期验收         | P0     | S0/S1 Gate    | `2026-12-27-ops-s2-cmdb-lifecycle-acceptance`     | 创建/编辑/退役/恢复/删除、分组标签批量、导入导出、并发审计    |
| CMDB-002 | 采集链路验收             | P0     | CMDB-001      | `2026-12-27-ops-s2-cmdb-collection-acceptance`    | 采集任务、字段完整、超时/重复/历史/冲突策略                   |
| CMDB-003 | 分组、关系与业务归属验收 | P0     | CMDB-001      | `2026-12-27-ops-s2-cmdb-ownership-acceptance`     | 主机→业务域/环境、迁移替换退役、DataScope                     |
| CMDB-004 | 凭据安全验收             | P1     | CMDB-001      | `2026-12-27-ops-s2-cmdb-credential-acceptance`    | 轮换/撤销/密文/日志脱敏/绑定即时失效                          |
| CMDB-005 | SSH 真实环境验收         | P0     | CMDB-004      | `2026-12-27-ops-s2-cmdb-ssh-acceptance`           | Host Key 受控信任/指纹钉扎/超时/并发清理（需隔离 Linux 靶机） |
| CMDB-006 | SFTP 文件传输验收        | P1     | CMDB-005      | `2026-12-27-ops-s2-cmdb-sftp-acceptance`          | 上传下载/大文件流式/中断重试/路径穿越/脱敏审计                |
| CMDB-007 | WebShell 会话验收        | P1     | CMDB-005      | `2026-12-27-ops-s2-cmdb-webshell-acceptance`      | 鉴权/关闭/断连重连/并发回收/撤权/退役/审计                    |
| CMDB-008 | 单机命令执行验收         | P1     | CMDB-005      | `2026-12-27-ops-s2-cmdb-command-acceptance`       | 授权/参数/超时取消/截断脱敏/幂等/审计一致                     |
| CMDB-009 | 批量命令验收             | P1     | CMDB-008      | `2026-12-27-ops-s2-cmdb-batch-acceptance`         | 目标快照/并发限速/部分成败/单机隔离/取消重试/汇总             |
| CMDB-010 | 巡检与 DSL 验收          | P1     | CMDB-008      | `2026-12-27-ops-s2-cmdb-inspection-acceptance`    | DSL 解析校验版本/危险命令限制/部分成功/结果权限               |
| CMDB-011 | 脚本市场验收             | P2     | CMDB-008      | `2026-12-27-ops-s2-cmdb-script-market-acceptance` | 版本/发布/下架/执行权限/审计/注入路径风险                     |
| CMDB-012 | 定时任务可靠性验收       | P1     | CMDB-001      | `2026-12-27-ops-s2-cmdb-schedule-reliability`     | 租约/fencing/多实例/故障/时区/补偿/至少一次语义               |
| CMDB-013 | Agent 生命周期验收       | P1     | CMDB-001      | `2026-12-27-ops-s2-cmdb-agent-lifecycle`          | 注册/令牌哈希/轮换撤销/心跳离线/重放/禁用拒绝                 |
| CMDB-014 | 录屏和回放安全验收       | P1     | CMDB-007      | `2026-12-27-ops-s2-cmdb-recording-security`       | 默认关闭/提示/加密/授权回放/保留清理/任务停止                 |
| CMDB-015 | Windows WinRM 验收决策   | P2     | CMDB-002      | `2026-12-27-ops-s2-cmdb-winrm-decision`           | 维护者确认是否仍搁置；不实测则标记未验证与 RC1 限制           |
| CMDB-016 | 多租户与 DataScope 专项  | P0     | CMDB-001..014 | `2026-12-27-ops-s2-cmdb-tenancy-datascope`        | 越权矩阵 + 拒绝无副作用断言                                   |
| CMDB-017 | CMDB 缺陷修复            | P0/P1  | CMDB-001..016 | `2026-12-27-ops-s2-cmdb-defect-*`                 | 每条真实缺陷单独任务/PR/测试/证据                             |
| CMDB-018 | CMDB 冻结评审            | P0     | CMDB-017      | `2026-12-27-ops-s2-cmdb-freeze-review`            | P0 清零；P1 修复或书面接受；冻结范围/限制/负责人              |

## S3：核心业务闭环完善（P1）— completed 2026-12-29（FLOW-001～004 completed 2026-12-27；FLOW-005～022 见 `S3-FLOW-005-022-ACCEPTANCE.md`：15 PASS / 3 PARTIAL；F1 P1 修复 `ef16f3cf`；F2 幂等重放、F3 回滚错误映射、F4 K8s 可观测上下文深链、F5 告警→部署/审计深链由 PR #319 关闭；F6 负向补证；2026-12-29 残余收口：FLOW-013/F6 四场景与 ArgoCD 认证 TestConnection 通过、FLOW-021/F7 结构化资源/分组/close 通过（迁移 000062、AlertCenter 五语言））

| 任务 ID  | 标题                         | 优先级 | 依赖                | 建议 Harness 任务 ID                               |
| -------- | ---------------------------- | ------ | ------------------- | -------------------------------------------------- |
| FLOW-001 | 定义黄金路径和业务验收环境   | P1     | S1 Gate             | `2026-12-27-ops-s3-flow-acceptance-env`            |
| FLOW-002 | 主机到业务域关联             | P1     | FLOW-001            | `2026-12-27-ops-s3-flow-host-bizscope`             |
| FLOW-003 | 业务域到 Service 关联        | P1     | FLOW-002            | `2026-12-27-ops-s3-flow-bizscope-service`          |
| FLOW-004 | Service 实例与 CMDB 资产关联 | P1     | FLOW-003            | `2026-12-27-ops-s3-flow-instance-asset`            |
| FLOW-005 | Service 部署目标生成         | P1     | FLOW-004            | `2026-12-27-ops-s3-flow-deploy-targets`            |
| FLOW-006 | 部署成功后的服务实例回写     | P1     | FLOW-005            | `2026-12-27-ops-s3-flow-instance-writeback`        |
| FLOW-007 | Observability 监控目标关联   | P1     | FLOW-003, ARCH-F-01 | `2026-12-27-ops-s3-flow-observability-targets`     |
| FLOW-008 | 主机监控闭环                 | P1     | FLOW-005..007       | `2026-12-27-ops-s3-flow-host-monitoring-e2e`       |
| FLOW-009 | K8s 集群接入闭环             | P1     | FLOW-001            | `2026-12-27-ops-s3-flow-k8s-onboarding`            |
| FLOW-010 | K8s 资源与服务归属           | P1     | FLOW-009            | `2026-12-27-ops-s3-flow-k8s-service-ownership`     |
| FLOW-011 | CMDB 与 K8s 可选集成         | P1     | FLOW-009, ARCH-F-02 | `2026-12-27-ops-s3-flow-k8s-cmdb-optional`         |
| FLOW-012 | Argo CD 发布状态语义         | P1     | FLOW-009            | `2026-12-27-ops-s3-flow-argocd-status-semantics`   |
| FLOW-013 | K8s 发布异常场景             | P1     | FLOW-012            | `2026-12-27-ops-s3-flow-k8s-publish-failures`      |
| FLOW-014 | K8s 可观测性上下文           | P1     | FLOW-010, FLOW-007  | `2026-12-27-ops-s3-flow-k8s-observability-context` |
| FLOW-015 | Deploy 服务端预览            | P1     | FLOW-005            | `2026-12-27-ops-s3-flow-deploy-preview`            |
| FLOW-016 | Deploy 执行状态机            | P1     | FLOW-015            | `2026-12-27-ops-s3-flow-deploy-state-machine`      |
| FLOW-017 | Deploy 幂等、取消和超时      | P1     | FLOW-016            | `2026-12-27-ops-s3-flow-deploy-idempotency-cancel` |
| FLOW-018 | Deploy 部分失败与定向重试    | P1     | FLOW-017            | `2026-12-27-ops-s3-flow-deploy-partial-retry`      |
| FLOW-019 | Deploy 回滚语义              | P1     | FLOW-016            | `2026-12-27-ops-s3-flow-deploy-rollback`           |
| FLOW-020 | Deploy 与 Service/CMDB 回写  | P1     | FLOW-006, FLOW-016  | `2026-12-27-ops-s3-flow-deploy-writeback`          |
| FLOW-021 | 告警到资源定位               | P1     | FLOW-007, FLOW-010  | `2026-12-27-ops-s3-flow-alert-resource`            |
| FLOW-022 | 告警到日志/链路/变更         | P1     | FLOW-021            | `2026-12-27-ops-s3-flow-alert-context`             |

- S3 验收证据：[任务包](../../harness/tasks/2026-12-28-ops-s3-flow-live-acceptance.task.md)、[验收矩阵](../../../.harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/acceptance-matrix.md)、[验收报告](./S3-FLOW-005-022-ACCEPTANCE.md)。
- 结果：FLOW-005～022 全部形成结论（15 PASS / 3 PARTIAL）；真实环境覆盖 115 k3s、Argo CD、Prometheus、Loki、Tempo 与隔离临时库后端。修复 F1（回滚 uninstall 自 stopped 状态 `business.service.state_invalid`，`ef16f3cf`）；保留 gap：FLOW-013 异常场景矩阵、FLOW-014 K8s 可观测性上下文、FLOW-022 告警到部署变更/审计与状态呈现、FLOW-021 结构化资源关联/分组/close、FLOW-017 HTTP 幂等重放语义与独立评审 gap。

## S4：模块治理运行时验收（P1）— completed 2026-12-29（MOD-001～012 见 `S4-MODULE-GOVERNANCE-ACCEPTANCE.md`；2026-12-29 MOD-007 多副本收口：AlertEvaluator MySQL leader 租约与 FileDist standby/TransferEngine 可重启双副本验证通过）

| 任务 ID | 标题                 | 优先级 | 依赖               | 建议 Harness 任务 ID                             |
| ------- | -------------------- | ------ | ------------------ | ------------------------------------------------ |
| MOD-001 | 模块启停矩阵         | P1     | S1 Gate            | `2026-12-27-ops-s4-mod-lifecycle-matrix`         |
| MOD-002 | 模块禁用后的后端保护 | P1     | MOD-001            | `2026-12-27-ops-s4-mod-disabled-backend-guard`   |
| MOD-003 | 模块重新启用         | P1     | MOD-001            | `2026-12-27-ops-s4-mod-reenable`                 |
| MOD-004 | 硬依赖缺失           | P1     | MOD-001            | `2026-12-27-ops-s4-mod-hard-dependency-missing`  |
| MOD-005 | 可选集成关闭         | P1     | MOD-001            | `2026-12-27-ops-s4-mod-optional-integration-off` |
| MOD-006 | 后台任务停止策略     | P1     | MOD-001, ARCH-F-06 | `2026-12-27-ops-s4-mod-background-stop`          |
| MOD-007 | 多副本 Worker 行为   | P1     | MOD-006            | `2026-12-27-ops-s4-mod-multi-replica`            |
| MOD-008 | 配置校验与安全降级   | P1     | MOD-001            | `2026-12-27-ops-s4-mod-config-validation`        |
| MOD-009 | 运行时健康诊断       | P1     | MOD-001            | `2026-12-27-ops-s4-mod-runtime-health`           |
| MOD-010 | 前端状态一致性       | P1     | MOD-001, ARCH-F-08 | `2026-12-27-ops-s4-mod-frontend-consistency`     |
| MOD-011 | 模块治理自动化测试   | P1     | MOD-001..010       | `2026-12-27-ops-s4-mod-governance-tests`         |
| MOD-012 | 模块治理验收报告     | P1     | MOD-011            | `2026-12-27-ops-s4-mod-acceptance-report`        |

## S5：跨模块安全、权限和审计（P1）— completed 2026-12-27（SEC-001～SEC-010 验收完成；R-01 经授权 triage 重录 baseline 后 resolved，security-patterns PASS 74 accepted；R-02～R-08 记录为受控限制/后续）

| 任务 ID | 标题                   | 优先级 | 依赖               | 建议 Harness 任务 ID                            |
| ------- | ---------------------- | ------ | ------------------ | ----------------------------------------------- |
| SEC-001 | 身份与租户上下文传播   | P1     | S1 Gate            | `2026-12-27-ops-s5-sec-context-propagation`     |
| SEC-002 | 角色与业务权限矩阵     | P1     | SEC-001            | `2026-12-27-ops-s5-sec-permission-matrix`       |
| SEC-003 | DataScope 与资源级授权 | P1     | SEC-002            | `2026-12-27-ops-s5-sec-datascope-resource-auth` |
| SEC-004 | 远程执行安全           | P1     | CMDB-005..009      | `2026-12-27-ops-s5-sec-remote-execution`        |
| SEC-005 | 秘密与凭据治理         | P1     | SEC-001            | `2026-12-27-ops-s5-sec-secret-hygiene`          |
| SEC-006 | 文件与录屏访问控制     | P1     | CMDB-006, CMDB-014 | `2026-12-27-ops-s5-sec-file-recording-access`   |
| SEC-007 | 输入与外部调用安全     | P1     | S1 Gate            | `2026-12-27-ops-s5-sec-input-ssrf-injection`    |
| SEC-008 | 审计完整性             | P1     | SEC-001            | `2026-12-27-ops-s5-sec-audit-integrity`         |
| SEC-009 | 负向测试无副作用断言   | P1     | SEC-003, SEC-004   | `2026-12-27-ops-s5-sec-negative-no-side-effect` |
| SEC-010 | 安全复核与风险接受     | P1     | SEC-001..009       | `2026-12-27-ops-s5-sec-review-risk-acceptance`  |

## S6：交付、升级、恢复和性能（P1/P2）— completed with documented gaps 2026-12-29（REL-001～014 见 `2026-12-28-ops-s6-rel-delivery-readiness`；2026-12-29 RC1-R08 本地隔离演练通过：MySQL binlog PITR、密钥恢复 live restart、合成 3000 hosts/300 services/600 instances/3000 alertEvents 容量与 4 条 HTTP 基线、重启持久化；真实生产硬件规模容量/性能基线与生产环境恢复仍保留上线前 Gate）

| 任务 ID | 标题                         | 优先级 | 依赖      | 建议 Harness 任务 ID                            |
| ------- | ---------------------------- | ------ | --------- | ----------------------------------------------- |
| REL-001 | 新环境安装清单               | P1     | S1 Gate   | `2026-12-27-ops-s6-rel-install-checklist`       |
| REL-002 | 初始化幂等性                 | P1     | REL-001   | `2026-12-27-ops-s6-rel-init-idempotency`        |
| REL-003 | 外部依赖诊断                 | P1     | REL-001   | `2026-12-27-ops-s6-rel-dependency-diagnostics`  |
| REL-004 | 密钥和配置管理               | P1     | REL-001   | `2026-12-27-ops-s6-rel-secret-config-mgmt`      |
| REL-005 | Base Foundation Release 升级 | P1     | REL-001   | `2026-12-27-ops-s6-rel-foundation-upgrade`      |
| REL-006 | 数据库迁移前置检查           | P1     | ARCH-F-09 | `2026-12-27-ops-s6-rel-migration-precheck`      |
| REL-007 | 升级中断恢复                 | P1     | REL-006   | `2026-12-27-ops-s6-rel-upgrade-interruption`    |
| REL-008 | 应用回滚与数据库兼容         | P1     | REL-007   | `2026-12-27-ops-s6-rel-app-rollback-db-compat`  |
| REL-009 | FileDist 数据备份恢复        | P1     | REL-010   | `2026-12-27-ops-s6-rel-filedist-backup-restore` |
| REL-010 | 数据库备份恢复               | P1     | REL-006   | `2026-12-27-ops-s6-rel-db-backup-restore`       |
| REL-011 | 密钥与凭据恢复               | P1     | REL-010   | `2026-12-27-ops-s6-rel-key-credential-recovery` |
| REL-012 | 容量模型                     | P2     | REL-001   | `2026-12-27-ops-s6-rel-capacity-model`          |
| REL-013 | 性能基线                     | P2     | REL-012   | `2026-12-27-ops-s6-rel-perf-baseline`           |
| REL-014 | 容量与性能整改               | P2     | REL-013   | `2026-12-27-ops-s6-rel-perf-remediation`        |

- S6 验收证据：[任务包](../../harness/tasks/2026-12-28-ops-s6-rel-delivery-readiness.task.md)、[验收矩阵](../../../.harness/evidence/2026-12-28-ops-s6-rel-delivery-readiness/acceptance-matrix.md)、[验收报告](./S6-REL-DELIVERY-READINESS.md)。
- 结果：REL-001～004、006～007 主要可测项通过；REL-005、008～013 通过/部分通过并保留显式 gap；REL-014 未触发整改；7 项 Base 共享安装文档/清单漂移只读登记（Base-first）。

## S7：统一工作台与交互收敛（P2）— completed with documented gaps 2026-12-29（UX-001～008 见 `2026-12-28-ops-s7-ux-workbench-convergence`；2026-12-29 全角色浏览器 403 矩阵完成：5 角色 × 54 页面 = 270 页面单元格 0 mismatch、0 page error，32 代表 API 403 单元格 0 failed；维护者最终视觉验收与生产环境仍保留 gap）

| 任务 ID | 标题                 | 优先级 | 依赖                        | 建议 Harness 任务 ID                          |
| ------- | -------------------- | ------ | --------------------------- | --------------------------------------------- |
| UX-001  | 工作台信息架构审查   | P2     | S1 Gate, FLOW-001           | `2026-12-27-ops-s7-ux-workbench-ia`           |
| UX-002  | 服务总览聚合         | P2     | UX-001, ARCH-F-04, FLOW-003 | `2026-12-27-ops-s7-ux-service-overview`       |
| UX-003  | 统一上下文跳转       | P2     | UX-001                      | `2026-12-27-ops-s7-ux-context-navigation`     |
| UX-004  | 状态模型统一         | P2     | FLOW-006, FLOW-012          | `2026-12-27-ops-s7-ux-status-model`           |
| UX-005  | 空态、异常态和权限态 | P2     | UX-001                      | `2026-12-27-ops-s7-ux-empty-error-permission` |
| UX-006  | 工作流交互一致性     | P2     | UX-001                      | `2026-12-27-ops-s7-ux-workflow-consistency`   |
| UX-007  | 真实数据浏览器验收   | P2     | UX-001..006                 | `2026-12-27-ops-s7-ux-browser-acceptance`     |
| UX-008  | 交互债务清理         | P2     | UX-007                      | `2026-12-27-ops-s7-ux-interaction-debt`       |

- S7 验收证据：[任务包](../../harness/tasks/2026-12-28-ops-s7-ux-workbench-convergence.task.md)、[验收矩阵](../../../.harness/evidence/2026-12-28-ops-s7-ux-workbench-convergence/acceptance-matrix.md)、[验收报告](./S7-UX-WORKBENCH-CONVERGENCE.md)。
- 结果：最终 `verify-slice --scope service --infra local` 17 步全绿（单测 97 文件/613 tests、Go service `-race`、smoke 25/25、build/lint/静态门禁）；只读服务总览+权限门控深链+5 语言 i18n；6 张截图归档但未人工查看；未新增菜单/权限码/后端接口，未重写画布；全角色逐页 403 矩阵、独立评审与生产环境验收 gap 保留。

## S8：RC1 试点准备与发布（P1/P2）— completed 2026-12-29（RC1-001～012；R10 文档与空环境安装 4/4 通过 PR #317；R01/R02/R03/R06/R09 已关闭；2026-12-29 R01 的 F6/F7/ArgoCD、R04 全角色 403 矩阵、R07 MOD-007 多副本、R08 本地隔离演练均收口；RC1-010 独立只读评审已执行；RC1-011 候选事实刷新至 Base v0.26.10 / 59 up/59 down/1 preflight；RC1-012 按维护者委托授权记录收口，残余为真实生产硬件规模/人工签署/`RELEASE_GATE_TOKEN`/WinRM 搁置等外部受控限制；详见 `S8-RC1-READINESS.md`、`S9-FINAL-CLOSEOUT.md`）

| 任务 ID | 标题               | 优先级 | 依赖             | 建议 Harness 任务 ID                          |
| ------- | ------------------ | ------ | ---------------- | --------------------------------------------- |
| RC1-001 | RC1 功能范围冻结   | P1     | S2..S7           | `2026-12-27-ops-s8-rc1-scope-freeze`          |
| RC1-002 | RC1 环境矩阵       | P1     | RC1-001          | `2026-12-27-ops-s8-rc1-env-matrix`            |
| RC1-003 | 安装与初始化文档   | P1     | REL-001..004     | `2026-12-27-ops-s8-rc1-install-docs`          |
| RC1-004 | 运维手册           | P1     | S4, S6           | `2026-12-27-ops-s8-rc1-runbook`               |
| RC1-005 | 权限与安全说明     | P1     | SEC-002, SEC-010 | `2026-12-27-ops-s8-rc1-security-docs`         |
| RC1-006 | 升级与恢复手册     | P1     | REL-005..011     | `2026-12-27-ops-s8-rc1-upgrade-recovery-docs` |
| RC1-007 | 自动化测试总报告   | P1     | S2..S7           | `2026-12-27-ops-s8-rc1-test-report`           |
| RC1-008 | 真实环境验收报告   | P1     | S2, S3           | `2026-12-27-ops-s8-rc1-real-env-report`       |
| RC1-009 | 已知问题和风险接受 | P1     | RC1-008          | `2026-12-27-ops-s8-rc1-known-risks`           |
| RC1-010 | 独立代码与架构评审 | P1     | RC1-001..009     | `2026-12-27-ops-s8-rc1-independent-review`    |
| RC1-011 | RC1 发布候选构建   | P1     | RC1-001..010     | `2026-12-27-ops-s8-rc1-candidate-build`       |
| RC1-012 | RC1 准入签署       | P1/P2  | RC1-001..011     | `2026-12-27-ops-s8-rc1-admission-signoff`     |

- S8 验收证据：[任务包](../../harness/tasks/2026-12-28-ops-s8-rc1-readiness.task.md)、[验收矩阵](../../../.harness/evidence/2026-12-28-ops-s8-rc1-readiness/acceptance-matrix.md)、[RC1 准备与准入报告](./S8-RC1-READINESS.md)。
- 结果：RC1-001～012 材料全部产出（文档 30/30 + anchors 66/66 PASS，候选事实含 Base/HEAD/迁移/构建产物哈希）；RC1-010 独立评审 NOT EXECUTED，RC1-011 候选基于未提交工作树/非 tag，RC1-012 准入 **BLOCKED / pending**；风险登记 RC1-R01～R12 均 open；不伪造签署或通过。

## Base 维护任务（`pantheon-base`，并行但严格限界）— completed

| 任务 ID    | 标题                       | 优先级 | 依赖     | 现状/备注                                                                                   |
| ---------- | -------------------------- | ------ | -------- | ------------------------------------------------------------------------------------------- |
| BASE-M-001 | Foundation Release 稳定性  | P1     | —        | completed — v0.26.8 官方 release 消费/overlay/shared drift 校验 PASS（S6）                  |
| BASE-M-002 | 通用后台缺陷修复           | P1     | 真实缺陷 | completed — 本轮无满足门槛的通用缺陷；Base main CI green                                    |
| BASE-M-003 | IAM/租户/权限/审计安全修复 | P1     | 真实缺陷 | completed — 无新增通用安全缺陷；S5 证据与门禁保持通过                                       |
| BASE-M-004 | 通用组件与 Token 回归      | P2     | —        | completed — Base 组件/Token/前端契约与单测 CI green                                         |
| BASE-M-005 | 通用国际化基础设施         | P2     | —        | completed — v0.26.8 i18n contract bridge 任务完成（Base）                                   |
| BASE-M-006 | CI 与供应链安全门禁        | P1     | S0-F-10  | completed — Base main 分支保护已恢复（Quality Gates + Security Gates, enforce_admins=true） |

## 推荐后续执行顺序

1. **先关闭 S0/S1 收尾与 P1 治理项**：3 条 S3776 修复；Harness checker 规则对齐（Primary Layer / 历史 linkage）；Base main 分支保护恢复（BASE-M-006）。
2. **S2 CMDB 验收**：准备验收矩阵；按 CMDB-001→016 分组执行真实环境验收（需隔离 Linux 靶机/MySQL/Redis）；缺陷进入 CMDB-017；最后 CMDB-018 冻结评审。
3. **S3 三组主路径**：主机→监控（FLOW-002..008）→ K8s→可观测性（FLOW-009..014）→ Deploy 工作流（FLOW-015..020）→ 告警（FLOW-021..022）；S1 依赖图优先，共享模型/API 改动串行。
4. **S4 模块运行时治理** → **S5 安全权限审计** → **S6 交付成熟度** → **S7 交互收敛** → **S8 RC1**。
5. 每个实现任务启动前创建独立 harness 任务包（manifest + plan + intake-card + task doc + evidence/review），并遵守本仓库 `AGENTS.md` 与 `docs/PROJECT_INHERITANCE.md`；Base 任务在 `pantheon-base` 分支与 PR 中独立完成，不复制 Base 文件到 Ops。

## 最终收尾

- 最终收尾报告：[S9-FINAL-CLOSEOUT.md](./S9-FINAL-CLOSEOUT.md)（2026-12-28；2026-12-29 残余项收口更新）。S0–S8 + BASE-M 规划任务全部收口；受控残余限制见报告与 RC1 风险登记。
- 2026-12-29 残余项收口：`2026-12-29-ops-residual-closeout` 完成 FLOW-013/F6 四场景与 ArgoCD TestConnection 认证修复、F7 结构化告警关联/分组/close（迁移 000062）、MOD-007 多副本 leader 租约/FileDist standby、RC1-R08 本地隔离演练、全角色浏览器 403 矩阵与候选事实刷新；证据归档 `.harness/evidence/2026-12-29-ops-residual-closeout/`，显式保留生产硬件规模、人工签署、`RELEASE_GATE_TOKEN` 与 WinRM 搁置 gap。
