# Task Packet: 2026-12-04-ops-grok-ux-bizscope

业务域导航与详情操作

## Goal

从侧栏进入业务域列表，在指定域详情内完成主机绑定和环境管理。

## Primary Layer

business/*

## Dependency Layers

`business/bizscope`。平台层与系统域的共享行为按正式 Base release 消费。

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
- `docs/designs/BUSINESS_BIZSCOPE_MODULE_DESIGN.md`

## Scope

### In

- 把业务域菜单改成目录，保留业务域列表为侧栏的唯一页项，主机绑定与环境管理进入域详情。区分列表上的环境分类和详情内的环境实体，保留原有筛选语义；业务域主搜索框支持按名称/编码检索，详情内绑定主机抽屉支持搜索与分页。
- 保留列表与详情稳定 URL；为旧绑定、环境入口定义带已有域上下文的受权跳转和缺少上下文时的选域路径。补齐 Environment 全部接口与 BizScope Import 的 DataScope 校验、删域时对孤儿环境的拦截，以及修复翻页双请求与页级统计误导。覆盖新装 seed 与已有数据库升级，并同步路由高亮、角色菜单、i18n、smoke。

### Out

- 共享菜单展开算法、业务域和环境数据模型重建。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-grok-ux-bizscope/summary.md`
- `.harness/evidence/2026-12-04-ops-grok-ux-bizscope/commands.json`
- `.harness/evidence/2026-12-04-ops-grok-ux-bizscope/review.md`

### Modify

- `backend/modules/business/bizscope/module.go`
- `frontend/src/modules/business/bizscope/index.ts`
- `frontend/src/modules/business/bizscope/BizScopeDetail.tsx`
- `frontend/src/modules/business/bizscope/BizScopeList.tsx`
- 按任务范围同步该业务模块的 seed、权限、locale、测试与验收文档。

### Do Not Touch

- Base 锁定快照的共享产品源码（变更由 Base 承接）
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 覆盖 Grok 报告 UX-01、UX-02。以 [开发计划](../2026-12-04-ops-grok-ux-remediation/plan.md)的基线和共同验收为准，开工先核对现有能力与候选差异。
- 先按 `impeccable` 与 Ops DESIGN 核过操作路径、状态和页面结构，收口用浏览器渲染复验。

### Source References

- `docs/reviews/pantheon-ops-grok审查文档.md`
- `backend/modules/business/bizscope/module.go`
- `frontend/src/modules/business/bizscope/index.ts`
- `frontend/src/modules/business/bizscope/BizScopeDetail.tsx`
- `frontend/src/modules/business/bizscope/BizScopeList.tsx`

## Verification Plan

- 仓库根运行 `npm run check:harness-permission-contract`，前端运行 `npm run check:menu-contract`；补业务域侧栏、深链、权限与 seed 升级的定向 smoke；后端运行 `go test ./modules/business/bizscope/...`。

### Acceptance Criteria

- 首次展开、直达列表和详情、刷新、前进/后退均高亮唯一目标项；在新装和已有角色菜单中看不到独立的全局绑定与环境项。
- 在两个有权业务域之间切换后，绑定和环境操作只作用于当前域。只读、受限角色按原权限查看或拒绝操作，旧深链也遵守相同约束。
- 列表分类文案与域内环境实体明确区分，旧分类筛选结果保持一致，窄屏和键盘可进入详情区块并返回列表。

## Linkage

- Task ID: 2026-12-04-ops-grok-ux-bizscope
- Task Manifest: .harness/tasks/2026-12-04-ops-grok-ux-bizscope/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-grok-ux-bizscope/
- Review File: .harness/evidence/2026-12-04-ops-grok-ux-bizscope/review.md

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
