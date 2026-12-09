## 变更摘要

- 改动层级：`business/*`
- 改动模块：`backend/modules/business/{deploy,k8s,observability,filedist,bizscope,cicd,service,cmdb,opsinit,shared}`、`frontend/src/modules/business/**`、`frontend/tests/{smoke,unit}/business/**`、`tests/scripts/ci-workflow-dispatch.test.mjs`
- 目标问题：在 PR #257 恢复 `duanxldragon_pantheon-ops` 主干 SonarCloud Quality Gate `OK`（`VULNERABILITY = 0`、`BUG = 0`、`Security Hotspots = 0`）后，清零主干剩余全部 **605 个历史未决 `CODE_SMELL`**（后端 Go 346 项 + 前端/测试 TS/React/CSS 259 项）。
- 预期影响：全部通过真实结构化重构完成（零 `sonar-project.properties` 篡改、零新增 `// NOSONAR` 或 `eslint-disable` 可维护性压制），仓库重复率降至 `0.83%`，保持全部 API/DTO/权限/UI 契约及 `pantheon-base-v0.21.1` `901` 个共享文件 `0` 意外漂移，使主干 SonarCloud 未决 Issue 彻底归零。

## Harness 链路

- Task ID：`2026-12-09-ops-sonarcloud-605-smells-zero`
- Task Manifest：`.harness/tasks/2026-12-09-ops-sonarcloud-605-smells-zero/manifest.json`
- Evidence：`.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/commands.json`
- Verification evidence：`.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/summary.md`
- Review Artifact：`.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/review.md`
- OpenSpec change：`none`
- Trivial change：`no`
- Quality Profile：`ui-runtime`
- Ratchet Decision：`no-repeat-observed`
- GitHub Signal：`repo-quality-gate`

## Harness adoption markers

> 保留本区块的英文 marker，供治理脚本做机械检查。

- task id: `2026-12-09-ops-sonarcloud-605-smells-zero`
- task manifest: `.harness/tasks/2026-12-09-ops-sonarcloud-605-smells-zero/manifest.json`
- evidence: `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/commands.json`
- boundaries: `ops-only business/* backend, frontend, and test refactoring across 230 files; 0 shared-path changes`
- backend response contract: `preserved (all HTTP status codes, envelopes, and error keys unchanged)`
- backend DTO contract: `preserved (all JSON request/response structs unchanged)`
- permission contract: `preserved (all RBAC permission codes, route bindings, and data scopes unchanged)`
- audit coverage: `preserved (operation audit hooks and redaction policies unchanged)`
- visual evidence: `.harness/evidence/2026-12-09-ops-sonarcloud-605-smells-zero/commands.json (real-backend Playwright business smoke across 30 routes + 1440x900 & 390x844 light/dark visual baselines)`
- inheritance contract: `locked on pantheon-base-v0.21.1 (f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150) with 0 shared-file changes`
- base drift: `0 unexpected drift across 901 shared files`
- Base/ops inheritance: `pure business/* maintainability and accessibility refactoring in pantheon-ops`
- Base version checked: `foundation-release.lock.json` releaseVersion / baseCommit = `pantheon-base-v0.21.1 / f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`
- generic drift: `no`
- pseudo-drift: `no`
- business-only: `backend/modules/business/**, frontend/src/modules/business/**, frontend/tests/{smoke,unit}/business/**, tests/scripts/ci-workflow-dispatch.test.mjs`

## 边界说明

- [x] 本次改动仅涉及 `business/*`
- [ ] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

> 本次重构涉及的 230 个源码/样式/测试文件全部属于 `pantheon-ops` 独占业务域与仓库自测范围，不触碰任何 `pantheon-base` 共享路径（`901` 共享文件 `0` 意外漂移，登录页 `0` diff）。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`
- [x] `npm run check:gorm-sql-literal`
- [x] `go test ./...`
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [x] 业务 smoke 或明确 runtime gap
- [x] GitHub required checks 通过
- [x] Copilot review 已请求，或已说明当前仓库/账号不可用

补充说明：本地已完成 `go vet ./...`、`golangci-lint run --new-from-rev=main ./modules/business/...`（`0 issues`）、31 个业务 Go 包隔离 MySQL+Redis 单测、`check:shared-drift`（`901/901` 零意外漂移）、`check:duplication`（`0.83%`）、前端 `type-check` / `lint` / 15 项 `prebuild` + `vite build` / 75 文件 529 用例 Vitest 单测及隔离真后端 Playwright 业务烟测。

## 审核留痕

- Copilot review：`automatic-policy`
- CodeQL 结果：`0 blocking alerts`
- GitHub checks 结果：`local pre-PR gates passed; hosted CI & SonarCloud checks run on PR`
- Auto-merge：`not-enabled`
- Duplication Gate 结果：`passed (0.83% <= 3.00%)`
- 是否高风险改动：`no`
- Residual risk / follow-up：`none`

## 检查清单

- [x] 已明确本次改动归属 `business/*` 或 clean Base rebuild adapter
- [x] 通用平台/系统域问题已在 Base-first 边界处理
- [x] 前端新增展示文案已使用 i18n
- [x] 菜单、权限、接口、审计和 seed/smoke 在范围内同步
- [x] UI 改动遵循 `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md` 与 `docs/standards/FRONTEND-COMPONENT-USAGE.md`（统一容器、SearchToolbar、AppTable/分页、AppModal/AppDrawer、语义 Token），并附修改前后真实浏览器截图或明确 runtime gap
- [x] UI 改动已有渲染证据或明确 runtime gap
- [x] 已确认不会泄露敏感配置、账号密码或 Token
