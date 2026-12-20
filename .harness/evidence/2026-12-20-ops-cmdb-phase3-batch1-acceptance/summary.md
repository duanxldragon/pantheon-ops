# 2026-12-20-ops-cmdb-phase3-batch1-acceptance 收口总结

## 范围

对 CMDB-11/12/13 第一批交付进行集成验收：静态/构建/race/真实后端 Playwright smoke、真实 Linux SSH/WebShell/SFTP 非破坏性验收、边界与证据收口。按任务包要求，未取得真实环境证据前不得宣称第一批完成；破坏性测试严禁在共享靶机执行。

## 交付与验收结果

### 1. 自动化与本地真实栈门禁

- `node scripts/verify-slice.mjs --infra local --scope cmdb` **PASS（18 步全绿）**：
  - 静态门禁：`check:encoding`、`check:structure`、`check:boundaries`、`check:harness-permission-contract`、`check:ui-quality-gate`、`check:business-boundaries`、`check:business-overlay`、`check:business-ui-contract`、`check:gorm-sql-literal`、`test:scripts` 全部通过。
  - 前端：`type-check`、`lint`、`audit:i18n-locales`、全量 `test:unit`、`build`（含全部 prebuild 契约门禁）通过。
  - 后端：`go test -race -count=1 ./modules/business/cmdb/...`（本地真实 MySQL/Redis 测试栈）通过；`go build ./cmd/server` 通过。
  - 真实后端 Playwright smoke（编译后的真实 Go server + 本地 MySQL/Redis + Vite 代理）：`test:smoke:business:cmdb` **15 passed (1.1m)**；新增用例验证主机详情 WebShell/文件管理入口与无凭据错误/重试态，截图归档 `ui/`。
- 修复 `scripts/verify-slice.mjs`：Windows `Path/PATH` 环境变量键大小写兼容、隔离后端 stderr 捕获、smoke runner 参数改由 `PANTHEON_SMOKE_WEB_PORT` 等环境变量传递（避免 npm 脚本已存在 `-- <spec>` 时分隔符冲突把 runner 参数转发给 Playwright）。

### 独立评审修复（P1/P2）

- **F-01（P1，Base Audit 文件内容泄漏路径）**：新增 `cmdb.RegisterRemoteAuditRoutes`，在 `InitCmdbRemoteAccess`（auditpolicy seal 前）把 WebShell/文件管理 8 条路由注册为 metadata-only；Base `OperationLogMiddleware` 不再读取/缓冲这些路由的请求体。新增 `TestRemoteAuditRoutesAreMetadataOnly`（真实 MySQL + Ops 中间件）断言 JSON 上传体 0 次读取、`system_log_oper` 不含内容且记录成功元数据。
- **F-02（P1，SFTP 超时/取消挂起）**：文件操作 deadline 透传到底层 TCP 连接，`sftp.NewClient`/`RealPath` 与阻塞读写受超时/取消约束；取消/断开立即关闭在途连接；上传被中断后使用独立有界连接清理远端临时文件。新增停滞 SFTP 服务端 timeout/cancel 回归测试。
- **F-03（P1，取消/超时事件丢失）**：`recordEvent`、`remote.Recorder.Record` 与 `filemanager.recordAuthFailure` 使用 `context.WithoutCancel` 保留租户上下文并加 5s 超时；新增取消上下文下文件操作事件、SFTP 上传取消事件与真实 MySQL `Recorder` 持久化测试。
- **P2 修复**：下载流累计字节数超过上限即中止（F-05）；上传 body 读取错误区分 `http.MaxBytesError`→`tooLarge`、`io.ErrUnexpectedEOF`→`cancelled`、其他→`operationFailed`（F-06）；设计文档明确附加后会话不中途复查撤销、由 25m max/5m idle 收敛并修正上传 body 上限 256 MiB（F-07/F-08）；补充缺失的 acceptance `commands.json`、TASK_INDEX/STATUS 与 5 个 review 记录（F-04 收口）。
- **保留 P2 follow-up**：浏览器文件下载仍使用 XHR `responseType='blob'`（大文件在标签页内存缓冲，F-12）；共享靶机破坏性验收与真实非管理员/跨租户现场 E2E 缺口见下。

