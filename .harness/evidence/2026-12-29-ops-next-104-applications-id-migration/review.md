# NEXT-104 Review

治理 ID 与集成 ID 已完成 canonical 迁移和旧 ID 兼容读取。`Service.Migrate` 只迁移状态表和集成状态表，不重写审计历史；旧/新冲突返回错误并回滚事务。前端 route guard 已对 `/business/service-catalog` 解析为 `business.applications`。
