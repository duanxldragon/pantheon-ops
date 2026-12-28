# 2026-12-27-ops-s5-sec-remote-execution 总结

## 范围

路线图 S5 SEC-004 远程执行安全验收：运行 CMDB 命令/批量/脚本/WebShell/文件管理/录屏/远程事件与 Deploy 固定模板/SSH/来源 URL/秘密参数/取消定向 Go 测试，并运行 `check:security-patterns`。仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、菜单、DB、i18n、Base、系统域、锁文件、已发布迁移、历史归档 evidence 或安全 baseline。

## 实跑结果

- CMDB 9 包定向安全测试：cmdb、command、batch、script、webshell、filemanager、recording、remote 全部 PASS；schedule 该 pattern 无匹配测试（`go-test-remote.log`）。
- Deploy 定向远程安全测试：**PASS 29.3s**（`go-test-deploy-remote.log`），覆盖固定模板注入拒绝、SSH transport 主机密钥/取消、来源 URL 注入、内联秘密拒绝、秘密参数加密与预览脱敏、损坏秘密失败关闭等。
- `npm run check:security-patterns`：**FAILED**，29 fresh findings（`security-patterns.log`）：
  - 27 条 Go SQL Raw/Exec pattern 命中：均为参数化 `?` 占位符/静态 SQL（`GET_LOCK`/`RELEASE_LOCK`/`SELECT DATABASE()`/`schema_migrations`/种子 INSERT 等），非真实 SQL 注入；但 baseline 仅含 39 条旧指纹，未覆盖 business 新代码。
  - 2 条 Hardcoded password pattern 命中：`harbor_admin_password: '$ADMIN_PASSWORD'` 为固定模板 YAML 占位符，位于 `deploy_fixed_templates.go:632` 与本地生成二进制 `backend/.tmp/test-server.exe:66771`，非真实凭据。
  - 未自行 `--write-baseline`（需安全评审签认），门禁保持红色并登记为 P2 开放 finding。

## 显式 gap

- P2 open：`check:security-patterns` 29 项 fresh findings 需安全评审后重录 baseline 或代码消警；不要提交 `backend/.tmp/test-server.exe`。
- 未连接真实 Linux SSH 靶机/外部 Git/K8s；S3 暂搁置。
- 文件/录屏全矩阵归 SEC-006；秘密治理归 SEC-005；真实外部系统与独立评审 gap 已登记。
- SEC-005～SEC-010 尚未完成。

## 结论

SEC-004 远程执行定向测试通过，但静态安全模式门禁失败并已显式 triage 为 P2 open；不宣称门禁全绿。
