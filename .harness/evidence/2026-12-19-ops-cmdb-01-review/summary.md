# 2026-12-19-ops-cmdb-01-review 审查总结

## 结果

完成基于 `main` `440ea0c099c8966cd0fac3e63bd36a79cafeae31` 的 CMDB-01 只读审查，交付 `docs/reviews/cmdb/CMDB-01-CURRENT-STATE-REVIEW.md`（12 节），审查阶段未修改业务代码。

## 关键结论

- Host 已具备清晰的 `LifecycleState` / `ConnectivityState` / `ConnectivityObservedAt` / `SourceType` 语义拆分，未见重复时间字段；`Status` 为兼容投影，`UpdateStatus` 禁止直接写 `retired`。
- 租户隔离由 `TenantScopedBusinessGroup` + `Scoper`/`tenantScope` 双层保证；DataScope 经 `database.WithDataScope` 在列表/详情/更新/删除/导入导出链路生效；未发现 P0 越权或凭据明文响应。
- 凭据解析链路为 `HostService.resolveCollectAuth` → `CredentialResolver` → `opsinit/cmdb_credential_adapter.go` → `DeployService.ResolveCredentialForHost`；CMDB 包内未直接 import Deploy；SSH 指纹默认 fail-closed，超时有 context 与连接关闭。
- 依赖表确认 CMDB 不依赖 FileDist；Deploy/FileDist/K8s/Observability 通过公开能力使用 CMDB；唯一架构债为凭据适配器仍委托 Deploy 服务（D-07）。
- 确认 P1 缺陷：列表无后端排序/扩展过滤且 LIKE 未转义、更新无并发/字段校验、CSV 无预览与逐行格式校验、CRUD 审计缺失、前端无生命周期操作入口与批量删除逐项反馈。P2 保留项 D-07～D-13 已在报告记录。

## 验证

- `go test -count=1 ./modules/business/cmdb/...`（真实 MySQL 测试库）四包 PASS。
- 报告结论均给出代码路径/函数/测试/既有 evidence 路径；CMDB-02 实施清单与 round 2 复核见报告第 11/12 节。
- 独立只读评审记录见 `.harness/evidence/2026-12-19-ops-cmdb-01-review/review.md`。
