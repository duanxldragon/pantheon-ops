# NEXT-204 Summary

ARCH-F-10 已收口：Deploy 生产代码 0 个 `deploy -> cmdb` import。目标选择/回写 DTO、接口与错误 alias 统一从 `business/capability` 消费；新增 `DeployReadCapabilityBinder.BindReadDatabase` 供发现路径获取不带 ownership lock 的读视图，CMDB 侧实现该方法并保留全部历史兼容 alias。未修改业务行为、API、权限、数据库、i18n 或 UI。

验证：`go build ./...` 通过；`check-business-module-boundaries` 与 strict `check-boundaries` 0 finding；`go test -count=1 ./modules/business/cmdb/ ./modules/business/opsinit/` 通过（35.2s/4.4s）；Deploy 目标选择/预览/事务定向测试通过（104.8s + 86.1s）；生产 `deploy` 目录 grep `business/cmdb"` 为 0。显式 gap：本机 CGO `-race` 因 gcc 链接环境不可用（D: mingw 链接失败、cygwin gcc 不兼容 Go 1.26 runtime），未运行；完整 `deploy` 包全量测试超时（540s，既有环境限制），已用目标选择/预览/事务定向集合覆盖本次改动路径。
