# 2026-12-20-ops-cmdb-13-file-manager 收口总结

## 范围

基于 CMDB-11 Remote File Provider，在 CMDB 主机详情页交付单主机 SFTP 文件管理闭环（CMDB-13）。

## 交付结果

- **后端 `backend/modules/business/cmdb/filemanager`**：
  - REST API：`GET /hosts/:id/files`（目录列表）、`GET /hosts/:id/files/download`（流式下载）、`POST /hosts/:id/files/upload?path=&overwrite=`（原始请求体流式上传）、`POST /hosts/:id/files/directories`（mkdir）、`POST /hosts/:id/files/rename`（重命名）、`DELETE /hosts/:id/files`（删除文件或空目录）。
  - 授权：每个入口经 Base 认证/租户/DataScope/RBAC 中间件，并显式绑定租户与用户上下文；读接口绑定 `business:cmdb:host:file-read`，写接口绑定 `business:cmdb:host:file-write`；主机不可见/越权 fail-closed。
  - 安全与语义：虚拟根为 SFTP 登录 home；所有路径经规范化并拒绝 `../`、编码/双重编码绕过、反斜杠、控制字符；`RealPath` 根内校验拒绝符号链接逃逸；下载固定 `application/octet-stream` + `nosniff` + attachment 头；上传同目录临时文件流式写入并原子提交，失败/取消/超限清理；默认目标已存在拒绝，`overwrite=true` 才覆盖；重命名目标冲突拒绝；非空目录、根目录、符号链接删除/修改拒绝。
  - 路由策略：`cmdb/request_limits.go` 向 Base `requestlimits` 注册上传 256MiB / 15m、下载 15m、WS attach `ShellMaxDuration+1m` 等策略；事件/错误仅含元数据，不含文件内容、凭据、私钥或目标地址。
- **权限/i18n/菜单**：`business:cmdb:host:file-read`、`business:cmdb:host:file-write` 路由绑定、菜单 seed、5 locale 文案与 canonical 错误 key 同步。
- **前端**：`CmdbFileManagerModal.tsx` 支持目录浏览/进入/返回根目录/刷新、列表、上传（进度与取消）、下载、新建目录、重命名、删除、冲突提示与覆盖确认、非空目录/错误/加载/空态；主机详情按权限展示入口；`host/api.ts` 提供 REST 与 XHR 进度/取消/事件辅助；5 locale 一致；样式遵循现有 Design Token/组件规范。
- **边界**：仅经 CMDB-11 `RemoteFileProvider`，不复用/依赖 FileDist 业务实现；不进入 Base。

## 评审修复（独立只读评审后）

- **F-01（P1）Base Audit 不再读取/落盘文件上传内容**：`cmdb.RegisterRemoteAuditRoutes` 将 WebShell 与文件管理 8 条路由注册为 Base `auditpolicy` metadata-only 路由（`InitCmdbRemoteAccess` 调用，位于 auditpolicy seal 之前）。`OperationLogMiddleware` 对命中路由不读取请求体、不安装响应缓冲，`system_log_oper.oper_param` 仅保存安全元数据。新增集成测试验证 `application/json` 上传体在中间件层 0 次读取、`system_log_oper` 不含文件内容且记录成功元数据。
- **F-02/F-03（P1）共享 SFTP 超时/取消与事件**：文件操作 deadline 透传到 TCP 连接，初始化与阻塞 I/O 可被超时/取消中断；上传被中断后通过独立有界连接清理临时文件；事件写入脱离请求取消并保留租户上下文（5s 有界），失败/取消事件不丢失。详见 CMDB-11 summary。
- **P2 修复/记录**：F-05 下载流累计字节限制、F-06 body 读取错误分类（`http.MaxBytesError`→`tooLarge`、`io.ErrUnexpectedEOF`→`cancelled`、其他→`operationFailed`）已修复；F-08 文档上传上限改为 256 MiB；F-12 浏览器下载使用 XHR `responseType=blob` 仍会将大文件缓存在标签页内存，登记为 P2 follow-up（当前 12MiB 真机验证可接受，后续大文件 UI 可改为流式下载/下载令牌）。

## 验证摘要

- `go test -race -count=1 ./modules/business/cmdb/filemanager` PASS：覆盖服务/处理器、路径与符号链接安全、临时文件原子提交与失败清理、冲突与 overwrite、非空目录/根/符号链接拒绝、流式读写、requestlimits 路由声明；`cmdb` 新增 `TestRemoteAuditRoutesAreMetadataOnly` PASS（metadata-only Base Audit、上传体不进入审计）。
- 前端 `type-check`、`eslint`、CMDB Vitest（含 `file-manager-modal.test.tsx`）、全量 unit、build PASS。
- 真实 Linux SFTP 验收（见批次验收 evidence）：mkdir/列目录/Unicode 文件名 35 字节上传下载字节一致/显式覆盖/重命名/目标冲突拒绝/12MiB 上传下载 SHA-256 一致（`12582912` 字节）/`../`、`%2e%2e`、双重编码拒绝/真实符号链接逃逸列出、下载、上传、删除拒绝/非空目录删除拒绝/远端临时目录清理通过；Playwright smoke 截图归档 `ui/cmdb-host-file-manager-entry.png`。

## 已知缺口

- 真实 Linux 上 256MiB 上限边界与传输中断后的远端临时文件清理以自动化测试（可控 SFTP/内存文件系统）覆盖；共享靶机仅执行 12MiB 实际传输，避免占用共享主机磁盘与带宽。
- 浏览器端对真实 Linux 主机执行完整上传/下载 UI 端到端流程未在 Playwright 中连接真机；由 Vitest 组件交互测试、本地真实后端入口/错误态 smoke、真机 SFTP API 验收共同覆盖。
