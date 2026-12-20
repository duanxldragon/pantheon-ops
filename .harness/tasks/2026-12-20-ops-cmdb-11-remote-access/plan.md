# 2026-12-20-ops-cmdb-11-remote-access 计划

## 目标

在 pantheon-ops 内实现安全、可清理、有上限的共享远程访问技术能力：复用 credential 与 Host Key 信任流程，提供 ShellSessionProvider 与 RemoteFileProvider，不依赖业务实现、不进入 pantheon-base。

## 切片

1. 新增 backend/modules/business/shared/remoteaccess：SSH 严格 Host Key 校验、连接/握手超时与取消、Shell PTY 会话与限制、SFTP 流式文件提供者、路径规范化与符号链接逃逸防护、原子上传与临时文件清理。
2. 复用 business/credential 解析主机默认凭据，缺失/停用/不支持/解密失败 fail-closed；不回退请求体或主机明文。
3. 新增 CMDB 主机远程目标解析与元数据事件表迁移 000055（biz_cmdb_host_remote_event），事件不含凭据、私钥、终端/文件内容或地址。
4. 单元测试覆盖 Host Key、凭据分类、超时/取消、并发上限、路径穿越/符号链接/上传清理与敏感信息不泄露。

## 风险控制

- Base 只提供通用 requestlimits/鉴权/租户/DataScope/Audit，不迁入 SSH/SFTP/WebShell。
- 凭据只在后端解析；Host Key 严格匹配；所有日志/事件/响应不含凭据、私钥、终端或文件内容。
- 路径规范化 + RealPath 根内校验 + 符号链接逃逸防护；上传临时文件原子提交并清理。
- 每个切片独立测试/证据；真实 Linux 破坏性测试仅允许专用靶机。
