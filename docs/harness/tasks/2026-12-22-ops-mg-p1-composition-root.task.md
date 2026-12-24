---
title: P1-8~P1-13 组合根职责拆分、模块生命周期与启动健康诊断
doc_type: Remediation
layer: business/*
status: Archived
updated_at: 2026-12-22
linked_contracts:
  - docs/reviews/pantheon-ops-module-governance-taskbook.md
  - docs/PROJECT_INHERITANCE.md
---

# Task Packet: 2026-12-22-ops-mg-p1-composition-root

## Goal

按职责拆分 opsinit 组合根并引入配置驱动的装配计划与轻量模块运行时适配，统一后台任务生命周期、失败回滚与健康诊断，保持默认配置下现有行为不变。

## Primary Layer

business/*

## Dependency Layers

- `platform`：Base Shutdown Hook、数据库迁移与通用契约。
- `business/*`：opsinit 组合根、业务模块初始化/后台任务生命周期适配。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - maintainability
  - runtime-quality
  - method-health

## Contract Anchors

- `docs/reviews/pantheon-ops-module-governance-taskbook.md`
- `docs/PROJECT_INHERITANCE.md`
- `backend/modules/business/opsinit/opsinit.go`
- `backend/modules/business/opsinit/extension_lifecycle.go`
- `backend/modules/business/capability/capability.go`

## Baseline

- Ops main: `0e10578806b85f44d4d976fb4868be2af2b5b68f`
- Foundation: `pantheon-base-v0.26.5` / `767ec3eb13ce33baafb31a30213b16977308039a`
- VERSION: `0.26.5`

## Scope

### In

- P1-8 拆分 `opsinit.Init` 职责：Preflight、加载模块治理配置、构建装配计划、验证依赖、执行必要迁移、创建共享 capability/provider、按拓扑顺序初始化模块、注册路由、启动后台任务、注册 Dashboard/Menu/Permission 等扩展、注册统一 Shutdown Hook；不引入通用 DI 框架；新增文件纳入 overlay manifest。
- P1-9 模块运行时接口/轻量 Adapter：Descriptor/ValidateDependencies/Migrate/RegisterRoutes/Start/Stop/Health 语义按真实初始化方式适配，不大规模重写 Handler/Service；明确 Migrate 与 Start 分离；路由/迁移/后台任务启动失败可识别；Stop 幂等并等待退出；Start 失败清理已启动资源；停用模块不启动 Worker；依赖方先于调用方启动、停机逆序。
- P1-10 装配计划（Module Plan）：将启用模块、被停用模块、依赖模块、被关闭的集成、将执行的迁移、将注册的路由、将启动的后台任务、需外部连接模块、可能导致启动失败的配置项；输出可诊断且不含密钥明文。
- P1-11 安全初始化与回滚顺序：按任务书 12 步顺序执行；依赖校验失败不继续注册部分模块；模块启动失败不报告全系统装配成功；已启动模块逆序 Stop；迁移失败遵循现有策略不自动执行危险 down；记录模块 ID/阶段/错误码/脱敏原因；不遗留 goroutine/ticker/连接池/watcher；路由已注册但后续失败终止整个服务启动。
- P1-12 后台任务生命周期统一：filedist runtime、argocd reconciler、deploy queue reconciler 及 P0 发现任务纳入统一 parent context 与模块生命周期；Stop 等待退出且有超时、重复 Stop 不 panic、Start 失败清理子任务、禁用模块不启动、多实例行为说明、Base Shutdown Hook 仍为统一停机入口、不允许无法追踪的永久 goroutine。
- P1-13 只读健康诊断：期望状态/当前实际状态/依赖满足/最后启动结果/后台任务是否运行/是否需重启/失败原因/配置版本；诊断 API 不可执行任意模块代码。

### Out

- 实现设置入口 UI（由 `ops-mg-p1-settings-entry` 承接）。
- 运行时热卸载路由/释放 Go 包/热替换模块实例。
- 一次性重写所有模块初始化或大规模改写 Handler/Service。
- 修改 `pantheon-base` 或 `foundation-release.lock.json`。

## Expected Files

### Create

- `backend/modules/business/opsinit/`（拆分后的 composition root 文件，如装配计划/模块适配/生命周期管理，按 P0/ADR 设计）
- `backend/modules/business/<governance-path>/`（诊断只读接口/状态上报，路径以 P0/ADR 为准）
- `backend/modules/business/opsinit/*_test.go`（装配计划、拓扑顺序、失败回滚、Stop 幂等/超时、并发/race）
- `docs/reviews/module-governance/MODULE-GOVERNANCE-COMPOSITION-DESIGN.md`（或 P0 约定路径）
- `.harness/tasks/2026-12-22-ops-mg-p1-composition-root/intake-card.md`
- `.harness/evidence/2026-12-22-ops-mg-p1-composition-root/{summary.md,commands.json,review.md}`

### Modify

- `backend/modules/business/opsinit/{opsinit.go,extension_lifecycle.go,module.go,dashboard_provider.go}` 及测试
- `backend/modules/business/{filedist,cicd,deploy,observability,k8s,service,cmdb,bizscope}` 的最小生命周期接线（仅暴露 Start/Stop/Worker 句柄或 Adapter，不重写业务）
- `business-overlay.json`、`.business-overlay-report.json`（若新增路径）
- `.harness/STATUS.md`、`.harness/TASK_INDEX.md`

### Do Not Touch

- `../pantheon-base/**`
- `backend/modules/system/**`
- `foundation-release.lock.json`
- `docs/reviews/pantheon-ops-module-governance-taskbook.md`（只读输入）
- 历史归档 evidence
- 未跟踪用户任务书 `.harness/CMDB_Phase3_First_Batch_Task_Pack.md` 与 `docs/reviews/pantheon-ops-cmdb-phase1-taskbook.md`

## Implementation Notes

- 先拆清职责再引入配置驱动装配；不造通用插件容器；保持每阶段小 diff、可回退；不强迫所有模块重写。
- 默认配置下现有生产使用模块行为保持不变；Base Shutdown Hook 仍为统一停机入口。
- 诊断 API 只读、不执行任意模块代码、不暴露密钥明文。

## Verification Plan

- `npm run check:intake -- --card .harness/tasks/2026-12-22-ops-mg-p1-composition-root/intake-card.md --profile pantheon`
- `cd backend && $env:PATH='D:\msys64\mingw64\bin;' + $env:PATH; $env:CGO_ENABLED='1'; go test -race -count=1 -p 1 -timeout 600s ./modules/business/opsinit/... ./modules/business/<governance-path>/...`
- `cd backend && go build ./... && golangci-lint run --new-from-rev=origin/main ./modules/business/opsinit/...`
- `npm run verify:slice -- --infra local --scope <scope>`
- `npm run check:business-overlay && npm run check:inheritance-contract && npm run check:boundaries && npm run check:harness-encoding`
- Harness：`check-task-packet`、`check-evidence --strict`、`check-review --strict`

## Linkage

- Task ID: `2026-12-22-ops-mg-p1-composition-root`
- Task Manifest: `.harness/tasks/2026-12-22-ops-mg-p1-composition-root/manifest.json`
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: `.harness/tasks/2026-12-22-ops-module-governance/plan.md`, `.harness/tasks/2026-12-22-ops-module-governance/EXECUTION_QUEUE.md`
- Evidence Directory: `.harness/evidence/2026-12-22-ops-mg-p1-composition-root/`
- Review File: `.harness/evidence/2026-12-22-ops-mg-p1-composition-root/review.md`

## Evidence Required

- `summary.md`：组合根拆分、装配计划、生命周期/诊断实现摘要与测试结果。
- `commands.json`：实际命令与结果。
- `review.md`：独立只读评审与 machine-readable JSON。

## Human Gates

- 依赖 `ops-mg-p1-catalog-state` 完成；开工前准入卡 Open Questions: none 通过 `check:intake`。
- 若 Base Shutdown Hook 契约不足，走 Base-first 正式 Foundation Release，不本地覆写。

## Completion Checklist

- [ ] Layer and boundary declared
- [ ] Contract anchors read
- [ ] Verification run or exception recorded
- [ ] Evidence saved or summarized
- [ ] Review completed
