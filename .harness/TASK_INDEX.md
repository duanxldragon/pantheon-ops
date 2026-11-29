# 当前任务索引

由 `.harness/tasks/*/manifest.json` 生成；仅展示当前任务树。状态以 manifest 为准，completed 不代表产品或生产验收。

planned: 0 · in-progress: 0 · completed: 57 · abandoned: 0（当前树共 57 项；不统计月度归档）

当前树没有 planned / in-progress 任务。最近关闭的是 [真实环境残余验收（多租户、受限角色、SA 轮换、Ingress、Velero、race Redis）](./tasks/2026-11-25-ops-residual-live-acceptance/manifest.json)，其保留的显式 gap（T12 真实 Argo CD provider 授权边界、`T19-REMOTE-CHILD` 远程未知态语义、独立评审）记录在该包的 STATUS 与 [summary](./evidence/2026-11-25-ops-residual-live-acceptance/summary.md) 中。

按目标任务读取 manifest、task packet 和最新 summary；历史入口为 [ARCHIVE](./ARCHIVE.md)。
