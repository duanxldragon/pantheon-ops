---
title: CMDB-02 端到端回归、质量门禁与验收归档
doc_type: Acceptance
layer: business/*
status: Archived
updated_at: 2026-12-19
linked_contracts:
  - docs/PROJECT_INHERITANCE.md
  - docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-12-19-ops-cmdb-02-acceptance

## Goal

在本地真实 MySQL/Redis 后端与前端构建上完成 CMDB-02 端到端验收：后端四包测试与 CGO -race、前端 type-check/eslint/unit/build、Playwright CMDB smoke 13 用例、harness 任务/evidence/review/docs/encoding/结构门禁，归档最终交付报告并完成独立只读评审核对。

## Primary Layer

business/*

## Dependency Layers

- `platform`：本地 MySQL/Redis、Base 共享契约与测试基座、前端 smoke runner/Vite。
- `business/*`：CMDB Host/Group/Label 后端与前端、CMDB smoke 测试。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Coverage Dimensions:
  - behaviour
  - runtime-quality
  - method-health

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_CMDB_MODULE_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`

## Baseline

- Ops main: `440ea0c099c8966cd0fac3e63bd36a79cafeae31`
- Foundation: `pantheon-base-v0.26.3` / `f6ed744cf7ea2a067e894e6f1c6a5f0a96229498`

## Scope

### In

- 重建并重启本地 `pantheon-ops` 后端二进制（`.tmp/pantheon-ops-server.exe` → 127.0.0.1:8080），校验 `/api/v1/health` database/migrations/redis 全 ok。
- 执行后端 `go test -count=1 ./modules/business/cmdb/...` 与 CGO `-race`；前端 type-check/eslint/vitest/build；Playwright `npm run test:smoke:business:cmdb`（13 用例）。
- 运行 harness `check-task-packet`、`check-harness-evidence`、`check-harness-review`、`check:docs-frontmatter`、`check:encoding`、`check:structure` 与 `render-task-index --check`。
- 归档任务包/evidence、更新 `STATUS.md`/`TASK_INDEX.md`，回答任务书 4.4 最终交付报告 12 问，记录未执行项/环境限制/残留 P2。

### Out

- 推 main/创建或合并 PR、修改 Base、将未执行测试标记为通过、伪造真机 115 新证据。

## Expected Files

### Create

- `.harness/tasks/2026-12-19-ops-cmdb-02-acceptance/manifest.json`
- `docs/harness/tasks/2026-12-19-ops-cmdb-02-acceptance.task.md`
- `.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/{summary.md,commands.json,review.md}`

### Modify

- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- CMDB 之外业务模块产品代码

## Implementation Notes

- Playwright smoke 13/13 首轮 12 pass，新增导入预览用例因 `showImportResult` 成功弹窗导致 `.arco-modal:visible` 计数断言失败；修正测试为点击成功弹窗“确定”后再断言无弹窗，重跑 13/13 通过。
- 本地后端重启后 health 返回 `database/migrations/redis` 均 ok；smoke 使用本地真实后端 + MySQL 数据并清理 fixture。
- 真实 115 SSH 采集/指纹与全仓库所有模块 smoke 未在本批次重复执行，沿用既有 2026-12-17/2026-12-18 evidence 并显式记录 runtimeGap。

## Verification Plan

- `pwsh -File D:\workspace\go\pantheon-platform\.tmp\start-ops-backend.ps1`（隐藏启动）并校验 `/api/v1/health`
- `cd backend && go test -count=1 ./modules/business/cmdb/...`
- `cd backend && $env:PATH='D:\\msys64\\mingw64\\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 ./modules/business/cmdb/...`
- `cd frontend && npm run type-check && npx eslint ... && npx vitest run tests/unit/business/cmdb && npm run build`
- `cd frontend && npm run test:smoke:business:cmdb`
- `npm run check:task-packet`、`check:harness-evidence`、`check:harness-review`、`check:docs-frontmatter`、`check:encoding`、`check:structure`
- `node ../pantheon-harness/scripts/harness/render-task-index.mjs --root . --write` / `--check`

## Acceptance Criteria

- A1 本地真实后端 health ok 且包含新路由/实现；CMDB 四包测试与 CGO -race 通过。
- A2 前端 type-check/eslint/unit/build 通过；CMDB Playwright smoke 13/13 通过。
- A3 任务包/evidence/review/docs/encoding/structure 门禁通过；TASK_INDEX 与 manifests 一致。
- A4 最终交付报告 12 问完整，未执行项与环境限制如实记录，独立只读评审通过。

## Linkage

- Task ID: `2026-12-19-ops-cmdb-02-acceptance`
- Task Manifest: `.harness/tasks/2026-12-19-ops-cmdb-02-acceptance/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Evidence Directory: `.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/`
- Review File: `.harness/evidence/2026-12-19-ops-cmdb-02-acceptance/review.md`
- Plan References: `.harness/tasks/2026-12-19-ops-cmdb-phase1/plan.md`

## Evidence Required

- `commands.json`：后端/前端/smoke/harness 命令记录、cwd、status、notes。
- `summary.md`：最终交付报告 12 问、测试/截图/限制/残留项。
- `review.md`：独立只读评审记录与 machine-readable block。

## Human Gates

- 用户授权本地验证与归档；未授权推 main/自动合并。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Implementation complete
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
- [x] STATUS/TASK_INDEX refreshed
