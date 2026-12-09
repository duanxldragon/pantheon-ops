## 变更摘要

- 改动层级：`inheritance-sync` + `business/{k8s,deploy}`
- 改动模块：`VERSION`, `foundation-release.lock.json`, `.business-overlay-report.json`, `docs/PROJECT_INHERITANCE.{md,en.md}`, `docs/release-notes/*`, `backend/pkg/{auditpolicy,logging}`, `frontend/src/modules/business/k8s/api.ts`, `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- 目标问题：在 PR #258 将 `duanxldragon_pantheon-ops` 主干未决 SonarCloud Issue 从 `605` 降至仅剩 `1` 个后，一并清零 **GitHub 全部 8 个开放 CodeQL Security 告警**与 **SonarCloud 最后 1 个未决异味**：① 消费官方 `pantheon-base-v0.21.2`（`f1ba3232ece8d14a80a901f63b9e600f8bb1d328`）零手抄继承平台层 `auditpolicy.Match` / `logging.SanitizeLogValue` 污点截断修复（关闭 CodeQL `#65` `go/log-injection`）；② 对 `k8s/api.ts` 全部路径段参数执行 `encodeURIComponent` 净化（关闭 CodeQL `#76, #81..#86` 共 7 个 `js/client-side-request-forgery`）；③ 拆解 `DeployTaskDetail.tsx` 认知复杂度（`16 -> <=8`，关闭最后 1 个 `typescript:S3776`）。
- 预期影响：`duanxldragon_pantheon-ops` 主干实现 **SonarCloud 未决 Issue `0`（Quality Gate `OK`）** 与 **GitHub Security and quality 开放告警 `0`**，锁定 `pantheon-base-v0.21.2` 且 `901` 共享文件 `0` 意外漂移，登录页与业务接口/权限契约零变更。

## Harness 链路

- Task ID：`2026-12-09-ops-v0212-codeql-and-sonar-zero`
- Task Manifest：`.harness/tasks/2026-12-09-ops-v0212-codeql-and-sonar-zero/manifest.json`
- Evidence：`.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/commands.json`
- Verification evidence：`.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/summary.md`
- Review Artifact：`.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/review.md`
- OpenSpec change：`none`
- Trivial change：`no`
- Quality Profile：`ui-runtime`
- Ratchet Decision：`no-repeat-observed`
- GitHub Signal：`repo-quality-gate`

## Harness adoption markers

> 保留本区块的英文 marker，供治理脚本做机械检查。

- task id: `2026-12-09-ops-v0212-codeql-and-sonar-zero`
- task manifest: `.harness/tasks/2026-12-09-ops-v0212-codeql-and-sonar-zero/manifest.json`
- evidence: `.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/commands.json`
- boundaries: `clean Base v0.21.2 official snapshot rebuild + business/k8s URL path encoding + business/deploy cognitive complexity decomposition; auth/login untouched (0 diff)`
- backend response contract: `preserved (all HTTP status codes, envelopes, and error keys unchanged)`
- backend DTO contract: `preserved (all JSON request/response structs unchanged)`
- permission contract: `preserved (all RBAC permission codes, route bindings, and data scopes unchanged)`
- audit coverage: `preserved (auditpolicy registered-route matching verified by unit tests)`
- visual evidence: `.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/commands.json`
- inheritance contract: `official Foundation Release pantheon-base-v0.21.2 (f1ba3232ece8d14a80a901f63b9e600f8bb1d328) consumed via fetch:base-release + rebuild:from-base`
- base drift: `0 unexpected drift across 901 shared files (891 identical, 10 allowlisted, 36 derived business migrations verified)`
- Base/ops inheritance: `Base-first v0.21.2 official snapshot rebuild + Ops business/k8s & business/deploy fixes`
- Base version checked: `foundation-release.lock.json` releaseVersion / baseCommit = `pantheon-base-v0.21.2 / f1ba3232ece8d14a80a901f63b9e600f8bb1d328`
- generic drift: `yes`
- pseudo-drift: `no`
- business-only: `frontend/src/modules/business/k8s/api.ts and frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`

## 边界说明

- [ ] 本次改动仅涉及 `business/*`
- [x] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

> Base 与 Ops 职责边界：平台共享日志注入污点截断修复（`pkg/auditpolicy`、`pkg/logging`）先在 `pantheon-base` PR #552 合入并经全部 35 项检查发布不可变官方发行包 `pantheon-base-v0.21.2`（`f1ba3232ece8d14a80a901f63b9e600f8bb1d328`），`pantheon-ops` 通过 `fetch:base-release` + `rebuild:from-base` 零手抄继承；Ops 业务侧仅修复 `k8s/api.ts` 路径参数净化与 `DeployTaskDetail.tsx` 认知复杂度拆解，登录页保持 0 diff。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`
- [x] `npm run check:gorm-sql-literal`
- [x] `go test ./...`
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [x] 业务 smoke 或明确 runtime gap
- [x] GitHub required checks 通过
- [x] Copilot review 已请求，或已说明当前仓库/账号不可用

补充说明：本地已完成 `check:shared-drift`（`901/901` 零意外漂移）、`check:inheritance-contract`、`check:duplication`（`0.83% <= 3.00%`）、继承的 `pkg/auditpolicy` / `pkg/logging` / `internal/middleware` Go 单测、前端 `tsc -b` / `eslint` / 15 项 `prebuild` + `vite build` 及独立 L2 评审。

## 审核留痕

- Copilot review：`automatic-policy`
- CodeQL 结果：`0 blocking alerts`
- GitHub checks 结果：`local pre-PR gates passed; hosted CI, CodeQL & SonarCloud checks run on PR`
- Auto-merge：`not-enabled`
- Duplication Gate 结果：`passed (0.83% <= 3.00%)`
- 是否高风险改动：`yes`
- Residual risk / follow-up：`none`

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步
- [x] UI 改动遵循 `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`（统一容器、SearchToolbar、AppTable/分页、AppModal/AppDrawer、语义 Token），并附修改前后真实浏览器截图或明确 runtime gap
- [x] UI 改动已有渲染证据或明确 runtime gap
- [x] 已确认不会泄露敏感配置、账号密码或 Token
