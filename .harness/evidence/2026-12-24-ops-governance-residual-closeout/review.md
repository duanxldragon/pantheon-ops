# 评审记录：2026-12-24-ops-governance-residual-closeout

## 评审状态

- 评审方式：按维护者 2026-12-24 指示由执行代理独立完成代码评审（Codex CLI / Claude Reviewer 子代理当时不可用：Codex 渠道 503、Claude 子代理模型不可用）；复审在 CI workflow、targetselection 契约收敛、smoke 稳定性与测试补充完成后执行。
- 评审对象：工作树收尾 diff（业务能力契约、CMDB/k8s/sync/filedist/opsinit、CI workflow、CMDB/k8s smoke 稳定性与任务证据）。
- 评审范围：跨模块边界、capability 契约、租户/DataScope、平台权威字段保护、集成关闭 fail-closed、后台任务生命周期、CI 门禁接线、测试覆盖与证据真实性。

## 核查结论

1. **跨模块边界**：`k8s/sync` 生产代码不再 import `cmdb/host` 或读写 `biz_cmdb_host`；`VMProbeAdapter` 与血缘均经 `capability.CMDBHostDiscoveryCapability`；`filedist` 不再 import `cmdb`；目标选择 DTO/错误/capability 已收敛到 `business/capability`，事务绑定以 opaque `any` 句柄避免 GORM 进入 capability 契约；`cmdb` 以类型别名保持 `deploy` 兼容。
2. **租户与字段保护**：`ListHostSnapshots`/`RecordHostConnectivity` 使用 `tenant.WithTenantScope`，与旧实现的 `e.Scoped`/`tenant_id = ?` 语义一致；只更新 `connectivity_state`/`connectivity_observed_at`/`updated_at`，不覆盖业务域、标签、负责人、生命周期等平台权威字段；新增 `capability_discovery_test.go` 覆盖跨租户隔离与平台字段保留。
3. **fail-closed**：CMDB 能力缺失、`k8s.cmdb.vm_discovery` 集成关闭时 `VMProbeAdapter.Discover` 返回 `business.module_governance.integration_disabled`；血缘跳过 CMDB 匹配并降级。
4. **生命周期**：无 Lifecycle 兼容路径创建可取消 `fallbackCtx` 并注册唯一命名的 shutdown hook，`rbacSvc.Start`/`syncEngine.Start`/`backup.StartBackground` 不再直接使用 `context.Background()`；真实组合根路径仍由 `LifecycleManager` 传入 ctx。
5. **CI 门禁**：`.github/workflows/quality.yml` `docs-governance` 新增 `npm run check:business-boundaries` 与 `npm run check:module-governance` 阻断步骤，模块治理静态检查接入 CI。
6. **验证与 smoke 稳定性**：`go build ./...`、`go vet` 通过；本地 MySQL/Redis 定向单测与 Docker Linux `golang:1.26` CGO `-race`（cmdb/observability/modulegovernance 与 capability/filedist/k8s/opsinit）通过；Linux 隔离靶机 schedule 41/41、batch 15/15、agent 41/41、destructive 21/21 通过；`verify:slice` cmdb 17 步 PASS（smoke 26/26）、k8s 复跑结果见报告与 `k8s-smoke-standalone.log`。smoke 修复：CMDB 定时任务用例等待 `.arco-select` 去除 disabled；k8s 首个用例延长冷启动预算至 90s；`verify-slice` 端口改为避开 Windows 保留端口段的 41000-41999 随机分配。
7. **范围**：未变更 HTTP API、权限码、菜单、i18n、数据库迁移或 Base-owned 文件；未跟踪用户任务书未修改。

## Findings

