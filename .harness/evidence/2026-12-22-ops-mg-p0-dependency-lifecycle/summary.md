# 2026-12-22-ops-mg-p0-dependency-lifecycle 总结

## 交付

- `docs/architecture/module-governance/module-dependency-matrix.md`：P0-3 依赖矩阵，覆盖任务书 10 组重点依赖（17 条矩阵行 + 子行），每条附调用方/被调用方/接口/场景/核心或子功能/替代实现/关闭预期/直接内部引用/capability/证据路径。
- `docs/architecture/module-governance/module-lifecycle-inventory.md`：P0-6 后台任务与生命周期清单（25 行任务），含 Base Shutdown Hook 注册/执行顺序与缺口分析。

## 关键结论

1. **CMDB↔BizScope**：`Host.BusinessScopeID uint64` 默认 0；核心 CRUD 在 `BusinessScopeID==0` 时不调用 BizScope；`getBusinessScope` 在 reader 为 nil 时返回 `business.bizscope.readerNotConfigured`；`VisibleIDs` 仅 `credential` 使用；`HostService` 列表/详情未强制 BizScope 过滤。
2. **K8s↔CMDB**：核心集群/Workload 不依赖 CMDB；`k8s/install` 持有 `*host.HostService` 具体类型校验主机；`k8s/sync/infra_adapters.go` 直接读/写 `biz_cmdb_host` 表（跨模块直接写表，需 P2 收敛）。
3. **Deploy→Service**：真实强依赖（`service.Reader` + 状态回写 + 引用检查）；`Deploy→BizScope` 在 nil 时回退 `bizscope.NewService(db)` 形成隐式依赖。
4. **Observability**：直接 import `bizscope` 查表、直接 import `cmdb/host`；`bizScopeSvc` 参数仅赋值未见调用；Query Workspace/Query Policies/Ready/Preflight 是启动安全约束。
5. **File Distribution**：直接 import `cmdb` 包类型（非 capability 契约）；Job Authorization 走 Base 契约并在缺失时 fail-closed。
6. **生命周期**：存在未注册 Shutdown Hook（Observability AlertEvaluator、K8s backup reconciler）、使用 `context.Background()`（Observability、K8s RBAC/sync/backup）、停用时无条件启动（Deploy queue、CMDB schedule/recording、Observability、K8s RBAC/sync/backup）；多实例中仅 filedist/cmdb schedule/k8s sync 有分布式协调。
7. **Shutdown Hook 顺序**：`cmdb-webshell-sessions` → `cmdb-schedule-scheduler` → `cmdb-recording-retention` → `k8s-rbac-sync` → `k8s-sync-center` → `ops-background-loops`，执行时逆序。

## 边界

- 未修改任何业务代码、迁移、overlay 生成文件或 Base 文件。
- 数据权限/租户隔离/部门范围已标注为不可当普通可选集成。

## 验证

- 只读取证与门禁见 `commands.json`；harness 门禁待复跑。
