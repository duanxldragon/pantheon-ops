# 2026-12-24-ops-governance-residual-closeout 总结

## 交付范围

关闭模块治理验收矩阵残留 gap（除维护者明确搁置的 Windows WinRM 真机验收外全部关闭）：

- `capability.CMDBHostDiscoveryCapability` + CMDB 实现（`ListHostSnapshots`/`RecordHostConnectivity`）；`k8s/sync` VMProbeAdapter 与血缘改走 capability，组合根仅在 CMDB 启用时注入；集成关闭/能力缺失 fail-closed。`k8s/sync` 生产代码不再 import `cmdb/host` 或读写 `biz_cmdb_host`。
- 目标选择 DTO/错误/主 capability 收敛到 `business/capability/target_selection.go`，事务绑定使用 opaque `any` 句柄（capability 契约不含 GORM 类型）；`filedist` 不再 import `cmdb`；`cmdb` 保留类型别名兼容 `deploy`。
- K8s 无 `Lifecycle` 兼容路径创建可取消 `fallbackCtx` 并注册唯一命名 shutdown hook，`rbac/sync/backup` 不再以 `context.Background()` 启动后台循环。
- CI `.github/workflows/quality.yml` `docs-governance` 接入 `check:business-boundaries` 与 `check:module-governance` 阻断步骤。
- 修复本地 `verify:slice` 在 Windows 随机端口 `EACCES` 与 smoke 冷启动/加载竞态问题；新增跨租户 CMDB capability 回归测试。
- 归档本地后端 + Docker 隔离 Linux 靶机 4 条验收 lane 证据；Windows WinRM 真机验证按维护者要求搁置。

## 关键实现

- `backend/modules/business/capability/{capability,target_selection}.go`：`CMDBHostDiscoveryCapability`、`CMDBHostSnapshot`、共享 connectivity 常量、`TargetSelection`/`Result`/`Capability` 与 `DeployHostTarget`/`DeployHostResolveRequest`（均不暴露 GORM 类型）。
- `backend/modules/business/cmdb/capability.go`：CMDB 侧实现快照读取（`tenant.WithTenantScope`）与仅更新 `connectivity_state`/`connectivity_observed_at`/`updated_at` 的写入（`updated_at` 使用 `observedAt.UTC()`）。
- `backend/modules/business/cmdb/target_selection.go`：`WithTargetTransaction(handle any)` 绑定 `*gorm.DB`；类型别名指向 capability。
- `backend/modules/business/k8s/sync/{engine,infra_adapters,lineage}.go`：capability 注入、集成 gate、租户上下文传递、血缘主机索引改为快照投影；测试改用真实 CMDB capability。
- `backend/modules/business/filedist/*`：目标选择改用 `business/capability`。
- `backend/modules/business/k8s/k8s.go` + `opsinit/opsinit.go`：Options 透传 `HostDiscovery`，fallback 上下文与唯一 hook 名收敛。
- `backend/modules/business/observability/query_permit_test.go`：Redis 测试地址/密码按 obs→test→runtime 环境变量回退。
- `backend/modules/business/cmdb/capability_discovery_test.go`：双租户快照隔离、跨租户写入拒绝与平台权威字段保留测试。
- `.github/workflows/quality.yml`：接入 `check:business-boundaries`、`check:module-governance`。
- `frontend/tests/smoke/business/cmdb/cmdb-pages.spec.ts`：定时任务 smoke 在点击脚本下拉前等待 `.arco-select` 去除 `arco-select-disabled`。
- `frontend/tests/smoke/business/k8s/k8s-pages.spec.ts`：首个冷启动 smoke 用例 timeout 延长至 90s。
- `scripts/verify-slice.mjs`：`getFreePort` 改用 41000-41999 随机端口并去重，避开 Windows 保留端口段 EACCES。

## 验证

- `cd backend && go build ./...` PASS；`go vet` 受影响包 PASS；deploy 测试包编译 PASS。
- 本地 MySQL/Redis 定向单测：capability/filedist/opsinit/k8s/sync/cmdb 新增测试/observability PASS；deploy `Selection|Preview` 测试 PASS。
- Docker Linux `golang:1.26` CGO `-race`：capability/filedist/k8s(全子包)/opsinit PASS；cmdb/...（15 包）+ observability + modulegovernance PASS（observability 使用本地 Redis 经 `host.docker.internal`）。
- Windows 宿主 cygwin64 CGO `-race` 尝试命中 `ThreadSanitizer failed to allocate ... error code: 87`（既有环境限制），按仓库机制使用 Docker Linux 容器执行 `-race`。
- observability 本地 Redis 实跑 PASS（回退链可自动使用 `PANTHEON_TEST_REDIS_ADDR`/PASSWORD）；原 F-04 外部环境 gap 关闭。
- Linux 主机管理（本地真实后端 + Docker 隔离 Alpine SSH 靶机，fresh candidate binary）：
  - schedule lane **41/41 PASS**
  - batch lane **15/15 PASS**
  - agent lane **41/41 PASS**
  - destructive lane **21/21 PASS**
- `verify:slice --infra local --scope cmdb`：上一轮 **17 steps PASS**（smoke 26/26）；最终 refactor 后复跑结果见 `verify-slice-cmdb-report.json`。
- `verify:slice --infra local --scope k8s`：见 `verify-slice-k8s-report.json`（端口/smoke 稳定性修复后复跑；独立 k8s smoke 已 **20/20 passed**，归档 `k8s-smoke-standalone.log`）。
- CI/脚本契约：`npm run test:quality-workflow` 14/14 PASS。
- 静态/治理门禁：`check:business-foundation`、`check:module-governance`、`check:business-overlay`、`check:structure`、`check:encoding`、`check:inheritance-contract`、`check:docs-frontmatter`、`check:method-consumption`、`check:business-boundaries` 等通过（最终复跑见 commands.json）。
- 评审：按维护者指示由执行代理独立完成代码评审，结论 `approved`，R-01~R-06 全部关闭，无未解决 P0/P1/P2/P3（外部 Codex/Claude 评审通道当日不可用已注明）。

## 显式 gap

- Windows WinRM 真机验证搁置（维护者要求先保证 Linux 主机管理）。
