# 2026-12-20-ops-cmdb-11-remote-access 收口总结

## 范围

在 `pantheon-ops` 内实现共享远程访问技术能力（CMDB-11），供 CMDB WebShell 与文件管理复用；不进入 `pantheon-base`，不依赖 Deploy/FileDist 业务实现。

## 交付结果

- **共享技术层 `backend/modules/business/shared/remoteaccess`**：
  - `errors.go` / `types.go`：稳定 canonical 错误 key 与安全错误分类，错误仅携带 key，不包装底层传输错误或凭据细节。
  - `dial.go`：SSH 拨号严格 Host Key 校验（未知/不匹配 fail-closed，无 `InsecureIgnoreHostKey`，算法协商失败不降级），连接/握手超时与 context 取消，失败清理已建资源。
  - `shell.go`：Shell Session Provider（PTY + UTF-8、初始尺寸、输入/输出、resize、close/cancel、空闲与最大时长、会话并发上限）。
  - `sftp.go`：Remote File Provider（目录列表/元数据、流式下载、流式上传、mkdir/rename/delete；虚拟根 = SFTP 登录 home；`RealPath` 规范化与根内校验；拒绝 `../`、编码绕过、反斜杠/控制字符、符号链接逃逸；上传同目录临时文件 + 原子 rename，默认冲突拒绝、显式 overwrite 才覆盖，失败/取消清理临时文件；非空目录/根/符号链接删除或修改拒绝）。
  - `limits.go` / `event.go` / `origin.go` / `path.go`：默认资源上限、metadata-only 事件抽象、同源/allowlist Origin 校验、路径规范化。
- **凭据与 Host Key 复用**：`opsinit/cmdb_credential_adapter.go` 将共享 `business/credential` 解析适配为 `CredentialResolver`；缺失/停用/不支持/解析失败/认证失败均 fail-closed 并映射稳定 error key。Host Key 通过现有 `sshHostFingerprint` 信任流程与 `host.ResolveRemoteTarget` 授权解析复用。
- **事件与迁移**：`cmdb/remote/event.go` 记录不含凭据、私钥、终端/文件内容与目标地址的元数据事件；`000055_cmdb_host_remote_event.{up,down}.sql` 同步落在 `backend/modules/business/cmdb/migrations` 与 `backend/pkg/database/migrations`；`business-overlay.json` 已声明。
- **权限与文档**：新增 canonical 错误 key 写入中英文 `BUSINESS_ERROR_SEMANTICS_APPENDIX`；Phase 3 协议/API/安全/权限审计映射写入中英文 `BUSINESS_CMDB_MODULE_DESIGN`。
- **边界**：`pantheon-base` 无任何本任务业务代码；CMDB/remoteaccess 不 import Deploy/FileDist 业务实现；凭据仅后端私有使用。

## 评审修复（独立只读评审后）

- **SFTP 超时/取消（F-02）**：文件操作 deadline 透传到底层 TCP 连接，SFTP 初始化（`sftp.NewClient`/`RealPath`）与阻塞读写均受操作超时约束；取消/断开会立即关闭在途连接；上传被取消/超时后在独立新连接上用有界上下文清理临时文件。新增 stalled SFTP 服务端测试验证 timeout/cancel 不会挂起。
- **取消/超时事件不丢失（F-03）**：`recordEvent` 与 `remote.Recorder.Record` 使用 `context.WithoutCancel` 保留租户上下文并加 5s 写入超时；新增取消上下文下的 `files.mkdir`、SFTP 上传取消事件与真实 MySQL `Recorder` 持久化回归测试。
- **P2 加固**：下载流累计字节数超过 `MaxDownloadBytes` 即中止并记 `tooLarge`（F-05）；上传 body 读错误区分 `http.MaxBytesError`→`tooLarge`、`io.ErrUnexpectedEOF`→`cancelled`、其他→`operationFailed`（F-06）；设计文档修正上传 body 上限为 256 MiB，并明确 WebSocket 附加后不中途复查登出/权限撤销、由空闲/最大时长收敛（F-07/F-08）。

## 验证摘要

- `go test -race -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/remote` PASS；覆盖真实本地 PTY、内存 SFTP 文件系统、假 SSH 服务端 Host Key 缺失/不匹配/轮换、凭据 fail-closed、超时/取消/并发、路径穿越/编码/符号链接/冲突/临时文件清理、事件与错误脱敏。
- `go test ./modules/business/cmdb ./modules/business/opsinit ...` 与 `go build ./...` PASS；`golangci-lint` 变更包 0 issues。
- 真实 Linux 验收（见 `2026-12-20-ops-cmdb-phase3-batch1-acceptance` evidence）：真实 SSH 密码凭据 + 已信任指纹下 WebShell UTF-8/resize/ping-pong/close、SFTP 列目录/上传/下载/12MiB 校验/路径穿越/符号链接逃逸拒绝/凭据停用与错误密码 fail-closed 全部通过。

## 已知缺口

- 共享验收主机不允许破坏性测试：真实 Linux 上的 Host Key 轮换/清除指纹、SSH 服务停止、网络超时/中断、长时间空闲/最大时长等待未在共享靶机执行；上述分支由 `remoteaccess` 自动化测试（含可控假 SSH 服务端）覆盖，专用靶机到位后补真机破坏性验收。
- 真实 12MiB 大文件仅验证 12MiB（流式/哈希一致），更大尺寸与 256MiB 上限附近由单元测试与策略配置覆盖。
