---
title: Ingress 快照采集入口与同步权限
doc_type: Remediation
layer: business
status: Archived
updated_at: 2026-11-27
linked_contracts:
  - docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md
  - docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md
---

# Task Packet: 2026-11-27-ops-ingress-snapshot-collection

Ingress 快照采集入口与同步权限

## Goal

补齐 Ingress 快照的采集入口：按集群（可选命名空间）从真实集群采集并替换快照，登记可用的同步权限键，让前端同步入口真正可见可用。

## Primary Layer

business/*

## Dependency Layers

- business/*

## Harness Profile

- Template: custom
- Overlay: pantheon-ops
- Quality Profile: ui-runtime
- Delivery Tier: L2
- Priority: P1
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Workspace Context

- Target Repository: pantheon-ops
- Repository Role: business-consumer
- Upstream Dependencies: pantheon-base
- Downstream Consumers: none
- Sync Expectation: deferred
- Release Requirement: none
- Downstream Sync Note: 只消费正式 foundation release；若发现共享平台/系统域缺口，回 pantheon-base，不在 Ops override。

## Contract Anchors

- `AGENTS.md`
- `docs/PROJECT_INHERITANCE.md`
- `docs/TASK_PACKET_OPS_TEMPLATE.md`
- `docs/designs/BUSINESS_FUNCTIONAL_DESIGN.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `business-overlay.json`
- `foundation-release.lock.json`

## Source Findings

- `T19-INGRESS-SNAPSHOT`（T19 主机侧验收 k21）：真实 traefik Ingress 存在，但 `biz_k8s_ingress` 0 行；该表只有 ingress 包自身引用，无任何采集/创建写入路径；`GET /ingresses` 因之恒为空，`:id/sync` 又要求行已存在，形成死循环。
- 附带发现：前端 `hasPerm('business:k8s:ingress:sync')` 使用的权限键在 seed/i18n 中不存在，单行同步按钮永远不会显示。
- 证据：`.harness/evidence/2026-11-25-ops-residual-live-acceptance/{summary.md,review.md}` + `accept-t19-2232/k21-*.json`。

## Scope

### In

- 新增按 cluster + 可选 namespace 的 Ingress 采集同步接口，采集结果替换可得范围内的快照并保留审计字段
- 采集范围限定为可读命名空间；显式 namespace 必须通过 RequireRead 绑定校验，不可读命名空间的行不得被本接口删除
- 批量同步路由归入既有 `business:k8s:ingress:update`（与 storage sync 归 `storage:update` 一致），前端权限键改为该既有键
- 前端 Ingress 列表提供批量同步入口，并用真实存在的权限键控制可见性
- 单测覆盖快照替换语义：空结果只删不移、其他命名空间不受影响、审计字段保留

### Out

- 从产品侧创建/编辑/删除 Ingress 对象（集群写操作仍由 kubectl 或后续独立包提供）
- 修改 traefik/ingress provider 本身或集群级 IngressClass 配置
- Velero、多租户、受限 SSH 等 T19 其余环境类残余
- `platform/system/*` 与共享 UI 规范；如需 base 契约变更，回 `pantheon-base` 走正式 release

## Assumptions and Open Questions

- Confirmed Facts: `biz_k8s_ingress` 全仓仅 `modules/business/k8s/ingress/ingress.go` 引用；路由只有 list / `:id/sync` / delete；前端只有 list/sync/delete。
- Working Assumptions: 采集范围以命名空间绑定为准，与 `NamespaceService.ReadableNamespaces` 一致；单条 `:id/sync` 保留原语义。
- Open Questions: 产品是否需要"从产品侧创建 Ingress"能力，由后续独立包决定，本包不做。
- Evidence State: 已开工，证据目录待写。

## Structural Scope

- Affected Subgraph: 真实集群 Ingress -> 采集映射 -> 快照表 -> 列表/同步 API -> 前端入口
- Boundary Crossings: business/* -> rbac 权限键 -> seed/i18n；业务快照 -> 命名空间绑定校验
- Risk Nodes: `T19-INGRESS-SNAPSHOT`、越权删除不可读命名空间快照
- Graph Focus: sensitive-input-flow, call-depth

## Expected Files

### Create

- `docs/harness/tasks/2026-11-27-ops-ingress-snapshot-collection.task.md`
- `.harness/tasks/2026-11-27-ops-ingress-snapshot-collection/manifest.json`
- `.harness/tasks/2026-11-27-ops-ingress-snapshot-collection/HANDOFF.md`
- `.harness/tasks/2026-11-27-ops-ingress-snapshot-collection/STATUS.md`
- `backend/modules/business/k8s/ingress/ingress_sync_test.go`
- `backend/modules/business/k8s/ingress/ingress_error_test.go`
- `.harness/evidence/2026-11-27-ops-ingress-snapshot-collection/commands.json`
- `.harness/evidence/2026-11-27-ops-ingress-snapshot-collection/summary.md`
- `.harness/evidence/2026-11-27-ops-ingress-snapshot-collection/review.md`
- `.harness/evidence/2026-11-27-ops-ingress-snapshot-collection/screenshots/`

### Modify

- `backend/modules/business/k8s/ingress/ingress.go`
- `backend/modules/business/k8s/permission_routes.go`
- `backend/modules/business/k8s/k8s.go`
- `backend/modules/business/k8s/k8s_seed.go`
- `frontend/src/modules/business/k8s/api.ts`
- `frontend/src/modules/business/k8s/ingress/IngressList.tsx`
- `frontend/src/i18n/resources/business/zh-CN.ts`
- `frontend/src/i18n/resources/business/en-US.ts`
- `frontend/src/modules/business/v12locales/zh-CN.json`
- `frontend/src/modules/business/v12locales/en-US.json`
- `frontend/tests/smoke/business/k8s/k8s-pages.spec.ts`

### Do Not Touch

- `backend/modules/system/**`
- `backend/internal/**`
- `frontend/src/core/**`
- `frontend/src/api/request.ts`
- `foundation-release.lock.json`
- 既有归档原始证据与其他执行者未提交改动

## Implementation Notes

- Minimal Complexity Rung: reuse。采集后替换复用 `storage.SyncPVCs` 的 replaceRows 语义，不新建抽象层。
- 权限复用 `ingress:update`（同仓 storage sync 即 `storage:update` 先例）；前端原本判断的 `business:k8s:ingress:sync` 在 seed 中不存在，改为既有 update 键即可让入口真正可见，不新增权限键。
- 采集范围必须与可读命名空间取交集；批量同步不得删除调用者不可读命名空间的历史行。
- 接口/权限/菜单/i18n 同步关闭；本包不改共享平台代码。

## Acceptance Criteria

- [x] 真实集群存在 Ingress 时，`POST /ingresses/sync` 后 `GET /ingresses` 返回对应快照，hosts/rules/ingressClass 与集群一致
- [x] Ingress provider class 变更后再次 sync，快照反映新值，同一对象不重复
- [x] 不可读命名空间的既有快照行不被批量同步删除；显式 namespace 未绑定时返回拒绝
- [x] 批量同步路由绑定既有 `business:k8s:ingress:update`，前端用同一键控制入口可见性，不再引用不存在的 sync 键
- [x] 不可读命名空间在同步与列表两条路径上都以 403 拒绝（不再是 500）；无绑定时返回空快照而非放宽范围
- [x] 非管理员授权矩阵：持有 update 的角色可同步、不持有则 403；只读角色可列表、不可同步；授权不绕过命名空间归属
- [x] 单测覆盖空结果、范围隔离、审计字段保留、错误码分类；前端 lint/type-check/build 通过
- [x] Ingress 页面在 1440x900 与 390x844、明暗两种主题下渲染采集入口与快照表格，无 i18n 键泄漏且控制台无错误

## Verification Plan

- `go test -count=1 ./modules/business/k8s/ingress/...`，工作目录 `backend`
- `go build ./...`，工作目录 `backend`
- `npm run lint` / `npm run type-check` / `npm run build`，工作目录 `frontend`
- 实机：固定 `115.190.251.143:6443`，建 Ingress → sync → 列表 → 变更 provider → sync，不使用本地 docker-desktop kube-context
- 隔离运行时路由契约：`gap-closeout-probe.py`，覆盖 403 分类与非管理员授权矩阵，工作目录 `.local/acceptance-20261121`
- 视觉与浏览器：`npx playwright test tests/smoke/business/k8s/k8s-pages.spec.ts`，工作目录 `frontend`
- 视觉声明：路由 `/business/k8s/ingress`；视口 `1440x900`、`390x844`；状态 `empty`、`rows`；主题 light/dark

## Execution Roles

- Implementer Posture: 业务能力负责人；只补采集入口与权限键，不扩大为 Ingress 写能力。
- Reviewer Posture: 对照 T19-INGRESS-SNAPSHOT，检查采集范围裁剪、越权删除防护与权限键一致性。

## Stop Points

- 需要从产品侧创建/修改集群 Ingress 对象时停止，交独立包。
- 需要改 base 共享契约时停止，回 pantheon-base。

## State Plan

- Checkpoint Expectation: 实现后跑定向测试与构建；实机验收单独记录候选与 provider 身份。

## Linkage

- Task ID: 2026-11-27-ops-ingress-snapshot-collection
- Task Manifest: .harness/tasks/2026-11-27-ops-ingress-snapshot-collection/manifest.json
- Evidence Directory: .harness/evidence/2026-11-27-ops-ingress-snapshot-collection/
- Review File: .harness/evidence/2026-11-27-ops-ingress-snapshot-collection/review.md
- OpenSpec Change: none
- Change Ref: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-11-20-ops-review-remediation/plan.md

## Evidence Required

- commands.json 含真实执行状态/cwd/源码及构建身份
- summary.md 记录验收结果、runtime/visual gap 和来源判定
- review.md 为 findings-first 审查并含机器可读 linkage

## Human Gates

- 需求/范围偏好、门禁策略与豁免、最终视觉/功能验收按维护者三触点契约处理
- 生产变更与外部凭据操作需已有授权

## Rollback Plan

只新增只读采集接口与权限键，不改集群对象；回滚按代码提交回退，快照表可重新采集重建。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
