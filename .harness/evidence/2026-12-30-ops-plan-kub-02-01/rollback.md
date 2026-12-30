# KUB-02-01 Rollback 说明

- 本任务为审计核对 + 新增测试文件（`k8s_ownership_test.go`）+ 既有 smoke 断言 ID 同步，未修改任何产品 Go/TS 逻辑、数据库迁移、schema、权限码或路由。
- 回退方式：`git revert` 本任务 squash merge 提交即可移除新增测试并恢复 smoke 测试原断言（注意：若 `main` 上 `service → applications` 改名仍生效，恢复旧 smoke 断言会使 `test:smoke:business:module-governance` 重新失败，故建议仅 revert 新测试文件而保留 smoke ID 修正）。
- 隔离证据脚本使用的临时数据库（`pantheon_ops_kub0201_slice`、`pantheon_ops_kub0201_ui_*`）在运行结束后均已自动 DROP，不留测试数据残留。
