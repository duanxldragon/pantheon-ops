# K8s workload 命名空间归属 403 修正

## Candidate

HEAD `4aa76e2ad2a4fe19a62a385bd91d8bd7242b7684`（含未提交改动）。Base 锁定 pantheon-base-v0.19.1 / `7f5cc804b86394724d42a60dbbb559b610fa2279`。后端修正前 SHA256 `86FAB69D…`，修正后 `0184DF13…`。

## 问题

在 2026-12-03 的 115 真机只读旅程中，`GET /business/k8s/workloads` 与 Deployment Pod 列表把命名空间归属拒绝 `k8s.namespace.binding_required` 返回为 envelope code 500；同一候选的 service、ingress 与 Pod 日志流已按 403 处理。500 会让调用方误以为可重试，且与既有错误语义合同不一致。

## 修正

- `workloadErrorCode` 增加 namespace ownership 键分类：`k8s.namespace.binding_required`、`k8s.namespace.binding_invalid`、`k8s.namespace.action_forbidden` → 403；`common.ErrForbidden` → 403。
- 保留 `common.ErrConflict` → 409，避免落入 `common.CodeForError` 的 400 映射。
- `List` 与 `GetPods` 改用 `workloadErrorCode`，不再硬编码 `common.CodeError`。
- 新增 `TestWorkloadErrorCodeClassifiesNamespaceOwnership`。

## 验证

- `go test -count=1 ./modules/business/k8s/workload/...` 通过。
- `go vet` 与 `gofmt -l` 无发现。
- 重建隔离后端后实测：未绑定命名空间 `default` → envelope 403 `k8s.namespace.binding_required`；`kube-system` → 200。workload 列表与 Pod 列表结果一致，远端集群变更为 0。

## 显式 gap

- configmap、secret、storage、namespace handler 的同类 envelope code 仍未统一，留作后续任务。
- 未取得独立 L2 评审，登记为 review gap。
- 浏览器级 workload/Pod 子视图、events 与非管理员 RBAC 矩阵仍由 UX 审计/验收任务承接。

完整命令与边界见 [commands.json](commands.json)，自审见 [review.md](review.md)。