### 2. 真实 Linux SSH / WebShell / SFTP 非破坏性验收

- 环境：共享验收 Linux 主机（凭据仅从已 `.gitignore` 的 `pantheon-ops/.env.local` 读取；证据与日志不包含主机地址、用户名、密码或私钥）。验收脚本归档于 `real-linux/live-acceptance.mjs`，结果归档于 `real-linux/live-acceptance-summary.json` 与 `real-linux/live-acceptance.log`。
- 结果：**31/31 checks PASS，`LIVE_ACCEPTANCE_OK`，耗时约 2 分 15 秒**（`2026-12-20T05:47:47Z` → `05:50:03Z`，评审修复后重跑）：
  - 基础：本地真实后端启动、admin 登录、未认证文件 API 返回 401。
  - 凭据绑定：复用既有验收主机（未新建重复 IP 主机），临时凭据仅绑定在既有 scope；结束后恢复原凭据引用并通过 `restore-original-credential-reference` 验证；远端临时目录清理通过。
  - WebShell：真实 SSH + 已信任 Host Key 创建会话；一次性 WebSocket 附加（仅一个连接收到 `ready`，另一连接未附加且两端关闭）；UTF-8 输入/输出（含中文标记）、二进制 PTY 输出、resize、`ping`/`pong`、主动 `close` 全通过。
  - SFTP：mkdir `/token`、根目录列表、Unicode 文件名上传（35 字节）与下载字节一致（含 `Content-Type`/`Content-Disposition`）、重复上传冲突拒绝（`business.cmdb.file.alreadyExists`）、`overwrite=true` 显式覆盖、重命名、重命名到既有目标冲突拒绝、重命名内容校验、12MiB（`12582912` 字节）上传下载 SHA-256 一致；`/../etc`、`/%2e%2e/etc`、`/%252e%252e%252f` 全部拒绝为 `business.cmdb.file.invalidPath`；WebShell 在远端真实创建符号链接后，列表/下载/上传越界均拒绝为 `business.cmdb.file.pathEscape`，删除符号链接拒绝为 `business.cmdb.file.symlinkNotAllowed`；非空目录删除拒绝为 `business.cmdb.file.directoryNotEmpty`；远端临时文件清理成功。
  - 凭据 fail-closed：绑定后停用凭据 → `business.cmdb.remote.credentialInactive`；错误密码凭据 → `business.cmdb.remote.authFailed`；随后恢复主临时凭据。
- 清理情况：远端临时目录删除、临时凭据删除、恢复原主机凭据引用均成功；`summary.cleanup.attempted=true`。

### 3. 边界与 Harness 收口

- `pantheon-base` 未新增任何 SSH/SFTP/WebShell/CMDB 业务逻辑；Base 仅提供通用 `requestlimits`/middleware/Vite 能力（已通过官方 v0.26.5 release 消费）。
- CMDB/共享 remoteaccess 不依赖 Deploy/FileDist 业务实现；共享技术层位于 Ops 业务域内。
- `check:boundaries`、`check:business-boundaries`、`check:business-overlay`、`check:shared-drift`、`check:inheritance-contract` 通过；5 个任务 packet/evidence/review 门禁通过；`TASK_INDEX` 与 manifest 同步。
- 独立只读评审首轮提出 P1 F-01/F-02/F-03/F-04 与 P2 项；P1 与可闭合 P2 已修复并经第二轮只读复核，最终结论与遗留项见 `review.md`。

## 任务包验收清单对照（5.1–5.5）

