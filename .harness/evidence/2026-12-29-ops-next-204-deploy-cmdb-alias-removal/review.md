# NEXT-204 Review

## 结论

实现满足 ARCH-F-10 验收标准：Deploy 生产代码不再 import `business/cmdb`，类型/错误/接口全部通过 `business/capability` 消费；发现路径通过 `DeployReadCapabilityBinder` 解除直接构造 CMDB capability 的依赖，并保持非锁读语义。CMDB 兼容 alias 保留，外部/历史调用方不受影响。

## 安全与兼容性

- 未修改 Deploy/CMDB 业务行为、API、权限、数据库迁移、i18n 或 UI。
- `business.cmdb.selection.notConfigured/invalid/conflict` 错误与 ownership lock 语义保持不变。
- 测试文件仍可使用 CMDB 构造器；本任务验收只约束生产代码包级 import。
- 业务边界、strict boundary、编译与目标选择/预览/事务测试均通过。

## 剩余事项

- 本机 CGO `-race` 环境缺口：D: mingw gcc 链接失败，cygwin gcc 13 与 Go 1.26 runtime 不兼容；需在具备可用 Linux/Docker 或正确 mingw 工具链的环境补跑完整 `-race`。
- 完整 `deploy` 包全量测试超过 540s 超时（既有环境限制），已跑目标选择/预览/事务定向集合。
- 独立只读评审子代理未在本会话执行。
