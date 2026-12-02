# 本轮验收矩阵

| 级别       | 验收                                                         | 证据                                                                 |
| ---------- | ------------------------------------------------------------ | -------------------------------------------------------------------- |
| 基线       | 33 业务路由与 4 共享入口五模式采样                           | [route-sweep](../../../docs/audits/OPS-UX-EVIDENCE/route-sweep.json) |
| 运行态     | 三处失效详情每种模式都只有一次主对象查询，列表返回使用 Enter | [stale-after](../../../docs/audits/OPS-UX-EVIDENCE/stale-after.json) |
| 受限角色   | 集群和业务域的仅详情权限 403 反馈与个人中心出口              | [受限角色渲染](../../../docs/audits/OPS-UX-EVIDENCE/README.md)       |
| 代码复核   | CODE 通过，ARCH 结论 WATCH，完成两项修复                     | [实现审查](../2026-12-02-ops-ux-stale-detail/review.md)              |
| 真实环境   | 沿用相应的 provider 验收任务                                 | [能力矩阵](../../../docs/audits/OPS-UX-GAP-MATRIX.md)                |
| 维护者终验 | 待维护者操作同候选                                           | [父计划](../../tasks/2026-12-02-ops-ux-overhaul/plan.md)             |
