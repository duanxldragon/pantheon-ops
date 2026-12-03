# Task Packet: 2026-12-03-ops-k8s-workload-envelope-code

K8s workload 命名空间归属拒绝统一返回 403

## Goal

修正 K8s workload 列表与 Pod 列表把命名空间归属拒绝（`k8s.namespace.binding_required`）映射为 envelope code 500 的问题，使其与 service、ingress、Pod 日志流已采用的 403 契约一致，并补可回归的单元测试与真机复验。

## Primary Layer

business/*

## Dependency Layers

仅业务域 `backend/modules/business/k8s/workload`。共享响应信封与 `common.CodeForbidden` 由锁定 Base 提供，不在本包修改。

## Harness Profile

- Template: admin-platform
- Overlay: pantheon-ops
- Coverage Dimensions:
  - behaviour
  - architecture-fitness
  - runtime-quality

## Contract Anchors

- `AGENTS.md`
- `docs/designs/BUSINESS_ERROR_SEMANTICS_APPENDIX.md`
- `docs/designs/BUSINESS_QA_ACCEPTANCE_PLAN.md`
- `.harness/tasks/2026-11-27-ops-ingress-snapshot-collection/manifest.json`

## Scope

### In

- `workloadErrorCode` 识别 `k8s.namespace.binding_required`、`k8s.namespace.binding_invalid`、`k8s.namespace.action_forbidden` 并返回 403；`common.ErrForbidden` 同样返回 403。
- workload `List` 与 `GetPods` 改用该映射，不再硬编码 `common.CodeError`。
- 新增 `TestWorkloadErrorCodeClassifiesNamespaceOwnership`，并保留既有 409 conflict 回归。
- 在隔离副本 + 真实 115 集群上复验未绑定命名空间 403、绑定命名空间 200。

### Out

- configmap、secret、storage、namespace handler 的同类 envelope code 统一（记录为显式后续 gap）。
- 浏览器级 workload/Pod 子视图、Kubernetes events 与非管理员 RBAC 矩阵（仍归 UX-00-AUDIT-K8S / UX-06）。
- Argo CD / OBS provider 验收。

## Expected Files

### Create

- `.harness/tasks/2026-12-03-ops-k8s-workload-envelope-code/2026-12-03-ops-k8s-workload-envelope-code.task.md`
- `.harness/tasks/2026-12-03-ops-k8s-workload-envelope-code/manifest.json`
- `.harness/evidence/2026-12-03-ops-k8s-workload-envelope-code/commands.json`
- `.harness/evidence/2026-12-03-ops-k8s-workload-envelope-code/summary.md`
- `.harness/evidence/2026-12-03-ops-k8s-workload-envelope-code/review.md`

### Modify

- `backend/modules/business/k8s/workload/workload_handler.go`
- `backend/modules/business/k8s/workload/workload_handler_test.go`
- `.harness/STATUS.md`
- `.harness/TASK_INDEX.md`

### Do Not Touch

- `backend/modules/system/**`、`backend/internal/**`、`frontend/src/core/**`
- `foundation-release.lock.json`
- 已归档历史证据原件

## Implementation Notes

- 复用 ingress/service handler 已有的“匿名 ownership 键 → 403”分类模式，不新增共享抽象。
- 保留 `common.ErrConflict` → 409 的既有语义，避免与 `common.CodeForError` 的 400 冲突映射混淆。
- 真机复验只读，不对集群做写操作。

### Source References

- `backend/modules/business/k8s/service/handler.go`（`failServiceError`）
- `backend/modules/business/k8s/ingress/ingress.go`（`ingressErrorCode`）
- `.harness/evidence/2026-12-02-ops-ux-audit-k8s/live-115-workload-pods-2026-12-03.json`

## Verification Plan

- `go test -count=1 ./modules/business/k8s/workload/...`
- `go vet ./modules/business/k8s/workload/...`
- `gofmt -l` 对改动文件
- 重建后端并对 `/business/k8s/workloads` 与 `/clusters/1/workloads/:namespace/:kind/:name/pods` 做未绑定/绑定命名空间探针。

### Acceptance Criteria

- 未绑定命名空间返回 envelope code 403 且 message 为 `k8s.namespace.binding_required`，不再返回 500。
- 已绑定命名空间仍返回 200 与真实 workload/Pod 数据。
- 过期 resourceVersion 仍返回 409。
- 单元测试、`go vet`、`gofmt` 与真机探针均有回执。

## Linkage

- Task ID: 2026-12-03-ops-k8s-workload-envelope-code
- Task Manifest: .harness/tasks/2026-12-03-ops-k8s-workload-envelope-code/manifest.json
- OpenSpec Change: none
- Superpowers Plan: none
- Plan References: .harness/tasks/2026-12-02-ops-ux-overhaul/plan.md
- Evidence Directory: .harness/evidence/2026-12-03-ops-k8s-workload-envelope-code/
- Review File: .harness/evidence/2026-12-03-ops-k8s-workload-envelope-code/review.md

## Evidence Required

- commands.json 记录命令、cwd、状态和关键输出。
- summary.md 记录候选、环境、复验边界和显式 gap。
- review.md 记录 findings-first 自审和 review gap。

## Human Gates

- 无强制人工门禁；独立 L2 评审未取得，登记为显式 review gap。

## Completion Checklist

- [x] Layer and boundary declared
- [x] Contract anchors read
- [x] Verification run or exception recorded
- [x] Evidence saved or summarized
- [x] Review completed
