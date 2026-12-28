# 2026-12-27-ops-s5-sec-secret-hygiene 总结

## 范围

路线图 S5 SEC-005 秘密与凭据治理验收：6 包定向秘密/凭据 Go 测试 + 静态安全模式检查结果关联。仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、菜单、DB、i18n、Base、系统域、锁文件、已发布迁移、历史归档 evidence 或安全 baseline。

## 实跑结果

- 6/6 包定向秘密/凭据测试 PASS（`go-test-secrets.log`）：credential 加解密/密钥校验，secrets 生命周期/空值/无密钥/篡改，observability 通知/Webhook/邮箱 SMTP 私网与 CRLF/看板脱敏/数据源租户与限额，deploy 内联秘密拒绝/秘密参数加密/预览脱敏/不可读与旧重复秘密/损坏下载失败关闭，WebShell 主机密钥错误不泄露，K8s OIDC claim 前缀与 AllowedActions 精确匹配。
- `npm run check:security-patterns`：**FAILED 29 fresh findings**（`security-patterns.log`），triage 为 27 条参数化/静态 SQL pattern 未收录旧 baseline + 2 条 `$ADMIN_PASSWORD` 模板占位符（含本地生成二进制）误报；未自行重录 baseline，登记 P2 open。

## 显式 gap

- P2 open：security-pattern baseline 复审/rebaseline；不得提交 `backend/.tmp/test-server.exe`。
- 未连接真实 KMS/凭据存储、SMTP/Webhook、数据源、对象存储、K8s/OIDC provider 与 Linux 靶机（S3 暂搁置）。
- 无独立只读评审子代理（review gap 已记录）。
- S5 SEC-006～SEC-010 尚未验收。

## 结论

SEC-005 定向秘密/凭据测试通过；静态安全模式门禁失败已 triage 并登记 P2 open，不宣称全绿。
