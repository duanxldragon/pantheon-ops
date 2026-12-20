# EXECUTION_QUEUE

- [x] 新增 backend/modules/business/shared/remoteaccess：SSH 严格 Host Key 校验、连接/握手超时与取消、Shell PTY 会话与限制、SFTP 流式文件提供者、路径规范化与符号链接逃逸防护、原子上传与临时文件清理
- [ ] 复用 business/credential 解析主机默认凭据，缺失/停用/不支持/解密失败 fail-closed；不回退请求体或主机明文
- [ ] 新增 CMDB 主机远程目标解析与元数据事件表迁移 000055（biz_cmdb_host_remote_event），事件不含凭据、私钥、终端/文件内容或地址
- [ ] 单元测试覆盖 Host Key、凭据分类、超时/取消、并发上限、路径穿越/符号链接/上传清理与敏感信息不泄露
- [ ] 自动化测试与静态检查
- [ ] 真实本地栈 / Linux 验收证据（按可用环境记录 gap）
- [ ] 独立只读评审与任务证据收口
