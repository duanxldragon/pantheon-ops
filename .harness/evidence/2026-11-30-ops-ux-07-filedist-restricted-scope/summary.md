# UX-07 文件分发受限角色授权合同 — Summary

## Candidate

- `pantheon-ops`, baseline `26b5f098` + uncommitted working tree; foundation `pantheon-base-v0.19.1` (`7f5cc804`).
- Maintainer decision: open department-level and self-level roles.

## Contract

| Scope                                    | Files / tasks                    | Storages  |
| ---------------------------------------- | -------------------------------- | --------- |
| all / admin                              | tenant-wide (previous behaviour) | full CRUD |
| self                                     | `owner_id = actor`               | denied    |
| dept                                     | `dept_id = actor.dept`           | denied    |
| dept+children / custom / empty / unknown | denied                           | denied    |

- 创建：受限角色必须提交 CMDB 目标选择（selection）；旧的“按地址直传”路径仅 all/admin 可用。
- 读：列表、详情、下载、目标、事件、进度统一按 owner/dept 过滤。
- 写：启动、取消、重试、删除任务、删除文件先按范围解析目标行；选中目标的任务在启动/重试/定时执行时仍通过 `AuthorizeFileDistribution` 重新校验，角色回收后 fail-closed。

## Changes

- 新增 `backend/modules/business/filedist/data_scope.go`：范围解析、路由门禁、存储门禁、文件/任务查询过滤。
- `filedist_handler.go`：门禁替换、存储路由额外门禁、受限创建拒绝旧路径、服务调用携带 DataScope。
- `storage_service.go` / `distribution_service.go`：读/写方法接受可选 DataScope 并应用过滤。
- 新增 `scoped_visibility_test.go`；更新 `data_scope_test.go`、`tenant_isolation_test.go` 以匹配新合同。

## Verification

| Check                                                   | Result     |
| ------------------------------------------------------- | ---------- |
| `go build ./...`                                        | pass       |
| `go test -count=1 ./modules/business/filedist/` (MySQL) | pass 11.2s |
| `go vet ./modules/business/filedist/`                   | pass       |

## Gaps

- 未跑真实 IAM/Casbin 回收矩阵与受限角色下的真实 SFTP 执行。
- 无独立 L2 评审。
