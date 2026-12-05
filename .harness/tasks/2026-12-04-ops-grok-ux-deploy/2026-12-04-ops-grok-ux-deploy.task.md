# Task Packet: 2026-12-04-ops-grok-ux-deploy

部署失败定位与模板文案

## Goal

从任务首屏定位当前阶段、失败主机和日志，并区分历史失败与当前结果。

## Primary Layer

business/*

## Dependency Layers

`business/deploy`。平台层与系统域的共享行为按正式 Base release 消费。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_DEPLOY_MODULE_DESIGN.md`

## Scope

### In

- 调整任务列表列优先级，让状态、失败目标摘要、当前步骤和最近错误先于次要动作；精简 `DeployTaskDetail` 首屏冗余卡片并去重重复主机展示，复用执行工作台、步骤轨、流式日志与结果区，按 attempt/主机/步骤区分当前与历史，并支持多主机按 CMDB 存量指纹解析（消除任务级单指纹限制）。
- 将模板编排从窄 Modal 升级为宽屏抽屉/工作台，用结构化 KV 表单与多平台 Tab 脚本框替代手写转义 JSON；复核所有失败策略与内置模板参数在编辑、预览、详情中的本地化；修复 Deploy Export 复用分页仅导 10 行截断、子表 `tenant_id=0` 及跨页批量取消与轮询定时器重建问题。

### Out

- 改写部署执行和重试合同、改动四个子菜单、实现独立可交互 DAG 画布。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-deploy/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-deploy/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-deploy/review.md`

### Modify

- `frontend/src/modules/business/deploy/task/deployTaskListColumns.tsx`
- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-06、UX-16。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `frontend/src/modules/business/deploy/task/deployTaskListColumns.tsx`
- `frontend/src/modules/business/deploy/task/DeployExecutionWorkbench.tsx`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `frontend/src/modules/business/deploy/template/DeployTemplateList.tsx`
- `.harness/evidence/2026-11-30-ops-ux-01-deploy-dag-editor/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-03-deploy-workbench/summary.md`

## Verification Plan

- 前端运行 `npm run test:smoke:business:deploy`、`npm run test:smoke:business:deploy:experience`；后端运行 `go test ./modules/business/deploy/...`；补一次隔离执行的部分失败与重试成功证据。

### Acceptance Criteria

- 多主机部分失败场景可从列表进入相应失败主机、步骤及日志；任务在同一次重试成功后显示成功终态，旧失败仍可在对应 attempt 查阅。
- 旧任务缺步骤名时显示有依据的步骤标识或明示缺失，历史与实时事件缓解重复冲突，轮询或日志断流可辨别。已有预览和创建向导通过回归。
- 五种语言资源按仓库约定覆盖已知失败策略，界面不直接溢出 `continue_steps` 等枚举；模板环与未知依赖仍被阻止。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-deploy
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-deploy/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-deploy/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-deploy/review.md

## Evidence Required

- 在任务证据目录保存候选 SHA、命令与退出码、受权角色与状态检查、截图和适用 provider 回执。
- 检查 1440×900、390px、受影响暗色状态和键盘焦点；独立评审按 L2 留回执或显式缺口。

## Human Gates

- 随父计划完成维护者最终视觉与功能验收；质量门禁异常按仓库契约处理。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
