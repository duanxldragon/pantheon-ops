---
title: "升级消费 pantheon-base-v0.21.2 并清零 GitHub 全部 8 个 CodeQL 告警与 SonarCloud 最后 1 个异味"
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-12-15
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/FOUNDATION_RELEASE_MODEL.md
  - docs/standards/FRONTEND-UI-DESIGN-STANDARD.md
---

# Task Packet: 2026-12-09-ops-v0212-codeql-and-sonar-zero

## Goal

在 PR #258 将 `duanxldragon_pantheon-ops` 主干未决 SonarCloud 历史异味从 `605` 降至 `1` 后，完成平台与业务双域收口：

1. **平台层（`Base-first` 升级消费 `pantheon-base-v0.21.2` @ `f1ba3232ece8d14a80a901f63b9e600f8bb1d328`）**：零手抄同步 `pkg/auditpolicy` 静态注册 `Route` 返回与 `pkg/logging.SanitizeLogValue` `strings.ReplaceAll` 换行净化屏障，彻底清零继承自平台层的 GitHub CodeQL `go/log-injection` 告警（`#65` @ `request_context_middleware.go:28`）。
2. **业务域（`business/k8s` & `business/deploy`）**：在 `frontend/src/modules/business/k8s/api.ts` 对全部 `${clusterId}`、`${id}` 与 `${name}` 路径插值补齐 `encodeURIComponent(String(...))` / `encodeURIComponent(...)` 净化屏障，清零剩余全部 7 个 GitHub CodeQL `js/client-side-request-forgery` 告警（`#76, #81, #82, #83, #84, #85, #86`）；并将 `DeployTaskDetail.tsx` 的监控纳管/探活与模板 DAG/回滚推导拆解为独立同文件 Hook 与纯函数，清零 SonarCloud 主干最后 1 个未决 `typescript:S3776` 异味，实现 **SonarCloud 未决 Issue `0` + GitHub Security and quality 开放告警 `0`**。

## Primary Layer

inheritance-sync

## Workspace Context

- Target Repository: `pantheon-ops`
- Repository Role: `business-consumer`
- Upstream Dependencies: `pantheon-base` (`pantheon-base-v0.21.2` @ `f1ba3232ece8d14a80a901f63b9e600f8bb1d328`)
- Downstream Consumers: `none`
- Sync Expectation: `completed`
- Release Requirement: `foundation-release`

## Dependency Layers

- `platform`（通过不可变官方发行包 `pantheon-base-v0.21.2` 零漂移重建继承 `backend/pkg/auditpolicy/*`、`backend/pkg/logging/logger.go` 与 `VERSION` `0.21.2`）
- `business/k8s`（`frontend/src/modules/business/k8s/api.ts` URL 路径段 `encodeURIComponent` 净化）
- `business/deploy`（`frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx` `typescript:S3776` 认知复杂度拆解）

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - maintainability
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `docs/PROJECT_INHERITANCE.md`
- `DESIGN.md`
- `docs/designs/FOUNDATION_RELEASE_MODEL.md`
- `docs/standards/FRONTEND-UI-DESIGN-STANDARD.md`

## Scope

### In

- **官方 `pantheon-base-v0.21.2` 锁定与暂存重建消费**：运行 `npm run fetch:base-release -- --release pantheon-base-v0.21.2` 与 `npm run rebuild:from-base -- --target .tmp/clean-base-overlay` 升级至 `f1ba3232ece8d14a80a901f63b9e600f8bb1d328`，同步 `VERSION`（`0.21.2`）、`docs/PROJECT_INHERITANCE.{md,en.md}` 与 `docs/release-notes/RELEASE_NOTES_v0.21.2.md`，保持 `check:shared-drift` `901` 共享文件 `0` 意外漂移，从代码根因消除 CodeQL `#65`（`go/log-injection`）。
- **业务域 7 个 CodeQL `js/client-side-request-forgery` 告警清零（`#76, #81, #82, #83, #84, #85, #86`）**：统一使用 `encodeURIComponent(String(clusterId))`、`encodeURIComponent(String(id))` 与 `encodeURIComponent(name)` 净化 `frontend/src/modules/business/k8s/api.ts` 中全部 K8s 集群、命名空间、工作负载 YAML、ConfigMap、Secret、Service 与 OIDC 配置请求路径段。
- **业务域最后 1 个 SonarCloud `typescript:S3776` 异味清零**：在 `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx` 抽离 `useTaskMonitoringController`、`useAutoTaskMonitoringSync`、`useTaskTemplateAndRollbackIds` 及纯函数（所有函数复杂度 `<= 11 < 15`），保持运行时行为、任务切换防串写与 UI 契约 100% 等价。

