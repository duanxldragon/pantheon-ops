# Task Packet: 2026-12-04-ops-base-plan-b-consumption

消费 Base 方案 B 正式发行与工作台底座接入

## Goal

通过官方 foundation release 消费 Base 方案 B 扩展点（图表原语、YAML/Diff 编辑器、Dashboard 业务插槽与优雅退出钩子），解锁 Ops 去表单化核心页面。

## Primary Layer

business/*

## Dependency Layers

`platform`、`business/opsinit`、`business/shared`。强依赖 `pantheon-base` 完成 `2026-12-04-base-security-and-tenant-hardening` 与 `2026-12-04-base-ops-workbench-extensions` 并发布官方 Foundation Release。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `DESIGN.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/contracts/PLATFORM_CONTRACT.md`

## Scope

### In

- 在 `pantheon-base` 完成安全加固与方案 B 底座扩展并发布不可变 Foundation Release 后，通过 `fetch:base-release` + `rebuild:from-base` 在暂存树重建并校验 SHA256、overlay 契约与共享漂移。
- 将 `opsinit.go` 后台协程（`deploy`/`filedist`/`argocd`/`backup`/`alertEvaluator`）统一注册到 Base 新增的 `contracts.RegisterShutdownHook`，替代独立信号监听与 `context.Background()` 悬挂协程。
- 同步更新 `docs/PROJECT_INHERITANCE.md` 版本锚点与实际业务模块清单（补齐全部 11 后端 / 8 前端业务域，消除文档漂移），并在 `business/shared` 建立统一上下文 Store 与 Base `<ChartBox>` / CodeMirror / 增强 `TaskLogViewer` 适配入口。

### Out

- 绕过官方 foundation release 直接复制 Base HEAD 文件、改动具体业务页面展示（归属 Batch 3 各模块子任务）。

## Expected Files

### Create

- `.harness/evidence/2026-12-04-ops-base-plan-b-consumption/summary.md`
- `.harness/evidence/2026-12-04-ops-base-plan-b-consumption/commands.json`
- `.harness/evidence/2026-12-04-ops-base-plan-b-consumption/review.md`

### Modify

- `foundation-release.lock.json`
- `VERSION`
- `docs/PROJECT_INHERITANCE.md`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/k8s/backup/backup.go`
- `backend/modules/business/observability/observability.go`
- `frontend/src/modules/business/shared/opsContextStore.ts`
- 按重建结果更新生成清单与回归测试。

### Do Not Touch

- 未通过暂存验证前不得覆盖 Ops 主工作树
- 已发布迁移、历史验收凭证及生产配置

## Implementation Notes

- 前置内部任务：`2026-12-04-ops-p0-security-and-blockers`；前置外部依赖：`pantheon-base` 正式 Foundation Release（包含安全加固与方案 B 扩展点）。
- 严格遵循 `docs/PROJECT_INHERITANCE.md` 第 3 节升级流程，不接受本地路径覆盖或跳步替换。

### Source References

- `foundation-release.lock.json`
- `business-overlay.json`
- `docs/PROJECT_INHERITANCE.md`
- `backend/modules/business/opsinit/opsinit.go`
- `frontend/src/modules/business/shared/dashboardWidgets.ts`

## Verification Plan

- 执行 `npm run fetch:base-release -- --release <tag>`、`npm run rebuild:from-base -- --target .tmp/clean-base-overlay`、`npm run check:business-foundation`、`npm run check:shared-drift`、Windows CGO `go test -race ./...` 与前端全量构建/smoke。

### Acceptance Criteria

- 官方 Foundation Release 四个资产 SHA256、lock 文件、`VERSION` 与 `PROJECT_INHERITANCE.md` 锚点完全一致，`check:business-overlay` 与 `check:shared-drift` 全绿。
- 所有 Ops 后台协程经由 Base Shutdown Hook 优雅停机排空，无 goroutine 泄漏；Windows MinGW+CGO `go test -race ./...` 与前端 lint/type-check/build/smoke 全绿。
- Base 方案 B 交付的 `<ChartBox>`、CodeMirror YAML/Diff、增强 `TaskLogViewer` 与 Dashboard 自定义 `render` 插槽在 Ops 暂存树中可正常导入编译。

## Linkage

- Task ID: 2026-12-04-ops-base-plan-b-consumption
- Task Manifest: .harness/tasks/2026-12-04-ops-base-plan-b-consumption/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-04-ops-grok-ux-remediation/plan.md
- Evidence Directory: .harness/evidence/2026-12-04-ops-base-plan-b-consumption/
- Review File: .harness/evidence/2026-12-04-ops-base-plan-b-consumption/review.md

## Evidence Required

- 官方 release tag、四个资产 SHA256、暂存树重建与漂移校验输出、优雅退出测试与全量构建/race 回执。

## Human Gates

- L2 基线替换 human gate：暂存树验证全部通过后由维护者确认替换 Ops 工作树。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
