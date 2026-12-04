# Task Packet: 2026-12-04-ops-grok-ux-filedist

文件库与分发任务拆页

## Goal

分别从文件库和分发任务进入相应页面，在任务列表识别目标进展并完成创建。

## Primary Layer

business/*

## Dependency Layers

`business/filedist`。平台层与系统域的共享行为按正式 Base release 消费。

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
- `docs/designs/BUSINESS_OPERATIONAL_WORKBENCH_DESIGN.md`

## Scope

### In

- 一个目录下分别挂载 `/business/filedist/files` 和 `/business/filedist/tasks`，去掉重复页签，任务详情高亮分发任务；上传弹窗展示选中文件反馈并在文件行提供一键发起分发；详情页顶部改紧凑 KPI 摘要并支持“仅看失败目标”筛选。升级现有菜单与角色授权，保留历史链接。
- 复用现有目标解析、指纹复核和提交验证，将选文件、选目标、复核和提交做成可前后切换的步骤，并支持复用 `deploy/credential` 凭据库、自动带出 CMDB 存量已信任 SSH 指纹及 `known_hosts` 批量导入（消除 20+ 主机逐台手填）。任务列表展示受权的目标进度聚合；复用 Base 时间格式化显示文件库与任务时间。

### Out

- 重写传输执行器、指纹安全规则、扩大 FileDist 的数据权限。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-filedist/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-filedist/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-filedist/review.md`

### Modify

- `backend/modules/business/filedist/seed.go`
- `frontend/src/modules/business/filedist/index.ts`
- `frontend/src/modules/business/filedist/FiledistList.tsx`
- `frontend/src/modules/business/filedist/FiledistDetail.tsx`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-04、UX-12。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `backend/modules/business/filedist/seed.go`
- `frontend/src/modules/business/filedist/index.ts`
- `frontend/src/modules/business/filedist/FiledistList.tsx`
- `frontend/src/modules/business/filedist/FiledistDetail.tsx`
- `.harness/evidence/2026-11-30-ops-ux-06-filedist-workflow/summary.md`
- `.harness/evidence/2026-11-30-ops-ux-07-filedist-restricted-scope/summary.md`

## Verification Plan

- 前端运行 `npm run test:smoke:business:observability`、`npm run check:menu-contract`；后端运行 `go test ./modules/business/filedist/...`；定向覆盖菜单升级、受限视角及一次隔离 SFTP 创建至终态。

### Acceptance Criteria

- 两子菜单首次展开可见且各自高亮，旧文件库、任务列表和详情链接直达正确页面；受限角色可见数据与原合同一致。
- 多目标创建可返回上一步并保留仍有效的输入，目标变化会重新校验受影响指纹；提交失败可恢复，同一提交无重复任务。
- 列表能区分等待、部分完成与失败，汇总与详情一致；浏览器按当前时区显示带偏移时间，缺失时间用约定占位，不出现多余字符。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-filedist
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-filedist/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-filedist/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-filedist/review.md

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