### Out

- 登录页（`frontend/src/modules/auth/login/*`，保持 `0` diff）。
- 后端数据库迁移、API/DTO 结构或权限契约变更。

## Expected Files

### Create

- `docs/release-notes/RELEASE_NOTES_v0.21.2.md`
- `docs/harness/tasks/2026-12-09-ops-v0212-codeql-and-sonar-zero.task.md`
- `.harness/tasks/2026-12-09-ops-v0212-codeql-and-sonar-zero/manifest.json`
- `.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/summary.md`
- `.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/commands.json`
- `.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/review.md`
- `.harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/pr-body.md`

### Modify

- `VERSION`
- `foundation-release.lock.json`
- `.business-overlay-report.json`
- `docs/PROJECT_INHERITANCE.md`
- `docs/PROJECT_INHERITANCE.en.md`
- `docs/release-notes/README.md`
- `docs/release-notes/README.en.md`
- `backend/pkg/auditpolicy/policy.go`
- `backend/pkg/auditpolicy/policy_test.go`
- `backend/pkg/logging/logger.go`
- `frontend/src/modules/business/k8s/api.ts`
- `frontend/src/modules/business/deploy/task/DeployTaskDetail.tsx`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `frontend/src/modules/auth/login/*`
- `sonar-project.properties`

## Implementation Notes

- 严格遵守 `Base-first` 跨仓协作规则：平台共享代码（`pkg/auditpolicy`、`pkg/logging`）先在 `pantheon-base` PR #552 合入并通过全部 35 项 Release Gate 检查发布官方 `pantheon-base-v0.21.2`，再由 `pantheon-ops` 零手抄重建继承；业务独占代码（`k8s/api.ts`、`DeployTaskDetail.tsx`）在 `pantheon-ops` 直接修复，保留既有 Dependabot `package*.json` 锁文件一致性。

## Verification Plan

- 后端验证：`cd backend && go test -count=1 ./pkg/auditpolicy/... ./pkg/logging/... ./internal/middleware/...`。
- 继承与仓库门禁：`npm run check:shared-drift`（`901` 共享文件 `0` 意外漂移）、`npm run check:inheritance-contract`、`npm run check:business-foundation`、`npm run check:duplication`、`npm run check:docs-frontmatter`、`npm run check:task-packet`、`npm run check:ui-quality-gate` 及 `check:harness-{evidence,visual,review,runtime-evidence,adoption}`。
- 前端验证：`cd frontend && npm run type-check && npm run lint && npm run build` 及相关业务 Vitest 单测。
- 合入主干后复核 SonarCloud API（`Unresolved issues total on main: 0`）与 GitHub Code Scanning / Dependabot / Secret Scanning API（`Open alerts: 0`）。

### Acceptance Criteria

- A1 `foundation-release.lock.json` 与 `VERSION` 锁定 `pantheon-base-v0.21.2`（`f1ba3232ece8d14a80a901f63b9e600f8bb1d328`），`check:shared-drift` 901 个共享文件 0 意外漂移，`check:inheritance-contract` 通过。
- A2 `k8s/api.ts` 全部路径参数经 `encodeURIComponent` 净化，连同 `v0.21.2` 平台层修复使 GitHub `duanxldragon/pantheon-ops` 全部 8 个 CodeQL 开放告警清零。
- A3 `DeployTaskDetail.tsx` `typescript:S3776` 消除且零新增异味，使 `duanxldragon_pantheon-ops` 主干 SonarCloud 未决 Issue 彻底归 `0`（Quality Gate `OK`）。

## Linkage

- Task ID: 2026-12-09-ops-v0212-codeql-and-sonar-zero
- Task Manifest: .harness/tasks/2026-12-09-ops-v0212-codeql-and-sonar-zero/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: none
- Evidence Directory: .harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/
- Review File: .harness/evidence/2026-12-09-ops-v0212-codeql-and-sonar-zero/review.md

## Evidence Required

- `fetch:base-release` + `rebuild:from-base` + `check:shared-drift` 输出、后端/前端校验与构建输出、独立 L2 评审记录以及主干 SonarCloud & GitHub CodeQL 清零验证。

## Human Gates

- 维护者（Touchpoint ③）最终验收确认。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
