# T14 扩展业务与异步链路租户隔离 — 验证摘要

状态：completed-with-gap（本包范围本地闭合；真实 provider 双租户验收移交 T19）

## 候选

- 仓库：pantheon-ops，HEAD `ce8e114f011b2492c755c6bb0b3993827b7fb4d6` + 未提交 T10/T12/T14 工作树
- Foundation：pantheon-base-v0.18.9（`pkg/tenant` 合同）
- 环境：本地 MySQL（`.env` `PANTHEON_DSN`，testmysql 每用例独立库并自动删除）；未使用真实 Redis 依赖

## 逐表分类（AST audit，53 张唯一表）

审计方法：解析 `business/*` 中所有带 `TableName()` 的模型并检测 `TenantID` 字段（脚本在 `backend/.tmp/tenantaudit`，非提交产物）。

| 分类              | 表                                                                                                       | 依据                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| tenant 直持（47） | bizscope、argocd*、filedist__、biz_deploy__、biz_service/biz_service_instance、biz_k8s__、obs_query__ 等 | 模型含 `tenant_id`，读写经 `tenant.WithTenantScope` 或请求上下文克隆   |
| 作用域派生        | `biz_application`                                                                                        | 无 tenant_id；由 `business_scope_id` 归属租户，写入时校验业务域        |
| 作用域/部门派生   | `biz_observability_target`                                                                               | 由 `business_scope_id`/`dept_id` 派生；登记为分类依据（未新增列）      |
| 部门派生          | `obs_alert_rule`、`obs_alert_event`、`obs_notification_channel`、`obs_notification_log`                  | `dept_id` 来自数据源/数据权限；dept 主键全局唯一，服务端强制 DataScope |
| 全局元数据        | `obs_schema_capability`                                                                                  | 平台内共享 capability 版本表，无业务行                                 |
| 投影（非 owner）  | `group.Host` → `biz_cmdb_host`                                                                           | 仅条件匹配用局部投影；真实所属模型 `cmdb/host.Host` 含 tenant_id       |

结论：没有“无 tenant_id 但实际承载租户业务行且无派生依据”的隐式共享表；剩余分类依据见上表与 known gaps。

## 本轮代码闭合

- cmdb/group：`GroupService` 增加 `WithTenantContext`/`tenantScoped`；List/GetByID/Update/Delete/GetMembers/Export/Import/父子校验全部走租户过滤；Create/Import 写入 `tenant_id`（由 `tenant.OwnerTenantID` 推导）；handler 逐请求绑定 `tenant.FromGin`；`group.Host` 投影补 `tenant_id` 列用于宿主过滤。
- 新增 `group_tenant_isolation_test.go`：双租户同名分组互不可见/不可改删/不可读成员；导入只解析本租户同名父分组；`tenant_id` 落库正确。
- argocd/filedist/k8s/observability：沿用已在工作树完成的租户上下文、webhook fail-closed、异步执行身份保持实现，本轮以定向回归复核。

## 验证结果

| 命令                                                                                                                                                  | 结果                                                          |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `go build ./modules/business/cmdb/...` + `go vet ./modules/business/cmdb/group/`                                                                      | 通过                                                          |
| `go test -run TestGroupTenantIsolation ./modules/business/cmdb/group/`                                                                                | ok 0.275s                                                     |
| `go test ./modules/business/cmdb/...`                                                                                                                 | 全绿（cmdb 10.7s / group 5.3s / host 21.8s / label 6.1s）     |
| `go test -run 'Tenant\|tenant' ./modules/business/cicd/... ./modules/business/filedist/ ./modules/business/k8s/... ./modules/business/observability/` | 全绿（argocd 84.9s / filedist 64.3s / observability 6.5s 等） |

## 显式 Gap

1. ArgoCD/Gitea webhook 的入站租户身份与密钥归属依赖 T12；路由挂载需要 Base 侧 CSRF 豁免 + 正式 foundation release（维护者 S2 未决），本包不越层修改 `internal/**`。
2. deploy 目标解析中的 group 条件链查询（`cmdb/capability.go`）未加租户过滤；宿主结果仍受 DataScope 约束，登记为分类缺口，未观察到跨租户读取。
3. service/deploy/cmdb 核心模块依赖 T01 的 DataScope/部门隔离合同；`tenant_id` 列保留但本轮不做请求级过滤。
4. 真实 ArgoCD/Gitea 双租户与真实异步回调验收移交 T19（115.190.251.143）。
