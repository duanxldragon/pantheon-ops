## 变更摘要

- 改动层级：business/*（Ops 验收证据与跨仓库最终验收文档，不改产品源码/行为）
- 改动模块：Ops UI 回归证据与任务收口（`.harness/evidence/2026-12-17-ops-ui-regression/**`、task packet/manifest、STATUS/TASK_INDEX、overlay report）
- 目标问题：按任务书阶段 4 对 Base v0.26.0 与 Ops 消费后的 17 个核心页面执行真实数据/结构等价稳定数据 8 状态、Light/Dark、4 视口 UI 回归，验证关键交互与 smoke，保留治理前后截图，并完成跨仓库最终验收报告。
- 预期影响：无产品源码/运行行为变更；仅新增可复现采集脚本、255 张截图 + manifest、smoke/gate 证据、任务 closure 与验收结论。

## Harness 链路

- Task ID：2026-12-17-ops-ui-regression
- Task Manifest：.harness/tasks/2026-12-17-ops-ui-regression/manifest.json
- Evidence：.harness/evidence/2026-12-17-ops-ui-regression/commands.json
- Verification evidence：.harness/evidence/2026-12-17-ops-ui-regression/summary.md
- Review Artifact：.harness/evidence/2026-12-17-ops-ui-regression/review.md
- OpenSpec change：none
- Trivial change：no
- Quality Profile：ui-runtime
- Ratchet Decision：no-repeat-observed
- GitHub Signal：runtime-evidence-gate

## Harness adoption markers

- task id: 2026-12-17-ops-ui-regression
- task manifest: .harness/tasks/2026-12-17-ops-ui-regression/manifest.json
- evidence: .harness/evidence/2026-12-17-ops-ui-regression/commands.json
- boundaries: evidence/verification/docs closure only; no product source/API/permission/menu/i18n/database/audit changes
- backend response contract: unchanged (no backend source changes)
- backend DTO contract: unchanged (no backend source changes)
- permission contract: unchanged (permissions exercised read-only/real backend smoke)
- audit coverage: unchanged (no audited write path changes)
- visual evidence: 17 pages x 8 states x Light/Dark x 4 viewports = 255 PNG + manifest.json + capture.spec.ts under .harness/evidence/2026-12-17-ops-ui-regression/screenshots; pre-migration Phase 7 48 PNG preserved and compared; Base 32+16 render evidence retained
- inheritance contract: `npm run check:inheritance-contract` PASS (0 findings / 0 warnings); `check:shared-design-contract` PASS (764 files / 190 business files)
- base drift: live/clean shared drift unchanged 959 shared / 949 identical / 10 allowlisted drift / 459 skipped / 36 migrations
- Base/ops inheritance: consumes merged Base v0.26.0 via Ops PR #278 merge `a0e6dceb4cb572a322909ce6950963f3b50b5e87`
- Base version checked: `foundation-release.lock.json` releaseVersion `pantheon-base-v0.26.0` / baseCommit `0845e088589d51a555055302480b9f8f1e220be8`
- generic drift: handled in `pantheon-base` first (not-applicable this task)
- pseudo-drift: excluded as line-count or formatting noise without contract break (no)
- business-only: yes (Ops evidence/docs only)

## 边界说明

- [x] 本次改动仅涉及 `business/*`（Ops 验收证据/文档；无产品源码）
- [ ] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

本 PR 不修改 Ops 产品源码、Base 仓库/发布资产/历史 tag；仅新增 17 页真实/结构等价稳定数据截图矩阵与 smoke/gate 证据，并在 Base 侧独立提交 6 份最终交付报告（`pantheon-base/docs/reports/frontend-directory-governance/`）。本地缺少 K8s/ArgoCD/Observability 种子数据，按任务书允许使用覆盖真实 DTO 结构的稳定 route mock 并逐页标注；CMDB/Deploy/Base/Service Catalog（API 临时种子后清理）使用真实后端数据。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`（54 路径 PASS；61/61 测试通过）
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`（0 blocking findings）
- [x] `npm run check:gorm-sql-literal`（无后端源码变更，沿用已通过）
- [x] `CD backend && go test ./...` / CGO `-race`（无后端源码变更，PR #278 CI Backend Tests 通过）
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`（无前端源码变更，PR #278 CI Frontend Contract 通过）
- [x] 业务 smoke：CMDB 10/10 PASS、Service 22/22 PASS、Observability 5/5 PASS、Platform Contracts 21/21 PASS；K8s smoke 7 passed / 13 failed 全部为既有 Ops zh-CN 缺失 key `operations.k8s.pod.menu`（迁移前 `e4ad51e1` 已存在，Phase 7 前置截图可见），在 evidence/summary/Base 验收报告中显式登记，非本次治理回归
- [ ] GitHub required checks 通过（PR 创建后由 CI 验证并记录）
- [x] Copilot review：unavailable（使用独立只读 reviewer subagent 完成 L2 审查并写入 `review.md`）

补充说明：

- UI 回归矩阵：`npx playwright test tests/__ui_regression_capture_v2.spec.ts --config playwright.config.ts --reporter=line` → 1 passed (18.8m)，17 pages × 8 states × Light/Dark × 4 viewports = 255 records / 255 PNG；`failures=[]`、`overflowX>1=0`、`pageErrors=0`、`consoleErrors=0`，主题/模式解析全部 `light|dark` + `indigo` 匹配。
- 关键交互：ArgoCD 详情“资源树 (7)”拓扑流程图、Prometheus `up` 指标查询 3 系列 Range 趋势图、Loki 日志查询 20 命中直方图 + 表格；Service Catalog 通过真实 API 创建应用/服务并清理（修正旧遗留种子后重新采集一次）。
- 前后对照：Phase 7 48 PNG 与最终 255 PNG 在 1440×900 Light/Dark 下对比 12 对页面；差异 5.72%–21.69% 来自数据时点/刷新与针对性补齐正常态（治理前 Service Catalog 加载骨架、Observability 403、K8s 空提示），详见 Base `visual-regression-report.md`。
- 门禁：`check:shared-design-contract`（764 files/190 business files）、`test:shared-design-contract` 4/4、`check:inheritance-contract` 0 findings/0 warnings、`check:encoding` 5733 files/0 findings、`check:docs-frontmatter` 600 docs、`check:business-overlay` 54 paths 全绿；Base docs/task/evidence/review 检查全绿。
- 显式例外：既有 Ops i18n key `operations.k8s.pod.menu` 缺失（非本次回归，后续清理）；Base 36 条 status 色对比度 advisory（截止 2027-03-31）与 stale `theme-baseline` 快照；非必需外部 `Automate Solo PR` 因缺失 `RELEASE_GATE_TOKEN` 既有失败。

## 审核留痕

- Copilot review：unavailable（独立只读 reviewer subagent 已完成审查并复审通过）
- CodeQL 结果：由 Security Gates workflow 验证（本 PR 无产品源码变更）
- GitHub checks 结果：PR 创建后由 required checks（Quality Gates / Security Gates / Unit Tests / CI Summary）验证；本地完整证据与门禁已通过
- Auto-merge：not-enabled
- Duplication Gate 结果：待 PR CI（无源码/仅证据与文档）
- 是否高风险改动：no（证据/验收/文档 only）
- Residual risk / follow-up：K8s smoke 既有 i18n key 缺口与 Base 历史对比度/stale baseline 例外保留并登记；无本次治理引入的阻塞项。

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n（无产品源码/文案改动）
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步（无产品行为变更）
- [x] UI 改动遵循 `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`（无 UI 源码改动，仅真实数据回归取证）
- [x] UI 改动已有渲染证据或明确 runtime gap（255 张真实/结构等价数据截图 + manifest；缺少本地数据的 5 页稳定 mock 已逐页标注）
- [x] 已确认不会泄露敏感配置、账号密码或 Token
