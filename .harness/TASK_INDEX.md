# 当前任务索引

由 `.harness/tasks/*/manifest.json` 生成；仅展示当前任务树。状态以 manifest 为准，completed 不代表产品或生产验收。

planned: 0 · in-progress: 10 · completed: 121 · abandoned: 0（当前树共 131 项；不统计月度归档）

| 当前任务 | 状态 | 优先级 | 最新证据 |
| --- | --- | --- | --- |
| [K8s 独立工作区（异常定位与集群权限核对）及 Argo CD 发布反馈优化](./tasks/2026-12-08-ops-k8s-argocd-operator-workspace/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-08-ops-k8s-argocd-operator-workspace/summary.md) |
| [服务目录去重与部署实例到监控二轮联动闭环](./tasks/2026-12-08-ops-service-catalog-monitoring-linkage/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-08-ops-service-catalog-monitoring-linkage/summary.md) |
| [修复 filedist 分片上传 gosecurity:S3649 Blocker 漏洞以恢复 SonarCloud Quality Gate OK](./tasks/2026-12-08-ops-sonarcloud-s3649-gate-fix/manifest.json) | in-progress | P0 | [summary](./evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/summary.md) |
| [升级消费 pantheon-base-v0.21.0 正式发行并完成业务前端大组件拆分、OpsChartBox 退役与 UI 契约收紧](./tasks/2026-12-08-ops-v021-foundation-and-ui-optimization/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-08-ops-v021-foundation-and-ui-optimization/summary.md) |
| [升级消费 pantheon-base-v0.21.1 正式发行（同步共享侧栏展开/焦点修复、零问题 SonarCloud 与壳层烟测加固）](./tasks/2026-12-08-ops-v0211-foundation-consumption/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-08-ops-v0211-foundation-consumption/summary.md) |
| [清零 pantheon-ops 全部 605 个历史 SonarCloud Code Smells 并保持门禁全绿](./tasks/2026-12-09-ops-sonarcloud-605-smells-zero/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-09-ops-sonarcloud-605-smells-zero/summary.md) |
| [升级消费 pantheon-base-v0.21.2 并清零 GitHub 全部 8 个 CodeQL 告警与 SonarCloud 最后 1 个异味](./tasks/2026-12-09-ops-v0212-codeql-and-sonar-zero/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/summary.md) |
| [Ops 部署模板工作台与 Foundation v0.22.0](./tasks/2026-12-11-ops-v0220-template-workbench/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-11-ops-v0220-template-workbench/summary.md) |
| [Deploy template drag canvas on GraphStage](./tasks/2026-12-14-ops-deploy-template-drag-canvas/manifest.json) | in-progress | P0 | [summary](./evidence/2026-12-14-ops-deploy-template-drag-canvas/summary.md) |
| [Consume pantheon-base-v0.24.1 GraphStage fitView patch and remove remount workaround](./tasks/2026-12-15-ops-v0241-graphstage-fit/manifest.json) | in-progress | P1 | [summary](./evidence/2026-12-15-ops-v0241-graphstage-fit/summary.md) |

按目标任务读取 manifest、task packet 和最新 summary；历史入口为 [ARCHIVE](./ARCHIVE.md)。
