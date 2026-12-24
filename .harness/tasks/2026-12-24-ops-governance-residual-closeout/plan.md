# 2026-12-24-ops-governance-residual-closeout 计划

## 目标

关闭 `.harness/evidence/2026-12-22-ops-mg-acceptance/acceptance-matrix.md` 与 `docs/reviews/module-governance/FINAL-ACCEPTANCE.md` 中仍开放的全部 gap（除维护者明确搁置的 Windows WinRM 真机验收）：

1. VMProbeAdapter 直接读写 `biz_cmdb_host` → 改走 `capability.CMDBHostDiscoveryCapability`（组合根仅在 CMDB 启用时注入，缺失/集成关闭返回 `business.module_governance.integration_disabled`）。
2. Filedist 直接 import `cmdb` 类型 → 目标选择契约收敛到 `business/capability/target_selection.go`（opaque 事务句柄，capability 契约不含 GORM 类型），cmdb 保留类型别名兼容 deploy。
3. K8s rbac/sync/backup 后台任务在无 Lifecycle 兼容路径使用可取消的模块上下文与唯一命名 shutdown hook 而非 `context.Background()`。
4. observability 既有 Redis 测试 → 测试 env 回退链 obs→test→runtime；本地 Redis 实跑并归档证据（外部环境 gap 关闭）。
5. 维护者授权关闭 CI gap：`quality.yml` `docs-governance` 接入 `check:business-boundaries` 与 `check:module-governance`。
6. 修复 `verify:slice` Windows 随机端口 EACCES（改用 41000-41999 非保留段）与 smoke 稳定性（CMDB 等待脚本下拉加载完、k8s 首用例冷启动 90s）。
7. 评审 R-01~R-06 全部关闭（含新增 `capability_discovery_test.go` 跨租户/平台字段回归、`observedAt.UTC()`、唯一 hook 名）。
8. 本地后端 + Docker 隔离 Linux SSH 靶机复验 CMDB Linux 主机管理闭环；Windows WinRM 真机验证按维护者要求搁置。
9. 验收矩阵、STATUS、TASK_INDEX 与 evidence 收口。

## 边界

- 只改 `pantheon-ops` 业务域、CI workflow、测试/证据/文档；不修改 Base、系统域、锁定快照、已发布迁移、权限/菜单/i18n/API。
- Windows WinRM 真机验收搁置（唯一保留 gap）。
