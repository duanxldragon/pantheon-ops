# 当前任务索引

由 `.harness/tasks/*/manifest.json` 生成；仅展示当前任务树。状态以 manifest 为准，completed 不代表产品或生产验收。

planned: 2 · in-progress: 12 · completed: 82 · abandoned: 0（当前树共 96 项；不统计月度归档）

| 当前任务                                                                                                               | 状态        | 优先级 | 最新证据                                                                     |
| ---------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | ---------------------------------------------------------------------------- |
| [T12/T19 ArgoCD 真实 provider 与最小角色验收](./tasks/2026-11-30-ops-argocd-provider-acceptance/manifest.json)         | planned     | P1     | 未提供 summary                                                               |
| [11 月 29 日业务审查整改父计划](./tasks/2026-11-30-ops-business-audit-remediation/manifest.json)                       | in-progress | P1     | [summary](./evidence/2026-11-30-ops-business-audit-remediation/summary.md)   |
| [OBS runtime 四类可观测 provider 真实验收](./tasks/2026-11-30-ops-observability-provider-acceptance/manifest.json)     | planned     | P2     | 未提供 summary                                                               |
| [Release 同候选部署、安装升级与发布验收](./tasks/2026-11-30-ops-release-candidate-acceptance/manifest.json)            | in-progress | P1     | [summary](./evidence/2026-11-30-ops-release-candidate-acceptance/summary.md) |
| [UX-00-AUDIT-BASELINE 锁定候选、枚举路由与准备审查环境](./tasks/2026-12-02-ops-ux-audit-baseline/manifest.json)        | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-audit-baseline/summary.md)            |
| [UX-00-AUDIT-DEPLOY 部署编排、创建与执行及文件分发审查](./tasks/2026-12-02-ops-ux-audit-deploy/manifest.json)          | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-audit-deploy/summary.md)              |
| [UX-00-AUDIT-K8S Kubernetes 资源排查、发布、备份恢复与 GitOps 审查](./tasks/2026-12-02-ops-ux-audit-k8s/manifest.json) | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-audit-k8s/summary.md)                 |
| [UX-00-AUDIT-OBS 监控、告警、日志与链路追踪审查](./tasks/2026-12-02-ops-ux-audit-obs/manifest.json)                    | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-audit-obs/summary.md)                 |
| [UX-00-AUDIT-RESOURCES CMDB、业务域、服务目录与资源关系审查](./tasks/2026-12-02-ops-ux-audit-resources/manifest.json)  | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-audit-resources/summary.md)           |
| [UX-00-AUDIT-SHELL 首页、导航、普通用户入口与审计追溯审查](./tasks/2026-12-02-ops-ux-audit-shell/manifest.json)        | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-audit-shell/summary.md)               |
| [UX-00-AUDIT-SYNTHESIS 合并全局报告、视觉基线与问题台账](./tasks/2026-12-02-ops-ux-audit-synthesis/manifest.json)      | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-audit-synthesis/summary.md)           |
| [UX-00-DESIGN-AND-SCOPE 确认页面模式、设计合同及实施任务树](./tasks/2026-12-02-ops-ux-design-and-scope/manifest.json)  | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-design-and-scope/summary.md)          |
| [UX-06-FINAL-ACCEPTANCE 跨模块回归、独立审查与维护者终验](./tasks/2026-12-02-ops-ux-final-acceptance/manifest.json)    | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-final-acceptance/summary.md)          |
| [OPS-UX-OVERHAUL 全局视觉与交互改造父计划](./tasks/2026-12-02-ops-ux-overhaul/manifest.json)                           | in-progress | P1     | [summary](./evidence/2026-12-02-ops-ux-overhaul/summary.md)                  |

按目标任务读取 manifest、task packet 和最新 summary；历史入口为 [ARCHIVE](./ARCHIVE.md)。
