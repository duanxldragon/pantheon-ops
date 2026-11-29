# T10 摘要 — 文件分发队列、恢复与取消

- 状态：completed（代码与本地验收闭合；真实 SSH/视觉残余委托 T19）
- 候选：ops `ce8e114f` + 本包工作树；foundation `pantheon-base-v0.18.9`
- 来源发现：R-02（队列/恢复/取消）、R-09（异步租户与越界）

## 已交付

### 队列容量与重试

- `TransferEngine.SubmitTask` 容量满时阻塞等待，只以 `engine_stopped` 拒绝；不再因 100 槽缓冲满而永久失败目标（`transfer_engine.go`）。
- 重试重新入队改为独立 goroutine：单 worker + 满缓冲时 worker 不会阻塞在自己的队列上造成死锁。
- `executeTaskContext` 仅在引擎停止时停止提交，剩余目标保持 pending，由重启恢复统一判定，避免 shutdown 期间写永久失败。
- worker panic 由 `processTask` 顶层 recover 隔离：记录 panic 类型、该目标标记 `transferFailed`，引擎与其余 worker 继续工作。
- `uploadSFTP` 上传成功后 `Stat` 远端文件并比对本地大小，截断上传不再报告成功（SSH MAC 保证字节完整性；落库时已记录 MD5/SHA-256）。

### 生命周期复用（既有实现，本包核实）

- MySQL `GET_LOCK` 生命周期租约 + 1s 健康检查；仅持锁实例调度/恢复。
- 启动恢复：running/cancelled 遗留任务确定性失败，已完成目标保留，不重放远端写。
- 到点调度：仅 pending 且 `scheduled_at <= now`，重复 tick 不重复启动。
- 取消/租约丢失：`CancelDistribution` 仅取消该父任务在途操作；SFTP 连接通过 context 关闭并释放。
- 目标领取：事务内锁父任务并只把 pending/retrying 置为 transferring；陈旧队列项不能改写终态目标。

### 租户/业务域

- 异步任务行携带 `tenant_id`；存储/文件/任务/目标查询统一经 `tenantScoped`。
- 稳定 ID 任务在每次排队尝试与本地文件访问前重新授权（`Authorize`）；业务域 target 只能由已授权选择集产生。

## 验证

- `gofmt -l`、`go vet ./modules/business/filedist/` 通过。
- `go test -count=1 ./modules/business/filedist/`：PASS 16.4s（本地 MySQL，隔离测试库）。
- `go test -count=1 ./modules/business/opsinit/ ./modules/business/filedist/...`：PASS。
- `CGO_ENABLED=1 go test -race -count=1 ./modules/business/filedist/`：PASS 36.9s，无数据竞争。
- 新增用例：>100 目标（130）全部完成、阻塞式队列提交、panic 仅失败本目标、双租户隔离、取消/恢复/陈旧队列。

## 未关闭项（委托 T19）

1. E01/E04 真实 SSH 端到端：下载回读 SHA-256 一致性、进程重启恢复、>100 目标真机容量、受限角色收口——在 115.190.251.143 执行。
2. 创建/详情/手机页 390px 渲染恢复证据。
3. 独立代码审查与维护者最终验收（人工门禁）。
