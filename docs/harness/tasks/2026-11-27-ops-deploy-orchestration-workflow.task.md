---
title: Ops 安装部署编排页面与操作流程
doc_type: Remediation
layer: business
status: Completed
updated_at: 2026-11-28
linked_contracts:
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
  - docs/contracts/TENANT_CONTRACT_V1.md
---

# Task Packet: 2026-11-27-ops-deploy-orchestration-workflow

## Goal

在 T13A 契约上复用模板编辑、任务列表和预览，打通选包/模板→选目标→填参数→预览→确认；用浏览器 smoke 与 1440/390 渲染证据验证键盘排序、预览失败重试和回滚父子跳转。

## Primary Layer

business

## Dependency Layers

- business/*

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Delivery Tier: L2
- Priority: P1
- Coverage Dimensions:
  - behaviour
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/contracts/TENANT_CONTRACT_V1.md`

## Scope

### In

- 复用模板编辑、任务列表和预览，打通选包/模板→选目标→填参数→预览→确认。
- 复用本地 5b41af30、820f01b1 的键盘排序、范围加载失败重试与回滚关联实现。
- 浏览器 smoke：键盘重排保存后刷新顺序与预览计划一致、业务域加载失败重试、预览失败重试、回滚父子跳转。
- 1440px/390px 的预览、错误态与回滚详情渲染截图。

### Out

- 步骤执行语义归 T13A，安装资产发布输入归 T22。
- 生产构建下带细节错误文本的展示（共享 `translateMessage` 属 base）。

## Expected Files

### Create

- `frontend/tests/smoke/business/deploy/template-experience.spec.ts`（沿用既有文件，新增单登录 fixture 与四个用例）
- `.harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/commands.json`
- `.harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/summary.md`
- `.harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/review.md`
- `.harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/screenshots/`

### Modify

- `.harness/tasks/2026-11-27-ops-deploy-orchestration-workflow/manifest.json`
- `.harness/tasks/2026-11-27-ops-deploy-orchestration-workflow/STATUS.md`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`
- `docs/harness/tasks/2026-11-27-ops-deploy-orchestration-workflow.task.md`

### Do Not Touch

- `backend/modules/business/deploy/**` 执行语义与快照代码（T13A 已收口）
- `frontend/src/api/request.ts` 等 base 共享代码
- `foundation-release.lock.json`

## Implementation Notes

- Minimal Complexity Rung: reuse。复用既有 `DeployTaskPreview`、`DeployTaskList` 与 smoke helpers，不新增组件或抽象。
- 后端会话策略 `login.max_active_sessions_per_user=1`：同一测试内第二次登录会吊销第一次会话，因此 spec 用单个 `login` fixture（`auto: true`）完成 API 登录并注入浏览器 cookie。
- 业务域选项在打开新增/编辑弹窗时才加载，不在页面首次绘制时加载。
- 390px 下侧栏是 `translateX(-100%)` 的覆盖式抽屉，截图前必须等位移完成，否则会截到过渡中间帧。
- 预览失败/业务域失败用例故意 abort 请求，控制台只允许出现对应的 `net::ERR_FAILED` 噪声，并落盘为 JSON 证据。

## Acceptance Criteria

- [x] 键盘可重排并保存步骤，刷新后顺序与预览一致。
- [x] 业务域加载失败显示告警并可重试恢复；预览失败显示错误并可刷新恢复；回滚父子可互相跳转。
- [x] 记录 1440px/390px 和加载、错误、确认、回滚状态的浏览器 smoke 与渲染证据。

## Verification Plan

- `PANTHEON_API_BASE_URL=http://127.0.0.1:8090/api/v1 PANTHEON_WEB_BASE_URL=http://127.0.0.1:5175 npx playwright test tests/smoke/business/deploy/template-experience.spec.ts --reporter=list`（隔离后端 + 隔离库 + Vite dev server）
- `npm run type-check`
- `npx eslint tests/smoke/business/deploy/template-experience.spec.ts`
- `npm run check:smoke-coverage-contract`、`npm run check:smoke-web-base`
- `node ../pantheon-harness/scripts/harness/check-evidence.mjs --strict <commands.json>`
- `node ../pantheon-harness/scripts/harness/check-review.mjs --strict <review.md>`

## Execution Roles

- Implementer Posture: 复用既有页面与 smoke 骨架，只补缺失的浏览器断言与证据。
- Reviewer Posture: 逐条对照截图与 Playwright 输出；无法从证据回溯的结论降级为 knownGaps。

## Stop Points

- 需要改动 base 共享代码或后端执行语义时停止，回 T13A/base-first。
- 需要真实远主机执行安装时停止，交 T22/T16。

## State Plan

- Checkpoint Expectation: 隔离后端 8090、Vite 5175、库 `pantheon_deploy_t13b_20261128`；不触碰 8081/T19 资源。证据落盘后进程可回收。

## Linkage

- Task ID: 2026-11-27-ops-deploy-orchestration-workflow
- Task Manifest: .harness/tasks/2026-11-27-ops-deploy-orchestration-workflow/manifest.json
- Evidence Directory: .harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/
- Review File: .harness/evidence/2026-11-27-ops-deploy-orchestration-workflow/review.md
- OpenSpec Change: none
- Change Ref: none
- Plan References: .harness/tasks/2026-11-27-ops-business-audit-replan/EXECUTION_QUEUE.md

## Evidence Required

- `commands.json` 记录 smoke、type-check、eslint、契约检查的真实命令与退出码
- `browserEvidence` 覆盖 1440/390 的排序、预览、错误、回滚状态与截图
- `review.md` findings-first，声明独立复核缺口

## Human Gates

- 最终视觉验收由维护者执行；本包只提供渲染证据。

## Rollback Plan

删除本包新增的 smoke 断言与证据目录，恢复 manifest/STATUS；不涉及数据库或生产状态。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
