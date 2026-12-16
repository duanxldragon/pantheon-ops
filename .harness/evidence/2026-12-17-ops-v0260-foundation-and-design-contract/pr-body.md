## 变更摘要

- 改动层级：business/*（消费 Foundation 平台层发布，不改系统域/业务行为）
- 改动模块：继承锁与 Ops 共享设计契约门禁（`foundation-release.lock.json`、`scripts/check-shared-design-contract.mjs`、`business-overlay.json`、`quality.yml`、`docs/PROJECT_INHERITANCE.*`、`frontend/src/modules/business/**` Token 迁移）
- 目标问题：消费官方 `pantheon-base-v0.26.0`（前端目录收敛与 Design System 治理），删除 Ops 旧 `frontend/src/design-system`，清理业务模块历史 Token 别名/字面量颜色，新增 Ops 共享设计契约门禁并接入构建/CI/overlay 链路。
- 预期影响：仅继承同步、目录收敛、Token 别名等价替换与治理门禁增强；不修改业务 API、权限、菜单、i18n、数据库、审计或业务页面行为。

## Harness 链路

- Task ID：2026-12-17-ops-v0260-foundation-and-design-contract
- Task Manifest：.harness/tasks/2026-12-17-ops-v0260-foundation-and-design-contract/manifest.json
- Evidence：.harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/commands.json
- Verification evidence：.harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/summary.md
- Review Artifact：.harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/review.md
- OpenSpec change：none
- Trivial change：no
- Quality Profile：ci-workflow
- Ratchet Decision：gate-updated
- GitHub Signal：repo-quality-gate

## Harness adoption markers

- task id: 2026-12-17-ops-v0260-foundation-and-design-contract
- task manifest: .harness/tasks/2026-12-17-ops-v0260-foundation-and-design-contract/manifest.json
- evidence: .harness/evidence/2026-12-17-ops-v0260-foundation-and-design-contract/commands.json
- boundaries: business/* consumption only; Base owns platform/system shared design source; no business API/DB/permission/menu/i18n/audit changes
- backend response contract: unchanged (no backend source changes)
- backend DTO contract: unchanged (no backend source changes)
- permission contract: unchanged (no permission/menu definitions modified)
- audit coverage: unchanged (no audited write paths modified)
- visual evidence: existing rendered regression evidence retained; full 8-state Light/Dark viewport UI regression is tracked in follow-up Ops PR-5 task
- inheritance contract: `npm run check:inheritance-contract` PASS (0 findings / 0 warnings)
- base drift: `check:shared-drift` live and clean overlay PASS (959 shared / 949 identical / 10 allowlisted drift / 459 business-overlay skipped / 36 derived business migrations verified)
- Base/ops inheritance: Base-first; Ops consumed official pantheon-base-v0.26.0 snapshot and declared Ops-only overlay files
- Base version checked: `foundation-release.lock.json` releaseVersion `pantheon-base-v0.26.0` / baseCommit `0845e088589d51a555055302480b9f8f1e220be8`
- generic drift: handled in `pantheon-base` first (yes)
- pseudo-drift: excluded as line-count or formatting noise without contract break (no)
- business-only: no (inheritance lock + business overlay consumption, Base-first platform fix)

## 边界说明

- [x] 本次改动仅涉及 `business/*`（业务 Token 清理与 Ops overlay）并包含官方 Foundation 消费
- [x] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

Base 与 Ops 职责：`pantheon-base` 拥有 Token/Theme/公共组件与共享治理门禁，本次已发布 `pantheon-base-v0.26.0` 官方四资产；`pantheon-ops` 仅通过官方 `fetch:base-release` 锁定快照、`rebuild:from-base` clear overlay 重建并迁移自身 `frontend/src/modules/business` 12 个文件的 450 处历史 Token 别名/字面量颜色，同步新增 Ops 共享设计契约门禁与 overlay 声明。未修改 Base 仓库/发布资产；未修改 Ops 后端、数据库迁移、权限、菜单、i18n 与审计。visual regression 的完整真实数据 8 状态/多主题多视口矩阵与最终验收报告在后续 PR-5 中完成并留证。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`
- [x] `npm run check:gorm-sql-literal`
- [x] `go test ./...`（及 Windows MinGW `CGO_ENABLED=1 go test -race ./...`）
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [ ] 业务 smoke 或明确 runtime gap（本 PR 不改业务行为；真实数据 UI 回归在 PR-5 执行并记录）
- [ ] GitHub required checks 通过（PR 创建后等待 CI 并回填）
- [x] Copilot review：unavailable（当前仓库/账号未启用自动 Copilot review；已使用独立只读 reviewer subagent 完成 L2 审查并记录 `review.md`）

补充说明：

- `npm run fetch:base-release -- --release pantheon-base-v0.26.0` PASS；lock 提交 Base commit `0845e088589d51a555055302480b9f8f1e220be8`，bundle SHA-256 `df6c407ca901dc7ef7c809ab1823f2d8031daaefe8a01996649a2d4fcdcbfca8`，repo.tar SHA-256 `560b24bbd142be377e9a64a1db4ad6ecd97bf2269516768e3b754733ec2466d2`。
- `npm run rebuild:from-base -- --target .tmp/clean-base-overlay` 重建 5334 文件；clean overlay `check:business-overlay` PASS（54 declared paths）、`check:shared-drift` PASS、`npm run check:business-foundation` PASS；`opsOnlyScripts` 已保留新门禁脚本并加回归测试（rebuild-from-base 15/15）。
- `npm run check:shared-design-contract` PASS（live 764 files / 190 business files；clean overlay 776 files）；`test:shared-design-contract` 4/4 PASS；`check:inheritance-contract` 0 findings / 0 warnings；`check:structure` 6976 tracked files / 0 findings；`check:docs-frontmatter` 600 docs；`check:encoding` 5720 files / 0 findings；`check:checker-wiring` 37 checkers / 36 wired / 1 documented exception / 0 unwired。
- Frontend：`tokens:check`、`check:design-tokens --strict`、`check:frontend-architecture`（905 files / 451 TS/TSX）、`check:contrast`（hard AA + 36 documented advisory）、`check:ui-contract`（0 findings / 535 files）、`type-check`、`lint`、`build`（full prebuild strict gates + Vite）、`test:unit`（78 files / 538 tests）全部 PASS。
- Backend：Windows MinGW `CGO_ENABLED=1 go test -race ./...` PASS。
- `.business-overlay-report.json` 已从 clean rebuild 刷新（baseCommit `0845e088...`，5334 ownedFiles，0 mismatch）；独立只读 reviewer 复审结论 `approved with documented P2 follow-up`，P1/P2 全部关闭，仅保留局部 `primitiveTokens` fallback 耦合 nit。

## 审核留痕

- Copilot review：unavailable（独立只读 subagent reviewer `ses_d803962d6ffeaQSIhwmR5I4WtQ` 已完成两轮审查并复审通过）
- CodeQL 结果：待 PR 创建后由 Security Gates 运行确认
- GitHub checks 结果：待 PR 创建后运行并回填
- Auto-merge：not-enabled
- Duplication Gate 结果：not-applicable
- 是否高风险改动：no（继承同步/门禁/等价 Token 别名清理，无业务行为变更）
- Residual risk / follow-up：继承自 Base 的 `theme-baseline` 历史快照差异与 36 条 status 色对比度 advisory（截止 2027-03-31）保持不变并显式登记；完整真实数据 8 状态 UI 回归与最终验收报告由后续 PR-5 处理。

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n（本 PR 未新增展示文案）
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步（均未变更）
- [x] UI 改动遵循 `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`（仅 Token 别名等价替换，无视觉重设计；真实数据 UI 回归在 PR-5 留证）
- [x] UI 改动已有渲染证据或明确 runtime gap（本 PR 无 UI 重设计；PR-5 提供完整渲染证据）
- [x] 已确认不会泄露敏感配置、账号密码或 Token
