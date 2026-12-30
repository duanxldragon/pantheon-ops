# Plan: 2026-12-29-ops-next-204-deploy-cmdb-alias-removal

1. 核对 `deploy/` 生产代码剩余 `cmdb.*` 引用，确认 DTO/接口/错误 alias 当前所在包。
2. 在 `business/capability` 增加 `DeployReadCapabilityBinder` 读取绑定接口，`cmdb` 实现 `BindReadDatabase`（不启用 ownership lock）。
3. 将 Deploy 生产代码的目标选择 DTO、错误和接口引用全部切到 `business/capability`，移除所有生产 `business/cmdb` import。
4. 运行编译、业务边界、strict boundary、CMDB/OpsInit 全包测试与 Deploy 目标选择/预览/事务定向测试；登记本机 CGO `-race` 环境缺口。
5. 更新模块治理勘误、capability 契约矩阵、任务队列、STATUS、任务包与 evidence。
