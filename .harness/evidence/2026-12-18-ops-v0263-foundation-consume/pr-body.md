## 改动摘要

- 改动层级：`business/*`（消费官方 Foundation v0.26.3 + Ops 继承锚点，无业务 API/权限/UI/i18n/迁移行为变更）
- 改动模块：`foundation-release.lock.json`、`VERSION`、`docs/PROJECT_INHERITANCE*.md`、共享上传/中间件/设置文件、任务/证据文档、overlay report
- 目标问题：将 `pantheon-ops` 升级到最新正式 Base 版本 `pantheon-base-v0.26.3`，同步上传安全加固与共享壳层修复
- 预期影响：共享上传 fail-closed、上传大小限制、内容签名校验、本地写入原子性与符号链接防护进入 Ops；保留 Ops overlay 与业务配置；无数据库/菜单/权限/i18n 变更

## Harness 链路

- Task ID：2026-12-18-ops-v0263-foundation-consume
- Task Manifest：.harness/tasks/2026-12-18-ops-v0263-foundation-consume/manifest.json
- Evidence：.harness/evidence/2026-12-18-ops-v0263-foundation-consume/commands.json
- Verification evidence：.harness/evidence/2026-12-18-ops-v0263-foundation-consume/summary.md
- Review Artifact：.harness/evidence/2026-12-18-ops-v0263-foundation-consume/review.md
- OpenSpec change：none
- Trivial change：no
- Quality Profile：inheritance-sync
- GitHub Signal：repo-quality-gate

## Harness adoption markers

- task id: 2026-12-18-ops-v0263-foundation-consume
- task manifest: .harness/tasks/2026-12-18-ops-v0263-foundation-consume/manifest.json
- evidence: .harness/evidence/2026-12-18-ops-v0263-foundation-consume/commands.json
- boundaries: business/* consumption of official Base release; no Base edits from Ops; no product API/UI/i18n/migration behavior changes
- backend response contract: unchanged
- backend DTO contract: unchanged
- permission contract: unchanged
- audit coverage: unchanged
- visual evidence: not applicable (no UI changes); inherited Base v0.26.3 shared files locked and frontend type-check/lint/build/unit PASS
- inheritance contract: `npm run check:inheritance-contract` PASS (0 findings / 0 warnings)
- base drift: active and clean overlay `check:shared-drift` PASS (960 shared / 950 identical / 10 allowlisted drift / 462 business-overlay skipped / 36 derived business migrations verified)
- Base/ops inheritance: Base-first; official pantheon-base-v0.26.3 locked with four verified assets; Ops overlay and allowed drift preserved
- Base version checked: `foundation-release.lock.json` releaseVersion `pantheon-base-v0.26.3` / baseCommit `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`
- generic drift: handled in `pantheon-base` first (yes)
- pseudo-drift: excluded as line-count or formatting noise without contract break (no)
- business-only: no (ops consumes official Foundation release and inherits shared files)

## 边界说明

- [x] 本次改动不涉及业务产品 `business/*` 行为变更（仅继承锁文件、共享文件同步、继承文档与任务证据）
- [x] 本次改动涉及 Base 重建，先说明 Base-first 边界和 business overlay 处理

Base PR #592 已合并 `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498` 并发布不可变 Foundation release `pantheon-base-v0.26.3`（Release Gate `50322085746` success；bundle SHA-256 `90a1c6cc0bb8088c926fa5fe5fa57021ce65b6109b658ada1ee195e970c920f7`，repo.tar SHA-256 `cb68da01f5693a4223113e9d72c952dfcbd7db34eb4db720ee4bf010fc986b4e`，tag object `aac0bc52a8887a5e8b9aa9df2986c6ba2c6ac30d`）。Ops 通过官方 `fetch:base-release -- --release pantheon-base-v0.26.3` 锁定并同步 959 个共享文件；从 HEAD 恢复 10 个既有 allowed-drift overlay 文件，保留 Ops overlay 配置。

## 验证记录

- [x] `check:business-overlay && test:business-overlay`（55 declared paths / 61/61）
- [x] `check:shared-drift`（active 与 clean：960/950/10/462/36）
- [x] `check:inheritance-contract`（0 findings / 0 warnings）
- [x] `check:shared-design-contract && test:shared-design-contract`（768 files / 190 business / lock v0.26.3 + 4/4）
- [x] 共享 Security Gates tests（19/19）
- [x] frontend `type-check && lint && build && test:unit`（78 files / 541 tests PASS）
- [x] backend `go test -count=1 ./pkg/upload ./modules/system/config/setting ./internal/middleware && go build ./...` PASS
- [x] `check:structure && check:encoding && check:docs-frontmatter` PASS（7327 / 5788 / 616 docs）
- [ ] GitHub required checks 通过（PR 已开，等待本次 CI 结果）
- [x] 独立只读评审：unavailable（本次未调用独立 reviewer；`review.md` 为主代理验证记录并显式登记）

## 审查结果

- CodeQL / Security Gates / GitHub checks：由 PR 触发后确认
- Duplication Gate：由 PR CI 确认
- 是否高风险改动：no（release lock + shared snapshot sync + inheritance docs/evidence）
- Residual risk / follow-up：完整后端 CGO race 与业务浏览器 smoke 由 PR CI 覆盖；未调用独立只读评审；非 required 外部 `Automate Solo PR` 依赖仓库 `RELEASE_GATE_TOKEN`。

## 检查清单

- [x] 已确认本次改动不向 `business/*` 添加 clean Base rebuild adapter 之外的通用逻辑
- [x] 通过平台/系统域能力优先和 Base-first 边界处理
- [x] 前端展示文案使用 i18n（本次无展示文案改动）
- [x] 菜单/权限/接口/设计/seed/smoke 不在本次同步范围，未新增契约不一致
- [x] UI 改动遵循设计标准（本次无 UI 改动）
- [x] UI 改动有渲染证据或明确 runtime gap（不适用，无 UI 改动）
- [x] 已确认不泄露数据库密码、账号、API Token
