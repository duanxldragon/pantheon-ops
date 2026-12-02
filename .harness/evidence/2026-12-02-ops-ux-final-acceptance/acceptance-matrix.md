# 本轮验收矩阵

| 级别       | 验收                                                   | 证据                                                                 |
| ---------- | ------------------------------------------------------ | -------------------------------------------------------------------- |
| 基线       | 33 业务路由与 4 共享入口五模式采样                     | [route-sweep](../../../docs/audits/OPS-UX-EVIDENCE/route-sweep.json) |
| 运行态     | 三处失效详情五模式通过，只有一次主对象查询，键盘可返回 | [终态回执](viewport-results.json)                                    |
| 受限角色   | 真实部门角色三条 404 出口，另复验两条 403 响应夹具     | [真实角色回执](real-role-results.json)                               |
| 代码复核   | CODE 通过，ARCH 结论 WATCH，完成两项修复               | [实现审查](../2026-12-02-ops-ux-stale-detail/review.md)              |
| 真实环境   | 沿用相应的 provider 验收任务                           | [能力矩阵](../../../docs/audits/OPS-UX-GAP-MATRIX.md)                |
| 维护者终验 | 待维护者操作同候选                                     | [父计划](../../tasks/2026-12-02-ops-ux-overhaul/plan.md)             |

## 代表截图

- [文件分发桌面暗色](desktop-dark_business-filedist-tasks-999999.png) · [集群中间宽度](intermediate_business-k8s-cluster-999999.png) · [业务域桌面](desktop_business-business-scope-999999.png)
- [真实角色集群详情](k8s-real-role.png) · [真实角色业务域详情](bizscope-real-role.png) · [真实角色文件分发](filedist-real-role.png)
