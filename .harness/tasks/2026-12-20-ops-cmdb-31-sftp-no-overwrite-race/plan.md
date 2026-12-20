# 2026-12-20-ops-cmdb-31-sftp-no-overwrite-race 计划

## 目标

修复 Phase 3 审查发现的 P1 文件操作覆盖竞态：上传默认（`overwrite=false`）与重命名不能仅依赖当前进程 `mutationMu` 和事前 `Lstat`，必须在 SFTP RENAME 语义上拒绝替换已存在目标；`PosixRename` 只用于显式 `overwrite=true`。

## 切片

1. `remoteFS` 增加标准 `Rename`（`sftp.Client.Rename` / 内存 SFTP 无覆盖实现），`PosixRename` 保留为显式覆盖专用。
2. 上传提交：`overwrite=false` 使用 `Rename`，`overwrite=true` 使用 `PosixRename`；重命名接口始终使用 `Rename` 不覆盖。
3. 冲突分类：目标存在/`os.ErrExist` 直接 `alreadyExists`；SFTP v3 通用 failure 复检目标存在后映射 `business.cmdb.file.alreadyExists`，保留临时文件清理。
4. 并发回归测试：模拟另一客户端在预检查后创建目标，验证默认上传/重命名拒绝覆盖、显式 overwrite 正常替换、冲突后临时文件/源文件状态正确。
5. 文档、overlay 报告、证据、评审与最终门禁。

## 风险与边界

- 只改 Ops `business/shared/remoteaccess` 与文档/证据；不触碰 Base。
- 标准 SFTP RENAME 依赖服务端实现无覆盖语义（OpenSSH 与 pkg/sftp server 均按协议拒绝已存在目标）；`overwrite=true` 的 `posix-rename@openssh.com` 才具有替换语义。
- 浏览器大文件下载内存与专用靶机故障注入验收不在本任务内，保留为后续独立事项。
