---
title: S3 FLOW-005～022 核心业务闭环真实环境验收报告
doc_type: Acceptance
layer: business/*
status: Active
updated_at: 2026-12-29
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md
  - docs/reviews/roadmap-2026-12/S3-FLOW-001-ENVIRONMENT.md
  - .harness/tasks/2026-12-28-ops-s3-flow-live-acceptance/intake-card.md
---

# S3 FLOW-005～022 核心业务闭环真实环境验收报告

- 任务包：`2026-12-28-ops-s3-flow-live-acceptance`（`docs/harness/tasks/2026-12-28-ops-s3-flow-live-acceptance.task.md`）
- 证据目录：`.harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/`
- 验收矩阵：[acceptance-matrix.md](../../../.harness/evidence/2026-12-28-ops-s3-flow-live-acceptance/acceptance-matrix.md)
- 环境：隔离临时库后端（本地 MySQL/Redis）+ 115 k3s `v1.37.2+k3s1` / Argo CD `v3.1.7` / Prometheus / Loki / Tempo（`.env.local` 凭据不落盘）
- 边界：产品代码仅最小修复 `backend/modules/business/service/state.go`（+回归测试 `ef16f3cf`）；未修改 Base/system/迁移/权限/菜单/i18n；115 临时资源与本地临时库全部清理。

## 结论摘要

| FLOW     | 主题                        | 结论    | 关键证据 / gap                                                                                                                                   |
| -------- | --------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| FLOW-005 | Service 部署目标生成        | PASS    | 预览服务端快照 + 目标漂移 409 `business.deploy.preview.conflict`（`deploy-run2-after-fix.json`）                                                 |
| FLOW-006 | 部署成功后实例回写          | PASS    | 任务 success 与实例 `observed=stopped/health=unknown/currentVersion=1.0.0` 分离；主机组件写回（`deploy.writeback.*`）                            |
| FLOW-007 | Observability 监控目标关联  | PASS    | 真实 Prometheus 数据源/查询/标签 + target probe up + 失败 probe unhealthy/down（`observability-live-result.json`、`hostflow-k8sneg-final.json`） |
| FLOW-008 | 主机监控闭环                | PASS    | CMDB→BizScope→Service→Deploy→Observability 全链路 + 探活失败 + 主机替换（组合失败场景 gap 见矩阵备注）                                           |
| FLOW-009 | K8s 集群接入闭环            | PASS    | k3s 真实注册/同步/namespace/workload/configmap/service + UI smoke + 非法/不可达 kubeconfig 错误可定位                                            |
| FLOW-010 | K8s 资源与服务归属          | PASS    | 真实 Deployment 就绪后 `targetType=k8s` 实例创建成功；未绑定 namespace 拒绝 `business.service.target_not_found`                                  |
| FLOW-011 | CMDB 与 K8s 可选集成        | PASS    | 集成门禁/VM 适配器/服务集成门禁单测 + S4 真实后端模块启停矩阵；未再次 live 关闭 CMDB                                                             |
| FLOW-012 | Argo CD 发布状态语义        | PASS    | 会话/注册/连接/应用 create/sync/status/diff/resource-tree；syncStatus 与 healthStatus 分列（`argocd-live-result.json`）                          |
| FLOW-013 | K8s 发布异常场景            | PARTIAL | 非法 sourcePath、非法/不可达 kubeconfig 已验证；OutOfSync/Pod 未就绪/缺 namespace/凭据过期/漂移未全量实测（F6）                                  |
| FLOW-014 | K8s 可观测性上下文          | PARTIAL | 仅 Cluster 级监控入口，缺 workload/pod 上下文深链（F4）                                                                                          |
| FLOW-015 | Deploy 服务端预览           | PASS    | 预览快照/风险/plan/intentVersion + 漂移冲突 + 页面受限角色 smoke                                                                                 |
| FLOW-016 | Deploy 执行状态机           | PASS    | running/success/failed+逐主机/canceled 实测；沿用现有状态模型                                                                                    |
| FLOW-017 | Deploy 幂等、取消和超时     | PASS    | 重复 key 409 防双写、不同 key 冲突、取消 canceled、服务层 replay/超时/取消传播单测（HTTP 重放语义 F2）                                           |
| FLOW-018 | Deploy 部分失败与定向重试   | PASS    | 双主机混合结果保留逐主机；retry 仅重置失败主机；重报成功 successCount=2                                                                          |
| FLOW-019 | Deploy 回滚语义             | PASS    | 修复 F1 后派生 uninstall 任务执行成功、实例 retired；不支持回滚拒绝（错误映射 F3）                                                               |
| FLOW-020 | Deploy 与 Service/CMDB 回写 | PASS    | 实例版本/状态与主机组件回写、主机权威字段保留、审计由 S5 SEC-008 覆盖                                                                            |
| FLOW-021 | 告警到资源定位              | PASS    | 规则→firing 事件→去重→ack→silence→resolve；labels 定位资源（结构化关联/分组/close gap F7）                                                       |
| FLOW-022 | 告警到日志/链路/变更        | PARTIAL | Loki/Tempo 真实查询 + AlertCenter logs/traces/k8s/argocd/monitoring 深链；缺部署变更/审计关联与独立状态呈现（F5）                                |

## 缺陷与修复

- **F1（P1，fixed `ef16f3cf`）**：首轮 live 验收回滚派生 uninstall 任务启动返回 `business.service.state_invalid`。根因：install 成功后实例 observed=stopped，而 `validateStopTransition` 仅接受 running/failed/stopping 源状态。修复：允许 stopped 源状态（stopped→stopping/stopped）；新增 `TestServiceInstanceUninstallAllowedFromStoppedState`；重建后端复跑 rollback：`previewOk/startOk/reportOk=true`，任务 success，实例 `desiredState/observedState=retired`。
- **P2/P3 跟进**：F2 HTTP 幂等重放语义、F3 回滚不支持错误映射、F4/F5/F6 FLOW-013/014/022 产品与场景缺口、F7 告警结构化资源关联、F8 独立评审 gap。

## 执行与清理

- 真实后端 smoke：deploy-api 5/5、deploy-pages 19/19、deploy-acceptance 2/2；observability/k8s/argocd live checks 与 UI smoke 通过。
- 扩展 live checks：Deploy（预览/漂移/幂等/取消/部分失败/重试/回滚/回写）、告警生命周期、主机监控、K8s 归属与负向全部断言通过（除 F2 记录的中间件 409 语义）。
- 定向 Go 回归：service 状态机、K8s install/sync 集成门禁、service K8s target、deploy 幂等/重试/超时/取消传播全部 PASS。
- 清理：每次 live run DROP 临时 `pantheon_flow_*` 库并删除测试前缀实体；115 `kubectl get ns` 无 `flow-extra-*` 残留；凭据未落盘。

## 结论

S3 FLOW-005～022 验收补齐完成：**15 PASS / 3 PARTIAL（显式 gap 与后续计划）**；发现并修复 1 个 P1 缺陷；RC1 风险 RC1-R01 的 S3 搁置项已给出逐项结论与剩余 gap 清单。

## 2026-12-28 最终收尾更新

- F2（HTTP 幂等重放）：PR #319 实现成功响应缓存重放（同 key 重复请求返回原响应且不重复执行 handler，失败释放锁）；F3（回滚不支持错误映射）映射为 409 `business.deploy.task.rollbackNotSupported`。
- F4/F5：PR #319 为 K8s ContextBar / Workload / Pod 日志增加带 namespace/workload/pod 上下文的指标/日志/链路权限门控深链；AlertCenter 增加部署任务与操作审计深链并支持 OperationLogList keyword 深链（5 语言 i18n、单测/type-check/lint/i18n audit 通过）。
- F6（FLOW-013）：真机负向补证（非法/不可达/过期 kubeconfig、ArgoCD 不可达、无效 token 认证调用拒绝）；发现 ArgoCD `/api/version` 公共端点导致连接测试不验证 token（认证调用仍 fail-closed），登记为受控 follow-up；OutOfSync/Pod 未就绪/缺 namespace/资源漂移在 115 现有样例仓储无法无损构造，作为受控限制接受。
- F7（FLOW-021）：labels 定位资源 + ack/silence/resolve/去重闭环保留；结构化资源外键、显式分组、独立 close 接口作为受控限制登记，不阻断单实例 RC1 试点。
- 最终收口见 [S9-FINAL-CLOSEOUT.md](./S9-FINAL-CLOSEOUT.md)。

## 2026-12-29 残余项收口更新（F6/F7/ArgoCD）

- **FLOW-013/F6 四场景构造通过**（`flow-f6-full-result.json`，隔离临时库后端 + 真实集群）：OutOfSync→同步后 Synced；Pod 未就绪（replicas=1/ready=0，workload progressing、Argo health Progressing）；资源漂移（patch live 后 refresh 为 OutOfSync，diff 2 项且包含 live/target 差异）；缺失 namespace（sync 操作 Failed，错误信息 `namespaces "<name>" not found` 可定位、状态 OutOfSync/Missing）。临时 Gitea 仓库已删除。
- **ArgoCD TestConnection 修复**：`/api/version` 与 `/api/v1/session/userinfo` 对无效 token 均匿名返回 200，最终改用认证端点 `/api/v1/applications`；无效 token 连接测试返回 `cicd.argocd.server_test_failed`，无效 token 认证创建调用仍返回 `cicd.argocd.app_create_failed`，真实集群/namespace 绑定与有效 token 连接通过。
- **FLOW-021/F7 告警结构化关联收口**：迁移 `000062` 新增规则/事件 `resource_type`/`resource_id`/`resource_name`/`group_key` 与事件 `closed_by`/`closed_at`；规则/事件支持结构化资源过滤与显式分组键，Pod 默认分组键为 `rule:<id>:pod:<name>`；新增 `POST /alert-events/:id/close`，close 为终态且幂等，随后 ack/silence/resolve 返回 409 `observability.alert_event_closed`；AlertCenter 前端展示/操作与五语言同步（`f7-alert-live-result.json`）。
- 原 15 PASS / 3 PARTIAL 记分保留为 2026-12-28 真实环境验收历史快照；本轮将 FLOW-013/F6 场景与 F7/ArgoCD follow-up 收口。
