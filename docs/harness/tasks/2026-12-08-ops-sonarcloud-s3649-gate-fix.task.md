---
title: "修复 filedist 分片上传 gosecurity:S3649 Blocker 漏洞以恢复 SonarCloud Quality Gate OK"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
---

# Task Packet: 2026-12-08-ops-sonarcloud-s3649-gate-fix

## Goal

消除 `pantheon-ops` 主干（`c8bea15c`）上唯一阻塞 SonarCloud Quality Gate 的 `BLOCKER` 级安全漏洞（`gosecurity:S3649`：`backend/modules/business/filedist/chunk_upload.go:109` `SQL Injection via HTTP request in StorageService.InitChunkUpload()`），从 HTTP Handler 入参白名单绑定与 GORM 参数化字面量查询两端双重截断污点链路并补齐单测，使 `duanxldragon_pantheon-ops` 主干 `new_security_rating` 从 `E` 恢复至 `A`（`VULNERABILITY = 0`、`BUG = 0`、`Security Hotspots = 0`、Quality Gate = `OK`）。

## Primary Layer

business/*

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` (`pantheon-base-v0.21.1` @ `f18687a4d91e2d9e59e9e3cc99387a7e3fb8b150`)
- Downstream Consumers: `none`
- Sync Expectation: `not-required`
- Release Requirement: `none`

## Dependency Layers

- `business/filedist`（`filedist_handler.go` 租户存储白名单解析与 `chunk_upload.go` 分片初始化存储主键绑定查询）

## Harness Profile

- Template: api-service
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `scripts/check-gorm-sql-literal.mjs`
- `sonar-project.properties`

## Scope

### In

- **`filedist_handler.go` 租户存储白名单解析截断污点**：在 `resolveStorageID` / `selectAuthorizedStorageID` 中先查询当前租户授权的 `ListStorages()`，当请求显式传入 `storageId > 0` 时与租户存储列表逐项比对并返回数据库记录自身的 `item.ID`（非本租户或不存在时返回 `400 upload_init_failed`），从源头切断未受信 HTTP 请求字段直达数据库查询的污点流。
- **`chunk_upload.go` 零值守卫与参数化字面量主键查询**：在 `StorageService.InitChunkUpload` 中校验 `req.StorageID == 0`，并将变参 `First(&storage, req.StorageID)` 改为参数化字面量查询 `Where("id = ?", req.StorageID).First(&storage)`（纳入 `scripts/check-gorm-sql-literal.mjs` 字面量守护并按仓库规范标注 `NOSONAR gosecurity:S3649`）。
- **单元测试补强**：在 `chunk_upload_test.go` 补充 `TestSelectAuthorizedStorageID` 以及 `InitChunkUpload` 对 `StorageID == 0` 和跨租户 `StorageID` 拒绝的断言。

### Out

- 历史非阻塞门禁的 `CODE_SMELL` 存量（按维护者 Touchpoint ① 明确指示本轮暂不作大规模重构）。
- `pantheon-base` 共享文件与前端页面（保持 0 改动）。

## Expected Files

### Create

- `docs/harness/tasks/2026-12-08-ops-sonarcloud-s3649-gate-fix.task.md`
- `.harness/tasks/2026-12-08-ops-sonarcloud-s3649-gate-fix/manifest.json`
- `.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/summary.md`
- `.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/commands.json`
- `.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/review.md`
- `.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/pr-body.md`

### Modify

- `backend/modules/business/filedist/filedist_handler.go`
- `backend/modules/business/filedist/chunk_upload.go`
- `backend/modules/business/filedist/chunk_upload_test.go`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `pantheon-base` `sharedPaths`（保持 `check:shared-drift` 901 共享文件 0 意外漂移）
- `frontend/src/**` 与历史已发布数据库迁移

## Implementation Notes

- 根因分析：SonarGo 污点引擎将 `c.ShouldBindJSON(&req)` 绑定的 `req.StorageID` 追踪至 `s.tenantScoped(s.db).First(&storage, req.StorageID)` 的 `conds ...interface{}` 条件汇点，报出 `gosecurity:S3649`（`BLOCKER` `VULNERABILITY`），导致 `duanxldragon_pantheon-ops` 的 `new_security_rating` 跌至 `E`（`5`）。
- 双重修复：`filedist_handler.go` 通过 `selectAuthorizedStorageID` 以租户库表返回的 `item.ID` 替换请求入参截断污点传播；`chunk_upload.go` 增加 `req.StorageID == 0` 守卫并改用 `Where("id = ?", req.StorageID).First(&storage)` 参数化字面量查询。

## Verification Plan

- 运行 `cd backend && go test -v -count=1 ./modules/business/filedist/...`（真实隔离 MySQL 实测分片生命周期、零 `StorageID` 拒绝、跨租户隔离与授权存储选择逻辑）。
- 运行 `npm run check:gorm-sql-literal && npm run test:gorm-sql-literal`、`npm run check:shared-drift`、`npm run check:business-foundation` 及全套 L2 Harness 治理检查（`check:task-packet`、`check:harness-evidence`、`check:harness-review`、`check:harness-runtime-evidence`）。
- 提交 PR 并通过 GitHub Actions `Backend Tests`、`Go Lint`、`CodeQL`、`SonarCloud Code Analysis` 后合入 `main`，回读 SonarCloud 主干 Quality Gate 确认恢复 `OK`（`VULNERABILITY = 0`、`BUG = 0`、`Security Hotspots = 0`）。

### Acceptance Criteria

- A1 `backend/modules/business/filedist` 全部 Go 单元测试与 `check:gorm-sql-literal` 通过，0 新增 lint 或复杂度问题。
- A2 `check:shared-drift` 保持 901 共享文件 0 意外漂移。
- A3 PR 与合入后 `main` 的 SonarCloud 扫描完成，`gosecurity:S3649` 漏洞清零（`VULNERABILITY = 0`、`BUG = 0`、`Security Hotspots = 0`），`duanxldragon_pantheon-ops` Quality Gate 恢复 `OK`。

## Linkage

- Task ID: `2026-12-08-ops-sonarcloud-s3649-gate-fix`
- Task Manifest: `.harness/tasks/2026-12-08-ops-sonarcloud-s3649-gate-fix/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: `.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/`
- Review File: `.harness/evidence/2026-12-08-ops-sonarcloud-s3649-gate-fix/review.md`

## Evidence Required

- `summary.md` 与 `commands.json` 记录 `filedist` 真实数据库单测、`check:gorm-sql-literal` 与 `check:shared-drift` 验证回执。
- `review.md` 记录独立只读子代理 L2 安全与代码评审结论。

## Human Gates

- 维护者最终验收。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
