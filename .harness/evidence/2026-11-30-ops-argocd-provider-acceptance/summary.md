# Argo CD provider 验收（2026-12-03）

## 已验证

- 115 k3s 的 Argo CD v3.1.7 通过 Traefik `/argocd` 暴露；产品注册 server `115 ArgoCD live 20261203`，连接测试 `connected:true`。
- 集群内 Gitea 公共仓库 `accept/accept-repo`（`http://gitea.argocd.svc:3000/accept/accept-repo.git`，路径 `manifests`，分支 `main`）。
- 产品应用 `accept-live-app`：
  - create 200
  - refresh 200
  - sync 200（history 7 / 9 / 11 Succeeded）
  - rollback 到 v1 200（history 10 Succeeded）
  - 最终 live Argo CD 与产品本地状态均为 **Synced / Healthy**
  - `pantheon-accept` 中 `accept-argocd-config` ConfigMap 已落地并随 sync/rollback 更新
- 最小角色矩阵（一次性）：
  - `argo_viewer`：applications list 200；sync/refresh 403 `permission.denied`
  - `argo_operator`：list 200；sync/refresh 200
  - 角色/用户已在验收后删除，剩余仅 admin。

## 本轮修复

1. `historyMatchesObservation` 接受 Argo CD `comparedTo.source.targetRevision`，修复“请求 main、远端解析为 SHA”被误判为 revision mismatch。
2. `observedApplicationOutcome` 在 operation Succeeded 但应用因更新提交显示 OutOfSync 时，仍把本次 history 标记 Succeeded，避免 rollback 被 `syncInProgress` 阻塞。
3. 移除 reconciler 的 `UpdatedAt` 相等校验；并发状态写入不再让所有 observation 互相丢弃。
4. `cicd` seed 新增 `business:cicd:argocd:create` / `delete` action menu 行，非管理员角色可被授予写权限。

## 回执

- `POST /business/cicd/argocd/servers` + `/test` → `connected:true`
- `POST /applications` → id 2
- `POST /applications/2/sync` → 200；history 7/9/11 Succeeded
- `POST /applications/2/rollback` → 200；history 10 Succeeded
- `POST /applications/2/refresh` → 200；产品状态 Synced/Healthy
- `kubectl get application accept-live-app -n argocd` → `Synced Healthy`
- `kubectl get configmap accept-argocd-config -n pantheon-accept` → v1/v2 内容随 sync 变化
- viewer/operator 矩阵见 commands.json

完整环境与截图见 [2026-12-03 全量真机验收](../2026-12-03-ops-live-acceptance/summary.md)。
