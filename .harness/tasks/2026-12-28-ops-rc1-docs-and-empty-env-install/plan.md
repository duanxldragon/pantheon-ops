# Plan：2026-12-28-ops-rc1-docs-and-empty-env-install

1. 编写三份集中文档：运维排障手册、权限与安全手册、安装失败恢复清单，链接现有权威 runbook/合同，不复制平台规范。
2. 在隔离临时空库（`pantheon_rc1_empty_*`）以 `PANTHEON_ENV=production` 运行 `go build` 后端：
   - 缺 Redis：期望 fail-fast exit 1；
   - 缺安全 token secrets：期望 InitSecurityConfig 拒绝 exit 1；
   - 完整 env：迁移链、seed、healthz 200、admin 登录 code 200、`schema_migrations` 61 dirty=0、`system_user` admin=1；
   - DROP 临时库。
3. 归档脱敏结果 JSON/log，写 commands/summary/review 并更新 RC1-R10 记录。

## 验收

4/4 检查通过、证据脱敏、临时库已销毁；文档索引真实入口。
