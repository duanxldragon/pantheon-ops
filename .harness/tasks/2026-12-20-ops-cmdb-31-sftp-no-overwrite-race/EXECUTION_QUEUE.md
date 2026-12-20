# EXECUTION_QUEUE

- [x] `remoteFS` 增加标准 `Rename`（真实 SFTP client 与内存测试文件系统）
- [x] 上传默认使用标准 `Rename`，仅 `overwrite=true` 使用 `PosixRename`；重命名接口始终使用标准 `Rename`
- [x] 冲突错误分类（`os.ErrExist` 与 SFTP v3 failure 目标存在复检 → `business.cmdb.file.alreadyExists`）
- [x] 并发目标创建回归测试（默认上传/显式覆盖/重命名/SFTP failure 分类）
- [x] 中英文设计文档、overlay 报告与自动测试门禁
- [x] 独立只读评审与任务证据/STATUS/TASK_INDEX 收口
