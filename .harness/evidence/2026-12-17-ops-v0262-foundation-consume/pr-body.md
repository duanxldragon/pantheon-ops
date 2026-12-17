## 改动摘要

- 改动层级：`business/*`（消费官方 Foundation v0.26.2 + Ops overlay/继承锚点，无业务 API/权限/UI/i18n/迁移行为变更）
- 改动模块：`foundation-release.lock.json`、`VERSION`、`business-overlay.json`、`docs/PROJECT_INHERITANCE*.md`、`frontend/tests/smoke/business/helpers/live-env.ts`（move）+ 两处 live spec import、Security Gates 最终验收补充、任务/证据文档
- 目标问题：完成 Security Gates 共享依赖/共享测试的 Base-first 同步回收，在 Ops 消费官方 `pantheon-base-v0.26.2`，消除 Ops-only live helper 的 shared drift
- 预期影响：锁定严格 Security Gates 共享脚本/测试与安全依赖版本（Go 1.26.12、`x/net v0.64.0`、`x/crypto v0.60.0`、`semver 6.3.2/7.8.6`）；保留 Ops `.github/workflows/security.yml` overlay 与 `github.com/pkg/sftp v1.13.13`；无业务产品行为变更，无数据库/菜单/权限/i18n 变更

## Harness 链路

- Task ID：2026-12-17-ops-v0262-foundation-consume
- Task Manifest：.harness/tasks/2026-12-17-ops-v0262-foundation-consume/manifest.json
- Evidence：.harness/evidence/2026-12-17-ops-v0262-foundation-consume/commands.json
- Verification evidence：.harness/evidence/2026-12-17-ops-v0262-foundation-consume/summary.md
- Review Artifact：.harness/evidence/2026-12-17-ops-v0262-foundation-consume/review.md
- OpenSpec change：none
- Trivial change：no
- Quality Profile：ci-workflow
- Ratchet Decision：gate-updated
- GitHub Signal：repo-quality-gate

## Harness adoption markers