| 编号 | 级别 | 说明                                                                                         | 处置                                                                                                                                    |
| ---- | ---- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| R-01 | P3   | `shared/targetselection` 保留 `WithTargetTransaction(*gorm.DB)`（GORM 类型在 capability 外） | **closed**：DTO/错误/主 capability 移入 `business/capability`，事务绑定改为 opaque `any` 句柄；`shared/targetselection` 已删除          |
| R-02 | P3   | `observability` Redis 测试默认地址 `127.0.0.1:26316`，本地需额外环境变量                     | **closed**：测试按 `PANTHEON_OBSERVABILITY_TEST_REDIS_ADDR` → `PANTHEON_TEST_REDIS_ADDR` → `PANTHEON_REDIS_ADDR` → 26316 回退并同步密码 |
| R-03 | P3   | `ListHostSnapshots` 缺显式跨租户负向用例                                                     | **closed**：新增 `cmdb/capability_discovery_test.go` 覆盖双租户快照、跨租户写入拒绝与平台字段保留                                       |
| R-04 | P3   | `RecordHostConnectivity` 的 `updated_at` 使用写入时刻而非 probe 时间                         | **closed**：改为 `observedAt.UTC()`，与旧实现一致                                                                                       |
| R-05 | P3   | 无 Lifecycle 兼容路径固定 shutdown hook 名在重复 Init 时会覆盖                               | **closed**：改为 `k8s-background-context-<seq>` 唯一 hook 名（原子序号）                                                                |
| R-06 | P3   | CMDB 定时任务 smoke 存在 optionsLoading 点击竞态；k8s 首个 smoke 冷启动可能超过 30s          | **closed**：spec 等待 `.arco-select` 非 disabled；k8s 首用例 timeout 90s；`verify-slice` 改用非保留端口段                               |

无未解决 P0/P1/P2/P3 问题（CI workflow 已接入模块治理门禁）。

## Machine Readable

```json
{
  "taskId": "2026-12-24-ops-governance-residual-closeout",
  "reviewer": "Claude Code agent review completed independently at maintainer direction (external Codex/Claude reviewer channels unavailable on 2026-12-24)",
  "verdict": "approved",
  "tier": "L2",
  "reviewType": "manual-code-review",
  "reviewedAt": "2026-12-24",
  "linkage": {
    "taskManifest": ".harness/tasks/2026-12-24-ops-governance-residual-closeout/manifest.json",
    "taskPacket": "docs/harness/tasks/2026-12-24-ops-governance-residual-closeout.task.md",
    "evidence": ".harness/evidence/2026-12-24-ops-governance-residual-closeout/commands.json",
    "reviewFile": ".harness/evidence/2026-12-24-ops-governance-residual-closeout/review.md",
    "changeRef": "none",
    "planRefs": [
      ".harness/tasks/2026-12-24-ops-governance-residual-closeout/plan.md",
      ".harness/tasks/2026-12-24-ops-governance-residual-closeout/EXECUTION_QUEUE.md"
    ]
  },
  "findings": [
    {
      "id": "R-01",
      "severity": "P3",
      "status": "closed",
      "area": "architecture/contracts",
      "issue": "Capability DTOs and transactional target selection contract converged into business/capability with an opaque transaction handle; shared/targetselection package removed.",
      "files": [
        "backend/modules/business/capability/target_selection.go",
        "backend/modules/business/cmdb/target_selection.go"
      ]
    },
    {
      "id": "R-02",
      "severity": "P3",
      "status": "closed",
      "area": "verification/local-env",
      "issue": "Observability Redis test now falls back through PANTHEON_TEST_REDIS_ADDR/PANTHEON_REDIS_ADDR and matching passwords before the 26316 default.",
      "files": ["backend/modules/business/observability/query_permit_test.go"]
    },
    {
      "id": "R-03",
      "severity": "P3",
      "status": "closed",
      "area": "tests/tenant-coverage",
      "issue": "Added explicit cross-tenant negative and platform-field preservation test for CMDB host discovery capability.",
      "files": ["backend/modules/business/cmdb/capability_discovery_test.go"]
    },
    {
      "id": "R-04",
      "severity": "P3",
      "status": "closed",
      "area": "behaviour",
      "issue": "RecordHostConnectivity now writes observedAt.UTC() to updated_at, matching prior behaviour.",
      "files": ["backend/modules/business/cmdb/capability.go"]
    },
    {
      "id": "R-05",
      "severity": "P3",
      "status": "closed",
      "area": "lifecycle/legacy-fallback",
      "issue": "Fallback shutdown hook now uses a unique sequenced name so repeated Init does not overwrite earlier cancel hooks.",
      "files": ["backend/modules/business/k8s/k8s.go"]
    },
    {
      "id": "R-06",
      "severity": "P3",
      "status": "closed",
      "area": "verification/smoke-stability",
      "issue": "Stabilized CMDB schedule smoke loading wait and k8s first cold-start smoke timeout; verify-slice allocates ports outside Windows reserved ephemeral ranges.",
      "files": [
        "frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts",
        "frontend/tests/smoke/business/k8s/k8s-pages.spec.ts",
        "scripts/verify-slice.mjs"
      ]
    }
  ]
}
```
