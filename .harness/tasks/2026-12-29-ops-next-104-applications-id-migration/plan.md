# NEXT-104 Plan

1. 将模块治理 catalog canonical ID 改为 `business.applications`，将四个 Service 集成 ID 改为 Applications 前缀。
2. 在 `Service.Migrate` 中迁移旧状态记录；同状态合并，冲突失败，不重写审计历史。
3. 对旧 ID 提供兼容读取，对外写入 canonical 新 ID；更新 OpsInit/Applications/Deploy 依赖检查。
4. 用内存数据库测试旧记录、冲突与 replay 幂等。