- task id: 2026-12-17-ops-v0262-foundation-consume
- task manifest: .harness/tasks/2026-12-17-ops-v0262-foundation-consume/manifest.json
- evidence: .harness/evidence/2026-12-17-ops-v0262-foundation-consume/commands.json
- boundaries: business/* consumption of official Base release; Ops-only live smoke helper moved under business overlay path; no Base edits from Ops; no product API/UI/i18n/migration behavior changes
- backend response contract: unchanged
- backend DTO contract: unchanged
- permission contract: unchanged
- audit coverage: unchanged
- visual evidence: not applicable (no UI changes); inherited Base v0.26.2 shared files locked and frontend type-check/lint/build/unit all PASS
- inheritance contract: `npm run check:inheritance-contract` PASS (0 findings / 0 warnings)
- base drift: live and clean overlay `check:shared-drift` PASS (959 shared / 949 identical / 10 allowlisted drift / 459 business-overlay skipped / 36 derived business migrations verified)
- Base/ops inheritance: Base-first; official pantheon-base-v0.26.2 locked with four verified assets; Ops security workflow and business Go dependency overlay preserved
- Base version checked: `foundation-release.lock.json` releaseVersion `pantheon-base-v0.26.2` / baseCommit `be15c0750a9b67f95ffe5a4588104abbfd7c285b`
- generic drift: handled in `pantheon-base` first (yes)
- pseudo-drift: excluded as line-count or formatting noise without contract break (no)
- business-only: no (ops consumes official Foundation release and moves an Ops-only test helper into the declared business overlay path)

## 边界说明

- [x] 本次改动不涉及业务产品 `business/*` 行为变更（仅业务 live smoke helper 路径归位、overlay清单与继承锁文件）
- [x] 本次改动涉及 Base 重建，先说明 Base-first 边界和 business overlay 处理

Base PR #580 已合并 `be15c0750a9b67f95ffe5a4588104abbfd7c285b` 并发布不可变 Foundation release `pantheon-base-v0.26.2`（Release Gate `50059958174` / Full Smoke `50059958343` / Foundation Release Cut `50063109792` success；bundle SHA-256 `668307048d6a4a8c86ff40c07c31b6622862ccab3e1b08554c24f5d32af1776c`，repo.tar SHA-256 `08f4f5493eb59688e4deb0a267aeb096e34c9683223320cf526b1135e8283fb6`，tag object `72d263845657ff9016547bf7d87b181daf865a74`）。Ops 通过官方 `fetch:base-release -- --release pantheon-base-v0.26.2` 锁定并同步；从 HEAD 恢复 10 个既有 allowed-drift overlay 文件，保留 `.github/workflows/security.yml` 与 `sftp v1.13.13`。原 `frontend/tests/smoke/helpers/live-env.ts` 仅服务 Ops 业务 live smoke，迁入 `frontend/tests/smoke/business/helpers/` 并加入 `businessPaths`，clean rebuild 同步包含，live 与 clean drift 均 0 漂移。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`（55 declared paths / 61/61）
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`（未改 UI；由 CI 确认）
- [x] `npm run check:gorm-sql-literal`（未改 SQL；由 CI 确认）
- [x] `go test ./...`（Windows MinGW `CGO_ENABLED=1 go test -race ./...` PASS，exit 0）
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`（并 `test:unit` 78 files / 538 tests PASS）
- [x] 业务 smoke 非本次范围，无 runtime gap（无产品/运行时变更；live helper 仅路径迁移且 type-check 通过）
- [ ] GitHub required checks 通过（PR 已开，等待本次 CI 结果）
- [x] Copilot review：unavailable（当前仓库/账号未触发自动 Copilot review；使用独立只读 reviewer subagent 完成 L2 审查并记录 `review.md`）

补充说明：

- `fetch:base-release` PASS，锁定 Base commit `be15c0750a9b67f95ffe5a4588104abbfd7c285b`；clean rebuild 5629 owned / 62 generated；live/clean `check:shared-drift` 均 PASS 959/949/10/459/36。
- 共享安全测试 17/17 PASS；`check:shared-design-contract` PASS（767 files / 190 business / lock v0.26.2）+ 4/4；`check:inheritance-contract` 0 findings；`check:structure` 7276 tracked / 0；`check:encoding` 5760 / 0；`check:docs-frontmatter` 610 docs；method consumption `--allow-descendant` 1.5.0 / 7 policies PASS。
- `.business-overlay-report.json` 按最终工作树刷新并校验全部 owned-file SHA-256（0 missing/mismatch）。

## 审查结果

- Copilot review：unavailable（使用独立只读 subagent reviewer 完成 L2 审查）
- CodeQL 结果：由 PR 触发的 Security Gates / CodeQL 确认
- GitHub checks 结果：由 PR 触发后更新
- Auto-merge：not-enabled
- Duplication Gate 结果：由 PR CI 确认
- 是否高风险改动：no（release lock + overlay helper path + docs/evidence）
- Residual risk / follow-up：非 required 外部 `Automate Solo PR` 依赖仓库 `RELEASE_GATE_TOKEN`；当前环境无真实 K8s/Prometheus live smoke 凭据调用需求，本次未改动业务运行时。

## 检查清单

- [x] 已确认本次改动不向 `business/*` 添加 clean Base rebuild adapter 之外的通用逻辑
- [x] 通过平台/系统域能力优先和 Base-first 边界处理
- [x] 前端展示文案使用 i18n（本次无展示文案改动）
- [x] 菜单/权限/接口/设计/seed/smoke 不在本次同步范围，未新增契约不一致
- [x] UI 改动遵循设计标准（本次无 UI 改动）
- [x] UI 改动有渲染证据或明确 runtime gap（不适用，无 UI 改动）
- [x] 已确认不泄露数据库密码、账号、API Token
