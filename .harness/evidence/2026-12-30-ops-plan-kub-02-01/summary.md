# KUB-02-01 模块依赖与所有权收口总结

## 交付内容

- **纯审计与边界测试切片**：未修改任何后端产品代码、schema/迁移、权限码、路由或 `i18nSeeds` 文案，未改 `frontend/src/modules/business/modulegovernance/**`（模块目录现有依赖声明与代码实际依赖一致，无需改 `catalog.go` 或 `business-overlay.json`）。
- 新增 `backend/modules/business/modulegovernance/k8s_ownership_test.go`（`-race` 实测通过，`golangci-lint` 0 issues）：
  - 目录与最小组合验证：`business.k8s` 的 `RequiredModules=[]`、`OptionalModules=[business.cmdb, business.bizscope]`、提供端口 `k8s.target.reader`；仅启用 K8s 而关闭 CMDB/Deploy/Applications/Observability/BizScope/Filedist/CICD 时 `ValidateActivation` 通过且 `EnabledSet` 与声明一致；反向验证 `business.deploy` 开启而 `cmdb` 关闭时按预期报 `ErrKeyDependencyMissing`。
  - AST 级静态边界锁定：扫描 `k8s` 全部非测试 Go 文件（百级文件量），断言不直接 import 兄弟业务域包（仅允许 `k8s` 自身及 `capability`/`secrets`/`shared`/`metrics` 内部支撑包）；`.Table()` 字面量仅允许 `biz_k8s_` 前缀或 6 张显式系统 IAM 种子表（`system_i18n`/`system_menu`/`system_role`/`system_role_menu`/`system_role_permission`/`system_user`）；`.Raw()`/`.Joins()` SQL 字面量与 `k8s/migrations/*.sql` 不得出现外来业务表前缀；校验 `Cluster.TableName()` 为 `biz_k8s_cluster`、`k8s.NewTargetReader(nil)` 实现 `bizcap.K8sTargetReader` 端口。
- 依赖与所有权审计产物（`ownership-audit.json` + `ownership-report.md`）：导出完整 14 项 catalog 与 14 项 integration 声明，形成 8 个业务模块的兄弟包 import、非 system 表数量、外来业务私表引用矩阵（**跨模块业务私表 `.Table()` 引用总数 = 0**）；记录组合根注入点、K8s 替代端口保护（`bizcap.HostLookupReader` 主机查找接口受 `hostLookup != nil` 与集成开关 `k8s.cmdb.remote_install` 双重保护、`bizcap.BizScopeReader`/`BizScopeReferenceReader` 业务域引用端口）与迁移/后台任务归属。
- 顺带修复核对中发现的 `service → applications` 改名遗留冒烟夹具（`frontend/tests/smoke/business/module-governance/module-governance-pages.spec.ts`）：必需集成 ID `deploy.service.state` 更新为当前目录真实 ID `deploy.applications.state`（`integration.go` 中 `Required: true`），依赖冲突用例行定位从已不存在的 `business.service` 改为 `business.applications`（`business.deploy` 强依赖 `business.applications`）。该 smoke 套件此前未纳入 CI `Smoke Sanity` 故漏改，本次已实测通过。

## 验证结果

- 静态检查与 `-race`：新增两个所有权测试在 CGO `-race` 下通过；整个 `./modules/business/modulegovernance/...` 包 `-race` 通过（8.06s）；本机 `golangci-lint` 对 `modulegovernance` 检查 **0 issues**。
- `npm run verify:slice -- --infra local`（独立临时库 `pantheon_ops_kub0201_slice` + 本机 Redis，`GOFLAGS=-p=1`）：**17/17 步全部通过**（含 `backend:go-test-race`、`backend:build-server` 以及隔离真实后端 smoke `test:smoke:business:module-governance` 2/2 用例，其中包含受限角色对治理接口的真实 403 校验）。
- `test:scripts` 322/322 PASS；`check:shared-drift` OK（0 非法漂移）；`check:task-packet` 0 error。
- 隔离真实后端 + 浏览器组合实测（`ui-evidence.json`，`ok=true`）：
  - 通过真实管理 API（离线 kubeconfig 配置校验，不发起外部集群连接）成功导入集群 `kub0201-imported`。
  - 受限角色（0 权限）直访 `PUT /business/module-governance/modules/business.cmdb/state`、`GET /business/k8s/clusters`、`PUT /business/k8s/clusters/:id` 均返回业务码 `403 permission.denied`，DB 中模块期望状态与集群名称前后不变（零越权副作用），受限用户访问治理页面渲染无权限提示（截图存档）。
  - 按依赖拓扑顺序（先 `deploy` 后 `cmdb`——先停 `cmdb` 时被治理校验按 `dependency_missing` 正确拦截，已实测记录）通过真实 API 将 `business.deploy`、`business.cmdb`、`business.observability`、`business.bizscope` 设为 `disabled`，`business.k8s` 保持 `enabled`。
  - 禁用上述可选模块后（遵循既有语义，desired 状态立即生效，运行时停用待重启保护由 KUB-02-02/03 承接），对已导入集群的列表查询、详情查询与改名更新全部返回 200 且 DB 名称更新为 `可选模块关闭后仍可管理`（无需 CMDB/BizScope 参与）。
  - 4 张正常页面截图（模块治理页与集群列表页的 1440 桌面与 390 窄屏、Light/Dark）全部 `overflow=0` 且关键内容可见，另有 1 张受限角色 403 页面截图。
