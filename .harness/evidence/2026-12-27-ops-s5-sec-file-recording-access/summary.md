# 2026-12-27-ops-s5-sec-file-recording-access 总结

## 范围

路线图 S5 SEC-006 文件与录屏访问控制验收：文件管理/WebShell/录屏/下载、FileDist 存储与分发、Deploy 下载定向测试。仅新增任务包/证据/报告/状态文档；未修改产品代码、共享契约、权限码、Base、系统域、锁文件、已发布迁移、历史证据。

## 实跑结果

- 7 包定向测试 PASS（go-test-file-recording.log）：cmdb、cmdb/filemanager、cmdb/webshell、cmdb/recording、filedist、deploy 执行测试通过，cmdb/remote 该 pattern 无匹配测试。
- 覆盖文件管理鉴权/下载头/上传路由/文件名清洗/审计，WebShell 创建与 Attach Origin/一次性桥接，录屏 host 失败关闭/DataScope/租户策略/加密回放/保留清理/截断，FileDist 路径穿越/过滤/分发撤销/受限下载/租约，Deploy 下载双权限/脱敏/最终范围/损坏秘密失败关闭。

## 显式 gap

- 真实浏览器流式下载、录屏回放与 WebSocket/SSH 路径未在本切片执行（依赖真实环境与 S3 暂搁置）。
- 真实 S3/SFTP、对象存储与多实例租约未连接验证。
- 无独立只读评审子代理可用，采用实现代理验收自查并记录 review gap。

## 结论

SEC-006 文件与录屏访问控制定向测试通过（7 包中 6 包执行测试、cmdb/remote 该 pattern 无匹配测试）；保留外部环境、浏览器流式与独立评审 gap，未发现新 P0/P1。
