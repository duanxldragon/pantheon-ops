# Velero 备份与恢复工作流 — 证据

- 任务：`2026-11-27-ops-velero-workflow`（P1 / L2）
- 日期：2026-11-28
- 候选 HEAD：`855969f3`（工作树有未提交改动）
- 基线：`pantheon-base-v0.19.1`（`7f5cc804`）

## 结论

| 链路     | provider 行为                                                                                                                                                                        | 状态                                |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| 备份     | `CreateBackup` 经 Velero CRD client 创建 `backups`；provider 失败（含 deadline）把行标为 `Failed`；`DeleteBackup` 先删 CRD，失败返回 `backup.crd_delete_failed` 且保留行             | 通过（K8s API 为 stub，真实 MySQL） |
| 恢复     | `CreateRestore` 校验备份行后创建 `restores`；provider 失败标 `Failed`；删除同上                                                                                                      | 通过（K8s API 为 stub，真实 MySQL） |
| 计划     | `CreateSchedule` 创建 `schedules`，失败标 `phase=Failed`；暂停/恢复现在先把 `spec.suspend` 推到 CRD，成功后才改本地 `enabled`；reconciler 现在同步 `phase`/`lastBackup`/`nextBackup` | 通过（K8s API 为 stub，真实 MySQL） |
| 存储位置 | 仅本地登记表，无集群关联字段，因此不创建 BSL CRD；租户隔离与跨租户拒绝已有真实 MySQL 测试                                                                                            | 登记为未验证 provider 链路（gap）   |

- 后台 reconciler 租户归属成立：每条持久化行用自身 `tenant_id` 重建集群客户端；tenant 22 行引用 tenant 11 集群时查询被拒，行状态保持 `New`。
- 授权：四条链路的读/建/删及计划暂停恢复均有 `permission_routes.go` 绑定；此前 k8s 权限矩阵已实测 backup 建/删 403/200，恢复与计划的受限角色实测未单独重跑。

## 改动（3 个生产文件 + 1 个测试文件）

1. `backend/modules/business/k8s/backup/reconciler.go`
   - 新增 `reconcileSchedules` / `reconcileSchedule`：同步 `phase`、`lastBackup`、`nextBackup`，CRD 不存在时 `phase=Failed`；provider 读取错误不改行。
   - 新增仅测试可见的 `veleroClientFor` 注入点（nil 时走集群服务）。
2. `backend/modules/business/k8s/backup/backup_service.go`
   - 备份/计划创建前的集群校验改走 `veleroClient`（同一访问门，测试可注入）。
   - `PauseSchedule`/`ResumeSchedule` 改为 provider-first：先更新 CRD `spec.suspend`，失败返回 `schedule.crd_update_failed`，本地 `enabled` 不变。
   - 修正存储位置 CRUD 注释：不再声称推送/删除集群 CRD（实现一直是仅登记表）。
3. `backend/modules/business/k8s/backup/velero_client.go`
   - 新增 `SetScheduleSuspend`（get → 改 `spec.suspend` → update）。
4. `backend/modules/business/k8s/backup/velero_workflow_test.go`（新增）
   - 真实 MySQL + 动态 fake K8s client：四条链路的成功/失败、deadline 分类、暂停/恢复 provider 语义、reconciler 状态映射与计划同步、provider 错误保留原状态、跨租户后台拒绝。

## 验证命令

见 [commands.json](./commands.json)。关键结果：

- `go test ./modules/business/k8s/backup/ -count=1` → `ok ... 1.119s`
- `go test ./modules/business/k8s/... -count=1` → 14 个包全部 `ok`
- `go build ./...` → `BUILD_OK`
- `gofmt -l` / `go vet` 无输出

## 未验证 / gap

- **真实 Velero/K8s provider 未接通**：本机 `kubectl` 仅有 `docker-desktop` 上下文，`https://127.0.0.1:6443` 连接被拒；workspace 与 `.local/` 无 k3s/k8s33 kubeconfig。所有 provider 证据来自 stub K8s API + 产品真实 CRD 客户端代码路径，不等于真集群验收。
- **存储位置 BSL CRD 未管理**：`biz_velero_storage_location` 无 `cluster_id`，无法确定推送到哪个集群；`VeleroClient` 的 BSL 方法未被调用。需先设计“位置↔集群”关联，属独立决策。
- **`UpdateSchedule` 仍仅改库**：前端 `api.ts` 未暴露更新接口（只有创建/删除/暂停/恢复），且改名需删除+重建 CRD，语义未定；本包未改。
- 计划 reconciler 每个 tick 全表扫描（代码内有 `shortcut:` 注释），规模变大后需加过滤/分簇。
- 未接真实 provider，任务验收中的“真实 provider”按 manifest 允许的“明确记录为未验证”收口。
- 无独立评审人；最终功能验收留维护者。
- 改动未提交、未推送（会话统一收口时处理）。
