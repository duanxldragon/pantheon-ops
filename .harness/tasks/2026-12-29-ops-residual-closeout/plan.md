# Plan：2026-12-29-ops-residual-closeout

1. 修复 ArgoCD `TestConnection` 改用认证端点 `/api/v1/applications`，补充无效 token 拒绝与探测测试断言。
2. 新增 `000062` 幂等迁移（源位于 `backend/modules/business/observability/migrations/`，在 `business-overlay.json` `businessMigrations` 声明并复制到共享迁移链）：告警规则/事件 `resource_type/resource_id/resource_name/group_key/closed_by/closed_at` 与索引、`biz_observability_alert_evaluator_lease`；实现 F7 结构化资源关联、默认/显式分组、终态 close 接口（409 closed、幂等）与 AlertCenter 前端展示/操作/五语言。
3. 实现 MOD-007：AlertEvaluator 基于 MySQL 单行 CAS 租约的 leader 选举/续期/释放；FileDist 生命周期改为 leader/standby 轮询与可重启 TransferEngine，双副本共享期望配置可见。
4. 执行验证脚本：FLOW-013/F6 全场景、F7 告警 live、MOD-007 双副本 live、全角色浏览器 403 矩阵、RC1-R08 本地隔离演练（binlog PITR、密钥恢复、合成容量与 HTTP 基线），以及 Go 定向/完整 CGO `-race`、前端 type-check/lint/vitest/build。
5. 归档全部结果至 `.harness/evidence/2026-12-29-ops-residual-closeout/`，刷新 RC1-011 候选事实（Base v0.26.10、59 up/59 down/1 preflight），更新 S3/S4/S6/S7/S8/S9/ROADMAP/RC1 风险与准入记录/STATUS/TASK_INDEX。
6. 运行 intake/method-consumption/task-packet/evidence/review overlay/boundaries/evidence 等门禁，提交、推送、开 PR 合并到 main，并确认仅保留 main 分支。