- **5.1 SSH / Host Key**：正确凭据+已信任指纹成功（真机 PASS）；错误凭据失败且不泄露敏感信息（真机 PASS：`authFailed`）；未知指纹拒绝（自动化测试 PASS；真机因复用既有已信任主机未重复）；指纹变化拒绝（自动化测试 PASS）；凭据解析失败拒绝不降级（自动化测试 PASS）；网络超时失败释放（自动化测试 PASS）；SSH 停止失败与清理（自动化测试 PASS）。
- **5.2 WebShell**：有权限真实交互成功（真机 PASS：UTF-8/resize/ping-pong/close）；无权限/跨租户/非法 Origin 拒绝（服务端与 handler 自动化测试 PASS；真机仅验证未认证 API 401 与 admin 交互）；浏览器异常断开与空闲/最大时长/并发回收（自动化测试 PASS）；一次性附加（真机 PASS）。
- **5.3 SFTP**：浏览/建目录/重命名/删除（真机 PASS）；小文件与 12MiB 上传下载校验（真机 PASS）；传输中断资源释放与临时文件清理（自动化测试 PASS）；`../`、编码绕过、符号链接逃逸拒绝（真机 PASS）；非空目录删除拒绝（真机 PASS）；冲突不覆盖（真机 PASS）；无写权限拒绝（handler/权限路由自动化测试 PASS）。
- **5.4 通用检查**：租户/资源/功能权限绑定与测试（PASS）；关键操作审计与 metadata-only 事件（测试 PASS）；日志/事件/响应无凭据/私钥/内容/目标地址（测试与验收记录脱敏 PASS）；连接/会话/文件句柄清理（测试与真机清理 PASS）；前端 Design System/i18n 5 locale（PASS）；Go、前端测试/Lint/构建与完整门禁（PASS，见 commands.json）。
- **5.5 Harness 证据**：本目录 `summary.md`、`commands.json`、`review.md`、`real-linux/`、`ui/`；不包含任何真实密码/私钥/目标地址。

## 已知缺口与遗留风险（显式，不阻塞第一批非破坏性验收）

1. **共享靶机破坏性项未执行**：任务包要求的 SSH 服务停止、Host Key 轮换/清除指纹、网络中断、延迟/空闲/最大时长等待以及 256MiB 边界传输未在共享验收主机执行；这些分支由 `shared/remoteaccess` 可控假 SSH 服务端/内存 SFTP 自动化测试覆盖，待专用隔离 Linux 靶机就绪后补真机破坏性验收并归档。
2. **真实非管理员 RBAC/跨租户现场验证**：真实 Linux 验收使用 admin 会话及未认证 401 反例；无权限用户、跨租户、非法 Origin、会话超限/协议违规由 handler/service/remoteaccess 自动化测试覆盖，未在真机搭建第二租户/受限角色账号执行。
3. **浏览器 xterm 直连真实 SSH 主机的完整 UI E2E**：受共享靶机凭据不进入浏览器与 UI smoke 隔离约束，未在 Playwright 中打开真实主机 WebShell/文件上传下载弹窗；由 Vitest 组件测试、真实后端入口/错误态 Playwright smoke 与真机 WebSocket/API 验收组合覆盖。
4. **全量后端 `go test -race ./...` 环境缺口**：首次默认并发在 Windows 单机共享 MySQL 下因 10m 超时在 4 个无关 DB 重包（auth/login、deploy、system/i18n、pkg/database）失败；改用 `-p 4 -timeout 30m` 重跑后 **88/89 包通过**（含改动/相关全部包以及 auth/login、system/i18n、pkg/database），仅 `modules/business/deploy` 在 30m 超时（该包为 Windows 单机共享 MySQL 慢包，非本次改动范围；其凭据/Scope/Tenant 回归由 PR CI 完整 Backend Tests 兜底）。本次改动包 `shared/remoteaccess`、`cmdb/...`、`opsinit`、`cmd/server` 的 `-race` 全部通过，见 `commands.json` 与 `summary` 记录。
5. **Base Audit metadata-only 归因（F-13，P2 follow-up）**：文件下载流式成功与 WebSocket 附加成功路径未显式调用 `auditpolicy.SetOutcome`/`SetMetadata`，Base Audit 摘要行的 outcome/actor/tenant 归因不完整（业务事件表 `biz_cmdb_host_remote_event` 已记录完整租户/操作者/结果/路径，未丢失审计数据，也不影响安全边界）；后续可在成功路径补齐 `SafeMetadata`/`OutcomeSuccess`。
