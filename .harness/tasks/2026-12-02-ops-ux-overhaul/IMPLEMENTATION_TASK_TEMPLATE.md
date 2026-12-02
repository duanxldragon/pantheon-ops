# 优化任务模板

在已有 Harness L2 packet 或父 packet 链接的基础上填下列内容。设计卡经复核后进入实现，任务 ID 与对应 manifest 相同。

## 1. 背景与审查依据

- 台账里的真实问题 ID、级别、当前候选 SHA、路由和现有页面/组件/符号。
- 证据路径、受影响角色和场景、现状和用户影响。
- 同范围已完成任务与证据。记录与本轮问题的关系、可复用实现及本轮处置。

## 2. 目标

写清用户完成的动作、能识别的状态或风险，以及从入口到结果的可观察行为。

## 3. 非目标

列业务范围边界、未纳入页面或旅程、通用 Base 层归属和外部依赖。

## 4. 设计合同

- 页面模式和信息架构，含页面结构图、线框或真实原型链接。
- 视觉层级、主操作、次要和高级操作。提供组件/token 复用表及必要的新增业务组件。
- 初始、加载、空、成功、失败、无权限和执行中等适用状态。注明冲突、部分失败、数据过期、断线等条件与恢复路径。
- 1440×900、390×844、实际中间断点、支持主题、触摸、键盘焦点和窄屏多栏降级规则。说明与相邻页面的一致性。
- 引用 `DESIGN.md`、继承的 Base 规范和现有业务工作台设计。页面涉及 Base 缺口时列同步依赖。

## 5. 用户旅程

入口 → 选择对象 → 配置 → 校验与权限 → 影响和风险 → 确认 → 执行 → 结果 → 恢复或追溯。对复杂操作写各阶段完成条件、返回时保留的输入、影响范围摘要、合法恢复和危险动作确认。标注不适用阶段。

## 6. 实现范围

- 页面/组件与实际代码路径、可复用 API、数据来源和必要后端依赖。
- 角色、租户/数据范围、审计与稳定错误处理。覆盖适用的幂等、快照、状态机、预览失效和恢复行为。
- 涉及菜单、权限、i18n、接口、数据库、seed、fixture 或 smoke 时登记对应同步项与门禁。

## 7. 验收标准

每条明确角色、夹具、给定条件、操作和预期可观察结果，并对应问题 ID 与证据。需外部环境时列复验条件。

## 8. 测试证据

- 相关 UI 单测/合同或后端回归，Playwright 核心旅程和 trace/录屏。按预计失败场景断言行为和可恢复性。
- 改造前截图、改造后 1440×900 和 390×844、关键状态和支持主题的真实截图，文件名用 `<task-id>_<route>_<viewport>_<state>_<theme>.png`。
- `.harness/evidence/<task-id>/` 记录 commit、浏览器、视口、主题、角色、脱敏数据准备、命令和独立审查。缺口保留复验条件。

## 9. 风险与兼容

核对旧流程/旧数据、旧 API、权限、租户、审计、截图脱敏、浏览器和移动端。列发布/继承前置条件。

## 10. 状态

```yaml
design_status: not_started
implementation_status: not_started
browser_status: not_run
visual_status: not_reviewed
independent_review_status: not_run
maintainer_acceptance: pending
```

| 字段                        | 可用值                                            |
| --------------------------- | ------------------------------------------------- |
| `design_status`             | `not_started` / `in_progress` / `completed`       |
| `implementation_status`     | `not_started` / `in_progress` / `completed`       |
| `browser_status`            | `not_run` / `failed` / `passed` / `blocked`       |
| `visual_status`             | `not_reviewed` / `changes_requested` / `accepted` |
| `independent_review_status` | `not_run` / `findings_open` / `accepted`          |
| `maintainer_acceptance`     | `pending` / `accepted` / `rejected`               |

每次变更带授权人或审查人、候选 SHA 和证据。按同一候选留正式视觉审查与维护者结论后，方可记录最终 `accepted`。
