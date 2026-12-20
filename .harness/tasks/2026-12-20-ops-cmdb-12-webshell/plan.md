# 2026-12-20-ops-cmdb-12-webshell 计划

## 目标

基于 CMDB-11 Shell Session Provider 在主机详情页交付安全 WebShell：REST 创建会话 + 一次性 WebSocket 附加、严格握手授权、Origin 校验、协议边界、资源回收与前端 xterm 终端。

## 切片

1. 新增 backend/modules/business/cmdb/webshell：会话绑定用户/租户/主机、一次性附加、并发/空闲/最大时长限制、Origin 校验、消息大小/类型校验与资源回收。
2. 新增 POST /api/v1/business/cmdb/hosts/:id/webshell/sessions 与 GET .../sessions/:sessionId/ws，绑定 business:cmdb:host:webshell 权限。
3. 新增前端 CmdbWebshellModal（@xterm/xterm + fit addon），主机详情页按权限展示入口，连接/已连接/断开/失败状态、输入输出、resize、关闭/离开清理与重连提示。
4. 补充 5 locale i18n、后端 seed、错误附录、协议文档与前后端自动化测试。

## 风险控制

- Base 只提供通用 requestlimits/鉴权/租户/DataScope/Audit，不迁入 SSH/SFTP/WebShell。
- 凭据只在后端解析；Host Key 严格匹配；所有日志/事件/响应不含凭据、私钥、终端或文件内容。
- 路径规范化 + RealPath 根内校验 + 符号链接逃逸防护；上传临时文件原子提交并清理。
- 每个切片独立测试/证据；真实 Linux 破坏性测试仅允许专用靶机。
