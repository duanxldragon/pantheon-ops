# Task Packet: 2026-12-04-ops-grok-ux-argocd-detail

Argo CD 应用详情与同步过程

## Goal

从应用列表识别健康和同步状态，再在应用详情定位资源和当前同步结果。

## Primary Layer

business/*

## Dependency Layers

`business/cicd`。平台层与系统域的共享行为按正式 Base release 消费。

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
- `docs/designs/BUSINESS_ARGOCD_MODULE_DESIGN.md`

## Scope

### In

- 保留单菜单及应用/服务端/仓库工作台，应用列表补齐关键词、Server 与 Sync/Health 状态筛选并让健康、同步和最近错误先于次要操作；增加稳定、可受权直达的应用详情页，复用同步历史并在 History 行内提供一键回滚（替换手工抄 revision）。
- 后端补齐 ArgoCD 资源树（ResourceTree）、Live vs Desired Manifest Diff、Sync 进度查询、Prune/Dry-Run 选项、Repo CRUD 与 App Update 真实 ArgoCD API 同步及 Webhook 路由挂载（含路径转义与端口策略整理）；前端消费 Base 方案 B 行级 Diff 原语展示 Manifest 差异，拆分只读查看历史与写/同步/回滚权限（不再全绑 `:create`）并给 Sync/Rollback 补二次确认与防重复提交。

### Out

- 创建新的一级菜单、直接暴露 provider 明文凭据或绕开现有 SSRF/租户安全边界。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-argocd-detail/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-argocd-detail/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-argocd-detail/review.md`

### Modify

- `frontend/src/modules/business/cicd/argocd/ArgoCDList.tsx`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-07。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `frontend/src/modules/business/cicd/argocd/ArgoCDList.tsx`
- `.harness/evidence/2026-11-30-ops-ux-09-argocd-workspace/summary.md`
- `.harness/evidence/2026-11-30-ops-argocd-provider-acceptance/summary.md`

## Verification Plan

- 后端运行 `go test ./modules/business/cicd/...`；前端复用 Argo CD 业务 smoke 与已隔离 provider 验收夹具，补详情、资源树、视角和同步过程的断言。

### Acceptance Criteria

- 应用详情刷新后仍保持应用身份，侧栏高亮对应菜单；列表和详情的健康/同步状态一致，触摸与键盘可查看长资源名。
- 隔离 provider 验证至少一种失败、执行中和成功结果；资源树可从相应节点定位失败或不健康对象，provider 不可用时仍可看已有的受权历史并标出时效。
- 只读角色能看受权详情，operator 的同步、刷新、回滚仍按现有权限定向执行，跨租户或无权对象不返回树、同步数据或凭据。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-argocd-detail
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-argocd-detail/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-argocd-detail/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-argocd-detail/review.md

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
