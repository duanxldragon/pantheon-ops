# 2026-12-22-ops-mg-p0-decoupling-boundaries 总结

## 交付

- `docs/architecture/module-governance/cmdb-bizscope-decoupling.md`：P0-4 逐项核查表 + 任务书 5 个设计问题结论。
- `docs/architecture/module-governance/k8s-cmdb-decoupling.md`：P0-5 子目录核查表 + InitK8sModule 依赖使用 + 6 个设计问题结论。
- `docs/architecture/module-governance/frontend-backend-module-registration.md`：P0-7 注册链 + 7 个问题回答 + 3 项注册不一致。
- `docs/architecture/module-governance/settings-boundary.md`：P0-8 Base 能力核查 + 配置类型归属表 + 契约缺口与 Base-first 建议。

## 关键结论

1. CMDB 核心可在无 BizScope 时运行：`BusinessScopeID` 默认 0 可空；创建/更新/导入/Agent 上报仅在带业务域时调用 BizScope；列表/详情数据权限来自租户 + Base DataScope，不来自 BizScope。关闭关联不会扩大 DataScope；`credential` 在 `bizScopeReader==nil` 时 fail-closed 必须保持。
2. K8s 核心不依赖 CMDB；CMDB 依赖集中在 `k8s/install`（持有 `*host.HostService` 具体类型）与 `k8s/sync/infra_adapters.go`（直接写 `biz_cmdb_host` 表）。BizScope 仅用于 cluster 归属校验与 sync 血缘名称（可降级）。
3. 前端路由静态聚合、无后端模块状态门控；发现 `business-overlay.json` components 缺 3 个 CMDB 键（script/schedule/agent）与前端双聚合入口不一致。
4. Base Business Runtime Settings 只读、无写入/版本契约；Ops 当前未注册任何业务运行时设置；模块启停/集成状态建议 Ops 专用表，普通运行参数优先 Base 契约，缺失写入能力走 Base-first。

## 边界

- 未修改任何业务代码、迁移、overlay 生成文件或 Base 文件。

## 验证

- 只读取证与门禁见 `commands.json`；harness 门禁待复跑。
