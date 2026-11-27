# 文件分发队列、恢复与取消

- Status: completed
- Updated: 2026-11-27
- Baseline: ops `ce8e114f` + 本包工作树（规划基线 a2d69d4a，foundation `pantheon-base-v0.18.9`）
- Owner: 文件分发负责人
- Priority: P1
- Activation: filedist-enabled
- Dependencies: T03（completed）、T14（completed）

## Next Atomic Action

无。本地代码与队列/恢复/取消验收已闭合；真实 SSH 与 390px 视觉残余转 T19。

## Evidence

- 队列：`SubmitTask` 满缓冲阻塞、仅 shutdown 拒绝；重试异步重新入队；调度器按任务异步分发。
- 健壮性：worker panic 仅失败本目标；上传后远端大小校验；取消/租约丢失关闭 SFTP。
- 恢复：running/cancelled 遗留确定性失败、完成目标保留、陈旧队列项不改写终态。
- 命令与结果：`.harness/evidence/2026-11-20-ops-filedist-durable-lifecycle/commands.json`（filedist 16→33s 全绿，race 36.9s 无竞争）。
- 结论与 gap：同目录 `summary.md`、`review.md`。

## Known Gaps

1. [delegated T19] E01/E04 真实 SSH：下载回读 SHA-256、进程重启、>100 目标真机容量、受限角色。
2. [delegated T19] 创建/详情/手机页 390px 渲染恢复截图。
3. [open human gate] 独立代码审查与维护者最终验收。
