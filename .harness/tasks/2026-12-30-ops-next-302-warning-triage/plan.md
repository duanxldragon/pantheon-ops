# Plan: 2026-12-30-ops-next-302-warning-triage

1. 运行 `check-permission-contract --strict` 与 `check-audit-coverage --root .. --strict`，保存 22 条权限 warning 与 74 条审计 warning 基线；判断哪些文件与 Base 一致（Base-first）。
2. 逐条分类权限 warning：OPS list-near-action 正常项、遗留 Type F 基线、系统域 Base-first；输出 `permission-warning-triage.md`。
3. 逐条分类审计 warning：真实缺口（写 handler 缺语义审计标题）、只读/预览/探测 POST、委托 helper 已设元数据的误报、Base-first 共享项；输出 `audit-warning-triage.md`。
4. 修复 Ops business 真实缺口：deploy 凭据/导入 handler、filedist 12 个写 handler、observability 保存视图/删除 handler、applications 11 个写 handler 增加 `common.SetAuditMetadata`；不修改共享 checker 脚本或严格度。
5. 附带修复 `dependency_gate_test.go` 旧集成 ID `service.cmdb.host` → `applications.cmdb.host`，确保 applications 包测试通过。
6. 运行 `go build`、`go vet`、受影响 Go 包测试、Deploy 定向测试、权限/审计 checker、边界检查；归档日志与 before/after 计数，更新队列、STATUS、任务索引与证据。
