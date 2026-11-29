# CMDB 工作流与资产关系

- 更新于 2026-11-28
- 状态：`completed`。证据见 [summary](../../evidence/2026-11-27-ops-cmdb-workflow/summary.md)，执行记录见 [commands](../../evidence/2026-11-27-ops-cmdb-workflow/commands.json)，评审见 [review](../../evidence/2026-11-27-ops-cmdb-workflow/review.md)。
- 上游：[审查重排父任务](../2026-11-27-ops-business-audit-replan/manifest.json)；依赖 T21 关系视图。

## 已完成

- 后端主机列表支持 `labelKey` / `labelValue` 过滤，`JSON_CONTAINS` 叠加在租户与数据域之上。
- 前端主机列表消费标签深链并显示可关闭过滤标签；标签管理行新增“关联主机”入口（受主机读权限约束）。
- 分组 → 成员关系复用 T21 读取路径；真实数据成员抽屉可复现。
- 授权矩阵：仅读角色可读分组/成员/主机，改关系请求全部 403。
- 真实 MySQL 三处租户隔离用例（匹配分组、标签过滤、成员查询）；浏览器 1440/390 取证。

## 剩余 gap

- 标签入口按 key 深链，不预置 value（见 summary 的 shortcut 说明）。
- 授权矩阵在一次性隔离库验证，未清理临时角色/用户。
- 无独立评审人；按 L2 契约登记 review gap，最终视觉/功能验收留维护者。
- 改动未提交、未推送（会话统一收口时处理）。
