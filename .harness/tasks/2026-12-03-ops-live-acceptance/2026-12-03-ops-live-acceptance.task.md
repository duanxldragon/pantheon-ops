# Task Packet: 2026-12-03-ops-live-acceptance

2026-12-03 Ops 全量真机环境准备、provider 验收与单命令 smoke 收口

## Goal

在 115 真实 k3s 集群与隔离本机数据库上准备 OBS、Velero、SSH 与文件分发 provider，建立一次性角色矩阵，修复验收中暴露的产品缺陷，并取得一次成功的 `npm run test:smoke:all` 单命令回执。

## Primary Layer

business/*

## Dependency Layers

业务域 `business/*`；共享响应信封、认证和 i18n 运行时来自锁定 Base；未修改 platform/system 共享代码。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`

## Scope

### In

- 在 115 k3s 部署 Prometheus、VictoriaMetrics、Loki、Tempo，并在产品中注册、测试、查询指标/日志/链路。
- 部署 webhook receiver，创建通知渠道与 `vector(1)` 告警规则，验证真实触发与投递。
- 准备 Velero CRD 与 Backup/Schedule/Restore/BSL 样本，验证产品同步与工作台。
- 在 115 部署 SSH target（NodePort 30222，SFTP），验证真实 Deploy SSH 与 FileDist 分发。
- 创建一次性 dept/角色/用户，验证菜单裁剪、权限拒绝与数据范围。
- 修复验收暴露的 FileDist GORM 复用、start 竞争、K8s cluster i18n/CSS、CMDB smoke 硬编码 ID 等缺陷。
- 运行 `npm run test:smoke:all` 并截图。

### Out

- Argo CD provider 真实操作验收（按 12/03 维护者决定延期）。
- 生产发布、真实对象存储 Velero 备份/恢复、Kubernetes events 新功能实现。
- 全仓历史 evidence/task-packet 红灯清理。

## Expected Files

### Create

- `.harness/tasks/2026-12-03-ops-live-acceptance/2026-12-03-ops-live-acceptance.task.md`
- `.harness/tasks/2026-12-03-ops-live-acceptance/manifest.json`
- `.harness/evidence/2026-12-03-ops-live-acceptance/commands.json`
- `.harness/evidence/2026-12-03-ops-live-acceptance/summary.md`
- `.harness/evidence/2026-12-03-ops-live-acceptance/review.md`
- `.harness/evidence/2026-12-03-ops-live-acceptance/smoke-all.log`
- `.harness/evidence/2026-12-03-ops-live-acceptance/screenshots/`

### Modify

- `backend/modules/business/filedist/distribution_service.go`
- `backend/modules/business/filedist/distribution_lifecycle_test.go`
- `frontend/src/modules/business/k8s/cluster/ClusterDetail.tsx`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- 已归档历史证据原件、生产数据库、生产集群写操作、共享 Base 源码。

## Implementation Notes

- 复用现有 OBS datasource、Velero CRD、Deploy SSH 与 FileDist 实现，不新增产品抽象。
- OBS provider 通过 Traefik `PathPrefix` + `StripPrefix` 暴露在 80 端口，满足 SSRF allowlist。
- 一次性角色/用户仅在验收期间存在，验收后可删除；本记录保留创建与权限结果。
- FileDist 修复遵循 GORM 独立 session/显式 model，避免共享 statement 污染。

### Source References

- `backend/modules/business/filedist/distribution_service.go`
- `backend/modules/business/k8s/cluster/ClusterDetail.tsx`
- `.harness/evidence/2026-12-03-ops-live-acceptance/summary.md`

## Verification Plan

- `npm run test:smoke:all`（Platform/System/Business 全量）。
- `go test -count=1 ./modules/business/filedist/... ./modules/business/k8s/workload/...`
- `go vet` + `go build ./...`
- `npx tsc -b` + 定向 ESLint
- OBS/Velero/SSH/FileDist/角色矩阵现场探针。

### Acceptance Criteria

- `test:smoke:all` exit 0，Platform 195、System 119、Business 82 全部通过。
- 四类 OBS datasource healthy，指标/日志/链路可查，告警可投递。
- Deploy SSH 与 FileDist 各有一条真实成功回执。
- 角色矩阵可区分读、写与数据范围。
- 关键页面截图无原始 i18n key。

## Linkage

- Task ID: 2026-12-03-ops-live-acceptance
- Task Manifest: .harness/tasks/2026-12-03-ops-live-acceptance/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md
- Evidence Directory: .harness/evidence/2026-12-03-ops-live-acceptance/
- Review File: .harness/evidence/2026-12-03-ops-live-acceptance/review.md

## Evidence Required

- commands.json 记录命令、cwd、状态与结果。
- summary.md 记录 provider、角色、截图、修复与显式 gap。
- review.md 记录 findings-first 自审与显式 review gap。

## Human Gates

- 用户在运行栈上做最终产品能力查看与缺陷发现；本任务不替代人工签字。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
