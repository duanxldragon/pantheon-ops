# 业务域与环境工作台

- 更新于 2026-11-28
- 状态：`completed`。证据见 [summary](../../evidence/2026-11-27-ops-bizscope-workbench/summary.md)，执行记录见 [commands](../../evidence/2026-11-27-ops-bizscope-workbench/commands.json)，评审见 [review](../../evidence/2026-11-27-ops-bizscope-workbench/review.md)。
- 上游：[审查重排父任务](../2026-11-27-ops-business-audit-replan/manifest.json)；人工问题 3（业务域与环境）。
- 对应审查条目：OPS-UX-07 / 08。

## 已完成

- 服务目录三个列表接受 `businessScopeId`，前端页面级业务域筛选 + URL 深链，切换业务域清空旧行。
- 实例环境筛选词表读取业务域环境定义；CMDB 主机、环境管理、部署任务消费 `?businessScopeId=`。
- 业务域详情新增关联视图与环境定义卡片，目录统计磁贴带 scope 深链。
- 5 语言 i18n 补齐；真实 MySQL 双租户过滤测试、前端构建/契约门禁、ESLint、浏览器实机 1440/390 取证均通过。

## 剩余 gap

- 实例创建侧未校验 `environment` 属于业务域环境定义（读取侧已统一）。
- 无独立评审人；按 L2 契约登记为 review gap，最终视觉/功能验收留维护者。
- 浏览器实机为单租户数据；租户隔离由真实 MySQL 双租户测试覆盖。
- 改动未提交、未推送（会话统一收口时处理）。
