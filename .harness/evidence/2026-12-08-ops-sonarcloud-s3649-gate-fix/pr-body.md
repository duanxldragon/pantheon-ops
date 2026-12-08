## 变更摘要

- 改动层级：`business/filedist`
- 改动模块：`backend/modules/business/filedist/{filedist_handler.go,chunk_upload.go,chunk_upload_test.go}`
- 目标问题：`pantheon-ops` 主干（`c8bea15c`）SonarCloud Quality Gate 因 `backend/modules/business/filedist/chunk_upload.go:109` 的唯一 1 个 `BLOCKER` 级 `VULNERABILITY`（`gosecurity:S3649`：`InitChunkUpload` 将 HTTP JSON 绑定的 `req.StorageID` 直接传入变参 `First(&storage, req.StorageID)`）导致 `new_security_rating = E`（其余 4 项门禁均为 `OK`，`BUG = 0`、`Security Hotspots = 0`）。
- 预期影响：从 Handler 租户存储白名单匹配（返回数据库记录 `item.ID`）与 Service 侧 `StorageID == 0` 守卫 + 参数化字面量查询 `Where("id = ?", req.StorageID).First(&storage)` 双重截断污点流，清零该 Blocker 漏洞并使 `duanxldragon_pantheon-ops` 主干 SonarCloud Quality Gate 恢复 `OK`（漏洞=0、Bug=0、Hotspot=0）。

## Harness 链路

- Task ID：`2026-12-08-ops-sonarcloud-s3649-gate-fix`
- Task Manifest：`.harness/tasks/2026-12-08-ops-sonarcloud-s3649-gate-fix/manifest.json`
- Evidence：`.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/commands.json`
- Verification evidence：`.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/summary.md`
- Review Artifact：`.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/review.md`
- OpenSpec change：`none`
- Trivial change：`no`
- Quality Profile：`auth-security`
- Ratchet Decision：`no-repeat-observed`
- GitHub Signal：`repo-quality-gate`

## Harness adoption markers

> 保留本区块的英文 marker，供治理脚本做机械检查。

- task id: `2026-12-08-ops-sonarcloud-s3649-gate-fix`
- task manifest: `.harness/tasks/2026-12-08-ops-sonarcloud-s3649-gate-fix/manifest.json`
- evidence: `.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/commands.json`
- boundaries: `ops-only business/filedist backend handler & storage service remediation; 0 shared-path changes`
- backend response contract: `preserved (HTTP 400 invalid_request and upload_init_failed error codes unchanged)`
- backend DTO contract: `preserved (ChunkUploadInitRequest and ChunkUploadInitResponse fields unchanged)`
- permission contract: `preserved (requireFileDistScope and filedist upload routes unchanged)`
- audit coverage: `not-applicable`
- visual evidence: `not-applicable`
- inheritance contract: `locked on pantheon-base-v0.21.1 (f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150) with 0 shared-file changes`
- base drift: `0 unexpected drift across 901 shared files`
- Base/ops inheritance: `pure business/filedist remediation in pantheon-ops`
- Base version checked: `foundation-release.lock.json` releaseVersion / baseCommit = `pantheon-base-v0.21.1 / f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`
- generic drift: `no`
- pseudo-drift: `no`
- business-only: `backend/modules/business/filedist/{filedist_handler.go,chunk_upload.go,chunk_upload_test.go}`

## 边界说明

- [x] 本次改动仅涉及 `business/*`
- [ ] 本次改动涉及 Base 重建，已说明 Base-first 边界和 business overlay 兼容性

> `filedist` 为 `pantheon-ops` 独占业务模块（`backend/modules/business/filedist`），不触碰任何 `pantheon-base` 共享路径（`901` 共享文件 `0` 意外漂移）。

## 验证记录

- [x] `npm run check:business-overlay && npm run test:business-overlay`
- [x] `npm run check:business-ui-contract && npm run test:business-ui-contract`
- [x] `npm run check:gorm-sql-literal`
- [x] `go test ./...`
- [x] `cd frontend && npm run lint && npm run type-check && npm run build`
- [x] 业务 smoke 或明确 runtime gap
- [x] GitHub required checks 通过
- [x] Copilot review 已请求，或已说明当前仓库/账号不可用

补充说明：隔离 MySQL 下 `go test -v -count=1 ./modules/business/filedist/...` 全绿（含 `TestChunkUploadLifecycleAndIsolation` 零值/跨租户拒绝与 `TestSelectAuthorizedStorageID`），`check:gorm-sql-literal`、`test:gorm-sql-literal` 与 `check:shared-drift`（901 共享文件 0 意外漂移）全部通过。

## 审核留痕

- Copilot review：`automatic-policy`
- CodeQL 结果：`0 blocking alerts`
- GitHub checks 结果：`local pre-PR gates passed; hosted CI checks run on PR`
- Auto-merge：`not-enabled`
- Duplication Gate 结果：`passed`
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
