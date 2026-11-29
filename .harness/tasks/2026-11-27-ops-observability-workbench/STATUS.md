# 可观测与告警工作台

- 更新于 2026-11-28
- 状态：`completed`。证据见 [summary](../../evidence/2026-11-27-ops-observability-workbench/summary.md)，执行记录见 [commands](../../evidence/2026-11-27-ops-observability-workbench/commands.json)，评审见 [review](../../evidence/2026-11-27-ops-observability-workbench/review.md)。
- 上游：[审查重排父任务](../2026-11-27-ops-business-audit-replan/manifest.json)；对应审查条目：OPS-UX-04 / 12。

## 已完成

- 权限面核对：前端 20 键 = 种子 20 键 = 路由绑定 20 键；4 个页面入口权限键均已种子且绑定。
- 修正 `MetricSourceList` 删除按钮的错键（未种子的 `business:observability:list` → `metric_source:delete`）。
- 数据源 → 规则 → 事件 → 通知链路在真实 MySQL 上跑通：firing/resolved 事件、webhook 投递、2 条 success 通知日志；tenant 11 数据对 compat tenant 0 不可见。
- 浏览器渲染证据：隔离环境四页桌面 + 移动截图、二级菜单落页、文件分发上传删除均通过。

## 剩余 gap

- prometheus 之外的 provider（victoriametrics/loki/tempo）未接真实实例；仅验证 stub HTTP 端点上的 provider 代码路径。
- `AlertRecordList.tsx`、`AlertManagement.tsx` 未挂路由，是孤儿组件，未删除。
- 跨模块实验主机 smoke（115.190.251.143）因隔离库缺 CMDB 夹具失败，未验证。
- 修复前失败运行在隔离库留下 target 行；通过运行自清理，历史残留未清理。
- 无独立评审人；最终视觉/功能验收留维护者。
- 改动未提交、未推送（会话统一收口时处理）。
