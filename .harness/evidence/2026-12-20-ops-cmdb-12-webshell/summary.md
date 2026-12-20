# 2026-12-20-ops-cmdb-12-webshell 收口总结

## 范围

基于 CMDB-11 Shell Session Provider，在 CMDB 主机详情页交付浏览器交互式 WebShell 闭环（CMDB-12）。

## 交付结果

- **后端 `backend/modules/business/cmdb/webshell`**：
  - REST `POST /api/v1/business/cmdb/hosts/:id/webshell/sessions` 创建会话；创建前完成认证、租户、DataScope、主机可见性、`business:cmdb:host:webshell` 权限、凭据与 Host Key 校验，并在返回前打开 SSH PTY 以同步暴露失败。
  - WebSocket `GET /api/v1/business/cmdb/hosts/:id/webshell/sessions/:sessionId/ws` 一次性附加：握手前复核认证/租户/DataScope/主机/会话归属/Origin（同源或 `PANTHEON_ALLOWED_ORIGINS` allowlist），绑定创建用户，仅可成功附加一次；二次附加/过期/跨用户拒绝并记录事件。
  - 协议：服务端→客户端 Binary 为原始 PTY 字节，Text 为 JSON 控制消息 `ready`/`exit`/`error`/`pong`；客户端→服务端仅接受 Text JSON `input`（≤16KiB）、`resize`（cols 20..500、rows 5..200）、`ping`、`close`；未知类型/未知字段/非法尺寸/超限/二进制客户端帧拒绝并记录 `webshell.protocol_violation`。
  - 资源上限：消息大小、输入上限、会话并发、空闲超时、最大时长（默认 25m，配合 Base 30m 路由请求超时上限）；所有退出路径（正常关闭、客户端断开、SSH 断开、超时、取消、服务关闭）释放 WebSocket、SSH session/channel 与底层连接；不录制、不回放、不共享会话。
  - 元数据事件与审计标题仅含状态/时长/字节计数/错误 key 等，不含终端内容、凭据、私钥或目标地址。
- **权限/i18n/菜单**：`business:cmdb:host:webshell` 路由绑定、菜单 seed、权限校验测试、5 locale 文案与错误文案 seed 同步。
- **前端**：`CmdbWebshellModal.tsx` 使用 `@xterm/xterm@6.0.0` + `@xterm/addon-fit@0.11.0`（`package.json`/`package-lock.json` 锁定），主机详情按权限展示入口；REST 创建 + WebSocket 附加、resize/ping-pong/close、断线/退出/超时/无凭据错误态与重试；5 locale 一致；`cmdb.css` 样式遵循现有 Design Token/组件规范。
- **边界**：仅通过 CMDB-11 `ShellSessionProvider` 接口，不直接依赖 SSH 实现；不进入 Base；不依赖 Deploy/FileDist。

## 评审修复（独立只读评审后）

- **会话撤销策略（F-07，P2 文档化）**：中英文设计文档明确认证/租户/DataScope/主机/RBAC/Origin 在创建会话与 WebSocket 附加握手时校验；已附加会话不周期复查登出/权限撤销，暴露窗口由最大时长（默认 25m）与空闲超时（默认 5m）限制，管理端中途强制踢出不在本批范围。
- **共享层修复**：评审发现的 SFTP 超时/取消（F-02）、取消后事件丢失（F-03）已在 `shared/remoteaccess` 修复，WebShell 复用同一层随之生效（测试覆盖）。

## 验证摘要

- `go test -race -count=1 ./modules/business/cmdb/webshell` PASS：覆盖服务/处理器/协议/一次性附加/Origin/权限/会话上限/清理/脱敏。
- 前端 `type-check`、`eslint`、CMDB Vitest（含 `webshell-modal.test.tsx`）、全量 unit、build PASS。
- 真实后端 Playwright smoke（`verify:slice` 隔离栈 + 真实 MySQL/Redis，15 passed）验证无凭据主机入口与 WebShell 错误/重试态；截图归档 `ui/cmdb-host-webshell-entry.png`（同时归档于批次验收 evidence）。

## 已知缺口

- 真实 Linux 真机已通过 API/WebSocket 验证 UTF-8 输入输出、resize、ping/pong、主动关闭与一次性附加；浏览器 xterm 端到端连接真实 SSH 主机的交互路径未在 Playwright 中直连真机（受共享靶机凭据不落浏览器与 UI 测试隔离约束），由 Vitest 组件测试 + 本地真实后端入口态 smoke + 真机 WebSocket 协议验收组合覆盖。
- 空闲超时/最大时长/并发上限与浏览器异常断开的长时间真机观察由服务端自动化测试覆盖；未在共享靶机等待 25m 空闲窗口。
