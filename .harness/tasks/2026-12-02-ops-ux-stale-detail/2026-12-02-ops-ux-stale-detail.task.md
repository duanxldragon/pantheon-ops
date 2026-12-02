# Task Packet: 2026-12-02-ops-ux-stale-detail

## Goal

为 OPS-UX-ISSUE-001、002 和 003 修复失效文件分发任务、Kubernetes 集群和业务域深链。基线为 cad21479。上一轮已完成任务的工作台仍作为成功态回归依据。

## Primary Layer

business/*

## Dependency Layers

沿用 Base 的页面容器、主题、反馈和请求合同。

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
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Scope

### In

- 主对象可见时才请求所属资源。缺失或拒绝时展示一个行内反馈，用户可回到该模块列表。
- 文件分发 targets/hosts 将作用域内查无对象与存储故障区分。主对象轮询确认访问失效时移除旧数据。

### Out

- Base 共享组件、权限策略、菜单、provider 或任务执行语义。

## Expected Files

### Create

- 业务详情反馈组件、本轮验证证据。

### Modify

- 三个业务详情入口及相关读取 API、最小回归测试。

### Do Not Touch

- Base 共享源码、迁移、真实 provider 数据。

## Implementation Notes

页面结构为 容器 → 加载状态 → 成功详情／居中反馈 [状态标题、简短原因、返回列表、适用时重试]。复用现有 Arco Result、Button、Space 和 page-result 样式。返回链接为主操作，只有临时故障提供重试。布局允许按钮换行，使用现有主题颜色和焦点。切换详情 ID 时重建对应详情状态，并使旧加载失效。深链旅程只读，无配置确认、执行或写入审计阶段。

### Source References

- `frontend/src/modules/business/filedist/useTaskDetail.ts`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `frontend/src/modules/business/bizscope/BizScopeDetail.tsx`

## Verification Plan

- 真实本地 API 复现基线与改造后的失效链接，记录请求、反馈和键盘返回。
- 桌面、窄屏、中间宽度和主题证据，正向样本和权限响应回归。

### Acceptance Criteria

- 对缺失或拒绝的对象只请求主对象，返回模块列表，显示本地化状态。
- 真实临时错误可重试，成功详情仍可读取资源，切换时不串数据。

## Linkage

- Task ID: 2026-12-02-ops-ux-stale-detail
- Task Manifest: .harness/tasks/2026-12-02-ops-ux-stale-detail/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md, .harness/tasks/2026-12-02-ops-ux-overhaul/EXECUTION_QUEUE.md
- Evidence Directory: .harness/evidence/2026-12-02-ops-ux-stale-detail/
- Review File: .harness/evidence/2026-12-02-ops-ux-stale-detail/review.md

## Evidence Required

- 渲染前后截图、请求及交互断言、独立审查结论。

## Human Gates

- 维护者最终视觉验收随父计划登记。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed

## 状态

```yaml
design_status: completed
implementation_status: completed
browser_status: passed
visual_status: accepted
independent_review_status: accepted
maintainer_acceptance: pending
```

代码级、本地浏览器及自动化视觉验证完成。维护者同候选验收尚未完成，由最终验收任务承接。
