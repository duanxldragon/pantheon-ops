# NEXT-302 Summary

完成权限合同 22 warning 与审计覆盖 74 warning 的逐条分类 triage，并修复 Ops business 侧低风险真实缺口。

## 分类结果

- 权限合同（0 finding / 22 warning）：17 条 Ops list 权限邻近动作提示确认为只读/导航门控正常项；1 条 Ops `deploy credential:list` Type F 遗留基线保持不改；4 条系统域项与 Base 同文件登记 Base-first。未修改权限码或 checker 严格度。详见 [permission-warning-triage.md](./permission-warning-triage.md)。
- 审计覆盖（修复前 0 finding / 74 warning / 521 write route）：27 条 Ops 业务真实缺口已修（deploy 凭据/导入 5、filedist 写 handler 17 条路由、observability 保存视图/删除 5）；11 条 applications 写 handler 已补 `SetAuditMetadata` 但共享 checker 仅匹配导出方法仍报未识别（Base-first checker 改进）；16 条只读/预览/探测 POST 或委托 helper 已设元数据的误报确认为正常；20 条 Base 共享/继承 system-auth 文件登记 Base-first。详见 [audit-warning-triage.md](./audit-warning-triage.md)。
- 修复后 `check-audit-coverage --root .. --strict`：**0 finding / 47 warning / 0 scan warning / 521 write route**（减少 27 条）；`check-permission-contract --root . --strict` 保持 0 finding / 22 warning。

## 代码变更（仅 Ops `business/*`）

- `deploy/deploy_handler.go`：凭据创建/更新/删除与包/模板导入增加语义审计标题。
- `filedist/filedist_handler.go`：存储创建/更新/删除、分片上传 init/chunk/complete、文件删除、任务创建/启动/取消/重试/删除增加语义审计标题。
- `observability/query_workspace_handler.go`：保存视图创建/更新、查询历史删除、保存视图删除增加语义审计标题。
- `applications/handler.go`：11 个写 handler 增加语义审计标题。
- `applications/dependency_gate_test.go`：修复 NEXT-104 遗留失败断言，集成 ID 由 `service.cmdb.host` 更新为 `applications.cmdb.host`。

未修改 Base/system/auth 共享文件、权限码、菜单、API、数据库、i18n、UI 或共享 checker 脚本。

## 验证

- `go build ./...` 通过；变更包 `go vet` 通过；`gofmt -l` 空。
- `go test -count=1 ./modules/business/applications/ ./modules/business/filedist/ ./modules/business/k8s/storage/ ./modules/business/observability/` 通过（41.2s / 42.8s / 5.1s / 78.4s）。
- Deploy 定向测试（凭据/导入/租户隔离）通过（18.7s）。
- `check-business-module-boundaries` 与 strict `check-boundaries` 0 finding。
- 显式 gap：本机 CGO `-race` 环境缺口沿用 NEXT-204 登记（D: mingw 链接失败、cygwin gcc 不兼容 Go 1.26）；无独立只读评审子代理执行。
