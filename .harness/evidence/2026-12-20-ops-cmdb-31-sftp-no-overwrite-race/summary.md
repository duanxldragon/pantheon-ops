# 2026-12-20-ops-cmdb-31-sftp-no-overwrite-race 收口总结

## 范围

按 Phase 3 审查建议修复首要 P1 风险：SFTP 上传默认路径与文件重命名接口的跨进程覆盖竞态。原实现以进程内 `mutationMu` + 事前 `Lstat` 保护后调用具有替换语义的 `PosixRename`，无法阻止其他 Ops 实例或 SFTP 客户端在预检查与 rename 之间创建同名目标导致覆盖。本次仅修改 Ops `backend/modules/business/shared/remoteaccess` 与相关文档/证据，不触碰 `pantheon-base`。

## 修复内容

- **协议语义拆分**：`remoteFS` 新增标准 SFTP `Rename`（`sftpRemoteFS` 调用 `sftp.Client.Rename`）；`PosixRename` 保留为 `posix-rename@openssh.com` 替换语义，仅在显式 `overwrite=true` 使用。
- **上传提交**：`commitUpload` 在 `overwrite=false` 时调用标准 `Rename(tmp, target)`，由 SFTP RENAME 的目标已存在拒绝语义兜底；仅在 `overwrite=true` 时调用 `PosixRename`。预检查仍用于目录/符号链接/特殊文件拒绝与快速冲突反馈，但不再是唯一保护。
- **重命名接口**：始终调用标准 `Rename(source, dest)`，不覆盖目标；并发创建的目标不会被替换。
- **冲突分类**：`os.ErrExist`/存在类错误直接映射 `business.cmdb.file.alreadyExists`；对 SFTP v3/OpenSSH 将 EEXIST 报为通用 `SSH_FX_FAILURE` 的情况，复检目标 `Lstat` 存在后归类 `alreadyExists`，否则保留原错误映射。上传失败仍由 defer 清理临时文件。
- **文档**：中英文 `BUSINESS_CMDB_MODULE_DESIGN` 更新上传/重命名语义与冲突分类说明。

## 验证摘要

- `go test -race -count=1 ./modules/business/shared/remoteaccess` PASS；新增 `sftp_no_overwrite_test.go` 覆盖：
  - 默认上传在预检查后目标被另一客户端创建：返回 `business.cmdb.file.alreadyExists`，目标内容保持 `other-client`，临时文件已清理，仅调用标准 `Rename`（`PosixRename=0`）。
  - SFTP 通用 failure + 目标存在复检：仍归类 `alreadyExists` 且不覆盖目标。
  - `overwrite=true`：仅调用 `PosixRename`，并发创建的目标按显式覆盖语义替换为上传内容。
  - 重命名接口：预检查后目标被创建时返回 `alreadyExists`，源文件与目标内容均保留，仅调用标准 `Rename`。
- `go test -race -count=1 ./modules/business/shared/remoteaccess ./modules/business/cmdb/... ./internal/middleware` PASS（相关包）。
- 真实 Linux 非破坏性验收（修复后重跑）：31/31 checks PASS，`LIVE_ACCEPTANCE_OK`（`2026-12-20T08:33:38Z`→`08:35:54Z`）；其中冲突上传/重命名拒绝、显式 overwrite、正常重命名与 12MiB 传输均在真实 OpenSSH SFTP 上通过，证明标准 `Rename` 在目标服务器按协议拒绝覆盖。
- `verify:slice --infra local --scope cmdb` 最终结果见 `commands.json`；lint/边界/overlay/编码/Harness 门禁见 `commands.json`。

## 边界与已知缺口

- 未修改 Base；未使用分布式锁；不依赖单 Ops 实例部署假设。
- 标准 `Rename` 的安全性依赖远端 SFTP 服务端遵守协议（目标存在必须失败）；OpenSSH 与 `pkg/sftp` server 均如此实现，测试用内存 SFTP 也按同一语义建模。不支持违反 SFTP RENAME no-replace 语义的异常服务端。
- 按审查建议延期的独立事项：浏览器大文件下载 XHR blob 内存优化；专用隔离 Linux 靶机破坏性/故障注入验收（Host Key 轮换/清除、SSH 停服、网络中断、25m 超时等待、256MiB 边界、真机非管理员/跨租户/Origin 组合、浏览器弹窗直连真机 E2E）。
