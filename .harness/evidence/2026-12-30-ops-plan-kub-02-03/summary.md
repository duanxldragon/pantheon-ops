# KUB-02-03 最小与反向组合收口总结

## 交付内容

- **三组合回归测试**：新增 `backend/modules/business/modulegovernance/combination_test.go`，锁定最小 Kubernetes、综合、传统主机三种组合的可见模块集合、拓扑启动顺序覆盖启用模块且不包含禁用模块、集成依赖校验与负向边界（必需依赖缺失拒绝启用、内部模块不可停用；未知/重复模块由既有目录校验测试覆盖）。仅测试文件，无产品代码、接口、迁移、权限码、菜单、审计或 i18n 变更。
- **同一构建三组合运行态证据**：`runtime-evidence.json` 使用同一个编译产物（SHA-256 `548d744e64bc52aabc2b073365f400a58835e79a92c0d5f955ad31405688735d`）在隔离临时 MySQL 库 + 本机 Redis 上依次运行三组合，仅通过既有模块治理 API 修改期望状态并重启进程切换组合；临时库运行结束后已删除，证据脱敏（不记录密码、Token、Cookie 或凭据）。

| 组合                              | 启用可见模块              | Go 进程数 | 启动工作集 / 峰值工作集 / 私有内存 | 运行中后台任务 | 关键结果                                                                                                                         |
| --------------------------------- | ------------------------- | --------: | ---------------------------------- | -------------: | -------------------------------------------------------------------------------------------------------------------------------- |
| 综合 comprehensive                | 全部 8 个                 |         1 | 59.9 / 61.7 / 79.6 MiB             |             10 | 8 个模块入口均已挂载；依赖守卫拒绝在 `business.deploy` 启用时停用 `business.cmdb`；CMDB/Deploy 读写可用；受限角色 403 且零副作用 |
| 最小 Kubernetes minimalKubernetes | 仅 `business.k8s`         |         1 | 55.2 / 55.5 / 75.6 MiB             |              3 | 仅 K8s 入口与后台任务挂载；CMDB/Deploy 入口卸载（404），原有主机/部署包/模板数据保留；受限角色 403 且零副作用                    |
| 传统主机 traditionalHost          | 除 `business.k8s` 外 7 个 |         1 | 56.7 / 57.3 / 76.2 MiB             |              7 | K8s 路由卸载（读/写均 404）且无 K8s 后台任务；CMDB/Deploy 可用并新增主机、部署包、模板成功；旧数据保留；受限角色 403 且零副作用  |

- 三组合均在管理端只运行 **1 个 Go 进程**，进程内 Go 子进程数为 1；后台任务仅由已启用模块调度（传统主机组合保留 `deploy-queue-reconciler` 等 7 个任务，最小 Kubernetes 组合仅保留 3 个 K8s 任务）。
- 数据保留：综合组合新建主机 `id=1`、部署包 `id=8`、模板 `id=9`；传统主机组合保留并对账到主机 `id=2`、部署包 `id=9`、模板 `id=10`，最终库计数 `hosts=2 / packages=9 / templates=10`，`business.k8s` 期望禁用、`business.cmdb` 期望启用。
- 受限角色：诊断、治理启停、K8s、CMDB 读写、Deploy 读接口均返回 403；受限操作前后数据库业务行数与模块期望状态计数一致（零越权副作用）。
- 接口/迁移/权限/审计/i18n：均无变更；复用既有模块治理、CMDB、Deploy 与 K8s 接口、权限码和 i18n key，无新增表、列或迁移。

## 验证结果

- `npm run check:intake -- --card .harness/tasks/2026-12-30-ops-plan-kub-02-03/intake.md`：通过。
- `npm run verify:slice -- --infra local`：**12/12 步通过**（含编码、结构、边界、权限合同、UI 质量门禁、业务边界、业务 overlay、业务 UI 合同、GORM SQL 字面量、Go `-race` 包级测试、服务端构建、`module-governance` 浏览器 smoke 2/2）。摘要见 `verify-slice-summary.json`。
- `go test -race ./modules/business/modulegovernance/...`：通过（`verify:slice` 中 5.867s）。
- `golangci-lint run --new-from-rev=origin/main ./modules/business/modulegovernance`：**0 issues**（已修复 `combination_test.go` 的 1 条 `revive` 风格告警）。
- `npm run check:shared-drift`：OK（965 个共享文件，954 一致、11 白名单漂移、54 个派生业务迁移校验）。
- `npm run test:scripts`：**322/322 通过**。
- `npm run check:task-packet`：通过（0 error）。
- 运行态证据脚本：`ok=true`，**119 项检查全部通过**，记录于 `runtime-evidence.json`。

## 说明与边界

- 本任务未改 UI，无需新增截图。
- 运行态对 CMDB/Deploy 覆盖列表查询、新增与旧数据字段保留；未执行更新/删除 CRUD 与旧版 `/api/v1/install` 直访，受限零副作用按业务表行数与模块期望状态计数核对。
- 内存数据来自本机 Windows 进程 `WorkingSet64` / `PeakWorkingSet64` / `PrivateMemorySize64` 采样（单一 Go 进程，在运行期检查前后采样），用于同机三组合相对比较；不代表生产硬件保证值。
- 真实生产/信创硬件与 Base 共享域不在本任务范围。
