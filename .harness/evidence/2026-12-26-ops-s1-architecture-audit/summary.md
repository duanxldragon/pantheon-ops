# 2026-12-26-ops-s1-architecture-audit 总结

## 范围

路线图 S1（ARCH-001～010）只读架构与模块边界审查，基线 Ops main `07d54fdb21672386c6244dd24d250cd514eddc7f`。未修改产品代码、API、数据库、权限、菜单、i18n 或 Base 文件。

## 关键结论

- **模块清单（ARCH-001）**：`backend/modules/business` 15 个子目录、295 非测试 Go 文件、264 测试文件；业务路由 373 条；14 模块登记项（8 可见：cmdb/bizscope/k8s/service/deploy/filedist/observability/cicd；6 内部：modulegovernance/opsinit/credential/secrets/metrics/capability + shared 支撑）；前端 10 overlay 模块、38 组件。
- **组合根（ARCH-002）**：`opsinit.Init` 顺序 = bootstrapObservability → governance/plan → lifecycle → idempotency → CMDB/BizScope → Host → Credential/Remote → K8s → Service → Deploy → Host reference → Observability/CICD/FileDist → deploy queue runner → dashboard provider → OpsInit routes → startLifecycle → applyRuntimeStates；统一 `ops-background-loops` shutdown hook；k8s 兼容路径 fallback ctx + 唯一 hook。
- **依赖矩阵（ARCH-003）**：Go 包无环；14 个可选集成（`deploy.service.state` Required）；列出各模块硬依赖/可选依赖/降级。剩余耦合：observability→cmdb host/bizscope 直读表（ARCH-F-01）；k8s/install 持有 `*host.HostService`（ARCH-F-02）；deploy 仍 import cmdb 别名（ARCH-F-10）。
- **数据所有权（ARCH-004）**：各模块权威表清单已完成；跨模块直读：observability（`biz_cmdb_host`、`biz_business_scope`）、bizscope 引用检查（`biz_application`、`biz_k8s_cluster`、`biz_deploy_task`）、opsinit 工作台（`biz_argocd_application`、`biz_deploy_task`、`biz_filedist_task`、`biz_k8s_cluster`、`biz_observability_alert_event`）。模块关闭数据保留、路由/任务不注册，但直读表模块关闭后的可见性规则未显式定义。
- **Capability/契约（ARCH-005）**：能力接口位于 `business/capability` 与各模块导出 Reader/Capability；权限绑定 8 个模块；缺口：统一版本/错误码/超时/幂等兼容矩阵缺失（ARCH-F-07）。
- **异步任务（ARCH-006）**：10 个后台任务（cmdb-webshell-sessions、cmdb-schedule-scheduler、cmdb-recording-retention、k8s-rbac-sync、k8s-sync-center、k8s-backup-reconciler、observability-alert-evaluator、argocd-reconciler、filedist-runtime、deploy-queue-reconciler）；k8s/observability/argocd/deploy 未见 leader 选举/租约；deploy reconciler 无独立 stop 回调（ARCH-F-06）。
- **迁移（ARCH-008）**：58 个 up/down、无重复编号/缺失 down；52 overlay 迁移 52/52 字节一致；深审锁表/不可逆 down/数据兼容留 REL-006（ARCH-F-09）。
- **前端（ARCH-009）**：8 个业务模块路由前缀守卫 + 菜单可见性；ModuleGovernance/OpsInit 内部常驻例外待确认（ARCH-F-08）。
- **黄金路径 gap**：四条路径已有实现/历史证据，但本轮未重跑 E2E；明确列出主机监控、K8s、Deploy（含 T19 cancel/回滚语义）、告警（资源定位/日志链路变更）后续验收任务。
- **旧文档漂移**：2026-12-22 模块治理架构文档仍描述已修复的 k8s VMProbe/filedist 问题（ARCH-F-05）。

## 证据

- 报告：`docs/reviews/roadmap-2026-12/S1-ARCHITECTURE-AUDIT.md`
- 问题清单：`docs/reviews/roadmap-2026-12/S0-S1-FINDINGS.md`
- 全量 backlog：`docs/reviews/roadmap-2026-12/ROADMAP-BACKLOG.md`
- 命令记录：`.harness/evidence/2026-12-26-ops-s1-architecture-audit/commands.json`

## 残留

- P0：0。
- P1：ARCH-F-01、ARCH-F-02（另继承 S0 P1）。
- P2：ARCH-F-03～10。
- 无独立只读评审（已记录 gap）。
