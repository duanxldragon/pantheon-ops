# EXECUTION_QUEUE

- [x] 新增 backend/modules/business/cmdb/webshell：会话绑定用户/租户/主机、一次性附加、并发/空闲/最大时长限制、Origin 校验、消息大小/类型校验与资源回收
- [ ] 新增 POST /api/v1/business/cmdb/hosts/:id/webshell/sessions 与 GET .../sessions/:sessionId/ws，绑定 business:cmdb:host:webshell 权限
- [ ] 新增前端 CmdbWebshellModal（@xterm/xterm + fit addon），主机详情页按权限展示入口，连接/已连接/断开/失败状态、输入输出、resize、关闭/离开清理与重连提示
- [ ] 补充 5 locale i18n、后端 seed、错误附录、协议文档与前后端自动化测试
- [ ] 自动化测试与静态检查
- [ ] 真实本地栈 / Linux 验收证据（按可用环境记录 gap）
- [ ] 独立只读评审与任务证据收口
