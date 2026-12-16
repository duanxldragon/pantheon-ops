## 变更摘要

- 改动层级：business/*（消费官方 Foundation v0.26.1；不修改系统域/业务 API/权限契约）
- 改动模块：`frontend/src/i18n/resources/business/*.ts`、`foundation-release.lock.json`、`VERSION`、`frontend/src/core/theme/tokens/**`、`frontend/scripts/check-contrast.mjs`、`docs/PROJECT_INHERITANCE*.md`、任务/证据文档
- 目标问题：关闭 v0.26.0 验收中保留的 Ops 既有例外（K8s smoke 因 `operations.k8s.pod.menu` 原始 key 缺失的 13 例失败），同步消费官方 `pantheon-base-v0.26.1`（可访问状态语义色与 hard-blocking 对比度门禁、刷新 `theme-baseline` 登录快照）
- 预期影响：5 语言补齐 `common.copy` 翻译；清理本地 DB 中未合并分支遗留的过期 `system_menu` 行（id 349，`/business/k8s/pod`）及 1 条角色关联；Ops `VERSION=0.26.1`、shared Token/对比度门禁/继承锚点同步；无后端/API/权限/菜单/i18n 契约行为改动（仅缺失展示翻译 key）

## Harness 链路

- Task ID：2026-12-17-ops-v0261-exception-closure-and-consume
- Task Manifest：.harness/tasks/2026-12-17-ops-v0261-exception-closure-and-consume/manifest.json
- Evidence：.harness/evidence/2026-12-17-ops-v0261-exception-closure-and-consume/commands.json
- Verification evidence：.harness/evidence/2026-12-17-ops-v0261-exception-closure-and-consume/summary.md
- Review Artifact：.harness/evidence/2026-12-17-ops-v0261-exception-closure-and-consume/review.md
- OpenSpec change：none
- Trivial change：no
- Quality Profile：ci-workflow
- Ratchet Decision：gate-updated
- GitHub Signal：repo-quality-gate

## Harness adoption markers

- task id: 2026-12-17-ops-v0261-exception-closure-and-consume
- task manifest: .harness/tasks/2026-12-17-ops-v0261-exception-closure-and-consume/manifest.json
- evidence: .harness/evidence/2026-12-17-ops-v0261-exception-closure-and-consume/commands.json
- boundaries: business/* missing common.copy translations + local DB stale menu cleanup + official Base v0.26.1 shared snapshot consumption; no API/permission/menu/seed/runtime behavior changes
- backend response contract: unchanged
- backend DTO contract: unchanged
- permission contract: unchanged
- audit coverage: unchanged
- visual evidence: inherited Base v0.26.1 accessible status colors + hard blocking contrast gate (120 PASS / 0 advisory); 4 refreshed login snapshots verified 4/4 in Base; Ops K8s smoke 20/20 passed; prior real-data UI regression 255 PNG evidence retained
- inheritance contract: `npm run check:inheritance-contract` PASS (0 findings / 0 warnings)
- base drift: `check:shared-drift` live and clean overlay PASS (959 shared / 949 identical / 10 allowlisted drift / 459 business-overlay skipped / 36 derived business migrations verified)
- Base/ops inheritance: Base-first; official pantheon-base-v0.26.1 locked with four verified assets; 10 Ops allowed-drift overlay files preserved
- Base version checked: `foundation-release.lock.json` releaseVersion `pantheon-base-v0.26.1` / baseCommit `bb295111d4b20337fbd1b4d4376b6f95978bb8a8`
- generic drift: handled in `pantheon-base` first (yes)
- pseudo-drift: excluded as line-count or formatting noise without contract break (no)
- business-only: yes (Ops business locale key + local DB stale data cleanup; Base shared release consumed via official lock)

## 边界说明

- [x] 本次改动仅涉及 `business/*`（5 语言缺失 `common.copy` 翻译、本地 DB 过期数据清理）并包含官方 Base v0.26.1 消费
- [x] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

Base 与 Ops 职责：Base 拥有 Token/Theme/共享门禁与发布；本次 Base `pantheon-base-v0.26.1` 已发布（PR #578 合并 `bb295111...`，四资产 SHA-256 校验，SonarCloud main QG OK / unresolved 0），Ops 通过官方 `fetch:base-release` 锁定并重建 clean overlay（5608 owned / 62 generated），保留 10 个 allowed-drift overlay 文件。Ops 仅补齐 5 语言业务 `common.copy` 翻译（同时写入追踪源 `frontend/src/modules/business/v12locales/*.json` 并重新生成 fallback，确保 clean rebuild 保留），并清理本地 DB 中来自未合并分支 `codex/o06-k8s-workload` 的过期 `system_menu` 行（id 349，`/business/k8s/pod`）及 1 条角色关联；当前 main 无该路由/seed，未引入死路由、伪翻译、迁移或后端/权限/menu 契约改动。原 `operations.k8s.pod.menu` 原始 key 由清理后消除，K8s smoke 20/20 通过。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`（54 路径 / 61/61）
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`
- [x] `npm run check:gorm-sql-literal`
- [x] `go test ./...`（Windows MinGW `CGO_ENABLED=1 go test -race ./...` PASS）
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [x] 业务 smoke：`test:smoke:business:k8s` 20/20 PASS（1.7m）；其余 smoke 结论保持不变并保留原有证据
- [ ] GitHub required checks 通过（PR 创建后等待 CI 并回填）
- [x] Copilot review：unavailable（当前仓库/账号未启用自动 Copilot review；使用独立只读 reviewer subagent 完成 L2 独立审查并记录 `review.md`）

补充说明：

- `npm run fetch:base-release -- --release pantheon-base-v0.26.1` PASS，锁定 Base commit `bb295111d4b20337fbd1b4d4376b6f95978bb8a8`（tag object `cb225c293ec768419810f5799e33a26489107feb`），bundle SHA-256 `8d9184e297269bdd08ab19659f73b52f0477132ec150a353dc4eb2f7046a219a`，`repo.tar` SHA-256 `57445ed1f6f2f1ef459179a508b437ffcb011a71e42f741ccf58820d4b6538cb`。
- Frontend：`tokens:check`、`check:contrast`（120 项 hard PASS / 0 advisory）、strict `check:design-tokens`、`check:frontend-architecture`（905 files / 451 TS/TSX）、`check:ui-contract`（0/535）、`type-check`、`lint`、`build`、`test:unit`（78 files / 538 tests）全部 PASS。
- 跨仓库：shared drift live+clean 959/949/10/459/36；`check:business-overlay` 54 路径；`test:business-overlay` 61/61；`check:inheritance-contract` 0 findings；`check:shared-design-contract`（764/190 / lock v0.26.1）与 4/4 测试；clean overlay rebuild 5608 owned / 62 generated；`.business-overlay-report.json` 从最终工作树刷新并校验 all owned-file SHA-256 0 missing/mismatch。
- Root：`check:structure` 7245 tracked / 0 findings；`check:encoding` 5733 / 0；`check:docs-frontmatter` 602 docs；`check:task-packet`、`check:evidence`、`check:review --strict` PASS；method consumption `--allow-descendant` 1.5.0 / 7 policies 验证通过（未改 pin）。
- 独立只读 reviewer subagent 审查记录于 `review.md`。

## 审核留痕

- Copilot review：unavailable（独立只读 subagent reviewer 已完成 L2 审查）
- CodeQL 结果：待 PR 创建后由 Security Gates 运行确认
- GitHub checks 结果：待 PR 创建后运行并回填
- Auto-merge：not-enabled
- Duplication Gate 结果：待 PR CI 确认
- 是否高风险改动：no（仅缺失展示翻译 key、本地 DB 过期数据清理与官方共享快照消费）
- Residual risk / follow-up：本地 DB 无真实 K8s/ArgoCD/Observability 数据源（沿用既有稳定 route mock 并在 manifest 逐页标注）；非必需外部 `Automate Solo PR` 缺 `RELEASE_GATE_TOKEN` 沿用既有非阻断红灯；K8s smoke 期间存在既有非阻断 `ServiceWriteFeedback` React key console warning，未影响断言且不在本次范围。

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n（补齐 `common.copy` 5 语言翻译，无其他新文案）
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步（无契约改动；本地 DB 过期数据清理有证据）
- [x] UI 改动遵循既有 Design System 语义 Token；继承 Base v0.26.1 可访问状态色与 hard-blocking 对比度门禁，渲染证据沿用/补充既有回归证据
- [x] UI 改动已有渲染证据或明确 runtime gap（继承 Base 登录快照 4/4 验证；既有 Ops 255 张 UI 回归截图保留）
- [x] 已确认不会泄露敏感配置、账号密码或 Token
