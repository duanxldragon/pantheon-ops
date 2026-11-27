# Base 未发布工作的推送、发版与 Ops 消费协调

先读[父计划](../2026-11-20-ops-review-remediation/plan.md)、[本包task packet](../../../docs/harness/tasks/2026-11-25-ops-base-release-coordination.task.md)、[manifest](./manifest.json)与[状态](./STATUS.md)。

本包负责人为跨仓库发布协调负责人。本包只做协调与 Ops 侧消费：Base 的推送、PR、tag、发布都是维护者动作，未获明确授权不执行。

依赖本包的任务：T18（2026-11-25-ops-tenant-detail-route-binding）、T10（2026-11-20-ops-filedist-durable-lifecycle）、O-02 depguard 在 Ops 生效。

开工先核实 Base 本地分支与远程现状（网络可用时重新 fetch），再按 task packet 的 Work Breakdown 推进。
